# Resume Here — Nostr Topic Client

_Paused 2026-06-15. Read this first._

## What this project is
A **React Native / Expo (SDK 56)** app for iOS + Android. It connects to public Nostr
relays, pulls kind-1 notes, and uses an **on-device LLM** (no cloud) to auto-discover and
group them into **Telegram-style topic channels**. v1 is **read-only** — browse channels
and threads; identity/posting comes in Phase 2.

## Where we are
**Phase 1 of 3 (Core Pipeline / "Walking Skeleton") — 3 of 5 plans done (60%).** Building
on `main`, sequential plan execution with on-device checkpoints.

| Plan | What | Status |
|------|------|--------|
| 01-01 | Expo scaffold + Drizzle DB (topics/notes/profiles) | ✅ device-verified |
| 01-03 | Channel list + feed UI | ✅ done |
| 01-02 | On-device LLM pipeline (Qwen2.5-0.5B, ~491MB) | ✅ device-verified |
| 01-04 | NDK relays → live ingestion → classify → SQLite | ⏳ **code done, awaiting your on-device test** |
| 01-05 | Rich note feed (avatars, links, NIP-10 threads) | ⬜ not started |

**What runs on your iPhone 16 Pro today:** app builds, DB migrates, the 0.5B model
downloads + inits on Metal + classifies notes into channels.

## 👉 Your next action (you're paused mid-checkpoint on 01-04)
Run the dev build and verify the full live path:
```
npx expo run:ios --device
```
Watch live notes form channels over ~1–2 min; tap a channel; toggle airplane mode to test
reconnect. Then tell Claude **"approved"** + a one-line impression of **topic quality**
(diverse vs. everything-in-one-topic) — or describe what broke. That unblocks the final
plan (01-05).

## Open issues to remember
1. **Classification quality (deferred to 01-04 eval):** the 0.5B model over-collapsed
   *synthetic* test notes into one topic. Judge it on real data during the 01-04 test.
   Levers if poor: relax the reuse rule in `src/llm/prompt.ts`, or upgrade to Qwen2.5-1.5B.
2. **ndk-mobile targets Expo 53, we're on 56:** works via `.npmrc legacy-peer-deps`; the
   SQLite cache adapter is intentionally skipped (version clash) — in-memory dedup covers it.
3. **Free Apple team:** Metal increased-memory entitlements omitted on purpose (can't sign
   them); fine for the 491MB model.

## To resume with Claude
Open this repo and say: _"resume executing phase 1 — I'm on the 01-04 device checkpoint."_
Full status anytime via `/gsd-progress`.
