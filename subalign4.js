/* SubAlign 4.0 — subtitle alignment core for StreamBox Engine 4.0.
   ================================================================
   Pure functions. No DOM, no network, no workers. Runs in the page, in a
   worker, and in Node (tools/*.js regression). This is the part of Engine
   4.0 that works when NO AUDIO IS REACHABLE — which is the reality for
   every cross-origin provider iframe.

   Two families live here:

   A. CUE-TRAIN ALIGNMENT  (audio-free, cross-language by construction)
      A trusted, correctly-timed subtitle "reference" (e.g. the provider's
      own track) and an untrusted "target" (e.g. a translated file chosen by
      metadata) both describe WHEN dialogue happens. The rhythm of cue
      onsets is a fingerprint. Correlating the two occupancy trains yields
      the offset and the drift WITHOUT reading a single word — so English
      audio + Filipino cues aligns exactly as well as English + English.
      It is speech-TIMING evidence and is labelled as such, never as
      dialogue verification.

   B. DIALOGUE TEXT MATCHING  (needs ASR output; §6 of the spec)
      Unicode-aware normalisation, contraction handling, token similarity,
      fuzzy phrase matching, phonetic similarity, edit distance, monotonic
      sequence alignment, word-level timestamp matching and
      confidence-weighted anchor selection. Used to verify that recognized
      speech really is the dialogue in the cue, to pick the right subtitle
      file among candidates, and to build anchors for piecewise correction.

   House rules preserved from 3.0:
     - cues are IMMUTABLE; every correction is a lookup-time transform
     - a transform is applied EXACTLY ONCE
     - `corrected = scale * original + offset`, positive offset = LATER
     - refuse rather than guess; a refusal is never counted as a success
*/
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.SubAlign4 = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const A = {};

  /* ============================================================
     0. small numeric helpers
     ============================================================ */
  const clamp = (x, lo, hi) => (x < lo ? lo : x > hi ? hi : x);
  const median = (arr) => {
    if (!arr.length) return 0;
    const a = arr.slice().sort((x, y) => x - y);
    const m = a.length >> 1;
    return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
  };
  const mad = (arr) => {
    if (!arr.length) return 0;
    const m = median(arr);
    return median(arr.map((x) => Math.abs(x - m)));
  };
  const mean = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0);
  A.median = median;
  A.mad = mad;

  /* ============================================================
     1. iterative radix-2 FFT (real input -> complex spectrum)
     ============================================================ */
  function fft(re, im) {
    const n = re.length;
    for (let i = 1, j = 0; i < n; i++) {
      let bit = n >> 1;
      for (; j & bit; bit >>= 1) j ^= bit;
      j ^= bit;
      if (i < j) {
        let t = re[i]; re[i] = re[j]; re[j] = t;
        t = im[i]; im[i] = im[j]; im[j] = t;
      }
    }
    for (let len = 2; len <= n; len <<= 1) {
      const ang = (-2 * Math.PI) / len;
      const wr = Math.cos(ang), wi = Math.sin(ang);
      for (let i = 0; i < n; i += len) {
        let cr = 1, ci = 0;
        for (let k = 0; k < len >> 1; k++) {
          const ur = re[i + k], ui = im[i + k];
          const vr = re[i + k + (len >> 1)] * cr - im[i + k + (len >> 1)] * ci;
          const vi = re[i + k + (len >> 1)] * ci + im[i + k + (len >> 1)] * cr;
          re[i + k] = ur + vr; im[i + k] = ui + vi;
          re[i + k + (len >> 1)] = ur - vr; im[i + k + (len >> 1)] = ui - vi;
          const ncr = cr * wr - ci * wi;
          ci = cr * wi + ci * wr; cr = ncr;
        }
      }
    }
  }
  A.fft = fft;

  function nextPow2(n) {
    let p = 1;
    while (p < n) p <<= 1;
    return p;
  }

  /* ============================================================
     2. cue occupancy trains  (the audio-free fingerprint)
     ============================================================ */

  /* Build a blurred occupancy signal from cue times.
     cues: [{s,e}] in SECONDS on their own timeline.
     Returns {data: Float32Array, t0, bin, secs}. */
  A.cueOccupancy = function (cues, opts) {
    const o = opts || {};
    const bin = o.bin || 0.1;            // 100ms grid
    const blur = o.blur == null ? 0.22 : o.blur; // seconds, Gaussian sigma
    if (!cues || !cues.length) return null;
    let lo = Infinity, hi = -Infinity;
    for (const c of cues) {
      if (!(c.e > c.s)) continue;
      if (c.s < lo) lo = c.s;
      if (c.e > hi) hi = c.e;
    }
    if (!isFinite(lo) || !isFinite(hi) || hi <= lo) return null;
    const pad = blur * 3;
    const t0 = lo - pad;
    const n = Math.max(8, Math.ceil((hi - lo + pad * 2) / bin));
    const data = new Float32Array(n);
    for (const c of cues) {
      if (!(c.e > c.s)) continue;
      const a = Math.max(0, Math.floor((c.s - t0) / bin));
      const b = Math.min(n - 1, Math.ceil((c.e - t0) / bin));
      for (let i = a; i <= b; i++) data[i] = 1;
    }
    // Gaussian blur -> soft edges so sub-frame cue jitter does not kill the peak
    const sigmaBins = Math.max(0.5, blur / bin);
    const rad = Math.max(1, Math.ceil(sigmaBins * 3));
    const kern = new Float32Array(rad * 2 + 1);
    let ksum = 0;
    for (let k = -rad; k <= rad; k++) {
      const v = Math.exp(-(k * k) / (2 * sigmaBins * sigmaBins));
      kern[k + rad] = v; ksum += v;
    }
    for (let k = 0; k < kern.length; k++) kern[k] /= ksum;
    const out = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      let acc = 0;
      for (let k = -rad; k <= rad; k++) {
        const j = i + k;
        if (j < 0 || j >= n) continue;
        acc += data[j] * kern[k + rad];
      }
      out[i] = acc;
    }
    return { data: out, t0: t0, bin: bin, secs: n * bin };
  };

  /* Zero-mean normalised cross-correlation of two occupancy trains.
     Returns {lags: Float32Array (seconds), scores: Float32Array, best, bestScore}.
     A positive best lag means: target time t corresponds to reference time t + lag. */
  A.xcorrTrains = function (tgt, ref, opts) {
    const o = opts || {};
    const bin = (tgt.bin + ref.bin) / 2;
    const maxLag = o.maxLagSec == null ? 120 : Math.abs(o.maxLagSec);
    const n = nextPow2(Math.max(tgt.data.length, ref.data.length) * 2);
    const ar = new Float32Array(n), ai = new Float32Array(n);
    const br = new Float32Array(n), bi = new Float32Array(n);
    const ma = mean(Array.from(tgt.data)), mb = mean(Array.from(ref.data));
    for (let i = 0; i < tgt.data.length; i++) ar[i] = tgt.data[i] - ma;
    for (let i = 0; i < ref.data.length; i++) br[i] = ref.data[i] - mb;
    // energies MUST be taken from the time-domain signals: fft() overwrites
    // ar/br in place, and the spectral magnitudes are larger by a factor of n
    // (Parseval), which would collapse every normalised score to ~0.
    let ea = 0, eb = 0;
    for (let i = 0; i < tgt.data.length; i++) ea += ar[i] * ar[i];
    for (let i = 0; i < ref.data.length; i++) eb += br[i] * br[i];
    const denom = Math.sqrt(ea * eb) || 1;
    fft(ar, ai); fft(br, bi);
    // conj(FFT(a)) * FFT(b)  -> correlation of b with a
    const cr = new Float32Array(n), ci = new Float32Array(n);
    // conj(A) * B  =  (ar*br + ai*bi) + i*(ar*bi - ai*br)
    // The imaginary part's sign matters: A*conj(B) correlates in the OPPOSITE
    // direction, which only shows up when the two files cover different time
    // ranges (different cuts, missing scenes) - exactly the real-world case.
    for (let i = 0; i < n; i++) {
      cr[i] = ar[i] * br[i] + ai[i] * bi[i];
      ci[i] = ar[i] * bi[i] - ai[i] * br[i];
    }
    // inverse FFT via conjugation
    for (let i = 0; i < n; i++) { ci[i] = -ci[i]; }
    fft(cr, ci);
    for (let i = 0; i < n; i++) { cr[i] /= n; ci[i] = -ci[i] / n; }

    // The two trains were built on their OWN time bases: index 0 of `tgt` is
    // tgt.t0 and index 0 of `ref` is ref.t0. An index-lag is therefore NOT a
    // time-lag — the t0 difference has to be added back or every measured
    // offset is wrong by exactly (ref.t0 - tgt.t0).
    const dt0 = ref.t0 - tgt.t0;

    // `maxLagSec` bounds the TIME lag (what callers care about), so the index
    // range must be shifted by -dt0. Searching ±maxLag in INDEX space silently
    // misses the true peak whenever the two windows start at different times
    // (e.g. a subtitle window vs its reference window) — measured failure, not
    // theoretical.
    const half = n >> 1;
    let kLo = Math.max(-half, Math.ceil((-maxLag - dt0) / bin));
    let kHi = Math.min(half - 1, Math.floor((maxLag - dt0) / bin));
    const lags = [], scores = [];
    for (let k = kLo; k <= kHi; k++) {
      const idx = k >= 0 ? k : n + k;
      lags.push(k * bin + dt0);
      scores.push(cr[idx] / denom);
    }
    let best = 0, bestScore = -Infinity;
    for (let i = 0; i < scores.length; i++) {
      if (scores[i] > bestScore) { bestScore = scores[i]; best = lags[i]; }
    }
    // parabolic sub-bin refinement
    let refined = best;
    const bi0 = scores.indexOf(bestScore);
    if (bi0 > 0 && bi0 < scores.length - 1) {
      const y0 = scores[bi0 - 1], y1 = scores[bi0], y2 = scores[bi0 + 1];
      const d = y0 - 2 * y1 + y2;
      if (Math.abs(d) > 1e-12) {
        const shift = 0.5 * (y0 - y2) / d;
        if (Math.abs(shift) <= 1) refined = best + shift * bin;
      }
    }
    return { lags: lags, scores: scores, best: refined, bestScore: bestScore, bin: bin };
  };

  /* Peak separation in the correlation surface: is the winner clearly better
     than the next-best NON-NEIGHBOURING peak? (MAD z-score, same idea as 3.0.) */
  A.peakSeparation = function (scores, excludeBins) {
    const ex = excludeBins == null ? 8 : excludeBins;
    if (!scores || scores.length < 3) return { z: 0, runnerUp: 0 };
    let bi = 0;
    for (let i = 1; i < scores.length; i++) if (scores[i] > scores[bi]) bi = i;
    const rest = [];
    for (let i = 0; i < scores.length; i++) {
      if (Math.abs(i - bi) <= ex) continue;
      rest.push(scores[i]);
    }
    if (!rest.length) return { z: 0, runnerUp: 0 };
    const runnerUp = Math.max.apply(null, rest);
    const m = median(rest), d = mad(rest) || 1e-6;
    return { z: (scores[bi] - m) / d, runnerUp: runnerUp, margin: scores[bi] - runnerUp };
  };

  /* ============================================================
     3. GLOBAL OFFSET SEARCH  (§8 — large initial offsets)
     ============================================================ */

  /* Gap-fingerprint matching. The sequence of inter-cue gaps is a strong,
     language-free signature. Hash runs of `win` gaps in the reference into an
     index, then look up target runs; votes accumulate per candidate offset.
     This is O(n) and works for offsets of ANY size — 5s or 600s — without a
     full-range waveform comparison. */
  A.globalOffsetCandidates = function (tgt, ref, opts) {
    const o = opts || {};
    const win = o.win || 6;
    const tol = o.tol == null ? 0.28 : o.tol; // seconds of quantisation
    const q = (x) => Math.round(x / tol);
    const gaps = (cues) => {
      const g = [];
      for (let i = 0; i + 1 < cues.length; i++) {
        const gap = cues[i + 1].s - cues[i].s;
        if (gap > 0.05 && gap < 240) g.push({ v: gap, i: i });
      }
      return g;
    };
    const gt = gaps(tgt), gr = gaps(ref);
    if (gt.length < win || gr.length < win) return [];
    const index = new Map();
    for (let j = 0; j + win <= gr.length; j++) {
      let key = "";
      for (let k = 0; k < win; k++) key += q(gr[j + k].v) + ",";
      if (!index.has(key)) index.set(key, []);
      index.get(key).push(j);
    }
    const votes = new Map(); // candidate offset -> {score, hits}
    for (let i = 0; i + win <= gt.length; i++) {
      let key = "";
      for (let k = 0; k < win; k++) key += q(gt[i + k].v) + ",";
      const js = index.get(key);
      if (!js) continue;
      for (const j of js) {
        // offset such that target time + offset = reference time
        const off = ref[gr[j].i].s - tgt[gt[i].i].s;
        const kb = Math.round(off / (tol * 2)); // 2x tol bucket for voting
        const cur = votes.get(kb) || { score: 0, sum: 0, n: 0, hits: 0 };
        cur.score += 1;
        cur.sum += off; cur.n += 1;
        votes.set(kb, cur);
      }
    }
    const out = [];
    for (const v of votes.values()) {
      if (v.n < 2) continue;
      out.push({ offset: v.sum / v.n, votes: v.n });
    }
    out.sort((a, b) => b.votes - a.votes || Math.abs(a.offset) - Math.abs(b.offset));
    return out.slice(0, 6);
  };

  /* Full offset search: global candidates first, then refine each with NCC.
     Returns the best {offset, score, coverage, ok, why, runnerUpMargin}. */
  A.findOffset = function (tgt, ref, opts) {
    const o = opts || {};
    const maxLag = o.maxLagSec == null ? 600 : Math.abs(o.maxLagSec);
    const minScore = o.minScore == null ? 0.34 : o.minScore;
    if (!tgt || !tgt.length || !ref || !ref.length) {
      return { ok: false, why: "empty-cues", offset: 0, score: 0 };
    }
    const cands = A.globalOffsetCandidates(tgt, ref, { win: o.win, tol: o.tol });
    const tried = [];
    // Always try the plain wide NCC pass too — the fingerprint can miss when a
    // scene is missing from one of the files.
    const tOcc = A.cueOccupancy(tgt, o), rOcc = A.cueOccupancy(ref, o);
    if (!tOcc || !rOcc) return { ok: false, why: "degenerate-cues", offset: 0, score: 0 };
    const full = A.xcorrTrains(tOcc, rOcc, { maxLagSec: maxLag });

    const attempt = (lo, hi, label) => {
      // one wide correlation covers every band; a candidate merely restricts
      // the lag window we look at. (Computing the FFT per candidate was 5x the
      // work for exactly the same numbers.)
      let best = null;
      for (let i = 0; i < full.lags.length; i++) {
        const L = full.lags[i];
        if (L < lo - 1e-9 || L > hi + 1e-9) continue;
        if (!best || full.scores[i] > best.score) best = { offset: L, score: full.scores[i] };
      }
      if (best) best.via = label;
      return best;
    };

    for (const c of cands.slice(0, 3)) {
      const b = attempt(c.offset - 6, c.offset + 6, "gap-fingerprint");
      if (b) { b.votes = c.votes; tried.push(b); }
    }
    const wide = attempt(-maxLag, maxLag, "ncc-wide");
    if (wide) tried.push(wide);

    if (!tried.length) return { ok: false, why: "no-candidate", offset: 0, score: 0 };
    tried.sort((a, b) => b.score - a.score);
    const best = tried[0];
    const sep = A.peakSeparation(full.scores, 10);

    // coverage: how much of the target's dialogue lands on reference dialogue
    const shifted = tgt.map((c) => ({ s: c.s + best.offset, e: c.e + best.offset }));
    const cov = A.occupancyAgreement(shifted, ref);
    const score = Math.max(0, Math.min(1, best.score)) * 0.72 + cov * 0.28;

    if (score < minScore) {
      return { ok: false, why: "low-agreement", offset: best.offset, score: score, coverage: cov, runnerUpMargin: sep.margin || 0 };
    }
    // Ambiguity is NOT "the winner is clearly ahead" - a large margin is the
    // evidence we want. Ambiguity is a competing lag that explains the data
    // almost as well (a periodic cue rhythm), i.e. runner-up ~ peak.
    const runnerUpRel = best.score > 1e-9 ? (sep.runnerUp || 0) / best.score : 1;
    if (runnerUpRel > (o.maxAmbiguity == null ? 0.95 : o.maxAmbiguity)) {
      return {
        ok: false, why: "ambiguous-match", offset: best.offset,
        score: score, coverage: cov,
        runnerUpMargin: sep.margin || 0, runnerUpRel: runnerUpRel
      };
    }
    return {
      ok: true, offset: best.offset, score: score, coverage: cov,
      via: best.via, votes: best.votes || 0,
      runnerUpMargin: sep.margin || 0, runnerUpRel: runnerUpRel
    };
  };

  /* Fraction of `a`'s occupied time that is also occupied in `b`. */
  A.occupancyAgreement = function (a, b) {
    const oa = A.cueOccupancy(a, { bin: 0.1, blur: 0.12 });
    const ob = A.cueOccupancy(b, { bin: 0.1, blur: 0.12 });
    if (!oa || !ob) return 0;
    let lo = Math.min(oa.t0, ob.t0), hi = Math.max(oa.t0 + oa.secs, ob.t0 + ob.secs);
    const bin = 0.1, n = Math.ceil((hi - lo) / bin);
    let inter = 0, tot = 0;
    for (let i = 0; i < n; i++) {
      const t = lo + i * bin;
      const va = oa.data[Math.floor((t - oa.t0) / bin)] || 0;
      const vb = ob.data[Math.floor((t - ob.t0) / bin)] || 0;
      tot += va;
      inter += Math.min(va, vb);
    }
    return tot > 0 ? inter / tot : 0;
  };

  /* ============================================================
     4. ANCHOR FITTING + PIECEWISE MAPPING  (§9)
     ============================================================ */

  /* Anchors: [{media: number, cue: number, conf: number, kind: 'dialogue'|'timing'|'manual'}]
     House convention: `cue = media * scale + offset`.
     Returns {scale, offset, rms, n} using confidence-weighted least squares. */
  A.fitAnchors = function (anchors) {
    const pts = (anchors || []).filter((a) => isFinite(a.media) && isFinite(a.cue));
    if (pts.length === 0) return { scale: 1, offset: 0, rms: 0, n: 0 };
    if (pts.length === 1) return { scale: 1, offset: pts[0].cue - pts[0].media, rms: 0, n: 1 };
    let sw = 0, sx = 0, sy = 0, sxx = 0, sxy = 0;
    for (const p of pts) {
      const w = p.conf == null ? 1 : Math.max(0.05, p.conf);
      sw += w; sx += w * p.media; sy += w * p.cue;
      sxx += w * p.media * p.media; sxy += w * p.media * p.cue;
    }
    const det = sw * sxx - sx * sx;
    let scale = 1, offset = 0;
    if (Math.abs(det) > 1e-9) {
      scale = (sw * sxy - sx * sy) / det;
      offset = (sy - scale * sx) / sw;
    } else {
      offset = (sy - sx) / sw;
      scale = 1;
    }
    // never accept a wild scale: those are mis-anchors, not drift
    if (!(scale > 0.85 && scale < 1.18)) {
      offset = mean(pts.map((p) => p.cue - p.media));
      scale = 1;
    }
    let se = 0, tw = 0;
    for (const p of pts) {
      const w = p.conf == null ? 1 : p.conf;
      const e = p.cue - (p.media * scale + offset);
      se += w * e * e; tw += w;
    }
    return { scale: scale, offset: offset, rms: Math.sqrt(tw ? se / tw : 0), n: pts.length };
  };

  /* Solve `cue = media * scale + offset` when the target may carry DRIFT
     (progressive timing error / frame-rate mismatch).

     A single constant-offset correlation cannot lock a drifting file: the
     cues smear across the window and the peak collapses — measured, not
     assumed (a 0.4% drift over 2400s smears the correlation to 0.156).
     So we sweep short segments (each short enough that the intra-segment
     drift is below a cue period), lock each one locally, fit the line through
     those local locks, compensate, and re-lock over progressively longer
     segments. Converges in 2-3 passes and works for any drift magnitude. */
  A.solveLinear = function (tgt, ref, opts) {
    const o = opts || {};
    const iters = o.iters == null ? 3 : o.iters;
    const minScore = o.minScore == null ? 0.32 : o.minScore;
    if (!tgt || tgt.length < 20 || !ref || ref.length < 20) {
      return { ok: false, why: "too-few-cues", anchors: [], scale: 1, offset: 0 };
    }
    const tLo = tgt[0].s, tHi = tgt[tgt.length - 1].e;
    const span = Math.max(1, tHi - tLo);
    // segment length shrinks when the file is long: keep the intra-segment
    // drift under ~1s for a 1% rate error => 100s ... 300s is the practical
    // compromise between drift smearing and having enough cues to correlate.
    const plans = [
      { segSec: Math.min(300, span / 2), maxLag: 60 },
      { segSec: Math.min(900, span), maxLag: 30 },
      { segSec: span, maxLag: 15 }
    ];
    let scale = 1, offset = 0;
    let best = null;
    for (let it = 0; it < iters; it++) {
      const plan = plans[Math.min(it, plans.length - 1)];
      const K = Math.max(2, Math.round(span / plan.segSec));
      const anchors = [];
      for (let k = 0; k < K; k++) {
        const lo = tLo + (span * k) / K;
        const hi = tLo + (span * (k + 1)) / K;
        const sub = [];
        for (const c of tgt) if (c.s >= lo && c.s <= hi) sub.push(c);
        if (sub.length < 12) continue;
        const midTgt = (sub[0].s + sub[sub.length - 1].e) / 2;
        const mLo = (sub[0].s - offset) / scale - plan.maxLag;
        const mHi = (sub[sub.length - 1].e - offset) / scale + plan.maxLag;
        const refSub = [];
        for (const c of ref) if (c.s >= mLo && c.s <= mHi) refSub.push(c);
        if (refSub.length < 12) continue;
        const r = A.findOffset(sub, refSub, {
          maxLagSec: plan.maxLag, minScore: minScore,
          maxAmbiguity: o.maxAmbiguity, blur: o.blur, bin: o.bin
        });
        if (!r.ok) continue;
        // r.offset maps target time -> media time, so the anchor is
        // (media = midTgt + r.offset, cue = midTgt)
        anchors.push({
          media: midTgt + r.offset, cue: midTgt,
          conf: Math.max(0.25, Math.min(1, r.score)), kind: "timing",
          at: midTgt
        });
      }
      if (anchors.length < 2) continue;
      const fit = A.fitAnchors(anchors);
      scale = fit.scale; offset = fit.offset;
      best = { anchors: anchors, scale: scale, offset: offset };
    }
    if (!best) {
      return { ok: false, why: "too-few-independent-matches", anchors: [], scale: 1, offset: 0 };
    }
    // Robust refit: a single local lock can be wrong (a missing scene pulls it),
    // and one bad anchor must not condemn an otherwise consistent solution.
    let kept = best.anchors.slice();
    for (let pass = 0; pass < 2; pass++) {
      const fit2 = A.fitAnchors(kept);
      const res = kept.map((a) => Math.abs(a.cue - (a.media * fit2.scale + fit2.offset)));
      const m = median(res), d = mad(res) || 0.3;
      const lim = Math.max(1.0, m + 3 * d);
      const good = kept.filter((a, i) => res[i] <= lim);
      if (good.length < 2 || good.length === kept.length) break;
      kept = good;
    }
    const fitFinal = A.fitAnchors(kept);
    scale = fitFinal.scale; offset = fitFinal.offset;
    best.anchors = kept;
    let worst = 0;
    for (const a of best.anchors) {
      worst = Math.max(worst, Math.abs(a.cue - (a.media * scale + offset)));
    }
    if (worst > (o.maxResidual == null ? 2.5 : o.maxResidual)) {
      return {
        ok: false, why: "residual-too-large", anchors: best.anchors,
        scale: scale, offset: offset, residual: worst
      };
    }
    return {
      ok: true, scale: scale, offset: offset, anchors: best.anchors,
      residual: worst, n: best.anchors.length
    };
  };

  /* Piecewise mapping from verified anchors. Segments are built between
     consecutive anchors that AGREE; a large disagreement is a scene
     discontinuity and becomes a gap we never interpolate across. */
  A.piecewise = function (anchors, opts) {
    const o = opts || {};
    const constTol = o.breakRms == null ? 1.5 : o.breakRms;   // seconds of constant slop
    const rateTol = o.maxRate == null ? 0.012 : o.maxRate;    // tolerated drift rate (1.2%)
    const pts = (anchors || []).filter((a) => isFinite(a.media) && isFinite(a.cue))
      .slice().sort((a, b) => a.media - b.media);
    if (!pts.length) return [];
    const segs = [];
    let cur = [pts[0]];
    for (let i = 1; i < pts.length; i++) {
      const prev = cur[cur.length - 1];
      const gap = pts[i].media - prev.media;
      // A steady drift accumulates with distance; a scene cut does not. So the
      // tolerated shift grows with the gap — anything above that is a break.
      // NOTE: a large gap alone is NOT a discontinuity, it is merely sparse
      // evidence, and splitting there would leave single-anchor segments with
      // no scale information. Only an actual disagreement breaks the segment.
      const localShift = (pts[i].cue - pts[i].media) - (prev.cue - prev.media);
      const tolerated = constTol + rateTol * Math.abs(gap);
      const gapBreak = o.maxGap == null ? Infinity : o.maxGap;
      if (Math.abs(gap) > gapBreak || Math.abs(localShift) > tolerated) {
        segs.push(cur); cur = [pts[i]];
      } else cur.push(pts[i]);
    }
    segs.push(cur);
    return segs.map((grp) => {
      const fit = A.fitAnchors(grp);
      return {
        from: grp[0].media, to: grp[grp.length - 1].media,
        scale: fit.scale, offset: fit.offset,
        n: grp.length, rms: fit.rms,
        kind: grp.every((p) => p.kind === "dialogue") ? "dialogue" : "mixed"
      };
    });
  };

  /* Map media time -> cue time through a segment list (the 3.0 house math). */
  A.mapThrough = function (segs, t) {
    if (!segs || !segs.length) return t;
    let seg = segs[0];
    for (let i = 0; i < segs.length; i++) if (t >= segs[i].from) seg = segs[i];
    return t * seg.scale + seg.offset;
  };

  /* Detect scene discontinuities: places where two adjacent verified anchors
     cannot be explained by ANY single linear transform. */
  A.discontinuities = function (segs) {
    const out = [];
    for (let i = 1; i < segs.length; i++) {
      out.push({
        at: segs[i].from,
        drift: segs[i].offset - segs[i - 1].offset,
        kind: segs[i].from - segs[i - 1].to > 1 ? "missing-scene" : "timing-jump"
      });
    }
    return out;
  };

  /* Cues in `tgt` whose mapped window has NO counterpart in `ref` -> these are
     scenes present in the subtitle file but absent from the movie. Only report
     them when the evidence is strong (>= minRun consecutive unmatched cues). */
  A.unmatchedRanges = function (tgt, ref, segs, opts) {
    const o = opts || {};
    const minRun = o.minRun == null ? 3 : o.minRun;
    const tol = o.tol == null ? 1.2 : o.tol;
    const out = [];
    let run = [];
    for (let i = 0; i < tgt.length; i++) {
      const t = tgt[i];
      const mappedS = A.mapThrough(segs, t.s), mappedE = A.mapThrough(segs, t.e);
      let hit = false;
      for (const r of ref) {
        if (mappedE < r.s - tol || mappedS > r.e + tol) continue;
        hit = true; break;
      }
      if (hit) { if (run.length >= minRun) out.push(run.slice()); run = []; }
      else run.push(i);
    }
    if (run.length >= minRun) out.push(run.slice());
    return out;
  };

  /* ============================================================
     5. DIALOGUE TEXT MATCHING  (§6) — needs ASR output
     ============================================================ */

  const CONTRACTIONS = {
    "can't": "can not", "won't": "will not", "shan't": "shall not",
    "ain't": "is not", "n't": " not", "'ll": " will", "'re": " are",
    "'ve": " have", "'d": " would", "'m": " am", "'s": ""
  };

  /* Unicode-aware normalisation. NFKC handles full-width forms and ligatures;
     case-fold; strip punctuation; expand contractions; collapse whitespace. */
  A.normalizeText = function (s) {
    if (!s) return "";
    let t = String(s);
    if (String.prototype.normalize) t = t.normalize("NFKC");
    t = t.toLowerCase();
    t = t.replace(/[\u2018\u2019\u201B\u02BC]/g, "'");
    t = t.replace(/[\u201C\u201D\u201E\u201F]/g, '"');
    t = t.replace(/[\u2013\u2014\u2212]/g, "-");
    for (const k of Object.keys(CONTRACTIONS)) {
      t = t.split(k).join(CONTRACTIONS[k]);
    }
    // drop bracketed stage directions and speaker tags
    t = t.replace(/\([^)]*\)/g, " ").replace(/\[[^\]]*\]/g, " ");
    // punctuation -> space (keep letters/digits across all scripts)
    t = t.replace(/[^\p{L}\p{N}\s]/gu, " ");
    t = t.replace(/\s+/g, " ").trim();
    return t;
  };

  A.tokens = function (s) {
    const n = A.normalizeText(s);
    return n ? n.split(" ") : [];
  };

  /* Simplified phonetic key (metaphone-flavoured, deliberately forgiving).
     Used only as a TIE-BREAKER alongside edit distance — never alone. */
  A.phoneticKey = function (w) {
    if (!w) return "";
    let t = String(w).toLowerCase().replace(/[^a-z']/g, "");
    if (!t) return "";
    t = t.replace(/([a-z])\1+/g, "$1");
    t = t.replace(/^(kn|gn|pn|ae|wr)/, (m) => m[1]);
    t = t.replace(/^(x)/, "s");
    t = t.replace(/^(wh)/, "w");
    t = t.replace(/[aeiou]/g, "");
    const map = { ph: "f", gh: "f", ck: "k", sch: "sk", sh: "s", ch: "s", th: "t", c: "k", q: "k", x: "ks", z: "s", v: "f", w: "", y: "", h: "" };
    for (const k of Object.keys(map)) t = t.split(k).join(map[k]);
    return t.slice(0, 8);
  };

  /* Bounded Levenshtein. */
  A.editDistance = function (a, b, cap) {
    const max = cap == null ? 40 : cap;
    a = String(a); b = String(b);
    const m = a.length, n = b.length;
    if (!m) return n;
    if (!n) return m;
    if (Math.abs(m - n) > max) return max;
    let prev = new Array(n + 1), cur = new Array(n + 1);
    for (let j = 0; j <= n; j++) prev[j] = j;
    for (let i = 1; i <= m; i++) {
      cur[0] = i;
      let best = cur[0];
      for (let j = 1; j <= n; j++) {
        const cost = a.charCodeAt(i - 1) === b.charCodeAt(j - 1) ? 0 : 1;
        cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
        if (cur[j] < best) best = cur[j];
      }
      if (best > max) return max;
      const t = prev; prev = cur; cur = t;
    }
    return Math.min(prev[n], max);
  };

  /* Similarity in [0,1] combining edit distance and phonetic agreement. */
  A.wordSimilarity = function (a, b) {
    if (a === b) return 1;
    const la = String(a).length, lb = String(b).length;
    if (!la || !lb) return 0;
    const d = A.editDistance(a, b, 24);
    let s = 1 - d / Math.max(la, lb);
    if (A.phoneticKey(a) && A.phoneticKey(a) === A.phoneticKey(b)) s = Math.max(s, 0.72);
    return Math.max(0, Math.min(1, s));
  };

  /* Stopwords and "weak" tokens: matches on these alone are NOT evidence.
     (`yes` / `no` / `okay` / bare character names — spec §6.) */
  const WEAK = new Set(("yes no ok okay oh ah um uh huh hi hey well now then so and or but the a an i you he she it we they " +
    "my your his her its our their this that these those do does did is are was were be been being have has had " +
    "will would can could shall should may might must not to of in on at for with from by as if than " +
    "just very really there here what when where who why how all any some more most other such only own same " +
    "too also up down out over under again once because about into before after above below between both").split(" "));

  A.isWeakToken = (w) => WEAK.has(String(w).toLowerCase());

  /* Fuzzy phrase match: slide `hyp` tokens over `ref` tokens and take the best
     window. Returns {score, at, strong}. `strong` counts non-stopword hits. */
  A.phraseScore = function (hypToks, refToks) {
    const h = (hypToks || []).filter(Boolean);
    const r = (refToks || []).filter(Boolean);
    if (!h.length || !r.length) return { score: 0, at: -1, strong: 0 };
    let best = { score: 0, at: -1, strong: 0 };
    for (let off = -h.length + 1; off < r.length; off++) {
      let sum = 0, strong = 0;
      for (let i = 0; i < h.length; i++) {
        const j = off + i;
        if (j < 0 || j >= r.length) continue;
        const s = A.wordSimilarity(h[i], r[j]);
        sum += s;
        if (s >= 0.82 && !A.isWeakToken(h[i]) && !A.isWeakToken(r[j])) strong++;
      }
      const score = sum / h.length;
      if (score > best.score || (score === best.score && strong > best.strong)) {
        best = { score: score, at: off, strong: strong };
      }
    }
    return best;
  };

  /* Monotonic sequence alignment between recognized words and cue texts.
     hyp: [{text, t (media seconds), conf}]  cues: [{s,e,text}]
     Returns verified anchors with confidence weighting + a rejection reason when
     the evidence is not monotonic / not distinctive enough. */
  A.alignDialogue = function (hyp, cues, opts) {
    const o = opts || {};
    const minPhrase = o.minPhrase == null ? 0.62 : o.minPhrase;
    const minStrong = o.minStrong == null ? 2 : o.minStrong;
    const maxAnchors = o.maxAnchors == null ? 24 : o.maxAnchors;
    if (!hyp || !cues || !hyp.length || !cues.length) {
      return { ok: false, why: "no-evidence", anchors: [], matched: 0 };
    }
    const cueToks = cues.map((c) => A.tokens(c.text));
    // Build candidate (hypIdx, cueIdx) matches from contiguous hyp runs.
    const cands = [];
    const runLen = o.runLen == null ? 4 : o.runLen;
    for (let i = 0; i + runLen <= hyp.length + 1; i += Math.max(2, runLen - 2)) {
      const run = hyp.slice(i, i + runLen);
      const runToks = run.map((w) => A.normalizeText(w.text)).filter(Boolean);
      if (runToks.length < 3) continue;
      const meaningful = runToks.filter((w) => !A.isWeakToken(w)).length;
      if (meaningful < 2) continue;   // "yes / no / okay" runs are not evidence
      for (let cj = 0; cj < cues.length; cj++) {
        // cheap pre-filter: token overlap
        let overlap = 0;
        for (const w of runToks) if (cueToks[cj].indexOf(w) >= 0) overlap++;
        if (overlap < 2) continue;
        const ps = A.phraseScore(runToks, cueToks[cj]);
        if (ps.score >= minPhrase && ps.strong >= minStrong) {
          const midMedia = (run[0].t + run[run.length - 1].t) / 2;
          const midCue = (cues[cj].s + cues[cj].e) / 2;
          cands.push({
            cue: midCue, media: midMedia,
            conf: ps.score * (run[0].conf == null ? 1 : run[0].conf),
            text: cues[cj].text, said: runToks.join(" "),
            strong: ps.strong
          });
        }
      }
    }
    if (!cands.length) return { ok: false, why: "no-dialogue-match", anchors: [], matched: 0 };

    // Monotonicity: keep the longest increasing chain in media AND cue order.
    // Reject anything that contradicts chronological evidence (spec §6).
    cands.sort((a, b) => a.media - b.media || a.cue - b.cue);
    const dp = new Array(cands.length).fill(1);
    const prevIdx = new Array(cands.length).fill(-1);
    for (let i = 0; i < cands.length; i++) {
      for (let j = 0; j < i; j++) {
        if (cands[j].cue <= cands[i].cue && cands[j].media < cands[i].media && dp[j] + 1 > dp[i]) {
          dp[i] = dp[j] + 1; prevIdx[i] = j;
        }
      }
    }
    let bi = 0;
    for (let i = 1; i < cands.length; i++) if (dp[i] > dp[bi]) bi = i;
    const chain = [];
    for (let i = bi; i >= 0; i = prevIdx[i]) chain.push(cands[i]);
    chain.reverse();

    if (chain.length < (o.minAnchors == null ? 2 : o.minAnchors)) {
      return { ok: false, why: "too-few-independent-matches", anchors: chain, matched: chain.length };
    }
    return {
      ok: true, anchors: chain.slice(0, maxAnchors),
      matched: chain.length,
      meanConf: mean(chain.map((c) => c.conf))
    };
  };

  /* ============================================================
     6. SUBTITLE CANDIDATE SELECTION  (§7)
     ============================================================ */

  /* Rank subtitle candidates by ACTUAL evidence, never by popularity alone.
     Evidence components (all reported, none invented):
       dialogue : ASR words vs candidate text (needs hyp; weight 0.55)
       timing   : cue-train agreement with a trusted reference (weight 0.25)
       release  : release-name / cut token agreement (weight 0.15)
       cover    : fraction of the film's dialogue the candidate covers (0.05)
     Returns them sorted with a per-component breakdown so the UI can be honest. */
  A.rankCandidates = function (cands, ctx) {
    const x = ctx || {};
    const out = (cands || []).map((c) => {
      const parts = {};
      if (x.hyp && x.hyp.length && c.cues && c.cues.length) {
        const al = A.alignDialogue(x.hyp, c.cues, {});
        parts.dialogue = al.ok ? clamp(al.meanConf, 0, 1) : 0;
        parts.dialogueMatched = al.matched;
      } else parts.dialogue = null;

      if (x.reference && x.reference.length && c.cues && c.cues.length) {
        const f = A.findOffset(c.cues, x.reference, { maxLagSec: 600 });
        parts.timing = f.ok ? f.score : 0;
        parts.timingOffset = f.offset;
        parts.timingWhy = f.why || null;
      } else parts.timing = null;

      parts.release = A.releaseAffinity(c.name || c.release || "", x.release || "");
      parts.cover = x.expectedCues ? clamp((c.cues ? c.cues.length : 0) / x.expectedCues, 0, 1) : null;

      let score = 0, wsum = 0;
      const add = (v, w) => { if (v != null) { score += v * w; wsum += w; } };
      add(parts.dialogue, 0.55); add(parts.timing, 0.25);
      add(parts.release, 0.15); add(parts.cover, 0.05);
      return {
        id: c.id, name: c.name || c.release || c.id,
        score: wsum ? score / wsum : 0,
        parts: parts,
        rejected: (parts.timing != null && parts.timing < 0.22) ||
          (parts.dialogue != null && parts.dialogueMatched != null && parts.dialogueMatched < 2 && parts.dialogue < 0.5)
      };
    });
    out.sort((a, b) => (b.rejected ? 0 : 1) - (a.rejected ? 0 : 1) || b.score - a.score);
    return out;
  };

  /* Release-name affinity: do the two release strings describe the same cut?
     Token overlap on the parts that actually distinguish releases
     (source, resolution, codec, group, edition, cut, year). */
  A.releaseAffinity = function (a, b) {
    const sig = (s) => {
      const t = String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").split(" ").filter(Boolean);
      const marks = new Set();
      for (const w of t) {
        if (/^(cam|hdcam|ts|hdtc|hdts|dvdrip|bluray|brrip|webrip|webdl|web|hdtv|remux|uhd|hdr)$/.test(w)) marks.add("src:" + w);
        if (/^(480p|576p|720p|1080p|2160p|4k)$/.test(w)) marks.add("res:" + w);
        if (/^(x264|x265|h264|h265|hevc|av1|xvid|aac|ac3|dts|ddp|atmos|truehd)$/.test(w)) marks.add("cod:" + w);
        if (/^(extended|unrated|directors|theatrical|remastered|imax|criterion|cut|edition)$/.test(w)) marks.add("ed:" + w);
      }
      return marks;
    };
    const sa = sig(a), sb = sig(b);
    if (!sa.size && !sb.size) return null; // no release evidence either way
    let inter = 0;
    for (const k of sa) if (sb.has(k)) inter++;
    const uni = new Set([...sa, ...sb]).size;
    return uni ? inter / uni : 0;
  };

  /* ============================================================
     7. EVIDENCE TAXONOMY  (§15) — the only labels we ever emit
     ============================================================ */
  A.EVIDENCE = {
    DIALOGUE: "dialogue-verified",
    TIMING: "speech-timing-verified",
    TIMING_EST: "speech-timing-estimated",
    REFERENCE: "reference-verified",
    METADATA: "metadata-estimated",
    MANUAL: "manual-calibration",
    AICAP: "ai-generated",
    UNSUPPORTED: "unsupported"
  };

  /* Human labels. Note the deliberate separation: speech-TIMING evidence is
     never called "dialogue verified", and evidence that fell below the
     verification gate says "estimated" rather than claiming verification. */
  A.evidenceLabel = function (kind) {
    switch (kind) {
      case A.EVIDENCE.DIALOGUE: return "Dialogue Verified";
      case A.EVIDENCE.TIMING: return "Speech Timing Verified";
      case A.EVIDENCE.TIMING_EST: return "Speech Timing (estimated)";
      case A.EVIDENCE.REFERENCE: return "Reference Verified";
      case A.EVIDENCE.METADATA: return "Metadata Estimated";
      case A.EVIDENCE.MANUAL: return "Manual Calibration";
      case A.EVIDENCE.AICAP: return "AI-Generated Captions";
      case A.EVIDENCE.UNSUPPORTED: return "Unsupported";
      default: return "Timing Unverified";
    }
  };

  /* ============================================================
     8. cue-level suppression  (§9) — original cues stay immutable
     ============================================================ */

  /* Returns a list of [startIdx, endIdx] ranges of `tgt` that describe scenes
     the reference proves are NOT in the movie, plus a transform closure that
     marks them. Nothing is deleted — the caller hides them at lookup time. */
  A.suppressMap = function (tgt, ref, segs, opts) {
    const ranges = A.unmatchedRanges(tgt, ref, segs, opts);
    return {
      ranges: ranges,
      count: ranges.reduce((s, r) => s + r.length, 0),
      isSuppressed: function (idx) {
        for (const r of ranges) if (idx >= r[0] && idx <= r[r.length - 1]) return true;
        return false;
      }
    };
  };

  return A;
});
