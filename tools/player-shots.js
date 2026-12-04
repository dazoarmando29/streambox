#!/usr/bin/env node
/* Player caption-placement evidence shots.
   Boots the REAL app and drives the REAL engine (subFile + capNow + paintCaps +
   pokeHud/hideHud + capFloat) with a deterministic cue fixture - no real
   stream needed to prove WHERE captions sit. Captures:
     - captions settled DOWN with the bar minimized (desktop + mobile)
     - captions lifted ABOVE the chrome with the bar showing (desktop + mobile)
   Output: player-shots/*.png (copied to test-artifacts/screenshots by caller) */
"use strict";
const http = require("http");
const fs = require("fs");
const path = require("path");
const os = require("os");
const { spawn } = require("child_process");

const ROOT = path.join(__dirname, "..");
const SHOTS = path.join(ROOT, "player-shots");
const WEB = 8792;
const EDGE = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
if (!fs.existsSync(EDGE)) { console.log("no headless Edge"); process.exit(1); }
if (!fs.existsSync(SHOTS)) fs.mkdirSync(SHOTS);

const DRIVER = (mode) => `<!DOCTYPE html><html><head><meta charset="utf-8"></head><body>
<iframe id="app" src="/index.html?calm=1" style="width:100vw;height:100vh;border:0"></iframe>
<script>
(function(){
  var mode = ${JSON.stringify(mode)};
  document.body.style.margin = "0"; document.body.style.background = "#090D14";
  var fr = document.getElementById('app');
  fr.addEventListener('load', function(){
    setTimeout(function(){
      var st = "";
      try {
        var win = fr.contentWindow, doc = win.document;
        // NOTE: every eval string is a SINGLE LINE - a raw newline inside a
        // single-quoted JS string is a SyntaxError (this harness bit us once)
        win.eval('mirror = "cinesrc"; subsOn = true; subSource = "ours";');
        doc.getElementById("watchView").classList.remove("hidden");
        doc.getElementById("playerSpin").classList.add("hidden");
        var payload = JSON.stringify({
          cues: [
            { s: 18, e: 23, text: "NARRATOR: The night held its breath." },
            { s: 23.5, e: 28, text: "Something is coming." + String.fromCharCode(10) + "I can feel it." }
          ],
          pos: "bottom", offset: 0
        });
        win.eval('subFile = ' + payload + ';');
        win.eval('SUB.sync = ' + JSON.stringify({ offset: 0, scale: 1, segments: [], verifiedBy: "none", label: "Timing Unverified", fileId: "", fp: "", anchors: [], evidence: 0 }) + ';');
        win.eval('pState.cur = 24; pState.paused = false; pState.dur = 120; window._capClock = null;');
        if (mode.indexOf("rot") === 0) {
          // emulated touch device entering FULLSCREEN from a portrait window:
          // the player must present landscape (sideways fallback on iOS path)
          doc.body.classList.add("touch-capable");
          win.eval('enterVideoFs(); clearTimeout(window._idleT);');
        }
        else if (mode.indexOf("bar") >= 0) { win.eval('pokeHud(); clearTimeout(window._idleT);'); }
        else { win.eval('hideHud(); clearTimeout(window._idleT);'); }
        win.eval('paintCaps(true);');
        st = "ok";
        // OFFLINE harness note: the catalog feed can't load in headless (no
        // network) and the boot error path re-shows HOME after our injection.
        // Hold the REAL player view open until capture - the engine state,
        // chrome and captions under it are all real.
        var hold = setInterval(function(){
          try {
            var w2 = fr.contentWindow;
            w2.document.getElementById("homeView").classList.add("hidden");
            w2.document.getElementById("watchView").classList.remove("hidden");
            // re-seed the media clock each tick: the estimator free-runs and
            // would drift PAST the fixture cue window before capture (the cue
            // is 23.5-28s, the screenshot lands at ~6s of virtual time)
            w2.eval('pState.cur = 24; window._capClock = null;');
            if (mode.indexOf("rot") === 0) { w2.document.body.classList.add("touch-capable"); w2.eval('enterVideoFs(); clearTimeout(window._idleT); fsRotateSync();'); }
            else if (mode.indexOf("bar") >= 0) w2.eval('pokeHud(); clearTimeout(window._idleT);');
            else w2.eval('hideHud(); clearTimeout(window._idleT);');
            w2.eval('paintCaps(true);');
          } catch(e) {}
        }, 300);
        setTimeout(function(){ clearInterval(hold); }, 10000);
      } catch(e) { st = "ERR " + (e && e.message); }
      window.__shotState = st;
      setTimeout(function(){
        var d = document.createElement('div'); d.id = "verify";
        function line(t){ var x = document.createElement('div'); x.setAttribute('data-verdict', t); x.textContent = t; d.appendChild(x); }
        try {
          var doc2 = fr.contentWindow.document;
          var bar = doc2.getElementById("ctlBar");
          var ov = doc2.getElementById("capOverlay");
          line('mode=' + mode);
          line('inject=' + st);
          line('watch-visible=' + (win.eval('!document.getElementById("watchView").classList.contains("hidden")') && doc2.getElementById("watchView").offsetParent !== null));
          line('home-hidden=' + doc2.getElementById("homeView").classList.contains("hidden"));
          line('bar-hidden=' + bar.classList.contains('bar-hidden'));
          line('ov-visible=' + (ov.offsetParent !== null));
          line('ov-display=' + win.getComputedStyle(ov).display);
          line('ov-bottom=' + ov.style.bottom);
          line('ov-text=' + (ov.textContent || '').slice(0, 40));
          line('fs-rotate=' + (fr.contentWindow.document.body.classList.contains('fs-rotate') ? 'ON' : 'off'));
          line('box-transform=' + (doc2.getElementById('playerBox').style.getPropertyValue('transform') || 'none'));
          line('subFile=' + win.eval('(subFile && subFile.cues) ? subFile.cues.length + " cues pos=" + subFile.pos : "NULL"'));
          line('ourSubs=' + win.eval('(function(){ try { return String(ourSubsActive()); } catch(e){ return "ERR " + e.message; } })()'));
          line('mirror=' + win.eval('mirror'));
        } catch(e) { line('report-error=' + (e && e.message)); }
        document.body.appendChild(d);
      }, 2000);
    }, 1200);
  });
})();
</script></body></html>`;

http.createServer((req, res) => {
  const url = (req.url || "/").split("?")[0];
  if (url === "/_shot") {
    const mode = (req.url.split("mode=")[1] || "min").split("&")[0];
    res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
    res.end(DRIVER(mode));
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
}).listen(WEB, "0.0.0.0");

function shot(name, mode, w, h) {
  return new Promise((resolve) => {
    const out = path.join(SHOTS, name + ".png");
    const ud = path.join(os.tmpdir(), "sb-player-shots-" + name + "-" + Date.now());
    const args = ["--headless=new", "--disable-gpu", "--no-first-run", "--user-data-dir=" + ud,
      "--window-size=" + w + "," + h, "--virtual-time-budget=6000", "--hide-scrollbars",
      "--screenshot=" + out.replace(/\\/g, "/"), "http://127.0.0.1:" + WEB + "/_shot?mode=" + mode];
    const p = spawn(EDGE, args, { windowsHide: true });
    p.on("close", () => {
      const ok = fs.existsSync(out);
      console.log((ok ? "SHOT " : "MISS ") + name + " (" + w + "x" + h + ")" + (ok ? " " + fs.statSync(out).size + "b" : ""));
      resolve(ok);
    });
  });
}

(async () => {
  if (process.argv.indexOf("--verify") >= 0) {
    for (const mode of ["min", "bar"]) {
      const ud = path.join(os.tmpdir(), "sb-player-verify-" + mode + "-" + Date.now());
      const p = spawn(EDGE, ["--headless=new", "--disable-gpu", "--no-first-run", "--user-data-dir=" + ud,
        "--window-size=1920,1080", "--virtual-time-budget=6000", "--dump-dom", "http://127.0.0.1:" + WEB + "/_shot?mode=" + mode], { windowsHide: true });
      let dom = "";
      p.stdout.on("data", (d) => { dom += d; });
      await new Promise((r) => p.on("close", r));
      const all = (dom.match(/data-verdict="[^"]+"|data-verdict="[^&]+"/g) || [])
        .map((x) => x.replace(/data-verdict=/g, "").replace(/"/g, ""));
      console.log("[" + mode + "] " + all.join(" | "));
    }
    process.exit(0);
  }
  const jobs = [
    ["18-captions-desktop-minimized", "min", 1920, 1080],
    ["19-captions-desktop-bar-up", "bar", 1920, 1080],
    ["20-captions-mobile-minimized", "min", 390, 844],
    ["21-captions-mobile-bar-up", "bar", 390, 844],
    ["22-fullscreen-portrait-sideways", "rotbar", 390, 844],
    ["23-fullscreen-portrait-landscape-view", "rotbar", 844, 390],
  ];
  let ok = 0;
  for (const [name, mode, w, h] of jobs) {
    if (await shot(name, mode, w, h)) ok++;
  }
  console.log("\nplayer-shots: " + ok + "/" + jobs.length + " captured");
  process.exit(ok === jobs.length ? 0 : 1);
})();
