# Phase 1: Core Pipeline - Pattern Map

**Mapped:** 2026-06-14
**Files analyzed:** 18 new files
**Analogs found:** 0 / 18 — Greenfield project. All patterns sourced from RESEARCH.md verified code examples.

---

## File Classification

| New File | Role | Data Flow | Closest Analog | Match Quality |
|----------|------|-----------|----------------|---------------|
| `app/_layout.tsx` | provider/config | request-response | Greenfield — no existing analog | none |
| `app/index.tsx` | component/screen | CRUD (read) | Greenfield — no existing analog | none |
| `app/channel/[id].tsx` | component/screen | CRUD (read) | Greenfield — no existing analog | none |
| `src/db/schema.ts` | model | CRUD | Greenfield — no existing analog | none |
| `src/db/client.ts` | config/utility | request-response | Greenfield — no existing analog | none |
| `src/llm/classifier.ts` | service | request-response | Greenfield — no existing analog | none |
| `src/llm/prompt.ts` | utility | transform | Greenfield — no existing analog | none |
| `src/llm/queue.ts` | service | event-driven | Greenfield — no existing analog | none |
| `src/nostr/ndk.ts` | config/service | request-response | Greenfield — no existing analog | none |
| `src/nostr/nip10.ts` | utility | transform | Greenfield — no existing analog | none |
| `src/stores/classifier.ts` | store | event-driven | Greenfield — no existing analog | none |
| `src/stores/ui.ts` | store | event-driven | Greenfield — no existing analog | none |
| `src/components/ChannelRow.tsx` | component | request-response | Greenfield — no existing analog | none |
| `src/components/NoteCard.tsx` | component | request-response | Greenfield — no existing analog | none |
| `src/components/NoteContent.tsx` | component | transform | Greenfield — no existing analog | none |
| `src/components/ThreadedFeed.tsx` | component | CRUD (read) | Greenfield — no existing analog | none |
| `drizzle.config.ts` | config | — | Greenfield — no existing analog | none |
| `app.config.ts` | config | — | Greenfield — no existing analog | none |

---

## Pattern Assignments

All patterns are sourced from RESEARCH.md verified examples (extracted from npm-packed library source and official docs). Planner must use these directly — there are no in-codebase analogs.

---

### `app/_layout.tsx` (provider/config, request-response)

**Pattern source:** RESEARCH.md Pattern 1 (NDK Bootstrap), Pattern 7 (Migration Setup)
**Responsibility:** Root layout — bootstraps NDK, runs Drizzle migrations, initialises LLM context, renders Expo Router `<Stack />`.

**Full file pattern:**
```typescript
// app/_layout.tsx
import NDK from '@nostr-dev-kit/ndk-mobile';
import { NDKHeadless, NDKCacheAdapterSqlite } from '@nostr-dev-kit/ndk-mobile';
import { openDatabaseSync } from 'expo-sqlite';
import { Stack } from 'expo-router';
import { useMigrations } from 'drizzle-orm/expo-sqlite/migrator';
import migrations from '../drizzle/migrations';
import { db } from '../src/db/client';
import { initClassifier } from '../src/llm/classifier';

// Initialised once at module scope — not inside the component
const cacheAdapter = new NDKCacheAdapterSqlite('ndk-cache');
cacheAdapter.initialize(); // MUST be called before NDKHeadless renders

const PRESET_RELAYS = [
  'wss://relay.damus.io',
  'wss://relay.nostr.band',
  'wss://nos.lol',
  'wss://relay.primal.net',
];

function DatabaseProvider({ children }: { children: React.ReactNode }) {
  const { success, error } = useMigrations(db, migrations);
  if (!success) return <LoadingScreen message="Initialising database…" />;
  return <>{children}</>;
}

export default function RootLayout() {
  return (
    <DatabaseProvider>
      <NDKHeadless
        ndk={{
          explicitRelayUrls: PRESET_RELAYS,
          cacheAdapter,
        }}
      />
      <Stack />
    </DatabaseProvider>
  );
}
```

**Critical ordering constraint:** `cacheAdapter.initialize()` must be called synchronously before the component renders. If called inside `useEffect`, NDKHeadless may receive an uninitialised adapter. (RESEARCH.md Pitfall 7)

**LLM context lifecycle:** `initClassifier()` should be triggered after model download is confirmed — not in `_layout.tsx` directly, but from the model download hook in the channel list screen. Release context in a root-level `useEffect` cleanup to prevent hot-reload memory leaks. (RESEARCH.md Pitfall 4)

---

### `app/index.tsx` (component/screen, CRUD read)

**Pattern source:** RESEARCH.md Architecture Diagram, D-01, D-02, D-10, D-11, D-12
**Responsibility:** Channel list screen. Queries Drizzle `topics` table sorted by `lastActivityAt DESC`. Shows loading skeleton while LLM warms up. Navigates to `channel/[id]` on tap.

**Core query pattern:**
```typescript
// app/index.tsx
import { useEffect, useState } from 'react';
import { FlatList } from 'react-native';
import { useRouter } from 'expo-router';
import { db } from '../src/db/client';
import { topics } from '../src/db/schema';
import { desc } from 'drizzle-orm';
import { ChannelRow } from '../src/components/ChannelRow';
import { useClassifierStore } from '../src/stores/classifier';

export default function ChannelListScreen() {
  const [channels, setChannels] = useState([]);
  const modelStatus = useClassifierStore(s => s.modelStatus);
  const router = useRouter();

  useEffect(() => {
    // Live query — re-run when topics table changes
    const rows = db.select().from(topics).orderBy(desc(topics.lastActivityAt)).all();
    setChannels(rows);
    // TODO: subscribe to Drizzle live query or poll on a short interval
  }, []);

  if (modelStatus === 'downloading' || modelStatus === 'initialising') {
    return <DiscoveringTopicsSkeleton />;  // D-02
  }

  return (
    <FlatList
      data={channels}
      keyExtractor={item => String(item.id)}
      renderItem={({ item }) => (
        <ChannelRow
          channel={item}
          onPress={() => {
            // D-11: dismiss NEW badge on tap
            router.push(`/channel/${item.id}`);
          }}
        />
      )}
    />
  );
}
```

**Subscription placement:** The kind 1 subscription (`useSubscribe`) should be instantiated in a persistent component rendered inside `_layout.tsx` (or a `NostrIngestion` component inside the root layout), not in `index.tsx`. This ensures ingestion continues when the user navigates to a channel feed. (RESEARCH.md Pattern 2)

---

### `app/channel/[id].tsx` (component/screen, CRUD read)

**Pattern source:** RESEARCH.md CHAN-02, NOTE-01–03, D-13, D-14, D-15
**Responsibility:** Channel feed screen. Queries notes by `topicId`, renders in `ThreadedFeed`. Expo Router dynamic route — `id` param is the integer topic id.

**Route and query pattern:**
```typescript
// app/channel/[id].tsx
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { db } from '../../src/db/client';
import { notes } from '../../src/db/schema';
import { eq, asc } from 'drizzle-orm';
import { ThreadedFeed } from '../../src/components/ThreadedFeed';

export default function ChannelFeedScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [feedNotes, setFeedNotes] = useState([]);

  useEffect(() => {
    const rows = db
      .select()
      .from(notes)
      .where(eq(notes.topicId, parseInt(id, 10)))
      .orderBy(asc(notes.createdAt))
      .all();
    setFeedNotes(rows);
  }, [id]);

  return <ThreadedFeed notes={feedNotes} />;
}
```

---

### `src/db/schema.ts` (model, CRUD)

**Pattern source:** RESEARCH.md Pattern 6 (Drizzle Schema) — fully verified from Drizzle ORM docs.

**Full schema:**
```typescript
// src/db/schema.ts
import { sqliteTable, integer, text, index } from 'drizzle-orm/sqlite-core';

export const topics = sqliteTable('topics', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  name: text('name').notNull().unique(),
  lastActivityAt: integer('last_activity_at', { mode: 'timestamp' }).notNull(),
  previewText: text('preview_text'),
  recentAuthorIds: text('recent_author_ids'), // JSON array string
  isNew: integer('is_new', { mode: 'boolean' }).notNull().default(true), // D-11
}, (t) => [
  index('topics_last_activity_idx').on(t.lastActivityAt),
]);

export const notes = sqliteTable('notes', {
  id: text('id').primaryKey(),              // Nostr event ID (hex)
  topicId: integer('topic_id').references(() => topics.id),
  pubkey: text('pubkey').notNull(),
  content: text('content').notNull(),
  createdAt: integer('created_at', { mode: 'timestamp' }).notNull(),
  rootEventId: text('root_event_id'),
  replyToEventId: text('reply_to_event_id'),
  replyDepth: integer('reply_depth').notNull().default(0),
  rawEvent: text('raw_event').notNull(),    // JSON stringified NDKEvent
}, (t) => [
  index('notes_topic_created_idx').on(t.topicId, t.createdAt),
  index('notes_root_idx').on(t.rootEventId),
]);

export const profiles = sqliteTable('profiles', {
  pubkey: text('pubkey').primaryKey(),
  name: text('name'),
  displayName: text('display_name'),
  picture: text('picture'),
  about: text('about'),
  nip05: text('nip05'),
  cachedAt: integer('cached_at', { mode: 'timestamp' }),
});
```

**Note:** The `profiles` table is optional in Phase 1. `useProfile(pubkey)` from ndk-hooks reads from NDK's own `NDKCacheAdapterSqlite`. Only add a Drizzle `profiles` table if cross-topic profile queries are needed. (RESEARCH.md Open Question 4)

---

### `src/db/client.ts` (config/utility, request-response)

**Pattern source:** RESEARCH.md Pattern 6 + Drizzle docs.

```typescript
// src/db/client.ts
import { openDatabaseSync } from 'expo-sqlite';
import { drizzle } from 'drizzle-orm/expo-sqlite';
import * as schema from './schema';

// Module-level singleton — openDatabaseSync is synchronous
const sqlite = openDatabaseSync('app.db');
export const db = drizzle(sqlite, { schema });
```

**Critical:** This is a separate database from NDK's `ndk-cache.db`. The two SQLite files coexist independently in `documentDirectory`. Never pass this `db` instance to `NDKCacheAdapterSqlite`.

---

### `src/llm/classifier.ts` (service, request-response)

**Pattern source:** RESEARCH.md Pattern 3 (llama.rn init) + Pattern 4 (classification call).

```typescript
// src/llm/classifier.ts
import { initLlama, LlamaContext } from 'llama.rn';
import * as FileSystem from 'expo-file-system';
import { buildClassificationPrompt } from './prompt';

const MODEL_FILENAME = 'qwen2.5-0.5b-instruct-q4_k_m.gguf';
export const MODEL_PATH = FileSystem.documentDirectory + MODEL_FILENAME;

// Module-level singleton — never call initLlama twice without releasing
let llamaContext: LlamaContext | null = null;

export async function initClassifier(): Promise<LlamaContext> {
  if (llamaContext) return llamaContext;
  llamaContext = await initLlama({
    model: `file://${MODEL_PATH}`,
    use_mlock: true,
    n_ctx: 1024,
    n_gpu_layers: 99, // All layers to Metal (iOS) / OpenCL (Android Adreno); auto-falls back to CPU
  });
  return llamaContext;
}

export async function releaseClassifier(): Promise<void> {
  if (llamaContext) {
    await llamaContext.release();
    llamaContext = null;
  }
}

export async function classifyNote(
  noteContent: string,
  topicRegistry: string[]
): Promise<string> {
  if (!llamaContext) throw new Error('Classifier not initialised');
  const prompt = buildClassificationPrompt(noteContent, topicRegistry);
  const result = await llamaContext.completion({
    prompt,
    n_predict: 12,
    temperature: 0.1,
    top_k: 10,
    top_p: 0.9,
    stop: ['\n', '<|im_end|>', '<|endoftext|>'],
  });
  return result.text.trim();
}
```

**Anti-pattern:** Never call `classifyNote` inside a render cycle. It must only be called from the background queue worker. (RESEARCH.md Anti-Patterns)

---

### `src/llm/prompt.ts` (utility, transform)

**Pattern source:** RESEARCH.md Pattern 4 (Classification Prompt Design).

```typescript
// src/llm/prompt.ts

// Registry truncation: last 80 by lastActivityAt DESC (resolved discretion item)
const MAX_REGISTRY_TOPICS = 80;

export function buildClassificationPrompt(
  noteContent: string,
  topicRegistry: string[]
): string {
  // Truncate registry to most recent 80 topics to stay within n_ctx: 1024 budget
  const registrySlice = topicRegistry.slice(-MAX_REGISTRY_TOPICS);
  const registryList = registrySlice.length > 0
    ? registrySlice.join('\n')
    : '(empty — this is the first note)';

  // Security: truncate note content to 400 chars, strip null bytes (RESEARCH.md Security)
  const safeContent = noteContent
    .replace(/\0/g, '')
    .slice(0, 400);

  // Note content placed AFTER all instructions to mitigate prompt injection (RESEARCH.md Security)
  return `You are a topic classifier. Assign the note below to exactly ONE topic.

EXISTING TOPICS:
${registryList}

RULES:
1. If the note fits an existing topic, return EXACTLY that topic name.
2. If no existing topic fits, invent a new specific topic name (2–4 words, e.g. "Bitcoin Lightning", "Nostr Protocol Dev", "AI Coding Tools").
3. Return ONLY the topic name. No explanation. No punctuation. No quotes.

NOTE:
${safeContent}

TOPIC:`;
}
```

**Context window budget** (n_ctx: 1024):
- System prompt overhead: ~80 tokens
- Registry (80 topics × ~4 tokens): ~320 tokens
- Note content (400 chars): ~100 tokens
- Total input: ~500 tokens — leaves ~500 tokens headroom. Safe.

---

### `src/llm/queue.ts` (service, event-driven)

**Pattern source:** RESEARCH.md Pattern 8 (Classification Queue Worker).
**Drop policy:** Drop OLDEST — preserves freshness for the channel list sort (D-12). (Resolved discretion item)

```typescript
// src/llm/queue.ts
import { NDKEvent } from '@nostr-dev-kit/ndk-mobile';
import { classifyNote } from './classifier';
import { db } from '../db/client';
import { topics, notes } from '../db/schema';
import { eq } from 'drizzle-orm';
import { classifierStore } from '../stores/classifier';

const MAX_QUEUE_SIZE = 500;
const queue: NDKEvent[] = [];
let isProcessing = false;

export function enqueueForClassification(event: NDKEvent): void {
  if (queue.length >= MAX_QUEUE_SIZE) {
    queue.shift(); // drop oldest — keep freshness
  }
  queue.push(event);
  classifierStore.getState().setQueueLength(queue.length);
  if (!isProcessing) {
    processQueue();
  }
}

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
      console.error('[queue] classification failed', e);
      // Continue processing — one failure must not stall the queue
    }
    // Yield to JS event loop to avoid starving UI thread
    await new Promise(resolve => setImmediate(resolve));
  }

  isProcessing = false;
  classifierStore.getState().setIsClassifying(false);
}

async function classifyAndPersist(event: NDKEvent): Promise<void> {
  // Load current topic registry (canonical names only)
  const existingTopics = db.select({ name: topics.name }).from(topics).all();
  const registry = existingTopics.map(t => t.name);

  const topicName = await classifyNote(event.content, registry);

  // Upsert topic
  let topicRow = db.select().from(topics).where(eq(topics.name, topicName)).get();
  if (!topicRow) {
    const result = db.insert(topics).values({
      name: topicName,
      lastActivityAt: new Date(event.created_at! * 1000),
      previewText: event.content.slice(0, 60),
      recentAuthorIds: JSON.stringify([event.pubkey]),
      isNew: true, // D-11 NEW badge
    }).returning().get();
    topicRow = result;
  } else {
    db.update(topics)
      .set({
        lastActivityAt: new Date(event.created_at! * 1000),
        previewText: event.content.slice(0, 60),
      })
      .where(eq(topics.name, topicName))
      .run();
  }

  // Insert note (ignore duplicate event IDs)
  db.insert(notes)
    .values({
      id: event.id!,
      topicId: topicRow!.id,
      pubkey: event.pubkey,
      content: event.content,
      createdAt: new Date(event.created_at! * 1000),
      replyDepth: 0, // computed by nip10 helper before enqueue
      rawEvent: JSON.stringify(event.rawEvent()),
    })
    .onConflictDoNothing()
    .run();
}
```

---

### `src/nostr/ndk.ts` (config/service, request-response)

**Pattern source:** RESEARCH.md Pattern 1 (NDK Bootstrap). NDK instance construction lives here; `NDKHeadless` rendering lives in `_layout.tsx`.

```typescript
// src/nostr/ndk.ts
// Preset relay list — no user management in Phase 1
export const PRESET_RELAYS = [
  'wss://relay.damus.io',
  'wss://relay.nostr.band',
  'wss://nos.lol',
  'wss://relay.primal.net',
];

// NDK instance is managed internally by NDKHeadless via useNDKInit().
// This file exports the relay list and any relay-related constants.
// For direct NDK access in non-hook contexts, use useNDK() from ndk-mobile.
```

**Note:** There is no explicit NDK singleton to export here — `NDKHeadless` stores the instance in its own Zustand store (`useNDKStore`). All hook-based access goes via `useNDK()` from `@nostr-dev-kit/ndk-mobile`. Module-level access (e.g. from the queue worker) must use `useNDK()` inside a React component — or pass the NDK instance as a parameter.

---

### `src/nostr/nip10.ts` (utility, transform)

**Pattern source:** RESEARCH.md Pattern 9 (NIP-10 Thread Parsing) + D-15 cross-topic parent fetch.

```typescript
// src/nostr/nip10.ts
import * as nip10 from 'nostr-tools/nip10';

export interface ThreadRefs {
  rootId: string | null;
  replyToId: string | null;
  mentionIds: string[];
}

export function parseThreadRefs(rawEventJson: string): ThreadRefs {
  const event = JSON.parse(rawEventJson);
  const refs = nip10.parse(event);
  return {
    rootId: refs.root?.id ?? null,
    replyToId: refs.reply?.id ?? null,
    mentionIds: refs.mentions.map(m => m.id),
  };
}

export function computeReplyDepth(rootId: string | null, replyToId: string | null): number {
  // Depth 0 = top-level post (no rootId)
  // Depth 1 = direct reply to root
  // Depth 2+ = nested reply (rootId and replyToId differ)
  if (!rootId) return 0;
  if (rootId === replyToId) return 1;
  return 2; // Phase 1: depth 2 for all deeper nesting; visual cap at 3 (D-14)
}
```

**D-15 cross-topic parent fetch pattern:**
```typescript
// Inside a React component — uses NDK hook
import { useNDK } from '@nostr-dev-kit/ndk-mobile';

async function fetchParentNote(replyToId: string) {
  const { ndk } = useNDK();
  // ASSUMED pattern — NDK event fetch by ID
  const parentEvent = await ndk.fetchEvent({ ids: [replyToId] });
  return parentEvent;
}
```

---

### `src/stores/classifier.ts` (store, event-driven)

**Pattern source:** RESEARCH.md Architecture Map — Zustand for model status and queue state. Uses Zustand v5 syntax.

```typescript
// src/stores/classifier.ts
import { create } from 'zustand';

type ModelStatus = 'idle' | 'downloading' | 'initialising' | 'ready' | 'error';

interface ClassifierState {
  modelStatus: ModelStatus;
  queueLength: number;
  isClassifying: boolean;
  downloadProgress: number; // 0–1
  setModelStatus: (status: ModelStatus) => void;
  setQueueLength: (len: number) => void;
  setIsClassifying: (v: boolean) => void;
  setDownloadProgress: (v: number) => void;
}

export const useClassifierStore = create<ClassifierState>((set) => ({
  modelStatus: 'idle',
  queueLength: 0,
  isClassifying: false,
  downloadProgress: 0,
  setModelStatus: (status) => set({ modelStatus: status }),
  setQueueLength: (len) => set({ queueLength: len }),
  setIsClassifying: (v) => set({ isClassifying: v }),
  setDownloadProgress: (v) => set({ downloadProgress: v }),
}));

// Named export for non-hook access (queue worker)
export const classifierStore = useClassifierStore;
```

---

### `src/stores/ui.ts` (store, event-driven)

**Pattern source:** RESEARCH.md Architecture Map — Zustand for UI state.

```typescript
// src/stores/ui.ts
import { create } from 'zustand';

interface UIState {
  activeChannelId: number | null;
  setActiveChannelId: (id: number | null) => void;
}

export const useUIStore = create<UIState>((set) => ({
  activeChannelId: null,
  setActiveChannelId: (id) => set({ activeChannelId: id }),
}));
```

---

### `src/components/ChannelRow.tsx` (component, request-response)

**Pattern source:** RESEARCH.md D-10 (row contents), D-11 (NEW badge), D-12 (sort order implied).

```typescript
// src/components/ChannelRow.tsx — follow shadcn component patterns (CLAUDE.md)
import { View, Text, Pressable } from 'react-native';
import { useProfile } from '@nostr-dev-kit/ndk-mobile';

interface ChannelRowProps {
  channel: {
    id: number;
    name: string;
    lastActivityAt: Date;
    previewText: string | null;
    recentAuthorIds: string | null; // JSON array
    isNew: boolean;
  };
  onPress: () => void;
}

export function ChannelRow({ channel, onPress }: ChannelRowProps) {
  const authorIds: string[] = channel.recentAuthorIds
    ? JSON.parse(channel.recentAuthorIds)
    : [];

  return (
    <Pressable onPress={onPress}>
      <View>
        {/* D-10: 3–4 most recent author avatars */}
        <AvatarStrip pubkeys={authorIds.slice(0, 4)} />
        {/* D-11: NEW badge */}
        {channel.isNew && <NewBadge />}
        <Text>{channel.name}</Text>
        <Text>{formatRelativeTime(channel.lastActivityAt)}</Text>
        <Text numberOfLines={1}>{channel.previewText ?? ''}</Text>
      </View>
    </Pressable>
  );
}
```

**UI library constraint (CLAUDE.md):** Use existing shadcn components for all UI primitives — do not create new components for badges, avatars, or text elements.

---

### `src/components/NoteCard.tsx` (component, request-response)

**Pattern source:** RESEARCH.md NOTE-01, PROF-02, D-13.

```typescript
// src/components/NoteCard.tsx
import { View, Text, Image } from 'react-native';
import { useProfile } from '@nostr-dev-kit/ndk-mobile';
import { NoteContent } from './NoteContent';

interface NoteCardProps {
  pubkey: string;
  content: string;
  createdAt: Date;
  replyDepth: number; // D-13/D-14: 0–3 (capped)
}

export function NoteCard({ pubkey, content, createdAt, replyDepth }: NoteCardProps) {
  const profile = useProfile(pubkey); // PROF-02 — from NDK cache

  const indentLevel = Math.min(replyDepth, 3); // D-14 cap

  return (
    <View style={{ paddingLeft: indentLevel * 16 }}>
      {/* D-13: connecting line indicator for replies */}
      {replyDepth > 0 && <ReplyIndicator />}
      <Image source={{ uri: profile?.picture }} />
      <Text>{profile?.displayName ?? profile?.name ?? pubkey.slice(0, 8)}</Text>
      <Text>{formatRelativeTime(createdAt)}</Text>
      <NoteContent content={content} />
    </View>
  );
}
```

---

### `src/components/NoteContent.tsx` (component, transform)

**Pattern source:** RESEARCH.md NOTE-02 (tappable links, inline images).

```typescript
// src/components/NoteContent.tsx
import { Text, Linking, Image } from 'react-native';

const URL_REGEX = /https?:\/\/[^\s]+/g;
const IMAGE_REGEX = /https?:\/\/[^\s]+\.(jpg|jpeg|png|gif|webp)(\?[^\s]*)?/gi;

interface NoteContentProps {
  content: string;
}

export function NoteContent({ content }: NoteContentProps) {
  // Split content into text segments and URL segments
  // Render image URLs as <Image />, other URLs as tappable <Text>
  // NOTE-02: Linking.openURL for non-image links
  return (
    <Text>
      {parseContentSegments(content).map((segment, i) => {
        if (segment.type === 'image') {
          return <Image key={i} source={{ uri: segment.url }} />;
        }
        if (segment.type === 'link') {
          return (
            <Text key={i} onPress={() => Linking.openURL(segment.url)}>
              {segment.url}
            </Text>
          );
        }
        return <Text key={i}>{segment.text}</Text>;
      })}
    </Text>
  );
}
```

---

### `src/components/ThreadedFeed.tsx` (component, CRUD read)

**Pattern source:** RESEARCH.md D-13, D-14, D-15.

```typescript
// src/components/ThreadedFeed.tsx
import { FlatList } from 'react-native';
import { NoteCard } from './NoteCard';

interface ThreadedFeedProps {
  notes: Array<{
    id: string;
    pubkey: string;
    content: string;
    createdAt: Date;
    replyDepth: number;
    replyToEventId: string | null;
  }>;
}

export function ThreadedFeed({ notes }: ThreadedFeedProps) {
  // D-13: flat chronological list with visual indentation
  // D-14: replyDepth capped at 3 visually (NoteCard enforces the cap)
  return (
    <FlatList
      data={notes}
      keyExtractor={item => item.id}
      renderItem={({ item }) => (
        <NoteCard
          pubkey={item.pubkey}
          content={item.content}
          createdAt={item.createdAt}
          replyDepth={item.replyDepth}
          // D-15: cross-topic parent fetching handled inside NoteCard
          replyToEventId={item.replyToEventId}
        />
      )}
    />
  );
}
```

---

### `drizzle.config.ts` (config)

**Pattern source:** RESEARCH.md Pattern 7 (Migration Setup).

```typescript
// drizzle.config.ts
import type { Config } from 'drizzle-kit';

export default {
  schema: './src/db/schema.ts',
  out: './drizzle',
  dialect: 'sqlite',
  driver: 'expo',
} satisfies Config;
```

---

### `app.config.ts` (config)

**Pattern source:** RESEARCH.md Pitfall 2 (iOS Metal Entitlements), Pitfall 1 (llama.rn config plugin).

```typescript
// app.config.ts — TypeScript config (not app.json) to avoid ES Module conflicts (Pitfall 1)
import { ExpoConfig, ConfigContext } from 'expo/config';

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: 'Nostr Topic Client',
  slug: 'nostr-topic-client',
  plugins: [
    ['llama.rn', {
      enableEntitlements: true,      // iOS Metal entitlements (Pitfall 2)
      entitlementsProfile: 'production',
      forceCxx20: true,
      enableOpenCL: true,            // Android OpenCL (gracefully falls back to CPU)
    }],
    ['expo-build-properties', {
      android: {
        buildArchs: ['arm64-v8a'],   // arm64 only — excludes 32-bit (RESEARCH.md)
      },
    }],
  ],
});
```

---

### Config files: `metro.config.js` and `babel.config.js`

**Pattern source:** RESEARCH.md Pattern 7 (Migration Setup), Pitfall 3 (SQL bundling).

```javascript
// metro.config.js — MUST add 'sql' or Drizzle migrations fail at runtime (Pitfall 3)
const { getDefaultConfig } = require('expo/metro-config');
const config = getDefaultConfig(__dirname);
config.resolver.sourceExts.push('sql');
module.exports = config;
```

```javascript
// babel.config.js — MUST add inline-import for .sql or migrations fail (Pitfall 3)
module.exports = {
  presets: ['babel-preset-expo'],
  plugins: [['inline-import', { extensions: ['.sql'] }]],
};
```

---

## Shared Patterns

These cross-cutting patterns apply to multiple files. Apply consistently across all relevant files.

### Error Handling
**Apply to:** `src/llm/classifier.ts`, `src/llm/queue.ts`, `src/nostr/ndk.ts`, all screen components
**Pattern:** Every `async` operation wrapped in `try/catch`. Queue worker catches and logs but does not rethrow — one failure must not stall the queue. Screen components surface errors via component state.
```typescript
try {
  await asyncOperation();
} catch (e) {
  console.error('[module] operation failed:', e);
  // Do not rethrow from queue worker — continue processing
  // Rethrow from init functions (let caller handle)
}
```

### Input Sanitisation (Security — RESEARCH.md V5)
**Apply to:** `src/llm/prompt.ts`, any code that passes relay event content to other systems
**Pattern:**
```typescript
// Strip null bytes, truncate to 400 chars before LLM prompt injection
const safeContent = rawContent.replace(/\0/g, '').slice(0, 400);
```

### Stable Filter References for `useSubscribe` (RESEARCH.md Pitfall 6)
**Apply to:** Any component that calls `useSubscribe`
**Pattern:** Define filters and opts outside the component or with `useMemo`. Pass a stable `deps` array.
```typescript
// CORRECT: define outside component or with useMemo
const FILTERS = [{ kinds: [1], limit: 100 }] as const;
const OPTS = { closeOnEose: false } as const;

function NostrIngestion() {
  const { events, eosed } = useSubscribe(FILTERS, OPTS, []);
  // ...
}
```

### Module-Level Singletons
**Apply to:** `src/db/client.ts`, `src/llm/classifier.ts`, `src/nostr/ndk.ts`
**Pattern:** Expensive resources (DB connection, LLM context) are created once at module scope. Never recreate inside a component. Export the singleton instance directly.

### Drizzle Query Pattern
**Apply to:** All files that query SQLite
**Pattern:** Use Drizzle's type-safe query builder exclusively. Never string-interpolate into SQL. Always use parameterised `.where(eq(table.col, value))`.
```typescript
// CORRECT
db.select().from(notes).where(eq(notes.topicId, topicId)).orderBy(asc(notes.createdAt)).all();

// NEVER do this
sqlite.execSync(`SELECT * FROM notes WHERE topic_id = ${topicId}`);
```

### Zustand Store Shape (v5 syntax)
**Apply to:** `src/stores/classifier.ts`, `src/stores/ui.ts`
**Pattern:** `create<State>((set) => ({ ...state, ...actions }))`. Each setter is a direct `set({})` call. No reducers, no slices. Named export of the hook plus a direct store reference for non-hook access.

---

## No Analog Found

All 18 files have no in-codebase analog — this is a greenfield project. The following files have no close pattern even in RESEARCH.md code examples and will require the planner to construct patterns from first principles using the referenced library documentation:

| File | Role | Data Flow | Notes for Planner |
|------|------|-----------|-------------------|
| `src/components/ChannelRow.tsx` | component | request-response | AvatarStrip, NewBadge, relative timestamp formatting are net-new; use shadcn primitives per CLAUDE.md |
| `src/components/NoteContent.tsx` | component | transform | URL/image segment parser is custom logic; no library covers this exact need |
| `src/nostr/ndk.ts` | config | — | NDK instance managed by `NDKHeadless` internals; this file is mostly a constants/relay-list file |

---

## Metadata

**Analog search scope:** Entire project — no source files exist
**Files scanned:** 0 source files (greenfield)
**Pattern extraction date:** 2026-06-14
**Pattern source:** RESEARCH.md verified examples (extracted from npm-packed library source and official docs)
**Key pitfalls embedded:** Pitfalls 1–7 from RESEARCH.md referenced inline in relevant pattern assignments
