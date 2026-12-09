StreamBox Native 0.270 (RELEASE CANDIDATE) — extreme performance & TV Turbo.

The biggest measurable win first: the release APK is now 2.97MB — down from 20.07MB (−85%) — for faster installs and faster app loading on low-RAM TVs.

What changed (all real, all tested):
- Faster network everywhere: compressed transfers, smart revalidation (re-checking a catalog after 2 minutes now moves almost no data), and connection reuse that was previously being thrown away
- Faster player start: subtitle/skip-timing sources now load in parallel instead of one-by-one, and detail extras (trailers, certifications) load together
- Smoother remote navigation: the caption engine now ticks fast only when a line is about to change, instead of redrawing constantly — identical subtitle accuracy (proven by the two-hour drift tests)
- TV Turbo, a real adaptive performance system: low-power TVs automatically get lighter images, no decorative motion, and no background catalog refreshing during playback — and it steps up again after 2 minutes of smooth sailing
- Memory stays clean: previously unbounded caches are now bounded, and everything non-essential clears itself when the system needs memory for playback

Verified: 29/29 deterministic tests, native QA gate 0 failures, Watch Party parity 26/26, both builds green. Reports (9) in-repo.

Honest status: this is a RELEASE CANDIDATE. The on-device TV timing numbers (startup, D-pad response, first frame) are PENDING the physical hardware checklist — the app now ships built-in measurement tools to record them, and nothing was estimated or fabricated. Rollback: install the native-v0.260 APK (downgrade needs uninstall+install; settings/history survive via Android backup).
