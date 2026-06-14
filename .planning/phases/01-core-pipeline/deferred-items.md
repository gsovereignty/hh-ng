# Deferred Items — Phase 01 Core Pipeline

## Pre-existing TypeScript errors — RESOLVED 2026-06-15

Discovered during `tsc --noEmit` while executing plan 01-02. All resolved by the
orchestrator in a cleanup commit before the 01-02 device checkpoint:

| File | Error | Owner | Resolution |
|------|-------|-------|------------|
| `app.config.ts(10)` | `newArchEnabled` not in `ExpoConfig` type | 01-01 | Removed — New Architecture is always-on in SDK 56, so the field was redundant |
| `src/components/ChannelRow.tsx(40,86)` | `alt` prop required on Avatar root | 01-03 | Added `alt` to both `<Avatar>` elements (accessibility) |
| `app/index.tsx(103)` | typed route `/channel/[id]` not assignable | 01-03 | Switched to typed object form `router.push({ pathname: '/channel/[id]', params: { id } })`. The residual `tsc` error is a STALE codegen artifact — `.expo/types/router.d.ts` (gitignored) was generated before `app/channel/[id].tsx` existed and regenerates when Metro starts. Not a runtime bug. |

After this cleanup, the only `tsc` diagnostic is the codegen-dependent route type above,
which clears on the next `npx expo start` / device build.
