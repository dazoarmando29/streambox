package com.streambox.nativeapp.playback

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import kotlin.math.abs

/** Deterministic regression suite for the caption clock (§22: subtitle
    timing cases). Every scenario drives the REAL CaptionClock with an
    injected monotonic clock - no device, no player, no flakiness.

    Covered here (the clock's half of §22):
      - subtitles never advance while paused or buffering
      - buffering freezes IMMEDIATELY (v6 - the old rules allowed ~8s of
        free-run ahead of a frozen picture)
      - clock overshoot heals downward within the bounded rate (never a yank)
      - stale/out-of-order backward messages are swallowed
      - only a real seek moves the timeline backward
      - measured speed beats a lying claimed rate
      - real speed changes (1.5x) are followed
      - stall freeze with fresh pulses; sparse providers never false-freeze
      - duplicate messages are idempotent
      - no cumulative drift over a two-hour session (controlled fixture) */
class CaptionClockTest {

    private var t = 0L
    private val clock = CaptionClock { t }

    private fun tick(ms: Long) { t += ms }

    private fun seed(truth: Float = 0f) {
        // one paused call seeds the estimator at the reported truth
        clock.now(truth, 1f, paused = true, seeking = false, nowMs = t)
    }

    @Test
    fun `paused - captions never advance`() {
        seed(50f)
        val a = clock.now(50f, 1f, paused = true, seeking = false, nowMs = t)
        tick(5000)
        val b = clock.now(50f, 1f, paused = true, seeking = false, nowMs = t)
        assertEquals("timeline must hold while paused", a, b, 1e-6f)
    }

    @Test
    fun `buffering - freezes immediately at the reported truth (v6)`() {
        seed(10f)
        clock.now(10f, 1f, paused = false, seeking = false, nowMs = t)
        // 3 seconds of rebuffering with a frozen reported position: the OLD
        // rules free-ran for up to 8s here - the timeline must NOT advance
        repeat(6) {
            tick(500)
            val v = clock.now(10f, 1f, paused = false, seeking = false, nowMs = t, buffering = true)
            assertTrue("buffering must hold the truth, got $v", abs(v - 10f) <= 0.001f)
        }
    }

    @Test
    fun `buffering does not reset the measured speed`() {
        seed(0f)
        // teach a 1.5x measured speed
        repeat(10) {
            tick(1000)
            clock.now(it * 1.5f + 1.5f, 1f, paused = false, seeking = false, nowMs = t)
        }
        // one buffering moment must not throw the measurement away
        tick(500)
        clock.now(16.5f, 1f, paused = false, seeking = false, nowMs = t, buffering = true)
        val d = clock.debug()
        assertTrue("measured rate should survive a buffer (got ${d.measuredRate})", d.rateSamples > 0 && d.measuredRate > 1.2f)
    }

    @Test
    fun `stale backward message is swallowed - never a yank`() {
        seed(100f)
        clock.now(100f, 1f, paused = false, seeking = false, nowMs = t)
        tick(300)
        val before = clock.now(100f, 1f, paused = false, seeking = false, nowMs = t)
        // an old timeupdate arrives late: 0.4s BEHIND - must be ignored
        val after = clock.now(99.6f, 1f, paused = false, seeking = false, nowMs = t)
        assertTrue("stale echo must not yank captions back", after >= before - 0.02f)
    }

    @Test
    fun `only a real seek moves the timeline backward`() {
        seed(100f)
        clock.now(100f, 1f, paused = false, seeking = false, nowMs = t)
        tick(300)
        // a small backward step WITHOUT seeking is a stale echo: ignored
        val stale = clock.now(99.7f, 1f, paused = false, seeking = false, nowMs = t)
        assertTrue("non-seek backward step must not move the timeline", stale >= 99.9f)
        // a genuine seek snaps exactly (the only sanctioned backward move)
        tick(200)
        val seeked = clock.now(60f, 1f, paused = false, seeking = true, nowMs = t)
        assertEquals("real seek must snap exactly", 60f, seeked, 1e-4f)
    }

    @Test
    fun `measured speed beats a lying claimed rate`() {
        seed(0f)
        // media advances at 1.0x while the provider CLAIMS 3.0x
        var truth = 0f
        repeat(12) {
            tick(1000)
            truth += 1f
            clock.now(truth, 3f, paused = false, seeking = false, nowMs = t)
        }
        // after 12 measured seconds the estimate must sit at ~12s (not 36s)
        tick(100)
        val v = clock.now(truth, 3f, paused = false, seeking = false, nowMs = t)
        assertTrue("claimed 3x must never win over measured 1x (got $v)", abs(v - truth) < 0.6f)
    }

    @Test
    fun `real speed changes are followed`() {
        seed(0f)
        var truth = 0f
        repeat(6) { tick(1000); truth += 1f; clock.now(truth, 1f, paused = false, seeking = false, nowMs = t) }
        repeat(6) { tick(1000); truth += 1.5f; clock.now(truth, 1f, paused = false, seeking = false, nowMs = t) }
        tick(100)
        val v = clock.now(truth, 1f, paused = false, seeking = false, nowMs = t)
        assertTrue("1.5x playback must be tracked (got $v vs $truth)", abs(v - truth) < 1.0f)
        assertTrue("measured rate should reflect the speed change", clock.debug().measuredRate > 1.15f)
    }

    @Test
    fun `stall freeze - fresh pulses but a frozen position`() {
        seed(30f)
        clock.now(30f, 1f, paused = false, seeking = false, nowMs = t)
        // pulses keep arriving (provMsgAt fresh) but the position is frozen.
        // The v5 evidence window is 1.2s: the timeline may creep for at most
        // that long before the stall is CONFIRMED, then it freezes solid and
        // never advances again while the picture is frozen.
        var settled = 0f
        var lastV = 0f
        for (i in 0 until 8) {
            tick(500)
            lastV = clock.now(30f, 1f, paused = false, seeking = false, nowMs = t, provMsgAt = t)
            if (i == 3) settled = lastV
        }
        assertTrue("stall detection window is bounded (creep was ${lastV - 30f})", lastV <= 31.6f)
        assertTrue("once stalled the timeline must freeze (moved ${abs(lastV - settled)})", abs(lastV - settled) <= 0.02f)
    }

    @Test
    fun `sparse healthy provider never false-freezes`() {
        seed(0f)
        clock.now(0f, 1f, paused = false, seeking = false, nowMs = t)
        // no pulses at all (provMsgAt = 0) but truth advances on every rare
        // message: within the 8s silence window the timeline must keep up
        var truth = 0f
        tick(3000); truth += 3f
        val v = clock.now(truth, 1f, paused = false, seeking = false, nowMs = t)
        assertTrue("quiet-but-healthy providers must not freeze (got $v)", v > 2f)
    }

    @Test
    fun `duplicate messages are idempotent`() {
        seed(20f)
        clock.now(20f, 1f, paused = false, seeking = false, nowMs = t)
        tick(250)
        val a = clock.now(20f, 1f, paused = false, seeking = false, nowMs = t)
        tick(1)
        val b = clock.now(20f, 1f, paused = false, seeking = false, nowMs = t)
        assertTrue("an identical repeated message must not jump the timeline", abs(a - b) < 0.05f)
    }

    @Test
    fun `overshoot heals downward within the bounded rate - never a yank`() {
        // build a modest overshoot: a gap of free-run (no messages) pulls the
        // estimate ~1.5s ahead of the media, then the next message corrects
        seed(0.5f)
        clock.now(0.5f, 1f, paused = false, seeking = false, nowMs = t)
        tick(1500)
        val free = clock.now(0.5f, 1f, paused = false, seeking = false, nowMs = t) // ~2.0
        tick(250)
        // media truth is 1.0 - well within the smooth-correction range
        val pulled = clock.now(1.0f, 1f, paused = false, seeking = false, nowMs = t)
        assertTrue("correction should pull down toward truth", pulled < free - 0.02f)
        // the descent must obey the bounded heal (<=15%/s): with 0.25s since
        // the last output the clamp allows at most ~0.0375s of descent here
        assertTrue("descent must be gentle (bounded heal)", pulled > free - 0.06f)
        // now the descent must obey the bounded heal (<=15%/s): let 4s pass
        var prev = pulled
        var worstStep = 0f
        for (i in 0 until 8) {
            tick(500)
            val v = clock.now(1.0f, 1f, paused = false, seeking = false, nowMs = t)
            if (prev - v > worstStep) worstStep = prev - v
            prev = v
        }
        assertTrue("descent must be gentle (max step $worstStep)", worstStep <= 0.16f * 0.75f)
    }

    @Test
    fun `two-hour session - no cumulative drift on a controlled fixture`() {
        // the acceptance target: a correctly aligned fixture must not drift
        // over a two-hour session (this is the deterministic fixture half;
        // physical-hardware validation is tracked separately)
        seed(0f)
        clock.now(0f, 1f, paused = false, seeking = false, nowMs = t)
        var truth = 0f
        var worst = 0f
        for (i in 0 until 7200) { // 7200 x 1s = 2 hours
            tick(1000)
            truth += 1f
            val v = clock.now(truth, 1f, paused = false, seeking = false, nowMs = t)
            val err = abs(v - truth)
            if (err > worst) worst = err
        }
        assertTrue("no cumulative drift: worst error was $worst", worst < 0.25f)
        val final = clock.now(truth, 1f, paused = false, seeking = false, nowMs = t)
        assertTrue("final error must stay tiny (got ${abs(final - truth)})", abs(final - truth) < 0.1f)
    }

    @Test
    fun `units - truth is seconds and the output follows it exactly once`() {
        // the offset seam is OUTSIDE the clock: the estimator output is the
        // pure media timeline; any user offset is added afterwards, so no
        // correction is ever applied twice (structural contract, §10)
        seed(120f)
        val v = clock.now(120f, 1f, paused = true, seeking = false, nowMs = t)
        assertEquals("clock emits the media timeline - no offset baked in", 120f, v, 1e-4f)
    }
}
