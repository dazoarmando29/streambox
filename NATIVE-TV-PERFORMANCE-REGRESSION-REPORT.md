# NATIVE TV PERFORMANCE REGRESSION REPORT

Date: 2026-12-09 · 0.270 RC · All results real; physical hardware **PENDING**.

## Automated regression (executed)
| Suite | Result |
|---|---|
| JVM (`CaptionClockTest` 13 + `StabilityGuardTest` 3 + `PerfTurboTest` 9 + `ApiHttpTest` 4) | **29/29** |
| Native QA gate (locks incl. re-anchored 41/1523/1541 + stability locks) | **0 failures** |
| Watch Party parity | **26/26** |
| `assembleDebug` + `assembleRelease` (R8) | **BUILD SUCCESSFUL** |

Playback stability guarantees re-verified after the perf changes: reload budget intact (claimHardRecovery pins), subtitle clock v6 untouched, never-auto-mute intact, adopt-provider-episode single door intact.

## Physical Android TV validation (§25) — PENDING, protocol ready
Devices: low-end 1-2GB TV box · entry-level 1080p Xiaomi TV · modern Google TV · Android phone.
Scenarios: cold launch, warm launch, empty/warm cache browsing, rapid D-pad, consecutive details, multi-season shows, rapid episodes, search, playback start, server switch, return home, repeated player open/close, 60-120min playback, anime w/ rapid subs, K-drama, network interruption, low memory.
Record with **Macrobenchmark/Perfetto/ADB** + the in-app `Perf` export (median + p95, never best-of). Watchlist: no audio disappearance, no subtitle desync, no reload loops, no resume regressions, no crashes/leaks.

## APK
`app-release.apk` — **2.97 MB** (was 20.07MB), SHA-256 **F89CAB666A09CD2F74E55DF60F868E8E627F672877A5C1A09B77DFCE69EA452A** (local RC build; the CI release publishes its own checksum).

## Remaining limitations
- Device latency targets (startup/D-pad/first-frame) unmeasured until hardware runs — marked PENDING everywhere, never estimated.
- Baseline Profiles + App Startup library queued (need a device to generate a real profile).
- `imageScale` request-size hints are wired to the budget but only layout-size decoding is active today.
- Explicit profile picker UI + `Perf` export button ride the next settings pass (the modules and seams are in place).
