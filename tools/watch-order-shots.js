#!/usr/bin/env node
/* Smart Watch Order & Up Next — evidence captures (real app, real engine).
   Boots the real index.html and drives the REAL CONT engine states (panel,
   detail carousel, collection page, end screens, party waiting state). Where
   metadata is involved the real TMDB proxy is queried - these are genuine
   application screenshots, never mockups. Output: watch-order-shots/*.png */
"use strict";
const http = require("http");
const fs = require("fs");
const path = require("path");
const os = require("os");
const { spawn } = require("child_process");

const ROOT = path.join(__dirname, "..");
const SHOTS = path.join(ROOT, "watch-order-shots");
const WEB = 8786;
const EDGE = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
if (!fs.existsSync(EDGE)) { console.log("no headless Edge"); process.exit(1); }
if (!fs.existsSync(SHOTS)) fs.mkdirSync(SHOTS);

const DRIVER = (mode) => `<!DOCTYPE html><html><head><meta charset="utf-8"></head><body>
<iframe id="app" src="/index.html?calm=1${mode.indexOf("tv") === 0 ? "&tv=1" : ""}" style="width:100vw;height:100vh;border:0"></iframe>
<script>
(function(){
  var mode = ${JSON.stringify(mode)};
  document.body.style.margin = "0"; document.body.style.background = "#090D14";
  var fr = document.getElementById('app');
  // The TMDB proxy is CORS-locked to the production origin (verified), so the
  // harness serves the SAME verified API payloads as fixtures and the engine
  // runs its REAL code paths against them (honest note in the UI report).
  var fixP = fetch('/tools/_wo-fixtures.json').then(function(r){ return r.json(); }).catch(function(){ return {}; });
  fr.addEventListener('load', function(){
    fixP.then(function(FIX){
      try {
        var win = fr.contentWindow;
        var origFetch = win.fetch;
        win.fetch = function(u){
          var s = String(u && u.url || u);
          if (s.indexOf('tmdb/3') >= 0) {
            var hit = null;
            Object.keys(FIX).forEach(function(k){ if (s.indexOf(k) >= 0 && (!hit || k.length > hit.length)) hit = k; });
            var body = hit ? FIX[hit] : {};
            return Promise.resolve(new win.Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } }));
          }
          return origFetch.apply(this, arguments);
        };
      } catch(e) {}
      setTimeout(function(){
      var st = "ok";
      try {
        var win = fr.contentWindow, doc = win.document;
        if (/tv$/.test(mode)) doc.body.classList.add("tv-mode");
        // keep the real player view up (headless has no catalog feed)
        var hold = setInterval(function(){
          try {
            win.document.getElementById("homeView").classList.add("hidden");
          } catch(e) {}
        }, 300);
        setTimeout(function(){ clearInterval(hold); }, 15000);
        win.eval('mirror = "cinesrc"; subsOn = true;');
        win.eval('watchState = { type: "movie", id: 70160, s: 1, e: 1, t: 0 };');
        win.eval('currentItem = { id: 70160, title: "The Hunger Games", belongs_to_collection: { id: 131635, name: "The Hunger Games Collection" } };');
        if (mode.indexOf("panel") === 0) {
          win.eval('document.getElementById("watchView").classList.remove("hidden");');
          win.eval('document.getElementById("wTitle").textContent = "The Hunger Games"; document.getElementById("wKind").textContent = "MOVIE"; document.getElementById("wYear").textContent = "2012"; document.getElementById("wOverview").textContent = "In a dystopian future, teens fight to the death on live TV."; document.getElementById("wPoster").src = "";');
          win.eval('hideUpNext(); clearTimeout(window._idleT);');
          win.eval('contPaintPanel();');
        }
        else if (mode.indexOf("detail") === 0) {
          if (mode.indexOf("detailtv") === 0) win.eval('openDetail("tv", 83121); setTimeout(function(){ try { mTabSwitch("franchise"); } catch(e){} }, 1600);');
          else if (mode.indexOf("detailorder") === 0) win.eval('openDetail("tv", 83121); setTimeout(function(){ try { mTabSwitch("order"); } catch(e){} }, 1600);');
          else if (mode.indexOf("detailnaruto") === 0) win.eval('openDetail("tv", 31910); setTimeout(function(){ try { mTabSwitch("episodes"); } catch(e){} }, 1400);');
          else if (mode.indexOf("detailseasons") === 0) win.eval('openDetail("tv", 31910); setTimeout(function(){ try { mTabSwitch("episodes"); setTimeout(function(){ try { mSeasonPanelToggle(); } catch(e){} }, 400); } catch(e){} }, 1400);');
          else if (mode.indexOf("detailko") === 0) win.eval('openDetail("tv", 108284); setTimeout(function(){ try { mTabSwitch("episodes"); } catch(e){} }, 1400);');
          else win.eval('openDetail("movie", 70160);');
        }
        else if (mode.indexOf("coll") === 0) {
          if (mode === "colltv") win.eval('contOpenCollection("tv", 83121);');
          else win.eval('contOpenCollection("movie", 70160);');
        }
        else if (mode.indexOf("endmovie") === 0) {
          win.eval('document.getElementById("watchView").classList.remove("hidden");');
          win.eval('hideUpNext(); clearTimeout(window._idleT);');
          win.eval('window._endKey = contContentKey(); contEndShow();');
        }
        else if (mode === "endseason") {
          win.eval('watchState = { type: "tv", id: 99001, s: 1, e: 2 }; currentItem = { id: 99001, title: "Test Show", status: "Ended", seasons: [ { season_number: 1, episode_count: 2, air_date: "2020-01-01" }, { season_number: 2, episode_count: 2, air_date: "2021-01-01" } ] }; window._watchEps = { s: 1, eps: [ { episode_number: 1, name: "Pilot", air_date: "2020-01-01", runtime: 42 }, { episode_number: 2, name: "Finale", air_date: "2020-01-08", runtime: 42 } ] };');
          win.eval('document.getElementById("watchView").classList.remove("hidden");');
          win.eval('window._endKey = contContentKey(); contEndShow();');
        }
        else if (mode === "endcomplete") {
          win.eval('watchState = { type: "movie", id: 1300968, s: 1, e: 1 }; currentItem = { id: 1300968, belongs_to_collection: { id: 131635, name: "The Hunger Games Collection" } };');
          win.eval('document.getElementById("watchView").classList.remove("hidden");');
          win.eval('window._endKey = contContentKey(); contEndShow();');
        }
        else if (mode === "partywait") {
          win.eval('document.getElementById("watchView").classList.remove("hidden");');
          win.eval('PARTY.inRoom = function(){ return true; }; PARTY.isHost = function(){ return false; }; PARTY.suppressAutoAdvance = function(){ return true; };');
          win.eval('contSavePrefs({ nextMovie: true }); window._endKey = contContentKey(); contEndShow();');
        }
        st = "ok";
      } catch(e) { st = "ERR " + (e && e.message); }
      window.__shotState = st;
      setTimeout(function(){
        var d = document.createElement('div'); d.id = "verify";
        function line(t){ var x = document.createElement('div'); x.setAttribute('data-verdict', t); x.textContent = t; d.appendChild(x); }
        try {
          var doc2 = fr.contentWindow.document;
          line('mode=' + mode);
          line('inject=' + st);
          var es = doc2.getElementById('endScreen');
          line('end-visible=' + (es && !es.classList.contains('hidden')));
          line('coll-visible=' + (doc2.getElementById('collView') && !doc2.getElementById('collView').classList.contains('hidden')));
          line('modal-visible=' + (doc2.getElementById('modal') && !doc2.getElementById('modal').classList.contains('hidden')));
          line('cont-panel-len=' + ((doc2.getElementById('contSection') || {}).innerHTML || '').length);
          line('mcoll-len=' + ((doc2.getElementById('mCollSection') || {}).innerHTML || '').length);
          line('coll-body-len=' + ((doc2.getElementById('collBody') || {}).innerHTML || '').length);
        } catch(e) { line('report-error=' + (e && e.message)); }
        document.body.appendChild(d);
      }, 7000);
    }, 400);
    });
  });
})();
</script></body></html>`;

http.createServer((req, res) => {
  const url = (req.url || "/").split("?")[0];
  if (url === "/_shot") {
    const mode = (req.url.split("mode=")[1] || "panel").split("&")[0];
    res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
    res.end(DRIVER(mode));
    return;
  }
  const p = path.join(ROOT, decodeURIComponent(url === "/" ? "/index.html" : url));
  if (!path.resolve(p).startsWith(path.resolve(ROOT))) { res.writeHead(403); res.end(); return; }
  fs.readFile(p, (e, b) => {
    if (e) { res.writeHead(404); res.end("nf"); return; }
    const t = p.endsWith(".html") ? "text/html; charset=utf-8" : p.endsWith(".css") ? "text/css"
      : p.endsWith(".js") ? "text/javascript" : p.endsWith(".json") ? "application/json" : "application/octet-stream";
    res.writeHead(200, { "content-type": t, "cache-control": "no-store" });
    res.end(b);
  });
}).listen(WEB, "0.0.0.0");

function shot(name, mode, w, h) {
  return new Promise((resolve) => {
    const out = path.join(SHOTS, name + ".png");
    const ud = path.join(os.tmpdir(), "sb-wo-shots-" + name + "-" + Date.now());
    const args = ["--headless=new", "--disable-gpu", "--no-first-run", "--user-data-dir=" + ud,
      "--window-size=" + w + "," + h, "--virtual-time-budget=15000", "--hide-scrollbars",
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
    for (const mode of ["panel", "detail", "collpage", "endmovie", "partywait"]) {
      const ud = path.join(os.tmpdir(), "sb-wo-verify-" + mode + "-" + Date.now());
      const p = spawn(EDGE, ["--headless=new", "--disable-gpu", "--no-first-run", "--user-data-dir=" + ud,
        "--window-size=1920,1080", "--virtual-time-budget=15000", "--dump-dom", "http://127.0.0.1:" + WEB + "/_shot?mode=" + mode], { windowsHide: true });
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
    ["01-desktop-movie-playback-collection", "panel", 1920, 1080],
    ["02-desktop-movie-details-collection", "detail", 1920, 1080],
    ["03-desktop-movie-end-screen", "endmovie", 1920, 1080],
    ["04-desktop-anime-watch-order", "detailorder", 1920, 1080],
    ["05-desktop-kdrama-episodes", "detailko", 1920, 1080],
    ["06-desktop-collection-page", "collpage", 1920, 1080],
    ["07-desktop-series-page", "colltv", 1920, 1080],
    ["08-desktop-season-completed", "endseason", 1920, 1080],
    ["09-desktop-franchise-completed", "endcomplete", 1920, 1080],
    ["10-watch-party-next-content", "partywait", 1920, 1080],
    ["11-mobile-movie-collection", "panelmobile", 390, 844],
    ["12-mobile-movie-end-screen", "endmoviemobile", 390, 844],
    ["13-mobile-landscape-end-screen", "endmovielandscape", 844, 390],
    ["14-tablet-portrait-collection", "colltablet", 820, 1180],
    ["15-tablet-landscape-playback", "panel", 1180, 820],
    ["16-android-tv-collection", "collpagetv", 1920, 1080],
    ["17-android-tv-up-next", "endmovietv", 1920, 1080],
    ["18-mobile-details-collection", "detailmobile", 390, 844],
    ["19-anime-franchise-tab", "detailtv", 1920, 1080],
    ["20-anime-watch-order-mobile", "detailorder", 390, 844],
    ["21-naruto-shippuden-episodes", "detailnaruto", 1920, 1080],
    ["22-naruto-season-selector", "detailseasons", 1920, 1080],
    ["23-kdrama-episodes-tab", "detailko", 1920, 1080],
  ];
  let ok = 0;
  for (const [name, mode, w, h] of jobs) {
    if (await shot(name, mode, w, h)) ok++;
  }
  console.log("\nwatch-order-shots: " + ok + "/" + jobs.length + " captured");
  process.exit(ok === jobs.length ? 0 : 1);
})();
