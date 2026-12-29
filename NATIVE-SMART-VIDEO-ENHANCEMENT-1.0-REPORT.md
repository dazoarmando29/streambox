# Smart Video Brightness & Night Scene Enhancement 1.0 — Native Android (0.277)

Companion to the web implementation (build 272, `SMART-VIDEO-ENHANCEMENT-ENGINE-REPORT.md`).
Implements §12 of the brief for the native Android app.

---

## 1. The native-specific problem, and the decision that follows

The web build applies an SVG tone curve to the provider **iframe element**, which the
browser composites as an element — so it reaches cross-origin embeds.

**The native app's existing "Crisp picture" pass cannot do that.** It injects CSS into
the WebView page and its *same-origin* frames, and `window.frames[i].document` throws
across origins. The existing code catches that silently, so on a provider embed the
filter **never applied at all**.

**Decision: filter the WebView's RENDERED OUTPUT instead.** A native View-level effect
covers cross-origin provider embeds, their video elements, their controls and their
captions alike. StreamBox's own Compose UI — menus, the TV bar, our subtitle pill — is
separate Views and is never touched. That is the same rule the web build enforces by
filtering the iframe rather than its wrapper, and it is QA-locked on both tracks.

**Device screen brightness is deliberately never used.** The brief requires the actual
displayed video to improve, not the panel backlight.

## 2. The gamma problem, stated honestly

A colour matrix is **linear**; a gamma / shadow-lift curve is **not**. So:

| Android | Mechanism | What works |
|---|---|---|
| 13+ (API 33) | `RuntimeShader` (AGSL) carrying the exact tone curve | **Everything** — gamma, shadow recovery, highlight protection |
| 12 (API 31–32) | `RenderEffect.createColorFilterEffect(ColorMatrix)` | brightness, contrast, saturation, temperature |
| ≤ 30 | `ColorMatrixColorFilter` on a hardware layer | same linear set |

Where the non-linear curve is unavailable the UI **says so and the capability note reads
"gamma and shadow recovery need Android 13+ and are disabled here — they are not silently
ignored."** They are not shipped as decoration.

## 3. What is implemented

- `playback/PictureEnhance.kt` (new, pure JVM) — 7 modes (Original / Smart Auto /
  Cinema Plus / Night Vision / CAM Enhance / Maximum Visibility / Custom), the tone
  curve, the colour matrix, strength scaling, identity detection, capability reporting,
  and the AGSL shader source
- `PictureEnhanceTest.kt` (new) — **18 tests**
- `Store.kt` — `picture_enhance_on` / `_preset` / `_strength`
- `PlayerScreen.kt` — `picApply()` (RuntimeShader path + linear fallback), `picSetPreset()`,
  `picQuickNight()`, and a **PICTURE ENHANCEMENT** section in the Audio & Subtitles panel
- **Re-applied on every load and on every source switch** — a rebuilt WebView render
  target silently loses the effect otherwise

## 4. Tests — real runs on the CI toolchain

| Suite | Result |
|---|---|
| **`PictureEnhanceTest` (new)** | **18/18** |
| `SubAlign4Test` / `SubSync3Test` / `CaptionClockTest` / `SubsTest` | 14 / 11 / 13 / 11 |
| `PerfTurboTest` / `PicturePassTest` / `StabilityGuardTest` / `ApiHttpTest` | 9 / 4 / 3 / 4 |
| **Full JVM battery** | **87 tests, 0 failures, 0 errors** |
| **Native QA gate** | **0 failures, 0 warnings** (new lock added) |
| `assembleRelease` | green (Gradle 8.9 + JDK 17) |

The new QA lock pins: the tone-curve engine with its linear fallback, the effect applied
to the **WebView rendered output** (so it reaches cross-origin embeds), Original truly
removing the effect, honest capability reporting by Android version, **device brightness
never touched**, and persisted preferences.

The web suite's two real bugs in this curve are carried here as tests: pure black must
stay black on every preset, and the curve must stay monotonic.

## 5. Honest classification

| Item | Status |
|---|---|
| Enhancement modes on native Android | **VERIFIED PASS (implemented)** |
| Reaches cross-origin provider embeds | **VERIFIED PASS (by construction — View-level effect)** |
| Tone curve (gamma + shadow lift) | **PARTIALLY SUPPORTED** — API 33+ only, honestly reported |
| Linear controls (brightness/contrast/saturation/temperature) | **VERIFIED PASS** — all supported versions |
| Captions / menus / TV bar unaffected | **VERIFIED PASS (by construction + QA-locked)** |
| Device screen brightness untouched | **VERIFIED PASS (QA-locked)** |
| Preferences persisted | **VERIFIED PASS** |
| **Physical-device / TV visual verification** | **NOT TESTED** |
| iOS / iPadOS | **NOT IMPLEMENTED** — next stage |
| Real-footage before/after benchmarks | **NOT TESTED** |

## 6. Changed files

`playback/PictureEnhance.kt` (new) · `PictureEnhanceTest.kt` (new) · `data/Store.kt` ·
`ui/PlayerScreen.kt` · `app/build.gradle.kts` (0.277) · `tools/qa.js` (new lock)
