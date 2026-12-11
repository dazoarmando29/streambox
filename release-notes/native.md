StreamBox Native 0.274 — anime subtitles that match the dialogue (AniPM's own files).

What changed (from the real-hardware report: subtitles "so fast and then slow, trying to catch up"):
- Anime on ani.pm now auto-loads ANIPM'S OWN subtitle file into our styled overlay — the file timed to the exact stream you're watching, so lines land with the dialogue. The Wyzie/TSDB chain never runs for anime anymore: those files are timed to other releases, so they lead, then lag, and the sync chases forever (the fast-then-slow you felt)
- Only our player renders subtitles on ani.pm: their in-frame captions stand down the moment our file is up
- This restores the native auto behavior you liked (their exact track, our overlay), now as the primary path; manual picks still win; if a track has no fetchable file, their in-frame caption is the honest last resort
- K-dramas unchanged: duration-validated chain match with VidBolt's English track as the fallback

Verified: 44/44 deterministic tests, native QA gate 0 (subtitle policy lock re-anchored + strengthened), builds green. Rollback: native-v0.273 (settings/history survive via Android backup).
