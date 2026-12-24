# SUBTITLE & AUDIO COMPATIBILITY MATRIX

Date: 2026-12-25 · Build 267 (Engine 3.0) · Legend: PASS (executed evidence) · PARTIAL (documented limits) · UNSUPPORTED (no authorized interface exists) · NOT TESTED (no environment; checklist).

## Engine 3.0 audio-aware synchronization (NEW)

| Capability | Owned video / HLS shell | Custom SRT/VTT/ASS on owned shell | Provider iframes (CineSrc/AniPM/VidBolt/VidRift/VidZen/VidCore) |
|---|---|---|---|
| Real speech detection (VAD) | PASS (e2e + fixtures: recall 0.85+ clean, 0.675 CAM, FP 0.000) | rides host | UNSUPPORTED (cross-origin audio — browser boundary, said so honestly) |
| Noisy-audio enhancement (spectral subtraction, analysis-only) | PASS (CAM fixture: 0.155s median) | rides host | — |
| FFT cross-correlation alignment (±120s) | PASS (0.100s median clean, 0.155s CAM) | rides host | — |
| Drift fit from two windows (frame-rate-safe) | PASS (×1.004 fixture: 0.103s) | rides host | — |
| Cross-language timing (EN speech ↔ Filipino subs) | PASS (0.100s — no text compared) | rides host | — |
| Wrong-file refusal (no false alignment) | PASS (clean + CAM both refused) | rides host | n/a |
| Sync Now (Listen) button | PASS | PASS | honest "Audio unavailable from this provider" |
| Confidence states (Audio Verified / Speech Timing Estimated / Refused) | PASS | PASS | PASS (honest refusal) |
| Audio-sync memory (method + engine stamped, engine-version guarded) | PASS | PASS | n/a |
| Offline (PWA) worker | PASS (sw.js precache v4) | PASS | n/a |

## Authorized integrations (2.0 timing layer — all preserved)

| Capability | CineSrc | AniPM (anime) | VidBolt (K-drama) | Owned video / HLS shell | Custom file (SRT/VTT/ASS) |
|---|---|---|---|---|---|
| Playback clock: actual position | PARTIAL (provider-reported) | PARTIAL (megacloud events) | PARTIAL (protocol events) | PASS (media element) | n/a (rides host) |
| Playback clock: estimated | PASS (estimator v5) | PASS (estimator v5) | PASS (estimator v5) | PASS (direct) | — |
| Duration reporting | PARTIAL | PARTIAL | PARTIAL | PASS | — |
| Explicit play/pause | PASS | PASS | PASS | PASS | — |
| Seeking | PASS | PASS | PASS | PASS | — |
| Rate info | PASS | PASS | UNSUPPORTED (hidden) | PASS | — |
| Buffering events | PARTIAL | PARTIAL | PARTIAL | PASS | — |
| Subtitle-track metadata | PARTIAL | PASS (languagechange) | PARTIAL (panel labels) | PASS | PASS |
| Audio-track metadata | PARTIAL | PASS (tracks) | PARTIAL (panel labels) | PASS | — |
| Subtitle switching | PASS | PASS | PASS | PASS | PASS |
| Audio switching | PARTIAL | PASS | PARTIAL | PASS | — |
| Auto timing correction (offset) | PASS | PASS | PASS | PASS | PASS |
| Drift correction (2-anchor) | PASS | PASS | PASS | PASS | PASS |
| Segmented correction (cuts) | PASS | PASS (openings/endings) | PASS (recaps/versions) | PASS | PASS |
| Reference alignment | PASS | PASS (same-language) | PASS (same-language) | PASS | PASS |
| Dialogue verification (3.0 audio engine) | UNSUPPORTED (iframe) | UNSUPPORTED (iframe) | UNSUPPORTED (iframe) | **PASS (3.0: in-engine VAD+xcorr, no external service, no upload)** | PASS |
| Manual calibration + undo | PASS | PASS | PASS | PASS | PASS |
| Sync memory (per release + per file) | PASS | PASS (per episode) | PASS (per version) | PASS | PASS |
| Fullscreen stability | PASS | PASS | PASS | PASS | — |
| Watch Party compatibility | PASS | PASS | PASS | PASS | PASS (local-only; the 3.0 engine issues zero playback/party commands — e2e + QA lock 185) |

Notes (honest):
- Cross-language TEXT alignment stays deliberately unsupported — the 3.0 engine aligns TIMING only (speech activity vs cue activity), which is why translated subtitles now sync without any text comparison.
- Providers' *internal* subtitle timing (their own burned/loaded tracks) is theirs — we never claim to repair it.
- STT/dialogue transcription (Stage C of the 3.0 brief) requires an ASR that cannot ship in a static-site build without large model downloads or a backend; the consent-gated user-configured endpoint path remains for those who want it. AI caption generation is documented BLOCKED on that decision.

## Platforms

| Platform | Sync engine | Settings UI | Status |
|---|---|---|---|
| Desktop (Chromium) | 2.0 layer + 3.0 audio engine | full | PASS (executed: DSP suite 38/38, e2e through real playback, QA 0) |
| Mobile / tablet (emulated) | same | full | PASS-E (engine identical; physical run NOT TESTED) |
| Android TV / Google TV | same | TV-scaled | PASS-E / hardware NOT TESTED |
| PWA | same + worker precached | full | PASS-E |
| Standard / Lite APK (WebView) | same (inherits index.html) | full | BUILD (runtime NOT TESTED on devices) |
| iOS / iPadOS (WKWebView app) | same (inherits index.html; ScriptProcessor tap chosen over AudioWorklet for WebKit compatibility) | full | BUILD via ios.yml on push; physical-device run NOT TESTED (no local macOS) |


