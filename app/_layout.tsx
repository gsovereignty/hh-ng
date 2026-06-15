// app/_layout.tsx
// Root Expo Router layout — plan 01-04 integration wave.
// Responsibilities:
//   1. Run Drizzle migrations at launch (blocks render until DB is ready)
//   2. Bootstrap NDK singleton (NDKHeadless, RELAY-01)
//   3. Mount persistent kind 1 ingestion component (NostrIngestion, RELAY-02/03/04)
//   4. Kick off model download/init (LLM_INIT_HOOK, TOPIC-01/04)
//   5. Release llama.rn context on unmount (Pitfall 4)
//   6. Render the Expo Router Stack
//
// Source: RESEARCH.md Pattern 1 (NDK Bootstrap), Pattern 7 (Migration Setup),
//         Pitfall 4 (context release), Pitfall 6 (stable filter refs in ingestion),
//         Pitfall 7 (cache adapter init before render — adapter SKIPPED, see below)
import '../global.css'; // REQUIRED: activates NativeWind — without this every className no-ops
import React, { useEffect } from 'react';
import { View, Text, StyleSheet, ActivityIndicator } from 'react-native';
import { Stack } from 'expo-router';
import { useMigrations } from 'drizzle-orm/expo-sqlite/migrator';
import { NDKHeadless } from '@nostr-dev-kit/ndk-hooks';
import migrations from '../drizzle/migrations';
import { db } from '../src/db/client';
import { PRESET_RELAYS } from '../src/nostr/ndk';
import { NostrIngestion } from '../src/nostr/ingestion';
import { useModelDownload } from '../src/hooks/useModelDownload';
import { releaseClassifier } from '../src/llm/classifier';

// ── NDK setup ────────────────────────────────────────────────────────────────
// RELAY-01: preset hardcoded relays sourced from src/nostr/ndk.ts.
// The NDK instance is managed by NDKHeadless / useNDKInit — no manual instantiation.
//
// NDKCacheAdapterSqlite INTENTIONALLY OMITTED (plan 01-04 decision):
//   ndk-mobile's NDKCacheAdapterSqlite is built against a different (nested)
//   @nostr-dev-kit/ndk version than ndk-hooks uses, so wiring the adapter breaks
//   the NDK instance at runtime (type/runtime incompatibility). Deduplication is
//   handled by NDK's in-memory dedup + the useRef Set guard in NostrIngestion
//   (RELAY-03 belt-and-suspenders). The cache is an optimisation; profiles fetch
//   from relays without it. Unblocking requires deduping the ndk package versions
//   (deferred — separate task).
//
// This replaces the former inline PRESET_RELAY_URLS constant; the canonical list
// is now in src/nostr/ndk.ts.

/**
 * DatabaseProvider
 * Blocks the app from rendering until Drizzle migrations have run successfully.
 * This prevents any screen from attempting SQL queries before the tables exist.
 */
function DatabaseProvider({ children }: { children: React.ReactNode }) {
  const { success, error } = useMigrations(db, migrations);

  if (error) {
    return (
      <View style={styles.container}>
        <Text style={styles.errorText}>Database error: {error.message}</Text>
        <Text style={styles.hintText}>Please restart the app.</Text>
      </View>
    );
  }

  if (!success) {
    return (
      <View style={styles.container}>
        <ActivityIndicator size="large" />
        <Text style={styles.loadingText}>Initialising database…</Text>
      </View>
    );
  }

  return <>{children}</>;
}

/**
 * LLMInitHook — mounts the model download/init lifecycle at the LLM_INIT_HOOK marker.
 *
 * Rendered inside DatabaseProvider so it only starts after migrations succeed.
 * Calls useModelDownload().start() on mount — triggers the full lifecycle:
 *   idle → downloading → initialising → ready (or error).
 *
 * Also registers a root-level cleanup that releases the llama.rn context when the
 * layout unmounts (hot-reload, backgrounding, etc.) — Pitfall 4: prevents native
 * memory leaks when the app re-initialises the LLM context.
 */
function LLMInitHook() {
  const { start } = useModelDownload();

  useEffect(() => {
    // Start the model download/init immediately on first mount (Phase 1 behaviour).
    // Phase 2 will gate this behind an onboarding Wi-Fi confirmation.
    start();

    // Cleanup: release the llama.rn native context on unmount (Pitfall 4).
    return () => {
      releaseClassifier().catch((e) => {
        console.warn('[LLMInitHook] releaseClassifier error on unmount:', e);
      });
    };
  }, [start]);

  return null;
}

export default function RootLayout() {
  return (
    <DatabaseProvider>
      {/* NDK_HEADLESS_MOUNT: bootstrap NDK singleton with preset relays (RELAY-01).
          session={false}: no auth in Phase 1 (read-only).
          Cache adapter intentionally omitted — see comment above. */}
      <NDKHeadless
        ndk={{ explicitRelayUrls: PRESET_RELAYS }}
        session={false}
      />
      {/* NostrIngestion: persistent kind 1 subscription. Renders null; routes
          new events into the bounded classification queue (RELAY-02/03/04).
          Mounted here (not in a screen) so ingestion continues across navigation. */}
      <NostrIngestion />
      {/* LLM_INIT_HOOK: starts model download/init after migrations + releases
          llama.rn context on unmount (Pitfall 4). */}
      <LLMInitHook />
      <Stack />
    </DatabaseProvider>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 12,
    padding: 24,
  },
  loadingText: {
    fontSize: 16,
    color: '#666',
    marginTop: 8,
  },
  errorText: {
    fontSize: 16,
    color: '#dc2626',
    textAlign: 'center',
  },
  hintText: {
    fontSize: 14,
    color: '#999',
  },
});
