package com.streambox.nativeapp.playback

import com.streambox.nativeapp.perf.Turbo
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/** Deterministic pin for the picture-pass policy (0.272 micro-stutter
    audit): the per-frame SVG convolve is an explicit choice, TV never pays
    it, and recovery/stability states spend zero GPU on the picture pass. */
class PicturePassTest {

    private fun lvl(
        big: Boolean,
        fluid: FluidMotion.Profile = FluidMotion.Profile.AUTO,
        turbo: Turbo.Profile = Turbo.Profile.HIGH,
        slow: Boolean = false,
    ) = PicturePass.level(big, fluid, turbo, slow)

    @Test
    fun `tv never pays the per-frame convolve - any mode, any profile`() {
        for (fluid in FluidMotion.Profile.entries) {
            for (turbo in Turbo.Profile.entries) {
                for (slow in listOf(false, true)) {
                    val l = lvl(big = true, fluid = fluid, turbo = turbo, slow = slow)
                    assertTrue("TV must never get the convolve (got $l for $fluid/$turbo/slow=$slow)", l <= 1)
                }
            }
        }
    }

    @Test
    fun `phones - the full sharpen is BOOST-only, never a default`() {
        assertEquals(1, lvl(big = false, fluid = FluidMotion.Profile.AUTO))
        assertEquals(1, lvl(big = false, fluid = FluidMotion.Profile.SMOOTH))
        assertEquals(1, lvl(big = false, fluid = FluidMotion.Profile.BALANCED))
        assertEquals(1, lvl(big = false, fluid = FluidMotion.Profile.CINEMATIC))
        assertEquals(2, lvl(big = false, fluid = FluidMotion.Profile.BOOST))
    }

    @Test
    fun `recovery and stability spend zero GPU on the picture pass`() {
        // A slow/stalling session stands the pass down entirely.
        assertEquals(0, lvl(big = false, slow = true))
        // TV Turbo = stability first for 1-2GB hardware.
        assertEquals(0, lvl(big = false, fluid = FluidMotion.Profile.BOOST, turbo = Turbo.Profile.TURBO))
        assertEquals(0, lvl(big = true, turbo = Turbo.Profile.TURBO))
        // The user's explicit "Off" is obeyed everywhere.
        assertEquals(0, lvl(big = false, fluid = FluidMotion.Profile.OFF))
    }

    @Test
    fun `every phone level stays inside the documented 0-2 ladder`() {
        for (fluid in FluidMotion.Profile.entries) {
            for (turbo in Turbo.Profile.entries) {
                val l = lvl(big = false, fluid = fluid, turbo = turbo)
                assertTrue("level must be 0..2", l in 0..2)
            }
        }
    }
}
