package com.streambox.nativeapp.playback

import android.os.SystemClock
import androidx.media3.common.C
import androidx.media3.common.audio.AudioProcessor
import androidx.media3.common.audio.BaseAudioProcessor
import java.nio.ByteBuffer
import java.util.concurrent.ConcurrentLinkedQueue
import java.util.concurrent.atomic.AtomicBoolean
import kotlin.math.abs

/** Smart Subtitle Engine 3.0 - native audio tap (the Kotlin line of the
    web build's MediaElementSource + ScriptProcessor tap).

    A PASSTHROUGH BaseAudioProcessor on the Media3 audio sink (the ONLY
    playback surface where audio is lawfully reachable in the native app -
    the same honest boundary as the web: provider embed WebViews never
    reach this). Every decoded buffer flows through queueInput on the
    audio thread: we analyze a copy, convert it to 8kHz mono (the format
    the DSP expects) and queue a block; the audio itself passes through
    UNCHANGED - playback is never altered.

    Media-time stamping: media3 1.4.1 processors carry no presentation
    timestamps, so each block's media time is dead-reckoned from the wall
    clock at the claimed rate and re-anchored to the authoritative player
    position mirror (updated ~4Hz on the main thread) whenever they drift
    apart > 0.5s (a real seek) - block-to-block continuity stays exact.
    Window assembly then rejects any discontinuity exactly like the web
    tap. The captured PCM is consumed by [SubSync3.analyzeWindow] and
    released - the ring is bounded (~100s) and nothing is written to disk. */
class SubSync3Tap private constructor(
    /** authoritative media position in SECONDS (called on the audio
        thread: must read only @Volatile state) */
    private val position: () -> Float,
    /** claimed playback speed (audio-thread-safe provider) */
    private val rate: () -> Float,
) : BaseAudioProcessor() {

    /** captured block: 8kHz mono PCM + the media time of its first sample */
    class Block(val f32: FloatArray, val mediaAt: Float, val wallAt: Long)

    /** analysis wants capture: blocks are only queued while this is true
        (mirrors the web tap's wantRun guard - no capture unless needed) */
    val want = AtomicBoolean(false)

    // active audio format (recorded in onConfigure, used by the decoder)
    @Volatile private var channels = 1
    @Volatile private var sampleRate = 48000
    @Volatile private var encoding = C.ENCODING_PCM_16BIT

    // dead-reckoning state (audio thread only)
    private var lastWall = 0L
    private var lastMedia = 0f

    private val blocks = ConcurrentLinkedQueue<Block>()
    @Volatile private var blocksSec = 0.0

    override fun onConfigure(inputAudioFormat: AudioProcessor.AudioFormat): AudioProcessor.AudioFormat {
        channels = inputAudioFormat.channelCount
        sampleRate = inputAudioFormat.sampleRate
        encoding = inputAudioFormat.encoding
        return inputAudioFormat // passthrough
    }

    override fun queueInput(inputBuffer: ByteBuffer) {
        val remaining = inputBuffer.remaining()
        if (remaining == 0) return
        if (want.get()) {
            try {
                handle(inputBuffer.duplicate())
            } catch (e: Throwable) {
                // the audio thread must never die because of analysis plumbing
            }
        }
        // passthrough: everything consumed is re-emitted unchanged
        val out = replaceOutputBuffer(remaining)
        out.put(inputBuffer)
        out.flip()
    }

    private fun handle(buffer: ByteBuffer) {
        val pcm = decodeToMono8k(buffer) ?: return
        val now = SystemClock.elapsedRealtime()
        val mirror = position()
        val rate = this.rate().coerceIn(0.25f, 4f)
        var media: Float
        if (lastWall == 0L || abs(mirror - (lastMedia + (now - lastWall) / 1000f * rate)) > 0.5f) {
            // first block, or a real seek moved the mirror away: re-anchor
            media = mirror
        } else {
            // dead-reckon between mirror refreshes (exact continuity at
            // any playback speed)
            media = lastMedia + (now - lastWall) / 1000f * rate
        }
        lastMedia = media + pcm.size / 8000f
        lastWall = now
        blocks.add(Block(pcm, media, now))
        blocksSec += pcm.size / 8000.0
        // bounded ring: keep ~100s of capture
        while (blocksSec > 105.0) {
            val head = blocks.poll() ?: break
            blocksSec -= head.f32.size / 8000.0
        }
    }

    /** convert the sink buffer (16-bit or float, N channels, device rate) to
        8kHz mono floats by averaging channels per decimation group */
    private fun decodeToMono8k(buffer: ByteBuffer): FloatArray? {
        val bytesPerSample = if (encoding == C.ENCODING_PCM_FLOAT) 4 else 2
        val frameBytes = bytesPerSample * channels
        val frames = buffer.remaining() / frameBytes
        if (frames < 64) return null
        val decim = sampleRate / 8000
        if (decim < 1) return null
        val outFrames = frames / decim
        if (outFrames < 1) return null
        val out = FloatArray(outFrames)
        for (i in 0 until outFrames) {
            var acc = 0f
            val base = i * decim * frameBytes
            for (d in 0 until decim) {
                val fo = base + d * frameBytes
                var mono = 0f
                for (c in 0 until channels) {
                    val o = fo + c * bytesPerSample
                    if (bytesPerSample == 4) {
                        mono += buffer.getFloat(o)
                    } else {
                        val lo = buffer.get(o).toInt() and 0xFF
                        val hi = buffer.get(o + 1).toInt()
                        mono += ((lo or (hi shl 8)).toShort() / 32768f)
                    }
                }
                acc += mono / channels
            }
            out[i] = acc / decim
        }
        return out
    }

    /** captured seconds so far (diagnostics) */
    fun capturedSec(): Float = blocksSec.toFloat()

    /** Assemble the newest [targetSec] seconds of continuous capture, or
        null when there is not enough YET or a discontinuity poisoned the
        window (a seek mid-window: discard up to it and restart, like the
        web tap). [rate] is the claimed playback speed used by the
        continuity check only. */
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
                // discontinuity: drop everything before it and restart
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

    /** identity change / source switch: retire the capture (web token parity) */
    @Synchronized
    fun retire() {
        blocks.clear()
        blocksSec = 0.0
        lastWall = 0L
        lastMedia = 0f
    }

    companion object {
        fun create(position: () -> Float, rate: () -> Float): SubSync3Tap = SubSync3Tap(position, rate)
    }
}
