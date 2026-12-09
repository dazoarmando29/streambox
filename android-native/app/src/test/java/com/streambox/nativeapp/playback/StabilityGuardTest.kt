package com.streambox.nativeapp.playback

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** Deterministic tests for the shared hard-recovery budget (§7): source
    reloads and WebView rebuilds are bounded and spaced so the stall ladder
    and the guard can never loop together. */
class StabilityGuardTest {

    companion object {
        // each test draws a monotonically-INCREASING time base - shared across
        // instances (JUnit creates a fresh test object per method) and across
        // arbitrary method order (the guard's gap math needs wall time to move)
        private val base = java.util.concurrent.atomic.AtomicLong(0)
        private fun t0(): Long = base.addAndGet(100_000_000L)
    }

    @Test
    fun `hard recovery - spaced and bounded`() {
        val t0 = t0()
        assertTrue("first claim is allowed", StabilityGuard.claimHardRecovery(t0, 20_000L))
        assertFalse("a second claim inside the gap must be denied", StabilityGuard.claimHardRecovery(t0 + 5_000L, 20_000L))
        assertTrue("after the gap a claim is allowed", StabilityGuard.claimHardRecovery(t0 + 21_000L, 20_000L))
        // the hourly bucket holds 8 total; 2 are used - exactly 6 more pass
        var okN = 0
        for (i in 0 until 12) {
            if (StabilityGuard.claimHardRecovery(t0 + 41_000L + i * 21_000L, 20_000L)) okN++
        }
        assertEquals("hourly budget must cap hard recoveries at 8", 6, okN)
    }

    @Test
    fun `hard recovery - hourly window resets`() {
        // a fresh hour bucket (isolated from the other test by hours of wall)
        val t0 = t0()
        assertTrue(StabilityGuard.claimHardRecovery(t0, 10_000L))
        var okN = 0
        for (i in 0 until 12) {
            if (StabilityGuard.claimHardRecovery(t0 + 12_000L + i * 11_000L, 10_000L)) okN++
        }
        assertEquals(7, okN) // 8 - 1 already used in this hour
        // next hour: budget is fresh again
        assertTrue("the next hour must allow recovery again", StabilityGuard.claimHardRecovery(t0 + 3_600_000L, 10_000L))
    }

    @Test
    fun `hard recovery - kinds do not bypass each other`() {
        // a rebuild claim (10s gap) and a reload claim (20s gap) draw from the
        // SAME bucket: interleaving them can never exceed the hourly cap
        val t0 = t0()
        var okN = 0
        if (StabilityGuard.claimHardRecovery(t0, 10_000L)) okN++
        if (StabilityGuard.claimHardRecovery(t0 + 11_000L, 20_000L)) okN++ // denied: 11s < 20s
        for (i in 0 until 10) {
            if (StabilityGuard.claimHardRecovery(t0 + 32_000L + i * 21_000L, 20_000L)) okN++
        }
        assertEquals("one shared budget regardless of kind", 8, okN)
    }
}
