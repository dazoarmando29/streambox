package com.streambox.nativeapp.perf

import android.os.SystemClock

/** Lightweight performance instrumentation (§23) - REAL measurements only.
    Design rules:
      - zero cost when disabled (one volatile check per call)
      - bounded memory (ring buffer, no unbounded growth)
      - FIXED metric names only: the export can never leak URLs, tokens or
        stream credentials because call sites pass our own constants
      - aggregates (median/p95/max/count) instead of raw dumps
    The measured values feed NATIVE-BEFORE-AFTER-PERFORMANCE-REPORT.md and the
    on-device validation checklist - never invented numbers. */
object Perf {

    data class Sample(val name: String, val ms: Long)

    private const val MAX_SAMPLES = 400

    @Volatile
    var enabled: Boolean = false

    private val samples = ArrayDeque<Sample>()
    private val counts = HashMap<String, Int>()

    /** Record a completed duration (milliseconds). */
    fun mark(name: String, ms: Long) {
        if (!enabled || ms < 0) return
        synchronized(samples) {
            samples.addLast(Sample(name, ms))
            if (samples.size > MAX_SAMPLES) samples.removeFirst()
        }
    }

    /** Start timing; pair with [end]. Uses the MONOTONIC clock - never wall. */
    fun begin(): Long = SystemClock.elapsedRealtime()

    fun end(name: String, token: Long) {
        if (!enabled) return
        mark(name, SystemClock.elapsedRealtime() - token)
    }

    /** Count events (network requests, cache hits, downgrades...). */
    fun count(name: String, n: Int = 1) {
        if (!enabled) return
        synchronized(counts) { counts[name] = (counts[name] ?: 0) + n }
    }

    /** Aggregates per metric: [n, median, p95, max] - real values only. */
    fun snapshot(): Map<String, List<Double>> {
        synchronized(samples) {
            return samples.groupBy { it.name }.mapValues { (_, list) ->
                val v = list.map { it.ms.toDouble() }.sorted()
                listOf(
                    v.size.toDouble(),
                    v[v.size / 2],
                    v[(v.size * 0.95).toInt().coerceAtMost(v.size - 1)],
                    v[v.size - 1],
                )
            }
        }
    }

    fun counters(): Map<String, Int> = synchronized(counts) { HashMap(counts) }

    /** Sanitized export (§23): fixed metric names + aggregates + counters.
        No URLs, no query strings, no credentials - by construction. */
    fun export(): String {
        val q = 34.toChar() // "
        fun s(x: String) = q + x + q
        val metrics = snapshot().entries.joinToString(",") { (k, v) ->
            s(k) + ":{" + s("n") + ":" + v[0].toInt() +
                "," + s("p50") + ":" + v[1].toInt() +
                "," + s("p95") + ":" + v[2].toInt() +
                "," + s("max") + ":" + v[3].toInt() + "}"
        }
        val ctr = counters().entries.joinToString(",") { (k, v) -> s(k) + ":" + v }
        return "{" + s("metrics") + ":{" + metrics + "}," + s("counters") + ":{" + ctr + "}}"
    }

    fun reset() {
        synchronized(samples) { samples.clear() }
        synchronized(counts) { counts.clear() }
    }
}
