# NATIVE PROVIDER COMPATIBILITY MATRIX

Date: 2026-12-09 · Verified from the native source (SB_HOOK contracts + PlayerScreen wiring) — capability = what the app can actually observe/command, never assumed.

Legend: ✅ supported via documented interface · ⚠️ partial/derived · ❌ not observable (opaque embed) — never treated as playback failure.

| Capability | CineSrc | AniPM | VidBolt | VidRift | VidZen | VidCore | VidSrc family | Media3 HLS slot |
|---|---|---|---|---|---|---|---|---|
| Play/pause commands | ✅ | ✅ (`anipm.player` ns) | ✅ | ⚠️ (no pause cmd) | ✅ | ✅ | ✅ | ✅ |
| Position reporting | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| Seeking | ✅ | ✅ | ✅ | ✅ | ✅ | ⚠️ (coordinated) | ⚠️ (coordinated) | ✅ |
| Pause/resume state visibility | ✅ | ✅ | ✅ | ⚠️ | ✅ | ✅ | ✅ | ✅ |
| Buffering visibility | ⚠️ (frame-gap probe) | ⚠️ | ⚠️ | ⚠️ | ⚠️ | ⚠️ | ⚠️ | ✅ (real) |
| Audio track selection | ⚠️ | ✅ (`lang('dub'/'sub')`) | ✅ (`vbaudio`) | ❌ | ❌ | ❌ | ❌ | ✅ (staged) |
| Mute-state visibility | ✅ (hook) | ✅ | ✅ | ⚠️ | ✅ | ✅ | ⚠️ | ✅ |
| Mute/volume commands | ✅ | ✅ | ✅ | ⚠️ | ✅ | ✅ | ⚠️ | ✅ |
| Provider subtitle tracks | ❌ (external chain) | ✅ (sub files fetchable) | ✅ (`vbsub` H-index) | ❌ | ❌ | ❌ | ❌ | ✅ (staged) |
| External subtitle rendering | ✅ (our overlay) | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| **Audio-aware subtitle sync (3.0)** | ❌ (opaque WebView — honestly "Audio unavailable from this provider") | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ (Media3 tee: real VAD + correlation, on-device; JVM-tested on real speech, 11/11) |
| Recovery commands | ✅ play/seek/mute/rate | ✅ | ✅ + gate shim | ⚠️ | ✅ | ✅ | ⚠️ | ✅ full |
| Quality selection | ✅ (""/1080/720/480 — 2160 never sent, QA-locked) | ✅ (`q`) | ✅ (`vbqual`) | ⚠️ (slow-mode ladder) | ✅ | ⚠️ | ❌ | ✅ |
| TV remote compatibility | ✅ (keys routed) | ✅ | ✅ (matchMedia shim for the TV tap bug) | ⚠️ (tapSurface) | ✅ | ✅ | ⚠️ | ✅ |
| Ended/completion signal | ✅ (`vidcore:play/ended` etc.) | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ (`PLAYER_EVENT`) | ✅ |

## Notes
- **Audio-aware subtitle sync (Engine 3.0, this build)**: the Media3 slot's sink carries a passthrough tee feeding the on-device VAD+correlation engine (`SubSync3`/`SubSync3Tap`); every WebView provider embed is opaque by platform design — the engine reports "Audio unavailable from this provider" there and the manual ladder stays in charge, never labeled audio-verified.
- **YapGrid**: does NOT exist in the native app (web-only legacy name) — nothing to enable/disable here.
- **VidRift leads nothing**: `fallbackChain` deliberately keeps VidRift out of auto-switching (it has no pause command) — QA-locked.
- Buffering for WebView providers is **derived** (frame-gap + position-freeze probes) — never assumed; unobservable telemetry is never used as failure evidence (guard rules).
- Health: provider health tracks meaningful playback results (position movement + audio decode bytes), not initialization success; no ping-pong between two unhealthy providers (one-hop chain + shared budget).
- Doc links: each embed URL contract lives in `playerUrl()` comments; changes require the matching QA lock updates.
