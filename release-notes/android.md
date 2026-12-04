The StreamBox Stability Overhaul - your pause means pause, no more blank players, no more flicker.

What's fixed
- "I pause the video and it starts again by itself" - FIXED for good. Root cause: pause intent was only recorded on one of six provider paths, so on VidBolt/VidZen/VidCore/AniPM a deliberate pause looked to every watchdog like a stall - and the recovery ladder "helpfully" restarted playback 15-60 seconds later. Playback intent is now tracked centrally and EVERY recovery path (watchdogs, the StabilityGuard ladder, auto-hops, quality drops, reloads, gesture hooks) checks it first. If you paused, nothing in the app may resume until you press play. Verified: a 120-second soak test fires every recovery routine, stale provider events, resize/rotation storms and background flips at a paused video - zero resume commands. Pauses made inside a provider's own controls are now honored too, and a source that tries to restart itself gets one honest "kept your pause" and a bounded re-pause
- "Blank player with a cloud icon" (the provider's own error page) and endless loading - FIXED. Every load now arms a dead-man timer: if the server never starts the video, you get a clear "This server isn't responding" card with Retry, Try another server and Back - never a blank screen, never an endless spinner. Honest about what we know: the card distinguishes a fast connection (server's problem) from a slow one (network)
- "The player keeps expanding and shrinking on mobile" - FIXED. Root causes: an unbounded orientation-lock retry loop (every 500ms, forever, on any browser that refuses the lock) plus rapid double-taps toggling fullscreen twice and duplicate fullscreen events flapping cinema. Fullscreen is now one clean transition per press, events are coalesced, and orientation retries are bounded
- Watch Party sync stays exact: room commands now register as authorized intent (the only thing allowed to override your pause) and keep their direct sync path - party drift tests unchanged (median 0.002s)
- The "source keeps pausing itself" recovery still works: a server that flaps pause/play on its own still gets exactly one bounded recovery, because that is a struggling source - not a viewer

Quality
- New tools/playback-regression.js: 22 automated checks including the 120-second pause-hold soak, run against the real app in a real browser engine
- QA gate grew three new lock families (pause authority, blank-player honesty, fullscreen lifecycle) so none of this can silently regress
- Every existing suite re-run and green: QA 0 failures, click-test 15/15, responsive 0 failing screens, party-server 89/89, party E2E 27/27

Honest limits
- A pause made inside a provider's own controls is indistinguishable from that source pausing itself once; a single uncommanded pause is treated as your intent (that is the fix), and only a pause-play FLAP pattern still triggers recovery
- Deep device-level verification (1-2GB Android TV boxes, 60-120 minute sessions) still needs physical hardware and is listed as open in the stability audit
