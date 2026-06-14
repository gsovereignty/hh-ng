# Pitfalls Research

**Project:** Nostr Topic Client (React Native + on-device LLM)
**Researched:** 2026-06-14
**Domain:** Real-time decentralized social feed with on-device AI classification

---

## Critical (Will kill the project)

### C1: Bundling the GGUF Model File in the App Binary

**What goes wrong:** Developer includes the GGUF model file directly in the iOS IPA or Android APK. Apple will reject the submission outright — the IPA exceeds allowed binary size and violates guidelines requiring that apps "include sufficient content in the binary for the app to function at launch" while separately requiring user consent for large runtime downloads. On Android, a 1B Q4 model is ~700MB and a 3B Q4 model is ~2.5GB; bundled into the APK this makes the app uninstallable from the Play Store under normal conditions.

**Why it happens:** Developers copy the model into `assets/` or the bundle directory because it is the simplest path to local access. Documentation examples often show local paths without clarifying how those files arrived on device.

**Consequences:** App Store rejection on iOS. Play Store size rejection or user-facing "insufficient storage" install failures on Android. Project cannot ship.

**Prevention:**
- Never include GGUF files in the binary.
- Download the model on first launch to `FileSystem.documentDirectory` (Expo) or an equivalent app-private directory.
- Before downloading, prompt the user with the file size and obtain explicit consent (Apple guideline requirement).
- Cache the model path in secure or async storage so subsequent launches skip the download.
- Provide a download progress screen; treat model acquisition as an explicit onboarding step, not a silent background task.

**Warning signs:** Build artifacts contain `.gguf` files. IPA exceeds ~150MB uncompressed. CI build times balloon suspiciously.

**Phase:** Must be resolved in the first phase that introduces LLM inference — before any TestFlight or internal Play track submission.

---

### C2: Android OOM Kill During Model Inference

**What goes wrong:** The Android Low Memory Killer (LMK) daemon terminates the app process mid-inference when heap pressure exceeds device limits. A 3B Q4 model requires approximately 2.5GB RAM; many Android devices (particularly mid-range) have 3–4GB total, leaving no headroom for the OS and other apps. The crash is non-graceful — no crash handler fires, no lifecycle state is saved. To the user it looks like the app spontaneously closed.

**Why it happens:** Android has no reserved memory for foreground apps during heavy native inference. The llama.cpp allocation happens in native heap, which the LMK monitors independently of Java heap. `android:largeHeap="true"` increases the Java heap limit but does nothing for native allocations.

**Consequences:** Repeated crashes on mid-range devices. Negative reviews. Effectively excludes a large portion of the Android market.

**Prevention:**
- Default to a 1B quantized model (Q4, ~700MB) for broad Android compatibility. Gate the 3B model behind a device capability check (available RAM > 5GB).
- Implement a pre-inference memory check using device RAM APIs before loading the model context.
- Unload the model context (`releaseContext()` in llama.rn) when the app goes to background (`AppState` listener).
- Do not load the model on devices where `getTotalMemory()` minus `getFreeMemory()` leaves less than 2GB headroom.
- Test on a mid-range Android device (3–4GB RAM) as the primary regression target, not a flagship.

**Warning signs:** Crashes that produce no JavaScript stack trace. Users on 3–4GB RAM devices report silent closes. Crashlytics shows `SIGKILL` with no associated JS error.

**Phase:** Must be profiled in the LLM integration phase before beta. Requires physical device testing, not emulator.

---

### C3: Real-Time Classification Queue Backlog Causing Memory Exhaustion

**What goes wrong:** Nostr relays deliver kind 1 notes in bursts — historical notes arrive rapidly after EOSE, and high-activity periods produce continuous streams. If the classification queue grows unbounded (every incoming note enqueued for LLM inference), the queue balloons in memory while the LLM processes at perhaps 1–5 notes per second. At a relay delivering 50 notes/second, the queue grows by 45 notes/second indefinitely.

**Why it happens:** The natural architecture — "note arrives, enqueue for classification, process sequentially" — has no backpressure. Developers add the queue without a bound or a drop policy.

**Consequences:** App memory exhaustion and crash within minutes of connecting to an active relay. On Android, LMK kills the process. On iOS, the app is jettisoned. Even before crash, the queue delay means topic assignments are minutes stale, making the UI feel broken.

**Prevention:**
- Cap the classification queue at a fixed size (e.g., 200 notes). When the queue is full, apply a drop policy: drop oldest unclassified notes (they will be reclassified if the user navigates to a topic) or drop lowest-priority notes (short/spam-like content).
- For the historical backfill (pre-EOSE burst), classify a sampled subset rather than every note. Use recency and rough relevance heuristics to prioritize.
- Display notes immediately in the UI with an "unclassified" or provisional state; classification updates the topic assignment asynchronously. This decouples display from classification and removes the user-perceived latency problem.
- Monitor queue depth as a metric. Alert (in dev) when queue exceeds 100 items.

**Warning signs:** Memory usage climbs continuously after opening the app. UI shows no topic assignments for recent notes. Classification timestamps lag wall clock by more than 30 seconds.

**Phase:** Architecture decision required before the classification pipeline is built. Queue design must be explicit in the phase spec.

---

### C4: Topic Explosion — LLM Generating Unbounded Unique Topic Labels

**What goes wrong:** An unconstrained prompt asking the LLM to "discover and name the topic" of each note produces a different label for every note. "Bitcoin", "BTC", "bitcoin price", "bitcoin discussion", "crypto (bitcoin)", and "cryptocurrency news" all appear as separate topics from semantically identical notes. The topic list grows to thousands of entries within hours of operation, making the channel list unusable.

**Why it happens:** LLMs are generative by nature — they produce novel text. Without explicit constraints on the label vocabulary, every invocation produces a plausible but distinct output. Researchers confirm that "all off-the-shelf LLMs prompted without seed topics tend to produce a large number of near-duplicate topics."

**Consequences:** The core product feature (topic channels) is broken. The channel list is noise. The UI is unusable. This is a fundamental algorithmic failure, not a bug that can be hotfixed.

**Prevention:**
- Maintain a canonical topic registry (a persisted list of approved topic labels).
- Use a two-stage classification prompt: (1) "Given this list of existing topics, which best fits this note? If none fit, propose a new topic name." (2) Merge new proposals into the registry only when multiple notes agree on the label (consensus threshold, e.g., 3+ notes).
- Apply embedding-based similarity deduplication to the registry: before adding a new topic, check cosine similarity against all existing topics. If similarity > 0.85, assign to the existing topic instead.
- Cap the total topic count (e.g., max 50 active topics). When the cap is reached, new topics require merging or promoting an existing low-activity topic.
- Seed the registry with 10–15 expected Nostr community topics on first launch to anchor the LLM toward known clusters.

**Warning signs:** Topic count grows faster than 1 new topic per 100 notes. Topics with near-identical meanings appear side by side. Users see topics with 1–2 notes each.

**Phase:** Must be designed before any classification logic is implemented. The registry and merge strategy are foundational, not a later optimization.

---

## Major (Will cause significant pain)

### M1: Thermal Throttling Degrading Classification Performance Under Sustained Use

**What goes wrong:** Mobile SoCs burst to peak frequency for a few seconds then reduce clock speed as the device heats up. Benchmarks show CPU frequency fluctuations increase 217% and temperature rises ~18°C after approximately 150 seconds of sustained inference. Token generation throughput drops correspondingly — what was 15 tokens/second on a cold device may fall to 5 tokens/second after 3 minutes of continuous classification. Users who keep the app open see progressively slower topic updates.

**Why it happens:** LLM inference is a sustained, high-intensity compute workload. Mobile devices are not designed for continuous full-CPU inference over minutes.

**Consequences:** Classification quality degrades during active use sessions. Battery drains rapidly. Device becomes warm, which users notice and associate with a "bad" app.

**Prevention:**
- GPU offloading (Metal on iOS, OpenCL/Vulkan on Android) is thermally more efficient than CPU-only inference — the GPU maintains more stable frequency under load. Enable GPU offloading in llama.rn by default where supported.
- Implement classification throttling: limit inference to N notes per minute (e.g., 60), with the queue absorbing bursts. This imposes a duty cycle on the CPU rather than running at 100% continuously.
- Pause classification when the app is backgrounded or when the device is charging (thermal headroom improves when plugged in).
- Measure and display a "classification active" indicator to set user expectations; do not pretend classification is instant.

**Warning signs:** Token generation speed measured in app drops by >50% after 5 minutes of use. Device surface temperature increases perceptibly. Battery drain exceeds 5% per 10 minutes of active use.

**Phase:** Performance profiling milestone after basic classification pipeline is working.

---

### M2: NIP-46 Handshake Failure Leaving Users Locked Out

**What goes wrong:** NIP-46 (Nostr Connect) requires: (a) the user's signer app to be online and connected to the same relay, (b) the relay to be responsive, and (c) encrypted messages to be exchanged and decrypted. If any of these fail — signer app backgrounded by iOS, relay temporarily unreachable, or timeout too short — the handshake fails silently and the user cannot sign in. Since NIP-46 is the primary auth method, this is a login blocker.

**Why it happens:** NIP-46 is a relay-mediated protocol. Unlike OAuth, there is no direct connection between client and signer; the relay is an intermediary. iOS aggressively backgrounds apps (including external signer apps), which may lose their relay connection. The handshake has no retry built into the spec.

**Consequences:** Users cannot sign in with their primary method. If nsec fallback is not prominently offered, the user abandons the app.

**Prevention:**
- Set a generous timeout (30–60 seconds) rather than the default. The spec recommends setting a timeout; most implementations default to values that are too short for real-world mobile latency.
- Implement a visible "waiting for signer..." state with a countdown and a clear retry button.
- Detect handshake timeout and surface a specific error message: "Could not reach your signer. Make sure [signer app name] is open and connected."
- Offer the nsec fallback prominently in the error state, not buried in settings.
- Test the handshake with the signer app backgrounded. This is the most common real-world failure mode.
- The NIP-46 spec notes that including a `secret` in the bunker URL skips one round-trip; prefer bunker URLs with secrets to reduce handshake complexity.

**Warning signs:** QA reports that sign-in fails intermittently. Sign-in timeout logs show failures without clear error codes. Users report "stuck" sign-in screens.

**Phase:** Authentication phase. Must be validated with physical devices and real signer apps (Amber, nsec.app), not mocked.

---

### M3: WebSocket Reconnection Failing to Re-Subscribe

**What goes wrong:** When a relay WebSocket connection drops and reconnects, the client does not automatically re-establish its subscriptions. The relay treats the new connection as a fresh session with no active subscriptions. The app appears connected (green indicator) but receives no new notes and shows no errors.

**Why it happens:** WebSocket reconnection re-establishes the transport layer but the Nostr subscription state (the `REQ` messages) exists only on the relay's session. After reconnect, subscriptions must be explicitly re-sent. Some NDK versions handle this; others require manual management.

**Consequences:** After any network interruption (switching from WiFi to cellular, brief outage, phone sleep), the app silently stops receiving new notes. Users see a frozen feed with no error. They do not know the connection is broken.

**Prevention:**
- Use NDK or nostr-tools `SimplePool` with `enableReconnect: true`, which automatically re-sends subscriptions after reconnection.
- Implement a heartbeat: send a `PING` or a periodic no-op subscription filter and verify the relay responds. If no response within N seconds, treat the connection as dead and force reconnect.
- Add a visible connection status indicator in the UI. Users should be able to see "connected to 3 relays" rather than inferring connection state from note activity.
- After reconnect, resend all active `REQ` filters with `since: lastEventTimestamp` to fill any gap in events during the outage.

**Warning signs:** Feed stops updating after a network transition. Relay connection count shows "connected" but event timestamps stop advancing. Users report "feed is stuck."

**Phase:** Relay connectivity phase. Must be tested under simulated network interruptions (airplane mode toggle, WiFi kill).

---

### M4: JS Bridge Bottleneck Causing UI Jank During High-Throughput Note Ingestion

**What goes wrong:** When a relay sends a burst of historical notes (pre-EOSE), hundreds of events arrive in rapid succession. Passing each event individually across the React Native JS bridge (serialize → transfer → deserialize) creates a serialization bottleneck. Each bridge call costs 1–5ms; at 200 events/second this consumes the entire 16ms frame budget and causes dropped frames. The UI becomes unresponsive and janky during note ingestion.

**Why it happens:** The React Native bridge is synchronous on the JS side and serializes all data to JSON. High-frequency event streams overwhelm it.

**Consequences:** Visible jank and dropped frames during the initial relay sync. Users experience the app as "laggy" or "slow." This is particularly damaging as it is the first thing users see.

**Prevention:**
- Batch bridge events: instead of forwarding each note individually, buffer events in native code for 100–200ms and send as a single batch array. This reduces bridge call frequency by 10–20x.
- Use NDK's built-in buffered subscription model, which already batches incoming events.
- Use `FlashList` (from Shopify) instead of `FlatList` for the note list. FlashList delivers ~80% faster rendering for large lists and handles 10K+ items at 60fps via `RecyclerListView`. FlatList is not designed for high-throughput real-time lists.
- Throttle UI state updates: do not call `setState` for every incoming note. Accumulate notes in a ref and flush to state on a timer (e.g., every 250ms).
- Limit initial relay query with a `limit` filter (e.g., `limit: 500`) to prevent catastrophic historical backfill on first connect.

**Warning signs:** Frame rate drops below 30fps during initial load (measurable with Flipper or React Native Perf Monitor). Bridge event throughput in logs exceeds 100 calls/second. Users report app freezing on first launch.

**Phase:** Relay ingestion phase and UI rendering phase.

---

### M5: nsec Stored in AsyncStorage (Unencrypted)

**What goes wrong:** Developer stores the Nostr private key (nsec) in `AsyncStorage` because it is the simplest React Native persistence API. AsyncStorage is unencrypted and stored in plaintext on disk. On a rooted Android device or via a device backup, the nsec is trivially readable. In Nostr, a compromised nsec means total account loss — there is no password reset, no account recovery, no revocation.

**Why it happens:** AsyncStorage is the default first-instinct for "save this string." Its security implications are not obvious from the API.

**Consequences:** Users' Nostr identities are permanently compromised on rooted devices or via backup extraction. In Nostr this is permanent and catastrophic for the user — their entire social graph, follows, and identity are lost.

**Prevention:**
- Store nsec exclusively via `expo-secure-store` (Expo) or `react-native-keychain` (bare RN). Both use iOS Keychain and Android Keystore/EncryptedSharedPreferences, which are hardware-backed on modern devices.
- Never store nsec in: AsyncStorage, MMKV (unencrypted instance), Redux state, or any file in the app's documents directory.
- If the app needs to display the nsec to the user (backup flow), render it transiently in a modal and do not persist the displayed value.
- Add a `SECURITY.md` or inline code comment at the storage call site making the requirement explicit for future developers.
- Consider storing only the hex private key (not the nsec-encoded form) to slightly reduce the blast radius of casual clipboard leaks.

**Warning signs:** Any `AsyncStorage.setItem` call where the key or value could be related to cryptographic keys. Grep the codebase for `AsyncStorage` and `nsec` in the same file.

**Phase:** Authentication phase. Non-negotiable before any beta with real users.

---

### M6: Relay Duplicate Event Handling Causing Double-Classified Notes

**What goes wrong:** The app subscribes to multiple relays (preset defaults). The same kind 1 note, identified by its event ID, is broadcast across all relays. Without deduplication, the app receives and processes the same event 3–5 times (once per relay). Each copy is enqueued for LLM classification independently, wasting inference budget and potentially assigning the note to different topics across duplicate processing runs.

**Why it happens:** Multi-relay connections are the standard for Nostr resilience, but the Nostr protocol does not deduplicate at the transport layer — that is the client's responsibility.

**Consequences:** Classification capacity wasted on redundant work. The LLM may assign different topics to the same note across runs (output non-determinism), causing the note to appear in multiple topics or with a flickering topic assignment.

**Prevention:**
- Maintain an in-memory event ID set (LRU cache, max 50,000 IDs) and discard any event whose ID already exists in the cache before enqueuing for classification.
- The cache should be keyed by event `id` (the SHA256 hash defined in NIP-01), not by content.
- Use NDK which has built-in deduplication via its internal event cache.
- For the classification queue, use event ID as the idempotency key.

**Warning signs:** Topic assignment count for a single note exceeds 1. Classification queue processes the same event ID multiple times (detectable by logging event IDs).

**Phase:** Relay integration phase.

---

### M7: Model Load Time Blocking App Usability on First Launch

**What goes wrong:** On first launch after model download, `initLlama()` in llama.rn takes 2–5 seconds to load the model into memory and warm up the inference context. If the app gates all functionality behind model readiness — showing a spinner or empty screen — users see a dead screen for several seconds before anything is interactive.

**Why it happens:** Model loading is synchronous from the JS perspective (it awaits native initialization). Developers place the `await initLlama()` call at the top of the app bootstrap, blocking the render tree.

**Consequences:** A 2–5 second black/spinner screen on every cold launch. Users who do not know what the app is doing will dismiss it. App store reviews mention "slow to start."

**Prevention:**
- Decouple model loading from UI rendering. Show the main UI (topic list, relay connection UI) immediately. Model loading happens in the background.
- Display notes in an "unclassified" state while the model loads. Once classification begins, notes get topic assignments progressively.
- Persist the last known topic classifications in SQLite so the UI shows a meaningful previous state immediately, even before the model is ready for the current session.
- Show a non-blocking "AI classifying..." status badge rather than a full-screen spinner.
- On subsequent launches (model already downloaded), model init is ~2s — fast enough that a short splash screen with relay-connecting UI covers it.

**Warning signs:** Time-to-interactive (first meaningful render) exceeds 3 seconds. The app renders nothing until model init completes.

**Phase:** LLM integration phase; UX design must account for async model loading from the start.

---

## Minor (Worth knowing)

### m1: iOS Simulator Cannot Run Metal GPU Acceleration

**What:** llama.rn's Metal backend is unsupported in the iOS simulator due to constant buffer limitations. Running classification in the simulator falls back to CPU, which is significantly slower than device performance. Benchmarks taken in the simulator are not representative.

**Prevention:** Always benchmark classification performance on a physical iOS device. Use the simulator only for UI development. Add a `__DEV__` guard or a build flag to disable classification in simulator builds to avoid misleadingly slow dev cycles.

**Phase:** LLM integration phase setup.

---

### m2: Android Architecture Exclusion (32-bit devices)

**What:** llama.rn only supports `arm64-v8a` and `x86_64` architectures. 32-bit ARM devices cannot initialize an inference context. These are old devices (pre-2015) but some regional markets still have significant 32-bit usage.

**Prevention:** Detect architecture at runtime and show a clear "device not supported for AI features" message rather than crashing. Consider graceful degradation: allow the app to function with manual or no topic classification on unsupported devices.

**Phase:** LLM integration phase.

---

### m3: Nostr Relay URL Trailing Slash Causing Phantom Duplicate Connections

**What:** Many Nostr relay pools treat `wss://relay.damus.io` and `wss://relay.damus.io/` as distinct connections. This causes the client to open two WebSocket connections to the same relay, doubling subscription overhead and event volume.

**Prevention:** Normalize all relay URLs by stripping trailing slashes before storing or using them. Add a URL normalization step at the point of relay pool initialization.

**Phase:** Relay connectivity phase.

---

### m4: Context Window Exhaustion Causing Silent Classification Failures

**What:** llama.cpp's context window (n_ctx) has a fixed size set at model initialization. A single long note plus the classification prompt may consume 1,000–2,000 tokens. If the app reuses a single inference context across many notes without resetting, the KV cache fills up and llama.rn's context shifting behavior may produce degraded or incorrect outputs.

**Prevention:** For short-text classification tasks (kind 1 notes are max ~280 characters), use a small n_ctx (512–1024 tokens) and reset the context between note batches. Do not reuse a single long-running context across unrelated classification calls. The prompt + note + output should comfortably fit in 512 tokens.

**Phase:** LLM integration phase.

---

### m5: NDK Subscription Leak on Component Unmount

**What:** NDK is described as "a stateless library that doesn't understand the React component lifecycle." Subscriptions created in a component that unmounts (e.g., navigating away from a topic channel) continue consuming relay bandwidth and firing callbacks into unmounted components, causing "state update on unmounted component" errors and a growing number of zombie subscriptions.

**Prevention:** Always call `sub.stop()` or equivalent in the `useEffect` cleanup function. Build a custom hook (e.g., `useNostrSubscription`) that encapsulates lifecycle management, tracks the active subscription reference, and calls stop on cleanup. Use NDK React hooks if available, as they handle this internally.

**Phase:** Any phase involving subscription creation.

---

### m6: Empty Channel List Killing Day-1 Retention

**What:** A new user installs the app, connects to relays, waits for the model to load, and sees... nothing for 10–30 seconds while notes arrive and are classified. There is no content to engage with. The "aha moment" — seeing a populated topic channel list — is delayed behind multiple async operations. Nostr clients have documented 30-day retention trending toward 0% for new cohorts.

**Prevention:**
- Seed the UI with example/skeleton topics immediately on first launch to communicate the product concept before data arrives.
- Show relay connection status and classification progress explicitly ("Downloading notes from 3 relays... 142 notes classified").
- Prioritize classifying the most recent notes first (not oldest) so the channel list populates with fresh content quickly.
- Consider a "featured topics" hardcoded list as a starting state that is replaced by discovered topics as they emerge.

**Phase:** Onboarding UX phase.

---

### m7: NIP-10 Reply Threading Producing Incorrect Topic Assignments

**What:** Kind 1 reply notes (those with `e` tags referencing a parent) may be short ("lol", "agree", "+1") and lack enough content for the LLM to classify their topic correctly. Classifying them in isolation assigns them to wrong topics, breaking thread coherence.

**Prevention:** When classifying a reply note, include the parent note's content in the classification prompt context ("This is a reply to: [parent content]. Classify the reply."). This requires fetching the parent event before classification, adding a lookup step to the pipeline.

**Phase:** Topic classification + threading phase.

---

### m8: Topic Label Instability Across App Restarts

**What:** If the topic registry is not persisted across sessions, the LLM rediscovers and renames topics on every cold start. "Bitcoin" from yesterday becomes "Cryptocurrency" today. Users bookmark topic channels only to find them renamed or gone after restart.

**Prevention:** Persist the canonical topic registry in SQLite. Load it at app startup before any classification begins. Feed existing topic names into the classification prompt as candidates: "Existing topics: [list]. Assign the best match or propose a new one."

**Phase:** Local persistence phase.

---

## Phase-Specific Summary

| Phase Topic | Pitfall | Severity | Mitigation |
|-------------|---------|----------|------------|
| Model integration | GGUF bundled in binary | Critical | Runtime download on first launch |
| Model integration | Android OOM kill | Critical | 1B model default, memory check, context release on background |
| Model integration | Thermal throttling | Major | GPU offloading, inference duty cycling |
| Model integration | Model load time blocking | Major | Async load, show UI immediately |
| Model integration | iOS simulator no Metal | Minor | Physical device only for perf benchmarks |
| Model integration | n_ctx exhaustion | Minor | Small fixed context, reset between batches |
| Classification pipeline | Queue backlog and memory | Critical | Bounded queue, drop policy, sample not all |
| Classification pipeline | Topic explosion | Critical | Registry, consensus threshold, similarity dedup |
| Classification pipeline | Duplicate event classification | Major | Event ID LRU dedup cache |
| Classification pipeline | Reply thread context | Minor | Include parent note in prompt |
| Classification pipeline | Topic label instability | Minor | Persist registry in SQLite |
| Authentication | NIP-46 handshake failure | Major | 30–60s timeout, retry UI, nsec fallback visible |
| Authentication | nsec in AsyncStorage | Major | Keychain/Keystore only, no exceptions |
| Relay connectivity | Subscription not re-established | Major | enableReconnect, heartbeat ping |
| Relay connectivity | Relay URL duplicates | Minor | Normalize URLs, strip trailing slashes |
| UI rendering | JS bridge bottleneck | Major | Batch events, FlashList, throttled state updates |
| NDK usage | Subscription leak | Minor | Cleanup in useEffect, custom hook |
| Onboarding | Empty state day-1 | Minor | Skeleton topics, progress indicators, newest-first classification |

---

## Sources

Research draws from:
- llama.rn GitHub repository (mybigday/llama.rn) — platform limitations, memory requirements
- Callstack: "LLM Inference On-Device in React Native" — practical aspects
- CasaInnov: "Llama 3 in React Native" — model bundling guidance
- Academic: "LLM Inference at the Edge: Mobile, NPU, and GPU Performance Efficiency Trade-offs Under Sustained Load" (arxiv 2603.23640)
- Academic: "Addressing Topic Granularity and Hallucination in Large Language Models for Topic Modelling" (arxiv 2405.00611)
- Android Developer Docs: Low Memory Killers, Memory Management
- nostr-protocol/nips NIP-46 specification and open issues
- nostr-ux.com: UX Patterns for Nostr Apps (onboarding patterns)
- React Native official security documentation
- NDK mobile documentation (nostr-dev-kit/ndk)
- Apple App Store Review Guidelines (developer.apple.com)
- FlashList by Shopify — performance comparison with FlatList
- XDA Developers: "The silent killer of your phone's performance: thermal throttling"
