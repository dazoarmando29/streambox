# SMART WATCH ORDER & UP NEXT ENGINE 2.0 — ENGINEERING REPORT

Date: 2026-12-05 · Build **258** · Source: `main` → `feat/watch-order-engine` · Repo: github.com/dazoarmando29/streambox

## 1. Architecture audit (what existed, verified against source)

StreamBox already owned strong continuation primitives, which this engine composes instead of duplicating:

| Existing system | Location | Reused as |
|---|---|---|
| TMDB proxy + cached fetch (`tmdb()`: 10/30-min TTL, request dedupe, bounded `_mem`, sessionStorage mirror, errors never cached) | `index.html` ~2724 | the metadata layer for collections (`/collection/{id}`) |
| `openWatch`/`loadPlayer`/`applyEpisodeSwitch`/`advanceEpisode`/`nextEpisode` | 4822/6095/6238/5330/5360 | the ONLY playback navigation paths (the engine decides, never plays) |
| `maybeUpNext` endgame router + `_endedHandled` latch + `pastSyncGrace()` stale-end guard | 5134 | end-of-playback entry point for the new end screens |
| `markWatched()` (called only from genuine provider `ended` handlers: cinesrc/vidrift/vidzen/vidbolt/vidcore/anipm) | 6490 | the completion sink — the watched store is written ONLY here |
| Continue store `streambox_continue` (resume points), `savedPosFor`, `epWatchInfo` | 6450/5193/5204 | partial-progress state (unchanged, preserved) |
| `epUnaired`/`phAirLabel`/`finaleInfo`/`nextAiredEp` | 4994/5007/9827/9816 | released/unreleased truth + finale detection |
| Watch Party 2.0 `PARTY` (authoritative room state; `onLocalOpenWatch` broadcasts content, `applyContent` follows, `suppressAutoAdvance` keeps guests from self-advancing) | 11632–13596 | host-controlled content transitions (no second sync controller) |
| Obsidian Glow tokens (`:root` p-* tokens) | 1118–1130 | all new UI styling |

**Greenfield confirmed**: `belongs_to_collection`, `/collection/`, "franchise", "watch order", "chronolog" had **zero** matches in the source before this work.

## 2. Verified data layer (the honesty backbone)

Two curated files — **every id resolved against the live TMDB API on 2026-12-05**, each carrying `source` and `verified` fields:

- `data/franchise-watch-orders.json` — franchises with official TMDB collection ids (Hunger Games 131635+1701563, Star Wars 10, Middle-earth 121938+119, Fast & Furious 9485) and **verified story timelines only** where the in-universe order is documented (prequel placement, saga episode numbering, Tokyo Drift continuity, Middle-earth chronology). Plus `evaluations[]`: X-Men (timeline resets → **no chronology offered**), Conjuring (wider universe not in the official collection → release-only), Jurassic (story = release order), Planet of the Apes (reboot/original kept separate — never merged), **MCU (TMDB has no official collection id → nothing invented)**.
- `data/series-watch-orders.json` — verified separate-title continuations: Kaguya-sama → The First Kiss That Never Ends (332819) → Stairway to Adulthood (333504); SAO → SAO II (343055) + Gun Gale spin-off (78204); Mob Psycho 100 → II (75867, same display title — verified via IMDb tt7701694); Tale of the Nine Tailed → 1938 (201019) + special (137195); Hospital Playlist specials (124625/120749). Plus `ignored[]` documenting what was deliberately NOT merged: the "Tale of the Nine Tailed Season 2" phantom entry (no air date, wrong language), the Kaguya duplicate catalog entry (330287 → `duplicateOf: 333504`), name-similar "Overlord: Blood Genealogy", and the Reply anthology (related brand, **not** sequels).

The engine contains **no title-similarity join**. Membership comes from `belongs_to_collection` + curated ids only.

## 3. Shared metadata model (§15)

`contEntries()` produces unified entries: `{type, id, title, year, date, poster, overview, rel, optional, released, noDate, watched, partial}` where `rel ∈ main|prequel|sequel|anthology|spin-off|movie|special|side-story|related`. Release status is computed from `release_date` vs today (never hard-coded); missing dates render "Date unconfirmed" and never sort into the middle of an order. Duplicate catalog entries collapse to one (`duplicateOf`). Viewing progress lives apart from metadata: `streambox_watched` (bounded 3000, keyed `type/id/s/e`) + the preserved Continue store for resume points.

## 4. Watch-order methodology

- **Release Order** (default): verified original release dates, deterministic same-day tiebreak by id, missing dates last, collection parts + curated-only members unioned (content is never hidden).
- **Story Timeline / Chronological**: only from curated `orders[].kind: "chronological"` with source refs. Collection parts absent from a curated timeline append in release order (flagged `related`).
- **Recommended Order**: appears **only** where a verified editorial recommendation exists. Currently none are claimed — the option renders disabled with "No verified recommendation" rather than inventing one (§8 explicitly forbids invented sequences).
- Unverified chronology (X-Men etc.): the option is disabled and Release Order stays — per brief.
- Scope: **Main Story** vs **Complete Watch Order** (optional entries = `optional: true` curation only — never filler guesses).

## 5. Per-type implementation

- **Movies/franchises**: `contFranchiseOf()` resolves official membership → collection parts via cached `contCollFor()` (merged across multi-collection franchises, e.g. Middle-earth). Prev/next movie, release years, upcoming flags, per-movie states.
- **TV shows**: existing season/episode truth (`window._watchEps`, `seasonEpisodeCount`, `epUnaired`) drives next-episode/next-season; season boundaries roll to next-season E1 and never step into unaired episodes.
- **Anime**: separate-title sequels via verified chains (Kaguya, SAO, Mob Psycho) with relationship labels; optional spin-offs/OVAs join only with the "include optional" pref; duplicate titles never appear twice in an order. Episode transitions run through `applyEpisodeSwitch` → `subsRefreshForEpisode()` (subtitle timing profiles die with the episode — §11/§58 tested).
- **K-drama**: single/multi-season handled generically; verified sequel *seasons* via the chain (Tale of the Nine Tailed 1938); specials flagged optional; ongoing series end in "All Released Episodes Watched", never "ended".

## 6. Up Next decision engine (§20 + §5 table)

`contUpNext()` is pure decision logic returning `{kind: movie|episode|season|sequel|upcoming|completed|allwatched|standalone}`:

| Content | Completion | Action (verified in tests) |
|---|---|---|
| Movie with sequels | movie completed | next movie in selected order |
| Standalone movie | movie completed | recommendations only (`standalone` — no fake next) |
| TV episode | episode completed | next episode (aired only) |
| TV season finale | season completed | next released season (E1) |
| Anime season finale | season completed | next season **or** verified sequel series |
| Anime movie | movie completed | next verified watch-order entry |
| K-drama season finale | season completed | next verified season/series |
| Ongoing series | all released watched | upcoming info ("All Released Episodes Watched") |
| Completed franchise | all movies watched | completion screen + related |
| Unreleased next | — | `upcoming`, **never playable** ("Release date unconfirmed" when no date) |

## 7. End-of-playback (§21–27)

- **Genuine completion only**: the screens appear exclusively from provider `ended` events via `maybeUpNext()`; buffering/reload/dispose/background/fullscreen-exit/pause never complete anything (no ended event → no screen; asserted in tests).
- **Never duplicate**: `_endedHandled` one-advance-per-load latch + `pastSyncGrace()` (stale ended within 8s of a load rejected).
- **Stale timers can't play**: every countdown fire re-validates `window._endKey === contContentKey()`, the watch view state, and room authority — asserted.
- **Countdown** (5/10/15/30/Manual) runs only when auto-continuation applies; Cancel/Watch Now always available; leaving playback cancels (goHome → hideUpNext → contEndHide).
- **Marathon semantics** (documented in the UI): Series Marathon = instant back-to-back chaining across season boundaries (ON by default = the classic auto-next behavior preserved exactly); Franchise Marathon = movie auto-continue implied (OFF by default — movie marathon is opt-in per brief). Cross-title sequel jumps and completion states always wait for the user.
- **Credits respected**: no pre-end interruption, no invented credits timestamps; "Replay" and explicit actions only.

## 8. Viewing-progress integration (§28)

Completed entries: `streambox_watched`, written **only** in `markWatched()` (the genuine ended sink). Partial: the existing Continue store. Progress math excludes unreleased entries from the denominator (`contProgress`: `total = released only`). UI: count + percentage + per-entry bars + Watched/Up Next/In progress/Upcoming badges (color + text + icons — never color alone). Existing Continue Watching / My List stores are untouched.

## 9. Watch Party integration (§30–31)

Host: choosing "Watch Next" on the end screen runs the existing `openWatch` → `PARTY.onLocalOpenWatch` authoritative content broadcast — exactly one room transition. Guests: end screen shows "Waiting for the host", no countdown, and `contEndPlay()` is suppressed by `PARTY.suppressAutoAdvance()` (asserted). Local browsing (details/collection pages) never touches room content (they don't call openWatch unless the user plays). Room membership/chat/settings ride the existing engine untouched.

## 10. Player lifecycle (§32)

All content changes flow through `openWatch`/`applyEpisodeSwitch` (which already dispose the old player, reset `_endedHandled`, restart the sync clock, refresh subtitles via `subsRefreshForEpisode()`, and re-anchor the caption clock). The engine adds **zero** new timers beyond the single countdown (`window._endT`, cleared on every hide), zero playback commands on settings/order changes (asserted: 7 playback entry points spied, 0 calls), and collection pages never recreate the player.

## 11. Performance posture (§46–48)

- Collection metadata: ≤1 fetch per collection id (memoized promises + `tmdb()` cache + sessionStorage), merged multi-collection fetches, graceful failure (release order still works from `belongs_to_collection` alone).
- Detail cards use collection `parts` fields (poster/overview/date included) — **zero per-movie fetches**.
- On-demand only: the collection page's series data (`/tv/{id}`) and Continue Series' season lookup.
- Images use existing `IMG()` sizing (`w185`/`w342`/`w780` by slot), `loading="lazy"`, dimensioned aspect boxes (no layout shift).
- Rendering: bounded grids with "Show more" pagination (`contCollMore`, +24).

## 12. Changed files

`index.html` (CONT engine + end screens + panel/detail/collection UI + settings + modal episode badges), `data/franchise-watch-orders.json` (NEW), `data/series-watch-orders.json` (NEW), `tools/watch-order-regression.js` (NEW, 54 deterministic assertions), `tools/watch-order-shots.js` (NEW evidence captures), `tools/qa.js` (lock 183: relationships-honest + end-safety contracts), release notes, version files.

## 13. Maintenance guide (verified orders)

Add a franchise/series by editing the JSON files only: resolve ids via the TMDB API (`/search/collection`, `/collection/{id}.parts`, `/search/tv`, `/tv/{id}`), fill `source` + `verified` fields, and add a `chronological` timeline **only** with a citable source. The QA gate (lock 183) rejects data without `schemaVersion`/`verifiedOn`/`source` fields; the regression suite covers order math, so data edits can't silently break ordering.

## 14. Remaining limitations (honest)

- **Native apps (Android/TV/iOS)**: this release ships the web engine + web UI. The native app keeps its existing features and its per-episode subtitle invalidation behavior, but the collection/Up Next UI is **not implemented natively** in this pass (marked NOT IMPLEMENTED in the QA matrix — never claimed as shipped).
- Recommended Order ships disabled until a citable editorial source is curated per franchise (by design).
- Partial progress older than the Continue store's current row per title is not reconstructable from existing stores (the store keeps one row per title); completions are exact.
- Physical hardware (low-end TV boxes, iPad Split View) — layout tested at the target viewports in emulation; physical runs remain a checklist item.
- Provider-internal "next episode" prompts inside opaque embeds are the provider's own; ours layers above at genuine completion.
