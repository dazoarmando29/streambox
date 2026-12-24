package com.streambox.nativeapp.playback

import android.annotation.SuppressLint
import android.content.pm.ServiceInfo
import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioPlaybackCaptureConfiguration
import android.media.AudioRecord
import android.media.projection.MediaProjection
import android.os.Build
import android.os.SystemClock
import java.util.concurrent.ConcurrentLinkedQueue
import java.util.concurrent.atomic.AtomicBoolean
import kotlin.math.abs

/** Smart Subtitle Engine 4.0 - playback audio capture (the piece that makes
    the engine actually RUN against real provider content on Android).
 *
 *  WHY THIS EXISTS
 *  ---------------
 *  The web build cannot hear provider embeds: a cross-origin iframe delivers
 *  digital silence to any page's Web Audio tap, by specification. Engine 3.0
 *  therefore never ran during real playback and the subtitles stayed out of
 *  sync. On Android there IS a lawful way through: [AudioPlaybackCapture]
 *  (API 29+) records what the device is PLAYING - including audio coming out
 *  of a WebView - as long as the user grants the platform MediaProjection
 *  consent dialog. That is the same consent surface the app already uses for
 *  its capture/MEMC pipeline.
 *
 *  HONEST BOUNDARIES (never papered over)
 *  --------------------------------------
 *  - Requires explicit user consent through the platform dialog. No consent,
 *    no capture: the engine reports UNSUPPORTED and the manual ladder stays
 *    in charge. Nothing is silently captured.
 *  - DRM/Widevine-protected playback is excluded by the platform and delivers
 *    digital silence. We MEASURE that and report "protected audio", never a
 *    fake verification. Installing a stronger speech model does NOT fix this.
 *  - API < 29 has no AudioPlaybackCapture at all: unsupported, said plainly.
 *  - Nothing is written to disk and nothing leaves the device. PCM is
 *    consumed by [SubSync3.analyzeWindow] and released. The ring is bounded.
 *  - This never alters playback audio. It is a LISTENER.
 *
 *  Media-time stamping reuses the SubSync3Tap convention: the player's
 *  position mirror is authoritative, blocks are dead-reckoned at the claimed
 *  rate between mirror refreshes and re-anchored on a seek, and window
 *  assembly rejects any discontinuity rather than guessing across it. */
class PlaybackAudioTap private constructor(
    private val projection: MediaProjection,
    /** authoritative media position in SECONDS (audio-thread-safe) */
    private val position: () -> Float,
    /** claimed playback speed (audio-thread-safe) */
    private val rate: () -> Float,
) {

    /** captured block: 8kHz mono PCM + the media time of its first sample */
    class Block(val f32: FloatArray, val mediaAt: Float, val wallAt: Long)

    sealed class StartResult {
        object Started : StartResult()
        /** spoken plainly so the UI can never imply audio is being analyzed */
        data class Unsupported(val reason: String) : StartResult()
    }

    val want = AtomicBoolean(false)
    @Volatile var running = false
        private set

    /** what the last capture window actually contained - real measurement */
    @Volatile var lastPeak = 0f
        private set
    @Volatile var silenceSec = 0f
        private set

    private val blocks = ConcurrentLinkedQueue<Block>()
    @Volatile private var blocksSec = 0.0
    @Volatile private var reader: Thread? = null
    @Volatile private var record: AudioRecord? = null

    private var lastWall = 0L
    private var lastMedia = 0f

    /** Start the capture loop. Returns [StartResult.Unsupported] with a
     *  human reason when this device/OS/permission cannot do it - never a
     *  silent failure. */
    @SuppressLint("MissingPermission")
    fun start(): StartResult {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) {
            return StartResult.Unsupported(
                "Audio playback capture needs Android 10 (API 29); this device is API " + Build.VERSION.SDK_INT
            )
        }
        if (running) return StartResult.Started
        val cfg = try {
            AudioPlaybackCaptureConfiguration.Builder(projection)
                .addMatchingUsage(AudioAttributes.USAGE_MEDIA)
                .addMatchingUsage(AudioAttributes.USAGE_GAME)
                .addMatchingUsage(AudioAttributes.USAGE_UNKNOWN)
                .build()
        } catch (e: Throwable) {
            return StartResult.Unsupported("audio capture configuration failed: " + (e.message ?: e.javaClass.simpleName))
        }
        val rec = try {
            AudioRecord.Builder()
                .setAudioFormat(
                    AudioFormat.Builder()
                        .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
                        .setSampleRate(SAMPLE_RATE)
                        .setChannelMask(AudioFormat.CHANNEL_IN_MONO)
                        .build()
                )
                .setAudioPlaybackCaptureConfig(cfg)
                .build()
        } catch (e: Throwable) {
            return StartResult.Unsupported(
                "audio capture unavailable (permission or policy): " + (e.message ?: e.javaClass.simpleName)
            )
        }
        if (rec.state != AudioRecord.STATE_INITIALIZED) {
            rec.release()
            return StartResult.Unsupported("audio capture failed to initialize (RECORD_AUDIO not granted?)")
        }
        record = rec
        running = true
        reader = Thread({ loop(rec) }, "sb-audio-capture").apply {
            isDaemon = true
            priority = Thread.NORM_PRIORITY - 1
            start()
        }
        return StartResult.Started
    }

    @SuppressLint("MissingPermission")
    private fun loop(rec: AudioRecord) {
        try {
            rec.startRecording()
        } catch (e: Throwable) {
            running = false
            return
        }
        val buf = ShortArray(SAMPLE_RATE / 4) // 250ms
        while (running) {
            val n = try {
                rec.read(buf, 0, buf.size)
            } catch (e: Throwable) {
                break
            }
            if (n <= 0) continue
            if (!want.get()) continue          // no capture unless analysis wants it
            try {
                handle(buf, n)
            } catch (e: Throwable) {
                // analysis plumbing must never kill the capture thread
            }
        }
        try {
            rec.stop()
        } catch (e: Throwable) {
        }
        rec.release()
    }

    private fun handle(buf: ShortArray, n: Int) {
        var peak = 0f
        val decim = SAMPLE_RATE / 8000
        val outFrames = n / decim
        if (outFrames < 1) return
        val out = FloatArray(outFrames)
        for (i in 0 until outFrames) {
            var acc = 0f
            val base = i * decim
            for (d in 0 until decim) {
                val v = buf[base + d] / 32768f
                acc += v
                val a = if (v < 0) -v else v
                if (a > peak) peak = a
            }
            out[i] = acc / decim
        }
        lastPeak = peak

        val now = SystemClock.elapsedRealtime()
        val mirror = position()
        val r = rate().coerceIn(0.25f, 4f)
        val media: Float
        if (lastWall == 0L || abs(mirror - (lastMedia + (now - lastWall) / 1000f * r)) > 0.5f) {
            media = mirror
        } else {
            media = lastMedia + (now - lastWall) / 1000f * r
        }
        lastMedia = media + out.size / 8000f
        lastWall = now

        val sec = out.size / 8000f
        // Honest silence accounting: digital silence here means either a muted
        // device or DRM-protected audio the platform refused to expose. It is
        // measured, never assumed, and never labelled as verification.
        if (peak < 1e-5f) silenceSec += sec else silenceSec = 0f

        blocks.add(Block(out, media, now))
        blocksSec += sec
        while (blocksSec > 105.0) {
            val head = blocks.poll() ?: break
            blocksSec -= head.f32.size / 8000.0
        }
    }

    fun capturedSec(): Float = blocksSec.toFloat()

    /** Assemble the newest [targetSec] seconds of continuous capture, or null
     *  when there is not enough YET or a discontinuity poisoned the window. */
    @Synchronized
    fun takeWindow(targetSec: Float, rate: Float): SubSync3.Window? {
        val arr = blocks.toTypedArray()
        if (arr.isEmpty()) return null
        var took = 0f
        var first = arr.size - 1
        var idx = arr.size - 1
        while (idx >= 0 && took < targetSec) {
            took += arr[idx].f32.size / 8000f
            first = idx
            idx--
        }
        if (took < targetSec * 0.92f) return null
        for (i in first + 1 until arr.size) {
            val a = arr[i - 1]
            val b = arr[i]
            val realSec = (b.wallAt - a.wallAt) / 1000f
            val expected = realSec * rate
            if (abs((b.mediaAt - a.mediaAt) - expected) > 0.35f + 0.15f * expected) {
                for (k in 0 until i) blocks.poll()
                recomputeSec()
                return null
            }
        }
        var sum = 0
        for (i in first until arr.size) sum += arr[i].f32.size
        val pcm = FloatArray(sum)
        var off = 0
        for (i in first until arr.size) {
            System.arraycopy(arr[i].f32, 0, pcm, off, arr[i].f32.size)
            off += arr[i].f32.size
        }
        return SubSync3.Window(pcm, arr[first].mediaAt, sum / 8000f)
    }

    private fun recomputeSec() {
        var s = 0.0
        for (b in blocks) s += b.f32.size / 8000.0
        blocksSec = s
    }

    /** identity change / source switch: retire the capture */
    @Synchronized
    fun retire() {
        blocks.clear()
        blocksSec = 0.0
        lastWall = 0L
        lastMedia = 0f
        silenceSec = 0f
    }

    /** stop and release everything (the projection is NOT stopped here - the
     *  owner of the consent owns that) */
    fun stop() {
        running = false
        want.set(false)
        try {
            reader?.interrupt()
        } catch (e: Throwable) {
        }
        reader = null
        record = null
    }

    companion object {
        private const val SAMPLE_RATE = 48000

        /** True when this OS build can capture playback audio at all. */
        val supported: Boolean
            get() = Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q

        /** Foreground-service type this capture must run under (Android 14
         *  requires the FGS to be started BEFORE getMediaProjection). */
        const val FGS_TYPE = ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION

        fun create(projection: MediaProjection, position: () -> Float, rate: () -> Float): PlaybackAudioTap =
            PlaybackAudioTap(projection, position, rate)
    }
}
