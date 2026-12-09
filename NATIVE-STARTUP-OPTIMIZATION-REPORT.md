# NATIVE STARTUP OPTIMIZATION REPORT

Date: 2026-12-09 · 0.270 RC

## Audit verdict (what was already right)
Startup does no main-thread network (MainActivity: flags → TV detect → intent routing → `setContent`); the splash is an OVERLAY over a live tree so catalog fetching starts at t=0 behind it; feeds fetch in parallel with incremental painting. The real startup costs were downstream of first frame.

## Changes
1. **Dex size (P-01)**: R8 + resource shrinking — the release artifact went 20.07MB → 2.97MB. On ART, fewer dex bytes = faster class verification/loading, especially cold on 1-2GB boxes (measured artifact sizes; device timing PENDING).
2. **Deferred background work by profile (P-07)**: `warmFeedCaches` starts at 2.5s on capable devices, 5s under TV Turbo, and TURBO devices skip feed-warming while the player owns the screen — the first seconds of browsing belong to the visible rows.
3. **Startup instrumentation (P-10)**: `Perf` ships with zero-cost-when-off marks so the RC checklist can record real cold/warm medians on hardware (export is sanitized).

## Baseline profile / App Startup (§4) — status
Baseline Profiles need a macrobenchmark module + a device to generate the profile; that is queued with the physical validation pass (adding the generator without a device would ship a fake). `profileinstaller` comes along with that change. R8's `proguard-android-optimize.txt` is active now.

## Honest status
Cold/warm startup target (40-70%) is **partially** addressed (smaller dex + less competing background work); the remaining cost is framework/ART warmup that only device measurements can quantify. PENDING — checklist in NATIVE-TV-PERFORMANCE-REGRESSION-REPORT.md.
