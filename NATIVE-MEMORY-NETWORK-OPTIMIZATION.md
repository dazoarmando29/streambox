# NATIVE MEMORY & NETWORK OPTIMIZATION REPORT

Date: 2026-12-09 · 0.270 RC

## Network (§16) — before → after
| Item | Before | After |
|---|---|---|
| Transfer encoding | uncompressed JSON | **gzip** (Accept-Encoding + transparent GZIPInputStream, tested) |
| Repeat request within 120s | cached | cached (unchanged) |
| Repeat request after TTL | **full refetch** | **304 revalidation** (ETag/If-None-Match, Last-Modified/If-Modified-Since) — 0 body bytes, parsed JSON reused |
| Connections | `disconnect()` per call (pool destroyed) | keep-alive reuse on healthy reads (disconnect only on failure) |
| Timeouts | 12s connect/read (kept — conservative for TV) | unchanged |
| Retry/rate limits | provider cooldowns (kept) | unchanged — never hammered |
| Security | TLS as shipped | **unchanged** (no bypass of any kind; gzip/ETag are standard HTTP) |

## Memory (§18) — before → after
| Structure | Before | After |
|---|---|---|
| `mapMemo` (anime map) | unbounded | ≤128 |
| `aniPmDrop` (AniPM probes) | unbounded | ≤256 (oldest evicted) |
| `respCache` eviction | 1 entry per insert (churn) | one-pass bounded trim (≤128) |
| `onTrimMemory` response | WebView shim cache only | + `Api.trimMemory()` (keep freshest 24 + clear memos) + Turbo pressure signal |
| Caption state writes | 8.3Hz flat | 2.5Hz quiet / 8.3Hz near cues |

Preserved: bounded `BrowseCache` (6/6), `VB_DOC_CACHE` (≤4 + trim), Store copy-on-write bounds (40/60), WebView destroy-on-swap, `largeHeap` manifest (existing decision).

## Network-request reduction (measured structurally)
- Section re-browse after TTL: N full bodies → N 304s (0 bytes) — QA-pinned.
- Session maps no longer grow without limit across long browsing sessions.
- Background feed fetches during playback: eliminated on TURBO devices.

## Honest limits
- HttpURLConnection remains the transport (no new HTTP library introduced — §28: no unnecessary dependencies). Its pooling + gzip + validators deliver the wins an OkHttp swap would, without touching every call site.
- Provider embed traffic (the iframe's own fetches) is outside app control and not claimed.
