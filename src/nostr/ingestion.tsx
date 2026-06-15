// src/nostr/ingestion.tsx
// Persistent headless component that subscribes to kind 1 notes and routes each
// new event into the LLM classification queue.
//
// Mounted in app/_layout.tsx so ingestion runs for the entire app lifetime,
// regardless of which screen is active.
//
// RELAY-01: Connected via the NDK instance bootstrapped by NDKHeadless.
// RELAY-02: Continuous kind 1 subscription (closeOnEose: false).
// RELAY-03: App-level dedup via a useRef Set<string> (belt-and-suspenders on top of
//           NDK's own event-id deduplication).
//
// Stable filter references (Pitfall 6 — RESEARCH.md): FILTERS and OPTS are defined
// OUTSIDE the component so useSubscribe does not recreate the subscription on every
// render.
//
// Memory guard: the seenIds Set is capped at MAX_SEEN_IDS. When the cap is exceeded,
// the oldest third of entries is evicted so the Set never grows unbounded over a long
// relay session.

import React, { useEffect, useRef } from 'react';
import { useSubscribe } from '@nostr-dev-kit/ndk-hooks';
import { enqueueForClassification } from '../llm/queue';

// ── Stable filter + options (Pitfall 6: must not be defined inside component) ─────
// kind 1 = plain text notes (RELAY-02)
// limit: 100 — initial backfill cap; NDK continues streaming after EOSE
// closeOnEose: false — keep the subscription live indefinitely (RELAY-02 continuous)
//
// NOTE: Cannot use `as const` here — useSubscribe expects a mutable NDKFilter[].
// Module-level definition gives us the same referential stability (Pitfall 6) without
// the readonly constraint that would cause a TypeScript assignability error.
const FILTERS = [{ kinds: [1], limit: 100 }];
const OPTS = { closeOnEose: false };

// Max seen-id set size before eviction (memory guard)
// At ~64 bytes per event id, 5 000 entries ≈ 320 KB — negligible.
// Evict the oldest third when this cap is hit.
const MAX_SEEN_IDS = 5_000;
const EVICT_COUNT = Math.floor(MAX_SEEN_IDS / 3);

/**
 * NostrIngestion — headless component (returns null).
 *
 * Subscribes to kind 1 notes via NDKHeadless's singleton NDK instance.
 * Tracks already-seen event IDs in a ref-stable Set to prevent duplicate
 * enqueues (RELAY-03 app-level dedup). Routes each new event into the
 * bounded classification queue from src/llm/queue.ts.
 */
export function NostrIngestion(): null {
  const { events } = useSubscribe(FILTERS, OPTS, []);

  // Seen-id set persists for the component lifetime (useRef — not useState,
  // to avoid triggering re-renders on mutation).
  const seenIds = useRef(new Set<string>());

  useEffect(() => {
    const seen = seenIds.current;

    for (const event of events) {
      const id = event.id;
      if (!id) continue; // malformed event — skip
      if (seen.has(id)) continue; // already enqueued (RELAY-03 dedup)

      // Memory guard: evict oldest EVICT_COUNT entries when approaching cap
      if (seen.size >= MAX_SEEN_IDS) {
        let evicted = 0;
        for (const oldId of seen) {
          seen.delete(oldId);
          evicted++;
          if (evicted >= EVICT_COUNT) break;
        }
      }

      seen.add(id);
      enqueueForClassification(event);
    }
  }, [events]);

  return null;
}
