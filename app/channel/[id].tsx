// app/channel/[id].tsx
// Channel feed screen — Expo Router dynamic route.
//
// CHAN-02: Lists notes for a specific topic in chronological order (createdAt ASC).
// T-03-01: Route param [id] parsed as integer via parseInt(id, 10) before the
//          Drizzle eq() call — no string interpolation into SQL (threat model).
//
// This screen renders a minimal note row (pubkey, content, timestamp) as a
// placeholder. Plan 05 will replace the row renderer with a threaded NoteCard.

import React, { useEffect, useState } from 'react';
import { FlatList, StyleSheet, View } from 'react-native';
import { Stack, useLocalSearchParams } from 'expo-router';
import { asc, eq } from 'drizzle-orm';
import { useLiveQuery } from 'drizzle-orm/expo-sqlite';
import { db } from '../../src/db/client';
import { notes, topics } from '../../src/db/schema';
import { formatRelativeTime } from '../../src/lib/time';
import { Text } from '@/components/ui/text';

// ── Minimal note row ──────────────────────────────────────────────────────────
// Placeholder row for plan 05's NoteCard upgrade.
// Shows: shortened pubkey + content + relative timestamp.

interface NoteRowItem {
  id: string;
  pubkey: string;
  content: string;
  createdAt: Date;
}

function NoteRow({ item }: { item: NoteRowItem }) {
  return (
    <View style={styles.noteRow}>
      {/* Pubkey short — first 8 hex chars as author identifier */}
      <Text variant="small" style={styles.notePubkey}>
        {item.pubkey.slice(0, 8)}…
      </Text>
      {/* Note content */}
      <Text style={styles.noteContent}>{item.content}</Text>
      {/* Relative timestamp */}
      <Text variant="muted" style={styles.noteTimestamp}>
        {formatRelativeTime(item.createdAt)}
      </Text>
    </View>
  );
}

// ── Channel feed screen ───────────────────────────────────────────────────────

export default function ChannelFeedScreen() {
  // T-03-01: read route param — parseInt coerces to integer before SQL use
  const { id } = useLocalSearchParams<{ id: string }>();
  const topicId = parseInt(id, 10);

  // Fetch topic name for the screen header
  const [topicName, setTopicName] = useState<string>('Channel');
  useEffect(() => {
    if (isNaN(topicId)) return;
    const row = db
      .select({ name: topics.name })
      .from(topics)
      .where(eq(topics.id, topicId))
      .get();
    if (row?.name) {
      setTopicName(row.name);
    }
  }, [topicId]);

  // CHAN-02: Live query — notes for this topic, chronological order (createdAt ASC).
  // useLiveQuery re-renders as new classified notes are written to the notes table.
  const { data: feedNotes } = useLiveQuery(
    db
      .select()
      .from(notes)
      .where(eq(notes.topicId, topicId))
      .orderBy(asc(notes.createdAt)),
    [topicId]
  );

  return (
    <>
      {/* Set screen header title to the topic name */}
      <Stack.Screen options={{ title: topicName }} />

      <FlatList
        data={feedNotes ?? []}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => (
          <NoteRow
            item={{
              id: item.id,
              pubkey: item.pubkey,
              content: item.content,
              createdAt: item.createdAt,
            }}
          />
        )}
        contentContainerStyle={feedNotes?.length === 0 ? styles.emptyList : undefined}
        ListEmptyComponent={
          <View style={styles.emptyContainer}>
            <Text variant="muted" style={styles.emptyText}>
              No notes in this channel yet.
            </Text>
          </View>
        }
      />
    </>
  );
}

const styles = StyleSheet.create({
  noteRow: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#f0f0f0',
    gap: 4,
  },
  notePubkey: {
    fontFamily: 'monospace',
    color: '#555',
  },
  noteContent: {
    lineHeight: 20,
  },
  noteTimestamp: {
    textAlign: 'right',
  },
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
  },
});
