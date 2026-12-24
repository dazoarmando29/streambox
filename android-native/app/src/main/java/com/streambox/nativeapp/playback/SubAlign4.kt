package com.streambox.nativeapp.playback

import com.streambox.nativeapp.api.Cue
import java.text.Normalizer
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.cos
import kotlin.math.exp
import kotlin.math.floor
import kotlin.math.max
import kotlin.math.min
import kotlin.math.round
import kotlin.math.sin
import kotlin.math.sqrt

/** SubAlign 4.0 - the AUDIO-FREE half of Engine 4.0 (the Kotlin line of the
    web build's subalign4.js, ported function by function with the same math,
    constants and thresholds so the regression fixtures behave identically on
    both platforms). Pure JVM: no Android imports, no DOM, no network.
    Uses the app's [Cue] (com.streambox.nativeapp.api) as the immutable cue
    representation - same fields as the JS {s, e, text}.
    Two families live here:

    A. CUE-TRAIN ALIGNMENT (audio-free, cross-language by construction)
       A trusted, correctly-timed subtitle "reference" and an untrusted
       "target" both describe WHEN dialogue happens. The rhythm of cue onsets
       is a fingerprint. Correlating the two occupancy trains yields the
       offset and the drift WITHOUT reading a single word - so English audio
       + Filipino cues aligns exactly as well as English + English.

    B. DIALOGUE TEXT MATCHING (needs ASR output; spec section 6)
       Unicode-aware normalisation, contraction handling, token similarity,
       fuzzy phrase matching, phonetic similarity, edit distance, monotonic
       sequence alignment and confidence-weighted anchor selection. Used to
       verify recognized speech against cue text, to pick the right subtitle
       file among candidates, and to build anchors for piecewise correction.

    House rules preserved from 3.0:
      - cues are IMMUTABLE; every correction is a lookup-time transform
      - a transform is applied EXACTLY ONCE
      - `corrected = scale * original + offset`, positive offset = LATER
      - refuse rather than guess; a refusal is never counted as a success
      - speech-TIMING evidence is never labelled dialogue verification */
object SubAlign4 {

    // ============================================================
    // 0. small numeric helpers
    // ============================================================

    private fun clamp(x: Double, lo: Double, hi: Double) = if (x < lo) lo else if (x > hi) hi else x

    fun median(arr: List<Double>): Double {
        if (arr.isEmpty()) return 0.0
        val a = arr.sorted()
        val m = a.size shr 1
        return if (a.size % 2 != 0) a[m] else (a[m - 1] + a[m]) / 2
    }

    fun mad(arr: List<Double>): Double {
        if (arr.isEmpty()) return 0.0
        val m = median(arr)
        return median(arr.map { abs(it - m) })
    }

    private fun mean(a: List<Double>): Double {
        var s = 0.0
        for (x in a) s += x
        return if (a.isNotEmpty()) s / a.size else 0.0
    }

    private fun mean(a: DoubleArray): Double {
        var s = 0.0
        for (x in a) s += x
        return if (a.isNotEmpty()) s / a.size else 0.0
    }

    // ============================================================
    // 1. iterative radix-2 FFT (real input -> complex spectrum)
    // ============================================================

    fun fft(re: DoubleArray, im: DoubleArray) {
        val n = re.size
        var j = 0
        for (i in 1 until n) {
            var bit = n shr 1
            while (j and bit != 0) { j = j xor bit; bit = bit shr 1 }
            j = j xor bit
            if (i < j) {
                var t = re[i]; re[i] = re[j]; re[j] = t
                t = im[i]; im[i] = im[j]; im[j] = t
            }
        }
        var len = 2
        while (len <= n) {
            val ang = -2.0 * PI / len
            val wr = cos(ang)
            val wi = sin(ang)
            var i = 0
            while (i < n) {
                var cr = 1.0
                var ci = 0.0
                for (k in 0 until (len shr 1)) {
                    val ur = re[i + k]
                    val ui = im[i + k]
                    val vr = re[i + k + (len shr 1)] * cr - im[i + k + (len shr 1)] * ci
                    val vi = re[i + k + (len shr 1)] * ci + im[i + k + (len shr 1)] * cr
                    re[i + k] = ur + vr; im[i + k] = ui + vi
                    re[i + k + (len shr 1)] = ur - vr; im[i + k + (len shr 1)] = ui - vi
                    val ncr = cr * wr - ci * wi
                    ci = cr * wi + ci * wr
                    cr = ncr
                }
                i += len
            }
            len = len shl 1
        }
    }

    private fun nextPow2(n: Int): Int {
        var p = 1
        while (p < n) p = p shl 1
        return p
    }

    // ============================================================
    // 2. cue occupancy trains (the audio-free fingerprint)
    // ============================================================

    /** Blurred occupancy signal from cue times on their OWN timeline. */
    data class Occupancy(val data: DoubleArray, val t0: Double, val bin: Double, val secs: Double)

    /** Build a blurred occupancy signal from cue times. [bin] is the grid in
        seconds (0.1 = 100ms), [blur] the Gaussian sigma in seconds. */
    fun cueOccupancy(cues: List<Cue>?, bin: Double = 0.1, blur: Double = 0.22): Occupancy? {
        if (cues == null || cues.isEmpty()) return null
        var lo = Double.POSITIVE_INFINITY
        var hi = Double.NEGATIVE_INFINITY
        for (c in cues) {
            if (!(c.e > c.s)) continue
            if (c.s < lo) lo = c.s.toDouble()
            if (c.e > hi) hi = c.e.toDouble()
        }
        if (!lo.isFinite() || !hi.isFinite() || hi <= lo) return null
        val pad = blur * 3
        val t0 = lo - pad
        val n = max(8, ceil((hi - lo + pad * 2) / bin).toInt())
        val data = DoubleArray(n)
        for (c in cues) {
            if (!(c.e > c.s)) continue
            val a = max(0, floor((c.s.toDouble() - t0) / bin).toInt())
            val b = min(n - 1, ceil((c.e.toDouble() - t0) / bin).toInt())
            for (i in a..b) data[i] = 1.0
        }
        // Gaussian blur -> soft edges so sub-frame cue jitter does not kill the peak
        val sigmaBins = max(0.5, blur / bin)
        val rad = max(1, ceil(sigmaBins * 3).toInt())
        val kern = DoubleArray(rad * 2 + 1)
        var ksum = 0.0
        for (k in -rad..rad) {
            val v = exp(-(k * k) / (2 * sigmaBins * sigmaBins))
            kern[k + rad] = v
            ksum += v
        }
        for (k in kern.indices) kern[k] /= ksum
        val out = DoubleArray(n)
        for (i in 0 until n) {
            var acc = 0.0
            for (k in -rad..rad) {
                val idx = i + k
                if (idx < 0 || idx >= n) continue
                acc += data[idx] * kern[k + rad]
            }
            out[i] = acc
        }
        return Occupancy(out, t0, bin, n * bin)
    }

    /** Zero-mean normalised cross-correlation of two occupancy trains.
        A positive best lag means: target time t corresponds to reference
        time t + lag. */
    data class Xcorr(val lags: DoubleArray, val scores: DoubleArray, val best: Double, val bestScore: Double, val bin: Double)

    fun xcorrTrains(tgt: Occupancy, ref: Occupancy, maxLagSec: Double = 120.0): Xcorr {
        val bin = (tgt.bin + ref.bin) / 2
        val maxLag = abs(maxLagSec)
        val n = nextPow2(max(tgt.data.size, ref.data.size) * 2)
        val ar = DoubleArray(n)
        val ai = DoubleArray(n)
        val br = DoubleArray(n)
        val bi = DoubleArray(n)
        val ma = mean(tgt.data)
        val mb = mean(ref.data)
        for (i in tgt.data.indices) ar[i] = tgt.data[i] - ma
        for (i in ref.data.indices) br[i] = ref.data[i] - mb
        // energies MUST be taken from the time-domain signals: fft() overwrites
        // ar/br in place, and the spectral magnitudes are larger by a factor of n
        // (Parseval), which would collapse every normalised score to ~0.
        var ea = 0.0
        var eb = 0.0
        for (i in tgt.data.indices) ea += ar[i] * ar[i]
        for (i in ref.data.indices) eb += br[i] * br[i]
        val denomRaw = sqrt(ea * eb)
        val denom = if (denomRaw != 0.0 && !denomRaw.isNaN()) denomRaw else 1.0
        fft(ar, ai); fft(br, bi)
        // conj(FFT(a)) * FFT(b)  -> correlation of b with a
        val cr = DoubleArray(n)
        val ci = DoubleArray(n)
        // conj(A) * B  =  (ar*br + ai*bi) + i*(ar*bi - ai*br)
        // The imaginary part's sign matters: A*conj(B) correlates in the OPPOSITE
        // direction, which only shows up when the two files cover different time
        // ranges (different cuts, missing scenes) - exactly the real-world case.
        for (i in 0 until n) {
            cr[i] = ar[i] * br[i] + ai[i] * bi[i]
            ci[i] = ar[i] * bi[i] - ai[i] * br[i]
        }
        // inverse FFT via conjugation
        for (i in 0 until n) ci[i] = -ci[i]
        fft(cr, ci)
        for (i in 0 until n) { cr[i] /= n; ci[i] = -ci[i] / n }

        // The two trains were built on their OWN time bases: index 0 of `tgt` is
        // tgt.t0 and index 0 of `ref` is ref.t0. An index-lag is therefore NOT a
        // time-lag - the t0 difference has to be added back or every measured
        // offset is wrong by exactly (ref.t0 - tgt.t0).
        val dt0 = ref.t0 - tgt.t0

        // `maxLagSec` bounds the TIME lag (what callers care about), so the index
        // range must be shifted by -dt0. Searching +-maxLag in INDEX space silently
        // misses the true peak whenever the two windows start at different times
        // (e.g. a subtitle window vs its reference window) - measured failure, not
        // theoretical.
        val half = n shr 1
        val kLo = max(-half, ceil((-maxLag - dt0) / bin).toInt())
        val kHi = min(half - 1, floor((maxLag - dt0) / bin).toInt())
        val lags = ArrayList<Double>()
        val scores = ArrayList<Double>()
        var k = kLo
        while (k <= kHi) {
            val idx = if (k >= 0) k else n + k
            lags.add(k * bin + dt0)
            scores.add(cr[idx] / denom)
            k++
        }
        var best = 0.0
        var bestScore = Double.NEGATIVE_INFINITY
        var bestIdx = -1
        for (i in scores.indices) {
            if (scores[i] > bestScore) {
                bestScore = scores[i]
                best = lags[i]
                bestIdx = i
            }
        }
        // parabolic sub-bin refinement
        var refined = best
        if (bestIdx > 0 && bestIdx < scores.size - 1) {
            val y0 = scores[bestIdx - 1]
            val y1 = scores[bestIdx]
            val y2 = scores[bestIdx + 1]
            val d = y0 - 2 * y1 + y2
            if (abs(d) > 1e-12) {
                val shift = 0.5 * (y0 - y2) / d
                if (abs(shift) <= 1) refined = best + shift * bin
            }
        }
        return Xcorr(lags.toDoubleArray(), scores.toDoubleArray(), refined, bestScore, bin)
    }

    /** Peak separation in the correlation surface: is the winner clearly better
        than the next-best NON-NEIGHBOURING peak? (MAD z-score, 3.0 idea.) */
    data class PeakSep(val z: Double, val runnerUp: Double, val margin: Double)

    fun peakSeparation(scores: DoubleArray?, excludeBins: Int = 10): PeakSep {
        if (scores == null || scores.size < 3) return PeakSep(0.0, 0.0, 0.0)
        var bi = 0
        for (i in 1 until scores.size) if (scores[i] > scores[bi]) bi = i
        val rest = ArrayList<Double>()
        for (i in scores.indices) {
            if (abs(i - bi) <= excludeBins) continue
            rest.add(scores[i])
        }
        if (rest.isEmpty()) return PeakSep(0.0, 0.0, 0.0)
        var runnerUp = Double.NEGATIVE_INFINITY
        for (v in rest) if (v > runnerUp) runnerUp = v
        val m = median(rest)
        val madRaw = mad(rest)
        val d = if (madRaw != 0.0) madRaw else 1e-6
        return PeakSep((scores[bi] - m) / d, runnerUp, scores[bi] - runnerUp)
    }

    // ============================================================
    // 3. GLOBAL OFFSET SEARCH (spec section 8 - large initial offsets)
    // ============================================================

    /** Gap-fingerprint matching: the sequence of inter-cue gaps is a strong,
        language-free signature. Hash runs of [win] gaps in the reference into
        an index, then look up target runs; votes accumulate per candidate
        offset. O(n) and works for offsets of ANY size - 5s or 600s. */
    data class GapCandidate(val offset: Double, val votes: Int)

    fun globalOffsetCandidates(tgt: List<Cue>?, ref: List<Cue>?, win: Int = 6, tol: Double = 0.28): List<GapCandidate> {
        if (tgt == null || ref == null) return emptyList()
        fun q(x: Double): Long = round(x / tol).toLong()
        class Gap(val v: Double, val i: Int)
        fun gaps(cues: List<Cue>): List<Gap> {
            val g = ArrayList<Gap>()
            for (i in 0 until cues.size - 1) {
                val gap = cues[i + 1].s.toDouble() - cues[i].s
                if (gap > 0.05 && gap < 240) g.add(Gap(gap, i))
            }
            return g
        }
        val gt = gaps(tgt)
        val gr = gaps(ref)
        if (gt.size < win || gr.size < win) return emptyList()
        val index = HashMap<String, MutableList<Int>>()
        for (j in 0..gr.size - win) {
            val key = StringBuilder()
            for (k in 0 until win) key.append(q(gr[j + k].v)).append(',')
            index.getOrPut(key.toString()) { ArrayList() }.add(j)
        }
        class Vote(var sum: Double = 0.0, var n: Int = 0)
        val votes = HashMap<Long, Vote>() // candidate offset bucket -> {sum, n}
        for (i in 0..gt.size - win) {
            val key = StringBuilder()
            for (k in 0 until win) key.append(q(gt[i + k].v)).append(',')
            val js = index[key.toString()] ?: continue
            for (j in js) {
                // offset such that target time + offset = reference time
                val off = ref[gr[j].i].s.toDouble() - tgt[gt[i].i].s
                val kb = round(off / (tol * 2)).toLong() // 2x tol bucket for voting
                val cur = votes.getOrPut(kb) { Vote() }
                cur.sum += off
                cur.n += 1
            }
        }
        val out = ArrayList<GapCandidate>()
        for (v in votes.values) {
            if (v.n < 2) continue
            out.add(GapCandidate(v.sum / v.n, v.n))
        }
        out.sortWith(compareByDescending<GapCandidate> { it.votes }.thenBy { abs(it.offset) })
        return out.take(6)
    }

    /** Full offset search: global candidates first, then refine each with NCC.
        Decision order: score gate -> ambiguity gate (a LARGE margin is the
        evidence we want; ambiguity is a competing lag that explains the data
        almost as well) -> success. Combined score is
        `bestScore*0.72 + coverage*0.28`. */
    data class OffsetResult(
        val ok: Boolean,
        val why: String,
        val offset: Double,
        val score: Double,
        val coverage: Double,
        val via: String,
        val votes: Int,
        val runnerUpMargin: Double,
        val runnerUpRel: Double,
    )

    fun findOffset(
        tgt: List<Cue>?,
        ref: List<Cue>?,
        maxLagSec: Double = 600.0,
        minScore: Double = 0.34,
        maxAmbiguity: Double = 0.95,
        win: Int = 6,
        tol: Double = 0.28,
        blur: Double = 0.22,
        bin: Double = 0.1,
    ): OffsetResult {
        val maxLag = abs(maxLagSec)
        fun refused(why: String, offset: Double = 0.0, score: Double = 0.0, coverage: Double = 0.0, margin: Double = 0.0) =
            OffsetResult(false, why, offset, score, coverage, "", 0, margin, 0.0)
        if (tgt == null || tgt.isEmpty() || ref == null || ref.isEmpty()) return refused("empty-cues")
        val cands = globalOffsetCandidates(tgt, ref, win, tol)
        val tOcc = cueOccupancy(tgt, bin, blur) ?: return refused("degenerate-cues")
        val rOcc = cueOccupancy(ref, bin, blur) ?: return refused("degenerate-cues")
        val full = xcorrTrains(tOcc, rOcc, maxLag)

        class Tried(val offset: Double, val score: Double) {
            var via = ""
            var votes = 0
        }

        fun attempt(lo: Double, hi: Double, label: String): Tried? {
            // one wide correlation covers every band; a candidate merely restricts
            // the lag window we look at. (Computing the FFT per candidate was 5x
            // the work for exactly the same numbers.)
            var best: Tried? = null
            for (i in full.lags.indices) {
                val l = full.lags[i]
                if (l < lo - 1e-9 || l > hi + 1e-9) continue
                if (best == null || full.scores[i] > best.score) best = Tried(l, full.scores[i])
            }
            best?.via = label
            return best
        }

        val tried = ArrayList<Tried>()
        for (c in cands.take(3)) {
            val b = attempt(c.offset - 6, c.offset + 6, "gap-fingerprint")
            if (b != null) {
                b.votes = c.votes
                tried.add(b)
            }
        }
        val wide = attempt(-maxLag, maxLag, "ncc-wide")
        if (wide != null) tried.add(wide)

        if (tried.isEmpty()) return refused("no-candidate")
        val best = tried.sortedByDescending { it.score }[0]
        val sep = peakSeparation(full.scores, 10)

        // coverage: how much of the target's dialogue lands on reference dialogue
        val shifted = tgt.map { Cue((it.s + best.offset).toFloat(), (it.e + best.offset).toFloat(), "") }
        val cov = occupancyAgreement(shifted, ref)
        val score = clamp(best.score, 0.0, 1.0) * 0.72 + cov * 0.28

        if (score < minScore) {
            return refused("low-agreement", best.offset, score, cov, sep.margin)
        }
        // Ambiguity is NOT "the winner is clearly ahead" - a large margin is the
        // evidence we want. Ambiguity is a competing lag that explains the data
        // almost as well (a periodic cue rhythm), i.e. runner-up ~ peak.
        val runnerUpRel = if (best.score > 1e-9) sep.runnerUp / best.score else 1.0
        if (runnerUpRel > maxAmbiguity) {
            return OffsetResult(false, "ambiguous-match", best.offset, score, cov, "", 0, sep.margin, runnerUpRel)
        }
        return OffsetResult(true, "", best.offset, score, cov, best.via, best.votes, sep.margin, runnerUpRel)
    }

    /** Fraction of `a`'s occupied time that is also occupied in `b`. */
    fun occupancyAgreement(a: List<Cue>?, b: List<Cue>?): Double {
        val oa = cueOccupancy(a, 0.1, 0.12) ?: return 0.0
        val ob = cueOccupancy(b, 0.1, 0.12) ?: return 0.0
        val lo = min(oa.t0, ob.t0)
        val hi = max(oa.t0 + oa.secs, ob.t0 + ob.secs)
        val bin = 0.1
        val n = ceil((hi - lo) / bin).toInt()
        var inter = 0.0
        var tot = 0.0
        for (i in 0 until n) {
            val t = lo + i * bin
            val va = at(oa.data, floor((t - oa.t0) / bin).toInt())
            val vb = at(ob.data, floor((t - ob.t0) / bin).toInt())
            tot += va
            inter += min(va, vb)
        }
        return if (tot > 0) inter / tot else 0.0
    }

    private fun at(d: DoubleArray, i: Int): Double = if (i >= 0 && i < d.size) d[i] else 0.0

    // ============================================================
    // 4. ANCHOR FITTING + PIECEWISE MAPPING (spec section 9)
    // ============================================================

    /** One verified (or claimed) point: `cue = media * scale + offset`. */
    data class Anchor(
        val media: Double,
        val cue: Double,
        val conf: Double = 1.0,
        val kind: String = "timing",
        val at: Double = media,
        val text: String = "",
        val said: String = "",
        val strong: Int = 0,
    )

    data class Fit(val scale: Double, val offset: Double, val rms: Double, val n: Int)

    /** House convention: `cue = media * scale + offset`. Confidence-weighted
        least squares; a wild scale (outside 0.85..1.18) is a mis-anchor, not
        drift, and collapses to scale=1 with a mean offset. */
    fun fitAnchors(anchors: List<Anchor>?): Fit {
        val pts = (anchors ?: emptyList()).filter { it.media.isFinite() && it.cue.isFinite() }
        if (pts.isEmpty()) return Fit(1.0, 0.0, 0.0, 0)
        if (pts.size == 1) return Fit(1.0, pts[0].cue - pts[0].media, 0.0, 1)
        var sw = 0.0
        var sx = 0.0
        var sy = 0.0
        var sxx = 0.0
        var sxy = 0.0
        for (p in pts) {
            val w = max(0.05, p.conf)
            sw += w; sx += w * p.media; sy += w * p.cue
            sxx += w * p.media * p.media; sxy += w * p.media * p.cue
        }
        val det = sw * sxx - sx * sx
        var scale: Double
        var offset: Double
        if (abs(det) > 1e-9) {
            scale = (sw * sxy - sx * sy) / det
            offset = (sy - scale * sx) / sw
        } else {
            offset = (sy - sx) / sw
            scale = 1.0
        }
        // never accept a wild scale: those are mis-anchors, not drift
        if (!(scale > 0.85 && scale < 1.18)) {
            offset = mean(pts.map { it.cue - it.media })
            scale = 1.0
        }
        var se = 0.0
        var tw = 0.0
        for (p in pts) {
            val w = p.conf
            val e = p.cue - (p.media * scale + offset)
            se += w * e * e; tw += w
        }
        return Fit(scale, offset, sqrt(if (tw != 0.0) se / tw else 0.0), pts.size)
    }

    /** Solve `cue = media * scale + offset` when the target may carry DRIFT
        (progressive timing error / frame-rate mismatch).
        A single constant-offset correlation cannot lock a drifting file: the
        cues smear across the window and the peak collapses - a 0.4% drift over
        2400s smears the correlation to 0.156. So we sweep short segments (each
        short enough that the intra-segment drift is below a cue period), lock
        each one locally, fit the line through those local locks, compensate,
        and re-lock over progressively longer segments. Converges in 2-3 passes. */
    data class LinearResult(
        val ok: Boolean,
        val why: String,
        val scale: Double,
        val offset: Double,
        val anchors: List<Anchor>,
        val residual: Double,
        val n: Int,
    )

    fun solveLinear(
        tgt: List<Cue>?,
        ref: List<Cue>?,
        iters: Int = 3,
        minScore: Double = 0.32,
        maxAmbiguity: Double = 0.95,
        maxResidual: Double = 2.5,
        blur: Double = 0.22,
        bin: Double = 0.1,
    ): LinearResult {
        if (tgt == null || tgt.size < 20 || ref == null || ref.size < 20) {
            return LinearResult(false, "too-few-cues", 1.0, 0.0, emptyList(), 0.0, 0)
        }
        val tLo = tgt[0].s.toDouble()
        val tHi = tgt[tgt.size - 1].e.toDouble()
        val span = max(1.0, tHi - tLo)
        // segment length shrinks when the file is long: keep the intra-segment
        // drift under ~1s for a 1% rate error => 100s ... 300s is the practical
        // compromise between drift smearing and having enough cues to correlate.
        class Plan(val segSec: Double, val maxLag: Double)
        val plans = listOf(
            Plan(min(300.0, span / 2), 60.0),
            Plan(min(900.0, span), 30.0),
            Plan(span, 15.0),
        )
        var scale = 1.0
        var offset = 0.0
        var bestAnchors: List<Anchor>? = null
        for (iter in 0 until iters) {
            val plan = plans[min(iter, plans.size - 1)]
            val kMax = max(2, round(span / plan.segSec).toInt())
            val anchors = ArrayList<Anchor>()
            for (k in 0 until kMax) {
                val lo = tLo + (span * k) / kMax
                val hi = tLo + (span * (k + 1)) / kMax
                val sub = ArrayList<Cue>()
                for (c in tgt) if (c.s >= lo && c.s <= hi) sub.add(c)
                if (sub.size < 12) continue
                val midTgt = (sub[0].s.toDouble() + sub[sub.size - 1].e) / 2
                val mLo = (sub[0].s.toDouble() - offset) / scale - plan.maxLag
                val mHi = (sub[sub.size - 1].e.toDouble() - offset) / scale + plan.maxLag
                val refSub = ArrayList<Cue>()
                for (c in ref) if (c.s >= mLo && c.s <= mHi) refSub.add(c)
                if (refSub.size < 12) continue
                val r = findOffset(sub, refSub, plan.maxLag, minScore, maxAmbiguity, blur = blur, bin = bin)
                if (!r.ok) continue
                // r.offset maps target time -> media time, so the anchor is
                // (media = midTgt + r.offset, cue = midTgt)
                anchors.add(
                    Anchor(
                        media = midTgt + r.offset,
                        cue = midTgt,
                        conf = max(0.25, min(1.0, r.score)),
                        kind = "timing",
                        at = midTgt,
                    )
                )
            }
            if (anchors.size < 2) continue
            val fit = fitAnchors(anchors)
            scale = fit.scale
            offset = fit.offset
            bestAnchors = anchors
        }
        val best = bestAnchors
            ?: return LinearResult(false, "too-few-independent-matches", 1.0, 0.0, emptyList(), 0.0, 0)
        // Robust refit: a single local lock can be wrong (a missing scene pulls
        // it), and one bad anchor must not condemn an otherwise consistent
        // solution. Drop anchors beyond max(1.0, median + 3*MAD) for up to 2 passes.
        var kept = best
        for (pass in 0 until 2) {
            val fit2 = fitAnchors(kept)
            val res = kept.map { abs(it.cue - (it.media * fit2.scale + fit2.offset)) }
            val m = median(res)
            val madRaw = mad(res)
            val d = if (madRaw != 0.0) madRaw else 0.3
            val lim = max(1.0, m + 3 * d)
            val good = kept.filterIndexed { i, _ -> res[i] <= lim }
            if (good.size < 2 || good.size == kept.size) break
            kept = good
        }
        val fitFinal = fitAnchors(kept)
        scale = fitFinal.scale
        offset = fitFinal.offset
        var worst = 0.0
        for (a in kept) {
            worst = max(worst, abs(a.cue - (a.media * scale + offset)))
        }
        if (worst > maxResidual) {
            return LinearResult(false, "residual-too-large", scale, offset, kept, worst, 0)
        }
        return LinearResult(true, "", scale, offset, kept, worst, kept.size)
    }

    /** Piecewise mapping from verified anchors. Segments are built between
        consecutive anchors that AGREE; a large disagreement is a scene
        discontinuity and becomes a gap we never interpolate across. A large
        gap alone is NOT a break - it is merely sparse evidence. */
    data class Seg(val from: Double, val to: Double, val scale: Double, val offset: Double, val n: Int, val rms: Double, val kind: String)

    fun piecewise(
        anchors: List<Anchor>?,
        breakRms: Double = 1.5,
        maxRate: Double = 0.012,
        maxGap: Double = Double.POSITIVE_INFINITY,
    ): List<Seg> {
        val pts = (anchors ?: emptyList()).filter { it.media.isFinite() && it.cue.isFinite() }
            .sortedBy { it.media }
        if (pts.isEmpty()) return emptyList()
        val segs = ArrayList<List<Anchor>>()
        var cur = ArrayList<Anchor>()
        cur.add(pts[0])
        for (i in 1 until pts.size) {
            val prev = cur[cur.size - 1]
            val gap = pts[i].media - prev.media
            // A steady drift accumulates with distance; a scene cut does not. So
            // the tolerated shift grows with the gap - anything above that is a
            // break. Only an actual disagreement breaks the segment.
            val localShift = (pts[i].cue - pts[i].media) - (prev.cue - prev.media)
            val tolerated = breakRms + maxRate * abs(gap)
            if (abs(gap) > maxGap || abs(localShift) > tolerated) {
                segs.add(cur)
                cur = ArrayList()
                cur.add(pts[i])
            } else {
                cur.add(pts[i])
            }
        }
        segs.add(cur)
        return segs.map { grp ->
            val fit = fitAnchors(grp)
            Seg(
                from = grp[0].media,
                to = grp[grp.size - 1].media,
                scale = fit.scale,
                offset = fit.offset,
                n = grp.size,
                rms = fit.rms,
                kind = if (grp.all { it.kind == "dialogue" }) "dialogue" else "mixed",
            )
        }
    }

    /** Map media time -> cue time through a segment list (the 3.0 house math):
        the last segment with `from <= t`, i.e. `t * seg.scale + seg.offset`. */
    fun mapThrough(segs: List<Seg>?, t: Double): Double {
        if (segs == null || segs.isEmpty()) return t
        var seg = segs[0]
        for (i in segs.indices) if (t >= segs[i].from) seg = segs[i]
        return t * seg.scale + seg.offset
    }

    /** Places where two adjacent verified anchors cannot be explained by ANY
        single linear transform. */
    data class Disco(val at: Double, val drift: Double, val kind: String)

    fun discontinuities(segs: List<Seg>?): List<Disco> {
        val out = ArrayList<Disco>()
        if (segs == null) return out
        for (i in 1 until segs.size) {
            out.add(
                Disco(
                    at = segs[i].from,
                    drift = segs[i].offset - segs[i - 1].offset,
                    kind = if (segs[i].from - segs[i - 1].to > 1) "missing-scene" else "timing-jump",
                )
            )
        }
        return out
    }

    /** Cues in `tgt` whose mapped window has NO counterpart in `ref` - scenes
        present in the subtitle file but absent from the movie. Only reported
        when the evidence is strong (>= [minRun] consecutive unmatched cues).
        Returns runs of `tgt` INDICES; nothing is ever deleted. */
    fun unmatchedRanges(
        tgt: List<Cue>?,
        ref: List<Cue>?,
        segs: List<Seg>?,
        minRun: Int = 3,
        tol: Double = 1.2,
    ): List<List<Int>> {
        val out = ArrayList<List<Int>>()
        if (tgt == null || ref == null) return out
        var run = ArrayList<Int>()
        for (i in tgt.indices) {
            val t = tgt[i]
            val mappedS = mapThrough(segs, t.s.toDouble())
            val mappedE = mapThrough(segs, t.e.toDouble())
            var hit = false
            for (r in ref) {
                if (mappedE < r.s - tol || mappedS > r.e + tol) continue
                hit = true
                break
            }
            if (hit) {
                if (run.size >= minRun) out.add(run.toList())
                run = ArrayList()
            } else {
                run.add(i)
            }
        }
        if (run.size >= minRun) out.add(run.toList())
        return out
    }

    // ============================================================
    // 5. DIALOGUE TEXT MATCHING (spec section 6) - needs ASR output
    // ============================================================

    private val CONTRACTIONS = listOf(
        "can't" to "can not", "won't" to "will not", "shan't" to "shall not",
        "ain't" to "is not", "n't" to " not", "'ll" to " will", "'re" to " are",
        "'ve" to " have", "'d" to " would", "'m" to " am", "'s" to "",
    )

    /** Unicode-aware normalisation. NFKC handles full-width forms and
        ligatures; case-fold; expand contractions; drop bracketed stage
        directions; strip punctuation; collapse whitespace. */
    fun normalizeText(s: String?): String {
        if (s.isNullOrEmpty()) return ""
        var t = Normalizer.normalize(s, Normalizer.Form.NFKC)
        t = t.lowercase()
        t = t.replace(Regex("[\u2018\u2019\u201B\u02BC]"), "'")
        t = t.replace(Regex("[\u201C\u201D\u201E\u201F]"), "\"")
        t = t.replace(Regex("[\u2013\u2014\u2212]"), "-")
        for ((k, v) in CONTRACTIONS) t = t.split(k).joinToString(v)
        // drop bracketed stage directions and speaker tags
        t = t.replace(Regex("\\([^)]*\\)"), " ").replace(Regex("\\[[^\\]]*\\]"), " ")
        // punctuation -> space (keep letters/digits across all scripts)
        t = t.replace(Regex("[^\\p{L}\\p{N}\\s]"), " ")
        t = t.replace(Regex("\\s+"), " ").trim()
        return t
    }

    fun tokens(s: String?): List<String> {
        val n = normalizeText(s)
        return if (n.isNotEmpty()) n.split(" ") else emptyList()
    }

    private val PHONETIC_MAP = listOf(
        "ph" to "f", "gh" to "f", "ck" to "k", "sch" to "sk", "sh" to "s", "ch" to "s",
        "th" to "t", "c" to "k", "q" to "k", "x" to "ks", "z" to "s", "v" to "f",
        "w" to "", "y" to "", "h" to "",
    )

    /** Simplified phonetic key (metaphone-flavoured, deliberately forgiving).
        Used only as a TIE-BREAKER alongside edit distance - never alone. */
    fun phoneticKey(w: String?): String {
        if (w.isNullOrEmpty()) return ""
        var t = w.lowercase().replace(Regex("[^a-z']"), "")
        if (t.isEmpty()) return ""
        t = t.replace(Regex("([a-z])\\1+"), "$1")
        t = Regex("^(kn|gn|pn|ae|wr)").replace(t) { it.groupValues[1] }
        t = t.replace(Regex("^x"), "s")
        t = t.replace(Regex("^wh"), "w")
        t = t.replace(Regex("[aeiou]"), "")
        for ((k, v) in PHONETIC_MAP) t = t.split(k).joinToString(v)
        return t.substring(0, min(8, t.length))
    }

    /** Bounded Levenshtein (caps at [cap], default 40). */
    fun editDistance(a: String?, b: String?, cap: Int = 40): Int {
        val maxD = cap
        val s1 = a ?: ""
        val s2 = b ?: ""
        val m = s1.length
        val n = s2.length
        if (m == 0) return n
        if (n == 0) return m
        if (abs(m - n) > maxD) return maxD
        var prev = IntArray(n + 1) { it }
        var cur = IntArray(n + 1)
        for (i in 1..m) {
            cur[0] = i
            var best = cur[0]
            for (j in 1..n) {
                val cost = if (s1[i - 1] == s2[j - 1]) 0 else 1
                cur[j] = min(min(prev[j] + 1, cur[j - 1] + 1), prev[j - 1] + cost)
                if (cur[j] < best) best = cur[j]
            }
            if (best > maxD) return maxD
            val t = prev
            prev = cur
            cur = t
        }
        return min(prev[n], maxD)
    }

    /** Similarity in [0,1] combining edit distance and phonetic agreement
        (0.72 floor when the phonetic keys match). */
    fun wordSimilarity(a: String?, b: String?): Double {
        if (a == b) return 1.0
        val la = (a ?: "").length
        val lb = (b ?: "").length
        if (la == 0 || lb == 0) return 0.0
        val d = editDistance(a, b, 24)
        var s = 1.0 - d.toDouble() / max(la, lb)
        val ka = phoneticKey(a)
        if (ka.isNotEmpty() && ka == phoneticKey(b)) s = max(s, 0.72)
        return clamp(s, 0.0, 1.0)
    }

    // Stopwords and "weak" tokens: matches on these alone are NOT evidence.
    // (`yes` / `no` / `okay` / bare character names - spec section 6.)
    private val WEAK = (
        "yes no ok okay oh ah um uh huh hi hey well now then so and or but the a an i you he she it we they " +
            "my your his her its our their this that these those do does did is are was were be been being have has had " +
            "will would can could shall should may might must not to of in on at for with from by as if than " +
            "just very really there here what when where who why how all any some more most other such only own same " +
            "too also up down out over under again once because about into before after above below between both"
        ).split(" ").toSet()

    fun isWeakToken(w: String?): Boolean = WEAK.contains((w ?: "").lowercase())

    /** Fuzzy phrase match: slide `hyp` tokens over `ref` tokens and take the
        best window. `strong` counts non-stopword hits (>= 0.82 similarity). */
    data class PhraseHit(val score: Double, val at: Int, val strong: Int)

    fun phraseScore(hypToks: List<String>?, refToks: List<String>?): PhraseHit {
        val h = (hypToks ?: emptyList()).filter { it.isNotEmpty() }
        val r = (refToks ?: emptyList()).filter { it.isNotEmpty() }
        if (h.isEmpty() || r.isEmpty()) return PhraseHit(0.0, -1, 0)
        var best = PhraseHit(0.0, -1, 0)
        for (off in -h.size + 1 until r.size) {
            var sum = 0.0
            var strong = 0
            for (i in h.indices) {
                val j = off + i
                if (j < 0 || j >= r.size) continue
                val s = wordSimilarity(h[i], r[j])
                sum += s
                if (s >= 0.82 && !isWeakToken(h[i]) && !isWeakToken(r[j])) strong++
            }
            val score = sum / h.size
            if (score > best.score || (score == best.score && strong > best.strong)) {
                best = PhraseHit(score, off, strong)
            }
        }
        return best
    }

    /** One recognized word on the media timeline ([t] in media seconds). */
    data class HypWord(val text: String, val t: Double, val conf: Double = 1.0)

    data class DialogueResult(
        val ok: Boolean,
        val why: String,
        val anchors: List<Anchor>,
        val matched: Int,
        val meanConf: Double,
    )

    /** Monotonic sequence alignment between recognized words and cue texts.
        Contiguous hyp runs are prefiltered by token overlap, fuzzy-matched
        (minPhrase 0.62 / minStrong 2), then chained in a DP that REQUIRES
        strictly increasing media AND non-decreasing cue: chronological
        contradictions are rejected, never verified. Refusal reasons:
        `no-evidence` / `no-dialogue-match` / `too-few-independent-matches`. */
    fun alignDialogue(
        hyp: List<HypWord>?,
        cues: List<Cue>?,
        minPhrase: Double = 0.62,
        minStrong: Int = 2,
        maxAnchors: Int = 24,
        runLen: Int = 4,
        minAnchors: Int = 2,
    ): DialogueResult {
        if (hyp == null || hyp.isEmpty() || cues == null || cues.isEmpty()) {
            return DialogueResult(false, "no-evidence", emptyList(), 0, 0.0)
        }
        val cueToks = cues.map { tokens(it.text) }
        // Build candidate (hypIdx, cueIdx) matches from contiguous hyp runs.
        val cands = ArrayList<Anchor>()
        val step = max(2, runLen - 2)
        var i = 0
        while (i + runLen <= hyp.size + 1) {
            val run = hyp.subList(i, min(i + runLen, hyp.size))
            val runToks = run.map { normalizeText(it.text) }.filter { it.isNotEmpty() }
            if (runToks.size >= 3) {
                val meaningful = runToks.count { !isWeakToken(it) }
                if (meaningful >= 2) { // "yes / no / okay" runs are not evidence
                    for (cj in cues.indices) {
                        // cheap pre-filter: token overlap
                        var overlap = 0
                        for (w in runToks) if (cueToks[cj].contains(w)) overlap++
                        if (overlap < 2) continue
                        val ps = phraseScore(runToks, cueToks[cj])
                        if (ps.score >= minPhrase && ps.strong >= minStrong) {
                            val midMedia = (run[0].t + run[run.size - 1].t) / 2
                            val midCue = (cues[cj].s.toDouble() + cues[cj].e) / 2
                            cands.add(
                                Anchor(
                                    media = midMedia,
                                    cue = midCue,
                                    conf = ps.score * run[0].conf,
                                    text = cues[cj].text,
                                    said = runToks.joinToString(" "),
                                    strong = ps.strong,
                                )
                            )
                        }
                    }
                }
            }
            i += step
        }
        if (cands.isEmpty()) return DialogueResult(false, "no-dialogue-match", emptyList(), 0, 0.0)

        // Monotonicity: keep the longest increasing chain in media AND cue order.
        // Reject anything that contradicts chronological evidence (spec section 6).
        val sorted = cands.sortedWith(compareBy({ it.media }, { it.cue }))
        val dp = IntArray(sorted.size) { 1 }
        val prevIdx = IntArray(sorted.size) { -1 }
        for (a in sorted.indices) {
            for (b in 0 until a) {
                if (sorted[b].cue <= sorted[a].cue && sorted[b].media < sorted[a].media && dp[b] + 1 > dp[a]) {
                    dp[a] = dp[b] + 1
                    prevIdx[a] = b
                }
            }
        }
        var bi = 0
        for (a in 1 until sorted.size) if (dp[a] > dp[bi]) bi = a
        val chain = ArrayList<Anchor>()
        var x = bi
        while (x >= 0) {
            chain.add(sorted[x])
            x = prevIdx[x]
        }
        chain.reverse()

        if (chain.size < minAnchors) {
            return DialogueResult(false, "too-few-independent-matches", chain, chain.size, 0.0)
        }
        return DialogueResult(true, "", chain.take(maxAnchors), chain.size, mean(chain.map { it.conf }))
    }

    // ============================================================
    // 6. SUBTITLE CANDIDATE SELECTION (spec section 7)
    // ============================================================

    data class Candidate(val id: String, val name: String = "", val release: String = "", val cues: List<Cue> = emptyList())

    data class RankCtx(
        val hyp: List<HypWord> = emptyList(),
        val reference: List<Cue> = emptyList(),
        val release: String = "",
        val expectedCues: Int = 0,
    )

    /** Per-component evidence breakdown (all reported, none invented). */
    data class Parts(
        val dialogue: Double?,
        val dialogueMatched: Int?,
        val timing: Double?,
        val timingOffset: Double?,
        val timingWhy: String?,
        val release: Double?,
        val cover: Double?,
    )

    data class Ranked(val id: String, val name: String, val score: Double, val parts: Parts, val rejected: Boolean)

    /** Rank subtitle candidates by ACTUAL evidence, never by popularity alone.
        Evidence components (weights): dialogue 0.55 (ASR vs candidate text),
        timing 0.25 (cue-train agreement with a trusted reference), release 0.15
        (release/cut token agreement), cover 0.05 (fraction of the film's
        dialogue the candidate covers). Normalised by the sum of the weights
        actually present. Sorted non-rejected first, then by score. */
    fun rankCandidates(cands: List<Candidate>?, ctx: RankCtx?): List<Ranked> {
        val x = ctx ?: RankCtx()
        val out = (cands ?: emptyList()).map { c ->
            var dialogue: Double? = null
            var dialogueMatched: Int? = null
            if (x.hyp.isNotEmpty() && c.cues.isNotEmpty()) {
                val al = alignDialogue(x.hyp, c.cues)
                dialogue = if (al.ok) clamp(al.meanConf, 0.0, 1.0) else 0.0
                dialogueMatched = al.matched
            }
            var timing: Double? = null
            var timingOffset: Double? = null
            var timingWhy: String? = null
            if (x.reference.isNotEmpty() && c.cues.isNotEmpty()) {
                val f = findOffset(c.cues, x.reference, maxLagSec = 600.0)
                timing = if (f.ok) f.score else 0.0
                timingOffset = f.offset
                timingWhy = if (f.why.isNotEmpty()) f.why else null
            }
            val nameOrRelease = if (c.name.isNotEmpty()) c.name else c.release
            val release = releaseAffinity(nameOrRelease, x.release)
            val cover = if (x.expectedCues != 0) clamp(c.cues.size.toDouble() / x.expectedCues, 0.0, 1.0) else null

            var score = 0.0
            var wsum = 0.0
            fun add(v: Double?, w: Double) {
                if (v != null) { score += v * w; wsum += w }
            }
            add(dialogue, 0.55); add(timing, 0.25); add(release, 0.15); add(cover, 0.05)

            val timingR = timing
            val dialogueR = dialogue
            val dialogueMatchedR = dialogueMatched
            Ranked(
                id = c.id,
                name = if (nameOrRelease.isNotEmpty()) nameOrRelease else c.id,
                score = if (wsum != 0.0) score / wsum else 0.0,
                parts = Parts(dialogue, dialogueMatched, timing, timingOffset, timingWhy, release, cover),
                rejected = (timingR != null && timingR < 0.22) ||
                    (dialogueR != null && dialogueMatchedR != null && dialogueMatchedR < 2 && dialogueR < 0.5),
            )
        }
        return out.sortedWith(compareByDescending<Ranked> { if (it.rejected) 0 else 1 }.thenByDescending { it.score })
    }

    private val SRC_MARKS = Regex("^(cam|hdcam|ts|hdtc|hdts|dvdrip|bluray|brrip|webrip|webdl|web|hdtv|remux|uhd|hdr)$")
    private val RES_MARKS = Regex("^(480p|576p|720p|1080p|2160p|4k)$")
    private val COD_MARKS = Regex("^(x264|x265|h264|h265|hevc|av1|xvid|aac|ac3|dts|ddp|atmos|truehd)$")
    private val ED_MARKS = Regex("^(extended|unrated|directors|theatrical|remastered|imax|criterion|cut|edition)$")

    /** Release-name affinity: do the two release strings describe the same cut?
        Token overlap (Jaccard) on the marks that actually distinguish releases
        (src:/res:/cod:/ed:). Returns null when NEITHER string carries release
        evidence - never invented. */
    fun releaseAffinity(a: String?, b: String?): Double? {
        fun sig(s: String?): Set<String> {
            val t = (s ?: "").lowercase().replace(Regex("[^a-z0-9]+"), " ").split(" ").filter { it.isNotEmpty() }
            val marks = HashSet<String>()
            for (w in t) {
                if (SRC_MARKS.matches(w)) marks.add("src:$w")
                if (RES_MARKS.matches(w)) marks.add("res:$w")
                if (COD_MARKS.matches(w)) marks.add("cod:$w")
                if (ED_MARKS.matches(w)) marks.add("ed:$w")
            }
            return marks
        }
        val sa = sig(a)
        val sb = sig(b)
        if (sa.isEmpty() && sb.isEmpty()) return null // no release evidence either way
        var inter = 0
        for (k in sa) if (sb.contains(k)) inter++
        val uni = (sa + sb).size
        return if (uni > 0) inter.toDouble() / uni else 0.0
    }

    // ============================================================
    // 7. EVIDENCE TAXONOMY (spec section 15) - the only labels we emit
    // ============================================================

    object EVIDENCE {
        const val DIALOGUE = "dialogue-verified"
        const val TIMING = "speech-timing-verified"
        const val TIMING_EST = "speech-timing-estimated"
        const val REFERENCE = "reference-verified"
        const val METADATA = "metadata-estimated"
        const val MANUAL = "manual-calibration"
        const val AICAP = "ai-generated"
        const val UNSUPPORTED = "unsupported"
    }

    /** Human labels. Note the deliberate separation: speech-TIMING evidence is
        never called "dialogue verified", and evidence that fell below the
        verification gate says "estimated" rather than claiming verification. */
    fun evidenceLabel(kind: String?): String = when (kind) {
        EVIDENCE.DIALOGUE -> "Dialogue Verified"
        EVIDENCE.TIMING -> "Speech Timing Verified"
        EVIDENCE.TIMING_EST -> "Speech Timing (estimated)"
        EVIDENCE.REFERENCE -> "Reference Verified"
        EVIDENCE.METADATA -> "Metadata Estimated"
        EVIDENCE.MANUAL -> "Manual Calibration"
        EVIDENCE.AICAP -> "AI-Generated Captions"
        EVIDENCE.UNSUPPORTED -> "Unsupported"
        else -> "Timing Unverified"
    }

    // ============================================================
    // 8. cue-level suppression (spec section 9) - cues stay immutable
    // ============================================================

    /** Ranges of `tgt` (index runs) that describe scenes the reference proves
        are NOT in the movie, plus a lookup-time query. Nothing is deleted -
        the caller hides them at lookup time. */
    data class SuppressMap(val ranges: List<List<Int>>, val count: Int) {
        fun isSuppressed(idx: Int): Boolean = ranges.any { r -> idx >= r.first() && idx <= r.last() }
    }

    fun suppressMap(
        tgt: List<Cue>?,
        ref: List<Cue>?,
        segs: List<Seg>?,
        minRun: Int = 3,
        tol: Double = 1.2,
    ): SuppressMap {
        val ranges = unmatchedRanges(tgt, ref, segs, minRun, tol)
        var count = 0
        for (r in ranges) count += r.size
        return SuppressMap(ranges, count)
    }
}
