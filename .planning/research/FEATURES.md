# Features Research

**Domain:** Nostr social client with on-device LLM topic discovery
**Researched:** 2026-06-14

---

## Table Stakes (Must Have)

Features without which users leave or the product feels broken.

### Identity and Authentication

| Feature | Why Expected | Complexity | Notes |
|---------|--------------|------------|-------|
| nsec import and local storage | Every Nostr user has an nsec; they expect to bring their identity | Low | Must be stored encrypted; use device keychain (iOS Keychain / Android Keystore), not AsyncStorage plaintext |
| NIP-46 remote signer (Nostr Connect) | The security-conscious segment will not import nsec to any app | Medium | QR-code and deep-link flows; requires relay round-trip for each signing event |
| Display name + avatar from kind 0 metadata | Users expect their profile to look right immediately | Low | Fetch kind 0 on launch; fallback to truncated npub (e.g. `npub1abc...xyz`) and identicon if no picture |
| NIP-05 verified identifier display | Users expect the little checkmark; it's a trust signal | Low | Optional verification badge, do not block rendering on NIP-05 resolution |
| Key safety warnings | Users who import nsec need to understand the risk before they paste | Low | One-screen warning before nsec input; do not skip |

### Relay Connectivity

| Feature | Why Expected | Complexity | Notes |
|---------|--------------|------------|-------|
| Connect to preset relays on launch | Users expect content immediately, not a relay config screen | Low | Hard-code 4-6 well-known relays (e.g. relay.damus.io, nos.lol, relay.snort.social, relay.nostr.band) |
| Reconnect with exponential backoff | Mobile networks drop connections; silent reconnect is expected | Low | Relay WebSocket must handle network changes (foreground/background transitions) |
| Relay health indicator | Users need to know if they're getting data or not | Low | Simple dot indicator (connected / connecting / error) per relay or aggregate |
| Subscription deduplication | Subscribing twice to the same filter wastes relay and battery | Medium | NDK handles this if used; important to get right for kind 1 stream performance |

### Note Ingestion and Display

| Feature | Why Expected | Complexity | Notes |
|---------|--------------|------------|-------|
| Kind 1 note display with author, content, timestamp | Core content unit; must render cleanly | Low | Relative timestamps ("3m ago") with absolute on long-press |
| URL linkification | Users paste URLs in notes constantly | Low | Tap to open in in-app browser or system browser |
| Image rendering from URLs | Image links in kind 1 notes are extremely common | Low | Lazy load, respect aspect ratio, show placeholder; do not crash on broken URLs |
| Nostr mention rendering (@npub, nostr: URIs) | NIP-10 p-tag mentions appear in the wild constantly | Medium | Render as tappable name; resolve display name from metadata cache |
| Reply threading (NIP-10) | Users need to see conversation context | Medium | Root + reply marker tags; support both marked (modern) and positional (legacy) tag formats |
| Event deduplication | Same note arrives from multiple relays | Low | Dedupe by event ID before displaying |

### Chat-Style Channel Interface

| Feature | Why Expected | Complexity | Notes |
|---------|--------------|------------|-------|
| Channel list with last activity indicator | Entry point to all topics; must communicate which channels are active | Low | Sort by most recently active; show author avatar and note preview of last message |
| Chronological note stream within channel | Chat UX means time-ordered messages; this is the core reading experience | Low | Newest at bottom (chat convention) or newest at top (feed convention); pick one and be consistent — recommend newest at bottom to match Telegram |
| Unread count badge per channel | Users need to know where to look when they return | Medium | Persisted locally; mark read on scroll-to-bottom or channel exit |
| Author avatar in message bubbles | Chat UX expectation; avatars = who said what | Low | Circle crop; fallback to identicon keyed on pubkey |
| Compose and publish kind 1 note | Users must be able to post from within a topic context | Medium | Publishes as plain kind 1 note (no topic tag — topics are inferred by LLM, not encoded in events) |
| Reply to a note within channel (NIP-10) | Threaded replies are how conversations work on Nostr | Medium | Sets root + reply e-tags per NIP-10 marked tag spec; p-tags include all thread participants |
| Thread expansion | Users need to see full reply context inline | Medium | Tap a reply to expand thread or navigate to thread view |

### Profile Viewing

| Feature | Why Expected | Complexity | Notes |
|---------|--------------|------------|-------|
| Tap avatar to view profile | Universal mobile UX expectation | Low | Shows kind 0 fields: name, about, picture, nip05, website |
| View user's recent notes | Users want to see who someone is before deciding to care about them | Low | Subscribe to kind 1 by pubkey, limit 20 |
| Copy npub / share profile | Power users share profiles constantly | Low | Copy npub to clipboard; share as `nostr:npub...` URI |

### Reactions (NIP-25)

| Feature | Why Expected | Complexity | Notes |
|---------|--------------|------------|-------|
| Like / react to a note | Emoji reactions have become universal in messaging UX | Low | Publish kind 7 with content `+`; show aggregate count; optimistic UI with rollback |
| Display reaction counts | Users expect to see how many likes a note has | Low | Subscribe to kind 7 events referencing displayed notes |

### Core Reliability

| Feature | Why Expected | Complexity | Notes |
|---------|--------------|------------|-------|
| Optimistic UI for actions | Users expect instant feedback; waiting spinner on every tap = feel of a broken app | Low | Show action (post, react, reply) immediately; revert on failure with error toast |
| Error states with retry | Network and relay failures are common on Nostr | Low | Clear error messages ("couldn't post — tap to retry"), not silent failures |
| Empty state content | Empty channels or first-launch with no content = user abandonment | Low | Show "No notes yet in this topic" not a blank screen |

---

## Differentiators (Our Competitive Angle)

Features that make this product unique and justify its existence.

### LLM Topic Discovery Engine

| Feature | Value Proposition | Complexity | Notes |
|---------|-------------------|------------|-------|
| Automatic topic channel discovery | No other Nostr client organizes the global stream by topic; this is the entire product thesis | High | On-device LLM (llama.rn or similar) classifies each kind 1 note into a topic label; topics emerge from content, not from formal group subscriptions |
| Autonomous topic naming | LLM names channels by content, not by user-defined tags; topics like "Bitcoin price" or "AI art" surface naturally | High | Model must generate a short canonical label (3-5 words) consistently; requires prompt engineering and label normalization |
| New topic emergence over time | Channels that don't exist yet appear as new content streams emerge | High | The model should be able to create new topic slots, not just classify into a fixed taxonomy; this is the "discovery" part of the value prop |
| Topic confidence display | Users should understand the LLM is making probabilistic assignments, not fact-checking | Low | Optional: show a subtle label like "AI-organized" to set expectations; prevents confusion when a note appears in a non-obvious channel |

### Channel UX Built on AI Organization

| Feature | Value Proposition | Complexity | Notes |
|---------|-------------------|------------|-------|
| Recently active authors per channel | "Who's in this room?" — Telegram groups show member presence; we can show recently active posters per topic | Low | Collect pubkeys of note authors in each channel over a rolling 24h window; show avatars |
| Channel activity feed (new note indicator) | Users in a channel want to know new content has arrived without scrolling | Low | Animate an "N new notes" pill at top/bottom; tap to scroll to new content |
| Cross-channel note appearance | A note about "Bitcoin + AI" could reasonably appear in two channels; multi-label assignment is a competitive UX feature | High | Requires multi-label classification output from the model; significant UX design challenge to avoid duplication confusion |
| Topic trending / hot channels indicator | Channels with sudden spikes in activity (breaking news, viral memes) surface to the top | Medium | Track note-per-minute rate per channel; order channel list by activity burst, not just recency |

### Privacy-Preserving by Design

| Feature | Value Proposition | Complexity | Notes |
|---------|-------------------|------------|-------|
| Fully on-device classification | No note content ever leaves the device for AI processing; a genuine privacy guarantee | High | Core architecture constraint; all inference runs locally; marketing copy can prominently feature this |
| No account required to browse | Users can read topic channels without signing in; private key never required for read-only use | Low | Guest mode; reading is possible immediately; only composing requires a key |

### Onboarding Advantage

| Feature | Value Proposition | Complexity | Notes |
|---------|-------------------|------------|-------|
| Zero cold-start problem | New users see active topic channels immediately without needing to follow anyone | Low | Because topics come from the global stream (not a follow graph), even a brand-new account sees content |
| Interest-based entry point | User selects 2-3 topic interests on first launch; app jumps to those channels | Low | Simple interest picker at onboarding; no algorithm, just channel bookmarks |

---

## Anti-Features (Do NOT Build in v1)

Things to explicitly exclude to stay focused and ship.

| Anti-Feature | Why Avoid | What to Do Instead |
|--------------|-----------|-------------------|
| NIP-29 groups or NIP-72 communities | Creates a competing mental model; topics are AI-inferred, not user-created or protocol-defined | Use the LLM topic as the channel primitive; never show "create a group" UI |
| NIP-57 Zaps / Lightning payments | High integration complexity (wallet, Lightning, NIP-57 event publishing); out of scope per PROJECT.md | Defer entirely; show like count only (NIP-25 reactions) |
| Custom relay configuration UI | Adds complexity to onboarding; breaks the "just works" UX goal | Hard-code reliable defaults; add relay management in a later phase |
| Follow graph / following feed | Contradicts the thesis; topic discovery is the alternative to follow-based feeds | Do not show a "following" tab or feed at all in v1 |
| Direct messages (DMs) | NIP-04/NIP-17 DMs require additional NIP complexity and UI surface area | Defer; out of scope per PROJECT.md |
| Nostr search (NIP-50) | Relay-side keyword search; adds relay compatibility requirements and complex UI | Defer; in-app search of local channel content can come later |
| Repost / boost (NIP-18) | Kind 6 reposts add event type complexity, de-duplication challenges in a chat UI | Defer; treat reposts as regular notes if encountered, or ignore kind 6 |
| Long-form content (NIP-23) | Kind 30023 articles don't fit a chat-style channel display | Filter to kind 1 only as per PROJECT.md |
| Content warnings (NIP-36) | Adds moderation UI complexity; punts on a hard problem | Can be added in a later phase; show kind 1 notes without filtering in v1 |
| Notifications / push notifications | Requires a separate notification relay or push service (NIP-57 / NIP-65); significant infrastructure | Defer; in-app unread count satisfies the requirement initially |
| User blocking / muting | Important for safety but requires local state management and complicates the global stream model | Defer to a safety-focused phase; clearly note in roadmap as a near-term priority |
| Translation (NIP-101 or third-party) | Calls an external service (privacy issue) or on-device model time budget already consumed by classifier | Defer; could be a future on-device feature once classifier is optimized |

---

## Feature Priority Matrix

| Feature | User Value | Build Effort | Phase |
|---------|------------|--------------|-------|
| nsec import + secure storage | Critical | Low | Phase 1 (Auth) |
| NIP-46 remote signer | High | Medium | Phase 1 (Auth) |
| Relay connection + kind 1 subscription | Critical | Low | Phase 1 (Auth) |
| Kind 0 profile metadata fetch | High | Low | Phase 1 (Auth) |
| On-device LLM classification pipeline | Critical (differentiator) | High | Phase 2 (AI Core) |
| Topic channel list UI | Critical | Low | Phase 3 (Channel UI) |
| Channel chat stream (chrono notes) | Critical | Low | Phase 3 (Channel UI) |
| Author avatars + profile tap | High | Low | Phase 3 (Channel UI) |
| Note compose + publish | High | Medium | Phase 3 (Channel UI) |
| NIP-10 reply threading | High | Medium | Phase 3 (Channel UI) |
| Unread count badge | Medium | Medium | Phase 3 (Channel UI) |
| NIP-25 reactions (like) | Medium | Low | Phase 4 (Social) |
| Recently active authors per channel | Medium | Low | Phase 4 (Social) |
| New note activity indicator | Medium | Low | Phase 4 (Social) |
| Guest / browse-only mode | High | Low | Phase 4 (Polish) |
| Interest picker on onboarding | Medium | Low | Phase 4 (Polish) |
| Channel activity trending | Low | Medium | Phase 5 (Discovery) |
| Multi-label topic assignment | Medium | High | Phase 5 (Discovery) |

---

## Feature Dependencies

```
Auth (nsec / NIP-46)
  └── Note publishing (compose, reply, react)

Relay connection
  └── Kind 1 ingestion
        └── LLM classification
              └── Topic channel list
                    └── Channel chat stream
                          └── Thread view (NIP-10)
                          └── Compose within channel
                          └── Reaction display (NIP-25)

Kind 0 metadata fetch
  └── Author avatar display
  └── Profile view
  └── NIP-05 verification badge
  └── Recently active authors list

Unread count
  └── (depends on: channel list, local persistence)
```

Key constraint: The LLM classification pipeline is the critical path for the entire product. If on-device inference is too slow or memory-constrained on real devices, the channel list cannot populate. This risk should be the first thing validated in a technical spike before any UI work.

---

## What Existing Nostr Clients Do Well vs. Poorly

### What They Do Well

- **Primal**: Fastest onboarding (built-in wallet, pre-populated feed), best overall performance benchmark (136/140 in Karnage's analysis). Sets the performance bar.
- **Amethyst**: Most comprehensive NIP coverage; good reference for which NIPs actually matter in production. NIP-29 group support shows there is user appetite for structured communities.
- **Damus**: Polished iOS-native feel; demonstrates that Nostr can look as good as mainstream apps.
- **NDK**: All mature clients use either NDK or nostr-tools; NDK has emerged as the preferred library with built-in outbox model, caching, and React Native support.

### What They Do Poorly

- **Content cold start**: Every client without a recommendation algorithm leaves new users with an empty feed. Our topic-based model solves this by pulling from the global stream, not a follow graph.
- **Follow reliability**: Clients frequently lose follow lists due to kind 3 event race conditions. We avoid this entirely by not using follows.
- **Onboarding complexity**: The average Nostr client exposes key management, relay selection, and empty feeds simultaneously. Our preset relays + guest mode + topic channels sidestep this.
- **Retention**: 30-day retention near 0% across the ecosystem. The channel metaphor (something to "return to") is architecturally better for habit formation than a chronological feed.
- **Topic findability**: No client lets users discover what people are talking about without following accounts. This is the central gap we fill.

---

## Sources

- GitHub Nostr Clients Features List: https://github.com/vishalxl/Nostr-Clients-Features-List
- Best Nostr Apps 2026 (Damus, Primal, Amethyst tested): https://www.humai.blog/best-nostr-apps-2026-damus-primal-amethyst-tested/
- Nostr UX Patterns - Onboarding: https://nostr-ux.com/docs/patterns/01-onboarding/
- Nostr UX Patterns - Core Interactions: https://nostr-ux.com/docs/patterns/03-core-interactions/
- State of Nostr Clients (Karnage): https://karnage.npub.pro/post/1711761836895/
- NIP-10 Threading Spec: https://github.com/nostr-protocol/nips/blob/master/10.md
- NIP-25 Reactions Spec: https://nips.nostr.com/25
- NIP-46 Remote Signing Spec: https://nips.nostr.com/46
- Nostrbook - Group Implementations Comparison: https://nostrbook.dev/groups
- GetStream Chat UX Best Practices: https://getstream.io/blog/chat-ux/
- On-Device LLMs State of the Union 2026: https://v-chandra.github.io/on-device-llms/
- NDK (Nostr Dev Kit): https://github.com/nostr-dev-kit/ndk
- Nostr Key Management Guide: https://blog.genxnotes.com/en/tech/choosing-the-best-security-for-nostr-hex-nsec-ncryptsec-and-bunker-explained/
