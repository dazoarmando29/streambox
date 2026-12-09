# NATIVE TV PERFORMANCE REGRESSION REPORT

Date: 2026-12-09 · 0.270 RC · All results real; physical hardware **PENDING**.

## Automated regression (executed)
| Suite | Result |
|---|---|
| JVM (`CaptionClockTest` 13 + `StabilityGuardTest` 3 + `PerfTurboTest` 9 + `ApiHttpTest` 4) | **29/29** |
| Native QA gate (locks incl. re-anchored 41/1523/1541 + stability locks) | **0 failures** |
| Watch Party parity | **26/26** |
| `assembleDebug` + `assembleRelease` (R8) | **BUILD SUCCESSFUL** |

## Emulator benchmark (Google TV, API 36 x86_64 — REAL runs, clean installs, 5 cold starts, median + tail)
| | 0.260 (debug 20.08MB) | 0.271 (R8 2.97MB) | Change |
|---|---|---|---|
| Cold start median | 2470ms | **702ms** | **−72%** |
| Cold start range | 2398–2559ms | **680–717ms** | tight on both |
| Memory (TOTAL) | 176.4MB | **75.2MB** | **−57%** |
Raw samples preserved in NATIVE-BEFORE-AFTER-PERFORMANCE-REPORT.md. Emulator ≠ physical TV; physical rows below remain PENDING.

Playback stability guarantees re-verified after the perf changes: reload budget intact (claimHardRecovery pins), subtitle clock v6 untouched, never-auto-mute intact, adopt-provider-episode single door intact.

## Physical Android TV validation (§25) — PENDING, protocol ready
Devices: low-end 1-2GB TV box · entry-level 1080p Xiaomi TV · modern Google TV · Android phone.
Scenarios: cold launch, warm launch, empty/warm cache browsing, rapid D-pad, consecutive details, multi-season shows, rapid episodes, search, playback start, server switch, return home, repeated player open/close, 60-120min playback, anime w/ rapid subs, K-drama, network interruption, low memory.
Record with **Macrobenchmark/Perfetto/ADB** + the in-app `Perf` export (median + p95, never best-of). Watchlist: no audio disappearance, no subtitle desync, no reload loops, no resume regressions, no crashes/leaks.

## APK
`streambox-native.apk` (native-v0.271, CI = `:app:assembleRelease`) — **2.97 MB**, sha256 `D28E7D01…` (full checksum on the release). Note: releases ≤0.270 shipped `assembleDebug` (20.08MB) — the pipeline fix is P-01b in the audit.

## Remaining limitations
- Device latency targets (startup/D-pad/first-frame) unmeasured until hardware runs — marked PENDING everywhere, never estimated.
- Baseline Profiles + App Startup library queued (need a device to generate a real profile).
- `imageScale` request-size hints are wired to the budget but only layout-size decoding is active today.
- Explicit profile picker UI + `Perf` export button ride the next settings pass (the modules and seams are in place).
