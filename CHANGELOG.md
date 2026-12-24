# Changelog

## Smart Subtitle Engine 4.0 - dialogue recognition + production sync fix - web 268

### Fixed (the reason this release exists)
- **Engine 3.0 never ran during real playback.** Its audio gate only accepted
  the dormant HLS shell's `<video id="hlsVideo">`, and `window._hlsSource` is
  never assigned by anything - while every one of the 14 providers loads a
  cross-origin iframe. So `subSync3Available()` was always false, the engine
  logged "Audio unavailable from this provider", and nothing was ever
  analyzed. The 38/38 + 21/21 benchmarks passed because they fed the DSP
  directly and never exercised the production capture path. Diagnosed and
  recorded in `ENGINE-4.0-ROOT-CAUSE.md` before any code changed.

### Added
- **Audio-free alignment that actually works on providers** (`subalign4.js`,
  new): cue-train correlation against a correctly-timed reference - aligns by
  WHEN dialogue happens, so it works across languages with no translation.
  Global offset search (5s to 600s+ measured exact) via gap-fingerprint
  voting, drift fitting (`solveLinear`: local locks + robust line fit),
  piecewise mapping, discontinuity detection, and missing-scene cue
  suppression at lookup time (cues stay immutable).
- **Real speech recognition** (`subsync-asr.js`, new): optional, opt-in, local
  Transformers.js + quantised Whisper. Model size shown before download,
  progress, storage estimate, Release + Delete controls. WebGPU where
  available, WASM otherwise. Nothing is downloaded for ordinary playback, and
  audio never leaves the device. Level 4 can generate **AI-Generated Captions**
  from recognized words (words without timestamps are dropped, never guessed).
- **Subtitle Diagnostics panel + Copy Diagnostics**: real values only -
  player type, audio access/capture/samples/level, evidence category, offset,
  scale, drift, anchors, residual, ASR state, last recognized dialogue, last
  match, last rejection reason, cache and manual-override state.
- **Sync Mode** (Automatic / Manual / Automatic with Manual Adjustment) and
  Force Re-Sync, Clear Cached Correction, Reset Manual Adjustment. Manual no
  longer permanently blocks automatic improvements.
- `tools/subalign4-regression.js`: 95-assertion suite covering the required
  regression scenarios (offsets 5/30/120/300/600s, drift, wrong file, re-cut,
  missing/added scenes, cross-language, yes-no refusal, chronological
  contradiction, hostile inputs).

### Changed
- **Evidence taxonomy**: `Audio Verified` is gone - it claimed verification
  from speech-activity correlation. Replaced by Dialogue Verified / Speech
  Timing Verified / Speech Timing (estimated) / Reference Verified / Metadata
  Estimated / Manual Calibration / AI-Generated Captions / Unsupported.
  Speech-TIMING evidence is never labelled dialogue verification.
- Reference alignment upgraded from same-language text matching to
  cross-language cue-train alignment (2.0 text matching kept as fallback).
- Service worker cache `streambox-v4` -> `streambox-v5`, precaching the two
  new modules so stale clients cannot serve the old engine.

## Smart Subtitle & Dialogue Synchronization Engine 3.0 — web 267

### Added
- **Audio-aware subtitle synchronization** (`subsync-worker.js`, new):
  real speech detection + FFT cross-correlation alignment against subtitle
  cue timing, entirely on-device (no model downloads, no network, no
  microphone). Wherever the media's audio is lawfully reachable (the owned
  video shell), subtitles now self-correct to when actors actually speak:
  constant offsets (measured median error 0.100s on real-speech fixtures,
  0.155s on a CAM-style noisy derivative), two-window drift fits, and
  language-independent timing for translated subtitles (EN speech +
  Filipino cues verified at 0.100s — no text is compared).
- **Noisy-audio mode, automatic**: an analysis-only enhanced variant
  (high-pass/low-pass + min-statistics spectral subtraction) runs in
  parallel with the raw audio and the stronger evidence wins. The audio the
  user hears is never altered.
- **Honest confidence states**: Audio Verified / Speech Timing Estimated /
  Analyzing Audio / refused ("Unable to confidently synchronize") / "Audio
  unavailable from this provider" on embed iframes (cross-origin audio is a
  browser boundary — never claimed as audio-verified there).
- **Sync Now (Listen)** button in Settings → Synchronization; live
  diagnostics (confidence, variant, window count, SNR, engine state).
- **Adaptive analysis windows 45→90→120s** measured on real speech (15–30s
  windows lock spuriously — benchmarked, refused rather than guessed).
- **Engine-versioned audio sync memory**: corrections record how they were
  earned (`method: audio-vad-xcorr`, `engine: 3`) and never restore across
  a different subtitle file, release, or engine version.
- Web-worker DSP precached for offline PWA use (`sw.js` CACHE v4).

### Fixed
- **Subtitle switch inherited the previous file's timing** (2.0 bug): a
  different subtitle file now starts unverified instead of reusing the
  old file's correction; sync memory restore is fileId-guarded.
- Settings diagnostics show real engine values only (no invented numbers).

### Tests
- New `tools/subsync-fixtures.js` (real SAPI speech + FFmpeg CAM/quiet
  derivatives, deterministic), `tools/subsync-audio-regression.js` (38
  assertions), `tools/subsync-audio-e2e.js` (real browser end-to-end),
  QA lock 185 (engine contract: honest strings, manual-override
  precedence, immutable cues, zero playback commands).

## 0.276/0.277 audit fixes — web 267

### Fixed
- Mobile: bottom-nav reservation so footer links never render under it;
  16px inputs on touch devices (iOS zoom); hover transforms neutralized on
  touch; `#syncChip.hidden` specificity fix (rendered for solo viewers).
- Auto-subs race: per-open reset of `_anipmAutoDone`/`_subsChainTried`
  (stale flags blocked AniPM episode 2+ auto-load and pre-armed the
  K-drama fallback); candidate spend now ranked by parsed plausibility
  (a wrong-cut file loses inside the same quota); AniPM track-fail
  fallback only enables their in-frame captions when nothing of ours
  loaded.

## Catalogue cleanup - web 266

### Removed
- Retired the AI Cinema and Short Dramas website sections, including their
  navigation, provider search, saved-content surfaces, and standalone player.

## AI Cinema + Short Dramas - web 264

### Added
- **AI Cinema + Short Dramas sections** with their own nav entries (desktop
  strip, mobile category strip, More sheet) and category **tab strips** over
  lazy, provider-backed rows and a merged browse grid.
- **Modular provider architecture** (`backend/src/extra.js` + the inline
  `x*` UI module): Internet Archive (native MP4/WebM/HLS playback, keyless),
  Hollywood.AI (keyless discovery + external hand-off), YouTube Data API v3
  (optional `YOUTUBE_API_KEY`, discovery only). One normalized content model,
  capability flags, cross-provider dedupe, per-provider circuit breakers.
- **Native ad-free player**: MP4/WebM/HLS in our own `<video>` (lazy hls.js
  only for real .m3u8), vertical 9:16 mode with swipe navigation, episode
  drawer, auto-next, resume, PiP, speed, quality, subtitle tracks, buffering
  + error recovery. Zero iframes in the player - no remote player pages, no
  sandboxed embeds, no ads.
- **Watch Party for the new content**: provider content ids ride the existing
  room protocol (`party-server/protocol.js` + `backend/src/party.js`
  extended), the native player registers as a full-capability sync adapter,
  and party creation is gated to sources that can actually sync.
- Global search merge (Movies / TV / AI Cinema / Short Dramas) with chips for
  kind, "plays here", provider, genre, language and year; Continue Watching,
  My List, history and resume points share the existing stores.

### Changed
- Desktop nav strip fits 1280px again (responsive labels for the two new
  tabs); `tailwind.css` regenerated from current content.
- Archive source ordering prefers faststart derived encodes (instant
  metadata) with originals kept as quality options; municipal/educational
  noise filtered from keyword results (same honesty rule as the YouTube gate).

## Aurora discovery toolbar - web 262 / wrapper 3.27 (60)

### Changed
- **Studio & Franchise tiles**: the oversized pill row is now compact refined
  tiles (logo disc + name, swipeable shelf, teal ring when active).
- **Genre / year / kind chips**: compact quiet squares (34px) instead of
  oversized pills; TV keeps large remote-friendly sizes.
- **Collapsible filter groups**: Studios / Genre / Year collapse with a
  chevron and remember their state per device.

## StreamBox Aurora - web 261 / wrapper 3.26 (59)

### Added
- **Aurora design system**: shared cinematic tokens (palette, radii, motion
  scales, safe-area variables) used across all new surfaces.
- **New mobile home (designed independently, not shrunken desktop)**: compact
  header, swipeable category strip with active underline + per-category browse
  memory (filters/scroll restored), ONE immersive featured carousel (artwork-
  integrated title + actions, snap scrolling, dots, shared-timer auto-rotation
  with pause-on-interaction, reduced-motion aware, 280-400px), and a 5-
  destination bottom nav (Home/Discover/Search/My List/More) with safe-area
  padding and an opaque no-blur fallback.
- **Compact landscape Continue Watching cards**: 16:9 art, thin progress,
  remaining time, explicit resume action, overflow menu (Continue/Details/
  Restart/Continue franchise/Remove) with Undo.
- **Mobile filter sheet**: one "Filters (n)" action opening the filter panel
  as a bottom sheet; compact studio tiles replace the oversized pills.
- **Full-screen phone detail page** (100dvh + safe-area) on top of the tabbed
  modal from the previous release.

### Fixed
- Bottom-nav items not equalizing at phone widths (all 5 now fit - measured +
  regression-pinned).
- QA: Continue Watching lock re-anchored (tap opens details; playback only
  via the explicit resume control; overflow menu + undo required).

## Premium UI Redesign + Anime Franchise Expansion - web 259 / wrapper 3.24 (57)

### Added
- **Redesigned detail modal**: cinematic hero (backdrop/poster/badge row with
  year range, format, rating, status, season+episode counts), expandable
  synopsis, Trailer button (only when a real trailer exists), and tab
  navigation (Overview / Episodes / Franchise / Watch Order / More Like This)
  that renders only tabs with real content.
- **Compact season selector**: stepper + scrollable All-seasons panel, episode
  search, jump-to-number, watched/Resume/Up Next/Coming Soon badges, progress
  bars, air dates and 24-per-page pagination (Naruto Shippuden's 500 episodes
  never dump into the DOM). No native dropdowns (TV-remote safe).
- **Anime franchise collections** (AniList relation graph mapped strictly to
  TMDB): format badges (TV/MOVIE/OVA/ONA/SPECIAL), relationship labels, filter
  chips, and honest "No supported playback" for unmatched entries.
- **Anime watch-order modes** (Recommended / Chronological / Release / Main
  Story Only) with per-entry watched toggles; unverified chronology renders
  locked with the reason - never invented.
- **AniList metadata layer**: one lazy cached request per franchise view,
  dedup, 429 retry, graceful failure with TMDB fallback; CHARACTER/OTHER/
  book relations never join a franchise (verified traps test-pinned).
- **Premium nav search field** (expanding glass field), skeleton loading and a
  real no-results state in the search overlay.

### Fixed
- Oshi no Ko could appear inside the Kaguya-sama franchise (AniList links
  same-author works via OTHER) - related works are never franchise.
- Nav search overflow at exactly 1280px wide.

## Provider Compatibility Update - web 243 / wrapper 2.60 (41)

### Added
- **Universal Playback Adapter** (PB): picks the most capable authorized
  playback architecture per source (owned+MEMC > consented capture >
  provider enhancement > hardware enhancement > iframe+StabilityGuard) with
  a live per-source status that can never overstate MEMC (QA-locked):
  "Genuine MEMC active" / "adaptive frame pacing" / "Interpolation
  unavailable - provider embed (frames not accessible)".
- **Experimental capture MEMC** (default OFF): explicit user consent via
  the browser share-screen prompt feeds captured frames through the real
  WebGL2 MEMC engine, with live measured latency and auto-disable above
  250ms to protect A/V sync. Protected content captures black; never
  bypassed. Subordinate to StabilityGuard like all generated frames.
- **Owned-shell track pills**: embedded text/audio tracks surface in the A/V
  section and wire to the existing subtitle system.

### Changed
- MEMC engine: tiered motion-search radius (low-end halves the search),
  early-exit block matching, generalized frame ingest (uploadFrom) - one
  shared engine, no duplicates (QA-locked).
- Honest provider matrix documented in FLUIDMOTION-PROVIDER-COMPATIBILITY-
  REPORT.md: genuine MEMC inside provider iframes is blocked by browser
  security (frames unreadable to any engine without bypassing it) - the
  best authorized alternative is implemented per provider.

### Measured (honest)
- Engine sustained interpolation on software GL (SwiftShader, worst case):
  ~1.1 generated fps at 360p over a 30s driver window. Hardware GL on real
  devices is dramatically faster; device benchmarks pending physical
  testing. No 60fps claim is made.

## StabilityGuard Update - web 242 / wrapper 2.50 (40) / native 0.120

## StabilityGuard Update - web 242 / wrapper 2.50 (40) / native 0.120

### Added
- **StreamBox StabilityGuard** (P0 playback stability, all platforms):
  repair-first L0-L4 recovery ladder that kills the production "audio dies +
  subtitles freeze after a stutter" failure class. L0 prevention (early
  degradation demotes optional work), L1 sync repair (truth-query through
  the documented command API, stuck-flag clearing, subtitle re-anchoring -
  no reload), L2 audio continuity (documented unmute nudge that never
  overrides user mute), L3 controlled pause/play kick, L4 budgeted
  reload-keep-position (15 min cooldown, max 3/hour).
- StabilityGuard settings (Auto stability / Audio continuity / Subtitle
  resync) - all wired to real subsystems, all default ON.
- StabilityGuard diagnostics in FluidMotion Stats: health, level, JS loop
  latency, position cadence, subtitle clock state, repair/nudge/kick/
  restart counters, last action. Real measurements only.
- False-trigger suppression: user pause, user mute, in-flight seeks and
  episode transitions never trigger recovery actions (verified by test).

### Changed
- FluidMotion yields to stability: generated frames are sacrificed first
  whenever StabilityGuard level >= 2 (QA-locked priority override).
- Caption clock repair: stuck `paused`/`seeking` flags (the confirmed
  freeze mechanism) are detected and repaired against provider truth.

### Honest limits
- Provider iframe decoders are not directly controllable; we prevent,
  detect, nudge and budget - we do not claim to fix provider-internal
  decoders. Physical Android TV sessions (60-120 min) remain required to
  certify device-level audio recovery.

## FluidMotion Update - web 241 / wrapper 2.40 (39) / native 0.110

## FluidMotion Update - web 241 / wrapper 2.40 (39) / native 0.110

### Added
- **StreamBox FluidMotion Engine** (web app, PWA, Standard + Lite WebView APKs):
  adaptive playback optimization with real capability detection, four auto
  performance tiers (A-D) driven by live stall signals with cooldown +
  hysteresis, and a fully wired motion-enhancement settings section
  (Auto / Smooth 60 / Balanced / Low-End TV Boost / Cinematic / Off,
  adaptive quality opt-in, FluidMotion Stats toggle). Persisted per user.
- **Genuine motion-compensated frame interpolation** for owned streams
  (window._hlsSource / hlsLoad, CORS-consented): WebGL2 block-matching
  motion estimation, motion-compensated warp synthesis with scene-change +
  confidence gating and occlusion-safe fallback, presented at true
  in-between timestamps. Audio, duration and subtitle timing unchanged.
- **FluidMotion Stats** overlay: real measurements only (source frames via
  requestVideoFrameCallback, interpolated/fallback counters, scene cuts,
  dropped frames via getVideoPlaybackQuality, WebGL backend, tier) - with
  "frames not accessible" honesty for provider embeds and estimates
  labelled as estimates.
- **Playback-active performance mode**: decorative animation, hero motion
  and blur work pause while video plays (real CPU/GPU relief on low-RAM TV
  sticks); tier C/D flattens blur entirely.
- **Adaptive quality** (opt-in, default off): repeated stalls step quality
  down only when the pill is on Auto - manual quality is never overridden.
- **Owned-stream loader** (`hlsLoad`) with graceful CORS fallback to plain
  playback.
- **Native track (native branch, 0.110)**: FluidMotion frame-rate matching
  via Surface.setFrameRate on the owned Media3 surface (true judder
  elimination for 23.976/24/25/29.97 content on capable displays),
  Media3 dropped-frame watchdog with the same tier logic, Motion mode row
  in the A/V panel, honest frames-not-accessible labeling for embeds.

### Changed
- Motion Judder and FluidMotion coexist: the existing per-source judder
  control stays authoritative for provider playback; FluidMotion governs
  engine posture, pacing and owned-stream interpolation.
- QA gate extended with 4 FluidMotion locks (settings wiring, honesty,
  genuine MEMC, performance posture) - all ~164 checks green.

### Fixed
- (from 240 line) tap-to-minimize toggle, More sheet dismissal, caption
  position/pill, iPhone deck - see release notes of 240.

### Honest limits
- Interpolation exists only where frames are legally readable; provider
  embeds cannot be interpolated by anyone and are never claimed to be.
- Web cannot switch display refresh rates (no API); the native track does
  real refresh matching on capable TVs.
- Physical-device smoothness verification pending; the pipeline is verified
  in automated browser tests against real moving content.
