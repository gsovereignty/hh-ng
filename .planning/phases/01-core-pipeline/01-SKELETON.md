# Walking Skeleton — Nostr Topic Client

**Phase:** 1
**Generated:** 2026-06-14

## Capability Proven End-to-End

A user opens the app on a physical device, the GGUF model downloads with a progress bar, a live kind 1 note arrives from a preset relay, the on-device LLM classifies it into a discovered topic stored in SQLite, and that topic appears as a tappable channel whose feed shows the note in chronological chat order — the full relay → LLM → SQLite → UI path, with no auth and no configuration.

## Architectural Decisions

| Decision | Choice | Rationale |
|---|---|---|
| Framework | Expo SDK 56 (managed + CNG) + React Native 0.85, Expo Router v4 | New Architecture always-on (required by llama.rn); file-based routing supersedes React Navigation for new Expo projects (CLAUDE.md) |
| On-device LLM | llama.rn 0.12.4 + Qwen2.5-0.5B-Instruct Q4_K_M GGUF | Open-vocabulary topic discovery needs a generative model (not a fixed-label classifier); 0.5B fits 2–3GB RAM at ~14–25 tok/s on modern devices |
| Data layer | expo-sqlite + drizzle-orm 0.45.2, migrations via useMigrations hook at launch | Type-safe SQL for topic/note channel filtering; runtime migration (not drizzle-kit push — embedded SQLite) |
| Relay layer | @nostr-dev-kit/ndk-mobile 0.8.43 (NDKHeadless + NDKCacheAdapterSqlite) | NDK owns WebSocket lifecycle, dedup by event id, auto-reconnect (outbox model), and kind 0 profile caching in its own SQLite db |
| State management | Zustand 5.0.14 | Lightweight global state for model status, queue length, download progress, active topic |
| Classification queue | In-memory bounded array (max 500), drop-oldest, sequential worker with setImmediate yield | TOPIC-05 — never stall/crash on relay burst exceeding LLM throughput; preserves freshness for the recency sort |
| Model storage | expo-file-system documentDirectory (legacy createDownloadResumable) | ~400MB GGUF must survive restarts (not cacheDirectory) and is never bundled (Apple/Google binary limits — TOPIC-04) |
| Auth | None — read-only | Phase 1 is entirely read-only; identity deferred to Phase 2 |
| Directory layout | `app/` (routes) + `src/{db,llm,nostr,stores,components,hooks,lib}/` + `drizzle/migrations/` | Layer-by-concern under src/; routes own screens; two separate SQLite dbs (app.db for Drizzle, ndk-cache.db for NDK) |
| Native build config | app.config.ts (TS, not app.json) with llama.rn entitlements + arm64-v8a; metro/babel SQL bundling | Avoids llama.rn config-plugin ES Module conflict (Pitfall 1), enables iOS Metal (Pitfall 2), resolves Drizzle .sql imports (Pitfall 3) |

## Stack Touched in Phase 1

- [x] Project scaffold — Expo SDK 56 + Expo Router + TypeScript, native config plugins (Plan 01)
- [x] Routing — `app/index.tsx` (channel list) and `app/channel/[id].tsx` (feed) real routes (Plans 01, 03)
- [x] Database — real write (classifyAndPersist upserts topics + inserts notes, Plan 02) AND real read (channel list + feed queries, Plan 03)
- [x] UI — interactive channel list tap → feed navigation, wired to live SQLite data and the model download hook (Plans 03, 04)
- [x] Deployment — local full-stack run on a physical device via `npx expo prebuild && npx expo run:ios --device` / `run:android --device` (custom dev client; Expo Go cannot load llama.rn)

## Out of Scope (Deferred to Later Slices)

- Authentication of any kind — nsec, NIP-46, guest keypair (Phase 2)
- First-launch onboarding flow with Wi-Fi advisory + estimated time (Phase 2; Phase 1 ships only a basic progress bar — D-04)
- Publishing, replying, reacting (Phase 3 — PUB-01/02/03)
- Unread count badge (CHAN-03), 24h rolling active-author strip persistence (CHAN-04 full), swipe-to-hide (CHAN-05) — Phase 3
- Profile detail screen / NIP-05 verification UI (PROF-01) — Phase 3 (Phase 1 only fetches+caches kind 0 for inline display — PROF-02)
- Relay management UI — v2
- Topic batching, multi-label assignment, trending indicators, search — v2 (Phase 1 classifies one note at a time, single-label, pure discovery)

## Subsequent Slice Plan

Each later phase adds vertical slices on top of this skeleton without altering its architectural decisions (framework, LLM, data layer, relay layer remain fixed):

- **Phase 2 — Identity & Onboarding:** Add nsec (Keychain/Keystore), NIP-46 Nostr Connect, and guest keypair sign-in, plus a polished first-launch flow that wraps the existing model download step. NDK gains a signer; the read-only pipeline is unchanged.
- **Phase 3 — Publishing & Social:** Add compose/reply/react (kind 1 + NIP-10 + NIP-25), unread badges, the full 24h active-author strip, swipe-to-hide, and the profile detail screen. Publishing produces standard events that re-enter the same classification pipeline.

## Acceptance Milestone

The Walking Skeleton is accepted when, on a physical device, all five ROADMAP Phase 1 success criteria are demonstrably true end-to-end: (1) connects to preset relays and receives kind 1 notes with no config; (2) notes classify in the background via Qwen2.5-0.5B; (3) channel list sorted by recent activity; (4) tap a channel to read notes with avatar/name/timestamp/links/images/threads; (5) GGUF downloads on first launch with a visible progress indicator and is never bundled. This is verified across the blocking human-verify checkpoints in Plans 01, 02, 04, and 05.
