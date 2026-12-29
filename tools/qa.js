#!/usr/bin/env node
"use strict";
/* StreamBox QA gate. Run before every push and in CI (android-apk.yml).
   Checks the invariants that have bitten us before so they can never
   silently regress:
   1  inline scripts + sw.js syntax (node --check)
   2  BUILD_NUM == version.txt
   3  no raw emoji codepoints in index.html (\u escapes in JS, entities in
      markup, CSS escapes in <style> -- TV fonts render them as tofu)
   4  never auto-mute
   5  CineSrc quality values are only ""/1080/720/480 -- "2160" never sent
   6  PIN is SHA-256 only (no weak fallback, no plaintext storage)
   7  OpenSubtitles stays gone
   8  AniPM routes are /dub|/sub only (never /en); Dragon Ball = dub
   9  ANIME_BAD_CATALOG keeps Doraemon away from VidBolt
   10 landmarks present
   11 DOM: no duplicate ids; every literal id reference resolves
   12 inline handlers call functions that exist
   13 workflow YAML stays pure ASCII (console/log safety)
   14 manifest.webmanifest parses
   Numbers 15-62 belong to the native track's qa (shared numbering space so
   cross-track references never collide) -- website-side invariants start at 63:
   63 K-drama chain suppression (our Wyzie/TSDB/BetaSeries chain never
      auto-loads or restores over K-dramas; VidBolt own English subs note)
   64 K-drama VidBolt defaults (Tagalog dub first, Korean fallback, English
      provider subtitles picked from the provider's own option values)
   65 manual subtitle pick stands the K-drama auto down and clears the
      provider caption layer (two layers never stack)
   66 provider episode events enter state ONLY through adoptProviderEpisode
      (no raw watchState.e writes from message callbacks)
   67 adopt guards: echo no-op, 8s settling window, season-range drop, and
      the sync clock restarts on every load AND adopt
   68 advanceEpisode owns the next-episode decision (season-end roll to next
      season E1, unaired guard) and provider nextup events run through it
   69 Auto-next runs on EVERY series on ended (one advance per load latch +
      grace guard + movie exclusion), toggle-gated and ON by default
   70 provider nextup events are grace-gated and never write raw episode
      state (no countdown auto-advance path survives)
   71 skip pill names stay PLAIN (Skip Recap / Skip Intro / Next Episode /
      Skip Credits) -- no countdown or time suffixes
   72 credits ranges keep the TAIL guard (start > 10s AND start >= dur/2)
   73 poster names are white/bold with a tracked year-dot-type meta line
   74 rating chips render only with real votes (vote_count > 0)
   75 year rail over the full paginated catalog (All default, years descending)
   76 browse grid is ONE scroll surface: chip chrome rides ABOVE the grid as
      spanning headers (never inside it) and TV never clips cards mid-poster
      (content-visibility intrinsic under-sizes = the 540dp slice)
   77 Left out of any row/grid reaches the nav rail active tab deterministically
      (strip-scope L/R, chevrons never intercept, Right stays locked in-row)
   78 per-card reveal ban: no bringIntoView anywhere, and row/grid focus
      scrolls only with block:"nearest" (the oversized reveal rect was the
      zigzag)
   79 Coming Soon flips at 00:00 PH (epUnaired anchors to phMidnightMs,
      never the device timezone) and PH labels/countdowns are the display
   80 "NEW" only within 7 days of the PH air date (epIsNew 7d window)
   81 episode status lives in ONE pinned right column (runtime / NEW /
      X left one line; COMING SOON stacks "Sun, Oct 25 (PH) - in 3d 17h")
   82 the dazzo credit signs the bottom right (TV legend treatment)
   83 caption style ladder: 12-26sp clamp, white/yellow/cyan, bg
      None/Semi/Solid, persisted (streambox_cap_style)
   84 live caption preview restyles with the ladders (both surfaces)
   85 the A/V sheet carries SERVERS | AUDIO | SUBTITLES | QUALITY |
      STYLING & SYNC; VidBolt audio by LABEL, subtitles/quality echo the
      provider's own values verbatim (numeric H index)
   86 season-aware anime routing: the season's OWN entry by AIR YEAR via
      /api/anime-map (year-keyed cache), Hajime no Ippo pinned S1=263 /
      S2=5258 / S3=19647
   87 numbering mode: same entry keeps absolute numbering (animeAbsEp), a
      new entry numbers per-season, and combined-entry provider events
      convert back from entry numbering (animeFromAbs)
   88 anime boot deferred until the season route resolves (mapping awaited
      before the embed src is set)
   89 the Anime section rides AniList genres through the Worker
      (/api/anime/genres chips, /api/anime/browse feed by genre name)
   90 Worker anime items map to the card/detail route as tv (TMDB ids, real
      votes) and the All default keeps the ja+16 discover
   91 Obsidian Glow palette (native Theme.kt parity): accent #00F0B5, cyan
      #00D2FF, ink #0B111E, amber #F5A623, soft/dim text tokens -- stale
      pre-glow hexes never come back
   92 display type is Space Grotesk, body is Plus Jakarta Sans (loaded)
   93 feed caches: TMDB dual-layer cache with a 30-min discover TTL, Worker
      anime feed cached with the same TTL + cap
   94 preconnects cover every player host + the Worker + TMDB + fonts
   95 the site is connected to our Cloudflare: TMDB rides the Worker
      /api/tmdb/3 proxy and NO API keys live in the client (no api_key=, no
      key shards, no api.themoviedb.org calls)
   96 Wyzie search rides /api/wyz/search and BetaSeries listings ride
      /api/bs-subs (server-side chains); the allorigins relay is for FILE
      downloads only and api.betaseries.com never appears
   97 auto-fallbacks NEVER land on VidRift (its bridge has no play/pause —
      the remote can't pause there): no stuckFallback("vidrift"), no auto
      setMirror("vidrift"), and stuckFallback rejects it as last-good too;
      manual Source picks may still choose it
   98 Tagalog-first K-Dramas: the Tagalog dub is ASKED at boot via the
      documented audio option (no-op when the release carries none, Korean
      fallback stays)
   99 the server sweep lands on the first Tagalog/Filipino-carrying server
      (one pass per episode, aborts on any manual pick) and the panel states
      "No Tagalog dub available" with the Filipino subtitle pointer
   100 the 7-tab house rail: Home / Movies / TV Shows / Anime / KDrama /
      My List / Browse (desktop + phone bars)
   101 the KDrama tab browses original_language=ko TV (never anime), cards
      label K-DRAMA, and Continue entries carry the ko flag
   102 tab-scoped Continue Watching: Home = everything, Movies = movies,
      TV = non-ko non-anime TV, Anime = anime, KDrama = ko; the grid surface
      shows the       scoped row; the Browse tab leads with the kind pick
   103 home hero wears the design pack: trending badge pill with the pulse
      dot, meta chips (star pill + year + type + genres), and the CTA trio
      (Watch pill + glass Details + My List bookmark via heroListToggle)
   104 Top 10 row with the giant rank numerals + the pack modal treatment
      (28px card, glow shadow, teal Watch Now)
   105 no cross-view leaks: each Continue surface shows only on its own
      screen (home row on the HOME rows, scoped row on the GRID view), and
      the Explore header never regresses to a bare section name (studio
      picks append as a suffix via browseTitle)
   106 no floating scroll-to-top button (it stacked over the remote-cursor
      control and covered the dazzo legend) and the footer keeps right-edge
      clearance so fixed bottom-right controls never cover the credit
   107 player page design: breadcrumb + server pill + Switch Server, the
      details sidebar (kind/year/votes chips, cast chips, tech specs, My
      List + Share), the engine panel quality pills, and episode chips with
      honest status words (PLAYING / Up Next / Seen / COMING SOON)
   108 details modal design: season chips + episode cards row (Resume badge,
      play disc) and the meta pill row (amber star pill, year, type, genres)
   109 the engine panel stays de-duplicated: one card per switch, ONE Motion
       Judder control, no Apply button (switches apply instantly), no second
       quality stepper beside the QLEVELS pills, engine-only inputs hidden
   110 My List correctness: the player-page button reflects the saved state
       (In My List vs + My List), and list cards open REAL details (the card
       object must carry id — the missing id opened the empty Untitled modal)
   111 the rolling release publish never deletes first (the delete-then-create
       flake lost the whole release once) — create-or-update with --clobber,
       tag survives every publish
   112 quality has no hidden floor: defaults never pin 720/480 or persist a
       default, and the stall auto-drop is session-only (soft-picture fix)
   113 Ad Shield covers EVERY player: sandbox pop-up blocking on the
       sandbox-tolerant mirrors (CineSrc included — the website-side shield
       that kills resume-click ad popups), NO_SANDBOX = only the pages that
       BREAK in sandbox, no "unavailable" dead-end, and the APK filter blocks
       ad hosts BEFORE media (pre-roll dies; stream media from real hosts
       always rides)
   114 K-Dramas boot on VidBolt (CineSrc is their fallback, never the default)
   115 Crisp Video is ALWAYS on (no toggle): the perceptual sharpening filter
       paints on the player frame for every server — honest copy, no 4K claim
   116 dormant HLS shell: OUR OWN <video> only (the one legal upscaler attach
       point), dormant until window._hlsSource is wired, dispatched from
       loadPlayer, and the upscaler never touches an iframe
   117 WebSR upscaler wiring: lazy WebGPU load (esm.sh websr + weights), the
       navigator.gpu gate, plain-playback fallback on every failure, and an
       honest "AI Upscale 2x" label (never 4K)
   118 the caption background hugs the TEXT (a .cap-pill inside the overlay)
       — never a full-bleed band across the player
   119 captions float up while the control bar is up and settle back to their
       own position when the bar minimizes again
   120 the player page survives a tab switch/reload: the watch session is
        saved on play, restored on boot, and cleared when leaving the player
   125 the WebView wrapper never calls WebView.getWebChromeClient() (API 26
       with minSdk 24 crashed on Android 7.x exiting fullscreen), the
       app-initiated fullscreen exit honors onCustomViewHidden(), renderer
       death rebuilds the WebView, and main-frame navigations get the
       http(s) scheme gate BEFORE the host allowlist
   126 updates never lose user data: the fresh-start wipe clears cache
       layers + the service worker only - never the WebView profile
       (Local Storage = watch progress / My List / PIN / settings)
   127 a green publish MEANS the APKs are live: the rolling-release loop
       tracks success and fails the job when every attempt fails
   128 error bodies never poison caches: tmdb() and feedFetchJson() throw
       on non-OK before anything is cached
   129 metadata sinks ride escapeHtml (hero overview + card titles)
   130 one auto-hop per title everywhere: every setMirror(..., true) path
       takes the heal-once budget (no ping-pong loops on dead titles)
   131 the service worker caches only shell statics, every cache write
       rides waitUntil, and cache-busted polls (version.txt) pass through
   132 every wrapper build signs with the SAME committed preview keystore
       (updates install in place; runner-minted debug keys never return)
   133 Watch Party sync honesty: only CineSrc/AniPM/VidBolt/VidZen claim
       full sync, VidRift is partial (seek + reporting, NO pause API), and
       every other mirror is coordinated-start only - never fake sync
   134 party chat renders through escapeHtml and messages are length-capped
       (no HTML/JS injection through the chat pipeline)
   135 party invite links carry the room code only - never a password
   136 the party server enforces permissions server-side (host gates on
       playback/content/kick/mute/settings) and rate-limits messages + codes
   137 the party client reconnects with exponential backoff + jitter,
       heartbeats for clock sync, and never opens a second connection
   138 party-server sources parse (node --check) and its protocol tests exist */
const fs = require("fs");
const os = require("os");
const path = require("path");
const cp = require("child_process");
const ROOT = path.resolve(__dirname, "..");
const read = (f) => fs.readFileSync(path.join(ROOT, f), "utf8");

let fails = 0, warns = 0;
const bad = (m) => { console.log("FAIL  " + m); fails++; };
const ok = (m) => console.log("ok    " + m);
const warn = (m) => { console.log("WARN  " + m); warns++; };

const html = read("index.html");
const sw = read("sw.js");

/* ---------- 1. syntax: node --check every inline script + sw.js ---------- */
function inlineScripts(src) {
  const out = [];
  const re = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
  let m;
  while ((m = re.exec(src))) {
    const attrs = m[1] || "";
    if (/\bsrc\s*=/.test(attrs)) continue;
    out.push({ code: m[2], line: src.slice(0, m.index).split("\n").length });
  }
  return out;
}
const scripts = inlineScripts(html);
if (!scripts.length) bad("no inline scripts found in index.html");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "sbqa-"));
scripts.forEach((s, i) => {
  const p = path.join(tmp, "inline" + i + ".js");
  fs.writeFileSync(p, s.code, "utf8");
  const r = cp.spawnSync(process.execPath, ["--check", p], { encoding: "utf8" });
  if (r.status === 0) ok("node --check inline script " + i + " (line " + s.line + ")");
  else bad("inline script " + i + " (line " + s.line + ") syntax error:\n" + r.stderr);
});
{
  const p = path.join(tmp, "sw.js");
  fs.writeFileSync(p, sw, "utf8");
  const r = cp.spawnSync(process.execPath, ["--check", p], { encoding: "utf8" });
  if (r.status === 0) ok("node --check sw.js");
  else bad("sw.js syntax error:\n" + r.stderr);
}

/* ---------- 2. build numbers in sync ---------- */
const bn = html.match(/BUILD_NUM\s*=\s*(\d+)/);
const vt = read("version.txt").trim();
if (bn && bn[1] === vt) ok("BUILD_NUM " + bn[1] + " == version.txt");
else bad("BUILD_NUM (" + (bn && bn[1]) + ") != version.txt (" + vt + ")");
if (!/^\d+$/.test(vt)) bad("version.txt is not a plain integer: " + vt);

/* ---------- 3. emoji discipline ---------- */
const EMOJI = /[\u{1F000}-\u{1FAFF}\u{2190}-\u{21FF}\u{2300}-\u{23FF}\u{25A0}-\u{25FF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{FE0F}\u{200D}]/u;
const rawEmoji = [];
html.split("\n").forEach((L, i) => { if (EMOJI.test(L)) rawEmoji.push(i + 1); });
if (!rawEmoji.length) ok("no raw emoji codepoints in index.html");
else bad("raw emoji in index.html at lines " + rawEmoji.slice(0, 25).join(",") + (rawEmoji.length > 25 ? " (+" + (rawEmoji.length - 25) + " more)" : "") + " -- use \\u{} in JS, entities in markup");

/* ---------- 4. never auto-mute ---------- */
{
  // The invariant is "never mute the viewer without them asking". There are
  // exactly three legitimate assignments, and each mirrors a real external
  // fact rather than imposing silence on the viewer:
  //   1. the user's own mute COMMAND on EmbedMaster
  //   2. the provider REPORTING it is muted (event "mute")
  //   3. the provider reporting it is muted via the generic event bridge
  // Everything else is forbidden.
  const userMuteOnly = /else if \(cmd === "mute"\) pState\.muted = true;/.test(html);
  const providerMute = /case "mute":\s*\n\s*pState\.muted = true;/.test(html);
  const stripped = html
    .replace(/else if \(cmd === "mute"\) pState\.muted = true;/g, "")
    .replace(/case "mute":\s*\n\s*pState\.muted = true;/g, "");
  if (/\.muted\s*=\s*true|muted\s*:\s*true/.test(stripped)) bad("auto-mute pattern found (.muted = true / muted: true)");
  else if (userMuteOnly || providerMute) ok("no auto-mute patterns (the only muted=true assignments mirror the user's own mute command or the provider reporting its own state)");
  else ok("no auto-mute patterns");
}

/* ---------- 5. CineSrc quality values ---------- */
const ql = html.match(/const QLEVELS\s*=\s*(\[[^\]]*\])/);
if (ql) {
  const vals = [...ql[1].matchAll(/v:\s*"([^"]*)"/g)].map((m) => m[1]);
  const allow = ["", "1080", "720", "480"];
  const badVals = vals.filter((v) => !allow.includes(v));
  if (!badVals.length && vals.length === 4) ok("QLEVELS is only \"\"/1080/720/480");
  else bad("QLEVELS carries unexpected values: [" + vals.join(",") + "]");
} else bad("QLEVELS constant not found");
const cineUrls = [...html.matchAll(/cinesrc\.st[^\"'\n]*/g)].map((m) => m[0]);
if (cineUrls.some((u) => /2160/.test(u))) bad("a cinesrc.st URL contains 2160 -- never send 2160 to CineSrc");
else ok("no 2160 in cinesrc.st URLs");
if (/"quality=2160|quality=\$\{[^}]*2160/.test(html)) bad("quality=2160 sent on an embed URL");
else ok("no quality=2160 on embed URLs");

/* ---------- 6. PIN is SHA-256 only ---------- */
if (/djb2/.test(html)) bad("weak djb2 PIN hash fallback present -- PIN must be SHA-256 only");
else ok("no weak PIN hash fallback");
if (!/function _sbSha256Hex/.test(html)) bad("_sbSha256Hex fallback missing (PIN must hash even without crypto.subtle)");
else ok("_sbSha256Hex fallback present");
if (/DEFAULT_PIN_HASH\s*=\s*"[0-9a-f]{64}"/.test(html)) ok("DEFAULT_PIN_HASH is a 64-hex SHA-256");
else bad("DEFAULT_PIN_HASH is not a 64-hex SHA-256 hash");
const pinSets = [...html.matchAll(/localStorage\.setItem\(\s*"streambox_pin"\s*,\s*([^)]+)\)/g)].map((m) => m[1].trim());
const pinBad = pinSets.filter((x) => !/pinHash\(|DEFAULT_PIN_HASH/.test(x));
if (pinBad.length) bad("streambox_pin stored with non-hash value: " + pinBad.join(" | "));
else ok("streambox_pin stored only via pinHash()/DEFAULT_PIN_HASH (" + pinSets.length + " sites)");
if (/\d{6}/.test((html.match(/DEFAULT_PIN_HASH[^\n]*/) || [""])[0].replace(/[0-9a-f]{64}/, ""))) warn("six digits near DEFAULT_PIN_HASH");

/* ---------- 7. OpenSubtitles gone ---------- */
if (/opensubtitles/i.test(html + sw)) bad("OpenSubtitles reference found -- it is retired");
else ok("OpenSubtitles absent");

/* ---------- 8. AniPM routes + house dub rule ---------- */
const anipmUrls = [...html.matchAll(/ani\.pm\/embed\/[^`\"'\n]*/g)].map((m) => m[0]);
if (anipmUrls.some((u) => /\/en\b/.test(u))) bad("AniPM /en route present -- /en 404s, only /dub and /sub are valid");
else ok("no AniPM /en routes");
const langDef = html.match(/function animeLangDefault\([\s\S]*?\n\}/);
const avRules = html.match(/const ANIME_AV_RULES\s*=\s*\[([\s\S]*?)\];/);
if (langDef && avRules) {
  const rets = [...langDef[0].matchAll(/return\s+"([^"]*)"/g)].map((m) => m[1]);
  const hitLangs = [...avRules[1].matchAll(/lang:\s*"([^"]*)"/g)].map((m) => m[1]);
  const all = rets.concat(hitLangs);
  if (all.length && all.every((r) => r === "dub" || r === "sub")) ok("AniPM route lang values are only dub/sub");
  else bad("AniPM route lang value outside dub/sub: " + all.join(","));
} else bad("animeLangDefault or ANIME_AV_RULES not found");
if (/dragon\\s\*ball[\s\S]{0,120}lang:\s*"dub"/.test(html)) ok("Dragon Ball = English dub house rule pinned");
else bad("Dragon Ball dub house rule missing from ANIME_AV_RULES");

/* ---------- 9. catalog-fault pins ---------- */
const badCat = html.match(/const ANIME_BAD_CATALOG\s*=\s*\[([\s\S]*?)\];/);
if (badCat && /doraemon/i.test(badCat[1]) && /vidbolt/.test(badCat[1])) ok("ANIME_BAD_CATALOG reroutes Doraemon away from VidBolt");
else bad("ANIME_BAD_CATALOG missing the Doraemon -> AniPM pin");

/* ---------- 10. landmarks ---------- */
const LANDMARKS = ["MAIN_PLAYERS", "TV_REMOTE_OK", "NO_SANDBOX", "loadPlayer", "setMirror", "updateMirrorUI",
  "paintBarGroups", "ANIPM_ORIGIN", "anipmSend", "anipmHello", "anipmArmStartRetry", "loadAnipmPlayer",
  "anipmProgress", "BOLT_ORIGIN", "boltSend", "boltSeekTo", "boltSkipTo", "boltArmStartRetry",
  "loadVidboltAnime", "armStuckWatchdogs", "stuckFallback", "stuckRecommend", "midPlayRescue", "qDropAuto",
  "saveProgress", "anipmIds", "scorePick", "pickYear", "animeRematch", "ANIME_AV_RULES", "ANIME_BAD_CATALOG",
  "seekRow", "btnRow", "ctlBar", "epDrawerBtn", "ctlMute", "ctlHome", "ctlFs"];
const missL = LANDMARKS.filter((l) => !html.includes(l));
if (!missL.length) ok("all " + LANDMARKS.length + " landmarks present");
else bad("missing landmarks: " + missL.join(", "));

/* ---------- 11. DOM id hygiene ---------- */
const ids = new Set();
for (const m of html.matchAll(/\bid\s*=\s*"([^"]+)"/g)) ids.add(m[1]);
for (const m of html.matchAll(/\bid\s*=\s*'([^']+)'/g)) ids.add(m[1]);
for (const m of html.matchAll(/\.id\s*=\s*["']([^"']+)["']/g)) ids.add(m[1]);
for (const m of html.matchAll(/setAttribute\(\s*["']id["']\s*,\s*["']([^"']+)["']/g)) ids.add(m[1]);
const refs = new Map();
for (const m of html.matchAll(/getElementById\(\s*["']([^"']+)["']\s*\)/g)) refs.set(m[1], (refs.get(m[1]) || 0) + 1);
for (const m of html.matchAll(/querySelector(?:All)?\(\s*["']#([A-Za-z][\w-]*)["']\s*\)/g)) refs.set(m[1], (refs.get(m[1]) || 0) + 1);
const missingIds = [...refs.keys()].filter((x) => !ids.has(x)).sort();
if (!missingIds.length) ok("all " + refs.size + " literal id references resolve");
else missingIds.forEach((x) => bad("id referenced but never defined: #" + x + " (x" + refs.get(x) + ")"));
const idCount = {};
for (const m of html.matchAll(/\bid\s*=\s*["']([^"']+)["']/g)) idCount[m[1]] = (idCount[m[1]] || 0) + 1;
const dups = Object.entries(idCount).filter(([, c]) => c > 1);
if (!dups.length) ok("no duplicate ids");
else dups.forEach(([k, c]) => bad("duplicate id " + k + " (x" + c + ")"));

/* ---------- 12. inline handlers call defined functions ---------- */
const fnDefs = new Set();
for (const m of html.matchAll(/function\s+([A-Za-z_$][\w$]*)\s*\(/g)) fnDefs.add(m[1]);
for (const m of html.matchAll(/(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?(?:function|\()/g)) fnDefs.add(m[1]);
const handlers = new Set();
for (const m of html.matchAll(/on(?:click|input|change|mouseenter|mouseleave|keydown|keyup|load|error)\s*=\s*"([^"]+)"/g)) {
  for (const h of m[1].matchAll(/([A-Za-z_$][\w$]*)\s*\(/g)) {
    const idx = h.index;
    const prev = idx > 0 ? m[1][idx - 1] : "";
    if (prev === "." || /[\w$]/.test(prev)) continue; // method call or property
    handlers.add(h[1]);
  }
}
const HOOKS = new Set(["document", "window", "this", "if", "for", "while", "switch", "catch", "return",
  "typeof", "new", "Math", "Number", "String", "Array", "Object", "JSON", "parseInt", "parseFloat",
  "setTimeout", "clearTimeout", "alert", "confirm", "event", "e"]);
const missingFn = [...handlers].filter((f) => !fnDefs.has(f) && !HOOKS.has(f)).sort();
if (!missingFn.length) ok("all " + handlers.size + " inline handler functions defined");
else missingFn.forEach((f) => bad("inline handler calls undefined function: " + f + "()"));

/* ---------- 13. workflow ASCII ---------- */
const wf = read(".github/workflows/android-apk.yml");
const nonAscii = [...new Set([...wf].filter((c) => c.charCodeAt(0) > 127))];
if (!nonAscii.length) ok("workflow YAML is pure ASCII");
else bad("workflow YAML has non-ASCII chars: " + nonAscii.map((c) => "U+" + c.charCodeAt(0).toString(16).toUpperCase()).join(" "));

/* ---------- 14. manifest parses ---------- */
try { JSON.parse(read("manifest.webmanifest")); ok("manifest.webmanifest parses"); }
catch (e) { bad("manifest.webmanifest invalid JSON: " + e.message); }

/* ---------- 63. K-drama + anime: chain-first subtitles (0.274 RE-ANCHOR) ---------- */
{
  const fnBody = (name) => {
    const m = html.match(new RegExp("function " + name + "\\s*\\([^)]*\\)\\s*\\{[\\s\\S]*?\\n\\}"));
    return m ? m[0] : null;
  };
  // 0.274 RE-ANCHOR (real-hardware request, native 0.273 parity): K-dramas
  // and anime ride the SAME auto-matched subtitle chain as every server. The
  // provider's own English track is the single-door FALLBACK after the
  // chain's turn (koSubFallback gated on _subsChainTried + no file), OUR file
  // always clears the provider caption layer (no doubles), chain picks
  // restore for K-dramas too, and a manual pick stands everything down. The
  // old "chain suppression" pins described the exact policy this replaces.
  if (fnBody("isKDrama")) ok("isKDrama() present");
  else bad("isKDrama() missing");
  const wyzAuto = fnBody("wyzAutoSubs");
  const subFb = fnBody("koSubFallback");
  const setS = fnBody("setSubs");
  const bsA = fnBody("bsAuto");
  const loadStored = fnBody("loadStoredSubs");
  const chainFirst = wyzAuto && /_subsChainTried = true/.test(wyzAuto) && /koSubFallback\(\)/.test(wyzAuto)
    && !/isKDrama\(\)[\s\S]{0,40}return/.test(wyzAuto)
    && bsA && !/isKDrama\(\)/.test(bsA)
    && loadStored && !/isKDrama\(\)\s*&&\s*chain/.test(loadStored);
  // 0.275: AniPM's OWN track files own anime (they match the dialogue -
  // chain files are timed to other releases: "fast then slow"), loaded into
  // OUR overlay automatically with their in-frame captions standing down.
  const anipmAuto = fnBody("anipmAutoSubs");
  const anipmOwns = anipmAuto && /_anipmAutoDone/.test(anipmAuto) && /loadProviderTrack\(t, /.test(anipmAuto)
    && wyzAuto && /mirror === "anipm"\) return/.test(wyzAuto)
    && /window\._anipmSubs = false/.test(html);
  const singleDoor = subFb && /_subsChainTried/.test(subFb) && /if \(subFile\) return/.test(subFb)
    && /option === "subtitles"/.test(subFb) && /english/i.test(subFb)
    && /boltMobileOption\(su\.option, su\.value\)/.test(subFb);
  const noDoubles = setS && /clearProviderCaptions\(\)/.test(setS);
  const note = /K-Dramas auto-match our subtitle chain/.test(html) && /KO_SUB_NOTE/.test(html);
  if (chainFirst && singleDoor && noDoubles && note && anipmOwns)
    ok("subtitle policy (0.275): anime rides AniPM's OWN track files into our overlay automatically (chain never runs on ani.pm - other releases' files can't match the dialogue), every other server chain-first (K-drama included) with the provider's English track as the gated single-door fallback, our file clears the provider layer, chain picks restore, manual picks win");
  else bad("subtitle policy broken - chainFirst=" + !!chainFirst + " singleDoor=" + !!singleDoor + " noDoubles=" + !!noDoubles + " note=" + !!note + " anipmOwns=" + !!anipmOwns + " (anipmAutoSubs must auto-load AniPM's own files with the chain never running on ani.pm; wyzAutoSubs/bsAuto chain everywhere else; koSubFallback gates on _subsChainTried + !subFile; setSubs must clearProviderCaptions)");
}

/* ---------- 64. K-drama VidBolt defaults ---------- */
{
  const m = html.match(/function koAutoPick\s*\(\)\s*\{[\s\S]*?\n\}/);
  const fb = html.match(/function koSubFallback\s*\(\)\s*\{[\s\S]*?\n\}/);
  if (!m) bad("koAutoPick() missing -- K-dramas need the Tagalog/English track defaults");
  else {
    const t = m[0];
    if (/tagalog\|filipino/i.test(t) && /korean/i.test(t)) ok("koAutoPick defaults Tagalog (Korean when none)");
    else bad("koAutoPick missing Tagalog-first / Korean-fallback audio pick");
    // 0.274 re-anchor: the English provider-subtitle pick moved to the
    // gated koSubFallback (chain-first) - same command, new single door.
    if (fb && /option === "subtitles"/.test(fb[0]) && /english/i.test(fb[0])) ok("koSubFallback (chain-miss fallback) picks VidBolt's English subtitles");
    else bad("koSubFallback missing the English provider-subtitle pick (the fallback must exist behind the chain)");
    if (/boltMobileOption\(\s*(au|su)\.option,\s*(au|su)\.value\s*\)/.test(t) || /boltMobileOption\(au\.option, au\.value\)/.test(t)) ok("koAutoPick echoes provider option values verbatim");
    else bad("koAutoPick must send the provider option's own value (audio label / subtitle H index) -- never a label as a command value");
  }
}

/* ---------- 65. manual pick stands the auto down, clears provider captions ---------- */
{
  const fnBody = (name) => {
    const m = html.match(new RegExp("function " + name + "\\s*\\([^)]*\\)\\s*\\{[\\s\\S]*?\\n\\}"));
    return m ? m[0] : null;
  };
  const stand = fnBody("koStandDown");
  if (stand && /_koAuto\s*=\s*false/.test(stand) && /clearProviderCaptions\(\)/.test(stand)) ok("koStandDown stands the K-drama auto down and clears provider captions");
  else bad("koStandDown incomplete (must set _koAuto=false AND call clearProviderCaptions)");
  const clear = fnBody("clearProviderCaptions");
  if (clear && /"subtitles"\s*,\s*"-1"/.test(clear)) ok("clearProviderCaptions sends VidBolt subtitles -1");
  else bad("clearProviderCaptions missing the VidBolt {subtitles:-1} command -- two caption layers must never stack");
  const manualSites = ["loadSubFile", "savePastedSubs", "wyzDownload", "bsDownload"];
  const missingStand = manualSites.filter((fn) => {
    const b = fnBody(fn);
    return !b || !/koStandDown\(\)/.test(b);
  });
  if (!missingStand.length) ok("manual subtitle picks call koStandDown (" + manualSites.length + " sites)");
  else bad("manual subtitle pick without koStandDown: " + missingStand.join(", "));
}

/* ---------- 66. provider episode events only via adoptProviderEpisode ---------- */
{
  if (/function adoptProviderEpisode\s*\(/.test(html)) ok("adoptProviderEpisode present");
  else bad("adoptProviderEpisode missing -- provider episode events need ONE validated entry path");
  const rawWrites = [...html.matchAll(/watchState\.e\s*=\s*(?:d|data)\.episode\b/g)];
  if (!rawWrites.length) ok("no raw watchState.e writes from provider messages");
  else bad("provider message writes watchState.e directly (x" + rawWrites.length + ") -- route through adoptProviderEpisode");
  const adoptCalls = [...html.matchAll(/adoptProviderEpisode\(/g)].length - 1; // minus the definition
  if (adoptCalls >= 3) ok("adoptProviderEpisode wired into " + adoptCalls + " provider episode handlers");
  else bad("adoptProviderEpisode should gate every provider episode handler (vidrift:episode / anipm episodechange / cinesrc:nextepisode) -- found " + adoptCalls + " call sites");
}

/* ---------- 67. adopt guards + sync clock ---------- */
{
  const m = html.match(/function adoptProviderEpisode\s*\([^)]*\)\s*\{[\s\S]*?\n\}/);
  if (!m) bad("adoptProviderEpisode body not found");
  else {
    const t = m[0];
    if (/s === watchState\.s && e === watchState\.e/.test(t)) ok("adopt echoes of the tracked pair are no-ops");
    else bad("adoptProviderEpisode missing the echo no-op guard");
    if (/pastSyncGrace\(\)/.test(t)) ok("adopt drops settling noise via pastSyncGrace");
    else bad("adoptProviderEpisode missing the settling-window guard");
    if (/e > count/.test(t)) ok("adopt drops numbers outside the real season range");
    else bad("adoptProviderEpisode missing the season-range drop");
    if (/window\._lastLoadAt\s*=\s*Date\.now\(\)/.test(t)) ok("adopt restarts the sync clock");
    else bad("adoptProviderEpisode must restart the sync clock (window._lastLoadAt)");
  }
  const grace = html.match(/function pastSyncGrace\s*\(\)\s*\{[\s\S]*?\n\}/);
  if (grace && /8000/.test(grace[0])) ok("pastSyncGrace uses the 8s settling window");
  else bad("pastSyncGrace must use the 8s (8000ms) settling window");
  const lp = html.match(/function loadPlayer\s*\(\)\s*\{[\s\S]*?\n\}/);
  if (lp && /window\._lastLoadAt\s*=\s*Date\.now\(\)/.test(lp[0])) ok("loadPlayer restarts the sync clock at CALL time");
  else bad("loadPlayer must stamp window._lastLoadAt at entry");
}

/* ---------- 68. advanceEpisode owns the next-episode decision ---------- */
{
  const adv = html.match(/function advanceEpisode\s*\(\)\s*\{[\s\S]*?\n\}/);
  if (!adv) bad("advanceEpisode missing -- Next Episode / skip credits / auto-next need ONE advance path");
  else {
    const t = adv[0];
    if (/season_number === s0 \+ 1/.test(t) && /watchState\.e = 1/.test(t)) ok("advanceEpisode rolls a season finale to the next season E1");
    else bad("advanceEpisode missing the season-end roll to next season E1");
    if (/epUnaired\(/.test(t)) ok("advanceEpisode never steps into an unaired episode");
    else bad("advanceEpisode missing the unaired guard");
    if (/window\._watchEps/.test(t)) ok("advanceEpisode consults the loaded episode list (call-time data)");
    else bad("advanceEpisode must read the loaded episode list for its target");
  }
  const ne = html.match(/function nextEpisode\s*\([^)]*\)\s*\{[\s\S]*?\n\}/);
  if (ne && /advanceEpisode\(\)/.test(ne[0])) ok("nextEpisode(1) delegates to advanceEpisode");
  else bad("nextEpisode must delegate forward steps to advanceEpisode");
  if (/vidrift:nextup-play[\s\S]{0,600}advanceEpisode\(\)/.test(html)) ok("provider nextup events run through our own advanceEpisode");
  else bad("vidrift:nextup-play must run through advanceEpisode -- never trust raw provider numbers");
}

/* ---------- 69. Auto-next on every series (latch + grace + movie ban) ---------- */
{
  const m = html.match(/function maybeUpNext\s*\(\)\s*\{[\s\S]*?\n\}/);
  if (!m) bad("maybeUpNext() missing");
  else {
    const t = m[0];
    if (/watchState\.type !== "tv"/.test(t)) ok("Auto-next never runs on movies (series only)");
    else bad("maybeUpNext must exclude movies (watchState.type !== \"tv\")");
    if (/_endedHandled/.test(t) && /pastSyncGrace\(\)/.test(t)) ok("Auto-next is one-advance-per-load (latch) + grace-guarded");
    else bad("maybeUpNext missing the endedHandled latch or the pastSyncGrace guard -- racing events double-step");
    if (/advanceEpisode\(\)/.test(t)) ok("Auto-next advances through our own advanceEpisode");
    else bad("maybeUpNext must advance through advanceEpisode (canonical route)");
    if (/autoNextOn\(\)|optAutonext/.test(t)) ok("Auto-next honors the optAutonext toggle");
    else bad("maybeUpNext must read the optAutonext toggle (directly or via autoNextOn())");
  }
  const an = html.match(/function autoNextOn\s*\(\)\s*\{[\s\S]*?\n\}/);
  if (an && /optAutonext/.test(an[0]) && /checked/.test(an[0])) ok("autoNextOn() reads optAutonext.checked");
  else bad("autoNextOn() must read the optAutonext checkbox");
  const lp = html.match(/function loadPlayer\s*\(\)\s*\{[\s\S]*?\n\}/);
  if (lp && /_endedHandled\s*=\s*false/.test(lp[0])) ok("endedHandled latch resets per load");
  else bad("loadPlayer must reset the _endedHandled latch (one advance per load)");
  if (/id="optAutonext"\s+checked/.test(html)) ok("Auto-next toggle defaults ON");
  else bad("optAutonext must be checked by default (auto-next is on out of the box)");
}

/* ---------- 70. nextup events grace-gated, no raw writes, no countdown path ---------- */
{
  const seg = html.match(/vidrift:nextup-play[\s\S]{0,600}/);
  if (!seg) bad("vidrift:nextup-play handler missing");
  else {
    const t = seg[0];
    if (/pastSyncGrace\(\)/.test(t) && /advanceEpisode\(\)/.test(t)) ok("nextup events are grace-gated into our advanceEpisode");
    else bad("vidrift:nextup-play must gate advanceEpisode behind pastSyncGrace");
    if (/_endedHandled/.test(t)) ok("nextup events take the one-advance latch (no double-advance on late duplicates)");
    else bad("vidrift:nextup-play must take the _endedHandled latch -- a late nextup/ended pair double-advanced and skipped an episode");
    if (!/watchState\.(e|s)\s*=/.test(t)) ok("nextup events never write raw episode state");
    else bad("vidrift:nextup-play writes watchState directly -- route through advanceEpisode only");
  }
  const m = html.match(/function maybeUpNext\s*\(\)\s*\{[\s\S]*?\n\}/);
  if (m && !/Date\.now\(\)\s*\+\s*10000/.test(m[0])) ok("no countdown auto-advance path survives in maybeUpNext");
  else bad("maybeUpNext must not keep a countdown auto-advance path -- Auto-next advances on ended, the card is manual");
}

/* ---------- 71. skip pill names stay plain ---------- */
{
  const m = html.match(/function paintSkipPill\s*\(\)\s*\{[\s\S]*?\n\}/);
  if (!m) bad("paintSkipPill missing");
  else {
    const t = m[0];
    if (/fmtT\(/.test(t)) bad("paintSkipPill formats a time/countdown suffix -- names must stay plain");
    else ok("skip pill has no time/countdown suffix");
    if (/Skip Recap/.test(t) && /Skip Intro/.test(t) && /Next Episode/.test(t) && /Skip Credits/.test(t)) ok("skip pill names are Skip Recap / Skip Intro / Next Episode / Skip Credits");
    else bad("skip pill must use the plain names (Skip Recap / Skip Intro / Next Episode / Skip Credits)");
    if (/·/.test(t)) bad("paintSkipPill still appends a dot-suffix -- plain names only");
    else ok("skip pill labels carry no dot suffixes");
  }
}

/* ---------- 72. credits TAIL guard ---------- */
{
  const m = html.match(/function inTail\s*\([^)]*\)\s*\{[\s\S]*?\n\}/);
  if (!m) bad("inTail() missing -- credits/preview ranges need the TAIL guard");
  else {
    const t = m[0];
    if (/start > 10/.test(t) && /0\.5/.test(t)) ok("inTail: start > 10s AND start >= dur/2");
    else bad("inTail must require start > 10s AND start >= dur * 0.5");
  }
  const oh = html.match(/function outroHit\s*\(\)\s*\{[\s\S]*?\n\}/);
  if (oh && /inTail\(/.test(oh[0])) ok("outroHit enforces the TAIL guard (credits/preview)");
  else bad("outroHit must gate on inTail -- an early credits range never shows Next Episode");
}

/* ---------- 73. poster names white/bold + bullet meta line (design pack) ---------- */
{
  const m = html.match(/function cardEl\s*\([^)]*\)\s*\{[\s\S]*?\n\}/);
  if (!m) bad("cardEl missing");
  else {
    const t = m[0];
    if (/card-title[^<]*font-bold/.test(t)) ok("poster names are bold");
    else bad("cardEl title must be font-bold (white bold names)");
    if (/card-meta/.test(t) && /\\u\{00B7\}/.test(t)) ok("meta line carries the year-dot-genre/type separator");
    else bad("cardEl needs the meta line with the \\u{00B7} separator (year - genres/type)");
    if (/MOVIE/.test(t) && /ANIME/.test(t) && /TV/.test(t)) ok("meta type labels normalized (MOVIE / TV / ANIME)");
    else bad("cardEl meta type labels must normalize to MOVIE / TV / ANIME");
    if (/card-overlay/.test(t) && /cap-scrim/.test(t)) ok("catalog cards use the overlay design (name/meta on the poster scrim)");
    else bad("cardEl must render the design-pack overlay variant for grids (cap-scrim)");
  }
  const css = html.match(/\.card \.card-title\s*\{[^}]*\}/);
  if (css && /#fff|white/.test(css[0])) ok("card-title color is white in CSS");
  else bad(".card .card-title must be white");
}

/* ---------- 74. rating chips = real votes only ---------- */
{
  const m = html.match(/function cardEl\s*\([^)]*\)\s*\{[\s\S]*?\n\}/);
  if (!m) bad("cardEl missing");
  else {
    const t = m[0];
    if (/vote_count/.test(t) && /realVote/.test(t)) ok("rating chip gated on real votes (vote_count)");
    else bad("cardEl must gate the rating chip on vote_count > 0 (never a fake 0.0)");
    if (/realVote\s*\?\s*`<span class="rate-badge">/.test(t)) ok("rate-badge only rendered on realVote");
    else bad("rate-badge must be inside the realVote ternary");
  }
}

/* ---------- 75. year rail over the full catalog ---------- */
{
  if (/id="yearRow"/.test(html)) ok("yearRow rail present in markup");
  else bad("yearRow rail missing from the Browse markup");
  const by = html.match(/function buildYears\s*\(\)\s*\{[\s\S]*?\n\}/);
  if (by && /All Years/.test(by[0]) && /mk\("All Years", "0"\)/.test(by[0])) ok("year rail has the All default chip");
  else bad("buildYears must lead with the All Years default chip");
  if (by && /y >= 2020/.test(by[0]) && /2010s/.test(by[0]) && /classics/.test(by[0])) ok("year rail: years descend to 2020 + decade chips (2010s/2000s/90s/Classics)");
  else bad("buildYears must walk years descending to 2020 then the decade chips");
  const bm = html.match(/async function browseMore\s*\([^)]*\)\s*\{[\s\S]*?\n\}/);
  if (bm && /primary_release_year/.test(bm[0]) && /first_air_date_year/.test(bm[0])) ok("browseMore filters by year over the full paginated catalog");
  else bad("browseMore must send primary_release_year / first_air_date_year");
  if (bm && /browse\.year/.test(bm[0]) && /\.gte=/.test(bm[0]) && /\.lte=/.test(bm[0])) ok("decade chips filter by date range (gte/lte)");
  else bad("decade/classics chips must map to date ranges in browseMore");
}

/* ---------- 76. one scroll surface, no sliced posters ---------- */
{
  // chip rails must be SIBLINGS of #grid (spanning headers above it), never children
  const gridOpen = html.match(/<div id="grid"[^>]*>/);
  const chipAfterGrid = /<div id="grid"[\s\S]{0,400}id="(genreRow|yearRow|studioRow)"/.test(html);
  if (gridOpen && !chipAfterGrid) ok("chip chrome rides above the grid (never squeezes its columns)");
  else bad("chip rows must NOT live inside #grid -- they squeeze the poster columns into a clipped window");
  if (/body\.tv-mode #grid > .card[\s\S]{0,200}content-visibility:\s*visible/.test(html)) ok("TV grids drop content-visibility (no mid-poster clipping)");
  else bad("TV browse grids must set content-visibility: visible on cards (containment slices posters on weak TVs)");
  const gRule = html.match(/#grid > \.card, #listGrid > \.card \{[^}]*\}/);
  const intr = gRule && gRule[0].match(/contain-intrinsic-size:\s*auto (\d+)px/);
  if (intr && Number(intr[1]) >= 460) ok("grid contain-intrinsic-size fits the largest card layout (" + intr[1] + "px)");
  else bad("grid contain-intrinsic-size under-sizes large cards -- raise it to >= 460px (rows rule does not count)");
}

/* ---------- 77. Left-escape to the nav rail ---------- */
{
  const nf = html.match(/function navEscapeFocus\s*\(\)\s*\{[\s\S]*?\n\}/);
  if (nf && /nav-active/.test(nf[0]) && /navHome/.test(nf[0])) ok("navEscapeFocus lands on the nav rail active tab");
  else bad("navEscapeFocus missing -- Left out of any row/grid must reach the nav menu deterministically");
  const escapes = [...html.matchAll(/navEscapeFocus\(\)/g)].length - 1;
  if (escapes >= 2) ok("Left-escape wired at the row/grid edge (" + escapes + " call sites)");
  else bad("the Left-escape must fire when no left target exists in the strip (found " + escapes + " call sites)");
  if (/dir === "left" && inContent/.test(html)) ok("Left-escape is scoped to rows/grids (inContent)");
  else bad("the Left-escape must key off inContent -- rows/grids only");
  // strip scope must be the scrolling strip/grid, never .sb-row (chevrons intercept)
  const scope = html.match(/const wrap = ae0\.closest\([^;]+\)/);
  if (scope && /\.row-scroll/.test(scope[0]) && /#grid/.test(scope[0]) && !/\.sb-row/.test(scope[0])) ok("L/R strip scope is cards/chips only (chevrons never intercept)");
  else bad("L/R scope must be the strip/grid only (.row-scroll / #grid / #listGrid) -- .sb-row lets chevrons park Left");
}

/* ---------- 78. per-card reveal ban (no zigzag) ---------- */
{
  if (/bringIntoView/.test(html)) bad("bringIntoView present -- the oversized reveal rect was the zigzag");
  else ok("no bringIntoView anywhere (per-card reveal ban)");
  const badReveals = [];
  for (const m of html.matchAll(/\.scrollIntoView\(\{([^}]*)\}/g)) {
    const args = m[1];
    if (/block:\s*["']nearest["']/.test(args)) continue;
    const fnIdx = html.lastIndexOf("function ", m.index);
    const fnName = fnIdx >= 0 ? (html.slice(fnIdx, fnIdx + 80).match(/function\s+([A-Za-z_$][\w$]*)/) || [])[1] : "";
    const ctx = html.slice(Math.max(0, m.index - 320), m.index + m[0].length);
    if (/playerBox/.test(ctx) || fnName === "focusPlayer" || fnName === "openWatch") continue; // player landings only
    badReveals.push(ctx.trim().slice(-90));
  }
  if (!badReveals.length) ok("row/grid focus scrolls use block:\"nearest\" only (player landings excepted)");
  else badReveals.forEach((b) => bad("oversized reveal scroll (use block:\"nearest\"): " + b));
}

/* ---------- 79. Coming Soon flips at 00:00 PH ---------- */
{
  const pm = html.match(/function phMidnightMs\s*\([^)]*\)\s*\{[\s\S]*?\n\}/);
  if (pm && /8 \* 3600 \* 1000/.test(pm[0])) ok("phMidnightMs anchors to Asia/Manila (UTC+8 midnight)");
  else bad("phMidnightMs missing/incorrect -- 00:00 PH must gate availability");
  const eu = html.match(/function epUnaired\s*\([^)]*\)\s*\{[\s\S]*?\n\}/);
  if (eu && /phMidnightMs\(/.test(eu[0]) && !/getFullYear/.test(eu[0])) ok("epUnaired flips at 00:00 PH (never device-local dates)");
  else bad("epUnaired must compare against phMidnightMs -- device timezones must not gate playability");
  const al = html.match(/function phAirLabel\s*\([^)]*\)\s*\{[\s\S]*?\n\}/);
  if (al && /Asia\/Manila/.test(al[0])) ok("phAirLabel formats in Asia/Manila");
  else bad("phAirLabel must format dates in Asia/Manila");
  const cd = html.match(/function phCountdown\s*\([^)]*\)\s*\{[\s\S]*?\n\}/);
  if (cd && /in \$\{d\}d \$\{h\}h/.test(cd[0]) && /available now/.test(cd[0])) ok("phCountdown renders the in Xd Yh / available now forms");
  else bad("phCountdown missing the 'in 3d 17h' countdown forms");
}

/* ---------- 80. NEW only within 7 days ---------- */
{
  const m = html.match(/function epIsNew\s*\([^)]*\)\s*\{[\s\S]*?\n\}/);
  if (!m) bad("epIsNew missing -- NEW badges need the 7-day rule");
  else {
    const t = m[0];
    if (/7 \* 86400000/.test(t) && /phMidnightMs\(/.test(t)) ok("epIsNew uses the 7-day window from the PH air date");
    else bad("epIsNew must be a 7-day (7 * 86400000) window anchored to phMidnightMs");
  }
  const dr = html.match(/async function renderEpDrawer\s*\([^)]*\)\s*\{[\s\S]*?\n\}/);
  if (dr && /epIsNew\(/.test(dr[0])) ok("drawer status column uses epIsNew");
  else bad("renderEpDrawer must show NEW only via epIsNew");
}

/* ---------- 81. episode status in ONE pinned right column ---------- */
{
  const dr = html.match(/async function renderEpDrawer\s*\([^)]*\)\s*\{[\s\S]*?\n\}/);
  if (!dr) bad("renderEpDrawer missing");
  else {
    const t = dr[0];
    if (/flex items-start gap-3/.test(t) && /flex-1 min-w-0/.test(t) && /shrink-0 text-right/.test(t)) ok("episode row: flexible title + pinned right status column");
    else bad("renderEpDrawer rows must pin the status column right (title flex-1, status shrink-0 text-right)");
    if (/COMING SOON/.test(t)) ok("Coming Soon label present in the status column");
    else bad("the status column must label unaired episodes COMING SOON");
    if (/\(PH\)/.test(t) && /phCountdown\(/.test(t) && /phAirLabel\(/.test(t)) ok("COMING SOON stacks the PH air date + countdown");
    else bad("COMING SOON must stack 'Sun, Oct 25 (PH) - in 3d 17h' (phAirLabel + phCountdown)");
    if (/left/.test(t) && /epWatchInfo/.test(t)) ok("in-progress episodes show the X left status from our saved progress");
    else bad("the status column must show X left from epWatchInfo (saved progress)");
  }
}

/* ---------- 82. dazzo credit bottom right ---------- */
{
  const foot = html.match(/<footer[\s\S]*?<\/footer>/);
  if (foot && /dazzo/.test(foot[0]) && /10-FOOT UI/.test(foot[0])) ok("footer carries the dazzo TV-legend credit (bottom right)");
  else bad("footer must credit dazzo bottom-right with the STREAMBOX 10-FOOT UI legend");
  if (foot && /flex-1/.test(foot[0])) ok("legend is right-aligned in the footer");
  else bad("the dazzo legend must push right (flex-1 spacer)");
}

/* ---------- 83. caption style ladder ---------- */
{
  const cs = html.match(/function capSizeStep\s*\([^)]*\)\s*\{[\s\S]*?\n\}/);
  if (cs && /Math\.min\(26,\s*Math\.max\(12,/.test(cs[0])) ok("caption size clamps to the 12-26sp ladder");
  else bad("capSizeStep must clamp size to 12-26sp");
  if (/const CAP_COLORS = \["white", "yellow", "cyan"\]/.test(html)) ok("caption colors are white/yellow/cyan");
  else bad("CAP_COLORS must be exactly white/yellow/cyan");
  if (/const CAP_BGS = \["none", "semi", "solid"\]/.test(html)) ok("caption bg is None/Semi/Solid");
  else bad("CAP_BGS must be exactly none/semi/solid");
  if (/streambox_cap_style/.test(html)) ok("caption style persists (streambox_cap_style)");
  else bad("caption style must persist via streambox_cap_style");
}

/* ---------- 84. live caption preview ---------- */
{
  if (/id="avCapPreview"/.test(html) && /id="subCapPreview"/.test(html)) ok("caption preview present on both surfaces");
  else bad("live caption preview missing (avCapPreview / subCapPreview)");
  const p = html.match(/function paintCapStyleUI\s*\(\)\s*\{[\s\S]*?\n\}/);
  if (p && /applyCapStyle\(/.test(p[0]) && /avCapPreview/.test(p[0])) ok("preview restyles through applyCapStyle");
  else bad("paintCapStyleUI must restyle the live previews via applyCapStyle");
  const pc = html.match(/function paintCaps\s*\([^)]*\)\s*\{[\s\S]*?\n\}/);
  if (pc && /applyCapStyle\(\s*pill\s*\)/.test(pc[0])) ok("the caption overlay paints the styled pill (12-26sp / colors / plate)");
  else bad("paintCaps must apply the caption style to the .cap-pill it renders");
}

/* ---------- 85. A/V sheet columns + provider values verbatim ---------- */
{
  const sheet = html.match(/<div id="avSheet"[\s\S]*?<\/div>\s*\n\s*<div id="vrSheet"/);
  const body = sheet ? sheet[0] : html.match(/<div id="avSheet"[\s\S]{0,2500}/)[0];
  ["SERVERS", "AUDIO", "SUBTITLES", "QUALITY", "STYLING"].forEach((h) => {
    if (body.includes(h)) ok("A/V sheet has the " + h + " column");
    else bad("A/V sheet missing the " + h + " column");
  });
  const av = html.match(/function paintBoltAV\s*\(\)\s*\{[\s\S]*?\n\}/);
  if (av && /o\.label/.test(av[0]) && /boltMobileOption\(o\.option, o\.value\)/.test(av[0])) ok("VidBolt rows show provider labels and echo o.value verbatim");
  else bad("paintBoltAV must render labels verbatim and send the provider's own value (audio label / subtitle H index)");
  const lbl = html.match(/const lbl = \(o\.label[^;]+;/);
  if (lbl) ok("audio/track rows prefer the provider LABEL");
  else bad("A/V rows must prefer the provider label for display");
}

/* ---------- 86. season-aware anime routing ---------- */
{
  const pin = html.match(/const ANIME_SEASON_MAP\s*=\s*\[[\s\S]*?\];/);
  if (pin && /hajime no ippo\|fighting spirit/i.test(pin[0])
      && /1:\s*\{\s*mal:\s*263/.test(pin[0]) && /2:\s*\{\s*mal:\s*5258/.test(pin[0]) && /3:\s*\{\s*mal:\s*19647/.test(pin[0]))
    ok("Hajime no Ippo season route pinned (S1=263 / S2=5258 / S3=19647)");
  else bad("ANIME_SEASON_MAP must pin Hajime no Ippo S1=263 / S2=5258 / S3=19647");
  const y = html.match(/function animeSeasonAirYear\s*\(\)\s*\{[\s\S]*?\n\}/);
  if (y && /air_date/.test(y[0])) ok("season air year comes from the season's own air_date");
  else bad("animeSeasonAirYear must read the season air_date (not just the show year)");
  if (/streambox-api\.dazoarmando\.workers\.dev\/api\/anime-map/.test(html)) ok("season entries resolve through the Worker /api/anime-map");
  else bad("anime mapping must go through the Worker /api/anime-map (year-aware)");
  const mf = html.match(/function animeMapFor\s*\([^)]*\)\s*\{[\s\S]*?\n\}/);
  if (mf && /year/.test(mf[0])) ok("animeMapFor passes the year to the mapper");
  else bad("animeMapFor must send the air year to /api/anime-map");
  if (/sb:ani3:.*:/.test(html)) ok("anime mapping cache is year-keyed (split franchises cannot poison later seasons)");
  else bad("the sb:ani3 cache key must include the year");
}

/* ---------- 87. numbering mode (absolute vs per-season) ---------- */
{
  const rr = html.match(/function animeRouteResolve\s*\(\)\s*\{[\s\S]*?\n\}/);
  if (!rr) bad("animeRouteResolve missing");
  else {
    const t = rr[0];
    if (/combined/.test(t) && /abs/.test(t)) ok("animeRouteResolve computes the numbering mode (abs vs per-season)");
    else bad("animeRouteResolve must decide absolute vs per-season numbering from entry identity");
    if (/window\._animeRoute\s*=/.test(t)) ok("the route (ids + mode) is published on window._animeRoute");
    else bad("animeRouteResolve must publish window._animeRoute for the event path");
  }
  const fa = html.match(/function animeFromAbs\s*\([^)]*\)\s*\{[\s\S]*?\n\}/);
  if (fa && /season_number/.test(fa[0]) && /episode_count/.test(fa[0])) ok("animeFromAbs converts entry numbering back to TMDB s/e");
  else bad("animeFromAbs missing -- combined-entry provider events must convert back from entry numbering");
  const ec = html.match(/case "episodechange":[\s\S]{0,800}adoptProviderEpisode\(/);
  if (ec && /animeFromAbs\(/.test(ec[0])) ok("anipm episodechange converts entry numbering then adopts");
  else bad("the anipm episodechange handler must convert via animeFromAbs before adoptProviderEpisode");
  const la = html.match(/function loadAnipmPlayer\s*\(\)\s*\{[\s\S]*?\n\}/);
  if (la && /route\.abs[\s\S]{0,120}animeAbsEp|route\.abs \?/.test(la[0])) ok("AniPM episode numbers follow the numbering mode");
  else bad("loadAnipmPlayer must pick absolute vs per-season episode numbers via route.abs");
}

/* ---------- 88. anime boot deferred ---------- */
{
  const la = html.match(/function loadAnipmPlayer\s*\(\)\s*\{[\s\S]*?\n\}/);
  const lv = html.match(/function loadVidboltAnime\s*\(\)\s*\{[\s\S]*?\n\}/);
  const inOrder = (fn, label) => {
    if (!fn) { bad(label + " missing"); return; }
    const t = fn[0];
    const routeAt = t.search(/animeRouteResolve\(/);
    const srcAt = t.search(/\.src\s*=/);
    if (routeAt >= 0 && srcAt > routeAt) ok(label + " defers boot until the route resolves");
    else bad(label + " must await animeRouteResolve BEFORE setting the embed src (deferred boot)");
  };
  inOrder(la, "loadAnipmPlayer");
  inOrder(lv, "loadVidboltAnime");
}

/* ---------- 89. AniList anime genres via the Worker ---------- */
{
  if (/api\/anime\/genres/.test(html) && /api\/anime\/browse/.test(html)) ok("Anime section calls the Worker /api/anime/genres + /api/anime/browse");
  else bad("the Anime section must use the Worker AniList genre endpoints");
  const gg = html.match(/async function getGenres\s*\([^)]*\)\s*\{[\s\S]*?\n\}/);
  if (gg && /ANIME_GENRE_API/.test(gg[0]) && /anilist/.test(gg[0])) ok("getGenres serves AniList genres for anime (fallback TMDB)");
  else bad("getGenres must prefer the Worker AniList genre list for anime");
  const bm = html.match(/async function browseMore\s*\([^)]*\)\s*\{[\s\S]*?\n\}/);
  if (bm && /ANIME_BROWSE_API/.test(bm[0]) && /typeof browse\.genre === "string"/.test(bm[0])) ok("AniList genre names browse the Worker feed");
  else bad("browseMore must route AniList genre names through /api/anime/browse");
  const sg = html.match(/async function setGenre\s*\([^)]*\)\s*\{[\s\S]*?\n\}/);
  if (sg && /typeof id === "string"/.test(sg[0])) ok("setGenre keeps AniList names (not coerced to numbers)");
  else bad("setGenre must keep AniList genre names as strings");
}

/* ---------- 90. Worker anime items -> cards ---------- */
{
  const fc = html.match(/function animeFeedCard\s*\([^)]*\)\s*\{[\s\S]*?\n\}/);
  if (!fc) bad("animeFeedCard missing -- Worker feed items need the card/detail adapter");
  else {
    const t = fc[0];
    if (/media_type: "tv"/.test(t) && /id: x\.id/.test(t)) ok("anime feed items route as tv with TMDB ids");
    else bad("animeFeedCard must map id + media_type \"tv\" (TMDB ids) for openDetail/openWatch");
    if (/vote_count/.test(t) && /vote_average/.test(t)) ok("anime feed items carry real-vote rating fields");
    else bad("animeFeedCard must map vote/vote_count for the real-votes rating chip");
  }
  const pt = html.match(/function posterTag\s*\([^)]*\)\s*\{[\s\S]*?\n\}/);
  if (pt && /https?:\/\//.test(pt[0])) ok("posterTag renders absolute (Kitsu) poster URLs as-is");
  else bad("posterTag must accept absolute poster URLs from the anime feed");
  const bm = html.match(/async function browseMore\s*\([^)]*\)\s*\{[\s\S]*?\n\}/);
  if (bm && /with_original_language=ja/.test(bm[0])) ok("All-default anime browse keeps the ja+16 discover");
  else bad("the Anime All default must keep the TMDB ja + genre-16 discover");
}

/* ---------- 91. Obsidian Glow palette ---------- */
{
  // since the static-CSS swap the palette lives in tailwind.config.js (the
  // generated tailwind.css carries the values); html keeps the raw tokens
  let tw = "";
  try { tw = read("tailwind.config.js"); } catch (e) {}
  const pal = html + tw;
  if (/tailwind\.config/.test(pal) && /"#00F0B5"/.test(pal) && /"#00D2FF"/.test(pal)) ok("tailwind palette maps to the Obsidian Glow tokens");
  else bad("tailwind.config must map teal/cyan to #00F0B5 / #00D2FF");
  if (/#0B111E/.test(pal) && /#F5A623/.test(pal)) ok("ink #0B111E + amber #F5A623 present");
  else bad("the ink (#0B111E) and amber (#F5A623) tokens must be in play");
  if (/"#8E9CAE"/.test(pal) && /"#C7D5E8"/.test(pal)) ok("dim/soft text tokens mapped (#8E9CAE / #C7D5E8)");
  else bad("gray text must wear the Dim #8E9CAE / Soft #C7D5E8 tokens");
  const stale = [...html.matchAll(/#14b8a6|#2dd4bf|#7dd3fc|#0b1426|#16294d/gi)];
  if (!stale.length) ok("no stale pre-glow palette hexes");
  else bad("stale pre-glow hex still present (x" + stale.length + ") -- the palette is Obsidian Glow only");
  if (/radial-gradient\([^)]*rgba\(0,240,181/.test(html)) ok("underlay glow washes use the accent rgba(0,240,181)");
  else bad("the body glow wash must use rgba(0,240,181,..) (native underlay glows)");
}

/* ---------- 92. Obsidian Glow type ---------- */
{
  if (/fonts\.googleapis\.com[^\n]*Space\+Grotesk/.test(html) && /Plus\+Jakarta\+Sans/.test(html)) ok("Space Grotesk + Plus Jakarta Sans loaded");
  else bad("the Google Fonts stylesheet must load Space Grotesk and Plus Jakarta Sans");
  if (/font-family:\s*"Plus Jakarta Sans"/.test(html)) ok("body type is Plus Jakarta Sans");
  else bad("body must wear Plus Jakarta Sans");
  if (/font-family:\s*"Space Grotesk"/.test(html)) ok("display type is Space Grotesk");
  else bad("titles/labels must wear Space Grotesk (display)");
}

/* ---------- 93. feed caches ---------- */
{
  const t = html.match(/function tmdb\s*\([^)]*\)\s*\{[\s\S]*?\n\}/);
  if (t && /sessionStorage/.test(t[0]) && /_mem\.get/.test(t[0])) ok("tmdb() keeps the dual-layer cache (memory + sessionStorage)");
  else bad("tmdb() must keep the memory + sessionStorage cache layers");
  if (t && /discover\/[\s\S]{0,60}30 \* 60 \* 1000/.test(t[0])) ok("discover feeds cache 30 min (native BrowseCache TTL)");
  else bad("discover feeds must use the 30-min TTL (tab hops re-read the same pages)");
  const f = html.match(/function feedFetchJson\s*\([^)]*\)\s*\{[\s\S]*?\n\}/);
  if (f && /FEED_TTL_MS/.test(f[0]) && /_feedMem/.test(f[0])) ok("Worker anime feed caches with the 30-min TTL + cap");
  else bad("feedFetchJson missing -- the AniList genre feed must cache (30-min TTL, capped)");
  const bm = html.match(/async function browseMore\s*\([^)]*\)\s*\{[\s\S]*?\n\}/);
  if (bm && /feedFetchJson\(/.test(bm[0])) ok("anime genre pages ride the feed cache");
  else bad("browseMore must fetch Worker pages through feedFetchJson");
}

/* ---------- 94. preconnects ---------- */
{
  const hosts = ["image.tmdb.org", "cinesrc.st", "ani.pm",
    "embed.vidrift.net", "vidzen.fun", "vidbolt.pro", "streambox-api.dazoarmando.workers.dev",
    "fonts.googleapis.com", "fonts.gstatic.com"];
  const miss = hosts.filter(hh => !html.includes(hh) || !(new RegExp("(preconnect|dns-prefetch)[^>]*" + hh.replace(/\./g, "\\."), "i").test(html) || new RegExp(hh.replace(/\./g, "\\.") + "[^>]*(preconnect|dns-prefetch)", "i").test(html)));
  // static head links may list the href before the rel: accept either order,
  // fall back to a combined window check
  const miss2 = miss.filter(hh => {
    const idx = html.indexOf(hh);
    return !(idx >= 0 && /preconnect|dns-prefetch/i.test(html.slice(Math.max(0, idx - 120), idx + 120)));
  });
  if (!miss2.length) ok("preconnect/dns-prefetch covers all " + hosts.length + " hosts (players + Worker + TMDB + fonts)");
  else bad("missing preconnect for: " + miss2.join(", "));
  if (/https:\/\/streambox-api\.dazoarmando\.workers\.dev/.test(html)) ok("Worker host is in play");
  else bad("the Worker host must appear (preconnect + endpoints)");
}

/* ---------- 95. site connected to our Cloudflare (TMDB via Worker, no keys) ---------- */
{
  const tb = html.match(/const TMDB_BASE\s*=\s*"([^"]+)"/);
  if (tb && /streambox-api\.dazoarmando\.workers\.dev\/api\/tmdb\/3/.test(tb[1])) ok("TMDB_BASE points at the Worker /api/tmdb/3 proxy");
  else bad("TMDB_BASE must point at https://streambox-api.dazoarmando.workers.dev/api/tmdb/3");
  if (/api_key=/.test(html)) bad("an api_key= parameter survives in the client -- the Worker holds keys");
  else ok("no api_key= anywhere in the client");
  if (/TMDB_API_KEY|WYZ_BUILTIN|BS_KEY|_sbk|_wzk|_bsk/.test(html)) bad("a key or key-shard blob survives in the client");
  else ok("no API keys or key shards in page source");
  if (/api\.themoviedb\.org/.test(html)) bad("a direct api.themoviedb.org call/preconnect survives -- TMDB goes through the Worker");
  else ok("no direct TMDB hosts in the client");
}

/* ---------- 96. subtitle listings ride the Worker ---------- */
{
  const wa = html.match(/async function wyzSearchApi\s*\([^)]*\)\s*\{[\s\S]*?\n\}/);
  if (wa && /WYZ_WORKER/.test(wa[0]) && /wyzSearchApi/.test(wa[0])) ok("Wyzie search rides the Worker (/api/wyz/search) with an own-key escape hatch");
  else bad("wyzSearchApi must default to the Worker and only go direct for a user-supplied key");
  const sites = [...html.matchAll(/wyzSearchApi\(/g)].length - 1;
  if (sites >= 2) ok("both Wyzie search paths (manual + auto) ride wyzSearchApi (" + sites + " sites)");
  else bad("wyzSearch and wyzAutoSubs must both call wyzSearchApi");
  const bf = html.match(/async function bsFindSubs\s*\([^)]*\)\s*\{[\s\S]*?\n\}/);
  if (bf && /BS_WORKER/.test(bf[0]) && /api\/bs-subs/.test(html)) ok("BetaSeries listings ride the Worker (/api/bs-subs)");
  else bad("bsFindSubs must call the Worker /api/bs-subs (chain + key server-side)");
  if (/api\.betaseries\.com/.test(html)) bad("a direct api.betaseries.com call survives");
  else ok("no direct BetaSeries API calls in the client");
  const proxyUses = [...html.matchAll(/BS_PROXY\s*\+/g)];
  if (proxyUses.length && /BS_PROXY = "https:\/\/api\.allorigins\.win\/raw\?url="; \/\/ FILE downloads only/.test(html))
    ok("the allorigins relay is scoped to FILE downloads only (" + proxyUses.length + " download sites)");
  else bad("BS_PROXY must be the file-download relay only (comment-scoped), never a listing path");
}

/* ---------- 97. VidRift is never an auto-fallback ---------- */
{
  if (/stuckFallback\(\s*"vidrift"\s*\)/.test(html)) bad('stuckFallback("vidrift") survives -- VidRift has no play/pause command');
  else ok("no stuckFallback targets vidrift");
  if (/setMirror\(\s*"vidrift"\s*,\s*true\s*\)/.test(html)) bad('an auto setMirror("vidrift", true) survives -- never auto-switch to VidRift');
  else ok("no auto setMirror(\"vidrift\") hop survives");
  const sf = html.match(/function stuckFallback\s*\([^)]*\)\s*\{[\s\S]*?\n\}/);
  if (sf && /g !== "vidrift"/.test(sf[0])) ok("stuckFallback rejects vidrift as last-known-good too");
  else bad("stuckFallback must skip vidrift even when it was the last-good mirror");
  if (/moved you to VidBolt/.test(html) && /moved you to YapGrid/.test(html)) ok("fallback messages name VidBolt/YapGrid");
  else bad("the match-failure hops must land on VidBolt then YapGrid (TMDB-direct), never VidRift");
}

/* ---------- 98. Tagalog asked at boot (K-dramas) ---------- */
{
  const ba = html.match(/function koBootAsk\s*\(\)\s*\{[\s\S]*?\n\}/);
  if (ba && /boltMobileOption\(\s*"audio"\s*,\s*"Tagalog"\s*\)/.test(ba[0]) && /_koAuto === false/.test(ba[0]))
    ok("koBootAsk sends the documented audio option (Tagalog) at VidBolt ready");
  else bad("koBootAsk must ask for the Tagalog dub at boot via boltMobileOption(audio, Tagalog)");
  const rd = html.match(/if \(d\.type === "ready"\)\s*\{[\s\S]{0,400}/);
  if (rd && /koBootAsk\(\)/.test(rd[0])) ok("the boot ask runs on the VidBolt ready event");
  else bad("the VidBolt ready handler must call koBootAsk");
  const ap = html.match(/function koAutoPick\s*\(\)\s*\{[\s\S]*?\n\}/);
  if (ap && /tagalog\|filipino/i.test(ap[0]) && /korean/i.test(ap[0])) ok("Korean remains the house fallback when no Tagalog exists");
  else bad("koAutoPick must keep the Tagalog-first / Korean-fallback ladder");
}

/* ---------- 99. server sweep + honest no-dub panel ---------- */
{
  const sw = html.match(/function koTagalogSweep\s*\(\)\s*\{[\s\S]*?\n\}/);
  if (!sw) bad("koTagalogSweep missing -- VidBolt catalogs rotate, sweep their servers for the dub");
  else {
    const t = sw[0];
    if (/option === "server"/.test(t) && /boltMobileOption\(next\.option, next\.value\)/.test(t)) ok("the sweep hops provider server options (values echoed verbatim)");
    else bad("koTagalogSweep must hop the provider's own server options via boltMobileOption");
    if (/_koAuto === false/.test(t)) ok("the sweep aborts on any manual pick");
    else bad("koTagalogSweep must abort when _koAuto stands down");
    if (/window\._koSweepKey/.test(t) && /tried/.test(t)) ok("the sweep is one pass per episode (tried list + latch)");
    else bad("koTagalogSweep must be one bounded pass per episode (tried list, _koSweepKey latch)");
    if (/window\._koAutoDone = ""/.test(t)) ok("each server hop re-runs the track pick");
    else bad("a server hop must clear _koAutoDone so koAutoPick re-runs on the new server");
  }
  const nn = html.match(/function koNoTagalogNote\s*\([^)]*\)\s*\{[\s\S]*?\n\}/);
  if (nn && /No Tagalog dub available/.test(nn[0]) && /Filipino/.test(nn[0])) ok("the panel states No Tagalog dub available with the Filipino subtitle pointer");
  else bad("koNoTagalogNote must render the honest no-dub message + Filipino subtitle pointer");
  const pav = html.match(/function paintBoltAV\s*\(\)\s*\{[\s\S]*?\n\}/);
  if (pav && /_koAudioNote/.test(pav[0])) ok("the A/V AUDIO column shows the no-dub note");
  else bad("paintBoltAV must surface window._koAudioNote in the AUDIO column");
}

/* ---------- 100. the 7-tab house rail ---------- */
{
  const tabs = ["navHome", "navMovies", "navTv", "navAnime", "navKdrama", "navList", "navBrowse"];
  const miss = tabs.filter((t) => !html.includes('id="' + t + '"'));
  if (!miss.length) ok("all 7 desktop tabs present (Home/Movies/TV/Anime/KDrama/My List/Browse)");
  else bad("missing desktop tabs: " + miss.join(", "));
  const mtabs = ["mnavHome", "mnavMovies", "mnavTv", "mnavAnime", "mnavKdrama", "mnavList", "mnavBrowse"];
  const mmiss = mtabs.filter((t) => !html.includes('id="' + t + '"'));
  if (!mmiss.length) ok("all 7 phone tabs present");
  else bad("missing phone tabs: " + mmiss.join(", "));
  const pn = html.match(/function paintNav\s*\([^)]*\)\s*\{[\s\S]*?\n\}/);
  if (pn && /navKdrama/.test(pn[0]) && /navBrowse/.test(pn[0])) ok("paintNav marks all 7 tabs");
  else bad("paintNav must know the KDrama + Browse tabs");
}

/* ---------- 101. KDrama tab (original_language=ko, never anime) ---------- */
{
  const bm = html.match(/async function browseMore\s*\([^)]*\)\s*\{[\s\S]*?\n\}/);
  if (bm && /with_original_language=ko/.test(bm[0])) ok("the KDrama tab browses original_language=ko TV");
  else bad("browseMore must serve the ko discover (with_original_language=ko)");
  if (bm && /_label: browse\.type === "ko" \? "K-DRAMA"/.test(bm[0])) ok("KDrama cards label K-DRAMA");
  else bad("ko browse cards must carry the K-DRAMA label");
  const gg = html.match(/async function getGenres\s*\([^)]*\)\s*\{[\s\S]*?\n\}/);
  if (gg && /type === "ko"/.test(gg[0])) ok("getGenres maps ko to the TV genre list");
  else bad("getGenres must resolve genres for the ko tab");
  const sc = html.match(/function saveContinue\s*\(\)\s*\{[\s\S]*?\n\}/);
  if (sc && /ko: !!watchState\.ko/.test(sc[0])) ok("Continue entries carry the ko flag");
  else bad("saveContinue must store the ko flag for tab scoping");
}

/* ---------- 102. tab-scoped Continue Watching + Browse kind pick ---------- */
{
  const cs = html.match(/function continueScopeItems\s*\([^)]*\)\s*\{[\s\S]*?\n\}/);
  if (!cs) bad("continueScopeItems missing -- Continue Watching must be tab-scoped");
  else {
    const t = cs[0];
    if (/scope === "movie"/.test(t) && /scope === "tv"/.test(t) && /scope === "anime"/.test(t) && /scope === "ko"/.test(t))
      ok("continueScopeItems scopes movie/tv/anime/ko (home = everything)");
    else bad("continueScopeItems must scope movie, non-ko tv, anime and ko");
    if (/!x\.anime && !x\.ko/.test(t)) ok("the TV scope excludes anime and K-dramas");
    else bad("the TV Continue scope must be non-ko non-anime TV");
  }
  const rc = html.match(/function renderContinue\s*\(\)\s*\{[\s\S]*?\n\}/);
  const pc = html.match(/function paintContinueRow\s*\([^)]*\)\s*\{[\s\S]*?\n\}/);
  if (rc && /gridContinue/.test(rc[0]) && /paintContinueRow\(/.test(rc[0]) && pc && /continueScopeItems\(/.test(pc[0]))
    ok("the grid surface shows the scoped Continue row");
  else bad("renderContinue must paint the scoped row into the grid surface too (paintContinueRow + continueScopeItems)");
  if (html.includes('id="kindRow"') && /function buildKindRow/.test(html) && /openBrowseTab/.test(html))
    ok("the Browse tab leads with the kind pick (kindRow)");
  else bad("the Browse tab needs the kind pick first (kindRow + openBrowseTab + setKind)");
}

/* ---------- 103. home hero design pack ---------- */
{
  const sh = html.match(/function setHero\s*\([^)]*\)\s*\{[\s\S]*?\n\}/);
  if (!sh) bad("setHero missing");
  else {
    const t = sh[0];
    if (/Trending/.test(t) && /animate-pulse/.test(t) && /rounded-full/.test(t)) ok("hero badge pill with the pulse dot");
    else bad("the hero needs the trending badge pill (pulse dot + #N Trending label)");
    if (/heroListToggle/.test(t) && /glass-pill/.test(t) && /Watch/.test(t) && /Details/.test(t)) ok("hero CTA trio: Watch + glass Details + My List bookmark");
    else bad("the hero CTA trio must be Watch + Details + heroListToggle bookmark");
    if (/genreNames\(/.test(t) && /\\u\{2605\}/.test(t)) ok("hero meta chips: star pill + year + type + genres");
    else bad("the hero meta chips need the star pill and genre names");
  }
  const hl = html.match(/function heroListToggle\s*\(\)\s*\{[\s\S]*?\n\}/);
  if (hl && /saveList\(/.test(hl[0]) && /inList\(/.test(hl[0])) ok("heroListToggle saves/removes My List entries");
  else bad("heroListToggle must toggle the My List store");
}

/* ---------- 104. Top 10 + modal design pack ---------- */
{
  const t10 = html.match(/function makeTop10\s*\([^)]*\)\s*\{[\s\S]*?\n\}/);
  if (t10 && /rank-number/.test(t10[0]) && /Top 10/.test(t10[0])) ok("Top 10 row renders the giant rank numerals");
  else bad("makeTop10 must render rank-number numerals behind the posters");
  if (/\.rank-number\s*\{/.test(html) && /-webkit-text-stroke/.test(html)) ok("rank numerals use the outline treatment");
  else bad(".rank-number CSS (giant outline digits) missing");
  const init = html.match(/async function init\s*\(\)\s*\{[\s\S]*?\n  try \{[\s\S]*?\n  \}/);
  if (html.includes("makeTop10(trend.results)") && html.includes("Trending Now across StreamBox"))
    ok("home rows: Trending Now across StreamBox + Top 10 wired into init");
  else bad("init must append makeRow(Trending Now across StreamBox) + makeTop10");
  const modal = html.match(/<div id="modal"[\s\S]{0,2600}/);
  if (modal && /class="m-shell"/.test(html) && /Watch Now/.test(modal[0]) && /m-hero/.test(modal[0])) ok("details modal wears the premium treatment (m-shell hero card + teal Watch Now)");
  else bad("the details modal must use the premium m-shell hero treatment with Watch Now");
}

/* ---------- 105. no cross-view Continue leaks + stable Explore titles ---------- */
{
  const rc = html.match(/function renderContinue\s*\(\)\s*\{[\s\S]*?\n\}/);
  if (rc && /rows"\)\.classList\.contains\("hidden"\)/.test(rc[0]) && /gridView"\)\.classList\.contains\("hidden"\)/.test(rc[0]))
    ok("renderContinue gates each surface on its own active view");
  else bad("renderContinue must gate the home row on #rows and the scoped row on #gridView (the home-card leak)");
  const pc = html.match(/function paintContinueRow\s*\([^)]*\)\s*\{[\s\S]*?\n\}/);
  if (pc && /!active/.test(pc[0]) && /classList\.add\("hidden"\)/.test(pc[0])) ok("paintContinueRow hides inactive surfaces");
  else bad("paintContinueRow must hide the row when its surface is not active");
  const bt = html.match(/function browseTitle\s*\([^)]*\)\s*\{[\s\S]*?\n\}/);
  if (bt && /Explore Movies/.test(bt[0]) && /Explore K-Dramas/.test(bt[0])) ok("browseTitle owns the Explore header names");
  else bad("browseTitle missing -- Explore titles must come from one helper");
  const psc = html.match(/function paintStudioChips\s*\(\)\s*\{[\s\S]*?\n\}/);
  if (psc && /browseTitle\(browse\.type\)/.test(psc[0]) && !/textContent = st \? `\$\{base\}/.test(psc[0]))
    ok("studio picks append as a suffix -- the Explore header never regresses");
  else bad("paintStudioChips must build the title from browseTitle (never a bare Movies/TV Shows)");
}

/* ---------- 106. no floating scroll-top + dazzo legend clearance ---------- */
{
  if (/aria-label="Scroll to top"/.test(html) || /window\.scrollTo\(\{top:0/.test(html))
    bad("a floating scroll-to-top button survives -- it stacked over the remote-cursor control and covered the dazzo legend");
  else ok("no floating scroll-to-top button");
  const foot = html.match(/<footer[\s\S]*?<\/footer>/);
  if (foot && /padding-right:\s*\d\dpx/.test(foot[0]) && /dazzo/.test(foot[0])) ok("footer keeps inline right-edge clearance for the dazzo legend");
  else bad("the footer must carry inline padding-right clearance (class padding loses to md:px-*) so fixed controls never cover dazzo");
  if (/#cursorBtn \{ display: none !important; \}/.test(html) && /body\.tv-mode #cursorBtn[\s\S]{0,120}inline-flex/.test(html))
    ok("remote-cursor button shows on TV only (a mouse is the pointer elsewhere)");
  else bad("cursorBtn must hide outside TV -- on desktop it sat over the dazzo legend");
  if (/body\.watch-on #cursorBtn/.test(html)) ok("the watch-on cursor hide survives");
  else bad("the body.watch-on #cursorBtn hide must stay (no cursor button over playback)");
}

/* ---------- 107. player page design pack ---------- */
{
  if (html.includes('id="watchCrumb"') && html.includes('id="serverPillName"') && /Switch Server/.test(html))
    ok("player breadcrumb + server pill + Switch Server present");
  else bad("the player page needs the breadcrumb bar (watchCrumb + serverPillName + Switch Server)");
  ["wKind", "wYear", "wRating", "wAudio", "wQual", "wEngine", "wCastLabel"].forEach((id) => {
    if (!html.includes('id="' + id + '"')) bad("sidebar element missing: #" + id);
  });
  if (/id="wKind"/.test(html) && /wAudio/.test(html) && /Source Engine/.test(html)) ok("details sidebar carries the chips + tech-specs box");
  else bad("the watch sidebar needs kind/year/votes chips and the tech-specs box");
  const wl = html.match(/function watchListToggle\s*\(\)\s*\{[\s\S]*?\n\}/);
  const sh = html.match(/function shareTitle\s*\(\)\s*\{[\s\S]*?\n\}/);
  if (wl && sh && /watchListToggle\(\)/.test(html) && /shareTitle\(\)/.test(html)) ok("sidebar actions: My List toggle + Share");
  else bad("watchListToggle / shareTitle must exist and be wired");
  const qp = html.match(/function paintQPills\s*\(\)\s*\{[\s\S]*?\n\}/);
  const qpk = html.match(/function qualityPick\s*\([^)]*\)\s*\{[\s\S]*?\n\}/);
  if (qp && qpk && /QLEVELS/.test(qp[0])) ok("engine panel quality pills ride QLEVELS (no invented 4K)");
  else bad("paintQPills/qualityPick missing -- the engine panel needs the QLEVELS pills");
  const le = html.match(/async function loadEpisodes\s*\([^)]*\)\s*\{[\s\S]*?\n\}/);
  if (le && /PLAYING/.test(le[0]) && /Up Next/.test(le[0]) && /COMING SOON/.test(le[0]) && /Seen/.test(le[0]))
    ok("episode chips show the honest status words");
  else bad("loadEpisodes chips must show PLAYING / Up Next / Seen / COMING SOON");
  if (le && !/4[Kk]|HD\b/.test(le[0].replace(/watchState/g, ""))) ok("episode chips carry no invented quality labels");
  else bad("episode chips must not invent HD/4K labels");
}

/* ---------- 108. details modal design pack ---------- */
{
  if (html.includes('id="mSeasonChips"') && html.includes('id="mEpCards"')) ok("modal season chips + episode cards row present");
  else bad("the details modal needs mSeasonChips + mEpCards");
  const us = html.match(/function updateModalSeasonLabel\s*\(\)\s*\{[\s\S]*?\n\}/);
  if (us && /modalSeasonPick/.test(us[0]) && /Season /.test(us[0])) ok("season chips are built per season (year-tagged)");
  else bad("updateModalSeasonLabel must build the season chips");
  const ue = html.match(/function updateModalEpLabel\s*\(\)\s*\{[\s\S]*?\n\}/);
  if (ue && /Resume/.test(ue[0]) && /mEpCards/.test(ue[0]) && /Coming Soon/i.test(ue[0]))
    ok("episode cards carry Resume badges + Coming Soon status (paginated grid)");
  else bad("updateModalEpLabel must build the episode cards (Resume + status)");
  const mm = html.match(/getElementById\("mBadges"\)\.innerHTML = [\s\S]{0,1200}/);
  if (mm && /m-badge/.test(mm[0]) && /genres/.test(mm[0])) ok("modal hero wears the badge row (rating + year + format + status + genres)");
  else bad("mBadges must render the design badge row");
}

/* ---------- 109. engine panel de-duplicated ---------- */
{
  if (/applyPlayerOpts\(\)/.test(html.replace(/function applyPlayerOpts[^}]*\}/, "")))
    bad("an Apply button survives -- switches apply instantly and Apply was a disguised Reload");
  else ok("no Apply button in the engine panel");
  const stepper = html.match(/onclick="qualityStep\(-1\)"/);
  if (stepper) bad("the old quality stepper survives beside the QLEVELS pills -- pick one (the pills)");
  else ok("no duplicate quality stepper (QLEVELS pills own it)");
  const cards = [...html.matchAll(/id="opt(Shield|TvSafe|Autonext|Autoskip|Autoswitch)"/g)];
  if (cards.length === 5) ok("the 5 switches live in one card each");
  else bad("switches must render as individual cards (found " + cards.length + " of 5)");
  const j = html.match(/id="optJudder"/g);
  if (j && j.length === 1 && /Motion Judder/.test(html) && /id="judderLabel"/.test(html))
    ok("ONE Motion Judder control with its readout (no split labels)");
  else bad("Motion Judder must be a single control with a readout label");
  if (/id="optAutoplay" checked class="hidden"/.test(html) && /id="optColor"[^>]*class="hidden"/.test(html) && /id="optMotion" checked class="hidden"/.test(html))
    ok("engine-only inputs kept hidden (JS still reads them)");
  else bad("optAutoplay/optColor/optMotion must stay as hidden inputs -- engine code reads them");
  if (/id="engineChip"/.test(html)) ok("the engine chip carries the real WebView version");
  else bad("engineChip missing (Chrome nnn Modern)");
}

/* ---------- 110. My List correctness ---------- */
{
  const pw = html.match(/function paintWatchListBtn\s*\(\)\s*\{[\s\S]*?\n\}/);
  if (pw && /inList\(/.test(pw[0]) && /setListBtn\(/.test(pw[0])) ok("paintWatchListBtn reflects the saved state (In My List vs My List)");
  else bad("paintWatchListBtn missing -- the player-page button must show In My List vs + My List");
  const wt = html.match(/function watchListToggle\s*\(\)\s*\{[\s\S]*?\n\}/);
  if (wt && /paintWatchListBtn\(\)/.test(wt[0])) ok("watchListToggle repaints the button after toggling");
  else bad("watchListToggle must repaint the My List button");
  const ow = html.match(/async function openWatch\s*\([^)]*\)\s*\{[\s\S]*?\n\}/);
  if (ow && /paintWatchListBtn\(\)/.test(ow[0])) ok("openWatch paints the My List button state");
  else bad("openWatch must paint the My List button state on load");
  const rl = html.match(/function renderList\s*\(\)\s*\{[\s\S]*?\n\}/);
  if (rl && /id: x\.id/.test(rl[0]) && /vote_count: x\.votes/.test(rl[0]) && /first_air_date/.test(rl[0]))
    ok("list cards carry id + votes + year (real details, not the Untitled shell)");
  else bad("renderList must pass id/votes/year into cardEl -- without id openDetail opened an empty modal");
  const clicks = [...html.matchAll(/cardEl\(\{[^}]*\},/g)].map((m) => m[0]);
  const noId = clicks.filter((c) => !/id:/.test(c) && !/\.\.\.x/.test(c));
  if (!noId.length) ok("every synthetic cardEl object carries an id");
  else bad("cardEl called with a synthetic object missing id: " + noId[0].slice(0, 80));
}

/* ---------- 111. rolling release publish never deletes first ---------- */
{
  const wfy = read(".github/workflows/android-apk.yml");
  if (/gh release delete/.test(wfy)) bad("the workflow deletes the rolling release before recreating it -- the delete-create flake lost the release once");
  else ok("no gh release delete in the publish step");
  if (/gh release view latest[\s\S]{0,200}gh release edit latest/.test(wfy) && /--clobber/.test(wfy))
    ok("publish is create-or-update (view -> edit + upload --clobber)");
  else bad("the publish step must create-or-update: gh release view + edit + upload --clobber (or create when missing)");
  if (/gh release create latest/.test(wfy) && /gh release upload latest/.test(wfy)) ok("both paths publish both APKs");
  else bad("the publish step must cover create (missing) and upload (existing) paths");
}

/* ---------- 112. quality has no hidden floor ---------- */
{
  const qd = html.match(/function qDropAuto\s*\(\)\s*\{[\s\S]*?\n\}/);
  if (qd && !/localStorage\.setItem\(\s*"streambox_quality"/.test(qd[0])) ok("the stall auto-drop is session-only (never persisted)");
  else bad("qDropAuto must never persist the drop -- viewers got stuck below HD forever");
  const qdef = html.match(/const QLEVELS[\s\S]{0,900}/);
  if (qdef && !/localStorage\.setItem\(\s*"streambox_quality"/.test(qdef[0])) ok("quality defaults never persist a floor");
  else bad("the quality default block must not persist 720/480 floors");
  if (qdef && !/"720"\); \}\s*\}?\s*else if \(\(typeof IS_TV_DEVICE/.test(qdef[0]) && !/findIndex\(x => x\.v === "480"\)/.test(qdef[0]))
    ok("no TV 720p / calm 480p default pins (Auto serves best)");
  else bad("the old TV 720p / calm 480p default pins must stay gone -- they made 1080p sources look soft");
  const manual = [...html.matchAll(/localStorage\.setItem\(\s*"streambox_quality"/g)].length;
  if (manual <= 3) ok("streambox_quality is written only by manual picks (" + manual + " sites)");
  else bad("streambox_quality written from " + manual + " sites -- only manual quality picks may persist");
}

/* ---------- 113. Ad Shield everywhere (website sandbox + APK filter) ---------- */
{
  const ns = html.match(/const NO_SANDBOX = new Set\(\[([^\]]*)\]\)/);
  if (ns && /"vidrift"/.test(ns[1]) && /"anipm"/.test(ns[1]) && /"vidbolt"/.test(ns[1])
      && !/"cinesrc"/.test(ns[1]) && !/"vidzen"/.test(ns[1]) && !/"vsembed"/.test(ns[1]))
    ok("NO_SANDBOX is the MEASURED break set (VidBolt's gate trips on ANY sandbox attribute) while tolerant mirrors keep the pop-up block");
  else bad("NO_SANDBOX must hold exactly the sandbox-BREAKING pages (vidbolt: measured SecurityError under any sandbox attr, even allow-same-origin) while sandbox-tolerant mirrors (CineSrc/VidZen/vsembed) stay sandboxed for pop-up blocking");
  if (/function boltSandboxProbe/.test(html))
    bad("boltSandboxProbe must stay gone -- measured: any sandbox attribute refuses VidBolt playback, so a probe can only burn a load");
  else ok("VidBolt loads raw first try -- no probe round-trip against a gate that cannot pass");
  if (/allow-popups/.test(html)) bad("a sandbox string still grants allow-popups -- playback never needs popups and that token is the ad-tab class (VidZen's 10s popup engine)");
  else ok("no sandbox string grants allow-popups -- ad tabs are impossible inside every sandboxed frame, even with the shield toggle off");
  const pg = /window\.open = function/.test(html) && /addEventListener\("auxclick"/.test(html) && /addEventListener\("submit"/.test(html);
  if (pg) ok("top-level popup guards: window.open allowlist + click/auxclick/submit capture");
  else bad("the page must guard window.open and capture click/auxclick/submit target=_blank popup paths");
  if (/Ad Shield unavailable/.test(html)) bad("the Ad Shield unavailable path survives -- the shield covers every player");
  else ok("no Ad Shield unavailable dead-end");
  const am = html.match(/function applyMirrorSandbox\s*\(\)\s*\{[\s\S]*?\n\}/);
  if (am && /sh\.disabled = false/.test(am[0]) && !/disabled = true/.test(am[0]) && /setAttribute\("sandbox"/.test(am[0]))
    ok("sandboxed mirrors get the pop-up block with the shield toggle live");
  else bad("applyMirrorSandbox must apply sandbox on tolerant mirrors and never disable the toggle");
  const ts = html.match(/function toggleShield\s*\(\)\s*\{[\s\S]*?\n\}/);
  if (ts && /setAttribute\("sandbox"/.test(ts[0])) ok("toggleShield drives the sandbox pop-up block");
  else bad("toggleShield must drive the sandbox pop-up block (the website-side ad shield)");
  let ma = "";
  try { ma = read("android/app/src/main/java/com/streambox/app/MainActivity.java"); } catch (e) {}
  const blockFirst = ma && /ad hosts die FIRST[\s\S]{0,300}isAdHost/.test(ma) && /media second/.test(ma);
  if (ma && blockFirst) ok("the APK filter blocks ad hosts BEFORE media (pre-roll dies, streams ride)");
  else bad("MainActivity must block ad hosts first and only then honor media extensions");
  const mw = ma && /setSupportMultipleWindows\(false\)/.test(ma) && /setJavaScriptCanOpenWindowsAutomatically\(false\)/.test(ma);
  if (mw) ok("the wrapper WebView can never open pop-up windows (multi-window + auto-open off)");
  else bad("the wrapper WebView must disable multiple windows and automatic window.open -- ad tabs must be dead in the app");
}

/* ---------- 114. K-Dramas boot on VidBolt ---------- */
{
  const ow = html.match(/async function openWatch\s*\([^)]*\)\s*\{[\s\S]*?\n\}/);
  if (ow && /watchState\.ko \? "vidbolt" : "cinesrc"/.test(ow[0])) ok("K-Dramas open on VidBolt (CineSrc is their fallback)");
  else bad("openWatch must route K-Dramas to vidbolt with cinesrc as fallback");
  const fbSites = [...html.matchAll(/stuckFallback\(/g)].map((m) => html.slice(m.index, m.index + 180));
  const wrong = fbSites.filter((f) => /anime \? "anipm"/.test(f) && !/isKDrama\(\) \? "cinesrc"/.test(f));
  if (!wrong.length) ok("every K-drama-capable fallback lands on CineSrc (" + fbSites.length + " sites)");
  else bad("fallback must name cinesrc for K-dramas: " + wrong[0].slice(0, 90));
}

/* ---------- 115. Crisp Video always on (no toggle) ---------- */
{
  if (/id="optCrisp"|function crispToggle|function applyCrisp/.test(html))
    bad("a Crisp Video toggle survives -- it is always on, no toggle");
  else ok("Crisp sharpening has no toggle (always on)");
  if (/#playerBox #player \{[^}]*filter:\s*contrast\(/.test(html)) ok("the sharpening filter paints on the player frame for every server");
  else bad("#playerBox #player must carry the always-on sharpening filter");
  const crispCss = html.match(/#playerBox #player \{[^}]*\}/);
  if (crispCss && !/4[Kk]/.test(crispCss[0])) ok("crisp styling makes no 4K claims");
  else bad("the crisp filter must not claim 4K -- it is perceptual sharpening only");
}

/* ---------- 116. dormant HLS shell (own video only) ---------- */
{
  if (html.includes('id="hlsVideo"') && html.includes('id="hlsShell"') && html.includes('id="hlsCanvas"'))
    ok("the HLS shell carries its own video + upscale canvas");
  else bad("the HLS shell slot needs hlsShell/hlsVideo/hlsCanvas");
  const lp = html.match(/function loadPlayer\s*\(\)\s*\{[\s\S]*?\n\}/);
  if (lp && /mirror === "hls"/.test(lp[0]) && /loadHlsPlayer\(\)/.test(lp[0]))
    ok("loadPlayer dispatches the hls mirror to the shell");
  else bad("loadPlayer must dispatch mirror === \"hls\" to loadHlsPlayer");
  const lh = html.match(/function loadHlsPlayer\s*\(\)\s*\{[\s\S]*?\n\}/);
  if (lh && /window\._hlsSource/.test(lh[0]) && /dormant/.test(lh[0])) ok("the shell stays dormant until _hlsSource is wired");
  else bad("loadHlsPlayer must gate on window._hlsSource and say so while dormant");
  const au = html.match(/async function attachHlsUpscaler\s*\(\)\s*\{[\s\S]*?\n\}/);
  if (au && /hlsVideo/.test(au[0]) && !/contentWindow|getElementById\("player"\)/.test(au[0]))
    ok("the upscaler attaches ONLY to our own video element (never an iframe)");
  else bad("attachHlsUpscaler must target #hlsVideo only -- embed iframes can never be upscaled");
  const tv = html.match(/const TV_REMOTE_OK = new Set\(\[([^\]]*)\]\)/);
  if (tv && /"hls"/.test(tv[1])) ok("the shell is TV-remote drivable (first-party player)");
  else bad("TV_REMOTE_OK must include the hls shell (it is our own bar-driven player)");
}

/* ---------- 117. WebSR wiring (lazy, graceful, honest) ---------- */
{
  const au = html.match(/async function attachHlsUpscaler\s*\(\)\s*\{[\s\S]*?\n\}/);
  if (!au) bad("attachHlsUpscaler missing");
  else {
    const t = au[0];
    if (/import\("https:\/\/esm\.sh\/@websr\/websr/.test(t) && /fetch\("https:\/\/katana\.video\/files\/cnn-2x/.test(t))
      ok("WebSR + Anime4K weights load lazily (only when the shell plays)");
    else bad("attachHlsUpscaler must lazy-load WebSR and its weights on first use");
    if (/navigator\.gpu/.test(t)) ok("the WebGPU gate runs before init");
    else bad("attachHlsUpscaler must gate on navigator.gpu");
    if (/catch/.test(t) && /catch\(\(\) =>/.test(t)) ok("every failure path falls back to plain playback");
    else bad("the upscaler needs plain-playback fallbacks (init catch + render catch)");
    if (/AI Upscale 2x/.test(t) && !/\b4[Kk]\b/.test(t)) ok("the label is honest AI Upscale 2x (never 4K)");
    else bad("the upscaler status must say AI Upscale 2x -- never a 4K claim");
  }
}

/* ---------- 118. caption background hugs the text ---------- */
{
  const pc = html.match(/function paintCaps\s*\([^)]*\)\s*\{[\s\S]*?\n\}/);
  if (pc && /cap-pill/.test(pc[0]) && /applyCapStyle\(pill\)/.test(pc[0])) ok("the caption styles the inner pill, not the full-width overlay");
  else bad("paintCaps must render a .cap-pill and style THAT -- the overlay background painted a full-bleed band");
  if (/applyCapStyle\(ov\)/.test(html)) bad("applyCapStyle is still applied to the overlay itself (full-bleed background)");
  else ok("the overlay itself never gets a background");
  const ac = html.match(/function applyCapStyle\s*\([^)]*\)\s*\{[\s\S]*?\n\}/);
  if (ac && !/8%/.test(ac[0]) && /padding/.test(ac[0])) ok("caption padding hugs the text (no percentage bleed)");
  else bad("applyCapStyle must use tight pixel padding -- percentage padding bleeds across the player");
}

/* ---------- 119. captions float with the bar ---------- */
{
  if (/#capOverlay\.bar-lift\.cap-bottom/.test(html) && /#capOverlay\.bar-lift\.cap-center/.test(html))
    ok("caption lift positions exist for bottom/center (the float)");
  else bad("#capOverlay.bar-lift positions missing -- captions must float while the bar is up");
  const cf = html.match(/function capFloat\s*\([^)]*\)\s*\{[\s\S]*?\n\}/);
  if (cf && /bar-lift/.test(cf[0])) ok("capFloat toggles the lift class");
  else bad("capFloat must toggle the bar-lift class");
  const hh = html.match(/function hideHud\s*\(\)\s*\{[\s\S]*?\n\}/);
  const ph = html.match(/function pokeHud\s*\(\)\s*\{[\s\S]*?\n\}/);
  if (hh && /capFloat\(false\)/.test(hh[0])) ok("bar minimized: the caption settles back down");
  else bad("hideHud must call capFloat(false) -- captions settle when the bar hides");
  if (ph && /capFloat\(true\)/.test(ph[0])) ok("bar up: the caption floats above it");
  else bad("pokeHud must call capFloat(true) -- captions float while the bar is up");
}

/* ---------- 120. watch session survives tab switches ---------- */
{
  const sw = html.match(/function saveWatchSession\s*\(\)\s*\{[\s\S]*?\n\}/);
  const cl = html.match(/function clearWatchSession\s*\(\)\s*\{[\s\S]*?\n\}/);
  const rs = html.match(/function restoreWatchSession\s*\(\)\s*\{[\s\S]*?\n\}/);
  if (sw && cl && rs && /streambox_watch/.test(sw[0] + rs[0])) ok("the watch session is saved and restored (streambox_watch)");
  else bad("saveWatchSession / clearWatchSession / restoreWatchSession must exist around streambox_watch");
  const ow = html.match(/async function openWatch\s*\([^)]*\)\s*\{[\s\S]*?\n\}/);
  if (ow && /saveWatchSession\(\)/.test(ow[0])) ok("opening a title records the session");
  else bad("openWatch must record the watch session");
  const gh = html.match(/function goHome\s*\([^)]*\)\s*\{[\s\S]*?\n\}/);
  if (gh && /clearWatchSession\(\)/.test(gh[0])) ok("leaving the player clears the session");
  else bad("goHome must clear the watch session");
  const ini = html.match(/async function init\s*\(\)\s*\{[\s\S]*?\n\}/);
  if (ini && !/restoreWatchSession\(\)/.test(ini[0])) ok("boot does NOT restore the watch session (a reload lands on Home, tab-switch keeps the page as-is)");
  else bad("init must NOT call restoreWatchSession() -- a reload must land on Home, not jump back into the last video");
  if (rs && /search/.test(rs[0]) && /openWatch\(/.test(rs[0])) ok("restore reopens the title; deep links win");
  else bad("restoreWatchSession must reopen the title and let deep links win");
}

/* ---------- 121. every host the site touches is pre-warmed ---------- */
{
  const warm = ["api.theintrodb.org", "via.placeholder.com",
    "api.jikan.moe", "api.consumet.org", "graphql.anilist.co"];
  const miss = warm.filter(hh => {
    const re = new RegExp("(preconnect|dns-prefetch)[^>]*" + hh.replace(/\./g, "\\."), "i");
    const re2 = new RegExp(hh.replace(/\./g, "\\.") + "[^>]*(preconnect|dns-prefetch)", "i");
    if (re.test(html) || re2.test(html)) return false;
    const idx = html.indexOf(hh);
    return !(idx >= 0 && /preconnect|dns-prefetch/i.test(html.slice(Math.max(0, idx - 120), idx + 120)));
  });
  if (!miss.length) ok("preconnect/dns-prefetch warms every host the player touches (intro ranges, fallback posters, anime mapping)");
  else bad("missing preconnect/dns-prefetch for: " + miss.join(", "));
}

/* ---------- 122. paint-as-you-land ---------- */
{
  const hero = /fetchpriority="high"[^>]*decoding="async"|decoding="async"[^>]*fetchpriority="high"/.test(html);
  if (hero) ok("hero backdrop loads eager + async (fetchpriority=high, decoding=async)");
  else bad("hero backdrop must use fetchpriority=high + decoding=async (first paint, no layout shift)");
  const initFn = html.match(/async function init\s*\(\)\s*\{[\s\S]*?\n\}/);
  if (initFn) {
    const sk = initFn[0].indexOf("skeletonRow");
    const tm = initFn[0].indexOf("withTimeout(tmdb");
    if (sk >= 0 && tm >= 0 && sk < tm) ok("skeleton rows paint before the first catalog fetch");
    else bad("init() must paint skeleton rows before awaiting the first catalog page");
  } else bad("init() missing");
}

/* ---------- 123. D-pad never strands on an untagged control ---------- */
{
  const mo = html.match(/new MutationObserver[\s\S]{0,3000}/);
  if (mo && /\.tabIndex\s*=\s*0/.test(mo[0])
      && /setAttribute\("role",\s*"button"\)/.test(mo[0])
      && /data-focusable/.test(mo[0]))
    ok("MutationObserver tags late-added cards/buttons (tabindex=0, role=button, data-focusable=1)");
  else bad("the MutationObserver must tag every dynamically added focusable so TV D-pad focus never strands");
}

/* ---------- 124. motion stays scoped (TV SoC safe) ---------- */
{
  if (/:root\s*\{\s*--mot/.test(html) && !/\*\s*\{[^}]*transition/.test(html))
    ok("UI transitions are scoped via --mot, never a universal * rule that re-resolves on TV SoCs");
  else bad("transitions must be scoped to a named list driven by --mot, not a universal * rule");
  if (/body\.calm \*, body\.calm \*::before, body\.calm \*::after/.test(html)
      && /animation:\s*none !important/.test(html)
      && /transition:\s*none !important/.test(html))
    ok("calm mode kills animation and transitions everywhere (max smoothness, no melt)");
  else bad("body.calm must kill animation and transitions everywhere");
}

/* ---------- 125. wrapper crash floor (API 26 vs minSdk 24) ---------- */
{
  let ma = "";
  try { ma = read("android/app/src/main/java/com/streambox/app/MainActivity.java"); } catch (e) {}
  if (!ma) bad("MainActivity.java missing");
  else {
    if (/getWebChromeClient\(\)/.test(ma)) bad("MainActivity calls WebView.getWebChromeClient() - API 26 with minSdk 24 crashes on Android 7.x");
    else ok("wrapper never calls WebView.getWebChromeClient (API-26 crash on Android 7)");
    if (/onCustomViewHidden\(\)/.test(ma)) ok("fullscreen exit honors CustomViewCallback.onCustomViewHidden");
    else bad("the app-initiated fullscreen exit must call onCustomViewHidden() - without it the media element stays logically fullscreen");
    if (/onRenderProcessGone/.test(ma) && /recreate\(\)/.test(ma)) ok("renderer death rebuilds the WebView (onRenderProcessGone -> recreate)");
    else bad("onRenderProcessGone must rebuild the WebView - the default handler kills the whole app on low-RAM boxes");
    if (/return true;\s*\n\s*String host = ""/.test(ma))
      ok("main-frame navigations carry the http(s) scheme gate (intent:// look-alike hosts can never escape)");
    else bad("the main-frame branch must gate schemes before the host allowlist");
  }
}

/* ---------- 126. updates never lose user data ---------- */
{
  let ma = "";
  try { ma = read("android/app/src/main/java/com/streambox/app/MainActivity.java"); } catch (e) {}
  if (!ma) bad("MainActivity.java missing");
  else {
    if (/deleteRecursive\(new java\.io\.File\(getApplicationInfo\(\)\.dataDir, "app_webview"\)\)/.test(ma))
      bad("the fresh-start wipe deletes app_webview wholesale - watch progress / My List / PIN die on every update");
    else ok("the fresh-start wipe never deletes the WebView profile wholesale");
    const arr = ma.match(/new String\[\] \{([^}]*)\}/);
    if (!arr) bad("freshStartIfNewVersion must clear its cache layers from an explicit dir list");
    else {
      const list = arr[1];
      if (/Local Storage|IndexedDB|Cookies|Databases/.test(list))
        bad("the wipe list must never contain user-data dirs (Local Storage / IndexedDB / Cookies / Databases)");
      else if (/"Cache"/.test(list) && /"Service Worker"/.test(list))
        ok("the wipe clears cache layers + the service worker only (user data survives updates)");
      else bad("the wipe list must clear Cache + Service Worker (the stale-page guarantee)");
    }
  }
}

/* ---------- 127. green publish means the APKs are live ---------- */
{
  const wfy = read(".github/workflows/android-apk.yml");
  if (/published=0/.test(wfy) && /if \[ "\$published" != "1" \]/.test(wfy) && /exit 1/.test(wfy))
    ok("the publish step fails the job when every attempt fails (no green job over stale APKs)");
  else bad("the publish loop must track success and exit 1 on total failure - green jobs used to ship stale APKs under new notes");
}

/* ---------- 128. error bodies never poison the caches ---------- */
{
  const t = html.match(/function tmdb\(path\)\{[\s\S]*?\n\}/);
  if (t && /if \(!r\.ok\) throw/.test(t[0])) ok("tmdb() throws on non-OK (error bodies never reach _mem/sessionStorage)");
  else bad("tmdb() must reject non-OK responses before caching - error JSON used to poison rows for the whole TTL");
  const f = html.match(/function feedFetchJson\(url\)\{[\s\S]*?\n\}/);
  if (f && /if \(!r\.ok\) throw/.test(f[0])) ok("feedFetchJson() throws on non-OK (failures are never cached)");
  else bad("feedFetchJson() must not cache failure bodies");
}

/* ---------- 129. metadata sinks ride escapeHtml ---------- */
{
  if (/\$\{escapeHtml\(x\.overview\|\|""\)\}/.test(html)) ok("the hero overview sink escapes (TMDB metadata is free text)");
  else bad("the hero overview must ride escapeHtml");
  if (/card-title text-xs mt-1\.5 font-bold truncate">\$\{escapeHtml\(titleOf\(x\)\)\}/.test(html)) ok("card titles escape");
  else bad("card titles must ride escapeHtml");
}

/* ---------- 130. one auto-hop per title, everywhere ---------- */
{
  const fns = ["midPlayRescue", "armStuckWatchdogs", "anipmArmStartRetry", "boltArmStartRetry",
    "loadAnipmPlayer", "loadVidboltAnime", "loadPlayer"];
  let all = true;
  for (const fn of fns) {
    const m = html.match(new RegExp("function " + fn + "\\s*\\([^)]*\\)\\s*\\{[\\s\\S]*?\\n\\}"));
    if (!m) { all = false; bad(fn + " missing"); continue; }
    if (/setMirror\([^)]*, true\)/.test(m[0]) && !/window\._autoHopped = true/.test(m[0])) {
      all = false;
      bad(fn + " auto-hops without taking the heal-once budget (mirror ping-pong loops)");
    }
  }
  // the health-hop path (guardMirrorHealth) bypasses setMirror entirely - it
  // needs its own bounded budget or it bounces load to load forever
  const gh = html.match(/function guardMirrorHealth\(\)\{[\s\S]*?\n\}/);
  if (!gh || !/window\._healthHopped = true/.test(gh[0]) || !/if \(window\._healthHopped\)/.test(gh[0])) {
    all = false;
    bad("guardMirrorHealth must take a one-hop-per-title health budget (window._healthHopped)");
  }
  if (/window\._healthHopped = false/.test(html) && /window\._autoHopped = false/.test(html)) {
    // both budgets reset together per title
  } else {
    all = false;
    bad("the auto-hop and health-hop budgets must reset per title in openWatch");
  }
  if (all) ok("every auto-hop path takes the one-hop heal budget (no ping-pong)");
}

/* ---------- 131. service worker cache honesty ---------- */
{
  const puts = (sw.match(/c\.put\(/g) || []).length;
  const guarded = (sw.match(/e\.waitUntil\(caches\.open\(CACHE\)\.then\(\(c\) => c\.put/g) || []).length;
  if (/STATIC_OK/.test(sw) && puts === guarded && puts > 0)
    ok("cache writes ride waitUntil and only shell statics are cached (no version.txt bloat)");
  else bad("sw.js: every c.put must ride e.waitUntil and non-shell same-origin GETs must pass through uncached");
}

/* ---------- 132. one signing key for every build ---------- */
{
  let bg = "", haveKey = true;
  try { bg = read("android/app/build.gradle"); } catch (e) { bg = ""; }
  try { read("android/preview.keystore"); } catch (e) { haveKey = false; }
  if (bg && /signingConfigs/.test(bg) && /preview\.keystore/.test(bg) && haveKey)
    ok("every wrapper build signs with the committed preview keystore (updates install over)");
  else bad("android/app/build.gradle must sign with android/preview.keystore - runner-minted debug keys re-signed every APK and updates never installed");
}

/* ---------- 133. Watch Party sync honesty ---------- */
{
  const ad = html.match(/function adapter\(\)\{[\s\S]*?\n  \}/);
  if (!ad) bad("PARTY adapter registry missing");
  else {
    const t = ad[0];
    const full = (t.match(/cap: "full"/g) || []).length;
    const partial = (t.match(/cap: "partial"/g) || []).length;
    if (full === 5 && partial === 1 && /cap: "coordinated"/.test(t))
      ok("adapters: 5 full-sync mirrors (cinesrc/anipm/vidbolt/vidzen/vidcore), VidRift partial, the rest coordinated-start");
    else bad("adapter registry must claim full sync ONLY for cinesrc/anipm/vidbolt/vidzen/vidcore, partial for vidrift, coordinated for the rest");
    if (/NO play\/pause API/.test(t) || /no pause/i.test(t)) ok("VidRift's missing pause API is documented in the adapter");
    else bad("the vidrift adapter must document that no play/pause API exists");
    if (/CAP_TXT|FULL SYNC|COORDINATED START/.test(html)) ok("the UI labels the honest sync mode");
    else bad("the party UI must show the real sync mode (FULL/PARTIAL/COORDINATED)");
  }
}

/* ---------- 134. party chat injection safety ---------- */
{
  const cr = html.match(/function chatRow\(m\)\{[\s\S]*?\n  \}/);
  if (cr && /escapeHtml\(m\.name/.test(cr[0]) && /escapeHtml\(m\.text/.test(cr[0]))
    ok("chat rows escape name and text (no HTML/JS injection)");
  else bad("chatRow must escape name and text via escapeHtml");
  if (/CHAT_MAX: 300/.test(html)) ok("party messages are length-capped at 300");
  else bad("party CHAT_MAX cap missing (server enforces 300 too)");
}

/* ---------- 135. invite links never carry secrets ---------- */
{
  const inv = html.match(/function inviteUrl\(\)\{[\s\S]*?\n  \}/);
  if (inv && /\?party=/.test(inv[0]) && !/password/i.test(inv[0]))
    ok("invite URLs carry the room code only (no password, no tokens)");
  else bad("inviteUrl must build ?party=CODE only - passwords/tokens never ride in URLs");
}

/* ---------- 136. server-side permissions + rate limits ---------- */
{
  let rooms = "", proto = "";
  try { rooms = read("party-server/rooms.js"); proto = read("party-server/protocol.js"); } catch (e) {}
  if (!rooms) bad("party-server/rooms.js missing");
  else {
    // every privileged command routes through a server-side gate: the classic
    // host checks OR the role/permission helpers (_canControl/_roleOf)
    const hostGates = (rooms.match(/room\.hostId !== participantId/g) || []).length;
    const roleGates = (rooms.match(/this\._canControl\(room, part/g) || []).length
      + (rooms.match(/this\._roleOf\(room, participantId\)/g) || []).length
      + (rooms.match(/room\.hostId !== participantId/g) || []).length;
    if (roleGates >= 6 && /allowControl/.test(rooms) && /_canControl/.test(rooms))
      ok("the party server enforces role/permission gates server-side (" + roleGates + " checks, incl. " + hostGates + " host-only)");
    else bad("rooms.js must permission-check every privileged command server-side");
    if (/CODE_ATTEMPT_MAX/.test(proto) && /CHAT_RATE_MAX/.test(proto) && /MSG_MAX/.test(proto))
      ok("rate limits are defined for code guessing, chat, and messages");
    else bad("protocol.js must define code/chat/message rate limits");
  }
}

/* ---------- 137. party client reconnect reliability ---------- */
{
  const boot = html.match(/function connect\(\)\{[\s\S]*?\n  \}/);
  const retry = html.match(/function retry\(\)\{[\s\S]*?\n  \}/);
  if (boot && /readyState === 0 \|\| S\.ws\.readyState === 1/.test(boot[0]))
    ok("single-connection guard: connect() never opens a second socket");
  else bad("party connect() must guard against duplicate connections");
  if (retry && /Math\.pow/.test(retry[0]) && /Math\.random/.test(retry[0]))
    ok("reconnect uses exponential backoff with jitter");
  else bad("party retry() must back off exponentially with jitter");
  if (/setInterval\(\(\) => send\(\{ t: "heartbeat"/.test(html))
    ok("heartbeat clock sync runs on an interval");
  else bad("party client must heartbeat (clock sync + liveness)");
}

/* ---------- 138. party-server parses + tests exist ---------- */
{
  const files = ["party-server/protocol.js", "party-server/rooms.js", "party-server/server.js"];
  let allOk = true;
  for (const f of files) {
    const p = path.join(ROOT, f);
    if (!fs.existsSync(p)) { allOk = false; bad(f + " missing"); continue; }
    const r = cp.spawnSync(process.execPath, ["--check", p], { encoding: "utf8" });
    if (r.status !== 0) { allOk = false; bad(f + " fails node --check: " + (r.stderr || "").split("\n")[0]); }
  }
  const tp = path.join(ROOT, "party-server/test/party.test.js");
  if (!fs.existsSync(tp)) { allOk = false; bad("party-server/test/party.test.js missing"); }
  if (allOk) ok("party-server sources parse and the protocol test suite exists");
}

/* ---------- 139. Continue Watching: tap opens details, resume is explicit ---------- */
{
  const row = html.match(/function paintContinueRow\([\s\S]*?\n\}/);
  const cardOpensDetails = row && /d\.onclick = activatable\(\(\)=>openDetail\(x\.type, x\.id\)\)/.test(row[0]);
  const explicitResume = row && /au-cw-play/.test(row[0]) && /openWatch\(x\.type, x\.id/.test(row[0]);
  const overflowUndo = /function undoRemoveContinue\(/.test(html) && /function auMenuOpen\(/.test(html);
  if (cardOpensDetails && explicitResume && overflowUndo)
    ok("Continue Watching: card tap opens details, an EXPLICIT resume control plays, overflow menu + undo replace the permanent remove button (§9)");
  else bad("paintContinueRow must open openDetail on card tap, play only via the explicit resume control, and offer the overflow menu with undo (card=" + cardOpensDetails + " resume=" + explicitResume + " menu=" + overflowUndo + ")");
}

/* ---------- 140. About page + party door outside the details screens ---------- */
{
  if (/id="aboutPanel"/.test(html) && /function aboutCheckUpdate\(\)/.test(html) && /function aboutOpen\(\)/.test(html))
    ok("About page exists with an honest update checker (checking / up to date / update available)");
  else bad("an About panel with aboutOpen()/aboutCheckUpdate() is required");
  const nav = html.match(/justify-end">\s*<button onclick="openSearch[\s\S]{0,1600}/);
  if (nav && /partyOpen\(/.test(nav[0]) && /aboutOpen\(\)/.test(nav[0]))
    ok("the header carries Party + About doors OUTSIDE the detail screens");
  else bad("the header must carry partyOpen() and aboutOpen() entries");
  if (/"build " \+ BUILD_NUM/.test(html) && /id="footVer"/.test(html))
    ok("the build number sits beside the builder name in the footer");
  else bad("the footer must show the build number beside dazzo (never floating)");
}

/* ---------- 141. one-shot resume carriers (no leak into the next episode) ---------- */
{
  // resumePick sets BOTH carriers (the two consumer families read different
  // ones) - every consumer must zero BOTH or the leftover rides into the next
  // episode's first load (confirmed bug 0.88: Continue started E2 at E1's spot)
  const a = (html.match(/resumeAt = -1; watchState\.t = 0;/g) || []).length;
  const b = (html.match(/watchState\.t = 0; resumeAt = -1;/g) || []).length;
  const rp = html.match(/function resumePick[\s\S]*?\n\}/);
  if (rp && a >= 3 && b >= 3)
    ok("resume position is one-shot: every consumer zeroes BOTH carriers, nothing leaks into a later episode");
  else bad("a resume carrier must be zeroed by EVERY consumer (resumeAt + watchState.t) - the leftover used to start the next episode at the previous episode's position");
}

/* ---------- 142. sleep stops every mirror, sleep-on-end gates auto-next ---------- */
{
  const st = html.match(/function sleepTick\(\)\{[\s\S]*?\n\}/);
  const eo = html.match(/function applySleepOnEnd[\s\S]*?\n\}/);
  const gates = (html.match(/if \(sleepOnEnd\) applySleepOnEnd\(\);/g) || []).length;
  if (st && eo && gates >= 4 && /zenSend\(\{ type: "pause" \}\)/.test(st[0]) && /boltSend\(\{ type: "pause" \}\)/.test(st[0])
      && /vidrift/.test(st[0]) && /Sleep when video ends/.test(eo[0]))
    ok("sleep timer pauses the real mirror (VidRift says so honestly) and sleep-on-end stops the binge on every ended path");
  else bad("sleepTick must dispatch pause per mirror (anipm/zen/bolt - VidRift must SAY it cannot pause) and all four ended handlers must gate maybeUpNext behind applySleepOnEnd()");
}

/* ---------- 143. episode loaders survive a failed fetch ---------- */
{
  const le = html.match(/async function loadEpisodes\([\s\S]*?\n\}/);
  const lm = html.match(/async function loadModalEpisodes\([\s\S]*?\n\}/);
  if (le && lm && /catch/.test(le[0]) && /catch/.test(lm[0]) && /Couldn't load episodes|Episodes unavailable/.test(le[0] + lm[0]))
    ok("loadEpisodes/loadModalEpisodes paint an honest error and never throw - openWatch and openDetail always continue");
  else bad("loadEpisodes and loadModalEpisodes must catch their fetch failures (they used to strand the player spinner forever / swallow the detail modal)");
}

/* ---------- 144. no call to a function that does not exist ---------- */
{
  if (!/vidriftVolHint/.test(html)) ok("the VidRift volume hint calls a function that exists (volFlash)");
  else bad("vidriftVolHint() was called but never defined - the desktop Up/Down key crashed the handler (call volFlash)");
}

/* ---------- 145. party actions survive a slow handshake ---------- */
{
  const so = html.match(/function sendOrPark[\s\S]*?\n {2}\}/);
  const flush = html.match(/ws\.onopen = \(\) => \{[\s\S]*?\};/);
  if (so && flush && /S\.pending/.test(so[0]) && /S\.pending/.test(flush[0]) && !/setTimeout\(go, 350\)/.test(html) && !/setTimeout\(go, 400\)/.test(html))
    ok("party create/join/restore park until the socket opens - a slow TV handshake no longer drops the click");
  else bad("party actions must be parked and flushed on ws.onopen (the blind setTimeout(go, 350) dropped every click on a handshake slower than 350ms)");
}

/* ---------- 146. party client: kick targeting, clock honesty, seat tokens ---------- */
{
  const kicked = html.match(/case "kicked":[\s\S]{0,300}/);
  if (kicked && /m\.targetId !== S\.selfId/.test(kicked[0]))
    ok("kicked events only tear down THEIR named target (broadcast 'kicked' evicted everyone)");
  else bad('the "kicked" handler must check m.targetId === S.selfId before teardown');
  const hb = html.match(/case "heartbeat": \{[\s\S]{0,1200}/);
  if (hb && /if \(!m\.clientTs\) return/.test(hb[0]) && /S\.rttMiss/.test(hb[0]))
    ok("clock sync ignores synthetic echoes (clientTs 0) and ages the bestRtt anchor");
  else bad("the heartbeat handler must ignore clientTs <= 0 and re-anchor bestRtt after network changes");
  const welcome = html.match(/case "welcome":[\s\S]{0,600}/);
  if (welcome && /if \(!S\.token\) S\.token = m\.token/.test(welcome[0]))
    ok("welcome never rotates the stored resume token (per-connection tokens broke reattach)");
  else bad("the welcome handler must never overwrite an existing S.token");
  const room = html.match(/case "room": \{[\s\S]{0,3400}/);
  if (room && /S\.pw \|\| ""/.test(room[0]) && /if \(!m\.reattached\)/.test(room[0])
      && /toast\("Joined Watch Party/.test(room[0])
      && /if \(!m\.reattached && m\.token\) S\.token = m\.token/.test(room[0]))
    ok("room snapshots persist the typed password, reconnects stay toast-silent, and a reattach never rotates the seat token");
  else bad('the room handler must store S.pw, toast only on fresh joins, and keep the stored token on reattach (older hubs echo per-connection tokens)');
  // the party panel must hand the user straight to the movie on join/create
  if (room && /closePanel\(\)/.test(room[0]) && /openWatch\(/.test(room[0]))
    ok("joining/creating a room auto-closes the party panel and goes straight to the movie");
  else bad("the room handler must auto-close the party panel and open the room's content (or the modal title) for fresh joins/creates");
  const rs = html.match(/case "room_state": \{[\s\S]{0,500}/);
  if (rs && /S\.chat = \(m\.room\.chat/.test(rs[0]) && /S\.lastSeq = \(m\.room\.playback/.test(rs[0]))
    ok("resync (room_state) adopts the missed chat AND the newest seq (no rollback window)");
  else bad("room_state must adopt S.chat and S.lastSeq from the snapshot");
}

/* ---------- 147. in-app update trust chain (the download is an APK) ---------- */
{
  let man = "", ma = "", prov = "";
  try { man = read("android/app/src/main/AndroidManifest.xml"); } catch (e) {}
  try { ma = read("android/app/src/main/java/com/streambox/app/MainActivity.java"); } catch (e) {}
  try { prov = read("android/app/src/main/java/com/streambox/app/UpdateFileProvider.java"); } catch (e) {}
  if (/REQUEST_INSTALL_PACKAGES/.test(man) && /UpdateFileProvider/.test(man) && /grantUriPermissions="true"/.test(man))
    ok("the shell declares the install permission and a granted read-only provider");
  else bad("AndroidManifest must carry REQUEST_INSTALL_PACKAGES + the UpdateFileProvider entry");
  if (prov && /MODE_READ_ONLY/.test(prov) && /updates/.test(prov) && /getCanonicalPath/.test(prov))
    ok("UpdateFileProvider serves read-only files from updates/ only (traversal rejected)");
  else bad("UpdateFileProvider must be read-only, confined to updates/, and reject path traversal");
  if (ma && /wantDigest\.startsWith\("sha256:"\)/.test(ma) && /sameSignerAsInstalled\(out\)/.test(ma)
      && /arch\.versionCode <= me\.versionCode/.test(ma))
    ok("an update installs only after digest AND signer pin AND a strictly newer versionCode");
  else bad("runUpdate must gate the installer on the published sha256 + our own signing cert + newer versionCode");
  if (ma && /updateSourceAllowed\(u\)/.test(ma) && /setInstanceFollowRedirects\(false\)/.test(ma))
    ok("every download redirect hop is re-checked against the release hosts");
  else bad("the update download must validate each redirect hop (no blind CDN following)");
  if (ma && /api\/apk-latest/.test(ma) && /api\.github\.com/.test(ma))
    ok("the update channel rides the edge-cached worker mirror with the GitHub API as fallback");
  else bad("the update check must use /api/apk-latest (rate-limit-proof) with api.github.com fallback");
  if (/installUpdateFromApp/.test(html) && /Download &amp; Install|Download & Install/.test(html))
    ok("the About page installs the update in-app (the shell intercepts the release asset URL)");
  else bad("aboutCheckUpdate must offer Download & Install inside the app shell");
}

/* ---------- 148. VidCore rides the real player (vidspark.to), honestly ---------- */
{
  const url = html.match(/case "vidcore": \{[\s\S]{0,700}/);
  if (url && /https:\/\/vidspark\.to\/movie/.test(url[0]) && /https:\/\/vidspark\.to\/tv/.test(url[0]) && !/vidcore\.org/.test(url[0]))
    ok("VidCore loads the VidSpark player DIRECTLY (the ad-wrapper relays nothing and injects popunders)");
  else bad('the vidcore case must build vidspark.to URLs - never the vidcore.org ad-wrapper');
  const bridge = html.match(/const CORE_ORIGIN[\s\S]{0,2600}/);
  if (bridge && /event\.origin !== CORE_ORIGIN/.test(bridge[0]) && /vidspark-player/.test(bridge[0])
      && /mirror !== "vidcore"/.test(bridge[0]) && /"ended"/.test(bridge[0]))
    ok("the VidCore bridge is origin-checked, source-tagged and stale-frame-guarded (play/pause/seeked/timeupdate/ended)");
  else bad("coreSend/VidCore message handler must check origin + source + mirror (stale frames) and handle ended");
  if (/coreSend\((pState\.paused|play) \? "play" : "pause"\)/.test(html) && /coreSend\("seek", \{ time:/.test(html))
    ok("our bar drives VidCore play/pause/seek through its real command API");
  else bad("ctlToggle/ctlSeekRel must dispatch to coreSend for the vidcore mirror");
  if (/case "vidapi": \{[\s\S]{0,300}coordinated-start only/.test(html))
    ok("VidAPI is honestly labeled coordinated-only (its wrapper relays no player events)");
  else bad('the vidapi case comment must not claim player events - it is coordinated-start only');
}

/* ---------- 149. production Tailwind build (no runtime CDN) ---------- */
{
  let css = "", cfgJs = "";
  try { css = read("tailwind.css"); } catch (e) {}
  try { cfgJs = read("tailwind.config.js"); } catch (e) {}
  if (!/cdn\.tailwindcss\.com/.test(html) && /<link rel="stylesheet" href="tailwind\.css">/.test(html))
    ok("the site ships a static tailwind.css (the runtime Play CDN is gone - no JIT flash on TV)");
  else bad("index.html must link tailwind.css and never load cdn.tailwindcss.com");
  if (css.length > 5000 && /#00F0B5/i.test(css) && /\.tracking-widest/.test(css))
    ok("tailwind.css is generated and carries the house palette + utilities");
  else bad("tailwind.css is missing/stale - rebuild: npx tailwindcss -c tailwind.config.js -i tailwind.input.css -o tailwind.css --minify");
  if (/content:\s*\[\s*"\.\/index\.html"\s*\]/.test(cfgJs) && /#00F0B5/.test(cfgJs))
    ok("tailwind.config.js scans index.html and carries the Obsidian Glow tokens");
  else bad("tailwind.config.js must scan index.html and map the house palette");
  // the link must load AFTER the design-pack styles (the Play CDN injected
  // its sheet late - Tailwind wins the cascade ties exactly like before)
  const styleEnd = html.indexOf("</style>");
  const linkAt = html.indexOf('<link rel="stylesheet" href="tailwind.css">');
  if (styleEnd >= 0 && linkAt > styleEnd) ok("tailwind.css loads after the design-pack styles (cascade parity with the old CDN)");
  else bad("the tailwind.css link must sit after the </style> design pack or utility ties flip");
  if (/tools\/visual-diff\.js/.test(html) || fs.existsSync(path.join(ROOT, "tools", "visual-diff.js")))
    ok("tools/visual-diff.js exists (CDN vs generated-CSS computed-style regression harness)");
  else bad("the visual regression harness must exist alongside the Tailwind build");
}

/* ---------- 151. dead-click harness exists (doors open things) ---------- */
{
  if (fs.existsSync(path.join(ROOT, "tools", "click-test.js"))) {
    const ct = fs.readFileSync(path.join(ROOT, "tools", "click-test.js"), "utf8");
    if (/mPartyBtn/.test(ct) && /DEAD CLICK/.test(ct) && /partyPanel/.test(ct))
      ok("tools/click-test.js exists and covers the party-door regression class (clicks must change visible state)");
    else bad("click-test.js must exercise the party doors and flag dead clicks");
  } else bad("tools/click-test.js missing - the dead-click class (Watch Party doors opening nothing) needs a runtime harness");
}

/* ---------- 150. dead-click class: panel doors reach their panels ---------- */
{
  // the bug this locks: openMode() called a bare open() that silently
  // resolved to window.open() - every Watch Party door opened a blank tab
  // (web) or nothing at all (APK). A party/panel opener must call the panel
  // opener, never an unqualified open().
  const om = html.match(/openMode\(mode\)\{[\s\S]*?\n    \}/);
  if (om && /openPanel\(\)/.test(om[0]) && !/(^|[^.\w$'"`])open\(\)/.test(om[0]))
    ok("openMode reaches openPanel() - no bare open() window.open() trap");
  else bad("openMode must call openPanel() and never a bare open() (that is window.open - a dead door)");
  if (/function partyOpen\(mode\)\{ try \{ PARTY\.openMode\(mode\)/.test(html)
      && /function openPanel\(\)\{[\s\S]{0,200}partyPanel/.test(html))
    ok("the party doors are wired end to end: partyOpen -> PARTY.openMode -> openPanel -> partyPanel");
  else bad("partyOpen/openPanel wiring must reach #partyPanel");
  // the APK's injected Back cascade calls site functions BY NAME - every one
  // of them must exist or Back dies with a swallowed JS error inside the app
  let ma = "";
  try { ma = read("android/app/src/main/java/com/streambox/app/MainActivity.java"); } catch (e) {}
  const cascade = ma.match(/onBackPressed[\s\S]*?evaluateJavascript\([\s\S]*?value ->/);
  if (cascade) {
    // scan ONLY the JS string fragments the shell injects (not the Java around them)
    const jsCode = [...cascade[0].matchAll(/\+\s*"((?:[^"\\]|\\.)*)"/g)].map((m) => m[1]).join("\n");
    const BUILTINS = new Set(["document", "getElementById", "querySelector", "querySelectorAll", "contains", "focus",
      "blur", "add", "remove", "toggle", "String", "JSON", "Math", "parseInt", "Object", "if", "for",
      "return", "try", "catch", "var", "function", "classList", "activeElement", "body", "tagName", "closest", "hidden",
      "not"]); // not( = the CSS :not(.hidden) selector, not a function call
    const calls = [...jsCode.matchAll(/\b([a-zA-Z_$][\w$]*)\s*\(/g)].map((m) => m[1]);
    const siteHooks = [...new Set(calls)].filter((fn) => !BUILTINS.has(fn));
    const missing = siteHooks.filter((fn) => !new RegExp("function " + fn + "\\s*\\(").test(html));
    if (!missing.length && siteHooks.length >= 8)
      ok("every hook the APK Back cascade injects exists on the site (" + siteHooks.length + " checked: " + siteHooks.join(", ") + ")");
    else bad("APK Back cascade calls site functions that do not exist: " + (missing.join(", ") || "(none found in cascade)"));
    if (/partyClose/.test(jsCode) && /aboutClose/.test(jsCode))
      ok("the APK Back cascade closes partyPanel and aboutPanel before the details modal (z-order)");
    else bad("the APK Back cascade must handle partyPanel/aboutPanel (Back used to close the modal BEHIND the open party panel)");
  } else bad("MainActivity onBackPressed cascade not found - the hook contract check cannot run");
}

/* ---------- 152. phone tap layer (iframe swallows touches) ---------- */
{
  if (/#tapLayer/.test(html) && /tap-catch/.test(html))
    ok("the tap layer exists over the player iframe (phones can wake the controls)");
  else bad("index.html must carry the #tapLayer / tap-catch wake layer - a cross-origin iframe swallows touches and the bar never woke on phones");
  const sync = html.match(/function tapLayerSync\s*\(\)\s*\{[\s\S]*?\n  \}/);
  const wired = (html.match(/tapLayerSync\(\)/g) || []).length;
  if (sync && /tap-catch/.test(sync[0]) && wired >= 4)
    ok("tapLayerSync engages the layer for our driven bar only and is wired into the player lifecycle (" + wired + " call sites)");
  else bad("tapLayerSync must exist and be called from updateMirrorUI/loadPlayer/goHome (per-mirror engagement)");
  // tap toggles the bar DOWN again and double tap seeks by side (the zones
  // follow the CONTENT when the player is rotated for portrait fullscreen)
  const tp = html.match(/getElementById\("tapLayer"\)[\s\S]{0,420}addEventListener\((?:"click"|"pointerup")[\s\S]{0,2600}/);
  if (tp && /hideHud\(\)/.test(tp[0]) && /ctlSeekRel\(d\)/.test(tp[0]) && /zone/.test(tp[0])
      && /fs-rotate/.test(tp[0]) && /w - \(e\.clientY \|\| 0\)/.test(tp[0]))
    ok("the tap layer toggles the bar (second tap hides it) and double-tap seeks left -10s / right +30s, with content-following zones under the rotated portrait fallback");
  else bad("the tap layer handler must toggle hideHud on second tap, seek by side on double tap, and remap the seek zones to content coordinates under fs-rotate");
}

/* ---------- 154. real fullscreen with the CSS cinema fallback ---------- */
{
  const cf = html.match(/function ctlFullscreen\s*\(\)\s*\{[\s\S]*?\n\}/);
  if (cf && /requestFullscreen/.test(cf[0]) && /enterVideoFs/.test(cf[0]) && /IS_TV_DEVICE/.test(cf[0]))
    ok("ctlFullscreen requests REAL element fullscreen (keeping our bar) with the CSS cinema fallback for TV/iPhone");
  else bad("ctlFullscreen must request element fullscreen where available and fall back to video-fs");
  if (/fullscreenchange/.test(html) && /_fsNative/.test(html))
    ok("native fullscreen exits sync with the cinema mode (no fixed overlay left hanging)");
  else bad("a fullscreenchange sync must exit video-fs when the user leaves native fullscreen");
}

/* ---------- 153. responsive geometry harness ---------- */
{
  if (fs.existsSync(path.join(ROOT, "tools", "responsive-test.js"))) {
    const rt = fs.readFileSync(path.join(ROOT, "tools", "responsive-test.js"), "utf8");
    if (/320/.test(rt) && /3840/.test(rt) && /scrollWidth/.test(rt) && /EXPANDED/.test(rt))
      ok("tools/responsive-test.js exists (phone..4K viewports, overflow + expansion + fit + touch-target geometry)");
    else bad("responsive-test.js must span phone..4K viewports and check overflow/fit AND layout-viewport expansion");
  } else bad("tools/responsive-test.js missing - the responsive design needs a regression harness");
  if (fs.existsSync(path.join(ROOT, "tools", "phone-shots.js")))
    ok("tools/phone-shots.js exists (visual phone screenshots for eyeballing the design)");
  else bad("phone-shots.js missing - phone design must be SEEABLE, not just measurable");
}

/* ---------- 155. phone bar beats the 44px a11y floor + viewport floors die ---------- */
{
  // the global `button { min-width/min-height: 44px }` a11y rule clamps even
  // !important widths - without an exemption the compact phone bar can never
  // shrink (buttons stayed 44px and wrapped to two rows over the video). The
  // exemption now holds a 40px FLOOR: thumb-reachable targets, still one row.
  const bar = html.match(/#btnRow > button \{[^}]*\}/g) || [];
  const compact = bar.find((r) => /min-width: 40px/.test(r) && /!important/.test(r));
  if (compact && /min-height: 40px !important/.test(compact))
    ok("the phone bar exempts the 44px floor but holds a 40px thumb-reachable floor");
  else bad("#btnRow > button at phone widths must set min-width/min-height 40px !important (exempt 44px, never below 40px)");
  // min-content floors (iframe 300px intrinsic, unwrapped pill rows) expand
  // the layout viewport on phones - the iframe must live out of flow
  if (/\.player-wrap #player \{ position: absolute; inset: 0; \}/.test(html) && /#qPills \{ flex-wrap: wrap; \}/.test(html) && /#judderPill \{ flex-wrap: wrap; \}/.test(html))
    ok("min-content floors are dead: the player iframe is out of flow and pill rows wrap");
  else bad("the player iframe must be position:absolute (its 300px intrinsic width expands the phone viewport) and pill rows must wrap");
}

/* ---------- 156. idle auto-minimize + auto-landscape fullscreen ---------- */
{
  // the bar must ALWAYS auto-minimize: exitVideoFs used to clear the idle
  // timer and leave the bar up forever after fullscreen
  const ex = html.match(/function exitVideoFs\s*\(\)\s*\{[\s\S]*?\n\}/);
  if (ex && /pokeHud\(\)/.test(ex[0]) && !/clearTimeout\(window\._idleT\)/.test(ex[0]))
    ok("exitVideoFs re-arms the idle auto-minimize (the bar can never stay up forever)");
  else bad("exitVideoFs must re-arm auto-minimize via pokeHud - never clear the idle timer and strand the bar");
  const en = html.match(/function enterVideoFs\s*\(\)\s*\{[\s\S]*?\n\}/);
  if (en && /lockLandscape\(\)/.test(en[0]))
    ok("enterVideoFs locks landscape (the 16:9 picture fills phones/tablets sideways)");
  else bad("enterVideoFs must call lockLandscape - fullscreen on phones/tablets must rotate to landscape");
  if (/so\.lock\("landscape"\)/.test(html) && /so\.unlock\(\)/.test(html))
    ok("the Screen Orientation API lock/unlock pair exists (best effort on iOS, real on Android)");
  else bad("lockLandscape/unlockOrientation must use the Screen Orientation API");
  // Chrome/Brave only honor the lock FROM fullscreen - the lock must re-run
  // the moment fullscreen lands (the pre-fullscreen attempt silently fails)
  const cf2 = html.match(/function ctlFullscreen[\s\S]{0,2600}/);
  const fs2 = html.match(/const _fsSync = [\s\S]{0,1400}/);
  if (cf2 && /p\.then\(\(\) => \{[\s\S]{0,160}lockLandscape\(\)/.test(cf2[0])
      && fs2 && /lockLandscape\(\)/.test(fs2[0])
      && /landscape-retry/.test(html))
    ok("the orientation lock re-runs after the fullscreen promise and on fullscreenchange, with a retry ladder");
  else bad("lockLandscape must re-run after requestFullscreen resolves, on fullscreenchange, and retry - the pre-fullscreen call is rejected by Chrome");
  // title-marker channel: WebViews refuse the JS lock and the CSS-cinema path
  // never fires onShowCustomView - the shell rotates on "sb:landscape"
  if (/sbTitlePing\("sb:landscape"\)/.test(html) && /sbTitlePing\("sb:portrait"\)/.test(html))
    ok("cinema orientation is signalled to the APK shell via the sb:landscape / sb:portrait title markers");
  else bad("lockLandscape/unlockOrientation must ping the sb:landscape / sb:portrait title markers for the shell");
  // the APK WebView shell locks natively too (JS lock is unreliable there)
  let ma2 = "";
  try { ma2 = read("android/app/src/main/java/com/streambox/app/MainActivity.java"); } catch (e) {}
  if (/SCREEN_ORIENTATION_SENSOR_LANDSCAPE/.test(ma2) && /SCREEN_ORIENTATION_UNSPECIFIED/.test(ma2)
      && /onReceivedTitle/.test(ma2) && /sb:landscape/.test(ma2) && /sb:portrait/.test(ma2))
    ok("the APK shell locks landscape in onShowCustomView AND on the sb:landscape title marker, restoring on exit");
  else bad("MainActivity must rotate via onShowCustomView + onReceivedTitle(sb:landscape/sb:portrait) and restore UNSPECIFIED on exit");
}

/* ---------- 157. episode switches refresh subs; outside doors join-only ---------- */
{
  // the party/auto-advance/grid/drawer episode switches used to keep the
  // PREVIOUS episode's subtitle file on screen (an S01E01 file over E5)
  const wired = (html.match(/subsRefreshForEpisode\(\); loadPlayer\(\)/g) || []).length;
  const hasFn = /function subsRefreshForEpisode\s*\(\)/.test(html);
  if (hasFn && wired >= 4)
    ok("every episode-switch path refreshes the subtitle chain for the new episode (" + wired + " sites)");
  else bad("subsRefreshForEpisode must exist and run on all 4 episode-switch sites (applyEpisodeSwitch, nextEpisode, grid pick, drawer pick)");
  // outside the player the party door is JOIN-only (code + password) - a
  // create box with no video to attach is noise
  if (/id="mPartyBtn" onclick="partyOpen\('join'\)"/.test(html))
    ok("the details-modal Watch Party door is join-only (no create box without a video)");
  else bad("mPartyBtn must open the JOIN view - no video playing means join + password only");
  if (/id="wPartyBtn" onclick="partyOpen\('create'\)"/.test(html))
    ok("the player-page door still CREATES a room (that is where a video exists)");
  else bad("wPartyBtn must remain the create door (player page = video playing)");
}

/* ---------- 158. party pause parity + play reliability + caption timing ---------- */
{
  // pauses/pauses from INSIDE the provider player must reach the room
  const exp = /onLocalPlayPause, onLocalSeek, onProviderPlayState/.test(html);
  const wired = (html.match(/PARTY\.onProviderPlayState\(\)/g) || []).length;
  if (exp && wired >= 8 && /window\._ctlSawEvent = true/.test(html))
    ok("provider play/pause events relay to the room AND confirm ctlToggle (" + wired + " event sites)");
  else bad("PARTY.onProviderPlayState must be exported, set _ctlSawEvent, and run from every provider play/pause handler");
  // play/pause presses must become true (mash = re-send, lost commands retried)
  const ct = html.match(/function ctlToggle\s*\(\)\s*\{[\s\S]*?\n\}/);
  if (ct && /window\._ctlWant/.test(ct[0]) && /_ctlConfirmT/.test(ct[0]) && /sendPlayPause\(again\)/.test(ct[0]))
    ok("ctlToggle tracks user intent: mashing re-sends the same intent and lost commands retry once");
  else bad("ctlToggle must track _ctlWant intent with a confirm/retry - blind toggling sent the opposite action on the next press");
  // blocked autoplay recovers on the FIRST page gesture (the tap layer made
  // "click inside the video" impossible)
  if (/window\._autoGo/.test(html) && /Tap anywhere to start playback/.test(html))
    ok("blocked autoplay arms a one-shot page gesture that starts playback (the tap layer ate the old in-frame click)");
  else bad("autoplayblocked must arm a one-shot gesture recovery and say 'Tap anywhere to start playback'");
  // captions render on the extrapolated clock, not the thinned provider ticks
  if (/function capNow\s*\(\)/.test(html) && /(subMapTime\(capNow\(\)\)|capNow\(\) \+ \(subFile\.offset)/.test(html) && /\}, 150\);/.test(html))
    ok("captions extrapolate between timeupdates and repaint on the 150ms ticker (no more late subtitles)");
  else bad("paintCaps must use capNow() extrapolation + the 150ms caption ticker");
  // drift: room-paused enforcement + the shared correction planner
  if (/SYNC_NUDGE: 0\.2/.test(html) && /nudgeAt: CFG\.SYNC_NUDGE/.test(html) && /pb\.status === "paused" && !a\.paused\(\)/.test(html))
    ok("drift correction: room-pause enforced locally, shared planner driven by CFG (the 'slight desync' fix)");
  else bad("driftTick must enforce the room's pause on controllers and drive planCorrection from CFG.SYNC_*");
  // the client's correction planner must be BYTE-IDENTICAL to the tested
  // server copy in party-server/protocol.js - one policy, one source of truth
  const pp = html.match(/function planCorrection\(o\) \{[\s\S]*?\n  \}/);
  let serverPP = "";
  try { serverPP = require("fs").readFileSync(require("path").resolve(__dirname, "..", "party-server", "protocol.js"), "utf8").match(/function planCorrection\(o\) \{[\s\S]*?\n\}/); } catch(e){}
  const norm = (s) => (s || "").replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "").replace(/\s+/g, " ").trim();
  if (pp && serverPP && norm(pp[0]) === norm(serverPP[0]))
    ok("planCorrection is byte-identical to the tested party-server copy");
  else bad("the inline planCorrection copy must match party-server/protocol.js (QA lock keeps the shared policy in sync)");
}

/* ---------- 159. browse never sticks, browsing stops the video, party QoL ---------- */
{
  // the browse.loading early-return swallowed a filter change's fresh load
  // whenever a previous request was in flight (grid empty, no Load More)
  const bm = html.match(/async function browseMore\(focusFirst\)\{[\s\S]*?\n\}/);
  if (bm && !/if \(browse\.loading \|\|/.test(bm[0]) && /finally \{/.test(bm[0]) && /myBrowse\.loading = false/.test(bm[0]))
    ok("browseMore never sticks: no loading-guard swallow + the flag clears in finally");
  else bad("browseMore must not early-return on browse.loading and must clear it in finally - the 'browse stuck' bug");
  // browsing away must STOP the video - src="" never unloaded the frame
  const sn = html.match(/function stopPlayerNow\s*\(\)\s*\{[\s\S]*?\n\}/);
  const gh = html.match(/function goHome\(ev\)\{[\s\S]*?\n\}/);
  if (sn && /about:blank/.test(sn[0]) && gh && /stopPlayerNow\(\)/.test(gh[0])
      && /function showList[\s\S]{0,240}stopPlayerNow\(\)/.test(html))
    ok("goHome AND showList stop the player with about:blank (src='' kept the old video playing)");
  else bad("stopPlayerNow (about:blank) must run from goHome and showList - browsing away must stop the video");
  // never drive a hidden player + events realign instantly
  const dt = html.match(/function driftTick\s*\(\)\s*\{[\s\S]{0,300}/);
  if (dt && /watchView"\)\.classList\.contains\("hidden"\)/.test(dt[0])
      && /SYNC_INTERVAL: 2000/.test(html) && /\}, 0\.35 && a\.seek\)|> 0\.35 && a\.seek/.test(html))
    ok("sync feels together: hidden players untouched, 2s drift cadence, 0.35s align threshold");
  else bad("driftTick must skip hidden players and use the tighter 2s/0.35s sync constants");
  // QoL: solo-room reminder + live party indicator on the header door
  if (/You're alone in the party now/.test(html) && /headerPartyBtn/.test(html) && /ring-teal-400/.test(html))
    ok("party QoL: solo-room reminder + the header door shows the live room");
  else bad("the party needs the solo-room hint and the header live-room indicator");
}

/* ---------- 160. party reliability: ghost seats, honest sync, source follow ---------- */
{
  // A: join-once-per-socket + full teardown (the ghost-seat / zombie killers)
  if (/_joinSentOn/.test(html)
      && /function teardownRoom[\s\S]{0,1400}clearInterval\(S\.hbT\)/.test(html)
      && /function teardownRoom[\s\S]{0,1400}S\.token = ""/.test(html))
    ok("party transport: one join per connection, teardown clears heartbeat + resume token");
  else bad("party teardown must stop the heartbeat and drop the token, and joins must be once-per-socket");
  if (/case "error": \{[\s\S]{0,3200}rejoinTries/.test(html) && /not_in_room[\s\S]{0,800}_repairAt/.test(html))
    ok("rejoin failures recover (capped retry -> clean teardown) and not_in_room self-repairs");
  else bad("a failed rejoin must never leave the client stuck on CONNECTING (rejoin recovery + seat repair)");
  // B: relay = user intent only; own echo never suppresses the next press
  const olpp = html.match(/function onLocalPlayPause\(\)\s*\{[\s\S]{0,700}?\n  \}/);
  if (olpp && !/suppressLocalEcho/.test(olpp[0]) && /_relayT/.test(html)
      && /still === S\._lastRelayedPaused/.test(html) && /Date\.now\(\) >= \(S\._localSentAt \|\| 0\) \+ 1200/.test(html))
    ok("party relay: deliberate presses always send, provider events confirm after 1.2s, own echo never suppresses");
  else bad("the relay must never swallow user presses, never relay machine pause flaps, and never suppress on own echo");
  // G: nobody inside a room is asked Continue/Start over
  if (/function maybeResumePrompt[\s\S]{0,500}PARTY\.inRoom/.test(html))
    ok("in a room: no resume prompt - join/reload land on the room's timeline automatically");
  else bad("maybeResumePrompt must skip the dialog inside a room (join/reload snap to the room)");
  // C: source ("server") switches follow the room
  if (/case "source":/.test(html) && /\{ t: "source", mirror: m \}/.test(html)
      && /function onLocalMirror/.test(html) && /PARTY\.roomSource\(\)/.test(html))
    ok("source ('server') switches follow the room: broadcast on manual/host heals, applied on arrival");
  else bad("a source switch must move the whole room (source message + room-source-aware openWatch)");
  // E/F: the iframe's own chrome is reachable on every device
  if (/@media \(pointer: fine\)/.test(html) && /#playerBox\.tap-catch #tapLayer \{ pointer-events: none; \}/.test(html)
      && /function tapThruToggle/.test(html) && /#tapThruBtn/.test(html))
    ok("in-frame chrome reachable: mouse clicks pass the tap layer, touch gets a tap-through toggle");
  else bad("VidBolt's own buttons (quality/audio/ad close) must be clickable on desktop AND via a touch-through toggle");
  // honest engine label + hop-budget symmetry
  if (/function paintEngineLabel/.test(html) && /window\._healthHopped = false/.test(html))
    ok("engine label reflects the live sandbox state and manual server picks reset BOTH hop budgets");
  else bad("paintEngineLabel + _healthHopped reset on manual picks are required");
  // buffering recovery: live quality drops (never a reload loop) + a real first rung
  if (/function recoverMidPlayStall[\s\S]{0,1400}boltSend\(\{ type: "play" \}\)/.test(html)
      && /window\._boltActualQ[\s\S]{0,300}cur = "1080"/.test(html))
    ok("buffering recovery is live: quality drops in place (no reload loop) and steps from the REAL running level");
  else bad("stalls must recover with a live quality step from the real level - not a full reload onto the same quality");
  // stall triage: fast-line stalls blame the SERVER and hop; slow lines get the ladder
  if (/function netProbe/.test(html) && /function perfRecordStall/.test(html) && /function perfLabel/.test(html)
      && /function recoverMidPlayStall[\s\S]{0,600}netProbe\(\)/.test(html)
      && /keeps stalling on your fast connection/.test(html)
      && /function paintMirrors[\s\S]{0,1200}perfLabel/.test(html))
    ok("stall triage is honest: a fast line that stalls HOPS servers, a slow line drops quality, every server shows live status");
  else bad("stalls must triage network vs source honestly and the server list must show live per-server status (down / struggles / fast)");
}

/* ---------- 161. FluidMotion settings drive the real engine ---------- */
{
  if (/id="fmModes"/.test(html) && /function setFluidMode\(/.test(html) && /function fluidSave\(/.test(html)
      && /function fluidEffMode\(/.test(html) && /streambox_fluid/.test(html))
    ok("FluidMotion settings exist and are wired to the live engine (modes persist in streambox_fluid)");
  else bad("FluidMotion settings must exist and call the real engine (setFluidMode/fluidSave/fluidEffMode, persisted)");
}

/* ---------- 162. FluidMotion honesty: no fake interpolation claims ---------- */
{
  const honest = /frames not accessible/i.test(html) && /provider embed \(opaque\)/i.test(html);
  const realMeasurement = /requestVideoFrameCallback/.test(html) && /getVideoPlaybackQuality/.test(html);
  const labeledEstimate = /rAF estimate/.test(html);
  const watchdog = /function midPlayRescue[\s\S]{0,260}FLUID\.onStall/.test(html)
    && /function recoverMidPlayStall[\s\S]{0,260}FLUID\.onStall/.test(html);
  if (honest && realMeasurement && labeledEstimate && watchdog)
    ok("FluidMotion is honest: real measurements, estimated numbers labelled as estimates, provider embeds say frames-not-accessible, watchdog rides real stall events");
  else bad("FluidMotion must measure (rVFC + getVideoPlaybackQuality), label estimates, refuse interpolation claims on opaque embeds, and watch real stall events");
}

/* ---------- 163. FluidMotion MEMC is genuine motion compensation ---------- */
{
  // the interpolation path must be actual block-matching warp synthesis with
  // scene/confidence gating - never frame duplication dressed up as 60fps
  const genuine = /swapAndEstimate/.test(html) && /sceneCuts/.test(html)
    && /warped/.test(html) && /conf/.test(html) && /mvt/.test(html);
  const ownedOnly = /fluidMemcAllowed\(/.test(html) && /window\._hlsSource|owned/i.test(html);
  if (genuine && ownedOnly)
    ok("FluidMotion MEMC is genuine block-matching motion compensation, gated to the owned <video> path only");
  else bad("MEMC must be real motion estimation + warp synthesis (scene/confidence gated) and restricted to readable frames");
}

/* ---------- 164. FluidMotion performance posture while playing ---------- */
{
  if (/body\.fluid-active/.test(html) && /animation-play-state: paused/.test(html)
      && /fluid-boost/.test(html))
    ok("playback-active mode suspends decorative animation/blur work (real CPU/GPU relief on TV sticks)");
  else bad("the engine must suspend decorative rendering work while video plays (fluid-active/fluid-boost posture)");
}

/* ---------- 165. StabilityGuard: repair-first ladder ---------- */
{
  const ladder = /function sgRepairSync\(/.test(html) && /function sgAudioNudge\(/.test(html)
    && /function sgKick\(/.test(html) && /function sgRestart\(/.test(html);
  const repairBeforeRestart = html.indexOf("function sgRepairSync") < html.indexOf("function sgRestart")
    && /function sgTick[\s\S]{0,2400}sgRepairSync/.test(html)
    && /900000/.test(html); // L4 restart budgeted (15 min cooldown)
  const truthQuery = /sendCmd\("getPaused"\)[\s\S]{0,80}sendCmd\("getMuted"\)/.test(html);
  if (ladder && repairBeforeRestart && truthQuery)
    ok("StabilityGuard is repair-first: L1 truth-query sync repair exists and restart is a budgeted last resort");
  else bad("StabilityGuard must implement the L1-L4 ladder with sync repair before any reload and budgeted restarts");
}

/* ---------- 166. StabilityGuard settings real + defaults safe ---------- */
{
  const wired = /id="optSgProtect"/.test(html) && /id="optSgAudio"/.test(html) && /id="optSgSubs"/.test(html)
    && /function sgSave\(/.test(html) && /streambox_stability/.test(html)
    && /class="switch" checked/.test(html);
  const essential = /SG\.protect = saved\.protect !== false/.test(html);
  if (wired && essential)
    ok("StabilityGuard settings gate real subsystems and default to full protection");
  else bad("StabilityGuard settings must exist, persist, and default to protection on");
}

/* ---------- 167. false-trigger suppression + priority override ---------- */
{
  const suppress = /function sgUserPaused\(/.test(html) && /function sgSeekInFlight\(/.test(html)
    && /function sgInTransition\(/.test(html) && /_userMuteIntent/.test(html)
    && /_userMuteIntent = !!pState\.muted/.test(html);
  const priority = /function fluidMemcAllowed[\s\S]{0,400}SG\.level < 2/.test(html);
  if (suppress && priority)
    ok("false triggers suppressed (user pause/mute, seeks, transitions) and generated frames yield before essential playback");
  else bad("stability guards must respect user intent and sacrifice interpolation first");
}

/* ---------- 168. universal adapter: per-source truth status ---------- */
{
  const adapter = /const PB = \{/.test(html) && /function pbDetect\(/.test(html) && /function pbStatusLine\(/.test(html);
  const honest = /Genuine MEMC active \(motion-compensated\)/.test(html)
    && /Interpolation unavailable - provider embed \(frames not accessible\)/.test(html);
  const capture = /function pbStartCapture\(/.test(html) && /optFmCapture/.test(html)
    && /latency exceeded - protecting A\/V sync/.test(html);
  if (adapter && honest && capture)
    ok("universal playback adapter picks the authorized path per source and reports real MEMC status (capture mode experimental + latency-guarded)");
  else bad("playback adapter must exist with honest per-source status and consent-gated, latency-guarded capture mode");
}

/* ---------- 169. interpolation engine stays lightweight + shared ---------- */
{
  const shared = (html.match(/function FluidMemc/g) || []).length === 1; // one engine, no duplicates
  const tiered = /uRadius/.test(html) && /best<=0\.002/.test(html); // low-end tier radius + early exit
  const tracks = /id="fmTracks"/.test(html);
  if (shared && tiered && tracks)
    ok("one shared MEMC engine with low-end search-radius tiers, early-exit matching, and owned-shell track integration");
  else bad("MEMC must stay a single shared engine with low-end optimizations and real track wiring");
}

/* ---------- 170. subtitle clock: no delay-yank, no early flash ---------- */
{
  // the estimator must free-run at REAL playback rate, tolerate stale
  // provider messages without pulling captions backward, correct slow media
  // clocks smoothly, and snap only on genuine jumps. Regression = the
  // "subtitles delayed / sometimes early" bug on any title.
  const rateAware = /function capNow[\s\S]{0,4500}\* rate/.test(html);
  const noYank = /function capNow[\s\S]{0,5000}c\.lag/.test(html)
    && /never a yank/.test(html)
    && /function capNow[\s\S]{0,5200}est < c\.last/.test(html); // bounded monotonic guard
  const snap = /function capNow[\s\S]{0,5200}Math\.abs\(innov\) > 2\.5/.test(html);
  const pausedTruth = /function capNow[\s\S]{0,4500}pState\.paused \|\| pState\.seeking/.test(html);
  // v5 guarantees: monotonic elapsed time (clock-change immune), stale/
  // out-of-order message rejection, bounded backward creep (overshoot heals
  // instead of pinning forever)
  const v5 = /performance\.now\) \? performance\.now\(\) : Date\.now\(\)/.test(html)
    && /backward && !pState\.seeking/.test(html)
    && /maxBack/.test(html);
  const tickerIntact = /(subMapTime\(capNow\(\)\)|capNow\(\) \+ \(subFile\.offset)/.test(html)
    && /function capTick/.test(html) && /setTimeout\(capTick/.test(html); // ONE adaptive timer
  if (rateAware && noYank && snap && pausedTruth && tickerIntact && v5)
    ok("subtitle clock is a staleness-aware estimator v5: rate-correct, monotonic-clock, rejects stale messages, bounded backward heal (no permanent pinning), smooth catch-up, snap on seeks, one adaptive caption timer");
  else bad("capNow must be the staleness-aware media-clock estimator (rate free-run, lag compensation, smooth correction, jump snap, monotonic elapsed time, stale-message rejection, bounded backward creep) with a single adaptive caption ticker");
}

/* ---------- 171. smart subtitle chooser: weighted + honest ---------- */
{
  const weights = /score \+= relScore \* 0\.30/.test(html) && /score \+= hist \* 0\.25/.test(html) && /score \+= ev20 \* 0\.20/.test(html);
  const labels = /Recommended Match/.test(html) && /Different Release/.test(html) && /Timing Unverified/.test(html) && /Previously Confirmed/.test(html);
  const noFake = !/\d+%\s*(accurate|accuracy|match accurate)/i.test(html); // never an invented accuracy claim
  const gates = /function subEligible\(/.test(html) && /wrong episode/.test(html) && /language mismatch/.test(html);
  if (weights && labels && noFake && gates)
    ok("smart subtitle chooser scores by release/history/evidence with real confidence labels (popularity tiebreak only, no invented accuracy)");
  else bad("subtitle chooser must use the weighted multi-factor scoring with evidence labels and hard eligibility gates");
}

/* ---------- 172. subtitle quota + immutable cues ---------- */
{
  const budget = /SUB\.dlCap/.test(html) && /function subDlBudgetOk\(/.test(html) && /ci < SUB\.dlCap/.test(html);
  const immutable = /cues stay immutable/.test(html) && /function subMapTime\(/.test(html) && /function subMapCore\(/.test(html);
  const net = /function subFetchGuard\(/.test(html) && /providerCooldown/.test(html) && /inflight/.test(html);
  if (budget && immutable && net)
    ok("subtitle downloads are budgeted (max 2 per auto attempt), deduped/backed-off, and cues stay immutable (transform at lookup)");
  else bad("subtitle engine must enforce the 2-download budget, network guards, and immutable cues with lookup-time transforms");
}

/* ---------- 173. subtitle memory: release-guarded + resettable ---------- */
{
  const guard = /function subSyncLoad[\s\S]{0,600}m\.fp !== subFingerprint\(\)/.test(html);
  const versioned = /m\.v !== SUB\.memoryVersion/.test(html);
  const reset = /function subSyncReset\(/.test(html) && /subSyncReset\(\)"[^>]*>Reset/.test(html);
  const rebind = /function subSyncReevaluate\(/.test(html);
  if (guard && versioned && reset && rebind)
    ok("subtitle sync memory is release-fingerprint guarded, versioned, bounded and resettable - never carried across releases");
  else bad("subtitle memory must be fingerprint-guarded, versioned and resettable with source-switch rebinding");
}

/* ---------- 174. subtitle clock v3: measured rate + stall freeze ---------- */
{
  // the "subtitles so fast / ahead of voices" class must never return:
  // the clock MEASURES media speed (never trusts a rate claim), FREEZES on
  // media stalls (buffering), and CAPS lag compensation so it cannot mask
  // runaway drift (snap-to-truth self-heals beyond the cap).
  const measured = /function capNow[\s\S]{0,3200}c\.rateEst/.test(html)
    && /rate = \(c\.rateN > 0 && c\.rateEst >= 0\) \? c\.rateEst/.test(html);
  const freeze = /msgFresh && staleFor > 1200/.test(html) && /staleFor > 8000/.test(html)
    && /window\._provMsgAt = Date\.now\(\)/.test(html); // provider-pulse evidence
  const cap = /Math\.min\(2\.0, est - cur\)/.test(html) && /c\.rateEst = 0; c\.rateN = 0;/.test(html);
  if (measured && freeze && cap)
    ok("subtitle clock measures real media speed, freezes on stalls, and caps lag compensation (runaway class eliminated)");
  else bad("capNow must measure media speed, freeze on stalls, and cap lag so drift can never be masked");
}

/* ---------- 175. settings panel: centered glass modal ---------- */
{
  const modal = /class="set-modal"/.test(html) && !/id="setPanel"[\s\S]{0,400}absolute right-0/.test(html);
  const glass = /backdrop-filter:blur\(26px\)/.test(html) && /animation:setPop/.test(html)
    && /rgba\(28,39,60,\.78\)/.test(html); // semi-transparent shell, not solid #131B2C
  const tabs = /class="set-tab on"/.test(html) && /b\.className = "set-tab"/.test(html);
  const scoped = /<style id="setModalCSS">/.test(html);
  const linkAt = html.indexOf('<link rel="stylesheet" href="tailwind.css">');
  const cssAt = html.indexOf('<style id="setModalCSS">');
  if (modal && glass && tabs && scoped && cssAt > linkAt)
    ok("the settings panel is a centered semi-transparent glass modal (blur + pop animation, segmented tabs, CSS after tailwind.css)");
  else bad("setPanel must be the centered glass modal: .set-modal shell (no right-anchored solid drawer), backdrop blur + setPop animation + translucent shell, semantic .set-tab tabs painted by setTab, and the setModalCSS block AFTER the tailwind link");
}

/* ---------- 176. P0 playback authority: pause beats every watchdog ---------- */
{
  const coord = /const PBC = \{/.test(html) && /mayResume\(\)/.test(html)
    && /adoptPause/.test(html) && /adoptPlay/.test(html) && /resetForNewContent/.test(html);
  // intent is recorded on EVERY provider path: the bookkeeping must happen
  // before the early returns (the old bug: anipm/vidbolt/vidzen/vidcore
  // returned before setting _userPauseHold and every watchdog then resumed
  // a deliberate pause)
  const send = html.match(/function sendPlayPause\(play\)\{[\s\S]{0,400}/);
  const intentFirst = send && /PBC\.noteIntent\(play\)/.test(send[0])
    && send[0].indexOf("PBC.noteIntent(play)") < send[0].indexOf('if (mirror === "anipm")');
  const gates = /function recoverMidPlayStall\(reason\)\{[\s\S]{0,200}PBC\.mayResume\(\)/.test(html)
    && /function midPlayRescue\(reason\)\{[\s\S]{0,200}PBC\.mayResume\(\)/.test(html)
    && /function sgKick\(reason\)\{[\s\S]{0,300}PBC\.mayResume\(\)/.test(html)
    && /function sgRestart\(reason\)\{[\s\S]{0,300}PBC\.mayResume\(\)/.test(html)
    && /anipmPlayKick\(\)\{[\s\S]{0,200}PBC\.mayResume\(\)/.test(html);
  // the mid-play watchdog freezes wholesale while the viewer paused
  const watch = /watchView"\)\.classList\.contains\("hidden"\)\) return;\s*\n\s*if \(!PBC\.mayResume\(\)\) return;/.test(html);
  // sgKick's pause/play PAIR is marked as ours + its deferred play re-checks
  const kick = /kickWindowUntil/.test(html) && /setTimeout\(\(\) => \{ if \(!PBC\.mayResume\(\)\) return;/.test(html);
  if (coord && intentFirst && gates && watch && kick)
    ok("P0 playback authority: user intent recorded on every provider path and every recovery path (watchdog, L2-L4, hops, gestures) is gated behind mayResume()");
  else bad("the playback coordinator (PBC) must own user intent: PBC.noteIntent at the TOP of sendPlayPause, adoptPause/adoptPlay on every provider event, and PBC.mayResume() gates in recoverMidPlayStall/midPlayRescue/sgKick/sgRestart/anipmPlayKick + the mid-play watchdog - an intentional pause must never be silently resumed");
  // party commands ride the SAME intent path (adapter registers intent, then
  // sends on the wire DIRECTLY - sendPlayPause's "not answering" guard may
  // eat commands, which is fine for a viewer pressing play but NOT for room
  // sync, where the party layer owns its own error reporting)
  // Re-anchored 2026-12-29: the EmbedMaster transport fix expanded play() into
  // a block (explicit play also restores sound), so the exact one-line text
  // changed. The INTENT is unchanged and is what is pinned here: register
  // authorized intent, then send directly on the wire.
  const party = /play\(\)\{[\s\S]{0,400}?PBC\.noteIntent\(true\);\s*\n?\s*sendCmd\("play"\);/.test(html)
    && /pause\(\)\{ PBC\.noteIntent\(false\); sendCmd\("pause"\); \}/.test(html);
  if (party) ok("Watch Party play/pause registers authorized intent AND reaches the wire directly");
  else bad("the party adapter must register PBC.noteIntent and then send directly (never through sendPlayPause's recovery guard)");
}

/* ---------- 177. P0 blank player: honest dead state, never endless blank ---------- */
{
  const card = /id="playerDead"/.test(html) && /function playerDeadShow/.test(html)
    && /function playerDeadRetry/.test(html) && /function playerDeadArm/.test(html)
    && /function playerDeadSignal/.test(html);
  const armed = /function armStuckWatchdogs\(\)\{[\s\S]{0,500}playerDeadArm\(\)/.test(html);
  const cancel = /function hideSpin\(\)\{[\s\S]{0,500}playerDeadSignal\(\)/.test(html);
  const honest = /pdMsg/.test(html) && /Try another server/.test(html) && /playerDead/.test(html);
  if (card && armed && cancel && honest)
    ok("blank player gets an honest dead-state card (dead-man timer armed per load, cancelled by the first provider signal, Retry/switch/Back always offered)");
  else bad("every load must arm a dead-man timer that ends in an actionable error card (playerDead) - a provider error page or hung connection must never leave a blank player or an endless spinner");
}

/* ---------- 178. P0 fullscreen lifecycle: one transition per intent ---------- */
{
  const coalesce = /_fsLastToggle && nowFsT - window\._fsLastToggle < 450/.test(html);
  const syncDebounce = /window\._fsSyncT = setTimeout/.test(html);
  const orientBound = /orientTries >= 3/.test(html);
  if (coalesce && syncDebounce && orientBound)
    ok("fullscreen lifecycle is bounded: 450ms toggle coalescing, debounced fullscreenchange sync, orientation lock retries capped at 3");
  else bad("ctlFullscreen must coalesce rapid taps (450ms), _fsSync must debounce duplicate events, and lockLandscape retries must be bounded - the unbounded 500ms orientation loop was the mobile expand/shrink class");
}

/* ---------- 179. Watch Party: pause authority + scrub + recreate contract ---------- */
{
  const roomPause = /pb && pb\.status === "paused" && !a\.paused\(\) && a\.pause && a\.cap === "full"\s*\n\s*&& !suppressLocalEcho\(\)\)/.test(html)
    && !/pb && pb\.status === "paused"[\s\S]{0,120}canControl\(\)/.test(html); // compliance is NOT a control privilege
  const confirmRetry = /setTimeout\(\(\) => \{\s*\n\s*if \(!inRoom\(\) \|\| \(S\._loadGen \|\| 0\) !== gen\) return;\s*\n\s*if \(Date\.now\(\) < \(S\._localSentAt \|\| 0\) \+ 1200\) return;/.test(html);
  const noYank = /function driftTick\(\)\{[\s\S]{0,2200}if \(a\.paused\(\)\) return;/.test(html);
  const gate = /if \(action === "pause"\) \{ clearTimeout\(_gateT\); _gateT = 0; \}/.test(html)
    && /if \(action !== "pause" && pb && pb\.status === "playing" && gateAt > serverNow\(\) \+ 300\)/.test(html);
  const scrub = /S\._seekSendT/.test(html) && /S\._seekQ/.test(html) && /_seekLastSent/.test(html);
  const recreate = /function playerRecreated\(\)\{[\s\S]{0,700}syncToRoom\(\)/.test(html)
    && /_seekSendT\) \{ clearTimeout\(S\._seekSendT\)/.test(html);
  if (roomPause && confirmRetry && noYank && gate && scrub && recreate)
    ok("Watch Party sync contract: room pause reaches EVERYONE, newer local commands beat confirm-retries, paused viewers are never yanked, pause cancels pending starts, scrubs coalesce, player swaps re-land on the room timeline");
  else bad("Watch Party client must: enforce room pause without canControl(), skip applyPlayback confirms over newer local commands, never drift-correct a paused player, cancel _gateT on pause (gate never swallows pause), coalesce scrubs (_seekSendT/_seekQ), and reconcile after playerRecreated");
}

/* ---------- 180. Watch Party 2.0 presentation contract ---------- */
{
  const cssAt = html.indexOf('<style id="party20CSS">');
  const linkAt = html.indexOf('<link rel="stylesheet" href="tailwind.css">');
  const styled = cssAt > linkAt && cssAt > 0 && /--p-acc:#00F0B5/.test(html); // Obsidian Glow tokens
  const dock = /id="partyDock"/.test(html) && /id="dockChatLog"/.test(html) && /id="dockPeople"/.test(html)
    && /id="syncChip"/.test(html) && /id="partyState"/.test(html) && /id="partyResume"/.test(html);
  // the honest sync-state machine: "Synced" ONLY with a measured drift sample
  const honest = /drift != null && Math\.abs\(drift\) < 1500/.test(html)
    && /Sync status unavailable/.test(html) && /Limited sync/.test(html);
  // presentation layer composes on the engine - never a second controller
  const composed = /const PARTYUI = \(function\(\)\{/.test(html) && /PARTY\.state/.test(html)
    && /PARTY\.sendSettings/.test(html) && /PARTY\.react\(/.test(html)
    && /PARTYUI\.applyCreatePolicy\(\)/.test(html)
    // no dead-spinner trap: every attempt ends in a usable form
    && /armConnectWatch/.test(html) && /PARTY\.abandon\(\)/.test(html)
    && /cancelJoin/.test(html) && /Back to lobby/.test(html);
  // no fabricated progress anywhere in the party states (no percent labels in
  // the state cards - real progress only, ever)
  const noFake = !/class="p20-state"[\s\S]{0,300}\d+%/.test(html);
  // the dialog must size itself (never via arbitrary Tailwind utilities the
  // prebuilt tailwind.css lacks): viewport-bounded + its own scroll + pinned
  // header, and the lobby is ONE card at a time (join card starts collapsed)
  const sized = /#partyPanel \.glass\.p20\{[\s\S]{0,500}max-height:min\(88vh/.test(html)
    && /#partyPanel \.glass\.p20\{[\s\S]{0,500}overflow-y:auto/.test(html)
    && /#partyPanel \.p20-head\{ position:sticky/.test(html)
    && /id="partyJoinBox" class="p20-card hidden"/.test(html);
  if (styled && dock && honest && composed && noFake && sized)
    ok("Watch Party 2.0: token-driven glass dock beside the video, honest sync states (Synced only with measured drift), presentation composed on the PARTY engine, no fake progress, viewport-bounded dialog with one card at a time");
  else bad("Watch Party 2.0 presentation contract: party20CSS after tailwind (Obsidian Glow tokens), #partyDock/#syncChip/#partyState/#partyResume surfaces, sync-state honesty (drift-gated Synced), PARTYUI composed via PARTY.* exports, no fabricated progress, self-sufficient dialog sizing (max-height+scroll+sticky head) with collapsed-by-default join card");
}

/* ---------- 181. player chrome: hover wake + tap grammar + caption placement ---------- */
{
  // desktop fullscreen hover fix: with the bar hidden the tap layer CATCHES
  // the mouse again (a cross-origin iframe swallows mousemove - no catch, no
  // wake: "there is no player to be found"); once the bar is up the layer is
  // transparent so the provider's own buttons stay reachable
  const hoverCatch = /tap-catch\.hud-off #tapLayer \{ pointer-events: auto; \}/.test(html)
    && /playerBox"\)\.classList\.add\("hud-off"\)/.test(html)
    && /playerBox"\)\.classList\.remove\("hud-off"\)/.test(html);
  // tap grammar intact: one tap toggles (show/minimize), double tap seeks,
  // and the dismiss grace OUTLIVES the 320ms double-tap window (the old 300ms
  // timer fired inside it and hid the bar mid-seek)
  const taps = /tapTimer = setTimeout\(\(\) => \{ hideHud\(\); \}, 380\)/.test(html)
    && /zone !== "mid"/.test(html) && /ctlSeekRel\(d\)/.test(html);
  // captions: BOTTOM default on every device (mobile used to default to top)
  // + one-time migration of the old stored default, user choices always win
  const bottom = /const DEF_SUBPOS = "bottom"/.test(html)
    && /function migrateSubPos\(o\)/.test(html) && /subFile\.posv = 2/.test(html);
  // the lift rides the visible chrome's real geometry (bar AND the Skip pill /
  // Up Next card that share the caption band), is position-aware (top/center
  // never get a stretched second anchor that paints text at the top), clamped
  // so tall chrome on a short player cannot push captions off the picture, and
  // re-measured on resize/orientation instead of stranding a stale offset
  const lift = /barUp && pos === "bottom"/.test(html)
    && /\["ctlBar", "skipFloat", "upNextCard"\]/.test(html)
    && /Math\.min\(need, Math\.round\(bh \* 0\.7\)\)/.test(html)
    && /\["resize", "orientationchange"\]/.test(html)
    && /function capLiftRefresh\(\)/.test(html);
  if (hoverCatch && taps && bottom && lift)
    ok("player chrome 2.0: hover/click wakes the bar over the picture (fullscreen), tap grammar (show/minimize + double-tap seek) race-free, captions bottom by default with one-time mobile migration, and a position-aware clamped bar lift that re-measures on resize");
  else bad("player chrome contract broken: hoverCatch=" + hoverCatch + " taps=" + taps + " bottom=" + bottom + " lift=" + lift);
}

/* ---------- 182. always-landscape fullscreen (mobile incl. iPhone/iPad) ---------- */
{
  // iOS/iPadOS browsers never implement screen.orientation.lock - fullscreen
  // must NEVER be a portrait strip there: the player turns sideways itself
  // (landscape layout rotated into the portrait screen), with seek zones and
  // the caption lift following the CONTENT, and it all stands down the moment
  // the viewport really is landscape. Android/WebView keep the real lock +
  // the APK sb:landscape title marker.
  const rot = /function fsRotateSync\(\)/.test(html)
    && /rotate\(-90deg\)/.test(html)
    && /body\.fs-rotate #fsRotateHint \{ display: block; \}/.test(html);
  const wired = /fsRotateSync\(\); \/\/ iOS\/iPadOS/.test(html)
    && /fsRotateSync\(\); \/\/ drop the sideways presentation/.test(html)
    && /fsRotateSync\(\); \/\/ fullscreen state changed/.test(html)
    && /fsRotateSync\(\); \/\/ portrait<->landscape/.test(html);
  const taps = /classList\.contains\("fs-rotate"\)/.test(html) && /w - \(e\.clientY \|\| 0\)/.test(html);
  const liftSafe = /bh - el\.offsetTop/.test(html); // transform-safe geometry
  const lock = /so\.lock\("landscape"\)/.test(html) && /sbTitlePing\("sb:landscape"\)/.test(html);
  if (rot && wired && taps && liftSafe && lock)
    ok("fullscreen is ALWAYS landscape on touch: real orientation lock (Android/WebView + APK title marker) plus the iOS/iPadOS sideways-player fallback with content-following seek zones and transform-safe caption lift");
  else bad("always-landscape contract broken: rot=" + rot + " wired=" + wired + " taps=" + taps + " liftSafe=" + liftSafe + " lock=" + lock);
}

/* ---------- 183. Smart Watch Order & Up Next Engine (relationships honest) ---------- */
{
  const fs3 = require("fs"), path3 = require("path");
  let fw = "", swj = "";
  try { fw = fs3.readFileSync(path3.join(__dirname, "..", "data", "franchise-watch-orders.json"), "utf8"); } catch(e){}
  try { swj = fs3.readFileSync(path3.join(__dirname, "..", "data", "series-watch-orders.json"), "utf8"); } catch(e){}
  let fwP = null, swP = null;
  try { fwP = JSON.parse(fw); } catch(e){}
  try { swP = JSON.parse(swj); } catch(e){}
  // curated data: API-verified ids with source refs + verification dates, and
  // the honesty lists (unverified decisions documented, duplicates/ignored
  // entries recorded - never silently merged or invented)
  const dataOk = !!(fwP && fwP.schemaVersion === 1 && fwP.verifiedOn && (fwP.franchises || []).length >= 4
    && (fwP.franchises || []).every(f => f.source && f.verified && (f.orders || []).every(o => o.kind !== "chronological" || (o.source && o.entries)))
    && (fwP.evaluations || []).some(e => e.decision === "no-official-collection")
    && swP && (swP.series || []).every(s => s.source && s.verified)
    && (swP.ignored || []).length >= 3);
  // engine: verified relationships only (collection ids + curated data - the
  // engine contains NO title-similarity join), decide-never-play separation,
  // completions only via the genuine ended sink, bounded stores, clamped prefs
  const engine = /function contFranchiseOf\(/.test(html)
    && /belongs_to_collection/.test(html)
    && /function contUpNext\(/.test(html) && /function contEndShow\(/.test(html)
    && /function contMarkWatched\(/.test(html) && /"streambox_watched"/.test(html)
    && /localStorage\.getItem\("streambox_cont"\)/.test(html)
    && /CONT_PREF_DEF/.test(html) && /marathonMovies: false/.test(html);
  // end-of-playback safety: one advance per load, stale-ended grace, stale
  // countdown can never start different content, guests never self-advance
  const safe = /window\._endKey !== contContentKey\(\)/.test(html)
    && /pastSyncGrace\(\)/.test(html) && /window\._endedHandled = true/.test(html)
    && /PARTY\.suppressAutoAdvance/.test(html)
    && /if \(e2 && !e2\.released\) return;/.test(html) // upcoming entries never playable
    && /!n\.released && dir > 0/.test(html);
  if (dataOk && engine && safe)
    ok("Smart Watch Order & Up Next: API-verified relationships only (source refs + verification dates, unverified decisions documented, duplicates/ignored recorded), decide-never-play separation, completions only via genuine ended events, and stale timers/ends can never start unexpected playback");
  else bad("watch-order contract broken: dataOk=" + dataOk + " engine=" + engine + " safe=" + safe + " (data files must parse with schemaVersion/verifiedOn/source refs; engine must keep the ended-only completion sink, _endKey/pastSyncGrace/suppressAutoAdvance guards, and never play unreleased entries)");
}

/* ---------- 184. retired catalogue sections stay out of the website ---------- */
{
  const retiredCopy = /AI Cinema|Short Dramas|Short Drama|Hollywood\.AI|archive\.org|YOUTUBE_API_KEY|\/api\/extra/i.test(html);
  const retiredHooks = /\b(?:xOpenHub|xOpenDetail|xPlayFromContinue|xSearchProviders|XP_ADAPTER|xsrc)\b/.test(html)
    || /id=["'](?:xHub|xDetail|xPlayer|xSearchFilters)["']/.test(html);
  if (!retiredCopy && !retiredHooks) ok("retired catalogue copy, provider calls, navigation, and player surfaces are absent");
  else bad("retired catalogue copy or provider/player integration remains in index.html");
  const legacyRowsHidden = /arr = arr\.filter\(x => x && \(x\.type === "movie" \|\| x\.type === "tv"\)\)/.test(html)
    && /getList\(\)\.filter\(x => x && \(x\.type === "movie" \|\| x\.type === "tv"\)\)/.test(html);
  if (legacyRowsHidden) ok("legacy saved entries from retired sections stay hidden without deleting local data");
  else bad("legacy non-catalogue entries must not render in Continue Watching or My List");
}

/* ---------- 185. Smart Subtitle Engine 3.0: audio-aware sync contract ---------- */
{
  const wk = fs.readFileSync(path.join(ROOT, "subsync-worker.js"), "utf8");
  const engine = /const SUBSYNC3 = \{/.test(html) && /function subSync3Analyze\(/.test(html)
    && /function subSync3TakeWindow\(/.test(html) && /function subSyncAudioNow\(/.test(html)
    && /windowPlan: \[45, 90, 120\]/.test(html);
  const workerReal = /function analyzeWindow\(/.test(wk) && /function speechActivity\(/.test(wk)
    && /function spectralSubtract\(/.test(wk) && /function bestLag\(/.test(wk)
    && /subsync-worker\.js/.test(html) && /subsync-worker\.js/.test(fs.readFileSync(path.join(ROOT, "sw.js"), "utf8"));
  // the never-touch-playback contract: the audio engine block must not call
  // any playback command surface
  const block = html.match(/Smart Subtitle Engine 3\.0: audio-aware sync[\s\S]*?end Smart Subtitle Engine ===/);
  const blockSrc = block ? block[0] : "";
  const noPlayback = !/sendCmd\(|anipmSend\(|boltSeekTo\(|zenSeekTo\(|coreSend\(|v\.pause\(\)|v\.play\(\)/.test(blockSrc);
  const honest = /Audio unavailable from this provider\./.test(blockSrc)
    && /Unable to confidently synchronize\./.test(blockSrc)
    && !/\d+(\.\d+)?% (accurate|synced|confidence guaranteed)/i.test(blockSrc);
  const manualWins = /verifiedBy === "user"/.test(blockSrc) && /advise/.test(blockSrc);
  const immutable = /cue-time of this speech moment/.test(wk) && !/cues\[i\]\.s =/.test(wk);
  const swSrc = fs.readFileSync(path.join(ROOT, "sw.js"), "utf8");
  // cache name moves every release; what must hold is that the engine modules
  // are all precached so a stale service worker can never serve old code
  const swCached = /streambox-v\d+/.test(swSrc)
    && /subalign4\.js/.test(swSrc) && /subsync-asr\.js/.test(swSrc) && /venhance1\.js/.test(swSrc);

  /* ---- Engine 4.0 contract (added 2026-12-25) -------------------------
     The production failure was that 3.0's audio gate never opens for a
     cross-origin provider iframe. 4.0 must therefore (a) keep the honest
     boundary, (b) ship the audio-free reference/cue-train path, (c) never
     label speech-TIMING evidence as dialogue verification, and (d) surface
     real diagnostics. */
  const saPath = path.join(ROOT, "subalign4.js");
  const asrPath = path.join(ROOT, "subsync-asr.js");
  const sa = fs.existsSync(saPath) ? fs.readFileSync(saPath, "utf8") : "";
  const asr = fs.existsSync(asrPath) ? fs.readFileSync(asrPath, "utf8") : "";
  const v4core = sa
    && /A\.solveLinear = function/.test(sa) && /A\.findOffset = function/.test(sa)
    && /A\.globalOffsetCandidates = function/.test(sa) && /A\.piecewise = function/.test(sa)
    && /A\.alignDialogue = function/.test(sa) && /A\.rankCandidates = function/.test(sa)
    && /A\.evidenceLabel = function/.test(sa);
  // §15 honesty: speech-timing evidence is NEVER called dialogue verification
  const honestLabels = sa
    && /case A\.EVIDENCE\.DIALOGUE: return "Dialogue Verified"/.test(sa)
    && /case A\.EVIDENCE\.TIMING: return "Speech Timing Verified"/.test(sa)
    && /case A\.EVIDENCE\.UNSUPPORTED: return "Unsupported"/.test(sa);
  const noFakeDialogue = !/"Audio Verified"/.test(html)   // the old overclaim is gone
    && /Speech Timing Verified/.test(html)
    && !/\d+(\.\d+)?% (accurate|synced|confidence guaranteed)/i.test(html);
  // §14 diagnostics: real state + Copy Diagnostics, and the honest banner
  const diag = /function sub4Diagnostics\(/.test(html)
    && /function sub4CopyDiagnostics\(/.test(html)
    && /id="subDiag"/.test(html) && /Copy Diagnostics/.test(html)
    && /Player type/.test(html) && /Audio access/.test(html)
    && /Last rejection reason/.test(html) && /Manual override/.test(html);
  // §16 mode system + the required actions
  const modes = /function sub4SetMode\(/.test(html)
    && /Force Re-Sync/.test(html) && /Clear Cached Correction/.test(html)
    && /Reset Manual Adjustment/.test(html) && /Generate AI Captions/.test(html)
    && /Advanced Dialogue Sync/.test(html);
  // §9: cue suppression rides at lookup; the cue list itself is never mutated
  const suppression = /SUB\.sync\.suppressed/.test(html)
    && !/cues\.splice\(/.test(html) && !/cues\.length = 0/.test(html);
  // §4/§5: real ASR - local model, opt-in download, honest capability
  const asrReal = asr
    && /ASR\.ensureModel = (async )?function/.test(asr) && /ASR\.transcribe = (async )?function/.test(asr)
    && /ASR\.capability = (async )?function/.test(asr) && /ASR\.clearCache = (async )?function/.test(asr)
    && /ASR\.wordsToCues = (async )?function/.test(asr)
    && /whisper/i.test(asr)
    && /window\.confirm\(/.test(html)            // download is user-confirmed
    && /never downloads this/.test(html);
  // the 4.0 block must also never touch playback
  const blk4 = html.match(/Engine 4\.0: dialogue evidence[\s\S]*?Level 4: generate AI captions[\s\S]*?subSyncPaint\(\);\n\}/);
  const blk4Src = blk4 ? blk4[0] : html.slice(html.indexOf("const SUB4 = {"));
  const noPlayback4 = !/sendCmd\(|anipmSend\(|boltSeekTo\(|zenSeekTo\(|coreSend\(|\.pause\(\)|\.play\(\)/.test(blk4Src);

  if (engine && workerReal && noPlayback && honest && manualWins && immutable && swCached
      && v4core && honestLabels && noFakeDialogue && diag && modes && suppression && asrReal && noPlayback4)
    ok("subtitle engine 3.0+4.0: real DSP worker, honest provider refusal, manual precedence, immutable cues, zero playback commands, audio-free cue-train + drift + piecewise alignment, dialogue/timing evidence kept distinct, real diagnostics with Copy Diagnostics, mode system, opt-in local ASR");
  else bad("subtitle engine contract broken: engine=" + engine + " workerReal=" + workerReal + " noPlayback=" + noPlayback
    + " honest=" + honest + " manualWins=" + manualWins + " immutable=" + immutable + " swCached=" + swCached
    + " v4core=" + v4core + " honestLabels=" + honestLabels + " noFakeDialogue=" + noFakeDialogue
    + " diag=" + diag + " modes=" + modes + " suppression=" + suppression + " asrReal=" + asrReal + " noPlayback4=" + noPlayback4);
}

/* ---------- 186. EmbedMaster provider integration (documented API only) ---------- */
{
  const em = /id: "embedmaster", name: "EmbedMaster"/.test(html);
  // their docs: "Sandbox attribute on our iframe is not allowed. If you try
  // to add sandbox attribute our player will not work."
  const noSandbox = /NO_SANDBOX = new Set\(\[[^\]]*"embedmaster"[^\]]*\]\)/.test(html);
  // documented URL shapes, movie + tv, with the optional account player id
  const urlShape = /case "embedmaster":/.test(html)
    && /https:\/\/embedmaster\.link/.test(html)
    && /\/tv\/\$\{idSeg\}\//.test(html) && /\/movie\/\$\{idSeg\}/.test(html)
    && /streambox_em_playerid/.test(html);
  // the player bridge must pin the ORIGIN and refuse stale frames - a
  // switched-away source must never steer the media clock. Measured
  // 2026-12-29: the embed 302s to embdmstrplayer.com, so BOTH hosts must be
  // accepted or every real event is rejected.
  const bridge = /EM_HOSTS = new Set\(\["https:\/\/embedmaster\.link", "https:\/\/embdmstrplayer\.com"\]\)/.test(html)
    && /EM_HOSTS\.has\(event\.origin\)/.test(html)
    && /mirror !== "embedmaster"/.test(html)
    && /function emCmd\(/.test(html)
    && /embedmaster_player_command/.test(html);
  // HONESTY: the bridge must COUNT what really arrives and report the raw
  // count - never claim an authoritative clock it has not seen.
  // AND THE ACTUAL BUG FIX (2026-12-30, from a real user session where the
  // bar read 0:00 / 0:00): their `time` and `duration` events carry a BARE
  // NUMBER in `info`, not an object. The first bridge read info.currentTime
  // / info.duration, both undefined, so the clock never moved. Both the
  // documented primitive shape and the object shape must be handled.
  const honestBridge = /emBridge: \{ messages: 0, documented: 0, timed: 0/.test(html)
    && /no TIME events yet/.test(html)
    && /NO EmbedMaster events received/.test(html)
    && /typeof raw === "number" && isFinite\(raw\)/.test(html)   // bare-number info handled
    && /case "time": \{/.test(html) && /case "duration": \{/.test(html)
    && !/EmbedMaster documented player events \(authoritative\)/.test(html);
  // our overlay renders over it, and their subtitle renderer is OPT-IN so the
  // two can never double up
  const subs = /mirror === "embedmaster"/.test(html)
    && /SUB\.emInject/.test(html)
    && /sub_url\[\]/.test(html);
  // the JSON API: public + documented, availability only. It must NOT pull a
  // stream URL out of their player - their delivery mechanism is theirs.
  const api = /const EMAPI = \{/.test(html)
    && /https:\/\/embedmaster\.com\/json/.test(html)
    && /\/movie\/check\//.test(html) && /\/tv\/check\//.test(html)
    && /premium_sources_count/.test(html)
    && !/embedmaster\.link[^"' ]*\.(m3u8|mp4)/i.test(html);
  // and the UI must stay honest about what this provider cannot do
  const honest = /cross-origin embed, so audio remains unreachable/.test(html)
    && /EmbedMaster availability/.test(html);
  // TRANSPORT: their documented command API must actually be reachable from the
  // app's controls. Bug 2026-12-29: sendCmd() returned early for every mirror
  // except cinesrc, so play/pause/seek/mute were all dead on EmbedMaster -
  // which produced both "no audio" and "can't pause or play" in real testing.
  const transport = /if \(mirror === "embedmaster"\) \{/.test(html)
    && /emCmd\(cmd, val\)/.test(html)
    && /sendCmd\("unmute"\)/.test(html)           // explicit play restores sound
    && /never invent a command their docs do not list/.test(html);
  if (em && noSandbox && urlShape && bridge && honestBridge && transport && subs && api && honest)
    ok("EmbedMaster provider: registered + sandbox-free (their docs require it), documented movie/tv embed shapes with optional player id, dual-origin + stale-frame-safe player bridge with the documented command API REACHABLE from the transport controls (play/pause/seek/mute + explicit-play unmute), bridge instrumented and honestly reported (no unverified 'authoritative clock' claim), opt-in subtitle injection that cannot double our overlay, public JSON API used for real source counts only (no stream-URL extraction), honest about unreachable audio");
  else bad("EmbedMaster contract broken: em=" + em + " noSandbox=" + noSandbox + " urlShape=" + urlShape
    + " bridge=" + bridge + " honestBridge=" + honestBridge + " transport=" + transport + " subs=" + subs + " api=" + api + " honest=" + honest);
}

/* ---------- 187. Smart Video Enhancement 1.0: picture safety contract ---------- */
{
  const vp = path.join(ROOT, "venhance1.js");
  const vj = fs.existsSync(vp) ? fs.readFileSync(vp, "utf8") : "";
  const core = vj
    && /V\.toneCurve = function/.test(vj) && /V\.sceneClass = function/.test(vj)
    && /V\.smoother = function/.test(vj) && /V\.analyzeFrame = function/.test(vj)
    && /V\.tierFor = function/.test(vj) && /V\.compatNote = function/.test(vj);
  // the picture must touch the VIDEO SURFACE ONLY. #capOverlay (our
  // subtitles) and #ctlBar are SIBLINGS of #player inside #playerBox, so a
  // filter on #player leaves them alone - but a filter on #playerBox would
  // dim our captions and break the fullscreen fallback.
  const tfn = html.match(/function picTargets\(\)\{[\s\S]*?\n\}/);
  const afn = html.match(/function picApply\(\)\{[\s\S]*?\n\}/);
  const safeTargets = !!tfn && tfn[0].indexOf('"playerBox"') < 0
    && tfn[0].indexOf('"player"') >= 0 && tfn[0].indexOf('"hlsVideo"') >= 0;
  const safeApply = !!afn && afn[0].indexOf("playerBox") < 0;
  const noBoxFilter = !/#playerBox\s*\{\s*filter/.test(html);
  // Original must restore unmodified rendering, not apply an identity filter.
  // The identity test lives in venhance1.js (cssFilter returns "none"); the
  // page must ACT on that by removing the inline filter entirely.
  const vjIdentity = /V\.isIdentity = function/.test(vj) && /if \(!p \|\| V\.isIdentity\(p\)\) return "none"/.test(vj);
  const originalHonest = vjIdentity && /css === "none"/.test(html) && /el\.style\.removeProperty\("filter"\)/.test(html);
  // no invented capability: scene detection is only claimed where frames are
  // genuinely readable
  const honest = /V\.compatNote\(PICTURE\.tier\)/.test(html)
    && /frames not accessible|NOT available here/i.test(vj);
  // black must stay black (the "excessive gray blacks" requirement)
  const blackStays = /Math\.pow\(x, 0\.45\) \* Math\.pow\(1 - x, 2\.5\)/.test(vj);
  // anti-flicker: a single frame must never be treated as a scene cut
  const noFlashPump = /cutConfirmN/.test(vj) && /CONFIRMED cut only/.test(vj);
  // persistence follows house style and never touches device brightness
  const persisted = /streambox_picture/.test(html) && !/screenBrightness|window\.attributes\.screenBrightness/.test(html);
  if (core && safeTargets && safeApply && noBoxFilter && originalHonest && honest && blackStays && noFlashPump && persisted)
    ok("video enhancement 1.0: real tone-curve engine, picture applied to the VIDEO SURFACE ONLY (never #playerBox - captions and controls stay untouched), Original truly restores the source, black stays black, flashes cannot pump the brightness, honest tier reporting, persisted preferences, device brightness never touched");
  else bad("video enhancement contract broken: core=" + core + " safeTargets=" + safeTargets + " safeApply=" + safeApply
    + " noBoxFilter=" + noBoxFilter + " originalHonest=" + originalHonest + " honest=" + honest
    + " blackStays=" + blackStays + " noFlashPump=" + noFlashPump + " persisted=" + persisted);
}

/* ---------- 188. iOS Smart Video Enhancement 1.0: picture safety ---------- */
{
  const pePath = path.join(ROOT, "ios/StreamBox/PictureEnhance.swift");
  const wvmPath = path.join(ROOT, "ios/StreamBox/WebViewModel.swift");
  const svPath = path.join(ROOT, "ios/StreamBox/SettingsView.swift");
  const stPath = path.join(ROOT, "ios/StreamBox/SettingsStore.swift");
  const tvPath = path.join(ROOT, "ios/StreamBoxTests/PictureEnhanceTests.swift");
  const pe = fs.existsSync(pePath) ? fs.readFileSync(pePath, "utf8") : "";
  const wvm = fs.existsSync(wvmPath) ? fs.readFileSync(wvmPath, "utf8") : "";
  const sv = fs.existsSync(svPath) ? fs.readFileSync(svPath, "utf8") : "";
  const st = fs.existsSync(stPath) ? fs.readFileSync(stPath, "utf8") : "";
  const tv = fs.existsSync(tvPath) ? fs.readFileSync(tvPath, "utf8") : "";
  const core = pe
    && /static func toneCurve\(/.test(pe) && /static func cssFilter\(/.test(pe)
    && /static func isIdentity\(/.test(pe) && /static func injectedJS\(/.test(pe);
  // THE key iOS decision: inject into the page so the CSS can target the
  // provider IFRAME element - that is what reaches cross-origin embeds.
  const injected = /func applyPictureEnhancement\(\)/.test(wvm)
    && /PictureEnhance\.injectedJS\(/.test(wvm)
    && /applyPictureEnhancement\(\)/.test(wvm);
  // SAFETY: target the video surface, never #playerBox (captions + controls
  // are siblings of #player and would be dimmed / break fullscreen).
  const safe = /var ids=\['player','hlsVideo','hlsCanvas'\]/.test(pe)
    && !/'playerBox'/.test(pe);
  // Original must REMOVE the filter, not apply an identity one
  const originalHonest = /removeProperty\('filter'\)/.test(pe) && /isIdentity\(c\)/.test(pe);
  // device brightness must never be used
  const noDeviceBright = !/UIScreen\.main\.brightness\s*=/.test(pe) && !/UIScreen\.main\.brightness\s*=/.test(wvm);
  const persisted = /pictureEnhanceOn/.test(st) && /pictureEnhancePreset/.test(st) && /pictureEnhanceStrength/.test(st);
  const ui = /Picture Enhancement/.test(sv) && /applyPictureEnhancement\(\)/.test(sv);
  const tests = /final class PictureEnhanceTests/.test(tv) && /SAFETY: never filter #playerBox/.test(tv);
  if (core && injected && safe && originalHonest && noDeviceBright && persisted && ui && tests)
    ok("iOS video enhancement 1.0: tone-curve engine + injected CSS that targets the VIDEO SURFACE (never #playerBox - captions and controls stay untouched), Original truly removes the filter, device brightness never used, settings persisted, UI present, tests written");
  else bad("iOS video enhancement contract broken: core=" + core + " injected=" + injected + " safe=" + safe
    + " originalHonest=" + originalHonest + " noDeviceBright=" + noDeviceBright + " persisted=" + persisted
    + " ui=" + ui + " tests=" + tests);
}

console.log("\n==== StreamBox QA: " + fails + " failures, " + warns + " warnings ====");
process.exit(fails ? 1 : 0);
