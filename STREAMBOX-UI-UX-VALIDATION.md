# STREAMBOX UI/UX VALIDATION

Date: 2026-12-04 · Build 254 · Evidence: `test-artifacts/screenshots/` (16 real captures — states verified textually against the live DOM before each capture; zero mockups).

## Screenshots (actual application captures)

| File | Shows | State source |
|---|---|---|
| `01-lobby-desktop.png` / `10-lobby-mobile.png` | landing: branding, Create/Join, Recent Party | real UI |
| `02-create-desktop.png` | create flow + Watch Together / Keep Playing policy | real UI |
| `03-room-desktop.png` | viewing room: video + dock (Chat) | **real room, real second participant, real chat message** |
| `04-room-people-desktop.png` | people cards: initials, roles, readiness, host menu | real room |
| `05-room-sync-details.png` | sync chip + expandable real diagnostics | real room |
| `06/07` | mobile portrait + landscape | real room |
| `08-room-tablet.png` | tablet | real room |
| `09-room-tv-1080p.png` | TV 10-foot presentation | real room (tv-mode class) |
| `11-loading-state.png` | "Joining the party" + Cancel | real state card (status=connecting) |
| `12-error-state.png` | "Couldn't join" + Back to lobby | real state card (real error text) |
| `13-reconnecting-state.png` | "Reconnecting to your party" + Cancel | real state card (status=reconnecting) |
| `14-cinema-mode.png` | cinema mode over a real room | real enterVideoFs |
| `before-room-desktop/mobile.png` | pre-redesign modal (build 250) for comparison | real old build |

Verification method: `node tools/party20-shots.js --verify` asserts on the live DOM (8/8): panel open, dialog fits viewport with own scroll, dock open, real guest rendered, real chat rendered, honest sync label, room title, in-room. The room captures run against a **real local party-server** with a real second participant — no fabricated data.

## Responsive layout findings

- 320→3840 suite: **0 failing screens** (no horizontal overflow, overlays fit, touch targets ≥40px with compact-target notes).
- Dialog fit regression (the reported "can't see top/bottom buttons"): root cause = sizing via `max-h-[88vh]`, an arbitrary utility absent from the prebuilt `tailwind.css`; fixed with self-sufficient CSS (`max-height:min(88dvh,860px)` + own scroll + sticky header) and locked (QA 180).
- One-card-at-a-time lobby (density): verified create/join disclosure + door-correct card (openMode).
- Ultrawide: dock is a fixed 320px column beside a flexible video column (flex, not stretched aspect); 3440/3840 verified by responsive suite.

## Accessibility findings

- Focus-visible outlines on all party controls; `role="tablist"/"radio"/"alert"`, `aria-selected/checked/labelled` on tabs, policy radios, icon buttons.
- Status never color-only (chips carry text + dot shape); destructive actions confirmed (Remove participant, End Party).
- `prefers-reduced-motion` kills transitions/animations; `body.calm` (Lite) disables reaction flights.
- Touch targets ≥42px mobile / ≥52px TV.
- **Remaining a11y notes (P3, documented):** screen-reader live-region announcements for chat arrivals are not implemented (chat is readable in DOM order); TV dialog focus return follows the existing focus grid but has not been verified on hardware.

## Interaction defects found & fixed (this audit)

- **QA-01 (P1 security)**: participant names inlined into `onclick` (HTML-entity decode defeats quote escaping in attributes) — fixed to id-only handlers; hostile-name regression test proves no execution.
- **QA-02 (P2)**: panel "New Messages" indicator dead — now driven like the dock's.
- **QA-03 (P3)**: panel composer missing Enter-to-send — added + tested.
- **QA-04 (P2)**: standalone repaints didn't sync room/lobby visibility — presentation layer now owns its surfaces.

## Visual defects found & fixed

- Panel overflow/clipping (fixed earlier in the chain, re-verified now via the fit assertion).
- Dead-spinner state card hiding all forms (fixed earlier in the chain, re-verified with the dead-spinner regression phase).

## Interaction stability (machine-verified)

`tools/party-ui-regression.js` **37/37**: every UI interaction (open/close panel + dock, tabs, rail, chat, reactions, cinema, resize storms) sends **zero playback commands** and never recreates the player (`contentWindow` identity asserted throughout).
