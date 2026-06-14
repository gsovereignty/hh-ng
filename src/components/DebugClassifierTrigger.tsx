// src/components/DebugClassifierTrigger.tsx
//
// ⚠️ TEMPORARY DEV-ONLY COMPONENT — REMOVE WHEN PLAN 01-04 LANDS.
//
// Phase 1 plan 01-02 ships the LLM pipeline, but the real driver (relay ingestion
// → enqueueForClassification) is plan 01-04, which has not run yet. With nothing
// calling start() or enqueueForClassification, there is no way to exercise the
// pipeline on a device. This panel is the "temporary dev trigger" the 01-02
// checkpoint refers to:
//   • "Download model & init" → useModelDownload().start()
//   • "Classify sample note"  → enqueueForClassification(<fake kind-1 event>)
//   • Live counts of topics/notes so you can watch rows appear in SQLite.
//
// Delete this file and its <DebugClassifierTrigger/> mounts in app/index.tsx once
// plan 01-04 wires live relay ingestion.

import React from 'react';
import { Pressable, View, StyleSheet } from 'react-native';
import { count } from 'drizzle-orm';
import { useLiveQuery } from 'drizzle-orm/expo-sqlite';
import type { NDKEvent } from '@nostr-dev-kit/ndk-mobile';
import { db } from '../db/client';
import { topics, notes } from '../db/schema';
import { useClassifierStore } from '../stores/classifier';
import { useModelDownload } from '../hooks/useModelDownload';
import { enqueueForClassification } from '../llm/queue';
import { Text } from '@/components/ui/text';

// A few varied sample notes so you can see (a) a brand-new topic created and
// (b) a second note reuse an existing topic (D-08/D-09 dedup behaviour).
const SAMPLE_NOTES = [
  'Just set up my first Lightning node on a Raspberry Pi — routing fees are wild!',
  'Anyone else following the new NIP for private group messaging? Big if it lands.',
  'Lightning channel rebalancing finally clicked for me after months of confusion.',
  'Trying out a local LLM for code review on my laptop. Surprisingly usable offline.',
];

/** Build a minimal object that satisfies the fields enqueueForClassification reads. */
function makeFakeEvent(content: string, index: number): NDKEvent {
  const createdAt = Math.floor(Date.now() / 1000);
  const id = `debug-${createdAt}-${index}`;
  const pubkey = `debugpubkey${String(index).padStart(2, '0')}`.padEnd(64, '0');
  return {
    content,
    id,
    pubkey,
    created_at: createdAt,
    rawEvent: () => ({
      id,
      pubkey,
      content,
      created_at: createdAt,
      kind: 1,
      tags: [],
      sig: '',
    }),
  } as unknown as NDKEvent;
}

export function DebugClassifierTrigger() {
  const modelStatus = useClassifierStore((s) => s.modelStatus);
  const queueLength = useClassifierStore((s) => s.queueLength);
  const isClassifying = useClassifierStore((s) => s.isClassifying);
  const downloadProgress = useClassifierStore((s) => s.downloadProgress);
  const { start } = useModelDownload();
  const nextNote = React.useRef(0);

  const { data: topicCount } = useLiveQuery(db.select({ c: count() }).from(topics));
  const { data: noteCount } = useLiveQuery(db.select({ c: count() }).from(notes));

  const classifyOne = () => {
    const i = nextNote.current % SAMPLE_NOTES.length;
    enqueueForClassification(makeFakeEvent(SAMPLE_NOTES[i], nextNote.current));
    nextNote.current += 1;
  };

  return (
    <View style={styles.panel}>
      <Text variant="small" style={styles.title}>
        🛠 DEBUG — LLM pipeline (temporary, remove in 01-04)
      </Text>
      <Text variant="muted" style={styles.line}>
        status: {modelStatus}
        {modelStatus === 'downloading' ? ` (${Math.round(downloadProgress * 100)}%)` : ''}
        {'  ·  '}queue: {queueLength}
        {'  ·  '}{isClassifying ? 'classifying…' : 'idle'}
      </Text>
      <Text variant="muted" style={styles.line}>
        DB: {topicCount?.[0]?.c ?? 0} topics · {noteCount?.[0]?.c ?? 0} notes
      </Text>

      <Pressable
        onPress={start}
        disabled={modelStatus === 'downloading' || modelStatus === 'initialising'}
        style={[styles.btn, (modelStatus === 'downloading' || modelStatus === 'initialising') && styles.btnDisabled]}
      >
        <Text style={styles.btnText}>
          {modelStatus === 'ready' ? '✓ Model ready' : '1) Download model & init'}
        </Text>
      </Pressable>

      <Pressable
        onPress={classifyOne}
        disabled={modelStatus !== 'ready'}
        style={[styles.btn, modelStatus !== 'ready' && styles.btnDisabled]}
      >
        <Text style={styles.btnText}>2) Classify sample note</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  panel: {
    margin: 12,
    padding: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#f59e0b',
    backgroundColor: '#fffbeb',
    gap: 6,
  },
  title: { fontWeight: '700', color: '#92400e' },
  line: { color: '#92400e' },
  btn: {
    marginTop: 4,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 6,
    backgroundColor: '#2563eb',
    alignItems: 'center',
  },
  btnDisabled: { backgroundColor: '#9ca3af' },
  btnText: { color: '#ffffff', fontWeight: '600' },
});
