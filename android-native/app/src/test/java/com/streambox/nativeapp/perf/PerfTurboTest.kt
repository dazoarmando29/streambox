package com.streambox.nativeapp.perf

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** Deterministic tests for the perf instrumentation (§23) and the TV Turbo
    adaptive profiles (§19) - pure logic, no device needed. */
class PerfTurboTest {

    @Test
    fun `perf - disabled means zero cost and zero samples`() {
        Perf.enabled = false
        Perf.reset()
        Perf.mark("home_render", 123)
        Perf.count("net_request")
        assertTrue("disabled perf must record nothing", Perf.snapshot().isEmpty() && Perf.counters().isEmpty())
    }

    @Test
    fun `perf - aggregates are real (n, median, p95, max)`() {
        Perf.enabled = true
        Perf.reset()
        for (i in 1..100) Perf.mark("home_render", i.toLong()) // 1..100 ms
        val s = Perf.snapshot()["home_render"]!!
        assertEquals(100.0, s[0], 0.001)
        assertEquals(51.0, s[1], 0.001)   // median (upper-median index, documented)
        assertEquals(96.0, s[2], 0.001)   // p95 index over the sorted sample
        assertEquals(100.0, s[3], 0.001)  // max
        Perf.count("net_request", 3)
        assertEquals(3, Perf.counters()["net_request"])
    }

    @Test
    fun `perf - ring buffer is bounded`() {
        Perf.enabled = true
        Perf.reset()
        for (i in 1..5000) Perf.mark("m", i.toLong())
        assertEquals("samples must never grow unbounded", 400.0, Perf.snapshot()["m"]!![0], 0.001)
    }

    @Test
    fun `perf - export is sanitized (no urls, no credentials) and bounded`() {
        Perf.enabled = true
        Perf.reset()
        Perf.mark("player_first_frame", 320)
        Perf.count("cache_hit", 2)
        val out = Perf.export()
        assertTrue("export carries the metric", out.contains("player_first_frame"))
        assertTrue("export carries counters", out.contains("cache_hit"))
        assertFalse("no URLs may leak", out.contains("http") || out.contains("www."))
        assertFalse("no query strings may leak", out.contains("?") || out.contains("&"))
        assertTrue("export is one bounded json object", out.startsWith("{") && out.endsWith("}"))
    }

    @Test
    fun `turbo - weak TV hardware resolves to TURBO with lean budgets`() {
        Turbo.preference = Turbo.Profile.AUTO
        Turbo.configure(tv = true, memoryClassMb = 256)
        assertTrue(Turbo.current() == Turbo.Profile.TURBO)
        val b = Turbo.budget()
        assertEquals(0.75f, b.imageScale)
        assertFalse("no decorative motion in TURBO", b.animations)
        assertEquals("no background prefetch on weak devices", 0, b.prefetchItems)
    }

    @Test
    fun `turbo - capable devices keep full visuals`() {
        Turbo.preference = Turbo.Profile.AUTO
        Turbo.configure(tv = true, memoryClassMb = 1024)
        assertTrue(Turbo.current() == Turbo.Profile.HIGH)
        val b = Turbo.budget()
        assertEquals(1.0f, b.imageScale)
        assertTrue(b.animations)
    }

    @Test
    fun `turbo - pressure downgrades immediately, recovery needs the clean window`() {
        Turbo.preference = Turbo.Profile.AUTO
        Turbo.configure(tv = true, memoryClassMb = 1024)
        val t0 = 10_000_000L
        Turbo.notePressure(t0)
        assertTrue("pressure must downgrade at once", Turbo.current() == Turbo.Profile.TURBO)
        Turbo.maybeRecover(t0 + 60_000L)
        assertTrue("no flapping: upgrade only after the sustained clean window", Turbo.current() == Turbo.Profile.TURBO)
        Turbo.maybeRecover(t0 + 121_000L)
        assertTrue("a long clean period upgrades again", Turbo.current() == Turbo.Profile.HIGH)
    }

    @Test
    fun `turbo - sustained jank downgrades through AUTO`() {
        Turbo.preference = Turbo.Profile.AUTO
        Turbo.configure(tv = true, memoryClassMb = 1024)
        val t0 = 20_000_000L
        for (i in 0 until 6) Turbo.noteFrame(janky = true, nowMs = t0 + i * 100)
        assertTrue("six janky frames in a window = pressure", Turbo.current() == Turbo.Profile.TURBO)
    }

    @Test
    fun `turbo - explicit preference pins the profile`() {
        Turbo.setProfile(Turbo.Profile.HIGH)
        Turbo.notePressure(30_000_000L)
        assertTrue("an explicit choice must never be auto-downgraded", Turbo.current() == Turbo.Profile.HIGH)
        Turbo.setProfile(Turbo.Profile.AUTO)
    }
}
