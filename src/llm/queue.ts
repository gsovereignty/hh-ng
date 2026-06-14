// src/llm/queue.ts
// Bounded drop-oldest classification queue + classify-and-persist worker.
// Source: RESEARCH.md Pattern 8 (Classification Queue Worker), PATTERNS.md src/llm/queue.ts
//
// Design decisions:
//   TOPIC-05: Queue bounded at MAX_QUEUE_SIZE = 500; drops OLDEST on overflow
//   D-06: Notes classified one at a time — no batching
//   D-03: Every note finds a home — classifyAndPersist always upserts a topic
//   D-11: New topic rows created with isNew: true for the NEW badge
//   D-10: recentAuthorIds accumulated, deduped, capped at 4 entries per topic
//
// T-02-05 (DoS): setImmediate yield prevents UI starvation during relay bursts
// T-02-06 (SQL injection): Drizzle parameterised queries — no string interpolation

import { NDKEvent } from '@nostr-dev-kit/ndk-mobile';
import { classifyNote } from './classifier';
import { db } from '../db/client';
import { topics, notes } from '../db/schema';
import { eq } from 'drizzle-orm';
import { classifierStore } from '../stores/classifier';

// Bounded queue capacity (TOPIC-05)
// Drop policy: drop OLDEST — preserves freshness for D-12 channel sort
// Resolved discretion item: newest events produce more relevant channel previews
export const MAX_QUEUE_SIZE = 500;

// Module-level queue and processing flag
// Using module-level arrays (not Zustand) for the actual queue to avoid
// Redux-style overhead on every enqueue/dequeue; queue length is mirrored
// to Zustand for UI reactivity via setQueueLength.
const queue: NDKEvent[] = [];
let isProcessing = false;

/**
 * Add a Nostr event to the classification queue.
 *
 * If the queue is at capacity, the OLDEST event is dropped before pushing
 * (TOPIC-05 drop-oldest policy). Starts the processQueue worker if idle.
 *
 * Safe to call from any context (relay subscription callback, useEffect, etc.).
 * Does NOT block — returns immediately.
 */
export function enqueueForClassification(event: NDKEvent): void {
  if (queue.length >= MAX_QUEUE_SIZE) {
    queue.shift(); // drop oldest — keep freshness (D-12, TOPIC-05)
  }
  queue.push(event);
  classifierStore.getState().setQueueLength(queue.length);

  if (!isProcessing) {
    // Fire and forget — worker manages its own lifecycle
    processQueue();
  }
}

/**
 * Background queue worker — processes events one at a time.
 *
 * Guards against re-entry via the isProcessing flag.
 * Catches per-event errors and CONTINUES (one failure must not stall the queue).
 * Yields to the JS event loop after each event via setImmediate (T-02-05).
 */
async function processQueue(): Promise<void> {
  if (isProcessing || queue.length === 0) return;
  isProcessing = true;
  classifierStore.getState().setIsClassifying(true);

  while (queue.length > 0) {
    const event = queue.shift()!;
    classifierStore.getState().setQueueLength(queue.length);

    try {
      await classifyAndPersist(event);
    } catch (e) {
      // Log and CONTINUE — one bad event must not stall the rest of the queue
      console.error('[queue] classification failed for event', event.id, e);
    }

    // Yield to the JS event loop to prevent starving the UI thread (T-02-05)
    await new Promise<void>((resolve) => setImmediate(resolve));
  }

  isProcessing = false;
  classifierStore.getState().setIsClassifying(false);
}

/**
 * Classify one Nostr event and persist the result to SQLite.
 *
 * 1. Load the current topic name registry from SQLite (canonical names, D-09)
 * 2. Call classifyNote to get a topic name string from the LLM
 * 3. Upsert the topic row:
 *    - INSERT with isNew: true if topic name is new (D-03, D-11)
 *    - UPDATE lastActivityAt, previewText, and recentAuthorIds if topic exists
 *      recentAuthorIds: prepend new pubkey, dedupe, cap at 4 entries (D-10)
 * 4. INSERT the note with onConflictDoNothing (RELAY-03 dedup belt-and-suspenders)
 *
 * All SQL via Drizzle parameterised queries — no string interpolation (T-02-06).
 */
async function classifyAndPersist(event: NDKEvent): Promise<void> {
  // Step 1: Load canonical topic registry (names only — keep query lightweight)
  // Caller (processQueue) provides no registry arg; we load fresh from DB each time
  // to ensure we always see topics created by prior calls in this session.
  const existingTopics = db.select({ name: topics.name }).from(topics).all();
  const registry = existingTopics.map((t) => t.name);

  // Step 2: Classify the note content against the registry
  const topicName = await classifyNote(event.content, registry);

  // Step 3: Upsert topic
  const existingTopic = db
    .select()
    .from(topics)
    .where(eq(topics.name, topicName))
    .get();

  let topicId: number;

  if (!existingTopic) {
    // New topic — insert with isNew: true (D-03 every note finds a home, D-11 NEW badge)
    const inserted = db
      .insert(topics)
      .values({
        name: topicName,
        lastActivityAt: new Date(event.created_at! * 1000),
        previewText: event.content.slice(0, 60),
        recentAuthorIds: JSON.stringify([event.pubkey]),
        isNew: true,
      })
      .returning()
      .get();
    topicId = inserted.id;
  } else {
    // Existing topic — update activity + accumulate author IDs (D-10)
    // recentAuthorIds: prepend pubkey, dedupe, cap at 4 entries
    let authorIds: string[] = [];
    try {
      authorIds = JSON.parse(existingTopic.recentAuthorIds ?? '[]');
      if (!Array.isArray(authorIds)) authorIds = [];
    } catch {
      authorIds = [];
    }

    // Prepend the new author, dedupe, cap at 4 (D-10: up to 4 distinct author pubkeys)
    const updatedAuthorIds = [event.pubkey, ...authorIds]
      .filter((pubkey, index, arr) => arr.indexOf(pubkey) === index) // dedupe
      .slice(0, 4); // cap at 4

    db.update(topics)
      .set({
        lastActivityAt: new Date(event.created_at! * 1000),
        previewText: event.content.slice(0, 60),
        recentAuthorIds: JSON.stringify(updatedAuthorIds),
      })
      .where(eq(topics.name, topicName))
      .run();

    topicId = existingTopic.id;
  }

  // Step 4: Insert note — onConflictDoNothing deduplicates by event ID (RELAY-03)
  db.insert(notes)
    .values({
      id: event.id!,
      topicId,
      pubkey: event.pubkey,
      content: event.content,
      createdAt: new Date(event.created_at! * 1000),
      replyDepth: 0, // NIP-10 enrichment added in plan 05; default 0 for Phase 1
      rawEvent: JSON.stringify(event.rawEvent()),
    })
    .onConflictDoNothing()
    .run();
}
