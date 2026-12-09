# NATIVE PLAYER STARTUP BENCHMARK

Date: 2026-12-09 · 0.270 RC · Numbers below are measured or explicitly PENDING.

## Pipeline audit (Play press → first frame)
1. Row metadata already local (0ms).
2. WebView factory **auto-boots immediately** for movies and known-language titles (pre-existing strength) — no resolver wait.
3. TV/anime resolver: `Api.details` (needed for lang heal + season list) — now rides gzip + pooled sockets + cache/304 (faster on every repeat play).
4. `load()` → `playerUrl` → `loadMirror` (shell + SB_HOOK + iframe) — unchanged (already preconnect-warmed, 0.52 pass).
5. **Skip-timing chain**: was 4 sequential RTTs; now 3 parallel (P-03) — saves ~2×RTT on the slow path to first skip pill. Subtitle chain was already concurrent with video (preserved).
6. First frame + audio: provider-side (opaque) — app-controlled portions only.

## Measured
| Item | Before | After |
|---|---|---|
| Skip-timing chain network shape | 4 sequential RTTs | 3 parallel RTTs |
| Repeat plays within 120s | cached JSON | cached; after 120s a 304 (0 body bytes) |
| Sockets per session | fresh per request (disconnect) | keep-alive pooled |
| Time-to-first-frame (device) | — | **PENDING** (Perf mark `player_first_frame` ships ready) |
| Time-to-audio (device) | — | **PENDING** |

## §24 player-startup target (30-50%)
Application-controlled delays (metadata fetches, skip data, resolution) are meaningfully reduced; the dominant remaining cost is provider-side embed startup, which no app code may control or fake. Target status: **partial, honestly quantified only on hardware**.

## Regression safety
Episode switching/resume/audio/subtitle behavior untouched (QA locks + 29 JVM tests + party parity 26/26 green after the changes); the recovery budget from the stability overhaul still gates every reload.
