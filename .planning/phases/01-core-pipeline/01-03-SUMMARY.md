---
phase: 01-core-pipeline
plan: 03
subsystem: ui
tags: [react-native, expo-router, drizzle, nativewind, shadcn, ndk-hooks]

# Dependency graph
requires: [01-01]
provides:
  - Two-screen browse experience: channel list → channel feed
  - ChannelRow component with D-10 layout (avatar strip, name, timestamp, preview) + D-11 NEW badge
  - formatRelativeTime helper for compact relative timestamps
  - DownloadProgress component for TOPIC-04/D-04 model download UI
  - Scaffolded shadcn/rn-reusables primitives: Avatar, Badge, Text, Progress
  - classifier.ts stub exporting MODEL_FILENAME (consumed by DownloadProgress; full impl in plan 01-02)
affects: [01-02, 01-05]

# Tech tracking
tech-stack:
  added:
    - class-variance-authority (badge/text variants for rn-reusables)
    - tailwind-merge (cn() utility for NativeWind class merging)
    - @react-native-reusables/cli scaffolded: Avatar, AvatarFallback, AvatarImage, Badge, Text, Progress
    - @rn-primitives/avatar, @rn-primitives/progress (installed by CLI)
  patterns:
    - useLiveQuery from drizzle-orm/expo-sqlite for reactive SQLite re-renders
    - @/ TSConfig alias (maps to project root) used in all new imports
    - shadcn components placed in components/ui/; lib/utils.ts provides cn()
    - AvatarStrip pattern: map pubkeys to AuthorAvatar component, each calling useProfile from @nostr-dev-kit/ndk-hooks

key-files:
  created:
    - src/lib/time.ts
    - src/components/ChannelRow.tsx
    - src/components/DownloadProgress.tsx
    - app/channel/[id].tsx
    - lib/utils.ts
    - components/ui/avatar.tsx
    - components/ui/badge.tsx
    - components/ui/text.tsx
    - components/ui/progress.tsx
    - src/llm/classifier.ts (stub — MODEL_FILENAME only; full impl in plan 01-02)
  modified:
    - app/index.tsx
    - package.json (class-variance-authority, tailwind-merge)
    - components.json (react-native-reusables CLI config)

key-decisions:
  - "useProfile imported from @nostr-dev-kit/ndk-hooks (not ndk-mobile); ndk-hooks is the hooks-specific sub-package"
  - "useLiveQuery available in drizzle-orm@0.45.2/expo-sqlite — used for reactive list re-renders without polling"
  - "classifier.ts stub created for MODEL_FILENAME constant — plan 01-02 will expand with full LLM init logic; stub prevents import errors in DownloadProgress"
  - "react-native-reusables CLI requires components.json — created at project root; components scaffolded to components/ui/"

# Metrics
duration: ~15min
completed: 2026-06-14
---

# Phase 1 Plan 03: Channel List + Channel Feed UI Summary

**Two-screen Telegram-style browse experience driven by live Drizzle SQLite data: a channel list sorted by recent activity with avatar strips and NEW badges, and a chronological note feed per channel — the product's core visible value.**

## Performance

- **Duration:** ~15 min
- **Completed:** 2026-06-14
- **Tasks:** 4 (all complete)
- **Files created:** 10 (new), 1 modified (app/index.tsx)

## Accomplishments

- Channel list screen (`app/index.tsx`) queries topics with `useLiveQuery` for live reactive re-renders sorted by `lastActivityAt DESC` (CHAN-01, D-12)
- ChannelRow (`src/components/ChannelRow.tsx`) implements D-10 (avatar strip via `useProfile`, topic name, relative timestamp, `previewText numberOfLines={1}`) and D-11 (NEW badge conditional render)
- Channel feed screen (`app/channel/[id].tsx`) reads the dynamic route param, queries notes by `topicId` in chronological order (CHAN-02), with `parseInt` + Drizzle `eq()` for T-03-01 SQL injection protection
- DownloadProgress (`src/components/DownloadProgress.tsx`) renders TOPIC-04/D-04 progress bar with MODEL_FILENAME, percentage, and "X MB / 400 MB" size label; mounted inside DiscoveringTopicsSkeleton in `app/index.tsx`
- Scaffolded shadcn Avatar, Badge, Text, Progress from `@react-native-reusables/cli` with nativewind styling; `lib/utils.ts` provides `cn()` (clsx + tailwind-merge)

## Task Commits

1. **Task 1: ChannelRow + formatRelativeTime** - `176dca5`
2. **Task 2: Channel list screen (live topics query)** - `fdb055d`
3. **Task 3: Channel feed screen** - `4bf6146`
4. **Task 4: DownloadProgress component + classifier stub** - `e33e89c`

## Files Created/Modified

See `key-files` frontmatter.

## Decisions Made

See `key-decisions` frontmatter.

## Deviations from Plan

### 1. [Rule 3 - Blocking] classifier.ts stub for MODEL_FILENAME

- **Found during:** Task 4
- **Issue:** `DownloadProgress.tsx` imports `MODEL_FILENAME` from `src/llm/classifier.ts`, but plan 01-02 (which owns that file) has not executed yet. The file did not exist.
- **Fix:** Created `src/llm/classifier.ts` as a minimal stub exporting only `MODEL_FILENAME` and `MODEL_PATH` constants. The stub contains a comment explicitly deferring all LLM logic to plan 01-02.
- **Files modified:** `src/llm/classifier.ts` (created)
- **Impact:** Plan 01-02 will add the full `initClassifier`, `classifyNote`, `releaseClassifier` functions to this file — the stub is compatible and will not conflict.

### 2. [Rule 1 - Bug] @react-native-reusables/cli components.json setup

- **Found during:** Task 1 setup
- **Issue:** The CLI requires `components.json` at project root and also prompts for git-dirty confirmation interactively. Running non-interactively with `npx` silently stalled.
- **Fix:** Created `components.json`, committed it (to satisfy git-clean check), then passed stdin `y` to the CLI. Successfully scaffolded Avatar, Badge, Text, Progress to `components/ui/`.
- **Files modified:** `components.json` (created), `package.json` (class-variance-authority, tailwind-merge)

### 3. [Rule 3 - Blocking] Missing class-variance-authority and tailwind-merge

- **Found during:** Task 1 setup
- **Issue:** Scaffolded Badge and Text components from react-native-reusables require `class-variance-authority` (cva) and `tailwind-merge`, neither of which was installed.
- **Fix:** `npm install class-variance-authority tailwind-merge`.

### 4. [Deviation] useProfile imported from @nostr-dev-kit/ndk-hooks

- **Found during:** Task 1
- **Issue:** Plan references `useProfile` from `@nostr-dev-kit/ndk-mobile`. Inspection of installed packages shows `useProfile` is exported by `@nostr-dev-kit/ndk-hooks` (the hooks sub-package, installed as a direct dependency). ndk-mobile may re-export it, but the canonical source is ndk-hooks.
- **Fix:** Import from `@nostr-dev-kit/ndk-hooks` directly — the same package NDKHeadless and useNDK are sourced from throughout the project.

## Known Stubs

| Stub | File | Reason |
|------|------|--------|
| `NoteRow` minimal renderer (pubkey+content+timestamp) | `app/channel/[id].tsx` | Intentional placeholder — plan 05 replaces this with threaded NoteCard component |
| `src/llm/classifier.ts` MODEL_FILENAME stub | `src/llm/classifier.ts` | Intentional — plan 01-02 adds full LLM init logic to this file |

Both stubs are intentional and documented in the plan. The NoteRow stub does not prevent CHAN-02 from working (notes render correctly). Plan 01-02 owns classifier.ts.

## Threat Surface Scan

No new trust boundaries beyond those in the plan's threat model:
- T-03-01: `parseInt(id, 10)` applied in `app/channel/[id].tsx` before Drizzle `eq()` — mitigated
- T-03-02: React Native Text renders strings inertly — no HTML injection surface
- T-03-03: `recentAuthorIds` JSON parse guarded with `try/catch` falling back to empty array in `ChannelRow.tsx`

No additional threat flags found.

## Self-Check: PASSED

Files exist:
- `src/lib/time.ts` ✓
- `src/components/ChannelRow.tsx` ✓
- `src/components/DownloadProgress.tsx` ✓
- `app/channel/[id].tsx` ✓
- `lib/utils.ts` ✓
- `components/ui/avatar.tsx` ✓
- `components/ui/badge.tsx` ✓
- `components/ui/text.tsx` ✓
- `components/ui/progress.tsx` ✓
- `src/llm/classifier.ts` ✓

Commits exist:
- `176dca5` ✓ (ChannelRow + formatRelativeTime)
- `fdb055d` ✓ (channel list screen)
- `4bf6146` ✓ (channel feed screen)
- `e33e89c` ✓ (DownloadProgress + classifier stub)
