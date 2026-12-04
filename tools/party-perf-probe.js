#!/usr/bin/env node
/* Watch Party resource-leak probe (performance audit).
   Boots the real app in headless Edge, wraps the page's timer schedulers and
   runs 30 open/close cycles of the party surfaces (panel, dock, tabs, chat
   repaints). Asserts: no timer accumulation, stable DOM node count, and a
   clean idle scheduler count after the churn - the redesign must not leak.
   Exit 0 = clean. */
"use strict";
const http = require("http");
const fs = require("fs");
const path = require("path");
const os = require("os");
const { spawn } = require("child_process");

const ROOT = path.join(__dirname, "..");
const PORT = 8798;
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
      try {
        var win = fr.contentWindow, doc = win.document;
        // wrap the app's schedulers BEFORE churning (after boot)
        win.eval('window.__timers = { live: 0, total: 0 }; (function(){ var st = setTimeout, ct = clearTimeout; window.setTimeout = function(fn, ms){ window.__timers.live++; window.__timers.total++; var id = st(function(){ window.__timers.live--; try { fn(); } catch(e){} }, ms); return id; }; })();');
        var domBefore = doc.getElementsByTagName('*').length;
        var deltas = [];
        win.eval('PARTY.state.room = { code: "PERF01", name: "Perf", hostId: "pMe", cohosts: [], allowControl: true, chatEnabled: true, participants: [{ id: "pMe", name: "Me", connected: true, pstate: "ready", buffering: false }], playback: { status: "playing", position: 5, rate: 1, updatedAt: 0, sessionVersion: 1, seq: 1 } }; PARTY.state.selfId = "pMe"; PARTY.state.status = "in-room";');
        for (var i = 0; i < 30; i++) {
          win.eval('partyOpen("join");');
          win.eval('PARTYUI.openDock(); PARTYUI.tab("people"); PARTYUI.tab("room"); PARTYUI.tab("chat");');
          win.eval('PARTYUI.afterChat();');
          win.eval('PARTYUI.paint();');
          win.eval('PARTYUI.closeDock(); partyClose();');
          deltas.push(doc.getElementsByTagName('*').length - domBefore);
        }
        win.eval('PARTY.state.room = null; PARTY.state.status = "idle";');
        var domAfter = doc.getElementsByTagName('*').length;
        var afterFirst = deltas[0]; // one-time first-render cost (real, expected)
        var steadyGrowth = domAfter - domBefore - afterFirst; // cycles 2..30 must add ~0
        line('dom-before=' + domBefore);
        line('dom-after=' + domAfter);
        line('first-render-cost=' + afterFirst);
        line('steady-growth=' + steadyGrowth);
        line('per-cycle=' + deltas.join(','));
        // let one-shot timers (focus kicks, paint throttle) drain before counting
        setTimeout(function(){
          var t = win.eval('JSON.stringify(window.__timers)');
          line('timers-settled=' + t);
          line('dom-stable=' + (Math.abs(steadyGrowth) <= 5));
          line('timers-bounded=' + (win.eval('window.__timers.live') <= 3));
        }, 2500);
      } catch(e) { line('error=' + (e && e.message)); }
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

const ud = path.join(os.tmpdir(), "sb-perf-" + Date.now());
const args = ["--headless=new", "--disable-gpu", "--no-first-run", "--user-data-dir=" + ud, "--virtual-time-budget=25000", "--dump-dom", "http://127.0.0.1:" + PORT + "/__driver"];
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
    if (/^(error|dom-stable=false|timers-bounded=false)/.test(t)) fails++;
    if (/dom-stable=false|timers-bounded=false/.test(t)) fails++;
  });
  console.log("\n==== party-perf-probe: " + (fails ? "FAILURES" : "CLEAN") + " ====");
  process.exit(fails ? 1 : 0);
});
