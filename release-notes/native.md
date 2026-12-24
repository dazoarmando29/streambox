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
