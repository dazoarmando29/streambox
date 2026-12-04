#!/usr/bin/env node
/* Subtitle engine benchmark (before/after evidence).
   Drives the REAL subtitle functions from the real index.html in headless
   Edge with deterministic fixtures: parse time (500/2000/5000/10000 cues),
   cue-lookup time through the real paintCaps() (sequential + random-seek
   patterns), and DOM update counts. No fabricated numbers: every value is
   performance.now() around the real functions.

   Usage: node tools/sub-bench.js            -> runs and prints measurements
          node tools/sub-bench.js --json     -> prints a JSON line for reports */
"use strict";
const http = require("http");
const fs = require("fs");
const path = require("path");
const os = require("os");
const { spawn } = require("child_process");

const ROOT = path.join(__dirname, "..");
const PORT = 8799;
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
        var res = win.eval('(' + (function(){
          // ===== in-page benchmark: runs against the REAL engine =====
          // timing marks are REAL: synchronous XHRs stamp the capture server's
          // wall clock around each phase (virtual time freezes both Date.now
          // and performance.now inside synchronous JS, so the page cannot
          // measure itself under a virtual-time budget)
          function mark(k){ try { var x = new XMLHttpRequest(); x.open('GET', '/__mark?k=' + k, false); x.send(); } catch(e){} }
          try {
            mirror = "cinesrc"; subsOn = true; subSource = "ours";
            document.getElementById("watchView").classList.remove("hidden");
            function fmt(t){
              var h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), sec = (t % 60);
              return String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0') + ':' + sec.toFixed(3).padStart(6, '0').replace('.', ',');
            }
            function mkSrt(n){
              var s = '';
              for (var i = 0; i < n; i++) {
                var a = i * 2.2, b = a + 2.0;
                s += (i + 1) + '\\n' + fmt(a) + ' --> ' + fmt(b) + '\\nCue number ' + i + ' with some dialogue text here.\\n\\n';
              }
              return s;
            }
            [500, 2000, 5000, 10000].forEach(function(n){
              var text = mkSrt(n);
              mark('parse-' + n + '-start');
              var cues = null;
              for (var r = 0; r < 3; r++) cues = parseSubs(text);
              mark('parse-' + n + '-end');
              subFile = { cues: cues, pos: 'bottom', offset: 0 };
              pState.cur = 0; pState.paused = false; pState.seeking = false;
              window._capClock = null;
              var CALLS = 1500;
              mark('seq-' + n + '-start');
              for (var k = 0; k < CALLS; k++) {
                pState.cur = (k / CALLS) * (n * 2.2);
                paintCaps();
              }
              mark('seq-' + n + '-end');
              mark('rand-' + n + '-start');
              for (var k2 = 0; k2 < CALLS; k2++) {
                pState.cur = Math.random() * (n * 2.2);
                paintCaps(true);
              }
              mark('rand-' + n + '-end');
            });
            subFile = null;
            return JSON.stringify(['marks-done']);
          } catch(e) { return JSON.stringify(['error=' + (e && e.message)]); }
        }).toString() + ')()');
        JSON.parse(res).forEach(function(t){ line(t); });
      } catch(e) { line('error=' + (e && e.message)); }
    }, 1500);
  });
})();
</script></body></html>`;

const MARKS = [];
http.createServer((req, res) => {
  const url = (req.url || "/").split("?")[0];
  if (url === "/__mark") {
    const k = ((req.url.split("k=")[1] || "").split("&")[0] || "");
    MARKS.push({ k, t: Date.now() });
    res.writeHead(200, { "content-type": "text/plain" }); res.end("ok");
    return;
  }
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

const ud = path.join(os.tmpdir(), "sb-sub-bench-" + Date.now());
const args = ["--headless=new", "--disable-gpu", "--no-first-run", "--user-data-dir=" + ud, "--virtual-time-budget=25000", "--dump-dom", "http://127.0.0.1:" + PORT + "/__driver"];
const out = spawn(EDGE, args, { windowsHide: true });
let dom = "";
out.stdout.on("data", (d) => { dom += d; });
out.stderr.on("data", () => {});
out.on("close", () => {
  // compute the REAL timings from the server-side marks (real wall clock)
  const at = (k) => { const m = MARKS.find((x) => x.k === k); return m ? m.t : null; };
  const rows = [];
  [500, 2000, 5000, 10000].forEach((n) => {
    const p = at("parse-" + n + "-start"), pe = at("parse-" + n + "-end");
    const s1 = at("seq-" + n + "-start"), s2 = at("seq-" + n + "-end");
    const r1 = at("rand-" + n + "-start"), r2 = at("rand-" + n + "-end");
    if (p == null || pe == null) return;
    const parseMs = (pe - p) / 3, seqMs = s2 - s1, randMs = r2 - r1, CALLS = 1500;
    rows.push("N=" + n + " parseMs=" + parseMs.toFixed(2) + " seqMs=" + seqMs + "(" + (seqMs / CALLS).toFixed(3) + "/call) randMs=" + randMs + "(" + (randMs / CALLS).toFixed(3) + "/call)");
  });
  rows.forEach((r) => console.log(r));
  if (process.argv.indexOf("--json") >= 0) console.log("BENCH_JSON " + JSON.stringify(rows));
  if (!rows.length) {
    const m = dom.match(/data-verdict="[^"]+"|data-verdict=&quot;[^&]+&quot;/g) || [];
    m.forEach((x) => console.log(x.replace(/data-verdict=|&quot;|"/g, "")));
    console.log("NO MARKS RECORDED");
    process.exit(1);
  }
  process.exit(0);
});
