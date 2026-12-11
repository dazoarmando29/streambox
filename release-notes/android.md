StreamBox 3.30 — anime subtitles that finally match the dialogue.

The fix (from your report: "the subtitles is so fast and then slow its trying to catch up")
- Anime subtitles now come from ANIPM'S OWN subtitle files — the ones timed to the stream you're watching, so the text lands with the dialogue. The old auto-match pulled Wyzie/TSDB files that are timed to different releases: they led, then lagged, and the sync kept chasing (that fast-then-slow you saw). The chain no longer runs for anime at all
- Only our player shows subtitles: AniPM's in-frame captions stand down the moment our overlay has the file, and their files render in our styled overlay — auto-loaded, just like the native app does
- Any manual pick takes full control; if a track has no fetchable file at all, their in-frame caption is the honest last resort
- K-dramas unchanged (duration-validated chain match + VidBolt's English track as the fallback)

Verified: QA gate 0 (subtitle policy lock re-anchored + strengthened), sub-sync 41/41, aurora 26/26, player-chrome 39/39, watch-order 78/78. Rollback: apk-v3.29.
