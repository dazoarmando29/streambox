#!/usr/bin/env node
"use strict";
/* Regression guard for the catalogue-section retirement. No browser, network,
   or backend is needed. Run: node tools/extra-ui-test.js */
const fs = require("fs");
const path = require("path");
const assert = require("assert");
const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
const checks = [
  ["retired section copy and provider hosts are absent", !/AI Cinema|Short Dramas|Short Drama|Hollywood\.AI|archive\.org|YOUTUBE_API_KEY|\/api\/extra/i.test(html)],
  ["retired hubs, detail, player, and search filters are absent", !/id=["'](?:xHub|xDetail|xPlayer|xSearchFilters)["']|\b(?:xOpenHub|xOpenDetail|xPlayFromContinue|xSearchProviders|XP_ADAPTER|xsrc)\b/.test(html)],
  ["mobile category strip contains only Movies, TV, Anime, and K-Drama", ["mnavMovies", "mnavTv", "mnavAnime", "mnavKdrama"].every((id) => new RegExp("id=\"" + id + "\"").test(html)) && !/id=["']mnav(?:Ai|Drama)["']/.test(html)],
  ["search remains catalogue-only", /TMDB_BASE}\/search\/multi/.test(html) && !/xSearchProviders|xPaintSearchFilters/.test(html)],
  ["legacy saved entries stay hidden without clearing local storage", /arr = arr\.filter\(x => x && \(x\.type === "movie" \|\| x\.type === "tv"\)\)/.test(html) && /getList\(\)\.filter\(x => x && \(x\.type === "movie" \|\| x\.type === "tv"\)\)/.test(html)],
];
let failures = 0;
for (const [name, passed] of checks) {
  console.log((passed ? "ok   " : "FAIL ") + name);
  if (!passed) failures++;
}
assert.strictEqual(failures, 0, failures + " catalogue-retirement regression(s) failed");
