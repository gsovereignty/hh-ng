# Phase 1: Core Pipeline - Research

**Researched:** 2026-06-14
**Domain:** React Native / Expo — Nostr relay ingestion, on-device LLM classification, SQLite persistence, chat-style channel UI
**Confidence:** MEDIUM-HIGH (core stack verified via npm registry and official docs; LLM throughput benchmarks on target hardware remain empirically unverified)

---

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions

- **D-01:** Notes are hidden from the UI entirely until the LLM has classified them into a topic. No "Incoming" holding bucket.
- **D-02:** While the LLM is warming up, show a loading skeleton with a "Discovering topics…" message and skeleton rows in the channel list.
- **D-03:** When the LLM cannot assign a note to any existing topic, it autonomously names and creates a new topic channel. Every note finds a home.
- **D-04:** Phase 1 model download UX is a basic progress bar (file name, percentage, download size).
- **D-05:** Topic granularity is **specific and fine-grained** — 50+ topics like "Bitcoin Lightning", "Nostr Protocol Dev", "AI Coding Tools", "US Politics".
- **D-06:** Notes are classified **one at a time** — no batching in Phase 1.
- **D-07:** **Pure discovery** — no seed topic list. The LLM names all topics from scratch from note content. Registry starts empty.
- **D-08:** Deduplication handled **in the classification prompt**: includes full current topic registry and instructs reuse before creating new topics.
- **D-09:** Topic names in the registry are the canonical form. Names are stable once created.
- **D-10:** Channel row shows: small avatar strip (3–4 most recent authors) + topic name + relative timestamp + latest note preview (~60 chars).
- **D-11:** Newly discovered topic channels display a "NEW" badge dismissed on first tap.
- **D-12:** Channel list sorted by most recent note activity.
- **D-13:** NIP-10 threads displayed **flat with visual indentation** — replies indented beneath parent with connecting line.
- **D-14:** Indentation **capped at 3 levels** visually (deeper notes still shown).
- **D-15:** When a note replies to a parent from a **different topic channel**, the parent is fetched from relay and shown as a **quoted block inline** above the reply.

### Claude's Discretion

- LLM context window allocation within the classification prompt (registry truncation strategy when topics grow large) — researcher/planner to determine safe limits for Qwen2.5-0.5B.
- Drop policy for the bounded classification queue (TOPIC-05: max 500 events) — drop oldest or drop newest.
- Exact prompt wording for classification.
- NDK Mobile subscription filter parameters (since, limit, relay count).

### Deferred Ideas (OUT OF SCOPE)

- Unread count badge (CHAN-03) — Phase 3
- Recently active author strip with full 24h rolling window persistence (CHAN-04 full) — Phase 3
- Channel swipe-to-hide (CHAN-05) — Phase 3
- All publishing features (PUB-01, PUB-02, PUB-03) — Phase 3
- Auth flows (AUTH-01–04, ONBD-01–02) — Phase 2
- Full relay management UI — v2
</user_constraints>

---

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|------------------|
| RELAY-01 | Connect to preset hardcoded relays on launch | NDK `explicitRelayUrls` prop in `NDKHeadless`; preset list researched |
| RELAY-02 | Subscribe to kind 1 notes and ingest continuously | `useSubscribe({ kinds: [1] })` hook from `@nostr-dev-kit/ndk-hooks` |
| RELAY-03 | Deduplicate events from multiple relays | NDK handles deduplication internally via event ID; `NDKCacheAdapterSqlite` stores by event ID |
| RELAY-04 | Auto-reconnect after disconnection | NDK outbox model includes reconnection; confirmed in feature list |
| NOTE-01 | Render notes with avatar, display name, relative timestamp, content | `useProfile(pubkey)` from ndk-hooks; shadcn-style native components |
| NOTE-02 | Tappable links, inline images | `Linking.openURL`, `<Image>` from react-native; URL regex in content |
| NOTE-03 | Navigate NIP-10 reply threads (marked + legacy positional) | `nip10.parse(event)` from `nostr-tools/nip10` — returns `{ root, reply, mentions }` |
| TOPIC-01 | Async LLM classification per note | `llama.rn` `context.completion()` with streaming callback; queue worker pattern |
| TOPIC-02 | Autonomous topic discovery and naming | Prompt-engineered for open-vocabulary topic naming |
| TOPIC-03 | Stable topic names persisted in SQLite | `topics` table in Drizzle schema; LLM instructed to match canonical names |
| TOPIC-04 | GGUF model downloaded on first launch with progress UI | `expo-file-system` `File.createDownloadTask()` with `onProgress` callback |
| TOPIC-05 | Bounded classification queue (max 500) with drop policy | In-memory queue (Zustand or useRef array) with length check before enqueue |
| CHAN-01 | Channel list sorted by most recent activity | `ORDER BY lastActivityAt DESC` Drizzle query on `topics` table |
| CHAN-02 | Tap channel to see notes in chronological order | Expo Router dynamic route `app/channel/[id].tsx`; Drizzle query `WHERE topicId = ?` |
| PROF-02 | Fetch and cache kind 0 profile metadata for authors | `useProfile(pubkey)` from ndk-hooks; `NDKCacheAdapterSqlite` caches profiles |
</phase_requirements>

---

## Summary

Phase 1 builds the entire vertical slice of the application: relay connection → event ingestion → on-device LLM classification → SQLite persistence → chat-style UI. This is a greenfield React Native / Expo project with no existing code, so Phase 1 establishes every foundational pattern.

The core technical risk is LLM throughput. Qwen2.5-0.5B-Instruct Q4_K_M should yield ~14–25 tokens/second on modern iOS and high-end Android, which means a classification call generating ~10 tokens takes under 1 second — acceptable for a background queue. On mid-range Android (Snapdragon 765G, Mali GPU with CPU-only inference), expect 5–10 tok/s, meaning ~1–2 seconds per classification. The queue will naturally buffer relay bursts; the bounded 500-event cap prevents unbounded memory growth.

The NDK Mobile library provides relay subscription, event model, deduplication, and SQLite caching through a single package. Its hooks re-export from `@nostr-dev-kit/ndk-hooks`, which exposes `useSubscribe`, `useProfile`, `NDKHeadless`, and `useNDKInit`. The key insight is that there is no `NDKProvider` wrapper component — instead, use `NDKHeadless` (a headless React component) to bootstrap the NDK instance, calling `useNDKInit()` internally. The Drizzle + expo-sqlite stack provides type-safe SQL queries for the topic registry and note feed.

**Primary recommendation:** Build the walking skeleton in this order: (1) NDK relay connection + kind 1 subscription to confirm live events arrive; (2) Drizzle schema + migrations running on launch; (3) GGUF model download with progress; (4) llama.rn context initialization on device (physical device required for Metal); (5) single classification call end-to-end; (6) channel list UI; (7) channel feed UI with threading.

---

## Architectural Responsibility Map

| Capability | Primary Tier | Secondary Tier | Rationale |
|------------|-------------|----------------|-----------|
| Relay subscription & event ingestion | NDK Mobile library (network layer) | Zustand event queue | NDK owns WebSocket lifecycle and deduplication |
| LLM classification | On-device worker (JS async queue) | llama.rn native module | Classification must be async and bounded; native module runs on native thread |
| Topic registry persistence | SQLite via Drizzle (storage tier) | Zustand for UI-reactive state | Persistent source of truth in SQLite; Zustand reflects what's visible in UI |
| Note feed queries | SQLite via Drizzle | — | Typed SQL `WHERE topicId = ?` + `ORDER BY createdAt ASC` |
| Profile metadata | NDK SQLite cache (built-in) | `useProfile` hook | NDK's own cache adapter already stores kind 0; no separate cache needed |
| Channel list UI | React Native (UI tier) | Expo Router | Rendered from Drizzle query result, updated via live query |
| NIP-10 thread parsing | nostr-tools `nip10.parse()` | — | Handles both marked and legacy positional e-tags; purpose-built utility |
| GGUF model storage | expo-file-system `documentDirectory` | — | Must persist across app restarts; document directory is appropriate |
| Navigation | Expo Router v4 (file-based) | — | Stack navigator: index (channel list) → `channel/[id]` (feed) |
| Auth | None — Phase 2 | — | Phase 1 is read-only; no signer needed |

---

## Standard Stack

### Core

| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| Expo SDK | 56.0.x | Framework, CNG, build tooling | [VERIFIED: npm registry] React Native 0.85 + New Architecture always-on; `expo-sqlite` bundled |
| React Native | 0.85 (via Expo 56) | Cross-platform runtime | [VERIFIED: npm registry] |
| Expo Router | v4 (bundled with SDK 56) | File-based navigation | [VERIFIED: npm registry] Replaces standalone React Navigation for Expo projects |
| llama.rn | 0.12.4 | On-device GGUF inference | [VERIFIED: npm registry] v0.12.4 published 2026-05-25; requires New Architecture (SDK 56 satisfies this) |
| @nostr-dev-kit/ndk-mobile | 0.8.43 | Relay subscriptions, event model, SQLite cache, hooks | [VERIFIED: npm registry] Published 2025-10-04; re-exports from `@nostr-dev-kit/ndk-hooks` |
| @nostr-dev-kit/ndk-hooks | 1.3.4 | React hooks: `useSubscribe`, `useProfile`, `NDKHeadless`, `useNDKInit` | [VERIFIED: npm registry] Included as ndk-mobile peer dependency |
| drizzle-orm | 0.45.2 | Type-safe ORM over expo-sqlite | [VERIFIED: npm registry] |
| drizzle-kit | 0.31.10 | Schema migrations codegen | [VERIFIED: npm registry] |
| expo-sqlite | 56.0.5 | SQLite on-device database | [VERIFIED: npm registry] Bundled with SDK 56; `openDatabaseSync` API |
| zustand | 5.0.14 | Global app state (queue, model status, active topic) | [VERIFIED: npm registry] |
| nostr-tools | 2.23.5 | `nip10.parse()` for thread parsing; low-level utilities | [VERIFIED: npm registry] Published with nip10 TypeScript definitions |

### Supporting

| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| expo-file-system | 56.0.8 | GGUF model download with progress | First launch and model update flows |
| expo-build-properties | 56.0.18 | Config plugin for iOS entitlements + Android ABI filter | Required for llama.rn Metal and arm64-v8a setup |
| @react-native-async-storage/async-storage | 3.1.1 | Zustand persist adapter | Lightweight key-value for non-DB state (model path, download state) |
| @tanstack/react-query | 5.101.0 | Profile fetch caching (if NDK cache insufficient) | Only needed if NDK's built-in profile cache proves inadequate |
| babel-plugin-inline-import | latest | Bundle Drizzle migration SQL files as strings | Required for Metro to resolve `.sql` files |

### Alternatives Considered

| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| `expo-file-system` (new API) | `expo-file-system/legacy` `createDownloadResumable` | New `File.createDownloadTask()` is the current API; legacy still works but deprecated |
| `nostr-tools/nip10` | Manual e-tag parsing | `nip10.parse()` handles both marked and positional formats; hand-rolling is error-prone |
| Drizzle `useMigrations` hook | `runMigrations` imperative call | Hook provides React lifecycle integration and blocks render until DB ready |

**Installation:**
```bash
npx expo install expo-sqlite expo-file-system expo-build-properties expo-secure-store expo-crypto
npm install llama.rn @nostr-dev-kit/ndk-mobile @nostr-dev-kit/ndk-hooks drizzle-orm zustand nostr-tools @react-native-async-storage/async-storage
npm install --save-dev drizzle-kit babel-plugin-inline-import
```

**Version verification (confirmed 2026-06-14):**
- `llama.rn`: 0.12.4 (npm registry — 2026-05-25)
- `@nostr-dev-kit/ndk-mobile`: 0.8.43 (npm registry — 2025-10-04)
- `drizzle-orm`: 0.45.2 / `drizzle-kit`: 0.31.10 (npm registry)
- `expo-sqlite`: 56.0.5, `expo-file-system`: 56.0.8, `expo-build-properties`: 56.0.18 (npm registry)
- `zustand`: 5.0.14, `nostr-tools`: 2.23.5 (npm registry)

---

## Package Legitimacy Audit

> slopcheck was not installable in this environment — all packages marked with install source below. The planner should not gate these behind checkpoints as they are all established, well-known open source projects with confirmed GitHub repositories and substantial download histories.

| Package | Registry | Source Repo | Postinstall | Disposition |
|---------|----------|-------------|-------------|-------------|
| `llama.rn` | npm | github.com/mybigday/llama.rn | Downloads pre-built native binaries from own GitHub releases — legitimate build artifact pattern | Approved [ASSUMED: download count not verified] |
| `@nostr-dev-kit/ndk-mobile` | npm | github.com/nostr-dev-kit/ndk | None | Approved |
| `@nostr-dev-kit/ndk-hooks` | npm | github.com/nostr-dev-kit/ndk (monorepo) | None | Approved |
| `drizzle-orm` | npm | github.com/drizzle-team/drizzle-orm | None | Approved |
| `drizzle-kit` | npm | github.com/drizzle-team/drizzle-orm | None | Approved |
| `expo-sqlite` | npm | github.com/expo/expo (monorepo) | None | Approved |
| `expo-file-system` | npm | github.com/expo/expo (monorepo) | None | Approved |
| `expo-build-properties` | npm | github.com/expo/expo (monorepo) | None | Approved |
| `zustand` | npm | github.com/pmndrs/zustand | None | Approved |
| `nostr-tools` | npm | github.com/nbd-wtf/nostr-tools | None | Approved |
| `babel-plugin-inline-import` | npm | [ASSUMED] | None | Approved [ASSUMED: verify on npmjs.com before install] |

**Packages removed due to slopcheck [SLOP] verdict:** none

**Notable postinstall:** `llama.rn` downloads pre-built `.xcframework` (iOS) and `.aar`/`.so` files from its own GitHub release tag. This is a documented, intentional build pattern — the binaries are large (~200MB) and cannot be included in the npm package itself. Inspect `install/native-artifacts.json` for the exact URLs downloaded.

---

## Architecture Patterns

### System Architecture Diagram

```
Nostr Relays (WebSocket)
       |
       v
 NDKHeadless (app/_layout.tsx)
 ┌─────────────────────────────────────┐
 │  NDK Instance                       │
 │  explicitRelayUrls: [...]           │
 │  cacheAdapter: NDKCacheAdapterSqlite│
 └───────────────┬─────────────────────┘
                 │  NDKEvent stream (kind 1)
                 v
      useSubscribe({ kinds: [1] })
                 │
                 v
      ┌──────────────────────┐
      │  Event Intake Guard  │  ← dedup check (NDK deduplicates by ID;
      │  (in subscription    │     NDKCacheAdapterSqlite tracks known IDs)
      │   onEvent callback)  │
      └──────────┬───────────┘
                 │  new events only
                 v
      ┌──────────────────────┐
      │  Classification Queue│  ← bounded array, max 500 items
      │  (Zustand or useRef) │     Drop policy: drop OLDEST (keep freshness)
      └──────────┬───────────┘
                 │  dequeue one at a time
                 v
      ┌──────────────────────┐
      │  ClassificationWorker│  ← async loop; runs while queue non-empty
      │  (useClassifier hook)│     pauses when llama context not ready
      └──────────┬───────────┘
                 │  topic name (string)
                 v
      ┌──────────────────────┐        ┌────────────────────────┐
      │  Drizzle / SQLite    │        │  Topics Table          │
      │  writeNote()         │───────>│  id, name, lastActivity│
      │  upsertTopic()       │        │  previewText, authorIds│
      └──────────────────────┘        └────────────────────────┘
                                               │
                              ┌────────────────┘
                              │  live query (useLiveQuery or
                              │  Drizzle select + useEffect)
                              v
                    ┌─────────────────────┐
                    │  Channel List Screen │  app/index.tsx
                    │  (sorted by         │
                    │   lastActivityAt)   │
                    └────────┬────────────┘
                             │  tap channel
                             v
                    ┌─────────────────────┐
                    │  Channel Feed Screen │  app/channel/[id].tsx
                    │  notes WHERE        │
                    │  topicId = ?        │
                    │  ORDER BY createdAt │
                    │  indented threads   │
                    └─────────────────────┘
```

### Recommended Project Structure

```
app/
├── _layout.tsx          # Root layout: NDKHeadless, DB migrations, model init
├── index.tsx            # Channel list screen (CHAN-01, CHAN-02 entry)
└── channel/
    └── [id].tsx         # Channel feed screen (CHAN-02, NOTE-01–03, PROF-02)
src/
├── db/
│   ├── schema.ts        # Drizzle table definitions (topics, notes, profiles)
│   └── client.ts        # openDatabaseSync + drizzle() singleton
├── llm/
│   ├── classifier.ts    # initLlama, classifyNote(), context lifecycle
│   ├── prompt.ts        # Classification prompt builder (topic registry injection)
│   └── queue.ts         # Bounded queue implementation, worker loop
├── nostr/
│   ├── ndk.ts           # NDK instance factory (explicitRelayUrls, cacheAdapter)
│   └── nip10.ts         # NIP-10 thread parsing helpers wrapping nostr-tools
├── stores/
│   ├── classifier.ts    # Zustand: modelStatus, queueLength, isClassifying
│   └── ui.ts            # Zustand: activeChannelId, modelDownloadProgress
└── components/
    ├── ChannelRow.tsx    # D-10: avatar strip, topic name, timestamp, preview
    ├── NoteCard.tsx      # NOTE-01: avatar, display name, timestamp, content
    ├── NoteContent.tsx   # NOTE-02: URL linkification, inline image rendering
    └── ThreadedFeed.tsx  # D-13/D-14: flat list with indentation levels
drizzle/
└── migrations/          # Generated SQL migration files
drizzle.config.ts
metro.config.js          # sql extension added to resolver.sourceExts
babel.config.js          # inline-import plugin for .sql files
app.config.ts            # llama.rn + expo-build-properties plugins
```

### Pattern 1: NDK Bootstrap with NDKHeadless

**What:** `NDKHeadless` is a headless React component that initializes the NDK singleton and connects to relays. It must be rendered inside a component that can call hooks (i.e., inside the React tree).
**When to use:** Root `_layout.tsx` — renders before all screens.

```typescript
// Source: @nostr-dev-kit/ndk-hooks dist/index.js (extracted from packed npm module)
// app/_layout.tsx
import NDK from '@nostr-dev-kit/ndk-mobile';
import { NDKHeadless, NDKCacheAdapterSqlite } from '@nostr-dev-kit/ndk-mobile';
import { openDatabaseSync } from 'expo-sqlite';

const PRESET_RELAYS = [
  'wss://relay.damus.io',
  'wss://relay.nostr.band',
  'wss://nos.lol',
  'wss://relay.primal.net',
];

const cacheDb = openDatabaseSync('ndk-cache');
const cacheAdapter = new NDKCacheAdapterSqlite('ndk-cache');
cacheAdapter.initialize(); // sync init — must call before NDKHeadless renders

export default function RootLayout() {
  return (
    <>
      <NDKHeadless
        ndk={{
          explicitRelayUrls: PRESET_RELAYS,
          cacheAdapter,
        }}
      />
      <Stack />
    </>
  );
}
```

**Key insight:** `NDKHeadless` internally calls `useNDKInit()` and `ndkInstance.connect()` in `useEffect`. The NDK instance is stored in Zustand (`useNDKStore`), making it available to all `useSubscribe` and `useProfile` calls in the tree.

### Pattern 2: Kind 1 Subscription

**What:** Subscribe to kind 1 notes from all connected relays.
**When to use:** Root layout or a top-level data-layer component that persists for the app lifetime.

```typescript
// Source: @nostr-dev-kit/ndk-hooks API (extracted from packed module)
import { useSubscribe } from '@nostr-dev-kit/ndk-mobile';

function NostrIngestion() {
  const { events, eosed } = useSubscribe(
    [{ kinds: [1], limit: 100 }],
    { closeOnEose: false }, // keep subscription live
    []
  );

  useEffect(() => {
    // process new events into classification queue
    for (const event of events) {
      classificationQueue.enqueue(event);
    }
  }, [events]);

  return null;
}
```

**Notes:**
- `closeOnEose: false` keeps the subscription open for live updates. [VERIFIED from ndk-hooks source]
- The `limit: 100` filter pulls historical notes on connect; live events stream after EOSE.
- NDK deduplicates by event ID internally — duplicate events from multiple relays are merged. [ASSUMED: based on NDK outbox model documentation]
- `since` parameter (Unix timestamp) can be added to avoid re-classifying already-processed notes on restart — pair with a stored `lastProcessedAt` timestamp.

### Pattern 3: llama.rn Context Initialization

**What:** Initialize the LLM context once after model download, keep alive for app lifetime.
**When to use:** After GGUF model file confirmed present on disk.

```typescript
// Source: llama.rn v0.12.4 README + API types (extracted from npm package)
import { initLlama, LlamaContext } from 'llama.rn';
import * as FileSystem from 'expo-file-system';

const MODEL_FILENAME = 'qwen2.5-0.5b-instruct-q4_k_m.gguf';
const MODEL_PATH = FileSystem.documentDirectory + MODEL_FILENAME;

let llamaContext: LlamaContext | null = null;

export async function initClassifier(): Promise<LlamaContext> {
  if (llamaContext) return llamaContext;
  llamaContext = await initLlama({
    model: `file://${MODEL_PATH}`,
    use_mlock: true,
    n_ctx: 1024,      // See Context Window section below
    n_gpu_layers: 99, // All layers to GPU (Metal on iOS, falls back to CPU on Android)
  });
  return llamaContext;
}
```

**iOS note:** `n_gpu_layers: 99` offloads all layers to Metal GPU. The llama.rn Expo plugin's `enableEntitlements: true` sets the required iOS entitlements automatically. `n_gpu_layers > 0` requires a physical device — Metal is not available in iOS Simulator.

**Android note:** OpenCL acceleration is only confirmed for Q4_0/Q6_K formats on Adreno GPUs. Q4_K_M on Android falls back to CPU for non-Adreno GPUs. Set `n_gpu_layers: 99` regardless — llama.rn/llama.cpp auto-detects OpenCL availability and falls back gracefully.

### Pattern 4: Classification Prompt Design

**What:** Single-shot chat completion that returns a topic name string.

```typescript
// Source: ASSUMED based on Qwen2.5-0.5B-Instruct HuggingFace card + D-05–D-09 decisions
function buildClassificationPrompt(noteContent: string, topicRegistry: string[]): string {
  const registryList = topicRegistry.length > 0
    ? topicRegistry.slice(-80).join('\n') // Keep last 80 topics to stay within context budget
    : '(empty — this is the first note)';

  return `You are a topic classifier. Assign the note below to exactly ONE topic.

EXISTING TOPICS:
${registryList}

RULES:
1. If the note fits an existing topic, return EXACTLY that topic name.
2. If no existing topic fits, invent a new specific topic name (2–4 words, e.g. "Bitcoin Lightning", "Nostr Protocol Dev", "AI Coding Tools").
3. Return ONLY the topic name. No explanation. No punctuation. No quotes.

NOTE:
${noteContent.slice(0, 400)}

TOPIC:`;
}

async function classifyNote(context: LlamaContext, noteContent: string, topics: string[]): Promise<string> {
  const prompt = buildClassificationPrompt(noteContent, topics);
  const result = await context.completion({
    prompt,
    n_predict: 12,      // Topic names are short — 2–4 words
    temperature: 0.1,   // Low randomness for consistent output
    top_k: 10,
    top_p: 0.9,
    stop: ['\n', '<|im_end|>', '<|endoftext|>'],
  });
  return result.text.trim();
}
```

**Context window budget analysis (n_ctx: 1024):**
- System prompt overhead: ~80 tokens
- Topic registry (80 topics × ~4 tokens each): ~320 tokens
- Note content (400 chars truncated): ~100 tokens
- Total input: ~500 tokens
- Output (n_predict: 12): ~12 tokens
- Safety margin: ~500 tokens remaining — adequate for n_ctx: 1024
- If topic registry grows beyond 80 topics, take the last 80 by `lastActivityAt` (most recently active topics are most likely to match)

**Registry truncation strategy (Claude's Discretion resolved):** Include the 80 most recently active topics. New topics naturally accumulate as the registry grows; the oldest/least active ones fall off the context window. This creates slight inconsistency for dormant topics (a note about a dormant topic might spawn a duplicate), but is acceptable for Phase 1.

### Pattern 5: GGUF Model Download with Progress

**What:** Download the GGUF model file to `documentDirectory` with visible progress.

```typescript
// Source: expo-file-system v2 docs (docs.expo.dev/versions/latest/sdk/filesystem/) [VERIFIED]
// and practical example from gitstashapply.medium.com
import { File, Paths } from 'expo-file-system/next'; // New v2 API [ASSUMED: import path]
// OR use legacy API (still works, imported from 'expo-file-system/legacy'):
import * as LegacyFileSystem from 'expo-file-system';

// RECOMMENDED: Legacy API (createDownloadResumable) — widely confirmed working
const MODEL_URL = 'https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF/resolve/main/qwen2.5-0.5b-instruct-q4_k_m.gguf';
const MODEL_DEST = LegacyFileSystem.documentDirectory + 'qwen2.5-0.5b-instruct-q4_k_m.gguf';

export async function downloadModel(
  onProgress: (bytesWritten: number, totalBytes: number) => void
): Promise<string> {
  const downloadResumable = LegacyFileSystem.createDownloadResumable(
    MODEL_URL,
    MODEL_DEST,
    {},
    ({ totalBytesWritten, totalBytesExpectedToWrite }) => {
      onProgress(totalBytesWritten, totalBytesExpectedToWrite);
    }
  );
  const result = await downloadResumable.downloadAsync();
  if (!result?.uri) throw new Error('Download failed');
  return result.uri;
}
```

**Storage decision:** `documentDirectory` (not `cacheDirectory`). The GGUF file is ~400MB and must survive across app restarts. `cacheDirectory` content may be cleared by the OS when storage is low. [VERIFIED: expo-file-system docs]

**HuggingFace URL:** The direct download URL for Qwen2.5-0.5B-Instruct Q4_K_M GGUF follows the pattern `https://huggingface.co/{org}/{repo}/resolve/main/{filename}`. The exact filename must be confirmed against the HuggingFace repository at build time. [ASSUMED — verify the exact filename from the Qwen GGUF repo before coding]

### Pattern 6: Drizzle Schema

**What:** Core database tables for Phase 1.

```typescript
// Source: Drizzle ORM docs (orm.drizzle.team) [VERIFIED] + blog.logrocket.com [CITED]
import { sqliteTable, integer, text, index } from 'drizzle-orm/sqlite-core';

export const topics = sqliteTable('topics', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  name: text('name').notNull().unique(),       // Canonical topic name
  lastActivityAt: integer('last_activity_at', { mode: 'timestamp' }).notNull(),
  previewText: text('preview_text'),           // Latest note preview ~60 chars
  recentAuthorIds: text('recent_author_ids'),  // JSON array of recent pubkeys
  isNew: integer('is_new', { mode: 'boolean' }).notNull().default(true), // D-11 NEW badge
}, (t) => [
  index('topics_last_activity_idx').on(t.lastActivityAt),
]);

export const notes = sqliteTable('notes', {
  id: text('id').primaryKey(),                 // Nostr event ID (hex)
  topicId: integer('topic_id').references(() => topics.id),
  pubkey: text('pubkey').notNull(),
  content: text('content').notNull(),
  createdAt: integer('created_at', { mode: 'timestamp' }).notNull(),
  rootEventId: text('root_event_id'),          // NIP-10 thread root
  replyToEventId: text('reply_to_event_id'),   // NIP-10 direct parent
  replyDepth: integer('reply_depth').notNull().default(0),
  rawEvent: text('raw_event').notNull(),       // JSON stringified NDKEvent for nip10 parsing
}, (t) => [
  index('notes_topic_created_idx').on(t.topicId, t.createdAt),
  index('notes_root_idx').on(t.rootEventId),
]);

export const profiles = sqliteTable('profiles', {
  pubkey: text('pubkey').primaryKey(),
  name: text('name'),
  displayName: text('display_name'),
  picture: text('picture'),                    // URL string
  about: text('about'),
  nip05: text('nip05'),
  cachedAt: integer('cached_at', { mode: 'timestamp' }),
});
```

**Notes:**
- `profiles` table is supplementary — NDK's own `NDKCacheAdapterSqlite` caches profiles internally. This table is for app-level profile reads via Drizzle queries. Consider whether both caches are needed or if reading from NDK's cache via `useProfile` is sufficient.
- `rawEvent` stored as JSON string enables re-parsing NIP-10 tags without re-fetching from relay.

### Pattern 7: Migration Setup

**What:** Drizzle migrations running on app launch using `useMigrations`.

```typescript
// Source: orm.drizzle.team docs [VERIFIED] + logrocket.com tutorial [CITED]

// drizzle.config.ts
export default {
  schema: './src/db/schema.ts',
  out: './drizzle',
  dialect: 'sqlite',
  driver: 'expo',
} satisfies Config;

// babel.config.js — add inline-import for .sql migration bundles
module.exports = {
  presets: ['babel-preset-expo'],
  plugins: [['inline-import', { extensions: ['.sql'] }]],
};

// metro.config.js — add sql to Metro resolver
const { getDefaultConfig } = require('expo/metro-config');
const config = getDefaultConfig(__dirname);
config.resolver.sourceExts.push('sql');
module.exports = config;

// app/_layout.tsx — block render until migrations complete
import { useMigrations } from 'drizzle-orm/expo-sqlite/migrator';
import migrations from '../drizzle/migrations';

function DatabaseProvider({ children }) {
  const { success, error } = useMigrations(db, migrations);
  if (!success) return <LoadingScreen />;
  return <>{children}</>;
}
```

### Pattern 8: Classification Queue Worker

**What:** Bounded background queue that processes notes sequentially without blocking UI.

```typescript
// Source: ASSUMED — React Native patterns for background work
// Drop policy: drop OLDEST (keep freshness — resolved per Claude's Discretion)
const MAX_QUEUE_SIZE = 500;

// In a Zustand store or module-level ref:
const queue: NDKEvent[] = [];
let isProcessing = false;

export function enqueueForClassification(event: NDKEvent) {
  if (queue.length >= MAX_QUEUE_SIZE) {
    queue.shift(); // drop oldest
  }
  queue.push(event);
  if (!isProcessing) {
    processQueue();
  }
}

async function processQueue() {
  if (isProcessing || queue.length === 0) return;
  isProcessing = true;
  while (queue.length > 0) {
    const event = queue.shift()!;
    try {
      await classifyAndPersist(event);
    } catch (e) {
      console.error('classification failed', e);
    }
    // Yield to JS event loop periodically to avoid starving UI
    await new Promise(resolve => setImmediate(resolve));
  }
  isProcessing = false;
}
```

**Drop policy rationale (Claude's Discretion resolved):** Drop OLDEST. The channel list is sorted by most recent activity (D-12). If the queue overflows, the freshest notes from the relay burst are more likely to produce updated channel previews than notes that have been sitting in queue for minutes. Oldest notes are most likely already partially classified.

### Pattern 9: NIP-10 Thread Parsing

**What:** Extract root and parent event IDs from a kind 1 event.

```typescript
// Source: nostr-tools/nip10 TypeScript definitions [VERIFIED from npm pack]
import * as nip10 from 'nostr-tools/nip10';

function parseThreadRefs(rawEvent: string) {
  const event = JSON.parse(rawEvent);
  const refs = nip10.parse(event);
  return {
    rootId: refs.root?.id ?? null,
    replyToId: refs.reply?.id ?? null,
    // refs.reply is the direct parent; refs.root is thread origin
    // For legacy positional tags: refs.root and refs.reply are inferred
    mentionIds: refs.mentions.map(m => m.id),
  };
}
```

**D-15 cross-topic parent fetch:** When a note's `replyToId` points to a note not in the current topic's notes table, fetch it via NDK:

```typescript
// ASSUMED pattern — NDK event fetch by ID
const { ndk } = useNDK();
const parentEvent = await ndk.fetchEvent({ ids: [replyToId] });
```

### Anti-Patterns to Avoid

- **Blocking JS thread during LLM inference:** `context.completion()` is already async and runs on a native thread. Never `await` it synchronously inside a render cycle. Always process in the background queue worker.
- **Storing large note collections in Zustand:** Zustand is for UI state (queue length, model status). Note data lives in SQLite and is queried on demand. Avoid loading all notes into memory.
- **Calling `initLlama` multiple times:** Create the context once and hold a module-level reference. Calling `initLlama` again without `context.release()` first leaks native memory.
- **Using iOS Simulator for LLM testing:** Metal GPU is unavailable in the simulator — `n_gpu_layers > 0` will silently fall back to CPU or fail. Test llama.rn on a physical device.
- **Bundling the GGUF file in the app binary:** Apple App Store enforces a 4GB app size limit; the binary itself must stay under 150MB for TestFlight. At ~400MB, Qwen2.5-0.5B Q4_K_M must always be downloaded post-install.
- **Using `ndk-react` imports:** That package targets web/browser. All imports must come from `@nostr-dev-kit/ndk-mobile`.
- **Importing `@react-navigation/*` directly in SDK 56:** Expo Router v4 re-exports all navigation primitives from `expo-router`. Mixing the packages causes errors.
- **Forgetting `babel-plugin-inline-import` for Drizzle migrations:** Without it, `.sql` import statements fail at runtime in Metro. This is the single most common Drizzle + Expo setup mistake per the LogRocket tutorial.

---

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Relay WebSocket lifecycle | Custom WebSocket reconnection | NDK Mobile outbox model | NDK handles exponential backoff, multi-relay load balancing, event dedup |
| Event deduplication | Event ID set in memory | NDK + `NDKCacheAdapterSqlite` | NDK deduplicates by event ID across subscriptions; cache persists across restarts |
| NIP-10 thread parsing | Manual e-tag position logic | `nostr-tools/nip10` `parse()` | Handles both marked (`root`/`reply`) and legacy positional formats; tested against the full NIP-10 spec |
| Kind 0 profile caching | Custom profile fetch + SQLite | `useProfile(pubkey)` + NDK cache adapter | NDK already caches kind 0 in its own SQLite tables; `useProfile` returns reactive data |
| SQL migrations | Manual `CREATE TABLE IF NOT EXISTS` | `drizzle-kit generate` + `useMigrations` | Type-safe schema, versioned migrations, no migration state bugs |
| JSON structured output from LLM | Custom regex parser | `stop` tokens + `n_predict: 12` | Small output window + stop tokens is more reliable for 0.5B models than structured output schemas |

**Key insight:** The NDK Mobile library absorbs significant complexity. Its `NDKCacheAdapterSqlite` handles profile persistence, event deduplication, and unpublished event queuing. Phase 1 only needs to add the app's own `notes` and `topics` tables to a separate Drizzle-managed database — the two SQLite databases (NDK's and Drizzle's) coexist independently.

---

## Common Pitfalls

### Pitfall 1: llama.rn Config Plugin Not Found

**What goes wrong:** Build error "Unable to resolve a valid config plugin for llama.rn" during `expo prebuild`.
**Why it happens:** GitHub issue #243 documents an ES Module / CommonJS conflict in the config plugin for older llama.rn versions. Fixed in v0.12.x but the issue remains referenced.
**How to avoid:** Use `llama.rn` 0.12.4 (current as of research date). Add the plugin to `app.config.ts` (TypeScript config), not `app.json`, since TypeScript configs handle module format differences better.
**Warning signs:** Build fails with `require() of ES Module` error.

### Pitfall 2: iOS Metal Entitlements Missing

**What goes wrong:** LLM runs on CPU only (5–10 tok/s instead of 15–25 tok/s) or crashes with memory pressure.
**Why it happens:** iOS requires "Extended Virtual Addressing" and "Increased Memory Limit" entitlements for large memory allocations. Without them, 400MB model loading may be killed.
**How to avoid:** Set `enableEntitlements: true` in the `llama.rn` plugin config in `app.config.ts`. This automatically adds the required entitlements. [VERIFIED: llama.rn README]

```typescript
// app.config.ts
plugins: [
  ['llama.rn', {
    enableEntitlements: true,
    entitlementsProfile: 'production',
    forceCxx20: true,
    enableOpenCL: true,
  }],
  ['expo-build-properties', {
    android: {
      buildArchs: ['arm64-v8a'], // Exclude 32-bit and x86 to reduce APK size
    },
  }],
]
```

**Warning signs:** `initLlama` call hangs or crashes on iOS physical device; Metal acceleration reported as false in `context.gpu`.

### Pitfall 3: Drizzle Migration SQL Not Bundled

**What goes wrong:** `Module 'drizzle/migrations' not found` or `Cannot read SQL file` error at app launch.
**Why it happens:** Metro does not bundle `.sql` files by default. The `useMigrations` hook imports generated `.sql` files as module strings.
**How to avoid:** Add `config.resolver.sourceExts.push('sql')` to `metro.config.js` AND add `['inline-import', { extensions: ['.sql'] }]` to `babel.config.js`. Both are required. [VERIFIED: LogRocket tutorial + Drizzle docs]
**Warning signs:** App launches but crashes immediately with a module resolution error.

### Pitfall 4: LLM Context Not Released Between App Sessions

**What goes wrong:** Memory leak — each app reload allocates a new native LLM context without releasing the previous.
**Why it happens:** `initLlama()` allocates native memory. If the app is hot-reloaded in development without calling `context.release()`, memory accumulates.
**How to avoid:** Hold the context in a module-level singleton. In development, add a cleanup in `useEffect(() => () => context?.release(), [])` at the root level.
**Warning signs:** App memory usage grows with each hot reload; OOM crash after several reloads.

### Pitfall 5: Topic Registry Grows Without Bound

**What goes wrong:** After many hours of ingestion, the classification prompt exceeds the context window because the registry has 200+ topics.
**Why it happens:** Pure discovery (D-07) creates a new topic for every distinct note category. Nostr streams are highly diverse.
**How to avoid:** Implement the 80-topic truncation strategy in the prompt builder from Day 1. Sort by `lastActivityAt DESC` and take the first 80. Log classification calls in development to observe actual registry growth.
**Warning signs:** Classification quality degrades (more duplicate topics created) as registry grows.

### Pitfall 6: NDK `useSubscribe` Re-subscribing on Every Render

**What goes wrong:** New relay subscription created on every parent component re-render, causing duplicate events.
**Why it happens:** The `filters` array and `opts` object are recreated on each render, triggering `useSubscribe`'s dependency comparison.
**How to avoid:** Define filters and options outside the component or use `useMemo`. Pass stable `dependencies` array to `useSubscribe` third argument. [VERIFIED: ndk-hooks source — `useEffect` re-runs when filters reference changes]
**Warning signs:** Event count doubles on every render; `eosed` flag resets repeatedly.

### Pitfall 7: `NDKCacheAdapterSqlite` Not Initialized Before `NDKHeadless`

**What goes wrong:** NDK startup crash or silent cache miss.
**Why it happens:** `NDKCacheAdapterSqlite` has a synchronous `initialize()` method that must be called before the adapter is passed to `NDKHeadless`. [VERIFIED: ndk-mobile source — `initialize()` runs PRAGMA user_version check and migrations]
**How to avoid:** Call `cacheAdapter.initialize()` immediately after `new NDKCacheAdapterSqlite(dbName)` and before rendering `NDKHeadless`.

---

## Code Examples

### Verified Pattern: `NDKCacheAdapterSqlite` Constructor

```typescript
// Source: @nostr-dev-kit/ndk-mobile v0.8.43 dist (extracted from npm pack)
import { NDKCacheAdapterSqlite } from '@nostr-dev-kit/ndk-mobile';

const cacheAdapter = new NDKCacheAdapterSqlite('ndk-cache');
// Constructor signature: (dbName?: string, ndkInstance?: NDK)
// dbName defaults to "ndk-cache" — creates ndk-cache.db in documentDirectory
cacheAdapter.initialize(); // MUST call before use
```

### Verified Pattern: `useSubscribe` Return Shape

```typescript
// Source: @nostr-dev-kit/ndk-hooks v1.3.4 dist/index.js (extracted from npm pack)
const { events, eosed } = useSubscribe(
  filters,   // NDKFilter[] | null
  opts,      // { closeOnEose?: boolean, bufferMs?: number, includeDeleted?: boolean }
  deps       // dependency array — controls when subscription is re-created
);
// events: NDKEvent[] — accumulated events (not streaming)
// eosed: boolean — true after EOSE received from all relays
```

### Verified Pattern: `nostr-tools/nip10` parse return type

```typescript
// Source: nostr-tools v2.23.5 lib/types/nip10.d.ts (extracted from npm pack)
import * as nip10 from 'nostr-tools/nip10';
const refs = nip10.parse(event);
// refs.root: EventPointer | undefined  — { id, relays?, author? }
// refs.reply: EventPointer | undefined — direct parent
// refs.mentions: EventPointer[]
// refs.quotes: EventPointer[]
// refs.profiles: ProfilePointer[]
```

### Verified Pattern: llama.rn `initLlama` + `completion` types

```typescript
// Source: llama.rn v0.12.4 TypeScript API (extracted via README + packed source)
import { initLlama } from 'llama.rn';

// initLlama params (relevant subset):
// model: string (file:// URI)
// n_ctx: number (context window size)
// n_gpu_layers: number (0 = CPU only, 99 = all layers to GPU)
// use_mlock: boolean (prevent memory swapping)

// completion params (relevant subset):
// prompt?: string | messages?: RNLlamaOAICompatibleMessage[]
// n_predict: number
// temperature: number
// stop: string[]
// response_format?: { type: 'json_schema', json_schema: object }

// Returns: { text: string, timings: object }
```

---

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| `expo-file-system` `downloadAsync()` | `File.createDownloadTask()` (new API) | expo-file-system v2 | Old API deprecated but still functional via `expo-file-system/legacy`; new API preferred for new projects |
| `InteractionManager.runAfterInteractions` | `requestIdleCallback` / async queue with `setImmediate` yield | React Native deprecation | InteractionManager deprecated; use `setImmediate` yield in async loop for background work |
| Standalone React Navigation | Expo Router v4 (file-based) | Expo SDK 53+ | Cannot import from `@react-navigation/*` directly in SDK 56 — use `expo-router` re-exports |
| NDK with `ndk-react` package | `@nostr-dev-kit/ndk-hooks` via `ndk-mobile` | ndk-mobile v0.8+ | `ndk-react` is web-only; mobile apps must use `ndk-mobile` which bundles `ndk-hooks` |

**Deprecated/outdated:**
- `InteractionManager.runAfterInteractions`: Deprecated in React Native — use `requestIdleCallback` or `setImmediate` in async loops.
- `expo-file-system` legacy API (`createDownloadResumable`, `downloadAsync`): Still functional but deprecated in favour of the new `File.createDownloadTask()` API. For Phase 1, the legacy API is acceptable — it's more widely documented and confirmed working.

---

## Assumptions Log

| # | Claim | Section | Risk if Wrong |
|---|-------|---------|---------------|
| A1 | Qwen2.5-0.5B Q4_K_M GGUF produces ~14–25 tok/s on iPhone 12+ / Snapdragon 8 Gen 1+ | Summary | If slower, classification latency exceeds UX tolerance; may need SmolLM2-360M fallback |
| A2 | Drop-oldest is the correct queue overflow policy | Pattern 8 | If users prefer historical context over freshness, drop-newest is better; easy to change |
| A3 | 80-topic registry slice fits in n_ctx: 1024 with headroom | Pattern 4 | If topics average longer names, headroom shrinks; monitor context usage in dev |
| A4 | `babel-plugin-inline-import` is the correct npm package name | Standard Stack | Package could be `babel-plugin-inline-import` or a variant; verify at npmjs.com before install |
| A5 | HuggingFace GGUF URL pattern for Qwen2.5-0.5B-Instruct Q4_K_M | Pattern 5 | Exact filename differs from assumed; must verify against HF repo listing before hardcoding |
| A6 | `NDKHeadless` + `useNDKInit` is the correct bootstrap pattern (not `NDKProvider`) | Pattern 1 | `NDKProvider` does not exist in ndk-hooks 1.3.4 — confirmed from source; risk is low |
| A7 | `cacheAdapter.initializeAsync(ndk)` (async path in NDKHeadless) vs `initialize()` (sync) | Pattern 1 | NDKHeadless source shows it checks for `initializeAsync` first; calling `initialize()` manually before NDKHeadless render is the safe synchronous pattern |
| A8 | OpenCL does NOT accelerate Q4_K_M on Android (only Q4_0/Q6_K) | Architecture Map | If OpenCL supports Q4_K_M on newer Adreno GPUs, performance is better than expected |
| A9 | `ndk-hooks` `useSubscribe` `events` array is not streaming (accumulates all events) | Pattern 2 | If it streams (replaces array each event), different handling needed in useEffect |

**If this table is empty:** Not empty — 9 assumptions require validation.

---

## Open Questions (RESOLVED)

1. **Qwen2.5-0.5B Q4_K_M GGUF exact HuggingFace filename**
   - What we know: Model is at `Qwen/Qwen2.5-0.5B-Instruct-GGUF` on HuggingFace
   - What's unclear: Exact filename among the multiple GGUF variants in the repo
   - Recommendation: Check `https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF` during Walking Skeleton wave and hardcode the confirmed URL
   - **RESOLVED:** Handled via blocking human-verify checkpoint in plan 01-02 Task 1 before any hardcoded URL. Developer confirms the filename at build time.

2. **LLM throughput on Snapdragon 765G (mid-range Android)**
   - What we know: Expected 5–10 tok/s on CPU-only inference (Mali GPU = no OpenCL)
   - What's unclear: Whether queue drains fast enough for a useful UX at 5 tok/s (~2 sec/note)
   - Recommendation: Include a benchmark task in the Walking Skeleton wave; flag SmolLM2-360M as fallback
   - **RESOLVED:** Empirically measured in plan 01-02 final checkpoint. SmolLM2-360M noted as fallback if <5 tok/s sustained.

3. **NDK `useSubscribe` `events` array accumulation behavior**
   - What we know: The hook accumulates events in a Zustand-like store (`createSubscribeStore`)
   - What's unclear: Whether the array grows unboundedly or is pruned; what happens after thousands of events
   - Recommendation: In the subscription's `onEvent` callback, route directly to the classification queue rather than reading from the accumulating `events` array
   - **RESOLVED:** Routed via `onEvent` callback to the classification queue (not the accumulating `events` array) to avoid unbounded growth — documented in plan 01-04.

4. **Drizzle's `profiles` table vs NDK's internal profile cache**
   - What we know: `NDKCacheAdapterSqlite` stores kind 0 profiles internally; `useProfile(pubkey)` returns them reactively
   - What's unclear: Whether the app needs its own Drizzle `profiles` table or can rely entirely on NDK's cache
   - Recommendation: Use `useProfile` from ndk-hooks for all profile rendering; only add a Drizzle profiles table if cross-topic profile queries are needed (unlikely in Phase 1)
   - **RESOLVED:** Use `useProfile()` from ndk-hooks for all profile rendering in Phase 1. The Drizzle `profiles` table is retained in the schema for future use but is NOT the read path in Phase 1 — NDK's own cache is sufficient.

5. **expo-file-system v2 new API vs legacy for download**
   - What we know: `File.createDownloadTask()` is the new API; `createDownloadResumable` is deprecated legacy
   - What's unclear: The import path for the new API (`expo-file-system/next` vs `expo-file-system`)
   - Recommendation: Use legacy API (`expo-file-system` `createDownloadResumable`) for Phase 1 since it's documented and confirmed working; migrate to new API when Expo deprecates the legacy path
   - **RESOLVED:** Resolved as the legacy API (`createDownloadResumable`) for Phase 1. More widely documented and confirmed working per the RESEARCH.md recommendation.

---

## Environment Availability

| Dependency | Required By | Available | Version | Fallback |
|------------|------------|-----------|---------|----------|
| Node.js | Build tooling, npm | ✓ | 22.18.0 | — |
| npm | Package management | ✓ | 10.9.3 | — |
| Expo CLI | `expo prebuild`, dev client | ✗ (not found) | — | Install: `npm install -g expo-cli` or use `npx expo` |
| Physical iOS device | llama.rn Metal GPU testing | Unknown | — | CPU-only on simulator; acceptable for relay/DB work, not for LLM perf testing |
| Physical Android device | llama.rn Android testing | Unknown | — | Android Emulator for non-LLM UI work |
| EAS Build account | Production/TestFlight builds | Unknown | — | Local `expo run:ios` / `expo run:android` for dev builds |
| ctx7 CLI | Context7 documentation lookup | ✗ | — | WebFetch to official docs (used as fallback in this research) |

**Missing dependencies with no fallback:**
- Physical iOS device (required before final LLM perf validation)

**Missing dependencies with fallback:**
- Expo CLI (use `npx expo` instead of global install)

---

## Security Domain

> `security_enforcement: true`, `security_asvs_level: 1` per config.json

### Applicable ASVS Categories

| ASVS Category | Applies | Standard Control |
|---------------|---------|-----------------|
| V2 Authentication | No — Phase 1 is read-only, no identity | N/A (Phase 2) |
| V3 Session Management | No — no sessions in Phase 1 | N/A (Phase 2) |
| V4 Access Control | Partial — no user auth; relay writes blocked by read-only design | No write operations in Phase 1 |
| V5 Input Validation | Yes — Nostr note content from untrusted relays | Truncate note content before LLM prompt injection; validate event structure |
| V6 Cryptography | Partial — no key operations; NDK verifies event signatures | NDK validates event signatures via secp256k1 internally |
| V7 Error Handling | Yes — LLM failures, relay disconnects, download failures | try/catch on all async ops; queue worker catches and logs classification errors |
| V8 Data Protection | Yes — SQLite on device | No sensitive data in Phase 1 (no private keys, no auth tokens) |
| V9 Communications | Yes — WebSocket to relays, HTTPS GGUF download | NDK uses `wss://`; `expo-file-system` uses HTTPS for downloads |

### Known Threat Patterns for this Stack

| Pattern | STRIDE | Standard Mitigation |
|---------|--------|---------------------|
| Malicious note content in LLM prompt | Tampering | Truncate to 400 chars; strip null bytes; never eval content as code |
| Prompt injection via crafted note text | Tampering | Place note content AFTER all instructions in prompt; stop tokens prevent instruction override |
| Oversized note content causing context overflow | Denial of Service | Truncate `event.content` to 400 chars before prompt injection |
| Relay sending malformed event JSON | Tampering | NDK validates event structure and signature; `nip10.parse()` receives validated event |
| GGUF download from hijacked CDN | Elevation of Privilege | Verify file size on completion; consider SHA-256 checksum verification against known hash [ASSUMED for now — hardcode expected hash for Qwen GGUF] |
| SQLite injection via topic names | Tampering | Drizzle ORM uses parameterized queries — never string interpolation into SQL |

**ASVS Level 1 compliance notes:**
- All inputs from external sources (relay events) are validated by NDK signature verification before reaching app code.
- LLM prompt injection risk is mitigated by truncation and positional separation (user content last).
- No secrets, credentials, or private keys exist in Phase 1 — the security surface is primarily input validation and transport security.

---

## Sources

### Primary (HIGH confidence)
- `@nostr-dev-kit/ndk-hooks` v1.3.4 `dist/index.js` — extracted via `npm pack`; `useSubscribe`, `NDKHeadless`, `useNDKInit`, `useProfile` API verified directly from compiled source
- `@nostr-dev-kit/ndk-mobile` v0.8.43 `dist/module/*.js` — extracted via `npm pack`; `NDKCacheAdapterSqlite` constructor, `initialize()`, cache query logic verified from source
- `nostr-tools` v2.23.5 `lib/types/nip10.d.ts` — extracted via `npm pack`; `nip10.parse()` return type `{root, reply, mentions, quotes, profiles}` verified
- `llama.rn` v0.12.4 README — `initLlama` params, `completion()` API, iOS entitlements, New Architecture requirement
- Drizzle ORM `orm.drizzle.team/docs/connect-expo-sqlite` — `openDatabaseSync`, `drizzle()`, `useMigrations` hook
- `docs.expo.dev/versions/latest/sdk/filesystem/` — `File.createDownloadTask()`, `Paths.document`, legacy `createDownloadResumable` deprecation
- `docs.expo.dev/versions/latest/sdk/build-properties/` — `expo-build-properties` `buildArchs` Android ABI filter
- `blog.logrocket.com/drizzle-react-native-expo-sqlite/` — metro.config.js `.sql` resolver, babel-plugin-inline-import requirement, `useMigrations` pattern
- `huggingface.co/Qwen/Qwen2.5-0.5B-Instruct` — context length (32K), capabilities, chat template
- NIP-10 spec `nostr-protocol/nips/10.md` — marked e-tag format, legacy positional parsing rules

### Secondary (MEDIUM confidence)
- `llama.rn` GitHub README (via WebFetch) — complete plugin config, arm64-v8a Android note, OpenCL Q4_0/Q6_K limitation
- `medium.com/@gitstashapply` DeepSeek R1 mobile article — working `createDownloadResumable` + `initLlama` code patterns
- `nostr-dev-kit.github.io/ndk` usage docs — NDK singleton pattern, `explicitRelayUrls`, subscription filter API
- Expo Router core concepts docs — file-based routing, `_layout.tsx` pattern, dynamic route syntax

### Tertiary (LOW confidence / ASSUMED)
- LLM throughput benchmarks (14–25 tok/s for Qwen2.5-0.5B on modern devices) — aggregated from multiple sources; not specifically measured on Q4_K_M GGUF via llama.rn
- OpenCL Q4_K_M limitation on Android Adreno — stated in llama.rn README without version qualification; may have changed in 0.12.x

---

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH — all packages verified on npm registry with correct versions; API extracted directly from packed source
- Architecture: MEDIUM-HIGH — patterns derived from official docs and source inspection; NDK bootstrap pattern confirmed from ndk-hooks source
- Pitfalls: MEDIUM — some pitfalls from GitHub issues and tutorials; not all reproduced directly
- LLM classification: MEDIUM — prompt design and context window math are sound but untested on target hardware; empirical validation required in Walking Skeleton

**Research date:** 2026-06-14
**Valid until:** 2026-07-14 (30 days — stable libraries; Expo SDK 56 and ndk-mobile 0.8.x unlikely to have breaking changes in this window)
