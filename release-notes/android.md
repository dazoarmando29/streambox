The StreamBox Watch Party 2.0 - a cinematic social viewing experience, redesigned from the ground up.

What's fixed
- "I click Watch Party and just get a spinner - I can't even create a room" - FIXED. Two stacked bugs: a failed or rate-limited create/join used to leave the app stuck on "Connecting" forever (the error toast never cleared the connecting state), and the join door opened a lobby with no visible form. Now every attempt ends in a usable form: a failed attempt shows WHY with a "Back to lobby" button, every loading state has a Cancel, a hung connection converts to a clear error after 15 seconds (never an indefinite spinner), and each door (Create/Join) always shows its own form
- "The party panel is so full I can't see the buttons at the bottom and the top" - FIXED. The panel now sizes itself to your screen with its own scroll bar and a pinned header (the old sizing relied on a style the built stylesheet didn't contain, so the panel could grow past the window and clip both ends), the connecting/reconnecting notice replaces the form instead of stacking above it, and the lobby shows ONE card at a time - Create or Join - so every button is always reachable. Verified by test: the dialog provably fits the viewport at every size

What's new
- A dedicated Watch Party experience: a clear landing with Create and Join in one glance, plain-language setup (Watch Together waits for everyone; Keep Playing keeps things moving), one-tap resume for recent parties (your room code and name only - never passwords or chat), and a real waiting lobby with readiness states
- The viewing room now puts VIDEO FIRST: a collapsible social sidebar docks beside the picture on desktop (Chat / People / Room tabs, collapses to a slim rail), stacks neatly under it on phones, and becomes a remote-friendly overlay drawer on TV. Opening chat, switching tabs, reactions or resizing NEVER recreate the player and never send a single playback command - machine-verified
- A sync indicator that speaks human: Synced, Catching up, Waiting for everyone, Paused by host, Reconnecting, Limited sync and friends - with a green "Synced" that ONLY appears when measured drift supports it. Tap it for real diagnostics (latency, measured drift, room sequence) - honest "Unknown" wherever a value can't be measured
- People, upgraded: generated initials, host/guest roles, real readiness and buffering states, and a host action menu (co-host, remove - with confirmation) powered by the server's real permissions
- Chat, upgraded: grouped consecutive messages, timestamps, host badges, system messages, spoiler support kept, a New Messages pill instead of yanking you down while you read, and quick reactions (real protocol reactions, disable-able, and static on Lite/reduced-motion)
- Every loading and error state now says what is happening and what to do - no blank waits, no fake progress bars anywhere
- TV presentation: 10-foot typography, large remote targets, big room codes for phone joins

What was NOT changed
- Playback and sync engine ownership is untouched - the redesign is a presentation layer composed on the same single authority established by the reliability overhauls. All suites re-run green: 25/25 UI-contract, 18/18 sync matrix, 27/27 browser E2E, 22/22 player regression, 15/15 click, 0 responsive failures, QA 0 failures
- Chat, invites, passwords, permissions, policies, reactions, subtitles, Continue Watching, StabilityGuard and FluidMotion all preserved

Honest limits
- Physical-device runs (iPhone keyboard, TV D-pad sessions, 30-120min mixed-platform) are prepared as a checklist and not claimed as tested
- Players that cannot report their position show "Limited sync" / "Unknown" - never invented drift
- Before/after screenshots of the real interface (captured against a real local room with a real second participant) are in the project's party20-shots folder and the redesign report
