StreamBox Native 0.272 — micro-stutter fixes (from real-hardware report).

What changed (root-caused, all tested):
- The biggest one: the picture "Crisp" filter was running a full-frame SVG convolution on every video frame — the app's own history already called that shader "an amplifier for the stutter class". It now runs only when you explicitly choose FluidMotion Boost (phones), never on TV, and slow/stalling sessions turn the picture pass off entirely to keep playback smooth. The everyday picture keeps its contrast/vividness pass, which is nearly free.
- The sharpening level is now baked into the page at load: before this, a slow-loading player page could run the expensive convolution for the whole session (the setting arrived too late and never retried).
- On phones, the display refresh-rate switch now happens at most once per real content rate — before, a quality change or reload could silently re-run the visible mode transition.
- Steady small memory churn during playback (subtitle clock / position bookkeeping) is gone.

Verified: 33/33 deterministic tests (4 new), native QA gate 0 failures, Watch Party parity 26/26, both builds green. Full audit with every ruled-out suspect in NATIVE-MICRO-STUTTER-AUDIT.md.

Honest note: the fixes remove real per-frame costs found by auditing the playback path, but the final word is your TV/phone — play one movie and tell me if the micro-stutters are gone. If anything still stutters, the audit lists the three exact questions that will isolate the rest. Rollback: native-v0.271 (settings/history survive via Android backup). Picture note: if you miss the extra sharpness, set Motion to Boost — and set it to Off to remove the picture pass completely.
