# Smart Subtitle Engine 4.0 — Native Android app (0.276)

**Track:** `cinesrc-native` → base `native`
**Companion:** `ENGINE-4.0-REPORT.md` (web) and `ENGINE-4.0-ROOT-CAUSE.md` (the production failure)

---

## 0. Why the native app is the most important track

The user's instruction was explicit: *do this to the native app too, not just the
Standard/Lite apps*. That turns out to matter far more than a port usually does.

On the **web**, a cross-origin provider iframe delivers **digital silence** to any
page's audio tap, by specification. No amount of model quality fixes that. On
**Android**, there *is* a lawful way through: `AudioPlaybackCapture` (API 29+) records
what the device is **playing** — including audio coming out of a WebView — after the
user grants the platform's MediaProjection consent dialog.

**So the native app is the one place where provider embed audio genuinely becomes
analysable**, and therefore the one place where Engine 4.0 can reach *Dialogue
Verified* against real provider content. Everything else on this track follows from
taking that seriously.

## 1. Root cause on this track — **VERIFIED FAIL (3.0) / VERIFIED PASS (diagnosed)**

The native app had the **identical** defect to the web:

- `SubSync3Tap` (the audio tap) is instantiated **only** behind `AppEnv.hlsTest`, a
  hidden flag set by `adb --es hlstest …`.
- The only Media3 media item is `HLS_TEST_URL` — Apple's public HLS test stream.
- `defaultMirror(...)` only ever returns provider IDs, never `"hls"`.
- Every real provider (CineSrc / VidBolt / AniPM / VidZen / VidRift / vidsrc\*)
  plays through a **WebView** (`loadMirror` → `loadUrl` / `loadDataWithBaseURL`).

Consequence: `subSync3Tick()` returned immediately for every real playback session,
and the 11/11 native tests exercised the **DSP**, not the integration.

## 2. What shipped

### 2.1 `PlaybackAudioTap.kt` (new) — the unlock
A consent-gated `AudioPlaybackCapture` listener that feeds the existing
`SubSync3.analyzeWindow` DSP.

- **Requires explicit user consent** through the platform MediaProjection dialog — the
  same consent surface the app already uses for Capture MEMC. A declined dialog leaves
  the feature **off** and says so plainly. Nothing is ever captured silently.
- **DRM honesty:** Widevine-protected playback is excluded by the platform and delivers
  digital silence. That is **measured** (`lastPeak`, `silenceSec`) and reported as a
  limitation — never labelled verification, and no "stronger model" is claimed to fix it.
- **API < 29 → unsupported**, stated with the API level.
- **Nothing recorded, stored or uploaded.** PCM is consumed and released; the ring is
  bounded (~105 s). This is a *listener* — playback audio is never altered.
- Media-time stamping reuses the `SubSync3Tap` convention: position mirror authoritative,
  dead-reckoned at the claimed rate, re-anchored on a seek, discontinuities rejected
  rather than guessed across.

### 2.2 `SubAlign4.kt` (new) — the audio-free half
A faithful Kotlin port of the web `subalign4.js`, pure JVM (stdlib only):

- cue-train correlation (cross-language by construction), `globalOffsetCandidates`
  gap-fingerprint voting (any offset magnitude), `solveLinear` drift fitting with
  robust refit, `piecewise` / `discontinuities` / `unmatchedRanges` / `suppressMap`,
  `fitAnchors` (never accepts a wild scale), the full §6 text-matching stack
  (NFKC, contractions, bounded Levenshtein, phonetic tie-breaker only, fuzzy phrase,
  monotonic DP), `releaseAffinity`, `rankCandidates`, and the §15 `EVIDENCE` taxonomy.

The three real bugs found while proving out the JS version are **not** present here —
the port was written against the corrected math (conj(A)\*B product, time-domain
energies before the FFT, asymmetric index-lag range with the `dt0` term restored).

### 2.3 PlayerScreen wiring
- `subSync3Tick()` now accepts **whichever** surface can hear the audio: the Media3
  passthrough tap on the direct slot **or** `PlaybackAudioTap` on a provider WebView.
  This single change is what makes the engine run during real playback.
- Position mirror maintained from the WebView postMessage progress when no ExoPlayer is
  present, so dead-reckoning and seek re-anchoring still work.
- **Sync Now (Listen)** works against either source.
- **Audio Sync (listen)** — new consent-gated control, with an honest state
  (`Audio Sync: Listening` / declined / unsupported) and a clean stop.
- **§14 Subtitle Diagnostics** panel: provider, player type, media time, **audio
  access / capture / captured seconds / signal level / silence seen**, subtitle file +
  cue count, sync mode, engine state, **evidence category**, applied offset/scale,
  anchor count, last successful sync, **last rejection reason**, engine build — plus a
  banner stating plainly whether audio is reachable here.
- **Copy Diagnostics** — one tap, excludes credentials and protected URLs.

### 2.4 Evidence taxonomy (§15)
`pm.subEvidence` is stamped by `SubSync3Apply` as **Speech Timing Verified** or
**Speech Timing (estimated)** — never *Dialogue Verified*, because VAD + correlation is
timing evidence. Native reaches *Dialogue Verified* only once recognized words are
matched against cue text (see §5).

## 3. Tests — all real runs on the CI toolchain

| Suite | Result |
|---|---|
| **`SubAlign4Test` (new)** | **14/14** |
| `SubSync3Test` (3.0 DSP + real speech) | 11/11 |
| `CaptionClockTest` | 13/13 |
| `SubsTest` | 11/11 |
| `PerfTurboTest` | 9/9 |
| `ApiHttpTest` / `PicturePassTest` / `StabilityGuardTest` | 4 / 4 / 3 |
| **Full JVM battery** | **69 tests, 0 failures, 0 errors, 0 skipped** |
| **Native QA gate** | **0 failures, 0 warnings** (new 4.0 lock added) |
| `assembleRelease` | green (Gradle 8.9 + JDK 17) |

`SubAlign4Test` runs the **same fixtures and the same LCG** as the web
`tools/subalign4-regression.js`, so the two implementations are cross-checked against
identical numbers (offsets exact at 5/30/120/300/600 s, drift scales 1.004 and 1.001
recovered, wrong-file refusal `low-agreement`, re-cut refusal `residual-too-large`,
dialogue matched=17 recovering a −25 s offset).

**New QA lock (native 4.0 contract)** pins, and is stronger than the 3.0 lock:
`SubAlign4` core + evidence taxonomy present; `AudioPlaybackCapture` really configured
(`AudioPlaybackCaptureConfiguration`, `AudioRecord.Builder`) with **measured** silence
accounting and **no** recording API anywhere; `RECORD_AUDIO` +
`FOREGROUND_SERVICE_MEDIA_PROJECTION` declared; both capture sources wired; consent
refusal leaves the feature off and says the manual tools stay in charge; §14
diagnostics with Copy present; and **zero playback commands** in the engine block.

## 4. Compatibility

| Surface | Audio | Status |
|---|---|---|
| Provider WebView, **Android 10+**, user consents | **reachable** | **VERIFIED PASS (implemented)** / device run **NOT TESTED** |
| Provider WebView, user declines | unreachable | **UNSUPPORTED** — honest, manual tools in charge |
| Provider WebView, Android < 10 | n/a | **UNSUPPORTED** — said plainly with the API level |
| DRM/Widevine-protected playback | silence | **UNSUPPORTED** — measured and reported, not faked |
| Native Media3 direct slot (`hlstest`) | reachable | **VERIFIED PASS** |
| Native ASR (Kotlin runtime) | — | **NOT SHIPPED** — see §5 |

## 5. Honest limitations (stated plainly)

1. **Native dialogue verification is not shipped.** The capture path delivers real PCM
   to the DSP, so native 4.0 is **speech-TIMING** evidence. Matching recognized *words*
   against cue text on-device needs a Kotlin ASR runtime (Sherpa-ONNX or whisper.cpp
   via JNI — both researched and both viable) and is the **next stage**. It is NOT
   silently omitted: it is absent and labelled absent.
2. **Physical-device runs are NOT TESTED.** `AudioPlaybackCapture` consent behaviour,
   real WebView audio, DRM silence detection and long-session stability all need a real
   device or TV. Only JVM tests and local builds were run here.
3. `AudioPlaybackCapture` cannot capture another app's audio across all OEM builds and
   cannot capture protected content. Some providers will therefore still report silence.
4. Candidate auto-swap after `rankCandidates` is not wired end-to-end.

## 6. Changed files

- `playback/SubAlign4.kt` (new) — audio-free alignment core
- `playback/PlaybackAudioTap.kt` (new) — AudioPlaybackCapture listener
- `playback/SubAlign4Test.kt` (new) + 14 tests
- `ui/PlayerScreen.kt` — both capture sources, consent launcher, §14 diagnostics +
  Copy Diagnostics, §15 evidence stamping
- `AndroidManifest.xml` — `RECORD_AUDIO`
- `app/build.gradle.kts` — versionName **0.276**
- `tools/qa.js` — new native 4.0 contract lock
