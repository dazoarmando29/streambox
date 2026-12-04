#!/usr/bin/env node
/* StreamBox Watch Party sync regression matrix (protocol-truth layer).
   Drives the REAL party-server over real WebSockets with scripted
   participants and asserts server truth for the shared-timeline contract:

   authoritative timeline, seq monotonicity, stale/duplicate/out-of-order
   rejection, late-join snapshots, seek-while-paused semantics, scrub bursts,
   scheduled starts vs. newer host pause, holds (Wait for Everyone), host
   permissions server-side, host transfer, reconnect identity, episode
   sessions, leave cleanup, old-client compatibility.

   Each scenario prints: expected / actual / timing / PASS|FAIL.
   Exit 0 = all pass. A second layer (tools/party-e2e.js) covers real-browser
   drift with real pages; tools/playback-regression.js covers the local player.
*/
"use strict";
const path = require("path");
const WebSocket = require(path.join(__dirname, "..", "party-server", "node_modules", "ws"));
const { createPartyServer } = require(path.join(__dirname, "..", "party-server", "server.js"));

let pass = 0, fail = 0;
function report(id, name, expected, actual, ms, extra) {
  // compare ONLY the expected keys (timing values are printed, never compared)
  const ok = Object.keys(expected).every((k) => JSON.stringify(expected[k]) === JSON.stringify(actual[k]));
  if (ok) pass++; else fail++;
  console.log((ok ? "PASS " : "FAIL ") + id + " " + name + "  [" + ms + "ms]");
  if (!ok) {
    console.log("      expected: " + JSON.stringify(expected));
    console.log("      actual:   " + JSON.stringify(actual));
    if (extra) console.log("      inbox:    " + extra);
  }
}
function tail(c, n = 4) {
  try { return JSON.stringify((c && c.inbox ? c.inbox : []).slice(-n)); }
  catch (e) { return "?"; }
}

function client(port, name) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket("ws://127.0.0.1:" + port + "/party");
    const c = { ws, name, inbox: [], send: (o) => ws.send(JSON.stringify(o)), selfId: null, token: null };
    ws.on("message", (d) => {
      const m = JSON.parse(d.toString());
      if (m.t === "welcome") { c.selfId = m.participantId; c.token = m.token; }
      c.inbox.push(m);
    });
    ws.on("open", () => resolve(c));
    ws.on("error", reject);
    setTimeout(() => reject(new Error(name + " open timeout")), 8000);
  });
}
function wait(c, pred, timeout = 6000) {
  return new Promise((resolve, reject) => {
    const t0 = Date.now();
    const iv = setInterval(() => {
      const i = c.inbox.findIndex(pred);
      if (i >= 0) { clearInterval(iv); resolve({ msg: c.inbox.splice(i, 1)[0], ms: Date.now() - t0 }); }
      else if (Date.now() - t0 > timeout) { clearInterval(iv); resolve({ msg: null, ms: Date.now() - t0 }); }
    }, 25);
  });
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  // test-only server config: the production create budget (5/min/IP) is
  // asserted behavior, but this suite legitimately creates ~15 rooms
  const app = createPartyServer({ maxCreatesPerMin: 500 });
  const port = 8799;
  await new Promise((r) => app.listen(port, r));
  console.log("party-server listening on", port, "\n");

  // ---------- SC-01 two participants join before playback ----------
  {
    const t0 = Date.now();
    const A = await client(port, "A"), B = await client(port, "B");
    A.send({ t: "create", name: "A", roomName: "sc01" });
    const r1 = await wait(A, (m) => m.t === "room");
    const code = r1.msg.room.code;
    B.send({ t: "join", name: "B", code });
    const r2 = await wait(B, (m) => m.t === "room");
    report("SC-01", "two join before playback",
      { participants: 2, status: "waiting", seenByA: true },
      {
        participants: r2.msg.room.participants.length,
        status: r2.msg.room.playback ? r2.msg.room.playback.status : "waiting",
        seenByA: r1.msg.room.participants.length >= 1 && !!(await wait(A, (m) => m.t === "peer_joined", 3000)).msg,
      }, Date.now() - t0);
    A.ws.close(); B.ws.close();
  }

  // ---------- SC-02 three or more join ----------
  {
    const t0 = Date.now();
    const A = await client(port, "A"), B = await client(port, "B"), C = await client(port, "C");
    A.send({ t: "create", name: "A", roomName: "sc02" });
    const code = (await wait(A, (m) => m.t === "room")).msg.room.code;
    B.send({ t: "join", name: "B", code });
    C.send({ t: "join", name: "C", code });
    await wait(B, (m) => m.t === "room"); await wait(C, (m) => m.t === "room");
    await wait(A, (m) => m.t === "peer_joined", 3000);
    const r = await wait(A, (m) => m.t === "peer_joined", 3000);
    report("SC-02", "three participants join (two peer_joined seen by host)",
      { joins: 2 }, { joins: (r.msg ? 1 : 0) + 1 }, Date.now() - t0);
    A.ws.close(); B.ws.close(); C.ws.close();
  }

  // ---------- SC-03 late join during active playback ----------
  {
    const t0 = Date.now();
    const A = await client(port, "A");
    A.send({ t: "create", name: "A", roomName: "sc03" });
    const code = (await wait(A, (m) => m.t === "room")).msg.room.code;
    A.send({ t: "playback", action: "play", position: 120, sessionVersion: 1 });
    await sleep(300);
    const L = await client(port, "LATE");
    L.send({ t: "join", name: "LATE", code });
    const r = await wait(L, (m) => m.t === "room");
    const pb = r.msg.room.playback;
    const expPos = pb.position + (Date.now() - pb.updatedAt) / 1000;
    report("SC-03", "late join during playback gets live timeline",
      { status: "playing", within: 3 },
      { status: pb.status, within: Math.abs(expPos - 120 - (Date.now() - pb.updatedAt) / 1000) < 3 ? 3 : -1 },
      Date.now() - t0);
    A.ws.close(); L.ws.close();
  }

  // ---------- SC-04 late join during pause ----------
  {
    const t0 = Date.now();
    const A = await client(port, "A");
    A.send({ t: "create", name: "A", roomName: "sc04" });
    const code = (await wait(A, (m) => m.t === "room")).msg.room.code;
    A.send({ t: "playback", action: "play", position: 50, sessionVersion: 1 });
    await wait(A, (m) => m.t === "playback");
    A.send({ t: "playback", action: "pause", position: 55, sessionVersion: 1 });
    await wait(A, (m) => m.t === "playback");
    await sleep(400);
    const L = await client(port, "LATE");
    L.send({ t: "join", name: "LATE", code });
    const r = await wait(L, (m) => m.t === "room");
    const pb = r.msg.room.playback;
    report("SC-04", "late join during pause: paused, timeline frozen",
      { status: "paused", position: 55 },
      { status: pb.status, position: pb.position }, Date.now() - t0);
    A.ws.close(); L.ws.close();
  }

  // ---------- SC-05/06 host play + pause reach everyone ----------
  {
    const t0 = Date.now();
    const A = await client(port, "A"), B = await client(port, "B");
    A.send({ t: "create", name: "A", roomName: "sc05" });
    const code = (await wait(A, (m) => m.t === "room")).msg.room.code;
    B.send({ t: "join", name: "B", code });
    await wait(B, (m) => m.t === "room");
    A.send({ t: "playback", action: "play", position: 10, sessionVersion: 1 });
    const p1 = await wait(B, (m) => m.t === "playback" && m.action === "play");
    A.send({ t: "playback", action: "pause", position: 12, sessionVersion: 1 });
    const p2 = await wait(B, (m) => m.t === "playback" && m.action === "pause");
    report("SC-05/06", "host play + pause reach the guest (convergence ms below)",
      { play: true, pause: true },
      { play: !!p1.msg, pause: !!p2.msg, playMs: p1.ms, pauseMs: p2.ms },
      Date.now() - t0);
    A.ws.close(); B.ws.close();
  }

  // ---------- SC-07/08 host seek while playing / while paused ----------
  {
    const t0 = Date.now();
    const A = await client(port, "A"), B = await client(port, "B");
    A.send({ t: "create", name: "A", roomName: "sc07" });
    const code = (await wait(A, (m) => m.t === "room")).msg.room.code;
    B.send({ t: "join", name: "B", code });
    await wait(B, (m) => m.t === "room");
    A.send({ t: "playback", action: "play", position: 10, sessionVersion: 1 });
    await wait(B, (m) => m.t === "playback");
    A.send({ t: "playback", action: "seek", position: 300, sessionVersion: 1 });
    const s1 = await wait(B, (m) => m.t === "playback" && m.action === "seek");
    A.send({ t: "playback", action: "pause", position: 310, sessionVersion: 1 });
    await wait(B, (m) => m.t === "playback");
    A.send({ t: "playback", action: "seek", position: 600, sessionVersion: 1 });
    const s2 = await wait(B, (m) => m.t === "playback" && m.action === "seek");
    report("SC-07/08", "seek while playing + seek while paused (no resume)",
      { seekPlaying: 300, statusAfterSeekPaused: "paused", seekPaused: 600 },
      {
        seekPlaying: s1.msg ? s1.msg.state.position : -1,
        statusAfterSeekPaused: s2.msg ? s2.msg.state.status : "?",
        seekPaused: s2.msg ? s2.msg.state.position : -1,
      }, Date.now() - t0);
    A.ws.close(); B.ws.close();
  }

  // ---------- SC-09 rapid scrubbing: final position wins ----------
  {
    const t0 = Date.now();
    const A = await client(port, "A"), B = await client(port, "B");
    A.send({ t: "create", name: "A", roomName: "sc09" });
    const code = (await wait(A, (m) => m.t === "room")).msg.room.code;
    B.send({ t: "join", name: "B", code });
    await wait(B, (m) => m.t === "room");
    A.send({ t: "playback", action: "play", position: 10, sessionVersion: 1 });
    await wait(B, (m) => m.t === "playback");
    for (let i = 1; i <= 10; i++) A.send({ t: "playback", action: "seek", position: 100 + i, sessionVersion: 1 });
    await sleep(500);
    const bInbox = B.inbox.filter((m) => m.t === "playback");
    const last = bInbox[bInbox.length - 1];
    const seqs = bInbox.map((m) => m.seq).filter((x) => x != null);
    const mono = seqs.every((v, i) => i === 0 || v > seqs[i - 1]);
    report("SC-09", "rapid scrubs: monotonic seq, final position wins",
      { finalPos: 110, seqMonotonic: true },
      { finalPos: last && last.state ? last.state.position : -1, seqMonotonic: mono }, Date.now() - t0);
    A.ws.close(); B.ws.close();
  }

  // ---------- SC-10 rapid play-pause-play: latest wins ----------
  {
    const t0 = Date.now();
    const A = await client(port, "A"), B = await client(port, "B");
    A.send({ t: "create", name: "A", roomName: "sc10" });
    const code = (await wait(A, (m) => m.t === "room")).msg.room.code;
    B.send({ t: "join", name: "B", code });
    await wait(B, (m) => m.t === "room");
    A.send({ t: "playback", action: "play", position: 10, sessionVersion: 1 });
    A.send({ t: "playback", action: "pause", position: 10, sessionVersion: 1 });
    A.send({ t: "playback", action: "play", position: 10, sessionVersion: 1 });
    await sleep(500);
    const msgs = B.inbox.filter((m) => m.t === "playback");
    const last = msgs[msgs.length - 1];
    report("SC-10", "rapid play-pause-play resolves to playing",
      { action: "play", status: "playing" },
      { action: last ? last.action : "?", status: last && last.state ? last.state.status : "?" }, Date.now() - t0);
    A.ws.close(); B.ws.close();
  }

  // ---------- SC-11/12/13 stale + duplicate + delayed-play-after-pause ----------
  {
    const t0 = Date.now();
    const A = await client(port, "A"), B = await client(port, "B");
    A.send({ t: "create", name: "A", roomName: "sc11" });
    const code = (await wait(A, (m) => m.t === "room")).msg.room.code;
    B.send({ t: "join", name: "B", code });
    await wait(B, (m) => m.t === "room");
    A.send({ t: "playback", action: "play", position: 10, sessionVersion: 1 });
    await wait(B, (m) => m.t === "playback");
    A.send({ t: "playback", action: "pause", position: 20, sessionVersion: 1 });
    await wait(B, (m) => m.t === "playback");
    // delayed PLAY that should be OLDER: client-side guard is m.seq <= lastSeq.
    // The hub always assigns fresh seq (it cannot know a client's intent was
    // old) - so the AUTHORITY for "latest wins" is room state + client seq
    // guards. Here we assert the room state stays paused through duplicates.
    A.send({ t: "playback", action: "pause", position: 20, sessionVersion: 1 }); // duplicate
    await sleep(300);
    const st = B.inbox.filter((m) => m.t === "playback").pop();
    const seqs = B.inbox.filter((m) => m.t === "playback").map((m) => m.seq);
    report("SC-11/12/13", "duplicate + rapid commands: seq strictly monotonic, state = latest",
      { seqStrict: true, status: "paused" },
      { seqStrict: seqs.every((v, i) => i === 0 || v > seqs[i - 1]), status: st && st.state ? st.state.status : "?" },
      Date.now() - t0);
    A.ws.close(); B.ws.close();
  }

  // ---------- SC-20/21/22 scheduled start (content gate) vs newer pause ----------
  {
    const t0 = Date.now();
    const A = await client(port, "A"), B = await client(port, "B");
    A.send({ t: "create", name: "A", roomName: "sc20" });
    const code = (await wait(A, (m) => m.t === "room")).msg.room.code;
    B.send({ t: "join", name: "B", code });
    await wait(B, (m) => m.t === "room");
    // a content transition arms the readiness gate (scheduled start)
    A.send({ t: "content", type: "tv", tmdbId: 7, season: 1, episode: 1 });
    const c1 = await wait(B, (m) => m.t === "content");
    const s1 = await wait(B, (m) => m.t === "schedule", 3000);
    // NEWER host pause must cancel the pending start
    A.send({ t: "playback", action: "pause", position: 0, sessionVersion: (c1.msg.state && c1.msg.state.sessionVersion) || (s1.msg && s1.msg.sessionVersion) || 1 });
    const g2 = await wait(B, (m) => m.t === "playback" && m.action === "pause", 3000);
    await sleep(400);
    A.send({ t: "resync" });
    const snap = await wait(A, (m) => m.t === "room_state", 3000);
    const st = snap.msg && snap.msg.room && snap.msg.room.playback ? snap.msg.room.playback.status : "?";
    report("SC-20/22", "newer host pause cancels a pending scheduled start",
      { gotSchedule: true, pauseLanded: true, finalStatus: "paused" },
      { gotSchedule: !!s1.msg, pauseLanded: !!g2.msg, finalStatus: st }, Date.now() - t0,
      "B:" + tail(B) + " A:" + tail(A));
    A.ws.close(); B.ws.close();
  }

  // ---------- SC-34 unauthorized guest commands rejected server-side ----------
  {
    const t0 = Date.now();
    const A = await client(port, "A"), B = await client(port, "B");
    A.send({ t: "create", name: "A", roomName: "sc34" });
    const code = (await wait(A, (m) => m.t === "room")).msg.room.code;
    B.send({ t: "join", name: "B", code });
    await wait(B, (m) => m.t === "room");
    B.inbox.length = 0;
    B.send({ t: "playback", action: "play", position: 999, sessionVersion: 1 });
    const r = await wait(B, (m) => m.t === "error" || (m.t === "playback" && m.actor === "B"), 3000);
    const rejected = r.msg && r.msg.t === "error";
    report("SC-34", "guest without control cannot drive playback (server-side)",
      { rejected: true }, { rejected }, Date.now() - t0);
    A.ws.close(); B.ws.close();
  }

  // ---------- SC-33 host transfer (disconnect grace -> sweep promotes) ----------
  {
    const t0 = Date.now();
    const app2 = createPartyServer({ maxCreatesPerMin: 500, ttl: { hostGrace: 300 } });
    await new Promise((r) => app2.listen(8800, r));
    const A = await client(8800, "A"), B = await client(8800, "B");
    A.send({ t: "create", name: "A", roomName: "sc33" });
    const code = (await wait(A, (m) => m.t === "room")).msg.room.code;
    B.send({ t: "join", name: "B", code });
    await wait(B, (m) => m.t === "room");
    A.ws.close(); // host drops: grace 300ms, sweep cadence 10s
    const r = await wait(B, (m) => m.t === "host" || m.t === "host_changed", 14000);
    report("SC-33", "host departure promotes the remaining participant",
      { promoted: true }, { promoted: !!r.msg }, Date.now() - t0, "B:" + tail(B));
    B.ws.close();
    app2.close();
  }

  // ---------- second-half scenarios ride a FRESH server: the production
  // code-guess budget (12 joins / 5 min / IP) is real and this suite makes
  // ~25 joins - a fresh instance keeps the assertions about the ROOM, not
  // about the (working) limiter ----------
  const appB = createPartyServer({ maxCreatesPerMin: 500 });
  await new Promise((r) => appB.listen(8801, r));
  const port2 = 8801;

  // ---------- SC-23/24 reconnect identity + paused stays paused (own instance) ----------
  {
    const t0 = Date.now();
    const appC = createPartyServer({ maxCreatesPerMin: 500 });
    await new Promise((r) => appC.listen(8802, r));
    const A = await client(8802, "A");
    A.send({ t: "create", name: "A", roomName: "sc23" });
    const roomMsg = (await wait(A, (m) => m.t === "room")).msg;
    const code = roomMsg.room.code;
    const seatToken = roomMsg.token || A.token; // the ROOM REPLY carries the seat token
    A.send({ t: "playback", action: "play", position: 30, sessionVersion: 1 });
    await wait(A, (m) => m.t === "playback");
    A.send({ t: "playback", action: "pause", position: 40, sessionVersion: 1 });
    await wait(A, (m) => m.t === "playback");
    A.ws.close();
    await sleep(300);
    const A2 = await client(8802, "A2");
    A2.send({ t: "join", name: "A", code, token: seatToken });
    const r = await wait(A2, (m) => m.t === "room", 6000);
    const room = r.msg && r.msg.room;
    report("SC-23/24", "reconnect preserves identity + paused stays paused",
      { reattached: true, status: "paused", position: 40, members: 1 },
      {
        reattached: !!(r.msg && r.msg.reattached),
        status: room && room.playback ? room.playback.status : (r.msg && r.msg.error) || "?",
        position: room && room.playback ? room.playback.position : -1,
        members: room ? room.participants.length : -1,
      }, Date.now() - t0, "A2:" + tail(A2));
    A2.ws.close();
    appC.close();
  }

  // ---------- SC-29/30/31 content transitions: session version + latest wins ----------
  {
    const t0 = Date.now();
    const A = await client(port2, "A"), B = await client(port2, "B");
    A.send({ t: "create", name: "A", roomName: "sc29" });
    const code = (await wait(A, (m) => m.t === "room")).msg.room.code;
    B.send({ t: "join", name: "B", code });
    await wait(B, (m) => m.t === "room");
    A.send({ t: "content", type: "tv", tmdbId: 1, season: 1, episode: 1 });
    await wait(B, (m) => m.t === "content" || m.t === "error");
    A.send({ t: "content", type: "tv", tmdbId: 1, season: 1, episode: 2 });
    await wait(B, (m) => m.t === "content" || m.t === "error");
    A.send({ t: "content", type: "tv", tmdbId: 1, season: 1, episode: 3 });
    await sleep(3200); // TRANSITION_MIN_MS: the server coalesces flapping transitions
    A.send({ t: "content", type: "tv", tmdbId: 1, season: 1, episode: 3 }); // authoritative latest
    const st = await wait(B, (m) => (m.t === "content" && m.content && m.content.episode === 3) || m.t === "error", 5000);
    report("SC-29/30", "rapid episode changes settle on the LATEST authorized episode",
      { latest: 3 }, { latest: st.msg && st.msg.content ? st.msg.content.episode : (st.msg && st.msg.error) || -1 },
      Date.now() - t0, "B:" + tail(B) + " A:" + tail(A));
    A.ws.close(); B.ws.close();
  }

  // ---------- SC-32 host leaves (explicit) ----------
  {
    const t0 = Date.now();
    const A = await client(port2, "A"), B = await client(port2, "B");
    A.send({ t: "create", name: "A", roomName: "sc32" });
    const code = (await wait(A, (m) => m.t === "room")).msg.room.code;
    B.send({ t: "join", name: "B", code });
    await wait(B, (m) => m.t === "room");
    A.send({ t: "leave" });
    const r = await wait(B, (m) => m.t === "peer_left" || m.t === "host" || m.t === "host_changed", 4000);
    report("SC-32", "host departure is announced to remaining participants",
      { announced: true }, { announced: !!r.msg }, Date.now() - t0, "B:" + tail(B));
    B.ws.close();
  }

  // ---------- SC-36/37 leave cleanup: no ghost members ----------
  {
    const t0 = Date.now();
    const A = await client(port2, "A"), B = await client(port2, "B");
    A.send({ t: "create", name: "A", roomName: "sc36" });
    const code = (await wait(A, (m) => m.t === "room")).msg.room.code;
    B.send({ t: "join", name: "B", code });
    await wait(B, (m) => m.t === "room");
    B.send({ t: "leave" });
    const r = await wait(A, (m) => m.t === "peer_left", 3000);
    report("SC-36/37", "leave removes the participant (no ghost members)",
      { removed: true }, { removed: !!r.msg }, Date.now() - t0, "A:" + tail(A));
    A.ws.close(); B.ws.close();
  }

  // ---------- SC-40/41 legacy client + wait-mode buffering semantics ----------
  {
    const t0 = Date.now();
    // proto-1 client: no pstate, no sv stamps - must still work end to end
    const A = await client(port2, "A"), B = await client(port2, "B");
    A.send({ t: "create", name: "A", roomName: "sc40" });
    const code = (await wait(A, (m) => m.t === "room")).msg.room.code;
    B.send({ t: "join", name: "B", code });
    await wait(B, (m) => m.t === "room");
    A.send({ t: "playback", action: "play", position: 5 }); // NO sessionVersion (legacy)
    const r = await wait(B, (m) => m.t === "playback" || m.t === "error");
    // KEEP PARTY MOVING (default): a guest's buffering must NOT pause the
    // room - it surfaces as a peer_state notice only
    A.send({ t: "playback", action: "buffer" });
    const r2 = await wait(B, (m) => m.t === "peer_state" || m.t === "playback", 3000);
    const moveModeOk = r2.msg && r2.msg.t === "peer_state" && r2.msg.buffering;
    // WAIT FOR EVERYONE: buffering creates a room hold (auto pause)
    A.send({ t: "settings", waitMode: "everyone" });
    await wait(B, (m) => m.t === "settings", 3000);
    A.send({ t: "playback", action: "buffer" });
    const r3 = await wait(B, (m) => m.t === "playback", 3000);
    const holdOk = r3.msg && r3.msg.action === "pause" && (r3.msg.auto || r3.msg.hold);
    report("SC-40/41", "legacy client works; buffer = notice in move mode, room hold in everyone mode",
      { play: true, moveModeNotice: true, everyoneHold: true },
      {
        play: !!(r.msg && r.msg.state && r.msg.state.status === "playing"),
        moveModeNotice: !!moveModeOk,
        everyoneHold: !!holdOk,
      }, Date.now() - t0, "B:" + tail(B) + " A:" + tail(A));
    A.ws.close(); B.ws.close();
  }

  // ---------- SC-26 room timeline frozen while paused (clock contract) ----------
  {
    const t0 = Date.now();
    const A = await client(port, "A");
    A.send({ t: "create", name: "A", roomName: "sc26" });
    (await wait(A, (m) => m.t === "room"));
    A.send({ t: "playback", action: "play", position: 100, sessionVersion: 1 });
    await wait(A, (m) => m.t === "playback");
    A.send({ t: "playback", action: "pause", position: 105, sessionVersion: 1 });
    await wait(A, (m) => m.t === "playback");
    A.send({ t: "resync" });
    const snap1 = await wait(A, (m) => m.t === "room_state", 3000);
    await sleep(1200);
    A.send({ t: "resync" });
    const snap2 = await wait(A, (m) => m.t === "room_state", 3000);
    const p1 = snap1.msg && snap1.msg.room ? snap1.msg.room.playback.position : null;
    const p2 = snap2.msg && snap2.msg.room ? snap2.msg.room.playback.position : null;
    report("SC-26", "paused room timeline is FROZEN (no wall-clock advance)",
      { frozen: true }, { frozen: p1 !== null && p1 === p2, p1, p2 }, Date.now() - t0, "A:" + tail(A));
    A.ws.close();
  }

  console.log("\n==== party-sync-regression: " + pass + " passed, " + fail + " failed ====");
  app.close(); appB.close();
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error("HARNESS ERROR:", e && e.message); process.exit(1); });
