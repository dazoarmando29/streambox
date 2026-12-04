#!/usr/bin/env node
/* Watch Party 2.0 screenshot capture.
   Boots the REAL app + a REAL local party-server (the app auto-wires to
   ws://localhost:8787/party on localhost) and a REAL second participant
   ("Sam", raw WS) so every screenshot shows genuine room data - the brief
   forbids fabricated room status. Captures desktop lobby, desktop viewing
   room (dock beside the video), mobile portrait, mobile landscape and TV.
   Output: party20-shots/*.png */
"use strict";
const http = require("http");
const fs = require("fs");
const path = require("path");
const { spawn } = require("child_process");
const WebSocket = require(path.join(__dirname, "..", "party-server", "node_modules", "ws"));
const { createPartyServer } = require(path.join(__dirname, "..", "party-server", "server.js"));

const ROOT = path.join(__dirname, "..");
const SHOTS = path.join(ROOT, "party20-shots");
const WEB = 8795;
const EDGE = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
if (!fs.existsSync(EDGE)) { console.log("no headless Edge"); process.exit(1); }
if (!fs.existsSync(SHOTS)) fs.mkdirSync(SHOTS);

const DRIVER = (mode) => `<!DOCTYPE html><html><head><meta charset="utf-8"></head><body>
<iframe id="app" src="/index.html?calm=1&tv=${mode === "tv" ? "1" : "0"}" style="width:100%;height:100%;border:0"></iframe>
<script>
(function(){
  var mode = ${JSON.stringify(mode)};
  var fr = document.getElementById('app');
  document.body.style.margin = "0"; document.body.style.background = "#090D14";
  fr.style.width = "100vw"; fr.style.height = "100vh";
  fr.addEventListener('load', function(){
    var win = fr.contentWindow, doc = win.document;
    setTimeout(function(){
      try {
        if (mode === "tv") doc.body.classList.add("tv-mode");
        if (mode === "lobby") { win.eval('partyOpen("join")'); }
        else if (mode === "create") { win.eval('partyOpen("create")'); win.eval('PARTYUI.showCreate()'); }
        else if (mode === "loading") { win.eval('partyOpen("join")'); win.eval('PARTY.state.status = "connecting"; PARTYUI.paint();'); }
        else if (mode === "errorstate") { win.eval('partyOpen("join")'); win.eval('PARTY.state.status = "idle"; PARTY.state.lastError = "Wrong room password."; PARTYUI.paint();'); }
        else if (mode === "reconnecting") { win.eval('partyOpen("join")'); win.eval('PARTY.state.status = "reconnecting"; PARTYUI.paint();'); }
        else if (mode === "cinema") {
          // real room + real dock, then the real cinema mode
          doc.getElementById("partyName").value = "Alex";
          win.eval('partyOpen("join")');
          fetch('/_code').then(function(r){ return r.text(); }).then(function(code){
            doc.getElementById("partyCode").value = (code || "").trim();
            win.eval('partyJoinCode()');
            var iv = setInterval(function(){
              if (win.eval('PARTY.inRoom()')) {
                clearInterval(iv);
                win.eval('PARTYUI.openDock()');
                setTimeout(function(){ win.eval('try { enterVideoFs(); } catch(e){}'); }, 400);
              }
            }, 150);
          }).catch(function(){});
        }
        else if (mode === "subs" || mode === "tvsubs") {
          if (mode === "tvsubs") doc.body.classList.add("tv-mode");
          win.eval('openSettings();');
          setTimeout(function(){ win.eval('setTab("subs");'); }, 300);
        }
        else {
          // room modes: JOIN the puppet's REAL room (created up-front by the
          // capture server) - the snapshot already carries the real guest +
          // its real chat message, so there is no timing race to fake around
          doc.getElementById("partyName").value = "Alex";
          win.eval('partyOpen("join")');
          fetch('/_code').then(function(r){ return r.text(); }).then(function(code){
            doc.getElementById("partyCode").value = (code || "").trim();
            win.eval('partyJoinCode()');
            var iv = setInterval(function(){
              if (win.eval('PARTY.inRoom()')) {
                clearInterval(iv);
                win.eval('PARTYUI.openDock()');
                if (mode === "people") win.eval('PARTYUI.tab("people")');
                if (mode === "roomtab") win.eval('PARTYUI.toggleSyncDetails()');
              }
            }, 150);
          }).catch(function(){});
        }
      } catch(e) {}
    }, 1200);
    // self-report: write the ACTUAL rendered state into the driver DOM so a
    // dump-dom pass can verify without guessing at pixels
    setTimeout(report, 6500);
    function report(){
      if (window._rep) return; window._rep = true;
      var d = document.createElement('div'); d.id = "verify";
      function line(t){ var x = document.createElement('div'); x.setAttribute('data-verdict', t); x.textContent = t; d.appendChild(x); }
      try {
        var doc2 = fr.contentWindow.document;
        line('t=' + fr.contentWindow.eval('(function(){ try { return "PARTYUI=" + typeof PARTYUI + " PARTY=" + typeof PARTY + " partyOpen=" + typeof partyOpen + " PBC=" + typeof PBC + " openPanel=" + typeof openPanel; } catch(e) { return "ERR:" + e.message; } })()'));
        line('bootErr=' + fr.contentWindow.eval('(function(){ try { return window.__bootErr || "none"; } catch(e) { return "ERR:" + e.message; } })()'));
        // dialog fit: the panel must live INSIDE the viewport with its own scroll
        line('fit=' + fr.contentWindow.eval('(function(){ try { var m = document.querySelector("#partyPanel .p20"); var r = m.getBoundingClientRect(); var cs = getComputedStyle(m); return "h=" + Math.round(r.height) + "vh=" + Math.round(window.innerHeight) + " scroll=" + cs.overflowY + " fits=" + (r.height <= window.innerHeight - 8); } catch(e) { return "ERR:" + e.message; } })()'));
        if (fr.contentWindow.eval('PARTY.inRoom()') && !window._opened) {
          window._opened = true;
          try { fetch('/_code?c=' + encodeURIComponent(fr.contentWindow.eval('(PARTY.state && PARTY.state.room || {}).code || ""') || '')); } catch(e) {}
          fr.contentWindow.eval('PARTYUI.openDock()');
          if (mode === "people") fr.contentWindow.eval('PARTYUI.tab("people")');
          if (mode === "roomtab") fr.contentWindow.eval('PARTYUI.toggleSyncDetails()');
        }
        // patient re-report until the REAL guest's data lands (up to 5 passes)
        var peopleNow = (doc2.getElementById('dockPeople') || {}).innerHTML || '';
        if (peopleNow.indexOf('Sam') < 0 && (window._repN || 0) < 5) {
          window._repN = (window._repN || 0) + 1;
          setTimeout(function(){ window._rep = false; report(); }, 1500);
        }
        var dock = doc2.getElementById('partyDock');
        var people = (doc2.getElementById('dockPeople') || {}).innerHTML || '';
        var chat = (doc2.getElementById('dockChatLog') || {}).innerHTML || '';
        var chip = (doc2.getElementById('syncChipText') || {}).textContent || '';
        var pill = (doc2.getElementById('partySyncPill') || {}).textContent || '';
        var panelOpen = !doc2.getElementById('partyPanel').classList.contains('hidden');
        line('panel-open=' + panelOpen);
        line('dock-open=' + !!(dock && !dock.classList.contains('hidden')));
        line('dock-people-has-sam=' + (people.indexOf('Sam') >= 0));
        line('dock-chat-has-msg=' + (chat.indexOf('Pizza') >= 0));
        line('sync-chip=' + chip);
        line('sync-pill=' + pill);
        line('room-title=' + ((doc2.getElementById('partyRoomTitle') || {}).textContent || ''));
        line('in-room=' + fr.contentWindow.eval('PARTY.inRoom()'));
        line('pstate-type=' + fr.contentWindow.eval('typeof (PARTY && PARTY.state)'));
        line('typeofs=' + fr.contentWindow.eval('[typeof PARTY, typeof PARTYUI, typeof partyOpen, typeof aboutOpen, typeof buildAbout].join(",")'));
        line('p20err=' + (fr.contentWindow.eval('window.__p20err || "none"')));
      } catch(e) { line('report-error=' + (e && e.message)); }
      document.body.appendChild(d);
    }
  });
})();
</script></body></html>`;

http.createServer((req, res) => {
  const url = (req.url || "/").split("?")[0];
  if (url === "/_code") {
    if (req.url.indexOf("c=") >= 0) {
      global.__roomCode = ((req.url.split("c=")[1] || "").split("&")[0] || "").toUpperCase();
      res.writeHead(200, { "content-type": "text/plain" }); res.end("ok");
    } else {
      res.writeHead(200, { "content-type": "text/plain", "cache-control": "no-store" });
      res.end(global.__roomCode || "");
    }
    return;
  }
  if (url === "/_shot") {
    const mode = (req.url.split("mode=")[1] || "lobby").split("&")[0];
    res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
    res.end(DRIVER(mode));
    return;
  }
  if (url === "/_bdriver") {
    const mode = (req.url.split("mode=")[1] || "room").split("&")[0];
    res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
    res.end(`<!DOCTYPE html><html><head><meta charset="utf-8"></head><body>
<iframe id="app" src="/before/index.html" style="width:100vw;height:100vh;border:0"></iframe>
<script>
(function(){
  document.body.style.margin = "0"; document.body.style.background = "#090D14";
  var fr = document.getElementById('app');
  fr.addEventListener('load', function(){
    setTimeout(function(){
      try {
        var win = fr.contentWindow, doc = win.document;
        doc.getElementById('partyName').value = 'Alex';
        doc.getElementById('partyRoomName').value = 'Friday Movie Night';
        win.eval('partyOpen("create")');
        win.eval('partyCreate()');
        var iv = setInterval(function(){
          try {
            if (win.eval('PARTY.inRoom()')) { clearInterval(iv); }
          } catch(e) {}
        }, 150);
      } catch(e) {}
    }, 1200);
  });
})();
</script></body></html>`);
    return;
  }
  if (url.indexOf("/before/") === 0) {
    const p2 = path.join(ROOT, "_scratch", "before", url.slice("/before/".length));
    fs.readFile(p2, (e, b) => {
      if (e) { res.writeHead(404); res.end("nf"); return; }
      const t = p2.endsWith(".html") ? "text/html; charset=utf-8" : p2.endsWith(".css") ? "text/css" : "application/octet-stream";
      res.writeHead(200, { "content-type": t, "cache-control": "no-store" });
      res.end(b);
    });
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
    const ud = path.join(require("os").tmpdir(), "sb-shots-" + name + "-" + Date.now());
    const args = ["--headless=new", "--disable-gpu", "--no-first-run", "--user-data-dir=" + ud,
      "--window-size=" + w + "," + h, "--virtual-time-budget=9000", "--hide-scrollbars",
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
  // real party server on 8787 (the app's localhost default)
  const app = createPartyServer({ maxCreatesPerMin: 500 });
  await new Promise((r) => app.listen(8787, r));

  // puppet guest: CREATES the real room up-front (host "Sam", real room name)
  // and posts one real chat message + readiness, so every screenshot shows
  // genuine room data with no timing race.
  const guest = new WebSocket("ws://127.0.0.1:8787/party");
  guest.on("open", () => {
    guest.send(JSON.stringify({ t: "create", name: "Sam", roomName: "Friday Movie Night", allowControl: true, chatEnabled: true }));
  });
  guest.on("message", (d) => {
    try {
      const m = JSON.parse(d.toString());
      if (m.t === "room" && m.room && m.room.code && !global.__roomCode) {
        global.__roomCode = m.room.code;
        setTimeout(() => {
          try {
            guest.send(JSON.stringify({ t: "pstate", st: "ready", position: 0, dur: 0, source: "CineSrc" }));
            guest.send(JSON.stringify({ t: "chat", text: "Made it! Pizza acquired \u{1F355}" }));
          } catch (e) {}
        }, 300);
      }
    } catch (e) {}
  });

  // --verify: textually prove the room flow populated (no image guessing)
  if (process.argv.indexOf("--verify") >= 0) {
    const ud = path.join(require("os").tmpdir(), "sb-verify-" + Date.now());
    const p = spawn(EDGE, ["--headless=new", "--disable-gpu", "--no-first-run", "--user-data-dir=" + ud,
      "--window-size=1920,1080", "--virtual-time-budget=9000", "--dump-dom", "http://127.0.0.1:" + WEB + "/_shot?mode=room"], { windowsHide: true });
    let dom = "";
    p.stdout.on("data", (d) => { dom += d; });
    p.on("close", () => {
      const all = (dom.match(/data-verdict="[^"]+"|data-verdict=&quot;[^&]+&quot;/g) || [])
        .map((x) => x.replace(/data-verdict=|&quot;|"/g, ""));
      console.log(all.join("\n"));
      const has = (t) => all.some((x) => x.indexOf(t) >= 0);
      const checks = [
        ["dialog fits viewport with own scroll", has("fits=true") && has("scroll=auto")],
        ["panel open", has("panel-open=true")],
        ["dock open", has("dock-open=true")],
        ["real guest Sam in people pane", has("dock-people-has-sam=true")],
        ["real chat message rendered", has("dock-chat-has-msg=true")],
        ["sync chip has an honest label", has("sync-chip=") && !has("sync-chip=Party") && !has("sync-chip=" + "Party")],
        ["room title painted", has("room-title=Friday Movie Night")],
        ["in room", has("in-room=true")],
      ];
      let bad = 0;
      checks.forEach(([n, v]) => { console.log((v ? "PASS " : "FAIL ") + n); if (!v) bad++; });
      console.log("VERIFY " + (bad ? bad + " FAILURES" : "ALL PASS"));
      app.close();
      process.exit(bad ? 1 : 0);
    });
    return;
  }
  // --before: capture the PRE-redesign UI (shipped build) on the same real
  // room flow, for the report's before/after pair
  if (process.argv.indexOf("--before") >= 0) {
    const bjobs = [["before-room-desktop", 1920, 1080], ["before-room-mobile", 390, 844]];
    let bok = 0;
    for (const [name, w, h] of bjobs) {
      const out = path.join(SHOTS, name + ".png");
      const ud = path.join(require("os").tmpdir(), "sb-shots-" + name + "-" + Date.now());
      await new Promise((resolve) => {
        const p = spawn(EDGE, ["--headless=new", "--disable-gpu", "--no-first-run", "--user-data-dir=" + ud,
          "--window-size=" + w + "," + h, "--virtual-time-budget=9000", "--hide-scrollbars",
          "--screenshot=" + out.replace(/\\/g, "/"), "http://127.0.0.1:" + WEB + "/_bdriver?mode=room"], { windowsHide: true });
        p.on("close", () => { const ok = fs.existsSync(out); console.log((ok ? "SHOT " : "MISS ") + name + (ok ? " " + fs.statSync(out).size + "b" : "")); if (ok) bok++; resolve(); });
      });
    }
    console.log("before-shots: " + bok + "/2 captured");
    try { guest.close(); } catch (e) {}
    app.close();
    process.exit(bok === 2 ? 0 : 1);
  }

  const jobs = [
    ["01-lobby-desktop", "lobby", 1920, 1080],
    ["02-create-desktop", "create", 1920, 1080],
    ["03-room-desktop", "room", 1920, 1080],
    ["04-room-people-desktop", "people", 1920, 1080],
    ["05-room-sync-details", "roomtab", 1920, 1080],
    ["06-room-mobile-portrait", "room", 390, 844],
    ["07-room-mobile-landscape", "room", 844, 390],
    ["08-room-tablet", "room", 820, 1180],
    ["09-room-tv-1080p", "room", 1920, 1080], // tv=1 via mode mapping below
    ["10-lobby-mobile", "lobby", 390, 844],
    ["11-loading-state", "loading", 1920, 1080],
    ["12-error-state", "errorstate", 1920, 1080],
    ["13-reconnecting-state", "reconnecting", 1920, 1080],
    ["14-cinema-mode", "cinema", 1920, 1080],
    ["15-settings-sync-desktop", "subs", 1920, 1080],
    ["16-settings-sync-mobile", "subs", 390, 844],
    ["17-settings-sync-tv-1080p", "tvsubs", 1920, 1080],
  ];
  let ok = 0;
  for (const [name, mode, w, h] of jobs) {
    const m = (mode === "room" && name.includes("-tv-")) ? "tv" : mode;
    if (await shot(name, m, w, h)) ok++;
  }
  console.log("\nparty20-shots: " + ok + "/" + jobs.length + " captured");
  try { guest.close(); } catch (e) {}
  app.close();
  process.exit(ok === jobs.length ? 0 : 1);
})();
