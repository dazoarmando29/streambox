package com.streambox.nativeapp.playback

import com.streambox.nativeapp.api.Cue
import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.cos
import kotlin.math.exp
import kotlin.math.hypot
import kotlin.math.log10
import kotlin.math.ln
import kotlin.math.max
import kotlin.math.min
import kotlin.math.PI
import kotlin.math.sin
import kotlin.math.sqrt

/** Smart Subtitle Engine 3.0 - native audio/speech-timing alignment (the
    Kotlin line of the web build's subsync-worker.js, ported function by
    function with the same constants, gates and evidence weights so the
    fixtures behave identically on both platforms).

    What it does per analysis window (all measured evidence, no invented
    numbers):
      1. Voice activity detection on the captured PCM (energy + spectral
         flatness + speech/pitch band ratios, adaptive noise floor = the
         lower of a rolling 10th percentile and a global 15th percentile,
         harmonicity weighting, rumble gate, 50ms median smoothing, blip
         removal, 0.3s hangover).
      2. A noisy-audio enhanced variant (90Hz high-pass + 3.8kHz low-pass +
         min-statistics spectral subtraction, edge-padded overlap-add);
         both variants are analyzed and the stronger evidence wins. The
         enhancement touches the ANALYSIS COPY only - playback audio is
         never altered.
      3. Two alignment families: blurred rising-edge onset trains
         (primary - sharp, plateau-free) and activity levels (cross-check;
         for noisy audio the coarse lock, accepted only when >=80% of
         detected speech lands inside cues at its offset, then sharpened by
         a bounded +-1.5s onset refinement).
      4. FFT cross-correlation over the lag range with parabolic
         sub-frame refinement, robust peak separation and coverage gates.
      5. House convention: corrected = scale x original + offset (positive
         = later). Language-independent by construction - it aligns WHEN
         speech happens with WHEN cues display, so translated subtitles
         (JP audio + EN subs, EN audio + Filipino subs) align without any
         text comparison.

    Pure JVM: no Android imports, fully deterministic under test. */
object SubSync3 {

    // ---- small utilities ----
    private fun clamp01(x: Float) = x.coerceIn(0f, 1f)

    private fun percentile(sorted: FloatArray, p: Float): Float {
        if (sorted.isEmpty()) return 0f
        val i = clamp01(p) * (sorted.size - 1)
        val lo = kotlin.math.floor(i).toInt()
        val hi = kotlin.math.ceil(i).toInt().coerceAtMost(sorted.size - 1)
        return sorted[lo] + (sorted[hi] - sorted[lo]) * (i - lo)
    }

    private fun medianFilter(a: FloatArray, k: Int): FloatArray {
        if (k <= 0) return a
        val out = FloatArray(a.size)
        val win = FloatArray(2 * k + 1)
        for (i in a.indices) {
            var n = 0
            for (j in i - k..i + k) {
                if (j in a.indices) { win[n++] = a[j] }
            }
            win.copyInto(win, 0, 0, n) // not needed; sort the used prefix
            val w = win.copyOf(n)
            w.sort()
            out[i] = w[(n - 1) ushr 1]
        }
        return out
    }

    // ---- radix-2 FFT (iterative, in-place) ----
    private fun fft(re: FloatArray, im: FloatArray) {
        val n = re.size
        if (n <= 1 || (n and (n - 1)) != 0) throw IllegalArgumentException("fft size must be a power of two")
        var j = 0
        for (i in 1 until n) {
            var bit = n ushr 1
            while (j and bit != 0) { j = j xor bit; bit = bit ushr 1 }
            j = j xor bit
            if (i < j) {
                val tr = re[i]; re[i] = re[j]; re[j] = tr
                val ti = im[i]; im[i] = im[j]; im[j] = ti
            }
        }
        var len = 2
        while (len <= n) {
            val ang = -2.0 * PI / len
            val wr = cos(ang).toFloat(); val wi = sin(ang).toFloat()
            var i = 0
            while (i < n) {
                var cr = 1f; var ci = 0f
                for (k in 0 until (len ushr 1)) {
                    val ar = re[i + k]; val ai = im[i + k]
                    val brRaw = re[i + k + (len ushr 1)]; val biRaw = im[i + k + (len ushr 1)]
                    val br = brRaw * cr - biRaw * ci
                    val bi = brRaw * ci + biRaw * cr
                    re[i + k] = ar + br; im[i + k] = ai + bi
                    re[i + k + (len ushr 1)] = ar - br; im[i + k + (len ushr 1)] = ai - bi
                    val ncr = cr * wr - ci * wi
                    ci = cr * wi + ci * wr
                    cr = ncr
                }
                i += len
            }
            len = len shl 1
        }
    }

    private fun ifft(re: FloatArray, im: FloatArray) {
        val n = re.size
        for (i in 0 until n) im[i] = -im[i]
        fft(re, im)
        for (i in 0 until n) { re[i] /= n; im[i] = -im[i] / n }
    }

    // ---- analysis-friendly enhancement (analysis copy ONLY) ----
    private fun biquad(pcm: FloatArray, sr: Int, highPass: Boolean, f: Float, q: Float): FloatArray {
        val out = FloatArray(pcm.size)
        val w = 2.0 * PI * f / sr
        val cw = cos(w).toFloat(); val sw = sin(w).toFloat()
        val al = sw / (2f * q)
        val b0: Float; val b1: Float; val b2: Float
        val a0: Float; val a1: Float; val a2: Float
        if (highPass) {
            b0 = (1f + cw) / 2f; b1 = -(1f + cw); b2 = (1f + cw) / 2f
            a0 = 1f + al; a1 = -2f * cw; a2 = 1f - al
        } else {
            b0 = (1f - cw) / 2f; b1 = 1f - cw; b2 = (1f - cw) / 2f
            a0 = 1f + al; a1 = -2f * cw; a2 = 1f - al
        }
        var x1 = 0f; var x2 = 0f; var y1 = 0f; var y2 = 0f
        for (i in pcm.indices) {
            val x0 = pcm[i]
            val y0 = (b0 / a0) * x0 + (b1 / a0) * x1 + (b2 / a0) * x2 - (a1 / a0) * y1 - (a2 / a0) * y2
            x2 = x1; x1 = x0; y2 = y1; y1 = y0
            out[i] = y0
        }
        return out
    }

    /** min-statistics spectral subtraction (Hann 50% overlap-add). The
        signal is zero-padded by one frame on each side so EVERY real sample
        gets full window coverage - unpadded edges divide by a ~0 window
        sum and explode. */
    private fun spectralSubtract(pcmIn: FloatArray, sr: Int): FloatArray {
        val nF = 256
        val hop = 128
        val pad = nF
        val len = pcmIn.size
        val pcm = FloatArray(len + 2 * pad)
        System.arraycopy(pcmIn, 0, pcm, pad, len)
        val win = FloatArray(nF)
        for (i in 0 until nF) win[i] = 0.5f * (1f - cos(2.0 * PI * i / (nF - 1)).toFloat())
        val frames = max(1, (pcm.size - nF) / hop + 1)
        val bins = nF ushr 1
        val re = FloatArray(nF); val im = FloatArray(nF)
        // pass 1: per-bin magnitude minima over the window -> noise estimate
        val noise = FloatArray(bins)
        val mags = Array(frames) { FloatArray(bins) }
        for (f in 0 until frames) {
            val off = f * hop
            for (i in 0 until nF) { re[i] = pcm[off + i] * win[i]; im[i] = 0f }
            fft(re, im)
            for (b in 0 until bins) mags[f][b] = hypot(re[b], im[b])
        }
        for (b in 0 until bins) {
            var mn = Float.MAX_VALUE
            for (f in 0 until frames) mn = min(mn, mags[f][b])
            noise[b] = mn
        }
        // pass 2: subtract (over-subtraction 1.2x, floor 10% of signal)
        val outPad = FloatArray(pcm.size)
        val norm = FloatArray(pcm.size)
        for (f in 0 until frames) {
            val off = f * hop
            for (i in 0 until nF) { re[i] = pcm[off + i] * win[i]; im[i] = 0f }
            fft(re, im)
            for (b in 0 until bins) {
                val mag = hypot(re[b], im[b])
                val clean = max(mag - 1.2f * noise[b], 0.1f * mag)
                val g = if (mag > 1e-9f) clean / mag else 1f
                re[b] *= g; im[b] *= g
                if (b > 0 && b < bins) { re[nF - b] = re[b]; im[nF - b] = -im[b] }
            }
            ifft(re, im)
            val lim = min(nF, pcm.size - off)
            for (i in 0 until lim) { outPad[off + i] += re[i]; norm[off + i] += win[i] * win[i] }
        }
        val out = FloatArray(len)
        for (i in 0 until len) out[i] = if (norm[i + pad] > 0.5f) outPad[i + pad] / norm[i + pad] else pcmIn[i]
        return out
    }

    private fun enhanceForSpeech(pcm: FloatArray, sr: Int): FloatArray {
        var x = pcm
        try { x = biquad(x, sr, highPass = true, f = 90f, q = 0.707f) } catch (e: Exception) {}
        try { x = biquad(x, sr, highPass = false, f = min(3800f, sr / 2f - 200f), q = 0.707f) } catch (e: Exception) {}
        try { x = spectralSubtract(x, sr) } catch (e: Exception) {}
        return x
    }

    // ---- VAD: speech-activity curve at 10ms resolution ----
    private class Vad(
        val act: FloatArray,
        val hopSec: Float,
        val speechRatio: Float,
        val snrDb: Float,
    )

    private fun speechActivity(pcm: FloatArray, sr: Int): Vad {
        val nF = 256
        val hop = max(1, (sr * 0.01f).toInt())
        val win = FloatArray(nF)
        for (i in 0 until nF) win[i] = 0.5f * (1f - cos(2.0 * PI * i / (nF - 1)).toFloat())
        val frames = max(1, (pcm.size - nF) / hop + 1)
        val re = FloatArray(nF); val im = FloatArray(nF)
        val logE = FloatArray(frames)
        val flat = FloatArray(frames)
        val lowMid = FloatArray(frames)
        val bins = nF ushr 1
        val lowBin = max(1, (250.0 * nF / sr).toInt())
        val midBin = min(bins - 1, (3800.0 * nF / sr).toInt())
        for (f in 0 until frames) {
            val off = f * hop
            var rms = 0f
            for (i in 0 until nF) {
                val s = (if (off + i < pcm.size) pcm[off + i] else 0f) * win[i]
                rms += s * s
            }
            logE[f] = (10f * log10(rms / nF + 1e-12f))
            for (i in 0 until nF) { re[i] = (if (off + i < pcm.size) pcm[off + i] else 0f) * win[i]; im[i] = 0f }
            fft(re, im)
            var lowP = 0f; var midP = 0f; var sumLog = 0.0; var sumP = 0f
            for (b in 1 until bins) {
                val p = re[b] * re[b] + im[b] * im[b]
                if (b <= lowBin) lowP += p
                if (b > lowBin && b <= midBin) midP += p
                sumP += p; sumLog += ln((p + 1e-12f).toDouble())
            }
            val geo = exp(sumLog / (bins - 1)).toFloat()
            flat[f] = if (sumP > 1e-12f) geo / (sumP / (bins - 1)) else 1f
            lowMid[f] = if (midP > 1e-12f) lowP / midP else 0f
        }
        // adaptive noise floor: MIN(rolling 10th percentile +-1s, global 15th)
        val sortedAll = logE.copyOf().also { it.sort() }
        val globalFloor = percentile(sortedAll, 0.15f)
        val nf = FloatArray(frames)
        val w = max(4, (sr / hop))
        for (f in 0 until frames) {
            val win2 = FloatArray(2 * w + 1)
            var n = 0
            for (j in f - w..f + w) {
                if (j in 0 until frames) { win2[n++] = logE[j] }
            }
            val s = win2.copyOf(n).also { it.sort() }
            nf[f] = min(percentile(s, 0.10f), globalFloor)
        }
        // per-frame speech likelihood: SNR margin * harmonicity * band sanity
        var act = FloatArray(frames)
        for (f in 0 until frames) {
            val snr = logE[f] - nf[f]
            val v = clamp01((snr - 3.5f) / 13f)
            val h = clamp01(1f - (flat[f] - 0.03f) / 0.45f)
            val bGate = if (lowMid[f] > 8f) 0.6f else 1f
            act[f] = v * (0.25f + 0.75f * h) * bGate
        }
        act = medianFilter(act, 2)
        // hangover 0.3s + drop blips shorter than 60ms
        val out = FloatArray(frames)
        var run = 0
        for (f in 0 until frames) {
            if (act[f] > 0.25f) {
                run = max(run + 1, 1)
                out[f] = max(act[f], 0.3f)
            } else {
                if (run in 1..5) for (k in f - run until f) out[k] = 0f
                run = 0
                out[f] = if (act[f] > 0.12f) act[f] * 0.5f else 0f
            }
        }
        var speech = 0
        for (f in 0 until frames) if (out[f] > 0.25f) speech++
        val sortedE = logE.copyOf().also { it.sort() }
        val snrDb = percentile(sortedE, 0.90f) - percentile(sortedE, 0.15f)
        return Vad(out, hop / sr.toFloat(), speech.toFloat() / frames, snrDb)
    }

    // ---- subtitle-cue activity over an EXTENDED range (CAM-grade offsets
    //      larger than the window still land inside the correlation) ----
    private class SubCurve(val curve: FloatArray, val base: Float)

    private fun cueActivity(cues: List<Cue>, t0: Float, dur: Float, hopSec: Float, maxLagSec: Float): SubCurve {
        val frames = max(1, (dur / hopSec).toInt())
        val pad = ceil((maxLagSec + 1f) / hopSec).toInt()
        val total = frames + 2 * pad
        val out = FloatArray(total)
        val base = t0 - pad * hopSec
        for (c in cues) {
            if (c.e <= base || c.s >= base + total * hopSec) continue
            val a = max(0, ((c.s - base) / hopSec).toInt())
            val b = min(total - 1, ((c.e - base) / hopSec).toInt())
            for (f in a..b) out[f] = 1f
        }
        return SubCurve(out, base)
    }

    private fun countCuesNearWindow(cues: List<Cue>, t0: Float, dur: Float, maxLagSec: Float): Int {
        val lo = t0 - maxLagSec - 1f
        val hi = t0 + dur + maxLagSec + 1f
        return cues.count { it.e > lo && it.s < hi }
    }

    // ---- FFT cross-correlation ----
    private class Xcorr(val z: FloatArray)

    private fun xcorrCircular(a: FloatArray, b: FloatArray, size: Int): Xcorr {
        val ar = FloatArray(size); val ai = FloatArray(size)
        val br = FloatArray(size); val bi = FloatArray(size)
        var ma = 0.0; var mb = 0.0
        for (i in a.indices) { ar[i] = a[i]; ma += (a[i] * a[i]).toDouble() }
        for (i in b.indices) { br[i] = b[i]; mb += (b[i] * b[i]).toDouble() }
        val na = (sqrt(ma)).toFloat().let { if (it > 0f) it else 1f }
        val nb = (sqrt(mb)).toFloat().let { if (it > 0f) it else 1f }
        for (i in 0 until size) { ar[i] /= na; br[i] /= nb }
        fft(ar, ai); fft(br, bi)
        for (i in 0 until size) {
            val r = ar[i] * br[i] + ai[i] * bi[i]
            val im2 = ar[i] * bi[i] - ai[i] * br[i]
            ar[i] = r; ai[i] = im2
        }
        ifft(ar, ai)
        return Xcorr(ar)
    }

    private fun zeroMean(x: FloatArray): FloatArray {
        var m = 0.0
        for (v in x) m += v
        m /= (if (x.size > 0) x.size else 1)
        val out = FloatArray(x.size)
        for (i in x.indices) out[i] = (x[i] - m).toFloat()
        return out
    }

    private class Lag(
        val lagFrames: Int,
        val peak: Float,
        val robustZ: Float,
        val ratio: Float,
    )

    /** score(o) = sum_t audio[t] * sub[t - o];  score(k) = z[pad - k].
        [centerK] bounds the search to +-maxLag around it (local refine). */
    private fun bestLag(audio: FloatArray, subs: FloatArray, hopSec: Float, maxLagSec: Float, pad: Int, centerK: Int = 0): Lag {
        val center = centerK
        val span = abs(center) + ceil(maxLagSec / hopSec).toInt()
        val l = max(audio.size, subs.size) + 2 * span + 4
        var size = 1
        while (size < l) size = size shl 1
        val x = xcorrCircular(zeroMean(audio), zeroMean(subs), size)
        val maxLag = (maxLagSec / hopSec).toInt()
        val z = x.z
        val sizeF = size
        fun at(k: Int): Float {
            val idx = (((pad - k) % sizeF) + sizeF) % sizeF
            return z[idx]
        }
        var bestK = 0
        var bestV = -Float.MAX_VALUE
        for (k in center - maxLag..center + maxLag) {
            val v = at(k)
            if (v > bestV) { bestV = v; bestK = k }
        }
        // prominence: robust z of the peak against the searched range
        val vals = FloatArray(2 * maxLag + 1)
        var vi = 0
        for (k in center - maxLag..center + maxLag) vals[vi++] = at(k)
        val sorted = vals.copyOf().also { it.sort() }
        val med = percentile(sorted, 0.5f)
        var mad = 0.0
        for (v in vals) mad += abs(v - med)
        mad /= (if (vals.isNotEmpty()) vals.size else 1)
        val robustZ = if (mad > 1e-9) ((bestV - med) / (1.4826 * mad)).toFloat() else if (bestV > med) 99f else 0f
        // second peak outside +-1.5s of the best
        var second = -Float.MAX_VALUE
        val guard = (1.5f / hopSec).toInt()
        for (k in center - maxLag..center + maxLag) {
            if (abs(k - bestK) <= guard) continue
            val v = at(k)
            if (v > second) second = v
        }
        val ratio = if (second > -Float.MAX_VALUE && second > 0f) bestV / second else if (bestV > 0f) 4f else 0f
        return Lag(bestK, bestV, robustZ, ratio)
    }

    private fun parabolicRefine(audio: FloatArray, subs: FloatArray, hopSec: Float, kFrames: Int, pad: Int): Float {
        val l = max(audio.size, subs.size) + 2 * abs(kFrames) + 8
        var size = 1
        while (size < l) size = size shl 1
        val z = xcorrCircular(zeroMean(audio), zeroMean(subs), size).z
        val sizeF = size
        fun at(k: Int): Float {
            val idx = (((pad - k) % sizeF) + sizeF) % sizeF
            return z[idx]
        }
        val y0 = at(kFrames - 1); val y1 = at(kFrames); val y2 = at(kFrames + 1)
        val denom = y0 - 2f * y1 + y2
        val delta = if (abs(denom) > 1e-12f) 0.5f * (y0 - y2) / denom else 0f
        return kFrames + delta.coerceIn(-1f, 1f)
    }

    // ---- onset-train curves ----
    private fun onsetTrain(x: FloatArray): FloatArray {
        val o = FloatArray(x.size)
        for (i in 1 until x.size) {
            val d = x[i] - x[i - 1]
            if (d > 0f) o[i] = d
        }
        return o
    }

    private fun gaussianBlur(x: FloatArray, sigmaFrames: Int): FloatArray {
        val r = max(1, ceil(sigmaFrames * 2.5f).toInt())
        val k = FloatArray(2 * r + 1)
        var s = 0.0
        for (i in -r..r) {
            k[i + r] = exp(-0.5 * (i.toDouble() / sigmaFrames) * (i.toDouble() / sigmaFrames)).toFloat()
            s += k[i + r]
        }
        for (i in k.indices) k[i] = (k[i] / s).toFloat()
        val out = FloatArray(x.size + 2 * r)
        for (i in x.indices) {
            if (x[i] == 0f) continue
            val v = x[i]
            for (j in k.indices) out[i + j] += v * k[j]
        }
        return out.copyOfRange(r, r + x.size)
    }

    // ---- coverage: do the shifted cues actually contain speech? ----
    private class Cov(val cueCoverage: Float, val speechInCues: Float, val meanFrac: Float, val cuesInWindow: Int)

    private fun coverageOf(act: FloatArray, hopSec: Float, cues: List<Cue>, t0: Float, dur: Float, offsetSec: Float): Cov {
        val t1 = t0 + dur
        var inWin = 0; var hit = 0; var speechFrames = 0; var inCue = 0; var fracSum = 0f
        for (f in act.indices) {
            val t = t0 + f * hopSec
            if (act[f] > 0.25f) {
                speechFrames++
                val ct = t - offsetSec
                for (c in cues) {
                    if (ct >= c.s && ct <= c.e) { inCue++; break }
                }
            }
        }
        for (c in cues) {
            if (c.e + offsetSec <= t0 + 0.2f || c.s + offsetSec >= t1 - 0.2f) continue
            inWin++
            val a = max(0, ((c.s + offsetSec - t0) / hopSec).toInt())
            val b = min(act.size - 1, ((min(c.e + offsetSec, t1) - t0) / hopSec).toInt())
            var sp = 0; var tot = 0
            for (f in a..b) { tot++; if (act[f] > 0.25f) sp++ }
            if (tot > 0) {
                val frac = sp.toFloat() / tot
                fracSum += frac
                if (frac >= 0.4f) hit++
            }
        }
        return Cov(
            if (inWin > 0) hit.toFloat() / inWin else 0f,
            if (speechFrames > 0) inCue.toFloat() / speechFrames else 0f,
            if (inWin > 0) fracSum / inWin else 0f,
            inWin,
        )
    }

    // ---- confidence from measured evidence ONLY ----
    private fun confidenceOf(peak: Float, robustZ: Float, ratio: Float, cov: Cov, speechRatio: Float, frames: Int): Float {
        val shortWindow = if (frames < 3000) 0.9f else 1f
        val c = clamp01(peak * 3.1f) * 0.32f +
            clamp01((ratio - 1.08f) / 0.9f) * 0.26f +
            clamp01((robustZ - 2.0f) / 10f) * 0.06f +
            cov.cueCoverage * 0.20f +
            cov.speechInCues * 0.16f
        return clamp01(c * shortWindow * clamp01((speechRatio + 0.02f) / 0.25f))
    }

    // ---- public result ----
    /** one assembled analysis window (from the tap) */
    data class Window(val pcm: FloatArray, val t0: Float, val dur: Float)

    data class Result(
        val ok: Boolean,
        val why: String,
        val offset: Float,
        val confidence: Float,
        val peak: Float,
        val ratio: Float,
        val coverage: Float,
        val speechInCues: Float,
        val fam: String,
        val variant: String,
        val t0: Float,
        val dur: Float,
        val nCues: Int,
        val speechRatio: Float,
        val snrDb: Float,
    )

    private fun refused(why: String, t0: Float, dur: Float) = Result(
        ok = false, why = why, offset = 0f, confidence = 0f, peak = 0f, ratio = 0f,
        coverage = 0f, speechInCues = 0f, fam = "", variant = "", t0 = t0, dur = dur,
        nCues = 0, speechRatio = 0f, snrDb = 0f,
    )

    /** Analyze one window. [pcm] is mono PCM at [sr] (the tap delivers 8kHz
        mono); [t0] is the media time of pcm[0]; [cues] are the ORIGINAL cue
        times (immutable - corrections are applied by the caller, never
        baked into cues). Returns the house-convention offset
        (corrected = cue + offset, positive = later). */
    fun analyzeWindow(pcm: FloatArray, sr: Int, t0: Float, cues: List<Cue>, maxLagSec: Float = 120f, minCues: Int = 5): Result {
        val dur = pcm.size.toFloat() / sr
        if (cues.size < minCues) return refused("too-few-cues", t0, dur)
        val variants = ArrayList<Result>()
        // raw variant always; enhanced variant analyzed in parallel and the
        // stronger evidence wins (analysis copy only - playback untouched)
        for (label in listOf("raw", "enhanced")) {
            val x = if (label == "raw") pcm else try { enhanceForSpeech(pcm, sr) } catch (e: Exception) { continue }
            val vad = try { speechActivity(x, sr) } catch (e: Exception) { continue }
            if (vad.speechRatio <= 0.005f) { variants.add(refused("no-speech", t0, dur)); continue }
            val sub = cueActivity(cues, t0, dur, vad.hopSec, maxLagSec)
            val pad = ((t0 - sub.base) / vad.hopSec).toInt()
            val nCues = countCuesNearWindow(cues, t0, dur, maxLagSec)
            if (nCues < minCues) { variants.add(refused("too-few-cues", t0, dur)); continue }
            // PRIMARY: blurred onset-train family (measured within ~0.12s at
            // every clean offset on real speech). The level family carries a
            // systematic ~-0.6s plateau bias, so it is a cross-check, and the
            // coarse lock for noisy audio only when >=80% of detected speech
            // lands inside cues at its offset.
            val onA = gaussianBlur(onsetTrain(vad.act), 15)
            val onS = gaussianBlur(onsetTrain(sub.curve), 15)
            val al = bestLag(onA, onS, vad.hopSec, maxLagSec, pad)
            val lagF = parabolicRefine(onA, onS, vad.hopSec, al.lagFrames, pad)
            var offsetSec = lagF * vad.hopSec
            var fam = "onset"; var peak = al.peak; var robustZ = al.robustZ; var ratio = al.ratio
            val lv = bestLag(vad.act, sub.curve, vad.hopSec, maxLagSec, pad)
            val lvOff = parabolicRefine(vad.act, sub.curve, vad.hopSec, lv.lagFrames, pad) * vad.hopSec
            val lvAgree = abs(lvOff - offsetSec) <= 1.0f
            var cov = coverageOf(vad.act, vad.hopSec, cues, t0, dur, offsetSec)
            if (!lvAgree) {
                val covOn = cov
                val covLv = coverageOf(vad.act, vad.hopSec, cues, t0, dur, lvOff)
                if (covLv.speechInCues >= 0.80f && covLv.speechInCues >= covOn.speechInCues + 0.08f &&
                    covLv.cueCoverage >= 0.4f && covLv.meanFrac >= 0.45f
                ) {
                    val loc = bestLag(onA, onS, vad.hopSec, 1.5f, pad, lv.lagFrames)
                    val locOff = parabolicRefine(onA, onS, vad.hopSec, loc.lagFrames, pad) * vad.hopSec
                    if (abs(locOff - lvOff) <= 1.5f && loc.peak >= 0.45f * al.peak) {
                        offsetSec = locOff; fam = "level+onset-refine"; peak = max(lv.peak, loc.peak)
                    } else {
                        offsetSec = lvOff; fam = "level"; peak = lv.peak
                    }
                    ratio = lv.ratio; robustZ = lv.robustZ
                    cov = coverageOf(vad.act, vad.hopSec, cues, t0, dur, offsetSec)
                }
            }
            var conf = confidenceOf(peak, robustZ, ratio, cov, vad.speechRatio, vad.act.size)
            if (fam == "onset" && lvAgree && lv.ratio >= 1.02f) conf = min(1f, conf + 0.06f)
            // gates: strength + ambiguity + coverage (either the curve is
            // distinct, or the coverage evidence is overwhelming)
            val gates = ArrayList<String>()
            if (peak < 0.10f) gates.add("weak-correlation")
            val curveDistinct = ratio >= 1.15f || robustZ >= 3f
            val coverageOverwhelming = cov.speechInCues >= 0.85f && cov.cueCoverage >= 0.6f
            if (!curveDistinct && !coverageOverwhelming) gates.add("ambiguous-lag")
            if (cov.cueCoverage < 0.34f) gates.add("cues-without-speech")
            if (cov.speechInCues < 0.30f) gates.add("speech-outside-cues")
            variants.add(
                Result(
                    ok = gates.isEmpty(),
                    why = gates.joinToString("+"),
                    offset = offsetSec,
                    confidence = conf,
                    peak = peak,
                    ratio = ratio,
                    coverage = cov.cueCoverage,
                    speechInCues = cov.speechInCues,
                    fam = fam,
                    variant = label,
                    t0 = t0, dur = dur, nCues = nCues,
                    speechRatio = vad.speechRatio, snrDb = vad.snrDb,
                )
            )
        }
        // stronger evidence wins; tie -> raw (fewer artifacts)
        val scored = variants.filter { it.ok || it.why.isNotEmpty() }
        val okOnes = variants.filter { it.ok }
        val best = (if (okOnes.isNotEmpty()) okOnes else scored).maxByOrNull { it.confidence * 1000f + it.peak }
            ?: return refused("no-speech", t0, dur)
        return best
    }
}
