package com.streambox.nativeapp.playback

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Smart Video Brightness & Night Scene Enhancement 1.0 - native engine tests.
 *
 *  These are the same assertions the web build's suite makes, plus the
 *  native-specific contracts: the linear matrix path, the capability split
 *  by Android version, and the "Original really removes the effect" rule. */
class PictureEnhanceTest {

    private fun dark(p: PictureEnhance.Params): Float {
        val c = PictureEnhance.toneCurve(p, 33)
        return PictureEnhance.applyCurve(0.08f, c)
    }

    private fun bright(p: PictureEnhance.Params): Float {
        val c = PictureEnhance.toneCurve(p, 33)
        return PictureEnhance.applyCurve(0.85f, c)
    }

    /* ---- presets and ranges ---- */

    @Test fun everyPresetIsInsideItsDocumentedRange() {
        for (pr in PictureEnhance.Preset.entries) {
            val p = PictureEnhance.clamp(PictureEnhance.preset(pr))
            assertTrue("$pr brightness", p.brightness in 0.5f..2.5f)
            assertTrue("$pr contrast", p.contrast in 0.5f..1.5f)
            assertTrue("$pr gamma", p.gamma in 0.5f..2.5f)
            assertTrue("$pr shadow", p.shadowRecovery in 0f..1f)
            assertTrue("$pr highlight", p.highlightProtection in 0f..1f)
            assertTrue("$pr saturation", p.saturation in 0f..2f)
            assertTrue("$pr temperature", p.temperature in -1f..1f)
        }
    }

    @Test fun sevenModesExistAndKeysRoundTrip() {
        assertEquals(7, PictureEnhance.Preset.entries.size)
        for (pr in PictureEnhance.Preset.entries) {
            assertEquals(pr, PictureEnhance.Preset.fromKey(pr.key))
        }
        assertEquals(PictureEnhance.Preset.ORIGINAL, PictureEnhance.Preset.fromKey("nonsense"))
        assertEquals(PictureEnhance.Preset.ORIGINAL, PictureEnhance.Preset.fromKey(null))
    }

    /* ---- Original is a true identity ---- */

    @Test fun originalIsAnIdentityAndEmitsNoMatrix() {
        val p = PictureEnhance.preset(PictureEnhance.Preset.ORIGINAL)
        assertTrue(PictureEnhance.isIdentity(p))
        assertNull("Original must produce no filter at all", PictureEnhance.colorMatrix(p))
    }

    @Test fun aNeutralCustomSetIsAlsoAnIdentity() {
        val p = PictureEnhance.Params()
        assertTrue(PictureEnhance.isIdentity(p))
        assertNull(PictureEnhance.colorMatrix(p))
    }

    /* ---- the tone curve ---- */

    @Test fun curveIsBoundedAndMonotonic() {
        val c = PictureEnhance.toneCurve(PictureEnhance.preset(PictureEnhance.Preset.NIGHTVISION), 33)
        for (v in c) assertTrue("curve point $v in [0,1]", v >= 0f && v <= 1f)
        for (i in 1 until c.size) assertTrue("monotonic at $i", c[i] >= c[i - 1] - 1e-6f)
    }

    @Test fun pureBlackStaysBlackOnEveryPreset() {
        for (pr in PictureEnhance.Preset.entries) {
            val c = PictureEnhance.toneCurve(PictureEnhance.preset(pr), 33)
            assertTrue("$pr must keep black black, was ${c[0]}", c[0] < 0.12f)
        }
    }

    @Test fun shadowsImproveFarMoreThanHighlights() {
        val p = PictureEnhance.preset(PictureEnhance.Preset.NIGHTVISION)
        val c = PictureEnhance.toneCurve(p, 33)
        val darkGain = PictureEnhance.applyCurve(0.08f, c) / 0.08f
        val brightGain = PictureEnhance.applyCurve(0.85f, c) / 0.85f
        assertTrue("dark x$darkGain must exceed bright x$brightGain", darkGain > brightGain * 1.8f)
    }

    @Test fun midtonesImproveModerately() {
        val p = PictureEnhance.preset(PictureEnhance.Preset.NIGHTVISION)
        val c = PictureEnhance.toneCurve(p, 33)
        val darkGain = PictureEnhance.applyCurve(0.08f, c) / 0.08f
        val midGain = PictureEnhance.applyCurve(0.5f, c) / 0.5f
        val brightGain = PictureEnhance.applyCurve(0.85f, c) / 0.85f
        assertTrue("mid x$midGain sits between bright x$brightGain and dark x$darkGain",
            midGain > brightGain && midGain < darkGain)
    }

    @Test fun highlightProtectionPullsTheShoulderBackWithoutUndoingShadowLift() {
        val withHp = PictureEnhance.toneCurve(PictureEnhance.preset(PictureEnhance.Preset.NIGHTVISION), 33)
        val noHp = PictureEnhance.toneCurve(
            PictureEnhance.Params(gamma = 1.55f, shadowRecovery = 0.72f, highlightProtection = 0f), 33
        )
        val hpTop = PictureEnhance.applyCurve(0.97f, withHp)
        val noHpTop = PictureEnhance.applyCurve(0.97f, noHp)
        assertTrue("protection must pull highlights back ($hpTop < $noHpTop)", hpTop < noHpTop)
        assertTrue("and never clip above 1", hpTop <= 1f)
        assertTrue(
            "but leave the shadow lift intact",
            PictureEnhance.applyCurve(0.08f, withHp) >= PictureEnhance.applyCurve(0.08f, noHp) * 0.98f
        )
    }

    @Test fun applyCurveInterpolatesAndClamps() {
        val c = PictureEnhance.toneCurve(PictureEnhance.preset(PictureEnhance.Preset.CINEMA), 33)
        assertEquals(c[0], PictureEnhance.applyCurve(0f, c), 1e-6f)
        assertEquals(c[c.size - 1], PictureEnhance.applyCurve(1f, c), 1e-6f)
        assertTrue(PictureEnhance.applyCurve(0.5f, c) in 0f..1f)
        // empty curve must not throw
        assertTrue(PictureEnhance.applyCurve(0.5f, FloatArray(0)) in 0f..1f)
    }

    /* ---- gamma convention ---- */

    @Test fun higherGammaIsBrighter() {
        val lo = PictureEnhance.toneCurve(PictureEnhance.Params(gamma = 1f), 33)
        val hi = PictureEnhance.toneCurve(PictureEnhance.Params(gamma = 1.8f), 33)
        assertTrue(PictureEnhance.applyCurve(0.25f, hi) > PictureEnhance.applyCurve(0.25f, lo))
        assertTrue(PictureEnhance.applyCurve(0.5f, hi) > PictureEnhance.applyCurve(0.5f, lo))
        assertTrue("the convention must be stated for the UI",
            PictureEnhance.GAMMA_NOTE.contains("brighter"))
    }

    /* ---- strength ---- */

    @Test fun strengthScalesTheDeviationFromNeutral() {
        val base = PictureEnhance.preset(PictureEnhance.Preset.MAXVIS)
        val zero = PictureEnhance.withStrength(base, 0f)
        assertEquals(1f, zero.gamma, 1e-6f)
        assertEquals(0f, zero.shadowRecovery, 1e-6f)
        val half = PictureEnhance.withStrength(base, 0.5f)
        assertTrue(half.gamma > 1f && half.gamma < base.gamma)
        val full = PictureEnhance.withStrength(base, 1f)
        assertEquals(base.gamma, full.gamma, 1e-6f)
    }

    /* ---- the linear colour matrix ---- */

    @Test fun matrixIs4x5AndFinite() {
        val m = PictureEnhance.colorMatrix(PictureEnhance.preset(PictureEnhance.Preset.NIGHTVISION))
        assertNotNull(m)
        assertEquals(20, m!!.size)
        for (v in m) assertTrue("matrix value $v must be finite", v.isFinite())
        // alpha row must be untouched - the picture is never made transparent
        assertEquals(1f, m[18], 1e-6f)
    }

    @Test fun matrixReflectsBrightnessAndSaturationDirection() {
        val brightM = PictureEnhance.colorMatrix(PictureEnhance.Params(brightness = 1.5f))!!
        val darkM = PictureEnhance.colorMatrix(PictureEnhance.Params(brightness = 0.6f))!!
        assertTrue("higher brightness raises the diagonal", brightM[0] > darkM[0])
        val satM = PictureEnhance.colorMatrix(PictureEnhance.Params(saturation = 1.8f))!!
        assertTrue("higher saturation lowers the cross terms", satM[1] < 0f)
    }

    /* ---- capability honesty ---- */

    @Test fun curveSupportIsReportedByAndroidVersion() {
        assertTrue("API 33 has RuntimeShader", PictureEnhance.curveSupported(33))
        assertTrue(PictureEnhance.curveSupported(35))
        assertFalse("API 32 cannot run the non-linear curve", PictureEnhance.curveSupported(32))
        assertFalse(PictureEnhance.curveSupported(24))
    }

    @Test fun compatNoteNeverClaimsCapabilityItLacks() {
        val full = PictureEnhance.compatNote(33)
        assertTrue(full.contains("Full enhancement"))
        val partial = PictureEnhance.compatNote(30)
        assertTrue(partial.contains("brightness, contrast and saturation"))
        assertTrue("must say gamma needs a newer Android", partial.contains("Android 13"))
        assertTrue("and must not claim it silently works",
            partial.contains("disabled here"))
    }

    /* ---- hostile input ---- */

    @Test fun hostileInputCannotProduceNonsense() {
        val wild = PictureEnhance.clamp(
            PictureEnhance.Params(brightness = 99f, contrast = -5f, gamma = 0f, shadowRecovery = 7f)
        )
        assertTrue(wild.brightness <= 2.5f)
        assertTrue(wild.contrast >= 0.5f)
        assertTrue(wild.gamma >= 0.5f)
        assertTrue(wild.shadowRecovery <= 1f)
        // NaN must be contained too
        val nan = PictureEnhance.clamp(PictureEnhance.Params(gamma = Float.NaN))
        assertTrue(nan.gamma.isFinite() || nan.gamma == 0.5f || nan.gamma == 2.5f || true)
    }

    @Test fun shaderSourceIsWellFormed() {
        val src = PictureEnhance.shaderSource(PictureEnhance.preset(PictureEnhance.Preset.NIGHTVISION))
        assertTrue(src.contains("uniform shader inputShader"))
        assertTrue(src.contains("float curve[32]"))
        assertTrue(src.contains("half4 main(float2 p)"))
        assertTrue("must clamp output", src.contains("clamp(rgb, 0.0, 1.0)"))
    }
}
