StreamBox Native 0.273 — subtitle compatibility (from real-hardware reports).

What changed (root-caused, all tested):
- Those literal "{\an7}" codes in subtitles are gone — ASS/SSA override tags, style codes and HTML tags are stripped at parse time, on every server. Subtitle text now shows only text.
- Real .ass subtitle files now work: anime fansub tracks (and any provider file in that format) parse with correct timing — before, they silently produced no cues and playback fell back to the provider's own captions.
- Anime (ani.pm) and K-dramas (VidBolt) now get the SAME auto-matched subtitles as CineSrc: duration-validated files matched to your episode, rendered by our own caption engine — that's the direct fix for the "kinda fast" timing you felt (the old default rode the provider's early in-frame clock). Provider tracks stay one tap away in the Audio & Subtitles sheet and remain the automatic fallback when the chain finds nothing.
- Dubs keep the provider's captions by default (a dub speaks a rewritten script — a sub-timed file would show lines nobody says). Tap any subtitle row to take manual control; auto-selection stands down permanently.
- K-dramas still default to the Tagalog audio exactly as before.

Verified: 44/44 deterministic tests (11 new subtitle tests), native QA gate 0 failures (one lock re-anchored to the new policy + strengthened, one new lock), Watch Party parity 26/26, both builds green. Details in NATIVE-SUBTITLE-COMPATIBILITY-REPORT.md.

Your call to confirm on the TV: play one anime episode and one K-drama — subtitles should be clean text and land with the voices. A constant lead/lag is one tap on "Sync This Line" (remembered per title). Rollback: native-v0.272 (settings/history survive via Android backup).
