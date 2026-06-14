# Phase 1: Core Pipeline - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in CONTEXT.md — this log preserves the alternatives considered.

**Date:** 2026-06-14
**Phase:** 01-core-pipeline
**Areas discussed:** Unclassified state UX, LLM topic strategy, Channel list entry, Thread display scope

---

## Unclassified state UX

**Q1: Where should unclassified notes live in the UI?**

| Option | Description | Selected |
|--------|-------------|----------|
| Holding bucket | "Incoming" channel at top of list; notes move to topic after classification | |
| Hidden until classified | Notes don't appear until the LLM assigns a topic | ✓ |
| Placed immediately, pending badge | Fast heuristic pre-placement, reclassified later with badge | |

**User's choice:** Hidden until classified
**Notes:** Clean approach — only classified content appears in the channel list.

---

**Q2: What shows while the LLM is warming up?**

| Option | Description | Selected |
|--------|-------------|----------|
| Loading state with progress | Skeleton rows + "Discovering topics…" message | ✓ |
| Empty state with explanation | Plain text "No topics yet — the AI is reading the stream" | |

**User's choice:** Loading state with progress (skeleton UI)

---

**Q3: What happens when a note can't be classified into any existing topic?**

| Option | Description | Selected |
|--------|-------------|----------|
| Create a new topic | LLM autonomously names and creates a new channel | ✓ |
| Discard the note | Silently dropped | |
| General / Misc bucket | Catch-all channel for unconfident classifications | |

**User's choice:** Create a new topic — pure autonomous discovery

---

**Q4: Model download UX quality for Phase 1?**

| Option | Description | Selected |
|--------|-------------|----------|
| Basic progress bar | Functional, percentage + file size, no polish | ✓ |
| Full Phase 2 quality now | Build polished onboarding download UI in Phase 1 | |

**User's choice:** Basic progress bar — Phase 2 adds the polished onboarding wrapper

---

## LLM topic strategy

**Q1: Topic granularity?**

| Option | Description | Selected |
|--------|-------------|----------|
| Broad categories | 10–20 stable topics (Bitcoin, AI, Politics, Art) | |
| Specific topics | 50+ fine-grained (Bitcoin Lightning, Nostr Protocol Dev, AI Art) | ✓ |
| Let Claude decide | Trust researcher/planner to determine optimal granularity | |

**User's choice:** Specific topics — fine-grained, 50+ topics

---

**Q2: Processing strategy?**

| Option | Description | Selected |
|--------|-------------|----------|
| One at a time | Each note gets its own LLM call | ✓ |
| Mini-batches (3–5 notes) | Group notes into small batches per LLM call | |

**User's choice:** One note at a time

---

**Q3: Seeding strategy?**

| Option | Description | Selected |
|--------|-------------|----------|
| Seed list + discovery | Ship with 10–15 known Nostr-universe topics as defaults | |
| Pure discovery | LLM names everything from scratch, registry starts empty | ✓ |

**User's choice:** Pure discovery — no seed topics

---

**Q4: Deduplication approach?**

| Option | Description | Selected |
|--------|-------------|----------|
| LLM deduplication in prompt | Include full topic registry in prompt; instruct reuse before create | ✓ |
| Post-hoc merging (manual) | Let topics proliferate; expose merge tool in settings | |
| Embedding similarity merge | Post-classification similarity check; requires second model pass | |

**User's choice:** LLM deduplication in prompt — classification prompt includes existing topics with instruction to reuse closest match

---

## Channel list entry

**Q1: What does each channel row show?**

| Option | Description | Selected |
|--------|-------------|----------|
| Name + latest note preview | Topic name, ~60-char preview, relative timestamp | ✓ |
| Name + note count + timestamp | Topic name, total note count, last activity time | |

**User's choice:** Name + latest note preview + timestamp (Telegram-style)

---

**Q2: Author avatars on channel row?**

| Option | Description | Selected |
|--------|-------------|----------|
| No avatars in Phase 1 | Keep row lean; avatar strip is Phase 3 (CHAN-04) | |
| Small avatar strip | 3–4 circular avatars of most recent authors | ✓ |

**User's choice:** Small avatar strip — 3–4 recent author avatars

---

**Q3: Indicator for newly discovered topics?**

| Option | Description | Selected |
|--------|-------------|----------|
| No special indicator | New channels just appear in sorted list | |
| NEW badge on first appearance | Badge shown until user taps the channel | ✓ |

**User's choice:** NEW badge on first appearance — reinforces live discovery concept

---

## Thread display scope

**Q1: Thread navigation approach?**

| Option | Description | Selected |
|--------|-------------|----------|
| Flat with visual indentation | All notes chronological, replies indented with connecting line | ✓ |
| Full thread view on tap | Channel shows root notes only; tap opens dedicated thread screen | |

**User's choice:** Flat with visual indentation (no separate thread screen in Phase 1)

---

**Q2: Deep nesting cap?**

| Option | Description | Selected |
|--------|-------------|----------|
| Cap at 3 levels | Level 4+ shown at level-3 indent visually | ✓ |
| Unlimited depth | All levels indented | |
| Cap at 2 levels | Very conservative; any deeper replies at level-2 indent | |

**User's choice:** Cap at 3 levels

---

**Q3: Cross-topic reply handling?**

| Option | Description | Selected |
|--------|-------------|----------|
| Show as root note | Parent from different channel ignored; reply shown as top-level | |
| Show quoted parent inline | Fetch parent and show as grey quote block above reply | ✓ |

**User's choice:** Show quoted parent inline — fetch and display parent note as a quote

---

## Claude's Discretion

- LLM context window allocation within classification prompt (registry size limits for Qwen2.5-0.5B)
- Classification queue drop policy (oldest vs newest when queue hits 500-event cap)
- Exact prompt wording for topic classification and deduplication
- NDK Mobile subscription filter parameters (since, limit, relay count)

## Deferred Ideas

- Unread count badge (CHAN-03) → Phase 3
- Full 24h rolling author activity strip (CHAN-04) → Phase 3 (Phase 1 shows in-session recent authors only)
- Channel swipe-to-hide (CHAN-05) → Phase 3
- All publishing features (PUB-01–03) → Phase 3
- Auth flows (AUTH-01–04, ONBD-01–02) → Phase 2
- Full relay management UI → v2
