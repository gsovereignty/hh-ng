// app/_layout.tsx
// Root Expo Router layout.
// Responsibilities in this file (Phase 1, plan 01-01):
//   1. Run Drizzle migrations at launch (blocks render until DB is ready)
//   2. Render the Expo Router Stack
//
// NOT in this file yet (added by later plans):
//   {/* NDK_HEADLESS_MOUNT */}  ← plan 01-02 adds NDKHeadless here for relay ingestion
//   {/* LLM_INIT_HOOK */}       ← plan 01-03 adds llama.rn context init hook here
//
// Source: RESEARCH.md Pattern 7 (Migration Setup), PATTERNS.md _layout.tsx pattern
import '../global.css'; // REQUIRED: activates NativeWind — without this every className no-ops
import React from 'react';
import { View, Text, StyleSheet, ActivityIndicator } from 'react-native';
import { Stack } from 'expo-router';
import { useMigrations } from 'drizzle-orm/expo-sqlite/migrator';
import { NDKHeadless } from '@nostr-dev-kit/ndk-hooks';
import migrations from '../drizzle/migrations';
import { db } from '../src/db/client';

// ── NDK setup: preset relays ──────────────────────────────────────────────────
// RELAY-01: preset hardcoded relays, no user relay configuration in v1
// (see .planning/REQUIREMENTS.md). These resolve kind:0 profiles requested via
// useProfile() in ChannelRow. Live kind:1 ingestion remains plan 01-04; this
// minimal init exists to satisfy the NDK singleton so the channel list renders
// instead of throwing "NDK instance is not initialized".
//
// NOTE: ndk-mobile's NDKCacheAdapterSqlite is intentionally NOT wired here. It is
// built against a different (nested) @nostr-dev-kit/ndk version than ndk-hooks uses,
// so the adapter's types/runtime are incompatible with this NDK instance. Adding the
// on-device profile cache requires deduping the ndk versions first (deferred — the
// cache is only an optimization; profiles fetch from relays without it).
const PRESET_RELAY_URLS = [
  'wss://relay.damus.io',
  'wss://nos.lol',
  'wss://relay.primal.net',
  'wss://relay.nostr.band',
];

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

export default function RootLayout() {
  return (
    <DatabaseProvider>
      {/* NDK singleton init (renders null). Must mount before any screen using
          ndk-hooks (e.g. ChannelRow → useProfile). session={false}: no auth yet. */}
      <NDKHeadless
        ndk={{ explicitRelayUrls: PRESET_RELAY_URLS }}
        session={false}
      />
      {/* LLM_INIT_HOOK — plan 01-03 inserts model download + llama.rn context init here */}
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
