# SUBTITLE & AUDIO COMPATIBILITY MATRIX

Date: 2026-12-05 · Build 255 · Legend: PASS (executed evidence) · PARTIAL (documented limits) · UNSUPPORTED (no authorized interface exists) · NOT TESTED (no environment; checklist).

## Authorized integrations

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
| Dialogue verification (audio) | UNSUPPORTED | UNSUPPORTED | UNSUPPORTED | PARTIAL (consent-gated service) | — |
| Manual calibration + undo | PASS | PASS | PASS | PASS | PASS |
| Sync memory (per release) | PASS | PASS (per episode) | PASS (per version) | PASS | PASS |
| Fullscreen stability | PASS | PASS | PASS | PASS | — |
| Watch Party compatibility | PASS | PASS | PASS | PASS | PASS (local-only) |

Notes (honest):
- **Cross-language alignment** (JP/KR audio ↔ EN/Filipino subs) is deliberately UNSUPPORTED as text matching — translations are not transcripts. Use anchors, a same-language reference, or verified timing memory.
- **Dialogue verification** requires a user-configured, consent-based speech service; nothing is recorded or uploaded by default (privacy posture verified in code).
- Providers' *internal* subtitle timing (their own burned/loaded tracks) is theirs — we never claim to repair it.

## Platforms

| Platform | Sync engine | Settings UI | Status |
|---|---|---|---|
| Desktop (Chromium) | same | full (captured) | PASS (executed) |
| Mobile / tablet (emulated) | same | full (captured) | PASS-E |
| Android TV / Google TV | same | TV-scaled (captured; fix landed this release — settings controls now scale at 10-foot) | PASS-E / hardware NOT TESTED |
| PWA | same | full | PASS-E |
| Standard / Lite APK | same (WebView) | full | BUILD (runtime NOT TESTED) |
| Native Android | caption clock parity (estimator v4→ mirror of v5 pending native release) | native panels | BUILD; native mirror of clock v5 listed as follow-up |

## Screenshots (real captures, `test-artifacts/screenshots/`)

`15-settings-sync-desktop.png` (1920×1080), `16-settings-sync-mobile.png` (390×844), `17-settings-sync-tv-1080p.png` (1920×1080, tv-mode scaling) — the redesigned Audio / Subtitles / Synchronization / Appearance sections incl. the diagnostics disclosure.

`18-captions-desktop-minimized.png` / `19-captions-desktop-bar-up.png` (1920×1080), `20-captions-mobile-minimized.png` / `21-captions-mobile-bar-up.png` (390×844) — caption placement evidence (build 256): captions settled at the bottom with the bar minimized, lifted clear above the control bar when it shows, on both desktop and mobile (captured with a deterministic cue fixture via `tools/player-shots.js`, whose `--verify` mode reports the live geometry textually).

`22-fullscreen-portrait-sideways.png` (390×844) / `23-fullscreen-portrait-landscape-view.png` (844×390) — always-landscape fullscreen evidence (build 257, emulated touch device): a portrait-held phone in fullscreen gets the sideways landscape player + "Turn your phone" hint (iOS/iPadOS browsers can never be rotation-locked from a page — the player turns itself), and turning the phone shows the full upright landscape player instantly. Android/WebView keep the real `screen.orientation.lock('landscape')` + the APK `sb:landscape` title marker.
