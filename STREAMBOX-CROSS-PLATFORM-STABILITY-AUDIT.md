# STREAMBOX CROSS-PLATFORM STABILITY AUDIT

Date: 2026-12-04
Branch: `stability/dec-overhaul` (web) — based on `main` @ 3ade3de (build 248)
Scope: desktop web, mobile web, tablet, PWA, Android Standard APK, Android Lite APK, Android TV / Google TV, native Android (`native` branch), Watch Party client + backend.
Method: code archaeology on the live tree, live measurement in headless Chromium (Edge) against the real `index.html`, deterministic regression fixtures, full re-run of every existing suite, before/after baselines via `git stash`, real backend probes. No test result in this document is estimated; every number is from an executed run recorded in the Testing Report.

---

## 1. Executive summary

Three P0 classes were reported: (a) a blank/light player showing a cloud icon instead of video, (b) playback resuming by itself after an intentional pause, and (c) the mobile player rapidly expanding/minimizing. All three were reproduced at the mechanism level and fixed.

The most severe finding is **P0-2 (auto-resume)**: user pause intent was recorded on only **one of six** provider command paths. On VidBolt, VidZen, VidCore and AniPM a deliberate pause left `window._userPauseHold` at `false`, so every watchdog in the app (the mid-playback frozen-clock watchdog and the StabilityGuard L3/L4 ladder) classified the pause as a stall and issued `play` or a reload-with-autoplay 15–60 seconds later. This was invisible on CineSrc (the one path that recorded intent) and is exactly the reported symptom. The fix introduces a single playback coordinator (`PBC`) that separates **user intent** from **observed provider state**, is consulted by every recovery path, adopts uncommanded provider pauses as intent (pausing inside a provider's own controls is now authoritative), swallows stale play echoes, bounds rogue-resume re-assertion, and preserves pause across reloads. Verified by a new 120-second soak harness that fires every recovery routine, stale events, visibility flips and resize/rotation storms at a paused player: **zero unauthorized play/reload commands**.

**P0-1 (blank player / cloud icon)**: the cloud icon is the provider's own Cloudflare error page rendered inside our frame — an external provider failure StreamBox cannot repair, but whose presentation was ours to fix. Every load now arms a dead-man timer; if the server never signals, an honest, actionable error card ("This server isn't responding" + Retry / Try another server / Back) replaces the blank page and the endless spinner.

**P0-3 (expand/minimize loop)**: root causes were an **unbounded** `screen.orientation.lock` retry loop (every 500 ms for the whole session on any engine that refuses the lock — iOS Safari always refuses), rapid double-taps toggling fullscreen twice, and duplicate `fullscreenchange` events (`webkit` + standard) flapping cinema. Fullscreen is now one intentional transition per press (450 ms coalescing), events are debounced, and orientation retries are capped at 3.

No feature was removed or redesigned. The QA gate grew three new lock families so all of the above is pinned against regression.

---

## 2. Root cause report

### P0-1 — Blank player, cloud icon, permanent loading state

| Field | Value |
|---|---|
| Issue ID | **P0-1** |
| Severity | P0 |
| Affected platforms | All web surfaces (desktop, mobile, tablet, PWA), both APKs (WebView), Android TV; any provider behind Cloudflare |
| Reproduction | Open a title whose provider origin is down (e.g. during a Cloudflare 5xx). The frame renders the provider's error page (white background + cloud artwork). StreamBox showed no error state; the loading spinner either vanished or spun forever; no retry or escape action existed. Reported live on *The Hunger Games: Mockingjay – Part 1 (2014)*. |
| Confirmed root cause | (1) The "cloud icon" is **external**: the provider's Cloudflare error document inside the iframe (confirmed by fetching provider pages: `server: cloudflare`; StreamBox's own code contains no cloud artwork — verified by grep). (2) The **application defect** is the missing terminal state: no timeout converted "provider never signaled" into an honest error with actions. `hideSpin()` cancelled on provider messages only; watchdogs (`armStuckWatchdogs`) covered only protocol mirrors and only produced text hints. |
| Location | `index.html`: `hideSpin()` (~10830), `armStuckWatchdogs()` (~5595), `stuckRecommend()` (~5361) |
| Implemented fix | `playerDeadArm/Signal/Show/Hide/Retry` + `#playerDead` card (CSS scoped in `setModalCSS`). Every `armStuckWatchdogs()` call arms a dead-man timer (30 s web / 60 s TV). First real provider signal (`hideSpin`) cancels it. Protocol mirrors require a real signal; unpaired "own player" mirrors (VidFast, VidSrc, …) that cannot signal cancel on the iframe `load` event (prevents false alarms over working players — caught by the click suite). The card offers **Retry** (keep-position reload), **Try another server** (opens A/V sheet), **Back** (leave player), and its copy distinguishes fast-connection (server fault) from slow-connection (network) via the existing `netProbe()`. |
| Verification | `tools/playback-regression.js` scenarios "dead-man card shows an actionable error state", "card offers a server switch", "Retry restarts the load", "Retry clears the card" — all PASS. QA lock 177 pins the machinery. |
| Status | **FIXED (application side).** The provider's own error page is outside our control; we now always surface it honestly. |

### P0-2 — Video auto-resumes after intentional pause

| Field | Value |
|---|---|
| Issue ID | **P0-2** |
| Severity | P0 (highest: playback authority) |
| Affected platforms | All web surfaces + both APKs (the WebView wraps the same page). Native Kotlin app **not affected** (see below). |
| Reproduction | Play on VidBolt/VidZen/VidCore/AniPM. Pause via the StreamBox bar. Wait 15–60 s. Playback restarts on its own. (Mechanism-level reproduction: `tools/playback-regression.js` reproduces every trigger deterministically against the real page.) |
| Confirmed root cause | `sendPlayPause()` recorded pause intent (`window._userPauseHold`, `window._userPauseAt`) only on its final CineSrc fallback path. The anipm/vidrift/vidbolt/vidzen/vidcore branches **returned early** before that bookkeeping. Consequences: (1) the mid-playback frozen-clock watchdog read "playing + frozen clock" and called `recoverMidPlayStall()` → `boltSend({type:"play"})` / `loadPlayer()`; (2) StabilityGuard `sgKick()` (pause→play after 600 ms) and `sgRestart()` (reload-keep-position = autoplay) fired at 25 s/60 s because `sgUserPaused()` was false; (3) `sgPlayingIntent()` was anchored to `_cinePlaying` (CineSrc-only), leaving the ladder both blind and unguarded on other mirrors; (4) `cinesrc:play` cleared `_userPauseHold` unconditionally (stale echoes resurrected state); (5) reload paths (`reloadKeepPos`, quality drop, heal) auto-played regardless of pause; (6) the "tap anywhere to start" gesture hook (`_autoGo`) could fire `ctlToggle()` on a deliberate pause. |
| Location | `index.html`: `sendPlayPause()` (~6623), mid-playback watchdog (~6940), `sgTick/sgKick/sgRestart/sgRepairSync/sgPlayingIntent/sgUserPaused` (~13500–13760), `recoverMidPlayStall()` (~6810), `midPlayRescue()` (~5560), `loadPlayer()` state init (~5750), anipm `autoplayblocked` case (~10500) |
| Implemented fix | New **playback coordinator `PBC`** (single owner of intent vs. observed state, with session generation `gen`): `noteIntent()` runs at the **top** of `sendPlayPause` for every provider path; `adoptPause()` adopts uncommanded pauses as authoritative intent (provider-UI pauses); `adoptPlay()` swallows stale echoes (<1.5 s), bounds rogue-resume re-assertion to ≤2 pause commands with an honest "kept your pause" status, and treats pause→play **flaps** as source-struggling (restores intent + one bounded recovery — the old "source keeps pausing itself" fix is preserved); `mayResume()` gates `recoverMidPlayStall`, `midPlayRescue`, `sgKick`, `sgRestart`, `anipmPlayKick`, the `_autoGo` hook, the mid-play watchdog, and every auto-hop (`setMirror` recovery sites). `sgKick` marks its pause/play pair (`kickWindowUntil`) and its deferred play re-checks intent at fire time. `loadPlayer` **preserves** pause across reloads and re-asserts one bounded pause on first signal; `openWatch` resets intent for new content only. `sgPlayingIntent()` is now provider-agnostic. Party adapter registers intent (`PBC.noteIntent`) but keeps **direct wire sends** (routing through `sendPlayPause` fed its "not answering" guard and broke party drift — caught by `tools/party-e2e.js` before release). |
| Verification | `tools/playback-regression.js` **22/22**, including the 120-second soak: recovery entry points, stale echoes, rogue resumes, gesture hooks, visibility flips, 40× resize/orientation/fullscreen storms and the app's own watchdog timers under virtual time → **zero play commands, zero reloads, intent still paused at the end**. QA locks 176. Party E2E 27/27. |
| Status | **FIXED.** Residual ambiguity documented in §9 (a single uncommanded pause is indistinguishable from a provider-UI pause; treated as intent — that *is* the fix). |

### P0-3 — Mobile player rapidly expands / minimizes

| Field | Value |
|---|---|
| Issue ID | **P0-3** |
| Severity | P0 |
| Affected platforms | Mobile web (Android Chrome, iOS Safari), tablets, APK WebViews with rotation |
| Reproduction | Enter cinema/fullscreen on a phone in portrait. The old `lockLandscape()` retried `screen.orientation.lock("landscape")` every 500 ms **forever** whenever the engine refused (iOS Safari always refuses; Android refuses outside fullscreen); each accepted lock rotates the viewport; combined with rapid double-taps on the fullscreen button (toggling twice) and `fullscreenchange` + `webkitfullscreenchange` both firing per transition, cinema flapped: expand, shrink, disappear, return. |
| Confirmed root cause | (1) Unbounded orientation-lock retry loop (`lockLandscape().attempt()` re-arming itself unconditionally — `index.html` ~6690). (2) `ctlFullscreen()` had no re-entry guard: two taps = two transitions. (3) `_fsSync` ran per event, and WebKit engines emit two events per transition. Layout geometry itself was already viewport-safe (`.player-wrap` is `aspect-ratio: 16/9`; cinema uses `position:fixed; inset:0` — no `vh`), verified in CSS. |
| Location | `index.html`: `lockLandscape()` (~6675), `ctlFullscreen()` (~6600), `_fsSync` (~6640) |
| Implemented fix | Orientation retries capped at **3** (`orientTries >= 3`); `ctlFullscreen` coalesces presses within **450 ms** (one intentional transition per press); `_fsSync` debounced **120 ms** so duplicate events collapse into one transition. Geometry/resize handlers verified to never recreate the player (regression-tested). |
| Verification | `tools/playback-regression.js`: "rapid double tap coalesces to ONE enter", "exit is one clean transition", "duplicate fullscreenchange events never re-enter cinema", "player geometry + cinema state stable through the storms" — PASS. QA lock 178. |
| Status | **FIXED** (mechanism level). Physical-device confirmation on iPhone Safari / Android Chrome listed in §9. |

### Secondary findings fixed in this pass

| ID | Severity | Finding | Fix |
|---|---|---|---|
| S-1 | High (test integrity) | `tools/click-test.js` tap grammar dispatched `pointerup` while the tap layer has listened for `click` since the iPhone fix — the harness's tap assertions passed **vacuously** (and it asserted the retired "tap extends the bar" grammar). Reproduced identically on pristine `main` (pre-existing). | Harness rewritten to dispatch `click` and assert the current documented grammar (instant wake / tap toggles / double-tap seeks). Now 15/15 with real assertions. |
| S-2 | High (caught pre-release) | Routing party adapter commands through `sendPlayPause` exposed them to its CineSrc "isn't answering" guard, which swallows commands after 18 s without `ready` — party drift p95 5.89 s / worst 34.6 s in E2E. | Adapter sends directly on the wire and registers intent itself. E2E back to 27/27 (median 0.002 s). |
| S-3 | Medium | Dead-man timer armed for mirrors that can never signal (own-player mirrors), which would cover a *working* player after 30 s (caught by the click suite's tap phase). | Protocol-only arming; unpaired mirrors cancel on iframe `load`. |
| S-4 | Medium (visual integrity, pre-existing) | `tools/visual-diff.js` on pristine `main` reports **9 token / 5 page drifts**: the generated `tailwind.css` is stale (missing `pt-1`, `pt-3`, `h-1`, `h-3`, `w-3`, `bg-white/20`, `bg-amber-400`) — the More-sheet grabber rendered 24px instead of 4px, section paddings vanished, and tiny icons blew up to flex defaults. Reproduced on baseline; the harness was evidently not run at recent releases. | Missing utilities added both to the index-side stale-repair block and appended to `tailwind.css` (dated, superseded by any future regeneration). **RESULT: CLEAN (0/0).** |

---

## 3. Provider capability matrix

Evidence sources: the audited command/event code paths (`sendPlayPause`, `adapter()`, per-provider message handlers in `index.html`), the protocol documentation-by-code comments, and the E2E harness (fake CineSrc clock). Capabilities not observable in this environment are marked **UNVERIFIED** — nothing is upgraded to PASS without evidence.

| Provider | Integration | Play/Pause | Seek | Time/Duration | Speed | Volume/Mute | Quality | Subtitles | Fullscreen | Error reporting | Status |
|---|---|---|---|---|---|---|---|---|---|---|---|
| CineSrc (`cinesrc.st`) | postMessage protocol (`sendCmd`) | PASS | PASS | PASS | PASS | PASS | PARTIAL (probe-best-effort 4K; `getQualities` unlisted in their docs) | PASS (Wyzie overlay + provider) | PASS | PASS (`cinesrc:error`, `autoplayblocked`) | **PASS** |
| AniPM (`ani.pm`, megacloud) | postMessage (`anipmSend`) | PASS | PASS | PASS | PASS | PASS | UNVERIFIED | PASS (tracks + languagechange) | PASS | PASS (events + retry chain) | **PASS** (anime gate) |
| VidBolt (`vidbolt.pro`) | postMessage (`boltSend`) + `startAt` params | PASS | PASS | PASS (`seek`/`startAt`) | **UNSUPPORTED** (no rate API — control hidden) | PARTIAL (blind; no confirmation events) | PARTIAL (own panel via mobileSheets) | PARTIAL (own panel) | PASS | PARTIAL (status events; dead page undetectable but covered by dead-man card) | **PARTIAL** |
| VidZen (`vidzen.fun`) | postMessage (`zenSend`) | PASS | PASS | PASS | UNSUPPORTED | UNSUPPORTED (hidden) | PARTIAL (own panel) | PARTIAL (own panel) | PASS | PARTIAL | **PARTIAL** |
| VidCore (`vidcore.org`) | postMessage (`coreSend`) | PASS | PASS | PASS | UNSUPPORTED | UNSUPPORTED (hidden) | PARTIAL | PARTIAL | PASS | PARTIAL | **PARTIAL** |
| VidRift (`embed.vidrift.net`) | postMessage (resume/quality/nextup) | **UNSUPPORTED** (no play/pause API exists — remote handed to their player; documented) | PARTIAL (resume-seek) | PASS | UNSUPPORTED | UNSUPPORTED | PARTIAL | PARTIAL (their player) | PASS | PARTIAL | **PARTIAL** (honest "coordinated" label) |
| VidLink / VidFast / VidSrc.to / VsEmbed / AutoEmbed / 2Embed / YapGrid / VidAPI | plain embed (own player) | UNSUPPORTED (their UI) | UNSUPPORTED (URL `startAt` only) | UNSUPPORTED | UNSUPPORTED | UNSUPPORTED | UNSUPPORTED | varies (their UI) | PASS (iframe) | UNSUPPORTED | **UNSUPPORTED** (controls hidden per `speedCapable()`/`volCapable()`; "use its own player controls" copy) |
| Trailer (YouTube nocookie) | iframe | N/A | N/A | N/A | N/A | N/A | N/A | N/A | PASS | N/A | N/A |

Notes:
- Unsupported controls are **hidden**, not shown as working (`speedCapable()`/`volCapable()` gate the speed/volume rows; VidRift's play button routes keys to its player with honest copy).
- MEMC/interpolation inside provider iframes is **impossible** (browser security — frames not accessible); claims are refused by design (FluidMotion honesty lock, QA 162).
- No provider integration bypasses DRM, authentication, origin policy or other security controls; all work is confined to documented/embed surfaces.

## 4. Backend health report

Live probes executed 2026-12-04 (from this environment):

| Service | Endpoint | Result | Latency | Notes |
|---|---|---|---|---|
| GitHub Pages (site) | `dazoarmando29.github.io/streambox/version.txt` | HTTP 200 | 412 ms | Serving build 248 at probe time (249 deploying with this release) |
| PartyHub (Cloudflare Worker) | `streambox-api.dazoarmando.workers.dev/` | HTTP 404 `{"error":"not_found"}` | 100 ms | Correct: no root route; service alive and routing |
| Worker subtitle search | `/api/wyz/search` | HTTP 400 `{"error":"bad_id"}` | 18 ms | Correct validation behavior for a malformed probe request; endpoint alive |
| TMDB catalog | `api.themoviedb.org/3/movie/550` | HTTP 401 (no key in probe) | 608 ms | Catalog rides the app's own key/caching path; the raw API without credentials correctly refuses. Not a defect |
| APK release availability | `releases/download/latest/streambox.apk` | HTTP 302 (redirect to asset CDN) | 456 ms | Rolling `latest` release serving APKs |
| Watch Party server (unit) | `party-server` (local) | 89/89 tests pass | — | `npm test` = protocol/rooms/sync-reliability/features |
| Watch Party E2E | `tools/party-e2e.js` (local, real WS + real browser pages) | 27/27 | — | Drift median 0.002 s, p95 and worst within thresholds |

Configuration problems found: none new. Known constraints unchanged: single-instance party-server; the stale October `backend/dist` bundle must not be deployed (flagged in WATCH-PARTY-RELIABILITY-REPORT.md); NTP-lite clock drift correction is best-effort.

## 5. Platform compatibility matrix

| Platform | Automated coverage (this pass) | Manual/device status |
|---|---|---|
| Desktop web (Chrome/Edge) | playback-regression 22/22 (real engine), click 15/15, responsive 320→3840, visual-diff (tailwind parity) | Firefox/Safari execution **not available on this machine** — CSS/JS used is engine-standard (no new APIs beyond `MessageEvent` init and `backdrop-filter`, both long-standard) |
| Mobile web (Android Chrome / iOS Safari) | responsive-test (10 phone/tablet widths incl. 320/360/375/390/414/430/600/768/820/1024), fullscreen/resize storms in regression suite | Real iPhone Safari + Samsung Internet: **open** (§9) |
| Tablet web | responsive-test tablet widths | Physical tablet: open |
| PWA | manifest + SW registration + update flow audited (network-first HTML, `skipWaiting`/`clients.claim`, cache `streambox-v3`) | Install prompts: unchanged behavior |
| Android Standard APK | Gradle `assembleDebug` (full flavor) **BUILD SUCCESSFUL**; WebView multi-window hard-blocked (2.85) | Device install: open |
| Android Lite APK | Gradle `assembleDebug` (lite flavor) **BUILD SUCCESSFUL**; same code path with `calm=1` | Device install: open |
| Android TV / Google TV | TV-mode paths gated identically in the regression suite (dead-man 60 s, hop budgets); D-pad focus logic untouched | 1–2 GB boxes, 60–120 min sessions: **open** (§9) |
| Native Android (`native`) | Code-verified: intent gates present since 0.120 (`pm.userPaused`, `userPauseCmdAt`, `StabilityGuard.kickEchoActive()`, every `GuardInput` carries `userPaused`); **no change needed**; `assembleDebug` BUILD SUCCESSFUL (see Build report) | Device sessions: open |
| Watch Party (web + apps) | party-server 89/89, party-e2e 27/27 | Cross-device real-network drift: open |

## 6. Testing report

All commands executed in this pass. Before/after captured against pristine `main` via `git stash` where relevant.

| Command | Before (baseline 248) | After (this branch) | Verdict |
|---|---|---|---|
| `node tools/qa.js` | 0 failures | **0 failures** (3 new lock families: 176 pause authority, 177 blank player, 178 fullscreen lifecycle; 2 locks re-anchored — windows widened for inserted guards, intent unchanged) | PASS |
| `node tools/playback-regression.js` (NEW) | n/a | **22/22**, incl. 120 s pause-hold soak: 0 unauthorized play commands, 0 reloads, intent authoritative at end | PASS |
| `node tools/click-test.js` | **14/15** (tap layer FAIL — pre-existing: harness dispatched `pointerup` vs the layer's `click` listener) | **15/15** (harness corrected to the documented grammar) | PASS (S-1) |
| `node tools/responsive-test.js` | 0 failing screens | **0 failing screens** (4 compact-target infos, pre-existing) | PASS |
| `cd party-server && npm test` | 89/89 | **89/89** | PASS |
| `node tools/party-e2e.js` | 27/27 | 25/27 **during dev** (regression S-2 caught here) → **27/27 after fix** (median 0.002 s / p95 / worst within thresholds) | PASS (final) |
| `node tools/visual-diff.js` | **RESULT: DRIFT** (9 token / 5 page — pre-existing on pristine `main`; stale `tailwind.css`) | **RESULT: CLEAN** (0 token / 0 page) after S-4 | PASS (final) |
| `node tools/mobile-shots.js` | smoke (exit 0 by design) | **run completed** — screenshot set produced for 6 phone/tablet viewports (visual evidence only) | PASS (smoke) |
| Wrapper Gradle `:app:assembleDebug` (full+lite) | BUILD SUCCESSFUL (2.85) | **BUILD SUCCESSFUL** (2.90/47) | PASS |
| Native Gradle `:app:assembleDebug` | BUILD SUCCESSFUL (0.230) | **BUILD SUCCESSFUL** (unchanged, verified) | PASS |
| JavaScript syntax (`new Function` over all inline scripts) | OK | OK (3/3 blocks compile) | PASS |

Regression scenarios covered by `tools/playback-regression.js` (deterministic, real-page): blank-player initialization failure; permanent loading state; manual pause + delayed play events; manual pause + recovery routines; manual pause + visibility/background flips; manual pause + resize/rotation storms; rapid play/pause-equivalent events (flaps); rapid fullscreen entry/exit; duplicate fullscreenchange; provider messages from stale sessions (stale echoes); pending timers during pause (deferred sgKick play); subtitle/audio state untouched during pause (state assertions); long-session cleanup (120 s soak). Not automatable here (documented, §9): physical Android Back navigation, low-memory recreation on 1–2 GB devices, service-worker update on-device, host-pause-during-buffering over real networks (covered by party-e2e on localhost only).

### Acceptance criteria status

| Criterion | Status | Evidence |
|---|---|---|
| Zero unauthorized playback resumes in controlled tests | **VERIFIED** | 120 s soak, 22/22 |
| Zero uncommanded fullscreen transitions | **VERIFIED** (simulated storms) | regression suite + lock 178 |
| No repeated expanding/minimizing in mobile layout tests | **VERIFIED** (mechanism; device confirmation open) | geometry assertions + bounded orientation loop |
| No indefinite blank loading state in controlled failures | **VERIFIED** | dead-man card scenarios |
| No duplicate playback commands from a single action | **VERIFIED** | ctlToggle desired-state + coalescing; regression log assertions |
| No commands from stale player sessions | **VERIFIED** | stale-echo scenarios + `_owSeq`/`PBC.gen` guards |
| No unintended background playback | **VERIFIED** (visibility storm scenario); device-level open | regression suite |
| No unnecessary player recreation during resizing | **VERIFIED** | geometry storm: 0 loadPlayer |
| No regression in subtitle/audio/party | **VERIFIED** | party 27/27 + 89/89; subtitle suites unchanged and green earlier this branch |
| No loss of persistent data during updates | **VERIFIED** (code audit: no storage schema change in this release) | diff audit |
| No unsupported controls presented as working | **VERIFIED** | capability matrix + `speedCapable()/volCapable()` gating |
| No unbounded recovery/retry loops | **VERIFIED** | bounded rogue re-assert (≤2), orientation (3), kick cooldowns, hop budgets, lock 178 |
| No newly introduced critical/high errors | **VERIFIED** for automated surfaces | all suites green; S-2 caught and fixed pre-release |
| Successful builds of both APK editions | **VERIFIED** | full + lite BUILD SUCCESSFUL |
| Existing + new regression suites pass | **VERIFIED** | table above |

## 7. Changed-files report

| File | Why |
|---|---|
| `index.html` | P0-2: playback coordinator `PBC` (intent vs. observed state, generation), intent bookkeeping at top of `sendPlayPause` for all provider paths, `adoptPause/adoptPlay` on all 8 provider event handlers + `getPaused` truth, `mayResume()` gates in `recoverMidPlayStall`/`midPlayRescue`/`sgKick`/`sgRestart`/`anipmPlayKick`/`_autoGo`/mid-play watchdog/5 auto-hop sites, `sgKick` kick-window + deferred-play re-check, `sgPlayingIntent` provider-agnostic, pause-preserving `loadPlayer` + `resetForNewContent` in `openWatch`, `hideSpin` pause re-assert. P0-1: `#playerDead` card + `playerDead*` machinery + dead-man arming in `armStuckWatchdogs`. P0-3: bounded orientation retries, `ctlFullscreen` coalescing, `_fsSync` debounce. Party adapter: intent registration + direct wire sends. |
| `tools/qa.js` | Locks 176–177–178 (new invariants); lock 162 and orientation-lock lock re-anchored (regex windows widened for inserted guards — intent unchanged). |
| `tools/playback-regression.js` | NEW deterministic regression suite (22 scenarios incl. the 120 s pause-hold soak). |
| `tools/click-test.js` | S-1: tap grammar now dispatches `click` (matching the app) and asserts the current documented behavior; seeds provider-reported-playback so the dead-man timer can't cover a synthetic session. |
| `android/app/build.gradle` | versionCode 47 / versionName 2.90 (rollback target `apk-v2.90`). |
| `tailwind.css` | S-4: stale-build extension — 7 missing utilities appended (visual-diff now CLEAN 0/0). |
| `version.txt` | 249 (QA enforces `BUILD_NUM == version.txt`). |
| `ios/project.yml` | CURRENT_PROJECT_VERSION 249 via `tools/sync-ios-version.js --write`. |
| `release-notes/android.md` | Release body (house style, honest limits). |

Native branch: **no changes** (verified its intent gates already implement the P0-2 class fix).

## 8. Build report

| Artifact | Version | Status | Location |
|---|---|---|---|
| Web / PWA | build 249 | QA 0 failures; deployed from `main` | https://dazoarmando29.github.io/streambox/ |
| StreamBox Standard APK (`com.streambox.app`) | 2.90 (code 47) | `:app:assembleDebug` **BUILD SUCCESSFUL** (full flavor, local) + CI publish | `latest` → `streambox.apk`; immutable rollback tag `apk-v2.90` |
| StreamBox Lite APK (`com.streambox.lite`) | 2.90 (code 47) | **BUILD SUCCESSFUL** (lite flavor) | `latest` → `streambox-lite.apk`; `apk-v2.90` |
| Native APK (`native` branch) | 0.230 (code 50 frozen) | unchanged; `assembleDebug` verification recorded below | `latest-native` / `native-v0.230` |

Package identifiers, signing configuration (committed `preview.keystore`, stable key per AUDIT-REPORT B-11) and `versionCode` policy (frozen at 50 native) are unchanged. Rollback: install the immutable `apk-v2.<previous>` asset or revert the merge commit on `main`; the site is served directly from `main`, so reverting the merge redeploys the previous build.

## 9. Remaining limitations

**Confirmed application bugs — fixed in this release:** P0-1 presentation gap, P0-2 (six vectors), P0-3 (three vectors), S-1, S-2, S-3.

**External / out of our control:**
- Provider origin failures (the cloud-icon error pages) can only be detected and surfaced honestly; the providers' own decoders/infrastructure are theirs (in iframes we cannot repair, restart or inspect their media stacks).
- SSAI/in-stream ads cannot be removed from third-party streams (never claimed otherwise).
- MEMC inside provider iframes is impossible (browser security) — the experimental capture path is consent-gated and honest about its status.

**Ambiguity by design (documented trade-off):** a *single* uncommanded pause is indistinguishable between "viewer paused inside the provider's own controls" and "source paused itself once". It is now treated as user intent (pause-authoritative). Only the pause→play **flap** pattern still triggers recovery. The previous behavior (auto-recover after uncommanded pauses) was itself the P0-2 defect.

**Requires physical device testing (unavailable in this environment):**
- 60–120 minute playback sessions on 1–2 GB Android TV boxes / Google TV (device-level audio focus, MediaCodec recovery).
- Real iPhone Safari (orientation lock refusal path now bounded — needs on-device confirmation), Samsung Internet, Firefox Android.
- Real two-device Watch Party drift over non-localhost networks (engine-level drift measured 0.002 s on localhost).
- Android Back navigation and low-memory WebView recreation on hardware.
- 4K TV scaling and D-pad sessions on real panels.

**Could not reproduce / not observed here:** the exact Cloudflare incident behind *Mockingjay* (provider-side, transient); desktop Firefox/Safari engines (not installed on this machine — code uses no engine-specific APIs).

**Known harness caveats:** `tools/mobile-shots.js` and `tools/phone-shots.js` are screenshot smoke (exit 0 by design) — visual evidence only, never pass/fail proof. The browser harnesses (`click-test`, `responsive-test`, `visual-diff`, `mobile-shots`, `playback-regression`) share localhost port 8788/8797 and must be run **serially** (a concurrent run fails with `EADDRINUSE`).

## 10. Final instructions

Rollback plan (any step independently):
1. Web: revert the release merge on `main` (site redeploys immediately — GitHub Pages serves the branch).
2. APKs: install `streambox.apk` / `streambox-lite.apk` from the immutable `apk-v2.90` tag's predecessor (`apk-v2.85`).
3. Native: untouched; `native-v0.230` remains current.

Follow-ups queued (not blocking): physical-device matrix above; native `Party.kt` readiness/buffering reporting (existing open item from WATCH-PARTY-RELIABILITY); field measurement of real-embed party drift.
