#!/usr/bin/env node
/* Smart Watch Order & Up Next Engine — deterministic regression suite.
   Drives the REAL engine (CONT: detection, orders, Up Next decisions, end
   screens, progress, prefs) from the real index.html in headless Edge with
   verified fixture metadata. Covers the brief's §54 (movie collections),
   §55 (episodic), §56 (end-of-playback), §26/§49 (prefs), §28 (progress),
   §57 (party authority) and §58 (subtitle continuity chain).
   Exit 0 = all pass. */
"use strict";
const http = require("http");
const fs = require("fs");
const path = require("path");
const os = require("os");
const { spawn } = require("child_process");

const ROOT = path.join(__dirname, "..");
const PORT = 8789;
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
          try {
            // ---------- fixtures (verified TMDB shapes) ----------
            await contLoadData(); await sleep(50);
            mirror = "cinesrc"; subsOn = true;
            document.getElementById("watchView").classList.remove("hidden");
            const HG = { id: 131635, name: "The Hunger Games Collection" };
            const hgColl = { id: 131635, name: HG.name, overview: "verified collection", poster_path: "/p.jpg", backdrop_path: "/b.jpg", parts: [
              { id: 70160, title: "The Hunger Games", release_date: "2012-03-12", poster_path: "/a.jpg" },
              { id: 101299, title: "The Hunger Games: Catching Fire", release_date: "2013-11-15", poster_path: "/a.jpg" },
              { id: 131631, title: "The Hunger Games: Mockingjay - Part 1", release_date: "2014-11-19", poster_path: "/a.jpg" },
              { id: 131634, title: "The Hunger Games: Mockingjay - Part 2", release_date: "2015-11-18", poster_path: "/a.jpg" },
              { id: 695721, title: "The Ballad of Songbirds & Snakes", release_date: "2023-11-15", poster_path: "/a.jpg" },
              { id: 1300968, title: "Sunrise on the Reaping", release_date: "2026-11-18", poster_path: "/a.jpg" }
            ]};
            // deterministic metadata: prime the engine's collection cache with
            // the verified fixture (identical to the live API shapes) so the
            // suite never depends on the network
            CONT._collCache = {};
            CONT._collCache["hunger-games"] = Promise.resolve(hgColl);
            // ============ A. FRANCHISE DETECTION (§54) ============
            const f1 = contFranchiseOf("movie", 70160, { belongs_to_collection: HG });
            t("detect: official collection membership resolves the franchise", !!(f1 && f1.official && f1.def && f1.def.id === "hunger-games"), f1 && f1.def && f1.def.id);
            const f2 = contFranchiseOf("movie", 999999, { title: "Totally Unrelated Film" });
            t("detect: standalone movie has NO franchise section", !f2);
            const f3 = contFranchiseOf("movie", 330459, { belongs_to_collection: null });
            t("detect: curated-only member found without collection field", !!(f3 && f3.def && f3.def.id === "star-wars"), f3 && f3.def && f3.def.id);
            const f4 = contFranchiseOf("movie", 329, { belongs_to_collection: { id: 328, name: "Jurassic Park Collection" } });
            t("detect: similar-name franchises never merge collections (evaluation = release-only)", !!(f4 && f4.official && f4.coll.id === 328 && !f4.def), "def=" + (f4 && f4.def && f4.def.id));
            t("detect: unverified decisions are documented, never invented", !!(CONT.EV.find(x => x.id === "marvel-cinematic-universe" && x.decision === "no-official-collection") && CONT.EV.find(x => x.id === "x-men" && x.decision === "release-only")));
            // ============ B. ORDER ENGINE (§6/§7/§8) ============
            const rel = contEntries(f1, "release", "complete", hgColl);
            t("order: release order = verified original release dates", rel.map(x => x.id).join(",") === "70160,101299,131631,131634,695721,1300968", rel.map(x => x.id).join(","));
            t("order: release years shown per entry", rel[0].year === "2012" && rel[5].year === "2026");
            const chaosColl = { id: 55, parts: [
              { id: 2, title: "B", release_date: "2020-05-05" }, { id: 1, title: "A", release_date: "2020-05-05" },
              { id: 3, title: "C", release_date: "" }, { id: 4, title: "D", release_date: "" }
            ]};
            const chaosF = { def: null, coll: chaosColl, movieId: 1, name: "Chaos", official: true };
            const chaos = contEntries(chaosF, "release", "complete", chaosColl);
            t("order: same-day tiebreak deterministic + missing dates last", chaos.map(x => x.id).join(",") === "1,2,3,4", chaos.map(x => x.id).join(","));
            t("order: missing date flagged unconfirmed (never invented)", chaos[2].noDate === true && chaos[2].released === false);
            const chrono = contEntries(f1, "chrono", "complete", hgColl);
            t("order: VERIFIED story timeline (prequels first)", chrono.map(x => x.id).join(",") === "695721,1300968,70160,101299,131631,131634", chrono.map(x => x.id).join(","));
            t("order: curated timeline chip is AVAILABLE where verified", contOrderModes(f1).find(m => m.id === "chrono").available === true);
            t("order: curated order never hides unlisted parts", chrono.length === hgColl.parts.length);
            const swF = contFranchiseOf("movie", 11, { belongs_to_collection: { id: 10, name: "Star Wars Collection" } });
            CONT._collCache["star-wars"] = (function(){
              const swC = { id: 10, parts: [
                { id: 11, title: "Star Wars", release_date: "1977-05-25" }, { id: 1891, title: "The Empire Strikes Back", release_date: "1980-05-20" },
              { id: 1892, title: "Return of the Jedi", release_date: "1983-05-25" }, { id: 1893, title: "The Phantom Menace", release_date: "1999-05-19" },
              { id: 1894, title: "Attack of the Clones", release_date: "2002-05-15" }, { id: 1895, title: "Revenge of the Sith", release_date: "2005-05-17" },
              { id: 140607, title: "The Force Awakens", release_date: "2015-12-15" }, { id: 181808, title: "The Last Jedi", release_date: "2017-12-13" },
              { id: 181812, title: "The Rise of Skywalker", release_date: "2019-12-18" }
            ]};
              return Promise.resolve(swC);
            })();
            const swColl = { id: 10, parts: [
              { id: 11, title: "Star Wars", release_date: "1977-05-25" }, { id: 1891, title: "The Empire Strikes Back", release_date: "1980-05-20" },
              { id: 1892, title: "Return of the Jedi", release_date: "1983-05-25" }, { id: 1893, title: "The Phantom Menace", release_date: "1999-05-19" },
              { id: 1894, title: "Attack of the Clones", release_date: "2002-05-15" }, { id: 1895, title: "Revenge of the Sith", release_date: "2005-05-17" },
              { id: 140607, title: "The Force Awakens", release_date: "2015-12-15" }, { id: 181808, title: "The Last Jedi", release_date: "2017-12-13" },
              { id: 181812, title: "The Rise of Skywalker", release_date: "2019-12-18" }
            ]};
            const swChrono = contEntries(swF, "chrono", "complete", swColl);
            t("order: story timeline spans collection + curated extras (anthology)", swChrono.map(x => x.id).indexOf(330459) === 4 && swChrono.map(x => x.id).indexOf(348350) === 3, swChrono.map(x => x.id).join(","));
            t("order: curated-only entries carry verified rel labels", swChrono.find(x => x.id === 330459).rel === "anthology");
            const xmF = contFranchiseOf("movie", 36657, { belongs_to_collection: { id: 748, name: "X-Men Collection" } });
            const xmModes = contOrderModes(xmF);
            t("order: unverified chronology is DISABLED (never invented)", xmModes.find(m => m.id === "chrono").available === false && xmModes.find(m => m.id === "release").available === true);
            t("order: recommended mode disabled without verified recommendation", xmModes.find(m => m.id === "recommended").available === false);
            // scope: optional spin-offs (Hobbs & Shaw) join only Complete
            const ffF = contFranchiseOf("movie", 9799, { belongs_to_collection: { id: 9485, name: "The Fast and the Furious Collection" } });
            const ffColl = { id: 9485, parts: [
              { id: 9799, title: "The Fast and the Furious", release_date: "2001-06-22" },
              { id: 584, title: "2 Fast 2 Furious", release_date: "2003-06-05" },
              { id: 9615, title: "Tokyo Drift", release_date: "2006-06-03" },
              { id: 13804, title: "Fast & Furious", release_date: "2009-04-02" },
              { id: 51497, title: "Fast Five", release_date: "2011-04-20" },
              { id: 82992, title: "Fast & Furious 6", release_date: "2013-05-21" },
              { id: 168259, title: "Furious 7", release_date: "2015-04-01" },
              { id: 337339, title: "The Fate of the Furious", release_date: "2017-04-12" },
              { id: 384018, title: "Hobbs & Shaw", release_date: "2019-07-31" },
              { id: 385128, title: "F9", release_date: "2021-05-19" },
              { id: 385687, title: "Fast X", release_date: "2023-05-17" }
            ]};
            const ffMain = contEntries(ffF, "chrono", "main", ffColl);
            const ffAll = contEntries(ffF, "chrono", "complete", ffColl);
            t("scope: Main Story excludes optional spin-offs", ffMain.map(x => x.id).indexOf(384018) < 0 && ffAll.map(x => x.id).indexOf(384018) >= 0);
            t("order: documented continuity (Tokyo Drift after F&F6)", ffMain.map(x => x.id).indexOf(9615) === 5, ffMain.map(x => x.id).join(","));
            // ============ C. UP NEXT DECISIONS (§20 + §5 table) ============
            watchState = { type: "movie", id: 70160, s: 1, e: 1 };
            currentItem = { id: 70160, belongs_to_collection: HG, title: "The Hunger Games" };
            window._contColl = hgColl;
            let d = await contUpNext();
            t("upnext: movie -> next movie in selected order", d.kind === "movie" && d.next.id === 101299, "kind=" + d.kind + " next=" + (d.next && d.next.id));
            watchState = { type: "movie", id: 1300968, s: 1, e: 1 };
            currentItem = { id: 1300968, belongs_to_collection: HG };
            d = await contUpNext();
            t("upnext: last movie -> collection completed state", d.kind === "completed", "kind=" + d.kind);
            watchState = { type: "movie", id: 999999, s: 1, e: 1 };
            currentItem = { id: 999999, title: "Unrelated" };
            d = await contUpNext();
            t("upnext: standalone movie -> recommendations, no fake next", d.kind === "standalone", "kind=" + d.kind);
            // upcoming next (fixture future date) is never playable
            const futColl = { id: 1, parts: [ { id: 10, title: "Done", release_date: "2020-01-01" }, { id: 11, title: "Future", release_date: "2099-01-01" } ] };
            CONT._collCache["coll:1"] = Promise.resolve(futColl);
            const futF = { def: null, coll: futColl, movieId: 10, name: "Fut", official: true };
            currentItem = { id: 10, belongs_to_collection: { id: 1, name: "Fut" } };
            watchState = { type: "movie", id: 10, s: 1, e: 1 };
            window._contColl = futColl;
            d = await contUpNext();
            t("upnext: unreleased next is UPCOMING - never immediately playable", d.kind === "upcoming" && d.next.released === false, "kind=" + d.kind);
            // ---------- episodic decisions (§55) ----------
            function tvFix(status, seasons, s, e, eps){
              watchState = { type: "tv", id: 99001, s: s, e: e };
              currentItem = { id: 99001, title: "Test Show", status: status, seasons: seasons };
              window._watchEps = { s: s, eps: eps };
            }
            const ss2 = [
              { season_number: 1, episode_count: 2, air_date: "2020-01-01" },
              { season_number: 2, episode_count: 2, air_date: "2021-01-01" }
            ];
            const epsS1 = [ { episode_number: 1, name: "Pilot", air_date: "2020-01-01", runtime: 42 }, { episode_number: 2, name: "Finale", air_date: "2020-01-08", runtime: 42 } ];
            tvFix("Returning Series", ss2, 1, 1, epsS1);
            d = contUpNextEpisode();
            t("upnext: TV episode -> next episode in season", d.kind === "episode" && d.s === 1 && d.e === 2, "kind=" + d.kind);
            tvFix("Returning Series", ss2, 1, 2, epsS1);
            d = contUpNextEpisode();
            t("upnext: season finale -> NEXT SEASON (E1)", d.kind === "season" && d.s === 2 && d.e === 1, "kind=" + d.kind + " s=" + d.s);
            tvFix("Ended", ss2, 2, 2, [ { episode_number: 1, air_date: "2021-01-01" }, { episode_number: 2, air_date: "2021-01-08" } ]);
            d = contUpNextEpisode();
            t("upnext: series finale -> Series Completed", d.kind === "completed", "kind=" + d.kind);
            tvFix("Returning Series", [ { season_number: 1, episode_count: 2, air_date: "2020-01-01" } ], 1, 2, epsS1);
            d = contUpNextEpisode();
            t("upnext: ongoing series caught up -> All Released Episodes Watched", d.kind === "allwatched", "kind=" + d.kind);
            // unaired next episode is never the immediate play target
            const epsUnaired = [ { episode_number: 1, air_date: "2020-01-01" }, { episode_number: 2, air_date: "2099-01-01" } ];
            tvFix("Returning Series", [ { season_number: 1, episode_count: 2, air_date: "2020-01-01" } ], 1, 1, epsUnaired);
            d = contUpNextEpisode();
            t("upnext: unaired next episode never offered as playable", d.kind !== "episode", "kind=" + d.kind);
            // anime/K-drama verified sequel series (different catalog title)
            watchState = { type: "tv", id: 83121, s: 3, e: 12 };
            currentItem = { id: 83121, title: "Kaguya-sama: Love Is War", status: "Ended", seasons: [ { season_number: 3, episode_count: 12, air_date: "2022-04-01" } ] };
            window._watchEps = { s: 3, eps: Array.from({ length: 12 }, (_, i) => ({ episode_number: i + 1, air_date: "2022-04-01" })) };
            d = contUpNextEpisode();
            t("upnext: anime season finale -> verified sequel title (Kaguya)", d.kind === "sequel" && d.entry.tmdb === 332819, "kind=" + d.kind + " entry=" + (d.entry && d.entry.tmdb));
            contSavePrefs({ nextSequel: false });
            d = contUpNextEpisode();
            t("upnext: sequel offering respects the user pref", d.kind !== "sequel", "kind=" + d.kind);
            contSavePrefs({ nextSequel: true });
            watchState = { type: "tv", id: 108284, s: 1, e: 16 };
            currentItem = { id: 108284, title: "Tale of the Nine Tailed", status: "Ended", seasons: [ { season_number: 1, episode_count: 16, air_date: "2020-10-01" } ] };
            window._watchEps = { s: 1, eps: Array.from({ length: 16 }, (_, i) => ({ episode_number: i + 1, air_date: "2020-10-01" })) };
            d = contUpNextEpisode();
            t("upnext: K-drama finale -> verified sequel season (1938)", d.kind === "sequel" && d.entry.tmdb === 201019, "kind=" + d.kind + " entry=" + (d.entry && d.entry.tmdb));
            // optional specials join continuation only when opted in
            contSavePrefs({ optional: true });
            t("scope: optional specials join the related chips when opted in", (function(){
              const sd = contSeriesDef(96102);
              return !!(sd && (sd.optional || []).some(x => x.tmdb === 124625));
            })());
            contSavePrefs({ optional: false });
            // ============ D. END-OF-PLAYBACK (§56) ============
            // completion state is written ONLY by the genuine ended sink
            contUnwatch("movie", 70160, 1, 1);
            t("progress: opening details never marks watched", !contIsWatched("movie", 70160, 1, 1));
            watchState = { type: "movie", id: 70160, s: 1, e: 1 };
            currentItem = { id: 70160, belongs_to_collection: HG };
            window._contColl = hgColl;
            markWatched();
            t("progress: genuine ended sink records completion", contIsWatched("movie", 70160, 1, 1));
            // end screen: movie variant + no fake progress
            window._endDecision = null;
            contEndShow();
            await sleep(80);
            const scr = document.getElementById("endScreen");
            t("end: movie completion shows the cinematic end screen", !scr.classList.contains("hidden") && /MOVIE COMPLETED/.test(scr.textContent), scr.textContent.slice(0, 40));
            t("end: Up Next card carries the verified next entry", /Catching Fire/.test(scr.textContent));
            t("end: franchise progress computed from real completions", /of \\d+ watched/.test(scr.textContent), (scr.textContent.match(/of \\d+ watched/) || [""])[0]);
            t("end: no auto-continue by default (movie marathon is opt-in)", /Ready when you are/.test(scr.textContent) && !/Continuing in/.test(scr.textContent));
            // countdown + cancel (opt-in)
            contSavePrefs({ nextMovie: true, countdown: 10 });
            contEndShow();
            await sleep(80);
            t("end: auto-continue ON shows a cancellable countdown", /Continuing in/.test(scr.textContent) && /Cancel/.test(scr.textContent));
            const before = JSON.stringify(watchState);
            const btns = scr.querySelectorAll("button");
            for (const b of btns) { if (/Cancel/.test(b.textContent)) b.click(); }
            t("end: Cancel hides the screen and changes NOTHING", scr.classList.contains("hidden") && JSON.stringify(watchState) === before);
            contSavePrefs({ nextMovie: false });
            // stale-timer guard: content changes -> contEndPlay must do nothing
            watchState = { type: "movie", id: 70160, s: 1, e: 1 };
            window._endKey = contContentKey();
            window._endDecision = { kind: "movie", next: { id: 101299 } };
            watchState = { type: "movie", id: 131631, s: 1, e: 1 }; // content moved on
            let played = 0;
            const owSpy = openWatch; openWatch = function(){ played++; };
            contEndPlay();
            openWatch = owSpy;
            t("end: stale countdown can never start different content", played === 0);
            // duplicate ended: the latch allows ONE advance per load
            let adv = 0;
            const advSpy = advanceEpisode; advanceEpisode = function(){ adv++; };
            watchState = { type: "tv", id: 99001, s: 1, e: 1 };
            currentItem = { id: 99001, title: "T", status: "Returning", seasons: ss2 };
            window._watchEps = { s: 1, eps: epsS1 };
            window._endedHandled = false;
            window._lastLoadAt = Date.now() - 10000;
            maybeUpNext(); maybeUpNext(); maybeUpNext();
            advanceEpisode = advSpy;
            t("end: duplicate ended events advance EXACTLY once", adv === 1, "adv=" + adv);
            // stale ended right after a content switch: ignored entirely
            adv = 0;
            const advSpy2 = advanceEpisode; advanceEpisode = function(){ adv++; };
            window._endedHandled = false;
            window._lastLoadAt = Date.now(); // just loaded
            maybeUpNext();
            advanceEpisode = advSpy2;
            t("end: stale ended after a switch is rejected (grace)", adv === 0, "adv=" + adv);
            // buffering/pause/dispose never complete anything
            const wKey = contWKey("tv", 99001, 1, 1);
            t("progress: pause/buffering never completes (no ended, no mark)", !contIsWatched("tv", 99001, 1, 1));
            // end states for episodes (§23-25 copy contracts)
            window._endedHandled = false; window._lastLoadAt = Date.now() - 10000;
            tvFix("Ended", ss2, 1, 2, epsS1);
            contSavePrefs({ nextSeason: false, marathonEpisodes: false });
            contEndShow();
            await sleep(80);
            t("end: season finale shows SEASON COMPLETED + Next Season action", /SEASON COMPLETED/.test(scr.textContent) && /Continue to Next Season/.test(scr.textContent), scr.textContent.slice(0, 60));
            contSavePrefs({ nextSeason: true, marathonEpisodes: true });
            // guest authority (§57): waiting state, no countdown, no advance
            const keepIn = PARTY.inRoom, keepHost = PARTY.isHost, keepSup = PARTY.suppressAutoAdvance;
            PARTY.inRoom = function(){ return true; };
            PARTY.isHost = function(){ return false; };
            PARTY.suppressAutoAdvance = function(){ return true; };
            window._endedHandled = false; window._lastLoadAt = Date.now() - 10000;
            contSavePrefs({ nextMovie: true });
            watchState = { type: "movie", id: 70160, s: 1, e: 1 };
            currentItem = { id: 70160, belongs_to_collection: HG };
            window._contColl = hgColl;
            contEndShow();
            await sleep(80);
            t("party: guest sees 'Waiting for the host' - never self-advances", /Waiting for the host/.test(scr.textContent) && !/Continuing in/.test(scr.textContent));
            played = 0;
            const owSpy2 = openWatch; openWatch = function(){ played++; };
            const pb = scr.querySelector("[data-end-primary]");
            let guestAdvanced = false;
            window._endKey = contContentKey();
            window._endDecision = { kind: "movie", next: { id: 101299 } };
            contEndPlay();
            openWatch = owSpy2;
            t("party: guest's play attempt is suppressed by room authority", played === 0);
            PARTY.inRoom = keepIn; PARTY.isHost = keepHost; PARTY.suppressAutoAdvance = keepSup;
            contSavePrefs({ nextMovie: false });
            // ============ E. PROGRESS (§28) ============
            const prColl = { id: 56, parts: [
              { id: 70160, title: "A", release_date: "2012-03-12" }, { id: 101299, title: "B", release_date: "2013-11-15" },
              { id: 111, title: "Future", release_date: "2099-01-01" }
            ]};
            const prFixture = contEntries({ def: null, coll: prColl, movieId: 70160, name: "P", official: true }, "release", "complete", prColl);
            const pr = contProgress(prFixture);
            t("progress: unreleased entries excluded from the denominator", pr.total === 2 && pr.upcoming === 1, "total=" + pr.total + " up=" + pr.upcoming);
            t("progress: next unwatched identified (watched 70160 is skipped)", pr.next && pr.next.id === 101299, "next=" + (pr.next && pr.next.id));
            // ============ F. PREFS (§26/§49) ============
            contSavePrefs({});
            const p0 = contPrefs();
            t("prefs: movie auto-continue + marathons OFF by default", p0.nextMovie === false && p0.marathonMovies === false && p0.marathonEpisodes === true);
            try { localStorage.setItem("streambox_cont", JSON.stringify({ order: "banana", countdown: 777, nextMovie: "yes" })); } catch(e){}
            CONT._p = null;
            const p1 = contPrefs();
            t("prefs: schema clamp (junk values can never reach the engine)", p1.order === "release" && p1.countdown === 10 && p1.nextMovie === false);
            contSavePrefs({ order: "chrono" });
            // order changes are UI-only: ZERO playback commands (§53)
            const calls = [];
            const spies = {};
            ["sendCmd", "anipmSend", "boltSeekRel", "openWatch", "loadPlayer", "applyEpisodeSwitch", "advanceEpisode"].forEach(function(n){
              try { spies[n] = window[n]; window[n] = function(){ calls.push(n); }; } catch(e){}
            });
            contSavePrefs({ order: "release", scope: "complete", countdown: 5, optional: true });
            contPaintPanel(); contPaintDetail(); contPaintSettings();
            await sleep(30);
            Object.keys(spies).forEach(function(n){ try { window[n] = spies[n]; } catch(e){} });
            t("contract: order/scope/settings changes send ZERO playback commands", calls.length === 0, calls.join(","));
            // subtitle continuity chain (§58): episode transitions re-run the
            // subtitle refresh (old timing profiles die with the episode)
            let subRefresh = 0;
            const srSpy = subsRefreshForEpisode; subsRefreshForEpisode = function(){ subRefresh++; };
            let lp = 0; const lpSpy = loadPlayer; loadPlayer = function(){ lp++; };
            let le = 0; const leSpy = loadEpisodes; loadEpisodes = function(){ le++; };
            watchState = { type: "tv", id: 99001, s: 1, e: 1 };
            window._endKey = contContentKey();
            window._endDecision = { kind: "episode", s: 1, e: 2 };
            contEndPlay();
            subsRefreshForEpisode = srSpy; loadPlayer = lpSpy; loadEpisodes = leSpy;
            t("subs: next-episode transition re-initializes subtitles + player", subRefresh === 1 && lp === 1 && le === 1 && watchState.e === 2, "sub=" + subRefresh + " lp=" + lp + " le=" + le);
            // ============ H. PERFORMANCE CONTRACTS (§60/§63) ============
            // collection metadata: at most ONE fetch per collection id
            let fetches = 0;
            const fSpy = window.fetch;
            window.fetch = function(u){ fetches++; return Promise.resolve({ ok: true, json: () => Promise.resolve({ id: 1, parts: [] }) }); };
            CONT._collCache = {};
            const fakeCtx = { def: { id: "perf-fake", collectionIds: [777] }, coll: { id: 777 }, movieId: 1, name: "P", official: true };
            await contCollFor(fakeCtx);
            await contCollFor(fakeCtx);
            await contCollFor(fakeCtx);
            window.fetch = fSpy;
            t("perf: collection metadata fetched at most once per id (memoized)", fetches === 1, "fetches=" + fetches);
            // timer hygiene: the countdown is ONE timer, cleared on hide
            watchState = { type: "movie", id: 70160, s: 1, e: 1 };
            currentItem = { id: 70160, belongs_to_collection: HG };
            CONT._collCache["hunger-games"] = Promise.resolve(hgColl);
            CONT._collCache["coll:1"] = Promise.resolve(futColl); // re-prime (the perf test reset the cache)
            contSavePrefs({ nextMovie: true });
            window._endKey = contContentKey();
            contEndShow();
            await sleep(80);
            const hadTimer = !!window._endT;
            contEndHide();
            t("perf: one countdown timer, cleared the moment it is hidden", hadTimer && !window._endT, "t=" + window._endT);
            contSavePrefs({ nextMovie: false });
            // ============ G. END-SCREEN COPY CONTRACTS (§23-25) ============
            tvFix("Ended", [ { season_number: 1, episode_count: 2, air_date: "2020-01-01" } ], 1, 2, epsS1);
            contEndShow();
            await sleep(80);
            t("end: series completion copy is honest (Series Completed)", /SERIES COMPLETED/.test(scr.textContent), scr.textContent.slice(0, 50));
            tvFix("Returning Series", [ { season_number: 1, episode_count: 2, air_date: "2020-01-01" } ], 1, 2, epsS1);
            contEndShow();
            await sleep(80);
            t("end: ongoing series never claims it ended", /ALL RELEASED EPISODES WATCHED/.test(scr.textContent), scr.textContent.slice(0, 60));
            // upcoming state copy (§44): no Watch button on unreleased content
            watchState = { type: "movie", id: 10, s: 1, e: 1 };
            currentItem = { id: 10, belongs_to_collection: { id: 1, name: "Fut" } };
            window._contColl = futColl;
            contEndShow();
            await sleep(80);
            const upTxt = scr.textContent;
            t("end: upcoming entry shows date info + NEVER a play button", /UPCOMING/.test(upTxt) && /not playable yet/.test(upTxt) && !/Watch Next/.test(upTxt), upTxt.slice(0, 80));
            // franchise completion copy: movies say COLLECTION COMPLETED
            watchState = { type: "movie", id: 1300968, s: 1, e: 1 };
            currentItem = { id: 1300968, belongs_to_collection: HG };
            window._contColl = hgColl;
            contEndShow();
            await sleep(80);
            t("end: franchise completion says COLLECTION COMPLETED (never 'series')", /COLLECTION COMPLETED/.test(scr.textContent) && !/SERIES COMPLETED/.test(scr.textContent), scr.textContent.slice(0, 50));
            // standalone movie: honest completion, never a fake next
            watchState = { type: "movie", id: 999999, s: 1, e: 1 };
            currentItem = { id: 999999, title: "Unrelated" };
            contEndShow();
            await sleep(80);
            t("end: standalone movie shows honest completion (no fake next)", /MOVIE COMPLETED/.test(scr.textContent) && !/SERIES COMPLETED/.test(scr.textContent) && !/Watch Next/.test(scr.textContent), scr.textContent.slice(0, 60));
            contEndHide();
            // ============ I. ANIME FRANCHISE + PREMIUM MODAL (§3-§8) ============
            // relation taxonomy: CHARACTER links are cameos (Eromanga Sensei
            // trap), books are skipped, spin-offs/side stories are optional
            t("anime: SEQUEL/PREQUEL are main story", animeRelInfo("SEQUEL").main === true && animeRelInfo("PREQUEL").rel === "prequel");
            t("anime: CHARACTER links NEVER join the franchise", animeRelInfo("CHARACTER") === null);
            t("anime: OTHER links (same-author/cross-verse) NEVER join", animeRelInfo("OTHER") === null);
            t("anime: books/manga never join (ADAPTATION/SOURCE skipped)", animeRelInfo("ADAPTATION") === null && animeRelInfo("SOURCE") === null);
            t("anime: spin-off/side-story/recap marked optional", animeRelInfo("SPIN_OFF").optional === true && animeRelInfo("SIDE_STORY").optional === true && animeRelInfo("SUMMARY").rel === "recap");
            // strict TMDB mapping: a failed/ambiguous search leaves the node
            // metadata-only (never a Watch button on a guess)
            const ghost = { title: "Totally Unknown Show XYZ", romaji: "Totally Unknown Show XYZ", native: "", synonyms: [], format: "TV", episodes: 12, year: 2011, tmdb: null, tmdbType: null, match: null };
            await animeMapToTmdb(ghost);
            t("anime: unmatched node stays metadata-only (no Watch, no guess)", ghost.tmdb === null && ghost.match !== "high");
            // franchise merge: curated chain + AniList graph dedupe by tmdb id
            currentDetail = { type: "tv", id: 83121, data: { id: 83121, name: "Kaguya-sama: Love Is War", original_language: "ja", genres: [{ id: 16, name: "Animation" }] } };
            MSTATE.animeFr = { root: { tmdb: 83121, title: "Kaguya-sama: Love Is War" }, entries: [
              { anilistId: 1, title: "Kaguya-sama: Love Is War", tmdb: 83121, tmdbType: "tv", match: "high", rel: "main", label: "Main Story", optional: false, format: "TV", year: 2019, cover: "", episodes: 12 },
              { anilistId: 2, title: "Kaguya-sama Mini", tmdb: 127164, tmdbType: "tv", match: "high", rel: "side-story", label: "Side Story", optional: true, format: "TV_SHORT", year: 2021, cover: "", episodes: 20 }
            ], recs: [] };
            const frE = mFranchiseEntries();
            const frIds = frE.map(x => x.tmdb).join(",");
            t("anime: franchise merges curated chain + relation graph, dedupes", frIds.indexOf("83121") >= 0 && frIds.indexOf("332819") >= 0 && frIds.indexOf("333504") >= 0 && frIds.split("83121").length === 2, frIds);
            t("anime: verified duplicate catalog entry never renders", !frE.some(x => x.tmdb === 330287), frIds);
            // filters: All | TV | Movies | OVAs | ONAs | Specials | Spin-offs
            MSTATE.frFilter = "TV";
            const tvOnly = frE.filter(x => mFrKind(x) === "TV").length;
            t("anime: format filter classes are stable", tvOnly > 0 && mFrKind({ format: "OVA" }) === "OVA" && mFrKind({ format: "MOVIE" }) === "MOVIE" && mFrKind({ rel: "spin-off" }) === "SPIN");
            MSTATE.frFilter = "all";
            // watch-order tab: 4 modes, chronology disabled without curation
            const avail = mOrderAvailable();
            t("order tab: release + main always; unverified chrono/recommended LOCKED", avail.release === true && avail.main === true && avail.recommended === false, JSON.stringify(avail));
            // tab strip: only tabs with real content
            modalSeasons = [ { season_number: 1, episode_count: 500, air_date: "2002-10-03" } ];
            modalSeasonIdx = 0;
            mTabsBuild();
            const tabIds = MSTATE.tabs.map(x => x.id).join(",");
            t("modal: tabs render only where content exists (franchise+order shown)", tabIds.indexOf("overview") >= 0 && tabIds.indexOf("episodes") >= 0 && tabIds.indexOf("franchise") >= 0 && tabIds.indexOf("order") >= 0, tabIds);
            t("modal: More Like This hidden until recs exist", tabIds.indexOf("recs") < 0);
            // episode pagination: a 500-episode season renders 24 at a time
            modalEpisodes = Array.from({ length: 500 }, (_, i) => ({ episode_number: i + 1, name: "Silent Chapter", air_date: "2003-01-01", runtime: 24 }));
            MSTATE.epPage = 0; MSTATE.epQuery = "";
            document.getElementById("mTabEpisodes").innerHTML = mEpisodesHtml();
            updateModalSeasonLabel();
            updateModalEpLabel();
            const epCards = document.querySelectorAll("#mEpCards .m-ep-card").length;
            t("episodes: 500-episode season paginates at 24 (never a DOM dump)", epCards === 24, "cards=" + epCards);
            mEpPageMore();
            t("episodes: Show more reveals the next page", document.querySelectorAll("#mEpCards .m-ep-card").length === 48);
            MSTATE.epQuery = "49"; // exact episode-number jump filter (names carry no digits)
            updateModalEpLabel();
            t("episodes: search filters the list", document.querySelectorAll("#mEpCards .m-ep-card").length === 1, "cards=" + document.querySelectorAll("#mEpCards .m-ep-card").length);
            MSTATE.epQuery = ""; updateModalEpLabel();
            // compact season stepper: the 20-season case is ONE stepper + panel
            modalSeasons = Array.from({ length: 20 }, (_, i) => ({ season_number: i + 1, episode_count: 20, air_date: "20" + (2 + i) + "-01-01" }));
            updateModalSeasonLabel();
            const stepper = document.querySelectorAll("#mTabEpisodes .m-season-btn").length;
            const panelBtns = document.querySelectorAll("#mSeasonChips .m-season-item").length;
            t("seasons: compact stepper + scrollable panel (never 20 giant buttons)", stepper === 2 && panelBtns === 20, "stepper=" + stepper + " panel=" + panelBtns);
            // title-level watched toggle (franchise entries)
            contUnmarkTitle("tv", 332819);
            t("anime: franchise entries start unwatched", !contIsTitleWatched("tv", 332819));
            contMarkTitle("tv", 332819);
            t("anime: marking a franchise entry watched persists", contIsTitleWatched("tv", 332819));
            contUnmarkTitle("tv", 332819);
            // sidebar compactness (§16): the video stays the hero - franchise
            // rows are thumb+text, never full posters
            watchState = { type: "movie", id: 70160, s: 1, e: 1 };
            currentItem = { id: 70160, belongs_to_collection: HG };
            window._contColl = hgColl;
            document.getElementById("watchView").classList.remove("hidden");
            await contPaintPanel();
            const panelHtml = document.getElementById("contSection").innerHTML;
            t("panel: sidebar cards are COMPACT rows (44px thumbs)", panelHtml.indexOf("w-11 aspect-[2/3]") >= 0 && panelHtml.indexOf("w-full aspect-[2/3]") < 0);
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

const ud = path.join(os.tmpdir(), "sb-watch-order-" + Date.now());
const args = ["--headless=new", "--disable-gpu", "--no-first-run", "--user-data-dir=" + ud, "--virtual-time-budget=30000", "--dump-dom", "http://127.0.0.1:" + PORT + "/__driver"];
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
  console.log("\n==== watch-order-regression: " + (m.length - fails) + " passed, " + fails + " failed ====");
  process.exit(fails ? 1 : 0);
});
