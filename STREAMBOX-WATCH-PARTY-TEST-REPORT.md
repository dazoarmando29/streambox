# STREAMBOX WATCH PARTY TEST REPORT

Date: 2026-12-04 · Build 254 · Protocol: v2.1 (`welcome.proto: 2`) — deployed hub confirmed live.

## Synchronization scenarios (executed)

| Scenario | Suite | Result |
|---|---|---|
| WP-001 create/join (code, password, invalid, capacity, duplicate identity) | party-server 89/89 + sync-regression SC-01/02/34 | PASS |
| WP-002 synchronized start (readiness gate, staggered init) | sync-reliability suite (server) + party-e2e coordinated start | PASS |
| WP-003 host pause (all participants, frozen timeline, no recovery resume) | sync SC-05/06 + SC-26 + playback 120s soak | PASS — 2-min hold: zero unauthorized resumes |
| WP-004 host resume after extended pause | party-e2e + soak exit | PASS |
| WP-005 seek while playing (small/large/scrub bursts/delayed) | sync SC-07/09 | PASS — 10-scrub burst: seq strictly monotonic, final position wins |
| WP-006 seek while paused (no auto-resume) | sync SC-08 | PASS |
| WP-007 player replacement / server change | playback-regression recreate + WP-4 fix (re-land on room timeline) | PASS (automation); physical device runs open |
| WP-008 late join (playing/paused) | sync SC-03/04 | PASS — live timeline, frozen paused timeline |
| WP-009 buffering both policies | sync SC-40/41 | PASS — move mode: notice only; everyone mode: room hold |
| WP-010 interruption/reconnect | sync SC-23/24 + e2e socket-kill | PASS — same seat identity, paused preserved, <6s re-land |
| WP-011 host transfer | sync SC-33 (grace→sweep) + server tests | PASS |
| WP-012 content/episode changes | sync SC-29/30 | PASS — settles on latest authorized episode (anti-flap policy respected) |
| WP-013 guest permissions | sync SC-34 | PASS — server-side rejection |
| WP-014 leave/end | sync SC-32/36/37 | PASS — no ghost members |

## Measured drift & convergence (actual, this environment)

**Real-browser media layer** (tools/party-e2e.js — 2–4 real pages, real media clock, localhost):
- Steady-state drift over ~45s, 4 clients: **median 0.002s**; p95 and worst **within thresholds (<1.5s / <5s)** — engine-level, localhost.

**Protocol/transport layer** (tools/party-latency-matrix.js — real TCP delay proxy, real server, write→receive):

| Network profile | Play conv. | Pause conv. | Seek conv. | Seq monotonic | Final position |
|---|---|---|---|---|---|
| 20 ms | 77 ms | 78 ms | 77 ms | yes | authoritative |
| 100 ms | 233 ms | 232 ms | 231 ms | yes | authoritative |
| 250 ms | 543 ms | 530 ms | 544 ms | yes | authoritative |
| 500 ms | 1039 ms | 1038 ms | 1041 ms | yes | authoritative |
| 1000 ms | 2026 ms | 2032 ms | 2036 ms | yes | authoritative |
| 250 ms + jitter(±30%) | 590 ms | 574 ms | 637 ms | yes | authoritative |
| 500 ms + jitter(±30%) | 996 ms | 1086 ms | 1060 ms | yes | authoritative |

Interpretation: convergence ≈ round-trip + ~30ms server processing — the theoretical floor. **Targets: play/pause <1s at normal latency (≤250ms) → achieved 77–543ms ✓; seek <2s → achieved ✓; monotonic seq everywhere ✓; zero unauthorized resumes ✓ (soak); zero stale-session applies ✓ (seq guards); zero unbounded loops ✓ (cooldowns + budgets).**

## Protocol compatibility

- Deployed PartyHub: **v2.1 live** (probe: `welcome.proto: 2`, gate/hold/cohosts/perms/seq/sessionVersion present, intermission round-trip OK).
- Old client ↔ new server: **PASS** (SC-40/41 — missing sv accepted, legacy buffer action handled).
- New client ↔ old hub: gated on `welcome.proto` (pstate only on gen≥2) — **PASS by construction**, old-hub live test NOT AVAILABLE (no legacy hub deployed).
- Native ↔ web: parity suite 26/26 (session stamps, readiness, holds, seq).

## Cross-platform results

Same protocol, all automated clients are independent sockets/storage (not shared tabs). Hardware combos: see `STREAMBOX-PLATFORM-COMPATIBILITY-MATRIX.md` — phones/TVs/iOS **NOT TESTED** on hardware.

## Remaining limitations

- Field drift over real mobile networks and true cross-device combos: **not measured** (checklist).
- Frame-perfect sync on opaque third-party players: impossible (coordinated-only, labeled in UI).
- Different cuts (sub vs dub): approximate-only (cut-mismatch detection + honest copy).
- Artificial jitter/packet-loss beyond the ±30% jitter profile: not exercised; packet-loss resilience rides the reconnect path (tested separately).
