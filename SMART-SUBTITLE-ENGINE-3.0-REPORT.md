# SMART SUBTITLE & DIALOGUE SYNCHRONIZATION ENGINE 3.0 — REPORT

Date: 2026-12-25 · Build **267** · Branch `feature/smart-subtitle-engine-3`
Status: implemented, measured, and verified locally; release process in
`CHANGELOG.md`. Every claim below is backed by a committed reproducible
tool or is explicitly marked NOT TESTED / UNSUPPORTED.

## 1. Root causes of the original synchronization failures (verified in source)

1. **No genuine audio analysis existed.** `subDialogueProbe()` required
   `SUB.sttEndpoint && SUB.sttConsent` — a user-configured external speech
   service that effectively nobody has. Without it the button always said
   "Timing verification unavailable on this player." All automatic timing
   correction was metadata-based (release scoring) or manual (Sync This
   Line / anchors). Subtitles that were 0.5s/5s/30s off, drifted, or from a
   different cut stayed wrong until a human fixed them.
2. **The dominant failure mode was never addressed automatically**: a
   plausible, correctly-selected subtitle file with wrong timing (release
   label metadata cannot prove timing — the 2.0 design even said so).
3. Cross-language (JP audio ↔ EN/Filipino subs) had **no automatic timing
   path at all** — text matching is deliberately impossible across
   languages, and no language-independent timing method existed.
4. Nothing distinguished "audio is too noisy to verify" from "audio is
   fine" — there was no audio signal path, so there was nothing to be
   honest about; the UI could only be silent about it.

The 2.0 foundation was otherwise sound and is preserved: the clock
estimator v5, immutable cues with lookup-time transforms
(`corrected = scale × original + offset`), anchor/drift/segment fitting,
fingerprint-guarded memory, quota-guarded downloads, and the
never-touch-playback contract. All audited functions from the 2.0 brief
were confirmed present in the latest implementation (`subStorageKey`,
`subFingerprint`, `subParseRelease`, `subEligible`, `subScore`,
`subValidate`, `subValidateRaw`, `subMapCore`, `subMapTime`, `subCalOne`,
`subCalTwo`, `subBuildSegments`, `subSyncNudge`, `subFuzzyMatch`,
`subDialogueProbe`, `capNow`, `paintCaps`, `capTick`, `window._capClock`,
`currentMediaConfig`, `subSyncSave`, `subSyncReset`, `subSyncReevaluate`).

## 2. Approaches investigated

| Approach | Verdict | Reason |
|---|---|---|
| **FFsubsync architecture** (VAD fingerprint vs cue fingerprint, FFT xcorr) | **SELECTED** (re-implemented from scratch, dependency-free) | No models, no downloads, offline, language-independent by construction, proven in the field |
| Faster-Whisper / WhisperX forced alignment | rejected for this build | Requires Python/ONNX runtime + 40–150MB model downloads; GitHub Pages is static; mobile battery cost; latency at playback start |
| Whisper.cpp (WASM) / Transformers.js (ONNX Runtime Web) | rejected for this build | 30–80MB+ lazy model downloads, WebGPU-only speed, WKWebView memory pressure; cannot be honestly verified on all supported devices this cycle — documented as the ASR upgrade path (§12 caption generation also blocked on this) |
| Silero VAD (ONNX) | rejected | Genuine option, but needs ONNX Runtime Web + ~2MB model download; the in-house energy+harmonicity+band VAD measured 0.85+ recall / <0.15 FP on real speech and 0.675 recall / 0.000 FP on the CAM fixture — good enough, zero downloads |
| WebRTC VAD | rejected | G.710-oriented, weak with noise/echo; no better than in-house on fixtures |
| RNNoise / DeepFilterNet | rejected as dependencies | Spectral subtraction (min-statistics) implemented in ~60 lines; enhancement is analysis-only and the engine keeps whichever variant measures stronger |
| Demucs speech separation | rejected | Heavyweight GPU model for a marginal case; refused-audio honesty covers it |
| ALASS / SubSync / AutoSubSync | studied | ALASS's interval-alignment = our anchors path; SubSync's audio-print = ffsubsync family; none runnable in a static site |
| Dynamic Time Warping | not needed | Constant/drift offsets are found exactly by FFT xcorr + anchor fit; DTW adds cost without measured benefit here |
| Semantic multilingual embeddings for cross-language text matching | not needed | Timing-only alignment handles translated subtitles without text comparison (Filipino scenario passes at 0.100s) |

All selected components are original code (MIT-style repo license), no new
third-party runtime dependencies, nothing leaves the device.

## 3. Implemented architecture (Stage map)

- **Stage A (selection)**: unchanged 2.0 Smart Chooser + the preserved
  0.276 plausibility-ranked candidate spend. New: audio evidence now feeds
  `subScore`'s "verified history" factor via memory (`method:
  audio-vad-xcorr`).
- **Stage B (audio analysis)**: `<video>` → `MediaElementSource` →
  ScriptProcessor tap (4096 frames, decimated to 8kHz mono in the
  callback), every block stamped with the **authoritative
  `v.currentTime`** (not the estimator). Cross-origin taint is detected
  (playing + unmuted + digital silence ⇒ stand down honestly). Muted
  audio skips capture. Seek/track-switch discontinuities are rejected per
  block pair and windows restart after them.
- **Stage C (speech detection)**: in-house VAD — per-frame log energy,
  spectral flatness (256-pt FFT), pitch-band/speech-band ratios, adaptive
  noise floor = min(rolling 10th percentile ±1s, global 15th percentile);
  harmonicity weighting, rumble gate, 50ms median smoothing, 60ms blip
  removal, 0.3s hangover. A noisy-audio **enhancement** variant
  (90Hz HP + 3.8kHz LP + min-statistics spectral subtraction,
  overlap-add with edge padding) is analyzed in parallel; the stronger
  evidence wins. Enhancement applies ONLY to the analysis copy — the
  user's audio is never altered.
- **Stage D (matching speech to cues)**: language-independent — aligns
  WHEN speech happens with WHEN cues display. Two correlation families:
  blurred onset trains (primary; sharp, plateau-free) and activity levels
  (cross-check; coarse lock for noisy audio, accepted only when ≥80% of
  detected speech lands inside cues at its lock, then sharpened by a
  bounded ±1.5s onset refinement).
- **Stage E (timing correction)**: FFT cross-correlation over ±120s
  (CAM-grade), parabolic sub-frame refinement, robust peak separation
  (ratio + MAD z-score), coverage gates. Applied through the EXISTING
  lookup-time transform (`SUB.sync`), anchors tagged `audio: true`;
  two windows ≥45s apart fit drift (scale+offset, unambiguous fps-ratio
  snapping preserved); manual/user corrections are never overwritten
  (audio only advises when `verifiedBy === "user"`). Corrections always
  measure against ORIGINAL cue times — applied exactly once, never
  stacked.
- **Confidence states** (§13): `Audio Verified` (conf ≥ 0.70), `Speech
  Timing Estimated` (0.55–0.70), `Analyzing Audio`, `Low Confidence` →
  refusal, `Audio Access Unavailable` (taint / provider), plus the
  existing Metadata Estimated / Manual states. The chip and diagnostics
  show only measured values (offset, scale, anchors, confidence, variant,
  SNR, family).
- **Lifecycle** (§7): a 1s ticker arms capture only when our subs + owned
  media + playback are active; adaptive windows 45→90→120s (15/22/30s
  measured insufficient — see benchmark); drift re-checks every 300s of
  media time on short windows; identity changes (episode/mirror/source/
  subtitle file) bump a token that retires in-flight results. Sync Now
  (Listen) button forces a fresh window. Playback is never blocked: the
  tap is sub-millisecond per callback, the DSP runs in a Web Worker.
- **Memory** (§15): `sb_sync_*` entries now carry `method`, `engine`, and
  `conf`; audio entries are invalidated on engine-version change and are
  never restored across a different subtitle file (fileId guard added —
  this was a real 2.0 bug found by the e2e suite: switching files used to
  inherit the previous file's correction).
- **Service worker**: `subsync-worker.js` precached (CACHE v3→v4) so the
  engine works offline in the PWA.

## 4. What was NOT implemented (honest)

- **Speech-to-text / AI-generated captions (§12)**: no ASR ships in this
  build (see rejected table). The consent-gated external speech endpoint
  path remains for users who configure one. Real caption generation is
  BLOCKED on an ASR decision (Whisper-in-WASM vs a self-hosted
  Faster-Whisper service) — both need either large client downloads or a
  backend, neither of which GitHub Pages can host.
- **Word-level timing / speaker diarization**: not applicable without ASR.
- **AudioWorklet**: ScriptProcessor chosen deliberately (works in WKWebView
  and old WebViews where AudioWorklet modules have been flaky); the
  worklet upgrade is mechanical and future.

## 5. Test results (all real runs, this machine)

| Suite | Result |
|---|---|
| `tools/subsync-audio-regression.js` (NEW — DSP units + real-speech scenarios) | **38/38 PASS** (clean median 0.100s / p95 0.135s; CAM 0.155s / 0.185s; drift, Filipino, quiet all ≤0.155s; wrong-file refused on clean AND CAM) |
| `tools/subsync-audio-e2e.js` (NEW — real app, real `<video>` playing real speech, real tap + worker) | **21/21 PASS** — offset recovery −4.893s (true −5) at confidence 0.78 "Audio Verified"; subtitle-switch invalidation + re-align (−0.393s vs true −0.5); pause/resume survival; wrong-file refused with "Unable to confidently synchronize."; honest "Audio unavailable from this provider" on both the real-tap path (no audio device in the test environment — the engine's taint detector correctly refused to invent a correction) and the provider path; zero playback commands; cues immutable; memory stamped `method: audio-vad-xcorr, engine: 3` |
| `tools/sub-sync-regression.js` (2.0 timing/parse/clock/security) | **41/41 PASS** after the changes |
| `tools/qa.js` (invariants; NEW lock 185: real worker, honest strings, manual precedence, immutable cues, zero playback commands, sw precache) | **0 failures** |
| Full battery (all existing suites re-run after the changes) | playback 24/24, party-sync 18/18, party-ui 37/37, click 15/15, aurora 30/30, responsive clean, player-chrome 47/47, watch-order 78/78, sub-bench flat |

## 6. Provider compatibility (what 3.0 actually does per surface)

| Surface | Audio sync 3.0 |
|---|---|
| Owned `<video>` shell (`hlsLoad`, lawful CORS sources) | **PASS** — full engine, e2e-verified |
| Provider embed iframes (CineSrc/AniPM/VidBolt/VidRift/VidZen/VidCore) | **UNSUPPORTED (honest)** — "Audio unavailable from this provider"; 2.0 metadata/manual/anchor paths remain, never labeled audio-verified |
| Custom SRT/VTT/ASS on the owned shell | **PASS** |
| Android WebView APKs / native app | inherit the web engine (same index.html); runtime on physical devices NOT TESTED this cycle |
| iOS/iPadOS WKWebView app | inherit the web engine; built by CI on push (ios.yml); physical-device run NOT TESTED (no macOS hardware locally) |

## 7. Security & privacy

PCM never leaves the worker; no microphone; no network; no model
downloads; no raw audio retained (ring buffer bounded to ~100s, freed on
identity change). Cues remain immutable; all existing XSS/escape guards
untouched (2.0 suite re-run green). The engine block issues **zero
playback commands** — enforced by QA lock 185 and asserted live in the
e2e suite.

## 8. Rollback

Revert the feature branch commits (or deploy the previous `main` build);
`subsync-worker.js` removal + `sw.js` CACHE bump revert restores 2.0
exactly. Sync-memory entries carry `engine: 3` and are ignored by any
older build (unknown fields), so no migration is needed either direction.

## 9. Remaining limitations

1. Provider iframes stay opaque (browser security boundary — by design).
2. 22s-class windows are refused as insufficient evidence; very sparse
   dialogue (<5 cues per 45s) will refuse rather than guess.
3. Physical-device battery/thermal measurements NOT TESTED (engine cost
   is bounded by design: sub-ms tap, worker-side 250ms/45s-window).
4. ASR-based verification and caption generation remain the next stage.
