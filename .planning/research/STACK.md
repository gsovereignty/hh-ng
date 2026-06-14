# Stack Research

**Project:** Nostr Topic Client (React Native + On-Device LLM)
**Researched:** 2026-06-14
**Overall confidence:** MEDIUM-HIGH (critical LLM piece has open validation questions)

---

## Recommended Stack

### Framework

| Library | Version | Purpose | Confidence |
|---------|---------|---------|-----------|
| Expo (managed + CNG) | SDK 56 | React Native framework, build tooling, OTA | HIGH |
| React Native | 0.85 (via Expo 56) | Cross-platform runtime | HIGH |
| Expo Router | v4 (bundled with SDK 56) | File-based navigation | HIGH |
| expo-build-properties | latest | Config plugin to enable llama.rn capabilities (Metal entitlements, OpenCL) | HIGH |

**Why Expo SDK 56 and not bare RN:** SDK 56 ships React Native 0.85 with the New Architecture always on. CNG (Continuous Native Generation) means llama.rn and other custom native modules work via config plugins without ejecting. Expo Dev Client enables native debugging without a full bare project. The old argument for bare workflow (needing native code access) no longer applies.

**Why Expo Router v4 and not React Navigation v7:** Expo Router is now the default Expo navigation solution and SDK 56 decoupled it from React Navigation entirely. Starting a new project on React Navigation adds a migration liability. Expo Router's typed routes and automatic deep linking are a DX win. React Navigation v8 is still in alpha (announced April 2026); not ready for production.

**New Architecture note:** SDK 53+ enables it by default. SDK 55+ cannot disable it. llama.rn v0.10+ requires New Architecture (Turbo Module / JSI). These align perfectly with SDK 56.

---

### Nostr Protocol

| Library | Version | Purpose | Confidence |
|---------|---------|---------|-----------|
| @nostr-dev-kit/ndk-mobile | 0.8.43 | Relay subscriptions, event model, SQLite cache, NIP-46 signer | HIGH |
| nostr-tools | 2.23.3 | Low-level protocol primitives (fallback, NIP parsing) | MEDIUM |

**Why NDK Mobile over raw nostr-tools:**
NDK Mobile is purpose-built for React Native / Expo. It ships SQLite-backed caching out of the box (critical for offline-first note storage), built-in reconnection and multi-relay management (outbox model), NIP-46 signer implementation, and React hooks for subscriptions. It already powers production Nostr apps (Olas). nostr-tools is the low-level layer NDK builds on — use it only for protocol primitives NDK doesn't expose.

**Why NOT ndk-react:** That package targets web/browser. ndk-mobile is the correct mobile variant.

**NIP-46 (Nostr Connect):** NDK Mobile includes a NIP-46 signer adapter. No separate NIP-46 library needed. For nsec (local key) fallback, NDK's private key signer handles it.

---

### On-Device LLM — Critical Decision (see section below)

| Library | Version | Purpose | Confidence |
|---------|---------|---------|-----------|
| llama.rn | 0.12.4 | On-device GGUF inference, topic classification | MEDIUM |

---

### Local Storage

| Library | Version | Purpose | Confidence |
|---------|---------|---------|-----------|
| expo-sqlite | bundled with SDK 56 | SQLite on-device database | HIGH |
| drizzle-orm | latest stable | Type-safe ORM over expo-sqlite | HIGH |
| drizzle-kit | latest stable | Schema migrations | HIGH |

**Why expo-sqlite + Drizzle:** expo-sqlite is the Expo-native SQLite driver with first-class React 19 Suspense support and useLiveQuery for reactive queries. Drizzle adds type-safe schema, auto-migration, and a useLiveQuery hook that triggers re-renders on DB change — essential for real-time note feed updates. NDK Mobile also uses SQLite for its cache internally, so both layers use the same underlying engine.

**Why NOT op-sqlite:** op-sqlite is faster for massive datasets but requires a bare workflow config and adds complexity. expo-sqlite is sufficient for note caching at mobile scale. NDK Mobile's built-in SQLite cache already handles the Nostr event layer; the project's own SQLite layer stores classification results and topic state.

---

### State Management

| Library | Version | Purpose | Confidence |
|---------|---------|---------|-----------|
| Zustand | v5.0.x | Global app state (auth, active topic, settings) | HIGH |

**Why Zustand v5:** Crossed 50% usage in the State of React 2025 survey. Zero React DOM dependency — works out of the box in React Native. Persist middleware supports AsyncStorage natively. AsyncStorage or MMKV can be swapped in as the persistence adapter. For this app, the global state surface is small (current user, active topic channel, app settings) — Zustand's centralized store is the right fit. Jotai's atomic model is better suited to complex inter-dependent derived state, which this app does not have heavily.

**Why NOT Redux Toolkit:** Overkill for this app's state surface. 7x larger bundle. No meaningful advantages for a focused single-user app.

**Why NOT Jotai:** Better for granular per-component atom subscriptions. Zustand's top-level store is simpler to reason about for the auth/session/topic state pattern this app needs.

---

### Supporting Libraries

| Library | Version | Purpose | Confidence |
|---------|---------|---------|-----------|
| @react-native-async-storage/async-storage | latest | Zustand persist adapter, token storage | HIGH |
| react-native-mmkv | latest | Optional: faster key-value store if AsyncStorage proves slow | MEDIUM |
| expo-secure-store | bundled SDK 56 | Secure storage for nsec (private key) when user uses local key | HIGH |
| expo-crypto | bundled SDK 56 | Key generation, hashing (Nostr keypair operations) | HIGH |
| expo-file-system | bundled SDK 56 | Download GGUF model files to device storage | HIGH |
| @tanstack/react-query | v5 | Server-state caching pattern for profile fetches | MEDIUM |

---

## Critical Decision: On-Device LLM

This is the technical differentiator and the highest-risk component. Two serious options exist.

### Option A: llama.rn (RECOMMENDED)

**Library:** `llama.rn` v0.12.4
**Backing engine:** llama.cpp
**Model format:** GGUF
**New Architecture:** Required (v0.10+). Aligns with Expo SDK 56.

**How classification works:**
llama.rn exposes a completion API. Classification is prompt-engineered: send the note text + a structured prompt asking the model to assign a topic label from a dynamic list (or discover a new one). The model returns a short JSON response with the topic name. This is a generative classification approach, not a dedicated classification head — it's slower per inference but more flexible for open-vocabulary topic discovery.

**Recommended models for mobile:**
- **Primary: Qwen2.5-0.5B-Instruct Q4_K_M GGUF** — ~400MB on disk, fits in 2–3GB RAM, runs 10–25 tok/s on mid-range Android (Snapdragon 8 Gen 1+) and iPhone 12+. Sufficient for short note classification.
- **Fallback: SmolLM2-360M-Instruct Q4_K_M GGUF** — ~250MB, faster, lower quality reasoning. May struggle with open-vocabulary topic naming.
- **Upper bound: Qwen2.5-1.5B-Instruct Q4_K_M GGUF** — ~900MB. Better quality, may not fit on 4GB RAM devices without pressure.

**iOS specifics:**
- Metal GPU acceleration requires Apple7 GPU (iPhone 7+). Covers the entire target audience.
- "Extended Virtual Addressing" and "Increased Memory Limit" entitlements required in the app. Set via expo-build-properties config plugin.
- Metal not available in iOS Simulator — requires a physical device for LLM testing.

**Android specifics:**
- Only arm64-v8a supported (covers all modern Android devices).
- OpenCL acceleration (Qualcomm Adreno GPUs) limited to Q4_0/Q6_K quantization. Q4_K_M is the recommended format — verify OpenCL compatibility or fall back to CPU.
- CPU-only inference on non-Adreno GPUs (Mali, etc.): expect 5–10 tok/s.

**Expo integration:** Requires expo-build-properties in app.json for entitlement flags. Works with CNG (no ejection). Requires a custom Dev Client build (not Expo Go).

**Callstack @callstack/ai wrapper:** The `@callstack/ai` library (v0.12.0, Jan 2026) wraps llama.rn with Vercel AI SDK compatibility. Worth evaluating — gives a cleaner streaming API and Vercel AI SDK hooks. Use it if structured output / streaming feels easier than raw llama.rn completion API.

**Confidence:** MEDIUM — llama.rn is the most battle-tested option for GGUF on React Native. The generative classification approach for real-time stream classification (potentially 100s of notes/minute) is unproven at this throughput. Needs prototyping to validate latency.

---

### Option B: react-native-executorch v0.8.0

**Library:** `react-native-executorch` v0.8.0 (released April 2026, Software Mansion)
**Backing engine:** Meta's ExecuTorch runtime
**Model format:** ExecuTorch .pte format (not GGUF)

**Strengths:**
- Type-safe `Classification.forward()` API returns `Record<labelName, score>` — purpose-built for classification tasks.
- Native integration with bare React Native and Expo (v0.8.0 added bare RN support).
- Pre-quantized models hosted by Software Mansion on Hugging Face (Qwen2.5-0.5B, 1.5B, SmolLM2).
- Whisper, CLIP, and vision models also available if scope expands.

**Weaknesses:**
- ExecuTorch model format requires converting GGUF models to .pte — cannot use arbitrary HuggingFace GGUF models directly.
- Open-vocabulary topic discovery (the novel feature) requires generative LLM, not a fixed-label classifier. The Classification API uses a fixed label set. The useLLM hook exists but is less mature than llama.rn's completion API.
- The library is newer and less battle-tested in production React Native apps.
- Model downloading and caching must be implemented separately.

**Verdict:** ExecuTorch is compelling for fixed-label classification but mismatches the core product requirement: the LLM must autonomously *discover and name* new topics. That requires generative text output, not a fixed softmax classifier. Use react-native-executorch only if the topic-discovery approach pivots to a predefined taxonomy.

---

### Option C: MLC LLM / react-native-ai

**Why NOT:** MLC LLM requires model compilation for specific targets (no universal GGUF). The `@callstack/ai` MLC provider supports only specific model variants. Build complexity is high, tooling is less mature than llama.rn, and the GGUF ecosystem is much broader.

---

### LLM Architecture Decision

**Approach:** Prompt-engineered classification via llama.rn (Option A).

The note arrives → formatted prompt: "Classify this Nostr note into a topic. If no existing topic fits, suggest a new topic name. Existing topics: [list]. Note: [text]. Respond with JSON: {topic: string, isNew: boolean}" → llama.rn completion → parse JSON response → store in SQLite.

**Throughput concern:** At high note ingestion rates (50–100 notes/minute from busy relays), queuing and batching will be required. The LLM cannot classify in real-time at peak ingest. Notes must be queued, classified in the background, and the UI updated reactively via Drizzle's useLiveQuery. This architectural pattern needs prototyping validation.

**Model download:** Models are not bundled in the app binary (too large). Download on first launch to the file system via expo-file-system from HuggingFace or a CDN mirror. Requires a model download / progress UI before classification is available.

---

## What NOT to Use

| Library | Reason to Avoid |
|---------|----------------|
| **React Navigation v7** (standalone) | Expo Router v4 supersedes it for new Expo projects. React Navigation v8 is in alpha. Using RN nav alongside Expo Router is an anti-pattern in SDK 56. |
| **react-native-sqlite-storage** | Unmaintained relative to expo-sqlite. Predates New Architecture. |
| **Redux Toolkit** | Massive overhead for this app's state surface. Zustand covers the need at 1/7th the bundle cost. |
| **Jotai** | Atomic model fits dashboards with fine-grained component subscriptions. Overkill and less intuitive for this app's centralized auth/session/topic state. |
| **MLC LLM** | Requires model compilation per target, no universal GGUF support, immature React Native tooling. |
| **react-native-executorch Classification API** | Uses fixed label set — incompatible with open-vocabulary autonomous topic discovery requirement. |
| **Cloud LLM (OpenAI, etc.)** | Explicitly out of scope per project requirements. |
| **nostr-tools SimplePool as primary relay layer** | Lower-level than needed. NDK Mobile's outbox model, reconnection, and hook layer are more appropriate. Use nostr-tools only for protocol-level utilities NDK doesn't expose. |
| **Expo Go** | llama.rn requires a custom Dev Client build. Expo Go cannot load custom native modules. |
| **ndk-react** | Web-only package. Wrong target. Use ndk-mobile. |
| **AsyncStorage as primary DB** | Key-value store, not queryable. Drizzle + expo-sqlite gives typed SQL queries needed for topic channel filtering. |

---

## Open Questions

These require prototyping before the roadmap can treat them as solved.

1. **Classification throughput vs note ingest rate.** Can a 0.5B GGUF model classify fast enough on a mid-range Android device to keep up with a live relay stream, or does backpressure build up? Need to measure tok/s on Snapdragon 765G-class hardware (the lowest reasonable target). If throughput is insufficient, options are: (a) queue with visible lag, (b) batch classify every N seconds, (c) use a smaller/faster model like SmolLM2-360M.

2. **Model download UX and size.** A ~400MB model download on first launch is a significant friction point. Need to decide: download on first launch with progress UI, or defer until user explicitly enables LLM features? App Store / Play Store review implications for large asset downloads need to be checked.

3. **OpenCL vs CPU fallback on Android.** llama.rn's OpenCL backend only supports Q4_0/Q6_K quantization and only on Qualcomm Adreno GPUs. Need to verify whether Q4_K_M (the recommended quality/size format) can fall back cleanly to CPU inference, and what the tok/s degradation is.

4. **NDK Mobile version stability.** Last publish was ~5 months ago (as of June 2026). Need to verify the project is actively maintained and that its SQLite cache layer is compatible with expo-sqlite under SDK 56's New Architecture.

5. **llama.rn + Expo CNG config.** The expo-build-properties plugin approach for Metal entitlements and OpenCL needs to be validated end-to-end with a Dev Client build before committing to Expo managed workflow. If it breaks, the fallback is bare workflow (significant eject cost).

6. **Structured JSON output reliability from small models.** Qwen2.5-0.5B with a constrained grammar / JSON mode in llama.rn should produce reliable structured output. Needs validation — if the model hallucinates malformed JSON at rate, grammar sampling (llama.rn supports this) or a stricter prompt template must be used.

7. **Background classification on iOS.** iOS aggressively suspends background tasks. If the app is backgrounded while a classification queue is processing, the LLM inference will be killed. Need to determine whether classification must be strictly foreground-only, and what the UX implication is (stale channels until app is foregrounded).

---

## Sources

- [llama.rn GitHub](https://github.com/mybigday/llama.rn) — v0.12.4, New Architecture requirement confirmed
- [NDK Mobile announcement (nobsbitcoin)](https://www.nobsbitcoin.com/ndk-mobile/) — SQLite cache, NIP-46, signer adapters
- [@nostr-dev-kit/ndk-mobile npm](https://www.npmjs.com/package/@nostr-dev-kit/ndk-mobile) — v0.8.43
- [nostr-tools npm](https://www.npmjs.com/package/nostr-tools) — v2.23.3
- [Expo SDK 56 Changelog](https://expo.dev/changelog/sdk-56) — RN 0.85, New Architecture always-on
- [Expo SDK 53 New Architecture docs](https://docs.expo.dev/guides/new-architecture/) — New Architecture default since SDK 53
- [React Native ExecuTorch v0.8.0 milestone](https://swmansion.com/blog/react-native-executorch-v0.8.0-a-library-milestone/) — Classification API, LLM support
- [react-native-executorch npm](https://www.npmjs.com/package/react-native-executorch) — current version
- [Callstack @callstack/ai GitHub](https://github.com/callstackincubator/ai) — v0.12.0, llama.rn + Vercel AI SDK wrapper
- [Drizzle ORM + expo-sqlite](https://orm.drizzle.team/docs/connect-expo-sqlite) — integration docs
- [React Navigation 8 alpha (InfoQ)](https://www.infoq.com/news/2026/04/react-navigation-8-alpha/) — still alpha as of April 2026
- [Expo Router vs React Navigation 2026 (DEV)](https://dev.to/satyasootar/expo-router-vs-react-navigation-which-one-should-you-use-in-2026-40mm) — recommendation context
- [Zustand State of React 2025 adoption](https://saschb2b.com/blog/react-state-management-2026) — 50% usage milestone
