package com.streambox.nativeapp.perf

/** StreamBox TV Turbo (§19) - a REAL adaptive performance system, not a
    label. It owns the resource budget knobs the rest of the app consults:

      - image resolution multiplier (posters downscaled on weak devices)
      - animation/crossfade budget (off in TURBO)
      - background prefetch budget (feeds, warm caches, detail prefetch)
      - background sync cadence during playback

    Profiles:
      AUTO     - picks TURBO or HIGH from device capability (memory class +
                 TV/box detection) and MEASURED pressure (jank/frame notes)
      TURBO    - stability first for 1-2GB TV hardware: cheap UI, minimal
                 background work, playback gets every resource
      HIGH     - full visuals for devices that sustain them

    Hysteresis (§19): pressure downgrades immediately; upgrades need a
    sustained CLEAN period so profiles never flap. Never touches video speed,
    subtitle speed or audio pitch (hard rule). */
object Turbo {

    enum class Profile { AUTO, TURBO, HIGH }

    /** The knobs every component reads. */
    data class Budget(
        val imageScale: Float,
        val animations: Boolean,
        val prefetchItems: Int,
        val backgroundSyncMs: Long,
    )

    private const val CLEAN_UPGRADE_MS = 120_000L
    private const val PRESSURE_WINDOW_MS = 10_000L
    private const val JANK_DOWNGRADE = 6

    @Volatile
    var preference: Profile = Profile.AUTO

    @Volatile
    private var resolved: Profile = Profile.TURBO

    @Volatile
    private var lastPressureAt = 0L

    private var jankWindowStart = 0L
    private var jankCount = 0

    /** Called once at startup with the device's capability facts. */
    fun configure(tv: Boolean, memoryClassMb: Int) {
        // 1-2GB TV hardware and small-memory phones get TURBO; the AUTO
        // choice below is then only moved by MEASURED pressure, never by a
        // single slow frame.
        val capable = !tv || memoryClassMb >= 512
        resolved = if (capable) Profile.HIGH else Profile.TURBO
    }

    fun setProfile(p: Profile) {
        preference = p
        if (p != Profile.AUTO) resolved = p
    }

    fun current(): Profile = if (preference == Profile.AUTO) resolved else preference

    fun budget(): Budget = when (current()) {
        Profile.TURBO -> Budget(
            imageScale = 0.75f,      // posters sized to what TV cards show
            animations = false,      // no crossfades / decorative motion
            prefetchItems = 0,       // visible items only
            backgroundSyncMs = 60_000L,
        )
        Profile.HIGH -> Budget(
            imageScale = 1.0f,
            animations = true,
            prefetchItems = 6,
            backgroundSyncMs = 15_000L,
        )
        Profile.AUTO -> budget()   // AUTO resolves to one of the two above
    }

    /** Frame/jank feedback from the UI layer (§21). DOWNGRADE immediately on
        sustained pressure; UPGRADE only after a long clean period. */
    fun noteFrame(janky: Boolean, nowMs: Long) {
        if (nowMs - jankWindowStart > PRESSURE_WINDOW_MS) {
            jankWindowStart = nowMs
            jankCount = 0
        }
        if (janky) jankCount++
        if (jankCount >= JANK_DOWNGRADE) {
            jankCount = 0
            lastPressureAt = nowMs
            if (preference == Profile.AUTO && resolved != Profile.TURBO) {
                resolved = Profile.TURBO
                Perf.count("turbo_downgrade")
            }
        }
    }

    /** Explicit pressure (StabilityGuard, dropped frames, trim memory). */
    fun notePressure(nowMs: Long) {
        lastPressureAt = nowMs
        if (preference == Profile.AUTO && resolved != Profile.TURBO) {
            resolved = Profile.TURBO
            Perf.count("turbo_downgrade")
        }
    }

    /** Called on a slow tick: upgrade only with a sustained clean record. */
    fun maybeRecover(nowMs: Long) {
        if (preference != Profile.AUTO || resolved != Profile.TURBO) return
        if (lastPressureAt > 0 && nowMs - lastPressureAt >= CLEAN_UPGRADE_MS) {
            resolved = Profile.HIGH
            Perf.count("turbo_upgrade")
        }
    }

    fun describe(): String = when (current()) {
        Profile.TURBO -> "TV Turbo - stability first (lean images, no motion)"
        Profile.HIGH -> "High Quality - full visuals"
        Profile.AUTO -> "Automatic"
    }
}
