# Nostr Topic Client

## What This Is

A React Native app (iOS + Android) that connects to Nostr relays, pulls kind 1 notes, and uses an on-device LLM to automatically discover and classify notes into topics — then presents those topics as Telegram-style group chat channels. Users can browse topic channels, see threaded replies, see who's recently active, and post notes and replies directly within a topic. There are no formal Nostr groups; the AI surfaces the "rooms" from the public stream.

## Core Value

An on-device LLM organizes the global Nostr stream into topic channels that feel like group chats — without any formal group infrastructure.

## Requirements

### Validated

(None yet — ship to validate)

### Active

- [ ] User can sign in via NIP-46 (Nostr Connect / external signer)
- [ ] User can sign in by entering their nsec (stored locally)
- [ ] App connects to preset default relays on launch
- [ ] App ingests kind 1 notes from connected relays
- [ ] On-device LLM classifies each note into a discovered topic category
- [ ] LLM autonomously discovers and names new topics as they emerge from the stream
- [ ] User sees a list of discovered topic channels
- [ ] User can enter a topic channel and see its notes in chronological chat-style order
- [ ] Threaded replies are visible and navigable within a topic
- [ ] User can see who has recently posted in a topic (presence/activity)
- [ ] User can compose and publish a new kind 1 note from within a topic
- [ ] User can reply to a note within a topic (NIP-10 reply threading)
- [ ] User can view their profile and others' profiles

### Out of Scope

- NIP-29 groups or NIP-72 communities — this is intentionally not a group protocol; topics are LLM-inferred
- Cloud/server-side LLM — classification must run entirely on-device
- DMs / encrypted messages — not in v1
- Custom relay configuration — users get preset defaults in v1
- Zaps / Lightning payments — not in v1
- Follows / feed algorithm — discovery is topic-based, not follow-based

## Context

- **Protocol:** Nostr (decentralized social protocol using keypairs and relays). Notes are kind 1 events.
- **Novel angle:** No other Nostr client uses on-device LLM to auto-discover and organize topics from the global stream. Most clients show a chronological feed or follow-based feed.
- **Target audience:** The broader Nostr community — this is intended for public release.
- **LLM constraint:** Must run fully on-device (no Ollama, no server). Likely via llama.rn, React Native LLaMA, or similar native inference library. Model size must be practical for mobile.
- **UX reference:** Telegram or Microsoft Teams group channel experience — tap a topic, see a chat stream, reply inline.

## Constraints

- **Tech stack:** React Native (cross-platform, iOS + Android)
- **LLM:** On-device only — no external API calls for classification
- **Identity:** NIP-46 (Nostr Connect) as primary; local nsec as fallback option
- **Relays:** Preset defaults only in v1 (no user relay management)
- **Platform:** Both iOS and Android from the start

## Key Decisions

| Decision | Rationale | Outcome |
|----------|-----------|---------|
| On-device LLM for topic classification | User requirement — no server dependency, privacy-preserving | — Pending |
| LLM discovers topics autonomously (not user-defined) | Reduces onboarding friction, surfaces emergent community topics | — Pending |
| Kind 1 notes only (standard text notes) | Widest compatibility with all relays and clients | — Pending |
| NIP-46 as primary auth + nsec fallback | NIP-46 is the secure standard; nsec option reduces friction for new users | — Pending |
| Preset default relays (no user config in v1) | Simplifies onboarding; relay management is an advanced feature | — Pending |

## Evolution

This document evolves at phase transitions and milestone boundaries.

**After each phase transition** (via `/gsd-transition`):
1. Requirements invalidated? → Move to Out of Scope with reason
2. Requirements validated? → Move to Validated with phase reference
3. New requirements emerged? → Add to Active
4. Decisions to log? → Add to Key Decisions
5. "What This Is" still accurate? → Update if drifted

**After each milestone** (via `/gsd-complete-milestone`):
1. Full review of all sections
2. Core Value check — still the right priority?
3. Audit Out of Scope — reasons still valid?
4. Update Context with current state

---
*Last updated: 2026-06-14 after initialization*
