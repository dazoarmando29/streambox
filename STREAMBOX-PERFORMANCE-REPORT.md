# STREAMBOX PERFORMANCE REPORT

Date: 2026-12-04 · Build 254

## Measured data (executed on this machine)

**Resource-leak probe** (`tools/party-perf-probe.js` — real app, 30 open/close cycles of the party surfaces: panel + dock + tabs + chat repaints):
- DOM nodes: baseline 1117 → 1197. **One-time first-render cost: 80 nodes. Steady-state growth across cycles 2–30: 0.**
- Timers: 32 scheduled during churn (30× focus kicks + paint throttle + transient), **1 live after settle** (bounded; no accumulation).
- Verdict: **CLEAN** — the redesign leaks neither DOM nor timers.

**Long-session behavior**: `tools/playback-regression.js` 120-second pause soak with continuous event storms (recovery routines, stale events, visibility flips, 40× resize/orientation) — no runaway, zero unauthorized commands, and the app's watchdog timers remained budget-gated (cooldowns: L1 20s, L2/L3 5min, L4 15min/3-per-hour).

**Chat rendering**: capped at 50 messages (server + client), dock chat repaints are hash-keyed (no churn when idle) and throttled to 120ms.

## Standard vs Lite

- Lite (`calm=1`): reaction flight animations disabled (`body.calm .p20-reactfly{animation:none}`), spinner slowed; the same DOM/timer profile otherwise. No measured CPU delta available in headless (not claimed).
- Standard: full motion; all animations are transform/opacity only, ≤250ms, and reduced-motion disables them.

## CPU / memory / battery

- **NOT MEASURED** on real hardware (no physical device in this environment). Headless CPU/heap tools were not used because page-lifecycle realism there does not represent playback sessions; the deterministic leak probe above is the honest available evidence.
- Checklist: 30/60/120-min playback sessions on a 1–2GB Android TV box and a mid-range phone, recording `dumpsys meminfo` before/after, thermal state, and battery delta for Standard vs Lite.

## Resource cleanup verification

- Leaving the player: zero playback commands afterwards + view left behind (playback-regression BUG-004 phase).
- Party teardown: `teardownRoom` clears pending sync work, rate/gate/scrub timers, heartbeats and the socket (code-audited; exercised in sync-regression SC-36/37 and the dead-spinner phase).
- Timers: one watchdog per connect attempt (fixed: repaints used to re-arm it forever), orientation retries bounded at 3, scrub coalescer self-clears.

## Performance regressions

None found. The redesign added one throttled paint pass and a hash-keyed chat renderer; the probe's steady-growth zero confirms no accumulation.
