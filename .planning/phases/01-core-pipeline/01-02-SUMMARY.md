---
phase: 01-core-pipeline
plan: 02
subsystem: ai
tags: [llama.rn, gguf, qwen, on-device-llm, classification, expo-file-system, sqlite, queue]

# Dependency graph
requires:
  - phase: 01-01
    provides: Drizzle schema (topics/notes), db client, classifier Zustand store, MODEL_FILENAME/MODEL_PATH stub
provides:
  - On-device LLM classification pipeline (download → init → classify → persist)
  - buildClassificationPrompt (registry-capped, sanitised, injection-guarded)
  - llama.rn classifier singleton (initClassifier/classifyNote/releaseClassifier)
  - useModelDownload hook (progress + range integrity check)
  - Bounded drop-oldest classification queue + classify-and-persist worker
affects: [01-04, 01-05]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - llama.rn module-level singleton context (n_gpu_layers 99), released on teardown
    - expo-file-system/legacy createDownloadResumable for large model download with progress
    - Module-level bounded queue (cap 500, drop-oldest) mirrored to Zustand for UI reactivity
    - Prompt-injection mitigation: untrusted note content placed AFTER instructions, null-byte strip + 400-char truncate
    - Download integrity via size RANGE check (>450MB) not brittle exact-byte match

key-files:
  created:
    - src/llm/prompt.ts
    - src/hooks/useModelDownload.ts
    - src/llm/queue.ts
    - src/components/DebugClassifierTrigger.tsx
  modified:
    - src/llm/classifier.ts
    - app/index.tsx
    - app/_layout.tsx

key-decisions:
  - "GGUF confirmed: qwen2.5-0.5b-instruct-q4_k_m.gguf (~491MB) via HuggingFace resolve URL; size range check >450MB"
  - "expo-file-system v2 moved documentDirectory/createDownloadResumable to /legacy — import from there"
  - "Increased-memory entitlements intentionally NOT set (free Apple team can't sign them); ~491MB fits default budget on iPhone 16 Pro"

patterns-established:
  - "Temporary on-device debug trigger for pipeline checkpoints when the real driver (relay ingestion) lands in a later plan"

requirements-completed: [TOPIC-01, TOPIC-02, TOPIC-03, TOPIC-04, TOPIC-05]

# Metrics
duration: ~45min
completed: 2026-06-15
---

# Phase 1 Plan 02: On-Device LLM Classification Pipeline Summary

**A relay note becomes a classified SQLite topic entirely on-device: Qwen2.5-0.5B (llama.rn) downloads with progress, inits on Metal, and a bounded drop-oldest queue classifies each note one at a time and persists topics + notes — device-verified end to end.**

## Performance

- **Duration:** ~45 min + checkpoint cycle
- **Completed:** 2026-06-15
- **Tasks:** 3 implementation + first (URL) checkpoint pre-resolved + final device checkpoint approved
- **Files:** 4 created, 3 modified

## Accomplishments
- Full pipeline verified on a physical iPhone 16 Pro: model download (0→100%), `initClassifier()` (no crash, Metal), and live classification persisting `topics` + `notes` rows to SQLite (observed `1 topic · 17 notes`)
- Prompt builder with registry cap (80), content sanitisation, and prompt-injection ordering
- Bounded (500) drop-oldest queue worker that classifies one note at a time and survives per-note failures

## Task Commits
1. **Task 1: prompt builder + llama.rn classifier singleton** — `c939660` (feat)
2. **Task 2: GGUF download hook + classifier init trigger** — `1ffa536` (feat)
3. **Task 3: bounded drop-oldest queue + classify-and-persist worker** — `5bd7fc2` (feat)
4. **Fix: expo-file-system/legacy import** — `d71389f` (fix)
5. **Test scaffolding: temporary device debug trigger** — `4e3acb9` (test) — REMOVE in 01-04
6. **Checkpoint fix: import global.css (NativeWind activation)** — `acbd6d3` (fix, 01-01-owned defect found during this checkpoint)

## Decisions Made
See `key-decisions` frontmatter.

## Deviations from Plan
1. **First checkpoint (GGUF URL) pre-resolved** by the orchestrator via web verification (filename + ~491MB), so the executor proceeded straight to implementation.
2. **expo-file-system/legacy** required — v2 main entry dropped `documentDirectory`/`createDownloadResumable` (`d71389f`).
3. **Temporary `DebugClassifierTrigger`** added to make the device checkpoint testable before relay ingestion exists (`4e3acb9`).

## Issues Encountered
- **NativeWind inert app-wide (fixed):** `global.css` was never imported in `app/_layout.tsx`, so all `className` styling no-opped — surfaced as unstyled/stacked channel rows during this checkpoint. Fixed in `acbd6d3` (root cause belongs to 01-01 scaffold).

## Open Items / Deferred
- **Classification quality — OPEN, deferred to 01-04 evaluation:** Under synthetic, crypto-clustered sample notes, the 0.5B model + `temperature 0.1` + "reuse exact existing topic" rule over-collapsed all notes into a single topic ("Nostr Protocol Dev"), including off-topic notes. This is expected to be re-evaluated against **real, diverse relay data** once plan 01-04 wires live ingestion. Levers if still poor: relax the reuse instruction in `prompt.ts`, or upgrade to Qwen2.5-1.5B (documented upper bound). Plumbing itself is verified sound.
- **Remove `DebugClassifierTrigger`** and its mounts in `app/index.tsx` when 01-04 lands.

## User Setup Required
Physical device + Xcode. Increased-memory entitlements deliberately omitted (free Apple team); revisit if upgrading the model.

## Self-Check: PASSED
- Device-verified by user (status reached `ready`, notes classified, topics+notes rows written). Non-device checks passed (typecheck, prompt-builder + queue unit logic). Pipeline complete; classification *quality* tracked as an open item for 01-04.
