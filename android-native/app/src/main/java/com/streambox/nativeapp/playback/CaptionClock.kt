package com.streambox.nativeapp.playback

import android.os.SystemClock

/** Caption media-clock ESTIMATOR v6 (Smart Subtitle Engine 3.0) - the
    native line of the web build's capNow family (v5 semantics preserved,
    then extended for the TV stability audit):

    v6 additions (native playback stability audit, 2026-12):
      - BUFFERING FREEZE: while the pipeline reports rebuffering the caption
        timeline holds the reported truth immediately. The v5 stall rules
        needed up to 8s of message silence before freezing - during a long
        rebuffer captions used to walk ahead of the frozen picture.
      - INJECTABLE TIME SOURCE: the monotonic clock is a constructor
        dependency (defaults to SystemClock.elapsedRealtime) so the whole
        estimator is deterministically unit-tested on the JVM. Nothing about
        the runtime behavior changes.
      - buffering does NOT reset the measured-speed stats (a buffer is not a
        seek - the speed measurement survives).

    v5 (kept verbatim in behavior):
      - deltas run on SystemClock.elapsedRealtime() (MONOTONIC - a device
        clock change can no longer corrupt the rate/lag math)
      - a slightly-BACKWARD measurement with no seek in progress is a stale
        echo and is ignored (only a real seek snaps)
      - backward movement is allowed at <=15%/s toward the measured truth -
        imperceptible, never a yank (the old absolute clamp pinned transient
        overshoots forever)

    History (same on both platforms):
      - v4: measured-speed free-run + evidence-based stall freeze +
        message-gated correction + snap on jumps (the "subtitles so fast /
        ahead of the voices" fix)
      - the old clock hard-reset to every (thinned, transport-late) provider
        message: each late message YANKED captions backward (visible delay)
        while wall-clock extrapolation between messages jumped ahead (the
        early flash) - fixed in 0.210 with a free-run estimator;
      - v2's free-run then trusted the CLAIMED playback rate and its lag
        compensation could mask runaway drift during buffering stalls -
        captions raced ahead of the voices. v4 composes the proven parts:
          - MEASURED speed: d(cur)/d(wall) from provider position deltas
            wins over any claimed rate (kills rate-lie runaway; follows the
            real 1.5x/2x speed changes). Claimed rate is FALLBACK only.
          - EVIDENCE-BASED stall freeze: provider pulses ARE arriving yet
            the position does not move (1.2s) = real stall -> the clock
            freezes with the picture; total position silence > 8s also
            freezes. Sparse-but-healthy providers (quiet between messages)
            NEVER false-freeze.
          - MESSAGE-GATED correction: the transport-lag learning/correction
            runs ONLY when a new position measurement arrives (every-tick
            correction fights free-run). Lag is capped at 2.0s so it can
            never mask real drift (beyond the cap the snap self-heals).
          - snap-to-truth only for real jumps (|innov| > 2.5s) with a full
            speed re-measurement reset afterwards.

    UNITS: [truth] is SECONDS on the media timeline (providers reporting
    milliseconds must convert ONCE at the call site - never here).

    The subtitle OFFSET is added AFTER this clock (settings adjust it) -
    same seam as the web's `subMapTime(capNow())` - so no offset is ever
    applied twice inside the estimator. */
class CaptionClock(
    private val mono: () -> Long = { SystemClock.elapsedRealtime() },
) {

    private var est = -1f
    private var at = 0L
    private var raw = -1f
    private var rawAt = 0L
    private var lastMsgAt = 0L
    private var lag = 0f
    private var last = -1f
    // MEASURED speed from provider position deltas (wins over claims)
    private var rateEst = 0f
    private var rateN = 0

    /** The caption timeline position for NOW. [truth] is the reported
        (provider/UI) position in SECONDS, [rate] the CLAIMED playback speed
        (fallback only - the measured rate wins once one exists),
        [paused]/[seeking] force truth mode, [buffering] freezes the timeline
        at the reported truth while the stream re-buffers, [nowMs] the wall
        clock this estimate is for, and [provMsgAt] the arrival time of the
        last provider message pulse (stall evidence - 0 means no pulse
        tracking). Never throws. */
    fun now(
        truth: Float,
        rate: Float,
        paused: Boolean,
        seeking: Boolean,
        nowMs: Long,
        provMsgAt: Long = 0L,
        buffering: Boolean = false,
    ): Float {
        return try {
            val cur = if (truth > 0f) truth else 0f
            // MONOTONIC elapsed time for every internal delta (v5)
            val mono = mono()
            // v6: BUFFERING FREEZE - the picture is not advancing, so the
            // captions must not either. Hold the reported truth right away
            // (no 8s of free-run ahead of a frozen frame). The measured-speed
            // stats survive: a buffer is not a seek.
            if (buffering && est >= 0f) {
                est = cur
                at = mono
                raw = cur
                rawAt = mono
                lastMsgAt = nowMs
                last = cur
                return cur
            }
            // truth while paused/seeking (web parity): the reported value
            // IS the timeline - and the estimator re-seeds cleanly. The
            // unseeded sentinel is the STATE (est < 0), never a wall value -
            // a clock that happens to read 0 must not trap the estimator in
            // re-seed mode (found by the JVM suite).
            if (paused || seeking || est < 0f) {
                est = cur
                at = mono
                raw = cur
                rawAt = mono
                lastMsgAt = nowMs
                lag = 0f
                last = cur
                rateEst = 0f
                rateN = 0
                return cur
            }
            // MEASURED speed wins over any claimed rate (claimed = fallback)
            val rateBefore =
                if (rateN > 0 && rateEst >= 0f) rateEst
                else (if (rate > 0f) rate else 1f)
            // stall evidence (never fires for sparse-but-healthy providers):
            //   fast: provider pulses ARE arriving but the position is
            //         frozen (1.2s) - a real stall
            //   slow: total position silence for 8s
            val staleFor = mono - (if (raw >= 0f) rawAt else mono)
            val msgFresh = provMsgAt > 0L && (nowMs - provMsgAt) < 1500L
            val stalled = (msgFresh && staleFor > 1200L) || staleFor > 8000L
            // free-run between measurements at the winning rate - frozen
            // solid while the evidence says the picture is stalled
            var e = if (stalled) est else est + ((mono - at) / 1000f) * rateBefore
            if (cur != raw) {
                // v5: a slightly-BACKWARD step with no seek is a stale /
                // out-of-order message (old timeupdate arriving late) -
                // ignore it entirely; free-run holds truth better
                val backward = cur < raw - 0.05f
                if (backward && !seeking && kotlin.math.abs(cur - raw) < 2.5f) {
                    // swallowed
                } else {
                // ---- a REAL provider measurement arrived (the ONLY place
                // ---- correction may run - message-gated, never per-tick)
                val dw = (mono - (if (raw >= 0f) rawAt else mono)) / 1000f
                val dc = cur - raw
                // implausible samples never teach the rate (seek echoes,
                // clock jumps, impossible speeds)
                if (dw > 0.05f && dw < 10f && dc >= 0f && dc / dw < 8f) {
                    val inst = dc / dw
                    rateEst = when {
                        rateN == 0 -> inst
                        // fast adoption when the speed really changed
                        kotlin.math.abs(inst - rateEst) > 0.25f ->
                            rateEst * 0.2f + inst * 0.8f
                        // steady state: slow EMA
                        else -> rateEst * 0.6f + inst * 0.4f
                    }
                    rateN += 1
                }
                // transport-lag learning: the residual of free-run ahead of
                // this message is presumed transport delay. NATIVE reality:
                // SB_HOOK reports from the <video> element itself (timeupdate,
                // throttled to 250ms) - messages are near-real-time, so the
                // believable lag is tiny. The web's 2.0s cap let a cold-start
                // overshoot LEARN itself as permanent lag (a self-reinforcing
                // ~1s caption lead - caught by the JVM suite); the native cap
                // is 0.35s with fast decay toward zero when not corroborated.
                val lagGuess = (e - cur).coerceIn(0f, 0.35f)
                lag = lag * 0.6f + lagGuess * 0.25f
                val target = cur + lag // where the media really is now
                val innov = target - e
                if (kotlin.math.abs(innov) > 2.5f) {
                    // seek / jump / drift beyond repair: snap to truth and
                    // re-measure the speed from scratch
                    e = cur
                    lag = 0f
                    rateEst = 0f
                    rateN = 0
                    last = e
                } else {
                    // smooth correction, never a yank
                    e += innov * 0.3f
                }
                raw = cur
                rawAt = mono
                lastMsgAt = nowMs
                }
            }
            // v5: BOUNDED backward heal (<=15%/s) - an overshoot (lag-EMA
            // overestimate after stalls) heals toward the measured truth
            // instead of pinning captions early forever (the old absolute
            // clamp made a transient overshoot permanent); never a yank
            if (last >= 0f && e < last) {
                val elapsed = (mono - at).coerceAtLeast(0L) / 1000f
                e = maxOf(last - 0.15f * elapsed, e)
            }
            last = e
            est = e
            at = mono
            e
        } catch (e: Exception) {
            if (truth > 0f) truth else 0f
        }
    }

    /** A REAL seek (the app's own seek command or scrub): snap instantly
        and reset the speed measurement (a seek invalidates it). This is
        the ONLY way the caption timeline ever moves backward. */
    fun snap(pos: Float) {
        est = pos
        raw = pos
        // the seek target IS a measurement: re-anchor the delta bases here
        // (rawAt = 0 was a "untracked" sentinel that a real clock can never
        // distinguish from boot - the JVM suite exposed it)
        rawAt = mono()
        lag = 0f
        last = pos
        rateEst = 0f
        rateN = 0
        at = mono()
    }

    /** Diagnostics (§21): what the estimator believes right now - all real
        measurements, never invented values. */
    fun debug(): Debug = Debug(est, rateEst, rateN, lag)

    data class Debug(
        val est: Float,
        val measuredRate: Float,
        val rateSamples: Int,
        val lag: Float,
    )
}
