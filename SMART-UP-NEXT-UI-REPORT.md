# SMART UP NEXT — UI REPORT

Date: 2026-12-05 · Build **258** · Screenshots: `watch-order-shots/` (18 real captures, mirrored in `test-artifacts/screenshots/`)

## Design direction

The new surfaces extend StreamBox's **Obsidian Glow** language: deep charcoal backgrounds (`#090D14`), midnight-blue elevated surfaces (`#141C2C` cards, `#1B2533`-equivalent via `rgba(255,255,255,.03–.06)` layers), the house teal accent (`#00F0B5`, tokens `--p-acc`), restrained gradients (artwork scrims only), thin `rgba(255,255,255,.1)` borders, and the existing radius scale. Artwork leads; chrome stays quiet — the video/player remains the primary element in every playback layout (the continuation section is a compact card stack in the info sidebar, never a competing hero).

## Design tokens used

`--p-bg #090D14` · `--p-elev #19232E`/`.03–.06` white layers · `--p-line rgba(255,255,255,.1–.15)` · `--p-acc #00F0B5` (primary actions, progress fill, active chips) · `--p-text #F4F7FA` · `--p-dim #9BA8BA` · `--p-warn #FBBF24` (upcoming badges) · success `#34D399` (watched ✓). New component classes live in one place (`.end-card/.end-btn/.end-prog/.end-*`) with `body.calm` (Lite) and `prefers-reduced-motion` overrides (no animation, no backdrop blur on Lite/TV where it hurts).

**Engineering note (found via screenshot evidence)**: the prebuilt `tailwind.css` lacks arbitrary utilities (`z-[96]`, `bg-[#090D14]`…) — the new overlays therefore carry `z-index`/background as **inline styles** (documented in-source). A first capture caught the collection page rendering *transparent* under the nav because of this; fixed and re-verified.

## Component architecture

| Component | Location | Notes |
|---|---|---|
| Continuation section (`#contSection`) | watch sidebar, below My List/Share/Watch Party (§16) | collection name, progress bar, order chips, Now Watching + Up Next mini-cards, Previous/Next, View Full Collection; TV variant = Continue the Series (progress, next episode/season/sequel, related chips) |
| Collection carousel (`#mCollSection`) | detail modal, below primary actions (§17) | horizontal poster rail with Selected/Watched/Up Next/Upcoming badges, years, order selector; series variant = Watch Order & Related chips |
| Collection page (`#collView`) | full-screen page (§18) | backdrop header, stats (released/upcoming), progress, Continue Franchise / Watch from Beginning, order + Main Story/Complete scope chips, poster grid (lazy, paginated +24) |
| End screens (`#endScreen`) | cinematic overlay (§22–25) | variants: Movie Completed (next movie card + progress), Episode/Season Completed, Continue the Story (verified sequel), Series Completed vs All Released Episodes Watched, Upcoming (date info, never a play button), standalone honesty, Collection Completed |
| Settings block | Settings → Playback (§26) | 6 continuation toggles + countdown ladder (5/10/15/30/Manual) |

## Screenshots (real captures — the real app, real engine, real TMDB artwork)

| # | File | Shows |
|---|---|---|
| 01 | `01-desktop-movie-playback-collection` | player page + Franchise Collection section (progress, order chips, prev/next) |
| 02 | `02-desktop-movie-details-collection` | details modal: franchise carousel with Selected badge, years, progress, View Full Collection |
| 03 | `03-desktop-movie-end-screen` | Movie Completed end screen: next movie card (real poster), progress, Watch Next / View Full Collection / Replay / Not Now |
| 04 | `04-desktop-anime-watch-order` | anime details with Watch Order & Related chips (verified sequel chain) |
| 05 | `05-desktop-kdrama-episodes` | K-drama details/episode list with watched/up-next markers |
| 06 | `06-desktop-collection-page` | full collection page: 6 real posters incl. prequels (2023/2026), Story Timeline available, Recommended locked, scope chips |
| 07 | `07-desktop-series-page` | series page: seasons grid, related titles |
| 08 | `08-desktop-season-completed` | Season Completed + Continue to Next Season |
| 09 | `09-desktop-franchise-completed` | Collection Completed + Rewatch / View Full Collection |
| 10 | `10-watch-party-next-content` | Watch Party guest: "Waiting for the host" end state |
| 11–13 | `11-mobile-movie-collection`, `12-mobile-movie-end-screen`, `13-mobile-landscape-end-screen` | phone portrait + landscape end screens (readable, usable, safe-area aware) |
| 14–15 | `14-tablet-portrait-collection`, `15-tablet-landscape-playback` | tablet layouts at 820×1180 / 1180×820 (grids adapt by width, not device names) |
| 16–17 | `16-android-tv-collection`, `17-android-tv-up-next` | tv-mode 10-foot rendering (larger type, scaled buttons, focused primary) |
| 18 | `18-mobile-details-collection` | mobile details carousel |

Capture honesty: the CI machine's browser cannot reach the TMDB proxy (its CORS allows only the production origin — verified via response headers), so `tools/watch-order-shots.js` serves the **same verified API payloads as fixtures** and the app runs its real code paths against them (real artwork URLs, real release dates). The live site talks to the real API directly. The tool's `--verify` mode self-reports live state textually so nothing is judged by pixels alone.

## Accessibility findings

- All cards carry `aria-label`s (title + year + watched/up-next/upcoming state); states use **text + icon + color**, never color alone.
- End screen: `role="dialog"`, `aria-live="polite"` countdown, primary action focused after open (**focus never triggers playback**), Cancel always reachable in one tap; TV remote flow verified in tv-mode captures (large targets ≥52px, visible focus rings via `:focus-visible`).
- Disabled states are real `disabled` buttons with `aria-disabled` (locked order chips carry a title explaining why).
- Reduced-motion: end-screen entry animation and button transitions disabled under `prefers-reduced-motion` and `body.calm` (Lite).
- Touch targets: 42–48px buttons on mobile; chips ≥36px height with padding.
- Contrast: teal-on-dark and white-on-dark pairings match the existing house palette (WCAG AA-oriented); muted gray text is reserved for secondary metadata.

## Known UI limitations

- Recommended Order chips render disabled ("No verified recommendation") until curated sources exist — deliberate honesty over fake options.
- Native app screens are out of scope for this release (documented in the QA report).
- iPad Split View / physical TV captures remain emulation-based (labeled PASS-E / NOT TESTED where applicable).
