/* StreamBox Smart Subtitle Engine 3.0 — audio/speech-timing alignment worker.
   Dependency-free DSP, runs OFF the UI thread in a Web Worker (and in Node
   for the regression suite — same file, dual export).

   What it does (per analysis window):
     1. Voice activity detection on the captured PCM (energy + spectral
        flatness + speech-band ratios, adaptive noise floor). Real speech
        detection — silence/music/rumble are damped, never assumed.
     2. A "noisy audio" enhanced variant: 90Hz high-pass + 3.8kHz low-pass +
        per-bin spectral subtraction (min-statistics noise estimate). Both
        variants are analyzed and the STRONGER evidence wins; enhancement is
        analysis-only, the user's audio is never altered.
     3. Builds a speech-activity curve (10ms resolution) and a subtitle-cue
        activity curve from the ORIGINAL cue times (cues stay immutable).
     4. FFT cross-correlation over the lag range (coarse 100ms pass, fine
        10ms pass, parabolic sub-frame refinement) -> the constant offset in
        the house convention: corrected = cue + offset (positive = later).
     5. Evidence metrics only — normalized correlation peak, peak prominence
        (robust z-score), cue/speech coverage, speech ratio. NO invented
        percentages; the caller decides from the measured numbers.

   Language-independent by construction: it aligns WHEN people speak with
   WHEN cues display — works for translated subtitles (JP audio + EN subs,
   EN audio + Filipino subs, ...). No text is compared, so no text is needed.

   Privacy: nothing leaves the worker; PCM is consumed and released. */
"use strict";
(function (global) {

  /* ---------- small utilities ---------- */
  const clamp01 = (x) => x < 0 ? 0 : x > 1 ? 1 : x;
  function percentile(sortedArr, p) {
    if (!sortedArr.length) return 0;
    const i = clamp01(p) * (sortedArr.length - 1);
    const lo = Math.floor(i), hi = Math.ceil(i);
    return sortedArr[lo] + (sortedArr[hi] - sortedArr[lo]) * (i - lo);
  }
  function medianFilter(arr, k) { // k = radius
    if (k <= 0) return arr;
    const out = new Float32Array(arr.length);
    const win = [];
    for (let i = 0; i < arr.length; i++) {
      win.length = 0;
      for (let j = i - k; j <= i + k; j++) if (j >= 0 && j < arr.length) win.push(arr[j]);
      win.sort((a, b) => a - b);
      out[i] = win[(win.length - 1) >> 1];
    }
    return out;
  }

  /* ---------- radix-2 FFT (iterative, in-place) ---------- */
  function fft(re, im) {
    const n = re.length;
    if (n <= 1 || (n & (n - 1))) throw new Error("fft size must be a power of two");
    for (let i = 1, j = 0; i < n; i++) {
      let bit = n >> 1;
      for (; j & bit; bit >>= 1) j ^= bit;
      if (!(j & bit)) j ^= bit;
      if (i < j) { const tr = re[i]; re[i] = re[j]; re[j] = tr; const ti = im[i]; im[i] = im[j]; im[j] = ti; }
    }
    for (let len = 2; len <= n; len <<= 1) {
      const ang = -2 * Math.PI / len;
      const wr = Math.cos(ang), wi = Math.sin(ang);
      for (let i = 0; i < n; i += len) {
        let cr = 1, ci = 0;
        for (let k = 0; k < (len >> 1); k++) {
          const ar = re[i + k], ai = im[i + k];
          const br = re[i + k + (len >> 1)] * cr - im[i + k + (len >> 1)] * ci;
          const bi = re[i + k + (len >> 1)] * ci + im[i + k + (len >> 1)] * cr;
          re[i + k] = ar + br; im[i + k] = ai + bi;
          re[i + k + (len >> 1)] = ar - br; im[i + k + (len >> 1)] = ai - bi;
          const ncr = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = ncr;
        }
      }
    }
  }
  function ifft(re, im) {
    const n = re.length;
    for (let i = 0; i < n; i++) im[i] = -im[i];
    fft(re, im);
    for (let i = 0; i < n; i++) { re[i] /= n; im[i] = -im[i] / n; }
  }

  /* ---------- analysis-friendly enhancement (analysis copy ONLY) ---------- */
  function biquad(pcm, sr, type, f, q) {
    const out = new Float32Array(pcm.length);
    const w = 2 * Math.PI * f / sr;
    const cw = Math.cos(w), sw = Math.sin(w), al = sw / (2 * (q || 0.707));
    let b0, b1, b2, a0, a1, a2;
    if (type === "hp") {
      b0 = (1 + cw) / 2; b1 = -(1 + cw); b2 = (1 + cw) / 2;
      a0 = 1 + al; a1 = -2 * cw; a2 = 1 - al;
    } else { // lp
      b0 = (1 - cw) / 2; b1 = 1 - cw; b2 = (1 - cw) / 2;
      a0 = 1 + al; a1 = -2 * cw; a2 = 1 - al;
    }
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    for (let i = 0; i < pcm.length; i++) {
      const x0 = pcm[i];
      const y0 = (b0 / a0) * x0 + (b1 / a0) * x1 + (b2 / a0) * x2 - (a1 / a0) * y1 - (a2 / a0) * y2;
      x2 = x1; x1 = x0; y2 = y1; y1 = y0;
      out[i] = y0;
    }
    return out;
  }
  /* min-statistics spectral subtraction (Hann 50% overlap-add).
     The signal is zero-padded by one frame on each side so EVERY real
     sample gets full window coverage - unpadded edges divide by a ~0
     window-sum and explode (found by unit test). */
  function spectralSubtract(pcmIn, sr) {
    const N = 256, hop = 128, pad = N;
    const len = pcmIn.length;
    const pcm = new Float32Array(len + 2 * pad);
    pcm.set(pcmIn, pad);
    const win = new Float32Array(N);
    for (let i = 0; i < N; i++) win[i] = 0.5 * (1 - Math.cos(2 * Math.PI * i / (N - 1)));
    const frames = Math.max(1, Math.floor((pcm.length - N) / hop) + 1);
    // pass 1: per-bin magnitude minima over 1s blocks -> noise magnitude est.
    const mags = [];
    const re = new Float32Array(N), im = new Float32Array(N);
    for (let f = 0; f < frames; f++) {
      const off = f * hop;
      for (let i = 0; i < N; i++) { re[i] = (off + i < pcm.length ? pcm[off + i] : 0) * win[i]; im[i] = 0; }
      fft(re, im);
      const m = new Float32Array(N / 2);
      for (let i = 0; i < N / 2; i++) m[i] = Math.hypot(re[i], im[i]);
      mags.push(m);
    }
    const bins = N / 2;
    const noise = new Float32Array(bins);
    const blockLen = Math.max(4, Math.round(sr / hop)); // ~1s
    for (let b = 0; b < bins; b++) {
      let mn = Infinity;
      for (let f = 0; f < frames; f++) {
        if (mags[f][b] < mn) mn = mags[f][b];
        if ((f + 1) % blockLen === 0) { /* keep global-ish min */ }
      }
      noise[b] = mn;
    }
    // pass 2: subtract (over-subtraction 1.2x, floor 10% of signal)
    const outPad = new Float32Array(pcm.length);
    const norm = new Float32Array(pcm.length);
    for (let f = 0; f < frames; f++) {
      const off = f * hop;
      for (let i = 0; i < N; i++) { re[i] = pcm[off + i] * win[i]; im[i] = 0; }
      fft(re, im);
      for (let i = 0; i < bins; i++) {
        const mag = Math.hypot(re[i], im[i]);
        const clean = Math.max(mag - 1.2 * noise[i], 0.1 * mag);
        const g = mag > 1e-9 ? clean / mag : 1;
        re[i] *= g; im[i] *= g;
        if (i > 0 && i < bins) { re[N - i] = re[i]; im[N - i] = -im[i]; }
      }
      ifft(re, im);
      for (let i = 0; i < N && off + i < pcm.length; i++) { outPad[off + i] += re[i]; norm[off + i] += win[i] * win[i]; }
    }
    const out = new Float32Array(len);
    for (let i = 0; i < len; i++) {
      const nrm = norm[i + pad];
      out[i] = nrm > 0.5 ? outPad[i + pad] / nrm : pcmIn[i];
    }
    return out;
  }
  function enhanceForSpeech(pcm, sr) {
    let x = pcm;
    try { x = biquad(x, sr, "hp", 90, 0.707); } catch (e) {}
    try { x = biquad(x, sr, "lp", Math.min(3800, sr / 2 - 200), 0.707); } catch (e) {}
    try { x = spectralSubtract(x, sr); } catch (e) {}
    return x;
  }

  /* ---------- VAD: speech-activity curve at 10ms resolution ---------- */
  function speechActivity(pcm, sr) {
    const N = 256, hop = Math.round(sr * 0.01); // 10ms
    const win = new Float32Array(N);
    for (let i = 0; i < N; i++) win[i] = 0.5 * (1 - Math.cos(2 * Math.PI * i / (N - 1)));
    const frames = Math.max(1, Math.floor((pcm.length - N) / hop) + 1);
    const re = new Float32Array(N), im = new Float32Array(N);
    const logE = new Float32Array(frames);
    const flat = new Float32Array(frames);
    const lowMid = new Float32Array(frames);
    const bins = N >> 1;
    const lowBin = Math.max(1, Math.round(250 * N / sr));       // pitch band top
    const midBin = Math.min(bins - 1, Math.round(3800 * N / sr)); // speech band top
    for (let f = 0; f < frames; f++) {
      const off = f * hop;
      let rms = 0;
      for (let i = 0; i < N; i++) { const s = (off + i < pcm.length ? pcm[off + i] : 0) * win[i]; rms += s * s; }
      logE[f] = 10 * Math.log10(rms / N + 1e-12);
      for (let i = 0; i < N; i++) { re[i] = (off + i < pcm.length ? pcm[off + i] : 0) * win[i]; im[i] = 0; }
      fft(re, im);
      let lowP = 0, midP = 0, sumLog = 0, sumP = 0;
      for (let i = 1; i < bins; i++) {
        const p = re[i] * re[i] + im[i] * im[i];
        if (i <= lowBin) lowP += p;
        if (i > lowBin && i <= midBin) midP += p;
        sumP += p; sumLog += Math.log(p + 1e-12);
      }
      const geo = Math.exp(sumLog / (bins - 1));
      flat[f] = sumP > 1e-12 ? geo / (sumP / (bins - 1)) : 1;
      lowMid[f] = midP > 1e-12 ? lowP / midP : 0;
    }
    // adaptive noise floor: the MINIMUM of (rolling 10th percentile of logE
    // over ±1s) and (global 15th percentile). Rolling-only fails when speech
    // runs longer than the rolling window (a 1.2s line raises its own floor
    // and vanishes); global-only fails on slowly-rising crowd noise. Both,
    // take the lower.
    const sortedAll = Array.prototype.slice.call(logE).sort((a, b) => a - b);
    const globalFloor = percentile(sortedAll, 0.15);
    const nf = new Float32Array(frames);
    const W = Math.max(4, Math.round(sr / hop));
    for (let f = 0; f < frames; f++) {
      const w = [];
      for (let j = f - W; j <= f + W; j++) if (j >= 0 && j < frames) w.push(logE[j]);
      w.sort((a, b) => a - b);
      nf[f] = Math.min(percentile(w, 0.1), globalFloor);
    }
    // per-frame speech likelihood: SNR margin * harmonicity * band sanity
    let act = new Float32Array(frames);
    for (let f = 0; f < frames; f++) {
      const snr = logE[f] - nf[f];                      // dB over local floor
      const v = clamp01((snr - 3.5) / 13);              // energy evidence
      const h = clamp01(1 - (flat[f] - 0.03) / 0.45);   // harmonicity (speech ~ tonal)
      const bass = lowMid[f];
      const bGate = bass > 8 ? 0.6 : 1;                 // rumble-heavy frame: damp
      act[f] = v * (0.25 + 0.75 * h) * bGate;
    }
    act = medianFilter(act, 2);                          // 50ms median smoothing
    // hangover 0.3s + drop blips shorter than 60ms
    const out = new Float32Array(frames);
    let run = 0;
    for (let f = 0; f < frames; f++) {
      if (act[f] > 0.25) { run = Math.max(run + 1, 1); out[f] = Math.max(act[f], 0.3); }
      else { if (run > 0 && run < 6) { for (let k = f - run; k < f; k++) out[k] = 0; } run = 0; out[f] = act[f] > 0.12 ? act[f] * 0.5 : 0; }
    }
    let speech = 0;
    for (let f = 0; f < frames; f++) speech += out[f] > 0.25 ? 1 : 0;
    // window SNR estimate: loud frames vs noise floor
    const sortedE = Array.prototype.slice.call(logE).sort((a, b) => a - b);
    const snrDb = percentile(sortedE, 0.9) - percentile(sortedE, 0.15);
    return { act: out, hopSec: hop / sr, speechRatio: speech / frames, snrDb };
  }

  /* ---------- subtitle-cue activity curve (original cue times) ----------
     Built over an EXTENDED range [t0-maxLag, t1+maxLag]: a subtitle track
     offset by more than the window length still lands inside the correlation
     support, so large CAM-grade offsets remain findable. */
  function cueActivity(cues, t0, dur, hopSec, maxLagSec) {
    const frames = Math.max(1, Math.round(dur / hopSec));
    const pad = Math.ceil((maxLagSec || 0) / hopSec) + Math.ceil(1 / hopSec);
    const total = frames + 2 * pad;
    const out = new Float32Array(total);
    const base = t0 - (maxLagSec || 0) - 1; // media time of frame 0
    const t1 = t0 + dur;
    for (let i = 0; i < cues.length; i++) {
      const c = cues[i];
      if (c.e <= base || c.s >= base + total * hopSec) continue;
      const a = Math.max(0, Math.round((c.s - base) / hopSec));
      const b = Math.min(total - 1, Math.round((c.e - base) / hopSec));
      for (let f = a; f <= b; f++) out[f] = 1;
    }
    return { curve: out, base };
  }
  function countCuesNearWindow(cues, t0, dur, maxLagSec) {
    const lo = t0 - maxLagSec - 1, hi = t0 + dur + maxLagSec + 1;
    let n = 0;
    for (let i = 0; i < cues.length; i++) if (cues[i].e > lo && cues[i].s < hi) n++;
    return n;
  }

  /* ---------- FFT cross-correlation alignment ---------- */
  /* returns z[m] = sum_n a[n] * s[n + m]  (circular, L2-normalized inputs) */
  function xcorrCircular(a, b, size) {
    const ar = new Float32Array(size), ai = new Float32Array(size);
    const br = new Float32Array(size), bi = new Float32Array(size);
    let ma = 0, mb = 0;
    for (let i = 0; i < a.length; i++) { ar[i] = a[i]; ma += a[i] * a[i]; }
    for (let i = 0; i < b.length; i++) { br[i] = b[i]; mb += b[i] * b[i]; }
    const na = Math.sqrt(ma) || 1, nb = Math.sqrt(mb) || 1;
    for (let i = 0; i < size; i++) { ar[i] /= na; br[i] /= nb; }
    fft(ar, ai); fft(br, bi);
    for (let i = 0; i < size; i++) {
      // conj(A) * B  (ifft applies the 1/size normalization itself)
      const r = ar[i] * br[i] + ai[i] * bi[i];
      const im = ar[i] * bi[i] - ai[i] * br[i];
      ar[i] = r; ai[i] = im;
    }
    ifft(ar, ai);
    return { z: ar, normA: na, normB: nb };
  }
  function zeroMean(x) {
    let m = 0;
    for (let i = 0; i < x.length; i++) m += x[i];
    m /= x.length || 1;
    const out = new Float32Array(x.length);
    for (let i = 0; i < x.length; i++) out[i] = x[i] - m;
    return out;
  }
  /* score(o) = sum_t audio[t] * sub[t - o];  with the sub curve based `pad`
     frames before the window: score(k) = z[pad - k]   (k = o/hop, frames)
     `centerK` bounds the search to +/- maxLag around it (local refinement). */
  function bestLag(audio, subs, hopSec, maxLagSec, pad, centerK) {
    const center = Math.round(centerK || 0);
    const span = Math.abs(center) + Math.ceil(maxLagSec / hopSec);
    const L = Math.max(audio.length, subs.length) + 2 * span + 4;
    const size = 1 << Math.ceil(Math.log2(L));
    const { z } = xcorrCircular(zeroMean(audio), zeroMean(subs), size);
    const maxLag = Math.round(maxLagSec / hopSec);
    const at = (k) => z[(((pad - k) % size) + size) % size];
    let bestK = 0, bestV = -Infinity;
    for (let k = center - maxLag; k <= center + maxLag; k++) {
      const v = at(k);
      if (v > bestV) { bestV = v; bestK = k; }
    }
    // prominence: robust z of the peak against the whole lag curve
    const vals = [];
    for (let k = center - maxLag; k <= center + maxLag; k++) vals.push(at(k));
    const sorted = vals.slice().sort((a, b) => a - b);
    const med = percentile(sorted, 0.5);
    let mad = 0;
    for (const v of vals) mad += Math.abs(v - med);
    mad /= vals.length || 1;
    const robustZ = mad > 1e-9 ? (bestV - med) / (1.4826 * mad) : (bestV > med ? 99 : 0);
    // second peak outside +-1.5s of the best (within the searched range)
    let second = -Infinity;
    const guard = Math.round(1.5 / hopSec);
    for (let k = center - maxLag; k <= center + maxLag; k++) {
      if (Math.abs(k - bestK) <= guard) continue;
      const v = at(k);
      if (v > second) second = v;
    }
    const ratio = second > -Infinity && second > 0 ? bestV / second : (bestV > 0 ? 4 : 0);
    return { lagFrames: bestK, peak: bestV, robustZ, ratio, med };
  }
  function parabolicRefine(audio, subs, hopSec, kFrames, pad) {
    const L = Math.max(audio.length, subs.length) + 2 * Math.abs(kFrames) + 8;
    const size = 1 << Math.ceil(Math.log2(L));
    const { z } = xcorrCircular(zeroMean(audio), zeroMean(subs), size);
    const at = (k) => z[(((pad - k) % size) + size) % size];
    const y0 = at(kFrames - 1), y1 = at(kFrames), y2 = at(kFrames + 1);
    const denom = y0 - 2 * y1 + y2;
    const delta = Math.abs(denom) > 1e-12 ? 0.5 * (y0 - y2) / denom : 0;
    return kFrames + Math.max(-1, Math.min(1, delta));
  }

  /* ---------- coverage: do the shifted cues actually contain speech? ----------
     Reports three measured signals: cueCoverage (fraction of shifted cues
     with >=40% speech inside), speechInCues (fraction of detected speech
     frames that land inside shifted cues - the strongest truth signal:
     ~0.99 at a true lock, ~0.5-0.7 at a false one), meanFrac (mean speech
     fraction inside shifted cue spans). */
  function coverageOf(act, hopSec, cues, t0, dur, offsetSec) {
    const t1 = t0 + dur;
    let inWin = 0, hit = 0, speechFrames = 0, inCue = 0, fracSum = 0;
    for (let f = 0; f < act.length; f++) {
      const t = t0 + f * hopSec;
      if (act[f] > 0.25) {
        speechFrames++;
        const ct = t - offsetSec; // cue-time of this speech moment
        for (let i = 0; i < cues.length; i++) if (ct >= cues[i].s && ct <= cues[i].e) { inCue++; break; }
      }
    }
    for (let i = 0; i < cues.length; i++) {
      const c = cues[i];
      // the cue SHIFTED BY THE MEASURED OFFSET is what must overlap the window
      if (c.e + offsetSec <= t0 + 0.2 || c.s + offsetSec >= t1 - 0.2) continue;
      inWin++;
      const a = Math.max(0, Math.round((c.s + offsetSec - t0) / hopSec));
      const b = Math.min(act.length - 1, Math.round((Math.min(c.e + offsetSec, t1) - t0) / hopSec));
      let sp = 0, tot = 0;
      for (let f = a; f <= b; f++) { tot++; if (act[f] > 0.25) sp++; }
      if (tot > 0) {
        const frac = sp / tot;
        fracSum += frac;
        if (frac >= 0.4) hit++;
      }
    }
    return {
      cueCoverage: inWin > 0 ? hit / inWin : 0,
      speechInCues: speechFrames > 0 ? inCue / speechFrames : 0,
      meanFrac: inWin > 0 ? fracSum / inWin : 0,
      cuesInWindow: inWin
    };
  }

  /* ---------- confidence from measured evidence ONLY ---------- */
  function confidenceOf(peak, robustZ, ratio, cov, speechRatio, frames) {
    const shortWindow = frames < 3000 ? 0.9 : 1; // < 30s: mild penalty
    // calibrated on real-speech fixtures: clean alignment measures peak ~0.24
    // (curve-family normalization), ratio ~1.26-1.39, coverage 1.0 - those
    // map to ~0.75; noisy CAM evidence lands ~0.45-0.65 (honest "estimated").
    const c =
      clamp01(peak * 3.1) * 0.32 +           // normalized correlation strength
      clamp01((ratio - 1.08) / 0.9) * 0.26 + // separation from the 2nd peak
      clamp01((robustZ - 2.0) / 10) * 0.06 + // statistical prominence
      cov.cueCoverage * 0.20 +               // cues really contain speech
      cov.speechInCues * 0.16;               // speech really lands in cues
    return clamp01(c * shortWindow * clamp01((speechRatio + 0.02) / 0.25));
  }

  /* Alignment curve families (the stronger evidence wins):
     - onset: RISING-EDGE trains blurred ~0.15s. Speech onsets land at cue
       starts; blur tolerates VAD fragmentation (intra-sentence pauses) and
       noisy edges. No plateau (the level-curve failure mode: cue pulses are
       wider than VAD speech pulses, sliding a narrow pulse inside a wide one
       biases the peak by up to half the width difference).
     - level: raw activity levels - robust when VAD edges are mushy (severe
       noise), kept as the second opinion. */
  function onsetTrain(x) {
    const o = new Float32Array(x.length);
    for (let i = 1; i < x.length; i++) { const d = x[i] - x[i - 1]; if (d > 0) o[i] = d; }
    return o;
  }
  function gaussianBlur(x, sigmaFrames) {
    const r = Math.max(1, Math.ceil(sigmaFrames * 2.5));
    const k = new Float32Array(2 * r + 1);
    let s = 0;
    for (let i = -r; i <= r; i++) { k[i + r] = Math.exp(-0.5 * (i / sigmaFrames) * (i / sigmaFrames)); s += k[i + r]; }
    for (let i = 0; i < k.length; i++) k[i] /= s;
    const out = new Float32Array(x.length + 2 * r);
    for (let i = 0; i < x.length; i++) {
      if (x[i] === 0) continue;
      const v = x[i];
      for (let j = 0; j < k.length; j++) out[i + j] += v * k[j];
    }
    return out.subarray(r, r + x.length);
  }

  /* ---------- main entry ---------- */
  /* pcm: Float32Array mono at sr; t0: media time of pcm[0]; cues: [{s,e}] original times
     opts: {maxLagSec, variant}  returns house-convention offset (corrected = cue + offset) */
  function analyzeWindow(pcm, sr, t0, cues, opts) {
    opts = opts || {};
    const maxLagSec = Math.min(opts.maxLagSec || 35, 120);
    const dur = pcm.length / sr;
    const variants = [];
    const tryVariant = (label, x) => {
      const vad = speechActivity(x, sr);
      if (vad.speechRatio <= 0.005) { variants.push({ label, refused: "no-speech", vad }); return; }
      const sub = cueActivity(cues, t0, dur, vad.hopSec, maxLagSec);
      const pad = Math.round((t0 - sub.base) / vad.hopSec);
      const nCues = countCuesNearWindow(cues, t0, dur, maxLagSec);
      if (nCues < (opts.minCues || 5)) { variants.push({ label, refused: "too-few-cues", nCues, vad }); return; }
      // PRIMARY estimator: the onset family (blurred rising-edge trains).
      // Measured on real-speech fixtures it lands within ~0.12s at every
      // offset. The level family carries a systematic ~-0.6s plateau bias
      // (cue pulses are wider than VAD speech pulses), so when the two
      // FAMILIES AGREE the onset answer stands (level just raises confidence).
      // When they DISAGREE, coverage evidence decides: if speech actually
      // lands in cues at the level lock (and not at the onset lock), the
      // level lock is the coarse anchor and a BOUNDED onset search (+-1.5s)
      // sharpens it - the reliable noisy-audio path (measured on the CAM
      // fixture: level locks the true region, onset's global peak strays).
      const onA = gaussianBlur(onsetTrain(vad.act), 15);
      const onS = gaussianBlur(onsetTrain(sub.curve), 15);
      const al = bestLag(onA, onS, vad.hopSec, maxLagSec, pad);
      const lagF = parabolicRefine(onA, onS, vad.hopSec, al.lagFrames, pad);
      let offsetSec = lagF * vad.hopSec; // house convention (validated by suite)
      let fam = "onset", peak = al.peak, robustZ = al.robustZ, ratio = al.ratio;
      const lv = bestLag(vad.act, sub.curve, vad.hopSec, maxLagSec, pad);
      const lvLagF = parabolicRefine(vad.act, sub.curve, vad.hopSec, lv.lagFrames, pad);
      const lvOff = lvLagF * vad.hopSec;
      const lvAgree = Math.abs(lvOff - offsetSec) <= 1.0;
      let cov = coverageOf(vad.act, vad.hopSec, cues, t0, dur, offsetSec);
      if (!lvAgree) {
        // families disagree (noisy audio: onset's global peak strays): the
        // LEVEL lock wins ONLY on overwhelming coverage evidence - >=80% of
        // detected speech must land inside cues at the level lock (measured
        // 0.99 at true CAM locks vs 0.50-0.74 at false ones), clearly better
        // than at the onset lock, then a bounded onset search sharpens it.
        const covOn = cov, covLv = coverageOf(vad.act, vad.hopSec, cues, t0, dur, lvOff);
        if (covLv.speechInCues >= 0.80 && covLv.speechInCues >= covOn.speechInCues + 0.08
            && covLv.cueCoverage >= 0.4 && covLv.meanFrac >= 0.45) {
          const loc = bestLag(onA, onS, vad.hopSec, 1.5, pad, lv.lagFrames);
          const locOff = parabolicRefine(onA, onS, vad.hopSec, loc.lagFrames, pad) * vad.hopSec;
          if (Math.abs(locOff - lvOff) <= 1.5 && loc.peak >= 0.45 * al.peak) {
            offsetSec = locOff; fam = "level+onset-refine"; peak = Math.max(lv.peak, loc.peak);
          } else {
            offsetSec = lvOff; fam = "level"; peak = lv.peak;
          }
          ratio = lv.ratio; robustZ = lv.robustZ;
          cov = coverageOf(vad.act, vad.hopSec, cues, t0, dur, offsetSec);
        }
      }
      let conf = confidenceOf(peak, robustZ, ratio, cov, vad.speechRatio, vad.act.length);
      if (fam === "onset" && lvAgree && lv.ratio >= 1.02) conf = Math.min(1, conf + 0.06); // two independent families agree
      variants.push({
        label, offsetSec, peak, robustZ, ratio,
        conf, cov, vad, nCues, hopSec: vad.hopSec, frames: vad.act.length, fam,
        fams: [{ fam: "onset", offset: lagF * vad.hopSec, peak: al.peak, ratio: al.ratio },
               { fam: "level", offset: lvOff, peak: lv.peak, ratio: lv.ratio, agree: lvAgree }]
      });
    };
    tryVariant("raw", pcm);
    let enhancedTried = false;
    if (opts.variant !== "raw") {
      enhancedTried = true;
      tryVariant("enhanced", enhanceForSpeech(pcm, sr));
    }
    // stronger evidence wins; tie -> raw (less processing, fewer artifacts)
    const scored = variants.filter((v) => !v.refused);
    if (!scored.length) {
      const why = variants.some((v) => v.refused === "no-speech") ? "no-speech" : "too-few-cues";
      return { ok: false, why, t0, dur, variants: variants.map((v) => ({ label: v.label, refused: v.refused })) };
    }
    scored.sort((a, b) => (b.conf - a.conf) || (b.peak - a.peak));
    const best = scored[0];
    const gates = [];
    if (best.peak < 0.10) gates.push("weak-correlation");
    // acceptance: either the lag curve itself is distinct (clean audio), or
    // the coverage evidence is overwhelming (noisy audio: nearly all detected
    // speech lands inside cues AND most cues genuinely contain speech)
    const curveDistinct = best.ratio >= 1.15 || best.robustZ >= 3;
    const coverageOverwhelming = best.cov.speechInCues >= 0.85 && best.cov.cueCoverage >= 0.6;
    if (!curveDistinct && !coverageOverwhelming) gates.push("ambiguous-lag");
    if (best.cov.cueCoverage < 0.34) gates.push("cues-without-speech");
    if (best.cov.speechInCues < 0.30) gates.push("speech-outside-cues");
    if (best.nCues < (opts.minCues || 5)) gates.push("too-few-cues");
    return {
      ok: gates.length === 0,
      why: gates.length ? gates.join("+") : "",
      offset: best.offsetSec,
      confidence: best.conf,
      peak: best.peak, robustZ: best.robustZ, ratio: best.ratio,
      coverage: best.cov.cueCoverage, speechInCues: best.cov.speechInCues,
      speechRatio: best.vad.speechRatio, snrDb: best.vad.snrDb,
      nCues: best.nCues, variant: best.label, enhancedTried, fam: best.fam,
      t0, dur, frames: best.frames, hopSec: best.hopSec,
      fams: best.fams,
      allVariants: scored.map((v) => ({ label: v.label, conf: v.conf, offset: v.offsetSec, peak: v.peak }))
    };
  }

  const Engine = { fft, ifft, biquad, spectralSubtract, enhanceForSpeech, speechActivity, cueActivity, xcorrCircular, bestLag, parabolicRefine, coverageOf, confidenceOf, analyzeWindow };

  /* Node (test/bench) + browser global + worker message pump */
  if (typeof module !== "undefined" && module.exports) module.exports = Engine;
  global.SubSyncEngine = Engine;
  try {
    if (typeof WorkerGlobalScope !== "undefined" && global instanceof WorkerGlobalScope) {
      global.onmessage = (e) => {
        const d = e.data || {};
        if (d.type !== "analyze") return;
        let out;
        try {
          const pcm = d.pcm instanceof Float32Array ? d.pcm : new Float32Array(d.pcm || []);
          out = analyzeWindow(pcm, d.sr || 8000, d.t0 || 0, d.cues || [], d.opts || {});
          out.id = d.id;
        } catch (err) { out = { id: d.id, ok: false, why: "engine-error: " + (err && err.message) }; }
        try { global.postMessage(out); } catch (e2) {}
      };
    }
  } catch (e) {}
})(typeof self !== "undefined" ? self : (typeof globalThis !== "undefined" ? globalThis : this));
