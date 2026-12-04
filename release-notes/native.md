The StreamBox Watch Party Reliability Update - everyone hears every command, and your player finally reports back.

What's fixed
- "Host pause doesn't pause my phone" - FIXED. Root cause: the room sends TWO content events per coordinated episode start, and the app counted BOTH, running its session stamp one ahead of the server. Every play/pause/seek it sent was then rejected as belonging to the previous episode - silently. The session stamp is now adopted from the server (web parity), so every command lands
- Readiness and buffering reporting (the November 23 gap): the app now reports Loading / Ready / Playing / Paused / Buffering on the party channel, so coordinated starts wait for it properly instead of falling back to the deadline path - "participants start at different times" improves across mixed device speeds
- A delayed scheduled start can never override a newer host pause anymore (the pause cancels the pending start, web parity)
- Drift correction is safer: it never touches a paused player (no more surprise resumes), never seeks into credits, and always restores playback rate
- If the server ever rejects a command as stale, the app now re-syncs from the authoritative room state instead of drifting apart

Server-side (Cloudflare PartyHub)
- Parity with the Node reference server: disconnected participants show as disconnected (not stuck "loading"), long room passwords work consistently on reconnect, replaced ghost connections are properly closed, and join/reattach refreshes room liveness
- The stale November 5 build bundle in the repository was removed (it contained a Worker build that could never receive messages - it was never deployed, and now it cannot be)

Verified: backend parity suite 26/26, native QA 0 failures (new lock 98 pins all of the above), APK BUILD SUCCESSFUL. Cross-platform sync tests: 18/18 protocol scenarios + 27/27 real-browser E2E on the web track.

Honest limits
- Players that expose no pause/seek API (VidRift, and any "own player" server) remain coordinated-start-only - the app says so instead of pretending
- Cross-device drift over real mobile networks still needs field measurement; controlled tests measure sub-second convergence
