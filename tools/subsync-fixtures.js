#!/usr/bin/env node
/* Smart Subtitle Engine 3.0 — REAL-speech test fixtures.
   Generates (deterministically, seeded):
     - 40 spoken sentences (Windows SAPI, 22kHz mono 16-bit WAV) with EXACT
       ground-truth timings (sentence start = concat position, end = start +
       measured WAV duration) — genuine speech audio, known cue times.
     - A concatenated base timeline with irregular dialogue gaps.
     - SRT variants: in-sync, ±0.5s, ±5s, ±30s, drift (x1.004), wrong-file
       (different sentence rhythm), Filipino-text cross-language.
     - CAM-style noisy derivatives via FFmpeg: crowd noise + echo + muffle +
       clipping, and a "quiet dialogue" variant.
   Fixtures land in the OS temp dir (never committed); this generator IS the
   reproducible recipe. Run: node tools/subsync-fixtures.js [--outdir DIR] */
"use strict";
const fs = require("fs");
const path = require("path");
const os = require("os");
const { execFileSync } = require("child_process");

const OUT = process.argv.includes("--outdir")
  ? path.resolve(process.argv[process.argv.indexOf("--outdir") + 1])
  : path.join(os.tmpdir(), "sb-subsync-fixtures");

/* 40 sentences: varied length, everyday dialogue, deterministic order */
const SENTENCES = [
  "I told him we should leave before the storm arrives.",
  "Nobody expected the meeting to end so quietly.",
  "Where did you put the keys to the old warehouse?",
  "She said the train leaves at seven in the morning.",
  "We have been waiting here for almost three hours.",
  "This coffee tastes like it was made yesterday.",
  "Do you remember the summer we spent by the lake?",
  "The manager wants everyone in the office by nine.",
  "He never explained why he left the city so suddenly.",
  "Careful with that box, the plates inside are fragile.",
  "My brother insists that he saw someone in the garden.",
  "The letter arrived two weeks later than promised.",
  "They are rebuilding the entire bridge next spring.",
  "Honestly, I think we took the wrong road back there.",
  "Can you watch the kids while I finish this call?",
  "The old projector still works after all these years.",
  "Everyone laughed when the dog stole the sandwich.",
  "She whispered that the answer was hidden in plain sight.",
  "We should have booked the tickets a month ago.",
  "The police officer asked us to stay behind the line.",
  "Rain again. I was hoping for one clear weekend.",
  "He counted the money twice before closing the drawer.",
  "Your mother called while you were out walking.",
  "The engine sounds different ever since the repair.",
  "I left a note on the kitchen table this morning.",
  "According to the map, the village is two miles north.",
  "Somebody has been using my computer without asking.",
  "The doctor said the wound is healing nicely.",
  "Turn the music down, the neighbors are already asleep.",
  "That was the best meal I have had in months.",
  "Keep the receipt in case you need to return it.",
  "The children built a fort out of cardboard boxes.",
  "She stared at the horizon until the ship disappeared.",
  "We ran out of paint halfway through the second wall.",
  "He promised to call as soon as he landed in Paris.",
  "The classroom fell silent when the principal walked in.",
  "You never told me your sister was a pilot.",
  "The lights flickered twice and then the power died.",
  "Fetch some water, the soup is nearly ready.",
  "By the time we arrived, the gates were already closed.",
];
/* Filipino cross-language text (translated lines — timing identical, text
   different: proves alignment is language-independent) */
const FILIPINO = [
  "Sinabi ko sa kanya na umalis na bago dumating ang bagyo.",
  "Walang inaasahan na tapos ang miting nang ganoon katahimik.",
  "Saan mo nilagay ang susi ng lumang bodega?",
  "Sabi niya aalis ang tren sa iyo pito ng umaga.",
  "Halos tatlong oras na kaming naghihintay dito.",
  "Parang kahapon pa ginawa ang kape na ito.",
  "Naalala mo ba ang tag-init namin sa tabi ng lawa?",
  "Gusto ng manager na nasa opisina lahat ng tao sa iyo.",
  "Hindi niya kailanman ipinaliwanag kung bakit bigla siya umalis.",
  "Ingat ka sa kahon, marupok ang mga plato sa loob.",
  "Ayon sa kapatid ko may nakita siyang tao sa hardin.",
  "Dumating ang sulat dalawang linggo nang huli sa pangako.",
  "Buong tulay ay gugulin nila sa susunod na tagsibol.",
  "Sa totoo lang, maling daan ang nakuha natin kanina.",
  "Pwede mo bang bantayan ang mga bata habang tinatapos ko ang tawag?",
  "Gumagana pa rin ang lumang projector pagkatapos ng mga taon.",
  "Tumawa lahat nang nakawin ng aso ang sandwich.",
  "Bulong niya na ang sagot ay nasa harap lang pala namin.",
  "Dapat nag-book na sana kami ng tiket isang buwan ang nakalipas.",
  "Pinapa-stay sa likod ng linya ang pulis sa amin.",
  "Ulan na naman. Sana isa lang malinaw na weekend.",
  "Binilang niya nang dalawang beses ang pera bago isara ang drawer.",
  "Tumawag ang nanay mo habang ikaw ay naglalakad.",
  "Iba ang tunog ng makina mula nang kumpunihin ito.",
  "Naiwan ko ang nota sa lamesa ng kusina kaninang umaga.",
  "Ayon sa mapa, dalawang milya pa hilaga ang barangay.",
  "May gumagamit ng computer ko nang walang paalam.",
  "Sabi ng doktor maganda ang paggaling ng sugat.",
  "Paliwanag ang musika, tulog na ang mga kapitbahay.",
  "Iyon ang pinakamasarap na pagkain na natikman ko buong buwan.",
  "Iwan ang resibo kung sakaling kailangan mo itong ibalik.",
  "Nagtayo ang mga bata ng kuta mula sa mga karton.",
  "Tinigan niya ang horizon hanggang mawala ang barko.",
  "Naubusan kami ng pintura sa kalagitahan ng pangalawang pader.",
  "Nangako siyang tatawag paglapag niya sa Paris.",
  "Natahimik ang silid-aralan nang pumasok ang prinsipal.",
  "Hindi mo binanggit na piloto ang kapatid mo.",
  "Kumislap ang ilaw nang dalawang beses at namatay ang kuryente.",
  "Kumuha ka ng tubig, malapit nang mahanda ang sabaw.",
  "Pagdating namin, sarado na ang mga tarangkahan.",
];

/* seeded LCG — deterministic gaps */
let seed = 0x5EED;
const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;

function die(msg) { console.error("fixture-gen FAIL: " + msg); process.exit(1); }
function run(cmd, args) {
  try { return execFileSync(cmd, args, { stdio: ["ignore", "pipe", "pipe"] }); }
  catch (e) { die(cmd + " failed: " + (e.stderr ? e.stderr.toString().slice(0, 400) : e.message)); }
}

/* ---- 1. synthesize each sentence (SAPI, ONE powershell invocation) ---- */
function synth() {
  fs.mkdirSync(OUT, { recursive: true });
  const manifest = [];
  const script = ["Add-Type -AssemblyName System.Speech",
    "$s = New-Object System.Speech.Synthesis.SpeechSynthesizer",
    "$s.Rate = 0"];
  for (let i = 0; i < SENTENCES.length; i++) {
    const wav = path.join(OUT, "line" + String(i).padStart(2, "0") + ".wav");
    const txt = path.join(OUT, "line" + String(i).padStart(2, "0") + ".txt");
    fs.writeFileSync(txt, SENTENCES[i], "utf8");
    script.push(`$s.SetOutputToWaveFile(${JSON.stringify(wav)})`);
    script.push(`$s.Speak([IO.File]::ReadAllText(${JSON.stringify(txt)}))`);
  }
  script.push("$s.Dispose()");
  const ps1 = path.join(OUT, "synth-run.ps1");
  fs.writeFileSync(ps1, "\uFEFF" + script.join("\r\n"), "utf8"); // BOM so PS reads UTF-8
  try { execFileSync("powershell", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", ps1], { timeout: 240000, stdio: ["ignore", "pipe", "pipe"] }); }
  catch (e) { die("SAPI synthesis failed: " + e.message); }
  for (let i = 0; i < SENTENCES.length; i++) {
    const wav = path.join(OUT, "line" + String(i).padStart(2, "0") + ".wav");
    if (!fs.existsSync(wav)) die("missing wav " + wav);
    const size = fs.statSync(wav).size;
    if (size < 100) die("empty wav " + wav);
    // 22.05kHz 16-bit mono PCM from SAPI: duration = (size-44)/44100
    const dur = (size - 44) / 44100;
    manifest.push({ i, wav, dur, text: SENTENCES[i], fil: FILIPINO[i] });
    if (dur < 0.8 || dur > 8) die("implausible duration " + dur.toFixed(2) + "s for line " + i);
  }
  fs.writeFileSync(path.join(OUT, "manifest.json"), JSON.stringify(manifest, null, 1));
  return manifest;
}

/* ---- 2. timeline: concat with irregular gaps; ground-truth cues ----
   The SAME gap array drives both the cue timeline and the audio build -
   audio and cues are two views of one timeline (the whole point of the
   fixture). */
function timeline(manifest) {
  let t = 12.5; // lead-in silence
  const cues = [], gaps = [];
  for (const m of manifest) {
    cues.push({ s: +(t + 0.02).toFixed(3), e: +(t + m.dur - 0.02).toFixed(3), text: m.text, fil: m.fil });
    const gap = 1.1 + rnd() * 1.9; // 1.1-3.0s
    gaps.push(gap);
    t += m.dur + gap;
  }
  const total = t + 8; // tail
  fs.writeFileSync(path.join(OUT, "ground-truth.json"), JSON.stringify({ cues, total }, null, 1));
  return { cues, gaps, total };
}

/* ---- 3. concat audio: base (clean) — sentences INTERLEAVED with the gaps ---- */
function buildBase(manifest, gaps, total) {
  const items = [];
  manifest.forEach((m, i) => {
    items.push("file '" + m.wav.replace(/'/g, "'\\''") + "'");
    if (i < gaps.length) items.push("file '" + silence(+gaps[i].toFixed(3)) + "'");
  });
  const list = path.join(OUT, "concat.txt");
  fs.writeFileSync(list, items.join("\n") + "\n");
  const base = path.join(OUT, "base.wav");
  run("ffmpeg", ["-y", "-hide_banner", "-loglevel", "error",
    "-f", "concat", "-safe", "0", "-i", list,
    "-af", `adelay=${Math.round(12.5 * 1000)}|${Math.round(12.5 * 1000)},apad=whole_dur=${total.toFixed(3)}`,
    "-ar", "22050", "-ac", "1", base]);
  // 8kHz mono raw f32: exactly what the live tap captures - the browser
  // e2e injects these samples as captured blocks on machines whose audio
  // output path can't feed the tap (headless/CI/remote sessions)
  const base8k = path.join(OUT, "base-8k.f32");
  run("ffmpeg", ["-y", "-hide_banner", "-loglevel", "error", "-i", base,
    "-f", "f32le", "-ac", "1", "-ar", "8000", base8k]);
  return base;
}
const _silCache = {};
function silence(sec) {
  const key = sec.toFixed(3);
  if (!_silCache[key]) {
    _silCache[key] = path.join(OUT, "sil" + key + ".wav");
    run("ffmpeg", ["-y", "-hide_banner", "-loglevel", "error", "-f", "lavfi",
      "-i", `anullsrc=r=22050:cl=mono:d=${key}`, _silCache[key]]);
  }
  return _silCache[key];
}

/* ---- 4. CAM-style derivatives ---- */
function buildDerivs(base, total) {
  const dur = total.toFixed(3);
  const cam = path.join(OUT, "cam.wav");
  run("ffmpeg", ["-y", "-hide_banner", "-loglevel", "error",
    "-i", base,
    "-f", "lavfi", "-i", `anoisesrc=color=violet:amplitude=0.16:seed=42:d=${dur}`,
    "-f", "lavfi", "-i", `anoisesrc=color=white:amplitude=0.045:seed=7:d=${dur}`,
    "-filter_complex",
    "[0:a]volume=0.55,highpass=f=130,lowpass=f=2600[s];" +
    "[1:a]volume=0.9[crowd];[2:a]volume=0.5[hiss];" +
    "[s][crowd][hiss]amix=inputs=3:duration=first:normalize=0," +
    "aecho=0.8:0.85:70|110:0.32|0.22,volume=2.6,alimiter=limit=0.94:level=false",
    "-ar", "22050", "-ac", "1", cam]);
  const quiet = path.join(OUT, "quiet.wav");
  run("ffmpeg", ["-y", "-hide_banner", "-loglevel", "error",
    "-i", base, "-af", "volume=0.16,lowpass=f=3100,highpass=f=140",
    "-ar", "22050", "-ac", "1", quiet]);
  return { cam, quiet };
}

/* ---- 5. SRT variants ---- */
function fmtTS(t) {
  const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = Math.floor(t % 60), ms = Math.round((t - Math.floor(t)) * 1000);
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")},${String(ms).padStart(3, "0")}`;
}
function writeSrt(name, cues, textSel) {
  let out = "";
  cues.forEach((c, i) => {
    out += (i + 1) + "\n" + fmtTS(c.s) + " --> " + fmtTS(c.e) + "\n" + (textSel ? c[textSel] : c.text) + "\n\n";
  });
  const p = path.join(OUT, name);
  fs.writeFileSync(p, out);
  return p;
}
function variants(cues) {
  const shift = (d) => cues.map((c) => ({ ...c, s: c.s + d, e: c.e + d }));
  const scale = (k) => cues.map((c) => ({ ...c, s: +(c.s * k).toFixed(3), e: +(c.e * k).toFixed(3) }));
  const v = {
    "sync.srt": cues,
    "late-0.5.srt": shift(0.5),
    "early-0.5.srt": shift(-0.5),
    "late-5.srt": shift(5),
    "early-5.srt": shift(-5),
    "late-30.srt": shift(30),
    "drift-1.004.srt": scale(1.004),
    "filipino-late-0.5.srt": shift(0.5), // cross-language: text replaced below
  };
  const out = {};
  for (const [name, cs] of Object.entries(v)) {
    out[name] = writeSrt(name, cs, name.startsWith("filipino") ? "fil" : "text");
  }
  // wrong file: a DIFFERENT rhythm (2.4s lines every 6.1s) — must be refused
  let t = 14.0;
  const wrong = [];
  for (let i = 0; i < 34; i++) { wrong.push({ s: +t.toFixed(3), e: +(t + 2.4).toFixed(3), text: SENTENCES[(i * 7) % SENTENCES.length] }); t += 6.1; }
  out["wrong-file.srt"] = writeSrt("wrong-file.srt", wrong);
  return out;
}

/* ---- main ---- */
const manifest = synth();
const { cues, gaps, total } = timeline(manifest);
const base = buildBase(manifest, gaps, total);
const derivs = buildDerivs(base, total);
const srts = variants(cues);
console.log("fixtures ready in " + OUT);
console.log("base=" + base + " cam=" + derivs.cam + " quiet=" + derivs.quiet);
console.log("total=" + total.toFixed(1) + "s cues=" + cues.length);
for (const k of Object.keys(srts)) console.log("  " + k);
module.exports = { OUT };
