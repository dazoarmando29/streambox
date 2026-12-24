package com.streambox.nativeapp.playback

import com.streambox.nativeapp.api.Cue
import com.streambox.nativeapp.api.Subs
import org.junit.Test
import java.io.File
import kotlin.math.abs
import kotlin.math.min
import kotlin.math.sin
import kotlin.test.assertEquals
import kotlin.test.assertTrue
import kotlin.test.fail

/** Smart Subtitle Engine 3.0 - JVM regression suite (the native line of the
    web build's tools/subsync-audio-regression.js).

    Two layers, BOTH required to pass:
      A. DSP units (synthetic): FFT round-trip, xcorr identity normalization,
         offset house convention, spectral-subtraction edge safety.
      B. REAL-speech fixture (Windows SAPI speech, committed as a test
         resource): every timing scenario measured against the independently
         constructed ground truth. The same fixture family backs the web
         benchmark (SMART-SUBTITLE-ENGINE-3.0-BENCHMARK.md) - both platforms
         must hold the same numbers.

    Failures print details; no assertion is weakened to pass. */
class SubSync3Test {

    // ---------- fixture loading ----------
    private fun classpath(name: String): File {
        val url = javaClass.classLoader.getResource(name) ?: fail("missing resource $name")
        return File(url.toURI())
    }

    /** 8kHz mono 16-bit PCM WAV reader (the committed fixture). */
    private fun readWav(f: File): FloatArray {
        val b = f.readBytes()
        assertTrue(b.size > 44, "wav too short")
        assertEquals("RIFF", String(b, 0, 4, Charsets.US_ASCII))
        val byteRate = le32(b, 28)
        val channels = le16(b, 22)
        val bits = le16(b, 34)
        assertEquals(8000, byteRate / channels / (bits / 8), "fixture must be 8kHz mono 16-bit")
        val dataIdx = findDataChunk(b)
        val n = (b.size - dataIdx) / 2
        val out = FloatArray(n)
        for (i in 0 until n) {
            val v = ((b[dataIdx + 2 * i].toInt() and 0xFF) or (b[dataIdx + 2 * i + 1].toInt() shl 8)).toShort()
            out[i] = v / 32768f
        }
        return out
    }

    private fun le32(b: ByteArray, o: Int) =
        (b[o].toInt() and 0xFF) or ((b[o + 1].toInt() and 0xFF) shl 8) or
            ((b[o + 2].toInt() and 0xFF) shl 16) or (b[o + 3].toInt() shl 24)

    private fun le16(b: ByteArray, o: Int) = (b[o].toInt() and 0xFF) or ((b[o + 1].toInt() and 0xFF) shl 8)

    private fun findDataChunk(b: ByteArray): Int {
        var o = 12
        while (o + 8 <= b.size) {
            val id = String(b, o, 4, Charsets.US_ASCII)
            val len = le32(b, o + 4)
            if (id == "data") return o + 8
            o += 8 + len + (len and 1)
        }
        fail("no data chunk")
        error("unreachable")
    }

    private fun pcm(): FloatArray = readWav(classpath("subsync-speech.wav"))

    private fun truthCues(): List<Cue> = Subs.parse(classpath("subsync-truth.srt").readText())

    private fun shifted(cues: List<Cue>, d: Float): List<Cue> =
        cues.map { Cue(it.s + d, it.e + d, it.text) }

    private fun scaled(cues: List<Cue>, k: Float): List<Cue> =
        cues.map { Cue(it.s * k, it.e * k, it.text) }

    private fun wrongRhythm(): List<Cue> {
        val out = ArrayList<Cue>()
        var t = 14f
        var i = 0
        while (t < 170f) {
            out.add(Cue(t, t + 2.4f, "wrong pattern " + i++))
            t += 6.1f
        }
        return out
    }

    // ---------- A. DSP units (synthetic) ----------
    @Test
    fun `A1 offset convention - subs 5s late means minus 5`() {
        // speech burst at t=100 (media), cue at 105: the engine must answer -5
        val sr = 8000
        val pcm = FloatArray(sr * 30)
        for (i in sr * 10 until sr * 11.2f.toInt()) pcm[i] = 0.6f * sin(i * 0.09f).toFloat()
        val cues = listOf(Cue(15f, 16.2f, "a"), Cue(105f, 106.2f, "b"))
        val r = SubSync3.analyzeWindow(pcm, sr, 90f, cues, maxLagSec = 35f, minCues = 1)
        assertTrue(r.ok, "ok expected: " + r.why)
        assertTrue(abs(r.offset + 5f) < 0.15f, "offset=${r.offset} (want ~ -5)")
    }

    @Test
    fun `A2 refusal on synthetic silence`() {
        val sr = 8000
        val pcm = FloatArray(sr * 20) // digital silence
        val cues = (0 until 10).map { Cue(1f + it * 5f, 2.5f + it * 5f, "c$it") }
        val r = SubSync3.analyzeWindow(pcm, sr, 0f, cues)
        assertTrue(!r.ok, "silence must refuse")
        assertEquals("no-speech", r.why)
    }

    @Test
    fun `A3 too-few-cues refusal`() {
        val sr = 8000
        val pcm = FloatArray(sr * 20)
        for (i in pcm.indices) pcm[i] = 0.3f * sin(i * 0.05f)
        val r = SubSync3.analyzeWindow(pcm, sr, 0f, listOf(Cue(1f, 2f, "only")))
        assertTrue(!r.ok)
    }

    // ---------- B. real-speech scenarios ----------
    private data class ScenResult(val med: Float, val p95: Float, val conf: Float, val ok: Boolean, val off: Float)

    /** One scenario: two 45s windows (production first-window size), lag
        search +-120s, applied as constant offset (+ two-window drift fit),
        scored per cue against the ground truth. */
    private fun scenario(cues: List<Cue>, truth: List<Cue>, mustRefuse: Boolean): ScenResult {
        val pcm = pcm()
        val sr = 8000
        val windows = listOf(40f to 45f, 130f to 45f)
        val results = ArrayList<SubSync3.Result>()
        for ((t0, dur) in windows) {
            val a = (t0 * sr).toInt()
            val b = ((t0 + dur) * sr).toInt()
            if (b > pcm.size) continue
            val seg = pcm.copyOfRange(a, b)
            val r = SubSync3.analyzeWindow(seg, sr, t0, cues)
            results.add(r)
            if (mustRefuse) break
        }
        val applied = results.filter { it.ok }
        if (mustRefuse) {
            return ScenResult(0f, 0f, results.maxOfOrNull { it.confidence } ?: 0f,
                results.none { it.ok && it.confidence >= 0.55f }, 0f)
        }
        assertTrue(applied.isNotEmpty(), "no confident window: " + results.joinToString { it.why })
        val r1 = applied[0]
        var scale = 1f
        var off = r1.offset
        if (applied.size >= 2) {
            val m1 = r1.t0 + r1.dur / 2f
            val m2 = applied[1].t0 + applied[1].dur / 2f
            val c1 = m1 - r1.offset
            val c2 = m2 - applied[1].offset
            if (abs(c2 - c1) > 45f) {
                val s = (m2 - m1) / (c2 - c1)
                if (s in 0.85f..1.18f) {
                    scale = s
                    off = m1 - c1 * s
                }
            }
        }
        val errs = ArrayList<Float>()
        for ((i, g) in truth.withIndex()) {
            if (i >= cues.size) break
            val displayed = cues[i].s * scale + off
            errs.add(abs(displayed - g.s))
        }
        errs.sort()
        val med = errs[errs.size / 2]
        val p95 = errs[min(errs.size - 1, (0.95 * errs.size).toInt())]
        return ScenResult(med, p95, applied.maxOf { it.confidence }, true, off)
    }

    @Test
    fun `B1 in-sync stays unchanged`() {
        val truth = truthCues()
        val r = scenario(truth, truth, mustRefuse = false)
        assertTrue(r.med <= 0.25f, "med=${r.med}")
        assertTrue(r.p95 <= 0.75f, "p95=${r.p95}")
        assertTrue(abs(r.off) <= 0.25f, "no destructive correction: off=${r.off}")
        assertTrue(r.conf >= 0.70f, "conf=${r.conf}")
    }

    @Test
    fun `B2 subs half second late`() {
        val truth = truthCues()
        val r = scenario(shifted(truth, 0.5f), truth, mustRefuse = false)
        assertTrue(r.med <= 0.25f, "med=${r.med}")
        assertTrue(r.p95 <= 0.75f, "p95=${r.p95}")
        assertTrue(r.conf >= 0.70f, "conf=${r.conf}")
    }

    @Test
    fun `B3 subs half second early`() {
        val truth = truthCues()
        val r = scenario(shifted(truth, -0.5f), truth, mustRefuse = false)
        assertTrue(r.med <= 0.25f, "med=${r.med}")
        assertTrue(r.conf >= 0.70f, "conf=${r.conf}")
    }

    @Test
    fun `B4 subs 5s late`() {
        val truth = truthCues()
        val r = scenario(shifted(truth, 5f), truth, mustRefuse = false)
        assertTrue(r.med <= 0.25f, "med=${r.med}")
        assertTrue(r.p95 <= 0.75f, "p95=${r.p95}")
        assertTrue(r.conf >= 0.70f, "conf=${r.conf}")
    }

    @Test
    fun `B5 subs 5s early`() {
        val truth = truthCues()
        val r = scenario(shifted(truth, -5f), truth, mustRefuse = false)
        assertTrue(r.med <= 0.25f, "med=${r.med}")
        assertTrue(r.conf >= 0.70f, "conf=${r.conf}")
    }

    @Test
    fun `B6 subs 30s late - CAM-grade offset search`() {
        val truth = truthCues()
        val r = scenario(shifted(truth, 30f), truth, mustRefuse = false)
        assertTrue(r.med <= 0.25f, "med=${r.med}")
        assertTrue(abs(r.off + 30f) < 0.5f, "off=${r.off}")
        assertTrue(r.conf >= 0.70f, "conf=${r.conf}")
    }

    @Test
    fun `B7 drift - frame-rate class recovered by the two-window fit`() {
        val truth = truthCues()
        val r = scenario(scaled(truth, 1.004f), truth, mustRefuse = false)
        assertTrue(r.med <= 0.30f, "med=${r.med}")
        assertTrue(r.p95 <= 0.90f, "p95=${r.p95}")
    }

    @Test
    fun `B8 wrong-rhythm file is refused - no false alignment`() {
        val truth = truthCues()
        val r = scenario(wrongRhythm(), truth, mustRefuse = true)
        assertTrue(r.ok, "wrong file must be refused (best conf=${r.conf})")
        assertTrue(r.conf < 0.55f, "refused confidence must stay below the apply gate: ${r.conf}")
    }
}
