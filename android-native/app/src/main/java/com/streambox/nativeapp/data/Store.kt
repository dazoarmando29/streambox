package com.streambox.nativeapp.data

import android.content.Context
import com.streambox.nativeapp.api.Title
import org.json.JSONArray
import org.json.JSONObject

data class Progress(
    val type: String,
    val id: Int,
    val name: String,
    val poster: String?,
    val season: Int,
    val episode: Int,
    val cur: Float,
    val dur: Float,
    val at: Long,
    val mal: Int?,
    val ani: Int?,
    val lang: String = "",
    // Episode finished with nothing left to play (0.73): the record stays
    // for the new-episode revival but is OUT of Continue Watching until a
    // newer aired episode shows up.
    val done: Boolean = false,
)

/** Per-title subtitle placement + sync memory (device-local). 3.0: a
    timing correction carries its EARNED identity - release fingerprint
    (mirror + duration bucket + subtitle file), method ("user" or
    "audio-vad-xcorr") and engine version - so it never transfers across
    editions or files (the 3.0 native report's known gap, now closed). */
data class SubsPref(
    val pos: String = "bottom",
    val offset: Float = 0f,
    val scale: Float = 1f,
    val fp: String = "",
    val fileId: String = "",
    val method: String = "",
    val engine: Int = 0,
)

/** Per-episode subtitle pick. URL-backed picks only - a manually picked
    local file can't be re-read after a restart. */
data class SubPick(val url: String, val name: String, val lang: String)

/** Caption style (device-local taste settings, task spec: size/color/
    background opacity for OUR overlay - never the embed's own captions). */
data class SubStyle(val size: Int = 16, val color: Int = 0, val bg: Int = 60)

/** Device-local stores (phone and TV keep their own state, house rule).
    SharedPreferences JSON - same spirit as the site's localStorage keys. */
object Store {
    private const val PREFS = "streambox_native"
    private const val K_PROGRESS = "progress"
    private const val K_LIST = "mylist"
    private const val K_ADULT = "adult_open"
    private const val K_LAST_SEEN = "last_seen_version"
    private const val K_SUBS_PREF = "subs_pref"
    private const val K_SUB_PICK = "sub_pick"
    private const val K_SUB_STYLE = "sub_style"
    private const val K_AUTO_NEXT = "auto_next_v2"
    private const val K_PARTY = "party_session_v1"
    private const val K_PENDING_UPDATE = "pending_update_v1"
    private const val K_FEED = "feed_cache"
    private const val K_UPD_CHECK = "upd_checked_at"
    private const val K_FLUID_MODE = "fluid_mode"
    private const val K_FLUID_ADAPTIVE = "fluid_adaptive_quality"
    private const val K_FLUID_CAPTURE = "fluid_capture_memc"
    private const val K_STAB_GUARD = "stability_guard"
    private const val K_STAB_AUDIO = "stability_audio"
    private const val K_STAB_SUBSYNC = "stability_sub_resync"
    private const val K_PIC_ON = "picture_enhance_on"
    private const val K_PIC_PRESET = "picture_enhance_preset"
    private const val K_PIC_STRENGTH = "picture_enhance_strength"

    private fun prefs(ctx: Context) =
        ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    private fun titleToJson(t: Title): JSONObject = JSONObject()
        .put("type", t.type).put("id", t.id).put("name", t.name)
        .put("poster", t.poster).put("backdrop", t.backdrop)
        .put("year", t.year).put("overview", t.overview).put("vote", t.vote)
        .put("lang", t.lang)
        // genreIds ride along (0.55): without them a restored title lost its
        // isAnime signal and an anime could render as TV forever.
        .put("genres", JSONArray(t.genreIds))

    private fun titleFrom(o: JSONObject): Title {
        val gArr = o.optJSONArray("genres")
        val genIds = ArrayList<Int>()
        if (gArr != null) {
            for (i in 0 until gArr.length()) {
                val g = gArr.optInt(i, -1)
                if (g >= 0) genIds.add(g)
            }
        }
        val t = Title(
            id = o.optInt("id"),
            type = o.optString("type"),
            name = o.optString("name"),
            poster = if (o.isNull("poster")) null else o.optString("poster"),
            backdrop = if (o.isNull("backdrop")) null else o.optString("backdrop"),
            year = o.optInt("year"),
            overview = o.optString("overview"),
            vote = o.optDouble("vote"),
            lang = o.optString("lang", ""),
            genreIds = genIds,
        )
        // Restored Japanese animation is anime, full stop (0.55) - a stored
        // "tv" can never render or route as TV again.
        return if (t.isAnime && t.type != "anime") t.copy(type = "anime") else t
    }

    private fun progressToJson(x: Progress): JSONObject = JSONObject()
        .put("type", x.type).put("id", x.id).put("name", x.name)
        .put("poster", x.poster).put("season", x.season).put("episode", x.episode)
        .put("cur", x.cur.toDouble()).put("dur", x.dur.toDouble()).put("at", x.at)
        .put("mal", x.mal ?: JSONObject.NULL).put("ani", x.ani ?: JSONObject.NULL)
        .put("lang", x.lang).put("done", x.done)

    private fun progressFrom(o: JSONObject): Progress = Progress(
        type = o.optString("type"),
        id = o.optInt("id"),
        name = o.optString("name"),
        poster = if (o.isNull("poster")) null else o.optString("poster"),
        season = o.optInt("season"),
        episode = o.optInt("episode"),
        cur = o.optDouble("cur", 0.0).toFloat(),
        dur = o.optDouble("dur", 0.0).toFloat(),
        at = o.optLong("at"),
        mal = if (o.isNull("mal")) null else o.optInt("mal"),
        ani = if (o.isNull("ani")) null else o.optInt("ani"),
        lang = o.optString("lang", ""),
        done = o.optBoolean("done", false),
    )

    // Parsed-store caches keyed by the RAW string: the player reads
    // progressList on every recomposition and every 5s save, and Home reads
    // listItems on render - the SharedPreferences JSON re-parse was the
    // hottest accidental main-thread cost in the app. Writes go through the
    // same functions and the raw-string key self-invalidates the cache.
    @Volatile private var progCache: Pair<String, List<Progress>>? = null
    @Volatile private var listCache: Pair<String, List<Title>>? = null

    fun progressList(ctx: Context): List<Progress> {
        return try {
            val raw = prefs(ctx).getString(K_PROGRESS, "[]") ?: "[]"
            progCache?.let { if (it.first == raw) return it.second }
            val arr = JSONArray(raw)
            val list = (0 until arr.length()).mapNotNull { i ->
                arr.optJSONObject(i)?.let { progressFrom(it) }
            }.sortedByDescending { it.at }
            progCache = raw to list
            list
        } catch (e: Exception) {
            listOf()
        }
    }

    fun saveProgress(ctx: Context, p: Progress) {
        try {
            val keep = progressList(ctx).filterNot { it.type == p.type && it.id == p.id }
            val arr = JSONArray()
            (listOf(p) + keep).take(12).forEach { arr.put(progressToJson(it)) }
            prefs(ctx).edit().putString(K_PROGRESS, arr.toString()).apply()
        } catch (e: Exception) {
        }
    }

    fun removeProgress(ctx: Context, type: String, id: Int) {
        try {
            val arr = JSONArray()
            progressList(ctx).filterNot { it.type == type && it.id == id }
                .forEach { arr.put(progressToJson(it)) }
            prefs(ctx).edit().putString(K_PROGRESS, arr.toString()).apply()
        } catch (e: Exception) {
        }
    }

    fun listItems(ctx: Context): List<Title> {
        return try {
            val raw = prefs(ctx).getString(K_LIST, "[]") ?: "[]"
            listCache?.let { if (it.first == raw) return it.second }
            val arr = JSONArray(raw)
            val list = (0 until arr.length()).mapNotNull { i ->
                arr.optJSONObject(i)?.let { titleFrom(it) }
            }
            listCache = raw to list
            list
        } catch (e: Exception) {
            listOf()
        }
    }

    fun inList(ctx: Context, type: String, id: Int): Boolean =
        listItems(ctx).any { it.type == type && it.id == id }

    fun toggleList(ctx: Context, t: Title): Boolean {
        return try {
            val cur = listItems(ctx)
            val on = cur.any { it.type == t.type && it.id == t.id }
            val next = if (on) cur.filterNot { it.type == t.type && it.id == t.id } else listOf(t) + cur
            val arr = JSONArray()
            next.take(100).forEach { arr.put(titleToJson(it)) }
            prefs(ctx).edit().putString(K_LIST, arr.toString()).apply()
            !on
        } catch (e: Exception) {
            false
        }
    }

    fun adultOpen(ctx: Context): Boolean = prefs(ctx).getBoolean(K_ADULT, false)

    fun setAdultOpen(ctx: Context, open: Boolean) {
        prefs(ctx).edit().putBoolean(K_ADULT, open).apply()
    }

    /** Last app version whose What's New card was seen (device-local). A
        mismatch with BuildConfig.VERSION_NAME opens the card ONCE per
        fresh update (0.51). */
    /** In-app update lookups are throttled (0.80) - a crash loop must
        never hammer the release API. */
    fun updateCheckAt(ctx: Context): Long = prefs(ctx).getLong(K_UPD_CHECK, 0L)

    fun setUpdateCheckAt(ctx: Context, at: Long) {
        prefs(ctx).edit().putLong(K_UPD_CHECK, at).apply()
    }

    fun lastSeenVersion(ctx: Context): String =
        prefs(ctx).getString(K_LAST_SEEN, "") ?: ""

    fun setLastSeenVersion(ctx: Context, v: String) {
        prefs(ctx).edit().putString(K_LAST_SEEN, v).apply()
    }

    /** Disk feed cache (0.52 speed pass): a cold app start paints the last
        rows of a section instantly and revalidates in the background. 30
        minute TTL, last six sections - small prefs, big first paint. */
    private const val FEED_TTL_MS = 30L * 60L * 1000L

    fun loadFeedCache(ctx: Context, key: String): List<Pair<String, List<Title>>>? {
        val root = JSONObject(prefs(ctx).getString(K_FEED, "{}") ?: "{}")
        val o = root.optJSONObject(key) ?: return null
        if (System.currentTimeMillis() - o.optLong("at", 0) > FEED_TTL_MS) return null
        val arr = o.optJSONArray("rows") ?: return null
        val out = ArrayList<Pair<String, List<Title>>>()
        for (i in 0 until arr.length()) {
            val r = arr.optJSONObject(i) ?: continue
            val tArr = r.optJSONArray("titles") ?: JSONArray()
            val titles = ArrayList<Title>()
            for (j in 0 until tArr.length()) {
                val t = tArr.optJSONObject(j) ?: continue
                titles.add(titleFrom(t))
            }
            out.add(r.optString("label") to titles)
        }
        return out
    }

    fun saveFeedCache(ctx: Context, key: String, rows: List<Pair<String, List<Title>>>) {
        val root = JSONObject(prefs(ctx).getString(K_FEED, "{}") ?: "{}")
        val arr = JSONArray()
        rows.forEach { (label, titles) ->
            val tArr = JSONArray()
            titles.forEach { tArr.put(titleToJson(it)) }
            arr.put(JSONObject().put("label", label).put("titles", tArr))
        }
        root.put(key, JSONObject().put("at", System.currentTimeMillis()).put("rows", arr))
        // Keep the prefs small: the six most recent keys only.
        while (root.length() > 6) {
            var oldest: String? = null
            var oldestAt = Long.MAX_VALUE
            for (k in root.keys()) {
                val at = root.optJSONObject(k)?.optLong("at", 0) ?: 0
                if (at < oldestAt) {
                    oldestAt = at
                    oldest = k
                }
            }
            if (oldest == null) break
            root.remove(oldest)
        }
        prefs(ctx).edit().putString(K_FEED, root.toString()).apply()
    }

    // 0.67: Auto-play Next defaults ON (standing ask: episodes chain into the
    // next one on every TV show, anime and K-Drama - never sit stuck at the
    // end). Fresh key so a stale OFF saved before auto-next actually worked
    // cannot keep episodes stuck; the Episodes-sheet toggle still persists a
    // real choice from now on.
    fun autoSkip(ctx: Context): Boolean = prefs(ctx).getBoolean(K_AUTO_NEXT, true)

    fun setAutoSkip(ctx: Context, on: Boolean) {
        prefs(ctx).edit().putBoolean(K_AUTO_NEXT, on).apply()
    }

    /** FluidMotion engine settings (0.110, device-local taste): the motion
        mode ("auto"/"smooth"/"balanced"/"boost"/"cinematic"/"off") and the
        opt-in adaptive-quality knob (default OFF - the watchdog may only
        cap the video size when something explicitly turns this on). */
    fun fluidMode(ctx: Context): String = prefs(ctx).getString(K_FLUID_MODE, "auto") ?: "auto"

    fun setFluidMode(ctx: Context, mode: String) {
        prefs(ctx).edit().putString(K_FLUID_MODE, mode).apply()
    }

    fun fluidAdaptiveQuality(ctx: Context): Boolean =
        prefs(ctx).getBoolean(K_FLUID_ADAPTIVE, false)

    fun setFluidAdaptiveQuality(ctx: Context, on: Boolean) {
        prefs(ctx).edit().putBoolean(K_FLUID_ADAPTIVE, on).apply()
    }

    /** Experimental capture-MEMC intent (0.200, default OFF): "on" only
        records that the user enabled it AND consented - capture itself is
        re-consented per session and never starts from this flag alone. */
    fun fluidCaptureMemc(ctx: Context): Boolean =
        prefs(ctx).getBoolean(K_FLUID_CAPTURE, false)

    fun setFluidCaptureMemc(ctx: Context, on: Boolean) {
        prefs(ctx).edit().putBoolean(K_FLUID_CAPTURE, on).apply()
    }

    /** StabilityGuard settings (0.120, device-local taste): "Stability
        protection" gates the L1-L4 recovery ladder, "Audio continuity" the
        audio nudges + focus/route recovery, "Subtitle auto-resync" the
        caption-clock re-anchoring. All default ON and each gates its own
        real subsystem - never a decorative toggle. */
    fun stabilityGuard(ctx: Context): Boolean = prefs(ctx).getBoolean(K_STAB_GUARD, true)

    fun setStabilityGuard(ctx: Context, on: Boolean) {
        prefs(ctx).edit().putBoolean(K_STAB_GUARD, on).apply()
    }

    fun stabilityAudio(ctx: Context): Boolean = prefs(ctx).getBoolean(K_STAB_AUDIO, true)

    fun setStabilityAudio(ctx: Context, on: Boolean) {
        prefs(ctx).edit().putBoolean(K_STAB_AUDIO, on).apply()
    }

    fun stabilitySubResync(ctx: Context): Boolean = prefs(ctx).getBoolean(K_STAB_SUBSYNC, true)

    fun setStabilitySubResync(ctx: Context, on: Boolean) {
        prefs(ctx).edit().putBoolean(K_STAB_SUBSYNC, on).apply()
    }

    /* ---- Smart Video Enhancement 1.0 (picture, NOT device brightness) ----
       These gate a real effect applied to the video surface. They are stored
       separately from anything to do with screen brightness on purpose: the
       brief requires the displayed video to improve, not the panel. */
    fun pictureOn(ctx: Context): Boolean = prefs(ctx).getBoolean(K_PIC_ON, false)

    fun setPictureOn(ctx: Context, on: Boolean) {
        prefs(ctx).edit().putBoolean(K_PIC_ON, on).apply()
    }

    fun picturePreset(ctx: Context): String =
        prefs(ctx).getString(K_PIC_PRESET, "original") ?: "original"

    fun setPicturePreset(ctx: Context, key: String) {
        prefs(ctx).edit().putString(K_PIC_PRESET, key).apply()
    }

    fun pictureStrength(ctx: Context): Float = prefs(ctx).getFloat(K_PIC_STRENGTH, 1f)

    fun setPictureStrength(ctx: Context, v: Float) {
        prefs(ctx).edit().putFloat(K_PIC_STRENGTH, v.coerceIn(0f, 1f)).apply()
    }

    /** Watch Party session (rejoin after app restart). App-private prefs only;
        the invite link itself never carries the password or token. */
    data class PartySession(val code: String, val token: String, val name: String, val password: String)

    fun party(ctx: Context): PartySession? {
        return try {
            val raw = prefs(ctx).getString(K_PARTY, null) ?: return null
            val o = JSONObject(raw)
            val s = PartySession(o.optString("code", ""), o.optString("token", ""),
                o.optString("name", ""), o.optString("password", ""))
            if (s.code.isBlank()) null else s
        } catch (e: Exception) {
            null
        }
    }

    fun saveParty(ctx: Context, code: String, token: String, name: String, password: String) {
        try {
            val o = JSONObject()
                .put("code", code).put("token", token)
                .put("name", name).put("password", password)
            prefs(ctx).edit().putString(K_PARTY, o.toString()).apply()
        } catch (e: Exception) {
        }
    }

    /** Remembered update offer (raw Updater.Release JSON): survives restarts
        and failed checks so the popup shows instantly, even offline. */
    fun pendingUpdate(ctx: Context): String? =
        try { prefs(ctx).getString(K_PENDING_UPDATE, null) } catch (e: Exception) { null }

    fun savePendingUpdate(ctx: Context, raw: String) {
        try { prefs(ctx).edit().putString(K_PENDING_UPDATE, raw).apply() } catch (e: Exception) {}
    }

    fun subStyle(ctx: Context): SubStyle {
        return try {
            val o = JSONObject(prefs(ctx).getString(K_SUB_STYLE, "{}") ?: "{}")
            SubStyle(
                size = o.optInt("size", 16).coerceIn(12, 26),
                color = o.optInt("color", 0).coerceIn(0, 2),
                bg = o.optInt("bg", 60).coerceIn(0, 90),
            )
        } catch (e: Exception) {
            SubStyle()
        }
    }

    fun saveSubStyle(ctx: Context, s: SubStyle) {
        try {
            val o = JSONObject()
                .put("size", s.size.coerceIn(12, 26))
                .put("color", s.color.coerceIn(0, 2))
                .put("bg", s.bg.coerceIn(0, 90))
            prefs(ctx).edit().putString(K_SUB_STYLE, o.toString()).apply()
        } catch (e: Exception) {
        }
    }

    private fun subKey(type: String, id: Int) = type + id

    private fun epKey(type: String, id: Int, season: Int, episode: Int) =
        type + id + ":" + season + ":" + episode

    fun subsPref(ctx: Context, type: String, id: Int): SubsPref {
        return try {
            val o = JSONObject(prefs(ctx).getString(K_SUBS_PREF, "{}") ?: "{}")
                .optJSONObject(subKey(type, id))
            SubsPref(
                pos = o?.optString("pos")?.ifEmpty { "bottom" } ?: "bottom",
                offset = (o?.optDouble("offset") ?: 0.0).toFloat(),
                scale = (o?.optDouble("scale") ?: 1.0).toFloat(),
                fp = o?.optString("fp") ?: "",
                fileId = o?.optString("fileId") ?: "",
                method = o?.optString("method") ?: "",
                engine = o?.optInt("engine") ?: 0,
            )
        } catch (e: Exception) {
            SubsPref()
        }
    }

    /** 3.0: the timing memory now carries HOW the correction was earned and
        WHICH identity earned it (release fingerprint + subtitle file id) -
        a timing correction is earned by ONE file on ONE release and never
        transfers. Callers that only move captions keep the old signature
        (defaults stamp method "user" + the current identity). */
    fun saveSubsPref(
        ctx: Context, type: String, id: Int, pos: String, offset: Float,
        scale: Float = 1f, fp: String = "", fileId: String = "",
        method: String = "user", engine: Int = 0,
    ) {
        try {
            val root = JSONObject(prefs(ctx).getString(K_SUBS_PREF, "{}") ?: "{}")
            val next = JSONObject()
            val key = subKey(type, id)
            next.put(
                key,
                JSONObject()
                    .put("pos", pos)
                    .put("offset", offset.toDouble())
                    .put("scale", scale.toDouble())
                    .put("fp", fp)
                    .put("fileId", fileId)
                    .put("method", method)
                    .put("engine", engine),
            )
            val keys = root.keys()
            var n = 1
            while (keys.hasNext() && n < 40) {
                val k = keys.next()
                if (k != key) {
                    // one corrupt row must never abort the whole write (and
                    // silently drop the user's new pick) - skip it instead
                    root.optJSONObject(k)?.let { next.put(k, it); n++ }
                }
            }
            prefs(ctx).edit().putString(K_SUBS_PREF, next.toString()).apply()
        } catch (e: Exception) {
        }
    }

    fun subPick(ctx: Context, type: String, id: Int, season: Int, episode: Int): SubPick? {
        return try {
            val o = JSONObject(prefs(ctx).getString(K_SUB_PICK, "{}") ?: "{}")
                .optJSONObject(epKey(type, id, season, episode)) ?: return null
            val url = o.optString("url")
            if (url.isEmpty()) null else SubPick(url, o.optString("name"), o.optString("lang"))
        } catch (e: Exception) {
            null
        }
    }

    /** pick == null forgets the episode's subtitle (user hit Clear). */
    fun saveSubPick(ctx: Context, type: String, id: Int, season: Int, episode: Int, pick: SubPick?) {
        try {
            val root = JSONObject(prefs(ctx).getString(K_SUB_PICK, "{}") ?: "{}")
            val next = JSONObject()
            val key = epKey(type, id, season, episode)
            if (pick != null) {
                next.put(
                    key,
                    JSONObject().put("url", pick.url).put("name", pick.name).put("lang", pick.lang),
                )
            }
            val keys = root.keys()
            var n = if (pick != null) 1 else 0
            while (keys.hasNext() && n < 60) {
                val k = keys.next()
                if (k != key) {
                    // same resilience as saveSubsPref: a corrupt row is
                    // skipped, never allowed to abort the write
                    root.optJSONObject(k)?.let { next.put(k, it); n++ }
                }
            }
            prefs(ctx).edit().putString(K_SUB_PICK, next.toString()).apply()
        } catch (e: Exception) {
        }
    }
}
