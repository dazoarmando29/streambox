# WATCH PARTY 2.0 REDESIGN REPORT

Date: 2026-12-04 · Build **251** / wrapper **3.00 (49)** · Branch `stability/party20-ui`
Screenshots: `party20-shots/` (12 real captures — the UI states were verified textually against the live DOM before each capture, see "Screenshot verification").

## 1. Existing interface audit (what was there)

The pre-redesign Watch Party UI was a single 560px modal (`#partyPanel`) with three stacked sections: a lobby (name + create box + join box), a room view (title/code/actions/people chips/host toggles), and a chat list with a composer. Measured problems from the source and the shipped build (captured in `party20-shots/before-*.png`):

- **One surface for everything.** Landing, creation, joining, room management and chat all competed in one scrolling modal — creating or joining took visual scanning, not one glance.
- **Flat, generic styling.** Solid `#131B2C` slab, `bg-white/10` pill soup — the "generic design" class the Settings redesign already retired.
- **Video-last layout.** The room UI was an overlay *covering* the video instead of living beside it; no desktop sidebar; mobile users scrolled a tall modal over their player.
- **Technical sync language.** The status pill printed `FULL SYNC · 12ms · +340ms` — raw caps and numbers instead of states a human understands.
- **People = anonymous chips.** No avatars/initials, no readiness semantics beyond a health word, no role clarity, host actions as bare glyphs without confirmation.
- **Chat bare-bones.** No grouping, no timestamps layout, system rows mixed in without hierarchy, full auto-scroll even while reading history (partial: near-bottom check existed).
- **Error/loading states thin.** `lastError` text only; no structured states for joining/reconnecting/waiting.
- **No reactions surface** despite the backend supporting real `react` messages since protocol v2.1.

## 2. UI/UX problems discovered (beyond the audit)

1. `sysMsg()` returned early when the panel was closed — **system messages were silently dropped** whenever the user closed the modal (fixed: dual-surface append).
2. The sync pill was the only place showing sync truth, and it lived in a modal you had to open (fixed: `#syncChip` in the player bar, visible in cinema).
3. Session/policy configuration had no policy concept in the create flow — `waitMode` (Watch Together / Keep Playing) existed server-side but was unlabeled checkbox ("Wait for everyone") only visible AFTER creating, to the host only (fixed: pre-create segmented policy with plain-language descriptions).
4. No resume affordance after a reload despite the seat-token rejoin protocol (fixed: privacy-safe Recent Party card — code + room name only, never passwords or chat).
5. Boot failures in the presentation layer were invisible (discovered while building: an engine-export mismatch (`PARTY.state` duplicate key) silently killed the whole UI block). Fixed both the root cause and the *observability*: a load-time error breadcrumb (block 1) now records the first uncaught error + line.

## 3. Design direction

Video-first social viewing in StreamBox's Obsidian Glow language: restrained glass and borders over glow, one accent family, 8px spacing, compact chrome, big video. Discord-grade participant clarity, Teleparty-grade simplicity for join/create, Apple TV-grade hierarchy for the dock, YouTube-grade control stability. No copied branding.

## 4. Design tokens (`:root` in `#party20CSS`)

| Token | Value | Use |
|---|---|---|
| `--p-bg` | `#090D14` | app background |
| `--p-bg2` | `#111923` | secondary surface (dock, cards) |
| `--p-elev` | `#19232E` | elevated surface (notifications) |
| `--p-line` | `#283544` | borders |
| `--p-acc` | `#00F0B5` (house teal; brief's `#55DFB5` deliberately not adopted — identity preserved) | primary accent |
| `--p-acc-soft/-line` | `rgba(0,240,181,.14/.32)` | accent fills/borders |
| `--p-text` / `--p-dim` | `#F4F7FA` / `#9BA8BA` | primary/secondary text |
| `--p-ok/warn/err` | `#34D399` / `#FBBF24` / `#F87171` | status |
| radii | 8/12/16/22px | controls/cards/dialogs |
| motion | 100–250ms, transform/opacity only | reduced-motion + `body.calm` honored |

The brief's neutrals (`#090D14/#111923/#19232E/#283544/#F4F7FA/#9BA8BA`) match the house palette and were adopted verbatim; the single intentional deviation is the accent hue (identity rule).

## 5. Component architecture

- **`PARTY` (engine, unchanged owner)** — room state `S`, protocol sends, sync math. Extensions are read-mostly exports: `state`, `adapter`, `chatList`, `expectedPos/rttMs/driftMs/proto/status/loadGen`, plus three action wrappers (`sendSettings/sendRole/sendKick`) so the UI never touches `send` directly.
- **`PARTYUI` (new presentation layer)** — dock, tabs, sync-state truth machine, people cards, chat renderer, reaction bar, resume, state cards, policy segmented control. Zero playback verbs; every action goes through `PARTY.*`.
- **Sync-state machine** (honest by construction): `Connecting → Reconnecting → Preparing playback → Waiting for everyone → Paused by host → Buffering → Catching up → Synced / Synced (partial) → Limited sync → Sync status unavailable`. "Synced" is emitted **only** when a measured drift sample (`S.lastDrift`) is inside ±1.5s — connection success is never presented as synchronization proof. Expandable details show only real values (RTT, measured drift, capability, protocol generation, room seq, session, player generation) with "Unknown" where unobservable.
- **Surfaces**: `#partyPanel` (landing/create/join/lobby/room modal), `#partyDock` (viewing-room sidebar: Chat | People | Room), `#syncChip` (player bar), `#partyState` (loading/error cards), `#partyResume` (recent room).

## 6. Desktop implementation

Three regions: compact watch header (existing), the video column (untouched), and a 320px collapsible social sidebar (`#partyDock`) that docks beside the video (`#watchGrid.party-layout` flex). The dock collapses to a 56px icon rail or closes entirely; closing restores the info column. The player DOM node is never recreated by any dock action (asserted: `contentWindow` identity before/after every UI interaction). Cinema mode hides the dock (video is the experience) while `#syncChip` stays in the bar. Verified at 1280–3840 widths by the responsive suite.

## 7. Mobile implementation

Portrait: the dock stacks full-width below the video (tabbed, capped heights, persistent composer). Landscape: same dock, tighter caps. The video container is the existing stable 16:9 box — chat/keyboard interactions never touch its geometry (asserted through resize storms: zero player churn, zero playback commands). Touch targets ≥42–48px throughout; safe-area padding retained; no horizontal overflow (responsive suite: 0 failing screens at 320→3840).

## 8. Android Standard / Lite

Both wrap the same site. Standard keeps full motion; Lite (`calm=1`) suppresses reaction flight animations (`body.calm .p20-reactfly{animation:none}`) and slows the spinner; no blur added beyond the existing dialog treatment. The WebView multi-window block (from the popup overhaul) still guarantees zero ad tabs.

## 9. Android TV / Google TV

`.tv-mode` presentation: 10-foot typography, 52px targets, no blur, the dock becomes a right-edge overlay drawer (z-82) opened from the player bar's Party button (`#ctlPartyBtn` — remote-reachable through the existing focus grid). All controls are buttons in the existing D-pad focus system with `:focus-visible` rings; no hover dependencies; Back/Escape semantics unchanged. Room code is displayed large for phone joins.

## 10. Accessibility

WCAG 2.2 AA-minded: text tokens chosen for contrast on their surfaces; visible `:focus-visible` outlines on every control; `aria-label`/`aria-selected`/`role` on tabs, radios and icon buttons; status never color-only (every chip carries a text label + dot shape); destructive actions confirmed (Remove participant, End Party); `prefers-reduced-motion` kills all transitions/animations; disabled states are explicit.

## 11. Performance

Presentation paints are throttled (120ms coalescer for chat updates), chat re-render keyed by message count+id hash (no churn), DOM kept small (dock renders only its active pane), no continuous animations, no layout reads on sync messages beyond the paint, and **no playback commands or player recreation from any UI interaction** (machine-verified).

## 12. Before-and-after screenshots (`party20-shots/`)

| File | Shows |
|---|---|
| `before-room-desktop.png` / `before-room-mobile.png` | the shipped pre-redesign modal room UI (build 250, same real room flow) |
| `01-lobby-desktop.png` / `10-lobby-mobile.png` | new landing: branding, one-glance Create/Join, Recent Party |
| `02-create-desktop.png` | create flow with Watch Together / Keep Playing policy |
| `03-room-desktop.png` | desktop viewing room: video + dock (Chat) beside it |
| `04-room-people-desktop.png` | participants: initials, roles, readiness, host menu |
| `05-room-sync-details.png` | sync chip + expandable real diagnostics |
| `06-room-mobile-portrait.png` / `07-room-mobile-landscape.png` | mobile-first layouts |
| `08-room-tablet.png` | tablet |
| `09-room-tv-1080p.png` | TV presentation |

**Screenshot verification (no pixel guessing):** every room capture runs the *real* flow against a *real* local party-server with a real second participant ("Sam", a raw WebSocket client that creates the room "Friday Movie Night" and posts a real chat message). A textual verify pass (`node tools/party20-shots.js --verify`) asserts on the live DOM: **7/7 PASS** — panel open, dock open, real guest rendered, real chat rendered, honest sync label, room title, in-room. Captures then show those exact states (all 10 shots have distinct content sizes).

## 13. Changed files

| File | Why |
|---|---|
| `index.html` | `#party20CSS` design system; redesigned `#partyPanel` (landing/policy/room); new `#partyDock` + `#syncChip` + `#partyState` + `#partyResume`; `PARTYUI` presentation module; `PARTY` read-mostly exports + action wrappers; `sysMsg` dual-surface fix; `paintChat`/`paint` hooks; boot error breadcrumb (block 1) |
| `tools/party-ui-regression.js` | NEW: 25-assertion UI-contract suite (zero playback commands from UI, player identity, honest states) |
| `tools/party20-shots.js` | NEW: real-room screenshot capture + textual verify mode + before-capture |
| `tools/qa.js` | Lock 180 pins the presentation contract (tokens, surfaces, drift-gated "Synced", engine composition, no fake progress) |
| `party20-shots/*.png` | 12 captured screenshots (before + after) |
| `_scratch/before/*` | the shipped build's files for the before-captures (local only, not committed) |

## 14. Regression test results (all executed after the redesign)

| Suite | Result |
|---|---|
| `node tools/qa.js` | **0 failures** (locks incl. new 175–180) |
| `node tools/party-ui-regression.js` (NEW) | **25/25** — UI actions send ZERO playback commands; player instance identical through dock/tabs/chat/reactions/cinema/resize; honest sync chip |
| `node tools/party-sync-regression.js` | **18/18** (sync matrix unchanged) |
| `node tools/playback-regression.js` | **22/22** incl. 120s pause-hold soak |
| `node tools/party-e2e.js` | **27/27** (drift median 0.002s) |
| `node tools/click-test.js` | **15/15** (party doors, Escape z-layering, focus return) |
| `node tools/responsive-test.js` | **0 failing screens** (320→3840) |
| `node tools/party20-shots.js --verify` | **7/7** real-data DOM verification |

The brief's 25 required UI scenarios map as: create (02 + ui-suite), join by code (ui-suite + e2e), invite link (`partyCopyInvite` unchanged + click-suite doors), password room (e2e party features), lobby (01 + ui-suite), start playback (e2e), chat open/close + sidebar collapse + tab switch (ui-suite), mobile keyboard/rotation (responsive + playback resize storms), fullscreen + cinema (ui-suite 7 + playback-regression), participant status (04 + verify), room settings (ui-suite policy/setCtl), host play/pause/seek (sync-regression SC-05–08 + e2e), buffering (SC-40 wait modes + e2e slow client), reconnection (SC-23/24), host transfer (SC-33), late join (SC-03/04), player recreation (playback-regression), episode changes (SC-29/30), TV remote navigation (TV presentation captured in 09; physical D-pad run in checklist), leaving/returning to solo (SC-36/37 + playback-regression), ending a party (party.test), long mixed sessions (120s soak; 30–120min device runs in the audit checklist).

## 15. Build results

- Web QA gate: 0 failures; all 3 inline script blocks compile.
- Wrapper Gradle flavors build in CI (`android-apk.yml`) — Standard + Lite → `latest` + `apk-v3.00` (versionCode 49).
- Screenshots: 12/12 captured with real data.

## 16. Deployment prerequisites & rollback

- No migration: pure presentation + read-mostly exports; protocol unchanged (v2.1 live).
- Rollback: revert this merge on `main` (site redeploys from the branch); APK rollback via `apk-v2.95` assets; the before-capture proves build 250 remains a clean fallback.

## 17. Remaining limitations

- **Physical device runs (checklist, not claimed):** iPhone Safari keyboard behavior, real Android TV D-pad sessions, 30–120min mixed-platform sessions, real two-device drift over cellular — the manual checklist from `WATCH-PARTY-COMPREHENSIVE-STABILITY-AUDIT.md` §6 applies to this UI layer too.
- **Reactions flight animation** is a lightweight DOM effect (no canvas) and is disabled for Lite/reduced-motion — richer effects were deliberately refused (stability priority order).
- **"Synced (partial)"** is the honest ceiling for partial-capability players (VidRift class); coordinated-only servers show "Limited sync".
- The dock's People pane shows measured health only where peer reports provide it; where a client can't report position, its chip shows the last real state or "Unknown" — never invented drift.
