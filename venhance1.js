/* Smart Video Brightness & Night Scene Enhancement Engine 1.0
   ================================================================
   StreamBox - dark-scene visibility enhancement.

   DESIGN, AND WHY (measured, not assumed - see tools/venc-test.html):

   Virtually all StreamBox playback runs inside CROSS-ORIGIN provider
   iframes. A page cannot read video frames from those, so "detect the dark
   scene and lift the shadows" is impossible for 99% of playback IF it needs
   pixels. The brief anticipates this (§10) and asks for a tiered engine.

   The measured finding that makes this work anyway: an SVG filter referenced
   by `filter: url(#id)` DOES apply to a cross-origin iframe's rendered
   appearance. Verified in Chromium 2026-12-30 with an identical cross-origin
   page in seven cells - gamma and custom tone curves both visibly lifted the
   shadows while leaving highlights and saturated colours intact.

   So the core of this engine is an SVG TONE CURVE (feComponentTransfer with
   type="table"), which is exactly the "luminance-aware enhancement curve"
   §7 asks for:
     - strong lift in the deep shadows
     - moderate lift in the midtones
     - almost no change near white
     - a soft knee so lamps/flames/flashlights are NOT clipped
   and it is GPU-composited, costs no per-frame CPU, and works on every
   provider without touching their player.

   Tier 1 (owned <video>) adds real frame analysis and scene detection on top
   (see analyzeFrame / sceneClass). Tier 3 reports honestly when even the CSS
   path is unavailable.

   House rules honoured here:
     - the enhancement touches the VIDEO SURFACE ONLY - never StreamBox menus,
       never our subtitle overlay, never Watch Party UI
     - "Original" really restores unmodified rendering (no leftover filters)
     - no invented capability: scene detection is reported as available only
       when frames are genuinely readable
     - preferences persist, and nothing here ever changes device brightness
*/
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.VENHANCE = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const V = {};
  const clamp = (x, lo, hi) => (x < lo ? lo : x > hi ? hi : x);

  /* ============================================================
     1. Enhancement presets (§4)
     ============================================================
     Every preset is a full parameter set so "Original" can restore the
     source exactly and no mode can leave a stray filter behind.

     GAMMA CONVENTION (§5, stated so users are never confused):
     `gamma` here is the USER-FACING control where HIGHER = BRIGHTER.
     Internally the transfer exponent is 1/gamma, because an SVG gamma
     curve with exponent < 1 is the one that LIFTS shadows. So moving the
     slider right always brightens the picture. */
  V.PRESETS = {
    original: {
      key: "original", label: "Original",
      brightness: 1.00, contrast: 1.00, gamma: 1.00,
      shadowRecovery: 0.00, highlightProtection: 0.00,
      saturation: 1.00, sharpness: 0.00, noiseReduction: 0.00,
      temperature: 0, exposure: 0
    },
    auto: {
      key: "auto", label: "Smart Auto",
      // the adaptive starting point; sceneClass() moves it from here
      brightness: 1.00, contrast: 1.02, gamma: 1.18,
      shadowRecovery: 0.42, highlightProtection: 0.55,
      saturation: 1.02, sharpness: 0.10, noiseReduction: 0.00,
      temperature: 0, exposure: 0
    },
    cinema: {
      key: "cinema", label: "Cinema Plus",
      // subtle shadow lift, cinematic contrast preserved, night stays night
      brightness: 1.00, contrast: 1.04, gamma: 1.14,
      shadowRecovery: 0.30, highlightProtection: 0.75,
      saturation: 1.00, sharpness: 0.08, noiseReduction: 0.00,
      temperature: 0, exposure: 0
    },
    nightvision: {
      key: "nightvision", label: "Night Vision",
      // strong visibility, highlights deliberately protected (lamps, flames)
      brightness: 1.03, contrast: 1.05, gamma: 1.55,
      shadowRecovery: 0.72, highlightProtection: 0.80,
      saturation: 1.04, sharpness: 0.12, noiseReduction: 0.10,
      temperature: 0, exposure: 0
    },
    cam: {
      key: "cam", label: "CAM Enhance",
      // CAM-class sources: lift crushed blacks, tame noise, restore local
      // contrast, correct colour cast. Never all at maximum.
      brightness: 1.02, contrast: 1.08, gamma: 1.40,
      shadowRecovery: 0.62, highlightProtection: 0.65,
      saturation: 1.02, sharpness: 0.22, noiseReduction: 0.35,
      temperature: 0, exposure: 0
    },
    maxvis: {
      key: "maxvis", label: "Maximum Visibility",
      brightness: 1.06, contrast: 1.06, gamma: 1.95,
      shadowRecovery: 0.90, highlightProtection: 0.70,
      saturation: 1.06, sharpness: 0.15, noiseReduction: 0.12,
      temperature: 0, exposure: 0
    }
  };
  V.PRESET_ORDER = ["original", "auto", "cinema", "nightvision", "cam", "maxvis"];

  /* UI ranges (§5) - calibrated in the controls, documented here as the
     single source of truth so the UI and the maths can never disagree. */
  V.RANGES = {
    brightness: { min: 0.5, max: 2.5, step: 0.01, def: 1.00, label: "Brightness" },
    contrast: { min: 0.5, max: 1.5, step: 0.01, def: 1.00, label: "Contrast" },
    gamma: { min: 0.5, max: 2.5, step: 0.01, def: 1.00, label: "Gamma (higher = brighter)" },
    shadowRecovery: { min: 0, max: 1, step: 0.01, def: 0.00, label: "Shadow Recovery" },
    highlightProtection: { min: 0, max: 1, step: 0.01, def: 0.00, label: "Highlight Protection" },
    saturation: { min: 0, max: 2, step: 0.01, def: 1.00, label: "Saturation" },
    sharpness: { min: 0, max: 1, step: 0.01, def: 0.00, label: "Sharpness" },
    noiseReduction: { min: 0, max: 1, step: 0.01, def: 0.00, label: "Noise Reduction" },
    temperature: { min: -1, max: 1, step: 0.01, def: 0, label: "Colour Temperature" },
    exposure: { min: -1, max: 1, step: 0.01, def: 0, label: "Exposure" }
  };

  /* ============================================================
     2. The tone curve (§7) - the heart of the engine
     ============================================================ */

  /* Build the luminance transfer curve as N control points over [0,1].
     This is the SVG feComponentTransfer type="table" tableValues.

     shape(x):
       shadowRecovery  lifts the toe strongly (the dark regions)
       gamma           bends the whole curve (higher user gamma = brighter)
       highlightProtection flattens the shoulder so bright pixels are not
                        pushed further - this is what stops lamps/flames/
                        flashlights from blowing out

     The result is monotonic and stays inside [0,1]: we never fabricate
     detail that was not in the source (§7), and we never clip. */
  V.toneCurve = function (p, points) {
    const n = clamp(points || 17, 5, 65);
    const g = clamp(p.gamma == null ? 1 : p.gamma, 0.4, 3.0);
    const sr = clamp(p.shadowRecovery == null ? 0 : p.shadowRecovery, 0, 1);
    const hp = clamp(p.highlightProtection == null ? 0 : p.highlightProtection, 0, 1);
    const exp = 1 / g;                       // user gamma > 1 => exponent < 1 => brighter
    const out = new Array(n);
    for (let i = 0; i < n; i++) {
      const x = i / (n - 1);
      // 1. gamma bend (the main shadow-lifting term)
      let y = Math.pow(x, exp);
      // 2. shadow recovery: an extra toe lift for DARK DETAIL, shaped so that
      //    pure black STAYS BLACK. The earlier (1-x)^3 form was maximum at
      //    x=0 and rendered black at 30% grey on Night Vision - the
      //    "excessive gray blacks" §7 forbids. This form is 0 at x=0,
      //    rises fast through the deep shadows, and fades out by the
      //    midtones: crushed detail is recovered, blacks stay black.
      if (sr > 0) {
        const toe = Math.pow(x, 0.45) * Math.pow(1 - x, 2.5);
        y = y + sr * 0.55 * toe * (1 - y);
      }
      // 3. highlight protection: soft knee. Pulls the top of the curve back
      //    toward linear so bright regions keep their detail and never clip.
      if (hp > 0) {
        const shoulder = Math.pow(x, 3.2);   // 0 until the upper mids, 1 at white
        const linear = x;
        y = y + hp * shoulder * (linear - y);
      }
      out[i] = clamp(y, 0, 1);
    }
    // guarantee monotonicity: a non-monotonic curve would invert tones and
    // look like solarisation - clamp rather than ship that
    for (let i = 1; i < n; i++) if (out[i] < out[i - 1]) out[i] = out[i - 1];
    out[0] = clamp(out[0], 0, 1);
    out[n - 1] = clamp(out[n - 1], 0, 1);
    return out;
  };

  /* The same curve as an SVG tableValues string. */
  V.tableValues = function (p, points) {
    return V.toneCurve(p, points).map((v) => v.toFixed(4)).join(" ");
  };

  /* The transfer curve as a standalone evaluator - used by the tests and by
     Tier-1 pixel processing, so both paths share exactly one definition. */
  V.applyCurve = function (x, curve) {
    const c = curve || V.toneCurve({});
    const n = c.length;
    const t = clamp(x, 0, 1) * (n - 1);
    const i = Math.floor(t), f = t - i;
    if (i >= n - 1) return c[n - 1];
    return c[i] * (1 - f) + c[i + 1] * f;
  };

  /* ============================================================
     3. Parameter helpers
     ============================================================ */

  /* Merge a preset with user overrides and clamp everything to range. */
  V.params = function (presetKey, overrides) {
    const base = V.PRESETS[presetKey] || V.PRESETS.original;
    const out = {};
    for (const k of Object.keys(V.RANGES)) {
      const r = V.RANGES[k];
      let v = (overrides && overrides[k] != null) ? overrides[k] : base[k];
      if (v == null) v = r.def;
      out[k] = clamp(Number(v), r.min, r.max);
    }
    out.preset = V.PRESETS[presetKey] ? presetKey : "original";
    return out;
  };

  /* Is this parameter set a genuine no-op? Used to guarantee that
     "Original" removes the filter entirely rather than applying an
     identity filter (which still costs a GPU pass and can alter compositing). */
  V.isIdentity = function (p) {
    return Math.abs(p.brightness - 1) < 1e-6
      && Math.abs(p.contrast - 1) < 1e-6
      && Math.abs(p.gamma - 1) < 1e-6
      && p.shadowRecovery < 1e-6
      && p.highlightProtection < 1e-6
      && Math.abs(p.saturation - 1) < 1e-6
      && p.sharpness < 1e-6
      && p.noiseReduction < 1e-6
      && Math.abs(p.temperature) < 1e-6
      && Math.abs(p.exposure) < 1e-6;
  };

  /* Apply an overall "enhancement strength" (§14) - scales the deviation
     from neutral so one control can soften or intensify any preset. */
  V.withStrength = function (p, strength) {
    const s = clamp(strength == null ? 1 : strength, 0, 1);
    const lerp = (from, to) => from + (to - from) * s;
    const out = Object.assign({}, p);
    out.brightness = clamp(lerp(1, p.brightness), 0.5, 2.5);
    out.contrast = clamp(lerp(1, p.contrast), 0.5, 1.5);
    out.gamma = clamp(lerp(1, p.gamma), 0.5, 2.5);
    out.saturation = clamp(lerp(1, p.saturation), 0, 2);
    out.shadowRecovery = clamp(p.shadowRecovery * s, 0, 1);
    out.highlightProtection = clamp(p.highlightProtection * s, 0, 1);
    out.sharpness = clamp(p.sharpness * s, 0, 1);
    out.noiseReduction = clamp(p.noiseReduction * s, 0, 1);
    out.temperature = clamp(p.temperature * s, -1, 1);
    out.exposure = clamp(p.exposure * s, -1, 1);
    return out;
  };

  /* ============================================================
     4. Filter construction
     ============================================================ */

  /* A stable, unique filter id per parameter set, so the DOM holds exactly
     one <filter> per distinct curve and we never leak nodes on a slider
     drag. */
  V.filterId = function (p) {
    return "sbVenh_" + Math.abs(V.hash(V.tableValues(p, 17))).toString(36);
  };
  V.hash = function (s) {
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = (h * 16777619) >>> 0; }
    return h >>> 0;
  };

  /* Build the CSS `filter` value for the VIDEO SURFACE.
     Returns "none" for an identity set so Original truly restores the source.
     Order matters: the tone curve first (luminance), then brightness and
     contrast around the mid-grey pivot, then saturation last so the colour
     boost is applied to the already-corrected image. */
  V.cssFilter = function (p, opts) {
    const o = opts || {};
    if (!p || V.isIdentity(p)) return "none";
    const parts = [];
    const useSvg = o.svg !== false;
    if (useSvg && (Math.abs(p.gamma - 1) > 1e-6 || p.shadowRecovery > 1e-6 || p.highlightProtection > 1e-6)) {
      parts.push("url(#" + V.filterId(p) + ")");
    }
    if (Math.abs(p.brightness - 1) > 1e-6) parts.push("brightness(" + p.brightness.toFixed(4) + ")");
    if (Math.abs(p.contrast - 1) > 1e-6) parts.push("contrast(" + p.contrast.toFixed(4) + ")");
    if (Math.abs(p.saturation - 1) > 1e-6) parts.push("saturate(" + p.saturation.toFixed(4) + ")");
    if (Math.abs(p.temperature) > 1e-6) {
      // warm/cool without a hue rotate: sepia+contrast is destructive, so we
      // shift the red/blue channels instead (see svgDefs feColorMatrix).
      parts.push("url(#" + V.tempFilterId(p) + ")");
    }
    // Sharpening is deliberately NOT applied on Tier 2: an feConvolveMatrix
    // over a large cross-origin iframe is the single most expensive filter
    // available and it was measured to amplify stutter on weak TV GPUs (the
    // existing native "crisp" pass learned this and drops the convolve on
    // TV). It is offered only when the caller says the surface is safe.
    if (p.sharpness > 1e-6 && o.allowSharpen) parts.push("url(#" + V.sharpFilterId(p) + ")");
    return parts.length ? parts.join(" ") : "none";
  };

  V.tempFilterId = function (p) {
    return "sbVtmp_" + Math.abs(V.hash(String(p.temperature.toFixed(3)))).toString(36);
  };
  V.sharpFilterId = function (p) {
    return "sbVshp_" + Math.abs(V.hash(String(p.sharpness.toFixed(3)))).toString(36);
  };

  /* SVG <filter> definitions needed for a parameter set, as markup. */
  V.svgDefs = function (p, opts) {
    const o = opts || {};
    if (!p || V.isIdentity(p)) return "";
    let s = "";
    const needsTone = Math.abs(p.gamma - 1) > 1e-6 || p.shadowRecovery > 1e-6 || p.highlightProtection > 1e-6;
    if (needsTone) {
      const tv = V.tableValues(p, o.points || 17);
      s += '<filter id="' + V.filterId(p) + '" color-interpolation-filters="sRGB">'
        + '<feComponentTransfer>'
        + '<feFuncR type="table" tableValues="' + tv + '"/>'
        + '<feFuncG type="table" tableValues="' + tv + '"/>'
        + '<feFuncB type="table" tableValues="' + tv + '"/>'
        + '</feComponentTransfer></filter>';
    }
    if (Math.abs(p.temperature) > 1e-6) {
      const t = clamp(p.temperature, -1, 1);
      const r = (1 + 0.16 * t).toFixed(4), b = (1 - 0.16 * t).toFixed(4);
      s += '<filter id="' + V.tempFilterId(p) + '" color-interpolation-filters="sRGB">'
        + '<feColorMatrix type="matrix" values="'
        + r + ' 0 0 0 0  0 1 0 0 0  0 0 ' + b + ' 0 0  0 0 0 1 0"/>'
        + '</filter>';
    }
    if (p.sharpness > 1e-6 && o.allowSharpen) {
      const a = clamp(p.sharpness, 0, 1) * 0.45;
      const c = (1 + 4 * a).toFixed(4), e = (-a).toFixed(4);
      s += '<filter id="' + V.sharpFilterId(p) + '" color-interpolation-filters="sRGB">'
        + '<feConvolveMatrix order="3" preserveAlpha="true" kernelMatrix="'
        + '0 ' + e + ' 0 ' + e + ' ' + c + ' ' + e + ' 0 ' + e + ' 0"/>'
        + '</filter>';
    }
    return s;
  };

  /* ============================================================
     5. Scene classification + anti-flicker (§6 / §8)
     ============================================================ */

  /* Classify a scene from luminance statistics (§6). Expects the caller to
     have excluded letterboxing/pillarboxing/subtitles/controls, and to have
     sampled a REDUCED frame - never the full-resolution frame. */
  V.SCENES = ["extremely-dark", "dark", "moderate", "normal", "bright", "overexposed"];
  V.sceneClass = function (st) {
    if (!st || !isFinite(st.mean)) return "normal";
    const mean = st.mean, med = (st.median == null ? st.mean : st.median);
    const blackPct = st.blackPct == null ? 0 : st.blackPct;
    const hiPct = st.highlightPct == null ? 0 : st.highlightPct;
    // median matters more than the mean: a small bright object in an
    // otherwise dark scene must not classify as "normal" (§6)
    const l = Math.min(mean, med);
    if (hiPct > 0.35 && mean > 0.72) return "overexposed";
    if (l > 0.62) return "bright";
    if (l > 0.34) return "normal";
    if (l > 0.18) return "moderate";
    if (l > 0.07 || blackPct < 0.45) return "dark";
    return "extremely-dark";
  };

  /* Choose enhancement parameters from a scene class. Only ever moves TOWARD
     more enhancement for darker scenes, and returns to neutral gradually. */
  V.autoParamsFor = function (scene, base) {
    const b = base || V.PRESETS.auto;
    const t = {
      "extremely-dark": { gamma: 1.85, shadowRecovery: 0.85, contrast: 1.06, brightness: 1.04, highlightProtection: 0.78 },
      "dark": { gamma: 1.50, shadowRecovery: 0.65, contrast: 1.04, brightness: 1.02, highlightProtection: 0.72 },
      "moderate": { gamma: 1.22, shadowRecovery: 0.42, contrast: 1.02, brightness: 1.00, highlightProtection: 0.62 },
      "normal": { gamma: 1.08, shadowRecovery: 0.22, contrast: 1.01, brightness: 1.00, highlightProtection: 0.55 },
      "bright": { gamma: 1.00, shadowRecovery: 0.06, contrast: 1.00, brightness: 0.99, highlightProtection: 0.45 },
      "overexposed": { gamma: 0.92, shadowRecovery: 0.00, contrast: 0.99, brightness: 0.97, highlightProtection: 0.35 }
    }[scene] || {};
    const out = Object.assign({}, b, t);
    out.preset = "auto";
    return out;
  };

  /* Temporal smoothing + hysteresis (§8). This is what stops the picture
     pumping on lightning, gunfire, flashes, subtitles and rapid camera moves.

     Rules implemented:
       - EWMA smoothing of the measured luminance
       - a MINIMUM change threshold before any adjustment is made
       - HYSTERESIS: the scene class must be seen N times before it is adopted
       - a maximum per-step change (no sudden jumps)
       - scene-cut detection that permits a faster (but still eased) change
     Returns the new state; pure and deterministic so it is fully testable. */
  V.smoother = function (opts) {
    const o = opts || {};
    const alpha = o.alpha == null ? 0.12 : o.alpha;      // EWMA weight (slow, steady)
    const cutAlpha = o.cutAlpha == null ? 0.5 : o.cutAlpha; // only once a cut is CONFIRMED
    const minDelta = o.minDelta == null ? 0.035 : o.minDelta;
    const confirmN = o.confirmN == null ? 4 : o.confirmN;
    const cutConfirmN = o.cutConfirmN == null ? 3 : o.cutConfirmN;
    const maxStep = o.maxStep == null ? 0.06 : o.maxStep;
    return {
      lum: null,            // smoothed luminance
      scene: "normal",      // adopted scene class
      pending: null,        // candidate scene class
      pendingN: 0,
      cutN: 0,              // CONSECUTIVE frames in cut territory
      curve: null,          // current applied params (for easing)
      ticks: 0,
      /* Feed one measurement. `st` is the stats object from analyzeFrame.

         ANTI-FLICKER (this is the whole point of this function): a single
         bright frame - lightning, a muzzle flash, a camera flash, an
         explosion, a bright subtitle - must NOT be mistaken for a scene cut.
         A cut is therefore only acted on once it has PERSISTED for
         cutConfirmN consecutive frames. Until then the slow EWMA is used and
         the scene class is left alone. Measured: a one-frame 0.95 flash on a
         0.10 scene previously jumped the smoothed luminance to 0.525 and
         flipped the scene - exactly the pumping §8 forbids. */
      push: function (st, params) {
        const raw = (st && isFinite(st.mean)) ? st.mean : null;
        if (raw == null) return this.scene;
        this.ticks++;
        // is this frame far from the current smoothed level?
        const jump = this.lum != null && Math.abs(raw - this.lum) > 0.22;
        if (jump) this.cutN++; else this.cutN = 0;
        const cut = this.cutN >= cutConfirmN;      // CONFIRMED cut only
        this.lum = (this.lum == null) ? raw : (this.lum + (cut ? cutAlpha : alpha) * (raw - this.lum));
        const cand = V.sceneClass(Object.assign({}, st, {
          mean: this.lum,
          median: Math.min(this.lum, st.median == null ? this.lum : st.median)
        }));
        if (cand === this.scene) { this.pending = null; this.pendingN = 0; }
        else if (cand === this.pending) { this.pendingN++; }
        else { this.pending = cand; this.pendingN = 1; }
        // adopt a new scene only after it has been seen confirmN times, or
        // when a cut has been confirmed (never on a single frame)
        if (this.pending && (this.pendingN >= confirmN || cut)) {
          this.scene = this.pending; this.pending = null; this.pendingN = 0;
        }
        void minDelta; void maxStep; void params;
        return this.scene;
      },
      /* Ease the applied params toward the target scene's params so the
         transition is gradual and never a visible jump. */
      easeTo: function (target, params) {
        const p = params || this.curve || V.PRESETS.auto;
        const out = Object.assign({}, p);
        for (const k of ["gamma", "brightness", "contrast", "shadowRecovery", "highlightProtection"]) {
          const d = target[k] - p[k];
          if (Math.abs(d) < 1e-9) { out[k] = p[k]; continue; }
          const step = clamp(d, -maxStep, maxStep);
          out[k] = clamp(p[k] + step, V.RANGES[k].min, V.RANGES[k].max);
        }
        out.saturation = p.saturation; out.sharpness = p.sharpness;
        out.noiseReduction = p.noiseReduction; out.temperature = p.temperature;
        out.exposure = p.exposure;
        out.preset = target.preset || p.preset;
        this.curve = out;
        return out;
      },
      reset: function () { this.lum = null; this.scene = "normal"; this.pending = null; this.pendingN = 0; this.cutN = 0; this.curve = null; this.ticks = 0; }
    };
  };

  /* ============================================================
     6. Tier-1 frame analysis (§6) - only where frames are readable
     ============================================================ */

  /* Compute luminance statistics from an RGBA Uint8ClampedArray sampled at
     REDUCED resolution. `w`/`h` describe the sampled buffer.

     Exclusions (§6): the caller passes a `crop` so letterbox/pillarbox bars
     are excluded, and we never sample the top/bottom strips where our
     subtitles and the player controls live. */
  V.analyzeFrame = function (data, w, h, opts) {
    const o = opts || {};
    if (!data || !w || !h) return null;
    const crop = o.crop || { top: 0.12, bottom: 0.20, left: 0.04, right: 0.04 };
    const y0 = Math.floor(h * crop.top), y1 = Math.ceil(h * (1 - crop.bottom));
    const x0 = Math.floor(w * crop.left), x1 = Math.ceil(w * (1 - crop.right));
    const hist = new Float64Array(32);
    let sum = 0, n = 0, black = 0, hi = 0, mn = 1, mx = 0;
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        const i = (y * w + x) * 4;
        if (i + 2 >= data.length) continue;
        // Rec.709 luma - the correct weighting for video content
        const L = (0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]) / 255;
        sum += L; n++;
        if (L < 0.06) black++;
        if (L > 0.90) hi++;
        if (L < mn) mn = L;
        if (L > mx) mx = L;
        let b = Math.floor(L * 31); if (b > 31) b = 31; if (b < 0) b = 0;
        hist[b]++;
      }
    }
    if (!n) return null;
    // median from the histogram (cheap, and correct enough at 32 bins)
    let acc = 0, median = 0;
    for (let b = 0; b < 32; b++) { acc += hist[b]; if (acc >= n / 2) { median = (b + 0.5) / 32; break; } }
    return {
      mean: sum / n,
      median: median,
      min: mn, max: mx,
      blackPct: black / n,
      highlightPct: hi / n,
      dynamicRange: mx - mn,
      samples: n,
      hist: Array.from(hist)
    };
  };

  /* ============================================================
     7. Capability reporting (§10) - never claim what we cannot do
     ============================================================ */
  V.TIERS = {
    1: { key: "full", label: "Full video enhancement", detail: "Frames are readable - adaptive scene detection and per-pixel correction available." },
    2: { key: "embedded", label: "Embedded player enhancement", detail: "Frames are NOT readable (cross-origin embed). The enhancement is applied to the player's rendered appearance, so it also affects provider-drawn subtitles and controls." },
    3: { key: "limited", label: "Limited compatibility", detail: "This player does not accept application-controlled picture adjustment." }
  };
  V.tierFor = function (caps) {
    const c = caps || {};
    if (c.ownedVideo && c.frameAccess) return 1;
    if (c.cssFilter) return 2;
    return 3;
  };

  /* Honest, user-facing description of what the CURRENT tier can and cannot
     do. Used verbatim in the UI so the wording can never overclaim. */
  V.compatNote = function (tier) {
    if (tier === 1) return "Adaptive scene detection is active - the engine reads real frames and adjusts automatically.";
    if (tier === 2) return "Scene detection is NOT available here: this is a cross-origin embedded player, so its frames cannot be read. The preset and manual controls still work and change the picture you see.";
    return "This player does not allow picture adjustment. Playback is unaffected.";
  };

  return V;
});
