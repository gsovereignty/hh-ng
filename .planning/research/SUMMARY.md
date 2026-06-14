# Project Research Summary

**Project:** Nostr Topic Client (React Native + On-Device LLM)
**Domain:** Decentralized social client with on-device AI topic discovery
**Researched:** 2026-06-14
**Confidence:** MEDIUM-HIGH

---

## Executive Summary

This is a React Native mobile app that reads the Nostr global kind 1 note stream and automatically organizes notes into topic channels using an on-device LLM — no follow graph, no user-curated groups, no relay-side filtering. The product thesis is that autonomous topic discovery solves Nostr's two biggest retention problems: cold-start (no content for new users) and findability (no way to discover what is being discussed without following accounts first). The recommended build path uses Expo SDK 56 with the New Architecture always on, NDK Mobile for relay management, llama.rn for on-device GGUF inference, expo-sqlite + Drizzle for typed persistence, and Zustand for lightweight UI state.

The differentiating feature — open-vocabulary topic discovery via a generative LLM prompt — is technically feasible but carries the highest project risk. The LLM must classify notes faster than the relay delivers them on mid-range hardware, produce consistent topic labels that do not explode into thousands of near-duplicates, and do all of this without blocking the UI or crashing the process via OOM kill. These are solvable problems, but they require explicit architectural decisions (bounded queue, topic registry with consensus threshold, async model loading) that must be locked in before the classification pipeline is built. They cannot be bolted on later.

The recommended approach treats the LLM as an enrichment layer, not a gatekeeper. Notes are stored to SQLite immediately upon receipt; topic assignment happens asynchronously in the background. The UI shows notes in a provisional unclassified state and updates as classification completes. This decoupling makes the app functional even when the classification queue is backlogged, and it eliminates the worst cold-start UX failure mode: a blank screen while the model churns.

---

## Key Findings

### Recommended Stack

The stack is built around Expo SDK 56 (React Native 0.85, New Architecture always-on) with llama.rn for on-device inference. This combination is the only viable path for GGUF-based generative classification in a managed Expo workflow: llama.rn v0.10+ requires the New Architecture (Turbo Module / JSI), and Expo SDK 56 ships it by default. Expo CNG means llama.rn works via config plugins without ejecting, though a custom Dev Client build is required (Expo Go cannot load custom native modules).

NDK Mobile (ndk-mobile 0.8.43) is the correct Nostr layer. It ships SQLite-backed caching, multi-relay management with the outbox model, built-in reconnection, and NIP-46 signer adapters. expo-sqlite + Drizzle ORM handles the app's own typed persistence for classified notes and the topic taxonomy; Drizzle's useLiveQuery hook triggers reactive re-renders when new classified notes arrive in SQLite.

**Core technologies:**
- Expo SDK 56 / React Native 0.85: framework — New Architecture required for llama.rn JSI binding
- @nostr-dev-kit/ndk-mobile 0.8.43: Nostr relay layer — outbox model, SQLite cache, NIP-46, RN hooks
- llama.rn 0.12.4: on-device GGUF inference — llama.cpp binding with Metal (iOS) and OpenCL (Android) GPU acceleration
- Qwen2.5-0.5B-Instruct Q4_K_M (~400MB): default classification model — fits in 2-3GB RAM, runs on iPhone 12+ and Snapdragon 8 Gen 1+
- expo-sqlite + Drizzle ORM: typed SQLite persistence — reactive queries for real-time feed updates
- Zustand v5: UI state — lightweight, no React DOM dependency, AsyncStorage persist adapter
- expo-secure-store: nsec storage — iOS Keychain / Android Keystore exclusively
- expo-file-system: model download — GGUF files downloaded at runtime, never bundled in binary

**What NOT to use:** React Navigation v7 standalone (Expo Router v4 supersedes it), Redux Toolkit (7x larger than Zustand for this state surface), react-native-executorch Classification API (fixed label set, incompatible with open-vocabulary topic discovery), cloud LLM (out of scope), ndk-react (web target), Expo Go.

### Expected Features

**Must have (table stakes):**
- nsec import with secure Keychain/Keystore storage — with explicit key safety warning before entry
- NIP-46 remote signer (Nostr Connect) — for users who refuse to import nsec
- Preset relay connection on launch (4-6 hardcoded relays) — content must appear without configuration
- Kind 0 profile metadata fetch and display (name, avatar, NIP-05 badge)
- Kind 1 note display: content, author avatar, relative timestamp, URL links, image rendering
- NIP-10 reply threading (root + reply e-tags, both marked and positional formats)
- Channel list with last-activity sort and unread count badges
- Chronological chat-style note stream per topic channel
- Compose and publish kind 1 notes with optimistic UI
- NIP-25 reactions (like / kind 7) with count display
- Error states with retry; empty states with messaging

**Should have (differentiators):**
- Automatic topic channel discovery via on-device LLM — the entire product thesis
- Autonomous topic naming — LLM generates short canonical labels (3-5 words)
- New topic emergence — LLM creates new topic slots when content does not fit existing taxonomy
- Guest / browse-only mode — no key required to read topic channels (zero cold-start for new users)
- Interest picker at onboarding — 2-3 topic selections pre-populate channel bookmarks
- Recently active authors per channel (rolling 24h window of posting pubkeys)
- New note activity indicator ("N new notes" pill)

**Defer (v2+):**
- NIP-57 Zaps / Lightning payments
- Follow graph / following feed (contradicts product thesis)
- Direct messages (NIP-04 / NIP-17)
- NIP-29 groups or NIP-72 communities (competing mental model)
- Custom relay configuration UI
- Nostr search (NIP-50), Repost (NIP-18), Push notifications
- User blocking / muting (near-term safety priority but not v1)
- Multi-label topic assignment (Phase 5 or later)

### Architecture Approach

The architecture has six components connected by unidirectional data flow: Relay Pool Manager → Ingest Queue → LLM Classifier → SQLite → Zustand → React UI. The LLM is an enrichment layer, not a rendering prerequisite: notes land in SQLite unclassified immediately and `topic_id IS NULL` is a provisional state displayed in an "unclassified" holding channel rather than hidden. The single most important invariant is that the classification queue is bounded (max 200-500 events) with an explicit drop policy, because relay burst rates can exceed LLM throughput by 10-50x on mid-range hardware.

**Major components:**
1. Relay Pool Manager (NDK Mobile) — WebSocket connections to preset relays, kind 1 subscriptions with `since` sliding window, reconnect with re-subscription, event dedup before queue insertion
2. Ingest Queue — bounded in-memory FIFO (max 200-500 events); decouples relay throughput from LLM throughput; single consumer; drops oldest on cap
3. LLM Classifier (llama.rn) — zero-shot JSON prompt with grammar sampling to enforce output format; feeds known topic registry into every prompt; two-stage: map to existing topic or propose new one with consensus threshold before registry insertion
4. SQLite Persistence (expo-sqlite + Drizzle) — `events` table (topic_id nullable, indexed on topic_id + created_at DESC), `topics` canonical registry (persisted across sessions), `profiles` cache; WAL mode, batched writes
5. Topic State Store (Zustand) — active topic ID, unread counts, scroll position; heavy note data stays in SQLite; reactive via Drizzle useLiveQuery
6. Identity and Signing Module — abstracts NIP-46 (bunker relay, ~500ms-2s round-trip) vs local nsec (instant); nsec in expo-secure-store only

### Critical Pitfalls

1. **GGUF model bundled in app binary** — Apple rejects oversized IPAs; Play Store rejects oversized APKs. Prevention: download model at first launch with user consent and progress UI; never include `.gguf` in build artifacts.

2. **Android OOM kill during inference** — mid-range Android (3-4GB RAM) leaves insufficient headroom for models above 0.5B-1B parameters. Prevention: default to Qwen2.5-0.5B (~400MB); gate larger models behind runtime RAM check; call `releaseContext()` on AppState background event; test on 3-4GB device, not flagship.

3. **Classification queue unbounded growth causing crash** — relay burst rates (50-100 notes/second post-EOSE) vastly exceed LLM throughput (0.5-2 notes/second). Prevention: hard cap queue at 200-500 events; drop oldest on overflow; display notes immediately in unclassified state; sample the historical backfill.

4. **Topic explosion — LLM generating thousands of near-duplicate labels** — "Bitcoin", "BTC", "bitcoin price", "crypto (bitcoin)" all appear as separate topics. Prevention: persisted canonical topic registry seeded with 10-15 topics; require 3+ notes to consensus-agree on a new label; fuzzy dedup (lowercase + Levenshtein) on proposals; cap at ~50 active topics.

5. **nsec stored in AsyncStorage (plaintext)** — AsyncStorage is unencrypted; on a rooted device, the private key is trivially readable. In Nostr, key compromise is permanent and irrecoverable. Prevention: expo-secure-store exclusively; grep codebase for AsyncStorage near key material.

Additional major pitfalls: NIP-46 handshake failure with no visible retry (use 30-60s timeout, prominent nsec fallback in error state); WebSocket reconnection not re-subscribing (NDK enableReconnect + heartbeat); JS bridge bottleneck during note burst (batch events, FlashList not FlatList, throttled setState); thermal throttling degrading classification after 150s sustained inference (GPU offloading, duty cycling).

---

## Implications for Roadmap

The dependency chain is explicit: SQLite schema → Relay ingestion → LLM classifier → Topic channel UI → Publishing → Polish. The LLM pipeline is the critical path for the entire product. Its architectural invariants (bounded queue, topic registry, async model loading) must be locked in Phase 1 even if the initial implementation uses a stub classifier. Building the UI first and discovering the classification pipeline cannot keep up is the most common failure mode — by then the architecture is hard to change.

### Phase 1: Core Loop (End-to-End Critical Path)

**Rationale:** Validate the entire pipeline with a stub before writing any production LLM code. This isolates the risk: if the queue, storage, or UI has fundamental problems, discovering them with a hardcoded "General" classifier is much cheaper than discovering them after complex LLM prompt engineering.
**Delivers:** App that receives kind 1 notes from relays, stores them in SQLite, assigns them to topics (stub), and renders a working channel list and channel view.
**Build order within phase:**
  1. SQLite schema + Drizzle migrations (events, topics, profiles tables)
  2. NDK Mobile relay pool — preset relays, kind 1 subscription since last 24h
  3. Ingest Queue — bounded FIFO, dedup by event ID, drop policy
  4. LLM stub — hardcode topic = "General" to validate pipeline
  5. ChannelList + ChannelView UI — Zustand + Drizzle useLiveQuery, FlashList
  6. Real llama.rn integration — swap stub, model download with progress UI
**Pitfall avoidance:** Bounded queue (C3), GGUF not bundled (C1), notes displayed before classification (M7)
**Research flag:** NEEDS physical-device benchmark — classification throughput on Snapdragon 765G-class hardware is an open empirical question that determines model size choice and queue strategy.

### Phase 2: Identity and Publishing

**Rationale:** Reading works without auth. Separating auth from the core loop keeps Phase 1 focused on the riskiest technical challenge.
**Delivers:** Full Nostr identity (nsec or NIP-46), note composition and publishing, NIP-10 reply threading.
**Build order within phase:**
  1. Local nsec auth — import, expo-secure-store, key safety warning screen
  2. Compose + publish — build unsigned event, sign locally, optimistic SQLite insert
  3. NIP-46 auth flow — QR/URI paste, client keypair management, bunker relay round-trip
  4. NIP-10 reply threading — parse root + reply e-tags, render reply trees
**Pitfall avoidance:** nsec exclusively in Keychain/Keystore (M5), NIP-46 with 30-60s timeout + visible retry + nsec fallback (M2)
**Research flag:** NEEDS physical device testing with real signers (Amber, nsec.app) — NIP-46 handshake with signer backgrounded by iOS is the primary real-world failure mode.

### Phase 3: Classification Quality

**Rationale:** The stub classifier from Phase 1 must be upgraded to produce coherent, stable topic channels. This is the core product experience and most of the prompt engineering work lives here.
**Delivers:** Meaningful topic taxonomy that does not explode; stable labels across restarts; classification that handles short reply notes correctly.
**Build order within phase:**
  1. Topic registry — persisted in SQLite, seeded with 10-15 Nostr community topics
  2. Two-stage prompt + grammar sampling — map to existing topic first, then propose new
  3. Consensus threshold for new topics — require 3+ notes before inserting new label
  4. Fuzzy dedup on topic proposals — lowercase normalization + Levenshtein before insert
  5. Batch classification (3-5 notes per prompt) — throughput improvement
  6. Cold start UX — async model load, "AI classifying..." badge, persist last session topics
  7. Reply-aware classification — include parent note content for short reply notes
**Pitfall avoidance:** Topic explosion (C4), topic label instability across restarts (m8), reply context for short notes (m7)

### Phase 4: Performance and Polish

**Rationale:** Core loop works; now make it production-worthy across hardware tiers before adding surface area.
**Delivers:** Smooth UI under load, battery-conscious inference, Android OOM mitigation, profiled on real mid-range hardware.
**Build order within phase:**
  1. Profile fetch + cache — kind 0 events for display names and avatars
  2. Android OOM mitigation — runtime RAM check, releaseContext() on background, 32-bit device graceful degradation
  3. Thermal throttling mitigation — inference duty cycle, GPU offloading enabled, pause on background
  4. FlashList + bridge batch optimization — measure frame rate under 1000+ note channel
  5. Unread count tracking — persist last-read position per topic
  6. NDK subscription lifecycle — custom hook with useEffect cleanup to prevent zombie subscriptions
**Pitfall avoidance:** Android OOM (C2), thermal throttling (M1), JS bridge bottleneck (M4), subscription leaks (m5)
**Research flag:** NEEDS physical device testing on mid-range Android (3-4GB RAM). Emulator results are not representative — no GPU acceleration, no thermal throttling.

### Phase 5: Social and Discovery Features

**Rationale:** Core experience is stable; now add the social and discovery layer that drives retention.
**Delivers:** Reactions, recently active authors, trending channels, onboarding interest picker, guest mode.
**Build order within phase:**
  1. NIP-25 reactions — kind 7 publish, count display, optimistic UI
  2. Recently active authors per channel — rolling 24h pubkey window, avatar strip
  3. New note activity indicator — "N new notes" pill, scroll-to-top on tap
  4. Channel trending — notes-per-minute rate, activity-burst sort
  5. Guest / browse-only mode — read channels without a key
  6. Onboarding interest picker — 2-3 topic selections, pre-populate channel bookmarks
  7. Empty state polish — hardcoded "featured topics" shown while model bootstraps on first launch
**Pitfall avoidance:** Empty channel day-1 retention failure (m6)

### Phase Ordering Rationale

- Phase 1 before Phase 2: reading works without auth; separating auth keeps Phase 1 focused on the riskiest technical challenge
- Phase 1 before Phase 3: stub classifier validates the queue + storage + UI pipeline cheaply before investing in registry and prompt engineering
- Phase 3 before Phase 4: no point profiling performance before the classifier produces real output — topic explosion or queue backlog changes the performance profile entirely
- Phase 4 before Phase 5: social features on a janky, battery-draining app will not retain users

### Research Flags

Phases needing deeper research during planning:
- **Phase 1 (LLM integration):** Classification throughput on mid-range Android is an open empirical question. Benchmark spike required before model size is finalized. If Qwen2.5-0.5B cannot classify at >=1 note/second on Snapdragon 765G, the architecture must change (batch prompts, smaller model, or accept visible queue lag).
- **Phase 2 (NIP-46):** Integration with real signer apps on real mobile networks needs validation. The "signer backgrounded by iOS" failure mode is not testable on emulator.
- **Phase 3 (topic taxonomy):** Consensus threshold (3+ notes) and fuzzy dedup similarity threshold are heuristics. Need empirical tuning on live Nostr relay data.

Phases with standard patterns (skip research-phase):
- **Phase 2 (nsec local auth):** Well-documented expo-secure-store pattern; no novel decisions.
- **Phase 5 (NIP-25 reactions):** Straightforward kind 7 publish; well-documented across Nostr clients.

---

## Confidence Assessment

| Area | Confidence | Notes |
|------|------------|-------|
| Stack | HIGH | Expo SDK 56 + NDK Mobile + llama.rn is a known-working combination. Version choices current as of June 2026. Minor caveat: NDK Mobile last published ~5 months ago — verify active maintenance. |
| Features | HIGH | Table stakes derived from analysis of Damus, Primal, Amethyst and NIP specs. Anti-features are clearly reasoned. Priority matrix maps directly to build order. |
| Architecture | MEDIUM | Component design and data flow patterns are well-established. The LLM-as-streaming-classifier pattern at relay throughput is novel — throughput numbers (0.5-2 notes/second) are estimates requiring device benchmarks to confirm. |
| Pitfalls | HIGH | Critical pitfalls have specific reproduction conditions, consequences, and mitigations. Most have been encountered in production apps and are documented in primary sources. |

**Overall confidence:** MEDIUM-HIGH

### Gaps to Address

- **LLM throughput on mid-range Android:** Can Qwen2.5-0.5B Q4_K_M classify at >=1 note/second on Snapdragon 765G with OpenCL? This determines queue depth, batch strategy, and cold-start UX acceptability. Must be benchmarked in Phase 1 before model choice is finalized.
- **NDK Mobile maintenance status:** Last npm publish was ~5 months ago. Verify the package is actively maintained and compatible with expo-sqlite under SDK 56 New Architecture before committing to it as the relay layer.
- **llama.rn + Expo CNG end-to-end validation:** The expo-build-properties config plugin for Metal entitlements needs to be validated with a real Dev Client build. If it breaks, the fallback (bare workflow) is a significant migration cost.
- **Topic taxonomy convergence rate:** How quickly does the registry converge to stable topics on a live relay? The 3+ consensus threshold and 10-15 seed topics are heuristics that need empirical tuning. A registry taking 30 minutes to show meaningful channels is a day-1 retention failure.
- **iOS background inference:** iOS aggressively suspends background tasks. If the app is backgrounded while classifying, the queue stalls until foregrounding. Whether this is acceptable (or requires foreground-only classification with a visible indicator) needs a design decision before Phase 1 is spec'd.

---

## Sources

### Primary (HIGH confidence)
- llama.rn GitHub (mybigday/llama.rn) — v0.12.4, New Architecture requirement, Metal/OpenCL platform details
- Expo SDK 56 Changelog (expo.dev) — RN 0.85, New Architecture always-on
- @nostr-dev-kit/ndk-mobile npm v0.8.43 — feature set confirmed
- NIP-10, NIP-25, NIP-46 specifications (nostr-protocol/nips)
- Apple App Store Review Guidelines — binary size and runtime download requirements
- Android Developer Docs — LMK, memory management

### Secondary (MEDIUM confidence)
- Callstack @callstack/ai GitHub — Vercel AI SDK wrapper for llama.rn
- React Native ExecuTorch v0.8.0 release notes (Software Mansion)
- Drizzle ORM + expo-sqlite integration docs
- Nostr UX Patterns (nostr-ux.com) — onboarding, core interactions
- Best Nostr Apps 2026 comparison (Damus, Primal, Amethyst)
- FlashList performance comparison (Shopify)
- State of React 2025 / Zustand adoption data

### Tertiary (LOW confidence — needs validation)
- Classification throughput estimates (0.5-2 notes/second) — derived from general llama.cpp mobile benchmarks, not llama.rn-specific measurements on target hardware
- Topic taxonomy convergence heuristics (3+ consensus threshold, 50-topic cap) — derived from academic topic modelling literature, not Nostr-specific data

---
*Research completed: 2026-06-14*
*Ready for roadmap: yes*
