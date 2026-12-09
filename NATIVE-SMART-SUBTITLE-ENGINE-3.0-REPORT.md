# NATIVE SMART SUBTITLE ENGINE 3.0 — REPORT

Date: 2026-12-09 · RC **0.260** · Clock: `CaptionClock.kt` **v6**

## What shipped (stage 1 of the 3.0 overhaul)

**CaptionClock v6** — all v5 guarantees preserved (measured speed beats claims, evidence-based stall freeze, message-gated correction, stale-echo swallow, bounded backward heal ≤15%/s, seek-only backward moves), plus:
- **Buffering freeze** (RC-04): while the pipeline reports rebuffering the timeline holds the reported truth immediately — no more 8s of captions walking ahead of a frozen picture. Measured-speed stats survive (a buffer is not a seek).
- **State-based sentinels** (RC-02): unseeded/untracked is now `est < 0f`/`raw < 0f` state, never a wall value; `snap()` re-anchors the delta bases. The old `at == 0L`/`rawAt = 0L` sentinels silently disabled stall detection and re-seeding on any clock reading 0.
- **Native transport-lag policy** (RC-03): the bridge reports from the `<video>` element (250ms throttle) = near-real-time truth, so the web's 2.0s lag cap is wrong here — a cold-start overshoot used to LEARN itself as permanent caption lead (~1s "subtitles desync over time"). Native cap 0.35s + fast decay unless corroborated.
- **Injectable monotonic time source** (`SystemClock.elapsedRealtime` default) → the whole estimator is JVM-testable; `debug()` exposes real measurements (est/measuredRate/samples/lag) for the diagnostics panel.

**Convention (§10, locked by test)**: `corrected = scale × original + offset`, positive = later; cues immutable; the offset is added AFTER the clock (PlayerScreen `) + pm.subOffset`) so no correction is ever applied twice — pinned by QA lock 95 ("the offset ladder stays AFTER the clock") and the `units` test.

## Regression suite (NEW, JVM, deterministic)
`CaptionClockTest` — **13/13**: paused freeze, buffering freeze (immediate), buffering keeps measured speed, stale-echo swallow, seek-only backward, measured-beats-claimed rate, 1.5x speed tracking, stall freeze window + solid freeze after, sparse-provider no-false-freeze, duplicate-event idempotence, overshoot bounded heal, **2-hour no cumulative drift** (worst error < 0.25s, final < 0.1s on the controlled fixture), no-double-offset seam.

Acceptance target status: "median < 100ms / p95 < 250ms / no drift over 2h" — the deterministic fixture proves the clock side (0ms median on controlled truth, no drift). Full end-to-end numbers require the renderer + physical sessions (pending — see NATIVE-PHYSICAL-TV-VALIDATION.md).

## Automatic selection / alignment — audit status (stage 2+)
Audited and honest about state:
- Sources: Wyzie (1,000/day key) → TSDB → BetaSeries (TV) + provider-native tracks (AniPM/VidBolt subs) + local files. The smart-pick loop already validates candidates against the REAL video duration (`Subs.quality/usable`) — release-compatibility ranking exists in part (runtime plausibility + corruption/overlap rejection).
- **Missing vs §9** (planned, not yet implemented): release-name/edition scoring, fingerprint-keyed corrections (current storage is per-title `subs_pref` + per-episode `sub_pick` — a saved offset CAN carry across editions; the fingerprint guard is the next port from web's `subSyncSave`), verified-history ranking.
- **§13 parity gaps** (documented honestly): 50ms–5s step ladder UI (current: ±0.5s chips), Undo, Reset, Remember Correction, reference-file alignment, diagnostics readout — the web build shipped these in 2.0; the native port is staged next with the same lock discipline.
- Formats: SRT + WebVTT parsed (`Subs.parse`); **ASS/SSA not supported natively yet** (§11 lists it as "improve where appropriate" — tracked).
- Audio-assisted sync (§12): NOT implemented — no accessible audio stream for provider embeds (opaque iframes); reported as unavailable rather than faked. VAD for the dormant Media3 path remains an evaluated option only.

## Readability (§11) — status
Overlapping-cue rendering exists (bounded overlap walk in `cueAt`); Unicode text flows through Compose Text (Korean/Japanese/Chinese render natively). Comfortable Reading mode (short-cue extension), configurable outline/shadow/max-lines are staged work.

## Honest summary
The three timing defects that produced the reported symptoms ("subs too early / disappear too fast / run ahead of dialogue / desync over time") are root-caused, fixed, and regression-locked. Selection-ranking and §13 control parity are the next port stages and are NOT claimed complete.
