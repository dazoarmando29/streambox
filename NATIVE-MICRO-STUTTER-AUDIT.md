# Native Micro-Stutter Audit (0.272)

**Trigger:** real-hardware report — "there is a lot of micro stutters when playing a video but overall its good".
**Scope:** every per-frame / per-tick cost in the app's control on the playback path (WebView provider embeds and the native HLS slot).
**Status:** code-level root causes found and fixed (below); the *visible* cure awaits one playback session on the same hardware (the emulator composites through swiftshader/CPU, so GPU filter cost cannot reproduce there — nothing is claimed as measured that was not measured).

## Method

Walked every periodic and per-frame seam in the playback path and asked one
question of each: *does this run while video frames are being presented, and
what does it cost?* Sources audited: `ui/PlayerScreen.kt` (bridge fold, JS
hook, Compose loops), `data/Store.kt`, `playback/FluidMotion.kt`,
`playback/StabilityGuard.kt`, `perf/Turbo.kt`, `perf/Perf.kt`.

The mechanism that turns small costs into visible video stutter on Android:
inline WebView `<video>` renders through a **TextureView** — the video texture
is composed by the *app's own* RenderThread and GPU. Per-frame work layered on
the video (CSS filters) or main-thread/GC hitches land directly in the picture
as micro-stutters. This is exactly why the report appears on real hardware and
not in any earlier automated run.

## Culprits found (and fixed)

### C-01 — the per-frame SVG convolve on the `<video>` element (prime suspect)

`SB_HOOK`'s Crisp pass applies a CSS filter chain to the playing video.
Level 2 = `filter:url(#sbCrispF) contrast(1.03) saturate(1.06)` where
`#sbCrispF` is an `feConvolveMatrix` 3×3 unsharp — a **full-frame convolution
on every presented frame**. Chromium's Skia path frequently runs matrix
convolution on the CPU; the app's own 0.78 notes already called the convolve
"an amplifier for the stutter class" on TV GPUs.

The old policy had two holes:

1. **TV ran the convolve anyway.** The level was re-asserted by a single
   `crispMode(1)` command at +2500ms after every load (`LaunchedEffect(pm.loadGen)`).
   Before it landed — and *forever* whenever it missed the hook's readiness
   (no retry, silent no-op if `window.__sb` was not yet defined) — the JS
   fallback default was **level 2**. A slow TV page meant the full convolve
   ran the entire session on a weak GPU.
2. **Phones had no way out.** Phones kept level 2 for the whole session.

**Fix (PicturePass policy, `playback/PicturePass.kt`, pinned by
`PicturePassTest` 4/4):**
- the level is **baked into the hook at injection**
  (`"window.__sbCrispLvl=" + lvl + ";" + SB_HOOK`) — no timing dependency,
  correct from the first frame;
- the JS fallback default is now the cheap pass (1), never the convolve;
- the convolve (level 2) is an **explicit choice**: FluidMotion `BOOST` on
  phones only. TV never pays it (0.78 wedge/stutter lesson);
- the everyday picture is the cheap color pass (level 1 — contrast/saturate,
  a single composited color matrix);
- recovery/stability states spend zero GPU on the picture: slow session,
  TV Turbo (§19), and FluidMotion `OFF` → level 0 (playback wins);
- the +2500ms belt now recomputes from the same deterministic policy.

### C-02 — display-mode writes re-running the visible transition (phones)

`matchContentRate` (phone-only; TV returns on line 1) writes
`preferredDisplayModeId` — each write is itself a visible mode transition.
Two paths could re-run it: every quality swap/reload re-creates the `<video>`
element and re-measures the same fps (the old guard compared against the
*current display mode*, not against "did we already act"), and a refused
seamless switch left `pick != cur` forever, so the next fps report re-applied
the same request.

**Fix:** one window write per REAL content-rate change —
- a repeat report within 0.5fps is dropped before anything is touched;
- an already-requested mode id (`matchModeActive`) is never re-applied;
- the panel-already-there case records the rate without touching window
  attributes at all;
- `restoreDisplayRate` resets the memo so a reopen re-matches cleanly;
- under TV Turbo the switching stands down entirely (same §19 gate as
  `FluidMotion.targetRate`).

### C-03 — boxed Compose state churn at event rates (GC pressure)

Hot fields were `mutableStateOf` (boxed) and written constantly:
`capTick` up to 8.3Hz, `curAt`/`lastRepPos` at the timeupdate rate (~4Hz),
`seenPos` at 2Hz, `lastSave`/`lastMediaAt` in bursts. Every write allocated a
box on the main thread — steady, avoidable GC pressure under playback.

**Fix:** primitive-backed state (`mutableLongStateOf` / `mutableFloatStateOf`)
on exactly those six fields. Semantics unchanged (property types identical),
the allocations are gone.

## Suspects examined and CLEARED (with evidence)

| Suspect | Verdict |
|---|---|
| `Store` disk IO on main | **Clear.** Every write is `apply()` (async disk); no `commit()` anywhere. Parsed-store caches (raw-string keyed) already cover `progressList` re-reads. |
| Bridge flood from provider events | **Clear.** `@JavascriptInterface` (off-main binder), timeupdate already throttled to 4Hz at the source (`__sbLastTu` 250ms gate). No console-log channel. |
| `FluidMotion` | **Clear** on the embed path — stats/`noteContentFps` only, no per-frame capture (and none claimed: `interpolationAvailable=false` by design). The Media3 ticker runs only on the HLS slot; `setFrameRate` is `ONLY_IF_SEAMLESS`. |
| `Perf` instrumentation | **Clear.** Zero marks in the player hot path; zero-cost-when-off semantics verified in tests. |
| TV Turbo / pressure sampling | **Clear.** Event-driven (`noteJank`/`noteTrim`), no frame callbacks. |
| Periodic loops (2s guard read, 2s watchdog, 5s save, 15s/30s tasks) | **Clear** as stutter sources: each is a small main-thread hop (one guard `evaluateJavascript` + a tiny JSONObject per 2s is the worst of them). Kept as-is — the watchdogs are stability guarantees and were not weakened. |
| Recomposition spread (`pm.cur` × 41 readers) | **Mostly clear already** (the 0.72 work scoped the timeline into its own recomposition scope; the rest are non-composition reads or click handlers). The boxed-state fix (C-03) covers the residual churn. |

## What changed where

| File | Change |
|---|---|
| `playback/PicturePass.kt` | **new** — deterministic picture-pass policy (pure, testable) |
| `ui/PlayerScreen.kt` | baked level at injection; JS fallback default 2→1; belt uses PicturePass; `matchContentRate` one-shot guards + Turbo gate; `restoreDisplayRate` memo reset; 6 hot fields → primitive-backed state |
| `app/src/test/.../PicturePassTest.kt` | **new** 4 tests (TV never convolve; BOOST-only phones; recovery/Turbo zero-GPU; 0..2 ladder) |
| `tools/qa.js` | lock 83 re-anchored + **strengthened** (policy call shape, baked injection, TV-never-convolve + test presence, one-shot guards); lock 42 **strengthened** (one write per content rate, never re-apply); docs updated |

## Verification

- JVM: **33/33** (CaptionClock 13 + StabilityGuard 3 + PerfTurbo 9 + ApiHttp 4 + **PicturePass 4**)
- Native QA gate: **0 failures** (locks re-anchored intentionally, two strengthened)
- Watch Party parity: **26/26**
- `assembleDebug` + `assembleRelease` (R8): **BUILD SUCCESSFUL**

## Honesty limits

- The *cause* is a code-level argument backed by the app's own prior stutter
  history (the 0.78 convolve note); the *cure* is confirmed by the user's next
  playback session on the same hardware. No GPU timing was fabricated: the
  emulator cannot reproduce TextureView/GPU filter cost (swiftshader), so no
  "X% smoother" claim is made anywhere.
- If micro-stutters persist on 0.272, the next discriminators (already mapped):
  1. which source class — provider embed vs the `hls` native slot (ExoPlayer
     buffering presents as micro-stutter too);
  2. is the stutter periodic (≈ every 5s = the save tick; irregular = network
     rebuffer);
  3. does it stop with FluidMotion set to `Off` (kills the color pass too) —
     that isolates remaining GPU cost vs provider-side rebuffering.

## Rollback

Install `native-v0.271` (same signing identity, update-compatible downgrade
needs uninstall+reinstall; settings/history survive Android backup). Picture
note: 0.272 changes the everyday picture pass from "full sharpen" to "color
pass" on phones — FluidMotion `Boost` restores the full sharpening, and
`Off` removes the pass entirely.
