# NATIVE PHYSICAL TV VALIDATION

Date: 2026-12-09 · Status: **PENDING — no physical hardware runs have been performed for RC 0.260.** (§27: never fabricate physical-device test results.)

## RC under test
- APK: `app-debug.apk` (20.1MB) · SHA-256 **D90030B3AC2D88579B6888782E354CAB202457B7C2F60DD060FC93C45F05FD5B**
- versionName 0.260 · versionCode 50 (frozen) · signed with the preview keystore (identity preserved)

## Device checklist
| Device | Sessions | Status |
|---|---|---|
| Low-end Android TV / TV box (1-2GB RAM) | 2 × 60-120min sustained | PENDING |
| Entry-level 1080p Xiaomi Android TV | 2 × 60-120min sustained | PENDING |
| Modern Android TV / Google TV | 2 × 60-120min | PENDING |
| Android phone (regression) | 3 × 30min | PENDING |

## Media matrix (authorized sources only)
- [ ] Full-length movie (CineSrc)
- [ ] TV episode (CineSrc/VidZen)
- [ ] Anime episode with rapid Japanese dialogue + translated EN subs (AniPM)
- [ ] K-drama episode with translated subs (VidBolt, Tagalog/English audio)
- [ ] Content with opening/recap differences (subtitle alignment over the intro)
- [ ] Content with multiple audio tracks (track-switch without reload)
- [ ] Content with overlapping subtitle cues (both lines visible)

## Network conditions per device
- [ ] Stable connectivity (baseline: zero unexpected restarts in 60+ min)
- [ ] Fluctuating bandwidth (rebuffer: subtitles must NOT advance; audio must recover)
- [ ] Temporary disconnection (<30s): resume without losing position
- [ ] Repeated seeking (snappy, no caption yanks, no double-loads)
- [ ] Audio route change (HDMI/Bluetooth/headset): no unintended mute, no restart loop

## Collection protocol
1. Install the RC APK; enable the in-app diagnostics rows (Stability + FluidMotion stats).
2. Reproduce each scenario; photograph/ADB-log `GuardState` (`Guard L… - fixes n/n/n - restarts n`) + FluidStats at 0/15/30/60min.
3. Record: unexpected restarts (target **0**), mute events (target **0**), subtitle offset at start vs 60min (target **<250ms change**), dropped frames, memory (adb `dumpsys meminfo`).
4. Attach logs + results here; convert PENDING rows to PASS/FAIL with the evidence.

## Diagnostic instructions (for the tester)
- `adb install -r app-debug.apk` · `adb logcat | findstr /i "streambox"` for crash/ANR traces.
- Screenshot the STABILITY rows in the player's Audio & Subtitles panel before/after each session.
- If a failure occurs: capture `GuardState` line + the exact timestamp; the RC logs are structured per session id (stage-2 diagnostics export lands next).

## Known-issues watchlist (from the RC audit)
- Verify the reload loop is gone during a forced 60s throttle (RC-01 fix).
- Verify subtitles hold during rebuffering (RC-04) and do not lead by ~1s after a cold start (RC-03).
