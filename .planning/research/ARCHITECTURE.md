# Architecture Research

**Project:** Nostr Topic Client
**Researched:** 2026-06-14
**Confidence:** MEDIUM — Core patterns are well-established; LLM-as-classifier at streaming scale is novel and carries implementation risk

---

## System Overview

```
┌─────────────────────────────────────────────────────────────────┐
│                         React Native App                        │
│                                                                 │
│  ┌───────────────┐   ┌───────────────────────────────────────┐  │
│  │  UI Layer     │   │         Service Layer                 │  │
│  │               │   │                                       │  │
│  │  ChannelList  │   │  ┌─────────────┐  ┌───────────────┐  │  │
│  │  ChannelView  │◄──┼──│ Topic Store │  │  Relay Pool   │  │  │
│  │  ComposeBox   │   │  │  (Zustand)  │  │ (nostr-tools) │  │  │
│  │  ProfileView  │   │  └──────┬──────┘  └──────┬────────┘  │  │
│  │  AuthScreen   │   │         │                │           │  │
│  └───────────────┘   │  ┌──────▼──────┐  ┌──────▼────────┐  │  │
│                       │  │  SQLite DB  │  │  Ingest Queue │  │  │
│                       │  │  (op-sqlite)│  │  (in-memory)  │  │  │
│                       │  └─────────────┘  └──────┬────────┘  │  │
│                       │                          │           │  │
│                       │                   ┌──────▼────────┐  │  │
│                       │                   │  LLM Engine   │  │  │
│                       │                   │  (llama.rn)   │  │  │
│                       │                   │  native thread│  │  │
│                       │                   └───────────────┘  │  │
│                       └───────────────────────────────────────┘  │
└─────────────────────────────────────────────────────────────────┘
         │                                        │
    WebSocket                               NIP-46 Relay
    Connections                            (signing only)
         │
  ┌──────┴──────┐
  │ Nostr Relays│
  │ (3-5 preset)│
  └─────────────┘
```

---

## Core Components

### 1. Relay Pool Manager

**Purpose:** Maintain persistent WebSocket connections to preset relays; subscribe to kind 1 events; handle reconnection.

**Inputs:** Preset relay URL list (hardcoded in v1), subscription filter parameters (kinds: [1], since: last-known-timestamp)

**Outputs:** Raw Nostr events pushed into the Ingest Queue; relay status for UI indicators

**Technology:** `nostr-tools` SimplePool with `enableReconnect: true` and `enablePing: true`. SimplePool auto-updates `since` on reconnect to the timestamp of the last received event +1, preventing duplicate delivery at the relay level.

**Threading:** Runs on the JS thread via React Native's built-in WebSocket API. SimplePool handles multiplexing across 3-5 relays transparently. WebSocket events are lightweight callbacks — no heavy computation happens here.

**Key behaviors:**
- On startup: subscribe with `since: (now - 24h)` to bootstrap recent history; after EOSE, switch to live `since: lastSeen`
- Deduplication of the same event arriving from multiple relays happens via event-id (SHA256) keyed Set before queue insertion
- No user relay configuration in v1 — URL list is a constant

---

### 2. Ingest Queue

**Purpose:** Decouple the high-throughput relay stream from the low-throughput LLM inference. Absorb bursts. Control backpressure.

**Inputs:** Deduplicated raw Nostr events from Relay Pool Manager

**Outputs:** Events popped one-at-a-time by the Classifier

**Technology:** Plain in-memory FIFO array managed in a Zustand store slice or a simple module-level queue. No persistence required — lost events on kill are acceptable because the relay `since` filter will re-deliver them on next launch.

**Threading:** Queue push/pop both happen on JS thread. The queue itself is not the bottleneck — the LLM is. Backpressure strategy: cap queue at ~500 events; drop oldest unprocessed notes when cap is exceeded (they will reappear from relay history on next session). Log drops for observability.

**Key behaviors:**
- Single-consumer: the Classifier drains one event at a time in sequence
- Queue depth is observable by UI (shows "X notes being processed" during cold start)
- Priority slot: events whose `event.id` matches a thread the user is currently viewing should jump the queue

---

### 3. LLM Classifier (on-device)

**Purpose:** Classify each kind 1 note into a topic label; autonomously discover and name new topics; update the topic taxonomy over time.

**Inputs:** Note content (event.content, event.pubkey, event.created_at), current topic taxonomy (list of known topic labels + descriptions)

**Outputs:** (event_id, topic_label, confidence_score); occasionally a new topic label + description when content does not fit existing topics

**Technology:** `llama.rn` (mybigday/llama.rn) — React Native binding of llama.cpp. Inference runs on native C++ thread pool (not the JS thread). The JSI bridge handles async invocation; streaming token callbacks flow over JSI directly. Metal GPU acceleration on iOS, Hexagon NPU on Android (where available via llama.rn build flags).

**Model recommendation:** Qwen2.5-1.5B-Instruct Q4_K_M or Llama-3.2-1B-Instruct Q4_K_M. At 1B parameters with 4-bit quantization the model file is ~800MB–1GB, fits in RAM on modern devices, and inference takes ~500ms–2s per note on CPU — acceptable latency for a background queue. A 3B model improves classification quality but doubles RAM and latency; treat as a user-selectable option in a later phase.

**Prompt strategy:** Zero-shot classification with a structured system prompt:
```
You are a topic classifier for short social media posts.
Given the post below, return ONLY a JSON object:
{"topic": "<topic_name>", "confidence": 0.0-1.0, "is_new_topic": false}
If the post does not fit any existing topic, set is_new_topic: true and propose a topic name.
Known topics: [<serialized topic list>]
Post: <content>
```
Grammar sampling (llama.rn supports it) should be used to enforce JSON output format, eliminating parse failures.

**Threading (critical):** llama.rn uses a C++ ThreadPool internally. The `context.completion()` call returns a Promise; the native inference runs off the JS thread. However, the streaming token callback fires on the JS thread via JSI. Keep the prompt short and use `stop: ["}"]` to terminate early once JSON closes. Never call `completion()` without awaiting the previous call — llama.rn's slot system handles parallelism internally, but a single-consumer queue pattern avoids complexity.

**Cold start behavior (see dedicated section below)**

---

### 4. SQLite Persistence Layer

**Purpose:** Durable storage of notes, topic assignments, topic taxonomy, and user profile cache. The source of truth for all UI queries.

**Inputs:** Classified events (event + topic label) from Classifier; user actions (compose, reply); profile fetches

**Outputs:** Paginated note lists by topic; topic list with note counts; thread trees; user profile data

**Technology:** `@op-engineering/op-sqlite` — JSI-based, synchronous-capable, ~5-8x faster than react-native-sqlite-storage. Use `executeAsync()` for writes (non-blocking) and sync reads inside components only when the result set is small. Enable WAL mode for concurrent read/write.

**Schema (core tables):**
```sql
events (
  id TEXT PRIMARY KEY,       -- Nostr event id (SHA256)
  pubkey TEXT,
  created_at INTEGER,
  content TEXT,
  raw_json TEXT,             -- full event for signing verification
  topic_id INTEGER,          -- FK → topics.id, NULL until classified
  topic_confidence REAL,
  FOREIGN KEY(topic_id) REFERENCES topics(id)
)

topics (
  id INTEGER PRIMARY KEY,
  label TEXT UNIQUE,         -- human-readable name from LLM
  description TEXT,          -- LLM-generated description
  note_count INTEGER DEFAULT 0,
  last_active_at INTEGER,
  is_pinned INTEGER DEFAULT 0
)

profiles (
  pubkey TEXT PRIMARY KEY,
  display_name TEXT,
  avatar_url TEXT,
  about TEXT,
  fetched_at INTEGER
)
```

**Key behaviors:**
- Write classified events in batches (every 10 events or every 2 seconds, whichever comes first) using a transaction — far more efficient than row-by-row inserts
- `topic_id IS NULL` means "pending classification" — UI shows these in a loading state or hides them until classified
- Index on `(topic_id, created_at DESC)` for channel view queries
- Index on `id` for deduplication checks

---

### 5. Topic State Store

**Purpose:** In-memory reactive state for the UI. Derived from SQLite; not the source of truth — SQLite is.

**Inputs:** Topic list query results from SQLite; classification events from Classifier

**Outputs:** Observable state for React components (topic list, active topic notes, unread counts)

**Technology:** Zustand with MMKV persistence for lightweight UI state (selected topic, scroll positions, dismissed topics). Heavy data (note lists) comes from op-sqlite queries via hooks, not Zustand — Zustand holds only IDs and metadata.

**Pattern:**
```
SQLite ──(query)──► Zustand store ──(hook)──► React component
                         ▲
        Classifier ──(write event)──►SQLite ──(notify)──► re-query
```

Use a simple polling interval (1-2 seconds) or SQLite update hook to notify Zustand when new classified notes arrive. Avoid loading all notes into memory — query paginated slices of 50 notes per topic.

---

### 6. Identity & Signing Module

**Purpose:** Manage user identity (keypair), sign outgoing events, abstract over NIP-46 vs local nsec.

**Inputs:** Events to be signed (from compose/reply flows); NIP-46 connection string or user-entered nsec

**Outputs:** Signed Nostr events ready for publish; public key for subscription filters

**Technology:** `nostr-tools` for keypair operations, event hashing/signing (local nsec path). NIP-46 path uses nostr-tools' NIP-46 utilities + a dedicated WebSocket connection to the bunker relay.

**NIP-46 Flow:**
```
1. User scans QR / pastes bunker:// URI
2. App generates disposable client-keypair (stored in MMKV, not user-visible)
3. App subscribes to kind:24133 events on bunker relay, p-tagged to client pubkey
4. To sign: app sends encrypted kind:24133 {method:"sign_event", params:[event_json]}
5. Bunker responds with encrypted kind:24133 {result: signed_event_json}
6. App publishes signed event to relays
```

**Key behaviors:**
- NIP-46 adds ~500ms–2s round-trip latency per signing operation (relay RTT x2); acceptable for compose/reply, never used for read path
- Store bunker URI and client-keypair in MMKV encrypted storage; never in SQLite (SQLite is not encrypted)
- Local nsec path: store in iOS Keychain / Android Keystore via `react-native-keychain`; never in AsyncStorage or MMKV unencrypted
- The Identity Module is stateless from the LLM perspective — reading notes requires no signing

---

### 7. UI Layer

**Purpose:** Present topic channels, note feeds, compose flow, profiles.

**Technology:** React Native with standard navigation (Expo Router or React Navigation v7). No web-specific UI — native components only.

**Component structure:**
```
App
├── AuthStack
│   ├── WelcomeScreen        -- NIP-46 or nsec sign-in choice
│   ├── NIP46ConnectScreen   -- QR scan / URI paste
│   └── LocalKeyScreen       -- nsec entry
└── MainStack (tab navigator)
    ├── ChannelListTab
    │   ├── TopicChannelList -- list of discovered topics with unread badges
    │   └── ChannelView      -- chat-style note list for one topic
    │       ├── NoteItem
    │       ├── ReplyThread  -- collapsed by default, expandable
    │       └── ComposeBar
    ├── SearchTab (future)
    └── ProfileTab
        └── ProfileView
```

**Key behaviors:**
- ChannelView uses a FlashList (not FlatList) for virtualized rendering of large note lists
- Optimistic UI for compose: show user's note immediately, mark as pending until relay ACK
- UI never blocks on LLM — classification state is "pending" decorators on notes, not loading spinners blocking interaction

---

## Data Flow

### Happy Path: Relay Note → Topic Channel

```
Relay WebSocket
    │
    │  EVENT {id, pubkey, created_at, content, ...}
    ▼
Deduplication Check (Set<event_id> in memory)
    │ (new)
    ▼
Ingest Queue (FIFO array, max 500)
    │
    │  (Classifier loop pops one)
    ▼
LLM Classifier (llama.rn, native thread)
    │  Prompt: note content + known topics
    │  Output: {topic: "bitcoin", confidence: 0.87}
    ▼
SQLite Write (async batch transaction)
    │  UPDATE events SET topic_id=X WHERE id=Y
    ▼
Zustand notify (poll or SQLite hook)
    │
    ▼
React re-render: ChannelList badge updates, ChannelView appends note
```

### Compose / Publish Path

```
User types note in ComposeBar
    │
    ▼
Identity Module: build unsigned event
    │
    ├── (NIP-46 path) ──► kind:24133 request to bunker relay
    │                         ◄── kind:24133 response (signed event)
    │
    └── (nsec path) ──► sign locally with nostr-tools
    │
    ▼
Publish to all connected relays (SimplePool.publish)
    │
    ▼
Optimistic UI: insert event into local SQLite immediately
    (topic: same as current channel, no LLM needed for own notes)
    │
    ▼
Relay OK acknowledgment (discard or log)
```

### Cold Start Flow

```
App Launch
    │
    ├── Load SQLite: existing topics + last 100 notes per topic → show immediately
    │   (if no data: show empty state + "Discovering topics..." indicator)
    │
    ├── Relay Pool: connect, subscribe since=(last_event_timestamp or now-24h)
    │
    ├── LLM: load model (blocking, 2-8 seconds depending on model size + device)
    │   ├── Show loading indicator: "Loading AI model..."
    │   └── Queue notes during load; do not drop them
    │
    └── After model loaded: drain queue
        ├── First ~20 notes classified → first topics appear in channel list
        └── Queue drains at ~1 note/sec–2 notes/sec thereafter (continuous)
```

---

## Critical Path

The minimum chain required for the app to function at all:

```
1. LLM model file present on device (downloaded or bundled)
        ↓
2. llama.rn loads model → context initialized
        ↓
3. Relay Pool connects to ≥1 relay → receives kind 1 events
        ↓
4. Ingest Queue receives events → Classifier pops and processes
        ↓
5. SQLite receives classified rows → topic list is non-empty
        ↓
6. ChannelList renders topics → user can tap into a channel
        ↓
7. ChannelView renders notes → user sees content
```

Every link in this chain must work before the user sees meaningful content. Phase 1 of the build must close this entire loop end-to-end, even with a stub LLM (hardcoded topic assignment) if needed.

**Single biggest risk:** LLM model loading latency on cold start (2-8 seconds) + classification throughput (0.5-2 notes/second). A device receiving 50 notes/second from busy relays will never drain the queue. Mitigations: subscribe with tight `since` window (last 1 hour, not 24 hours), aggressively cap queue, accept that the LLM is a best-effort enrichment layer rather than a hard requirement for showing content.

---

## Architectural Decisions

### Decision 1: LLM as enrichment, not gatekeeper

Notes are stored in SQLite immediately upon receipt (without a topic). The LLM assigns topics asynchronously. The UI shows unclassified notes in a "General" fallback channel rather than hiding them. This means the app is functional even if LLM inference is slow or the queue is backed up.

### Decision 2: Single-consumer queue for LLM

Only one inference runs at a time. llama.rn supports parallel slots (`n_parallel` up to 8), but for a classification workload on mobile, parallel inference would saturate CPU/memory and cause thermal throttling. Sequential single-consumer keeps the device cool and the UI responsive. If throughput is insufficient, batching multiple notes into one prompt (classify 5 at once, return JSON array) is the preferred optimization.

### Decision 3: SQLite as primary store, not Zustand

Zustand holds UI state (which topic is selected, scroll position, unread counts). All note data lives in SQLite. This prevents memory pressure from accumulating thousands of notes in JS heap. op-sqlite's JSI synchronous reads are fast enough for UI queries (<1ms for indexed queries).

### Decision 4: Deduplication at two levels

Level 1 (memory): `Set<event_id>` checked before queue insertion — prevents the LLM from classifying the same note twice when it arrives from multiple relays.

Level 2 (database): SQLite `PRIMARY KEY` on `events.id` — `INSERT OR IGNORE` prevents duplicate rows even if memory dedup fails (e.g., after app restart with overlapping `since` window).

### Decision 5: Topic taxonomy is mutable and LLM-driven

The `topics` table is seeded empty. The LLM populates it. When confidence is low (<0.5) and `is_new_topic: true`, insert a new topic row. This means the channel list is entirely emergent. Downside: the LLM may create near-duplicate topics ("Bitcoin", "BTC", "bitcoin price"). Mitigation: include existing topic labels in every prompt (the model will map similar content to an existing label if the label is visible); apply fuzzy deduplication on new topic names before insert (Levenshtein distance or simple lowercase normalization).

### Decision 6: NIP-46 bunker relay is separate from content relays

The bunker relay connection (for signing) is a dedicated `SimplePool` or raw WebSocket, not mixed into the content relay pool. This isolates signing latency from feed performance and makes it easier to tear down / reconnect the signing channel independently.

---

## Build Order

Dependencies flow bottom-up. Each phase delivers a testable vertical slice.

### Phase 1: Core Loop (critical path closure)

Build in this order within the phase:
1. **SQLite schema + migrations** — everything else writes here
2. **Relay Pool Manager** — get events flowing in; store raw (unclassified) events
3. **LLM Classifier stub** — hardcode all notes to "General" topic; verify queue + storage pipeline works
4. **ChannelList + ChannelView UI** — render topics from SQLite; verify end-to-end
5. **Real LLM integration** — swap stub for llama.rn; verify classification appears in UI

Milestone: User can launch app, see notes appear in topic channels (even if mostly "General"), interact with feed.

### Phase 2: Identity & Publishing

1. **Local nsec auth** — sign in, persist key in Keychain/Keystore
2. **Compose + publish** — build event, sign locally, publish to relay pool, optimistic insert
3. **NIP-46 auth flow** — UI for bunker URI, client-keypair management, sign via relay round-trip
4. **Reply threading** (NIP-10 e/p tags) — parse thread roots, display reply trees in ChannelView

Milestone: User can sign in, post notes, reply to threads.

### Phase 3: Classification Quality

1. **Topic taxonomy management** — fuzzy dedup, merging near-duplicate topics
2. **Confidence thresholds + fallback** — tune prompt, grammar sampling for JSON enforcement
3. **Batch classification** — classify 3-5 notes per prompt to improve throughput
4. **Model download flow** — if model is not bundled, download + progress UI
5. **Cold start UX** — progress indicator during model load, queue depth display

Milestone: Topics are coherent and meaningful; classification backlog drains reasonably fast.

### Phase 4: Polish & Performance

1. **Profile fetch + cache** — kind 0 events for display names, avatars
2. **Presence / activity indicators** — last-active-at per topic from SQLite
3. **FlashList optimization** — measure and tune rendering of large note lists
4. **Battery/thermal management** — pause inference when app is backgrounded, resume on foreground
5. **Unread counts** — track last-read position per topic in MMKV

---

## Key Risks Requiring Phase-Specific Research

| Risk | Phase | Notes |
|------|-------|-------|
| LLM throughput vs relay ingestion rate | Phase 1/3 | Need to benchmark on real devices; may need to throttle subscriptions |
| Model file size and download UX | Phase 3 | Bundling ~800MB in the app binary is impractical; need OTA download strategy |
| llama.rn Android NDK build complexity | Phase 1 | Android build with OpenCL/Hexagon NPU has known setup friction |
| NIP-46 relay round-trip latency on mobile networks | Phase 2 | Need to test with real bunkers (nsec.app, Amber) on mobile connections |
| Topic taxonomy divergence over time | Phase 3 | LLM may create 500 micro-topics; need merging/pruning strategy |
| iOS Keychain access on first launch | Phase 2 | Keychain entitlements must be configured; test on real device, not simulator |

---

## Sources

- llama.rn GitHub: https://github.com/mybigday/llama.rn
- llama.rn threading/agent docs: https://github.com/mybigday/llama.rn/blob/main/AGENTS.md
- NIP-46 specification: https://github.com/nostr-protocol/nips/blob/master/46.md
- nostr-tools SimplePool: https://github.com/nbd-wtf/nostr-tools
- nostr-relaypool-ts deduplication: https://github.com/adamritter/nostr-relaypool-ts
- op-sqlite architecture: https://op-engineering.github.io/op-sqlite/docs/installation/
- React Native JSI blocking issue: https://github.com/facebook/react-native/issues/33006
- Quantized LLM mobile inference: https://arxiv.org/html/2512.06490v1
- Storage benchmark (MMKV vs WatermelonDB vs AsyncStorage): https://github.com/mrousavy/StorageBenchmark
- Background task patterns in React Native: https://dev.to/medaimane/background-processing-in-react-native-exploring-techniques-for-efficient-task-handling-2cbf
