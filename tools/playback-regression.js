#!/usr/bin/env node
/* StreamBox playback regression suite (P0 class).
   Boots the REAL index.html in headless Edge behind a same-origin driver
   page, stubs the command transport (every play/pause/seek/reload the app
   can issue is recorded), then verifies:

   1. PAUSE AUTHORITY (120s soak): a deliberate pause survives recovery
      storms, stale provider echoes, rogue resume attempts, gesture hooks,
      visibility flips, resize/orientation storms and 120s of the app's own
      watchdog timers - ZERO unauthorized play/reload commands.
   2. ROGUE RESUME: a play event we did not command while the viewer paused
      is swallowed/bounded-pause-reasserted - never a resume.
   3. FLAP RECOVERY (the "source keeps pausing itself" fix) still works:
      uncommanded pause->play flaps restore playing intent and trigger ONE
      bounded recovery.
   4. BLANK PLAYER: the dead-man path ends in the actionable playerDead card;
      Retry restarts the load.
   5. FULLSCREEN LIFECYCLE: rapid taps coalesce to ONE transition; duplicate
      fullscreenchange events never flap cinema.
   6. GEOMETRY: resize/orientation storms never recreate the player or move
      the player box.

   Exit 0 = every scenario passed. No fabricated results: every assertion
   reads real app state.
*/
"use strict";
const http = require("http");
const fs = require("fs");
const path = require("path");
const os = require("os");
const { spawn } = require("child_process");

const ROOT = path.join(__dirname, "..");
const PORT = 8797;
const EDGE = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
if (!fs.existsSync(EDGE)) { console.log("no headless Edge at " + EDGE); process.exit(1); }

const DRIVER = `<!DOCTYPE html><html><head><meta charset="utf-8"></head><body>
<div id="results"></div>
<iframe id="app" src="/index.html?calm=1" style="width:1280px;height:720px"></iframe>
<script>
(function(){
  var out = document.getElementById('results');
  var pass = 0, fail = 0;
  function say(ok, name, detail){
    if (ok) pass++; else fail++;
    var d = document.createElement('div');
    d.setAttribute('data-verdict', (ok ? 'PASS ' : 'FAIL ') + name + (detail ? ' :: ' + detail : ''));
    d.textContent = d.getAttribute('data-verdict');
    out.appendChild(d);
  }
  function done(){
    var d = document.createElement('div');
    d.setAttribute('data-verdict', 'SUMMARY pass=' + pass + ' fail=' + fail);
    d.textContent = d.getAttribute('data-verdict');
    out.appendChild(d);
    window._done = true;
  }
  var fr = document.getElementById('app');
  fr.addEventListener('load', function(){ setTimeout(run, 1200); });

  function run(){
    if (window._ran) return; window._ran = true;
    var win = fr.contentWindow, doc = win.document;
    var log = [];
    try {
      // ---- stub the transport: every command the app can issue is recorded
      win.sendCmd = function(c){ log.push('sendCmd:' + c); };
      win.anipmSend = function(c){ log.push('anipm:' + c); };
      win.boltSend = function(m){ log.push('bolt:' + ((m && m.type) || '')); };
      win.zenSend = function(m){ log.push('zen:' + ((m && m.type) || '')); };
      win.coreSend = function(c){ log.push('core:' + c); };
      win.loadPlayer = function(){ log.push('loadPlayer'); };
      win.setMirror = function(){ log.push('setMirror'); };
      win.reloadKeepPos = function(){ log.push('reloadKeepPos'); };

      // ---- configure a playing session (eval: app state lives in script scope)
      win.eval([
        'mirror = "cinesrc";',
        'watchState = { type: "movie", id: 1, s: 1, e: 1, t: 0, anime: false };',
        'pState.paused = false; pState.cur = 300; pState.dur = 5400; pState.seeking = false;',
        'window._cinePlaying = true; window._cineReady = true; window._lastProgAt = Date.now();',
        'document.getElementById("watchView").classList.remove("hidden");'
      ].join('\\n'));

      // ============ 1. PAUSE AUTHORITY ============
      win.ctlToggle(); // the viewer pauses
      var afterPause = log.slice();
      say(afterPause.indexOf('sendCmd:pause') >= 0, 'pause reaches the provider', afterPause.join(','));
      say(win.eval('PBC.mayResume()') === false, 'intent recorded as paused after one ctlToggle');
      log.length = 0;

      // --- storm A: every recovery entry point must refuse while paused
      win.eval('recoverMidPlayStall("regression-storm");');
      win.eval('midPlayRescue("regression-storm");');
      win.eval('sgKick("regression-storm");');
      win.eval('sgRestart("regression-storm");');
      win.anipmPlayKick();
      var playsA = log.filter(function(x){ return /:(play)|bolt:play|zen:play|core:play|loadPlayer|setMirror/.test(x); });
      say(playsA.length === 0, 'recovery entry points refuse a deliberate pause', log.join(','));

      // --- storm B: stale provider play echo (in flight before the pause)
      win.eval('PBC.ourCmdAt = Date.now() - 400;'); // pause command 0.4s ago
      win.eval('window._userPauseAt = Date.now() - 400;');
      win.eval('PBC.adoptPlay();');
      say(win.eval('PBC.mayResume()') === false, 'stale play echo swallowed within the 1.5s window');

      // --- storm C: ROGUE resume (a play we did not command, after the window)
      log.length = 0;
      win.eval('PBC.ourCmdAt = Date.now() - 90000; window._userPauseAt = Date.now() - 90000;');
      win.eval('PBC.adoptPlay(); PBC.adoptPlay(); PBC.adoptPlay();');
      var roguePlays = log.filter(function(x){ return /:(play)|bolt:play|zen:play|core:play/.test(x) && !/pause/.test(x); });
      var roguePauses = log.filter(function(x){ return x === 'sendCmd:pause'; });
      say(roguePlays.length === 0, 'rogue resume never issues play', log.join(','));
      say(roguePauses.length >= 1 && roguePauses.length <= 2, 'rogue resume re-asserts pause, bounded (1-2)', 'pauses=' + roguePauses.length);
      say(win.eval('PBC.mayResume()') === false, 'intent survives the rogue resume');

      // --- storm D: a pending "tap anywhere" gesture must not fire on pause
      var gestureFired = false;
      win.eval('window._autoGo = function(){ window.__gestureFired = true; };');
      win.eval('PBC.noteIntent(false);');
      say(win.eval('window._autoGo') === null, 'deliberate pause disarms the autoplay gesture hook');

      // --- storm E: visibility + resize/orientation + fullscreenchange storms
      log.length = 0;
      var pb0 = doc.getElementById('playerBox').getBoundingClientRect();
      var fs0 = doc.body.classList.contains('video-fs');
      try {
        Object.defineProperty(doc, 'hidden', { configurable: true, get: function(){ return true; } });
        doc.dispatchEvent(new Event('visibilitychange'));
        Object.defineProperty(doc, 'hidden', { configurable: true, get: function(){ return false; } });
        doc.dispatchEvent(new Event('visibilitychange'));
      } catch(e){}
      for (var i = 0; i < 40; i++) {
        win.dispatchEvent(new Event('resize'));
        win.dispatchEvent(new Event('orientationchange'));
        doc.dispatchEvent(new Event('fullscreenchange'));
      }
      var stormMoves = log.filter(function(x){ return /loadPlayer|setMirror|reloadKeepPos/.test(x); });
      say(stormMoves.length === 0, 'visibility/resize/orientation/fullscreen storms never recreate the player', log.join(','));
      var pb1 = doc.getElementById('playerBox').getBoundingClientRect();
      say(Math.abs(pb0.width - pb1.width) < 2 && fs0 === doc.body.classList.contains('video-fs'),
        'player geometry + cinema state stable through the storms',
        pb0.width.toFixed(1) + '->' + pb1.width.toFixed(1));

      // --- storm F: delayed provider events from a STALE session + 120s soak
      //     (the app's own interval watchdogs run under virtual time)
      log.length = 0;
      win.eval([
        'window._soakPlays = 0;',
        'window.__soakT = setInterval(function(){',
        '  try {',
        '    PBC.adoptPlay();',                       // rogue attempts
        '    recoverMidPlayStall("soak");',
        '    var e1 = new MessageEvent("message", { origin: "https://cinesrc.st", data: { type: "cinesrc:play" } });',
        '    window.dispatchEvent(e1);',
        '    window.dispatchEvent(new Event("resize"));',
        '    window.dispatchEvent(new Event("orientationchange"));',
        '    sgTick();',
        '  } catch(e){}',
        '}, 2000);',
        'setTimeout(function(){ clearInterval(window.__soakT); }, 118000);'
      ].join('\\n'));

      // ============ 2/6. SOAK VERDICT first (120s of the app's own timers,
      // pause intent held throughout) ============
      setTimeout(function(){
        // this timer runs under the SAME virtual clock as the app's watchdogs
        var soakLog = log.slice();
        var soakPlays = soakLog.filter(function(x){ return /:(play)$|bolt:play|zen:play|core:play/.test(x); });
        var soakReloads = soakLog.filter(function(x){ return /loadPlayer|setMirror|reloadKeepPos/.test(x); });
        say(soakPlays.length === 0, '120s soak: zero unauthorized play commands under recovery storms', 'saw=' + soakPlays.join(','));
        say(soakReloads.length === 0, '120s soak: zero player recreations while paused', 'saw=' + soakReloads.join(','));
        say(win.eval('PBC.mayResume()') === false, '120s soak: pause intent still authoritative at the end');

        // ============ 3. FLAP RECOVERY (after the soak; separate intent) ============
        // the "source keeps pausing itself" fix must survive: 3 uncommanded
        // pause->play flaps restore playing intent and trip ONE recovery
        win.eval('PBC.noteIntent(true);'); // viewer wants playback again
        log.length = 0;
        win.eval([
          'PBC.ourCmdAt = 0; PBC.ourCmdPlay = null;',
          'window._stallCount = window._stallCount || 0; window.__sc0 = window._stallCount;',
          'for (var f = 0; f < 3; f++) { PBC.adoptPause(); PBC.adoptPlay(); }'
        ].join('\\n'));
        say(win.eval('PBC.userWantsPlay') === true, 'flap cycles restore playing intent (source-struggling class)');
        say(win.eval('PBC.flapBurst.length') === 0 && (win.eval('window._stallCount') - win.eval('window.__sc0')) === 1,
          '3 flaps trip exactly one bounded recovery',
          'stallCount delta=' + (win.eval('window._stallCount') - win.eval('window.__sc0')));

        // ============ 4. BLANK PLAYER ============
        log.length = 0;
        win.playerDeadShow('Regression: server not responding', 'another server');
        var dead = doc.getElementById('playerDead');
        say(!dead.classList.contains('hidden'), 'dead-man card shows an actionable error state');
        say(doc.getElementById('pdSwitch').textContent.indexOf('another server') >= 0, 'card offers a server switch');
        win.playerDeadRetry();
        say(log.indexOf('loadPlayer') >= 0, 'Retry restarts the load');
        say(dead.classList.contains('hidden'), 'Retry clears the card');

        // ============ 5. FULLSCREEN LIFECYCLE ============
        log.length = 0;
        win.eval('window._fsLastToggle = 0;');
        win.eval('try { ctlFullscreen(); } catch(e){}'); // enter #1
        var fsOn1 = doc.body.classList.contains('video-fs');
        win.eval('try { ctlFullscreen(); } catch(e){}'); // rapid second tap
        var fsOn2 = doc.body.classList.contains('video-fs');
        say(fsOn1 === true && fsOn2 === true, 'rapid double tap coalesces to ONE enter (no flap)');
        win.eval('window._fsLastToggle = 0; window._fsNative = false;');
        win.eval('try { ctlFullscreen(); } catch(e){}'); // exit
        say(doc.body.classList.contains('video-fs') === false, 'exit is one clean transition');
        for (var j = 0; j < 6; j++) doc.dispatchEvent(new Event('fullscreenchange'));
        say(doc.body.classList.contains('video-fs') === false, 'duplicate fullscreenchange events never re-enter cinema');

        // ============ 6. BUG-004: leaving the player disposes cleanly ============
        log.length = 0;
        win.eval('try { goHome({ preventDefault: function(){} }); } catch(e){}');
        setTimeout(function(){
          var afterLeave = log.slice();
          say(afterLeave.length === 0, 'leaving the player sends ZERO playback commands afterwards', afterLeave.join(','));
          say(doc.getElementById('watchView').classList.contains('hidden'), 'player view is left behind (no background playback)');
          done();
        }, 6000);
      }, 121000);
    } catch(e) {
      say(false, 'harness error', String(e && e.message));
      done();
    }
  }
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

const ud = path.join(os.tmpdir(), "sb-playback-reg-" + Date.now());
const args = [
  "--headless=new", "--disable-gpu", "--no-first-run",
  "--autoplay-policy=no-user-gesture-required",
  "--user-data-dir=" + ud,
  "--virtual-time-budget=140000",
  "--dump-dom",
  "http://127.0.0.1:" + PORT + "/__driver"
];
const out = spawn(EDGE, args, { windowsHide: true });
let dom = "";
out.stdout.on("data", (d) => { dom += d; });
out.stderr.on("data", () => {});
out.on("close", () => {
  const m = dom.match(/data-verdict="[^"]+"|data-verdict=&quot;[^&]+&quot;/g) || [];
  if (!m.length) {
    console.log("NO VERDICTS (harness did not complete)");
    process.exit(1);
  }
  let fails = 0;
  m.forEach((x) => {
    const t = x.replace(/data-verdict=|&quot;|"/g, "");
    console.log(t);
    if (/^FAIL/.test(t)) fails++;
    if (/^SUMMARY/.test(t) && !/fail=0/.test(t)) fails++;
  });
  console.log("\n==== playback-regression: " + (fails ? fails + " FAILURES" : "ALL PASS") + " ====");
  process.exit(fails ? 1 : 0);
});
