StreamBox 3.31 — Smart Subtitle Engine 3.0: subtitles that listen to the video.

The upgrade
- AUDIO-AWARE SYNC (on-device, private): where the player's audio is reachable, subtitles now self-align to when actors actually speak — real speech detection + correlation, computed on your device. No uploads, no AI-model downloads, no microphone, works offline
- Noisy recordings (CAM-style crowd/echo/muffled audio): an analysis-only enhancement mode runs automatically; the stronger evidence wins and your audio is untouched
- Translated subtitles sync by speech TIMING (English audio + Filipino subs, Japanese audio + English subs) — no text comparison needed
- Drift fits (frame-rate class) and large CAM-grade offsets (up to ±2 minutes) recover automatically; wrong subtitle files are refused instead of force-aligned
- Honest labels: "Audio Verified", "Speech Timing Estimated", or "Unable to confidently synchronize" — measured evidence only, never a made-up percentage
- On provider embeds audio is unreachable by any page (browser boundary) — the engine says "Audio unavailable from this provider" and the manual sync tools stay in charge
- New Sync Now (Listen) button in Settings → Synchronization
- Fixed: switching subtitle files no longer reuses the previous file's timing

Measured on real-speech test fixtures: 0.100s median timing error (clean), 0.155s (CAM-style noisy). Verified: QA gate 0, subtitle suites 41/41 + 38/38, browser end-to-end through real playback. Rollback: apk-v3.30.

StreamBox 3.30 — anime subtitles that finally match the dialogue.

The fix (from your report: "the subtitles is so fast and then slow its trying to catch up")
- Anime subtitles now come from ANIPM'S OWN subtitle files — the ones timed to the stream you're watching, so the text lands with the dialogue. The old auto-match pulled Wyzie/TSDB files that are timed to different releases: they led, then lagged, and the sync kept chasing (that fast-then-slow you saw). The chain no longer runs for anime at all
- Only our player shows subtitles: AniPM's in-frame captions stand down the moment our overlay has the file, and their files render in our styled overlay — auto-loaded, just like the native app does
- Any manual pick takes full control; if a track has no fetchable file at all, their in-frame caption is the honest last resort
- K-dramas unchanged (duration-validated chain match + VidBolt's English track as the fallback)

Verified: QA gate 0 (subtitle policy lock re-anchored + strengthened), sub-sync 41/41, aurora 26/26, player-chrome 39/39, watch-order 78/78. Rollback: apk-v3.29.
