# Deferred Items — Phase 01 Core Pipeline

## Pre-existing TypeScript errors (out-of-scope for plan 01-02)

Discovered during `tsc --noEmit` run on 2026-06-15. These errors exist in files
NOT owned by plan 01-02 and were present before this plan executed.

| File | Error | Owner Plan |
|------|-------|------------|
| `app.config.ts(10)` | `newArchEnabled` not in `ExpoConfig` type | 01-01 |
| `app/index.tsx(103)` | Template literal route not assignable to `RelativePathString` | 01-03 |
| `src/components/ChannelRow.tsx(40)` | `alt` prop missing on Avatar wrapper | 01-03 |
| `src/components/ChannelRow.tsx(86)` | `alt` prop missing on Avatar wrapper | 01-03 |

None of these prevent runtime operation (Metro does not run tsc).
These should be resolved in a future plan or during a dedicated typecheck pass.
