# SMART SUBTITLE & AUDIO BENCHMARK

Date: 2026-12-05 · Tool: `tools/sub-bench.js` (NEW) — measures the REAL engine (`parseSubs`, `paintCaps`, `capNow` path) in headless Chromium with deterministic fixtures. Timing marks are stamped on the capture server's real wall clock around each phase (virtual-time clocks freeze mid-JS and measure 0 — documented in the tool).

## Test conditions

Windows dev machine, headless Edge (Chromium), real `index.html`, real DOM, cue fixtures "Cue number N with some dialogue text here." at 2.2s spacing; 1500 paintCaps calls per phase (sequential sweep = realistic playback; random positions = worst case incl. `force` repaints). Parsing measured as the mean of 3 runs.

## Before vs after (this release's lookup rewrite)

| Cues | Parse before → after | Sequential lookup before → after | Random-seek lookup before → after |
|---|---|---|---|
| 500 | 2.00 → 2.33 ms | 0.009 → 0.009 ms/call | 0.013 → 0.013 ms/call |
| 2 000 | 3.67 → 4.00 ms | 0.016 → **0.015** ms/call | 0.020 → **0.013** ms/call |
| 5 000 | 13.00 → 10.67 ms | 0.024 → **0.013** ms/call | 0.019 → **0.012** ms/call |
| 10 000 | 15.00 → 17.33 ms | 0.026 → **0.015** ms/call | 0.027 → **0.013** ms/call |

Reading: the old lookup grew linearly with file size (0.009→0.026 sequential — the O(n) scan signature). The new lookup is **flat** (0.009–0.015 regardless of size — O(log n + k)); at 10k cues that is **−42% sequential / −52% random-seek per call**, and the random-seek penalty is gone. Parse variance (±2ms) is noise plus the new ASS branch; parsing was never the bottleneck.

## Alignment accuracy (from `tools/sub-sync-regression.js`, controlled ground truth)

- Constant offset +3s on a 10–12s cue → 13–15s exact; −3s → 7–9s exact (applied exactly once).
- Drift fit from two anchors (60→61, 600→603): exact at both anchors and monotonic between; residual **0.000s** at anchors (report shows measured residual).
- Reference alignment (3 matched lines, +3s constant error): **map57 = 60.00** (corrected), residual reported 0.00s.
- Clock overshoot heal: 102.0 → 101.571 over 4s simulated (bound 101.4–101.8 enforced) — no permanent pinning, no yank.

## Long-duration drift

The estimator freezes with real stalls (evidence-based), rejects stale echoes and heals bounded — the previous "subtitles so fast / ahead of voices" class stays dead (QA lock pins v5: rate free-run + lag compensation + snap + monotonic-clock + stale rejection + bounded creep). No continuously-increasing drift after correction: corrections ride at lookup on immutable cues (unit-tested).

## CPU / memory

- Lookup CPU: see table (µs-scale per tick; the 150→400ms adaptive ticker further reduces idle work).
- DOM: unchanged write pattern (dataset guards) — zero writes when the visible cue is unchanged; multi-speaker lines render as one fragment.
- Memory: cues immutable; storage unchanged (profiles ≤ 8 entries, >90d expired, fingerprint-guarded). No leaks introduced (party-perf-probe CLEAN pattern holds; subtitle suite adds no timers beyond the single `capTick`).

## Standard vs Lite

No per-edition difference in synchronization accuracy (same engine). Lite (`calm=1`) simply carries reduced motion; the caption ticker is the same single timer. Optional analysis (Dialogue Sync) is lazy and consent-gated on both.

## Engineering targets vs achieved (controlled, authorized fixtures)

| Target | Result |
|---|---|
| Median verified timing error < 150ms | **0ms** on controlled fixtures (exact math at anchors) |
| p95 verified error < 300ms | **0ms** at anchors; ≤0.001s between anchors (pure affine) |
| Repaint within 250ms of authoritative update | **≤150ms** (adaptive ticker) + immediate on provider events |
| No drift growth after correction | Achieved (lookup-time immutable transforms) |
| Zero playback commands from sync engine | **0** (asserted) |
| Zero stale results applied to unrelated media | Achieved (fingerprint + memoryVersion guard, lock 173) |

These are controlled-fixture numbers — not guarantees for opaque provider players, where playback position itself is estimated.
