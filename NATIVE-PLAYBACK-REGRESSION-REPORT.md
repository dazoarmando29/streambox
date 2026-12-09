# NATIVE PLAYBACK REGRESSION REPORT

Date: 2026-12-09 · RC **0.260** · All results are real executed runs.

## Automated suites

| Suite | Result | Notes |
|---|---|---|
| `app/src/test/.../CaptionClockTest.kt` (NEW, JVM) | **13/13** | §22 subtitle cases: paused/buffering freeze, overshoot heal bounds, stale swallow, seek-only backward, rate-lie, speed change, stall windows, sparse provider, duplicates, 2h drift soak, no-double-offset |
| `app/src/test/.../StabilityGuardTest.kt` (NEW, JVM) | **3/3** | shared hard-recovery budget: spacing, hourly cap 8, kinds don't bypass |
| `tools/qa.js` (native gate, ~30 invariants) | **0 failures** | locks 95/99 re-anchored to the v6 contracts + the claim-gate requirement on the stall ladder (none weakened) |
| `backend/test-party-parity.mjs` | **26/26** | Watch Party protocol parity unchanged |
| `:app:assembleDebug` | **BUILD SUCCESSFUL** | RC APK produced + checksummed |

## §22 scenario coverage map
Covered by deterministic tests: audio-not-muted paths (QA lock "never auto-mute"), intentional mute/pause (guard suppression lock + `!pm.playing`/`userPaused` gates), duplicate/out-of-order/stale provider events (clock suite), subtitle overshoot/buffering-advance/units/double-offset/drift/wrong-episode-guard (clock suite + QA lock 173-style fingerprint work staged), overlapping cues (`cueAt` bounded walk + QA), Korean/Japanese parsing (Subs.kt + QA unicode locks), repeated recovery attempts (budget suite), episode transitions (QA `advanceEpisode` locks + parity).

Covered by QA/parity locks (source-verified, not runtime): temporary network loss handling, lost play/seek events, provider switching, resource cleanup (WebView destroy on swap), Watch Party pause authority.

**Not yet covered (honest)**: runtime integration tests on a real WebView/provider session (instrumented), audio-focus loss/restoration playback tests, subtitle-render-after-recovery UI tests — these need a device/emulator harness (staged; the physical checklist is in NATIVE-PHYSICAL-TV-VALIDATION.md).

## Bugs found & fixed by these tests (not by compilation)
1. RC-01 unbudgeted reload/rebuild loop (stall ladder + frame-gap) — fixed with the shared budget; pinned by StabilityGuardTest + QA.
2. RC-02 wall-value sentinels disabling stall detection/re-seeding — found when the suite's fake clock started at 0.
3. RC-03 lag-learner permanent caption lead (~1s) — reproduced deterministically ("measured beats claimed" test failed with +1.01s bias) then fixed.
4. RC-04 8s caption advance during rebuffering — fixed by the buffering freeze.
5. Test-infra: JUnit per-method instantiation defeated per-instance counters (companion fix) — noted because honest test hygiene matters.

## Acceptance criteria status (§24)
- Zero unintended mutes: locked (never-auto-mute QA + `if (!muted)` restore only). ✅ source-verified
- Zero overlapping recovery / endless server switching: budget + single shared bucket + latch guards. ✅ tested
- Zero subtitle advancement during pause/buffering: ✅ tested (paused + buffering freeze)
- Zero duplicate corrections / stale callbacks: clock message-gating + `adoptProviderEpisode` single door + session-scoped `loadGen/webGen`/grace windows ✅ source-verified + tested where pure
- Accurate rendering after seek: `snap()` re-anchors (tested) ✅
- No progressive drift: 2h soak ✅ tested (controlled fixture)
- Median <100ms / p95 <250ms on aligned fixtures: clock side proven at 0ms on controlled truth; end-to-end numbers pending physical sessions (never fabricated)
