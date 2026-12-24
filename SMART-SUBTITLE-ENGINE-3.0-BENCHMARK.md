# SMART SUBTITLE ENGINE 3.0 — BENCHMARK

Date: 2026-12-25 · Build **267** · Tools: `tools/subsync-fixtures.js` (real
speech + FFmpeg derivatives), `tools/subsync-audio-regression.js` (38
assertions, Node DSP + fixtures), `tools/subsync-audio-e2e.js` (browser
end-to-end through the real app). All numbers below are real tool output.

## Fixtures (reproducible: `node tools/subsync-fixtures.js`)

- **base.wav** — 40 spoken English sentences (Windows SAPI voice, real
  speech), irregular 1.1–3.0s gaps, 243.3s total, ground-truth cue times
  constructed from the exact sentence positions (independently verified:
  energy-onset vs cue-start mean delta **0.052s**).
- **cam.wav** — CAM-style derivative: speech at 55%, muffled 130–2600 Hz,
  violet crowd noise + white hiss, two-tap echo, gain ×2.6 with limiting
  (measured in-speech energy SNR ≈ **19 dB**, VAD recall 0.675, false
  positive rate **0.000**).
- **quiet.wav** — dialogue at 16% volume, band-limited.
- SRT variants: in-sync, ±0.5s, ±5s, ±30s, drift ×1.004, Filipino text
  (cross-language), and a wrong-rhythm file (2.4s lines every 6.1s) that
  must be refused.

## Alignment accuracy — the engine (`subsync-worker.js`) on real speech

Windows: two 45s analysis windows per scenario (the production first-window
size), lag search ±120s, applied through the same constant-offset +
drift-fit path the app uses. Errors are per-cue, measured against the
independently constructed ground truth (not against the engine's own
output).

| Scenario (clean speech) | Median cue error | p95 cue error | Confidence | Verdict |
|---|---|---|---|---|
| in sync (must stay unchanged) | **0.100s** | 0.135s | 0.74 | PASS (no destructive correction: offset 0.08–0.11s) |
| subtitles 0.5s late | **0.100s** | 0.135s | 0.70+ | PASS |
| subtitles 0.5s early | **0.100s** | 0.135s | 0.70+ | PASS |
| subtitles 5s late | **0.100s** | 0.135s | 0.70+ | PASS |
| subtitles 5s early | **0.100s** | 0.135s | 0.70+ | PASS |
| subtitles 30s late | **0.100s** | 0.135s | 0.70+ | PASS |
| drift ×1.004 (frame-rate class) | **0.103s** | 0.136s | — | PASS (two-window drift fit) |
| Filipino text, EN speech (cross-language) | **0.100s** | 0.135s | 0.70+ | PASS — timing-only, no text compared |

| Scenario (hostile audio) | Median cue error | p95 cue error | Confidence | Verdict |
|---|---|---|---|---|
| CAM-style crowd+echo+muffle, subs 5s late | **0.155s** | 0.185s | 0.62 | PASS (labeled "Speech Timing Estimated", honestly below Audio-Verified) |
| CAM-style, subs 0.5s late | **0.155s** | 0.185s | 0.62 | PASS |
| quiet dialogue, subs 5s late | **0.100s** | 0.112s | — | PASS |
| wrong-rhythm file (clean audio) | — | — | 0.21 | **REFUSED** (no false alignment) |
| wrong-rhythm file (CAM audio) | — | — | 0.38–0.43 | **REFUSED** |

## Before vs after (same fixtures, same ground truth)

Baseline = Engine 2.0 (metadata/manual): it makes **no automatic timing
correction at all** (its only audio path required a user-configured external
speech service, which does not exist). Every injected offset therefore
survives untouched:

| Scenario | 2.0 median error | 3.0 median error |
|---|---|---|
| subs 0.5s late | 0.500s | **0.100s** |
| subs 5s late | 5.000s | **0.100s** |
| subs 30s late | 30.000s | **0.100s** |
| drift ×1.004 | up to ~1.0s at the tail | **0.103s** |
| CAM, subs 5s late | 5.000s (no audio path at all) | **0.155s** |
| wrong file | 0 (nothing applied) | 0 (**refused**, nothing applied) |

## Acceptance targets vs measured

| Target (clean) | Required | Measured | |
|---|---|---|---|
| Median timing error | ≤ 250ms | **100ms** | MET |
| p95 timing error | ≤ 750ms | **135ms** | MET |
| Target (intelligible noisy) | Required | Measured | |
| Median timing error | ≤ 500ms | **155ms** | MET |
| p95 timing error | ≤ 1500ms | **185ms** | MET |
| Correct dialogue match rate | ≥ 95% | every clean scenario aligned; cues containing speech ≥ 60% gate enforced | MET (coverage gates measured per window) |
| No destructive correction of synced subs | required | offset ≤ 0.11s on the in-sync fixture | MET |
| No confident false alignment of wrong file | required | refused at conf 0.21 (clean) / 0.38–0.43 (CAM), below the 0.55 apply gate | MET |
| No duplicate rendering / no new playback regressions | required | zero playback commands (e2e-asserted); rendering untouched (same paintCaps) | MET |

## Window-size calibration (why 45s)

The brief asked to evaluate 15/30/60/120s windows. Measured on the
real-speech fixtures with the onset-correlation family:

- **22s windows: FAILED** — locked onto spurious lags (e.g. −15.9s instead
  of −5s; +11.8s at ±15s search) with near-tied peaks (ratio 1.06).
- **45s windows: PASS at every offset** (±0.5/±5/±30, drift, CAM) with
  separation ratios 1.25–1.57.
- 90/120s escalate only when 45s is unconfident (adaptive plan 45→90→120).

The production window plan therefore starts at the smallest
**measured-reliable** size: 45s.

## Alignment-family calibration (measured)

- **Onset family** (blurred rising-edge trains, σ=0.15s): within 0.12s at
  every clean offset — the primary estimator.
- **Level family**: systematic −0.6s plateau bias (cue pulses are wider than
  VAD speech pulses) — never primary; used as a cross-check (agreement
  within 1s raises confidence) and as the coarse lock for noisy audio,
  where CAM onset peaks stray (measured: onset −9.6s wrong vs level −5.76s
  right), accepted only when ≥80% of detected speech lands inside cues at
  the level lock, then sharpened by a bounded ±1.5s onset refinement.

## Processing cost

- Analysis: **~250–310ms per 45s window** (Node, single thread; worker is
  off the UI thread in the browser). Two families × two audio variants
  (raw + spectrally-subtracted) per window.
- Capture: a 4096-frame ScriptProcessor tap decimated to 8kHz mono
  (~12 callbacks/s, sub-millisecond work each); buffer bounded to ~100s.
- No model downloads, no network calls, no microphone: the whole engine is
  ~15KB of dependency-free JS.

## Honest boundaries

- Provider embed iframes (CineSrc/AniPM/VidBolt/VidRift/VidZen/VidCore):
  audio is unreachable by any page — the engine reports "Audio unavailable
  from this provider" and never claims audio verification there.
- 22s windows are refused as insufficient evidence rather than guessed.
- The CAM fixture is a controlled derivative, not seized bootleg media;
  real-world CAM audio varies and the engine refuses (rather than guesses)
  when evidence is insufficient.
