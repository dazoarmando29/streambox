# NATIVE HOMEPAGE PERFORMANCE REPORT

Date: 2026-12-09 · 0.270 RC

## Audit verdict (mostly healthy already — documented so it is preserved)
- Rows fetch **in parallel** (`plan.map { async }` with `awaitAll`) and paint incrementally in canonical order; one slow row never blocks the rest.
- **Stale-while-revalidate** exists: memory `BrowseCache` (bounded 6 rows/6 searches) → disk `Store.loadFeedCache` (6 sections, 30-min TTL) → network.
- Lazy containers with **stable keys** (`items(rows, key = { label })`, poster keys `type-id`); TV already disables image crossfades; posters decode at layout size.

## Changes this pass
1. **Background budget (P-07)**: `warmFeedCaches` now obeys TV Turbo — TURBO devices stop warming entirely while a player is open (playback owns bandwidth/CPU) and poll at 10s otherwise (was a 3s spin + full 5-section refetch bursts). Start deferred 2.5s → 5s on TURBO.
2. **Network efficiency (P-02/P-09)**: every row fetch now rides gzip + keep-alive pooling + zero-body 304 revalidation — re-browsing a section after the TTL costs a 304, not N full JSON bodies.
3. **Memory under pressure (P-06)**: `Api.trimMemory()` (freshest 24 responses + cleared memos) on `onTrimMemory` — the homepage cache bends before playback ever does.
4. **Measurement (P-10)**: `Perf` marks (`home_render`, `net_request`, `net_304`, `cache_hit` counters) ready for the device pass.

## Preserved deliberately (do not "optimize" these)
The progressive `onProgress` painting, stable keys, and the single-row-change repaint discipline (a changing row never rebuilds the page). Scroll position and focus ride `key(...)` screen scoping unchanged.

## Status
Cached-homepage (<1s) and interactivity targets: **PENDING device measurement** — the structure supports it (cache-first paint happens before any network), and the `Perf` export will record the real numbers.
