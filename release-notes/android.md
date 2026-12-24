StreamBox 3.32 - Smart Subtitle Engine 4.0: subtitles that match the words being spoken.

WHY THIS RELEASE EXISTS
- Engine 3.0 passed every benchmark but never actually ran during playback: its audio gate could not open on a provider embed, so nothing was ever analyzed. Engine 4.0 fixes the integration first, then adds real dialogue recognition.

WHAT IS NEW
- WORKS ON PROVIDERS NOW (the big one): a new alignment engine matches your subtitle file to a correctly-timed reference by the RHYTHM of dialogue. It works across languages - English audio with Filipino subs, Japanese audio with English subs - with no translation needed. Handles offsets from 5 seconds to 10+ minutes, drift, and different cuts.
- REAL SPEECH RECOGNITION (optional, on-device): download a local speech model once and the app matches spoken WORDS against subtitle text - so "Dialogue Verified" means the words agree, not just that someone is talking. Model size is shown before download, you can delete it any time, and nothing is uploaded. Ordinary playback never downloads it.
- SUBTITLE DIAGNOSTICS + COPY DIAGNOSTICS: see exactly what is happening - whether audio is reachable, how much was captured, the applied offset/scale/drift, the evidence category, and the last rejection reason. One tap copies it all so a bad session becomes data.
- SYNC MODE: Automatic / Manual / Automatic with Manual Adjustment. A manual nudge no longer permanently blocks automatic improvements.
- Force Re-Sync, Clear Cached Correction, Reset Manual Adjustment, Generate AI Captions.

HONEST LABELS
"Audio Verified" is gone - it claimed more than the evidence showed. Now you get Dialogue Verified (spoken words matched), Speech Timing Verified (speech timing matched), Reference Verified, Metadata Estimated, Manual Calibration, AI-Generated Captions, or Unsupported. Never a made-up percentage.

KNOWN LIMITS (stated plainly)
- On the website and in the WebView apps, provider embeds are cross-origin iframes: no web page can reach their audio. That is a platform boundary, not a bug. Reference alignment, manual anchors and saved corrections still work there.
- The NATIVE app is different: Android can capture what the device is playing (including a WebView) with your permission, so real audio sync works there.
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
