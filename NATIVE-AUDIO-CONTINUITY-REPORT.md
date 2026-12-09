# NATIVE AUDIO CONTINUITY REPORT

Date: 2026-12-09 · RC **0.260**

## Audit findings (existing mechanisms, verified in source)
- **Audio focus**: `StabilityGuard` owns `AudioFocusRequest` (USAGE_MEDIA/CONTENT_TYPE_MOVIE, legacy fallback < API 26), GAIN after loss triggers an L2 nudge; `abandonFocus()` on detach. Focus state shown in diagnostics.
- **Route changes**: `ACTION_AUDIO_BECOMING_NOISY` / `HEADSET_PLUG` / `HDMI_AUDIO_PLUG` receiver → `onAudioRouteEvent` → bounded AUDIO_NUDGE (cooldown-pinned in QA).
- **Mute policy (house rules, QA-locked)**: never auto-mute; user mute intent tracked (`__sbUserMuted`/`_userMuteIntent`); provider self-mutes are RESTORED only when the app state says unmuted (`if (!muted) …mute(false)`).
- **Dead-audio detection**: `webkitAudioDecodedByteCount` sampled by the guard's read poke; 8s silence → audio-pipeline-silent trigger → AUDIO_NUDGE (re-asserts user volume/rate via documented provider commands; Media3 path = renderer nudge since Media3 1.4.1 exposes no audio-renderer-only rebuild).
- **Track selection persistence**: AniPM sub/dub and VidBolt audio-track picks are per-session + stored where supported; K-drama Tagalog-first preference honored.

## Defects found & fixed this pass
- **RC-01** (in NATIVE-PLAYBACK-ROOT-CAUSE-AUDIT.md): the stall ladder's `load(startAt=cur)` reload and `webGen` rebuild could loop — a reload restarts the WebView and can drop audio briefly each time; budget-gating removes the loop class ("audio disappears after the app restarts the server" symptom).
- **RC-04**: rebuffering no longer advances subtitles — reading stability during audio hiccups.

## Honest status of §6 items
- Verified working: focus handling, noisy/route events, mute-intent preservation, volume restore after recovery, dead-audio detection with bounded nudge.
- Evaluated and correct as-is: "quiet scenes never treated as failure" — the detector watches DECODED BYTES, not loudness (a silent scene still decodes frames; the 8s rule then measures decode silence only).
- **Not implemented (documented, not claimed)**: an Android-TV stereo/PCM **downmix fallback** for confirmed surround incompatibilities — provider embeds do not expose audio-format negotiation through documented interfaces (opaque iframes); forcing a downmix is only possible on the dormant Media3 path, where it is staged. Per-provider audio-format visibility is in NATIVE-PROVIDER-COMPATIBILITY-MATRIX.md.
- Never restart for unobservable provider audio: the guard's AUDIO_NUDGE never reloads; restarts require the budgeted path.

## Remaining work
1. Surface `CaptionClock.debug()` + guard audio state in a diagnostics panel (§21) with export.
2. Route-change session tests (instrumented).
3. Media3-path format fallback when the HLS slot becomes production.
