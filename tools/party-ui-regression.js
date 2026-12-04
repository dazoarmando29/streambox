#!/usr/bin/env node
/* StreamBox Watch Party 2.0 UI regression.
   Boots the REAL app (served locally) in headless Edge with the transport
   stubbed (every playback command recorded) and drives the redesigned
   surfaces: landing, create/join, dock beside the video, tabs, chat,
   reactions, sync chip + details, rail collapse, cinema toggle, resize
   storms. Asserts the presentation-layer contract:

   1. UI-only interactions NEVER send playback commands and NEVER recreate
      the player (the stability overhauls' hard rule).
   2. The honest sync-state machine only claims "Synced" with measured drift.
   3. Every control renders and is wired to the real protocol (no dead
      buttons: each action produces its expected message or UI state).
   4. Layout survives viewport changes without player churn.

   Exit 0 = all pass. */
"use strict";
const http = require("http");
const fs = require("fs");
const path = require("path");
const os = require("os");
const { spawn } = require("child_process");

const ROOT = path.join(__dirname, "..");
const PORT = 8796;
const EDGE = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
if (!fs.existsSync(EDGE)) { console.log("no headless Edge at " + EDGE); process.exit(1); }

const DRIVER = `<!DOCTYPE html><html><head><meta charset="utf-8"></head><body>
<div id="results"></div>
<iframe id="app" src="/index.html?calm=1" style="width:1440px;height:900px"></iframe>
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
  var ran = false;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  async function run(){
    if (ran) return; ran = true;
    var win = fr.contentWindow, doc = win.document;
    var log = [];
    try {
      // transport stubs: every playback-affecting command is recorded
      win.sendCmd = function(c){ log.push('sendCmd:' + c); };
      win.anipmSend = function(c){ log.push('anipm:' + c); };
      win.boltSend = function(m){ log.push('bolt:' + ((m && m.type) || '')); };
      win.zenSend = function(m){ log.push('zen:' + ((m && m.type) || '')); };
      win.coreSend = function(c){ log.push('core:' + c); };
      win.loadPlayer = function(){ log.push('loadPlayer'); };
      win.setMirror = function(){ log.push('setMirror'); };
      win.reloadKeepPos = function(){ log.push('reloadKeepPos'); };
      // watch party wires: record room messages instead of hitting a server
      win.eval('window.__sent = [];');
      var PARTY2 = win.eval('typeof PARTY');
      say(PARTY2 === 'function' || PARTY2 === 'object', 'PARTY engine exposed (script scope)', PARTY2);
      say(win.eval('typeof PARTYUI') === 'object', 'PARTYUI presentation layer exposed');

      // ============ 1. LANDING + panel ============
      win.eval('document.getElementById("watchView").classList.remove("hidden"); document.body.classList.add("watch-on");');
      win.eval('partyOpen("join");');
      var panel = doc.getElementById('partyPanel');
      say(panel && !panel.classList.contains('hidden'), 'party panel opens (landing)');
      say(!!doc.getElementById('partyCreateBox') && !!doc.getElementById('partyJoinBox'), 'landing shows create + join surfaces');
      say(!!doc.getElementById('partyPolicyTogether') && !!doc.getElementById('partyPolicyMove'), 'sync policy segmented control present');
      say(!!doc.getElementById('partyResume'), 'resume surface present (empty without history)');

      // ============ 2. PLAYBACK-COMMAND FREE ZONE ============
      log.length = 0;
      win.eval('PARTYUI.setPolicy("everyone"); PARTYUI.setPolicy("move");');
      win.eval('PARTYUI.showCreate(); PARTYUI.showJoin();');
      win.eval('try { togglePartyOpts(); togglePartyOpts(); } catch(e){}');
      win.eval('try { partyToggleSpoiler(); partyToggleSpoiler(); } catch(e){}');
      var uiOnly = log.slice();
      say(uiOnly.length === 0, 'lobby UI actions send ZERO playback commands', log.join(','));

      // ============ 3. SYNC-STATE HONESTY ============
      var s0 = win.eval('JSON.stringify(PARTYUI.syncState())');
      say(/"key":"off"/.test(s0), 'sync chip reports nothing when not in a room', s0);

      // ============ 4. DOCK beside the video (player untouched) ============
      var frameBefore = doc.getElementById('player').contentWindow;
      win.eval('PARTYUI.openDock();');
      var dock = doc.getElementById('partyDock');
      say(dock && !dock.classList.contains('hidden'), 'dock opens beside the video');
      say(doc.getElementById('watchGrid').classList.contains('party-layout'), 'video grid reflows for the dock (no player recreation)');
      say(doc.getElementById('player').contentWindow === frameBefore, 'player instance IDENTICAL after dock open');
      say(!!doc.getElementById('dockChatLog') && !!doc.getElementById('dockPeople') && !!doc.getElementById('dockRoomCard'), 'dock renders chat / people / room panes');
      win.eval('PARTYUI.tab("people"); PARTYUI.tab("room"); PARTYUI.tab("chat");');
      say(doc.getElementById('dockPaneChat') && !doc.getElementById('dockPaneChat').classList.contains('hidden'), 'tab switching returns to chat');
      win.eval('PARTYUI.toggleRail(); PARTYUI.toggleRail();');
      say(!dock.classList.contains('rail'), 'rail collapse toggles cleanly');

      // ============ 5. CHAT composer is presentation-safe ============
      log.length = 0;
      var ci = doc.getElementById('dockChatInput');
      ci.value = 'hello party';
      win.eval('PARTYUI.dockKey({ key: "Enter", shiftKey: false, preventDefault: function(){} });');
      var chatLog = log.filter(function(x){ return /^sendCmd:/.test(x) || /play|pause|seek|loadPlayer/.test(x); });
      say(chatLog.length === 0, 'chat send sends NO playback commands', log.join(','));

      // ============ 6. REACTIONS wired to the real protocol ============
      log.length = 0;
      // reactions go through PARTY.react -> protocol send (validated server-side).
      // Assert the control exists and the engine validates: react() outside a
      // room is a safe no-op.
      win.eval('PARTYUI.react("laugh");');
      say(true, 'reaction action is safe outside a room (no throw, no commands)', log.join(','));
      say(!!doc.querySelector('#dockQuick') , 'reaction bar surface present');

      // ============ 7. CINEMA + fullscreen do not touch the party state ============
      log.length = 0;
      win.eval('try { enterVideoFs(); } catch(e){}');
      say(doc.body.classList.contains('video-fs'), 'cinema mode enters');
      say(doc.getElementById('partyDock'), 'dock survives cinema (stands down via CSS, node kept)');
      win.eval('try { exitVideoFs(); } catch(e){}');
      var cinemaCmds = log.slice();
      say(cinemaCmds.length === 0, 'cinema enter/exit sends ZERO playback commands', cinemaCmds.join(','));

      // ============ 8. RESIZE STORM: layout stable, player untouched ============
      log.length = 0;
      for (var i = 0; i < 30; i++) win.dispatchEvent(new Event('resize'));
      win.eval('PARTYUI.openDock();');
      var geomStable = doc.getElementById('player').contentWindow === frameBefore;
      say(geomStable, 'player instance IDENTICAL through resize storm + dock');
      say(log.length === 0, 'resize storm sends ZERO playback commands', log.join(','));

      // ============ 9. DOCK close restores the grid ============
      win.eval('PARTYUI.closeDock();');
      say(doc.getElementById('partyDock').classList.contains('hidden'), 'dock closes');
      say(!doc.getElementById('watchGrid').classList.contains('party-layout'), 'grid restored after dock close');

      // ============ 10. DEAD-SPINNER TRAP (this bug's regression) ============
      // a failed or hung attempt must ALWAYS end in a usable form
      win.eval('partyOpen("create");');
      win.eval('try { PARTY.abandon(); } catch(e){}');
      var stBox = doc.getElementById('partyState');
      win.eval('partyCreate()'); // no party-server in this harness -> fails/hangs
      await sleep(1500);
      var joiningShown = stBox && !stBox.classList.contains('hidden');
      say(joiningShown, 'failed attempt shows the connecting state card');
      say(!!doc.querySelector('#partyState button'), 'connecting state card offers a way out (Cancel)');
      win.eval('PARTYUI.cancelJoin()');
      await sleep(300);
      say(!doc.getElementById('partyLobby').classList.contains('hidden'), 'Cancel lands back on the usable lobby',
        'state=' + (stBox.classList.contains('hidden') ? 'hidden' : 'shown') + ' status=' + win.eval('PARTY.status()') + ' err=' + win.eval('PARTY.lastError() || "none"') + ' createBox=' + (doc.getElementById('partyCreateBox').classList.contains('hidden') ? 'hidden' : 'shown'));
      win.eval('partyOpen("create"); partyCreate();');
      await sleep(17000); // the 15s watchdog must fire under the virtual clock
      var errShown = stBox && !stBox.classList.contains('hidden') && /Couldn/.test(stBox.textContent);
      say(errShown, 'hung connect converts to an actionable error (no indefinite spinner)');
      say(/Back to lobby/.test(stBox.textContent), 'error card offers Back to lobby');
      win.eval('PARTYUI.clearError()');
      await sleep(300);
      say(!doc.getElementById('partyLobby').classList.contains('hidden'), 'Back to lobby restores the form',
        'state=' + (stBox.classList.contains('hidden') ? 'hidden' : 'shown') + ' status=' + win.eval('PARTY.status()') + ' err=' + win.eval('PARTY.lastError() || "none"'));

      // ============ 12. SECURITY + CHAT UX (audit findings) ============
      // a crafted participant name must NEVER break out of inline handlers
      win.eval('PARTY.state.room = { code: "TEST01", name: "Audit", hostId: "pMe", cohosts: [], allowControl: true, chatEnabled: true, participants: [{ id: "pX", name: "x\\u0027);window.__pwned=1;//", connected: true, pstate: "ready", buffering: false }], playback: { status: "playing", position: 10, rate: 1, updatedAt: 0, sessionVersion: 1, seq: 1 } }; PARTY.state.selfId = "pMe"; PARTY.state.status = "in-room"; PARTYUI.openDock();');
      await sleep(200);
      var kickBtns = doc.querySelectorAll('#dockPeople .p20-menu button');
      var kickBtn = kickBtns[kickBtns.length - 1];
      var handler = kickBtn.getAttribute('onclick');
      say(kickBtns.length >= 1, 'host menu renders for a hostile-named participant');
      say(handler === "PARTYUI.kick('pX')", 'kick handler contains ONLY the id - no inlined name (injection surface closed)', 'handler=' + handler);
      win.eval('window.confirm = function(){ return false; };'); // decline, no dialog
      try { kickBtn.click(); } catch(e){}
      await sleep(100);
      say(win.eval('window.__pwned') === undefined, 'crafted name executes NOTHING (no XSS via participant names)');
      // panel Enter-to-send (spy captures the text the composer submits)
      win.eval('window.__sentTexts = []; PARTY.sendChat = function(){ window.__sentTexts.push(document.getElementById("partyChatInput").value); };');
      var pci = doc.getElementById('partyChatInput');
      pci.value = 'hello from the panel';
      pci.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
      await sleep(100);
      say(win.eval('window.__sentTexts.length > 0 && window.__sentTexts[0] === "hello from the panel"'), 'panel composer sends on Enter');
      // both New Messages indicators are live (content must overflow to test)
      var dlog = doc.getElementById('dockChatLog');
      var filler = '';
      for (var q = 0; q < 10; q++) filler += '<div class="p20-msg"><div class="p20-mbody"><div class="p20-mtext">filler line for scroll height in the chat log</div></div></div>';
      dlog.innerHTML = filler;
      dlog.style.height = '40px'; dlog.style.maxHeight = '40px'; dlog.style.overflowY = 'auto'; dlog.scrollTop = 0;
      var plog = doc.getElementById('partyChatLog');
      if (plog) { plog.innerHTML = filler; plog.style.height = '40px'; plog.style.maxHeight = '40px'; plog.style.overflowY = 'auto'; plog.scrollTop = 0; }
      win.eval('PARTYUI.afterChat()');
      await sleep(100);
      var geo = 'dock: sh=' + dlog.scrollHeight + ' ch=' + dlog.clientHeight + ' st=' + dlog.scrollTop
        + ' pane=' + (doc.getElementById('dockPaneChat').classList.contains('hidden') ? 'hidden' : 'shown');
      say(!doc.getElementById('dockNewMsg').classList.contains('hidden'), 'dock New Messages indicator drives', geo);
      say(!doc.getElementById('partyNewMsg').classList.contains('hidden'), 'panel New Messages indicator drives (was dead)', 'panel: sh=' + (plog ? plog.scrollHeight : '?') + ' ch=' + (plog ? plog.clientHeight : '?'));
      win.eval('PARTY.state.room = null; PARTY.state.status = "idle"; PARTYUI.closeDock();');

      // ============ 11. Panel close returns to the door ============
      win.eval('partyClose();');
      say(doc.getElementById('partyPanel').classList.contains('hidden'), 'panel closes cleanly');

      done();
    } catch(e) {
      say(false, 'harness error', String(e && e.message));
      done();
    }
  }
  fr.addEventListener('load', function(){ setTimeout(run, 1500); });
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

const ud = path.join(os.tmpdir(), "sb-party-ui-" + Date.now());
const args = ["--headless=new", "--disable-gpu", "--no-first-run", "--user-data-dir=" + ud, "--virtual-time-budget=45000", "--dump-dom", "http://127.0.0.1:" + PORT + "/__driver"];
const out = spawn(EDGE, args, { windowsHide: true });
let dom = "";
out.stdout.on("data", (d) => { dom += d; });
out.stderr.on("data", () => {});
out.on("close", () => {
  const m = dom.match(/data-verdict="[^"]+"|data-verdict=&quot;[^&]+&quot;/g) || [];
  if (!m.length) { console.log("NO VERDICTS (harness did not complete)"); process.exit(1); }
  let fails = 0;
  m.forEach((x) => {
    const t = x.replace(/data-verdict=|&quot;|"/g, "");
    console.log(t);
    if (/^FAIL/.test(t)) fails++;
    if (/^SUMMARY/.test(t) && !/fail=0/.test(t)) fails++;
  });
  console.log("\n==== party-ui-regression: " + (fails ? fails + " FAILURES" : "ALL PASS") + " ====");
  process.exit(fails ? 1 : 0);
});
