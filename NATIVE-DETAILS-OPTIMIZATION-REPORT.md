# NATIVE DETAILS OPTIMIZATION REPORT

Date: 2026-12-09 · 0.270 RC

## Audit verdict
Details already open immediately from row metadata (the `Title` carries poster/name/year; state merges as each of 5 parallel requests lands) — the Play button is never blocked by cast/crew/similar. Two gaps existed:

1. **cert + videos ran sequentially inside one async** (P-04) — now two parallel `async` blocks; the merge still happens after the core write (the documented 0.88 race fix preserved).
2. **No details prefetch, no detail disk cache** (audited): reopening a title within 120s is free (respCache); beyond that it refetched — now a **304 revalidation** instead of a full body (P-09).

## Episode/season loading (§8) — audited state
The selected season loads first; the episode rail has stable keys (`it.n`) + memoized finale computation (the known per-row scan bug is already fixed upstream); season switches cancel the previous request via coroutine cancellation on the `season` key. Anime gating (`gateAnimeEpisodes`) costs ≤12 HEAD probes per season — now served from a **bounded** probe cache (256) instead of an unbounded one (P-06), and cached probes make repeat season opens instant.

## Play-button gating (honest)
Anime Play waits on `animeMap` — a real dependency (AniPM routes need the MAL id). That lookup is cached (`mapMemo`, now bounded) so a repeat open is instant; the first-ever open of an unknown title still pays one map request. Not hidden behind animation — documented.

## Status
"Details under 300ms (cached)" target: structurally met (cache-hit render has no network wait); device measurement PENDING.
