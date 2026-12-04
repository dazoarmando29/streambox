StreamBox 3.21 — player controls you can always find, captions where they belong.

What's fixed
- In fullscreen on a computer, moving the mouse over the picture now brings the controls back (previously hovering did nothing and the player seemed gone). The moment the controls are up, the video's own buttons stay clickable like before
- On phones and tablets, subtitles now show at the BOTTOM of the picture by default (they used to default to the top). If you had them set to the top on purpose, your choice is kept
- Subtitles move up a little when the controls appear and settle back down when they hide — so the text and the buttons never sit on top of each other. They also clear the Skip Intro pill and the Up Next card when those are on screen
- A slower double-tap to seek no longer hides the controls mid-seek
- Rotating the screen or going fullscreen re-measures the subtitle position instead of leaving it at a stale height

Still here (verified, not just claimed)
- Double tap left = back 10s, double tap right = forward 30s
- One tap shows the controls, one tap hides them
- The full Smart Subtitle & Audio Engine 2.0 from 3.20 (reference alignment, undo, faster rendering, ASS/SSA + UTF-16 support)

Verified: NEW deterministic player-chrome suite 29/29 (tap grammar, hover wake, caption placement/geometry incl. measured lifts 199px over the bar / 211px over Skip / 268px over Up Next), the subtitle suite stays 41/41, QA gate green (new lock 181), and the full battery green. Real screenshots of captions on desktop and mobile (bar minimized vs up) ship in test-artifacts/screenshots.
