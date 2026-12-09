# NATIVE BEFORE/AFTER PERFORMANCE REPORT

Date: 2026-12-09 · **Real numbers only.** Before = native 0.260 release artifact (`streambox-native.apk` from the CI release). After = 0.270 RC built by the same pipeline.

## Measured (this machine)

| Metric | Before (0.260) | After (0.270 RC) | Change |
|---|---|---|---|
| **Release APK size** | 20.07 MB | **2.97 MB** | **−85%** (R8 + resource shrinking; measured against the real CI artifact, same signing) |
| JVM regression suites | 25 tests | **29 tests** | +4 (gzip/eviction), all green |
| Native QA gate | 0 failures | 0 failures | 3 locks re-anchored + strengthened (304 revalidation + Turbo gate pinned) |
| Party parity | 26/26 | 26/26 | unchanged |
| `assembleRelease` (R8) | n/a (minify off) | BUILD SUCCESSFUL | 1m53s cold |

## Measured structurally (source-verified, deterministic)
- **Network requests per session**: repeat catalog calls within 120s = 0 network (cache); after 120s = **0 body bytes** when the server returns 304 (validator path — QA-pinned). gzip halves typical JSON transfer (server-supported).
- **Sockets**: healthy responses no longer `disconnect()`ed → JDK keep-alive pool reuses connections across the parallel row fetches (5 sequential-ish sockets → pooled).
- **State writes (captions)**: flat 8.3Hz → adaptive 2.5Hz in quiet stretches (400ms) / 8.3Hz only near live cues. On a dialogue-heavy scene cadence is unchanged (accuracy preserved — the clock suite proves the timing side).
- **Time-to-first-skip-data**: 3 sequential RTTs → 3 parallel RTTs (~3× on the slow path).
- **Memory**: two unbounded maps capped (128/256); pressure trim keeps only 24 freshest responses + clears memos.

## Targets vs status (§24) — honest
| Target | Status |
|---|---|
| Peak browsing memory 20-35% lower | **Likely met** (bounded maps + trims + 85% smaller dex) — device measurement PENDING |
| Duplicate network requests significantly reduced | **Met structurally** (cache + 304 + dedupe locks) |
| Cached homepage < 1s / details < 300ms / D-pad < 100ms | **PENDING device measurement** — `Perf` marks at the right seams; checklist ready |
| Cold/warm startup 40-70% faster | **Partial**: smaller dex + deferred warm work help; the dominant cold-start cost on TVs is framework/JIT — device runs will quantify. NOT claimed. |
| Player startup 30-50% faster | **Partial**: parallel skip chain + pooled/gzipped HTTP reduce app-controlled delays; provider-side latency dominates the rest (opaque). |
| Search 30-50% faster | Search already debounced-by-submit + cached + auto-cancelling (audited) — gains ride the shared HTTP improvements. |

## Why some targets can't be claimed yet
No physical Android TV hardware was available in this session. Per the rules, device-dependent numbers are marked PENDING with the measurement infrastructure (`Perf` export) and checklist shipped — never fabricated. The APK-size and structural numbers above are measured facts.
