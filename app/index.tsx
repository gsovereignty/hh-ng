// app/index.tsx
// Channel list screen — the entry point of the app.
//
// CHAN-01: Lists discovered topic channels sorted by lastActivityAt DESC.
// D-02:   "Discovering topics…" skeleton shown while modelStatus !== 'ready'.
// D-10:   Each ChannelRow shows avatar strip, topic name, relative timestamp,
//          and latest note preview (implemented in ChannelRow component).
// D-11:   NEW badge dismissed on first tap into the channel.
// D-12:   Sort: most recent note activity first.
// TOPIC-04/D-04: DownloadProgress shown while modelStatus === 'downloading'.
//
// Live data: useLiveQuery from drizzle-orm/expo-sqlite re-renders the list
// reactively whenever rows change in the topics table — no polling required.

import React from 'react';
import { FlatList, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { desc, eq } from 'drizzle-orm';
import { useLiveQuery } from 'drizzle-orm/expo-sqlite';
import { db } from '../src/db/client';
import { topics } from '../src/db/schema';
import { useClassifierStore } from '../src/stores/classifier';
import { ChannelRow } from '../src/components/ChannelRow';
import { DownloadProgress } from '../src/components/DownloadProgress';
import { DebugClassifierTrigger } from '../src/components/DebugClassifierTrigger';
import { Text } from '@/components/ui/text';

// ── Skeleton row ──────────────────────────────────────────────────────────────
// Screen-local skeleton component — inline per CLAUDE.md (not a shared UI primitive)
function SkeletonRow() {
  return (
    <View style={styles.skeletonRow}>
      {/* Avatar strip placeholder */}
      <View style={styles.skeletonAvatar} />
      <View style={styles.skeletonContent}>
        <View style={[styles.skeletonLine, styles.skeletonTitle]} />
        <View style={[styles.skeletonLine, styles.skeletonPreview]} />
      </View>
    </View>
  );
}

// ── Discovering Topics skeleton ───────────────────────────────────────────────
// Shown when modelStatus is not 'ready' (D-02).
// Includes DownloadProgress when modelStatus === 'downloading' (D-04 / TOPIC-04).
function DiscoveringTopicsSkeleton() {
  return (
    <View style={styles.skeletonContainer}>
      {/* TEMPORARY dev trigger (remove in 01-04) — lets you start the download/init before ready */}
      <DebugClassifierTrigger />
      <Text variant="h4" style={styles.discoveringText}>Discovering topics…</Text>
      <Text variant="muted" style={styles.discoveringSubtext}>
        The on-device LLM is warming up and will start classifying notes.
      </Text>
      {/* D-04/TOPIC-04: visible download progress bar while model is downloading */}
      <DownloadProgress />
      {/* 4 placeholder skeleton rows per D-02 */}
      <SkeletonRow />
      <SkeletonRow />
      <SkeletonRow />
      <SkeletonRow />
    </View>
  );
}

// ── Channel list screen ───────────────────────────────────────────────────────
export default function ChannelListScreen() {
  const modelStatus = useClassifierStore((s) => s.modelStatus);
  const router = useRouter();

  // CHAN-01 / D-12: Live query — sorted by lastActivityAt DESC.
  // useLiveQuery from drizzle-orm/expo-sqlite re-renders on any table change.
  const { data: channels } = useLiveQuery(
    db.select().from(topics).orderBy(desc(topics.lastActivityAt))
  );

  // D-02: Show "Discovering topics…" skeleton while LLM is not ready.
  // Includes 'idle', 'downloading', and 'initialising' states.
  if (modelStatus !== 'ready') {
    return <DiscoveringTopicsSkeleton />;
  }

  return (
    <FlatList
      data={channels ?? []}
      keyExtractor={(item) => String(item.id)}
      renderItem={({ item }) => (
        <ChannelRow
          channel={{
            id: item.id,
            name: item.name,
            lastActivityAt: item.lastActivityAt,
            previewText: item.previewText ?? null,
            recentAuthorIds: item.recentAuthorIds ?? null,
            isNew: item.isNew,
          }}
          onPress={() => {
            // D-11: Dismiss the NEW badge on first tap into the channel
            if (item.isNew) {
              db.update(topics)
                .set({ isNew: false })
                .where(eq(topics.id, item.id))
                .run();
            }
            // Navigate to the channel feed (CHAN-02)
            router.push({ pathname: '/channel/[id]', params: { id: item.id } });
          }}
        />
      )}
      contentContainerStyle={channels?.length === 0 ? styles.emptyList : undefined}
      ListHeaderComponent={<DebugClassifierTrigger />}
      ListEmptyComponent={
        <View style={styles.emptyContainer}>
          <Text variant="muted" style={styles.emptyText}>
            No topics discovered yet. Notes are being classified…
          </Text>
        </View>
      }
    />
  );
}

const styles = StyleSheet.create({
  // Skeleton styles
  skeletonContainer: {
    flex: 1,
    paddingHorizontal: 16,
    paddingTop: 24,
  },
  discoveringText: {
    marginBottom: 8,
  },
  discoveringSubtext: {
    marginBottom: 16,
    lineHeight: 20,
  },
  skeletonRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#f0f0f0',
  },
  skeletonAvatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#e8e8e8',
    marginRight: 12,
  },
  skeletonContent: {
    flex: 1,
    gap: 8,
  },
  skeletonLine: {
    backgroundColor: '#e8e8e8',
    borderRadius: 4,
    height: 12,
  },
  skeletonTitle: {
    width: '60%',
  },
  skeletonPreview: {
    width: '85%',
  },
  // Empty list styles
  emptyList: {
    flex: 1,
  },
  emptyContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 32,
  },
  emptyText: {
    textAlign: 'center',
    lineHeight: 22,
  },
});
