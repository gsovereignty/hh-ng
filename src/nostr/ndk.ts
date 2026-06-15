// src/nostr/ndk.ts
// Preset relay list for Phase 1 — no user relay management in v1.
// Source: RESEARCH.md Pattern 1 (NDK Bootstrap), REQUIREMENTS.md RELAY-01.
//
// The NDK instance itself is managed internally by NDKHeadless via useNDKInit().
// app/_layout.tsx renders <NDKHeadless ndk={{ explicitRelayUrls: PRESET_RELAYS }} />
// to bootstrap the singleton. All hook-based access goes via useNDK() from
// @nostr-dev-kit/ndk-hooks.
//
// This file only holds the relay list — no NDK instantiation happens here.
// RELAY-01: hardcoded presets, no user relay configuration in Phase 1.

export const PRESET_RELAYS = [
  'wss://relay.damus.io',
  'wss://relay.nostr.band',
  'wss://nos.lol',
  'wss://relay.primal.net',
];
