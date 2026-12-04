# SMART SUBTITLE & AUDIO ENGINE 2.0 — AUDIT

Date: 2026-12-05 · Build **255** / wrapper **3.20 (53)** · Source: `main` → `qa/subtitle-engine-20`

## Existing architecture (verified against source)

Layers (the brief's §7 model maps cleanly onto what exists):
- **A Media identity** — `subStorageKey()`/`subFingerprint()` (type/id/season/episode + release fingerprint = duration + mirror), `subParseRelease()` (release/edition tags).
- **B Track identity** — `subFile {name, lang, cues, pos, offset}`, `guessLang`, `koStandDown` (K-drama provider-track switching), AniPM/VidBolt track metadata via `currentMediaConfig()`.
- **C Compatibility** — `subEligible()`, `subScore()` (Smart Chooser: release 30/history 25/timing 20/plausibility 10/fps 5/quality 5/popularity 5 — popularity is a tiebreak, never proof), `subValidate/`subValidateRaw`.
- **D Timing alignment** — `subMapCore`/`subMapTime` (transform at lookup), `subCalOne` (Sync This Line), `subCalTwo` (2-anchor drift fit + frame-rate hints), `subBuildSegments` (piecewise, monotonic, ≤8), `subSyncNudge`.
- **E Playback clock** — `capNow()` estimator (now v5), `pState`, `_provMsgAt`, `window._capClock`.
- **F Rendering** — `paintCaps()` (now v2) + `capTick` + `applyCapStyle`.
- **G A/V monitoring** — StabilityGuard (app-owned media), provider-reported states; opaque providers = unobservable (reported as such).
- **H Memory** — `subSyncSave/Reset/Reevaluate`, `pruneSubCaches` (LRU-ish, 8 entries), `SUB.memoryVersion`.

Note: the brief's `_capAnchor` does **not exist** in the source (verified; the estimator uses `window._capClock`).

## Confirmed bugs (found in this audit, fixed)

| ID | Severity | Root cause | Fix |
|---|---|---|---|
| SS-01 | P1 (correctness) | **Frame-rate snap ambiguity**: the snap loop kept the LAST matching standard ratio, so a genuine 1.0037 drift was hijacked to 24000/23976 — the anchor fit broke and residual error jumped to ~1.5s at 600s | Snap only on a **unique** match within tolerance; ambiguous → exact fit wins (also matches "never assume frame-rate" §14) |
| SS-02 | P1 (correctness) | **Monotonic clamp pinned overshoots forever** (v4): a transient lag-EMA overshoot could never heal backward — captions stayed early until a seek | v5 bounded backward creep (≤15%/s toward measured truth) — proven by test (heals from 102→101.57 over 4s simulated, no yank) |
| SS-03 | P1 (correctness) | **Out-of-order provider messages** could steer the clock (a late old `timeupdate` pulls est) | Small backward steps without a seek are rejected as stale echoes |
| SS-04 | P2 (robustness) | **Wall-clock dependence**: `Date.now()` deltas in the estimator — a device clock change corrupts rate/lag math | All estimator deltas now run on `performance.now()` (monotonic) |
| SS-05 | P2 (rendering) | **Overlapping cues dropped**: `paintCaps` broke at first match — multi-speaker/overlap lines vanished | Binary-search + overlap collection (≤32 candidates) renders every active cue |
| SS-06 | P2 (performance) | **O(n) cue scan per tick** on sorted-then-scanned arrays (5k-10k cue files) | O(log n + k) binary search + adaptive single ticker (150ms near boundaries, 400ms quiet) |
| SS-07 | P2 (UI) | **Smart Subtitles + sync buttons hidden** inside the paste-text wrapper — essential controls unreachable without opening Paste text | Restructured into a visible SYNCHRONIZATION section (§32) |
| SS-08 | P2 (i18n) | `subFuzzyMatch` normalization stripped all non-ASCII — CJK/Korean/Arabic matching meaningless | Unicode-aware NFKC + `\p{L}\p{N}` preservation |
| SS-09 | P3 (imports) | UTF-16 subtitle files misread as UTF-8 (zero cues); ASS/SSA `Dialogue:` lines unparsed | `decodeSubBytes` (BOM-sniffed UTF-16LE/BE/UTF-8) + ASS/SSA dialogue parsing with `{\...}` override stripping and `\N` escapes |

## Suspected items audited and cleared

- `subMapCore`/`subMapTime`/`paintCaps`/`calOne`/`calTwo` mapping-direction consistency: **verified correct** — one convention (`corrected = scale×original + offset`, positive = later), applied exactly once at lookup, cues immutable, manual `subFile.offset` layering exactly once (unit-tested, incl. the brief's 10–12 → 13–15 example).
- Empty/malformed/oversized files: tolerated/dropped safely (tested), 10k-cue files parse fine.
- `subFetchGuard`: timeout 15s, 429 cooldown 5min, inflight dedupe, budget `SUB.dlCap` — intact (lock 172).

## Timing mathematics (§8)

Convention locked and tested (41 assertions in `tools/sub-sync-regression.js`): identity, +3s → 13–15, −3s → 7–9, sub-second, large, drift scale, frame-rate scale, segmented + manual interplay, applied-exactly-once, cues immutable, calibration single/double-anchor, absurd-anchor rejection.

## Playback clock (§9) — v5

Monotonic elapsed time; measured-rate EMA (wins over claimed rates); evidence-based stall freeze (sparse providers never freeze); message-gated smooth correction; transport-lag EMA capped 2s; snap on |innov|>2.5 (real seeks — backward seek snaps, tested); **stale/out-of-order rejection**; **bounded backward heal** (overshoot no longer pins); paused/seeking truth returns observed `cur`.

## Audio findings (§10)

- Application-owned media (owned `<video>`, HLS shell): platform pipeline provides A/V sync — no separate audio clock introduced (by design).
- Opaque provider players (AniPM megacloud, VidBolt, CineSrc…): **decoder-level A/V sync is not observable or repairable from the embed surface** — reported as UNSUPPORTED rather than claimed. The StabilityGuard audio-nudge (L2) exists for owned media and already respects intentional mute (`_userMuteIntent`).
- Silence is never treated as failure (house rule, preserved). No reload-on-unobservable-audio (preserved).

## AniPM compatibility (§4)

Application-side handling audited: episode/time events (`megacloud` channel), languagechange/track events feed `currentMediaConfig`; the party `mediaIntent` layer carries host audio/sub choices. The engine treats **translated EN/Filipino subs against JP audio as cross-language** — no text similarity is used for alignment (timing evidence + manual/anchors only); same-language matching (JP↔JP) is supported via the fixed Unicode `subFuzzyMatch`. Signs/on-screen text pass through as cues (kept, never stripped); ASS/SSA fansub styling blocks stripped safely. Opening/ending/recap differences = the segmented-correction domain (`subBuildSegments`). Status: **PASS (application-owned)** / provider internals UNSUPPORTED (honest).

## VidBolt K-drama compatibility (§5)

K-drama flow audited: `koStandDown` + `clearProviderCaptions` prevent double layers (lock 65); provider EN subs are the default with our chain as override. Korean text preservation tested (한국어 cue survives parse + render); no English-only matching applied to Korean (the `subFuzzyMatch` fix keeps Hangul). Rapid dialogue = cue-window + overlap handling. Episode-version memory guarded by fingerprint (never carried across episodes/versions — lock 173). Status: **PASS (application-owned)** / timing of provider-internal subs UNSUPPORTED.

## Implemented new features (§21/§22/§32)

- **Reference alignment**: "Align to Reference File" — same-language fuzzy matching (≥0.82), robust wide-baseline fit, honest "Reference Aligned (max residual X.XXs)" label (never "audio-verified"), incompatible references rejected without touching state, original file untouched. Tested end-to-end with a real `FileReader`.
- **Manual calibration**: step selector (50ms/100/250/500/1s/5s — the brief's exact ladder), Earlier/Later, Sync This Line Now, **Undo** (exact restore), Remember Correction, Reset.
- **Synchronization section** (visible, §32): status chip + real diagnostics (`offset`, `scale`, `segments`, `anchors`, `verification`, `residual`, clock source) — hidden behind a disclosure, no fabricated numbers.
- **Unicode-safe matching** (§19) and **encoding-safe imports** (§20).

## Security & privacy (§39)

Parsing treats all text as untrusted: tags stripped + `escapeHtml` at render (XSS probe-tested: `onerror`/`<script>`/`{\an8}` payloads render inert); imports are local-only; `subDialogueProbe` remains consent-gated to a user-configured speech service and captures nothing by default (audited: no mic, no auto-upload); sync memory stores correction numbers + fingerprints only — never subtitle contents.

## Changed files

`index.html` (clock v5, paintCaps v2, capTick, parseSubs v2 + decodeSubBytes, subFuzzyMatch unicode, subSyncNudge/subCalOne/subCalTwo undo hooks, SYNC section markup + subSyncPaint/subStep/subStepCycle/subSyncUndo/subRefAlign, TV settings scaling), `tools/qa.js` (clock lock re-anchored to v5; lock 173 re-anchored to the new Reset control), `tools/sub-bench.js` (NEW), `tools/sub-sync-regression.js` (NEW, 41 assertions), `tools/party20-shots.js` (settings captures), `test-artifacts/screenshots/` (19 captures incl. settings desktop/mobile/TV).

## Regression results

NEW `tools/sub-sync-regression.js` **41/41**; `tools/sub-bench.js` before/after (see benchmark report); full battery green: QA 0, playback 24/24, party-sync 18/18, party-ui 37/37, party-e2e 27/27, click 15/15, responsive 0.

## Player chrome & caption placement batch (2026-12-05, build 256)

Four player bugs reported on top of the engine work, all root-caused, fixed and locked (`tools/player-chrome-regression.js`, 29 assertions; QA lock 181):

| ID | Severity | Root cause | Fix |
|---|---|---|---|
| PC-01 | P1 (desktop) | **Hovering the picture never woke the controls in fullscreen**: the tap layer is `pointer-events:none` on fine pointers (so provider buttons stay clickable) and a cross-origin iframe swallows `mousemove` — the wake path only worked over the letterbox | `hud-off` catch: while the bar is hidden the layer CATCHES the mouse (move/click wakes); the moment the bar is up it is transparent again — provider buttons reachable either way |
| PC-02 | P2 (mobile) | **Captions defaulted to TOP on touch devices** (`DEF_SUBPOS = coarse ? "top" : "bottom"`) | Bottom everywhere + one-time migration of the old stored default (`posv:2` stamp — a user-chosen Top afterwards always wins) |
| PC-03 | P2 | `capFloat` wrote inline `bottom` for **every** position: top/center overlays got a second anchor, the box stretched, and the text painted at the TOP of it | Position-aware lift; top/center ride the CSS anchor only |
| PC-04 | P3 | Tap-dismiss grace (300ms) fired **inside** the 320ms double-tap window — a slow double-tap hid the bar mid-seek | Grace now 380ms (outlives the seek window); tested at exactly 300ms apart |
| PC-05 | P1 (mobile) | **Fullscreen could be a portrait strip**: iOS/iPadOS browsers never implement `screen.orientation.lock` (no page can rotation-lock them) — the Android lock + APK marker channels couldn't help there | **Always-landscape fullscreen**: while fullscreen is active on a portrait touch screen the player turns sideways itself (landscape layout rotated −90° into the portrait screen — `fsRotateSync()`), with content-following seek zones and a transform-safe caption lift; stands down the instant the viewport really is landscape. Evidence: `22-fullscreen-portrait-sideways.png` (sideways landscape player + hint) / `23-fullscreen-portrait-landscape-view.png` (upright after turning) |

Also hardened while hunting: the lift now clears **all** visible chrome in the caption band (control bar, Skip pill, Up Next card — measured geometry, 199/211/268px in the regression run), is clamped to 70% of the player height (a tall bar on a short landscape player can never push captions off the picture), and re-measures on resize/orientation and on position changes (no stale offset). Verified visually: `test-artifacts/screenshots/18..21-captions-*.png` (desktop + mobile, bar minimized vs bar up) and textually via the tool's `--verify` mode (`ov-bottom=` empty when minimized, `ov-bottom=147px` when the bar is up). The mobile tap grammar itself (one tap show / one tap minimize, double-tap left −10s / right +30s) was intact and is now pinned by tests.

## Remaining limitations

- Audio/dialogue-based verification (VAD/ASR) remains **UNSUPPORTED without a user-configured, consent-based service** — the Dialogue Sync button only runs where that exists; no fabricated speech detection.
- Cross-language auto-alignment (JP audio ↔ EN subs) is deliberately not attempted; use anchors or a same-language reference.
- Reference alignment is single-piecewise (scale+offset); genuine cuts still use the 3-anchor segmented path.
- Physical-device runs (iPhone/TV/low-end boxes, 30–120min sessions) — checklist, not claimed.
