# NATIVE TV TURBO ENGINE REPORT

Date: 2026-12-09 · 0.270 RC · `perf/Turbo.kt`

## What it actually does (not a label)
TV Turbo owns the real resource budgets every component consults:

| Knob | TURBO (1-2GB TVs) | HIGH |
|---|---|---|
| Image scale | 0.75× (posters sized to what TV cards show) | 1.0× |
| Animations / crossfades | off | on |
| Prefetch budget | 0 (visible items only) | 6 items |
| Background feed sync during playback | **stand down entirely** | 3s gentle poll (10s idle otherwise) |
| FluidMotion display-rate switching | **off** (stability first) | auto |
| Warm-feed start delay | 5s | 2.5s |

## Profiles & hysteresis (§19)
- **AUTO** (default): resolves TURBO vs HIGH from real capability — `ActivityManager.memoryClass` + TV detection (measured at startup, `MainActivity`).
- **Pressure feedback**: jank frames (6-per-10s window) or any pressure signal (`onTrimMemory`, StabilityGuard drops) downgrades **immediately**; upgrades require a **120-second clean window** — no flapping (tested).
- **Explicit choice pins the profile** — user preference is never auto-downgraded (tested).
- **Hard rule**: it never touches video speed, subtitle speed, or audio pitch.

## Where it is wired (real call sites)
- `MainActivity`: `Turbo.configure(...)` at startup; `onTrimMemory` → `Turbo.notePressure` + `Api.trimMemory()`.
- `HomeScreen.warmFeedCaches`: playback stand-down + poll cadence from the budget.
- `App.kt`: warm-feed start delay per profile.
- `FluidMotion.targetRate`: display-rate switching returns null under TURBO.

## Tests (JVM, deterministic — 9 Perf/Turbo cases)
Weak-TV budget resolution, capable-device budgets, pressure→immediate downgrade, clean-window recovery (no flapping), jank-window downgrade, explicit-preference pinning, plus Perf zero-cost/bounded/sanitized-export cases.

## Remaining wiring (documented, staged)
Image requests currently decode at layout size (good) — the `imageScale` multiplier applies to request-size hints as the next step; profile switching UI in settings rides with the diagnostics panel pass.
