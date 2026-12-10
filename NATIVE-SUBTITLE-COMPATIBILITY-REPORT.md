# Native Subtitle Compatibility Report (0.273)

**Trigger:** three real-hardware reports in one message:
1. `{\an7}` (and friends) render literally in subtitles — "a lot like that … make it compatible to all servers"
2. ani.pm anime subtitles "seem kinda fast"
3. VidBolt K-drama subtitles "kinda fast" too — and "make it like our cinesrc subtitles, the auto match subtitles"

## Root causes (all three have one shape)

The subtitle pipeline had two doors, and the messy one was the default on
exactly the servers you named:

| What you saw | Why |
|---|---|
| `{\an7}Kuro (black)` on screen | Provider track files are ASS-derived: SRT conversions keep `{\an7}`/`{\i1}`/`{\k20}` override codes in the text. The native parser stripped `<html>` tags but **not** ASS override blocks — so they rendered literally. (The web parser already stripped them; native lagged behind.) |
| Anime subs "kinda fast" | Anime fansub tracks are often whole `.ass` files. The native parser was SRT/VTT-only (`-->` pattern), so `.ass` parsed to **zero cues** and playback fell back to the provider's in-frame captions — their player's clock, which lands a beat early. |
| K-drama subs "kinda fast" | K-dramas were **excluded** from the auto-matched chain by the old 0.64 rule ("our chain never auto-loads over them") and rode VidBolt's in-frame English track — same early clock, same raw-tag risk. |
| CineSrc subs were good | CineSrc uses the chain: duration-validated files + our caption clock (the v5 estimator) + our styled overlay. That is the experience you asked for everywhere. |

## What changed

1. **One clean pipeline for every server** (`api/Subs.kt`):
   - `cleanText()` — ASS/SSA override blocks (`{\an7}`, `{\pos(x,y)}`, `{\k20}`…)
     never render; `\N`/`\n` become real line breaks; `\h` becomes a space;
     stray `\code`s and HTML tags vanish. Idempotent. Applied at parse time,
     so the overlay only ever sees clean text.
   - Real **ASS/SSA support**: `Dialogue:` lines parse with correct
     **centisecond** timing (`0:00:01.50` = 1.50s — never 0.050s), the
     `Format:` line may reorder columns, `Comment:` lines never pollute cues.
2. **Chain-first subtitles on every subbed server** (the CineSrc treatment,
   `ui/PlayerScreen.kt`):
   - anime (ani.pm) and K-dramas (VidBolt) now **auto-match the Wyzie/TSDB/
     BetaSeries chain** with the same duration-validated smart pick (max 3
     candidates, popularity only tie-breaks) — this is the direct fix for
     "kinda fast": a file timed for a different cut (the "one step faster"
     class) is rejected against the real video duration before it ever shows.
   - The provider's own tracks became the **documented fallback**, one single
     door: the fallback watcher speaks only after `subsChainTried` (the chain
     had its turn) and only while `subsAutoDone` is clear (no user choice).
     It loads the provider's file URL through the same clean parser; if no
     fetchable file exists, the embed's in-frame caption stands (never
     invented over).
   - A **tap silences all auto-picks** (Subs sheet rows / local files set
     `subsAutoDone`/`koManual`).
   - **Dubs keep the embed's own captioning** (the 0.35 Faulconer rule, kept
     for dubs only): a chain file timed to the original audio would show
     lines the dub never speaks. Subbed content auto-matches everywhere.
   - The K-drama **Tagalog audio default is untouched** (chain loads never
     stand it down — `manual` semantics split from real user picks).
   - The Subs sheet now searches the chain for K-dramas too (the old
     "not our chain" gate is gone); provider tracks stay listed one tap away.

## Regression coverage
- **New `SubsTest` (11 tests)**: the reported `{\an7}` case verbatim, override
  blocks/escapes/HTML tags, idempotence, SRT-with-leftovers, SRT timing
  regression, ASS centisecond timing (`.50` = 0.50s, the "kinda fast" class),
  `Format:` column reordering, `Comment:` hygiene, VTT, and
  usable/quality reading the same clean cues.
- **JVM total: 44/44** (CaptionClock 13, SubsTest 11, PerfTurbo 9, ApiHttp 4,
  PicturePass 4, StabilityGuard 3).
- **QA gate 0 failures**: lock 56 **re-anchored deliberately** (the old
  "our chain stays off for K-dramas" pins described the exact policy this
  report replaces) and **strengthened** (chain-first + single-door fallback +
  dub guard + user-choice silencing + Tagalog audio kept); **new lock 100**
  pins the clean pipeline + ASS parsing + the regression suite.
- Watch Party parity 26/26; `assembleRelease` green.

## Web parity
No web change needed — the website's `parseSubs` already strips `{\...}`
override blocks, ASS escapes and HTML tags, and parses `Dialogue:` lines
(index.html ~11330–11356). The native parser now matches it; the house
"web engine parity" rule holds in the direction it always does.

## Honest limits
- The in-frame fallback (provider track with no fetchable file) still renders
  in the provider's player with the provider's clock — that timing is theirs
  and cannot be corrected from outside the embed. The chain-first default
  means this is now the rare path, not the everyday one.
- Timing verification on the physical TV is yours to confirm: play one anime
  episode on ani.pm and one K-drama on VidBolt and listen — if a chain file
  still leads or lags by a constant, one tap on **Sync This Line** fixes it
  per title and remembers it (that mechanism is unchanged and now applies to
  these servers too).

## Rollback
Install `native-v0.272` (same signing identity; settings/history survive
Android backup).
