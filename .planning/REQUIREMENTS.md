# Requirements: Nostr Topic Client

**Defined:** 2026-06-14
**Core Value:** An on-device LLM organizes the global Nostr stream into topic channels that feel like group chats — without any formal group infrastructure.

## v1 Requirements

### Authentication

- [ ] **AUTH-01**: User can sign in by importing their nsec private key, stored securely in iOS Keychain / Android Keystore
- [ ] **AUTH-02**: User sees a prominent key safety warning before entering their nsec
- [ ] **AUTH-03**: User can sign in via NIP-46 Nostr Connect (Amber, nsec.app, bunker URI / QR code)
- [ ] **AUTH-04**: Guest user can open the app without any key and immediately browse topic channels (a new keypair is generated automatically and the follow list + preferences of a build-config-specified pubkey are mirrored)

### Relay & Ingestion

- [ ] **RELAY-01**: App connects to preset hardcoded relays on launch (no user configuration required)
- [ ] **RELAY-02**: App subscribes to kind 1 notes from connected relays and ingests them continuously
- [ ] **RELAY-03**: Duplicate events arriving from multiple relays are deduplicated before processing
- [ ] **RELAY-04**: Relay connections reconnect automatically after disconnection

### Notes Display

- [ ] **NOTE-01**: User sees kind 1 notes rendered with author avatar, display name, relative timestamp, and note content
- [ ] **NOTE-02**: URLs in note content are rendered as tappable links; images are rendered inline
- [ ] **NOTE-03**: User can navigate NIP-10 reply threads (both marked `root`/`reply` markers and legacy positional e-tag formats supported)

### Topic Classification

- [ ] **TOPIC-01**: On-device LLM (llama.rn + Qwen2.5-0.5B Q4_K_M) classifies each ingested note into a topic asynchronously in the background; notes appear in their topic channel only after classification completes (no unclassified holding state — see D-01)
- [ ] **TOPIC-02**: LLM autonomously discovers and names new topic categories as they emerge from the note stream
- [ ] **TOPIC-03**: Topic names are stable across app restarts (canonical topic registry persisted in SQLite)
- [x] **TOPIC-04**: GGUF model file is downloaded on first launch with user-visible progress UI — it is never bundled in the app binary
- [ ] **TOPIC-05**: Classification queue is bounded (max 500 events) with a drop policy — app never crashes or stalls due to relay burst exceeding LLM throughput

### Channel UI

- [x] **CHAN-01**: User sees a list of discovered topic channels sorted by most recent activity
- [x] **CHAN-02**: User can tap a topic channel and see its notes in chronological chat-stream order
- [ ] **CHAN-03**: Each channel shows an unread count badge for notes received since last visit
- [ ] **CHAN-04**: Each channel shows recently active authors (avatar strip from rolling 24h posting window)
- [ ] **CHAN-05**: User can swipe to hide a topic channel; the app publishes a kind 1 event recording the user's disinterest in that topic

### Publishing

- [ ] **PUB-01**: User can compose and publish a new kind 1 note using a compose button (note is a standard Nostr event — topic assignment happens via LLM classification after publish)
- [ ] **PUB-02**: User can reply to a note from within a channel view (publishes a standard kind 1 event with NIP-10 `e` and `p` tags)
- [ ] **PUB-03**: User can react to a note with a NIP-25 kind 7 reaction (like)

### Profile

- [ ] **PROF-01**: User can view a Nostr profile (kind 0 metadata: name, avatar, NIP-05 identifier)
- [ ] **PROF-02**: App fetches and caches kind 0 profile metadata for note authors

### Onboarding

- [ ] **ONBD-01**: First-launch flow presents the GGUF model download step with file size, estimated time, and Wi-Fi recommendation before the main feed is shown
- [ ] **ONBD-02**: User is presented with auth options (Guest, nsec, NIP-46) at first launch

## v2 Requirements

### Relay Management

- **RLAY-01**: User can add, remove, and reorder relays in settings
- **RLAY-02**: User can view relay connection status and latency

### Social Graph

- **SOCL-01**: User can follow and unfollow other Nostr users
- **SOCL-02**: User can view a following feed alongside topic channels

### Discovery

- **DISC-01**: Topic channels show a trending indicator (notes-per-minute burst)
- **DISC-02**: User can search within a topic channel
- **DISC-03**: Multi-label topic assignment (a note can appear in more than one channel)

### Moderation

- **MODR-01**: User can mute a pubkey across all channels
- **MODR-02**: User can report content via NIP-56

### Advanced Publishing

- **PUB-04**: User can repost a note (NIP-18)
- **PUB-05**: User can zap a note (NIP-57 Lightning payments)

### Notifications

- **NOTF-01**: Push notifications for replies and reactions to user's notes

## Out of Scope

| Feature | Reason |
|---------|--------|
| NIP-29 groups / NIP-72 communities | Competing mental model — topics are LLM-inferred, not relay-defined groups |
| Direct messages (NIP-04 / NIP-17) | Different use case; significantly increases scope and security complexity |
| Cloud or server-side LLM | Product requirement: all classification runs on-device |
| Follow-based algorithm feed | Contradicts the product thesis (topic discovery without a follow graph) |
| Custom relay configuration in v1 | Preset defaults reduce onboarding friction; relay management is an advanced feature |
| Topic scoping when posting | Topics are LLM-assigned; users publish standard kind 1 events — topic channel membership is always inferred |

## Traceability

| Requirement | Phase | Status |
|-------------|-------|--------|
| AUTH-01 | Phase 2 | Pending |
| AUTH-02 | Phase 2 | Pending |
| AUTH-03 | Phase 2 | Pending |
| AUTH-04 | Phase 2 | Pending |
| RELAY-01 | Phase 1 | Pending |
| RELAY-02 | Phase 1 | Pending |
| RELAY-03 | Phase 1 | Pending |
| RELAY-04 | Phase 1 | Pending |
| NOTE-01 | Phase 1 | Pending |
| NOTE-02 | Phase 1 | Pending |
| NOTE-03 | Phase 1 | Pending |
| TOPIC-01 | Phase 1 | Pending |
| TOPIC-02 | Phase 1 | Pending |
| TOPIC-03 | Phase 1 | Pending |
| TOPIC-04 | Phase 1 | Complete (01-03) |
| TOPIC-05 | Phase 1 | Pending |
| CHAN-01 | Phase 1 | Complete (01-03) |
| CHAN-02 | Phase 1 | Complete (01-03) |
| CHAN-03 | Phase 3 | Pending |
| CHAN-04 | Phase 3 | Pending |
| CHAN-05 | Phase 3 | Pending |
| PUB-01 | Phase 3 | Pending |
| PUB-02 | Phase 3 | Pending |
| PUB-03 | Phase 3 | Pending |
| PROF-01 | Phase 3 | Pending |
| PROF-02 | Phase 1 | Pending |
| ONBD-01 | Phase 2 | Pending |
| ONBD-02 | Phase 2 | Pending |

**Coverage:**
- v1 requirements: 28 total
- Mapped to phases: 28
- Unmapped: 0

---
*Requirements defined: 2026-06-14*
*Last updated: 2026-06-14 after roadmap creation — all 28 requirements mapped*
