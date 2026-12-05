#!/usr/bin/env node
/* StreamBox Aurora — before/after evidence captures across the §40 device set.
   Boots the REAL app and drives the REAL hero/continue pipelines using real
   TMDB artwork paths (from tools/_wo-fixtures.json - the same API payloads
   the live site uses). Output: aurora-shots/*.png */
"use strict";
const http = require("http");
const fs = require("fs");
const path = require("path");
const os = require("os");
const { spawn } = require("child_process");

const ROOT = path.join(__dirname, "..");
const SHOTS = path.join(ROOT, "aurora-shots");
const WEB = 8784;
const EDGE = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
if (!fs.existsSync(EDGE)) { console.log("no headless Edge"); process.exit(1); }
if (!fs.existsSync(SHOTS)) fs.mkdirSync(SHOTS);

const DRIVER = (mode, w, h) => `<!DOCTYPE html><html><head><meta charset="utf-8"></head><body>
<div id="appWrap" style="width:100vw;height:100vh;display:flex;align-items:flex-start;justify-content:center;background:#090B0E">
<iframe id="app" src="/index.html?calm=0${/tv/.test(mode) ? "&tv=1" : ""}" style="width:${w}px;height:${h}px;border:0"></iframe>
</div>
<script>
(function(){
  var mode = ${JSON.stringify(mode)};
  document.body.style.margin = "0"; document.body.style.background = "#090B0E";
  var fr = document.getElementById('app');
  var fixP = fetch('/tools/_wo-fixtures.json').then(function(r){ return r.json(); }).catch(function(){ return {}; });
  fr.addEventListener('load', function(){
    fixP.then(function(FIX){
      function item(key, media, title){
        var d = FIX[key] || {};
        return { id: d.id || 1, media_type: media, title: title || d.title || d.name, name: d.name,
          backdrop_path: d.backdrop_path || "", poster_path: d.poster_path || "",
          vote_average: d.vote_average || 8, release_date: d.release_date || d.first_air_date || "2024-01-01",
          first_air_date: d.first_air_date || "", overview: d.overview || "", genre_ids: [] };
      }
      var hero = [
        item('/movie/70160?append_to_response=credits', 'movie'),
        item('/tv/83121?append_to_response=credits', 'tv'),
        item('/tv/31910?append_to_response=credits', 'tv')
      ];
      setTimeout(function(){
        try {
          var win = fr.contentWindow;
          if (/tv$/.test(mode)) fr.contentDocument.body.classList.add("tv-mode");
          win.eval('mirror = "cinesrc";');
          win.eval('window._sbHold = setInterval(function(){ try { document.getElementById("homeView").classList.remove("hidden"); } catch(e){} }, 300);');
          win.eval('buildHero(' + JSON.stringify(hero) + ');');
          // real Continue Watching rows with real artwork
          win.eval('localStorage.setItem("streambox_continue", ' + JSON.stringify(JSON.stringify([
            { type: "tv", id: 31910, s: 4, e: 317, title: "Naruto Shippūden", poster: "/131635.jpg", backdrop: "", overview: "", anime: true, ko: false, pos: 900, dur: 1500, at: Date.now() },
            { type: "movie", id: 70160, title: "The Hunger Games", poster: "", backdrop: "", overview: "", pos: 3200, dur: 8340, at: Date.now() }
          ])) + ');');
          win.eval('try { var F = ' + JSON.stringify(JSON.stringify({
            n: FIX["/tv/31910?append_to_response=credits"] ? FIX["/tv/31910?append_to_response=credits"].backdrop_path : "",
            m: FIX["/movie/70160?append_to_response=credits"] ? FIX["/movie/70160?append_to_response=credits"].backdrop_path : ""
          })) + '; var arr = JSON.parse(localStorage.getItem("streambox_continue")); arr[0].backdrop = JSON.parse(F).n; arr[1].backdrop = JSON.parse(F).m; localStorage.setItem("streambox_continue", JSON.stringify(arr)); } catch(e){}');
          win.eval('renderContinue();');
          if (mode.indexOf("browse") === 0) {
            win.eval('openBrowseTab(); setTimeout(function(){ try { paintStudios(); buildYears(); paintYears(); paintChips(); filterGroupsRestore(); } catch(e){} }, 600);');
          }
          if (mode.indexOf("detail") === 0) {
            win.eval('openDetail("movie", 70160);');
          }
          if (mode.indexOf("search") === 0) {
            win.eval('openSearch();');
          }
          if (/tv$/.test(mode)) {
            win.eval('try { document.body.classList.add("tv-mode"); } catch(e){}');
          }
        } catch(e) {}
        // self-report the live bottom-nav geometry into the DRIVER document
        // (dump-dom only serializes the main frame - house rule)
        setTimeout(function(){
          try {
            var w2 = fr.contentWindow;
            var b = w2.document.querySelectorAll("#mobileNav .au-nav-btn");
            var s = "count:" + b.length + " vw:" + w2.innerWidth;
            b.forEach(function(x){
              var r = x.getBoundingClientRect();
              s += " [" + (x.id || "?") + " L" + Math.round(r.left) + " R" + Math.round(r.right) + " W" + Math.round(r.width) + "]";
            });
            var d = document.createElement("div");
            d.setAttribute("data-verdict", s);
            document.body.appendChild(d);
          } catch(e) {}
        }, 3500);
      }, 900);
    });
  });
})();
</script></body></html>`;

http.createServer((req, res) => {
  const url = (req.url || "/").split("?")[0];
  if (url === "/_shot") {
    const q = new URLSearchParams((req.url.split("?")[1] || ""));
    const mode = (q.get("mode") || "home").split("&")[0];
    const w = parseInt(q.get("w") || "1280", 10);
    const h = parseInt(q.get("h") || "800", 10);
    res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
    res.end(DRIVER(mode, w, h));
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
    const ud = path.join(os.tmpdir(), "sb-aurora-shots-" + name + "-" + Date.now());
    // headless Edge clamps window width to ~504px (verified): the window goes
    // to max(w,504) and the DRIVER renders the app in an exact w x h iframe,
    // so phone evidence is pixel-accurate instead of scaled+cropped.
    const ww = Math.max(504, w);
    const args = ["--headless=new", "--disable-gpu", "--no-first-run", "--user-data-dir=" + ud,
      "--window-size=" + ww + "," + h, "--virtual-time-budget=12000", "--hide-scrollbars",
      "--screenshot=" + out.replace(/\\/g, "/"), "http://127.0.0.1:" + WEB + "/_shot?mode=" + mode + "&w=" + w + "&h=" + h];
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
    const ud = path.join(os.tmpdir(), "sb-aurora-vfy-" + Date.now());
    const p = spawn(EDGE, ["--headless=new", "--disable-gpu", "--no-first-run", "--user-data-dir=" + ud,
      "--window-size=504,844", "--virtual-time-budget=12000", "--dump-dom", "http://127.0.0.1:" + WEB + "/_shot?mode=home&w=390&h=844"], { windowsHide: true });
    let dom = "";
    p.stdout.on("data", (d) => { dom += d; });
    await new Promise((r) => p.on("close", r));
    const m = dom.match(/data-verdict="[^"]+"|data-verdict="[^&]+"/g) || [];
    console.log("dump bytes=" + dom.length + " hasVerdictStr=" + dom.includes("data-verdict") + " matches=" + m.length + " htmlEnd=" + dom.lastIndexOf("</html>"));
    console.log(m.length ? m.map((x) => x.replace(/data-verdict=/g, "").replace(/"/g, "")).join("\n") : "NO NAV REPORT");
    process.exit(0);
  }
  const jobs = [
    ["01-desktop-1920", "home", 1920, 1080],
    ["02-ultrawide-3440", "home", 3440, 1440],
    ["03-android-390x844", "home", 390, 844],
    ["04-iphone-393x852", "home", 393, 852],
    ["05-small-320x568", "home", 320, 568],
    ["06-mobile-landscape-844x390", "home", 844, 390],
    ["07-tablet-820x1180", "home", 820, 1180],
    ["08-tablet-landscape-1180x820", "home", 1180, 820],
    ["09-ipad-1024x1366", "home", 1024, 1366],
    ["10-android-tv-1080", "hometv", 1920, 1080],
    ["11-mobile-detail-390x844", "detailm", 390, 844],
    ["12-mobile-search-390x844", "searchm", 390, 844],
    ["13-desktop-browse-toolbar", "browse", 1920, 1080],
    ["14-mobile-filter-sheet", "browse", 390, 844],
  ];
  let ok = 0;
  for (const [name, mode, w, h] of jobs) {
    if (await shot(name, mode, w, h)) ok++;
  }
  console.log("\naurora-shots: " + ok + "/" + jobs.length + " captured");
  process.exit(ok === jobs.length ? 0 : 1);
})();
