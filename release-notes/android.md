StreamBox 3.29 — AI Cinema & Short Dramas, iPhone design fixes, and auto-matched subtitles everywhere.

What's inside

AI Cinema + Short Dramas
- Two new destinations — AI Cinema and Short Dramas — with their own hero, rails and detail views, built on the same design system. They live in the top nav (desktop), the category strip and the More sheet (phones), and join Watch Party with provider-scoped content ids (protocol + tests updated).

iPhone & mobile design fixes (from real-device screenshots)
- Category strip: labels no longer collide ("TV ShowsAnime") or get cut mid-word — tabs keep whole labels and the strip scrolls cleanly (same fix for the Details modal tabs: "More Like This" no longer clips)
- The teal scrollbar that drew a green line down the right edge of everything on iOS is gone on touch devices (kept on desktop)
- The hero carousel pagination dots no longer drift over your content — they anchor to the carousel and are hard-capped to their intended size
- Search overlay now sits below the notch/Dynamic Island (safe-area aware), with a tighter focus ring and real icons
- Emoji icons replaced with proper vector icons on the Play buttons (Continue Watching overlay, Watch/Continue/Play Next CTAs), search, close, empty-list and TV-guide — no more colored emoji glyphs in the UI
- "20,001 Titles" chip spacing fixed

Subtitles (native 0.273 parity)
- Anime (AniPM) and K-Dramas (VidBolt) now auto-match the same subtitle chain as CineSrc — duration-validated files matched to your episode through our caption engine. This is the dialogue/timing fix: the old default rode the provider's early in-frame captions
- The provider's own English track is now the documented fallback after the chain's turn (single door), one tap away in Audio & Subtitles
- Our subtitle file always clears the provider's caption layer (no double captions), remembered picks restore for K-dramas too, and any manual pick takes full control
- The K-drama Subs note describes the new policy

Verified: QA gate 0 failures (locks 63/64 re-anchored to the new subtitle policy + strengthened), watch-order 78/78, aurora 26/26 (new clip regression check), player-chrome 39/39, sub-sync 41/41, responsive 0 failing screens (all viewports), party-provider 9/9, party-sync 18/18.

Note: if you saw oversized dots on your iPhone before this update, do a one-time hard refresh (or reopen the installed app) — an older cached build mixed with new data could render them; this release also busts that cache. Rollback: apk-v3.28.
