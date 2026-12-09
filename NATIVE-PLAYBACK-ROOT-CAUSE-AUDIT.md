# NATIVE PLAYBACK ROOT-CAUSE AUDIT

Date: 2026-12-09 · Branch `fix/native-playback-stability-smart-subtitles` · Baseline `7b970fe` (native 0.250) → RC **0.260**

## Architecture (verified from source, not assumption)

Hybrid: **provider WebView embeds** (primary playback: CineSrc/AniPM/VidBolt/VidRift/VidZen/VidCore/VidSrc family) + a **dormant Media3/ExoPlayer "Direct HLS" slot** (`AppEnv.hlsTest`-gated, house-locked out of normal use). One `PlayerMem` state holder (PlayerScreen.kt L1336) is the single playback-session authority; `SB_HOOK` (L595-1258) folds every provider's postMessage contract into one `Android.event()` seam; `cmd("window.__sb…")` is the one outbound command path.

## Confirmed defects (root-caused this pass)

| ID | Severity | Location | Root cause | Trigger | Fix |
|---|---|---|---|---|---|
| RC-01 | **P1** | PlayerScreen.kt stall watchdog (L2084-2142) + frame-gap signal (L2152-2167) | Two recovery paths reloaded the source (`load(startAt=cur)`) and rebuilt the WebView (`webGen += 1`) on 8s dead-air steps **outside** StabilityGuard's cooldown/budget - the "repeatedly reloads the streaming server" class: a persisting stall loops reloads that fight the guard's own L4 | Long buffering, dying render process, weak TV hardware | All heavy steps draw from ONE shared bounded budget (`StabilityGuard.claimHardRecovery`, 8/hour + per-kind spacing); spent budget settles for a cheap nudge (tests: StabilityGuardTest 3/3) |
| RC-02 | **P1** | CaptionClock.kt (sentinels `at == 0L`, `rawAt != 0L`, `snap` `rawAt = 0L`) | "Unseeded/untracked" encoded as WALL VALUES - a monotonic clock reading 0 trapped the estimator in re-seed mode and **disabled stall detection entirely** (captions free-ran during stalls) | Any clock starting at 0 (JVM, boot edge, wrapped counters) | State-based sentinels (`est < 0f`, `raw < 0f`); snap re-anchors delta bases (found BY the new JVM suite) |
| RC-03 | **P1** | CaptionClock.kt transport-lag learner | The web's 2.0s lag cap let a cold-start overshoot **learn itself as permanent lag** (self-reinforcing ~1s caption lead = "subtitles desync during longer sessions"). The native bridge reports from the `<video>` element (250ms throttle) - messages are near-real-time, so the web cap was wrong for native | Any initial rate misestimate (claimed-rate lie, first seconds) | Native lag cap 0.35s + fast decay toward zero unless corroborated (deterministically reproduced + fixed + tested) |
| RC-04 | P2 | CaptionClock.kt stall rules | During rebuffering the clock free-ran up to **8s** ahead of the frozen picture before the silence rule froze it ("subtitles advance while buffering") | Any rebuffer with message silence | v6 buffering freeze: timeline holds the reported truth immediately; measured-speed stats survive (buffering ≠ seek) |

## Intentional-pause / seek safety (verified)
- The stall watchdog skips when `!pm.playing` (pause) and during load windows (`lastLoadAtMs` 20s grace) and scrubs (`pm.scrub >= 0`) — recovery never fires mid-pause/seek (§7 rules locked in QA).
- `userPauseCmdAt`/`userPaused` suppression in the guard (`!i.userPaused && !seekInFlight && !i.inTransition`).
- House rules preserved: never auto-mute (`if (!muted)` restore only), intentional mute never unmuted (`window.__sbUserMuted` / `_userMuteIntent`).

## Watchdog inventory (§5) — current state after this pass
1. Startup watchdog (30s TOTAL silence → one mirror hop) — unchanged, bounded by design.
2. Stall ladder (8s dead-air steps) — heavy steps now budget-gated (RC-01).
3. StabilityGuard watch loop (2s) — unchanged; shares the hard-recovery bucket.
4. Frame-gap signal — budget-gated (RC-01).
5. Render-process-gone → rebuild — unchanged (only fires on a real Chromium crash callback).

Remaining follow-up: fold the stall ladder's *decision* into `StabilityGuard.tick` entirely (single decision-maker) — safe refactor tracked for the next pass; today's fix already guarantees no path can loop.

## Verification
- JVM suites: **16/16** (CaptionClockTest 13 incl. 2h no-drift soak; StabilityGuardTest 3).
- Native QA gate: 0 failures (locks re-anchored to the new contracts, none weakened).
- Party parity: 26/26.
- RC APK builds clean: `app-debug.apk` sha256 `D90030B3AC2D88579B6888782E354CAB202457B7C2F60DD060FC93C45F05FD5B`.
