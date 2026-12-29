StreamBox Native 0.277 - Smart Video Brightness & Night Scene Enhancement 1.0

DARK SCENES, ACTUALLY VISIBLE
- New PICTURE ENHANCEMENT section in Audio & Subtitles: Original / Smart Auto / Cinema Plus / Night Vision / CAM Enhance / Maximum Visibility, plus a one-tap Night Vision button and a strength control.
- It improves the VIDEO, not your screen brightness. Your device brightness is never touched.
- Works on provider embeds. The effect is applied to what the player actually renders, so it reaches inside the embed - not just the page around it.
- Your captions, the menus and the TV bar are never affected.

HONEST LIMITS (stated plainly)
- Full enhancement (gamma + shadow recovery) needs Android 13+. Older Android still gets brightness, contrast and saturation, and the app SAYS the rest is disabled rather than pretending it works.
- Physical-device and TV visual verification has NOT been done yet.
- iOS is the next stage.
StreamBox Native 0.276 - Smart Subtitle Engine 4.0: the app can finally HEAR the movie.

THE FIX THAT MATTERS
- Engine 3.0 passed every test but never ran during real playback: its audio tap only existed behind a hidden debug flag. This release fixes that first.
- NEW: Audio Sync (listen). Android can capture what the device is PLAYING - including audio from a provider player - when you allow it. This is the one place subtitles can genuinely self-align to real dialogue on provider content. It asks for your permission first, nothing is recorded or uploaded, and your playback audio is never changed.

ALSO NEW
- Subtitle Diagnostics + Copy Diagnostics: see exactly what is happening - whether audio is reachable, how much was captured, the signal level, the applied offset/scale, the evidence category and the last rejection reason. One tap copies it all.
- Corrected timing across languages: English audio with Filipino subs, Japanese audio with English subs - aligns by the rhythm of dialogue, no translation needed. Handles offsets from 5 seconds to 10+ minutes, drift, and different cuts.
- "Audio Verified" is gone - it claimed more than the evidence showed. Now: Dialogue Verified / Speech Timing Verified / Speech Timing (estimated) / Reference Verified / Metadata Estimated / Manual Calibration / AI-Generated Captions / Unsupported.

HONEST LIMITS (stated plainly)
- Android 10 or newer is required for Audio Sync.
- Protected (DRM) streams cannot be captured by the platform - the app detects the silence and says so instead of pretending.
- If you decline the permission, automatic audio sync is off and the manual sync tools stay in charge.
- Dialogue (word-level) verification on this app is the next stage; this release verifies speech TIMING.
StreamBox Native 0.275 — Smart Subtitle Engine 3.0: subtitles that listen to the video.

The upgrade
- AUDIO-AWARE SYNC (on-device, private): where the player's audio is reachable, subtitles now self-align to when actors actually speak — real speech detection + correlation, computed entirely on your device. No uploads, no AI-model downloads, works offline
- Noisy recordings (CAM-style crowd/echo/muffled audio): an analysis-only enhancement runs automatically; the stronger evidence wins and your playback audio is untouched
- Translated subtitles sync by speech TIMING (English audio + Filipino subs, Japanese audio + English subs) — no text comparison needed
- Drift fits (frame-rate class) and large CAM-grade offsets recover automatically; wrong subtitle files are refused instead of force-aligned; already-synced files are never "corrected" into error
- Honest labels only: "Subtitles synchronized." (audio-verified), "Estimated synchronization.", or "Unable to confidently synchronize." — measured evidence, never a made-up number
- On provider embeds audio is unreachable by platform design — the engine says "Audio unavailable from this provider" and the manual sync tools stay in charge
- New player controls: Sync Now (Listen) and Reset; manual timing still outranks automatic
- Fixed: switching subtitle files no longer reuses the previous file's timing (fingerprint-guarded memory, per release + per file)

Measured on real-speech fixtures: every offset scenario (+-0.5s/+-5s/+30s, drift, in-sync-unchanged) passes at <=0.25s median error; wrong files refused. Verified: 55/55 deterministic JVM tests (new SubSync3 suite 11/11 on real speech), release build green locally with the CI toolchain. Rollback: native-v0.274 (settings/history survive via Android backup).

StreamBox Native 0.274 — anime subtitles that match the dialogue (AniPM's own files).

What changed (from the real-hardware report: subtitles "so fast and then slow, trying to catch up"):
- Anime on ani.pm now auto-loads ANIPM'S OWN subtitle file into our styled overlay — the file timed to the exact stream you're watching, so lines land with the dialogue. The Wyzie/TSDB chain never runs for anime anymore: those files are timed to other releases, so they lead, then lag, and the sync chases forever (the fast-then-slow you felt)
- Only our player renders subtitles on ani.pm: their in-frame captions stand down the moment our file is up
- This restores the native auto behavior you liked (their exact track, our overlay), now as the primary path; manual picks still win; if a track has no fetchable file, their in-frame caption is the honest last resort
- K-dramas unchanged: duration-validated chain match with VidBolt's English track as the fallback

Verified: 44/44 deterministic tests, native QA gate 0 (subtitle policy lock re-anchored + strengthened), builds green. Rollback: native-v0.273 (settings/history survive via Android backup).
