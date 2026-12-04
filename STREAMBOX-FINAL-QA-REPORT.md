# STREAMBOX FINAL QA REPORT

Date: 2026-12-04 · Source tested: `main` @ 2e02842 (build 253) → this release **254** / wrapper **3.15 (52)**
Audited: Cross-Platform Playback Reliability, Watch Party Synchronization Overhaul, Watch Party 2.0 UI Redesign.

## Executive summary

The three prior implementations were treated as unverified and attacked: every previously reported bug was actively re-reproduced, the full regression corpus was re-run, and exploratory testing focused on the newest (highest-risk) surface — the Watch Party 2.0 UI. **Four application-owned defects were discovered in the redesign (1× P1 security, 2× P2, 1× P3), all root-caused, fixed, and pinned by new regression assertions.** The previously reported P0/P1 bugs (blank player, auto-resume, expand/minimize loop, dead spinner, panel overflow) were re-tested and remain fixed under automation. The complete suite is green: 251 behavioral assertions + ~180 static invariants + 14 responsive viewports + 7 network profiles.

**Release recommendation: CONDITIONALLY READY** — every automation-available criterion passes; physical-device matrices (iOS Safari, Samsung Internet, Android TV D-pad sessions, 30–120min hardware soaks, cross-device party combos) remain explicitly unverified and are listed as checklists.

## Test environments (honest labels)

| Environment | How tested |
|---|---|
| Desktop web (Chromium engine) | **Real execution** — headless Edge (Chromium) driving the real production `index.html` over real HTTP + real WebSockets against the real party server |
| Firefox / Safari / Samsung Internet / iOS Safari | **NOT TESTED** — no such engines on this machine; manual checklist |
| Phones/tablets | **Emulated viewports** (320→3840) + layout/toolbars simulated via resize/orientation storms; NOT physical hardware |
| Standard + Lite APK | **Built** (CI, both flavors) + code-audited; NOT runtime-installed on hardware |
| Native Android | **Built** (Gradle BUILD SUCCESSFUL) + code-audited; NOT runtime-tested |
| Android TV / Google TV | **Static inspection + captured TV layout** (10-foot CSS, remote focus paths); NOT D-pad hardware |
| Party backend (Node + PartyHub DO) | **Real execution** (89 unit tests, live deployed hub probes) |

## Previously reported bugs — reproduction & status

| ID | Symptom | Re-test method | Result |
|---|---|---|---|
| BUG-001 | Blank player / cloud icon | playback-regression dead-man scenarios (provider never signals → actionable card; Retry restarts) + live hub/provider probes | **STILL FIXED** (the cloud icon is the provider's own error page — surfaced honestly now) |
| BUG-002 | Playback resumes after manual pause | playback-regression 120s pause-hold soak with recovery storms, stale events, visibility flips, resize storms | **STILL FIXED** — zero unauthorized resumes/reloads |
| BUG-003 | Mobile expand/minimize loop | 40× resize/orientation/fullscreen storms + double-tap coalescing + duplicate-event debounce | **STILL FIXED** — zero player churn, one transition per press |
| BUG-004 | Playback after leaving | NEW phase: leave → 6s watch → zero playback commands, view left behind | **STILL FIXED** (now pinned by test) |
| BUG-005 | Unresponsive controls | click-test 15/15 doors + party-ui 37/37 (every party control wired + hostile-name click) | **STILL FIXED** |
| WP-DS | Watch Party dead spinner | party-ui dead-spinner phase (failed attempt → card+Cancel; hung → 15s error; Back to lobby) | **STILL FIXED** |
| WP-FIT | Party panel clipped | verify fit assertion (panel rect ≤ viewport, own scroll, sticky head) | **STILL FIXED** |

## Newly discovered bugs (this audit)

| ID | Sev | Where | Root cause | Fix | Regression |
|---|---|---|---|---|---|
| QA-01 | **P1 security** | `index.html` dock people menu (PARTYUI.paint) | The remove-participant button inlined the participant NAME into `onclick="PARTYUI.kick('id','NAME')"`. HTML attribute entities decode **before** the inline JS parses, so `escapeHtml`'s `&#39;` protection does not apply inside the attribute — a crafted 24-char participant name (e.g. `x');window.__pwned=1;//`) breaks out of the JS string. Reflected JS-injection surface via room participant names | The handler now receives the **id only**; the name is resolved at click time from real state (no user data in executable contexts) | party-ui-regression: hostile name renders, handler is exactly `PARTYUI.kick('pX')`, click executes **nothing** |
| QA-02 | P2 | panel chat (`#partyNewMsg`) | The panel's "New Messages" indicator was never driven by any code path (dead UI) | `afterChat()` now drives **both** surfaces (dock + panel) | regression: both indicators drive from real overflow geometry |
| QA-03 | P3 | panel composer | No Enter-to-send in the panel (dock had it; panel didn't) | `PARTYUI.panelKey` wired to the panel input | regression: spy captures the submitted text on Enter |
| QA-04 | P2 | PARTYUI.paint | Standalone repaints (watchdog/cancel/openDock) never synced `#partyRoom` visibility (relied on engine paint) — a room could stay visually "lobby" until the next engine event | Presentation layer now owns its surface visibility | regression: room pane renders in the people/chat assertions (sh=296) |
| QA-05 | P3 (tooling) | party-perf-probe | The leak metric counted one-time first-render cost as growth and timed one-shot timers as leaks | Metrics corrected to steady-state growth + settled timer count (metrics honesty) | probe now proves: first-render 80 nodes, **steady growth 0 over 30 cycles**, timers 32→1 |

## Actual test results (all executed)

| Suite | Result |
|---|---|
| `node tools/qa.js` | **0 failures** (~180 invariants; locks 175–180 cover modal, party authority, blank player, fullscreen bounds, WP 2.0 presentation, dead-spinner escapes) |
| `node tools/party-ui-regression.js` | **37/37** (UI-contract: zero playback commands from UI, player identity, honest sync states, dead-spinner paths, XSS probe, Enter-to-send, indicators) |
| `node tools/playback-regression.js` | **24/24** (120s pause-hold soak, blank player, fullscreen lifecycle, geometry, BUG-004 disposal) |
| `node tools/party-sync-regression.js` | **18/18** (join/late-join/seek/scrub/duplicates/permissions/host transfer/reconnect/episodes/legacy/wait-modes/frozen timeline) |
| `node tools/party-latency-matrix.js` | **7/7 network profiles** (20/100/250/500/1000ms + 2 jitter profiles) |
| `node tools/party-perf-probe.js` | **CLEAN** (steady growth 0 / 30 cycles; timers bounded) |
| `cd party-server && npm test` | **89/89** |
| `node tools/party-e2e.js` | **27/27** (drift median 0.002s localhost) |
| `node tools/click-test.js` | **15/15** |
| `node tools/responsive-test.js` | **0 failing screens** (320→3840) |
| `node tools/party20-shots.js --verify` | **8/8** (real-room DOM verification) |
| native `tools/qa.js` | **0 failures** |
| `backend/test-party-parity.mjs` | **26/26** |
| native Gradle `:app:assembleDebug` | **BUILD SUCCESSFUL** |

## Remaining issues

- **P2/P3: none open in application code.** All four discovered defects are fixed and pinned.
- **Not verifiable in this environment** (documented, not claimed): physical iOS/Android/TV runs; Firefox/Safari engines; 30–120min hardware soaks; true cross-device party combos; battery/thermal data.

## Release recommendation

**CONDITIONALLY READY.** No unresolved application-owned P0/P1; every automated acceptance criterion in §27 passes with executed evidence; the outstanding items are physical-device verification (exact checklists in the platform matrix and Watch Party reports).
