// app/index.tsx
// Channel list screen — the entry point of the app.
//
// Phase 1 (plan 01-01): Renders the "Discovering topics…" skeleton while the LLM
//   is warming up (modelStatus is not 'ready'). When ready, renders an empty
//   FlatList placeholder (real channel rows wired in plan 01-04).
//
// Design decisions: D-01, D-02, D-12
// Source: RESEARCH.md Architecture Diagram, PATTERNS.md index.tsx pattern
import React from 'react';
import {
  View,
  Text,
  FlatList,
  StyleSheet,
} from 'react-native';
import { useClassifierStore } from '../src/stores/classifier';

// ── Skeleton row ──────────────────────────────────────────────────────────────
// Screen-local skeleton component (not a shared UI component per CLAUDE.md
// "inline React Native View/Text for the skeleton is acceptable as it is screen-local")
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
// Shown when modelStatus is not 'ready' (D-02)
function DiscoveringTopicsSkeleton() {
  return (
    <View style={styles.skeletonContainer}>
      <Text style={styles.discoveringText}>Discovering topics…</Text>
      <Text style={styles.discoveringSubtext}>
        The on-device LLM is warming up and will start classifying notes.
      </Text>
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

  // D-02: Show "Discovering topics…" skeleton while LLM is not ready
  // (includes idle, downloading, and initialising states)
  if (modelStatus !== 'ready') {
    return <DiscoveringTopicsSkeleton />;
  }

  // modelStatus === 'ready': render empty FlatList placeholder
  // Real channel rows are wired in plan 01-04 (Drizzle live query + ChannelRow component)
  return (
    <FlatList
      data={[]}
      keyExtractor={(item: never) => String(item)}
      renderItem={() => null}
      contentContainerStyle={styles.emptyList}
      ListEmptyComponent={
        <View style={styles.emptyContainer}>
          <Text style={styles.emptyText}>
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
    fontSize: 22,
    fontWeight: '700',
    marginBottom: 8,
    color: '#111',
  },
  discoveringSubtext: {
    fontSize: 14,
    color: '#666',
    marginBottom: 24,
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
    fontSize: 15,
    color: '#999',
    textAlign: 'center',
    lineHeight: 22,
  },
});
