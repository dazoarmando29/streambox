#!/usr/bin/env node
/* Player chrome & caption placement — deterministic regression suite.
   Drives the REAL page (tap grammar, HUD wake/hide, caption lift/placement)
   from the real index.html in headless Edge.

   Locks the player bug batch:
     - fullscreen hover wake (desktop): hud-off catch over the picture
     - mobile tap grammar: one tap show / one tap minimize, double-tap seek
     - the double-tap race (dismiss grace must outlive the 320ms seek window)
     - captions BOTTOM by default on every device (old mobile default was top)
     - one-time migration of the old stored "top" default; user choices win
     - captions lift above the bar when it shows, settle when it minimizes
     - position-aware lift (top/center never get a stretched second anchor)
     - clamp + resize re-measure (rotate/split-screen never strand the lift)
   Exit 0 = all pass. */
"use strict";
const http = require("http");
const fs = require("fs");
const path = require("path");
const os = require("os");
const { spawn } = require("child_process");

const ROOT = path.join(__dirname, "..");
const PORT = 8793;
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
          function sleep(ms){ return new Promise(function(r){ setTimeout(r, ms); }); }
          function tap(x){ document.getElementById('tapLayer').dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, clientX: x, clientY: 120, button: 0 })); }
          function hover(){ document.getElementById('tapLayer').dispatchEvent(new MouseEvent('mousemove', { bubbles: true, cancelable: true, clientX: 100, clientY: 100 })); }
          function freeze(){ clearTimeout(window._idleT); }
          try {
            mirror = "cinesrc"; subsOn = true; subSource = "ours";
            document.getElementById("watchView").classList.remove("hidden");
            window._tapThru = false;
            pState.seeking = false; pState.paused = false; pState.cur = 6;
            tapLayerSync();
            const tl = document.getElementById("tapLayer");
            const bar = document.getElementById("ctlBar");
            const box = document.getElementById("playerBox");
            const ov = document.getElementById("capOverlay");
            const fine = !!(window.matchMedia && window.matchMedia("(pointer: fine)").matches);
            subFile = { cues: [{ s: 5, e: 8, text: "hello there" }, { s: 5, e: 7, text: "overlapping line" }], pos: "bottom", offset: 0 };
            // ============ TAP LAYER ENGAGEMENT ============
            t("chrome: tap layer engaged over the picture (our bar drives)", box.classList.contains("tap-catch") && getComputedStyle(tl).display !== "none");
            t("chrome: bar never under the tap layer (z-order)", parseInt(getComputedStyle(bar).zIndex || "0", 10) >= parseInt(getComputedStyle(tl).zIndex || "0", 10));
            t("chrome: caption overlay never swallows taps", getComputedStyle(ov).pointerEvents === "none");
            // ============ MOBILE MUTED-START RECOVERY ============
            const audioPrompt = document.getElementById("audioPrompt");
            const oldAudioState = { mirror, muted: pState.muted, paused: pState.paused, armed: window._audioPromptArmed, intent: window._userMuteIntent };
            const oldSendCmd = sendCmd, oldAniSend = anipmSend;
            const cineAudioCmds = [], aniAudioCmds = [];
            document.body.classList.add("touch-capable");
            window._audioPromptArmed = true; window._userMuteIntent = false;
            mirror = "cinesrc"; pState.paused = true; pState.muted = false;
            sendCmd = (command, args) => cineAudioCmds.push({ command, args });
            window.dispatchEvent(new MessageEvent("message", { origin: "https://cinesrc.st", data: { type: "cinesrc:volumechange", muted: true, volume: 1 } }));
            t("audio: muted CineSrc startup exposes a tap-for-sound action", !audioPrompt.classList.contains("hidden"));
            const audioRect = audioPrompt.getBoundingClientRect();
            t("audio: sound action is a thumb-sized target above the provider frame", getComputedStyle(audioPrompt).display !== "none" && audioRect.width >= 48 && audioRect.height >= 48 && parseInt(getComputedStyle(audioPrompt).zIndex || "0", 10) > parseInt(getComputedStyle(tl).zIndex || "0", 10));
            t("audio: startup mute is not overridden without a gesture", !cineAudioCmds.some(x => x.command === "setMuted" && x.args && x.args[0] === false));
            audioPrompt.click();
            t("audio: CineSrc tap sends the documented unmute command", cineAudioCmds.some(x => x.command === "setMuted" && x.args && x.args[0] === false));
            t("audio: CineSrc prompt dismisses after the user requests sound", audioPrompt.classList.contains("hidden"));
            mirror = "anipm"; pState.paused = true; pState.muted = false;
            anipmSend = (command, args) => aniAudioCmds.push({ command, args });
            window.dispatchEvent(new MessageEvent("message", { origin: "https://ani.pm", data: { ns: "anipm.player", event: "volumechange", data: { muted: true, volume: 1 } } }));
            t("audio: muted AniPM startup exposes the same sound action", !audioPrompt.classList.contains("hidden"));
            audioPrompt.click();
            t("audio: AniPM tap sends its documented unmute command", aniAudioCmds.some(x => x.command === "setMuted" && x.args && x.args.muted === false));
            window._userMuteIntent = true; pState.muted = true; playerAudioPromptSync();
            t("audio: an intentional mute never shows the recovery prompt", audioPrompt.classList.contains("hidden"));
            sendCmd = oldSendCmd; anipmSend = oldAniSend;
            mirror = oldAudioState.mirror; pState.muted = oldAudioState.muted; pState.paused = oldAudioState.paused;
            window._audioPromptArmed = oldAudioState.armed; window._userMuteIntent = oldAudioState.intent;
            document.body.classList.remove("touch-capable"); ctlPaint();
            // ============ ONE TAP SHOW / ONE TAP MINIMIZE ============
            hideHud(); freeze();
            t("tap: bar starts hidden", bar.classList.contains("bar-hidden"));
            tap(60); freeze(); // left zone, single tap on hidden bar
            t("tap: one tap SHOWS the hidden bar instantly", !bar.classList.contains("bar-hidden"));
            tap(640); freeze(); // mid zone: never a seek zone
            await sleep(500); freeze();
            t("tap: one tap on the shown bar MINIMIZES it", bar.classList.contains("bar-hidden"));
            // ============ DOUBLE-TAP SEEK ============
            const origSeek = ctlSeekRel;
            const seeks = [];
            ctlSeekRel = function(d){ seeks.push(d); };
            pokeHud(); freeze();
            tap(60); tap(60); // double tap left
            await sleep(500); freeze();
            t("tap: double tap LEFT seeks -10s", seeks.length === 1 && seeks[0] === -10, "seeks=" + seeks.join(","));
            t("tap: double tap keeps the bar up (dismiss cancelled)", !bar.classList.contains("bar-hidden"));
            seeks.length = 0;
            tap(1200); tap(1200); // double tap right
            await sleep(500); freeze();
            t("tap: double tap RIGHT seeks +30s", seeks.length === 1 && seeks[0] === 30, "seeks=" + seeks.join(","));
            // the RACE: a slower double tap (300ms apart) must still seek and
            // must NOT have its bar hidden by the dismiss timer first
            seeks.length = 0;
            hideHud(); freeze(); tap(60); freeze(); // wake
            await sleep(300);
            tap(60); freeze(); // second tap inside the 320ms window
            await sleep(250); freeze();
            t("tap: slow double tap (300ms) still seeks AND keeps the bar", seeks.length === 1 && seeks[0] === -10 && !bar.classList.contains("bar-hidden"), "seeks=" + seeks.join(",") + " hidden=" + bar.classList.contains("bar-hidden"));
            ctlSeekRel = origSeek;
            // ============ FULLSCREEN HOVER WAKE (desktop fix) ============
            hideHud(); freeze();
            t("hover: hiding the bar arms the hud-off catch", box.classList.contains("hud-off"));
            const pe = getComputedStyle(tl).pointerEvents;
            t("hover: hidden bar -> layer CATCHES the pointer", pe === "auto", "pointer-events=" + pe);
            hover(); freeze();
            t("hover: moving over the picture WAKES the bar", !bar.classList.contains("bar-hidden") && !box.classList.contains("hud-off"));
            const pe2 = getComputedStyle(tl).pointerEvents;
            t("hover: shown bar -> layer transparent (provider buttons reachable)", fine ? pe2 === "none" : pe2 === "auto", "pointer-events=" + pe2 + " fine=" + fine);
            hideHud(); freeze(); hover(); freeze();
            t("hover: wake works repeatedly (self-healing)", !bar.classList.contains("bar-hidden"));
            // ============ CAPTION PLACEMENT ============
            t("caps: default position is BOTTOM on every device", DEF_SUBPOS === "bottom");
            // migration: old mobile "top" default flips once, user choices win
            document.body.classList.add("touch-capable");
            const o1 = { pos: "top", cues: [{ s: 1, e: 2, text: "x" }] };
            migrateSubPos(o1);
            t("caps: old mobile top default migrates to BOTTOM", o1.pos === "bottom" && o1.posv === 2, "pos=" + o1.pos);
            const o2 = { pos: "top", posv: 2, cues: [{ s: 1, e: 2, text: "x" }] };
            migrateSubPos(o2);
            t("caps: user-chosen top (posv 2) is NEVER migrated", o2.pos === "top");
            document.body.classList.remove("touch-capable");
            if (!fine || true) {
              const touchNow = (window.matchMedia && window.matchMedia("(pointer: coarse)").matches) || document.body.classList.contains("touch-capable");
              if (!touchNow) {
                const o3 = { pos: "top", cues: [{ s: 1, e: 2, text: "x" }] };
                migrateSubPos(o3);
                t("caps: desktop top choices are untouched", o3.pos === "top");
              } else {
                t("caps: desktop top choices are untouched (skipped - coarse env)", true);
              }
            }
            // lift geometry: bottom captions ride ABOVE the visible chrome
            subFile.pos = "bottom"; pokeHud(); freeze(); paintCaps(true);
            // expected value mirrors the engine's LOCAL layout math (offsetTop):
            // identical to rect math unrotated, correct under the fs-rotate transform
            const bh = box.clientHeight;
            let need = 0;
            ["ctlBar", "skipFloat", "upNextCard"].forEach(function(id){
              const el = document.getElementById(id);
              if (!el || el.classList.contains("hidden") || el.offsetParent === null) return;
              const h = el.offsetHeight;
              if (!h) return;
              need = Math.max(need, bh - el.offsetTop + 18);
            });
            const expect = Math.min(need, Math.round(bh * 0.7));
            const got = ov.style.bottom;
            t("caps: bar up lifts bottom captions above the chrome (clamped)", got === expect + "px" && expect > 0, "bottom=" + got + " expected=" + expect + "px need=" + need + " boxH=" + bh);
            // the Skip pill lives in the caption band: show it -> the lift clears it
            const sf = document.getElementById("skipFloat");
            sf.classList.remove("hidden");
            capLiftRefresh();
            const sfClear = bh - sf.offsetTop + 18;
            t("caps: lift clears the floating Skip pill when it shows", parseInt(ov.style.bottom || "0", 10) >= Math.min(sfClear, Math.round(bh * 0.7)), "bottom=" + ov.style.bottom + " pillClear=" + sfClear);
            sf.classList.add("hidden"); capLiftRefresh();
            // the Up Next card too
            const un = document.getElementById("upNextCard");
            un.classList.remove("hidden"); capLiftRefresh();
            const unClear = bh - un.offsetTop + 18;
            t("caps: lift clears the Up Next card when it shows", parseInt(ov.style.bottom || "0", 10) >= Math.min(unClear, Math.round(bh * 0.7)), "bottom=" + ov.style.bottom + " cardClear=" + unClear);
            hideUpNext(); capLiftRefresh();
            t("caps: card gone -> lift settles back to the bar height", ov.style.bottom === expect + "px", "bottom=" + ov.style.bottom);
            hideHud(); freeze(); paintCaps(true);
            t("caps: bar minimized settles captions back DOWN", ov.style.bottom === "", "bottom=" + ov.style.bottom);
            // top/center: never a stretched second anchor
            subFile.pos = "top"; pokeHud(); freeze(); paintCaps(true);
            t("caps: top captions keep ONE anchor (no stretched box)", ov.style.bottom === "" && ov.classList.contains("bar-lift"), "bottom=" + ov.style.bottom);
            subFile.pos = "center"; paintCaps(true);
            t("caps: center captions keep ONE anchor too", ov.style.bottom === "" && ov.classList.contains("bar-lift"));
            // position change with the bar up reconciles the lift
            subFile.pos = "bottom"; paintCaps(true);
            t("caps: position change with bar up re-anchors the lift", ov.style.bottom === expect + "px", "bottom=" + ov.style.bottom);
            // resize/orientation re-measures instead of stranding a stale lift
            ov.style.bottom = "999px"; // poison: a stale measurement
            window.dispatchEvent(new Event("resize"));
            t("caps: resize re-measures the lift (no stale offset)", ov.style.bottom === expect + "px", "bottom=" + ov.style.bottom);
            // settle everything
            subFile.pos = "bottom"; hideHud(); freeze();
            t("caps: end state settled (bar down, captions down)", ov.style.bottom === "" && bar.classList.contains("bar-hidden"));
            // ============ ALWAYS-LANDSCAPE FULLSCREEN (mobile incl. iPhone/iPad) ============
            // iOS/iPadOS browsers never allow page-initiated rotation locks -
            // fullscreen must become landscape via the sideways-player fallback
            document.body.classList.add("touch-capable");
            document.body.classList.add("video-fs"); // fullscreen active (cinema mode)
            const so = screen.orientation;
            const origLock = so ? so.lock : null;
            const lockCalls = [];
            if (so) so.lock = function(v){ lockCalls.push(String(v)); return Promise.resolve(); };
            Object.defineProperty(window, "innerWidth", { value: 600, configurable: true });
            Object.defineProperty(window, "innerHeight", { value: 1000, configurable: true });
            fsRotateSync();
            t("landscape: portrait fullscreen arms the sideways fallback (iOS path)", document.body.classList.contains("fs-rotate"));
            const bst = box.style;
            t("landscape: player laid out LANDSCAPE and rotated into the portrait screen", bst.getPropertyValue("transform") === "rotate(-90deg)" && bst.getPropertyValue("width") === "1000px" && bst.getPropertyValue("height") === "600px", "w=" + bst.getPropertyValue("width") + " h=" + bst.getPropertyValue("height") + " tr=" + bst.getPropertyValue("transform"));
            t("landscape: rotate hint shown only while the player is sideways", getComputedStyle(document.getElementById("fsRotateHint")).display === "block");
            // seek zones follow the CONTENT under -90deg (content x = H - clientY):
            // content-LEFT is screen BOTTOM, content-RIGHT is screen TOP
            ctlSeekRel = function(d){ seeks.push(d); };
            seeks.length = 0;
            tl.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, clientX: 10, clientY: 950, button: 0 }));
            tl.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, clientX: 10, clientY: 950, button: 0 }));
            await sleep(450); freeze();
            t("landscape: rotated double tap on CONTENT-left seeks -10s", seeks.length === 1 && seeks[0] === -10, "seeks=" + seeks.join(","));
            seeks.length = 0;
            tl.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, clientX: 10, clientY: 30, button: 0 }));
            tl.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, clientX: 10, clientY: 30, button: 0 }));
            await sleep(450); freeze();
            t("landscape: rotated double tap on CONTENT-right seeks +30s", seeks.length === 1 && seeks[0] === 30, "seeks=" + seeks.join(","));
            ctlSeekRel = origSeek;
            // caption lift uses offset geometry - correct UNDER the rotation too
            subFile.pos = "bottom"; pokeHud(); freeze(); paintCaps(true);
            const rotLift = parseInt(ov.style.bottom || "0", 10);
            t("landscape: caption lift survives the rotation (transform-safe geometry)", rotLift > 0 && rotLift <= Math.round(1000 * 0.7), "bottom=" + ov.style.bottom);
            // device turned to real landscape -> the fallback stands down
            Object.defineProperty(window, "innerWidth", { value: 1000, configurable: true });
            Object.defineProperty(window, "innerHeight", { value: 600, configurable: true });
            fsRotateSync();
            t("landscape: real landscape viewport stands the fallback down", !document.body.classList.contains("fs-rotate") && bst.getPropertyValue("transform") === "" && getComputedStyle(document.getElementById("fsRotateHint")).display === "none");
            // Android/WebView channel: the real orientation lock is requested on entry
            Object.defineProperty(window, "innerWidth", { value: 600, configurable: true });
            Object.defineProperty(window, "innerHeight", { value: 1000, configurable: true });
            enterVideoFs(); freeze();
            t("landscape: fullscreen entry requests the landscape lock (Android/WebView)", lockCalls.indexOf("landscape") >= 0, "calls=" + lockCalls.join(","));
            t("landscape: fullscreen entry arms the fallback too (iOS covers)", document.body.classList.contains("fs-rotate"));
            exitVideoFs(); freeze();
            t("landscape: leaving fullscreen clears the rotation completely", !document.body.classList.contains("fs-rotate") && bst.getPropertyValue("transform") === "");
            if (so && origLock) so.lock = origLock;
            document.body.classList.remove("touch-capable");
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

const ud = path.join(os.tmpdir(), "sb-player-chrome-" + Date.now());
const args = ["--headless=new", "--disable-gpu", "--no-first-run", "--user-data-dir=" + ud, "--virtual-time-budget=20000", "--dump-dom", "http://127.0.0.1:" + PORT + "/__driver"];
const out = spawn(EDGE, args, { windowsHide: true });
let dom = "";
out.stdout.on("data", (d) => { dom += d; });
out.stderr.on("data", () => {});
out.on("close", () => {
  const m = dom.match(/data-verdict="[^"]+"|data-verdict="[^&]+"/g) || [];
  if (!m.length) { console.log("NO VERDICTS"); process.exit(1); }
  let fails = 0;
  m.forEach((x) => {
    const t = x.replace(/data-verdict=/g, "").replace(/"/g, "").replace(/"/g, "");
    console.log(t);
    if (/^FAIL/.test(t)) fails++;
  });
  console.log("\n==== player-chrome-regression: " + (m.length - fails) + " passed, " + fails + " failed ====");
  process.exit(fails ? 1 : 0);
});
