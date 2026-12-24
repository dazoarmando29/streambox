# Engine 3.0 production failure — ROOT CAUSE (established before any rewrite)

Status: **VERIFIED FAIL** (reproduced on the deployed site, build 267, 2026-12-25)

## The reported symptom

Subtitles significantly out of sync with actual movie dialogue during real playback
(Avengers: Doomsday). Engine 3.0 passed every benchmark but delivered no improvement
in the product.

## What was actually measured (live, https://dazoarmando29.github.io/streambox/)

```
ENGINE_AUDIO_GATE_OPEN : false          <- subSync3Available() === false
hlsVideoCurrentSrc     : "(empty)"      <- the ONLY element the engine will tap
hlsShellDisplay        : "none"         <- the owned-<video> shell is not rendered
hlsSourceAssigned      : false          <- window._hlsSource is never assigned
playerIframeSrc        : (provider embed)
```

## Root cause

`subSync3Available()` (index.html ~18342) is:

```js
const v = document.getElementById("hlsVideo");
return !!(v && v.currentSrc && !v.error);
```

`<video id="hlsVideo">` lives only in the **dormant HLS shell** (`#hlsShell`,
index.html ~2231). The shell is fed exclusively by `window._hlsSource`, and a repo-wide
grep confirms **nothing ever assigns `window._hlsSource`** — the code comment itself says
"DORMANT: window._hlsSource stays null until a lawful source is wired".

Every one of the 14 mirrors (CineSrc, VidLink, VidFast, VidSrc, VsEmbed, AutoEmbed,
2Embed, YapGrid, VidAPI, VidCore, VidRift, VidZen, VidBolt, AniPM) plus the YouTube
trailer loads a **cross-origin `<iframe>`** (`#player`, index.html ~2199). No provider
yields a direct media URL to the page.

Therefore, during every real playback session:

1. `subSync3Available()` returns `false`
2. `subSync3Tick()` (index.html ~18604) sets `SUBSYNC3.state = "unavailable"` and logs
   `"Audio unavailable from this provider."`
3. No audio is ever captured, no window is ever analyzed, no correction is ever computed
4. Subtitles render from `subFile` (Wyzie -> TSDB -> BetaSeries, matched by **metadata only**)
   with whatever timing that arbitrary file happens to have

**Engine 3.0 is structurally dead code in production.** Its DSP never executes.

## Why the benchmarks passed anyway

`tools/subsync-audio-regression.js` (38/38) and `tools/subsync-audio-e2e.js` (21/21)
feed the DSP **directly** — synthesized WAV fixtures, or captured PCM blocks injected
into `SUBSYNC3.blocks` via `win.eval`. The e2e harness deliberately bypasses the
production capture path (documented at the time as "environment-adaptive s0 +
captured-block injection") precisely because headless Edge cannot drive
`MediaElementSource`. That choice tested the algorithm but **not the integration**,
and the integration is what is broken.

This is a test-coverage failure as much as an engineering one: there was no assertion
that "in a realistic provider session, the engine reaches the analyzing state".

## Secondary findings that also hurt real playback

- `paintCaps()` (index.html ~12080) renders StreamBox's overlay ONLY for
  `mirror === "cinesrc" || "vidbolt" || "anipm"`. Other mirrors show the iframe's own
  captions, which StreamBox cannot correct at all.
- `capNow()` is a **postMessage progress estimator** (`pState.cur`), not a media clock —
  provider pulses. It is usable, but it is not authoritative media time.
- Candidate subtitle files are chosen by **metadata + popularity only** (title/year),
  never verified against the actual release or cut. A different cut's file is seconds off
  by construction.
- `SUB.sync.verifiedBy === "user"` gives manual timing **permanent** priority, so a user who
  once nudged a track stops receiving automatic improvements forever (and that decision is
  persisted per fingerprint).

## What this means for Engine 4.0

Adding Whisper to the current integration would change **nothing** — there is no audio to
transcribe. The fix must be layered by what is actually reachable:

| Layer | Where | What it can do |
|---|---|---|
| Audio-reachable (owned `<video>`, `hlsLoad`, **native Media3 direct slot**) | real PCM | VAD + ASR + dialogue-vs-subtitle text match + segmented alignment |
| Audio-opaque (all 14 provider iframes) | **nothing** | cue-train alignment to a trusted timed reference, release/cut-aware file selection, piecewise correction, manual anchors, honest "Unsupported" |

Engine 4.0 therefore ships BOTH: real ASR where audio is lawfully reachable (and the
native app is the place where that is genuinely true), and a **reference/cue-train
alignment engine that works without audio** so the opaque providers — which is what the
user was actually watching — finally get corrected.

Nothing in Engine 3.0 is discarded: its VAD, enhancement, correlation, worker
architecture, immutable cues, fingerprint cache and cancellation are preserved and
reused wherever audio exists.
