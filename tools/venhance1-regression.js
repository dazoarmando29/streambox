#!/usr/bin/env node
"use strict";
/* Smart Video Brightness & Night Scene Enhancement 1.0 - regression suite.

   Verifies the parts that can be verified objectively, and pins the safety
   invariants that must never regress. Ground truth is analytic: the tone
   curve is a pure function, so its behaviour can be asserted exactly.

   Run: node tools/venhance1-regression.js
*/
const path = require("path");
const fs = require("fs");
const V = require(path.join(__dirname, "..", "venhance1.js"));

let pass = 0, fail = 0;
const ok = (m) => { pass++; console.log("ok    " + m); };
const bad = (m) => { fail++; console.log("FAIL  " + m); };
const check = (c, m) => (c ? ok(m) : bad(m));
const near = (x, y, t, m) => check(Math.abs(x - y) <= t, m + " (got " + (+x).toFixed(4) + ", want " + y + " +/- " + t + ")");

/* ============ 1. presets + ranges ============ */
console.log("\n---- 1. presets and control ranges ----");
{
  for (const k of V.PRESET_ORDER) {
    const p = V.params(k, {});
    let inRange = true;
    for (const key of Object.keys(V.RANGES)) {
      const r = V.RANGES[key];
      if (!(p[key] >= r.min - 1e-9 && p[key] <= r.max + 1e-9)) inRange = false;
    }
    check(inRange, "preset '" + k + "' has every parameter inside its documented range");
  }
  check(V.PRESET_ORDER.length === 6, "six modes defined (original/auto/cinema/nightvision/cam/maxvis)");
  for (const k of Object.keys(V.RANGES)) {
    const r = V.RANGES[k];
    check(r.max > r.min, "range '" + k + "' is well formed (" + r.min + ".." + r.max + ")");
  }
}

/* ============ 2. Original is a true identity ============ */
console.log("\n---- 2. Original really restores the source ----");
{
  const p = V.params("original", {});
  check(V.isIdentity(p), "Original parameter set is an identity");
  check(V.cssFilter(p, {}) === "none", "Original produces filter 'none' - no leftover filter, no GPU pass");
  check(V.svgDefs(p, {}) === "", "Original emits no SVG filter definitions at all");
  // a custom set that happens to be neutral must also be identity
  const n = V.params("custom", { brightness: 1, contrast: 1, gamma: 1, shadowRecovery: 0, highlightProtection: 0, saturation: 1 });
  check(V.isIdentity(n), "a neutral custom set is also treated as identity");
}

/* ============ 3. the tone curve ============ */
console.log("\n---- 3. tone curve: monotonic, bounded, shadow-aware ----");
{
  const p = V.params("nightvision", {});
  const c = V.toneCurve(p, 33);
  check(c.every((v) => v >= 0 && v <= 1), "every curve point stays inside [0,1]");
  let mono = true;
  for (let i = 1; i < c.length; i++) if (c[i] < c[i - 1] - 1e-12) mono = false;
  check(mono, "the curve is monotonic (no solarisation / tone inversion)");
  check(c[0] >= 0 && c[0] < 0.06, "pure black stays BLACK, never greyed up (c[0]=" + c[0].toFixed(4) + ")");
  check(c[c.length - 1] <= 1 && c[c.length - 1] >= 0.9, "white stays white (c[last]=" + c[c.length - 1].toFixed(3) + ")");

  // black must stay black on EVERY preset, however aggressive
  for (const k of V.PRESET_ORDER) {
    const pc = V.toneCurve(V.params(k, {}), 33);
    check(pc[0] < 0.12, "preset '" + k + "' keeps black black (c[0]=" + pc[0].toFixed(4) + ")");
  }

  // THE core requirement: dark regions improve MORE than bright ones
  const darkIn = 0.08, brightIn = 0.85;
  const darkGain = V.applyCurve(darkIn, c) / darkIn;
  const brightGain = V.applyCurve(brightIn, c) / brightIn;
  check(darkGain > brightGain * 1.8, "shadows gain far more than highlights (dark x" + darkGain.toFixed(2) + " vs bright x" + brightGain.toFixed(2) + ")");

  // midtones improve moderately
  const midGain = V.applyCurve(0.5, c) / 0.5;
  check(midGain > brightGain && midGain < darkGain, "midtones improve moderately (x" + midGain.toFixed(2) + ")");

  // applyCurve interpolates between control points
  const mid = V.applyCurve(0.5, c);
  check(mid >= 0 && mid <= 1, "applyCurve interpolates inside [0,1]");
  near(V.applyCurve(0, c), c[0], 1e-9, "applyCurve(0) returns the first point");
  near(V.applyCurve(1, c), c[c.length - 1], 1e-9, "applyCurve(1) returns the last point");
}

/* ============ 4. highlight protection ============ */
console.log("\n---- 4. highlight protection prevents clipping ----");
{
  const withHp = V.toneCurve(V.params("nightvision", {}), 33);
  const noHp = V.toneCurve(V.params("custom", { gamma: 1.55, shadowRecovery: 0.72, highlightProtection: 0 }), 33);
  const hpTop = V.applyCurve(0.97, withHp), noHpTop = V.applyCurve(0.97, noHp);
  check(hpTop < noHpTop, "highlight protection pulls the shoulder back (" + hpTop.toFixed(3) + " < " + noHpTop.toFixed(3) + ")");
  check(hpTop <= 1.0, "protected highlights never clip above 1.0");
  // and protection must NOT undo the shadow lift
  check(V.applyCurve(0.08, withHp) >= V.applyCurve(0.08, noHp) * 0.98,
    "highlight protection leaves the shadow lift intact");
}

/* ============ 5. gamma convention is stated and correct ============ */
console.log("\n---- 5. gamma convention: higher = brighter ----");
{
  const lo = V.params("custom", { gamma: 1.0 });
  const hi = V.params("custom", { gamma: 1.8 });
  const clo = V.toneCurve(lo, 33), chi = V.toneCurve(hi, 33);
  check(V.applyCurve(0.25, chi) > V.applyCurve(0.25, clo), "higher gamma brightens the shadows");
  check(V.applyCurve(0.5, chi) > V.applyCurve(0.5, clo), "higher gamma brightens the midtones");
  const r = V.RANGES.gamma;
  check(/higher = brighter/i.test(r.label), "the UI label states the direction: '" + r.label + "'");
  check(r.label.indexOf("higher = brighter") >= 0, "gamma direction is documented in the control label itself");
}

/* ============ 6. strength ============ */
console.log("\n---- 6. enhancement strength scales the deviation ----");
{
  const base = V.params("maxvis", {});
  const half = V.withStrength(base, 0.5);
  const zero = V.withStrength(base, 0);
  near(zero.gamma, 1.0, 1e-9, "strength 0 returns gamma to neutral");
  near(zero.shadowRecovery, 0, 1e-9, "strength 0 returns shadow recovery to zero");
  check(half.gamma > 1 && half.gamma < base.gamma, "strength 0.5 lands between neutral and full (" + half.gamma.toFixed(3) + ")");
  const full = V.withStrength(base, 1);
  near(full.gamma, base.gamma, 1e-9, "strength 1 is the unmodified preset");
}

/* ============ 7. scene classification ============ */
console.log("\n---- 7. scene classification ----");
{
  const s = (mean, median, blackPct, highlightPct) => ({ mean, median, blackPct, highlightPct });
  check(V.sceneClass(s(0.03, 0.02, 0.80, 0)) === "extremely-dark", "near-black frame classified extremely-dark");
  check(V.sceneClass(s(0.12, 0.11, 0.50, 0)) === "dark", "dim frame classified dark");
  check(V.sceneClass(s(0.25, 0.24, 0.20, 0)) === "moderate", "dimly lit classified moderate");
  check(V.sceneClass(s(0.45, 0.44, 0.05, 0.02)) === "normal", "normal frame classified normal");
  check(V.sceneClass(s(0.75, 0.74, 0, 0.02)) === "bright", "bright frame classified bright");
  check(V.sceneClass(s(0.85, 0.84, 0, 0.5)) === "overexposed", "blown-out frame classified overexposed");
  // §6: a small bright object in a dark scene must NOT read as normal
  check(V.sceneClass(s(0.16, 0.04, 0.70, 0.01)) === "extremely-dark" || V.sceneClass(s(0.16, 0.04, 0.70, 0.01)) === "dark",
    "bright object in a dark scene is judged by the MEDIAN, not the mean");
  check(V.sceneClass(null) === "normal", "missing stats degrade to normal, never throw");
}

/* ============ 8. anti-flicker (§8) ============ */
console.log("\n---- 8. anti-flicker: smoothing, hysteresis, no pumping ----");
{
  const sm = V.smoother({});
  // feed a stable dark reading -> should settle on a dark class
  for (let i = 0; i < 30; i++) sm.push({ mean: 0.10, median: 0.09, blackPct: 0.55, highlightPct: 0 }, null);
  check(sm.scene === "dark" || sm.scene === "extremely-dark", "stable dark scene is adopted (got " + sm.scene + ")");

  // a single bright FLASH must not immediately flip the scene (hysteresis)
  const before = sm.scene;
  sm.push({ mean: 0.95, median: 0.94, blackPct: 0, highlightPct: 0.6 }, null);
  check(sm.scene === before, "one bright flash does NOT flip the scene class (hysteresis holds)");

  // smoothed luminance must not jump to the flash value
  check(sm.lum < 0.5, "smoothed luminance ignores a single flash (lum=" + sm.lum.toFixed(3) + ")");

  // easing must be gradual - no sudden brightness jump
  const target = V.autoParamsFor("extremely-dark", V.PRESETS.auto);
  let cur = V.params("auto", {});
  const first = sm.easeTo(target, cur);
  check(Math.abs(first.gamma - cur.gamma) <= 0.061, "one easing step is bounded (no sudden jump)");
  let steps = 0;
  while (Math.abs(cur.gamma - target.gamma) > 1e-6 && steps < 200) { cur = sm.easeTo(target, cur); steps++; }
  check(steps > 1 && steps < 200, "the transition is gradual, not instantaneous (" + steps + " steps)");

  // a sustained change IS eventually adopted (hysteresis releases)
  const sm2 = V.smoother({});
  for (let i = 0; i < 40; i++) sm2.push({ mean: 0.45, median: 0.44, blackPct: 0.05, highlightPct: 0.02 }, null);
  const after = sm2.scene;
  check(after === "normal" || after === "moderate", "a sustained change is eventually adopted (got " + after + ")");
}

/* ============ 9. filter construction + SAFETY ============ */
console.log("\n---- 9. filter construction and the caption-safety invariant ----");
{
  const p = V.params("nightvision", {});
  const css = V.cssFilter(p, {});
  check(css !== "none" && css.indexOf("url(#") >= 0, "Night Vision produces a real SVG tone-curve filter");
  check(css.indexOf("brightness(") >= 0 || css.indexOf("contrast(") >= 0, "and the brightness/contrast chain");

  const defs = V.svgDefs(p, {});
  check(defs.indexOf('type="table"') >= 0, "the SVG defs use an explicit transfer table");
  check(defs.indexOf(V.filterId(p)) >= 0, "the filter id in the CSS matches the generated <filter> id");
  check(defs.indexOf("feConvolveMatrix") < 0, "sharpening (the expensive convolve) is NOT emitted unless explicitly allowed");

  // THE critical safety invariant: the picture must never be applied to
  // #playerBox, because #capOverlay and #ctlBar are its siblings.
  const src = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
  const targetFn = src.match(/function picTargets\(\)\{[\s\S]*?\n\}/);
  const body = targetFn ? targetFn[0] : "";
  check(body.length > 0, "picTargets() exists in index.html");
  check(body.indexOf('"playerBox"') < 0, "SAFETY: picTargets() never includes #playerBox (captions + controls would be filtered)");
  check(body.indexOf('"player"') >= 0 && body.indexOf('"hlsVideo"') >= 0, "picTargets() covers the iframe and the owned video");
  check(!/#playerBox\s*\{\s*filter/.test(src), "SAFETY: no stylesheet rule puts a filter on #playerBox");
  const applyFn = src.match(/function picApply\(\)\{[\s\S]*?\n\}/);
  check(applyFn && applyFn[0].indexOf("playerBox") < 0, "SAFETY: picApply() never filters #playerBox");
}

/* ============ 10. capability honesty (§10) ============ */
console.log("\n---- 10. capability tiers are reported honestly ----");
{
  check(V.tierFor({ ownedVideo: true, frameAccess: true, cssFilter: true }) === 1, "owned video with readable frames -> Tier 1 (full)");
  check(V.tierFor({ ownedVideo: false, frameAccess: false, cssFilter: true }) === 2, "cross-origin iframe -> Tier 2 (embedded)");
  check(V.tierFor({ ownedVideo: false, frameAccess: false, cssFilter: false }) === 3, "no filter support -> Tier 3 (limited)");
  const n2 = V.compatNote(2);
  check(/NOT available/i.test(n2) && /cross-origin/i.test(n2), "Tier 2 says scene detection is NOT available and says why");
  check(!/scene detection is active/i.test(n2), "Tier 2 never claims scene detection is running");
  const n1 = V.compatNote(1);
  check(/active/i.test(n1), "Tier 1 reports adaptive detection as active");
  const src = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
  check(src.indexOf("V.compatNote(PICTURE.tier)") >= 0, "the UI renders the honest compatibility note for the current tier");
}

/* ============ 11. hostile input ============ */
console.log("\n---- 11. hostile input must not throw ----");
{
  const t = (n, f) => { try { f(); ok(n + " did not throw"); } catch (e) { bad(n + " THREW: " + e.message); } };
  t("null preset", () => V.params(null, null));
  t("unknown preset", () => V.params("does-not-exist", {}));
  t("out-of-range values", () => V.params("custom", { gamma: 999, brightness: -50, shadowRecovery: 5 }));
  t("NaN values", () => V.params("custom", { gamma: NaN, brightness: NaN }));
  t("cssFilter(null)", () => V.cssFilter(null, {}));
  t("svgDefs(null)", () => V.svgDefs(null, {}));
  t("toneCurve with no args", () => V.toneCurve({}));
  t("analyzeFrame with nulls", () => V.analyzeFrame(null, 0, 0, {}));
  t("sceneClass(undefined)", () => V.sceneClass(undefined));
  t("smoother push(null)", () => V.smoother({}).push(null, null));
  t("withStrength garbage", () => V.withStrength(V.params("auto", {}), "x"));
  const c = V.params("custom", { gamma: 999 });
  check(c.gamma <= V.RANGES.gamma.max, "out-of-range gamma is clamped to the documented maximum");
}

console.log("\n==== Video Enhancement 1.0 regression: " + pass + " passed, " + fail + " failed ====");
process.exit(fail ? 1 : 0);
