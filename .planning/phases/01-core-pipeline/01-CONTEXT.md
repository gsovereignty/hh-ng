# Phase 1: Core Pipeline - Context

**Gathered:** 2026-06-14
**Status:** Ready for planning

<domain>
## Phase Boundary

Deliver a working read-only Nostr topic client: relay ingestion → on-device LLM classification → topic channel list → chat-style note feed with threading. No auth, no publishing. Users can open the app and browse live Nostr notes organized into AI-discovered topic channels.

Requirements in scope: RELAY-01, RELAY-02, RELAY-03, RELAY-04, NOTE-01, NOTE-02, NOTE-03, TOPIC-01, TOPIC-02, TOPIC-03, TOPIC-04, TOPIC-05, CHAN-01, CHAN-02, PROF-02

</domain>

<decisions>
## Implementation Decisions

### Unclassified State UX

- **D-01:** Notes are hidden from the UI entirely until the LLM has classified them into a topic. No "Incoming" holding bucket — classified content only in the channel list.
- **D-02:** While the LLM is warming up (post model download, before any notes are classified), show a loading skeleton with a "Discovering topics…" message and skeleton rows in the channel list.
- **D-03:** When the LLM cannot assign a note to any existing topic, it autonomously names and creates a new topic channel. Every note finds a home — nothing is discarded or sent to a misc bucket.
- **D-04:** Phase 1 model download UX is a basic progress bar (file name, percentage, download size). Phase 2 wraps this in the polished onboarding flow (Wi-Fi advisory, estimated time, auth integration).

### LLM Topic Strategy

- **D-05:** Topic granularity is **specific and fine-grained** — 50+ topics like "Bitcoin Lightning", "Nostr Protocol Dev", "AI Coding Tools", "US Politics". Broad categories like "Technology" are too coarse.
- **D-06:** Notes are classified **one at a time** — each note gets its own LLM inference call. No batching in Phase 1.
- **D-07:** **Pure discovery** — no seed topic list. The LLM names all topics from scratch from note content. The topic registry starts empty.
- **D-08:** Deduplication is handled **in the classification prompt**: the prompt includes the full current topic registry and explicitly instructs the LLM to reuse the closest existing topic before creating a new one. Example instruction: "Reuse the most similar existing topic if the note fits. Only create a NEW topic name if nothing matches."
- **D-09:** Topic names in the registry are the canonical form. Once a topic is created, its name is stable (TOPIC-03). The LLM is instructed to match against the stored canonical name exactly.

### Channel List Entry

- **D-10:** Each channel row shows: small avatar strip (3–4 most recent authors, circular) + topic name + relative timestamp + latest note preview (~60 chars, truncated).
- **D-11:** Newly discovered topic channels display a **"NEW" badge** on first appearance in the channel list. Badge is dismissed on first tap into the channel.
- **D-12:** Channel list is sorted by most recent note activity (CHAN-01). No secondary sort needed in Phase 1.

### Thread Display

- **D-13:** NIP-10 threads are displayed **flat with visual indentation** — all notes appear in chronological order within the channel feed, with reply notes indented beneath their parent using a connecting line/indicator.
- **D-14:** Indentation is **capped at 3 levels**. Notes nested deeper than 3 levels render at level-3 indent visually but are still shown (not hidden).
- **D-15:** When a note is a reply to a parent note from a **different topic channel**, the parent is fetched from the relay and shown as a **quoted block inline** above the reply. The reply still appears in the channel it was classified into.

### Claude's Discretion

- LLM context window allocation within the classification prompt (how much of the topic registry to include if it grows very large) — researcher/planner to determine safe limits for Qwen2.5-0.5B.
- Drop policy for the bounded classification queue (TOPIC-05: max 500 events) — drop oldest or drop newest? Planner to decide based on UX preference for freshness.
- Exact prompt wording for classification — planner/researcher to design and test.
- NDK Mobile subscription filter parameters (since, limit, relay count) — researcher to determine sensible defaults.

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Project Requirements

- `.planning/REQUIREMENTS.md` — Full v1 requirement list; Phase 1 requirements are RELAY-01–04, NOTE-01–03, TOPIC-01–05, CHAN-01–02, PROF-02
- `.planning/PROJECT.md` — Core value statement, key decisions table, constraints (on-device LLM, no auth in Phase 1, preset relays only)
- `.planning/ROADMAP.md` — Phase 1 success criteria (5 items); Phase boundary and dependency chain

### Technology Stack

- `CLAUDE.md` §Technology Stack — Full recommended stack with versions; critical LLM decision section comparing llama.rn vs react-native-executorch vs MLC
- `CLAUDE.md` §Critical Decision: On-Device LLM — llama.rn + Qwen2.5-0.5B-Instruct Q4_K_M GGUF is the selected model; Metal/OpenCL requirements; arm64-v8a only
- `CLAUDE.md` §What NOT to Use — Explicit library exclusions with rationale

### External Library Docs (for researcher to fetch)

- llama.rn v0.12.4 GitHub — New Architecture requirement, context window, inference API, Metal entitlements for iOS
- @nostr-dev-kit/ndk-mobile v0.8.43 — Relay subscriptions, event model, SQLite cache, NIP-46 signer
- Drizzle ORM + expo-sqlite — Schema definition, migration pattern, query API
- Expo SDK 56 — expo-file-system (GGUF download), expo-build-properties (Metal entitlements config plugin)

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets

- None — greenfield project. No existing components, hooks, or utilities.

### Established Patterns

- None yet — Phase 1 establishes all patterns. Conventions will be documented in CLAUDE.md as they emerge.

### Integration Points

- Expo Router v4 file-based navigation — channel list screen and channel detail screen will be the two primary routes in Phase 1
- NDK Mobile provider — will wrap the app at root level; all relay subscription hooks consume from this context
- Drizzle schema — topic registry (topics table), notes table, author profiles table are the core entities Phase 1 must define

</code_context>

<specifics>
## Specific Ideas

- The channel list UX reference is Telegram / Microsoft Teams group channels (from PROJECT.md): tap a topic, see a chat stream, reply inline.
- The "pure discovery + specific topics" combination means the LLM prompt is critical. The researcher should investigate prompt patterns for Qwen2.5-0.5B-Instruct that reliably produce short, specific, consistent topic names.
- Cross-topic reply rendering (D-15) requires an extra relay fetch for the parent note. The researcher should investigate NDK Mobile's event-fetch-by-ID API and caching behavior to keep this lightweight.

</specifics>

<deferred>
## Deferred Ideas

- **Unread count badge** (CHAN-03) — deferred to Phase 3 per REQUIREMENTS.md traceability
- **Recently active author strip on channel row** (CHAN-04 full implementation) — Phase 1 shows recent authors from the current session's notes in memory; full 24h rolling window with persistence is Phase 3
- **Channel swipe-to-hide** (CHAN-05) — Phase 3
- **All publishing features** (PUB-01, PUB-02, PUB-03) — Phase 3
- **Auth flows** (AUTH-01–04, ONBD-01–02) — Phase 2
- Full relay management UI — v2

</deferred>

---

*Phase: 1-Core-Pipeline*
*Context gathered: 2026-06-14*
