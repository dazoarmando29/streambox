The StreamBox Smart Subtitle & Audio Engine 2.0 - sharper timing, faster rendering, smarter matching.

What's fixed
- Frame-rate "corrections" could hijack genuine drift: when several standard ratios were equally close, the engine picked one at random and the anchors stopped fitting (residual error jumped to ~1.5s on long episodes). It now snaps to a frame-rate ONLY when the evidence is unambiguous - otherwise your anchors stay exact
- Captions could stay permanently early after a stall: the safety clamp that stopped captions from ever moving backward also froze temporary overshoots forever. The clock now heals back toward the truth gently (imperceptible speed) and still never yanks
- Late/out-of-order playback reports from the provider can no longer steer the clock (only a real seek moves it)
- The subtitle clock is now immune to device clock changes (monotonic timing), on web AND the native app
- Overlapping dialogue and multi-speaker lines no longer disappear (previously only the first line showed)
- Cue lookup is now instant regardless of file size (10,000-line files included) - about 2x faster in tests, and the caption timer idles lighter
- Smart Subtitles and the sync buttons were hidden behind the Paste-text box - they now live in a proper visible Synchronization section
- UTF-16 subtitle files now load (they used to parse as garbage) and ASS/SSA fansub files are supported, with style tags stripped safely
- Japanese, Korean, Chinese, Arabic and other non-English text now matches correctly in the chooser (the old matcher stripped everything but a-z)

What's new
- "Align to Reference File": got a correctly timed subtitle of the same language? Drop it in and your file aligns to it automatically - with a real residual error shown (and "different version" files are refused, never applied)
- Step buttons with 50ms / 100ms / 250ms / 500ms / 1s / 5s increments, plus Undo for every correction
- A Synchronization panel with honest status and a diagnostics disclosure showing the real applied offset, scale, segments, anchors and measured residual - no fake percentages anywhere
- Android TV: subtitle and sync controls now scale for the remote and the couch

Verified: 41/41 deterministic sync tests (timing math, parsing, encoding, rendering, security, clock), before/after benchmarks (lookup flat with file size), and the full battery stays green. Reports: SMART-SUBTITLE-AUDIO-ENGINE-2.0-AUDIT.md, SMART-SUBTITLE-AUDIO-BENCHMARK.md, SUBTITLE-AUDIO-COMPATIBILITY-MATRIX.md.

Honest limits
- Japanese/Korean audio compared against translated subtitles is never "matched" by text (translations are not transcripts) - use Sync This Line, a same-language reference, or remembered timing
- Dialogue/audio verification runs only where YOU configure a speech service, and nothing is recorded or uploaded otherwise
- Opaque third-party players can't expose real audio sync - stated as unsupported, never claimed
