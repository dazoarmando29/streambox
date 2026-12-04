The StreamBox Subtitle Clock v5 (native) - captions that heal, never yank.

What's fixed
- Captions could stay permanently early after a playback stall: the safety clamp that prevented backward jumps also froze temporary overshoots forever. The clock now heals back toward the truth at an imperceptible speed, and still never yanks
- Late or out-of-order playback reports from the provider can no longer pull your captions around - only a real seek moves the timeline
- The caption clock now runs on the device's monotonic timer - a clock change (NTP correction, manual time) can no longer corrupt subtitle timing

Verified: native QA gate green (the clock parity lock now pins all three guarantees on both platforms), parity suite 26/26, APK BUILD SUCCESSFUL. The web engine received the matching v5 plus the full Smart Subtitle 2.0 upgrade (reference alignment, undo, unicode matching, faster rendering) - those UI features reach the native panels in a follow-up release.

Honest limits
- Provider-internal burned-in subtitles remain the provider's own (never claimed otherwise)
