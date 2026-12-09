package com.streambox.nativeapp.playback

import com.streambox.nativeapp.perf.Turbo

/** Picture-pass policy (0.272 micro-stutter audit): how much per-frame GPU
    work the Crisp style may cost while video plays.

    The audit found the ONE per-frame cost in the app's control: the CSS
    filter chain applied to the <video> element. An SVG `feConvolveMatrix`
    (level 2) is a full-frame convolution EVERY presented frame - Chromium's
    Skia path frequently runs it on the CPU, and on real hardware that shows
    up as exactly the reported "micro stutters". The 0.78 notes already
    called the convolve "an amplifier for the stutter class" on TV GPUs.

    The old policy had two holes this closes:
    - the JS fallback default was level 2, and the level was re-asserted
      only at +2500ms after every load - so the full convolve ran during
      startup on every device, and on TV it ran FOREVER whenever that
      one-shot command missed the hook's readiness (no retry);
    - phones kept the convolve for the whole session with no way to opt out.

    Policy now (pure, deterministic - pinned by PicturePassTest):
    - the convolve is an EXPLICIT choice (FluidMotion BOOST, phones only);
    - TV never pays the convolve (the 0.78 wedge lesson);
    - the cheap color pass (level 1) is the everyday picture;
    - recovery/stability states (slow session, TV Turbo, motion OFF) spend
      zero GPU on the picture pass - playback wins.

    Levels: 0 = off, 1 = color pass only, 2 = color pass + SVG unsharp. */
object PicturePass {

    /** The crisp level for this session right now. Never 2 on TV. */
    fun level(
        big: Boolean,
        fluid: FluidMotion.Profile,
        turbo: Turbo.Profile,
        slow: Boolean,
    ): Int = when {
        // Recovery first: a slow/stalling line or a stability profile gets
        // the whole GPU budget for playback.
        slow -> 0
        fluid == FluidMotion.Profile.OFF -> 0
        turbo == Turbo.Profile.TURBO -> 0
        // TV panels: the convolve shader on a weak TV GPU was an amplifier
        // for the stutter class (0.78) - the color pass only.
        big -> 1
        // The full sharpen is an explicit "max picture" choice on devices
        // that sustain it - never a default.
        fluid == FluidMotion.Profile.BOOST -> 2
        else -> 1
    }
}
