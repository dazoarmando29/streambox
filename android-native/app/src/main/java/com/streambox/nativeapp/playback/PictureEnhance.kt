package com.streambox.nativeapp.playback

import kotlin.math.pow

/** Smart Video Brightness & Night Scene Enhancement 1.0 - native engine.
 *
 *  WHY THIS IS NOT THE SAME AS THE WEB BUILD
 *  -----------------------------------------
 *  On the web the enhancement is an SVG tone curve applied to the provider
 *  IFRAME element, which the browser composites as an element - so it works
 *  on cross-origin embeds. The native app's existing "Crisp picture" pass
 *  injects CSS into the WebView page and its same-origin frames, but that
 *  CANNOT reach provider embeds: `window.frames[i].document` throws across
 *  origins (the same boundary the web has). Measured in the existing code at
 *  PlayerScreen.crispTo() - the catch is silent, so the filter simply never
 *  applies to a provider embed.
 *
 *  So the native path filters the WebView's RENDERED OUTPUT instead. That is
 *  a native View-level effect, which covers cross-origin iframes, video
 *  elements and provider controls alike - and, exactly like the web build, it
 *  is applied to the picture only: StreamBox's own Compose UI, menus, our
 *  captions and the TV bar are separate Views and are never touched.
 *
 *  THE GAMMA PROBLEM, STATED HONESTLY
 *  ----------------------------------
 *  A colour matrix is LINEAR, and a gamma/shadow-lift curve is not. So:
 *    - API 33+ : RuntimeShader with the exact tone curve (full engine)
 *    - API 31-32: RenderEffect.createColorFilterEffect with a colour matrix
 *                 (brightness/contrast/saturation - linear only)
 *    - below 31 : ColorMatrixColorFilter on a hardware layer (same linear set)
 *  Where the non-linear curve is unavailable the UI says so and the gamma and
 *  shadow-recovery controls are disabled rather than shipped as decoration.
 *  Device screen brightness is deliberately NEVER used for this - the brief
 *  requires the actual displayed video to improve, not the panel backlight.
 *
 *  House rules: pure and deterministic so it is fully unit-testable; Original
 *  restores unmodified rendering (no identity filter, no wasted GPU pass). */
object PictureEnhance {

    enum class Preset(val key: String, val label: String) {
        ORIGINAL("original", "Original"),
        AUTO("auto", "Smart Auto"),
        CINEMA("cinema", "Cinema Plus"),
        NIGHTVISION("nightvision", "Night Vision"),
        CAM("cam", "CAM Enhance"),
        MAXVIS("maxvis", "Maximum Visibility"),
        CUSTOM("custom", "Custom");

        companion object {
            fun fromKey(k: String?): Preset = entries.firstOrNull { it.key == k } ?: ORIGINAL
        }
    }

    /** A full parameter set. Every field has an explicit neutral value so
     *  "Original" can restore the source exactly. */
    data class Params(
        val brightness: Float = 1f,
        val contrast: Float = 1f,
        val gamma: Float = 1f,              // USER-FACING: higher = brighter
        val shadowRecovery: Float = 0f,
        val highlightProtection: Float = 0f,
        val saturation: Float = 1f,
        val temperature: Float = 0f,        // -1 cool .. +1 warm
    )

    fun preset(p: Preset): Params = when (p) {
        Preset.ORIGINAL -> Params()
        Preset.AUTO -> Params(
            contrast = 1.02f, gamma = 1.18f, shadowRecovery = 0.42f,
            highlightProtection = 0.55f, saturation = 1.02f,
        )
        Preset.CINEMA -> Params(
            contrast = 1.04f, gamma = 1.14f, shadowRecovery = 0.30f,
            highlightProtection = 0.75f,
        )
        Preset.NIGHTVISION -> Params(
            brightness = 1.03f, contrast = 1.05f, gamma = 1.55f,
            shadowRecovery = 0.72f, highlightProtection = 0.80f, saturation = 1.04f,
        )
        Preset.CAM -> Params(
            brightness = 1.02f, contrast = 1.08f, gamma = 1.40f,
            shadowRecovery = 0.62f, highlightProtection = 0.65f, saturation = 1.02f,
        )
        Preset.MAXVIS -> Params(
            brightness = 1.06f, contrast = 1.06f, gamma = 1.95f,
            shadowRecovery = 0.90f, highlightProtection = 0.70f, saturation = 1.06f,
        )
        Preset.CUSTOM -> Params()
    }

    /** Clamp every field into its documented range. Hostile input cannot
     *  produce a nonsense picture. */
    fun clamp(p: Params): Params = Params(
        brightness = p.brightness.coerceIn(0.5f, 2.5f),
        contrast = p.contrast.coerceIn(0.5f, 1.5f),
        gamma = p.gamma.coerceIn(0.5f, 2.5f),
        shadowRecovery = p.shadowRecovery.coerceIn(0f, 1f),
        highlightProtection = p.highlightProtection.coerceIn(0f, 1f),
        saturation = p.saturation.coerceIn(0f, 2f),
        temperature = p.temperature.coerceIn(-1f, 1f),
    )

    /** True when the set changes nothing. Used so Original REMOVES the effect
     *  instead of applying an identity filter (which still costs a GPU pass
     *  and can alter compositing). */
    fun isIdentity(p: Params): Boolean {
        val c = clamp(p)
        return kotlin.math.abs(c.brightness - 1f) < 1e-6f &&
            kotlin.math.abs(c.contrast - 1f) < 1e-6f &&
            kotlin.math.abs(c.gamma - 1f) < 1e-6f &&
            c.shadowRecovery < 1e-6f &&
            c.highlightProtection < 1e-6f &&
            kotlin.math.abs(c.saturation - 1f) < 1e-6f &&
            kotlin.math.abs(c.temperature) < 1e-6f
    }

    /** Scale every deviation from neutral by [strength] (0..1) - the single
     *  "enhancement strength" control. */
    fun withStrength(p: Params, strength: Float): Params {
        val s = strength.coerceIn(0f, 1f)
        fun lerp(from: Float, to: Float) = from + (to - from) * s
        return clamp(
            Params(
                brightness = lerp(1f, p.brightness),
                contrast = lerp(1f, p.contrast),
                gamma = lerp(1f, p.gamma),
                shadowRecovery = p.shadowRecovery * s,
                highlightProtection = p.highlightProtection * s,
                saturation = lerp(1f, p.saturation),
                temperature = p.temperature * s,
            )
        )
    }

    /* ================== the tone curve ==================
       Same maths as the web build's venhance1.js, deliberately: one
       definition of "brighter" across the product. The web version's tests
       caught two real bugs in this curve and both fixes are carried here:

       1. the shadow-recovery toe used to be maximum exactly at black and
          rendered pure black at 30% grey on Night Vision ("excessive gray
          blacks" - forbidden). It is now 0 at black, rises fast through the
          deep shadows and fades by the midtones.
       2. the curve must stay monotonic, or tones invert and the picture
          looks solarised. */

    /** [points] control points of the luminance transfer curve over [0,1]. */
    fun toneCurve(p: Params, points: Int = 17): FloatArray {
        val n = points.coerceIn(5, 65)
        val c = clamp(p)
        val exp = 1f / c.gamma.coerceAtLeast(0.01f)
        val out = FloatArray(n)
        for (i in 0 until n) {
            val x = i.toFloat() / (n - 1)
            // 1. gamma bend - the main shadow-lifting term
            var y = x.toDouble().pow(exp.toDouble()).toFloat()
            // 2. shadow recovery: lifts DARK DETAIL, 0 at pure black
            if (c.shadowRecovery > 0f) {
                val toe = x.toDouble().pow(0.45) * (1.0 - x).pow(2.5)
                y += c.shadowRecovery * 0.55f * toe.toFloat() * (1f - y)
            }
            // 3. highlight protection: soft knee so lamps/flames/flashlights
            //    keep their detail and are never clipped
            if (c.highlightProtection > 0f) {
                val shoulder = x.toDouble().pow(3.2)
                y += c.highlightProtection * shoulder.toFloat() * (x - y)
            }
            out[i] = y.coerceIn(0f, 1f)
        }
        for (i in 1 until n) if (out[i] < out[i - 1]) out[i] = out[i - 1]
        return out
    }

    /** Evaluate the curve at x (linear interpolation between control points). */
    fun applyCurve(x: Float, curve: FloatArray): Float {
        val c = if (curve.isEmpty()) toneCurve(Params()) else curve
        val n = c.size
        val t = x.coerceIn(0f, 1f) * (n - 1)
        val i = kotlin.math.floor(t.toDouble()).toInt()
        val f = t - i
        if (i >= n - 1) return c[n - 1]
        return c[i] * (1 - f) + c[i + 1] * f
    }

    /** THE gamma convention, in one place, so the UI can never contradict the
     *  maths: the user-facing control is "higher = brighter". */
    const val GAMMA_NOTE = "higher = brighter"

    /* ================== colour matrix (linear controls) ==================
       Android's ColorMatrix is a 4x5 LINEAR transform, so it can express
       brightness, contrast and saturation but NOT the gamma/shadow curve.
       On API 31-32 and below this is what runs, and the UI says gamma and
       shadow recovery are unavailable rather than pretending otherwise. */

    /** A 4x5 colour matrix (row-major) for brightness/contrast/saturation/
     *  temperature. Returns null when the set is an identity. */
    fun colorMatrix(p: Params): FloatArray? {
        val c = clamp(p)
        if (isIdentity(c)) return null
        val b = c.brightness
        val ct = c.contrast
        val s = c.saturation
        val t = c.temperature
        // contrast pivots around mid-grey so it does not shift exposure
        val tOff = (1f - ct) * 0.5f
        val r = (1f + 0.16f * t) * b * ct
        val g = b * ct
        val bl = (1f - 0.16f * t) * b * ct
        val m = FloatArray(20)
        // luminance coefficients for the saturation term (Rec.709)
        val lr = 0.2126f; val lg = 0.7152f; val lb = 0.0722f
        val sr = (1f - s) * lr; val sg = (1f - s) * lg; val sb = (1f - s) * lb
        // R' = r*(sr*R + sg*G + sb*B + s*R) + tOff   (same shape per channel)
        m[0] = r * (sr + s); m[1] = r * sg; m[2] = r * sb; m[3] = 0f; m[4] = tOff
        m[5] = g * sr; m[6] = g * (sg + s); m[7] = g * sb; m[8] = 0f; m[9] = tOff
        m[10] = bl * sr; m[11] = bl * sg; m[12] = bl * (sb + s); m[13] = 0f; m[14] = tOff
        m[15] = 0f; m[16] = 0f; m[17] = 0f; m[18] = 1f; m[19] = 0f
        return m
    }

    /** True when this device can run the NON-LINEAR tone curve (gamma +
     *  shadow recovery). Below API 33 the matrix path is used instead. */
    fun curveSupported(sdkInt: Int): Boolean = sdkInt >= 33

    /** Honest, user-facing description of what this device can do. Never
     *  claims a capability it does not have. */
    fun compatNote(sdkInt: Int): String =
        if (curveSupported(sdkInt)) {
            "Full enhancement on this device: gamma and shadow recovery are applied as a real tone curve to the picture."
        } else {
            "This Android version applies brightness, contrast and saturation to the picture. Gamma and shadow recovery need Android 13+ and are disabled here - they are not silently ignored."
        }

    /** AGSL source for the tone curve on API 33+. The curve is baked into a
     *  32-entry uniform array so the shader and [toneCurve] share exactly one
     *  definition of the curve. */
    fun shaderSource(p: Params): String {
        val curve = toneCurve(p, 32)
        val sb = StringBuilder()
        sb.append("uniform shader inputShader;\n")
        sb.append("uniform float curve[32];\n")
        sb.append("uniform float brightness;\n")
        sb.append("uniform float contrast;\n")
        sb.append("uniform float saturation;\n")
        sb.append("half4 main(float2 p) {\n")
        sb.append("  half4 c = inputShader.eval(p);\n")
        sb.append("  float3 rgb = float3(c.rgb);\n")
        sb.append("  float l = dot(rgb, float3(0.2126, 0.7152, 0.0722));\n")
        sb.append("  float idx = clamp(l, 0.0, 1.0) * 31.0;\n")
        sb.append("  int i0 = int(floor(idx));\n")
        sb.append("  float f = idx - float(i0);\n")
        sb.append("  int i1 = min(i0 + 1, 31);\n")
        sb.append("  float lum = mix(curve[i0], curve[i1], f);\n")
        sb.append("  float scale = (l > 0.0001) ? (lum / l) : 1.0;\n")
        sb.append("  rgb *= scale;\n")
        sb.append("  rgb = (rgb - 0.5) * contrast + 0.5;\n")
        sb.append("  float g = dot(rgb, float3(0.2126, 0.7152, 0.0722));\n")
        sb.append("  rgb = mix(float3(g), rgb, saturation);\n")
        sb.append("  rgb *= brightness;\n")
        sb.append("  return half4(clamp(rgb, 0.0, 1.0), c.a);\n")
        sb.append("}\n")
        // the curve values themselves are uploaded as a uniform array by the
        // caller, so this source is fixed and small - it compiles once and
        // is cheap per frame.
        return sb.toString()
    }
}
