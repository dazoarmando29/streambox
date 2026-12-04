StreamBox 3.23 — Smart Watch Order & Up Next. Never search for "what's next" again.

What's new
- Franchise Collections on movies: see the whole collection (release years, watched, up next), switch between Release Order and verified Story Timelines, jump to any movie, and track your progress — on the player page and the details page
- Verified Story Timelines where the story order genuinely differs from release order (The Hunger Games with its prequels first, Star Wars with the Anthology films placed between Episodes III and IV, Middle-earth with The Hobbit before The Lord of the Rings, Fast & Furious with Tokyo Drift in its documented place). Where a chronology isn't verifiable (X-Men's timeline resets), the option is honestly disabled instead of invented
- Dedicated collection pages: full backdrop, progress, Continue Franchise / Watch from Beginning, order + Main Story / Complete Watch Order selectors, and the complete movie grid
- Cinematic Up Next end screens: Movie Completed with the next movie's card, Episode Completed with the next episode, Season Completed with Continue to Next Season, Continue the Story into verified sequel series (anime like Kaguya-sama, K-dramas like Tale of the Nine Tailed 1938), plus honest completion states ("Series Completed" vs "All Released Episodes Watched" for ongoing shows) and "Release date unconfirmed" for upcoming entries — never a play button on unreleased content
- Auto-continuation settings you control: auto-play next movie (off by default), continue to next season, verified sequel suggestions, include optional specials/OVAs/spin-offs, Franchise Marathon and Series Marathon, and a cancellable countdown (5/10/15/30s or Manual)
- Watch Party: when something ends, the host picks what's next for everyone (one transition, room-authoritative) — guests see "Waiting for the host" and can never accidentally advance the room
- Real viewing progress: completed movies/episodes (recorded only when playback genuinely finishes — opening a details page never counts), watched/up-next/upcoming badges everywhere, progress bars that never count unreleased entries

Verified: NEW deterministic suite 54/54 (franchise detection, order math incl. duplicates/missing dates, every Up Next decision row, end-screen contracts, stale-timer guards, party authority, progress math, prefs clamps, zero-playback-command contract), QA gate green (new lock 183), full battery green. Reports: SMART-WATCH-ORDER-ENGINE-REPORT.md, SMART-UP-NEXT-UI-REPORT.md, SMART-WATCH-ORDER-QA-REPORT.md.

Honest notes
- Every collection/sequel relationship and timeline entry was verified against the TMDB API (sources and verification dates ship in data/franchise-watch-orders.json and data/series-watch-orders.json). Nothing is joined by similar names — duplicates and phantom entries are documented and ignored on purpose
- Recommended Order stays disabled per franchise until a citable editorial source is curated — we don't invent viewing orders
- The native Android app keeps all its existing features; the new collection/Up Next screens are web-only in this release (documented in the QA report)
