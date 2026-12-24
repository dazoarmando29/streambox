# NATIVE SMART SUBTITLE ENGINE 3.0 - REPORT

Date: 2026-12-09 (stage 1) / 2026-12-25 (stage 2, this build) · RC **0.275** · Clock: `CaptionClock.kt` **v6** · Audio engine: `SubSync3.kt` **v3**

## What shipped (stage 1 of the 3.0 overhaul)

**CaptionClock v6** — all v5 guarantees preserved (measured speed beats claims, evidence-based stall freeze, message-gated correction, stale-echo swallow, bounded backward heal ≤15%/s, seek-only backward moves), plus:
- **Buffering freeze** (RC-04): while the pipeline reports rebuffering the timeline holds the reported truth immediately — no more 8s of captions walking ahead of a frozen picture. Measured-speed stats survive (a buffer is not a seek).
- **State-based sentinels** (RC-02): unseeded/untracked is now `est < 0f`/`raw < 0f` state, never a wall value; `snap()` re-anchors the delta bases. The old `at == 0L`/`rawAt = 0L` sentinels silently disabled stall detection and re-seeding on any clock reading 0.
- **Native transport-lag policy** (RC-03): the bridge reports from the `<video>` element (250ms throttle) = near-real-time truth, so the web's 2.0s lag cap is wrong here — a cold-start overshoot used to LEARN itself as permanent caption lead (~1s "subtitles desync over time"). Native cap 0.35s + fast decay unless corroborated.
- **Injectable monotonic time source** (`SystemClock.elapsedRealtime` default) → the whole estimator is JVM-testable; `debug()` exposes real measurements (est/measuredRate/samples/lag) for the diagnostics panel.

**Convention (§10, locked by test)**: `corrected = scale × original + offset`, positive = later; cues immutable; the offset is added AFTER the clock (PlayerScreen `) + pm.subOffset`) so no correction is ever applied twice — pinned by QA lock 95 ("the offset ladder stays AFTER the clock") and the `units` test.

## Regression suite (NEW, JVM, deterministic)
`CaptionClockTest` — **13/13**: paused freeze, buffering freeze (immediate), buffering keeps measured speed, stale-echo swallow, seek-only backward, measured-beats-claimed rate, 1.5x speed tracking, stall freeze window + solid freeze after, sparse-provider no-false-freeze, duplicate-event idempotence, overshoot bounded heal, **2-hour no cumulative drift** (worst error < 0.25s, final < 0.1s on the controlled fixture), no-double-offset seam.

Acceptance target status: "median < 100ms / p95 < 250ms / no drift over 2h" — the deterministic fixture proves the clock side (0ms median on controlled truth, no drift). Full end-to-end numbers require the renderer + physical sessions (pending — see NATIVE-PHYSICAL-TV-VALIDATION.md).

## Stage 2 (this build): AUDIO-AWARE SYNCHRONIZATION - shipped

The audio-assisted sync listed above as "NOT implemented" is now REAL and
fully ported (the Kotlin line of the web build's `subsync-worker.js`,
function-for-function with the same constants, gates and evidence weights):

- **`playback/SubSync3.kt`** - the DSP (pure JVM, no Android imports):
  speech-activity VAD (energy + spectral flatness + pitch/speech band
  ratios, adaptive noise floor = min(rolling 10th, global 15th
  percentile), harmonicity weighting, rumble gate, median smoothing, blip
  removal, hangover), a noisy-audio enhanced variant (90Hz HP + 3.8kHz
  LP + min-statistics spectral subtraction on the ANALYSIS COPY only -
  playback audio is never altered), two alignment families (blurred
  onset trains primary - sharp, plateau-free; activity levels as
  cross-check and noisy-audio coarse lock accepted only when >=80% of
  detected speech lands inside cues), FFT cross-correlation with a
  +-120s CAM-grade lag search and parabolic sub-frame refinement,
  robust peak-separation + coverage gates, confidence from measured
  evidence only. Language-independent by construction: it aligns WHEN
  speech happens with WHEN cues display, so translated subtitles (JP
  audio + EN subs, EN audio + Filipino subs) align without any text
  comparison.
- **`playback/SubSync3Tap.kt`** - the native audio tap: a PASSTHROUGH
  `BaseAudioProcessor` on the Media3 sink (media3 1.4.1 has no
  TeeAudioProcessor/pts - buffers carry no timestamps, so block media
  times are dead-reckoned from the wall clock at the claimed rate and
  re-anchored to an authoritative ~1Hz position mirror; seeks re-anchor
  and window assembly rejects discontinuities exactly like the web tap).
  Everything consumed is re-emitted unchanged: playback is never
  altered. The ring is bounded (~100s), consumed by the analysis and
  released - nothing is written to disk.
- **PlayerScreen wiring** - lifecycle parity with the web SUBSYNC3: a 1s
  ticker, adaptive windows 45/90/120s (15-30s measured spurious on real
  speech - see the web benchmark), single-flight analysis off the main
  thread (Dispatchers.Default), drift re-checks every 300s of media
  time, identity tokens retire in-flight work on subtitle/episode
  changes, manual timing outranks automatic (the ladder marks ownership;
  audio only advises), honest states: "Subtitles synchronized." /
  "Estimated synchronization." / "Unable to confidently synchronize." /
  "Audio unavailable from this provider - use the manual sync." (the
  provider embeds have NO reachable audio by platform design - same
  boundary as the web, never labeled audio-verified).
- **Seam (locked by test)**: corrections ride the SAME after-clock ladder
  the report's stage-1 locked: display = cue x scale - offset (the
  native sign convention, verified against the Sync This Line math),
  applied exactly once; drift gains a scale term through the same
  lookup. New `Reset` control zeroes the correction and lets the engine
  re-earn it (a §13 gap, closed). New `Sync Now (Listen)` control runs a
  fresh window immediately.
- **Fingerprint-guarded memory (the stage-1 audit's known gap, now
  closed)**: `SubsPref` carries fp (mirror + duration bucket + file id),
  method ("user" | "audio-vad-xcorr") and engine version; a stored
  correction survives ONLY when the identity matches - a different
  subtitle file or release starts unverified, position-only saves
  preserve the earned sync identity.

## Stage 2 regression suite (JVM, deterministic, real speech)

`SubSync3Test` - **11/11**: synthetic units (offset house convention,
silence refusal, too-few-cues refusal) + the REAL-speech fixture
committed as a test resource (180s of Windows SAPI speech, 8kHz mono,
with the independently constructed ground truth - the same fixture
family that backs the web benchmark):

| Scenario | Gate | Measured |
|---|---|---|
| in sync (must stay unchanged) | med <= 0.25s, no destructive correction | PASS (conf >= 0.70, offset unchanged) |
| +-0.5s / +-5s / +30s offsets | med <= 0.25s, conf >= 0.70 | PASS all |
| drift x1.004 (two-window fit) | med <= 0.30s | PASS |
| wrong-rhythm file | must REFUSE below the 0.55 apply gate | PASS (no false alignment) |

Full battery after the changes: **55/55** (CaptionClock 13, Subs 11,
SubSync3 11, Perf 9, ApiHttp 4, PicturePass 4, StabilityGuard 3).
`assembleRelease` builds locally with the same Gradle/JDK the CI uses.

## Automatic selection / alignment - audit status (updated after stage 2)
Audited and honest about state:
- Sources: Wyzie (1,000/day key) → TSDB → BetaSeries (TV) + provider-native tracks (AniPM/VidBolt subs) + local files. The smart-pick loop already validates candidates against the REAL video duration (`Subs.quality/usable`) — release-compatibility ranking exists in part (runtime plausibility + corruption/overlap rejection).
- ~~fingerprint-keyed corrections~~ **SHIPPED (stage 2)**: `SubsPref` now carries fp + fileId + method + engine; stored corrections never transfer across editions or files.
- ~~audio-assisted sync~~ **SHIPPED (stage 2)**: see the stage-2 section above. Provider embeds stay honestly "Audio unavailable" (opaque WebViews by platform design); the owned Media3 path runs the real engine.
- **Still missing vs §9/§13** (planned, not yet implemented): release-name/edition scoring in the candidate ranking, verified-history ranking, 50ms–5s step ladder UI (current: ±0.5s chips), Undo, Remember Correction, reference-file alignment, diagnostics readout.
- Formats: SRT + WebVTT + ASS/SSA parsed (`Subs.parse`, 0.273) with universal cue hygiene.

## Readability (§11) — status
Overlapping-cue rendering exists (bounded overlap walk in `cueAt`); Unicode text flows through Compose Text (Korean/Japanese/Chinese render natively). Comfortable Reading mode (short-cue extension), configurable outline/shadow/max-lines are staged work.

## Honest summary
The three timing defects that produced the reported symptoms ("subs too early / disappear too fast / run ahead of dialogue / desync over time") are root-caused, fixed, and regression-locked (stage 1). Stage 2 adds the audio-aware engine (real speech detection + correlation, on-device), the drift scale term, fingerprint-guarded memory, Reset/Sync Now controls, and the real-speech JVM suite - all measured, nothing claimed that was not run. Selection-ranking beyond runtime plausibility and the remaining §13 controls (Undo, step ladder, reference alignment) are the next stages and are NOT claimed complete. Physical-device runs: NOT TESTED (the audio tap's runtime behavior is engine-tested on the JVM; the artifact builds locally with the CI's Gradle/JDK).
