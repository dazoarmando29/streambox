# STREAMBOX AURORA — REDESIGN IMPLEMENTATION REPORT

Date: 2026-12-05 · Build **261** / APK **3.26**

## 1. What shipped (the mandatory mobile redesign + shared system)

**Aurora design system (§3)** — shared tokens in one place (`--au-bg #090B0E / --au-bg2 / --au-elev / --au-surf / --au-acc #A4F6DD / --au-teal #00D9AD / --au-text / --au-dim / --au-line`, radius + motion scales, `env(safe-area-inset-*)` variables). Typography: the existing premium pair **Space Grotesk** (display) + **Plus Jakarta Sans** (body) satisfies §3's "Inter/Manrope or another suitable modern font" — kept deliberately (no new dependency).

**Mobile home (§5) — independently designed, not a shrunken desktop:**
1. Compact header (logo + search + more) — full desktop nav never appears on phones.
2. **Horizontally swipeable category strip** (Movies · TV Shows · Anime · K-Drama) with a subtle active underline (§7) — and **per-category browse memory** (filters + scroll position restored on return).
3. **One immersive featured carousel** (§6): full-bleed artwork with the title, kicker, rating/year/genres and Watch / My List / More-info integrated INTO the lower artwork gradient — no panel under the art, no stacked cards. Snap scrolling, pagination dots (no giant arrows), auto-rotation from the ONE shared hero timer (house rule: no competing timers), pause-on-interaction (12s), reduced-motion + Lite aware. Height `clamp(280px, 44vh, 400px)`.
4. **Compact landscape Continue Watching** (§9): 16:9 thumbnails, thin progress bar, "S4 E317 · 10m left · 60%", explicit resume action, quiet ⋮ overflow menu (Continue / Details / Restart / Continue franchise / **Remove with Undo**) — no permanent remove buttons.
5. Trending/curated shelves (existing rows, shared tokens).
6. **5-destination bottom nav** (§8): Home · Discover · Search · My List · More, outline icons + labels, restrained active pill, safe-area padding, opaque fallback without backdrop-filter, hidden during playback (existing `syncMobileNav`).
7. **Filter sheet** (§13): one compact "Filters (n)" action on phones → the filter panel becomes a bottom sheet (scrollable, safe-area, count badge).

**Detail screen (§12)**: on phones the modal becomes a full-screen page (100dvh + safe-area padding) with the tabbed structure from the previous release (Overview/Episodes/Franchise/Watch Order/More Like This + compact season stepper).

**Desktop (§4)**: approved editorial hero retained (spotlight artwork + integrated text/actions); landscape Continue Watching cards; compact studio tiles (was oversized pills — `paintStudioChips` restyled via targeted CSS).

## 2. Files modified
`index.html` (aurora tokens + carousel + category strip + bottom nav + CW rewrite + filter sheet + full-screen phone detail + studio tiles + paintNav), `tools/aurora-regression.js` (NEW, 25 acceptance assertions), `tools/aurora-shots.js` (NEW, 12 captures + `--verify` geometry reporting), `tools/responsive-test.js` (§37 matrix: 19 viewports incl. 320×568 → 3840×2160), `tools/qa.js` (lock 139 re-anchored: tap→details, explicit resume, overflow+undo), version files, changelog, release notes.

## 3. New dependencies / APIs
None. Fonts unchanged (Google-hosted Space Grotesk + Plus Jakarta Sans, preloaded).

## 4. Tests — actual results
- **`tools/aurora-regression.js` 25/25** (real page @390×844): hero gone on phones, ONE carousel (real slides through `buildHero`, height 371px ✓ 280–400 band), info inside artwork, dots + no arrows, shared-timer/pause hooks, no editorial slogans, 4 underline categories, **5 nav destinations all fitting the viewport (sum=372/390, measured rects)**, safe-area padding, playback hiding, landscape 16:9 CW cards (258×145), progress + remaining time, no permanent remove, 5-item overflow menu, remove→undo→restore, filter sheet open/close, zero horizontal overflow.
- `tools/watch-order-regression.js` 78/78 · `tools/player-chrome-regression.js` 39/39 · `tools/sub-sync-regression.js` 41/41 · playback ALL · party 18/18 + UI ALL · click 15/15 · QA 0.
- `tools/responsive-test.js`: **0 failing screens across the §37 matrix (19 viewports × 5 screens)**.

## 5. Emulated vs real testing (§37 honesty)
- **Emulated (executed)**: all 19 responsive viewports (CDP device metrics), the 390×844 acceptance suite, 12 screenshot frames (desktop 1920, ultrawide 3440, Android 390×844, iPhone 393×852, 320×568, landscape 844×390, tablets 820×1180/1180×820/iPad 1024×1366, Android TV 1920×1080).
- **Not tested on physical hardware** (never claimed): real iPhone Safari, iPad Split View, Samsung Internet, Android WebView, physical Android TV remotes, installed PWA on device.

## 6. Bugs discovered & fixed during this work
| ID | Description | Fix |
|---|---|---|
| AU-01 | Headless Edge clamps `--window-size` to ~504px — every phone screenshot was being scaled/cropped (looked like a clipped 5th nav item) | capture driver renders the app in an exact-size iframe inside the clamped window; `--verify` reports live geometry (`count:5 vw:390 … W74` = all fit) |
| AU-02 | Bottom-nav flex items didn't equalize at phone widths | `flex:1 1 0 !important; min-width:0; max-width:20%` + ellipsized labels + a regression assertion that all 5 fit |
| AU-03 | Old `paintContinueRow` had a permanent remove button and opened details only (no resume) | landscape cards + explicit resume + overflow menu with undo; QA lock 139 re-anchored to the new contract |

## 7. Performance
- Carousel: ≤6 slides, lazy images except the first (fetchpriority=high), transforms/opacity-only motion (150–220ms), zero second timers (shared hero rotation), no motion under reduced-motion/Lite.
- Continue Watching: lazy 16:9 art, single DOM write per shelf paint, one shared `#auMenu` instance (no per-card menus).
- Filter sheet: pure CSS display toggle; no re-fetch until the user applies filters (existing behavior preserved).

## 8. Known limitations / remaining work
- Desktop editorial **mosaic** (§4's complementary smaller featured cards) — the spotlight + hero is retained this pass; the companion-card composition is the next desktop iteration.
- §19–22 per-category curated shelves (New Seasons, Seasonal Anime, Hidden Gems…) — the rows exist via the shared shelf system; category-specific curation is the follow-up.
- Advanced search (§27 suggestions/actor/studio search) — the redesigned search field + overlay shipped earlier; full suggestion search is queued.
- Studio tile logos are text-forward tiles this pass (authorized logo artwork pending).
- Watch Party mobile sheet restyle (§32) — functionality preserved; restyle queued.
