<!-- GSD:project-start source:PROJECT.md -->

## Project

**Nostr Topic Client**

A React Native app (iOS + Android) that connects to Nostr relays, pulls kind 1 notes, and uses an on-device LLM to automatically discover and classify notes into topics — then presents those topics as Telegram-style group chat channels. Users can browse topic channels, see threaded replies, see who's recently active, and post notes and replies directly within a topic. There are no formal Nostr groups; the AI surfaces the "rooms" from the public stream.

**Core Value:** An on-device LLM organizes the global Nostr stream into topic channels that feel like group chats — without any formal group infrastructure.

### Constraints

- **Tech stack:** React Native (cross-platform, iOS + Android)
- **LLM:** On-device only — no external API calls for classification
- **Identity:** NIP-46 (Nostr Connect) as primary; local nsec as fallback option
- **Relays:** Preset defaults only in v1 (no user relay management)
- **Platform:** Both iOS and Android from the start

<!-- GSD:project-end -->

<!-- GSD:stack-start source:research/STACK.md -->

## Technology Stack

## Recommended Stack

### Framework

| Library | Version | Purpose | Confidence |
|---------|---------|---------|-----------|
| Expo (managed + CNG) | SDK 56 | React Native framework, build tooling, OTA | HIGH |
| React Native | 0.85 (via Expo 56) | Cross-platform runtime | HIGH |
| Expo Router | v4 (bundled with SDK 56) | File-based navigation | HIGH |
| expo-build-properties | latest | Config plugin to enable llama.rn capabilities (Metal entitlements, OpenCL) | HIGH |

### Nostr Protocol

| Library | Version | Purpose | Confidence |
|---------|---------|---------|-----------|
| @nostr-dev-kit/ndk-mobile | 0.8.43 | Relay subscriptions, event model, SQLite cache, NIP-46 signer | HIGH |
| nostr-tools | 2.23.3 | Low-level protocol primitives (fallback, NIP parsing) | MEDIUM |

### On-Device LLM — Critical Decision (see section below)

| Library | Version | Purpose | Confidence |
|---------|---------|---------|-----------|
| llama.rn | 0.12.4 | On-device GGUF inference, topic classification | MEDIUM |

### Local Storage

| Library | Version | Purpose | Confidence |
|---------|---------|---------|-----------|
| expo-sqlite | bundled with SDK 56 | SQLite on-device database | HIGH |
| drizzle-orm | latest stable | Type-safe ORM over expo-sqlite | HIGH |
| drizzle-kit | latest stable | Schema migrations | HIGH |

### State Management

| Library | Version | Purpose | Confidence |
|---------|---------|---------|-----------|
| Zustand | v5.0.x | Global app state (auth, active topic, settings) | HIGH |

### Supporting Libraries

| Library | Version | Purpose | Confidence |
|---------|---------|---------|-----------|
| @react-native-async-storage/async-storage | latest | Zustand persist adapter, token storage | HIGH |
| react-native-mmkv | latest | Optional: faster key-value store if AsyncStorage proves slow | MEDIUM |
| expo-secure-store | bundled SDK 56 | Secure storage for nsec (private key) when user uses local key | HIGH |
| expo-crypto | bundled SDK 56 | Key generation, hashing (Nostr keypair operations) | HIGH |
| expo-file-system | bundled SDK 56 | Download GGUF model files to device storage | HIGH |
| @tanstack/react-query | v5 | Server-state caching pattern for profile fetches | MEDIUM |

## Critical Decision: On-Device LLM

### Option A: llama.rn (RECOMMENDED)

- **Primary: Qwen2.5-0.5B-Instruct Q4_K_M GGUF** — ~400MB on disk, fits in 2–3GB RAM, runs 10–25 tok/s on mid-range Android (Snapdragon 8 Gen 1+) and iPhone 12+. Sufficient for short note classification.
- **Fallback: SmolLM2-360M-Instruct Q4_K_M GGUF** — ~250MB, faster, lower quality reasoning. May struggle with open-vocabulary topic naming.
- **Upper bound: Qwen2.5-1.5B-Instruct Q4_K_M GGUF** — ~900MB. Better quality, may not fit on 4GB RAM devices without pressure.
- Metal GPU acceleration requires Apple7 GPU (iPhone 7+). Covers the entire target audience.
- "Extended Virtual Addressing" and "Increased Memory Limit" entitlements required in the app. Set via expo-build-properties config plugin.
- Metal not available in iOS Simulator — requires a physical device for LLM testing.
- Only arm64-v8a supported (covers all modern Android devices).
- OpenCL acceleration (Qualcomm Adreno GPUs) limited to Q4_0/Q6_K quantization. Q4_K_M is the recommended format — verify OpenCL compatibility or fall back to CPU.
- CPU-only inference on non-Adreno GPUs (Mali, etc.): expect 5–10 tok/s.

### Option B: react-native-executorch v0.8.0

- Type-safe `Classification.forward()` API returns `Record<labelName, score>` — purpose-built for classification tasks.
- Native integration with bare React Native and Expo (v0.8.0 added bare RN support).
- Pre-quantized models hosted by Software Mansion on Hugging Face (Qwen2.5-0.5B, 1.5B, SmolLM2).
- Whisper, CLIP, and vision models also available if scope expands.
- ExecuTorch model format requires converting GGUF models to .pte — cannot use arbitrary HuggingFace GGUF models directly.
- Open-vocabulary topic discovery (the novel feature) requires generative LLM, not a fixed-label classifier. The Classification API uses a fixed label set. The useLLM hook exists but is less mature than llama.rn's completion API.
- The library is newer and less battle-tested in production React Native apps.
- Model downloading and caching must be implemented separately.

### Option C: MLC LLM / react-native-ai

### LLM Architecture Decision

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

## Open Questions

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

<!-- GSD:stack-end -->

<!-- GSD:conventions-start source:CONVENTIONS.md -->

## Conventions

Conventions not yet established. Will populate as patterns emerge during development.
<!-- GSD:conventions-end -->

<!-- GSD:architecture-start source:ARCHITECTURE.md -->

## Architecture

Architecture not yet mapped. Follow existing patterns found in the codebase.
<!-- GSD:architecture-end -->

<!-- GSD:skills-start source:skills/ -->

## Project Skills

No project skills found. Add skills to any of: `.claude/skills/`, `.agents/skills/`, `.cursor/skills/`, `.github/skills/`, or `.codex/skills/` with a `SKILL.md` index file.
<!-- GSD:skills-end -->

<!-- GSD:workflow-start source:GSD defaults -->

## GSD Workflow Enforcement

Before using Edit, Write, or other file-changing tools, start work through a GSD command so planning artifacts and execution context stay in sync.

Use these entry points:

- `/gsd-quick` for small fixes, doc updates, and ad-hoc tasks
- `/gsd-debug` for investigation and bug fixing
- `/gsd-execute-phase` for planned phase work

Do not make direct repo edits outside a GSD workflow unless the user explicitly asks to bypass it.
<!-- GSD:workflow-end -->

<!-- GSD:profile-start -->

## Developer Profile

> Profile not yet configured. Run `/gsd-profile-user` to generate your developer profile.
> This section is managed by `generate-claude-profile` -- do not edit manually.
<!-- GSD:profile-end -->

## Running the App

Custom native modules (`llama.rn`) mean **Expo Go won't work** — use a Dev Client
(`expo run:*`). Installs require `--legacy-peer-deps`. Needs JDK 17+ and
`ANDROID_HOME`/`JAVA_HOME` set. The on-device LLM only runs on a **physical device**
(no Metal in the iOS Simulator; the Android emulator is CPU-only). Full setup,
prerequisites, and first-time physical-iPhone signing steps are in
[`README.md`](./README.md).

```bash
npm install --legacy-peer-deps

# Android (emulator, or the single attached physical device):
npx expo run:android

# iOS simulator:
npx expo run:ios

# Physical iPhone — pass the hardware UDID. Gareth's iPhone (iPhone 16 Pro):
npx expo run:ios --device 00008140-000C49993A46801C
# Find your own UDID: xcrun xctrace list devices
```

If `codesign` prompts pile up during an iPhone build, grant it standing key access
once: `security set-key-partition-list -S apple-tool:,apple:,codesign: -s -k "<login-pw>" ~/Library/Keychains/login.keychain-db`.
