StreamBox Native 0.260 (RELEASE CANDIDATE) — playback stability & Smart Subtitle Engine 3.0, stage 1.

Release-blocking root causes found and fixed (each one reproduced by a new deterministic test BEFORE the fix):

1. Reload loops ("app repeatedly reloads / restarts the streaming server"): the stall ladder and the frame-gap detector could reload the source and rebuild the WebView every 8 seconds of dead air — outside the StabilityGuard's cooldowns. All recovery now draws from ONE shared bounded budget (max 8/hour, spaced per type); when the budget is spent the app settles for a cheap nudge instead of another reload.

2. Captions advancing while buffering ("subtitles run ahead during stalls"): the clock could free-run up to 8 seconds during a rebuffer. It now freezes instantly with the picture — and resumes without losing accuracy.

3. Subtitles desyncing over long sessions: a startup timing overshoot could be "learned" as permanent lag (~1s caption lead). The native player reports positions in near-real-time, so the learner now settles toward zero and caps at 0.35s.

4. Stall detection silently disabled on some clocks (time-since-measurement sentinels broke when the clock read 0). All sentinels are now state-based.

Verified: 16/16 new JVM tests (incl. a two-hour no-drift soak and the recovery-budget suite), native QA gate 0 failures, Watch Party parity 26/26, clean APK build.

Honest status: this is a RELEASE CANDIDATE pending the physical Android TV checklist (NATIVE-PHYSICAL-TV-VALIDATION.md) — sustained 60-120 minute sessions on 1-2GB TV hardware are marked PENDING, not passed. The subtitle-selection ranking and the Smart Subtitle 2.0 control parity (Undo/Reset/steps/reference alignment) are the next staged port.

Rollback: install the previous release APK (native-v0.250, versionCode 50 — in-place downgrade requires uninstall+install; settings survive via Android auto-backup, and watch history/prefs are SharedPreferences-based).

Reports: NATIVE-PLAYBACK-ROOT-CAUSE-AUDIT.md, NATIVE-SMART-SUBTITLE-ENGINE-3.0-REPORT.md, NATIVE-PLAYBACK-REGRESSION-REPORT.md, NATIVE-AUDIO-CONTINUITY-REPORT.md, NATIVE-PROVIDER-COMPATIBILITY-MATRIX.md, NATIVE-ANDROID-TV-PERFORMANCE-BENCHMARK.md, NATIVE-PHYSICAL-TV-VALIDATION.md.
