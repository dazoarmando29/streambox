# PREMIUM UI/UX REDESIGN & ANIME FRANCHISE EXPANSION — IMPLEMENTATION REPORT

Date: 2026-12-05 · Build **259** / APK **3.24** · Repo: github.com/dazoarmando29/streambox

## 1. Features implemented

**Premium detail modal (completely redesigned, §3)**
- Cinematic hero: backdrop + dark gradient, poster, title, badge row (year / year-range · format · ★rating · status · seasons · episode count · runtime), genres, original title, per-episode runtime.
- Expandable synopsis (Read more / Show less), **Trailer button shown only when a real trailer/teaser exists** (wired to the existing trailer-mirror playback — never a placeholder).
- **Tab navigation: Overview · Episodes · Franchise · Watch Order · More Like This** — only tabs with real content render (More Like This appears when TMDB recommendations return results; Franchise/Watch Order when verified relationships exist or the anime probe lands).
- Overview tab: facts grid + top cast.

**Modern season/episode selection (§4)**
- The 20-giant-season-buttons problem is gone: a **compact stepper** (`‹ Season N (year) · X eps ›`) + expandable "All seasons" panel (scrollable, per-season watched counts).
- Episode **search**, **jump-to-number**, watched/Resume/Up Next/Coming Soon badges, per-episode progress bars, air dates + runtimes, responsive grid, and **pagination (24 at a time)** — a 500-episode season (Naruto Shippūden) renders 24 nodes, not 500. No native dropdowns anywhere (TV-remote safe).

**Anime franchise collection (§5)** — dynamic, via AniList's official relation graph mapped strictly to TMDB:
- Entry formats TV/MOVIE/OVA/ONA/SPECIAL with relationship labels (Main Story / Prequel / Sequel / Spin-off / Side Story / Alternative / Recap / Special), filter chips All|TV Series|Movies|OVAs|ONAs|Specials|Spin-offs with counts, per-card year, episodes, watched state, and **"No supported playback" honesty** when no high-confidence TMDB match exists (Watch button only on high-confidence matches).

**Anime watch-order system (§6)** — four modes (Recommended / Chronological / Release / Main Story Only) with numbered entries, relationship labels, per-entry watched toggles and episode-level placement support (`watchAfter` renders when curated). Verified-only: chronology/recommendation chips render **locked with the reason** when no curated source exists (X-Men-style honesty carried over from the movie engine).

**Anime metadata layer (§7)** — evaluated live and integrated: AniList public GraphQL (no credentials; rate limit 30 req/min verified from response headers) with session caching, request dedup, single bounded retry on 429, 60s cooldown on failure, **bounded depth-1 traversal** (no recursive crawling), and TMDB fallback. **Strict TMDB mapping**: normalized titles across romaji/english/native/synonyms + year ±1 + format compatibility — ambiguous/failed matches stay metadata-only. **Traps handled and test-pinned**: `CHARACTER` links (Eromanga Sensei↔SAO cameos), `OTHER` links (Oshi no Ko ↔ Kaguya-sama = same author — caught in a real screenshot, excluded), `ADAPTATION/SOURCE` (books).

**More Like This (§8)** — TMDB recommendations in a separate tab with an explicit "not franchise entries" note.

**Watch progress (§9)** — franchise-level: title-level watched store (`t:type/id` keys) + existing episode-level store, displayed on franchise cards, order rows, season panel.

**Search redesign (user callout)** — premium glass field in the nav (quiet 210px field on desktop, icon-only with hover-expand at tight widths and phones, teal focus glow), redesigned overlay input, **skeleton loading** (existing shimmer classes), a proper no-results empty state, and clearer hints.

**Premium polish (§2)** — modal + tabs + chips restyled to the Obsidian Glow language (restrained gradients, thin borders, consistent radii); reduced-motion + Lite (calm) respected (animations/blur off).

## 2. UI/UX improvements
- Detail modal: cluttered season-chip wall → tabbed, compact, remote-friendly (D-pad focusable buttons/inputs, aria roles on tabs, focus lands on Watch Now, background scroll locked).
- Search: pill button → premium expanding field; skeletons replace "Searching…".
- Empty/error states upgraded (search), existing catalog/episode states preserved.

## 3. Files modified
`index.html` (modal markup+CSS+JS rewrite: openDetail/MSTATE/mTabs*/mEpisodes*/mFr*/mOrder*/mRecs*/mPlayTrailer/mSynToggle, AniList layer ANIME_META/animeFranchiseFor/animeMapToTmdb/animeRelInfo, nav search CSS+markup, search states, title-level watched store), `tools/qa.js` (locks 104/108 re-anchored to the premium modal), `tools/watch-order-regression.js` (+18 assertions: relation taxonomy traps, strict mapping, franchise merge/dedupe, tabs-only-with-content, 500-episode pagination, season stepper, watched toggles), `tools/watch-order-shots.js` (5 new capture modes incl. Naruto Shippūden), `tools/_wo-fixtures.json` (real TMDB payloads incl. Naruto Shippūden 21 seasons/500 episodes), version files, release notes.

## 4. New dependencies / APIs
- **AniList GraphQL** (`https://graphql.anilist.co`, public, CORS-enabled, 30 req/min) — one lazy request per anime franchise view, session-cached. Evaluated 2026-12-05: terms allow non-commercial use with attribution (footer attribution pending in the next copy pass — see limitations), fields sufficient (relations/formats/episodes/status/years/covers/recommendations).
- TMDB `/search/*`, `/{type}/{id}/videos`, `/{type}/{id}/recommendations` via the existing proxy (cached).
- No new npm packages; no new build steps.

## 5. Before / after screenshots (`test-artifacts/screenshots/`, `watch-order-shots/`)
- BEFORE (build 258 captures): `02-desktop-movie-details-collection` etc. — old modal.
- AFTER (build 259): `02-…` (movie modal + collection carousel in tabs), `04/20-anime-watch-order`, `19-anime-franchise-tab` (clean Kaguya franchise: Main Story + Sequel only — the Oshi no Ko fix), `21-naruto-shippuden-episodes` (the 20-season pain case: compact stepper + search/jump + paginated grid), `22-naruto-season-selector` (the All-seasons panel), `23-kdrama-episodes-tab`, `05-desktop-kdrama-episodes`, plus the prior 18 states re-captured.
- Capture honesty: the CI browser cannot reach the TMDB proxy (CORS locked to the production origin — verified) so the shots driver serves the same real API payloads as fixtures through the app's real code paths. AniList ran live in-capture.

## 6. Platform compatibility
| Platform | Status |
|---|---|
| Desktop (Chromium/Edge) | PASS (executed; modal/tabs/search captured) |
| Mobile 390×844 / landscape | PASS-E (captured: modal, order tab, end screens) |
| Tablet 820×1180 / 1180×820 | PASS-E (captured) |
| Android TV tv-mode 1920×1080 | PASS-E (captured; larger type/targets) + hardware NOT TESTED |
| PWA / Standard+Lite APK | same code path — BUILD (runtime NOT TESTED) |
| Firefox / Safari / Samsung Internet | NOT TESTED this pass (standards-only CSS/JS used) |

## 7. Tests performed (actual results)
- `tools/watch-order-regression.js` **77/77** — incl. new: SEQUEL/PREQUEL=main, CHARACTER/OTHER/ADAPTATION never join, unmatched nodes never get Watch, franchise merge dedupes (Kaguya chain), duplicate catalog entries never render, filters stable, unverified chrono/recommended locked, tabs-only-with-content, 500-episode pagination (24→48), search filter, 20-season stepper+panel, title watched toggles.
- `tools/player-chrome-regression.js` 39/39 · `tools/sub-sync-regression.js` 41/41 · playback ALL · party 18/18 + UI ALL · click 15/15 · `tools/qa.js` 0 failures (locks 104/108 re-anchored to the new modal, keeping their intent).
- `tools/responsive-test.js` **0 failing screens** — caught a real regression (nav overflow at 1280×800 from the new search field) which was fixed before ship.

## 8. Bugs discovered & fixed during this work
| ID | Description | Fix |
|---|---|---|
| PR-01 | AniList `OTHER` link put **Oshi no Ko inside the Kaguya franchise** (caught in a real screenshot; AniList links same-author works) | `OTHER` joins the skip list — related works are never franchise (test-pinned) |
| PR-02 | New nav search field overflowed the bar at exactly 1280px (5 responsive failures) | compact icon+hover-expand until 1535px |
| PR-03 | Old modal left `mSeasons/mSeasonChips` JS pointing at removed markup mid-refactor | full rewrite of the modal function block (603 lines) with kept public names |

## 9. Known limitations (honest)
- AniList **attribution** in the UI footer (API courtesy credit) is scheduled for the next copy pass.
- Canon/Non-Canon labels and episode-level placements ("watch after Episode 120") render only where curated data exists (schema + UI ready; none invented).
- Recommended/Chronological anime orders stay locked until citable curated sources are added (by design).
- The strict TMDB matcher can leave legitimate entries "No supported playback" (wrong direction is worse than honest).
- Fillers/recap per-episode markers need a verified per-episode source — none integrated (never guessed).
- Native Android app UI not updated (documented previously).

## 10. Remaining improvements
- Footer attribution + About-page credits for AniList/TMDB.
- Virtualized episode lists (pagination is in; true virtualization for 1000+ episode extremes).
- Curated watch orders (Fate/Monogatari-style) with sources to unlock Chronological/Recommended.
- Tablet split-view on hardware, long-session performance on low-end TV boxes.
