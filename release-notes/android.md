StreamBox 3.22 — fullscreen is always landscape now. On every phone and tablet, including iPhone and iPad.

What's new
- When you go fullscreen on your phone or tablet, the player is ALWAYS landscape now — it never stays a portrait strip anymore. On Android it rotates and locks the screen like before. On iPhones and iPads (where no website is allowed to lock rotation — an iOS limitation) the player now turns ITSELF sideways: the picture is laid out landscape and shown across the screen, and a small "Turn your phone — landscape view" tip appears. Turn your phone and it's a full upright landscape player instantly — no waiting for the screen to rotate
- Double-tap seek keeps working in the sideways view too (left/right follow the video, not the screen)

Everything from 3.21/3.20 stays: hover-to-show controls in fullscreen, captions at the bottom on mobile that lift above the controls, one tap show / one tap minimize, double-tap ±10s/30s, and the Smart Subtitle & Audio Engine 2.0.

Verified: the deterministic player suite is now 39/39 (including: portrait fullscreen arms the sideways view, rotated seek zones hit the right sides, captions stay put under the rotation, real landscape stands it down, Android lock still requested on entry), QA gate green (locks 181+182), full battery green. Screenshots: 22-fullscreen-portrait-sideways / 23-fullscreen-portrait-landscape-view in test-artifacts/screenshots.

Honest notes
- A third-party player's own fullscreen button (inside the provider's frame) is still the provider's own fullscreen — we can't rotate what we can't see
- On iPhone/iPads the sideways view needs one turn of the device — that's the closest any website can get to "locked landscape" on iOS
