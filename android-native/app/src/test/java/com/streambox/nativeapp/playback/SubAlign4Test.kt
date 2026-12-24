package com.streambox.nativeapp.playback

import com.streambox.nativeapp.api.Cue
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Test
import kotlin.math.abs
import kotlin.math.round

/** SubAlign 4.0 - JVM regression suite (the native line of the web build's
    tools/subalign4-regression.js).

    Exercises the Engine 4.0 audio-free alignment core and the dialogue
    text-matching engine against INDEPENDENT ground truth: cues are built from
    a known timeline and then deliberately mis-timed, so the correct answer is
    known by construction. The fixture builders use the same deterministic LCG
    (`s = s*1664525 + 1013904223`) as the JS suite, so every number here is
    reproducible on both platforms.

    Covers the spec's scenario list where it applies without audio:
      correct subtitles requiring no correction, a completely incorrect file,
      5s/30s/120s/300s/600s offsets, progressive drift, missing opening /
      missing middle / added middle scenes, discontinuities, cross-language
      timing, already-synchronized files, and honest refusals.

    Failures print details; no assertion is weakened to pass. */
class SubAlign4Test {

    // ---------- fixture builders (identical to the JS suite) ----------

    /** A deterministic pseudo-random generator so every run is identical. */
    private class Rng(seed: Long) {
        private var s = seed and 0xFFFFFFFFL
        fun next(): Double {
            s = (s * 1664525 + 1013904223) and 0xFFFFFFFFL
            return s / 4294967296.0
        }
    }

    /** JS `+x.toFixed(d)`: round to d decimals, ties toward +infinity. */
    private fun roundTo(x: Double, d: Int): Double {
        val f = Math.pow(10.0, d.toDouble())
        return round(x * f) / f
    }

    /** Build a natural-feeling dialogue cue list on the REAL movie timeline,
        `dur` seconds long, alternating speech bursts and pauses. */
    private fun makeCues(dur: Double, seed: Long, startAt: Double? = null): List<Cue> {
        val r = Rng(seed)
        val cues = ArrayList<Cue>()
        var t = startAt ?: (6 + r.next() * 8)
        while (t < dur - 3) {
            val speech = 1.1 + r.next() * 3.4
            cues.add(Cue(roundTo(t, 3).toFloat(), roundTo(t + speech, 3).toFloat(), ""))
            t += speech + (0.45 + r.next() * 4.2) // gap: the rhythm fingerprint
        }
        return cues
    }

    /** Attach dialogue text: distinctive sentences, so text tests are meaningful. */
    private val WORDS = (
        "the mission is already in motion doctor we are out of time listen to me very carefully " +
            "they crossed the river before dawn nobody gave the order for that evacuation " +
            "you will not take another step toward that door she has been missing since tuesday " +
            "the signal came from inside the station itself bring the children to the shelter now " +
            "everything we built here will be gone by morning hold that position until they arrive"
        ).split(" ")

    private fun attachText(cues: List<Cue>, seed: Long): List<Cue> {
        val r = Rng(seed)
        return cues.map {
            val n = 4 + (r.next() * 6).toInt()
            val out = ArrayList<String>()
            for (i in 0 until n) out.add(WORDS[(r.next() * WORDS.size).toInt()])
            Cue(it.s, it.e, out.joinToString(" "))
        }
    }

    /** Apply a known transform: `tgtTime = mediaTime / scale - off`, i.e. the
        target file is `off` seconds LATE and plays at `scale` rate. */
    private fun misTime(cues: List<Cue>, off: Double, scale: Double = 1.0): List<Cue> =
        cues.map {
            Cue(
                roundTo(it.s.toDouble() / scale - off, 4).toFloat(),
                roundTo(it.e.toDouble() / scale - off, 4).toFloat(),
                it.text,
            )
        }

    /** Cut a scene out of a cue list (simulates a different edit). */
    private fun cutRange(cues: List<Cue>, from: Double, to: Double): List<Cue> =
        cues.filterNot { it.s >= from && it.e <= to }

    // ---------- assertion helpers ----------
    private fun near(x: Double, y: Double, tol: Double, msg: String) {
        // format the numbers FIRST: message text may contain '%' (e.g. "4%")
        // and must never be parsed as part of the format string
        val detail = String.format(java.util.Locale.US, "got %.3f, want %.3f +/- %.3f", x, y, tol)
        assertTrue("$msg ($detail)", abs(x - y) <= tol)
    }

    private fun mustNotThrow(name: String, fn: () -> Unit) {
        try {
            fn()
        } catch (e: Throwable) {
            fail("$name THREW: $e")
        }
    }

    // =========================================================================
    // 1. text normalisation + word similarity (spec section 6)
    // =========================================================================

    @Test
    fun `1 - text normalisation, contractions, tokens, edit distance and weak tokens`() {
        // protects: ASR/cue text is normalised identically to the web build
        assertEquals("i can not believe it", SubAlign4.normalizeText("I can't BELIEVE it!"))
        assertEquals("stop now", SubAlign4.normalizeText("  \u201CStop\u201D  now!! "))
        assertEquals("hello", SubAlign4.normalizeText("\uFF28\uFF45\uFF4C\uFF4C\uFF4F"))
        assertEquals("do not stop", SubAlign4.normalizeText("Don't\u2014stop"))
        assertEquals("we have to go", SubAlign4.normalizeText("(grows alarmed) we have to go"))
        assertEquals("get out get out", SubAlign4.normalizeText("GET OUT!! GET OUT!!"))
        assertEquals(2, SubAlign4.tokens("Hello, world!").size)

        assertEquals(1.0, SubAlign4.wordSimilarity("caught", "caught"), 0.0)
        assertTrue(SubAlign4.wordSimilarity("definitely", "definately") > 0.7)
        assertTrue(SubAlign4.wordSimilarity("elephant", "banana") < 0.35)
        assertEquals(3, SubAlign4.editDistance("kitten", "sitting"))
        assertEquals(3, SubAlign4.editDistance("", "abc"))
        assertEquals(0, SubAlign4.editDistance("abc", "abc"))
        assertTrue(SubAlign4.isWeakToken("yes") && SubAlign4.isWeakToken("okay") && SubAlign4.isWeakToken("no"))
        assertFalse(SubAlign4.isWeakToken("evacuation"))

        val ps = SubAlign4.phraseScore(
            SubAlign4.tokens("bring the children to the shelter now"),
            SubAlign4.tokens("we have to go and bring the children to the shelter now please"),
        )
        assertTrue("phrase score ${ps.score} strong ${ps.strong}", ps.score > 0.75 && ps.strong >= 3)
        val psBad = SubAlign4.phraseScore(
            SubAlign4.tokens("completely unrelated dialogue about nothing"),
            SubAlign4.tokens("bring the children to the shelter now"),
        )
        assertTrue("unrelated score ${psBad.score}", psBad.score < 0.45)
    }

    // =========================================================================
    // 2. cue-train alignment: offsets (spec sections 8 / 19)
    // =========================================================================

    @Test
    fun `2 - cue-train offsets of 5 30 120 300 and 600s recovered within 1s`() {
        // protects: the global search (gap fingerprint + NCC) recovers every
        // large-offset scenario and reports honest confidence evidence
        val truth = makeCues(7200.0, 12345)
        for (off in listOf(5.0, 30.0, 120.0, 300.0, 600.0)) {
            val tgt = misTime(truth, off)
            val r = SubAlign4.findOffset(tgt, truth, maxLagSec = 700.0)
            assertTrue("offset $off REFUSED (why=${r.why})", r.ok)
            near(r.offset, off, 1.0, "offset ${off}s recovered by global search")
            assertTrue("evidence for ${off}s (score ${r.score})", r.score > 0.5)
        }
    }

    // =========================================================================
    // 3. drift (spec section 19 progressive drift)
    // =========================================================================

    @Test
    fun `3 - 0p4 percent drift recovered as scale within 0p0015, drift plus offset too`() {
        // protects: the drift solver finds cue = media*scale + offset without
        // inventing drift for an in-sync file
        val truth = makeCues(7200.0, 999)
        // 0.4% rate error => 28.8s of drift across a 2-hour film
        val tgt = misTime(truth, 0.0, 1.0 / 1.004)
        val sol = SubAlign4.solveLinear(tgt, truth)
        assertTrue("drifted file solved (why=${sol.why}, anchors=${sol.n})", sol.ok)
        near(sol.scale, 1.004, 0.0015, "drift recovered as a scale (cue = media*scale + offset)")
        near(sol.offset, 0.0, 2.5, "and a near-zero offset")
        assertTrue("residual ${sol.residual}", sol.residual < 2.0)
        // the corrected mapping must land the midpoint on the truth
        val mid = 3600.0
        near(mid * sol.scale + sol.offset, mid * 1.004, 3.0, "midpoint maps onto the true cue time")

        // drift PLUS a constant 40s offset (the realistic combination)
        val tgt2 = misTime(truth, 40.0, 1.0 / 1.001)
        val sol2 = SubAlign4.solveLinear(tgt2, truth)
        assertTrue("drift + constant offset solved (why=${sol2.why})", sol2.ok)
        near(sol2.scale, 1.001, 0.0015, "scale recovered alongside the offset")
        near(sol2.offset, -40.0, 2.5, "the -40s constant offset recovered")

        // a file with NO drift must not invent any
        val sol3 = SubAlign4.solveLinear(truth, truth)
        assertTrue("in-sync file solved", sol3.ok)
        near(sol3.scale, 1.0, 0.0015, "no drift invented for an in-sync file")
        near(sol3.offset, 0.0, 0.6, "no offset invented for an in-sync file")
    }

    // =========================================================================
    // 4. wrong-file refusal (spec section 19 completely incorrect subtitle file)
    // =========================================================================

    @Test
    fun `4 - wrong subtitle file and re-cut are REFUSED, never force-aligned`() {
        // protects: a mismatched file must produce an honest refusal reason
        val movie = attachText(makeCues(6800.0, 7), 21)
        val otherMovie = attachText(makeCues(7100.0, 4242), 22)
        val r = SubAlign4.findOffset(otherMovie, movie, maxLagSec = 700.0)
        assertFalse("unrelated subtitle file must refuse (why=${r.why})", r.ok)
        assertTrue(
            "refusal reason must be honest (got ${r.why})",
            r.why == "low-agreement" || r.why == "ambiguous-match" || r.why == "no-candidate",
        )

        // ...and a DIFFERENT CUT of the same length must also refuse: same cue
        // count, same span, permuted scene order - the rhythm matches at no lag.
        val movie2 = makeCues(7200.0, 55)
        val gaps = ArrayList<Double>()
        for (i in 0 until movie2.size - 1) gaps.add(movie2[i + 1].s.toDouble() - movie2[i].s)
        val rr = Rng(4242)
        for (i in gaps.size - 1 downTo 1) {
            val j = (rr.next() * (i + 1)).toInt()
            val tmp = gaps[i]; gaps[i] = gaps[j]; gaps[j] = tmp
        }
        val recut = ArrayList<Cue>()
        var tt = movie2[0].s.toDouble()
        for (i in movie2.indices) {
            recut.add(
                Cue(
                    roundTo(tt, 3).toFloat(),
                    roundTo(tt + (movie2[i].e.toDouble() - movie2[i].s), 3).toFloat(),
                    movie2[i].text,
                )
            )
            if (i < gaps.size) tt += gaps[i]
        }
        val res = SubAlign4.findOffset(recut, movie2, maxLagSec = 700.0)
        assertFalse("re-cut with a permuted scene order must refuse (why=${res.why})", res.ok)
        val resLin = SubAlign4.solveLinear(recut, movie2)
        assertFalse("re-cut also refused by the drift solver (why=${resLin.why})", resLin.ok)
    }

    // =========================================================================
    // 5. already-synced must not be destructively corrected (spec section 20)
    // =========================================================================

    @Test
    fun `5 - already-synchronized file reports ~zero offset`() {
        // protects: no destructive correction when nothing is wrong
        val truth = makeCues(7200.0, 31337)
        val r = SubAlign4.findOffset(truth, truth, maxLagSec = 700.0)
        assertTrue("in-sync file must be recognised", r.ok)
        near(r.offset, 0.0, 0.25, "in-sync file reports ~zero offset (no destructive correction)")
        assertTrue("in-sync confidence is high (score ${r.score})", r.score > 0.85)
    }

    // =========================================================================
    // 6. cross-language timing (spec section 10 - cue trains carry no text)
    // =========================================================================

    @Test
    fun `6 - cross-language cue trains align with no text comparison`() {
        // protects: EN reference vs Filipino cues must lock as well as same-language
        val en = attachText(makeCues(7200.0, 8080), 51)
        val fil = misTime(en, 47.0).map { Cue(it.s, it.e, "hindi ko alam kung ano ang gagawin natin ngayon") }
        val r = SubAlign4.findOffset(fil, en, maxLagSec = 700.0)
        assertTrue("cross-language must lock (why=${r.why})", r.ok)
        near(r.offset, 47.0, 1.0, "cross-language offset recovered")
    }

    // =========================================================================
    // 7. scene edits: missing / added scenes (spec sections 9, 19)
    // =========================================================================

    @Test
    fun `7 - missing opening, missing middle and added middle scenes still align`() {
        // protects: subset/extended cuts still find a global lock
        val movie = makeCues(7200.0, 2024)
        // missing OPENING: subtitle file starts later than the movie
        val noOpen = movie.filter { it.s > 420f }
        val r1 = SubAlign4.findOffset(noOpen, movie, maxLagSec = 700.0)
        assertTrue("missing opening must align (why=${r1.why})", r1.ok)
        near(r1.offset, 0.0, 1.5, "missing-opening offset is still ~0 (target is a subset)")

        // missing MIDDLE scene
        val noMid = cutRange(movie, 3000.0, 3600.0)
        val r2 = SubAlign4.findOffset(noMid, movie, maxLagSec = 700.0)
        assertTrue("missing middle must align (why=${r2.why})", r2.ok)
        near(r2.offset, 0.0, 1.5, "missing-middle offset still ~0")

        // ADDED middle scene in the subtitle file (extended cut)
        val extra = makeCues(700.0, 777, startAt = 0.0).map { Cue(it.s + 3000f, it.e + 3000f, it.text) }
        val extended = movie.filter { it.s < 3000f } + extra +
            movie.filter { it.s >= 3600f }.map { Cue(it.s + 700f, it.e + 700f, it.text) }
        val r3 = SubAlign4.findOffset(extended, movie, maxLagSec = 700.0)
        assertTrue("added middle scene must still find a global lock (why=${r3.why})", r3.ok)
        assertTrue("added-scene offset stays bounded (got ${r3.offset})", abs(r3.offset) < 760)
    }

    @Test
    fun `8 - piecewise splits at a discontinuity and discontinuities classifies it`() {
        // protects: a scene jump becomes a gap we never interpolate across
        val segs = SubAlign4.piecewise(
            listOf(
                SubAlign4.Anchor(media = 100.0, cue = 90.0, conf = 1.0, kind = "dialogue"),
                SubAlign4.Anchor(media = 1200.0, cue = 1195.0, conf = 1.0, kind = "dialogue"),
                SubAlign4.Anchor(media = 3000.0, cue = 3120.0, conf = 1.0, kind = "dialogue"), // discontinuity
                SubAlign4.Anchor(media = 3300.0, cue = 3421.0, conf = 1.0, kind = "dialogue"),
            )
        )
        assertEquals("piecewise must split at the discontinuity", 2, segs.size)
        val d = SubAlign4.discontinuities(segs)
        assertEquals(1, d.size)
        assertEquals("missing-scene", d[0].kind)
        val mapped = SubAlign4.mapThrough(segs, 3120.0)
        assertTrue("post-discontinuity maps to the shifted timeline (got $mapped)", mapped > 3200)
        val mappedEarly = SubAlign4.mapThrough(segs, 600.0)
        near(mappedEarly, 600 * segs[0].scale + segs[0].offset, 0.01, "pre-discontinuity uses its own segment")
    }

    @Test
    fun `8b - suppression reports unmatched scenes but never mutates cues`() {
        // protects: cue immutability - suppression is a lookup-time query only
        val movie = makeCues(3600.0, 6161)
        // subtitle file has a scene the movie does not (extended-cut insert at 1800)
        val insert = makeCues(240.0, 2, startAt = 0.0).map { Cue(it.s + 1800f, it.e + 1800f, it.text) }
        val extended = movie.filter { it.s < 1800f } + insert +
            movie.filter { it.s >= 1800f }.map { Cue(it.s + 240f, it.e + 240f, it.text) }
        val segs = listOf(SubAlign4.Seg(from = -1e9, to = 1e9, scale = 1.0, offset = 0.0, n = 0, rms = 0.0, kind = "manual"))
        val before = extended.size
        val m = SubAlign4.suppressMap(extended, movie, segs, minRun = 3, tol = 1.2)
        assertTrue("at least one unmatched range (${m.ranges.size})", m.ranges.size >= 1)
        assertTrue("suppression reports a count (${m.count}) but NEVER mutates cues", m.count > 0)
        assertEquals("cue list length unchanged after suppression (immutability)", before, extended.size)
        assertTrue(m.isSuppressed(m.ranges[0].first()))
        assertFalse(m.isSuppressed(-1))
    }

    // =========================================================================
    // 9. anchor fitting must not accept wild scales
    // =========================================================================

    @Test
    fun `9 - robust anchor fitting never produces a wild scale from one outlier`() {
        // protects: a mis-anchor is never mistaken for drift
        val f1 = SubAlign4.fitAnchors(listOf(SubAlign4.Anchor(media = 10.0, cue = 12.0, conf = 1.0)))
        assertEquals(1.0, f1.scale, 0.0)
        assertTrue(abs(f1.offset - 2) < 1e-6)
        val f2 = SubAlign4.fitAnchors(
            listOf(
                SubAlign4.Anchor(media = 100.0, cue = 101.0, conf = 1.0),
                SubAlign4.Anchor(media = 200.0, cue = 201.0, conf = 1.0),
                SubAlign4.Anchor(media = 300.0, cue = 301.0, conf = 1.0),
            )
        )
        near(f2.scale, 1.0, 0.001, "three collinear anchors -> scale 1")
        near(f2.offset, 1.0, 0.01, "and the +1s offset")
        val f3 = SubAlign4.fitAnchors(
            listOf(
                SubAlign4.Anchor(media = 100.0, cue = 100.0, conf = 1.0),
                SubAlign4.Anchor(media = 4000.0, cue = 4156.0, conf = 1.0), // 4% rate error
            )
        )
        near(f3.scale, 1.04, 0.002, "4% drift recovered as a scale")
        // a single bad anchor must not blow up the scale
        val f4 = SubAlign4.fitAnchors(
            listOf(
                SubAlign4.Anchor(media = 100.0, cue = 100.0, conf = 1.0),
                SubAlign4.Anchor(media = 200.0, cue = 200.0, conf = 1.0),
                SubAlign4.Anchor(media = 300.0, cue = 900.0, conf = 0.2),
            )
        )
        assertTrue("outlier scale ${f4.scale}", f4.scale > 0.85 && f4.scale < 1.18)
    }

    // =========================================================================
    // 10. dialogue matching + monotonic alignment (spec section 6)
    // =========================================================================

    @Test
    fun `10 - dialogue matching recovers offset, refuses wrong file, weak runs and contradictions`() {
        // protects: text evidence is monotonic, distinctive and never fabricated
        // Simulated ASR output for the first 12 cues of a script
        val cues = attachText(makeCues(600.0, 404, startAt = 10.0), 66).take(12)
        // Hypothesis: correct words with timestamps on the REAL media timeline;
        // the subtitle file is 25s early (cue time = media - 25).
        val hyp = ArrayList<SubAlign4.HypWord>()
        for (c in cues) {
            for (w in c.text.split(" ")) {
                hyp.add(SubAlign4.HypWord(w, c.s.toDouble() + (hyp.size % 3) * 0.28, 0.9))
            }
        }
        val tgt = cues.map { Cue(it.s - 25f, it.e - 25f, it.text) }
        val al = SubAlign4.alignDialogue(hyp, tgt)
        assertTrue("dialogue alignment must produce anchors (matched=${al.matched})", al.ok)
        val off = al.anchors.map { it.cue - it.media }
        val med = SubAlign4.median(off)
        near(med, -25.0, 1.5, "dialogue anchors recover the -25s cue offset")
        assertTrue("several independent matches required (got ${al.matched})", al.matched >= 2)

        // Wrong file: recognized speech vs a completely different script
        val wrong = attachText(makeCues(600.0, 9090, startAt = 10.0), 77).take(12)
        val alBad = SubAlign4.alignDialogue(hyp, wrong)
        assertFalse("wrong subtitle file must be refused (why=${alBad.why})", alBad.ok)

        // Ambiguous short phrases must NOT be treated as evidence
        val yesCues = listOf(
            Cue(0f, 1f, "Yes."), Cue(3f, 4f, "No."),
            Cue(6f, 7f, "Okay."), Cue(9f, 10f, "Yes."), Cue(12f, 13f, "No."),
        )
        val yesHyp = yesCues.map { SubAlign4.HypWord(it.text.replace(".", ""), it.s.toDouble() + 2, 0.95) }
        val alAmb = SubAlign4.alignDialogue(yesHyp, yesCues)
        assertFalse("a run of yes/no/okay is refused (why=${alAmb.why})", alAmb.ok)

        // Chronological contradiction must be rejected: keep the cue TIMES but
        // put the dialogue in REVERSE order, so text order fights time order.
        val rev = tgt.mapIndexed { i, c -> Cue(c.s, c.e, tgt[tgt.size - 1 - i].text) }
        val alRev = SubAlign4.alignDialogue(hyp, rev)
        assertTrue(
            "contradicted order (matched=${alRev.matched} vs ${al.matched})",
            alRev.matched < 5 && alRev.matched < al.matched / 3.0,
        )
    }

    // =========================================================================
    // 11. candidate ranking (spec section 7) - never popularity alone
    // =========================================================================

    @Test
    fun `11 - candidate ranking puts the correct file first and rejects the mismatch`() {
        // protects: evidence-weighted ranking with an honest rejected flag
        val movie = attachText(makeCues(7200.0, 1212), 88)
        val good = misTime(movie, 33.0) // the right file, shifted
        val bad = attachText(makeCues(7200.0, 5555), 89) // a different movie entirely
        val ranked = SubAlign4.rankCandidates(
            listOf(
                SubAlign4.Candidate("good", "Avengers.Doomsday.2026.1080p.WEB-DL.x264-GRP", cues = good),
                SubAlign4.Candidate("bad", "Some.Other.Movie.2019.720p.BluRay.x264-OTHER", cues = bad),
            ),
            SubAlign4.RankCtx(reference = movie, release = "Avengers.Doomsday.2026.1080p.WEB-DL.x264-GRP"),
        )
        assertEquals("correct candidate ranked first", "good", ranked[0].id)
        assertTrue("with a higher evidence score", ranked[0].score > ranked[1].score)
        assertTrue("mismatched candidate flagged as rejected", ranked[1].rejected)
        val timing = ranked[0].parts.timing
        assertTrue("timing evidence reported ($timing)", timing != null && timing > 0.5)
        val release = ranked[0].parts.release
        assertTrue("release affinity agrees ($release)", release != null && release > 0.8)

        assertEquals(1.0, SubAlign4.releaseAffinity("X.2024.1080p.WEB-DL.x264-A", "X.2024.1080p.WEB-DL.x264-A")!!, 0.0)
        assertTrue(SubAlign4.releaseAffinity("X.2024.1080p.WEB-DL.x264-A", "X.2024.720p.CAM.XviD-B")!! < 0.4)
        assertNull("no release evidence is null, never invented", SubAlign4.releaseAffinity("X", "Y"))
    }

    // =========================================================================
    // 12. evidence taxonomy (spec section 15) - dialogue vs speech-timing
    // =========================================================================

    @Test
    fun `12 - evidence taxonomy keeps speech timing distinct from dialogue verification`() {
        // protects: speech-TIMING evidence can never be labelled dialogue verification
        assertEquals("Dialogue Verified", SubAlign4.evidenceLabel(SubAlign4.EVIDENCE.DIALOGUE))
        assertEquals("Speech Timing Verified", SubAlign4.evidenceLabel(SubAlign4.EVIDENCE.TIMING))
        assertEquals("Speech Timing (estimated)", SubAlign4.evidenceLabel(SubAlign4.EVIDENCE.TIMING_EST))
        assertEquals("Reference Verified", SubAlign4.evidenceLabel(SubAlign4.EVIDENCE.REFERENCE))
        assertEquals("Metadata Estimated", SubAlign4.evidenceLabel(SubAlign4.EVIDENCE.METADATA))
        assertEquals("Manual Calibration", SubAlign4.evidenceLabel(SubAlign4.EVIDENCE.MANUAL))
        assertEquals("AI-Generated Captions", SubAlign4.evidenceLabel(SubAlign4.EVIDENCE.AICAP))
        assertEquals("Unsupported", SubAlign4.evidenceLabel(SubAlign4.EVIDENCE.UNSUPPORTED))
        assertEquals("Timing Unverified", SubAlign4.evidenceLabel("gibberish"))
        assertTrue(
            SubAlign4.evidenceLabel(SubAlign4.EVIDENCE.DIALOGUE) != SubAlign4.evidenceLabel(SubAlign4.EVIDENCE.TIMING),
        )
    }

    // =========================================================================
    // 13. degenerate / hostile inputs must not throw
    // =========================================================================

    @Test
    fun `13 - hostile inputs (empty, NaN, null-ish) must not throw`() {
        // protects: every public entry point degrades instead of crashing
        mustNotThrow("empty cue lists") { SubAlign4.findOffset(emptyList(), emptyList()) }
        mustNotThrow("null inputs") { SubAlign4.findOffset(null, null) }
        mustNotThrow("single cue") { SubAlign4.findOffset(listOf(Cue(0f, 1f, "")), listOf(Cue(0f, 1f, ""))) }
        mustNotThrow("zero-length cues") { SubAlign4.findOffset(listOf(Cue(5f, 5f, "")), listOf(Cue(5f, 5f, ""))) }
        mustNotThrow("NaN cues") { SubAlign4.findOffset(listOf(Cue(Float.NaN, Float.NaN, "")), listOf(Cue(0f, 1f, ""))) }
        mustNotThrow("empty text alignment") { SubAlign4.alignDialogue(emptyList(), emptyList()) }
        mustNotThrow("null text alignment") { SubAlign4.alignDialogue(null, null) }
        mustNotThrow("fitAnchors empty") { SubAlign4.fitAnchors(emptyList()) }
        mustNotThrow("piecewise empty") { SubAlign4.piecewise(emptyList()) }
        mustNotThrow("normalize null") { SubAlign4.normalizeText(null) }
        mustNotThrow("tokens null") { SubAlign4.tokens(null) }
        mustNotThrow("phonetic null") { SubAlign4.phoneticKey(null) }
        mustNotThrow("edit distance null") { SubAlign4.editDistance(null, "abc") }
        mustNotThrow("NaN anchors") {
            SubAlign4.fitAnchors(listOf(SubAlign4.Anchor(media = Double.NaN, cue = Double.NaN)))
        }
        mustNotThrow("suppress empty") { SubAlign4.suppressMap(emptyList(), emptyList(), emptyList()) }
        mustNotThrow("rank empty") { SubAlign4.rankCandidates(emptyList(), SubAlign4.RankCtx()) }
        mustNotThrow("huge lag request") {
            SubAlign4.findOffset(listOf(Cue(0f, 1f, ""), Cue(2f, 3f, "")), listOf(Cue(0f, 1f, ""), Cue(2f, 3f, "")), maxLagSec = 1e6)
        }
    }
}
