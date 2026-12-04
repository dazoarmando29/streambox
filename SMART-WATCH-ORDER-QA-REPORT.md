# SMART WATCH ORDER & UP NEXT — QA REPORT

Date: 2026-12-05 · Build **258** / APK **3.23** · QA gate: `tools/qa.js` (0 failures, 0 warnings)

## 1. Automated tests executed (all on the real `index.html` in headless Edge)

| Suite | Result | Coverage |
|---|---|---|
| **`tools/watch-order-regression.js` (NEW)** | **56 / 56 PASS** | §54 franchise/collection logic, §55 episodic, §56 end-of-playback, §26/§49 prefs, §28 progress, §57 party authority, §58 subtitle continuity, §60/§63 perf contracts |
| `tools/player-chrome-regression.js` | 39 / 39 PASS | player chrome, tap grammar, caption placement, always-landscape (no regressions) |
| `tools/sub-sync-regression.js` | 41 / 41 PASS | subtitle engine (no regressions) |
| `tools/playback-regression.js` | ALL PASS | playback coordinator |
| `tools/party-sync-regression.js` | 18 / 18 PASS | party sync engine |
| `tools/party-ui-regression.js` | ALL PASS | party UI |
| `tools/click-test.js` | 15 / 15 PASS | UI click paths |
| `tools/responsive-test.js` | 0 failing screens | responsive geometry |
| `tools/qa.js` (locks 1–183) | 0 failures | incl. NEW lock 183 (relationships-honest + end-of-playback safety) |

## 2. watch-order-regression detail (56 assertions)

**Franchise detection (§54)**: official collection membership resolves the franchise; standalone movies get NO franchise section (no fake rows); curated-only members found without a collection field; similar-name franchises never merge (Planet of the Apes reboot vs originals stay separate); unverified decisions are documented in `evaluations[]` (MCU "no-official-collection", X-Men "release-only") — nothing invented.

**Orders (§6–8)**: release order = verified original release dates (Hunger Games exact); deterministic same-day tiebreak (id asc); missing dates sort last and are flagged "unconfirmed" — never invented; Story Timeline exact (prequels first: Ballad → Sunrise → saga); curated timelines span collections + curated-only entries (Star Wars Anthology at positions 3/4 with `rel: "anthology"`); unlisted parts append in release order (content never hidden); **unverified chronology renders DISABLED**; Recommended mode disabled without a verified recommendation; Main Story excludes optional spin-offs (Hobbs & Shaw), Complete includes them; documented continuity honored (Tokyo Drift after F&F6).

**Up Next (§20 + §5 table)**: mid-franchise movie → next in selected order; last movie → Collection Completed; standalone → no fake next; unreleased next → "Upcoming", never playable; TV episode → next episode; season finale → Next Season E1; series finale → Series Completed; ongoing caught-up → All Released Episodes Watched; unaired next episode never offered; anime season finale → verified sequel title (Kaguya → 332819); K-drama finale → verified sequel series (Tale of the Nine Tailed 1938); sequel offering respects the user pref; optional specials join only when opted in.

**End-of-playback (§56 scenarios)**: movie genuinely ends → cinematic screen with verified next + progress; default = NO auto-continue ("Ready when you are"); auto-continue ON → cancellable countdown; **Cancel changes nothing**; stale countdown can never start different content (content-key guard); duplicate ended events advance **exactly once** (latch); stale ended right after a switch rejected (grace); pause/buffering never completes anything; season/series completion copy contracts ("SEASON COMPLETED" + "Continue to Next Season", "SERIES COMPLETED", "ALL RELEASED EPISODES WATCHED" — an ongoing series never claims it ended); upcoming copy shows date info and **never a play button**.

**Watch Party (§57)**: guest end screen = "Waiting for the host", zero countdown; guest play attempt suppressed by `suppressAutoAdvance`; host transitions ride the existing authoritative content broadcast (one transition path — verified structurally + in party suites).

**Subtitles/audio continuity (§58)**: next-episode transitions re-run `subsRefreshForEpisode()` + player re-init (old timing profiles die with the episode) — 3/3 chain assertions.

**Prefs (§26/§49)**: defaults correct (movie auto-continue OFF, Franchise Marathon OFF, Series Marathon ON = classic behavior preserved); schema clamp (junk `order`/`countdown`/types never reach the engine); **order/scope/settings changes send ZERO playback commands** (7 playback entry points spied: sendCmd/anipmSend/boltSeekRel/openWatch/loadPlayer/applyEpisodeSwitch/advanceEpisode — 0 calls).

**Performance contracts (§60/§63)**: collection metadata fetched at most once per id (memoized); exactly one countdown timer, cleared the moment the screen hides.

## 3. Bugs discovered & fixed during this work

| ID | Severity | Description | Fix |
|---|---|---|---|
| WO-01 | P2 | Test harness caught: end-count element id existed twice in source (both ternary branches) — static QA correctly flagged duplicate DOM ids | single `cdLine` template |
| WO-02 | P2 | Engine draft had a dead `|| true` making the Series Marathon pref meaningless | explicit `contEndAuto`/`contInstantChain` semantics (documented) |
| WO-03 | P3 | `persistSubs`-style write-before-assign trap in migration code (previous batch) avoided here: collection cache prime lost by a test reset caused a race | re-primed; engine unchanged |
| WO-04 | P2 (data) | TMDB catalog traps handled and documented: duplicate Kaguya entries (330287 vs 333504), phantom "Tale of the Nine Tailed Season 2" (no date, wrong language), name-similar "Overlord: Blood Genealogy", Reply anthology mislabeled as sequels | `duplicates[]`/`ignored[]` with reasons — never merged |

## 4. Cross-platform compatibility matrix

| Platform | Engine | UI | Status |
|---|---|---|---|
| Desktop website (Chromium/Edge/Firefox) | shared | full (captured) | PASS (executed) |
| Mobile website (Chrome/WebKit emulation) | shared | full (captured 390×844 etc.) | PASS-E |
| Tablet website (820×1180 / 1180×820) | shared | full (captured) | PASS-E |
| PWA | shared | full | PASS-E (same code path) |
| Android TV / Google TV (tv-mode 1920×1080) | shared | TV-scaled (captured) | PASS-E / hardware NOT TESTED |
| Standard APK (3.23 / vCode 56) | WebView = web | full | BUILD (runtime NOT TESTED) |
| Lite APK | WebView = web (calm: reduced motion, no blur on end screens) | full feature parity | BUILD (runtime NOT TESTED) |
| Native Android / TV app | — | collection/Up Next UI **NOT IMPLEMENTED** this release (existing features preserved; native suite 26/26 + BUILD SUCCESSFUL on its branch) | NOT IMPLEMENTED (honest) |
| iOS / iPadOS clients | — | no native client exists in the repo | NOT APPLICABLE |

Emulation (PASS-E) = executed at the exact viewport with the real engine; physical devices remain checklist items. **No unverified hardware is claimed as passing.**

## 5. Performance measurements

- Collection metadata: **≤1 request per collection id** (asserted), plus `tmdb()`'s own cache (10-min TTL + sessionStorage mirror + in-flight dedupe + FIFO bound 48).
- Detail/modal rendering: **0 additional metadata requests** beyond the existing detail fetch (collection `parts` carry poster/date/overview).
- End-screen render: synchronous DOM build of one card (measured trivially small — no framework); the countdown is a **single** `setTimeout` chain, cleared on hide (asserted).
- Order changes / settings changes: **0 playback commands, 0 player work** (asserted).
- Rendering bounded: collection grids paginate at 24 (`Show more`), posters lazy-loaded with reserved aspect boxes (no layout shift).
- No new long-lived timers or listeners beyond the existing lifecycle; the whole engine adds one memoized promise map with per-franchise keys.

## 6. Screenshot evidence (real captures, `watch-order-shots/` + `test-artifacts/screenshots/`)

Desktop: movie playback collection, movie details collection, movie end screen, anime watch order, K-drama episodes, collection page, series page, season-completed, franchise-completed, Watch Party next-content. Mobile: movie collection, movie end screen, landscape end screen, details collection. Tablet: portrait collection, landscape playback. Android TV: collection, Up Next. (Named `01-…`–`18-…` in the shots folder; each driver run self-reports its live state textually — `--verify` mode — so nothing is judged by pixels alone.)

## 7. Unsupported / not-tested / blocked

- **Unsupported**: cross-device progress sync (no account system — never claimed); provider-internal next-episode prompts inside opaque embeds; chronological orders without citable sources (disabled by design).
- **Not tested**: physical Android TV boxes, iPad Split View on hardware, long (30–120 min) marathon sessions on low-RAM devices, Safari-on-macOS specifics.
- **Blocked**: none.

## 8. Remaining release blockers

None for the web release. Open follow-ups: native collection/Up Next UI (documented), per-episode partial-progress reconstruction beyond the Continue store's one-row-per-title shape, curated Recommended Orders with citable sources.

## 9. Maintaining verified watch orders

See `SMART-WATCH-ORDER-ENGINE-REPORT.md` §13: edit `data/franchise-watch-orders.json` / `data/series-watch-orders.json` only, with API-verified ids + `source` + `verified` fields. QA lock 183 rejects unversioned/unsourced data; `tools/watch-order-regression.js` locks the order math, so data edits can't silently break ordering. The `maintainerGuide` field in each file restates the procedure.
