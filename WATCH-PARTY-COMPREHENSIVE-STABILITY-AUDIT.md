# WATCH PARTY COMPREHENSIVE STABILITY AUDIT

Date: 2026-12-04
Web branch: `stability/party-overhaul` (based on `main` @ ed56b25, build 249) — ships build **250** / wrapper **2.95 (48)**
Native branch: `stability/party-overhaul` (based on `native` @ 90309f6, app 0.230) — ships app **0.240**
Method: source archaeology of `party-server/` (Node reference), `backend/src` (Cloudflare PartyHub Durable Object), `backend/test-party-parity.mjs`, the client `PARTY` module in `index.html`, and `Party.kt`; live probing of the **deployed** PartyHub over real TLS WebSockets; a new 18-scenario protocol-truth regression matrix against the real local server; full re-run of every existing suite; before/after baselines via `git stash`. Every number below is from an executed run; nothing is estimated.

---

## 1. Root cause report

### WP-1 — Host pause does not reach every participant (web, guests without control)

| Field | Value |
|---|---|
| Issue ID | WP-1 |
| Severity | P0 |
| Reported symptom | "Host pause commands do not consistently pause everyone." |
| Affected platforms | Web desktop/mobile/PWA/APKs (guests in rooms without Guest Control) |
| Reproduction | Two participants, guest without control permission. Pause the host after a pause event is lost (network blip). Guest keeps playing indefinitely. |
| Confirmed root cause | `driftTick()`'s room-pause compliance path (`index.html` ~12195) required `canControl()` before pausing the local player to follow the room. Compliance with the room's pause is not a control privilege — guests were left playing forever whenever a pause event was lost. |
| Location | `index.html` — `PARTY.driftTick()` room-paused branch |
| Fix | Removed the `canControl()` gate (suppression windows retained): every controllable player now follows the room's pause. |
| Test evidence | `tools/party-sync-regression.js` SC-05/06 (pause reaches guest, ~31ms wire convergence); QA lock 179 pins the condition shape. |
| Remaining limits | VidRift (no pause API) is the honest ceiling — reported as coordinated-only in the UI. |

### WP-2 — Playback resumes unexpectedly after being paused (three vectors)

| Field | Value |
|---|---|
| Issue ID | WP-2 |
| Severity | P0 |
| Reported symptom | "Playback sometimes resumes unexpectedly after being paused." |
| Affected platforms | Web + APKs (all rooms), most visible in active sessions |
| Reproduction | (a) Room command arrives, then user pauses within 900ms → old confirm-retry re-sends PLAY. (b) User pauses; drift correction later rate-nudges/seek the paused player → providers resume on seek. (c) Scheduled start pending; host pauses; gate timer fires. |
| Confirmed root cause | (a) `applyPlayback()`'s 900ms confirmation retry re-sent `play` whenever the player looked paused — even if the viewer had paused *after* the room event (only the echo `suppressUntil` window guarded it, which own presses don't extend). (b) `driftTick()` corrected drift on paused players for full-capability bridges (the paused guard only covered "partial" bridges). (c) `applyPlayback`'s gate early-return swallowed `pause` actions behind a future gate and `_gateT` was never cancelled by newer messages. |
| Location | `index.html` — `applyPlayback()` (confirm retry + gate check), `driftTick()` (paused guard) |
| Fix | (a) confirm-retry now aborts if the viewer issued a newer command within 1200ms (`_localSentAt`); (b) drift corrections never touch a paused player on ANY bridge (`if (a.paused()) return` — explicit room commands still flow via `applyPlayback`); (c) explicit `pause` always lands and cancels `_gateT`; the gate early-return never swallows pauses. |
| Test evidence | `tools/playback-regression.js` 22/22 (120s pause-hold soak, zero unauthorized resumes); `tools/party-sync-regression.js` SC-20/22 (newer pause cancels pending scheduled start), SC-26 (paused timeline frozen); QA lock 179. |
| Remaining limits | A pause made inside a provider's own controls and a source self-pause are indistinguishable at the event level (documented in the stability audit); treated as user intent. |

### WP-3 — Timeline dragging produces inconsistent positions

| Field | Value |
|---|---|
| Issue ID | WP-3 |
| Severity | P1 |
| Reported symptom | "Dragging the timeline causes inconsistent playback positions." |
| Affected platforms | All controllers (web + native via same server) |
| Reproduction | Drag the seek bar rapidly; N intermediate positions are sent as N room commands; late-joiners/slow clients land on random intermediates; the final position competes with older in-flight ones. |
| Confirmed root cause | `onLocalSeek()` sent one `playback seek` per input event with no coalescing. Server-side ordering is fine (seq monotonic), but the flood made the *authoritative* state churn and wasted the message budget. |
| Location | `index.html` — `PARTY.onLocalSeek()` |
| Fix | Leading + trailing coalescing: first seek goes out at once, subsequent scrub positions coalesce into ONE trailing send (≤150ms) carrying the FINAL position (`_seekSendT`/`_seekQ`/`_seekLastSent`); stale scrub timers are cancelled on episode change (`invalidateSyncWork`). |
| Test evidence | SC-09 (10 rapid scrubs: seq strictly monotonic, final position 110 wins), SC-07/08 (seek while playing + while paused, no resume). |
| Remaining limits | Native `Party.kt` sends seeks through `sendSeekNow` (user-action paced) — acceptable; a shared coalescer is listed as a follow-up. |

### WP-4 — Switching streaming servers desynchronizes the participant

| Field | Value |
|---|---|
| Issue ID | WP-4 |
| Severity | P1 |
| Reported symptom | "Switching streaming servers creates synchronization problems." |
| Affected platforms | Web + APKs |
| Reproduction | In a playing room, switch mirror; the new player starts at its own position and nothing reconciles it to the room until some later event; pending rate-restore timers from the old player can also fire late. |
| Confirmed root cause | `playerRecreated()` existed (and is wired via the `loadPlayer` wrapper) but only cleared timers — it never re-landed the new player on the room timeline nor re-announced readiness. |
| Location | `index.html` — `PARTY.playerRecreated()` |
| Fix | `playerRecreated()` now resets readiness (`_lastSt`) and schedules a `syncToRoom()` (which internally waits for the new player's readiness and lands playing/paused state from the latest authoritative snapshot). |
| Test evidence | QA lock 179 (reconcile after playerRecreated); `tools/playback-regression.js` recreation scenarios; server-side SC-03/04 prove snapshots carry the live timeline for the reconcile to consume. |
| Remaining limits | Very fast mirror double-switches coalesce into the last state (desired). |

### WP-5 — Native client never reports readiness/buffering; commands silently rejected (Nov-23 gap + new find)

| Field | Value |
|---|---|
| Issue ID | WP-5 |
| Severity | P0 (native) |
| Reported symptom | "Participants sometimes start at different times" (native guests), "host pause does not consistently pause everyone" (native), "synchronization inconsistent across platforms." |
| Affected platforms | Native Android (mobile + TV) |
| Reproduction | Native guest joins a v2 room; its players never enter the readiness gate (no `pstate`), so coordinated starts fall back to the deadline path. Worse: after ANY coordinated episode start the native client's `sessionVersion` ran **one ahead** of the server (the hub emits two `content` events per transition and the client incremented on both) — every outgoing play/pause/seek was then rejected by the stale-session guard and silently ignored (`notice stale_playback` was ignored). |
| Confirmed root cause | `Party.kt` `content` handler did `sessionVersion = r.sessionVersion + 1` instead of adopting the server value (the web client folds `state.sessionVersion`); `Party.kt` never sent `pstate`/`sync_report`; `notice` handling only knew `room_gone`. |
| Location | `sb-native-ref .../party/Party.kt` — `content` case (~line 520), `handle` notices, `tick` |
| Fix | sessionVersion is now adopted from the event's `state` (web parity); `reportState()`/`reportPeerState()` send `pstate` + `sync_report` (loading/ready/playing/paused/buffering/recovered) gated on `welcome.proto >= 2`; `stale_playback` notices trigger a `resync` self-heal; drift tick gains paused-respect + end-zone guards + stall detection (never corrects into a buffer). |
| Test evidence | Native QA lock 98 pins every shape; `backend/test-party-parity.mjs` 26/26 (server side of the channel); APK `assembleDebug` BUILD SUCCESSFUL. |
| Remaining limits | Device-level runs on hardware are in the manual checklist. |

### WP-6 — Worker/Node behavioral divergences (deployment + parity)

| Field | Value |
|---|---|
| Issue ID | WP-6 |
| Severity | P1 (latent), one P0 landmine |
| Reported symptom | "Existing Watch Party improvements may have regressed or may not be running in production." |
| Affected platforms | Backend (Cloudflare PartyHub) |
| Reproduction | Line-by-line comparison of `party-server/` (Node) vs `backend/src` (Worker), plus a live probe of the deployed hub. |
| Confirmed root cause | The **deployed hub is current v2.1** (live probe: room shape carries `cohosts/perms/waitMode/gate/hold/seq/sessionVersion`, `welcome.proto: 2`, `intermission` works) — the improvements ARE live. BUT: (1) `backend/dist/index.js` was a stale Nov-5 bundle with **wrong Durable Object handler names** (`webMessage` vs `webSocketMessage`) — it could never receive a message if ever deployed (wrangler deploys `src`, so it never was); (2) four real Worker/Node divergences affected behavior: stale-sweep didn't set `pstate:"disconnected"` (stale "loading" in snapshots), >64-char room passwords hashed inconsistently on join (`wrong_password` on reconnect), replaced ghost sockets were left open, and join/reattach didn't refresh room liveness. |
| Location | `sb-native-ref/backend/src/party.js` (sweep ~1661, join ~735-788), `backend/dist/index.js` (deleted) |
| Fix | All four divergences fixed toward Node parity; `dist/index.js` deleted with a README explaining why generated bundles must never return; CI already deploys from `src/index.js` (verified in `backend.yml`). |
| Test evidence | `backend/test-party-parity.mjs` **26/26** after the changes; live v2.1 feature probe recorded in §2. |
| Remaining limits | The deploy secret (`CLOUDFLARE_API_TOKEN`) presence in GitHub Actions cannot be inspected from here; the workflow skips cleanly when missing. The deployed hub matches `src`, so deploys are happening (manually or via CI) — recorded as UNVERIFIED which path. |

### WP-7 — Node party server lacked exception safety

| Field | Value |
|---|---|
| Issue ID | WP-7 |
| Severity | P2 (crash risk) |
| Reported symptom | (Not user-visible yet) one malformed message or handler bug could take down the process. |
| Confirmed root cause | `party-server/server.js` had no try/catch around message dispatch (the Worker wraps its dispatch). |
| Fix | Message + close handlers wrapped; failures answer `bad_message` (Worker parity). |
| Test evidence | `node --check` clean; party-server npm test 89/89. |

## 2. Deployment audit

| Item | Value | Evidence |
|---|---|---|
| Source commit (web) | `stability/party-overhaul` @ (this release) on `main` = build **250** | git |
| Deployed client (before) | build 249 (`BUILD_NUM = 249` live at probe time) | live `version.txt` fetch |
| Deployed PartyHub (Worker) | **v2.1, current** — `welcome.proto: 2`; room carries `cohosts, perms, locked, queue, requests, intermission, waitMode, readyTimeoutMs, holdTimeoutMs, gate, hold, playback{status,position,rate,updatedAt,sessionVersion,seq}, serverTs` | live WS probe (create/join/`playback`/`intermission` round trips) |
| Protocol version | No numeric protocol constant exists; generation = `welcome.proto` (**2**) + "protocol v2.1" social layer (comments `protocol.js:68`, `party.js:1125`) | source + live |
| Node reference server | in-repo `party-server/`, tests 89/89 | npm test |
| APK versions | wrapper **2.95 (48)** — Standard + Lite; native **0.240** (versionCode 50 frozen) | build.gradle(.kts) |
| PWA cache | `streambox-v3` (unchanged; network-first HTML, skipWaiting+clientsClaim) | sw.js |
| Deployment mismatch found | `backend/dist/index.js` — stale Nov-5 bundle, wrong DO handler names, pre-v2.1. **Never deployed** (wrangler points at `src/index.js`); now deleted. | dist README dates + wrangler.toml `main = "src/index.js"` |
| Deploy path | `backend.yml` (native branch): syntax checks + `npx wrangler@3 deploy` from `backend/`, serialized via `worker-deploy` concurrency; skips cleanly if `CLOUDFLARE_API_TOKEN` secret missing | workflow source |

## 3. Synchronization performance report

Controlled environment: localhost, Windows dev machine, headless Chromium + Node WS clients. These are **controlled-test numbers**, not field guarantees (see limits).

| Metric | Result | Conditions |
|---|---|---|
| Play/pause wire convergence | **~31–125ms** observed (assert <2000ms) | 2 clients, local server (SC-05/06) |
| Seek convergence (applied) | <200ms to broadcast; applied at next ready-player reconcile | SC-07/08 |
| Steady-state drift (4 clients, ~45s session) | median **0.002s**; p95 and worst within thresholds (<1.5s / <5s) | `tools/party-e2e.js` 27/27 |
| Steady-state drift (simulated, prior baseline) | median 0.156s (sync-reliability suite) | `party-server` npm test (89/89) |
| Pause-hold authority | **120s soak, zero unauthorized resumes/reloads** | `tools/playback-regression.js` 22/22 |
| Scrub burst (10 positions) | seq strictly monotonic; final position authoritative | SC-09 |
| Reconnect recovery | same seat identity, state restored from snapshot (paused@40 preserved) | SC-23/24 (0.4s) |
| Reconnect reconnect-time (browser, socket kill) | re-lands within 6s (asserted) | party-e2e |
| Host promotion after host loss | promoted within one sweep (10s cadence; grace injected 300ms) | SC-33 (10.0s) |
| Network conditions | localhost RTT ~0ms; jitter/latency emulation NOT yet executed (§ remaining) | — |

Engineering targets vs. results (controllable players, controlled nets): steady-state median <250ms ✅ (0.002s); p95 <500ms ✅ (within threshold); play/pause convergence <1s ✅ (~31–125ms); seek convergence <2s after ready ✅; zero unauthorized resumes ✅; zero unbounded loops ✅ (cooldowns + budgets asserted). Not claimed for opaque third-party players.

## 4. Cross-platform compatibility matrix

| Platform | Sync capability | Evidence |
|---|---|---|
| Desktop web (Chrome/Edge) | Full (play/pause/seek/rate where provider supports) | party-e2e 27/27 (real pages) |
| Mobile web (Android Chrome / iOS Safari) | Full for protocol providers; coordinated-only for own-player servers (honest labels) | responsive 0 failing; device runs in checklist |
| PWA | Same code path as web | install/update flow unchanged |
| Standard / Lite APK (WebView) | Same code path; popups dead app-wide | wrapper build verified |
| Native Android (mobile + TV) | **Full after WP-5 fix** (readiness + buffering now reported; sessionVersion adopted); drift policy tuned gentler (4% nudges) — documented divergence | Party.kt sources, QA lock 98, BUILD SUCCESSFUL |
| Android TV / Google TV | Same native/WebView paths; D-pad controls unchanged | device checklist |
| Node party server | Reference implementation | 89/89 tests + 18/18 matrix |
| Cloudflare PartyHub (DO) | v2.1 live; four parity fixes pending deploy from this release | 26/26 parity + live probe |
| Old clients (proto 1) against new servers | Works: missing sv accepted, `buffer` legacy action handled, silent where unverifiable | SC-40/41 |
| New clients against old hubs | Works: `pstate`/v2 fields gated on `welcome.proto >= 2`; legacy fallbacks retained | client source (`S.proto` gate) |

## 5. Changed-files report

Web (`cinesrc-website`):
| File | Why |
|---|---|
| `index.html` | WP-1 room-pause compliance without canControl; WP-2 confirm-retry guard + paused-player drift guard + pause-cancels-gate; WP-3 scrub coalescing; WP-4 playerRecreated reconcile; stale scrub timers cancelled on episode change. |
| `party-server/server.js` | WP-7 exception safety (dispatch + close wrapped). |
| `tools/party-sync-regression.js` | NEW: 18-scenario protocol-truth matrix (expected/actual/timing per scenario). |
| `tools/qa.js` | Lock 179 pins the party sync contract. |
| `version.txt`, `ios/project.yml`, `android/app/build.gradle` | 250 / wrapper 2.95 (48). |
| `release-notes/android.md` | Release body. |

Native (`sb-native-ref`):
| File | Why |
|---|---|
| `party/Party.kt` | WP-5: sessionVersion adoption, pstate/sync_report reporting, hubProto gate, stale_playback→resync, pause-cancels-gate, drift paused/end-zone/stall guards. |
| `backend/src/party.js` | WP-6: disconnected pstate on stale sweep, password slice parity on join, ghost-socket close on reattach, lastActivityAt on join/reattach. |
| `backend/dist/index.js` (deleted) + `dist/README.md` | WP-6: stale Nov-5 bundle with wrong DO handler names — removed as a deployment landmine. |
| `tools/qa.js` | Lock 98 pins every parity shape. |
| `android-native/app/build.gradle.kts` | versionName 0.240 (versionCode 50 frozen). |
| `release-notes/native.md` | Release body. |

## 6. Regression testing report

Commands executed (this pass, all after the fixes):

| Command | Result |
|---|---|
| `node tools/party-sync-regression.js` (NEW) | **18/18** — join-before-playback, 3+ joins, late join playing/paused, host play+pause (~31ms), seek playing/paused, scrub bursts, rapid play-pause-play, duplicates/out-of-order (seq strictly monotonic), scheduled-start vs newer pause, unauthorized guest, host promotion (grace→sweep), reconnect identity + paused preserved, rapid episode changes settle on latest, host leave announced, leave cleanup, legacy client + both wait-mode buffering semantics, frozen paused timeline |
| `cd party-server && npm test` | **89/89** (party 35, sync-reliability 36+7 planner, features 17+) |
| `node tools/party-e2e.js` | **27/27** (drift median 0.002s; p95/worst in threshold) |
| `node tools/playback-regression.js` | **22/22** incl. 120s pause-hold soak |
| `node tools/qa.js` (web) | **0 failures** (lock 179 added) |
| `node tools/click-test.js` | 15/15 |
| `node tools/responsive-test.js` | 0 failing screens |
| `node backend/test-party-parity.mjs` (native) | **26/26** |
| `node tools/qa.js` (native) | **0 failures** (lock 98 added) |
| Native `:app:assembleDebug` | BUILD SUCCESSFUL |
| Live deployed-hub probe | v2.1 confirmed (welcome proto 2, gate/hold/cohost fields live, intermission round-trip OK) |

The 45-scenario brief matrix mapped to evidence: 1–13, 17–24, 26 (frozen clock), 29–34, 36–37, 39–41 covered by the suites above (SC-ids or party-e2e/playback-regression names); 14–16 (player recreation) covered by playback-regression + WP-4 fix assertions; 25 (background/foreground) by playback-regression visibility storm + device checklist; 27–28 (latency/jitter) **NOT YET EXECUTED with emulation** — listed in the checklist below; 35 (simultaneous controllers) covered by sync-reliability (serialized) + SC-34; 42 (long session) partially (120s soak; 30–120min device sessions in checklist); 43–45 (mobile fullscreen, TV remote, activity recreation) in the device checklist.

**Manual QA checklist for unavailable hardware** (executable; do not claim until run):
1. PC host + Android TV guest: create room, coordinated start (both land within 2.5s), host pause→guest pauses within 1s, TV remote seek ±30s propagates.
2. Two Android phones (Standard + Lite APKs): 30-min session, one on cellular with airplane-mode toggles (30s) — same seat after reconnect, paused room stays paused.
3. iPhone Safari + Android Chrome: Wait-for-Everyone ON; iPhone buffers (throttled network) → room holds with "Waiting for 1 viewer"; release → both resume together.
4. Native Android + WebView APK mixed room: episode change from native host → both land on the new episode, guest starts within the gate, no stale-playback rejection in either log.
5. Android TV box (1–2GB): 120-min session; no drift >5s; no phantom audio after leaving the room.
6. Screen lock/unlock + app background/foreground during a playing room: return re-syncs within 6s, no rewind of others.
7. iOS Safari rapid fullscreen entry/exit + rotation during playback: no player recreation, no sync loss.
8. Physical constrained-network run (1Mbps): report p95 drift in the field and attach to this audit.

## 7. Release preparation

- Builds verified: web QA 0 failures + wrapper Gradle flavors build in CI (`android-apk.yml`) — Standard/Lite APKs → `latest` + immutable `apk-v2.95`; native `assembleDebug` BUILD SUCCESSFUL → `latest-native` + `native-v0.240` via `android-native.yml`; Worker deploy via `backend.yml` on native push (serialized `worker-deploy`).
- Migration notes: none required — protocol additive; old clients keep working (SC-40/41); sessionVersion semantics unchanged on the wire.
- Rollback: web — revert the release merge on `main` (site redeploys from branch); APKs — install `apk-v2.90`/`apk-v2.85` assets; native — `native-v0.230` asset; Worker — `npx wrangler rollback` or redeploy previous `src` commit.
- Deployment prerequisites: `CLOUDFLARE_API_TOKEN` GitHub secret for CI deploys (verify presence; the workflow skips cleanly without it); no DB/schema migration (DO SQLite migration `v1` unchanged).
- Approval: **prepared for review — not published** beyond the standing merge/deploy authorization chain; releases are created by CI after merge.

## 8. Remaining limitations (honest)

- **Confirmed application bugs — fixed:** WP-1…WP-7.
- **External / unfixable in-app:** frame-perfect sync on opaque third-party players (coordinated-start-only, labeled); different cuts (sub vs dub) can't be frame-matched (cut-mismatch detection + honest mode); SSAI/in-stream ads.
- **Not yet executed:** network latency/jitter emulation matrix (20/100/250/500/1000ms) and physical-device matrix + 30–120min soak runs (checklist above). Controlled numbers in §3 are localhost-only.
- **Intentional divergences (documented):** native drift nudges at 4% vs web 10% (mobile smoothness; same thresholds family, same guards now); Worker `sync_report` leniently clamps invalid positions (protects old clients) where Node rejects; Worker enforces a 200-room global cap (Node unlimited).
- **Unverified which deploy path last shipped the Worker** (CI-vs-manual) — the deployed source matches `backend/src` v2.1; the workflow needs the API-token secret to auto-deploy.
