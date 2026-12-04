#!/usr/bin/env node
/* Smart Subtitle & Audio Sync — deterministic regression suite.
   Drives the REAL subtitle engine (parseSubs/decodeSubBytes/toSecs/
   subMapTime/subMapCore/subCalOne/subCalTwo/subSyncNudge/capNow/paintCaps)
   from the real index.html in headless Edge with known-timestamp fixtures.

   Covers the brief's §40 matrix: timing mathematics (1-10), parsing &
   encoding (27-36), rendering (16/33), clock behavior (45-57 subset),
   security (73), and the never-play-commands contract (45/46).
   Exit 0 = all pass. */
"use strict";
const http = require("http");
const fs = require("fs");
const path = require("path");
const os = require("os");
const { spawn } = require("child_process");

const ROOT = path.join(__dirname, "..");
const PORT = 8797;
const EDGE = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
if (!fs.existsSync(EDGE)) { console.log("no headless Edge"); process.exit(1); }

const DRIVER = `<!DOCTYPE html><html><head><meta charset="utf-8"></head><body>
<div id="results"></div>
<iframe id="app" src="/index.html?calm=1" style="width:1280px;height:800px"></iframe>
<script>
(function(){
  var out = document.getElementById('results');
  function line(t){ var d = document.createElement('div'); d.setAttribute('data-verdict', t); d.textContent = t; out.appendChild(d); }
  var fr = document.getElementById('app');
  fr.addEventListener('load', function(){
    setTimeout(function(){
      var win = fr.contentWindow;
      try {
        var res = win.eval('(' + (async function(){
          var R = [];
          function t(name, ok, detail){ R.push((ok ? 'PASS ' : 'FAIL ') + name + (detail ? ' :: ' + detail : '')); }
          try {
            mirror = "cinesrc"; subsOn = true; subSource = "ours";
            document.getElementById("watchView").classList.remove("hidden");
            // ============ TIMING MATHEMATICS (brief 40.1-10) ============
            SUB.sync = { offset: 0, scale: 1, segments: [], verifiedBy: "none", label: "Timing Unverified", fileId: "", fp: "", anchors: [], evidence: 0 };
            subFile = { cues: [{ s: 10, e: 12, text: "line" }], pos: "bottom", offset: 0 };
            // 1. correct original timing
            t("math: identity mapping", Math.abs(subMapTime(10) - 10) < 1e-9, "subMapTime(10)=" + subMapTime(10));
            // 2. positive offset = LATER (10-12 -> 13-15 with +3)
            SUB.sync.offset = 3;
            t("math: positive offset appears LATER", Math.abs(subMapTime(10) - 13) < 1e-9 && Math.abs(subMapTime(12) - 15) < 1e-9, "10->" + subMapTime(10) + " 12->" + subMapTime(12));
            // 3. negative offset = EARLIER (7-9 with -3)
            SUB.sync.offset = -3;
            t("math: negative offset appears EARLIER", Math.abs(subMapTime(10) - 7) < 1e-9 && Math.abs(subMapTime(12) - 9) < 1e-9);
            // 4. sub-second offset
            SUB.sync.offset = 0.25;
            t("math: sub-second offset exact", Math.abs(subMapTime(10) - 10.25) < 1e-9);
            // 5. large offset
            SUB.sync.offset = 120;
            t("math: large offset exact", Math.abs(subMapTime(600) - 720) < 1e-9);
            // 6. progressive drift (scale)
            SUB.sync.offset = 0; SUB.sync.scale = 1.01;
            t("math: linear drift scale applied exactly once", Math.abs(subMapTime(1000) - 1010) < 1e-9);
            // 7. frame-rate relationship (25/23.976)
            SUB.sync.scale = 25 / 23.976;
            t("math: frame-rate scale exact", Math.abs(subMapTime(239.76) - 250) < 0.01);
            // 10. mapping DIRECTION: apply at lookup, cues immutable
            const before = subFile.cues[0].s;
            SUB.sync.scale = 1; SUB.sync.offset = 3;
            const m = subMapTime(subFile.cues[0].s);
            t("math: cues immutable + forward map at lookup (applied ONCE)", before === 10 && Math.abs(m - 13) < 1e-9 && Math.abs(subMapTime(10) - 13) < 1e-9);
            // manual file offset rides ON TOP (exactly once)
            subFile.offset = 2;
            t("math: manual offset on top of engine offset (both once)", Math.abs(subMapTime(10) - 15) < 1e-9);
            subFile.offset = 0; SUB.sync.offset = 0;
            // 8. segmented correction (two segments with a timeline cut)
            SUB.sync.segments = [
              { from: 0, to: 100, scale: 1, offset: 0 },
              { from: 100, to: 1000, scale: 1, offset: 30 }, // +30s cut after 100
            ];
            t("math: segmented correction applies per segment", Math.abs(subMapTime(50) - 50) < 1e-9 && Math.abs(subMapTime(150) - 180) < 1e-9);
            // 9. manual offset combined with segmented
            subFile.offset = 1;
            t("math: manual + segmented combine correctly", Math.abs(subMapTime(150) - 181) < 1e-9);
            subFile.offset = 0; SUB.sync.segments = [];
            // calibration: single anchor (Sync This Line) - the cue ON SCREEN now
            pState.cur = 20; pState.paused = true; window._capClock = null;
            subFile = { cues: [{ s: 30, e: 32, text: "spoken now" }], pos: "bottom", offset: 0 };
            SUB.sync = { offset: 0, scale: 1, segments: [], verifiedBy: "none", label: "x", fileId: "", fp: "", anchors: [], evidence: 0 };
            // no cue on screen at t=20 (cue at 30) -> calibration refuses
            subCalOne();
            t("cal: refuses with no line on screen", SUB.sync.anchors.length === 0);
            pState.cur = 31; // inside the mapped cue window
            subCalOne();
            t("cal: single anchor zeroes the visible line", SUB.sync.anchors.length === 1 && Math.abs(subMapTime(30) - 31) < 0.01, "map30=" + subMapTime(30));
            // drift: two anchors far apart -> scale+offset fit
            SUB.sync.anchors = [
              { cue: 60, wall: 61 },   // +1s at 60
              { cue: 600, wall: 603 }, // +3s at 600 => drift
            ];
            subCalTwo();
            t("cal: two anchors fit drift (scale+offset)", Math.abs(subMapTime(60) - 61) < 0.01 && Math.abs(subMapTime(600) - 603) < 0.01, "scale=" + SUB.sync.scale.toFixed(5));
            t("cal: fit stays monotonic", subMapTime(100) < subMapTime(200));
            // reject absurd anchors
            SUB.sync.anchors = [{ cue: 10, wall: 10 }, { cue: 20, wall: 120 }];
            const scBefore = SUB.sync.scale;
            subCalTwo();
            t("cal: absurd anchors rejected (keeps prior fit)", SUB.sync.anchors.length === 1);
            // ============ PARSING & ENCODING (brief 40.27-36) ============
            // 27. SRT
            const srt = "1\\n00:00:01,000 --> 00:00:03,000\\nHello there.\\n\\n2\\n00:00:04,500 --> 00:00:06,000\\nSecond line.\\n";
            let cues = parseSubs(srt);
            t("parse: SRT", cues.length === 2 && Math.abs(cues[0].s - 1) < 1e-6 && cues[0].text === "Hello there.");
            // 28. WebVTT
            const vtt = "WEBVTT\\n\\n00:01.000 --> 00:03.000 align:start\\nVTT line\\n\\nNOTE a note\\n\\n00:04.000 --> 00:05.000\\nMore\\n";
            cues = parseSubs(vtt);
            t("parse: WebVTT (settings + NOTE tolerated)", cues.length === 2 && cues[0].text === "VTT line");
            // 29. ASS/SSA
            const ass = "[Script Info]\\nTitle: t\\n[Events]\\nFormat: Layer, Start, End, Style, Name, L, R, V, Effect, Text\\nDialogue: 0,0:00:01.50,0:00:03.25,Default,,0,0,0,,{\\\\an8}Hi, there\\\\NSecond line\\nDialogue: 0,0:00:05.00,0:00:07.00,Default,,0,0,0,,Plain\\n";
            cues = parseSubs(ass);
            t("parse: ASS/SSA (overrides stripped, \\\\N honored, commas kept)", cues.length === 2 && cues[0].text.indexOf("Hi, there") === 0 && cues[0].text.indexOf("Second line") > 0 && cues[0].text.indexOf("{") < 0);
            // 30. UTF-8 BOM
            cues = parseSubs("\\uFEFF1\\n00:00:01,000 --> 00:00:02,000\\nBOM ok\\n");
            t("parse: UTF-8 BOM stripped", cues.length === 1 && cues[0].text === "BOM ok");
            // 31. UTF-16 LE (real bytes through decodeSubBytes)
            const u16 = "1\\n00:00:01,000 --> 00:00:02,000\\nUTF16 line\\n";
            const bytes = new Uint8Array(2 + u16.length * 2);
            bytes[0] = 0xFF; bytes[1] = 0xFE;
            for (let i = 0; i < u16.length; i++) { bytes[2 + i * 2] = u16.charCodeAt(i) & 0xFF; bytes[3 + i * 2] = u16.charCodeAt(i) >> 8; }
            const decoded = decodeSubBytes(bytes.buffer);
            cues = parseSubs(decoded);
            t("parse: UTF-16 LE decoded (BOM sniffed)", cues.length === 1 && cues[0].text === "UTF16 line");
            // 32. multilingual content survives
            cues = parseSubs("1\\n00:00:01,000 --> 00:00:02,000\\n日本語のテキスト\\n\\n2\\n00:00:03,000 --> 00:00:04,000\\n한국어 텍스트\\n\\n3\\n00:00:05,000 --> 00:00:06,000\\nالعربية النص\\n");
            t("parse: CJK + Hangul + RTL preserved", cues.length === 3 && cues[0].text === "日本語のテキスト" && cues[1].text === "한국어 텍스트" && cues[2].text === "العربية النص");
            // 33. overlapping cues preserved as separate cues
            cues = parseSubs("1\\n00:00:01,000 --> 00:00:05,000\\nSpeaker A long line\\n\\n2\\n00:00:02,000 --> 00:00:03,000\\nSpeaker B interjects\\n");
            t("parse: overlapping cues kept", cues.length === 2);
            // 34. malformed timestamps tolerated (bad cue dropped, rest kept)
            cues = parseSubs("1\\nnot-a-time --> also-bad\\nBad\\n\\n2\\n00:00:03,000 --> 00:00:04,000\\nGood\\n");
            t("parse: malformed timestamps dropped safely", cues.length === 1 && cues[0].text === "Good");
            // 35. empty file
            t("parse: empty input -> no cues, no throw", parseSubs("").length === 0);
            // 36. large file (10k)
            let big = "";
            for (let i = 0; i < 10000; i++) big += (i + 1) + "\\n00:00:01,000 --> 00:00:02,000\\nCue " + i + "\\n\\n";
            const tb = Date.now();
            const bigCues = parseSubs(big);
            t("parse: 10k cues parsed and sorted", bigCues.length === 10000 && bigCues[0].s <= bigCues[bigCues.length - 1].s, (Date.now() - tb) + "ms");
            // ============ RENDERING (brief 40.16/33) ============
            subFile = { cues: [
              { s: 10, e: 14, text: "Speaker A talks here" },
              { s: 11, e: 13, text: "Speaker B overlaps" },
            ], pos: "bottom", offset: 0 };
            SUB.sync = { offset: 0, scale: 1, segments: [], verifiedBy: "none", label: "x", fileId: "", fp: "", anchors: [], evidence: 0 };
            pState.cur = 12; pState.paused = true; window._capClock = null;
            paintCaps(true);
            const ov = document.getElementById("capOverlay");
            const html1 = ov.innerHTML;
            t("render: overlapping cues BOTH shown (multi-speaker)", html1.indexOf("Speaker A") >= 0 && html1.indexOf("Speaker B") >= 0);
            // ============ SECURITY (brief 40.73) ============
            subFile = { cues: [{ s: 10, e: 14, text: '<img src=x onerror=window.__xss=1><script>window.__xss2=1<\\/script>{\\\\an8}safe' }], pos: "bottom", offset: 0 };
            pState.cur = 11; window._capClock = null;
            paintCaps(true);
            const html2 = ov.innerHTML;
            t("security: markup stripped + escaped (no live elements)", ov.querySelectorAll("img,script").length === 0 && html2.indexOf("<img") < 0 && typeof window.__xss === "undefined" && typeof window.__xss2 === "undefined");
            // ============ CLOCK (brief 40.45/52/54) ============
            // pause freeze
            SUB.sync = { offset: 0, scale: 1, segments: [], verifiedBy: "none", label: "x", fileId: "", fp: "", anchors: [], evidence: 0 };
            pState.cur = 50; pState.paused = true; window._capClock = null;
            const c1 = capNow();
            pState.cur = 50.5;
            const c2 = capNow();
            t("clock: frozen while paused (returns observed cur)", c1 === 50 && c2 === 50.5);
            // stale/out-of-order backward message rejection
            pState.paused = false; pState.seeking = false; window._capClock = null;
            pState.cur = 100; window._provMsgAt = Date.now();
            capNow(); // seeds clock at 100
            pState.cur = 99.7; window._provMsgAt = Date.now(); // late stale echo (small backward)
            const e1 = capNow();
            t("clock: small stale backward message rejected (no yank)", e1 >= 99.99, "est=" + e1.toFixed(3));
            // bounded backward heal (v5): a modest overshoot (lag-EMA
            // overestimate after stalls) must heal DOWNWARD slowly instead of
            // pinning forever (v4 bug) - and must never yank.
            // (a) with ~zero elapsed: smooth correction wants -0.43 but the
            //     guard allows 0 backward -> pinned (no instant yank)
            window._capClock = { est: 102, at: performance.now(), raw: 100, rawAt: performance.now(), lastMsgAt: Date.now(), lag: 0, last: 102, rateEst: 0.001, rateN: 5 };
            pState.cur = 100.2; window._provMsgAt = Date.now();
            let healed = capNow();
            t("clock: overshoot cannot yank backward instantly", Math.abs(healed - 102) < 0.01, "est=" + healed.toFixed(3) + " (guard holds at 102)");
            // (b) with 4s elapsed: the guard allows <=0.15/s = 0.6 of descent ->
            //     the pin is GONE (v4 would still hold 102 forever)
            window._capClock = { est: 102, at: performance.now() - 4000, raw: 100, rawAt: performance.now(), lastMsgAt: Date.now(), lag: 0, last: 102, rateEst: 0.001, rateN: 5 };
            pState.cur = 100.2; window._provMsgAt = Date.now();
            healed = capNow();
            t("clock: overshoot heals downward within bounds (no permanent pinning)", healed < 102 - 0.2 && healed >= 102 - 0.61, "est=" + healed.toFixed(3) + " (bound 101.4..101.8 for 4s elapsed)");
            // real seek snaps immediately (large innovation)
            pState.cur = 42; window._provMsgAt = Date.now();
            const e3 = capNow();
            t("clock: genuine backward SEEK snaps immediately", Math.abs(e3 - 42) < 0.2, "est=" + e3.toFixed(3));
            // ============ NEVER PLAY COMMANDS (brief 40.45/46) ============
            window.__cmds = [];
            sendCmd = function(c){ window.__cmds.push("sendCmd:" + c); };
            anipmSend = function(c){ window.__cmds.push("anipm:" + c); };
            boltSend = function(m){ window.__cmds.push("bolt"); };
            loadPlayer = function(){ window.__cmds.push("loadPlayer"); };
            subSyncNudge(0.5);
            subSyncNudge(-0.25);
            subFile = { cues: [{ s: 60, e: 62, text: "line" }], pos: "bottom", offset: 0 };
            pState.cur = 61; pState.paused = true; window._capClock = null;
            SUB.sync.anchors = [];
            subCalOne();
            subSyncReset();
            t("contract: subtitle engine sends ZERO playback commands", window.__cmds.length === 0, window.__cmds.join(","));
            // ============ MANUAL CALIBRATION UX (brief 40.38-42) ============
            // undo restores the prior correction exactly
            SUB.sync = { offset: 0, scale: 1, segments: [], verifiedBy: "none", label: "Timing Unverified", fileId: "", fp: "", anchors: [], evidence: 0 };
            SUB._undo = [];
            subSyncNudge(0.5);
            subSyncNudge(0.25);
            t("cal: manual nudges accumulate", Math.abs(SUB.sync.offset - 0.75) < 1e-9);
            subSyncUndo();
            t("cal: undo restores prior state exactly", Math.abs(SUB.sync.offset - 0.5) < 1e-9);
            subSyncReset();
            t("cal: reset clears corrections to unverified", Math.abs(SUB.sync.offset) < 1e-9 && SUB.sync.verifiedBy === "none");
            // reference alignment (same-language evidence, real FileReader)
            const refText = "1\\n00:01:00,000 --> 00:01:02,000\\nAlpha line one\\n\\n2\\n00:01:30,000 --> 00:01:32,000\\nBeta line two\\n\\n3\\n00:02:10,000 --> 00:02:12,000\\nGamma line three\\n";
            subFile = { cues: [
              { s: 57, e: 59, text: "Alpha line one" },   // 3s early at 60
              { s: 87, e: 89, text: "Beta line two" },    // 3s early at 90
              { s: 127, e: 129, text: "Gamma line three" } // 3s early at 130
            ], pos: "bottom", offset: 0 };
            SUB.sync = { offset: 0, scale: 1, segments: [], verifiedBy: "none", label: "Timing Unverified", fileId: "", fp: "", anchors: [], evidence: 0 };
            const refFile = new File([refText], "ref.srt", { type: "text/plain" });
            const fakeInput = { files: [refFile], value: "" };
            subRefAlign(fakeInput);
            await new Promise((r2) => setTimeout(r2, 400));
            t("ref: reference alignment fits offset (same language)", SUB.sync.verifiedBy === "reference" && Math.abs(subMapTime(57) - 60) < 0.05, "map57=" + subMapTime(57).toFixed(2) + " label=" + SUB.sync.label);
            t("ref: residual reported honestly", /residual/.test(SUB.sync.label));
            // incompatible reference (different text) is rejected, state unchanged
            const offsetBefore = SUB.sync.offset;
            const junk = "1\\n00:00:10,000 --> 00:00:12,000\\nCompletely unrelated words here\\n\\n2\\n00:01:10,000 --> 00:01:12,000\\nNothing similar at all\\n";
            subRefAlign({ files: [new File([junk], "junk.srt", { type: "text/plain" })], value: "" });
            await new Promise((r3) => setTimeout(r3, 400));
            t("ref: incompatible reference rejected (state untouched)", Math.abs(SUB.sync.offset - offsetBefore) < 1e-9);
            // saved profile contract (memory carries identity + version)
            subSyncSave();
            const saved = JSON.parse(localStorage.getItem("sb_sync_" + subStorageKey()) || "null");
            t("memory: profile saved with identity + version + correction", !!saved && saved.v === SUB.memoryVersion && typeof saved.offset === "number" && !!saved.fp);
            return JSON.stringify(R);
          } catch(e) {
            R.push('FAIL harness :: ' + (e && e.message));
            return JSON.stringify(R);
          }
        }).toString() + ')()');
        Promise.resolve(res).then(function(r){
          JSON.parse(r).forEach(function(t2){ line(t2); });
        }).catch(function(e){ line('FAIL harness :: ' + (e && e.message)); });
      } catch(e) { line('FAIL harness :: ' + (e && e.message)); }
    }, 1500);
  });
})();
</script></body></html>`;

http.createServer((req, res) => {
  const url = (req.url || "/").split("?")[0];
  if (url === "/__driver") {
    res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
    res.end(DRIVER);
    return;
  }
  const p = path.join(ROOT, decodeURIComponent(url === "/" ? "/index.html" : url));
  if (!path.resolve(p).startsWith(path.resolve(ROOT))) { res.writeHead(403); res.end(); return; }
  fs.readFile(p, (e, b) => {
    if (e) { res.writeHead(404); res.end("nf"); return; }
    const t = p.endsWith(".html") ? "text/html; charset=utf-8" : p.endsWith(".css") ? "text/css" : p.endsWith(".js") ? "text/javascript" : "application/octet-stream";
    res.writeHead(200, { "content-type": t, "cache-control": "no-store" });
    res.end(b);
  });
}).listen(PORT, "0.0.0.0");

const ud = path.join(os.tmpdir(), "sb-sub-sync-" + Date.now());
const args = ["--headless=new", "--disable-gpu", "--no-first-run", "--user-data-dir=" + ud, "--virtual-time-budget=20000", "--dump-dom", "http://127.0.0.1:" + PORT + "/__driver"];
const out = spawn(EDGE, args, { windowsHide: true });
let dom = "";
out.stdout.on("data", (d) => { dom += d; });
out.stderr.on("data", () => {});
out.on("close", () => {
  const m = dom.match(/data-verdict="[^"]+"|data-verdict=&quot;[^&]+&quot;/g) || [];
  if (!m.length) { console.log("NO VERDICTS"); process.exit(1); }
  let fails = 0;
  m.forEach((x) => {
    const t = x.replace(/data-verdict=|&quot;|"/g, "");
    console.log(t);
    if (/^FAIL/.test(t)) fails++;
  });
  console.log("\n==== sub-sync-regression: " + (m.length - fails) + " passed, " + fails + " failed ====");
  process.exit(fails ? 1 : 0);
});
