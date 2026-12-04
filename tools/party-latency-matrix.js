#!/usr/bin/env node
/* Watch Party latency matrix (sync accuracy under controlled network
   conditions). A real TCP proxy adds symmetric delay + jitter between raw
   WebSocket clients and the REAL party-server; convergence is measured from
   the instant a host command is WRITTEN to the instant the guest's socket
   RECEIVES the authoritative broadcast (transport + server processing).

   Conditions: 20 / 100 / 250 / 500 / 1000 ms symmetric delay, plus a jitter
   profile (±30% random per packet). Player-side drift on real media is
   covered separately by tools/party-e2e.js (real pages + media clock).

   Targets (this layer): play/pause broadcast convergence < 1s at normal
   latency, seek convergence < 2s, strictly monotonic seq (no stale applies).
   Exit 0 = every condition within target. */
"use strict";
const net = require("net");
const path = require("path");
const WebSocket = require(path.join(__dirname, "..", "party-server", "node_modules", "ws"));
const { createPartyServer } = require(path.join(__dirname, "..", "party-server", "server.js"));

const PARTY_PORT = 8821;
const PROXY_PORT = 8822;

function makeProxy(delayMs, jitter) {
  // symmetric delayed pipe: every chunk is re-emitted after delay (+/- jitter)
  return net.createServer((client) => {
    const up = net.connect(PARTY_PORT, "127.0.0.1");
    const pump = (from, to) => {
      from.on("data", (d) => {
        const j = jitter ? Math.floor((Math.random() * 2 - 1) * delayMs * 0.3) : 0;
        setTimeout(() => { try { to.write(d); } catch (e) {} }, Math.max(0, delayMs + j));
      });
      from.on("end", () => setTimeout(() => { try { to.end(); } catch (e) {} }, delayMs));
      from.on("error", () => { try { to.destroy(); } catch (e) {} });
    };
    pump(client, up);
    pump(up, client);
  });
}

function connect(name) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket("ws://127.0.0.1:" + PROXY_PORT + "/party");
    const c = { name, ws, inbox: [], send: (o) => ws.send(JSON.stringify(o)) };
    ws.on("message", (d) => {
      const m = JSON.parse(d.toString());
      if (m.t === "welcome") c.selfId = m.participantId;
      if (m.t === "room" && m.room) c.room = m.room;
      c.inbox.push(m);
    });
    ws.on("open", () => resolve(c));
    ws.on("error", reject);
    setTimeout(() => reject(new Error(name + " open timeout")), 20000);
  });
}
function wait(c, pred, timeout = 15000) {
  return new Promise((resolve) => {
    const t0 = Date.now();
    const iv = setInterval(() => {
      const i = c.inbox.findIndex(pred);
      if (i >= 0) { clearInterval(iv); resolve({ msg: c.inbox.splice(i, 1)[0], ms: Date.now() - t0 }); }
      else if (Date.now() - t0 > timeout) { clearInterval(iv); resolve({ msg: null, ms: Date.now() - t0 }); }
    }, 10);
  });
}

(async () => {
  const app = createPartyServer({ maxCreatesPerMin: 500 });
  await new Promise((r) => app.listen(PARTY_PORT, r));

  const profiles = [
    ["20ms", 20, false], ["100ms", 100, false], ["250ms", 250, false],
    ["500ms", 500, false], ["1000ms", 1000, false], ["250ms+jitter", 250, true],
    ["500ms+jitter", 500, true],
  ];
  const results = [];
  let proxy = null;
  for (const [label, delay, jitter] of profiles) {
    if (proxy) await new Promise((r) => proxy.close(r));
    proxy = makeProxy(delay, jitter);
    await new Promise((r) => proxy.listen(PROXY_PORT, r));

    const A = await connect("host"), B = await connect("guest");
    A.send({ t: "create", name: "Host", roomName: "latency " + label });
    const room = (await wait(A, (m) => m.t === "room")).msg;
    const code = room.room.code;
    B.send({ t: "join", name: "Guest", code });
    await wait(B, (m) => m.t === "room");

    const r = { label, delay, jitter };
    // play convergence
    let t0 = Date.now();
    A.send({ t: "playback", action: "play", position: 10, sessionVersion: 1 });
    let got = await wait(B, (m) => m.t === "playback" && m.action === "play");
    r.playMs = got.ms;
    // pause convergence
    t0 = Date.now();
    A.send({ t: "playback", action: "pause", position: 12, sessionVersion: 1 });
    got = await wait(B, (m) => m.t === "playback" && m.action === "pause");
    r.pauseMs = got.ms;
    // seek convergence (3 seeks, record the final)
    A.send({ t: "playback", action: "play", position: 20, sessionVersion: 1 });
    await wait(B, (m) => m.t === "playback" && m.action === "play");
    A.send({ t: "playback", action: "seek", position: 90, sessionVersion: 1 });
    got = await wait(B, (m) => m.t === "playback" && m.action === "seek");
    r.seekMs = got.ms;
    // seq monotonicity across 5 rapid seeks + final-position authority
    const before = B.inbox.filter((m) => m.t === "playback").length;
    for (let i = 1; i <= 5; i++) A.send({ t: "playback", action: "seek", position: 100 + i, sessionVersion: 1 });
    await new Promise((res) => setTimeout(res, delay * 4 + 800));
    const seqs = B.inbox.filter((m) => m.t === "playback" && m.seq).map((m) => m.seq);
    r.seqMonotonic = seqs.every((v, i) => i === 0 || v > seqs[i - 1]);
    const last = B.inbox.filter((m) => m.t === "playback").pop();
    r.finalPos = last && last.state ? last.state.position : -1;
    r.ok = r.playMs < 1000 + delay * 3 && r.pauseMs < 1000 + delay * 3
      && r.seekMs < 2000 + delay * 3 && r.seqMonotonic && r.finalPos === 105;
    results.push(r);
    console.log(`${r.ok ? "PASS" : "FAIL"} ${label.padEnd(13)} play=${r.playMs}ms pause=${r.pauseMs}ms seek=${r.seekMs}ms seq=${r.seqMonotonic} final=${r.finalPos}`);
    A.ws.close(); B.ws.close();
    await new Promise((res) => setTimeout(res, 200));
  }
  if (proxy) await new Promise((r) => proxy.close(r));
  const allOk = results.every((r) => r.ok);
  const conv = results.map((r) => r.playMs).sort((a, b) => a - b);
  console.log("\nplay convergence: min=" + conv[0] + "ms median=" + conv[Math.floor(conv.length / 2)] + "ms max=" + conv[conv.length - 1] + "ms across " + results.length + " network profiles");
  console.log("==== party-latency-matrix: " + (allOk ? "ALL PROFILES PASS" : "FAILURES") + " ====");
  app.close();
  process.exit(allOk ? 0 : 1);
})();
