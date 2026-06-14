# Roadmap: Nostr Topic Client

## Overview

Build a React Native app that connects to Nostr relays, classifies kind 1 notes into topic channels using an on-device LLM, and presents those channels as a Telegram-style group chat experience. The build order follows the dependency chain: establish the core pipeline first (relay ingestion → LLM classification → channel UI) to validate the highest-risk architecture before adding identity and publishing. Three phases deliver a complete v1: a working read-only topic experience, full identity and onboarding, then publishing and social features.

## Phases

**Phase Numbering:**

- Integer phases (1, 2, 3): Planned milestone work
- Decimal phases (2.1, 2.2): Urgent insertions (marked with INSERTED)

Decimal phases appear between their surrounding integers in numeric order.

- [ ] **Phase 1: Core Pipeline** - Relay ingestion, on-device LLM classification, and channel UI end-to-end
- [ ] **Phase 2: Identity & Onboarding** - Authentication flows (nsec, NIP-46, guest) and first-launch onboarding
- [ ] **Phase 3: Publishing & Social** - Note composition, replies, reactions, and channel social features

## Phase Details

### Phase 1: Core Pipeline

**Goal:** Users can open the app and browse live Nostr notes organized into AI-discovered topic channels, with notes displayed in chronological chat order and author profiles shown inline.
**Mode:** mvp
**Depends on:** Nothing (first phase)
**Requirements:** RELAY-01, RELAY-02, RELAY-03, RELAY-04, NOTE-01, NOTE-02, NOTE-03, TOPIC-01, TOPIC-02, TOPIC-03, TOPIC-04, TOPIC-05, CHAN-01, CHAN-02, PROF-02
**Success Criteria** (what must be TRUE):

  1. App connects to preset relays on launch and begins receiving kind 1 notes with no configuration required
  2. Each ingested note is classified into a topic channel by the on-device LLM (Qwen2.5-0.5B Q4_K_M), with notes appearing immediately in an unclassified state while classification runs in the background
  3. User sees a list of discovered topic channels sorted by most recent activity
  4. User can tap a topic channel and read its notes in chronological chat-stream order, with author avatar, display name, relative timestamp, inline images, tappable links, and navigable NIP-10 reply threads
  5. GGUF model file is downloaded at first launch with a visible progress indicator — it is never bundled in the app binary

**Plans**: 5 plansPlans:
**Wave 1**

- [ ] 01-01-PLAN.md — Project scaffold, native config, Drizzle schema + migrations, stores, skeleton layout (Walking Skeleton foundation)

**Wave 2** *(blocked on Wave 1 completion)*

- [ ] 01-02-PLAN.md — On-device LLM pipeline: GGUF download, llama.rn init, classification prompt, bounded queue + persist
- [ ] 01-03-PLAN.md — Channel list + channel feed screens against SQLite + model-download progress UI (CHAN-01, CHAN-02, TOPIC-04)

**Wave 3** *(blocked on Wave 2 completion)*

- [ ] 01-04-PLAN.md — NDK relay ingestion integration: connect, subscribe, dedup, reconnect, wire to queue

**Wave 4** *(blocked on Wave 3 completion)*

- [ ] 01-05-PLAN.md — Rich note feed: NoteCard + profiles, links/images, NIP-10 threading, cross-topic quotes

**UI hint**: yes

### Phase 2: Identity & Onboarding

**Goal:** Users can authenticate with any supported Nostr identity method (or browse as a guest) through a polished first-launch flow that presents the model download step before the main feed.
**Mode:** mvp
**Depends on:** Phase 1
**Requirements:** AUTH-01, AUTH-02, AUTH-03, AUTH-04, ONBD-01, ONBD-02
**Success Criteria** (what must be TRUE):

  1. User can sign in by importing their nsec private key, which is stored exclusively in iOS Keychain / Android Keystore, after seeing a prominent key safety warning
  2. User can sign in via NIP-46 Nostr Connect (Amber, nsec.app, bunker URI or QR code)
  3. Guest user can open the app without any key and immediately browse topic channels (ephemeral keypair generated, feed mirrored from build-config pubkey)
  4. First-launch flow presents the GGUF model download step with file size, estimated time, and Wi-Fi recommendation before showing the main feed

**Plans**: TBD

### Phase 3: Publishing & Social

**Goal:** Authenticated users can compose and publish notes within topic channels, reply to existing notes, react with likes, and see social context (unread counts, recently active authors, channel management).
**Mode:** mvp
**Depends on:** Phase 2
**Requirements:** PUB-01, PUB-02, PUB-03, CHAN-03, CHAN-04, CHAN-05, PROF-01
**Success Criteria** (what must be TRUE):

  1. User can compose and publish a new kind 1 note from within a topic channel using a compose button
  2. User can reply to a note within a channel using NIP-10 e and p tags, and the reply appears threaded in the channel view
  3. User can react to a note with a NIP-25 kind 7 reaction (like)
  4. Each channel shows an unread count badge and a strip of recently active author avatars (rolling 24h window)
  5. User can swipe to hide a topic channel; hiding is recorded as a kind 1 event expressing disinterest
  6. User can view a Nostr profile (kind 0 metadata: name, avatar, NIP-05 identifier)

**Plans**: TBD
**UI hint**: yes

## Progress

**Execution Order:**
Phases execute in numeric order: 1 → 2 → 3

| Phase | Plans Complete | Status | Completed |
|-------|----------------|--------|-----------|
| 1. Core Pipeline | 0/5 | Not started | - |
| 2. Identity & Onboarding | 0/TBD | Not started | - |
| 3. Publishing & Social | 0/TBD | Not started | - |
