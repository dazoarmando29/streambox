"use strict";
/* Watch Party tests for AI Cinema / Short Dramas content: provider-scoped
   content ids ("ia:...", "hollywood:...", "youtube:...") through the REAL
   server over real WebSockets - validation, room state, synchronized episode
   changes, permission gates, shared-controls, late joins and host transfer.
   Same harness idiom as party.test.js; runs with the node test runner:
     node --test party-server/test/party-provider.test.js */

const test = require("node:test");
const assert = require("node:assert");
const WebSocket = require("ws");
const { createPartyServer } = require("../server");
const { validateClientMsg } = require("../protocol");

function startServer(t, opts = {}) {
  return new Promise((resolve) => {
    const app = createPartyServer(opts);
    app.listen(0, () => resolve({ app, url: `ws://127.0.0.1:${app.server.address().port}/party` }));
    t.after(() => new Promise((r) => app.close(r)));
  });
}

function connect(url) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    const inbox = [];
    const waiters = [];
    ws.on("message", (d) => {
      let msg;
      try { msg = JSON.parse(d.toString()); } catch (e) { return; }
      for (let i = 0; i < waiters.length; i++) {
        if (waiters[i].pred(msg)) { waiters.splice(i, 1)[0].resolve(msg); return; }
      }
      inbox.push(msg);
    });
    ws.on("open", () => resolve(client));
    ws.on("error", reject);
    const client = {
      ws,
      send(obj) { ws.send(JSON.stringify(obj)); },
      next(pred, timeout = 3000) {
        for (let i = 0; i < inbox.length; i++) {
          if (pred(inbox[i])) return Promise.resolve(inbox.splice(i, 1)[0]);
        }
        return new Promise((res, rej) => {
          const w = { pred, resolve: res };
          waiters.push(w);
          setTimeout(() => {
            const i = waiters.indexOf(w);
            if (i >= 0) { waiters.splice(i, 1); rej(new Error("timeout waiting for message")); }
          }, timeout);
        });
      },
      waitType(type, timeout) { return this.next((m) => m.t === type, timeout); },
      drain() { inbox.length = 0; },
      close() { ws.close(); },
    };
  });
}

/* ---------- protocol validation: provider ids ---------- */

test("validateClientMsg: provider content ids pass, garbage ids are rejected", () => {
  for (const id of ["ia:bigger-than-life-1956", "hollywood:sometimes-you-only-have-30-seconds", "youtube:O2Gqc-eyfyw", 550, "550"]) {
    const r = validateClientMsg({ t: "content", type: "ai", tmdbId: id, season: 1, episode: 2 });
    assert.strictEqual(r.ok, true, "should accept " + id);
    assert.strictEqual(r.msg.tmdbId, typeof id === "number" ? 550 : id === "550" ? 550 : id);
    assert.strictEqual(r.msg.episode, 2);
  }
  // provider id with a type that is not a content type still validates (the
  // type normalizes to the closest supported) - ids and types are independent
  const t = validateClientMsg({ t: "content", type: "drama", tmdbId: "hollywood:the-beaumont-dynasty-ep-01", season: 1, episode: 1 });
  assert.strictEqual(t.ok, true);
  assert.strictEqual(t.msg.type, "drama");
  for (const bad of ["ia:", "ia:../../etc", "evil:slug", "youtube:short", "youtube:has spaces", "", null, undefined, -3, 0]) {
    const r = validateClientMsg({ t: "content", type: "ai", tmdbId: bad, season: 1, episode: 1 });
    assert.strictEqual(r.ok, false, "should reject " + JSON.stringify(bad));
  }
});

test("validateClientMsg: queue items carry provider ids too", () => {
  const r = validateClientMsg({
    t: "queue", op: "add",
    item: { type: "ai", tmdbId: "ia:bigger-than-life-1956", season: 1, episode: 3, title: "Bigger Than Life" },
  });
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.msg.item.tmdbId, "ia:bigger-than-life-1956");
  assert.strictEqual(r.msg.item.episode, 3);
  const bad = validateClientMsg({ t: "queue", op: "add", item: { type: "ai", tmdbId: "nope", season: 1, episode: 1 } });
  assert.strictEqual(bad.ok, false);
});

/* ---------- rooms: provider content end to end ---------- */

test("provider content broadcasts to everyone and survives in room state", async (t) => {
  const { app, url } = await startServer(t);
  const a = await connect(url);
  const b = await connect(url);
  a.send({ t: "create", name: "Ana" });
  const room = (await a.waitType("room")).room;
  b.send({ t: "join", name: "Bo", code: room.code });
  await b.waitType("room");

  a.send({ t: "content", type: "drama", tmdbId: "hollywood:the-beaumont-dynasty-ep-01-the-marriage", season: 1, episode: 1 });
  const ev = await b.waitType("content");
  assert.strictEqual(ev.content.tmdbId, "hollywood:the-beaumont-dynasty-ep-01-the-marriage");
  assert.strictEqual(ev.content.type, "drama");
  assert.strictEqual(ev.content.episode, 1);
  await a.waitType("content"); // actor echo

  const r = app.rooms.rooms.get(room.roomId);
  assert.strictEqual(r.content.tmdbId, "hollywood:the-beaumont-dynasty-ep-01-the-marriage");
  assert.strictEqual(r.content.type, "drama");
});

test("episode changes synchronize + bump the shared session for everyone", async (t) => {
  const { app, url } = await startServer(t);
  const a = await connect(url);
  const b = await connect(url);
  a.send({ t: "create", name: "Ana" });
  const room = (await a.waitType("room")).room;
  b.send({ t: "join", name: "Bo", code: room.code });
  await b.waitType("room");
  const sv0 = app.rooms.rooms.get(room.roomId).playback.sessionVersion;

  a.send({ t: "content", type: "ai", tmdbId: "ia:bigger-than-life-1956", season: 1, episode: 1 });
  await a.waitType("content");
  a.drain(); b.drain();
  a.send({ t: "content", type: "ai", tmdbId: "ia:bigger-than-life-1956", season: 1, episode: 2 });
  // the gate lifecycle can re-broadcast the SAME episode's content event, so
  // match the episode we are actually waiting for
  const ev = await b.next((m) => m.t === "content" && m.content && m.content.episode === 2, 3000);
  assert.strictEqual(ev.content.episode, 2, "the room moved to episode 2 together");
  const r = app.rooms.rooms.get(room.roomId);
  assert.strictEqual(r.content.episode, 2);
  assert.ok(r.playback.sessionVersion > sv0, "each episode transition starts a fresh shared session");
});

test("late joiner resolves the provider content from the shared id", async (t) => {
  const { url } = await startServer(t);
  const a = await connect(url);
  a.send({ t: "create", name: "Ana" });
  const room = (await a.waitType("room")).room;
  a.send({ t: "content", type: "ai", tmdbId: "ia:bigger-than-life-1956", season: 1, episode: 1 });
  await a.waitType("content");

  const b = await connect(url);
  b.send({ t: "join", name: "Bo", code: room.code });
  const r = (await b.waitType("room")).room;
  assert.strictEqual(r.content.tmdbId, "ia:bigger-than-life-1956");
  assert.strictEqual(r.content.type, "ai");
});

test("guests cannot change content without control permission", async (t) => {
  const { app, url } = await startServer(t);
  const a = await connect(url);
  const b = await connect(url);
  a.send({ t: "create", name: "Ana", allowControl: false });
  const room = (await a.waitType("room")).room;
  b.send({ t: "join", name: "Bo", code: room.code });
  await b.waitType("room");

  b.send({ t: "content", type: "ai", tmdbId: "ia:bigger-than-life-1956", season: 1, episode: 1 });
  const err = await b.waitType("error");
  assert.strictEqual(err.error, "unauthorized");
  const r = app.rooms.rooms.get(room.roomId);
  assert.strictEqual(r.content, null, "unauthorized episode change never touches room state");
});

test("shared controls let a guest drive provider episode changes", async (t) => {
  const { app, url } = await startServer(t);
  const a = await connect(url);
  const b = await connect(url);
  a.send({ t: "create", name: "Ana", allowControl: true, perms: { episode: true } });
  const room = (await a.waitType("room")).room;
  // granular permission: guests need allowControl AND perms.episode
  a.send({ t: "settings", allowControl: true, perms: { episode: true, play: true, seek: true } });
  await a.next((m) => m.t === "settings", 2000).catch(() => null);
  b.send({ t: "join", name: "Bo", code: room.code });
  await b.waitType("room");

  b.send({ t: "content", type: "drama", tmdbId: "hollywood:sometimes-you-only-have-30-seconds", season: 1, episode: 1 });
  const ev = await a.next((m) => m.t === "content" && m.content, 2000);
  assert.strictEqual(ev.content.tmdbId, "hollywood:sometimes-you-only-have-30-seconds");
  assert.strictEqual(app.rooms.rooms.get(room.roomId).content.episode, 1);
});

test("host succession hands provider playback control to the next host", async (t) => {
  const { app, url } = await startServer(t, { ttl: { hostGrace: 50 } });
  const a = await connect(url);
  const b = await connect(url);
  a.send({ t: "create", name: "Ana", allowControl: false });
  const room = (await a.waitType("room")).room;
  b.send({ t: "join", name: "Bo", code: room.code });
  const bj = await b.waitType("room");
  const boId = bj.room.participants.find((p) => p.name === "Bo").id;

  // the host leaves: the sweep promotes Bo once the (short) grace expires
  a.send({ t: "leave" });
  await b.next((m) => m.t === "host_changed" && m.hostId === boId, 15000); // sweep cadence is 10s

  // the successor now drives provider episodes
  b.drain();
  b.send({ t: "content", type: "ai", tmdbId: "ia:bigger-than-life-1956", season: 1, episode: 1 });
  const ok = await b.next((m) => m.t === "content" || m.t === "error", 2000);
  assert.strictEqual(ok.t, "content", "the successor host drives episodes after transfer");
});

test("legacy numeric content still works alongside provider ids", async (t) => {
  const { app, url } = await startServer(t);
  const a = await connect(url);
  a.send({ t: "create", name: "Ana" });
  const room = (await a.waitType("room")).room;
  a.send({ t: "content", type: "movie", tmdbId: 550, season: 1, episode: 1 });
  const ev = await a.waitType("content");
  assert.strictEqual(ev.content.tmdbId, 550);
  assert.strictEqual(app.rooms.rooms.get(room.roomId).content.tmdbId, 550);
  a.drain();
  a.send({ t: "content", type: "ai", tmdbId: "hollywood:gonka2049-episode-1", season: 1, episode: 1 });
  const ev2 = await a.waitType("content");
  assert.strictEqual(ev2.content.tmdbId, "hollywood:gonka2049-episode-1");
});
