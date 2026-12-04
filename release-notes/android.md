The StreamBox Watch Party Reliability Update - your pause is law, your scrubs are smooth, and switching servers keeps the party.

What's fixed
- "Host pause doesn't pause everyone" and "playback resumes after being paused" - FIXED. Guests without control permission now follow the room's pause (compliance is not a control privilege - the old check left them playing forever), and the quiet 900ms "confirmation" nudge can no longer resurrect playback over a newer pause YOU just pressed. Pause also cancels any pending scheduled start - a delayed start can never override a newer host pause
- "Dragging the timeline causes inconsistent positions" - FIXED. Scrubs now coalesce: one command on the first movement and one with your final position - no more flooding the server with 30 intermediate timestamps
- "Switching streaming servers creates synchronization problems" - FIXED. A replaced player re-lands on the room timeline from the latest authoritative state (and re-announces its readiness) instead of drifting until the next event
- Drift corrections never touch a paused player anymore - watching at your own pause is respected until the room (or you) says otherwise
- The Node party server is now exception-safe like the edge Worker: one malformed message can never take down a session

Verified live against the real server: 18/18 sync-matrix scenarios (join/late-join/seek/scrub bursts/rapid play-pause-play/duplicates/out-of-order/host departure/promotion/reconnect identity/episode transitions/legacy clients/wait-for-everyone holds) + 27/27 real-browser E2E + 89/89 server unit tests + the 22-scenario player regression suite. Play/pause convergence measured at ~30-125ms in controlled tests.

Honest limits
- Players with no pause/seek API (VidRift and "own player" servers) are coordinated-start-only - the UI says so instead of faking sync
- "Keep Party Moving" is still the default (a buffering friend gets a notice, not a room pause); "Wait for Everyone" pauses the room when someone buffers - both policies tested
- Frame-perfect sync over uncontrolled mobile networks is not promiseable; the achievable target on controllable players is sub-second steady-state, measured in the field
