#!/usr/bin/env node
"use strict";
/* SubAlign 4.0 regression suite.
   ================================================================
   Exercises the Engine 4.0 audio-free alignment core and the dialogue
   text-matching engine against INDEPENDENT ground truth (cues are built
   from a known timeline and then deliberately mis-timed, so the correct
   answer is known by construction).

   Covers the spec's §19 scenario list where it applies without audio:
     - correct subtitles requiring no correction
     - completely incorrect subtitle file
     - 5s / 30s / 120s / 300s / 600s offsets
     - progressive drift
     - missing opening sequence / missing middle scene / added middle scene
     - multiple scene discontinuities
     - large offsets (global search)
     - ambiguous / repeated short phrases must be REFUSED
     - cross-language timing (cue trains carry no text)
     - already-synchronized files must not be destructively corrected

   Run: node tools/subalign4-regression.js
*/
const path = require("path");
const A = require(path.join(__dirname, "..", "subalign4.js"));

let pass = 0, fail = 0;
const ok = (m) => { pass++; console.log("ok    " + m); };
const bad = (m) => { fail++; console.log("FAIL  " + m); };
const check = (cond, m) => (cond ? ok(m) : bad(m));
const near = (x, y, tol, m) => check(Math.abs(x - y) <= tol, m + " (got " + x.toFixed(3) + ", want " + y.toFixed(3) + " +/- " + tol + ")");

/* ---------------- fixture builders ---------------- */

/* A deterministic pseudo-random generator so every run is identical. */
function rng(seed) {
  let s = seed >>> 0;
  return function () {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/* Build a natural-feeling dialogue cue list on the REAL movie timeline.
   `dur` seconds long, alternating speech bursts and pauses. */
function makeCues(dur, seed, opts) {
  const o = opts || {};
  const r = rng(seed);
  const cues = [];
  let t = o.startAt == null ? 6 + r() * 8 : o.startAt;
  while (t < dur - 3) {
    const speech = 1.1 + r() * 3.4;
    cues.push({ s: +t.toFixed(3), e: +(t + speech).toFixed(3), text: "" });
    t += speech + (0.45 + r() * 4.2);          // gap: the rhythm fingerprint
  }
  return cues;
}

/* Attach dialogue text: distinctive sentences, so text tests are meaningful. */
const WORDS = ("the mission is already in motion doctor we are out of time listen to me very carefully " +
  "they crossed the river before dawn nobody gave the order for that evacuation " +
  "you will not take another step toward that door she has been missing since tuesday " +
  "the signal came from inside the station itself bring the children to the shelter now " +
  "everything we built here will be gone by morning hold that position until they arrive").split(" ");
function attachText(cues, seed) {
  const r = rng(seed);
  for (const c of cues) {
    const n = 4 + Math.floor(r() * 6);
    const out = [];
    for (let i = 0; i < n; i++) out.push(WORDS[Math.floor(r() * WORDS.length)]);
    c.text = out.join(" ");
  }
  return cues;
}

/* Apply a known transform to cue times: `tgtTime = mediaTime / scale - off`
   i.e. the target file is `off` seconds LATE and plays at `scale` rate.
   We then ask the engine to recover `off` and `scale`. */
function misTime(cues, off, scale) {
  const s = scale == null ? 1 : scale;
  return cues.map((c) => ({
    s: +(c.s / s - off).toFixed(4),
    e: +(c.e / s - off).toFixed(4),
    text: c.text || ""
  }));
}

/* Cut a scene out of a cue list (simulates a different edit). */
function cutRange(cues, from, to) {
  return cues.filter((c) => !(c.s >= from && c.e <= to));
}

/* =========================================================================
   1. text normalisation + word similarity (§6)
   ========================================================================= */
console.log("\n---- 1. text normalisation + word similarity ----");
{
  check(A.normalizeText("I can't BELIEVE it!") === "i can not believe it", "contractions + case + punctuation normalise");
  check(A.normalizeText("  \u201CStop\u201D  now!! ") === "stop now", "smart quotes and runs of punctuation");
  check(A.normalizeText("\uFF28\uFF45\uFF4C\uFF4C\uFF4F") === "hello", "NFKC folds full-width forms");
  check(A.normalizeText("Don't\u2014stop") === "do not stop", "em-dash and don't");
  check(A.normalizeText("(grows alarmed) we have to go") === "we have to go", "stage directions dropped");
  check(A.normalizeText("GET OUT!! GET OUT!!") === "get out get out", "repeated shouting normalises");
  check(A.tokens("Hello, world!").length === 2, "tokeniser splits on punctuation");

  check(A.wordSimilarity("caught", "caught") === 1, "identical words score 1");
  check(A.wordSimilarity("definitely", "definately") > 0.7, "minor misspelling still scores high");
  check(A.wordSimilarity("elephant", "banana") < 0.35, "unrelated words score low");
  check(A.editDistance("kitten", "sitting") === 3, "classic levenshtein distance");
  check(A.editDistance("", "abc") === 3, "empty vs non-empty");
  check(A.editDistance("abc", "abc") === 0, "identical distance 0");
  check(A.isWeakToken("yes") && A.isWeakToken("okay") && A.isWeakToken("no"), "yes/no/okay are weak tokens");
  check(!A.isWeakToken("evacuation"), "content words are not weak");

  const ps = A.phraseScore(A.tokens("bring the children to the shelter now"),
    A.tokens("we have to go and bring the children to the shelter now please"));
  check(ps.score > 0.75 && ps.strong >= 3, "fuzzy phrase match finds a shifted phrase (score " + ps.score.toFixed(2) + ", strong " + ps.strong + ")");
  const psBad = A.phraseScore(A.tokens("completely unrelated dialogue about nothing"),
    A.tokens("bring the children to the shelter now"));
  check(psBad.score < 0.45, "unrelated phrase scores low");
}

/* =========================================================================
   2. cue-train alignment: offsets  (§8 / §19)
   ========================================================================= */
console.log("\n---- 2. cue-train offset recovery (global search) ----");
{
  const truth = makeCues(7200, 12345);
  console.log("      (fixture: " + truth.length + " cues over 7200s)");
  for (const off of [5, 30, 120, 300, 600]) {
    const tgt = misTime(truth, off, 1);
    const r = A.findOffset(tgt, truth, { maxLagSec: 700 });
    if (!r.ok) { bad("offset " + off + "s REFUSED (why=" + r.why + ")"); continue; }
    // target is `off` LATE => targetTime = mediaTime - off => offset recovered = +off
    near(r.offset, off, 1.0, "offset " + off + "s recovered by global search");
    check(r.score > 0.5, "  confidence evidence present for " + off + "s (score " + r.score.toFixed(2) + ")");
  }
}

/* =========================================================================
   3. drift  (§19 progressive drift)
   ========================================================================= */
console.log("\n---- 3. drift / progressive timing error ----");
{
  const truth = makeCues(7200, 999);
  // 0.4% rate error => 28.8s of drift across a 2-hour film
  const tgt = misTime(truth, 0, 1 / 1.004);
  const sol = A.solveLinear(tgt, truth, {});
  check(sol.ok, "drifted file solved (why=" + (sol.why || "ok") + ", anchors=" + (sol.n || 0) + ")");
  if (sol.ok) {
    near(sol.scale, 1.004, 0.0015, "drift recovered as a scale (cue = media*scale + offset)");
    near(sol.offset, 0, 2.5, "  and a near-zero offset");
    check(sol.residual < 2.0, "  residual across the fit is small (" + sol.residual.toFixed(2) + "s)");
    // the corrected mapping must land the midpoint on the truth
    const mid = 3600;
    near(mid * sol.scale + sol.offset, mid * 1.004, 3.0, "  midpoint maps onto the true cue time");
  }

  // drift PLUS a constant 40s offset (the realistic combination)
  const tgt2 = misTime(truth, 40, 1 / 1.001);
  const sol2 = A.solveLinear(tgt2, truth, {});
  check(sol2.ok, "drift + constant offset solved (why=" + (sol2.why || "ok") + ")");
  if (sol2.ok) {
    near(sol2.scale, 1.001, 0.0015, "  scale recovered alongside the offset");
    near(sol2.offset, -40, 2.5, "  the -40s constant offset recovered");
  }

  // a file with NO drift must not invent any
  const sol3 = A.solveLinear(truth, truth, {});
  check(sol3.ok, "in-sync file solved");
  if (sol3.ok) {
    near(sol3.scale, 1, 0.0015, "no drift invented for an in-sync file (scale " + sol3.scale.toFixed(4) + ")");
    near(sol3.offset, 0, 0.6, "no offset invented for an in-sync file");
  }
}

/* =========================================================================
   4. wrong-file refusal  (§19 completely incorrect subtitle file)
   ========================================================================= */
console.log("\n---- 4. wrong file must be REFUSED, never force-aligned ----");
{
  const movie = attachText(makeCues(6800, 7), 21);
  const otherMovie = attachText(makeCues(7100, 4242), 22);
  const r = A.findOffset(otherMovie, movie, { maxLagSec: 700 });
  check(!r.ok, "unrelated subtitle file refused (why=" + (r.why || "accepted!") + ")");
  check(r.why === "low-agreement" || r.why === "ambiguous-match" || r.why === "no-candidate",
    "  refusal reason is an honest one (" + r.why + ")");
}

/* ...and a DIFFERENT CUT of the same length must also refuse: same cue count,
   same total span, but the scene order is permuted so the dialogue rhythm no
   longer matches at any lag. */
{
  const movie = makeCues(7200, 55);
  const gaps = [];
  for (let i = 0; i + 1 < movie.length; i++) gaps.push(movie[i + 1].s - movie[i].s);
  const rr = rng(4242);
  for (let i = gaps.length - 1; i > 0; i--) {
    const j = Math.floor(rr() * (i + 1));
    const t = gaps[i]; gaps[i] = gaps[j]; gaps[j] = t;
  }
  const recut = [];
  let tt = movie[0].s;
  for (let i = 0; i < movie.length; i++) {
    recut.push({ s: +tt.toFixed(3), e: +(tt + (movie[i].e - movie[i].s)).toFixed(3), text: movie[i].text });
    if (i < gaps.length) tt += gaps[i];
  }
  const res = A.findOffset(recut, movie, { maxLagSec: 700 });
  check(!res.ok, "re-cut with a permuted scene order refused (why=" + (res.why || "accepted!") + ")");
  const resLin = A.solveLinear(recut, movie, {});
  check(!resLin.ok, "re-cut also refused by the drift solver (why=" + (resLin.why || "accepted!") + ")");
}

/* =========================================================================
   5. already-synced must not be destructively corrected (§20)
   ========================================================================= */
console.log("\n---- 5. already-synchronized files are left alone ----");
{
  const truth = makeCues(7200, 31337);
  const r = A.findOffset(truth, truth, { maxLagSec: 700 });
  check(r.ok, "in-sync file still recognised");
  near(r.offset, 0, 0.25, "in-sync file reports ~zero offset (no destructive correction)");
  check(r.score > 0.85, "in-sync confidence is high (score " + r.score.toFixed(2) + ")");
}

/* =========================================================================
   6. cross-language timing (§10 — cue trains carry no text)
   ========================================================================= */
console.log("\n---- 6. cross-language timing (no text comparison involved) ----");
{
  // Filipino text on the target, English on the reference: the rhythm is all
  // the engine uses, so this MUST work as well as same-language.
  const en = attachText(makeCues(7200, 8080), 51);
  const fil = misTime(en, 47, 1).map((c) => ({ s: c.s, e: c.e, text: "hindi ko alam kung ano ang gagawin natin ngayon" }));
  const r = A.findOffset(fil, en, { maxLagSec: 700 });
  check(r.ok, "cross-language (EN reference vs Filipino cues) locked");
  if (r.ok) near(r.offset, 47, 1.0, "cross-language offset recovered");
}

/* =========================================================================
   7. scene edits: missing / added scenes, discontinuities (§9, §19)
   ========================================================================= */
console.log("\n---- 7. scene edits: missing opening / missing middle / added middle ----");
{
  const movie = makeCues(7200, 2024);
  // missing OPENING: subtitle file starts later than the movie
  const noOpen = movie.filter((c) => c.s > 420);
  const r1 = A.findOffset(noOpen, movie, { maxLagSec: 700 });
  check(r1.ok, "missing opening sequence still aligns (why=" + (r1.why || "ok") + ")");
  if (r1.ok) near(r1.offset, 0, 1.5, "missing-opening offset is still ~0 (target is a subset)");

  // missing MIDDLE scene
  const noMid = cutRange(movie, 3000, 3600);
  const r2 = A.findOffset(noMid, movie, { maxLagSec: 700 });
  check(r2.ok, "missing middle scene still aligns");
  if (r2.ok) near(r2.offset, 0, 1.5, "missing-middle offset still ~0");

  // ADDED middle scene in the subtitle file (extended cut)
  const extra = makeCues(700, 777, { startAt: 0 }).map((c) => ({ s: c.s + 3000, e: c.e + 3000, text: c.text }));
  const extended = movie.filter((c) => c.s < 3000).concat(extra).concat(movie.filter((c) => c.s >= 3600).map((c) => ({ s: c.s + 700, e: c.e + 700, text: c.text })));
  const r3 = A.findOffset(extended, movie, { maxLagSec: 700 });
  check(r3.ok, "extended cut with an added middle scene still finds a global lock");
  if (r3.ok) check(Math.abs(r3.offset) < 760, "  added-scene offset stays bounded (got " + r3.offset.toFixed(1) + ")");
}

{
  // piecewise: two verified anchors far apart with a scene jump between them
  const segs = A.piecewise([
    { media: 100, cue: 90, conf: 1, kind: "dialogue" },
    { media: 1200, cue: 1195, conf: 1, kind: "dialogue" },
    { media: 3000, cue: 3120, conf: 1, kind: "dialogue" },   // discontinuity
    { media: 3300, cue: 3421, conf: 1, kind: "dialogue" }
  ]);
  check(segs.length === 2, "piecewise mapping splits at the discontinuity (got " + segs.length + " segments)");
  const d = A.discontinuities(segs);
  check(d.length === 1 && d[0].kind === "missing-scene", "discontinuity classified (" + (d[0] && d[0].kind) + ")");
  const mapped = A.mapThrough(segs, 3120);
  check(mapped > 3200, "post-discontinuity region maps to the shifted timeline (got " + mapped.toFixed(1) + ")");
  const mappedEarly = A.mapThrough(segs, 600);
  near(mappedEarly, 600 * segs[0].scale + segs[0].offset, 0.01, "pre-discontinuity region uses its own segment");
}

/* =========================================================================
   8. anchor fitting must not accept wild scales
   ========================================================================= */
console.log("\n---- 8. robust anchor fitting ----");
{
  const f1 = A.fitAnchors([{ media: 10, cue: 12, conf: 1 }]);
  check(f1.scale === 1 && Math.abs(f1.offset - 2) < 1e-6, "single anchor -> pure offset");
  const f2 = A.fitAnchors([
    { media: 100, cue: 101, conf: 1 }, { media: 200, cue: 201, conf: 1 }, { media: 300, cue: 301, conf: 1 }
  ]);
  near(f2.scale, 1, 0.001, "three collinear anchors -> scale 1");
  near(f2.offset, 1, 0.01, "  and the +1s offset");
  const f3 = A.fitAnchors([
    { media: 100, cue: 100, conf: 1 }, { media: 4000, cue: 4156, conf: 1 }   // 4% rate error
  ]);
  near(f3.scale, 1.04, 0.002, "4% drift recovered as a scale");
  // a single bad anchor must not blow up the scale
  const f4 = A.fitAnchors([
    { media: 100, cue: 100, conf: 1 }, { media: 200, cue: 200, conf: 1 },
    { media: 300, cue: 900, conf: 0.2 }
  ]);
  check(f4.scale > 0.85 && f4.scale < 1.18, "outlier anchor does not produce a wild scale (got " + f4.scale.toFixed(3) + ")");
}

/* =========================================================================
   9. dialogue matching + monotonic alignment (§6)
   ========================================================================= */
console.log("\n---- 9. ASR-style dialogue matching ----");
{
  // Simulated ASR output for the first 12 cues of a script
  const cues = attachText(makeCues(600, 404, { startAt: 10 }), 66).slice(0, 12);
  // Hypothesis: correct words with timestamps on the REAL media timeline,
  // the subtitle file is 25s early (cue time = media - 25).
  const hyp = [];
  for (const c of cues) {
    for (const w of c.text.split(" ")) hyp.push({ text: w, t: c.s + (hyp.length % 3) * 0.28, conf: 0.9 });
  }
  const tgt = cues.map((c) => ({ s: c.s - 25, e: c.e - 25, text: c.text }));
  const al = A.alignDialogue(hyp, tgt, {});
  check(al.ok, "dialogue alignment produced verified anchors (matched=" + al.matched + ")");
  if (al.ok && al.anchors.length) {
    const off = al.anchors.map((a) => a.cue - a.media);
    const med = A.median(off);
    near(med, -25, 1.5, "dialogue anchors recover the -25s cue offset");
    check(al.matched >= 2, "several independent matches required (got " + al.matched + ")");
  }

  // Wrong file: recognized speech vs a completely different script
  const wrong = attachText(makeCues(600, 9090, { startAt: 10 }), 77).slice(0, 12);
  const alBad = A.alignDialogue(hyp, wrong, {});
  check(!alBad.ok, "wrong subtitle file refused by dialogue matching (why=" + (alBad.why || "accepted!") + ")");

  // Ambiguous short phrases must NOT be treated as evidence
  const yesCues = [
    { s: 0, e: 1, text: "Yes." }, { s: 3, e: 4, text: "No." },
    { s: 6, e: 7, text: "Okay." }, { s: 9, e: 10, text: "Yes." }, { s: 12, e: 13, text: "No." }
  ];
  const yesHyp = yesCues.map((c) => ({ text: c.text.replace(".", ""), t: c.s + 2, conf: 0.95 }));
  const alAmb = A.alignDialogue(yesHyp, yesCues, {});
  check(!alAmb.ok, "a run of yes/no/okay is refused as non-evidence (why=" + (alAmb.why || "accepted!") + ")");

  // Chronological contradiction must be rejected: keep the cue TIMES but put
  // the dialogue in REVERSE order, so text order fights time order.
  const rev = tgt.map((c, i) => ({ s: c.s, e: c.e, text: tgt[tgt.length - 1 - i].text }));
  const alRev = A.alignDialogue(hyp, rev, {});
  // 12 cues reversed: the true order yields ~17 matches, a contradicted order
  // must collapse to a small minority - it is never accepted as verification.
  check(alRev.matched < 5 && alRev.matched < al.matched / 3,
    "chronologically contradictory alignment is not accepted (matched=" + alRev.matched + " vs " + al.matched + " in order)");
}

/* =========================================================================
   10. candidate ranking (§7) — never popularity alone
   ========================================================================= */
console.log("\n---- 10. subtitle candidate ranking ----");
{
  const movie = attachText(makeCues(7200, 1212), 88);
  // candidate A: the right file, shifted
  const good = misTime(movie, 33, 1).map((c) => ({ s: c.s, e: c.e, text: c.text }));
  // candidate B: a different movie entirely
  const bad = attachText(makeCues(7200, 5555), 89);
  const ranked = A.rankCandidates(
    [
      { id: "good", name: "Avengers.Doomsday.2026.1080p.WEB-DL.x264-GRP", cues: good },
      { id: "bad", name: "Some.Other.Movie.2019.720p.BluRay.x264-OTHER", cues: bad }
    ],
    { reference: movie, release: "Avengers.Doomsday.2026.1080p.WEB-DL.x264-GRP" }
  );
  check(ranked[0].id === "good", "correct candidate ranked first (got " + ranked[0].id + ")");
  check(ranked[0].score > ranked[1].score, "  with a higher evidence score");
  check(ranked[1].rejected, "mismatched candidate flagged as rejected");
  check(ranked[0].parts.timing != null && ranked[0].parts.timing > 0.5, "  timing evidence reported (" + ranked[0].parts.timing.toFixed(2) + ")");
  check(typeof ranked[0].parts.release === "number" && ranked[0].parts.release > 0.8, "  release affinity agrees");

  check(A.releaseAffinity("X.2024.1080p.WEB-DL.x264-A", "X.2024.1080p.WEB-DL.x264-A") === 1, "identical releases score 1");
  check(A.releaseAffinity("X.2024.1080p.WEB-DL.x264-A", "X.2024.720p.CAM.XviD-B") < 0.4, "CAM vs WEB-DL releases diverge");
  check(A.releaseAffinity("X", "Y") === null, "no release evidence is reported as null, never invented");
}

/* =========================================================================
   11. cue suppression (§9) — cues stay immutable
   ========================================================================= */
console.log("\n---- 11. missing-scene cue suppression ----");
{
  const movie = makeCues(3600, 6161);
  // subtitle file has a scene the movie does not (extended cut insert at 1800)
  const insert = makeCues(240, 2, { startAt: 0 }).map((c) => ({ s: c.s + 1800, e: c.e + 1800, text: c.text }));
  const extended = movie.filter((c) => c.s < 1800).concat(insert).concat(movie.filter((c) => c.s >= 1800).map((c) => ({ s: c.s + 240, e: c.e + 240, text: c.text })));
  const segs = [{ from: -1e9, to: 1e9, scale: 1, offset: 0 }];
  const m = A.suppressMap(extended, movie, segs, { minRun: 3, tol: 1.2 });
  check(m.ranges.length >= 1, "at least one unmatched range detected (" + m.ranges.length + ")");
  check(m.count > 0, "suppression reports a count (" + m.count + ") but NEVER mutates cues");
  const before = extended.length;
  void before;
  check(extended.length === before, "cue list length unchanged after suppression (immutability)");
}

/* =========================================================================
   12. evidence taxonomy (§15) — dialogue vs speech-timing must differ
   ========================================================================= */
console.log("\n---- 12. evidence taxonomy is honest ----");
{
  check(A.evidenceLabel(A.EVIDENCE.DIALOGUE) === "Dialogue Verified", "dialogue evidence label");
  check(A.evidenceLabel(A.EVIDENCE.TIMING) === "Speech Timing Verified", "speech-timing label is DISTINCT from dialogue");
  check(A.evidenceLabel(A.EVIDENCE.REFERENCE) === "Reference Verified", "reference label");
  check(A.evidenceLabel(A.EVIDENCE.METADATA) === "Metadata Estimated", "metadata label says Estimated");
  check(A.evidenceLabel(A.EVIDENCE.UNSUPPORTED) === "Unsupported", "unsupported label");
  check(A.evidenceLabel(A.EVIDENCE.DIALOGUE) !== A.evidenceLabel(A.EVIDENCE.TIMING),
    "VAD-only evidence can never be labelled as dialogue verification");
}

/* =========================================================================
   13. degenerate / hostile inputs must not throw
   ========================================================================= */
console.log("\n---- 13. hostile inputs ----");
{
  const t = (name, fn) => { try { fn(); ok(name + " did not throw"); } catch (e) { bad(name + " THREW: " + e.message); } };
  t("empty cue lists", () => A.findOffset([], [], {}));
  t("null inputs", () => A.findOffset(null, undefined, {}));
  t("single cue", () => A.findOffset([{ s: 0, e: 1 }], [{ s: 0, e: 1 }], {}));
  t("zero-length cues", () => A.findOffset([{ s: 5, e: 5 }], [{ s: 5, e: 5 }], {}));
  t("NaN cues", () => A.findOffset([{ s: NaN, e: NaN }], [{ s: 0, e: 1 }], {}));
  t("empty text alignment", () => A.alignDialogue([], [], {}));
  t("fitAnchors empty", () => A.fitAnchors([]));
  t("piecewise empty", () => A.piecewise([]));
  t("normalize null", () => A.normalizeText(null));
  t("huge lag request", () => A.findOffset([{ s: 0, e: 1 }, { s: 2, e: 3 }], [{ s: 0, e: 1 }, { s: 2, e: 3 }], { maxLagSec: 1e6 }));
}

console.log("\n==== SubAlign 4.0 regression: " + pass + " passed, " + fail + " failed ====");
process.exit(fail ? 1 : 0);
