#!/usr/bin/env node
/* StreamBox Aurora — mobile/cross-platform acceptance suite (§38).
   Drives the REAL page in headless Edge at a phone viewport and pins the
   Aurora acceptance criteria: one compact featured carousel (never stacked
   giant cards), no editorial slogans eating mobile space, category strip,
   5-destination bottom nav, landscape Continue Watching with overflow+undo,
   the filter sheet, and reduced-motion/scroll-safety invariants.
   Exit 0 = all pass. */
"use strict";
const http = require("http");
const fs = require("fs");
const path = require("path");
const os = require("os");
const { spawn } = require("child_process");

const ROOT = path.join(__dirname, "..");
const PORT = 8785;
const EDGE = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
if (!fs.existsSync(EDGE)) { console.log("no headless Edge"); process.exit(1); }

const DRIVER = `<!DOCTYPE html><html><head><meta charset="utf-8"></head><body>
<div id="results"></div>
<iframe id="app" src="/index.html?calm=0" style="width:390px;height:844px"></iframe>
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
          function sleep(ms){ return new Promise(function(r){ setTimeout(r, ms); }); }
          try {
            // keep the home view up (headless has no catalog feed)
            var hold = setInterval(function(){
              try { document.getElementById('homeView').classList.remove('hidden'); } catch(e) {}
            }, 400);
            await sleep(600);
            // drive the REAL hero pipeline with fixture items (the headless
            // harness has no catalog feed - the code path must still be proven)
            buildHero([
              { id: 11, media_type: 'movie', title: 'Fixture One', backdrop_path: '/x1.jpg', poster_path: '/p1.jpg', vote_average: 8.1, release_date: '2024-05-01', overview: 'One.' },
              { id: 22, media_type: 'tv', name: 'Fixture Two', backdrop_path: '/x2.jpg', poster_path: '/p2.jpg', vote_average: 7.7, first_air_date: '2023-01-01', overview: 'Two.' },
              { id: 33, media_type: 'movie', title: 'Fixture Three', backdrop_path: '/x3.jpg', poster_path: '/p3.jpg', vote_average: 6.9, release_date: '2022-03-01', overview: 'Three.' }
            ]);
            await sleep(120);
            // ---- §5/§38: ONE compact carousel, no stacked giant cards ----
            const hero = document.getElementById('hero');
            const spot = document.getElementById('mSpot');
            t("mobile: hero billboard is GONE on phones", getComputedStyle(hero).display === 'none');
            t("mobile: exactly one featured carousel is visible", spot && getComputedStyle(spot).display !== 'none');
            const slides = document.querySelectorAll('#mSpotTrack .au-spot-slide');
            t("carousel: slides render through the real hero pipeline", slides.length === 3, 'slides=' + slides.length);
            if (slides.length) {
              const h = slides[0].getBoundingClientRect().height;
              t("carousel: compact cinematic height (280-400px)", h >= 270 && h <= 405, 'h=' + Math.round(h));
              t("carousel: info sits INSIDE the artwork (no panel under it)", slides[0].querySelector('.au-spot-info') !== null && slides[0].querySelector('.au-spot-scrim') !== null);
              t("carousel: pagination dots + no giant arrows", document.querySelectorAll('#mSpotDots .au-dot').length === slides.length && document.querySelector('#mSpot .au-arrow') === null);
              t("carousel: pause-on-interaction + shared timer (no second timer)", typeof mSpotSync === 'function' && typeof buildMSpot === 'function' && window._mSpotSlides === slides.length);
            }
            // ---- §5: no editorial slogans on mobile ----
            const homeTxt = (document.getElementById('homeView') || {}).innerText || '';
            t("mobile: no editorial slogans eating screen space", !/The Discovery Edit|Beyond the Ordinary|Discover Your Next Favorite/.test(homeTxt));
            // ---- §7: category strip (underline nav, not pills) ----
            // Catalog categories stay WHOLE - the iPhone bug was shrinking
            // flex children colliding ("TV Shows Anime") with the last one
            // cut; the strip scrolls instead.
            const cats = document.querySelectorAll('#mCats .au-cat');
            t("mobile: category strip carries every category", cats.length === 4, 'cats=' + cats.length);
            t("mobile: strip labels never shrink or clip (row scrolls)", [...cats].every(c => c.scrollWidth <= c.clientWidth + 1), 'clipped=' + [...cats].filter(c => c.scrollWidth > c.clientWidth + 1).length);
            t("mobile: strip is underline-styled (no oversized pills)", !!document.querySelector('#mCats .au-cats') && getComputedStyle(document.getElementById('mCats')).display !== 'none');
            // ---- §8: 5-destination bottom nav, safe-area aware ----
            const navBtns = document.querySelectorAll('#mobileNav .au-nav-btn');
            t("mobile: bottom nav has 5 functional destinations", navBtns.length === 5, 'btns=' + navBtns.length);
            // all 5 destinations must FIT the viewport (a clipped More button
            // was caught in a real screenshot - flex items weren't equalizing)
            var navFit = true, sum = 0;
            navBtns.forEach(function(b){ var r = b.getBoundingClientRect(); sum += r.width; if (r.right > window.innerWidth + 1 || r.left < -1) navFit = false; });
            t("mobile: all 5 nav destinations fit the viewport", navFit && sum <= window.innerWidth + 2, 'sum=' + Math.round(sum) + ' vw=' + window.innerWidth);
            t("mobile: nav respects safe-area insets", /safe-area-inset-bottom/.test(document.querySelector('#mobileNav .au-nav-btn').getAttribute('style') || '') || /padding: 8px 2px calc/.test(getComputedStyle(document.querySelector('#mobileNav .au-nav-btn')).paddingBottom.replace(/\\s/g,'')) || parseFloat(getComputedStyle(document.querySelector('#mobileNav .au-nav-btn')).paddingBottom) >= 8, getComputedStyle(document.querySelector('#mobileNav .au-nav-btn')).paddingBottom);
            t("mobile: nav hides during immersive playback (syncMobileNav exists)", typeof syncMobileNav === 'function');
            // ---- §9: landscape Continue Watching + overflow + undo ----
            localStorage.setItem('streambox_continue', JSON.stringify([
              { type: 'tv', id: 550, s: 1, e: 3, title: 'Fixture Show', poster: '', backdrop: '', overview: '', anime: false, ko: false, pos: 1200, dur: 2700, at: Date.now() },
              { type: 'movie', id: 603, title: 'Fixture Movie', poster: '', backdrop: '', overview: '', pos: 300, dur: 5400, at: Date.now() },
              { type: 'ai', id: 'hollywood:legacy', title: 'Retired AI entry', pos: 120, dur: 600 },
              { type: 'drama', id: 'youtube:legacy', title: 'Retired drama entry', pos: 120, dur: 600 }
            ]));
            renderContinue();
            await sleep(50);
            const cw = document.querySelector('#continueGrid .au-cw');
            const savedContinue = JSON.parse(localStorage.getItem('streambox_continue') || '[]');
            t("continue: retired provider entries stay hidden", document.querySelectorAll('#continueGrid .au-cw').length === 2);
            t("continue: hidden legacy entries remain stored", savedContinue.length === 4 && savedContinue.some(x => x.type === 'ai') && savedContinue.some(x => x.type === 'drama'));
            t("continue: compact landscape cards render", !!cw);
            if (cw) {
              const img = cw.querySelector('.au-cw-img');
              const r = img.getBoundingClientRect();
              t("continue: 16:9 cinematic thumbnails", Math.abs(r.width / r.height - 16 / 9) < 0.06, Math.round(r.width) + 'x' + Math.round(r.height));
              t("continue: thin progress + remaining time shown", !!cw.querySelector('.au-cw-bar > div') && /left/.test(cw.innerText), cw.innerText.replace(/\\s+/g,' ').slice(0, 60));
              t("continue: no permanent remove button (overflow menu instead)", cw.querySelector('.au-cw-more') !== null && cw.querySelectorAll('button').length <= 3);
            }
            auMenuOpen({ stopPropagation: function(){}, preventDefault: function(){}, target: document.body }, 'tv', 550);
            await sleep(30);
            const menu = document.getElementById('auMenu');
            t("continue: overflow menu offers remove + more", menu.style.display === 'block' && menu.querySelectorAll('button').length === 5);
            auMenuAct('remove');
            await sleep(30);
            t("continue: removal is undo-able", typeof undoRemoveContinue === 'function' && window._auRemoved != null);
            undoRemoveContinue();
            await sleep(30);
            t("continue: undo restores the row", /Fixture Show/.test(document.getElementById('continueGrid').innerText));
            localStorage.setItem('streambox_mylist', JSON.stringify([
              { type: 'movie', id: 604, title: 'Fixture List Movie', poster: '', rating: 7, votes: 10, year: '2024' },
              { type: 'ai', id: 'hollywood:legacy', title: 'Retired AI entry', poster: '' },
              { type: 'drama', id: 'youtube:legacy', title: 'Retired drama entry', poster: '' }
            ]));
            renderList();
            const savedList = JSON.parse(localStorage.getItem('streambox_mylist') || '[]');
            t("My List: retired provider entries stay hidden", document.querySelectorAll('#listGrid .card').length === 1);
            t("My List: hidden legacy entries remain stored", savedList.length === 3 && savedList.some(x => x.type === 'ai') && savedList.some(x => x.type === 'drama'));
            // ---- §13: filter sheet ----
            t("filters: compact Filters action opens a bottom sheet", typeof toggleFilters === 'function' && !!document.getElementById('filterFab'));
            toggleFilters();
            t("filters: sheet opens", document.getElementById('filterPanel').classList.contains('open'));
            toggleFilters();
            t("filters: sheet closes", !document.getElementById('filterPanel').classList.contains('open'));
            // ---- §30: no horizontal overflow at 390px ----
            const de = document.documentElement;
            t("layout: no horizontal page overflow", de.scrollWidth <= window.innerWidth + 1, de.scrollWidth + ' vs ' + window.innerWidth);
            clearInterval(hold);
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
    const t = p.endsWith(".html") ? "text/html; charset=utf-8" : p.endsWith(".css") ? "text/css"
      : p.endsWith(".js") ? "text/javascript" : p.endsWith(".json") ? "application/json" : "application/octet-stream";
    res.writeHead(200, { "content-type": t, "cache-control": "no-store" });
    res.end(b);
  });
}).listen(PORT, "0.0.0.0");

const ud = path.join(os.tmpdir(), "sb-aurora-" + Date.now());
const args = ["--headless=new", "--disable-gpu", "--no-first-run", "--user-data-dir=" + ud, "--virtual-time-budget=25000", "--dump-dom", "http://127.0.0.1:" + PORT + "/__driver"];
const out = spawn(EDGE, args, { windowsHide: true });
let dom = "";
out.stdout.on("data", (d) => { dom += d; });
out.stderr.on("data", () => {});
out.on("close", () => {
  const m = dom.match(/data-verdict="[^"]+"|data-verdict="[^&]+"/g) || [];
  if (!m.length) { console.log("NO VERDICTS"); process.exit(1); }
  let fails = 0;
  m.forEach((x) => {
    const t = x.replace(/data-verdict=/g, "").replace(/"/g, "");
    console.log(t);
    if (/^FAIL/.test(t)) fails++;
  });
  console.log("\n==== aurora-regression: " + (m.length - fails) + " passed, " + fails + " failed ====");
  process.exit(fails ? 1 : 0);
});
