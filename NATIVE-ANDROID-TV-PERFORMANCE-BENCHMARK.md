# NATIVE ANDROID TV PERFORMANCE BENCHMARK

Date: 2026-12-09 · RC **0.260** · Everything below is a real measurement or an honest "pending". No invented numbers.

## Measured this pass (dev machine, not a TV)
| Metric | Before (0.250) | After (0.260 RC) |
|---|---|---|
| CaptionClock unit tests | none existed | 13 tests, 19ms total, 0 failures |
| Recovery-budget tests | none existed | 3 tests, <10ms, 0 failures |
| JVM test wall time (`testDebugUnitTest`) | n/a | ~3-52s cold, ~1s warm (Gradle incremental) |
| APK size (assembleDebug) | ~20.1MB (0.250 baseline) | 20.1MB — no size regression from this pass (tests are JVM-side only) |
| Build | BUILD SUCCESSFUL | BUILD SUCCESSFUL |

## Code-level performance posture (verified in source, §14)
- **One watchdog decision-maker path is bounded**: every reload/rebuild draws from an 8/hour shared budget (was: unbounded reload steps every 8s of dead air — the biggest CPU/bandwidth drain on weak TVs).
- Caption rendering: Compose `Text` overlay updated on a 120ms tick with a stale-guard (no recomposition churn); no subtitle animations.
- FluidMotion: honest pipeline (frame-rate matching only — NO interpolation; provider frames are not readable). Drop-rate watchdog demotes tiers (A→D, 30s cooldown, 120s clean-upgrade hysteresis) and **yields to StabilityGuard at level ≥2** — optional effects never outprioritize playback (§3/§15).
- Image loading: Coil with bounded feeds; `vbTrimMemory()` on `TRIM_MEMORY_RUNNING_LOW` (WebView cache trimming for 1-2GB TVs).
- Seek coalescing: at most one seek command per 450ms window.
- Network: single OkHttp client for party + subtitle chain; response cache with TTL; request dedupe in `respCache`.

## Targets vs status (§24)
- Stable 720p/1080p playback on 1-2GB TVs: **PENDING physical validation** (checklist in NATIVE-PHYSICAL-TV-VALIDATION.md).
- CPU/RAM/GPU percentages, dropped frames over 60-120min sessions: **PENDING** — requires on-device traces; the dropped-frames counter + FluidStats are instrumented and will feed these numbers once the APK runs on hardware.
- No significant TV-remote responsiveness regression: source-verified (D-pad routes + focus locks unchanged this pass); on-device confirmation pending.

## Method note
Performance claims without hardware are limited to what a JVM and a build pipeline can honestly prove. The TV numbers section will be filled with real traces from the RC checklist runs — marked PENDING until then (§27: never fabricate benchmarks).
