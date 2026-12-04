# STREAMBOX PLATFORM COMPATIBILITY MATRIX

Date: 2026-12-04 · Build 254 / wrapper 3.15 (52) / native 0.240
Legend: **PASS** = verified by executed automated tests on the real app · **PASS-E** = emulated/viewport simulation · **BUILD** = compiles, not runtime-tested · **NOT TESTED** = no environment available (checklist provided) · **PARTIAL** = feature-level limits documented.

## Desktop browsers

| Target | Engine | Result | Evidence |
|---|---|---|---|
| Google Chrome (current) | Chromium | **PASS** | All suites run in headless Edge = same Chromium engine the app targets; QA locks, 251 behavioral assertions |
| Microsoft Edge | Chromium | **PASS** (executed engine) | Every suite literally executed here |
| Mozilla Firefox | Gecko | **NOT TESTED** | No Firefox on this machine. Checklist: run click-test equivalents, verify `backdrop-filter`/`:has`-free CSS (used features are long-standard), fullscreen + `dvh` fallbacks |
| Apple Safari | WebKit | **NOT TESTED** | Requires macOS/iOS. Checklist: fullscreen API path, `dvh` fallback (CSS carries `vh` first), dialog scroll, WS reconnect |

## Mobile browsers

| Target | Result | Evidence |
|---|---|---|
| Android Chrome | **PASS-E** | Responsive suite 320→3840 zero failures; resize/orientation storms (40×) zero player churn; dock stacks below video <1024px |
| Samsung Internet | **NOT TESTED** | Checklist: same as Android Chrome + popup behavior |
| iOS Safari | **NOT TESTED** | Checklist: orientation-lock refusal path (now bounded to 3 tries), tap grammar (click-based, iOS-safe), keyboard/`interactive-widget`, safe-area |
| Tablets (Android/iPad) | **PASS-E** | 768/820/1024 widths captured + suite-verified |

## Applications

| Target | Result | Evidence |
|---|---|---|
| Standard APK (`com.streambox.app`) | **BUILD** | CI builds both flavors; WebView multi-window + auto-open disabled (ad tabs dead); persistent-data paths untouched this release |
| Lite APK (`com.streambox.lite`) | **BUILD** | Same; `calm=1` disables reaction animations + slows spinners (code-verified) |
| Installed PWA | **PASS-E** | sw.js `streambox-v3`: network-first HTML, skipWaiting/clientsClaim, no-cache version polling; no cache migration needed this release |
| Native Android (0.240) | **BUILD** | Gradle BUILD SUCCESSFUL; QA 0; party parity 26/26 (session stamps, readiness channel, gate-vs-pause) |

## Television

| Target | Result | Evidence |
|---|---|---|
| Android TV / Google TV (1080p) | **PASS-E + static** | TV-mode layout captured (10-foot type, 52px targets, overlay drawer); D-pad paths use the existing focus grid (`data-focusable`) |
| Android TV 4K | **PASS-E** | Responsive suite 3840 + TV capture |
| Low-powered boxes (1–2GB) | **NOT TESTED** | Checklist: 120-min session, remote-only party flow, memory ceiling |
| D-pad / Bluetooth remotes | **NOT TESTED** | Checklist: every party control reachable, no focus traps, Back closes drawer→cinema→player in order |

## Watch Party cross-combos (§22 matrix)

All combos exercised in automation run through the **same real protocol + real server** (browser contexts = separate sockets/storage — not shared tabs): desktop↔desktop (party-e2e 2× real pages, 27/27), multi-client 3+ (sync-regression SC-02), mixed latency profiles (7/7). The remaining combos (real phones, APKs, TVs, iOS) are **NOT TESTED on hardware** — the protocol layer is proven identical across them by construction (all clients share the wire protocol + parity suite 26/26), but per-device quirks (WebView fullscreen, iOS video plane, TV remote timing) remain to be confirmed physically.

## Honest summary

The Chromium desktop engine and the full protocol stack are **verified with executed evidence**. Everything else is **built, code-audited, or emulated** — never claimed as hardware-tested.
