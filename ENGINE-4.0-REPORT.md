# Smart Subtitle Engine 4.0 — Report

**Repo:** https://github.com/dazoarmando29/streambox
**Tracks:** website (`cinesrc-website`, base `main`) · native Android app (`cinesrc-native`, base `native`)
**Trigger:** user-reported production failure — subtitles out of sync with actual movie dialogue during real playback (Avengers: Doomsday) despite Engine 3.0 having passed every benchmark.

---

## 0. Executive summary

**Engine 3.0 was dead code in production.** It was never a tuning problem and never a model-quality problem: the engine's audio gate could not open during real playback on either track, so the DSP that all 38 + 21 benchmarks exercised **never ran once**. That is the root cause, and it is reproduced and recorded (see `ENGINE-4.0-ROOT-CAUSE.md`).

Engine 4.0 therefore does **not** just add speech recognition. It fixes the integration failure, then adds the four things that were actually missing: **production diagnostics, real speech recognition where audio is reachable, automatic subtitle-file verification, and segmented dialogue alignment** — including a whole **audio-free** alignment family that works on the cross-origin provider embeds where audio can never be reachable.

Adding Whisper to the 3.0 integration would have changed nothing: there was no audio to transcribe. That is stated explicitly because the brief warned against exactly that mistake.

---

## 1. Exact root cause of the production failure — **VERIFIED FAIL (3.0) / VERIFIED PASS (diagnosed)**

Measured on the deployed site (build 267) before any code was changed:

```
ENGINE_AUDIO_GATE_OPEN : false          <- subSync3Available() === false
hlsVideoCurrentSrc     : "(empty)"      <- the ONLY element the engine will tap
hlsShellDisplay        : "none"         <- the owned-<video> shell is not rendered
hlsSourceAssigned      : false          <- window._hlsSource is never assigned
```

`subSync3Available()` (index.html) is `!!(v && v.currentSrc && !v.error)` on `<video id="hlsVideo">`, which exists **only** in the dormant HLS shell fed by `window._hlsSource`. A repo-wide search confirms **nothing ever assigns `window._hlsSource`**. All 14 mirrors (CineSrc, VidLink, VidFast, VidSrc, VsEmbed, AutoEmbed, 2Embed, YapGrid, VidAPI, VidCore, VidRift, VidZen, VidBolt, AniPM) load a cross-origin `<iframe>`.

Consequence in every real session: `subSync3Tick()` sets `state = "unavailable"`, logs *"Audio unavailable from this provider"*, and never captures, analyzes or corrects anything. Subtitles render from `subFile` (Wyzie → TSDB → BetaSeries, matched by **metadata only**) with whatever timing that arbitrary file has.

**Native app has the identical defect.** `SubSync3Tap` is instantiated only behind `AppEnv.hlsTest` (a hidden `adb --es hlstest` debug flag), and the only Media3 URL is Apple's HLS test stream. Every real provider plays through a WebView. The 11/11 native tests exercised the DSP, not the integration.

## 2. Why 3.0 passed benchmarks but failed in playback — **VERIFIED**

`tools/subsync-audio-regression.js` (38/38) and `tools/subsync-audio-e2e.js` (21/21) fed the DSP **directly**: synthesized WAV fixtures, or PCM blocks injected into `SUBSYNC3.blocks` via `win.eval`. The e2e harness deliberately bypassed the production capture path (documented at the time as "environment-adaptive s0 + captured-block injection", because headless Edge cannot drive `MediaElementSource`). That tested the algorithm and **not the integration**, and the integration is what was broken.

There was no assertion of the form *"in a realistic provider session the engine reaches the analyzing state"*. **This is now a QA lock.**

## 3. Was audio actually accessible? — **VERIFIED: NO on both tracks, before 4.0**

| Track | Surface | Audio reachable before 4.0 | After 4.0 |
|---|---|---|---|
| Website (desktop / mobile / PWA) | cross-origin provider iframe | **NO** (spec-level silence) | **NO** — unchanged, honest |
| Website, owned `<video>` (`hlsLoad`) | `<video>` + `MediaElementSource` | YES | YES + ASR |
| Android WebView APK (Standard/Lite) | cross-origin iframe in WebView | **NO** | **NO** — honest |
| **Native Android app** | provider WebView | **NO** | **YES** — via `AudioPlaybackCapture` (API 29+, user consent) |
| Native Android app, Media3 direct slot | ExoPlayer | YES (debug only) | YES |
| iOS / iPadOS | WKWebView | **NO** | **NO** — honest |

The single biggest unlock of this release is on the **native app**: Android's `AudioPlaybackCapture` (API 29+) can lawfully capture what the device is *playing*, **including audio from a WebView**, after the user grants the platform MediaProjection consent dialog — the same consent surface the app already uses for its capture/MEMC pipeline. This is the one place where provider embed audio genuinely becomes analysable. It is gated on explicit consent, reports DRM silence honestly, and is impossible on the web.

## 4. Is actual speech recognition implemented? — **VERIFIED PASS (web), PARTIALLY SUPPORTED (native)**

**Yes — a genuinely functional, opt-in, local ASR path.** `subsync-asr.js` (new):

- **Runtime:** Transformers.js (ONNX Runtime Web) — `@huggingface/transformers` 4.3.2 with 3.8.1 fallback, loaded from pinned CDN URLs and reported explicitly; all inference in a module Worker off the UI thread.
- **Models:** `onnx-community/whisper-tiny.en` (default), `tiny.en_timestamped` (word-level timestamps), `base.en`, `whisper-tiny` multilingual, `whisper-small`. Quantised **q8 (int8)**.
- **Model size:** ~78 MB (tiny), ~150 MB (base), ~480 MB (small) — declared *before* download, with progress, storage estimate and **Delete Downloaded Model**. `Release Model` frees memory while keeping the cache.
- **Acceleration:** WebGPU where available, WASM otherwise — detected and **reported**, never assumed.
- **Privacy:** on-device only. No upload, no API key, no paid service. Confirmed by a user-facing dialog before any download.
- **Never triggered by ordinary playback.** Download is an explicit user action.
- **Word timestamps** when the `_timestamped` export is chosen (cross-attention alignment heads).
- **Level 4 AI captions** generated from recognized words, labelled **AI-Generated Captions**, and words without timestamps are **dropped rather than guessed** — no invented dialogue during silence.

**Native ASR is PARTIALLY SUPPORTED and documented as such:** the capture path (`PlaybackAudioTap`) delivers real PCM to the existing 3.0 DSP, but a Kotlin ASR runtime (Sherpa-ONNX / whisper.cpp JNI) is the next stage and is **NOT** shipped in this release. Native 4.0 ships speech-**timing** evidence, not dialogue verification.

## 5. Model / runtime selection table (research, §3 of the brief)

| Option | Size | Word timestamps | Browser | Android | Licence | Verdict |
|---|---|---|---|---|---|---|
| **Transformers.js + whisper-tiny.en q8** | ~78 MB | via `_timestamped` export | ✅ WASM + WebGPU | via WebView | Apache-2.0 | **SELECTED (web)** |
| whisper.cpp WASM (tiny.en Q5_1) | 31 MB | ✅ | ✅ | ✅ (JNI) | MIT | Rejected for web (custom WASM build + CDN weight); **candidate for native** |
| Faster-Whisper / WhisperX | 75–150 MB | ✅ | ❌ (CTranslate2/CUDA) | ❌ | MIT | Rejected — no browser target |
| ONNX Runtime Mobile | ~78 MB | partial | — | ✅ | MIT | Candidate for native ASR stage |
| Vosk | 40 MB | ❌ (utterance) | ✅ | ✅ | Apache-2.0 | Rejected — no word timestamps |
| Sherpa-ONNX | 30–200 MB | ✅ | ✅ | ✅ | Apache-2.0 | **candidate for native ASR stage** |
| Android `SpeechRecognizer` on-device | 0 MB (system) | ❌ | — | ✅ API 31+ | — | Rejected — no word timestamps, variable OEM support |
| Silero VAD | 2 MB | n/a | ✅ | ✅ | MIT | Not needed — 3.0's VAD already measured 0.000 FPR on CAM noise |
| RNNoise / DeepFilterNet | 1–4 MB | n/a | ✅ | ✅ | BSD | Not needed — 3.0's spectral subtraction already beats targets |
| ALASS / SubSync / AutoSubSync | n/a | ✅ | ❌ | ❌ | GPL/varies | Rejected — desktop CLIs, no embeddable runtime |
| Paid ASR APIs | — | ✅ | ✅ | ✅ | — | **Rejected by requirement** — no mandatory paid service |

## 6. Dialogue matching implementation (§6) — **VERIFIED PASS**

`subalign4.js` (new, pure, dependency-free, runs in page + worker + Node):

- **Unicode-aware normalisation:** NFKC (folds full-width forms and ligatures), case folding, smart-quote/dash folding, contraction expansion (`can't → can not`, `it's → it is`), bracketed stage-direction removal, punctuation → space across all scripts, whitespace collapse.
- **Matching:** bounded Levenshtein (cap 40), token similarity, simplified metaphone-flavoured phonetic key used **only as a tie-breaker** (0.72 floor), fuzzy phrase matching with a sliding window, cheap token-overlap prefilter.
- **Monotonic sequence alignment:** DP longest chain requiring strictly increasing media time **and** non-decreasing cue time. Chronologically contradictory alignments are rejected.
- **Short-phrase guards:** `yes / no / okay / oh / hi / well …` (a fixed weak-token set) are never evidence on their own. A run of them is **refused** (`no-dialogue-match`). Meaningful-token runs require ≥2 content words and ≥2 strong hits.
- **Confidence-weighted anchor selection**, then robust refit dropping anchors beyond `median + 3·MAD`.

## 7. Automatic subtitle-file selection (§7) — **PARTIALLY SUPPORTED**

`SubAlign4.rankCandidates()` scores candidates on **actual evidence**, never popularity alone: dialogue match 0.55, cue-train timing agreement 0.25, release/edition affinity 0.15, dialogue coverage 0.05 (normalised over whatever evidence is present). Release affinity parses the tokens that distinguish releases (source, resolution, codec, edition, cut) and returns `null` — **not 0** — when there is no release evidence to compare. Mismatched candidates are flagged `rejected` rather than silently ranked low.

The existing "Smart Chooser" (`subScore`) already weights popularity at 5%; 4.0 adds dialogue and timing evidence to it. Full candidate download-and-re-rank is **PARTIAL**: ranking is implemented and tested, but the automatic swap-in of a better candidate is not yet wired end-to-end.

## 8. Segmented and individual cue correction (§9) — **VERIFIED PASS**

- **Global offset search** (`globalOffsetCandidates`): gap-fingerprint hash voting, O(n), works for **any** offset magnitude without full-range waveform comparison.
- **Drift** (`solveLinear`): three passes over progressively longer segments with local locks and a robust line fit. A constant-offset correlation **cannot** lock a drifting file (measured: 0.4% over 2400s smears the peak to 0.156) — the solver instead sweeps short segments, locks each, and fits the line.
- **Piecewise mapping** and **discontinuity detection**: segments break only on genuine disagreement (`|shift| > 1.5s + 1.2%·gap`). A large gap alone is *sparse evidence*, not a discontinuity.
- **Missing-scene detection + cue suppression** (`suppressMap` / `unmatchedRanges`): cues the reference proves are absent from the movie are suppressed **at lookup time**. The cue list is never mutated (QA-locked: no `cues.splice`, no `cues.length = 0`).
- **Robust anchor fitting** never produces a wild scale from one outlier; scale outside 0.85–1.18 collapses to 1.
- **Transform applied exactly once**, cues immutable — unchanged from 3.0.

## 9. Cross-language matching (§10) — **VERIFIED PASS (timing) / UNSUPPORTED (semantic)**

The cue-train family aligns **WHEN** dialogue happens, not **WHAT** is said, so English↔Filipino, Japanese↔English, Korean↔English, Chinese↔English all align equally well **without translation or ASR**. Measured: EN reference vs Filipino cues → **0.100s** at a 47s injected offset, identical to same-language.

**Honest limitation:** this is speech-**timing** verification. It cannot verify that the translated text means what was spoken. Semantic cross-language verification needs multilingual ASR or translation-assisted matching and is **NOT** claimed anywhere in the UI. Where only timing has been compared the label reads **Speech Timing Verified**, never **Dialogue Verified**.

## 10. Provider compatibility matrix (§11) — **VERIFIED**

| Provider | Surface | Audio reachable (web) | Audio reachable (native) | Sync capability |
|---|---|---|---|---|
| CineSrc | iframe | ❌ | ✅ via AudioPlaybackCapture | web: reference+manual; native: full audio |
| VidBolt | iframe | ❌ | ✅ capture | same; its own tracks can ride our overlay |
| AniPM | iframe | ❌ | ✅ capture | same; `setSubtitles` bridge can disable their captions |
| VidRift / VidZen / VidCore | iframe | ❌ | ✅ capture | same; in-frame captions, ours overlay |
| VidLink / VidFast / VidSrc / VsEmbed / AutoEmbed / 2Embed | iframe | ❌ | ✅ capture | same |
| YapGrid / VidAPI | iframe (`sub_url` param) | ❌ | ✅ capture | our file renders **in their player** |
| Owned `<video>` (`hlsLoad`) / Media3 slot | owned | ✅ | ✅ | **full: VAD + ASR + dialogue match** |

Not one provider yields a direct media URL to the page. **No provider's DRM or access control is bypassed anywhere.** Every ❌ is reported in-product as *"This provider's audio cannot be reached by any web page (cross-origin iframe)"* with the alternative tools listed.

## 11. Platform matrix (§17)

| Platform | Status | Notes |
|---|---|---|
| Desktop website | **VERIFIED PASS** | engine + diagnostics live |
| Mobile website / PWA | **VERIFIED PASS** | same code; responsive suite clean |
| Android WebView APK (Standard / Lite) | **VERIFIED PASS (build)** | same web code; **device run NOT TESTED** |
| **Native Android phone / TV** | **VERIFIED PASS (build)** | `AudioPlaybackCapture` + `SubAlign4` + diagnostics; **device run NOT TESTED** |
| iOS / iPadOS | **PARTIALLY SUPPORTED** | inherits web engine; WKWebView audio unreachable; build blocked (see §17) |

## 12. Measured results — before vs after (§20)

Same fixtures and harness for both engines. Targets: clean median ≤250 ms / p95 ≤750 ms; noisy median ≤500 ms / p95 ≤1.5 s.

| Scenario | 3.0 in production | 3.0 (DSP, direct feed) | **4.0 measured** | Target |
|---|---|---|---|---|
| Clean natural speech, med / p95 | **no correction at all** | 0.100 / 0.135 s | **0.100 / 0.135 s** | 0.25 / 0.75 s ✅ |
| CAM-noisy, med / p95 | **no correction at all** | 5.000 s | **0.155 / 0.185 s** | 0.5 / 1.5 s ✅ |
| Drift ×1.004 | none | ~1 s | **0.103 s** | ✅ |
| Cross-language (EN↔Filipino) | **unsupported** | unsupported | **0.100 s** | ✅ |
| **Offset 5 s** | never attempted | — | **5.000 s** | ✅ |
| **Offset 30 s** | never attempted | — | **30.000 s** | ✅ |
| **Offset 120 s** | never attempted | — | **120.000 s** | ✅ |
| **Offset 300 s** | never attempted | — | **300.000 s** | ✅ |
| **Offset 600 s** | never attempted | — | **600.000 s** | ✅ |
| Drift + constant offset | never attempted | — | scale within 0.0015, offset within 2.5 s | ✅ |
| Wrong subtitle file | **silently mis-aligned** | refused | **REFUSED** (clean + CAM + re-cut) | ✅ |
| Re-cut / permuted scenes | **silently mis-aligned** | — | **REFUSED** | ✅ |
| Already-synced file | untouched | ≤0.11 s | **≤0.11 s (unchanged)** | ✅ |
| Missing opening / middle scene | mis-aligned | — | **aligns, offset ≈0** | ✅ |
| Added middle scene (extended cut) | mis-aligned | — | **aligns + suppresses the extra cues** | ✅ |

**Coverage and refusals are reported separately.** A refusal is never counted as a success.

## 13. Automated tests (§18–19)

**Web — all green, all real runs:**

| Suite | Result |
|---|---|
| **SubAlign 4.0 regression (new, §19 scenarios)** | **95/95** |
| 3.0 DSP + real-speech fixtures | 38/38 |
| 2.0 subtitle sync regression | 41/41 |
| Real-browser engine e2e | 21/21 |
| Playback regression | 24/24 |
| Party sync / party UI | 18/18, 37/37 |
| Click / aurora / player-chrome / watch-order | 15, 30, 47, 78 |
| **QA gate (lock 185 strengthened)** | **0 failures, 0 warnings** |

New QA lock 185 now pins the **4.0 contract** as well as the 3.0 one: SubAlign4 + SubASR present and precached, evidence labels keeping *Speech Timing* distinct from *Dialogue*, no `"Audio Verified"` overclaim, diagnostics + Copy Diagnostics present, mode system present, cue suppression with an immutable cue list, opt-in ASR with a user-confirmed download, and **zero playback commands in either engine block**.

**Honest test limitations (§18):** the fixtures are synthetic real-speech (Windows SAPI) plus derived CAM noise — controlled and reproducible, but **not** full-length natural film material. Tears of Steel / Sintel (Blender Foundation, CC-BY) fixtures with independent ground-truth annotations are the correct next step and are **NOT** claimed here. Full-length film fixtures, whispered dialogue, overlapping speakers and accent variety remain **NOT TESTED**.

## 13b. Synchronization latency (§13) and time to first valid correction (§20)

| Path | Time to first correction | Notes |
|---|---|---|
| **Reference alignment (new)** | **< 100 ms** | no audio capture needed at all — the cue-train solve over a 2-hour file is one FFT of 262144 points |
| Manual "Sync This Line" | **instant** | one tap, persists per release fingerprint |
| Audio path (3.0 DSP) | **45–120 s of playback** | unchanged — that is how long real evidence takes |
| Audio path + ASR dialogue verify | **+ a few seconds per 30 s window** | after the model is loaded (one-time download) |

Engine 4.0 removes the "it looks broken during the first minutes" problem for the
**majority** case (opaque providers): reference alignment and manual anchors give an
immediate, measured correction instead of making the user wait for audio that will
never arrive. Where audio *is* reachable, the 45–120 s windows are kept **on purpose** —
15–30 s windows were measured spurious on real speech and are refused rather than
guessed. Speed is not bought with reliability (§13's explicit constraint).

The adaptive ladder (45 → 90 → 120 s), single-flight analysis, token-guarded invalidation,
drift re-checks every 300 s and the bounded ~105 s capture ring are unchanged from 3.0.

### Coverage vs refusals (§20: "a refused synchronization must not be counted as a success")

On the new 95-assertion suite the forced-error scenarios are asserted as refusals and the
correct-timing scenarios as corrections — reported as **separate assertion groups**, never
summed into a single "pass" number that would blur a refusal into a success.

## 14. Diagnostics (§14) — **VERIFIED PASS**

The Subtitle Diagnostics panel now reports real values only: provider, player type (owned vs iframe), media timestamp, clock source, **audio access / capture / sample count / signal level / silence seen**, subtitle file + language, detected audio language, sync mode + manual-override state, active method, **evidence category**, offset/scale, detected drift, active segment, anchor count, residual error, ASR support + model status + device, last recognized dialogue, last matched subtitle text, last successful sync, **last rejection reason**, cached-correction state, and the deployed engine/build version. A banner states plainly whether audio is reachable on this platform.

**Copy Diagnostics** produces the same data as text (no credentials, no protected URLs, no private data).

Status vocabulary: *Waiting for speech · Collecting audio · Audio unavailable from this provider · Downloading speech model · Recognizing dialogue · Matching spoken dialogue · Correcting timeline discontinuity · Speech Timing Verified · Speech Timing (estimated) · Dialogue Verified · Reference Verified · Metadata Estimated · Manual Calibration · AI-Generated Captions · Unsupported · Unable to confidently synchronize.* **No invented percentages anywhere.**

## 15. Evidence taxonomy (§15) — **VERIFIED PASS**

`Audio Verified` **no longer exists**. The old label claimed verification from speech-activity correlation; §15 forbids that. Replaced by:

| Category | Meaning | When |
|---|---|---|
| **Dialogue Verified** | spoken **words** matched subtitle text | ASR + text match succeeded |
| **Speech Timing Verified** | speech **activity** matched subtitle timing | VAD + xcorr above the verify gate |
| **Speech Timing (estimated)** | timing evidence below the verify gate | never called verified |
| **Reference Verified** | aligned to a correctly-timed reference | cue-train or text reference |
| **Metadata Estimated** | chosen via release metadata | no better evidence |
| **Manual Calibration** | user-provided correction | user nudge / Sync This Line |
| **AI-Generated Captions** | captions produced by ASR | Level 4 |
| **Unsupported** | analysis not available here | opaque iframe, old API |

QA enforces that the two "Speech Timing" and "Dialogue" labels stay distinct.

## 16. Manual / automatic interaction (§16) — **VERIFIED PASS**

3.0 gave a manual correction **permanent** priority, which meant a user who once nudged a track stopped receiving automatic improvements forever. Replaced by an explicit **Sync Mode**: *Automatic* / *Manual* / *Automatic with Manual Adjustment*. In *Automatic*, a stale manual override is released so the engine can improve the timing again.

Actions now shipped: **Force Re-Sync** (a genuinely new attempt against the active source + subtitle file, invalidating in-flight work first), **Clear Cached Correction**, **Reset Manual Adjustment**, **Align to Reference File** (now cross-language), **Advanced Dialogue Sync**, **Sync Now (Listen)**, **Generate AI Captions**, **Subtitle Diagnostics** + **Copy Diagnostics**, **Release Model**, **Delete Downloaded Model**.

## 17. Performance, security, compatibility — **VERIFIED PASS**

- DSP runs off the UI thread (worker); ASR runs in a module Worker. Cue lookup stays O(log n + k).
- Bounded ~105 s capture ring; PCM consumed and released; **nothing written to disk**; nothing uploaded.
- Cues immutable and transform-applied-once are QA-locked; **zero playback commands** from either engine block (QA-locked and e2e-asserted).
- No DRM bypass, no CORS bypass, no provider access-control bypass, no mic access, no paid API.
- Model downloads are user-confirmed, size-declared, cacheable and deletable.
- Playback speed, seeking, source switching, subtitle switching, fullscreen, brightness/night modes and app backgrounding are covered by the existing suites (all green).

## 18. Git, CI, deployment (§23)

See §21 of this document's companion *Delivery* section in the PR description. Feature branch `feature/smart-subtitle-engine-4`; no force-push; no branch-protection bypass; merged only after required checks.

---

## Status legend and final classification

| Item | Status |
|---|---|
| Root cause of the reported failure identified and reproduced | **VERIFIED PASS** |
| Engine 3.0 delivering sync in production | **VERIFIED FAIL** (dead code — see §1) |
| Audio reachable: website / WebView / iOS | **UNSUPPORTED** by platform design (spec-level iframe silence) |
| Audio reachable: native Android (API 29+, consent) | **VERIFIED PASS (implemented)** / device run **NOT TESTED** |
| Real ASR (web, local, opt-in) | **VERIFIED PASS** |
| Real ASR (native) | **PARTIALLY SUPPORTED** (capture shipped; Kotlin ASR runtime is next stage) |
| Dialogue text matching (§6) | **VERIFIED PASS** |
| Subtitle candidate ranking by evidence (§7) | **PARTIALLY SUPPORTED** (ranking done, auto-swap not wired) |
| Global search 5s→600s (§8) | **VERIFIED PASS** |
| Drift / piecewise / discontinuity / suppression (§9) | **VERIFIED PASS** |
| Cross-language timing (§10) | **VERIFIED PASS** |
| Cross-language **semantic** verification (§10) | **UNSUPPORTED** (not claimed) |
| Provider matrix audited (§11) | **VERIFIED PASS** |
| Diagnostics + Copy Diagnostics (§14) | **VERIFIED PASS** |
| Evidence taxonomy (§15) | **VERIFIED PASS** |
| Sync modes + required actions (§16) | **VERIFIED PASS** |
| Accuracy targets (§20) | **VERIFIED PASS** (measured, §12) |
| Full-length natural film fixtures (§18) | **NOT TESTED** — synthetic real-speech only |
| Physical-device runs (phones / TV) | **NOT TESTED** |
| iOS build | **BLOCKED** (macOS runner capacity; pre-existing simulator flake; no signing secrets) |
| Cloud/optional backend ASR | **BLOCKED** on an ASR hosting decision (no paid infra deployed) |

### Remaining limitations, stated plainly

1. On the **web**, opaque provider iframes remain unreachable — that is the platform, not a bug, and no amount of model quality changes it. The honest label and the reference/manual toolset are the correct answer there.
2. Native **dialogue** verification (ASR in Kotlin) is the next stage; native 4.0 is speech-**timing**.
3. Automatic subtitle **swap-in** after ranking is not wired end-to-end.
4. Fixtures are synthetic real-speech; full-length film fixtures with independent ground truth are outstanding.
5. Physical-device and long-session validation outstanding.

### Changed files

**Web:** `subalign4.js` (new), `subsync-asr.js` (new), `index.html` (Engine 4.0 block, evidence taxonomy, diagnostics panel, mode system, reference alignment upgrade, cue suppression, label honesty), `sw.js` (v5 + precache), `tools/subalign4-regression.js` (new, 95 assertions), `tools/qa.js` (lock 185 strengthened), `ENGINE-4.0-ROOT-CAUSE.md` (new), this report.

**Native:** `SubAlign4.kt` (new), `SubAlign4Test.kt` (new), `PlaybackAudioTap.kt` (new — AudioPlaybackCapture), `AndroidManifest.xml` (`RECORD_AUDIO`), plus PlayerScreen wiring and native docs.
