package com.streambox.nativeapp.ui

import android.annotation.SuppressLint
import android.os.Handler
import android.os.Looper
import android.view.View
import android.webkit.JavascriptInterface
import android.webkit.WebChromeClient
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.foundation.background
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.clickable
import androidx.compose.foundation.focusGroup
import androidx.compose.foundation.focusable
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Menu
import androidx.compose.material.icons.filled.Pause
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material.icons.filled.SkipNext
import androidx.compose.material.icons.filled.Star
import androidx.compose.material.icons.filled.Subtitles
import androidx.compose.material.icons.automirrored.filled.VolumeOff
import androidx.compose.material.icons.automirrored.filled.VolumeUp
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.Slider
import androidx.compose.material3.SliderDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusProperties
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onPreviewKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext

import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.media3.common.C
import coil.compose.AsyncImage
import coil.request.ImageRequest
import androidx.media3.common.MediaItem
import androidx.media3.common.PlaybackException
import androidx.media3.common.PlaybackParameters
import androidx.media3.common.Player
import androidx.media3.exoplayer.ExoPlayer
import com.streambox.nativeapp.AppEnv
import com.streambox.nativeapp.api.Api
import com.streambox.nativeapp.api.Backups
import com.streambox.nativeapp.api.Cue
import com.streambox.nativeapp.api.cueAt
import com.streambox.nativeapp.api.quality
import com.streambox.nativeapp.api.usable
import com.streambox.nativeapp.api.Ep
import com.streambox.nativeapp.api.IntroDb
import com.streambox.nativeapp.api.SeasonInfo
import com.streambox.nativeapp.api.SkipTimes
import com.streambox.nativeapp.api.SubFile
import com.streambox.nativeapp.api.Subs
import com.streambox.nativeapp.api.Title
import com.streambox.nativeapp.api.Wyz
import com.streambox.nativeapp.api.WyzItem
import com.streambox.nativeapp.data.Progress
import com.streambox.nativeapp.data.Store
import com.streambox.nativeapp.data.SubPick
import com.streambox.nativeapp.data.SubStyle
import com.streambox.nativeapp.playback.CaptureMemc
import com.streambox.nativeapp.playback.CaptionClock
import com.streambox.nativeapp.playback.SubSync3
import com.streambox.nativeapp.playback.SubSync3Tap
import com.streambox.nativeapp.playback.SubAlign4
import kotlin.math.abs
import com.streambox.nativeapp.playback.FluidMotion
import com.streambox.nativeapp.playback.StabilityGuard
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/* Mirror routing (website rules): movies/TV default CineSrc, anime AniPM.
   Korean dramas default VidBolt (0.41 request) - its /tv route carries the
   multi-audio Korean releases and our sheet drives its real audio/subtitle
   tracks. ANIME_BAD_CATALOG keeps Doraemon away from VidBolt (it serves
   FMA:B for the right id). VidRift is TMDB-direct (works for anime when the
   AniPM mapping is missing). VidZen has no anime routes. Mid-session
   switches never change the next title's primary. */
private val MIRROR_NAMES = mapOf(
    "cinesrc" to "CineSrc",
    "anipm" to "AniPM",
    "vidrift" to "VidRift",
    "vidzen" to "VidZen",
    "vidbolt" to "VidBolt",
    "vidcore" to "VidCore",
    "vidsrctw" to "VidSrc.tw",
    "vidsrcsh" to "VidSrc.sh",
    "vidsrcapi" to "VidSrc API",
    // Direct HLS slot (pre-build): named here for the bar label, but never
    // listed by mirrorsFor - it enters the sheet only under the hidden
    // hlstest flag (qa.js pins both halves of that).
    "hls" to "Direct HLS",
)

private fun mirrorsFor(title: Title, mal: Int?, ani: Int?): List<String> = when {
    title.type == "anime" || title.isAnime -> buildList {
        if (mal != null || ani != null) add("anipm")
        add("vidrift")
        if (!Regex("doraemon", RegexOption.IGNORE_CASE).containsMatchIn(title.name)) add("vidbolt")
        // Verified 2026-10-17: VidCore + VidSrc family all take TMDB ids and
        // cover anime via the TV endpoint (VidSrc anime guide).
        addAll(listOf("vidcore", "vidsrcsh", "vidsrctw", "vidsrcapi"))
    }
    else -> listOf(
        "cinesrc", "vidrift", "vidzen", "vidbolt",
        "vidcore", "vidsrcsh", "vidsrctw", "vidsrcapi",
    )
}

private fun defaultMirror(title: Title, mal: Int?, ani: Int?): String = when {
    // Content decides (0.55): Japanese animation rides the anime route
    // even when a stored label says tv.
    title.type == "anime" || title.isAnime -> if (mal != null || ani != null) "anipm" else "vidrift"
    // Korean dramas ride VidBolt (0.41): its TV route carries the
    // multi-audio Korean releases and our sheet drives its real tracks.
    title.lang == "ko" -> "vidbolt"
    else -> "cinesrc"
}

/** One auto-hop chain when a mirror stalls or serves its own WEBSITE instead
    of the player (AniPM's "Watch now" page is undrivable on TV) - website
    stuckFallback spirit, first entry allowed for this title wins. VidBolt
    leads EVERY chain (0.54 request) and VidRift never auto-switches in -
    it has no pause button, so hopping to it just strands the viewer. */
private fun fallbackChain(m: String): List<String> {
    val extras = listOf("vidcore", "vidsrcsh", "vidsrctw", "vidsrcapi")
    return when (m) {
        "anipm" -> listOf("vidbolt", "cinesrc", "vidzen") + extras
        "cinesrc" -> listOf("vidbolt", "vidzen") + extras
        "vidrift" -> listOf("vidbolt", "vidzen", "cinesrc") + extras
        "vidzen" -> listOf("vidbolt", "cinesrc") + extras
        "vidbolt" -> listOf("vidzen", "cinesrc") + extras
        else -> (listOf("vidbolt", "vidzen", "cinesrc", "anipm") + extras).filter { it != m }
    }
}

/* Providers ship EMBEDS: top-level loads get their website shell (AniPM
   "Watch now" page) or their anti-leech sandbox wall (VidRift). The website
   runs each one inside an iframe - so do we. CineSrc is the exception: it
   serves its bare player either way and our hook drives it directly. */
private val WRAPPED = setOf("anipm", "vidrift", "vidzen", "vidbolt")

private fun mirrorBase(m: String): String = when (m) {
    "anipm" -> "https://ani.pm/"
    "vidrift" -> "https://embed.vidrift.net/"
    "vidzen" -> "https://vidzen.fun/"
    "vidbolt" -> "https://vidbolt.pro/"
    else -> "https://cinesrc.st/"
}

/** Provider origins warmed at player load (0.52 preconnect targets). */
private val WRAPPED_ORIGINS = listOf(
    "https://cinesrc.st/", "https://ani.pm/", "https://embed.vidrift.net/",
    "https://vidzen.fun/", "https://vidbolt.pro/",
)

/** Load the provider the way the website does: embed URL in our own shell
    page's iframe (postMessage contract flows both ways via SB_HOOK). The
    hook rides the shell MARKUP so it is attached before the iframe can emit
    anything (0.47: onPageFinished injection could land after the player was
    already talking). For VidBolt the shell ALSO runs a gate-shim injector
    that only touches the iframe's REAL http document - the transient
    about:blank doc has a head too and 0.46 lost the race there, so the shim
    never landed and TV taps stayed dead. */
private fun loadMirror(w: WebView, embedUrl: String, m: String) {
    if (m in WRAPPED) {
        val shimBlock = if (m == "vidbolt") {
            "<script>(function(){var iv=setInterval(function(){try{" +
                "var f=document.querySelector('iframe'),fw=f&&f.contentWindow,d=fw&&fw.document;" +
                "if(d&&d.head&&!d.__sbGate&&(''+(d.location&&d.location.href||'')).indexOf('http')===0){" +
                "var s=d.createElement('script');s.textContent=" +
                org.json.JSONObject.quote(VB_MATCHMEDIA_SHIM) + ";" +
                "d.head.appendChild(s);}" +
                "}catch(e){}},2);setTimeout(function(){clearInterval(iv);},30000);})();</script>"
        } else ""
        // Preconnect every provider origin (0.52 speed pass): DNS + TLS for
        // the whole server lineup warms while THIS one plays, so a server
        // hop lands on an already-handshaked connection.
        val pre = WRAPPED_ORIGINS.joinToString("") {
            "<link rel=\"preconnect\" href=\"" + it + "\">"
        }
        val html = "<!DOCTYPE html><html><head>" +
            "<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">" +
            pre +
            "<script>" + SB_HOOK + "</script>" +
            "</head><body style=\"margin:0;background:#000;overflow:hidden\">" +
            shimBlock +
            "<iframe src=\"" + embedUrl + "\" " +
            "style=\"border:0;position:fixed;inset:0;width:100%;height:100%\" " +
            "allow=\"autoplay; encrypted-media; fullscreen; picture-in-picture\" " +
            "allowfullscreen></iframe></body></html>"
        w.loadDataWithBaseURL(mirrorBase(m), html, "text/html", "utf-8", null)
    } else {
        w.loadUrl(embedUrl)
    }
}

/** Builds the provider embed URL. Contracts (verified against the live
    players): CineSrc /embed/movie/:id and /embed/tv/:id?s=&e= with
    &controls=false hiding ITS bar (ours is the player, house rule); AniPM
    /embed/mal/:mal/:ep/dub|sub (valid routes; /en is a 404 and is never
    generated here); VidRift /embed/tv|movie (mobileSheets); VidZen /tv|movie
    (autoPlay + theme + startAt); VidBolt /tv|movie|anime/mal (autoPlay +
    mobileSheets + startAt - its skip-seek can black the surface, so skips
    reload at startAt like the website). */
fun playerUrl(
    title: Title,
    season: Int,
    episode: Int,
    mal: Int?,
    ani: Int?,
    mirror: String = "",
    startAt: Float = 0f,
    langOverride: String = "",
    quality: String = "",
    epBase: Int = 0,
    tagalog: Boolean = false,
): String {
    val m = mirror.ifEmpty { defaultMirror(title, mal, ani) }
    val ep = episode.coerceAtLeast(1)
    // Anime routes number episodes against the MAL/AniList ENTRY (0.60):
    // per-season for split franchises (S2 = its own entry, eps start at 1)
    // and absolute for combined entries (One Piece style) via epBase.
    val aep = (epBase + episode).coerceAtLeast(1)
    val st = startAt.toInt().coerceAtLeast(0)
    val stq = if (st > 0) "&startAt=" + st else ""
    // Sanitize: the cycle contract is the only quality we ever send.
    val cq = if (quality in CINE_Q && quality.isNotEmpty()) "&quality=" + quality else ""
    return when (m) {
        "anipm" -> {
            // House rule pinned forever: Dragon Ball = English dub with the
            // Bruce Faulconer score; everything else starts on sub. A real
            // user pick (detail chips / Sub-Dub pill) may override per play -
            // and only ever as dub|sub (the routes know no other value).
            val lang = when {
                langOverride == "dub" || langOverride == "sub" -> langOverride
                Regex("dragon\\s*ball", RegexOption.IGNORE_CASE).containsMatchIn(title.name) -> "dub"
                else -> "sub"
            }
            val base = if (mal != null) {
                "https://ani.pm/embed/mal/" + mal + "/" + aep + "/" + lang
            } else {
                "https://ani.pm/embed/ani/" + (ani ?: title.id) + "/" + aep + "/" + lang
            }
            base + "?color=14b8a6" + (if (st > 0) "&start=" + st else "")
        }
        "vidrift" -> if (title.type == "movie") {
            "https://embed.vidrift.net/embed/movie/" + title.id + "?mobileSheets=true"
        } else {
            "https://embed.vidrift.net/embed/tv/" + title.id + "/" + season + "/" + ep + "?mobileSheets=true"
        }
        "vidzen" -> if (title.type == "movie") {
            "https://vidzen.fun/movie/" + title.id + "?autoPlay=true&theme=14b8a6" + stq
        } else {
            "https://vidzen.fun/tv/" + title.id + "/" + season + "/" + ep + "?autoPlay=true&theme=14b8a6" + stq
        }
        "vidbolt" -> when (title.type) {
            "movie" -> "https://vidbolt.pro/movie/" + title.id + "?autoPlay=true&mobileSheets=true&theme=14b8a6" + stq
            "anime" -> "https://vidbolt.pro/anime/mal/" + (mal ?: ani ?: title.id) + "/" + aep +
                "?autoPlay=true&mobileSheets=true&theme=14b8a6" + stq
            // 0.71: K-Dramas carry the Tagalog-first preference into their
            // boot options (their documented options.audio) - their player
            // pre-selects a Tagalog track whenever the release has one.
            else -> "https://vidbolt.pro/tv/" + title.id + "/" + season + "/" + ep +
                "?autoPlay=true&mobileSheets=true&theme=14b8a6" +
                (if (tagalog) "&audio=Tagalog" else "") + stq
        }
        // VidCore (docs 2026-10-17): TMDB embeds, autoplay/startAt/theme.
        "vidcore" -> {
            val base = if (title.type == "movie") {
                "https://vidcore.org/embed/movie/" + title.id
            } else {
                "https://vidcore.org/embed/tv/" + title.id + "/" + season + "/" + ep
            }
            base + "?autoplay=true&theme=14b8a6" + (if (st > 0) "&startAt=" + st else "")
        }
        // VidSrc family (docs 2026-10-17): one product, mirror domains -
        // TMDB/IMDb ids, autoplay + startAt resume. "VidSrc API" integrates
        // via its working docs host: the canonical vidsrcapi.com does not
        // resolve DNS (verified), while vidsrc3.created.app serves embeds.
        "vidsrctw" -> vidsrcUrl("vidsrc.tw", title, season, ep, st)
        "vidsrcsh" -> vidsrcUrl("vidsrc.sh", title, season, ep, st)
        "vidsrcapi" -> vidsrcUrl("vidsrc3.created.app", title, season, ep, st)
        else -> if (title.type == "movie") {
            "https://cinesrc.st/embed/movie/" + title.id + "?controls=false" + cq
        } else {
            "https://cinesrc.st/embed/tv/" + title.id + "?s=" + season + "&e=" + episode + "&controls=false" + cq
        }
    }
}

/** VidSrc-family embed (tv/movie by TMDB id - anime rides the TV route). */
private fun vidsrcUrl(host: String, title: Title, season: Int, ep: Int, st: Int): String {
    val path = if (title.type == "movie") {
        "https://" + host + "/embed/movie/" + title.id
    } else {
        "https://" + host + "/embed/tv/" + title.id + "/" + season + "/" + ep
    }
    return path + "?autoplay=1" + (if (st > 0) "&startAt=" + st else "")
}

/** Mirrors whose embed URL itself carries the resume position (startAt /
    start). Everything else (cinesrc, vidrift) gets ONE deferred seek when
    the player reports ready - so a provider switch never loses the spot. */
private fun urlCarriesStart(m: String): Boolean =
    m == "vidzen" || m == "vidbolt" || m == "anipm" || m == "vidcore" || m.startsWith("vidsrc") || m == "hls"

private fun fmt(s: Float): String {
    val total = s.toInt().coerceAtLeast(0)
    val h = total / 3600
    val m = (total % 3600) / 60
    val sec = total % 60
    return if (h > 0) "%d:%02d:%02d".format(h, m, sec) else "%d:%02d".format(m, sec)
}

/** Today as ISO date - next-season / unaired gates compare real TMDB air
    dates (same rule as Api.today). */
private fun todayIso(): String =
    java.text.SimpleDateFormat("yyyy-MM-dd", java.util.Locale.US).format(java.util.Date())

/** Skip hit (TV + anime only, never movies). Priority: recap -> intro ->
    outro -> Next Episode -> preview, same spirit as the website. The pill
    exists ONLY inside the range.
    0.73: a credits range with a REAL end is the ending song ("Skip Outro"
    seeks past it - post-credits scenes survive); only an OPEN-ENDED credits
    range (runs to the end of the video) is the "Next Episode" case. The
    old model mapped every credits range to Next Episode, so auto-skip
    jumped OUT of the episode during the outro and no Skip Outro existed. */
private data class SkipHit(val kind: String, val end: Float?, val label: String)

private fun hitAt(cur: Float, dur: Float, skips: IntroDb.Skips): SkipHit? {
    fun inRange(r: IntroDb.TRange): Boolean =
        cur >= r.start && (r.end == null || cur < r.end!! - 1f)
    // Tail guard (0.54): a credits/preview range that STARTS at the episode
    // beginning is bogus data - one open-ended start=0 entry matched every
    // timestamp and the Next Episode pill sat over the S1E1 intro. Those
    // ranges only count in the episode's tail.
    fun inTail(r: IntroDb.TRange): Boolean =
        r.start > 10f && (dur <= 0f || r.start >= dur * 0.5f)
    skips.recap.firstOrNull(::inRange)?.let {
        return SkipHit("recap", it.end, "Skip Recap")
    }
    skips.intro.firstOrNull(::inRange)?.let {
        return SkipHit("intro", it.end, "Skip Intro")
    }
    skips.credits.firstOrNull { inRange(it) && inTail(it) && it.end != null }?.let {
        return SkipHit("outro", it.end, "Skip Outro")
    }
    skips.credits.firstOrNull { inRange(it) && inTail(it) && it.end == null }?.let {
        return SkipHit("credits", null, "Next Episode")
    }
    skips.preview.firstOrNull { inRange(it) && inTail(it) }?.let {
        return SkipHit("preview", it.end, "Skip Preview")
    }
    return null
}

/** Media file extensions the watchdog counts as stream liveness (suffix
    match - never spelled as dotted literals, see the Ad Shield hook). */
private val MEDIA_EXTS = setOf("m3u8", "mpd", "ts", "m4s", "mp4", "webm", "aac", "m4a")

/** Episode-sync grace (0.65): provider episode events landing this soon
    after OUR OWN load are settling noise - the outgoing page's episodechange
    racing the navigation, or an echo of what we just opened. They used to
    stomp epSeason/epNumber blindly and the next Next Episode opened a
    different video. */
private const val EP_SYNC_GRACE_MS = 8000L

/** VidBolt's mobile-option command listener (audio/subtitles/speed) only
    registers when its NARROW-VIEWPORT gate passes - the phone works natively,
    a TV never got the listener and every tap died silently (0.44/0.45 bug).
    This matchMedia shim opens the gate on every screen and is injected into
    the player DOCUMENT before their module evaluates (vbShimmedDoc + the
    shell injector in loadMirror). Player JS bodies are NEVER rewritten -
    0.45/0.46 intercepted the module and the video stuck on the play screen. */
private val VB_MATCHMEDIA_SHIM =
    "document.__sbGate=1;try{var o=window.matchMedia;window.matchMedia=function(q){try{" +
        "if(typeof q==='string'&&q.indexOf('max-width')>=0)return{matches:true,media:q,onchange:null," +
        "addListener:function(){},removeListener:function(){},addEventListener:function(){}," +
        "removeEventListener:function(){},dispatchEvent:function(){return false}};}catch(e){}" +
        "return o.call(window,q);};}catch(e){}"

private const val VB_UA =
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"

/** Session cache of the injected VidBolt page (0.52 speed pass): the page
    is CDN-stable per episode, so reloads (skip reopens, quality hops,
    server bounces) skip the extra fetch entirely. Four entries max. */
private val VB_DOC_CACHE = java.util.Collections.synchronizedMap(HashMap<String, String>())

/** Memory-pressure valve (0.74): the shim page cache is the biggest
    allocation we own on the WebView side - drop it when the system is
    under pressure (weak TV boxes kill the render process first). The
    pages refetch from the CDN instantly, so this only costs one fetch. */
fun vbTrimMemory() {
    VB_DOC_CACHE.clear()
}

/** Serve the VidBolt embed PAGE with the gate shim as its first inline
    script - deterministic: the shim is in the document before their module
    can evaluate, so the command listener registers on TVs too. FAIL-SAFE:
    any fetch, decode or shape problem falls through to the plain network
    page - the gate may stay shut but PLAYBACK never depends on this
    (0.45/0.46 froze the play screen by touching their module body). */
private fun vbShimmedDoc(url: String): android.webkit.WebResourceResponse? {
    fun serve(html: String) = android.webkit.WebResourceResponse(
        "text/html", "utf-8",
        java.io.ByteArrayInputStream(html.toByteArray(Charsets.UTF_8)),
    )
    VB_DOC_CACHE[url]?.let { return serve(it) }
    return try {
        val conn = java.net.URL(url).openConnection() as java.net.HttpURLConnection
        conn.connectTimeout = 4000
        conn.readTimeout = 6000
        conn.setRequestProperty("user-agent", VB_UA)
        conn.setRequestProperty("accept", "text/html,*/*")
        conn.setRequestProperty("accept-encoding", "gzip")
        val enc = (conn.contentEncoding ?: "").lowercase(java.util.Locale.US)
        val raw = try {
            conn.inputStream.readBytes()
        } finally {
            conn.disconnect()
        }
        val bytes = when {
            enc.contains("gzip") -> java.util.zip.GZIPInputStream(raw.inputStream()).readBytes()
            enc.contains("deflate") -> java.util.zip.InflaterInputStream(raw.inputStream()).readBytes()
            else -> raw
        }
        val src = bytes.toString(Charsets.UTF_8)
        val idx = src.indexOf("<head", ignoreCase = true)
        val gt = if (idx >= 0) src.indexOf('>', idx) else -1
        if (gt < 0 || src.length < 200) return null
        val out = src.substring(0, gt + 1) +
            "<script>" + VB_MATCHMEDIA_SHIM + "</script>" +
            src.substring(gt + 1)
        VB_DOC_CACHE[url] = out
        if (VB_DOC_CACHE.size > 4) {
            val drop = VB_DOC_CACHE.keys.firstOrNull { it != url }
            if (drop != null) VB_DOC_CACHE.remove(drop)
        }
        serve(out)
    } catch (e: Exception) {
        null
    }
}

private fun findActivity(ctx: android.content.Context): android.app.Activity? {
    var c: android.content.Context? = ctx
    while (c is android.content.ContextWrapper) {
        if (c is android.app.Activity) return c
        c = c.baseContext
    }
    return null
}

/** Display.Mode size probe (0.52): the API-34 stub only carries
    getPhysicalWidth/Height while every runtime still answers getWidth/
    getHeight - ask both ways so the match works on every API level. */
private fun modeSize(m: android.view.Display.Mode): IntArray {
    for ((wName, hName) in listOf("getPhysicalWidth" to "getPhysicalHeight", "getWidth" to "getHeight")) {
        try {
            val w = m.javaClass.getMethod(wName).invoke(m) as Int
            val h = m.javaClass.getMethod(hName).invoke(m) as Int
            return intArrayOf(w, h)
        } catch (e: Exception) {
        }
    }
    return intArrayOf(0, 0)
}

/** Motion clarity + judder reduction (0.52): pick the display mode whose
    refresh is an INTEGER multiple of the measured content rate - 24fps on
    120Hz runs an even 5:5 cadence (no 3:2 pulldown judder) and the highest
    matching refresh cuts sample-and-hold smear on fast motion. Native
    resolution only (never trade pixels for rate); falls back to the
    closest refresh. The player restores the default mode on exit.
    0.78: NEVER on TV. The switch lands mid-playback (right when the fps
    probe completes - "after some time it stutters, mutes, freezes") and on
    weak TV panels the mode transition wedges the VIDEO SURFACE itself:
    no WebView reload can revive it, which is why the 0.74/0.75 WebView
    heals never fixed the report. Phones keep it - they mode-switch
    routinely; the TV plays in its own panel mode untouched. */
private var matchModeActive = 0
/** The content rate we already acted on (0 = none). Every quality swap or
    reload re-creates the <video> element and re-measures the same fps - and
    each preferredDisplayModeId write is itself a visible transition. Acting
    once per REAL content-rate change keeps a repeat report from buying a
    second stutter (0.272 micro-stutter audit). */
private var matchFps = 0f

private fun matchContentRate(ctx: android.content.Context, fps: Float) {
    if (AppEnv.isTv) return
    // §19: under TV Turbo the optional display-rate switching stands down
    // (stability before polish - same gate as FluidMotion.targetRate).
    if (com.streambox.nativeapp.perf.Turbo.current() == com.streambox.nativeapp.perf.Turbo.Profile.TURBO) return
    try {
        // Same content rate as last time - nothing to switch, nothing to touch.
        if (kotlin.math.abs(fps - matchFps) < 0.5f) return
        val act = findActivity(ctx) ?: return
        val dm = act.getSystemService(android.hardware.display.DisplayManager::class.java) ?: return
        val disp = dm.displays.firstOrNull() ?: return
        val cur = disp.mode
        val curSize = modeSize(cur)
        val sameRes = disp.supportedModes.filter { modeSize(it).contentEquals(curSize) }
        val exact = sameRes.filter {
            val r = it.getRefreshRate() / fps
            r >= 0.95f && kotlin.math.abs(r - kotlin.math.round(r)) < 0.06f
        }
        val pick = exact.maxByOrNull { it.getRefreshRate() }
            ?: sameRes.minByOrNull { kotlin.math.abs(it.getRefreshRate() - fps) }
            ?: return
        if (pick.getModeId() == cur.getModeId()) {
            // The panel already runs this mode - remember the rate WITHOUT
            // touching window attributes (the write is what stutters).
            matchFps = fps
            return
        }
        // Already requested this exact mode: the display kept it or refused
        // the seamless switch - re-applying the same request only re-runs the
        // visible transition for nothing.
        if (pick.getModeId() == matchModeActive) {
            matchFps = fps
            return
        }
        val attrs = act.window.attributes
        attrs.preferredDisplayModeId = pick.getModeId()
        act.window.attributes = attrs
        matchModeActive = pick.getModeId()
        matchFps = fps
    } catch (e: Exception) {
    }
}

private fun restoreDisplayRate(ctx: android.content.Context) {
    try {
        if (matchModeActive == 0) return
        val act = findActivity(ctx) ?: return
        val attrs = act.window.attributes
        attrs.preferredDisplayModeId = 0
        act.window.attributes = attrs
        matchModeActive = 0
        matchFps = 0f
    } catch (e: Exception) {
    }
}

/** JS shim: hooks the embed's <video>, forwards its events to Kotlin, and
    exposes window.__sb commands. Direct video driving PLUS the provider's
    own postMessage contract - belt and braces, so our bar always answers.
    AniPM gets its real protocol (website parity): {ns:"anipm.player",v:1,
    id,cmd,args} posted to the embed window, hello handshake + pre-ready
    queue (the player drops early mail), quality/subs/language/rate cmds.
    VidRift: resume/quality only (NO play/pause API - taps at the surface).
    VidZen/VidBolt: {type:"play"|"pause"|"seek"+time} with pre-ready seek
    queues; VidBolt durations ride durationchange (timeupdate has time only).
    All folds land as the same Android.event types, so Kotlin stays one code
    path regardless of who is on screen. */
private val SB_HOOK = """
(function(){
  if (window.__sbHooked) return; window.__sbHooked = true;
  function send(t, o){
    try {
      // Bridge thinning (0.74): timeupdates run up to ~8/s per video and
      // every one crossed into Kotlin - the clock only needs ~4Hz. The
      // freeze detector below never rides this throttle ("video:stall").
      if (t === "timeupdate") {
        var n = Date.now();
        if (window.__sbLastTu && n - window.__sbLastTu < 250) return;
        window.__sbLastTu = n;
      }
      Android.event(t, JSON.stringify(o||{}));
    } catch(e){}
  }
  var h = location.hostname;
  var ANIPM = h === "ani.pm" || h.endsWith(".ani.pm");
  var VR = h === "vidrift.net" || h.endsWith(".vidrift.net");
  var VZ = h === "vidzen.fun" || h.endsWith(".vidzen.fun");
  var VB = h === "vidbolt.pro" || h.endsWith(".vidbolt.pro") ||
           h === "vidbolt.xyz" || h.endsWith(".vidbolt.xyz");
  var VC = h === "vidcore.org" || h.endsWith(".vidcore.org");
  var VS = h === "vidsrc.tw" || h.endsWith(".vidsrc.tw") ||
           h === "vidsrc.sh" || h.endsWith(".vidsrc.sh") ||
           h === "vidsrc3.created.app";
  var seq = 0, live = !ANIPM, q = [];
  function post(m){
    try { window.postMessage(m, "*"); } catch(e){}
    try { for (var i = 0; i < window.frames.length; i++) window.frames[i].postMessage(m, "*"); } catch(e){}
  }
  function anipmSend(cmd, args){
    var m = { ns: "anipm.player", v: 1, id: ++seq, cmd: cmd, args: args || {} };
    post(m);
    if (!live) q.push(m);
  }
  function hello(){ post({ ns: "anipm.player", v: 1, id: 0, cmd: "hello", args: {} }); }
  // VidRift has no play/pause message: tap the surface (their UI toggles).
  function tapSurface(){
    try {
      var v = document.querySelector('video');
      if (!v) return;
      var r = v.getBoundingClientRect();
      var x = r.left + r.width / 2, y = r.top + r.height / 2;
      var el = document.elementFromPoint(x, y) || v;
      var ev = function(t){ el.dispatchEvent(new MouseEvent(t, {bubbles: true, cancelable: true, clientX: x, clientY: y})); };
      ev('mousedown'); ev('mouseup'); ev('click');
    } catch(e){}
  }
  function boltSeek(t){
    var cl = Math.max(0, Math.floor(t));
    if (!window.__sbBoltOn) { window.__sbBoltQ = cl; return; }
    window.__sbBoltQ = null;
    post({ type: 'seek', time: cl });
  }
  window.addEventListener("message", function(e){
    var m = e.data; if (!m || typeof m !== "object") return;
    // VidSrc family contract (docs 2026-10-17): {type:"PLAYER_EVENT", data:{
    // player_status, player_progress, player_duration}} - events OUT only.
    if (m.type === "PLAYER_EVENT") {
      var d2 = m.data || {};
      var st2 = String(d2.player_status || "").toLowerCase();
      var t2 = { currentTime: d2.player_progress || 0, duration: d2.player_duration || 0 };
      if (st2 === "playing") { send("play", {}); send("timeupdate", t2); }
      else if (st2 === "paused") { send("pause", {}); send("timeupdate", t2); }
      else if (st2 === "completed") send("ended", {});
      else if (st2 === "seeked") send("timeupdate", t2);
      return;
    }
    // VidCore contract (docs 2026-10-17): vidcore:play / vidcore:pause /
    // vidcore:ended - events OUT only, no inbound commands.
    var vt = String(m.type || "");
    if (vt === "vidcore:play" || (vt === "vidcore" && m.event === "play")) { send("play", {}); return; }
    if (vt === "vidcore:pause" || (vt === "vidcore" && m.event === "pause")) { send("pause", {}); return; }
    if (vt === "vidcore:ended" || (vt === "vidcore" && m.event === "ended")) { send("ended", {}); return; }
    if (m.ns === "anipm.player") {
      if (m.id === 0 && m.ok) { live = true; while (q.length) post(q.shift()); return; }
      var ev = m.event, d = m.data || {};
      if (ev === "ready") { live = true; while (q.length) post(q.shift()); send("ready", {}); }
      if (ev === "play" || ev === "playing") send("play", {});
      else if (ev === "pause" || ev === "paused") send("pause", {});
      else if (ev === "ended") send("ended", {});
      else if (ev === "timeupdate") send("timeupdate", {currentTime: d.currentTime||0, duration: d.duration||0});
      else if (ev === "durationchange") send("loadedmetadata", {duration: d.duration||0});
      else if (ev === "qualitychange") send("anipm:quality", {qualities: d.qualities||[], quality: d.quality});
      else if (ev === "subtitlechange") send("anipm:subtitles", {tracks: d.tracks||[]});
      else if (ev === "languagechange") send("anipm:lang", {lang: d.lang||d.language||""});
      else if (ev === "episodechange") send("anipm:episode", {episode: d.episode, season: d.season});
      else if (ev === "autoplayblocked") send("anipm:autoplay", {});
      return;
    }
    if (VR) {
      if (m.type === "vidrift:progress") send("timeupdate", {currentTime: m.currentTime||0, duration: m.duration||0});
      else if (m.type === "vidrift:paused") send("pause", {});
      else if (m.type === "vidrift:unpaused") send("play", {});
      else if (m.type === "vidrift:ended") send("ended", {});
      else if (m.type === "vidrift:episode") send("mirror:episode", {season: m.season, episode: m.episode});
      else if (m.type === "vidrift:nextup-play") send("mirror:nextup", {season: m.season, episode: m.episode});
      return;
    }
    if (VZ) {
      var evn = "", c, du;
      if (m.type === "vidzen") { evn = String(m.event||"").toLowerCase(); c = m.currentTime; du = m.duration; }
      else if (m.type === "vidzen:status") {
        if (typeof m.paused === "boolean") send(m.paused ? "pause" : "play", {});
        return;
      } else if (m.type === "PLAYER_EVENT" && m.data && typeof m.data === "object") {
        var dd = m.data;
        evn = String(dd.event || dd.player_status || "").toLowerCase();
        c = dd.currentTime != null ? dd.currentTime : dd.player_progress;
        du = dd.duration != null ? dd.duration : dd.player_duration;
      } else return;
      if (evn === "timeupdate" || evn === "progress" || evn === "seeked" || evn === "seeking") {
        window.__sbZenOn = true;
        if (window.__sbZenQ != null) {
          var zq = window.__sbZenQ; window.__sbZenQ = null;
          post({ type: 'seek', time: Math.floor(zq) });
        }
        send("timeupdate", {currentTime: c||0, duration: du||0});
      }
      else if (evn === "play" || evn === "playing" || evn === "unpaused") { window.__sbZenOn = true; send("play", {}); }
      else if (evn === "pause" || evn === "paused") send("pause", {});
      else if (evn === "ended" || evn === "complete") send("ended", {});
      return;
    }
    if (VB) {
      if (m.type === "durationchange") { window.__sbDur = m.duration||0; send("loadedmetadata", {duration: m.duration||0}); vbTracks(); return; }
      if (m.type === "timeupdate") {
        window.__sbBoltOn = true;
        if (window.__sbBoltQ != null) {
          var bq = window.__sbBoltQ; window.__sbBoltQ = null;
          post({ type: 'seek', time: Math.floor(bq) });
        }
        send("timeupdate", {currentTime: m.time||0, duration: window.__sbDur||0});
        return;
      }
      if (m.type === "ready") { send("ready", {}); vbTracks(); return; }
      if (m.type === "play" || m.type === "playing") { window.__sbBoltOn = true; send("play", {}); return; }
      if (m.type === "pause" || m.type === "paused") { send("pause", {}); return; }
      if (m.type === "ended") { send("ended", {}); return; }
      if (m.type === "episodechange") { send("mirror:episode", {season: m.season, episode: m.episode}); return; }
      // Mobile panel delegation (their ?mobileSheets contract): options
      // carry their own command values + selected flags - echo verbatim.
      if (m.type === "mobile-panel" && Array.isArray(m.options)) {
        try {
          m.options.forEach(function(o){
            if (!o || typeof o !== "object") return;
            var lab = String(o.label != null && o.label !== "" ? o.label : (o.value != null ? o.value : ""));
            var val = String(o.value != null ? o.value : lab);
            if (!lab) return;
            if (o.group === "Audio") { VBT.audios[val] = lab; if (o.selected) VBT.audioSel = val; }
            else if (o.group === "Subtitles") { VBT.subs[val] = lab; if (o.selected) VBT.subSel = val; }
            else if (o.group === "Quality") {
              // Their own quality rows (levels by index or files by label) -
              // option + value are echoed back verbatim later (0.50).
              var qo = String(o.option || "quality");
              VBT.quals[qo + "\u0001" + val] = { label: lab, value: val, option: qo };
              if (o.selected) VBT.qualSel = val;
            }
          });
          vbPublish();
        } catch(e){}
        return;
      }
    }
  });
  // The live video: the shell page first, then the same-origin player
  // iframe (0.74 - the frame video is the real one on VidBolt/AniPM and
  // it is where the freeze happens).
  function findVideo(){
    try { var v = document.querySelector('video'); if (v) return v; } catch(e){}
    try {
      var fw = window.frames[0];
      if (fw && fw.document) return fw.document.querySelector('video');
    } catch(e){}
    return null;
  }
  function hook(){
    var v = findVideo();
    if (!v || v.__sb) return;
    v.__sb = true;
    window.__sbHasVideo = true;
    v.addEventListener('play', function(){ send('play', {}); });
    v.addEventListener('pause', function(){ send('pause', {}); });
    v.addEventListener('ended', function(){ send('ended', {}); });
    v.addEventListener('error', function(){ send('error', {}); });
    v.addEventListener('loadedmetadata', function(){ send('loadedmetadata', {duration: v.duration||0}); });
    v.addEventListener('timeupdate', function(){ send('timeupdate', {currentTime: v.currentTime||0, duration: v.duration||0}); });
    send('ready', {});
  }
  hook();
  var hookTicks = 0;
  function tick(){
    hookTicks++;
    // The forever-1s hook was pure overhead once a video is live (weak
    // boxes stuttered on it) - slow it to every 5th tick and spend the
    // tick on the FREEZE detector instead (0.74): frames must keep
    // arriving while the element is unpaused - a 5s gap while the clock
    // races on is the render process dying and the shell rebuilds us.
    if (!window.__sbHasVideo || hookTicks % 5 === 0) hook();
    if (hookTicks % 5 === 0) crispAll();
    try {
      var v = findVideo();
      // Anti-mute (0.78): the house rule is the user's volume, period - if
      // the page (or a dying audio pipeline) flips muted/volume under us,
      // restore it. The user's own mute travels in __sbUserMuted.
      if (v && !window.__sbUserMuted && (v.muted || v.volume === 0)) {
        v.muted = false; v.volume = 1;
        try { for (var i = 0; i < window.frames.length; i++) window.frames[i].postMessage({type:'volume', volume:1}, '*'); } catch(e2){}
      }
      if (window.__sbFrameSeen && v && !v.paused && !v.ended &&
          Date.now() - (window.__sbFrameAt || 0) > 2500) {
        window.__sbFrameAt = Date.now();
        send("video:stall", {});
      }
    } catch(e){}
  }
  setInterval(tick, 1000);
  // Crisp (0.75): always-on perceptual sharpening for the picture - a
  // mild unsharp convolve + a touch of contrast/saturation, injected as
  // STYLE ONLY (SVG filter + CSS) into the page and its same-origin
  // player frames. Provider player JS bodies are NEVER touched (the
  // 0.45/0.46 lesson) and it is never labeled with unreported quality
  // claims. The style stands down while the slow-network autopilot owns
  // the pipeline (recovery first, GPU budget for playback).
  // Crisp levels (0.78): 2 = full (SVG unsharp + color, phones), 1 = the
  // cheap color pass only (TV - the convolve shader on a weak TV GPU was
  // an amplifier for the stutter class), 0 = off. Slow/jank sessions stand
  // everything down (recovery first).
  function crispTo(doc, on, lvl){
    try {
      if (!doc || !doc.body) return;
      var wrap = doc.getElementById('sbCrispSvg');
      if (!wrap && lvl >= 2) {
        wrap = doc.createElement('div');
        wrap.id = 'sbCrispSvg';
        wrap.setAttribute('aria-hidden', 'true');
        wrap.style.cssText = 'position:fixed;width:0;height:0;overflow:hidden';
        wrap.innerHTML = '<svg width="0" height="0"><filter id="sbCrispF" x="0" y="0" width="100%" height="100%"><feConvolveMatrix order="3" preserveAlpha="true" kernelMatrix="0 -0.45 0 -0.45 2.8 -0.45 0 -0.45 0"/></filter></svg>';
        doc.body.appendChild(wrap);
      }
      if (wrap) wrap.style.display = (on && lvl >= 2) ? '' : 'none';
      var st = doc.getElementById('sbCrispStyle');
      if (!st) {
        st = doc.createElement('style');
        st.id = 'sbCrispStyle';
        (doc.head || doc.body).appendChild(st);
      }
      var want = lvl >= 2
        ? 'video{filter:url(#sbCrispF) contrast(1.03) saturate(1.06);}'
        : 'video{filter:contrast(1.03) saturate(1.06);}';
      if (st.textContent !== want) st.textContent = want;
      st.disabled = !on || lvl <= 0;
    } catch(e){}
  }
  function crispAll(){
    // 0.272: the fallback is the CHEAP pass, never the convolve - the shell
    // injects the real level before this body runs (PicturePass.level), and
    // an expensive per-frame default must never win by accident.
    var lvl = window.__sbCrispLvl == null ? 1 : window.__sbCrispLvl;
    var on = !window.__sbSlow && lvl > 0;
    crispTo(document, on, lvl);
    try {
      for (var i = 0; i < window.frames.length; i++) {
        var fd = null;
        try { fd = window.frames[i].document; } catch(e2){}
        if (fd) crispTo(fd, on, lvl);
      }
    } catch(e){}
  }
  crispAll();
  // Motion clarity (0.52): measure the REAL content frame rate from the
  // decoded frames (rVFC mediaTime deltas) and report it once. The shell
  // then asks the display for a matching refresh mode - integer multiples
  // kill judder (24fps on 120Hz runs an even 5:5 cadence) and the highest
  // matching refresh cuts sample-and-hold smear in fast motion. Watches
  // the shell video AND the same-origin player iframe. 0.74: the rVFC
  // loop stays as the FRAME PUMP for the freeze detector (it stops when
  // frames stop - that IS the signal), the fps math runs once, and the
  // scan interval retires itself after a video is found.
  function fpsWatch(){
    var v = findVideo();
    if (!v || v.__sbFps || typeof v.requestVideoFrameCallback !== 'function') return;
    v.__sbFps = true;
    window.__sbFpsOn = true;
    var last = -1, hits = 0, acc = 0, sent = false;
    function cb(now, meta){
      window.__sbFrameAt = Date.now();
      window.__sbFrameSeen = true;
      try {
        var mt = meta && meta.mediaTime;
        if (typeof mt === 'number') {
          // Jank detector (0.78): a 1-10s media gap between consecutive
          // frames is the pipeline choking (bigger = a seek, not jank).
          // Three in 20s = the stutter class - the shell lightens the
          // stream BEFORE it escalates into mute + freeze.
          if (window.__sbLastMt != null) {
            var gap = mt - window.__sbLastMt;
            if (gap > 1 && gap < 10) {
              var jt = window.__sbJankTimes || (window.__sbJankTimes = []);
              jt.push(Date.now());
              while (jt.length > 3) jt.shift();
              if (jt.length >= 3 && Date.now() - jt[0] < 20000 &&
                  Date.now() - (window.__sbJankSent || 0) > 30000) {
                window.__sbJankSent = Date.now();
                jt.length = 0;
                send('video:jank', {});
              }
            }
          }
          window.__sbLastMt = mt;
          if (!sent) {
            if (last >= 0) {
              var d = mt - last;
              if (d > 0.004 && d < 0.25) { acc += d; hits++; }
            }
            last = mt;
            if (hits >= 24 && acc > 0) {
              sent = true;
              var fps = Math.round(hits / acc);
              if (fps >= 15 && fps <= 121) send('video:fps', { fps: fps });
            }
          }
        }
      } catch(e){}
      v.requestVideoFrameCallback(cb);
    }
    v.requestVideoFrameCallback(cb);
    if (window.__sbFpsInt) { clearInterval(window.__sbFpsInt); window.__sbFpsInt = null; }
  }
  window.__sbFpsInt = setInterval(fpsWatch, 1000);
  window.__sb = {
    play: function(){
      var v=document.querySelector('video'); if(v) v.play();
      if (ANIPM) anipmSend('play', {});
      else if (VZ || VB) post({type:'play'});
      else if (VR || VC || VS) tapSurface();
      try{window.postMessage({type:'cinesrc:command',command:'play',args:[]},'*');}catch(e){}
    },
    pause: function(){
      var v=document.querySelector('video'); if(v) v.pause();
      if (ANIPM) anipmSend('pause', {});
      else if (VZ || VB) post({type:'pause'});
      else if (VR || VC || VS) tapSurface();
      try{window.postMessage({type:'cinesrc:command',command:'pause',args:[]},'*');}catch(e){}
    },
    seek: function(t){
      var v=document.querySelector('video'); if(v) v.currentTime=t;
      if (ANIPM) anipmSend('seek', {time: t});
      else if (VR) post({type:'vidrift:resume', currentTime: t});
      else if (VZ) {
        if (!window.__sbZenOn) { window.__sbZenQ = t; }
        else post({type:'seek', time: Math.floor(t)});
      }
      else if (VB) boltSeek(t);
      try{window.postMessage({type:'cinesrc:command',command:'seek',args:[t]},'*');}catch(e){}
    },
    mute: function(m){
      window.__sbUserMuted = !!m;
      // StabilityGuard (0.120): user MUTE INTENT lives on the page too -
      // the L2 unmute nudge checks this flag and never fights a mute the
      // viewer asked for (web _userMuteIntent parity).
      window._userMuteIntent = !!m;
      var v=document.querySelector('video'); if(v) v.muted=!!m;
      if (ANIPM) anipmSend('setMuted', {muted: !!m});
      // VidBolt speaks volume (its message contract): 0 mutes, 1 restores.
      if (VB) post({type:'volume', volume: m?0:1});
      try{window.postMessage({type:'cinesrc:command',command:'setMuted',args:[!!m]},'*');}catch(e){}
    },
    rate: function(r){
      var v=document.querySelector('video'); if(v) v.playbackRate=r;
      if (ANIPM) anipmSend('setPlaybackRate', {rate: r});
      // VidBolt speaks speed through its mobile-option contract (0.42).
      if (VB) post({type:'mobile-option', option:'speed', value:r});
      try{window.postMessage({type:'cinesrc:command',command:'setPlaybackRate',args:[r]},'*');}catch(e){}
    },
    q: function(n){ if(ANIPM) anipmSend('setQuality', {height: n}); },
    lang: function(l){ if(ANIPM) anipmSend('setLanguage', {lang: l}); },
    subs: function(on, label){ if(ANIPM) anipmSend('setSubtitles', on ? {enabled: true, label: label||''} : {enabled: false}); },
    // VidBolt audio + subtitle tracks (0.41): its own mobile-option message
    // contract - audio matches by LABEL, subtitles by INDEX into its track
    // list. vbsub also flips the textTrack modes so the change SHOWS even
    // if the index lands on the lazy-loaded half of the list.
    vbaudio: function(val){
      try{ for (var i = 0; i < window.frames.length; i++) window.frames[i].postMessage({type:'mobile-option', option:'audio', value:String(val)}, '*'); }catch(e){}
    },
    vbsub: function(val){
      // 0.54: value is their H index (engine tracks ++ resolve subtitles) -
      // numeric only, labels made both the command and the flip no-op (no
      // captions ever appeared). Their pipeline loads external picks and
      // their cue overlay draws them (hidden tracks), so only the native
      // half gets a visibility flip (0.41 rule).
      var idx = parseFloat(val);
      try{ for (var i = 0; i < window.frames.length; i++) window.frames[i].postMessage({type:'mobile-option', option:'subtitles', value: String(val)}, '*'); }catch(e){}
      try{
        var fw = window.frames[0];
        var v = fw && fw.document && fw.document.querySelector('video');
        if (!v || !v.textTracks) return;
        if (idx < 0) {
          for (var j = 0; j < v.textTracks.length; j++) v.textTracks[j].mode = 'disabled';
          return;
        }
        if (!Number.isFinite(idx)) return;
        var extEls = v.querySelectorAll('track');
        var ext = [];
        for (var e2 = 0; e2 < extEls.length; e2++) ext.push(extEls[e2].track);
        var nat = [];
        for (var i2 = 0; i2 < v.textTracks.length; i2++) {
          if (ext.indexOf(v.textTracks[i2]) < 0) nat.push(i2);
        }
        if (idx < nat.length) {
          for (var j2 = 0; j2 < v.textTracks.length; j2++) v.textTracks[j2].mode = 'hidden';
          v.textTracks[nat[idx]].mode = 'showing';
        }
      }catch(e){}
    },
    // VidBolt quality (0.50): sourceQuality by the file's own quality label
    // (their setFile path) or quality by level index (their setQuality path)
    // - the option name always travels verbatim with the value.
    vbqual: function(opt, val){
      try{ for (var i = 0; i < window.frames.length; i++) window.frames[i].postMessage({type:'mobile-option', option:String(opt), value:String(val)}, '*'); }catch(e){}
      VBT.qualSel = String(val); vbPublish();
    },
    autoNext: function(on){ if(ANIPM) anipmSend('setAutoNext', {on: !!on}); },
    autoSkip: function(on){ if(ANIPM) anipmSend('setAutoSkip', {on: !!on}); },
    // Slow-network autopilot hook (0.75): stands the Crisp style down
    // while the shell recovers - the picture pass is cosmetic and must
    // never compete with playback.
    slow: function(on){ window.__sbSlow = !!on; crispAll(); },
    // Crisp level (0.78): 2 = full, 1 = color-only (TV), 0 = off.
    crispMode: function(l){ window.__sbCrispLvl = l; crispAll(); }
  };
  // VidBolt track discovery (0.41/0.43): the wrapper page and the player
  // iframe share origin (both vidbolt.pro), so we read the player's own
  // resolve data for its audio languages + subtitle labels - REAL names
  // only, no stream URL ever leaves the WebView. The player's own
  // mobile-panel delegation (narrow viewports) merges into the same
  // snapshot with its exact command values.
  var VBT = { audios: {}, subs: {}, audioSel: "", subSel: "", quals: {}, qualsByLang: {}, mp4ByLang: {}, qualSel: "" };
  var VB_RESOLVE = {};
  var VB_PENDING = {};
  var VB_PUBSIG = "";
  function vbPublish(){
    var au = Object.keys(VBT.audios), su = Object.keys(VBT.subs);
    var qr = Object.keys(VBT.quals).map(function(k){ return VBT.quals[k]; });
    var qb = Object.keys(VBT.qualsByLang);
    if (!au.length && !su.length && !qr.length && !qb.length) return;
    // Publish only REAL changes (0.70): the discovery retries used to push
    // an identical snapshot every tick and recomposed the player for
    // nothing on a weak TV.
    var sig = au.join() + "#" + su.join() + "#" + qr.length + "#" + qb.join() + "#" + VBT.audioSel + "#" + VBT.subSel + "#" + VBT.qualSel + "#" + JSON.stringify(VBT.mp4ByLang);
    if (sig === VB_PUBSIG) return;
    VB_PUBSIG = sig;
    send("vb:tracks", {
      audios: au.map(function(v){ return { label: VBT.audios[v] || v, value: v }; }),
      subs: su.map(function(v){ return { label: VBT.subs[v] || v, value: v }; }),
      audioSel: VBT.audioSel || "",
      subSel: VBT.subSel || "",
      quals: qr,
      qualsByLang: VBT.qualsByLang,
      mp4ByLang: VBT.mp4ByLang,
      qualSel: VBT.qualSel || ""
    });
  }
  function vbLabelOf(track, i){
    try {
      var nm = track && track.label;
      if (nm && !/^(native|original|default|und|track \d+)$/i.test(nm)) return nm;
      if (track && track.language) {
        try {
          var dn = new Intl.DisplayNames(["en"], {type: "language"});
          var got = dn.of(track.language);
          if (got) return got;
        } catch(e2){}
        return track.language;
      }
    } catch(e){}
    return "Track " + (i + 1);
  }
  // Route from the EMBED URL first (0.69): fw.__VB__ can surface late on a
  // slow TV and the old 0/5/15s track polls all missed it - the audio list
  // came up empty and the Tagalog dub "disappeared". The iframe src is
  // known the moment the wrapper page exists, so the REAL audio tracks
  // always appear.
  function vbRoute(){
    try {
      var src = "";
      var f = document.querySelector("iframe");
      if (f && f.src) src = f.src;
      if (!src) {
        var col = document.getElementsByTagName("iframe");
        if (col && col.length) src = col[0].src || "";
      }
      var m = src.match(/\/tv\/(\d+)\/(\d+)\/(\d+)/);
      if (m) return { type: "tv", id: m[1], season: m[2], episode: m[3] };
      m = src.match(/\/anime\/mal\/(\d+)\/(\d+)/);
      if (m) return { type: "anime", id: m[1], season: 0, episode: m[2] };
      m = src.match(/\/movie\/(\d+)/);
      if (m) return { type: "movie", id: m[1], season: 0, episode: 0 };
    } catch(e){}
    try {
      var fw2 = window.frames[0];
      var bt2 = fw2 && fw2.__VB__ && fw2.__VB__.title;
      if (bt2) return { type: bt2.type || "tv", id: bt2.id, season: bt2.season || 0, episode: bt2.episode || 0 };
    } catch(e){}
    return null;
  }
  // 0.71 Tagalog-first for K-Dramas: VidBolt's catalog rotates (the dub was
  // there and later gone from every server). When the boot asked for Tagalog
  // (audio=Tagalog) and the playing server has none, sweep the other servers
  // (their only= param) and switch to the first one that carries a
  // Tagalog/Filipino dub - the moment any server has it again the app finds
  // it by itself. Korean remains the fallback (house rule).
  var VB_SWEEP = 0;
  function vbSweepTagalog(q){
    try {
      if (VB_SWEEP) return;
      var f0 = document.querySelector("iframe");
      var src0 = (f0 && f0.src) || "";
      if (src0.indexOf("audio=Tagalog") < 0) return;
      VB_SWEEP = 1;
      var fwS = window.frames[0];
      var list = (fwS && fwS.__VB__ && fwS.__VB__.servers) || [];
      var ids = [];
      for (var si = 0; si < list.length; si++) if (list[si] && list[si].id) ids.push(list[si].id);
      var idx = 0;
      var step = function(){
        if (idx >= ids.length) { VB_SWEEP = 2; return; }
        var id = ids[idx++];
        fetch("/api/resolve?" + q + "&only=" + encodeURIComponent(id)).then(function(x2){ return x2.ok ? x2.json() : {}; }).then(function(j2){
          var ss = (j2 && j2.stream && j2.stream.sources) || [];
          var hit = false;
          for (var k2 = 0; k2 < ss.length; k2++) {
            var lg = String((ss[k2] && ss[k2].language) || "").toLowerCase();
            if (lg.indexOf("tagalog") >= 0 || lg.indexOf("filipino") >= 0 || lg === "fil" || lg === "tl") { hit = true; break; }
          }
          if (hit) {
            VB_SWEEP = 2;
            try{ for (var fw4 = 0; fw4 < window.frames.length; fw4++) window.frames[fw4].postMessage({type:'mobile-option', option:'server', value:id}, '*'); }catch(e){}
            return;
          }
          step();
        }, function(){ step(); });
      };
      step();
    } catch(e){}
  }
  function vbTracks(){
    try {
      var fw = window.frames[0];
      var r = vbRoute();
      if (!r || r.id == null) return;
      var q = "type=" + encodeURIComponent(r.type) + "&id=" + encodeURIComponent(r.id);
      if (r.type === "tv" && r.season) q += "&season=" + encodeURIComponent(r.season);
      if (r.episode) q += "&episode=" + encodeURIComponent(r.episode);
      // One resolve fetch per episode (0.52): the 0/5/15s track polls all
      // read the same snapshot - only the textTracks scan is redone (they
      // surface late). The stream URL never leaves the WebView.
      function applyStream(j){
        try {
          var s = (j && j.stream) || null;
          var anime = r.type === "anime";
          ((s && s.sources) || []).forEach(function(n){
            var l = n && n.language;
            if (!l) return;
            // their audio labels: en() maps only for anime routes
            var lab = anime ? (/^japanese$/i.test(l) ? "Japanese (Sub)" : /^english$/i.test(l) ? "English (Dub)" : l) : l;
            VBT.audios[lab] = lab;
            // Quality ladder PER LANGUAGE (0.50): VidBolt's sources are
            // language x quality files - the picker only lists what the
            // current language really has (sourceQuality by its exact
            // quality label). Provider-reported strings verbatim - a stream
            // without a higher rung never shows one.
            var qz = n && n.quality ? String(n.quality) : "";
            if (qz) {
              if (!VBT.qualsByLang[lab]) VBT.qualsByLang[lab] = [];
              if (VBT.qualsByLang[lab].indexOf(qz) < 0) VBT.qualsByLang[lab].push(qz);
              // Progressive MP4 rungs per language (0.75): the slow-network
              // autopilot prefers a real MP4 file over same-quality HLS
              // segments (one steady stream instead of many small fetches).
              // Provider-reported kinds only - nothing invented.
              if (String(n.kind || "").toLowerCase() === "mp4") {
                if (!VBT.mp4ByLang[lab]) VBT.mp4ByLang[lab] = [];
                if (VBT.mp4ByLang[lab].indexOf(qz) < 0) VBT.mp4ByLang[lab].push(qz);
              }
            }
          });
          // VidBolt subtitle ROWS carry their command INDEX (0.54 fix):
          // setSubtitle indexes H = [engine tracks] ++ [resolve subtitles]
          // and only reacts to finite numbers - the old label values made
          // every tap a silent no-op (no captions ever appeared). Mirror H
          // exactly: native textTracks WITHOUT a <track> element first (the
          // engine half, their own filter), then the resolve subtitles in
          // order (the external half their loader serves).
          try {
            var v = fw.document && fw.document.querySelector("video");
            if (v && v.textTracks) {
              var extEls = v.querySelectorAll("track");
              var ext = [];
              for (var e2 = 0; e2 < extEls.length; e2++) ext.push(extEls[e2].track);
              var nat = [];
              for (var i = 0; i < v.textTracks.length; i++) {
                if (ext.indexOf(v.textTracks[i]) < 0) nat.push(i);
              }
              VBT.subs = {};
              for (var k = 0; k < nat.length; k++) {
                VBT.subs[String(k)] = vbLabelOf(v.textTracks[nat[k]], k);
              }
              ((s && s.subtitles) || []).forEach(function(n, j){
                var l = n && n.label;
                if (l) VBT.subs[String(nat.length + j)] = l;
              });
            }
          } catch(e2){}
          vbPublish();
          vbSweepTagalog(q);
        } catch(e2){}
      }
      if (VB_RESOLVE[q]) applyStream(VB_RESOLVE[q]);
      // 0.70: (a) ask ONLY after their player bootstrap (fw.__VB__) - the
      // session it registers is what fills /api/resolve with sources, and
      // the early 0.69 query used to CACHE THE EMPTY ANSWER so the real
      // audio tracks (the Tagalog dub) vanished everywhere; (b) one fetch
      // in flight per episode - no storm on slow wifi (storms slowed the
      // video start too); (c) cache ONLY answers that really carry sources,
      // empties stay retryable.
      else if (fw && fw.__VB__ && !VB_PENDING[q]) {
        VB_PENDING[q] = 1;
        fetch("/api/resolve?" + q).then(function(rr){ return rr.ok ? rr.json() : {}; }).then(function(j){
          VB_PENDING[q] = 0;
          var st = j && j.stream;
          if (st && st.sources && st.sources.length > 0) VB_RESOLVE[q] = j;
          applyStream(j);
        }, function(){ VB_PENDING[q] = 0; });
      }
    } catch(e){}
  }
  // VidBolt's narrow-viewport gate (Bt) is opened by the matchMedia shim the
  // wrapper injects into the player DOCUMENT before their module evaluates
  // (vbShimmedDoc + the shell injector). 0.47: a runtime poll here kept
  // landing in the iframe's transient about:blank doc (it has a head too)
  // and the shim never reached the real player, so TV taps stayed dead.
  if (VB) {
    vbTracks();
    // Keep asking until the REAL tracks land (0.69): slow TVs outlived the
    // old 0/5/15s polls and the audio list came up empty ("the Tagalog dub
    // disappeared"). The resolve fetch itself stays once-per-episode (the
    // VB_RESOLVE snapshot) - only the textTracks scan is redone.
    var vbTries = 0;
    var vbTimer = setInterval(function(){
      vbTries++;
      vbTracks();
      // Stop once a REAL answer is cached (not merely when some label
      // appeared) - a panel-only snapshot would stop the retries before
      // the resolve ever succeeded. 40 tries = 2 min cap.
      var have = false;
      for (var vk in VB_RESOLVE) { if (VB_RESOLVE.hasOwnProperty(vk)) { have = true; break; } }
      if (have || vbTries > 40) clearInterval(vbTimer);
    }, 3000);
  }
  if (ANIPM) {
    hello();
    var tries = 0;
    var timer = setInterval(function(){ if (live || ++tries > 10) { clearInterval(timer); return; } hello(); }, 1000);
  }
})();
"""

/* ==================== StabilityGuard (0.120) hooks ====================
   Small documented-command snippets the stability ladder runs through the
   SAME evaluateJavascript seam as everything else. Each is wrapped so a
   surface without the command is a clean no-op. */

/** L1 truth poke (documented CineSrc command surface - the page defines
    sendCmd): re-request paused/muted/rate so the REAL state flows back
    through the bridge. NEVER reloads - that is the whole point of L1. */
private val GUARD_POKE_JS =
    "try{sendCmd(\"getPaused\");sendCmd(\"getMuted\");sendCmd(\"getPlaybackRate\");}catch(e){}"

/** L2 audio continuity: the documented setMuted(false) nudge - ONLY when
    the viewer has not intentionally muted (window._userMuteIntent). */
private val GUARD_UNMUTE_JS =
    "try{if(!window._userMuteIntent){sendCmd('setMuted',[false]);}}catch(e){}"

/** L3 controlled kick: documented pause/play commands, ~600ms apart,
    position/tracks/settings untouched. */
private val GUARD_KICK_PAUSE_JS =
    "try{sendCmd('pause');}catch(e){try{window.__sb&&window.__sb.pause();}catch(e2){}}"
private val GUARD_KICK_PLAY_JS =
    "try{sendCmd('play');}catch(e){try{window.__sb&&window.__sb.play();}catch(e2){}}"

/** Authoritative element read (L1 truth source the bridge thinning cannot
    lose): real values off the live <video> only - webkitAudioDecodedByteCount
    reports "audio pipeline silent" (frozen counter = dead audio the muted
    flag can never show) and reads -1/absent honestly when unavailable. */
private val GUARD_READ_JS =
    "(function(){try{var v=null;try{v=document.querySelector('video');}catch(e){}" +
        "if(!v){try{var fw=window.frames[0];if(fw&&fw.document)v=fw.document.querySelector('video');}catch(e2){}}" +
        "if(!v)return{ok:2};" +
        "var a=-1;try{a=(typeof v.webkitAudioDecodedByteCount==='number')?v.webkitAudioDecodedByteCount:-1;}catch(e3){}" +
        "return{ok:1,p:v.currentTime||0,pa:!!v.paused,m:!!v.muted," +
        "vol:(typeof v.volume==='number')?v.volume:-1," +
        "r:(typeof v.playbackRate==='number')?v.playbackRate:-1,a:a};}catch(e){return{ok:0};}})()"

/** One authoritative-read answer. ok=false: the eval answered but no video
    is reachable; dead=true: the eval NEVER answered (silent zombie
    renderer - the 0.74 class where evaluateJavascript becomes a no-op). */
private class GuardRead(
    val ok: Boolean = false,
    val dead: Boolean = false,
    val pos: Float = -1f,
    val paused: Boolean = true,
    val muted: Boolean = false,
    val volume: Float = -1f,
    val rate: Float = -1f,
    val audioDecoded: Long = -1L,
)

private fun parseGuardRead(raw: String?): GuardRead {
    return try {
        val o = org.json.JSONObject(raw ?: return GuardRead())
        if (o.optInt("ok", 0) != 1) return GuardRead()
        GuardRead(
            ok = true,
            pos = o.optDouble("p", -1.0).toFloat(),
            paused = o.optBoolean("pa", true),
            muted = o.optBoolean("m", false),
            volume = o.optDouble("vol", -1.0).toFloat(),
            rate = o.optDouble("r", -1.0).toFloat(),
            audioDecoded = o.optLong("a", -1L),
        )
    } catch (e: Exception) {
        GuardRead()
    }
}

/** Player state holder (0.76): the player keeps its states on ONE
    remembered object instead of a hundred local delegates. The 0.65 lesson
    (JVM 64KB method limit) already moved the big layers out; by 0.75 the
    remaining local remember() preambles + per-state lambda captures still
    overflowed the register file - D8 emitted a primitive move over a boxed
    Integer and ART rejected the whole class ("copy-cat" VerifyError: the TV
    crashed at BOOT because TvLegend pulls KeyChip from this class). One
    holder = one remember = the method stays small as features grow. */
private class PlayerMem(
    title: Title,
    season: Int,
    episode: Int,
    mal: Int?,
    ani: Int?,
    lang: String?,
    resumeAt: Float,
    bootMirror: String,
    ctx: android.content.Context,
) {
    val subPref = Store.subsPref(ctx, title.type, title.id) // 3.0: read by the identity guard
    var playing by mutableStateOf(true)
    var cur by mutableFloatStateOf(resumeAt)
    var dur by mutableFloatStateOf(0f)
    var muted by mutableStateOf(false)
    var rateIdx by mutableIntStateOf(0)
    var cinesrcQ by mutableStateOf("")
    var scrub by mutableFloatStateOf(-1f)
    var showEps by mutableStateOf(false)
    var epSeason by mutableIntStateOf(season)
    var epNumber by mutableIntStateOf(episode)
    var skips by mutableStateOf(IntroDb.Skips(listOf(), listOf(), listOf()))
    var web by mutableStateOf<WebView?>(null)
    var webGen by mutableIntStateOf(0)
    // 3.0: the audio tap rides the Media3 sink wherever the owned player
    // runs (the ONLY surface with lawful native audio - provider embeds
    // stay honestly unavailable). A passthrough tee: playback is never
    // altered, PCM is consumed by the analysis and released. The position
    // mirror is maintained on the main thread (~4Hz) and read on the
    // audio thread for block stamping (volatile-only, no locks).
    @Volatile var posMirrorPos = 0f
    @Volatile var posMirrorAt = 0L
    @Volatile var posMirrorRate = 1f
    val subSync3Tap = if (AppEnv.hlsTest) SubSync3Tap.create(
        position = {
            // audio-thread-safe: reads only the @Volatile mirror
            val dt = (System.nanoTime() - posMirrorAt) / 1_000_000_000f
            posMirrorPos + (if (dt in 0f..5f) dt else 0f)
        },
        rate = { posMirrorRate },
    ) else null
    val hlsPlayer = if (AppEnv.hlsTest) ExoPlayer.Builder(ctx)
        .setRenderersFactory(object : androidx.media3.exoplayer.DefaultRenderersFactory(ctx) {
            override fun buildAudioSink(
                context: android.content.Context,
                enableFloatOutput: Boolean,
                enableAudioTrackPlaybackParams: Boolean,
            ): androidx.media3.exoplayer.audio.AudioSink =
                androidx.media3.exoplayer.audio.DefaultAudioSink.Builder(context)
                    .setAudioProcessors(arrayOf(subSync3Tap!!))
                    .build()
        })
        .build().also { it.playWhenReady = true } else null
    var hlsLoaded by mutableStateOf(false)
    var layer by mutableStateOf(LAYER_VIDEO)
    var lastSave by mutableLongStateOf(0L)
    var mirror by mutableStateOf(bootMirror)
    var gotMedia by mutableStateOf(false)
    var hopped by mutableStateOf(false)
    var lastMediaAt by mutableLongStateOf(0L)
    var pendingSeek by mutableStateOf(if (resumeAt > 0f && !urlCarriesStart(bootMirror)) resumeAt else -1f)
    var chromeVisible by mutableStateOf(true)
    var pokeTick by mutableIntStateOf(0)
    val main = Handler(Looper.getMainLooper())
    val tuGate = java.util.concurrent.atomic.AtomicLong(0L)
    var showSubs by mutableStateOf(false)
    var subs by mutableStateOf<SubFile?>(null)
    var wyzLang by mutableStateOf("en")
    var wyzItems by mutableStateOf(listOf<WyzItem>())
    var subMsg by mutableStateOf("")
    var wyzBusy by mutableStateOf(false)
    var subPos by mutableStateOf(subPref.pos)
    var subOffset by mutableFloatStateOf(subPref.offset)
    // 3.0: drift scale rides the SAME after-clock seam (corrected =
    // cue*scale + offset); the boot restore keeps legacy behavior, the
    // fingerprint guard (setSub) decides whether it survives a file switch
    var subScale by mutableFloatStateOf(1f)
    // 3.0: once the user touches the ladder / Sync This Line, manual timing
    // outranks automatic - audio analysis advises only (web parity)
    var subUser by mutableStateOf(false)
    // Smart Subtitle Engine 3.0 (audio-aware sync) - plain state mirroring
    // the web SUBSYNC3 object: idle|capturing|analyzing|verified|estimated|
    // refused|unavailable. Labels come from MEASURED evidence only.
    var subSync3State by mutableStateOf("idle")
    var subSync3Win by mutableStateOf(0) // adaptive window plan 45/90/120s
    var subSync3NextAt by mutableFloatStateOf(0f)
    var subSync3Forced by mutableStateOf(false)
    var subSync3Busy by mutableStateOf(false)
    var subSync3Tok by mutableStateOf(0) // identity changes retire in-flight work
    val subSync3Results = java.util.Collections.synchronizedList(ArrayList<SubSync3.Result>())
    // Engine 4.0: AudioPlaybackCapture listener. THE reason the engine can
    // actually run against provider content on Android - a WebView's audio is
    // reachable here (it never is on the web). Only ever created after the
    // platform's own MediaProjection consent dialog; never silently.
    var playbackTap by mutableStateOf<com.streambox.nativeapp.playback.PlaybackAudioTap?>(null)
    // Section 15 evidence taxonomy: the ONLY labels we emit. Speech-TIMING
    // evidence is never labelled dialogue verification.
    var subEvidence by mutableStateOf("")
    var sub4Note by mutableStateOf("")
    var sub4LastReject by mutableStateOf("")
    var sub4LastAsr by mutableStateOf("")
    var sub4LastMatch by mutableStateOf("")
    var sub4LastSuccess by mutableStateOf("")
    var subSyncMode by mutableStateOf("auto") // auto | manual | auto-manual
    // Smart Video Enhancement 1.0 - picture only, never device brightness
    var picOn by mutableStateOf(Store.pictureOn(ctx))
    var picPreset by mutableStateOf(com.streambox.nativeapp.playback.PictureEnhance.Preset.fromKey(Store.picturePreset(ctx)))
    var picStrength by mutableFloatStateOf(Store.pictureStrength(ctx))
    var picCompat by mutableStateOf("")
    var subStyle by mutableStateOf(Store.subStyle(ctx))
    var anipmQs by mutableStateOf(listOf<Int>())
    var anipmQ by mutableStateOf<Int?>(null)
    var anipmLang by // Start language: the detail SUB|DUB pick wins, else the pinned
        // house default (Dragon Ball dub, everything else sub).
        mutableStateOf(
            lang?.takeIf { it == "dub" || it == "sub" }
                ?: (if (title.name.contains("dragon ball", true)) "dub" else "sub")
        )
    var anipmSubLabels by mutableStateOf(listOf<String>())
    var anipmSubIdx by mutableIntStateOf(-1)
    // provider subtitle FILE urls by label (raw inner-player tracks - the
    // shell's own snapshot strips these, our shim forwards them) - 0.93
    var anipmSubUrls by mutableStateOf(mapOf<String, String>())
    var vbAudios by mutableStateOf(listOf<Pair<String, String>>())
    var vbSubs by mutableStateOf(listOf<Pair<String, String>>())
    var vbAudioSel by mutableStateOf("")
    var vbSubSel by mutableStateOf("")
    var contentLang by mutableStateOf(title.lang)
    var koManual by mutableStateOf(false)
    var koAudioCmd by mutableStateOf("")
    var koSubCmd by mutableStateOf("")
    var vbQualRows by mutableStateOf(listOf<Triple<String, String, String>>())
    var vbQualsByLang by mutableStateOf(mapOf<String, List<String>>())
    var vbQualSel by mutableStateOf("")
    var vbMp4 by mutableStateOf(mapOf<String, List<String>>())
    var slowSession by mutableStateOf(false)
    var netNote by mutableStateOf("")
    var bootAt by mutableStateOf(0L)
    var firstTuAfterLoad by mutableStateOf(true)
    val prefetched = java.util.Collections.synchronizedSet(HashSet<String>())
    val sliderFR = FocusRequester()
    val playFR = FocusRequester()
    val skipFR = FocusRequester()
    val keySinkFR = FocusRequester()
    val epsFirstFR = FocusRequester()
    val serverFirstFR = FocusRequester()
    var showThanks by mutableStateOf(false)
    // "ours" = OUR styled captions (float with the bar + pill); a provider
    // track pick stands ours down so two caption layers never stack (0.92)
    var subsOwn by mutableStateOf(true)
    // which episode the loaded subtitle file belongs to (0.94: a new episode
    // must never inherit the previous episode's file)
    var subsFor by mutableStateOf("")
    // 0.273 chain-first subtitles: [subsChainTried] = the auto-match chain
    // had its chance for this episode; [subsAutoDone] = the caption question
    // is resolved (chain win, provider fallback, or the user chose one).
    // The provider-track fallback waits for BOTH before ever speaking.
    var subsChainTried by mutableStateOf(false)
    var subsAutoDone by mutableStateOf(false)
    // wall clock of the last timeupdate (bridge thins to ~4Hz; the caption
    // lookup extrapolates between updates so text never lands late)
    var curAt by mutableLongStateOf(0L)
    // Provider-message PULSE for the caption clock's stall evidence (web
    // _provMsgAt parity, 0.220): stamped on EVERY provider message (even
    // the throttled timeupdates) from the bridge binder thread - a plain
    // volatile, never Compose state (no recomposition churn).
    @Volatile
    var lastProvMsgAt = 0L
    // the caption repaint clock (120ms) - on PlayerMem per the 0.76 rule
    var capTick by mutableLongStateOf(0L)
    // Caption media-clock ESTIMATOR (0.210, web capNow() parity): a plain
    // engine object (no Compose state) that owns the caption timeline -
    // rate-scaled free-run, learned transport-lag compensation, seek snaps,
    // monotonic while playing. See playback/CaptionClock.kt.
    val capClock = CaptionClock()
    var seasonList by mutableStateOf(listOf<SeasonInfo>())
    var seasonEps by mutableIntStateOf(0)
    var routeMal by mutableStateOf(mal)
    var routeAni by mutableStateOf(ani)
    var epBase by mutableIntStateOf(0)
    var resolvedSeason by mutableIntStateOf(-1)
    var pendingLoadAt by mutableFloatStateOf(-1f)
    var lastLoadAtMs by mutableStateOf(0L)
    // Next-episode button debounce (0.88): a double OK press on the pill used
    // to fire goNext() twice and land on E+2. One advance per 600ms.
    var lastAdvanceAtMs by mutableStateOf(0L)
    // Load GENERATION (0.78): bumps on every load() so the post-load
    // re-asserts (mute state, Crisp level, play nudges) re-arm after EVERY
    // reopen - a heal reload used to land silent on TV and stay paused.
    var loadGen by mutableIntStateOf(0)
    var endedHandled by mutableStateOf(false)
    var booted by mutableStateOf(false)
    var lastSeekCmdAt by mutableStateOf(0L)
    var seekJob by mutableStateOf<kotlinx.coroutines.Job?>(null)
    var lastRepPos by mutableFloatStateOf(-1f)
    var seenPos by mutableFloatStateOf(-1f)
    var lastMoveAt by mutableStateOf(0L)
    var stallStep by mutableIntStateOf(0)
    var stallKick by mutableIntStateOf(0)
    var epsList by mutableStateOf(listOf<Ep>())
    var epsBusy by mutableStateOf(false)
    // Episodes-sheet BROWSE cursor (0.88): the S-/S+ stepper used to mutate
    // epSeason (the PLAYING season) with no load - every progress save then
    // persisted (S2, E5) with S1E5's position and Continue Watching pointed at
    // the wrong episode. The sheet browses on its own season + list; a card
    // tap is the only thing that commits epSeason.
    var sheetSeason by mutableIntStateOf(season)
    var sheetEps by mutableStateOf(listOf<Ep>())
    var sheetBusy by mutableStateOf(false)
    var thanksSimilar by mutableStateOf(listOf<Title>())
    var cert by mutableStateOf("")
    var clock by mutableStateOf("")
    var bsTick by mutableIntStateOf(0)
    var autoSkip by mutableStateOf(Store.autoSkip(ctx))
    var autoDone by mutableStateOf("")
    // FluidMotion mode (0.110) - the Motion row's live label. The engine
    // itself holds the authoritative mode; this is the sheet's view of it.
    var fluidMode by mutableStateOf(FluidMotion.Profile.fromKey(Store.fluidMode(ctx)))
    // StabilityGuard (0.120): user-pause INTENT (only the app's own pause
    // toggle / room pause sets it - a provider pause event never does) and
    // the three persisted settings that gate the guard's subsystems.
    var userPaused by mutableStateOf(false)
    var userPauseCmdAt by mutableStateOf(0L)
    var stabOn by mutableStateOf(Store.stabilityGuard(ctx))
    var stabAudio by mutableStateOf(Store.stabilityAudio(ctx))
    var stabSubs by mutableStateOf(Store.stabilitySubResync(ctx))
}

/** Receives player events forwarded by the injected JS hook. */
class SBBridge(private val on: (String, String) -> Unit) {
    @JavascriptInterface
    fun event(type: String, json: String) {
        try {
            on(type, json)
        } catch (e: Exception) {
        }
    }
}

private val RATES = listOf(1f, 1.25f, 1.5f, 2f, 0.5f)

// CineSrc quality cycle (website QLEVELS contract): ONLY ""/1080/720/480.
// "2160" is never sent anywhere - house rule (qa.js pins both sides).
private val CINE_Q = listOf("", "1080", "720", "480")

private val SUBLANGS = listOf(
    "en" to "EN", "es" to "ES", "fr" to "FR", "de" to "DE", "ar" to "AR",
    "hi" to "HI", "tl" to "TL", "pt" to "PT", "it" to "IT", "nl" to "NL",
    "ru" to "RU", "tr" to "TR", "id" to "ID",
)

/* Ad Shield (same battle-tested list as the Android wrapper): ad-network
   hosts die in shouldInterceptRequest on EVERY frame - ad scripts and
   popunders inside the embeds never load. Video/source hosts untouched. */
private val AD_HOSTS = setOf(
    "doubleclick.net", "googlesyndication.com", "googleadservices.com", "google-analytics.com",
    "googletagmanager.com", "adservice.google.com", "adnxs.com", "adsrvr.org", "adroll.com",
    "popads.net", "popcash.net", "propellerads.com", "propellerads.net", "popundertotal.com",
    "tapadu.com", "exoclick.com", "juicyads.com", "hilltopads.com", "highcpm.com",
    "adsterra.com", "adsterra.net", "histats.com", "hotjar.com", "facebook.net",
    "amazon-adsystem.com", "scorecardresearch.com", "outbrain.com", "taboola.com",
    "trafficjunky.net", "trafficjunky.com", "a-ads.com", "ads-mrg.com", "onclickmax.com",
    "adblokkster.com", "bc.vc", "bc-ads.com", "tsyndicate.com", "syndicat-france.com",
    // VidBolt's own injected ad rotator (seen live 0.41: do.miscoinbrassic).
    "miscoinbrassic.com",
)

private fun isAdHost(host: String): Boolean {
    if (host.isEmpty()) return false
    for (ad in AD_HOSTS) {
        if (host == ad || host.endsWith(".$ad")) return true
    }
    return false
}

private fun isProviderHost(host: String): Boolean {
    val h = host.lowercase(java.util.Locale.US)
    return h == "cinesrc.st" || h.endsWith(".cinesrc.st") ||
        h == "ani.pm" || h.endsWith(".ani.pm") ||
        h == "vidrift.net" || h.endsWith(".vidrift.net") ||
        h == "vidzen.fun" || h.endsWith(".vidzen.fun") ||
        h == "vidbolt.pro" || h.endsWith(".vidbolt.pro") ||
        h == "vidbolt.xyz" || h.endsWith(".vidbolt.xyz") ||
        h == "vidcore.org" || h.endsWith(".vidcore.org") ||
        h == "vidsrc.tw" || h.endsWith(".vidsrc.tw") ||
        h == "vidsrc.sh" || h.endsWith(".vidsrc.sh") ||
        h == "vidsrc3.created.app"
}

/* TV navigation layers, Netflix-style: at VIDEO the L/R keys seek and OK
   toggles play; Up/Down walk skip pill -> slider -> buttons where L/R
   navigates and OK clicks. Back walks layers first, then home. */
private const val LAYER_VIDEO = "video"
private const val LAYER_SKIP = "skip"
private const val LAYER_SLIDER = "slider"
private const val LAYER_BUTTONS = "buttons"

@SuppressLint("SetJavaScriptEnabled")
@Composable
fun PlayerScreen(
    title: Title,
    season: Int,
    episode: Int,
    mal: Int?,
    ani: Int?,
    lang: String? = null,
    onHome: () -> Unit,
    // Thank You screen (0.73): "More Like This" taps open the title's
    // detail page from the end-of-season screen.
    onOpen: (Title) -> Unit = {},
) {
    val ctx = LocalContext.current
    val big = AppEnv.isTv

    // Motion mode is per-player (0.52): leaving restores the display's own
    // refresh so the rest of the UI runs as the panel likes it.
    // Auto-landscape while playing (0.96): the video is 16:9 - phones and
    // tablets rotate to landscape for the playback session and return to
    // their own orientation on the way out. TVs don't rotate (their panel is
    // landscape already) - the lock is skipped there.
    DisposableEffect(Unit) {
        val act = ctx as? android.app.Activity
        val prevOrientation = act?.requestedOrientation
        if (act != null && !AppEnv.isTv) {
            try {
                act.requestedOrientation =
                    android.content.pm.ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
            } catch (e: Exception) {}
        }
        onDispose {
            restoreDisplayRate(ctx)
            try {
                if (act != null && prevOrientation != null) act.requestedOrientation = prevOrientation
            } catch (e: Exception) {}
        }
    }

    // Resume (Continue Watching / Detail Resume / My List): playback boots
    // at the SAVED spot for THIS episode (or this movie) - 0.35 fix, the
    // WebView boot hardcoded 0f so Continue Watching silently restarted
    // the title. Opening a different episode than the saved one starts it
    // fresh; anime rides the same seam (anipm carries start= in its URL).
    // remember()'d: this used to re-read the store on EVERY recomposition
    // of the player body (multiple times a second during playback).
    val resumeAt = remember(title.type, title.id, season, episode) {
        run {
            val sp = Store.progressList(ctx).firstOrNull { it.type == title.type && it.id == title.id }
            // a finished title must never boot at its credits: the same guard the
            // Episodes sheet uses (done flag + the 95% tail) - without it Play on a
            // watched episode opened on the last seconds and froze / auto-advanced
            if (sp != null && !sp.done && sp.cur > 5f &&
                (title.type == "movie" || (sp.season == season && sp.episode == episode)) &&
                !(sp.dur > 0 && sp.cur >= sp.dur * 0.95f)
            ) sp.cur else 0f
        }
    }

    // CineSrc quality pick ("" = Auto): rides the embed URL, so a change
    // reopens at the current position like the startAt seeks.
    // Keyed per title/play session (0.48): un-keyed remember silently kept
    // the previous playback's season/episode when a new play arrived at the
    // same call site - belt and braces under App.kt's key() wrapper.
    // WebView GENERATION (0.74): Chromium kills the render process under
    // memory pressure on weak boxes ("stutters, then mutes, then the
    // picture freezes and seeks never move it" - a dead render process is
    // a ZOMBIE: evaluateJavascript becomes a no-op and the old WebView can
    // never be revived, which is exactly why the 0.73 seek-heal never
    // recovered it). key(webGen) rebuilds the AndroidView and the reopen
    // effect resumes at the live position.
    // Direct HLS slot (pre-build): the Media3 engine is created ONLY when
    // the hidden hlstest flag opens the slot - dormant in every normal run.
    // Active mirror (website routing): per-title default; a mid-session
    // switch never changes the next title's primary.
    val bootMirror = if (AppEnv.hlsTest) "hls" else defaultMirror(title, mal, ani)

    // ONE remembered holder for every player state (0.76) - see PlayerMem.
    val pm = remember(title.id, title.type, season, episode) {
        PlayerMem(title, season, episode, mal, ani, lang, resumeAt, bootMirror, ctx)
    }
    val serverList = remember(title.id, title.type, mal, ani) {
        mirrorsFor(title, mal, ani) + if (AppEnv.hlsTest) listOf("hls") else listOf()
    }
    // Auto-recovery: bad route / website page / dead embed gets ONE hop to
    // the next allowed mirror (never loops - one hop per title).
    // Last real media traffic (segment/manifest requests) - the watchdog's
    // patience meter (0.37: slow AniPM/CineSrc loads must never hop away).
    // One deferred seek for mirrors without URL startAt (provider switches
    // AND the boot resume on URL-less mirrors like cinesrc/vidrift).
    // Netflix behavior: chrome fades while playing after idle; any touch/key
    // wakes it; it STAYS up while paused or while you are using it.
    // Bridge thinning (0.74): provider timeupdates arrive up to ~8/s and
    // every one of them crossed into Kotlin, parsed JSON and posted to the
    // main thread - steady CPU on weak boxes right next to the video
    // decode. The clock only needs ~4Hz for the timeline and skip pills.

    // Subtitles (website Subs panel): file + Wyzie search, position + sync.
    // Placement + sync are settings, remembered per title (site behavior):
    // they outlive the file and every episode of the title.
    // Caption style (task spec: size/color/background opacity of OUR
    // overlay - device-local taste, never the embed's captions).
    // AniPM protocol state (website anipm.player parity): the player reports
    // its quality ladder, audio language, and its own subtitle tracks.
    // VidBolt real tracks (0.41/0.43): label + command VALUE pairs the
    // player's own data reports - the value is echoed verbatim into its
    // mobile-option contract so picks always land on the right track.
    // K-drama house rules (0.64): Korean dramas on VidBolt play the TAGALOG
    // dub by default (Korean when the release carries no Tagalog track) and
    // always ride VidBolt's OWN English subtitles - our Wyzie/TSDB/
    // BetaSeries chain never loads over them. The auto-pick aims at the
    // preferred track whenever tracks republish (Tagalog can surface late)
    // until the viewer picks manually - then it stands down.
    // 0.68 language heal: contentLang is the AUTHORITATIVE content language
    // - a legacy Continue Watching record predates the lang field, its Title
    // routed a Korean drama to CineSrc (no Tagalog dub there) and the
    // K-Drama defaults never fired. Blank titles heal from TMDB's
    // original_language before the first load, and the next save rewrites
    // the record with the healed value.
    // VidBolt quality (0.50): provider-reported labels only. Rows either
    // come from the player's own mobile-panel delegation (option + value
    // echoed verbatim) or from its resolve files per language - never an
    // invented ladder (a stream without a higher rung never shows one).
    // Progressive MP4 rungs per language (0.75) - provider-reported source
    // kinds from the resolve snapshot; the slow-network autopilot prefers
    // these over same-quality HLS when one exists at or below the rung.
    // Slow-WiFi autopilot (0.75): session-only (never persisted - the
    // house rule: a stall may lighten the stream but never pins a viewer
    // below HD forever). While set, the quality steps down one rung per
    // stall through the provider's OWN reported ladder and the picture
    // pass stands down.
    // First-start timing (0.75): a boot that needs more than ~12s before
    // the first real clock tick is a slow line - the autopilot lightens
    // the stream before the viewer ever feels a stall.
    // ================== Smart Subtitle Engine 3.0 (audio-aware sync) ==================
    // web parity (the site's SUBSYNC3): lifecycle ticker, evidence-gated
    // application through the same AFTER-clock seam (corrected =
    // cue*scale + offset, applied exactly once), manual outranks automatic,
    // honest refusal/unavailable states, engine-versioned memory. The DSP
    // lives in playback/SubSync3.kt (JVM-tested on real speech); the tap
    // in playback/SubSync3Tap.kt (Media3 tee - passive, playback never
    // altered). Provider embeds have NO reachable audio by platform design:
    // the engine says "Audio unavailable from this provider" there and the
    // manual ladder stays in charge - never labeled audio-verified.

    fun subSync3Fingerprint(fileId: String): String =
        pm.mirror + ":" + Math.round((pm.dur / 60f).toDouble()) + ":" + fileId

    fun subSync3Invalidate() {
        pm.subSync3Tok++
        pm.subSync3Win = 0
        pm.subSync3Results.clear()
        pm.subSync3Forced = false
        if (pm.subSync3State != "unavailable") pm.subSync3State = "idle"
        pm.subSync3Tap?.retire()
    }

    /** manual ladder saves stamp the identity (3.0): a user-earned timing
        never transfers to another file or release */
    fun saveUserTiming() {
        pm.subUser = true
        val fp = subSync3Fingerprint(pm.subs?.name ?: "")
        Store.saveSubsPref(ctx, title.type, title.id, pm.subPos, pm.subOffset, pm.subScale, fp, pm.subs?.name ?: "", "user", 0)
    }

    /** Linear fallback: brightness / contrast / saturation / temperature.
     *  Gamma and shadow recovery are NOT expressible in a colour matrix, so
     *  they are honestly reported as unavailable rather than shipped as
     *  decoration. Declared BEFORE picApply because Kotlin local functions do
     *  not forward-reference. */
    fun picApplyMatrix(w: android.webkit.WebView, params: com.streambox.nativeapp.playback.PictureEnhance.Params) {
        try {
            val p0 = com.streambox.nativeapp.playback.PictureEnhance
            val m = p0.colorMatrix(params) ?: return
            val cm = android.graphics.ColorMatrix(m)
            val paint = android.graphics.Paint()
            paint.colorFilter = android.graphics.ColorMatrixColorFilter(cm)
            if (android.os.Build.VERSION.SDK_INT >= 31) {
                w.setRenderEffect(
                    android.graphics.RenderEffect.createColorFilterEffect(
                        android.graphics.ColorMatrixColorFilter(cm)
                    )
                )
            } else {
                @Suppress("DEPRECATION")
                w.setLayerType(android.view.View.LAYER_TYPE_HARDWARE, paint)
            }
        } catch (e: Throwable) {}
    }

    /** Smart Video Enhancement 1.0 - apply the picture filter.
     *
     *  Applied to the WebView's RENDERED OUTPUT, which covers cross-origin
     *  provider embeds, their controls and their captions alike. Our own
     *  Compose UI (menus, the TV bar, our subtitle pill) is separate Views
     *  and is never touched - the same rule the web build enforces by
     *  filtering the iframe rather than its wrapper.
     *
     *  Never touches device screen brightness: the brief requires the
     *  displayed VIDEO to improve, not the panel backlight. */
    fun picApply() {
        try {
            val PE = com.streambox.nativeapp.playback.PictureEnhance
            if (!pm.picOn || pm.picPreset == com.streambox.nativeapp.playback.PictureEnhance.Preset.ORIGINAL) {
                // Original must restore UNMODIFIED rendering - remove the
                // effect entirely rather than applying an identity filter
                pm.web?.let { w ->
                    try {
                        if (android.os.Build.VERSION.SDK_INT >= 31) w.setRenderEffect(null)
                        else w.setLayerType(android.view.View.LAYER_TYPE_NONE, null)
                    } catch (e: Throwable) {}
                }
                pm.picCompat = PE.compatNote(android.os.Build.VERSION.SDK_INT)
                return
            }
            var params = PE.preset(pm.picPreset)
            params = PE.withStrength(params, pm.picStrength)
            val sdk = android.os.Build.VERSION.SDK_INT
            val w = pm.web
            if (w == null) { pm.picCompat = PE.compatNote(sdk); return }
            if (PE.curveSupported(sdk)) {
                // API 33+: the real tone curve (gamma + shadow lift) via AGSL
                try {
                    val src = PE.shaderSource(params)
                    val curve = PE.toneCurve(params, 32)
                    val shader = android.graphics.RuntimeShader(src)
                    shader.setFloatUniform("curve", curve)
                    shader.setFloatUniform("brightness", params.brightness)
                    shader.setFloatUniform("contrast", params.contrast)
                    shader.setFloatUniform("saturation", params.saturation)
                    val eff = android.graphics.RenderEffect.createRuntimeShaderEffect(shader, "inputShader")
                    w.setRenderEffect(eff)
                } catch (e: Throwable) {
                    // fall back to the linear matrix rather than lose the control
                    picApplyMatrix(w, params)
                }
            } else {
                // API 31-32 and below: colour matrix (linear controls only)
                picApplyMatrix(w, params)
            }
            pm.picCompat = PE.compatNote(sdk)
        } catch (e: Throwable) {}
    }

    /** Change the enhancement mode (persisted). */
    fun picSetPreset(pr: com.streambox.nativeapp.playback.PictureEnhance.Preset) {
        pm.picPreset = pr
        pm.picOn = pr != com.streambox.nativeapp.playback.PictureEnhance.Preset.ORIGINAL
        Store.setPictureOn(ctx, pm.picOn)
        Store.setPicturePreset(ctx, pr.key)
        picApply()
        pm.subMsg = if (pm.picOn) "Picture: " + pr.label else "Original picture restored."
    }

    /** One-tap Night Vision, same as the web build. */
    fun picQuickNight() {
        val nv = com.streambox.nativeapp.playback.PictureEnhance.Preset.NIGHTVISION
        if (pm.picOn && pm.picPreset == nv) picSetPreset(com.streambox.nativeapp.playback.PictureEnhance.Preset.ORIGINAL)
        else picSetPreset(nv)
    }

    /** Section 14: one tap copies the real state so a bad session becomes
     *  data. Deliberately excludes credentials, protected URLs and anything
     *  private - only engine/measurements. */
    fun copyDiagnostics() {
        try {
            val audioReachable = pm.playbackTap != null || (pm.subSync3Tap != null && pm.hlsPlayer != null)
            val capturedSec = pm.playbackTap?.capturedSec() ?: pm.subSync3Tap?.capturedSec() ?: 0f
            val b = StringBuilder()
            b.append("StreamBox Subtitle Diagnostics (native)\n")
            b.append("======================================\n")
            b.append("Engine version: 4.0 (native)\n")
            b.append("Timestamp: ").append(java.text.SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ssZ", java.util.Locale.US).format(java.util.Date())).append('\n')
            b.append("Provider: ").append(pm.mirror).append('\n')
            b.append("Player type: ").append(if (pm.hlsPlayer != null) "native Media3 (audio reachable)" else "WebView embed (cross-origin)").append('\n')
            b.append("Media timestamp: ").append(String.format(java.util.Locale.US, "%.3fs", pm.cur)).append('\n')
            b.append("Audio access: ").append(if (audioReachable) "reachable" else "UNREACHABLE - provider embed is cross-origin").append('\n')
            b.append("Audio capture: ").append(
                when {
                    pm.subSync3Tap != null && pm.hlsPlayer != null -> "Media3 passthrough tap"
                    pm.playbackTap != null -> "AudioPlaybackCapture (user consented)"
                    else -> "not started"
                }
            ).append('\n')
            b.append("Audio captured: ").append(String.format(java.util.Locale.US, "%.1fs", capturedSec)).append('\n')
            b.append("Audio signal level: ").append(pm.playbackTap?.lastPeak?.let { String.format(java.util.Locale.US, "%.5f", it) } ?: "unknown").append('\n')
            b.append("Silence seen: ").append(String.format(java.util.Locale.US, "%.1fs", pm.playbackTap?.silenceSec ?: 0f)).append('\n')
            b.append("Subtitle file: ").append(pm.subs?.name ?: "none").append(" / ").append(pm.subs?.cues?.size ?: 0).append(" cues\n")
            b.append("Sync mode: ").append(if (pm.subUser) "manual override active" else pm.subSyncMode).append('\n')
            b.append("Engine state: ").append(pm.subSync3State).append('\n')
            b.append("Evidence: ").append(SubAlign4.evidenceLabel(pm.subEvidence)).append('\n')
            b.append("Timing correction: offset ").append(String.format(java.util.Locale.US, "%+.3fs", pm.subOffset))
                .append(" / scale ").append(String.format(java.util.Locale.US, "%.6f", pm.subScale)).append('\n')
            b.append("Verified anchors: ").append(pm.subSync3Results.size).append('\n')
            b.append("Last successful sync: ").append(pm.sub4LastSuccess.ifEmpty { "never this session" }).append('\n')
            b.append("Last rejection reason: ").append(pm.sub4LastReject.ifEmpty { "none" }).append('\n')
            b.append("Manual override: ").append(if (pm.subUser) "YES" else "no").append('\n')
            b.append("Detail: ").append(pm.sub4Note.ifEmpty { "none" }).append('\n')
            val cm = ctx.getSystemService(android.content.Context.CLIPBOARD_SERVICE) as? android.content.ClipboardManager
            if (cm != null) {
                cm.setPrimaryClip(android.content.ClipData.newPlainText("StreamBox Diagnostics", b.toString()))
                pm.subMsg = "Diagnostics copied - safe to paste (no credentials, no protected URLs)."
            } else {
                pm.subMsg = "Clipboard unavailable on this device."
            }
        } catch (e: Throwable) {
            pm.subMsg = "Copy failed."
        }
    }

    fun subSync3Refuse(why: String) {
        val hadSync = pm.subUser || pm.subSync3Results.isNotEmpty()
        if (pm.subSync3Win < 2) {
            pm.subSync3Win++
            pm.subSync3State = "capturing"
            return // next tick takes the longer window
        }
        pm.subSync3State = "refused"
        pm.subSync3Forced = false
        pm.subMsg = if (hadSync) "Subtitles synchronized." else "Unable to confidently synchronize."
    }

    fun subSync3Apply(r: SubSync3.Result) {
        // manual timing outranks automatic: advise only, never overwrite
        if (pm.subUser) {
            pm.subSync3State = "verified"
            val mid = r.t0 + r.dur / 2f
            val applied = mid * pm.subScale - pm.subOffset // native display convention
            pm.subMsg = if (abs(applied - mid) < 0.6f) "Subtitles synchronized."
            else "Audio suggests a different timing - Reset to accept it."
            return
        }
        val verified = r.confidence >= 0.70f
        pm.subSync3Results.add(r)
        // two confident windows far apart -> drift fit (scale + offset),
        // unambiguous frame-rate snap only (web rule). NATIVE SIGN: the
        // engine's offset is the web convention (display = cue + offset);
        // this app's seam is display = cue - subOffset (Sync This Line
        // math), so every engine offset is stored NEGATED - locked by test.
        if (pm.subSync3Results.size >= 2) {
            val a = pm.subSync3Results[pm.subSync3Results.size - 2]
            val b = pm.subSync3Results[pm.subSync3Results.size - 1]
            val m1 = a.t0 + a.dur / 2f
            val m2 = b.t0 + b.dur / 2f
            val c1 = m1 - a.offset
            val c2 = m2 - b.offset
            if (abs(c2 - c1) > 45f) {
                var s = (m2 - m1) / (c2 - c1)
                val near = floatArrayOf(
                    1f, 24000f / 23976f, 25f / 23.976f, 25f / 24f,
                    30f / 25f, 24f / 25f, 23.976f / 25f,
                ).filter { abs(s - it) < 0.006f }
                if (near.size == 1) s = near[0]
                if (s in 0.85f..1.18f) {
                    pm.subScale = s
                    pm.subOffset = -(m1 - c1 * s)
                    pm.subMsg = "Correcting subtitle drift..."
                } else {
                    pm.subScale = 1f
                    pm.subOffset = -r.offset
                }
            } else {
                pm.subScale = 1f
                pm.subOffset = -r.offset
            }
        } else {
            pm.subScale = 1f
            pm.subOffset = -r.offset
        }
        pm.subSync3State = if (verified) "verified" else "estimated"
        pm.subSync3Win = 0
        pm.subSync3NextAt = r.t0 + r.dur + 300f
        // Section 15 honesty: VAD + cross-correlation is SPEECH-TIMING
        // evidence. It is never labelled dialogue verification - that needs
        // the spoken words matched against the subtitle text.
        pm.subEvidence = if (verified) SubAlign4.EVIDENCE.TIMING else SubAlign4.EVIDENCE.TIMING_EST
        pm.sub4Note = String.format(java.util.Locale.US, "offset %+.3fs / conf %.2f / %s", r.offset, r.confidence, r.variant ?: "?")
        pm.sub4LastSuccess = java.text.SimpleDateFormat("HH:mm:ss", java.util.Locale.US).format(java.util.Date())
        pm.subMsg = if (verified) "Subtitles synchronized." else "Estimated synchronization."
        // engine-earned memory: fingerprint + file identity + method + engine
        val fp = subSync3Fingerprint(pm.subs?.name ?: "")
        Store.saveSubsPref(ctx, title.type, title.id, pm.subPos, pm.subOffset, pm.subScale, fp, pm.subs?.name ?: "", "audio-vad-xcorr", 3)
    }

    suspend fun subSync3Tick() {
        // Engine 4.0: the capture source is whichever surface can actually
        // HEAR the audio - the Media3 passthrough tap on the direct slot, or
        // the AudioPlaybackCapture listener on a provider WebView (API 29+,
        // user consent). Before 4.0 this returned immediately for every
        // provider because only the hidden HLS debug slot had a tap, which is
        // the root cause of the production failure.
        val hlsTap = pm.subSync3Tap
        val pbTap = pm.playbackTap
        val takeWindow: (Float, Float) -> SubSync3.Window?
        val setWant: (Boolean) -> Unit
        when {
            hlsTap != null && pm.hlsPlayer != null -> {
                takeWindow = { t, r -> hlsTap.takeWindow(t, r) }
                setWant = { hlsTap.want.set(it) }
            }
            pbTap != null -> {
                takeWindow = { t, r -> pbTap.takeWindow(t, r) }
                setWant = { pbTap.want.set(it) }
            }
            else -> return
        }
        val f = pm.subs
        val want = f != null && f.cues.size >= 6 && pm.playing && pm.scrub < 0f
        setWant(want)
        if (!want) {
            if (pm.subSync3State == "capturing") pm.subSync3State = "idle"
            return
        }
        if (pm.subSync3Busy) return
        val already = pm.subSync3State == "verified" || pm.subSync3State == "estimated"
        if (already && pm.cur < pm.subSync3NextAt) return // drift re-check not due yet
        val plan = floatArrayOf(45f, 90f, 120f) // 15-30s windows measured spurious (web benchmark)
        val target = if (already) 45f else plan[pm.subSync3Win.coerceIn(0, 2)]
        val w = takeWindow(target, RATES[pm.rateIdx]) ?: return
        if (pm.subSync3Forced || pm.subSync3State == "idle") pm.subMsg = "Checking dialogue timing..."
        pm.subSync3State = "analyzing"
        pm.subSync3Busy = true
        val tok = pm.subSync3Tok
        val r = kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.Default) {
            try { SubSync3.analyzeWindow(w.pcm, 8000, w.t0, f.cues) } catch (e: Throwable) { null }
        }
        pm.subSync3Busy = false
        if (tok != pm.subSync3Tok) return // stale: identity changed under us
        if (r != null && r.ok && r.confidence >= 0.55f) subSync3Apply(r)
        else {
            pm.sub4LastReject = (r?.why ?: "error")
            subSync3Refuse(r?.why ?: "error")
        }
    }

    // the engine lifecycle: 1s ticker, single-flight, cancelled with the
    // screen (delay is the cancellation point; zero playback commands
    // anywhere in this block by contract)
    androidx.compose.runtime.LaunchedEffect(Unit) {
        while (true) {
            kotlinx.coroutines.delay(1000L)
            try { subSync3Tick() } catch (e: Throwable) {}
            // keep the position mirror fresh for the audio-thread stamps.
            // Engine 4.0: on the direct slot the ExoPlayer position is
            // authoritative; on a provider WebView the postMessage progress
            // (pm.cur) is the best available clock and still drives the
            // dead-reckoning + seek re-anchor correctly.
            val hls = pm.hlsPlayer
            if (hls != null) {
                try {
                    pm.posMirrorPos = hls.currentPosition / 1000f
                    pm.posMirrorAt = System.nanoTime()
                    pm.posMirrorRate = hls.playbackParameters.speed
                } catch (e: Throwable) {}
            } else {
                try {
                    pm.posMirrorPos = pm.cur
                    pm.posMirrorAt = System.nanoTime()
                    pm.posMirrorRate = RATES[pm.rateIdx]
                } catch (e: Throwable) {}
            }
        }
    }

    // Next-episode warm start (0.75): one embed-page prefetch per episode.

    fun setSub(name: String, lang: String, cues: List<Cue>, manual: Boolean = true) {
        if (cues.isEmpty()) {
            pm.subMsg = "Couldn't read that file - is it .srt or .vtt?"
            return
        }
        // 3.0: a timing correction is earned by ONE subtitle file on ONE
        // release (web parity). A different file starts unverified; the
        // stored correction survives ONLY when the stored identity matches
        // (release fingerprint = mirror + duration bucket + file id).
        subSync3Invalidate()
        val storedFp = pm.subPref.fp
        val storedFile = pm.subPref.fileId
        if (storedFp.isNotEmpty() || storedFile.isNotEmpty()) {
            val wantFp = subSync3Fingerprint(name)
            if (storedFp == wantFp && storedFile == name) {
                pm.subOffset = pm.subPref.offset
                pm.subScale = pm.subPref.scale
                if (pm.subPref.method == "audio-vad-xcorr" && abs(pm.subPref.offset) > 0.01f) {
                    pm.subMsg = "Previously verified timing restored."
                }
            } else {
                pm.subOffset = 0f
                pm.subScale = 1f
            }
        }
        // Sorted once here so the caption lookup can binary-search (0.72).
        pm.subs = SubFile(name, lang, cues.sortedBy { it.s })
        pm.subsOwn = true // our file shows through OUR overlay (floats + pill)
        pm.subsFor = "${pm.epSeason}/${pm.epNumber}"
        pm.subMsg = "Loaded " + cues.size + " lines."
        // A manual file on a K-drama stands the VidBolt auto-pick down (the
        // clear of the provider captions rides the subs watcher below -
        // cmd() lives further down this body). 0.273: only a REAL user choice
        // counts as manual - the chain's auto-match must never stand the
        // K-drama Tagalog AUDIO pick down (that gate reads koManual).
        if (manual) pm.koManual = true
        // Any real file resolves the auto-selection question (0.273).
        pm.subsAutoDone = true
    }

    val pickSub = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        if (uri != null) {
            runCatching {
                val text = ctx.contentResolver.openInputStream(uri)
                    ?.bufferedReader()?.use { it.readText() } ?: ""
                val name = uri.lastPathSegment ?: "picked.srt"
                setSub(name, Subs.guessLang(name), Subs.parse(text))
            }.onFailure {
                pm.subMsg = "Couldn't open that file."
            }
        }
    }

    // Experimental capture MEMC (0.200): the platform's own MediaProjection
    // consent dialog is the ONLY way a capture ever starts - nothing here
    // may capture silently. A declined dialog leaves the feature off.
    val captureLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.StartActivityForResult(),
    ) { res ->
        val d = res.data
        if (res.resultCode == android.app.Activity.RESULT_OK && d != null) {
            Store.setFluidCaptureMemc(ctx, true)
            CaptureMemc.start(ctx, res.resultCode, d)
        } else {
            Store.setFluidCaptureMemc(ctx, false)
            CaptureMemc.noteConsentDenied()
        }
    }

    // Engine 4.0: AUDIO PLAYBACK CAPTURE - the one lawful way to hear what a
    // provider WebView is playing. The web can never do this (a cross-origin
    // iframe delivers digital silence by specification), which is exactly why
    // Engine 3.0 never ran during real playback. Like MEMC, it starts ONLY
    // through the platform's own MediaProjection consent dialog: a declined
    // dialog leaves it off and the engine reports the limitation honestly.
    // Nothing is recorded, stored or uploaded - PCM is consumed by the
    // analyzer and released, and playback audio is never altered.
    val audioCaptureLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.StartActivityForResult(),
    ) { res ->
        val d = res.data
        if (res.resultCode == android.app.Activity.RESULT_OK && d != null) {
            runCatching {
                val mgr = ctx.getSystemService(android.content.Context.MEDIA_PROJECTION_SERVICE)
                    as? android.media.projection.MediaProjectionManager
                val proj = mgr?.getMediaProjection(res.resultCode, d)
                if (proj == null) {
                    pm.subMsg = "Audio capture unavailable (getMediaProjection returned null)."
                } else {
                    val tap = com.streambox.nativeapp.playback.PlaybackAudioTap.create(
                        proj,
                        position = {
                            // audio-thread-safe: reads only the @Volatile mirror
                            val dt = (System.nanoTime() - pm.posMirrorAt) / 1_000_000_000f
                            pm.posMirrorPos + (if (dt in 0f..5f) dt else 0f)
                        },
                        rate = { pm.posMirrorRate },
                    )
                    when (val s = tap.start()) {
                        is com.streambox.nativeapp.playback.PlaybackAudioTap.StartResult.Started -> {
                            pm.playbackTap = tap
                            pm.subMsg = "Listening to playback audio - subtitles can now self-align."
                        }
                        is com.streambox.nativeapp.playback.PlaybackAudioTap.StartResult.Unsupported -> {
                            pm.playbackTap = null
                            pm.sub4LastReject = "audio capture unsupported: " + s.reason
                            pm.subMsg = "Audio capture unavailable: " + s.reason
                        }
                    }
                }
            }.onFailure {
                pm.sub4LastReject = "audio capture failed: " + (it.message ?: it.javaClass.simpleName)
                pm.subMsg = "Audio capture unavailable."
            }
        } else {
            // consent declined - never a silent failure, never a workaround
            pm.sub4LastReject = "audio capture consent declined by the user"
            pm.subMsg = "Audio capture declined - the manual sync tools stay in charge."
        }
    }

    val scope = rememberCoroutineScope()
    // The provider's OWN subtitle file rendered through OUR overlay: the
    // exact player text/timing, our styled pill, floating with the bar -
    // the "use the anipm subtitles" request (0.93).
    fun loadProviderIntoOurs(label: String, url: String, manual: Boolean = true) {
        val forEp = "${pm.epSeason}/${pm.epNumber}"
        scope.launch {
            val text = withContext(Dispatchers.IO) {
                runCatching { Wyz.fetchFile(url) }.getOrNull()
            }
            // a newer episode started meanwhile: ITS subs win, never this file
            if ("${pm.epSeason}/${pm.epNumber}" != forEp) return@launch
            if (text != null) {
                val cues = Subs.parse(text)
                if (cues.isNotEmpty()) {
                    setSub(label.ifEmpty { "Provider track" }, pm.anipmLang.uppercase(), cues, manual = manual)
                    return@launch
                }
            }
            // no readable file: fall back to their in-frame captions
            pm.subsOwn = false
            pm.subMsg = "Provider track shows inside the player (no file to style)."
        }
    }

    fun loadFrom(item: WyzItem) {
        scope.launch {
            val text = withContext(Dispatchers.IO) {
                runCatching { Wyz.fetchFile(item.url) }.getOrNull()
            }
            if (text == null) {
                pm.subMsg = "Download failed - try another release."
            } else {
                val lang = item.display.ifEmpty { pm.wyzLang.uppercase() }
                setSub(item.release, lang, Subs.parse(text))
                // Remember the pick for THIS episode so reopening restores it.
                Store.saveSubPick(
                    ctx, title.type, title.id, pm.epSeason, pm.epNumber,
                    SubPick(item.url, item.release, lang),
                )
            }
        }
    }

    // Key sink: an invisible focus holder. Compose only routes D-pad keys
    // through onPreviewKeyEvent while SOME node keeps focus - the old
    // clearFocus() on fade/layer-reset left none, so once chrome minimized
    // the remote went dead and the chrome could never come back (TV bug).
    // Sheet entry points: on TV an open sheet OWNS the remote - focus lands
    // inside it and stays trapped there (focusProperties exit=Cancel). It
    // used to stay on the player-bar button BEHIND the panel, so the D-pad
    // kept driving the player instead of the sheet (bug report).

    // Thank You screen (0.73): shown when the season (or show) has nothing
    // left to play. While it is up, periodic saves stand down so the DONE
    // flag cannot be clobbered by a stray timeupdate.

    fun save(c: Float, d: Float, done: Boolean = false) {
        if (pm.showThanks && !done) return
        try {
            // A DONE record must survive the bookkeeping saves that land in the
            // tail (Back/onDispose at cur≈dur, a stray timeupdate after the
            // episode ended) - those used to rewrite it with done=false and the
            // finished title popped back into Continue Watching at 99%. Only a
            // real REWATCH (position back below the tail) may downgrade it.
            val keepDone = !done && d > 0 && c >= d * 0.95f &&
                Store.progressList(ctx).firstOrNull {
                    it.type == title.type && it.id == title.id &&
                        it.season == pm.epSeason && it.episode == pm.epNumber
                }?.done == true
            Store.saveProgress(
                ctx,
                Progress(
                    title.type, title.id, title.name, title.poster, pm.epSeason, pm.epNumber,
                    // The ROUTED entry ids (0.77): the record then speaks the
                    // season's own MAL entry, which the drop-gate needs.
                    c, d, System.currentTimeMillis(), pm.routeMal ?: mal, pm.routeAni ?: ani,
                    pm.contentLang, done || keepDone,
                ),
            )
        } catch (e: Exception) {
        }
    }

    // Anime season routing state (0.60) - declared before load() because the
    // loader guards on the resolved season and builds its URL from the
    // season's own entry ids + episode base.
    // When WE last navigated the player (0.65): provider episode events
    // inside EP_SYNC_GRACE_MS are settling noise and never adopted.
    // 0.66: one Auto-play Next advance per load - the dying page's echoed
    // ended must never double-step past the episode we just opened.
    fun pastSyncGrace(): Boolean =
        System.currentTimeMillis() - pm.lastLoadAtMs >= EP_SYNC_GRACE_MS

    fun load(startAt: Float = 0f) {
        // 0.60: anime routes resolve per season - hold the load until the
        // route matches the target season (first boot and in-player season
        // switches land here a few ms early). The resolver fires it next.
        if ((title.type == "anime" || title.isAnime) && pm.resolvedSeason != pm.epSeason) {
            pm.pendingLoadAt = startAt
            return
        }
        pm.chromeVisible = true
        // Capture the TARGET now (0.65): the posted load used to read
        // epSeason/epNumber LATE, so a queued provider episodechange landing
        // between advanceEpisode() and the post swapped the URL under us -
        // K-drama Next Episode opened a different video. The URL is built
        // from the numbers the CALLER intended, period. Same for the route
        // fields the resolver owns.
        val s = pm.epSeason
        val ep = pm.epNumber
        val rMal = pm.routeMal
        val rAni = pm.routeAni
        val base = pm.epBase
        val lang = pm.anipmLang
        val q = pm.cinesrcQ
        pm.lastLoadAtMs = System.currentTimeMillis()
        pm.endedHandled = false
        // StabilityGuard (0.120): a fresh load INTENDS playback - the
        // user-pause hold from the previous page must never ride along.
        pm.userPaused = false
        pm.bootAt = pm.lastLoadAtMs
        pm.firstTuAfterLoad = true
        pm.loadGen += 1
        // Mirrors whose URL carries startAt (vidzen/vidbolt/anipm) keep the
        // position themselves; the rest get one seek when the player reports
        // ready - switching providers never loses your place (task rule).
        pm.pendingSeek = if (startAt > 0f && !urlCarriesStart(pm.mirror)) startAt else -1f
        if (pm.mirror == "hls") {
            // The HLS slot carries its own start position - no deferred seek
            // and no WebView. hlsLoaded latches here so the surface's boot
            // effect can never race a server-switch load back to 0.
            pm.hlsLoaded = true
            val p = pm.hlsPlayer ?: return
            val at = (startAt * 1000).toLong().coerceAtLeast(0)
            pm.main.post {
                try {
                    p.setMediaItem(
                        MediaItem.fromUri(AppEnv.hlsTestUrl.ifEmpty { HLS_TEST_URL }),
                        if (at > 0) at else C.TIME_UNSET,
                    )
                    p.prepare()
                    p.playWhenReady = true
                } catch (e: Exception) {
                }
            }
            return
        }
        pm.main.post {
            try {
                val w = pm.web ?: return@post
                loadMirror(
                    w,
                    playerUrl(title, s, ep, rMal, rAni, pm.mirror, startAt, lang, q, base, pm.contentLang == "ko"),
                    pm.mirror,
                )
            } catch (e: Exception) {
            }
        }
    }

    fun cmd(js: String) {
        pm.main.post {
            try {
                pm.web?.evaluateJavascript(js, null)
            } catch (e: Exception) {
            }
        }
    }

    fun hopMirror() {
        if (pm.hopped) return
        val fb = fallbackChain(pm.mirror).firstOrNull { it != pm.mirror && serverList.contains(it) } ?: return
        pm.hopped = true
        val at = pm.cur
        pm.mirror = fb
        pm.playing = true
        // The auto-hop keeps the spot (task rule: switching providers never
        // loses your place) - it used to reset to 0 like a fresh play.
        load(startAt = at)
        com.streambox.nativeapp.party.Party.onLocalSource(fb) // the room follows the host's heal
    }

    // Startup watchdog (0.37 fix): hop only after 30s of TOTAL silence -
    // the old fixed 30s timer threw slow-loading AniPM/CineSrc over to
    // VidRift while the video was already coming up. Real media traffic
    // (segment fetches) or provider protocol messages keep it patient; a
    // genuinely dead embed still hops so the TV is never stuck.
    // Silent-start kicks (0.47, website _playKickT parity): TV WebViews can
    // swallow autoplay-with-sound, so a VidBolt/VidZen frame that has not
    // reported anything gets an explicit play nudge (8s, then 18s) before
    // the watchdog gives up - a no-op once frames are flowing.
    // 0.78: keyed on loadGen too - every reopen (skip, heal, rebuild) gets
    // its own silent-start kicks and its own dead-air hop window. A heal
    // reload used to land with autoplay swallowed and nothing nudged it
    // back to life.
    LaunchedEffect(pm.mirror, pm.epSeason, pm.epNumber, pm.loadGen) {
        pm.gotMedia = false
        val start = System.currentTimeMillis()
        var kicked = 0
        while (true) {
            delay(5000)
            if (pm.gotMedia) break
            val idleFor = System.currentTimeMillis() - maxOf(start, pm.lastMediaAt)
            if ((pm.mirror == "vidbolt" || pm.mirror == "vidzen") && kicked < 2 &&
                idleFor >= (if (kicked == 0) 8000L else 18000L)
            ) {
                kicked += 1
                cmd("window.__sb && window.__sb.play()")
            }
            if (idleFor >= 30000) {
                hopMirror()
                break
            }
        }
    }

    // Seek reliability (0.73/0.74): a burst of back-seeks used to bury
    // VidBolt in in-place seek commands - its player blacked the surface,
    // dropped audio and froze. Bursts still COALESCE: the UI position moves
    // instantly on every L/R press but the provider gets at most ONE seek
    // command per 450ms window (the trailing target wins).
    val seekScope = rememberCoroutineScope()

    /** Slow-WiFi autopilot step (0.75): ONE quality rung down, session-
        only, and ONLY through ladders the provider itself reported -
        AniPM's own heights, VidBolt's resolve quality labels (+ real MP4
        source kinds), CineSrc's documented ""/1080/720/480 cycle. Nothing
        is invented, nothing is persisted, and an unknown ladder is a
        clean no-op (the next stall tries again). */
    fun slowStep() {
        when {
            pm.mirror == "anipm" -> {
                val curQ = pm.anipmQ ?: pm.anipmQs.firstOrNull() ?: return
                val i = pm.anipmQs.indexOfFirst { it == curQ }
                if (i < 0 || i >= pm.anipmQs.size - 1) return
                val next = pm.anipmQs[i + 1]
                pm.anipmQ = next
                cmd("window.__sb && window.__sb.q(" + next + ")")
            }
            pm.mirror == "vidbolt" -> {
                fun num(q: String): Int = q.takeWhile { it.isDigit() }.toIntOrNull() ?: 0
                val langKey = pm.vbAudios.firstOrNull { it.second == pm.vbAudioSel }?.first
                    ?: pm.vbQualsByLang.keys.firstOrNull()
                val ladder = (if (langKey != null) pm.vbQualsByLang[langKey] else null)
                    ?: pm.vbQualsByLang.values.flatten().distinct()
                if (ladder.isEmpty()) return
                val curLab = pm.vbQualSel.ifEmpty { ladder.maxByOrNull { num(it) } ?: return }
                val mp4 = (if (langKey != null) pm.vbMp4[langKey] else null)
                    ?: pm.vbMp4.values.flatten().distinct()
                // (a) a real progressive MP4 at this rung or below - one
                // steady stream beats HLS segments on a thin line.
                if (curLab !in mp4) {
                    val target = mp4.filter { num(it) <= num(curLab) }.maxByOrNull { num(it) }
                    if (target != null) {
                        pm.vbQualSel = target
                        cmd(
                            "window.__sb && window.__sb.vbqual('sourceQuality'," +
                                org.json.JSONObject.quote(target) + ")",
                        )
                        return
                    }
                }
                // (b) else one rung DOWN the reported ladder.
                val lower = ladder.filter { num(it) < num(curLab) }.maxByOrNull { num(it) } ?: return
                pm.vbQualSel = lower
                cmd(
                    "window.__sb && window.__sb.vbqual('sourceQuality'," +
                        org.json.JSONObject.quote(lower) + ")",
                )
            }
            pm.mirror == "cinesrc" -> {
                val next = when (pm.cinesrcQ) {
                    "" -> "720"
                    "1080" -> "720"
                    "720" -> "480"
                    else -> null
                } ?: return
                pm.cinesrcQ = next
                load(startAt = pm.cur)
            }
        }
    }

    /** A stall or a slow first start puts the line in slow mode (0.75):
        the quality lightens, the picture pass stands down, and an honest
        one-liner says so. Session-only - closing the player forgets it. */
    fun enterSlow() {
        if (pm.slowSession) {
            slowStep()
            return
        }
        pm.slowSession = true
        pm.netNote = "Slow network - playing a lighter quality for smooth playback"
        cmd("window.__sb && window.__sb.slow(true)")
        slowStep()
    }

    fun sendSeekNow(target: Float) {
        try { com.streambox.nativeapp.party.Party.onLocalSeek(target) } catch (e: Exception) {}
        if (pm.mirror == "vidcore" || pm.mirror.startsWith("vidsrc")) {
            // VidCore/VidSrc publish events only (no seek command) - their
            // one documented seek is startAt, so the remote's L/R reopens at
            // the target. Real control, no fake buttons (task rule).
            load(startAt = target)
            return
        }
        cmd("window.__sb && window.__sb.seek(" + target.toInt() + ")")
    }

    fun seekTo(t: Float) {
        val target = t.coerceAtLeast(0f)
        pm.cur = target
    pm.curAt = System.currentTimeMillis()
        // Subtitle clock (0.210): a REAL seek snaps the caption timeline
        // instantly - the only way it ever moves backward (web parity).
        pm.capClock.snap(target)
        val hp = pm.hlsPlayer
        if (pm.mirror == "hls" && hp != null) {
            // Native seek - the HLS slot owns its playback clock.
            hp.seekTo((target * 1000).toLong())
            return
        }
        val now = System.currentTimeMillis()
        if (now - pm.lastSeekCmdAt >= 450L) {
            pm.lastSeekCmdAt = now
            pm.seekJob?.cancel()
            sendSeekNow(target)
        } else {
            pm.seekJob?.cancel()
            pm.seekJob = seekScope.launch {
                delay(450L - (now - pm.lastSeekCmdAt))
                pm.lastSeekCmdAt = System.currentTimeMillis()
                sendSeekNow(target)
            }
        }
    }

    // Stall watchdog (0.74) - the "stutters, then mutes, then the picture
    // freezes and seeks never move it" class. It showed up after some
    // minutes on EVERY provider (AniPM, CineSrc, VidBolt) because the
    // shared stack is OUR WebView shell: under memory pressure Chromium
    // KILLS the render process and the WebView becomes a zombie that no
    // seek, play or reload can revive. Detection: while we think the video
    // is PLAYING, the PROVIDER-REPORTED position must keep changing (the
    // JS frame-gap detector "video:stall" jumps the queue when frames stop
    // but the clock races on). Ladder, one step per 8s of dead air:
    //   1. nudge play + re-send the seek (recoverable stalls)
    //   2. reopen at the marker through startAt + re-assert the user's
    //      volume (a dying page may have muted itself - never auto-mute)
    //   3. rebuild the WebView (dead render process) and reopen at cur
    // Any real position movement resets the ladder. load() windows and the
    // pause state are NOT stalls.
    LaunchedEffect(pm.mirror) {
        while (true) {
            delay(2000)
            val now = System.currentTimeMillis()
            if (pm.mirror == "hls" || !pm.playing || pm.showThanks || pm.scrub >= 0f ||
                !pm.gotMedia || now - pm.lastLoadAtMs < 20000
            ) {
                pm.lastMoveAt = now
                continue
            }
            if (pm.lastRepPos != pm.seenPos) {
                pm.seenPos = pm.lastRepPos
                pm.lastMoveAt = now
                if (pm.stallStep != 0) pm.stallStep = 0
                continue
            }
            if (now - pm.lastMoveAt < 8000) continue
            pm.lastMoveAt = now
            when (pm.stallStep) {
                0 -> {
                    pm.stallStep = 1
                    // A stall means the line cannot sustain this stream -
                    // the slow-WiFi autopilot lightens it (0.75) before
                    // nudging playback back.
                    enterSlow()
                    pm.playing = true
                    cmd("window.__sb && window.__sb.play()")
                    cmd("window.__sb && window.__sb.seek(" + pm.cur.toInt() + ")")
                }
                1 -> {
                    pm.stallStep = 2
                    if (!pm.muted) cmd("window.__sb && window.__sb.mute(false)")
                    restoreDisplayRate(ctx)
                    // source reloads draw from the SHARED hard-recovery
                    // budget (§7): never a reload loop while a stall persists
                    if (StabilityGuard.claimHardRecovery(now, 20_000L)) load(startAt = pm.cur)
                }
                else -> {
                    pm.stallStep = 0
                    enterSlow()
                    restoreDisplayRate(ctx)
                    // rebuild ONLY on the shared budget; spent budget settles
                    // for the cheap nudge path instead of another rebuild
                    if (StabilityGuard.claimHardRecovery(now, 10_000L)) {
                        pm.webGen += 1
                    } else {
                        pm.playing = true
                        cmd("window.__sb && window.__sb.play()")
                    }
                }
            }
        }
    }
    // Frame-gap signal ("video:stall" from the hook: frames stopped for
    // 5s while the element was unpaused) - straight to the heavy steps,
    // which draw from the SHARED hard-recovery budget (§7): a persistent
    // frame gap must never turn into a reload loop.
    LaunchedEffect(pm.stallKick) {
        if (pm.stallKick == 0 || !pm.playing || pm.showThanks || pm.mirror == "hls") return@LaunchedEffect
        val now = System.currentTimeMillis()
        enterSlow()
        if (pm.stallStep == 0) {
            pm.stallStep = 2
            if (!pm.muted) cmd("window.__sb && window.__sb.mute(false)")
            restoreDisplayRate(ctx)
            if (StabilityGuard.claimHardRecovery(now, 20_000L)) load(startAt = pm.cur)
        } else {
            pm.stallStep = 0
            restoreDisplayRate(ctx)
            if (StabilityGuard.claimHardRecovery(now, 10_000L)) {
                pm.webGen += 1
            } else {
                pm.playing = true
                cmd("window.__sb && window.__sb.play()")
            }
        }
    }
    // Render-process recovery reopen (0.74): a rebuilt WebView (from
    // onRenderProcessGone OR the ladder's top step) reopens the episode at
    // the LIVE position - and re-asserts the user's volume, because the
    // dying page may have muted itself (house rule: never auto-mute).
    LaunchedEffect(pm.webGen) {
        if (pm.webGen == 0) return@LaunchedEffect
        delay(350)
        // A leftover display-mode switch can keep the surface dead (0.78) -
        // restore the panel's own mode before reopening.
        restoreDisplayRate(ctx)
        if (!pm.muted) cmd("window.__sb && window.__sb.mute(false)")
        pm.playing = true
        load(startAt = pm.cur)
    }

    // Slow-network note auto-hides (0.75) - honest, transient, never a
    // standing warning.
    LaunchedEffect(pm.netNote) {
        if (pm.netNote.isNotEmpty()) {
            delay(6000)
            pm.netNote = ""
        }
    }
    // Post-load re-assert (0.78): a fresh page loses every flag, and a TV
    // WebView can swallow autoplay-with-sound - so after EVERY load (not
    // just first boot) the shell re-asserts the user's mute state + Crisp
    // level and nudges playback when playback is intended. The 0.47
    // silent-start lesson re-armed per load: a heal reload used to land
    // silent and stay paused forever ("pause it and it never plays again").
    LaunchedEffect(pm.loadGen) {
        if (pm.loadGen == 0) return@LaunchedEffect
        val repBefore = pm.lastRepPos
        delay(2500)
        cmd("window.__sb && window.__sb.mute(" + pm.muted + ")")
        // 0.272: same deterministic policy as the injected default -
        // convolve is BOOST-only on phones, never on TV (PicturePass).
        cmd("window.__sb && window.__sb.crispMode(" + com.streambox.nativeapp.playback.PicturePass.level(big, pm.fluidMode, com.streambox.nativeapp.perf.Turbo.current(), pm.slowSession) + ")")
        // Smart Video Enhancement 1.0: a source switch rebuilds the page and
        // its render target, so the picture filter must be re-applied -
        // otherwise the enhancement silently disappears on every server hop.
        picApply()
        if (pm.slowSession) cmd("window.__sb && window.__sb.slow(true)")
        if (pm.playing) cmd("window.__sb && window.__sb.play()")
        delay(5000)
        if (pm.playing && pm.lastRepPos == repBefore) {
            cmd("window.__sb && window.__sb.play()")
            cmd("window.__sb && window.__sb.seek(" + pm.cur.toInt() + ")")
        }
    }

    // StabilityGuard (0.120): the repair-first recovery ladder - the fix
    // for "stutter -> video resumes but audio dies and subtitles freeze at
    // the stutter timestamp -> recovery restarts everything -> loop". The
    // DECISIONS live in playback/StabilityGuard.kt (cooldowns, sustained-
    // signal rules, false-trigger suppression); this body only feeds it
    // real player truth and runs the one action it returns. L1 never
    // reloads; L4 reuses the EXISTING webGen/reopen-at-position machinery.
    fun guardReanchor(at: Float, subs: Boolean) {
        if (at >= 0f) {
            // the authoritative position heals the app clock AND the
            // watchdog's movement pulse (repair-first: the old reload
            // ladder stands down without being touched)
            pm.cur = at
            pm.lastRepPos = at
        }
        if (subs) {
            // subtitle clock re-anchor + forced repaint: the caption
            // lookup extrapolates from curAt - fresh base, fresh cue
            pm.curAt = System.currentTimeMillis()
            pm.capTick = System.currentTimeMillis()
        }
    }

    fun guardRun(a: StabilityGuard.Action, readPos: Float) {
        val hp = pm.hlsPlayer
        val hls = pm.mirror == "hls"
        when (a) {
            StabilityGuard.Action.REANCHOR -> {
                if (pm.stabSubs) guardReanchor(readPos, true)
            }
            StabilityGuard.Action.SYNC_REPAIR -> {
                // L1 sync repair - NO reload: heal the clocks from the
                // authoritative read, clear stuck seeking flags, and
                // re-request provider truth through the documented
                // command surface (the reply adopts real state).
                guardReanchor(readPos, pm.stabSubs)
                if (pm.scrub >= 0f) pm.scrub = -1f
                cmd(GUARD_POKE_JS)
            }
            StabilityGuard.Action.AUDIO_NUDGE -> {
                guardReanchor(readPos, pm.stabSubs)
                if (hls && hp != null) {
                    // L2 on the owned Media3 path: controlled recovery that
                    // PRESERVES the position (playWhenReady + seekTo at the
                    // current spot - Media3 1.4.1 exposes no public
                    // audio-renderer-only rebuild)
                    try {
                        hp.playWhenReady = false
                        hp.playWhenReady = true
                        hp.seekTo(hp.currentPosition)
                    } catch (e: Exception) {}
                } else {
                    // documented unmute nudge - ONLY without user mute
                    // intent (the JS flag mirrors pm.muted)
                    cmd(GUARD_UNMUTE_JS)
                    cmd("window.__sb && window.__sb.mute(false)")
                }
                // targeted rate restoration: the USER's pick, never 1x and
                // never an invented value (web parity, intent-safe)
                cmd("window.__sb && window.__sb.rate(" + RATES[pm.rateIdx] + ")")
            }
            StabilityGuard.Action.KICK -> {
                // L3 controlled kick: pause/play through documented
                // commands ~600ms apart - position/tracks untouched
                guardReanchor(readPos, pm.stabSubs)
                if (hls && hp != null) {
                    try {
                        hp.pause()
                        pm.main.postDelayed({ try { hp.play() } catch (e: Exception) {} }, 600)
                    } catch (e: Exception) {}
                } else {
                    cmd(GUARD_KICK_PAUSE_JS)
                    pm.main.postDelayed({ cmd(GUARD_KICK_PLAY_JS) }, 600)
                    pm.main.postDelayed({
                        cmd(GUARD_POKE_JS)
                        guardReanchor(-1f, pm.stabSubs)
                    }, 1400)
                }
            }
            StabilityGuard.Action.RESTART -> {
                // L4 last resort - the EXISTING reopen-at-position
                // machinery ONLY, never from zero: webGen rebuilds the
                // WebView and its effect reopens at pm.cur (provider
                // embeds); the owned HLS slot reopens through load().
                restoreDisplayRate(ctx)
                if (hls && hp != null) load(startAt = pm.cur)
                else pm.webGen += 1
            }
        }
    }

    fun guardTick(r: GuardRead, dead: Boolean) {
        val hp = pm.hlsPlayer
        val hls = pm.mirror == "hls"
        val nowMs = System.currentTimeMillis()
        // the owned path answers from Media3's real state; the WebView
        // path answers from the authoritative element read
        val read = if (hls && hp != null) {
            GuardRead(
                ok = true,
                pos = hp.currentPosition / 1000f,
                paused = !hp.isPlaying,
                muted = hp.volume <= 0f,
                volume = hp.volume,
                rate = hp.playbackParameters.speed,
                audioDecoded = -1L,
            )
        } else {
            r
        }
        val input = StabilityGuard.GuardInput(
            playingFlag = pm.playing,
            userPaused = pm.userPaused,
            userMuted = pm.muted,
            mediaLive = pm.gotMedia,
            inTransition = !pastSyncGrace() || pm.pendingLoadAt >= 0f,
            seekCmdRecent = nowMs - pm.lastSeekCmdAt < 2000L || pm.pendingSeek >= 0f,
            scrub = pm.scrub,
            webPath = !hls,
            sessionKey = pm.epSeason.toString() + ":" + pm.epNumber + ":" + pm.mirror,
            localClock = pm.cur,
            providerClock = pm.lastRepPos,
            readOk = read.ok,
            readDead = dead,
            readPos = read.pos,
            readPaused = read.paused,
            readMuted = read.muted,
            readVolume = read.volume,
            readRate = read.rate,
            expectedRate = RATES[pm.rateIdx],
            audioDecoded = read.audioDecoded,
            media3Stalled = hls && hp != null && hp.playWhenReady && !hp.isPlaying &&
                hp.playbackState != Player.STATE_ENDED,
        )
        val a = StabilityGuard.tick(input) ?: return
        guardRun(a, read.pos)
    }

    // The watch loop (2s cadence): one authoritative read per tick on the
    // WebView path (the bridge thinning cannot lose it) and a zombie check
    // (an eval that never answers is the silent-renderer-death class).
    LaunchedEffect(pm.mirror) {
        var pendingAt = 0L
        while (true) {
            delay(2000)
            val hp = pm.hlsPlayer
            if (pm.mirror == "hls" && hp != null) {
                pendingAt = 0L
                guardTick(GuardRead(ok = true), dead = false)
                continue
            }
            // the previous eval never answered: a silent zombie WebView -
            // tell the guard so L4 can rebuild through the existing path
            if (pendingAt > 0L) {
                guardTick(GuardRead(dead = true), dead = true)
            }
            pendingAt = System.currentTimeMillis()
            val w = pm.web
            try {
                w?.evaluateJavascript(GUARD_READ_JS) { raw ->
                    pendingAt = 0L
                    pm.main.post { guardTick(parseGuardRead(raw), dead = false) }
                }
            } catch (e: Exception) {
                pendingAt = 0L
            }
            if (w == null) pendingAt = 0L
        }
    }

    // StabilityGuard session (0.120): audio focus while playing + route
    // changes (headset / HDMI / becoming-noisy) land as L2 nudges on THIS
    // player. Lifecycle-safe: registered for the play session only.
    DisposableEffect(title.id, title.type, season, episode) {
        StabilityGuard.attach(ctx)
        StabilityGuard.executor = { a, pos -> guardRun(a, pos) }
        // capture MEMC (0.200) is session-scoped: the player attaches the
        // persisted intent (consent is ALWAYS re-requested) and tears the
        // capture down on exit without forgetting the user's choice
        CaptureMemc.attach(ctx)
        onDispose {
            StabilityGuard.executor = null
            StabilityGuard.abandonFocus()
            StabilityGuard.detach(ctx)
            CaptureMemc.endProjection("player closed")
        }
    }
    LaunchedEffect(pm.playing, pm.stabAudio) {
        if (pm.playing && pm.stabAudio) StabilityGuard.requestFocus()
    }

    fun pokeChrome() {
        pm.chromeVisible = true
        pm.pokeTick += 1
    }

    // Idle fade: only while actually playing with no panel open. On fade the
    // TV focus resets to the video layer so keys keep working blind.
    LaunchedEffect(pm.chromeVisible, pm.playing, pm.showEps, pm.showSubs, pm.pokeTick) {
        if (pm.chromeVisible && pm.playing && !pm.showEps && !pm.showSubs) {
            delay(4500)
            pm.chromeVisible = false
            pm.layer = LAYER_VIDEO
            runCatching { pm.keySinkFR.requestFocus() }
        }
    }

    fun seekRel(d: Float) {
        seekTo((if (pm.scrub >= 0) pm.scrub else pm.cur) + d)
    }

    fun togglePlay() {
        pokeChrome()
        pm.playing = !pm.playing
        // StabilityGuard (0.120): a pause through OUR bar is user INTENT -
        // the recovery ladder stands down completely while it holds (web
        // _userPauseHold parity). The timestamp lets a provider pause echo
        // of this command mark itself as user intent too.
        pm.userPaused = !pm.playing
        pm.userPauseCmdAt = System.currentTimeMillis()
        try { com.streambox.nativeapp.party.Party.onLocalPlayPause(!pm.playing) } catch (e: Exception) {}
        val hp = pm.hlsPlayer
        if (pm.mirror == "hls" && hp != null) {
            if (pm.playing) hp.play() else hp.pause()
            return
        }
        cmd(if (pm.playing) "window.__sb && window.__sb.play()" else "window.__sb && window.__sb.pause()")
    }

    // Watch Party bridge: while this player is on screen the party engine
    // drives REAL play/pause/seek through the same command path the remote
    // uses. Sync honesty: VidCore/VidSrc have no seek command (coordinated),
    // VidRift has no pause command (partial) - labeled, never faked.
    androidx.compose.runtime.DisposableEffect(title.id, title.type, season, episode) {
        com.streambox.nativeapp.party.PartyPlayer.ops = object : com.streambox.nativeapp.party.PartyOps {
            override fun play() {
                pm.playing = true
                pm.userPaused = false
                cmd("window.__sb && window.__sb.play()")
            }
            override fun pause() {
                pm.playing = false
                // a room pause is user intent (the ladder stands down)
                pm.userPaused = true
                pm.userPauseCmdAt = System.currentTimeMillis()
                cmd("window.__sb && window.__sb.pause()")
            }
            override fun seek(seconds: Float) { seekTo(seconds) }
            override fun rate(r: Float) { cmd("window.__sb && window.__sb.rate(" + r + ")") }
            override fun position(): Float = pm.cur
            override fun duration(): Float = pm.dur
            override fun isPaused(): Boolean = !pm.playing
            override fun session(): com.streambox.nativeapp.party.PartyContent? =
                if (title.type == "movie") com.streambox.nativeapp.party.PartyContent("movie", title.id, 1, 1)
                else com.streambox.nativeapp.party.PartyContent("tv", title.id, pm.epSeason, pm.epNumber)
            override fun sinceLoadMs(): Long = System.currentTimeMillis() - pm.lastLoadAtMs
            override fun syncCap(): String = when {
                pm.mirror == "hls" -> "full"
                pm.mirror == "vidcore" || pm.mirror.startsWith("vidsrc") -> "coordinated"
                pm.mirror == "vidrift" -> "partial"
                else -> "full"
            }
        }
        // room-wide source ("server") switch: follow the room's pick, keeping
        // the position (never echo it back - the room already knows)
        com.streambox.nativeapp.party.PartyPlayer.onSource = { src ->
            if (src != pm.mirror && (MIRROR_NAMES.containsKey(src) || src == "hls")) {
                val at = pm.cur
                pm.mirror = src
                pm.playing = true
                load(startAt = at)
            }
        }
        onDispose {
            com.streambox.nativeapp.party.PartyPlayer.ops = null
            com.streambox.nativeapp.party.PartyPlayer.onSource = null
        }
    }

    // Anime season routing (0.60): split franchises carry one ENTRY PER
    // SEASON (Hajime no Ippo S2 = MAL 5258 New Challenger, S3 = 19647
    // Rising) while combined entries span the whole run (One Piece). The
    // season's own ids resolve with its AIR YEAR and episodes number
    // against THAT entry - the old code sent the show's first-year entry
    // with the per-season number, so season 2 episode 1 played S1E1. The
    // route is always ready before the first load (deferred boot).
    LaunchedEffect(title.id, title.type, pm.epSeason) {
        if (title.type != "movie") {
            val det = withContext(Dispatchers.IO) {
                runCatching { Api.details("tv", title.id) }.getOrNull()
            }
            // Language heal (0.68): legacy Continue Watching records predate
            // the lang field - their Titles routed Korean dramas to CineSrc
            // (no Tagalog dub there) and the K-Drama defaults never fired.
            // TMDB's original_language fills the gap BEFORE the first load
            // picks a mirror, and the next save rewrites the record.
            if (pm.contentLang.isEmpty() && det != null && det.originalLanguage.isNotBlank()) {
                pm.contentLang = det.originalLanguage
            }
            // K-Drama rides VidBolt (Tagalog dub + its own English subs) -
            // realign the primary before the first load when the language
            // only just arrived.
            if (!pm.booted && pm.contentLang == "ko" && pm.mirror != "vidbolt") {
                pm.mirror = "vidbolt"
            }
            val seasons = det?.seasons ?: listOf()
            pm.seasonList = seasons
            pm.seasonEps = seasons.firstOrNull { it.n == pm.epSeason }?.count ?: 0
            // Entry routing (0.79) delegates to Api.animeEntry - the ONE
            // split-vs-combined truth shared with the drop gate and the CW
            // revival. The old local copy asked whether the entry changed
            // vs the carried id, but Continue Watching stores ROUTED ids,
            // so a resumed season already carried the season's own entry,
            // the test flipped, epBase stayed cumulative, and S2E1 loaded
            // as episode 13 (provider: Episode 13 is not available).
            val routeEntry = if (title.type == "anime" || title.isAnime) {
                withContext(Dispatchers.IO) {
                    runCatching {
                        Api.animeEntry(title.name, title.year, seasons, pm.epSeason, pm.routeMal ?: mal, pm.routeAni ?: ani)
                    }.getOrNull()
                }
            } else {
                null
            }
            pm.routeMal = routeEntry?.mal ?: mal
            pm.routeAni = routeEntry?.ani ?: ani
            pm.epBase = routeEntry?.epBase
                ?: seasons.filter { it.n in 1 until pm.epSeason }.sumOf { it.count }
        }
        pm.resolvedSeason = pm.epSeason
        if (pm.pendingLoadAt >= 0f) {
            // A load landed before the route was right (in-player season
            // switch): fire it now that the numbering matches.
            val at = pm.pendingLoadAt
            pm.pendingLoadAt = -1f
            load(startAt = at)
        } else if (!pm.booted) {
            pm.booted = true
            load(startAt = resumeAt)
        }
    }


    /** Adopt a provider-internal episode switch (0.65) - the ONE door into
        pm.epSeason/pm.epNumber for every pm.mirror (VidBolt/VidRift episodechange,
        AniPM episodechange) and every type (anime, TV, K-drama). Raw provider
        numbers used to stomp state blindly: a boot echo, an event racing our
        navigation, or a mis-shaped payload left the state pointing at ANOTHER
        episode and the next Next Episode load opened a different video
        (K-dramas on VidBolt hit it first - the same stomp could hit anything).
        Only a COHERENT episode from our TMDB model is adopted: echoes of the
        tracked pair are no-ops, settling noise inside EP_SYNC_GRACE_MS after
        our own load is dropped, and a number outside the real season range is
        dropped. */
    /** The (season, episode) the next-episode paths WOULD open - read-only
        twin of advanceEpisode, for the warm-start prefetch (0.75). */
    fun nextTargetPair(): Pair<Int, Int>? {
        val count = pm.seasonEps
        if (count > 0 && pm.epNumber >= count) {
            val nxt = pm.seasonList.firstOrNull { it.n == pm.epSeason + 1 && it.n >= 1 } ?: return null
            if (nxt.count <= 0 || !(nxt.air.isBlank() || nxt.air.take(10) <= todayIso())) return null
            return nxt.n to 1
        }
        val next = pm.epsList.firstOrNull { it.n == pm.epNumber + 1 } ?: return pm.epSeason to (pm.epNumber + 1)
        return if (next.aired) pm.epSeason to next.n else null
    }

    // Next-episode warm start (0.75): after 45s of stable playback on a
    // FAST session, fetch the next episode's VidBolt embed page into the
    // shim cache in the background - the auto-next hop then lands on a
    // cache hit instead of a cold fetch. Never on slow sessions (the line
    // belongs to the video), once per episode, VidBolt only (the shimmed
    // page is the fetch we own).
    LaunchedEffect(Unit) {
        while (true) {
            delay(15000)
            if (pm.mirror != "vidbolt" || pm.slowSession || pm.showThanks || !pm.playing || big) continue
            if (System.currentTimeMillis() - pm.lastLoadAtMs < 45000) continue
            val np = nextTargetPair() ?: continue
            val pKey = np.first.toString() + ":" + np.second
            if (!pm.prefetched.add(pKey)) continue
            val url = playerUrl(
                title, np.first, np.second, pm.routeMal, pm.routeAni, pm.mirror,
                0f, pm.anipmLang, pm.cinesrcQ, pm.epBase, pm.contentLang == "ko",
            )
            withContext(Dispatchers.IO) {
                runCatching { vbShimmedDoc(url) }
            }
        }
    }

    fun adoptProviderEpisode(sIn: Int, eIn: Int): Boolean {
        val e = eIn
        if (e <= 0) return false
        val s = if (sIn > 0) sIn else pm.epSeason
        if (s == pm.epSeason && e == pm.epNumber) return false
        if (!pastSyncGrace()) return false
        val count = if (s == pm.epSeason) maxOf(pm.seasonEps, pm.epsList.size)
        else pm.seasonList.firstOrNull { it.n == s }?.count ?: 0
        if (count > 0 && e > count) return false
        save(0f, pm.dur)
        pm.epSeason = s
        pm.epNumber = e
        pm.cur = 0f
        // The switch IS a transition (0.67): restart the sync clock so the
        // old page's echoed ended/nextup can never double-step on top of it,
        // no matter which provider advanced by itself.
        pm.lastLoadAtMs = System.currentTimeMillis()
        return true
    }

    /** Can the next episode be opened right now? Same guards as
        advanceEpisode - season end rolls only into a next season that has
        actually premiered (a dated future season is COMING SOON, never a
        dead route). */
    fun nextEpisodeAvailable(): Boolean {
        val count = pm.seasonEps
        if (count > 0 && pm.epNumber >= count) {
            val nxt = pm.seasonList.firstOrNull { it.n == pm.epSeason + 1 && it.n >= 1 }
            return nxt != null && nxt.count > 0 && (nxt.air.isBlank() || nxt.air.take(10) <= todayIso())
        }
        val next = pm.epsList.firstOrNull { it.n == pm.epNumber + 1 }
        if (next != null) return next.aired
        // MISSING DATA IS A NO, never a "no limit": the list is prefetched at
        // load, so at ended time an empty list is a real fetch failure (it used
        // to read as "nothing in the way" and auto-next walked into an episode
        // that does not exist / never aired). A loaded list without E(n+1)
        // means the season - or the anime drop gate - really ends here, and
        // advanceEpisode's +1 stays unreachable.
        return false
    }

    /** Next episode (0.60): never step past the season's real end (the
        blind +1 built dead routes on finales) and never into an unaired
        episode - a finale rolls into the next season's E1 when it exists.
        Every next-episode path runs through here: the bar pill, the skip
        pill, auto-next on ended, AND the providers' own Up Next (0.65).
        0.73: returns false when nothing playable is left - the Thank You
        screen takes over instead of a dead end. */
    fun advanceEpisode(): Boolean {
        if (!nextEpisodeAvailable()) return false
        val count = pm.seasonEps
        if (count > 0 && pm.epNumber >= count) {
            val nxt = pm.seasonList.firstOrNull { it.n == pm.epSeason + 1 && it.n >= 1 } ?: return false
            pm.epSeason = nxt.n
            pm.epNumber = 1
        } else {
            pm.epNumber += 1
        }
        save(0f, pm.dur)
        pm.cur = 0f
        pm.playing = true
        load()
        return true
    }

    /** Season over: the episode (and its record) is DONE - hidden from
        Continue Watching until a newer aired episode revives the row - and
        the Thank You screen says so with More Like This. */
    fun finishSeason() {
        save(if (pm.scrub >= 0) pm.scrub else pm.cur, pm.dur, done = true)
        pm.showThanks = true
    }

    /** Every Next-episode trigger funnels here: bar pill, skip pill,
        provider Up Next - and when nothing playable is left it finishes
        the season instead of dying silently. */
    fun goNext() {
        // Debounce (0.88): two quick OK presses on Next Episode (loose remotes,
        // key-repeat) used to double-step. Provider paths still fire freely -
        // they are already latched per load.
        val now = System.currentTimeMillis()
        if (now - pm.lastAdvanceAtMs < 600) return
        pm.lastAdvanceAtMs = now
        if (!advanceEpisode()) finishSeason()
    }

    /** Replay from the Thank You screen (0.73). */
    fun replayThanks() {
        pm.showThanks = false
        pm.endedHandled = false
        pm.cur = 0f
        pm.playing = true
        load(startAt = 0f)
    }

    // More Like This for the Thank You screen (real TMDB similar titles).
    LaunchedEffect(pm.showThanks) {
        if (pm.showThanks) {
            pm.thanksSimilar = withContext(Dispatchers.IO) {
                runCatching { Api.similar(title.type, title.id) }.getOrDefault(listOf())
            }
        }
    }

    fun skipNow(h: SkipHit) {
        when {
            // Open-ended credits ("Next Episode") moves on; a RANGED outro
            // seeks past the ending song (0.73) so post-credits scenes play.
            h.kind == "credits" -> goNext()
            pm.mirror == "vidbolt" && h.end != null -> {
                // VidBolt's in-place skip seeks can leave a black surface -
                // reopen at the marker through startAt (website boltSkipTo).
                h.end?.let { e -> pm.cur = e; load(startAt = e) }
            }
            (pm.mirror == "vidcore" || pm.mirror.startsWith("vidsrc")) && h.end != null -> {
                // VidCore/VidSrc expose no seek command (events out only) -
                // skips reopen at startAt, the only seek they document.
                h.end?.let { e -> pm.cur = e; load(startAt = e) }
            }
            else -> h.end?.let { seekTo(it) }
        }
    }

    // Quick-select rail for the Episodes sheet (design pack): real TMDB
    // season episodes, prefetched while the video loads so the sheet opens
    // instantly (speed pass 0.32).
    LaunchedEffect(pm.epSeason, title.id) {
        if (title.type != "movie") {
            pm.epsBusy = true
            pm.epsList = withContext(Dispatchers.IO) {
                val raw = runCatching { Api.season(title.id, pm.epSeason) }.getOrDefault(listOf())
                // Drop truth (0.77): anime episodes unlock only when AniPM
                // has them - auto-next and the sheet can never point at an
                // episode that 404s.
                runCatching { Api.gateAnimeEpisodes(title, pm.epSeason, raw) }.getOrDefault(raw)
            }
            pm.epsBusy = false
        }
    }

    // Episodes-sheet BROWSE list (0.88): fetched for the sheet's own season
    // cursor - it must never touch the PLAYING season's list (next-episode
    // math reads that) or the save key.
    LaunchedEffect(pm.sheetSeason, pm.epSeason, title.id) {
        if (title.type != "movie" && pm.sheetSeason != pm.epSeason) {
            pm.sheetBusy = true
            pm.sheetEps = withContext(Dispatchers.IO) {
                val raw = runCatching { Api.season(title.id, pm.sheetSeason) }.getOrDefault(listOf())
                runCatching { Api.gateAnimeEpisodes(title, pm.sheetSeason, raw) }.getOrDefault(raw)
            }
            pm.sheetBusy = false
        }
    }

    // Real US certification for the HUD chip ("" when TMDB reports none -
    // the chip simply does not render, nothing is ever invented).
    LaunchedEffect(title.id, title.type) {
        pm.cert = withContext(Dispatchers.IO) {
            runCatching { Api.cert(title.type, title.id) }.getOrDefault("")
        }
    }

    // HUD clock (design pack top bar, both player HUD and the sheets).
    LaunchedEffect(Unit) {
        val f = java.text.SimpleDateFormat("hh:mm a", java.util.Locale.US)
        while (true) {
            pm.clock = f.format(java.util.Date())
            kotlinx.coroutines.delay(30000)
        }
    }

    // Skip timings (TV + anime only - movies never skip). Three verified
    // sources merge: AniSkip (MAL id), SkipDB (IMDb id, duration-matched)
    // and TheIntroDB (TMDB id). Empty sources add nothing; the fetch runs
    // again once real stream duration is known so duration matching works.
    // 0.73: AniSkip is keyed by the MAL ENTRY - split franchises carry one
    // entry PER SEASON (Hajime no Ippo S2 = MAL 5258, not 263) and combined
    // entries number absolutely (epBase). The old call sent the title's
    // first-year entry with the per-season number, so the timestamps
    // belonged to a DIFFERENT episode on every other anime. The merge
    // (IntroDb.merge) then picks one clean set per kind: duration-calibrated
    // answers win, overlapping losers are dropped.
    LaunchedEffect(title.id, title.type, pm.epSeason, pm.epNumber, pm.routeMal, pm.epBase, if (pm.dur > 30) pm.dur.toInt() else 0) {
        if (title.type == "movie") {
            pm.skips = IntroDb.Skips(listOf(), listOf(), listOf())
        } else {
            val d = if (pm.dur > 30) pm.dur else 0f
            pm.skips = withContext(Dispatchers.IO) {
                // §11: the three skip sources are independent - parallel now
                // (was strictly sequential: db -> ani -> imdb -> sk). The
                // ordering that matters is only the merge below.
                coroutineScope {
                    val dbA = async {
                        runCatching {
                            IntroDb.fetch(title.id, pm.epSeason, pm.epNumber)
                        }.getOrDefault(IntroDb.Skips(listOf(), listOf(), listOf()))
                    }
                    val malEntry = pm.routeMal ?: mal
                    val entryEp = (pm.epBase + pm.epNumber).coerceAtLeast(1)
                    val aniA = async {
                        if (malEntry != null) SkipTimes.aniSkip(malEntry, entryEp, d) else listOf()
                    }
                    val skA = async {
                        val imdb = runCatching { Api.imdbId(title.type, title.id) }.getOrNull() ?: ""
                        if (imdb.isNotEmpty()) SkipTimes.skipDb(imdb, pm.epSeason, pm.epNumber, d) else listOf()
                    }
                    IntroDb.merge(dbA.await(), aniA.await(), skA.await(), d, d > 30f)
                }
            }
        }
    }

    // Subtitle search chain (website rules): Wyzie first (1,000/day shared
    // key), straight to backups when it is empty/capped/missing - TSDB
    // (keyless) then BetaSeries (TV only). Manual re-run pill bumps bsTick.
    suspend fun fetchSubChain(): Pair<String, List<WyzItem>> {
        val isTv = title.type != "movie"
        var note = ""
        var items = try {
            withContext(Dispatchers.IO) {
                Wyz.search(
                    title.id,
                    pm.wyzLang,
                    if (isTv) pm.epSeason else null,
                    if (isTv) pm.epNumber else null,
                )
            }
        } catch (e: Exception) {
            note = when {
                (e.message ?: "").contains("429") -> "Wyzie is capped (1,000/day) - showing backups."
                (e.message ?: "").contains("503") -> "Wyzie key not set - showing backups."
                else -> "Wyzie failed - showing backups."
            }
            listOf()
        }
        if (items.isEmpty()) {
            items = withContext(Dispatchers.IO) {
                val tsdb = runCatching {
                    Backups.tsdbFind(
                        title.id, isTv, pm.wyzLang,
                        if (isTv) pm.epSeason else null,
                        if (isTv) pm.epNumber else null,
                    )
                }.getOrDefault(listOf())
                if (tsdb.isNotEmpty()) tsdb
                else if (isTv) runCatching {
                    Backups.bsFind(title.id, pm.wyzLang, pm.epSeason, pm.epNumber)
                }.getOrDefault(listOf())
                else listOf()
            }
            if (items.isNotEmpty() && note.isEmpty()) note = "No Wyzie results - showing backups."
        }
        return note to items
    }
    LaunchedEffect(pm.showSubs, pm.wyzLang, title.id, pm.epSeason, pm.epNumber, pm.bsTick) {
        if (pm.showSubs) {
            // 0.273: every server searches the chain (K-dramas included -
            // the provider tracks stay listed as the fallback/alternative).
            pm.wyzBusy = true
            pm.subMsg = ""
            val (note, items) = fetchSubChain()
            pm.wyzItems = items
            pm.subMsg = when {
                items.isEmpty() && note.isEmpty() -> "No subtitles found - load a .srt/.vtt file below."
                items.isEmpty() -> note + " Nothing found - load a .srt/.vtt file below."
                else -> note
            }
            pm.wyzBusy = false
        }
    }

    // Per-episode memory: restore the last URL-backed subtitle pick when the
    // episode opens (website behavior). A manual local file can't be re-read
    // after a restart, so only chain picks persist. 0.273 (real-hardware
    // request): EVERY subbed server auto-matches the chain like CineSrc -
    // anime on ani.pm and K-dramas on VidBolt included. The provider's own
    // tracks stay one tap away in the Subs sheet and act as the FALLBACK
    // when the chain finds nothing (the provider-track watcher below). Only
    // a DUB keeps the embed's own captioning by default: a dub re-writes
    // the script, so a chain file timed to the original audio would show
    // lines nobody is speaking (the 0.35 rule, kept for dubs only).
    LaunchedEffect(title.id, pm.epSeason, pm.epNumber) {
        // a NEW episode must never inherit the previous episode's file (0.94)
        if (pm.subsFor != "${pm.epSeason}/${pm.epNumber}") {
            pm.subs = null
            pm.subsOwn = true
            pm.subsChainTried = false
            pm.subsAutoDone = false
            // 3.0: the episode changed - retire in-flight audio analysis
            subSync3Invalidate()
        }
        try {
            // 0.274b (real-hardware report): AniPM's OWN track files own
            // anime captions - they match this stream's dialogue exactly.
            // Chain files are timed to OTHER releases (they lead, then lag,
            // and the sync chases forever - the reported "fast then slow"),
            // so the chain NEVER runs for ani.pm: the provider-track door
            // below auto-loads their file into OUR overlay (the auto
            // subtitles), sub or dub alike - their in-frame text stands down.
            if (pm.mirror == "anipm") return@LaunchedEffect
            val pick = withContext(Dispatchers.IO) {
                runCatching { Store.subPick(ctx, title.type, title.id, pm.epSeason, pm.epNumber) }.getOrNull()
            }
            if (pick != null) {
                val text = withContext(Dispatchers.IO) {
                    runCatching { Wyz.fetchFile(pick.url) }.getOrNull()
                }
                if (text != null && pm.subs == null) {
                    setSub(pick.name, pick.lang, Subs.parse(text), manual = false)
                    return@LaunchedEffect
                }
            }
            if (pm.subs != null) return@LaunchedEffect
            // SMART PICK (0.230): popularity is NOT proof of compatibility. A
            // file timed for a different cut (recap in/out, logo, ad breaks) is
            // the "one step faster / one step slower" class - validate up to 3
            // candidates against the REAL video duration and keep the most
            // plausible one; downloads only break ties. Invalid files fall
            // through to the next candidate automatically.
            val cands = fetchSubChain().second
            if (cands.isEmpty()) return@LaunchedEffect
            var bestUrl = ""
            var bestName = ""
            var bestLang = ""
            var bestCues: List<com.streambox.nativeapp.api.Cue>? = null
            var bestScore = -1f
            var used = 0
            for (cand in cands) {
                if (used >= 3 || bestScore >= 1f) break
                used++
                val text = withContext(Dispatchers.IO) {
                    runCatching { Wyz.fetchFile(cand.url) }.getOrNull()
                } ?: continue
                val cues = Subs.parse(text)
                if (!usable(cues)) continue
                val score = quality(cues, pm.dur) +
                    (cand.downloads.coerceAtMost(100000) / 1000000f) // tiebreak only
                if (score > bestScore) {
                    bestScore = score
                    bestCues = cues
                    bestUrl = cand.url
                    bestName = cand.release
                    bestLang = cand.display.ifEmpty { pm.wyzLang.uppercase() }
                }
            }
            val cues = bestCues
            if (cues != null && pm.subs == null) {
                setSub(bestName, bestLang, cues, manual = false)
                if (bestScore < 0.5f) {
                    pm.subMsg = "This file may be a different cut - tap Sync This Line if lines lead or lag."
                }
                // Remember it as THIS episode's pick so reopening restores the
                // same file instead of spending the chain again.
                Store.saveSubPick(
                    ctx, title.type, title.id, pm.epSeason, pm.epNumber,
                    SubPick(bestUrl, bestName, bestLang),
                )
            }
        } finally {
            // Win, lose, or stand down: the provider-track fallback may now
            // speak - and never a moment before (0.273 single door).
            pm.subsChainTried = true
        }
    }

    // K-drama + a manual file: clear the provider captions so two caption
    // layers never stack. Watches vbSubSel too - a track republish that
    // re-selects English gets cleared again (0.64).
    LaunchedEffect(pm.subs, pm.contentLang, pm.mirror, pm.vbSubSel, pm.anipmSubIdx, pm.subsOwn) {
        if (pm.contentLang == "ko" && pm.subs != null && pm.mirror == "vidbolt" && pm.vbSubSel != "-1") {
            pm.vbSubSel = "-1"
            cmd("window.__sb && window.__sb.vbsub(-1)")
        }
        // OUR captions active -> the player's own stand down (no doubles);
        // the overlay floats with the bar and wears the styled pill
        if (pm.subs != null && pm.subsOwn && pm.mirror == "anipm" && pm.anipmSubIdx < 0) {
            cmd("window.__sb && window.__sb.subs(false)")
        }
    }

    // Provider-track FALLBACK (0.273): the chain had its chance and found
    // nothing (or this episode is a DUB) - THEN and only then the provider's
    // own English track becomes the caption. Runs as a watcher so it also
    // covers the race where the embed published its tracks before the chain
    // search finished; a user pick (subsAutoDone) silences it for good.
    LaunchedEffect(pm.subsChainTried, pm.subs, pm.vbSubs, pm.anipmSubLabels, pm.anipmSubUrls, pm.anipmLang) {
        if (!pm.subsChainTried || pm.subs != null || pm.subsAutoDone || pm.koManual) return@LaunchedEffect
        if (pm.mirror == "anipm") {
            // their exact subtitle file through OUR styled overlay - the
            // file URL the shell strips is the one we kept (0.273: parsed
            // by the same clean pipeline as every other server).
            val urls = pm.anipmSubUrls
            val eng = urls.entries.firstOrNull {
                Regex("eng|english", RegexOption.IGNORE_CASE).containsMatchIn(it.key)
            } ?: urls.entries.firstOrNull()
            if (eng != null && eng.value.startsWith("http")) {
                pm.subsAutoDone = true
                // our overlay takes over: their in-frame text stands down
                // immediately (0.274b - only our player shows subtitles)
                cmd("window.__sb && window.__sb.subs(false)")
                loadProviderIntoOurs(eng.key, eng.value, manual = false)
            }
            // no fetchable file: the embed's own in-frame caption (if any)
            // is what exists - never invented over it.
        } else if (pm.mirror == "vidbolt" && pm.contentLang == "ko") {
            val en = pm.vbSubs.firstOrNull {
                val l = it.first.lowercase()
                l.contains("english") || l == "eng" || l == "en" ||
                    l.startsWith("en-") || l.startsWith("en ")
            }
            if (en != null) {
                pm.subsAutoDone = true
                pm.koSubCmd = en.second
                pm.vbSubSel = en.second
                cmd("window.__sb && window.__sb.vbsub('" + en.second.replace("'", "") + "')")
            }
        }
    }

    // Captions ride a fine clock (0.94): provider timeupdates are thinned to
    // ~4Hz (the 0.74 weak-box rule) which made text land a beat late - the
    // lookup used to extrapolate between updates and repaint every 120ms.
    // 0.210: that extrapolation is now the STALENESS-AWARE ESTIMATOR (web
    // capNow() parity, playback/CaptionClock.kt) - the "subtitles delayed /
    // sometimes early" fix.
    LaunchedEffect(Unit) {
        while (true) {
            pm.capTick = System.currentTimeMillis()
            // §21 adaptive caption cadence (TV Turbo): 120ms only while a cue
            // is live or within 1.5s of one (binary-searched, O(log n)); 400ms
            // in quiet stretches. Fewer state writes on 1-2GB TVs - identical
            // caption behavior at every boundary (the web engine's discipline).
            val near = try {
                val f = pm.subs
                f != null && (cueAt(f.cues, pm.cur) != null || cueAt(f.cues, pm.cur + 1.5f) != null)
            } catch (e: Throwable) { true }
            delay(if (near) 120L else 400L)
        }
    }
    val capCue = remember(pm.cur, pm.subs, pm.subOffset, pm.subScale, pm.capTick) {
        val f = pm.subs ?: return@remember null
        // Subtitle auto-resync (0.120): a FROZEN clock must never freeze a
        // cue on screen - if the caption clock went stale while playing
        // (the P0 stutter class), clear the stale text instead of pinning
        // it at the stutter timestamp; the L1 repair re-anchors the clock
        // at the authoritative position and the cue returns in sync.
        if (pm.stabSubs && pm.playing && pm.curAt > 0L && pm.capTick - pm.curAt > 3000L) {
            return@remember null
        }
        // Caption clock ESTIMATOR v4 (0.220, web capNow v4 parity):
        // rate-scaled free-run at the MEASURED speed (the claimed rate
        // below is FALLBACK only - measured always wins), evidence-based
        // stall freeze (provider pulsing but position frozen = freeze with
        // the picture; sparse providers never false-freeze), message-gated
        // transport-lag correction (late messages NEVER move cues
        // backward), snap only on real seeks (the app's seek/scrub state
        // snaps explicitly), provider truth while paused/scrubbing, and an
        // absolute monotonic clamp while playing.
        val t = pm.capClock.now(
            truth = if (pm.scrub >= 0f) pm.scrub else pm.cur,
            rate = RATES[pm.rateIdx],
            paused = !pm.playing,
            seeking = pm.scrub >= 0f || pm.pendingSeek >= 0f ||
                System.currentTimeMillis() - pm.lastSeekCmdAt < 1500L,
            nowMs = pm.capTick,
            provMsgAt = pm.lastProvMsgAt,
        )
        // 3.0: scale + offset ride AFTER the clock, applied exactly once.
        // NATIVE convention (locked by the Sync This Line math: offN =
        // shown.s - t): display_time = cue * scale - subOffset, so the
        // lookup maps the clock back into cue space.
        cueAt(f.cues, (t + pm.subOffset) / pm.subScale)
    }

    val hit = remember(pm.cur, pm.skips, title.type) {
            if (title.type == "movie") null else hitAt(pm.cur, pm.dur, pm.skips)
    }
    // pill vanished under us (range ended): fall back to the video layer
    LaunchedEffect(hit == null) {
        if (hit == null && pm.layer == LAYER_SKIP) {
            pm.layer = LAYER_VIDEO
            runCatching { pm.keySinkFR.requestFocus() }
        }
    }

    // Auto-skip: recap/intro/outro/preview SEEK past, one skip per range
    // per episode. 0.73: it never auto-advances out of the episode - an
    // open-ended credits range is the manual "Next Episode" pill, and the
    // chaining happens through auto-next at ended (so post-credits scenes
    // always survive). Toggle lives in the Episodes sheet, per device.
    LaunchedEffect(hit, pm.autoSkip, pm.playing) {
        // keyed on the RANGE + toggle + play state only: pm.cur changes ~4Hz
        // and used to restart this effect four times a second for nothing
        val h = hit
        if (pm.autoSkip && pm.playing && h != null && h.end != null && h.kind != "credits") {
            val key = pm.epSeason.toString() + ":" + pm.epNumber + ":" + h.kind + ":" + h.end
            if (pm.autoDone != key) {
                pm.autoDone = key
                seekTo(h.end)
            }
        }
    }

    // House rule: Back from the player goes home (Netflix-style), but first
    // unwind the UI layers like the TV apps do.
    BackHandler {
        when {
            pm.showSubs -> pm.showSubs = false
            pm.showEps -> pm.showEps = false
            big && pm.layer != LAYER_VIDEO -> {
                pm.layer = LAYER_VIDEO
                runCatching { pm.keySinkFR.requestFocus() }
            }
            else -> {
                save(if (pm.scrub >= 0) pm.scrub else pm.cur, pm.dur)
                onHome()
            }
        }
    }

    DisposableEffect(Unit) {
        onDispose {
            save(if (pm.scrub >= 0) pm.scrub else pm.cur, pm.dur)
            try { pm.hlsPlayer?.release() } catch (e: Exception) {}
        }
    }

    // HLS slot events fold into the same seam the SB_HOOK bridge feeds.
    // REAL playback only counts for the watchdog (Media3's isPlaying is
    // false while buffering/stalled - same rule as the web seam, where
    // metadata/preview never counted as media).
    DisposableEffect(pm.hlsPlayer) {
        val p = pm.hlsPlayer
        val l = if (p == null) null else object : Player.Listener {
            override fun onIsPlayingChanged(isPlaying: Boolean) {
                if (isPlaying) {
                    pm.gotMedia = true
                    pm.playing = true
                }
            }

            override fun onPlaybackStateChanged(state: Int) {
                if (state == Player.STATE_ENDED) pm.playing = false
            }

            override fun onPlayerError(error: PlaybackException) {
                pm.playing = false
                // StabilityGuard (0.120): an audio-session error on the
                // owned path gets the L2 controlled recovery immediately
                // (position preserved) - never a silent dead-audio state.
                val ga = StabilityGuard.noteMedia3AudioError(error.errorCode)
                if (ga != null) StabilityGuard.executor?.invoke(ga, -1f)
            }
        }
        if (p != null && l != null) p.addListener(l)
        onDispose {
            if (p != null && l != null) p.removeListener(l)
        }
    }

    // FluidMotion engine (0.110): the owned Media3 path gets REAL frame-rate
    // matching (Surface.setFrameRate on the PlayerView's surface) plus the
    // dropped-frame watchdog; provider embeds stay on the display-mode path
    // above and honestly report that their frames are NOT accessible (a
    // WebView's cross-origin iframes can never be interpolated).
    DisposableEffect(pm.hlsPlayer, pm.mirror) {
        FluidMotion.init(ctx)
        val p = pm.hlsPlayer
        if (p != null && pm.mirror == "hls") {
            FluidMotion.start(p)
            FluidMotion.noteNativeMedia3()
        } else {
            FluidMotion.noteProviderEmbed()
        }
        onDispose {
            FluidMotion.stop(p)
            FluidMotion.active.value = false
        }
    }

    // Compose suspension seam (0.110): decorative animations can observe
    // FluidMotion.active (and FluidMotion.suspendDecorations) and stand
    // down while playback owns the screen. pm.playing is the one truth for
    // BOTH pipelines (the web seam and Media3 fold into it).
    LaunchedEffect(pm.playing) {
        FluidMotion.active.value = pm.playing
    }
    LaunchedEffect(pm.hlsPlayer, pm.mirror) {
        val p = pm.hlsPlayer ?: return@LaunchedEffect
        if (pm.mirror != "hls") return@LaunchedEffect
        while (true) {
            val d = p.duration
            if (d > 0) {
                pm.cur = p.currentPosition / 1000f; pm.curAt = System.currentTimeMillis()
                pm.dur = d / 1000f
                val now = System.currentTimeMillis()
                if (now - pm.lastSave > 5000) {
                    pm.lastSave = now
                    save(pm.cur, pm.dur)
                }
            }
            delay(500)
        }
    }

    fun layerList(): List<String> = buildList {
        add(LAYER_VIDEO)
        if (hit != null) add(LAYER_SKIP)
        add(LAYER_SLIDER)
        add(LAYER_BUTTONS)
    }

    fun goLayer(target: String) {
        pm.layer = target
        runCatching {
            when (target) {
                LAYER_VIDEO -> pm.keySinkFR.requestFocus()
                LAYER_SKIP -> pm.skipFR.requestFocus()
                LAYER_SLIDER -> pm.sliderFR.requestFocus()
                LAYER_BUTTONS -> pm.playFR.requestFocus()
            }
        }
    }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(Color.Black)
            .onPreviewKeyEvent { e ->
                if (!big || pm.showEps || pm.showSubs || pm.showThanks || e.type != KeyEventType.KeyDown) return@onPreviewKeyEvent false
                pokeChrome()
                val layers = layerList()
                val i = layers.indexOf(pm.layer).coerceAtLeast(0)
                when (e.key) {
                    Key.DirectionDown -> {
                        if (i < layers.size - 1) goLayer(layers[i + 1])
                        true
                    }
                    Key.DirectionUp -> {
                        if (i > 0) goLayer(layers[i - 1])
                        true
                    }
                    Key.DirectionLeft -> {
                        if (layers[i] == LAYER_VIDEO) {
                            seekRel(-10f); true
                        } else false
                    }
                    Key.DirectionRight -> {
                        if (layers[i] == LAYER_VIDEO) {
                            seekRel(30f); true
                        } else false
                    }
                    Key.DirectionCenter, Key.Enter, Key.NumPadEnter -> {
                        if (layers[i] == LAYER_VIDEO) {
                            togglePlay(); true
                        } else false
                    }
                    else -> false
                }
            },
    ) {
        // Invisible focus holder: Compose dispatches D-pad keys through
        // onPreviewKeyEvent only while some node holds focus, so the sink
        // keeps the remote alive whenever nothing else wants focus. It has
        // no pointer handlers - touch passes straight through.
        Box(
            Modifier
                .matchParentSize()
                .focusRequester(pm.keySinkFR)
                // disabled while the Thank You card owns the surface: a
                // screen-sized focusable sits in EVERY direction and the
                // remote could never leave it (0.91 bug)
                .focusable(enabled = !pm.showThanks),
        )

        // TV: keys must work from the very first press, and closing a panel
        // must hand focus back to the active layer - never leave zero focus.
        LaunchedEffect(Unit) {
            if (big) runCatching { pm.keySinkFR.requestFocus() }
        }
        LaunchedEffect(pm.showEps) {
            // Opening the sheet re-anchors the browse cursor on the PLAYING
            // season (a walk away from it is only ever session-local).
            if (pm.showEps) pm.sheetSeason = pm.epSeason
        }
        LaunchedEffect(pm.showEps, pm.showSubs, pm.showThanks) {
            // never steal focus INTO the sink while the Thank You card is up,
            // and restore the layer anchor the moment it closes
            if (big && !pm.showEps && !pm.showSubs && !pm.showThanks) {
                runCatching {
                    when (pm.layer) {
                        LAYER_SKIP -> pm.skipFR.requestFocus()
                        LAYER_SLIDER -> pm.sliderFR.requestFocus()
                        LAYER_BUTTONS -> pm.playFR.requestFocus()
                        else -> pm.keySinkFR.requestFocus()
                    }
                }
            }
        }
        LaunchedEffect(pm.showEps, pm.showSubs) {
            if (big) {
                runCatching {
                    when {
                        pm.showEps -> pm.epsFirstFR.requestFocus()
                        // The merged Audio & Subtitles panel enters at its
                        // first column (Servers).
                        pm.showSubs -> pm.serverFirstFR.requestFocus()
                    }
                }
            }
        }

        // Direct HLS slot: our own Media3 surface. Every chrome feature
        // (skip pills, captions, fade, watchdog, saves) reads the same
        // cur/dur/playing seam, so the bar below works unchanged.
        if (pm.mirror == "hls") {
            val hp = pm.hlsPlayer
            if (hp != null) {
                LaunchedEffect(hp) {
                    if (!pm.hlsLoaded) {
                        pm.hlsLoaded = true
                        load(startAt = resumeAt)
                    }
                }
                HlsSurface(
                    player = hp,
                    modifier = Modifier
                        .fillMaxSize()
                        .pointerInput(Unit) {
                            detectTapGestures(
                                onDoubleTap = { off ->
                                    if (off.x > size.width / 2f) seekRel(10f) else seekRel(-10f)
                                    pokeChrome()
                                },
                                onTap = {
                                    if (big) pokeChrome()
                                    else {
                                        pm.chromeVisible = !pm.chromeVisible
                                        pm.pokeTick += 1
                                    }
                                },
                            )
                        },
                )
            }
        } else {
        // key(webGen) (0.74): the render-process recovery swaps in a whole
        // NEW WebView - a fresh identity runs the factory again and the old
        // view leaves through onRelease (destroy). The factory auto-boot
        // only runs on the FIRST generation; every rebuild is reopened at
        // the live position by the webGen effect below.
        key(pm.webGen) {
        AndroidView(
            modifier = Modifier.fillMaxSize(),
            factory = { ctxWeb ->
                WebView(ctxWeb).apply {
                    // House rule: NEVER auto-mute. Volume stays exactly as the
                    // user left it; the remote controls volume (TV keys).
                    settings.javaScriptEnabled = true
                    settings.domStorageEnabled = true
                    settings.setMediaPlaybackRequiresUserGesture(false)
                    settings.setSupportMultipleWindows(false)
                    settings.javaScriptCanOpenWindowsAutomatically = true
                    settings.loadWithOverviewMode = true
                    settings.useWideViewPort = true
                    settings.builtInZoomControls = false
                    // Bot-wall insurance (VidRift is bot-walled): look like a
                    // real Chrome, allow player subresources, never block http
                    // media on https shells.
                    settings.userAgentString = (settings.userAgentString ?: "").replace("; wv", "")
                    settings.mixedContentMode = android.webkit.WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE
                    setLayerType(View.LAYER_TYPE_HARDWARE, null)
                    // Never intercept subframe navigation: players navigate
                    // their own inner frames to video hosts (wrapper lesson).
                    webViewClient = object : WebViewClient() {
                        override fun onPageFinished(view: WebView?, u: String?) {
                            try {
                                // 0.272: the picture-pass level is baked into
                                // the hook itself - the old single +2500ms
                                // command missed hook readiness on slow pages,
                                // and the TV then ran the full per-frame
                                // convolve for the whole session.
                                val lvl = com.streambox.nativeapp.playback.PicturePass.level(
                                    big, pm.fluidMode, com.streambox.nativeapp.perf.Turbo.current(), pm.slowSession,
                                )
                                view?.evaluateJavascript("window.__sbCrispLvl=" + lvl + ";" + SB_HOOK, null)
                                // Smart Video Enhancement 1.0: the WebView's
                                // render target is new after every load, so
                                // the picture filter has to be re-applied here
                                // too (this is the seam that fires on every
                                // server/episode change).
                                pm.main.post { picApply() }
                            } catch (e: Exception) {
                            }
                        }

                        // Ad Shield: ad/tracker hosts return empty - every
                        // frame, so in-embed popunders die before loading.
                        override fun shouldInterceptRequest(
                            view: WebView?,
                            request: android.webkit.WebResourceRequest?,
                        ): android.webkit.WebResourceResponse? {
                            try {
                                val rawPath = request?.url?.path ?: ""
                                val ext = rawPath
                                    .lowercase(java.util.Locale.US)
                                    .substringAfterLast('.', "")
                                // Media NEVER gets blocked (0.41 VidBolt
                                // rule): the shield kills ad/tracker hosts
                                // only and never sandboxes the player -
                                // playback always wins.
                                if (ext in MEDIA_EXTS) {
                                    pm.main.post { pm.lastMediaAt = System.currentTimeMillis() }
                                } else {
                                    val host = (request?.url?.host ?: "").lowercase(java.util.Locale.US)
                                    val lp = rawPath.lowercase(java.util.Locale.US)
                                    // VidBolt embed PAGES get the gate shim
                                    // inline before their module evaluates
                                    // (0.47). Player JS bodies are NEVER
                                    // rewritten - 0.45/0.46 intercepting the
                                    // module froze the play screen (the
                                    // poster never went away). Real
                                    // navigations only: SPA/RSC subfetches
                                    // and every other resource fall through.
                                    if ((host == "vidbolt.pro" || host.endsWith(".vidbolt.pro") ||
                                        host == "vidbolt.xyz" || host.endsWith(".vidbolt.xyz")) &&
                                        (lp == "/tv" || lp.startsWith("/tv/") ||
                                            lp == "/movie" || lp.startsWith("/movie/") ||
                                            lp == "/anime" || lp.startsWith("/anime/"))
                                    ) {
                                        val hdrs = request?.requestHeaders ?: emptyMap()
                                        val dest = hdrs.entries
                                            .firstOrNull { it.key.equals("sec-fetch-dest", true) }?.value ?: ""
                                        val rsc = hdrs.keys.any { it.equals("RSC", true) }
                                        val target = request?.url?.toString()
                                        if (!rsc && (dest.isEmpty() || dest.equals("document", true)) &&
                                            request?.method.equals("GET", true) && target != null
                                        ) {
                                            vbShimmedDoc(target)?.let { return it }
                                        }
                                    }
                                    if (isAdHost(host)) {
                                        return android.webkit.WebResourceResponse(
                                            "text/plain", "utf-8",
                                            java.io.ByteArrayInputStream(ByteArray(0)),
                                        )
                                    }
                                }
                            } catch (e: Exception) {
                            }
                            return super.shouldInterceptRequest(view, request)
                        }

                        // Tab-hijack guard: main frame stays on the provider
                        // embed; subframes (video hosts) flow untouched.
                        // Exotic schemes are blocked everywhere (wrapper rule).
                        override fun shouldOverrideUrlLoading(
                            view: WebView?,
                            request: android.webkit.WebResourceRequest?,
                        ): Boolean {
                            try {
                                val r = request ?: return false
                                val scheme = (r.url?.scheme ?: "").lowercase(java.util.Locale.US)
                                if (scheme != "http" && scheme != "https" && scheme.isNotEmpty()) return true
                                if (!r.isForMainFrame) return false
                                val host = r.url?.host ?: ""
                                return !isProviderHost(host)
                            } catch (e: Exception) {
                                return false
                            }
                        }

                        // VidCore-style broken cert chains self-heal in modern
                        // Chromium; strict WebViews need the surgical exception
                        // (chain-trust ONLY on that host - wrapper rule).
                        override fun onReceivedSslError(
                            view: WebView?,
                            handler: android.webkit.SslErrorHandler?,
                            error: android.net.http.SslError?,
                        ) {
                            try {
                                var h = ""
                                try {
                                    val u = java.net.URI(error?.url ?: "")
                                    if (u.host != null) h = u.host.lowercase(java.util.Locale.US)
                                } catch (e: Exception) {
                                }
                                if ((h == "vidcore.org" || h.endsWith(".vidcore.org")) &&
                                    error?.primaryError == android.net.http.SslError.SSL_UNTRUSTED
                                ) {
                                    handler?.proceed()
                                    return
                                }
                            } catch (e: Exception) {
                            }
                            handler?.cancel()
                        }

                        // Render-process recovery (0.74): under memory
                        // pressure Chromium KILLS the render process and the
                        // WebView becomes a zombie (every command is a
                        // no-op). The documented response is to destroy it
                        // and build a new one - return true so the app does
                        // not crash, bump webGen so key(webGen) swaps in a
                        // fresh WebView (onRelease destroys the old one),
                        // and the reopen effect resumes at the live spot.
                        override fun onRenderProcessGone(
                            view: WebView?,
                            detail: android.webkit.RenderProcessGoneDetail?,
                        ): Boolean {
                            pm.main.post {
                                try {
                                    pm.web = null
                                } catch (e: Exception) {
                                }
                                pm.webGen += 1
                            }
                            return true
                        }
                    }
                    webChromeClient = object : WebChromeClient() {
                        // embeds asking for HTML5 fullscreen used to get a bare
                        // client - no fullscreen surface at all (letterboxed
                        // video). Same contract the WebView wrapper honours.
                        private var customView: android.view.View? = null
                        private var customCb: CustomViewCallback? = null

                        override fun onShowCustomView(view: android.view.View?, callback: CustomViewCallback?) {
                            if (customView != null) { callback?.onCustomViewHidden(); return }
                            customView = view
                            customCb = callback
                            try {
                                val act = view?.context as? android.app.Activity
                                    ?: pm.web?.context as? android.app.Activity
                                val decor = act?.window?.decorView as? android.widget.FrameLayout ?: return
                                decor.addView(view, android.widget.FrameLayout.LayoutParams(
                                    android.view.ViewGroup.LayoutParams.MATCH_PARENT,
                                    android.view.ViewGroup.LayoutParams.MATCH_PARENT))
                                act.window.decorView.systemUiVisibility = (
                                    android.view.View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                                    or android.view.View.SYSTEM_UI_FLAG_FULLSCREEN
                                    or android.view.View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                                    or android.view.View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                                    or android.view.View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                                    or android.view.View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION)
                            } catch (e: Exception) {}
                        }

                        override fun onHideCustomView() {
                            try {
                                val act = customView?.context as? android.app.Activity
                                    ?: pm.web?.context as? android.app.Activity
                                val decor = act?.window?.decorView as? android.widget.FrameLayout
                                customView?.let { decor?.removeView(it) }
                            } catch (e: Exception) {}
                            customView = null
                            try { customCb?.onCustomViewHidden() } catch (e: Exception) {}
                            customCb = null
                        }
                    }
                    addJavascriptInterface(SBBridge({ t, j ->
                        // provider message pulse (0.220): the subtitle
                        // clock's stall evidence - stamped BEFORE the
                        // throttle so every message counts (web _provMsgAt)
                        pm.lastProvMsgAt = System.currentTimeMillis()
                        if (t == "timeupdate") {
                            val tn = System.currentTimeMillis()
                            if (tn - pm.tuGate.get() < 250) return@SBBridge
                            pm.tuGate.set(tn)
                        }
                        pm.main.post {
                            try {
                                val o = org.json.JSONObject(j)
                                // Watchdog counts REAL playback only - an idle
                                // preview video or bare metadata must not
                                // defeat the auto-hop (Beerus lesson). Provider
                                // PROTOCOL traffic (anipm:*/mirror:* only ever
                                // comes from the live player) counts too, so a
                                // wrapped player whose events are slow to
                                // surface is never hopped away mid-load.
                                if (t == "play" || t == "timeupdate" || t == "ended" ||
                                    t.startsWith("anipm:") || t == "mirror:episode" || t == "mirror:nextup"
                                ) {
                                    pm.gotMedia = true
                                }
                                when (t) {
                                    "play" -> {
                                        pm.playing = true
                                        // StabilityGuard (0.120): a real
                                        // play clears the user-pause hold
                                        pm.userPaused = false
                                        // the user paused/played inside the PROVIDER's own
                                        // player - the room must hear it (echoes of our own
                                        // sends are gated inside providerPlayState)
                                        try { com.streambox.nativeapp.party.Party.providerPlayState(false) } catch (e: Exception) {}
                                    }
                                    "pause" -> {
                                        // StabilityGuard (0.120): our own
                                        // L3 kick's pause echo must never
                                        // be adopted as state, and a pause
                                        // landing within 4s of the user's
                                        // own pause COMMAND is the user
                                        // (web _userPauseAt parity) - only
                                        // then does the ladder hold down.
                                        if (!StabilityGuard.kickEchoActive()) pm.playing = false
                                        if (System.currentTimeMillis() - pm.userPauseCmdAt < 4000L) {
                                            pm.userPaused = true
                                        }
                                        try { com.streambox.nativeapp.party.Party.providerPlayState(true) } catch (e: Exception) {}
                                    }
                                    "ended" -> {
                                        pm.playing = false
                                        // 0.66: Auto-play Next TAKES OVER the
                                        // transition - our advanceEpisode()
                                        // opens the next episode through the
                                        // canonical /tv/{id}/{s}/{e} route
                                        // BEFORE the embed's own Up Next can
                                        // resolve a different video (the
                                        // K-Drama auto-next bug). 0.67: every
                                        // series mirror (TV, anime, K-Drama)
                                        // - the embeds do NOT reliably self-
                                        // advance and episodes sat stuck at
                                        // the end. Grace + the one-per-load
                                        // latch keep echoes from double-
                                        // stepping.
                                        if (!pm.endedHandled && pastSyncGrace()) {
                                            pm.endedHandled = true
                                            if (title.type == "movie") {
                                                // Finished movie (0.73): the
                                                // record is DONE - the row
                                                // leaves Continue Watching.
                                                save(if (pm.scrub >= 0) pm.scrub else pm.cur, pm.dur, done = true)
                                            } else {
                                                val more = nextEpisodeAvailable()
                                                if (more && pm.autoSkip && pm.mirror != "hls") {
                                                    advanceEpisode()
                                                } else {
                                                    // The episode is DONE
                                                    // (0.73): out of Continue
                                                    // Watching until a newer
                                                    // aired episode revives
                                                    // the row. Nothing left =
                                                    // the Thank You screen.
                                                    save(if (pm.scrub >= 0) pm.scrub else pm.cur, pm.dur, done = true)
                                                    if (!more) pm.showThanks = true
                                                }
                                            }
                                        }
                                    }
                                    "loadedmetadata" -> {
                                        pm.dur = o.optDouble("duration", 0.0).toFloat()
                                        if (pm.pendingSeek >= 0f) {
                                            val t = pm.pendingSeek
                                            pm.pendingSeek = -1f
                                            seekTo(t)
                                        }
                                    }
                                    "timeupdate" -> {
                                        pm.cur = o.optDouble("currentTime", 0.0).toFloat(); pm.curAt = System.currentTimeMillis()
                                        // PROVIDER-reported position - the
                                        // stall watchdog's pulse (0.74);
                                        // seekTo() writes cur directly and
                                        // must never count as movement.
                                        pm.lastRepPos = pm.cur
                                        if (pm.firstTuAfterLoad) {
                                            pm.firstTuAfterLoad = false
                                            // Slow first start (0.75): over
                                            // 12s to the first real clock
                                            // tick is a thin line - lighten
                                            // the stream before the viewer
                                            // ever feels a stall.
                                            if (pm.bootAt > 0 && System.currentTimeMillis() - pm.bootAt > 12000) {
                                                enterSlow()
                                            }
                                        }
                                        val d = o.optDouble("duration", 0.0).toFloat()
                                        if (d > 0) pm.dur = d
                                        val now = System.currentTimeMillis()
                                        if (now - pm.lastSave > 5000) {
                                            pm.lastSave = now
                                            save(pm.cur, pm.dur)
                                        }
                                    }
                                    "video:stall" -> {
                                        // Frames stopped for 2.5s while the
                                        // element was unpaused (0.74/0.78) -
                                        // the freeze detector in the hook.
                                        pm.stallKick += 1
                                        // L0 prevention (0.120): demote
                                        // optional work BEFORE the spiral
                                        StabilityGuard.notePressure("frame freeze")
                                    }
                                    "video:jank" -> {
                                        // The pipeline is choking (0.78):
                                        // repeated 1s+ frame gaps mean the
                                        // stutter class is starting -
                                        // lighten the stream before it
                                        // escalates into mute + freeze.
                                        enterSlow()
                                        // L0 prevention (0.120): FluidMotion
                                        // yields first - essentials never
                                        // pay for motion work
                                        StabilityGuard.notePressure("frame gaps")
                                    }
                                    "anipm:quality" -> {
                                        val arr = o.optJSONArray("qualities")
                                        val qs = mutableListOf<Int>()
                                        if (arr != null) {
                                            for (i in 0 until arr.length()) {
                                                val it = arr.opt(i)
                                                val height = when (it) {
                                                    is Number -> it.toInt()
                                                    is org.json.JSONObject -> it.optInt("height", -1)
                                                    else -> -1
                                                }
                                                if (height in 240..4320) qs.add(height)
                                            }
                                        }
                                        pm.anipmQs = qs.distinct().sortedDescending()
                                        val curQ = o.optInt("quality", -1)
                                        if (curQ > 0) pm.anipmQ = curQ
                                    }
                                    "anipm:subtitles" -> {
                                        val arr = o.optJSONArray("tracks")
                                        val labels = mutableListOf<String>()
                                        val urls = mutableMapOf<String, String>()
                                        if (arr != null) {
                                            for (i in 0 until arr.length()) {
                                                val it = arr.opt(i)
                                                val label = when (it) {
                                                    is org.json.JSONObject ->
                                                        it.optString("label")
                                                            .ifEmpty { it.optString("name") }
                                                            .ifEmpty { it.optString("language") }
                                                    else -> it?.toString() ?: ""
                                                }
                                                if (it is org.json.JSONObject) {
                                                    // raw tracks can carry the FILE url (the shell
                                                    // strips it before its own state - we keep it)
                                                    val u = it.optString("url")
                                                        .ifEmpty { it.optString("file") }
                                                        .ifEmpty { it.optString("src") }
                                                        .ifEmpty { it.optString("link") }
                                                    if (u.startsWith("http") && label.isNotBlank()) urls[label] = u
                                                }
                                                if (label.isNotBlank()) labels.add(label)
                                            }
                                        }
                                        pm.anipmSubLabels = labels.distinct()
                                        if (urls.isNotEmpty()) pm.anipmSubUrls = urls
                                        // 0.273: the chain-first auto-match
                                        // owns the default caption; this
                                        // handler only RECORDS the real
                                        // tracks. The provider-track
                                        // FALLBACK watcher picks theirs when
                                        // the chain found nothing (or a dub).
                                    }
                                    "anipm:lang" -> {
                                        val l = o.optString("lang").lowercase()
                                        if (l == "dub" || l == "sub") pm.anipmLang = l
                                    }
                                    "anipm:episode" -> {
                                        // The player switched episodes itself
                                        // (phone taps): sync OUR state only -
                                        // reloading would double-switch.
                                        val e = o.optInt("episode", -1)
                                        val s = o.optInt("season", -1)
                                        if (e > 0) {
                                            // Their episode numbers ride the
                                            // ENTRY (0.60): convert back to
                                            // our per-season numbering, then
                                            // the shared adoption (0.65)
                                            // validates the pair before it
                                            // may touch state.
                                            adoptProviderEpisode(s, (e - pm.epBase).coerceAtLeast(1))
                                        }
                                    }
                                    "vb:tracks" -> {
                                        // VidBolt reports its REAL audio
                                        // languages + subtitle labels with
                                        // their exact command values (0.43).
                                        fun parseTracks(arr: org.json.JSONArray?): List<Pair<String, String>> {
                                            val out = mutableListOf<Pair<String, String>>()
                                            if (arr == null) return out
                                            for (i in 0 until arr.length()) {
                                                val t = arr.optJSONObject(i) ?: continue
                                                val v = t.optString("value", "")
                                                val l = t.optString("label", "").ifEmpty { v }
                                                if (v.isNotBlank() && v != "null") out.add(l to v)
                                            }
                                            return out
                                        }
                                        val aSel = o.optString("audioSel", "")
                                        val sSel = o.optString("subSel", "")
                                        pm.vbAudios = parseTracks(o.optJSONArray("audios"))
                                        pm.vbSubs = parseTracks(o.optJSONArray("subs"))
                                        if (aSel.isNotBlank() && aSel != "null") pm.vbAudioSel = aSel
                                        if (sSel.isNotBlank() && sSel != "null") pm.vbSubSel = sSel
                                        // Quality (0.50): their mobile-panel
                                        // rows keep option + value verbatim;
                                        // the per-language map is the
                                        // resolve-data fallback.
                                        val qRows = mutableListOf<Triple<String, String, String>>()
                                        val qArr = o.optJSONArray("quals")
                                        if (qArr != null) {
                                            for (qi in 0 until qArr.length()) {
                                                val qt = qArr.optJSONObject(qi) ?: continue
                                                val qv = qt.optString("value", "")
                                                val ql = qt.optString("label", "").ifEmpty { qv }
                                                val qo = qt.optString("option", "quality").ifEmpty { "quality" }
                                                if (qv.isNotBlank() && qv != "null") qRows.add(Triple(ql, qv, qo))
                                            }
                                        }
                                        pm.vbQualRows = qRows
                                        val qMap = mutableMapOf<String, List<String>>()
                                        val qbl = o.optJSONObject("qualsByLang")
                                        if (qbl != null) {
                                            for (k in qbl.keys()) {
                                                val qa = qbl.optJSONArray(k) ?: continue
                                                val qs = mutableListOf<String>()
                                                for (qi2 in 0 until qa.length()) {
                                                    val q = qa.optString(qi2, "")
                                                    if (q.isNotBlank() && q != "null") qs.add(q)
                                                }
                                                if (qs.isNotEmpty()) qMap[k] = qs
                                            }
                                        }
                                        pm.vbQualsByLang = qMap
                                        // Progressive MP4 rungs (0.75) -
                                        // provider-reported source kinds,
                                        // consumed only by the slow-network
                                        // autopilot (never invented).
                                        val mp4Map = mutableMapOf<String, List<String>>()
                                        val mbl = o.optJSONObject("mp4ByLang")
                                        if (mbl != null) {
                                            for (k in mbl.keys()) {
                                                val ma = mbl.optJSONArray(k) ?: continue
                                                val ms = mutableListOf<String>()
                                                for (mi in 0 until ma.length()) {
                                                    val mq = ma.optString(mi, "")
                                                    if (mq.isNotBlank() && mq != "null") ms.add(mq)
                                                }
                                                if (ms.isNotEmpty()) mp4Map[k] = ms
                                            }
                                        }
                                        pm.vbMp4 = mp4Map
                                        val qSel = o.optString("qualSel", "")
                                        if (qSel.isNotBlank() && qSel != "null") pm.vbQualSel = qSel
                                        // K-drama defaults (0.64): Tagalog
                                        // dub first, Korean when the release
                                        // carries none, and VidBolt's OWN
                                        // English subtitles (never ours).
                                        // Tracks merge in waves (mobile-panel
                                        // + resolve), so the aim re-runs per
                                        // publish - Tagalog surfacing late
                                        // upgrades a Korean pick. A manual
                                        // pick (koManual) stands down.
                                        if (!pm.koManual && pm.contentLang == "ko" && pm.mirror == "vidbolt") {
                                            val au = pm.vbAudios.firstOrNull {
                                                it.first.contains("tagalog", true) ||
                                                    it.first.contains("filipino", true) ||
                                                    it.first.equals("fil", true) ||
                                                    it.first.equals("tl", true) ||
                                                    it.first.equals("tgl", true)
                                            } ?: pm.vbAudios.firstOrNull { it.first.contains("korean", true) }
                                            if (au != null && pm.koAudioCmd != au.second) {
                                                pm.koAudioCmd = au.second
                                                pm.vbAudioSel = au.second
                                                cmd("window.__sb && window.__sb.vbaudio('" + au.second.replace("'", "") + "')")
                                            }
                                            // 0.273: the SUBTITLE pick moved
                                            // to the provider-track fallback
                                            // watcher (chain-first) - this
                                            // block keeps only the Tagalog
                                            // AUDIO default above.
                                        }
                                    }
                                    "anipm:autoplay" -> {
                                        // Real playback kick - NEVER the
                                        // mute-bypass. TV hands it a play.
                                        if (big) cmd("window.__sb && window.__sb.play()")
                                    }
                                    "video:fps" -> {
                                        // Motion clarity (0.52): the hook
                                        // measured the real content rate -
                                        // match the display to it (judder
                                        // out, fast motion stays fluid).
                                        val fps = o.optDouble("fps", 0.0).toFloat()
                                        if (fps in 15f..121f) {
                                            matchContentRate(ctx, fps)
                                            // FluidMotion stats ride the
                                            // SAME measured rate - nothing
                                            // here is ever invented.
                                            FluidMotion.noteContentFps(fps)
                                        }
                                    }
                                    "ready" -> {
                                        // VidBolt TV: its shell waits for a
                                        // play kick (website parity).
                                        if (big && pm.mirror == "vidbolt") cmd("window.__sb && window.__sb.play()")
                                        if (pm.pendingSeek >= 0f) {
                                            val t = pm.pendingSeek
                                            pm.pendingSeek = -1f
                                            seekTo(t)
                                        }
                                    }
                                    "mirror:episode" -> {
                                        // Provider advanced internally (Up
                                        // Next / picker): adopt through the
                                        // shared door (0.65) - never raw
                                        // numbers. 0.66: a REAL switch is
                                        // re-opened through OUR canonical
                                        // route URL - the same deterministic
                                        // /tv/{id}/{s}/{e} our Next Episode
                                        // uses - because the embed's own Up
                                        // Next resolved a DIFFERENT video for
                                        // K-Drama auto-next. An echo of the
                                        // tracked pair adopts nothing and
                                        // never reloads.
                                        if (adoptProviderEpisode(o.optInt("season", -1), o.optInt("episode", -1))) {
                                            load()
                                        }
                                    }
                                    "mirror:nextup" -> {
                                        // Their Up Next fired under OUR
                                        // episode list - WE advance (0.65)
                                        // through advanceEpisode(): season-
                                        // end roll + unaired guard, and their
                                        // raw numbers never steer the load.
                                        // 0.66: the same grace as episodechange
                                        // - a nextup racing our own load or
                                        // advance must never double-step.
                                        // 0.73: goNext() - nothing left opens
                                        // the Thank You screen, never a dead
                                        // end.
                                        // Same one-per-load latch as "ended":
                                        // without it a late nextup from the
                                        // outgoing page (a deferred load can
                                        // outlive the 8s grace) double-steps.
                                        if (!pm.endedHandled && pastSyncGrace()) {
                                            pm.endedHandled = true
                                            goNext()
                                        }
                                    }
                                    else -> {}
                                }
                            } catch (e: Exception) {
                            }
                        }
                    }), "Android")
                    // TV: keep D-pad on OUR bar, never trapped in the embed.
                    // Block descendants too - the WebView's internal views
                    // must not steal focus from the key sink.
                    isFocusable = !big
                    isFocusableInTouchMode = !big
                    if (big) descendantFocusability =
                        android.view.ViewGroup.FOCUS_BLOCK_DESCENDANTS
                    // Phone: a tap MINIMIZES the chrome and a tap brings it
                    // back (toggle); a double-tap seeks -10s left / +10s right
                    // (Netflix mobile pattern). TV has no touch - any key
                    // wakes the chrome there instead. The tap is never eaten.
                    var lastTapMs = 0L
                    var lastTapX = 0f
                    setOnTouchListener { v, ev ->
                        if (ev.action == android.view.MotionEvent.ACTION_UP) {
                            val now = System.currentTimeMillis()
                            val x = ev.x
                            val half = v.width / 2f
                            pm.main.post {
                                if (big) {
                                    pokeChrome()
                                } else {
                                    val isDouble = now - lastTapMs < 300 && Math.abs(x - lastTapX) < 80
                                    if (isDouble) {
                                        lastTapMs = 0
                                        if (x > half) seekRel(10f) else seekRel(-10f)
                                        pokeChrome()
                                    } else {
                                        lastTapMs = now
                                        lastTapX = x
                                        pm.main.postDelayed({
                                            if (lastTapMs != 0L && System.currentTimeMillis() - lastTapMs >= 290) {
                                                lastTapMs = 0
                                                pm.chromeVisible = !pm.chromeVisible
                                                pm.pokeTick += 1
                                            }
                                        }, 300)
                                    }
                                }
                            }
                        }
                        false
                    }
                    // Anime boots only AFTER its season route resolves
                    // (0.60) - the resolver's first pass fires load() with
                    // the right entry ids and episode numbering. 0.68: a TV
                    // show with NO stored language waits too - the mirror
                    // depends on it (K-Drama -> VidBolt) and the resolver
                    // heals it from TMDB before the first load. Movies and
                    // titles with a known language boot immediately. The
                    // boot also starts the sync grace clock (0.65) like
                    // every load. 0.74: FIRST generation only - a rebuilt
                    // WebView (render-process recovery) reopens through the
                    // webGen effect at the LIVE position instead.
                    if (pm.webGen == 0 && title.type != "anime" && !title.isAnime &&
                        (title.type == "movie" || title.lang.isNotEmpty())
                    ) {
                        pm.booted = true
                        pm.lastLoadAtMs = System.currentTimeMillis()
                        loadMirror(this, playerUrl(title, pm.epSeason, pm.epNumber, mal, ani, pm.mirror, resumeAt, pm.anipmLang, pm.cinesrcQ, tagalog = pm.contentLang == "ko"), pm.mirror)
                    }
                    pm.web = this
                }
            },
            onRelease = { old ->
                // A swapped-out WebView is ALWAYS destroyed (0.74): a
                // wedged render process leaks the whole renderer otherwise.
                try {
                    old.stopLoading()
                    old.destroy()
                } catch (e: Exception) {
                }
            },
        )
        }
        }

        // Top bar (design pack TV HUD): the title card carries the show,
        // Sx:Ex "episode name", real cert + CC chips - and the right edge
        // carries the playback state + clock. Quality chips stay OFF unless
        // a provider reports them (house rule: never claim 4K/Atmos).
        // 0.65 JVM-64KB split: Box/Column/Row are INLINE composables, so a
        // trailing content lambda compiles INTO this function's method - the
        // whole player UI blew past the JVM's 64KB method limit (Method too
        // large). Each big layer below lives in a named composable lambda
        // VAL, whose body compiles to its own class. Never inline big UI
        // trees back into this function.
        val topHudLayer: @Composable BoxScope.() -> Unit = {
        if (pm.chromeVisible) {
        Column(
            modifier = Modifier
                .align(Alignment.TopStart)
                .padding(12.dp)
                .background(Color(0xCC0B111E), RoundedCornerShape(12.dp))
                .padding(horizontal = 12.dp, vertical = 8.dp),
        ) {
            Text(
                title.name.uppercase(),
                color = Accent,
                fontWeight = FontWeight.Black,
                fontSize = if (big) 15.sp else 12.sp,
                letterSpacing = 1.5.sp,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            val epTitle = pm.epsList.firstOrNull { it.n == pm.epNumber }?.name ?: ""
            Text(
                when {
                    pm.mirror == "hls" -> "HLS SHELL TEST"
                    title.type == "movie" -> "MOVIE"
                    epTitle.isNotBlank() && epTitle != "Episode " + pm.epNumber ->
                        "S" + pm.epSeason + ":E" + pm.epNumber + "  \u201C" + epTitle + "\u201D"
                    else -> "S" + pm.epSeason + ":E" + pm.epNumber
                },
                color = Color.White,
                fontWeight = FontWeight.Black,
                fontSize = if (big) 18.sp else 15.sp,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            if (pm.cert.isNotBlank() || pm.subs != null) {
                Spacer(modifier = Modifier.height(6.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    if (pm.cert.isNotBlank()) {
                        Box(
                            modifier = Modifier
                                .background(Color(0x66000000), RoundedCornerShape(4.dp))
                                .padding(horizontal = 6.dp, vertical = 2.dp),
                        ) {
                            Text(
                                pm.cert,
                                color = Color.White,
                                fontWeight = FontWeight.Bold,
                                fontSize = 9.sp,
                                letterSpacing = 1.sp,
                            )
                        }
                    }
                    if (pm.subs != null) {
                        Box(
                            modifier = Modifier
                                .background(Color(0x66000000), RoundedCornerShape(4.dp))
                                .padding(horizontal = 6.dp, vertical = 2.dp),
                        ) {
                            Text(
                                "CC",
                                color = Color.White,
                                fontWeight = FontWeight.Bold,
                                fontSize = 9.sp,
                                letterSpacing = 1.sp,
                            )
                        }
                    }
                }
            }
        }
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            modifier = Modifier
                .align(Alignment.TopEnd)
                .padding(12.dp),
        ) {
            if (!pm.playing) {
                Box(
                    modifier = Modifier
                        .background(Color(0xCC0B111E), RoundedCornerShape(50))
                        .padding(horizontal = 10.dp, vertical = 5.dp),
                ) {
                    Text(
                        "PAUSED",
                        color = Amber,
                        fontWeight = FontWeight.Black,
                        fontSize = 10.sp,
                        letterSpacing = 1.5.sp,
                    )
                }
            }
            Box(
                modifier = Modifier
                    .background(Color(0xCC0B111E), RoundedCornerShape(50))
                    .padding(horizontal = 12.dp, vertical = 5.dp),
            ) {
                Text(
                    pm.clock,
                    color = Color.White,
                    fontWeight = FontWeight.Black,
                    fontSize = if (big) 13.sp else 11.sp,
                    letterSpacing = 1.sp,
                )
            }
        }
        }
        }
        topHudLayer(this)

        // Caption overlay (website-style): cue window is cur + sync offset.
        // Captions track the chrome on BOTH phone and TV - they ride up
        // while the bar is showing (TV bar is taller, so higher there) and
        // sink toward the bottom when it minimizes (Netflix feel).
        val captionLayer: @Composable BoxScope.() -> Unit = {
        if (capCue != null && pm.subsOwn && !pm.showEps && !pm.showSubs) {
            val bottomPad by animateDpAsState(
                targetValue = if (pm.chromeVisible) (if (big) 156.dp else 112.dp) else (if (big) 38.dp else 30.dp),
                label = "capBottom",
            )
            val capMod = when (pm.subPos) {
                "top" -> Modifier.align(Alignment.TopCenter).padding(top = 70.dp)
                "center" -> Modifier.align(Alignment.Center)
                else -> Modifier.align(Alignment.BottomCenter).padding(bottom = bottomPad)
            }
            val capColor = when (pm.subStyle.color) {
                1 -> Color(0xFFFFE066)
                2 -> Color(0xFF7FE7F5)
                else -> Color.White
            }
            Text(
                capCue.text,
                color = capColor,
                fontWeight = FontWeight.Bold,
                textAlign = TextAlign.Center,
                fontSize = (if (big) pm.subStyle.size + 4 else pm.subStyle.size).sp,
                modifier = capMod
                    .padding(horizontal = 28.dp)
                    .background(Color(0xFF000000).copy(alpha = pm.subStyle.bg / 100f), RoundedCornerShape(8.dp))
                    .padding(horizontal = 12.dp, vertical = 6.dp),
            )
        }
        }
        captionLayer(this)

        // Center overlay while paused (website style).
        val pausedLayer: @Composable BoxScope.() -> Unit = {
        if (!pm.playing && !pm.showEps) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(22.dp),
                modifier = Modifier.align(Alignment.Center),
            ) {
                CircleBtn("-10s", big) { seekRel(-10f) }
                Box(
                    modifier = Modifier
                        .size(if (big) 92.dp else 76.dp)
                        .focusRingCircle()
                        .glow(CircleShape)
                        .background(Accent, CircleShape)
                        .clickable { if (!pm.playing) togglePlay() },
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(Icons.Filled.PlayArrow, contentDescription = "Play", tint = Ink, modifier = Modifier.size(40.dp))
                }
                CircleBtn("+30s", big) { seekRel(30f) }
            }
        }
        }
        pausedLayer(this)

        // Bottom control bar (website style): skip pill + time row + buttons.
        // Chrome fades when idle; the skip pill stays while in its range.
        val barLayer: @Composable BoxScope.() -> Unit = {
        if (pm.chromeVisible || hit != null) {
        Column(
            modifier = Modifier
                .align(Alignment.BottomCenter)
                .fillMaxWidth()
                .background(Brush.verticalGradient(listOf(Color(0x000B111E), Color(0xE60B111E))))
                .padding(horizontal = 12.dp, vertical = 10.dp),
        ) {
            // Skip pill - visible ONLY inside intro/recap/credits. TV: its own
            // navigation layer, so the remote reaches it like Netflix's Next
            // Episode pill.
            if (hit != null) {
                Row(modifier = Modifier.padding(bottom = 8.dp)) {
                    // Plain names (0.54 request): "Skip Intro" / "Next
                    // Episode" - no countdown suffix on the pill.
                    val label = hit.label
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        modifier = Modifier
                            .focusRequester(pm.skipFR)
                            .focusRing(RoundedCornerShape(50))
                            .background(Accent, RoundedCornerShape(50))
                            .clickable { skipNow(hit) }
                            .padding(horizontal = 18.dp, vertical = 10.dp),
                    ) {
                        Text(
                            label,
                            color = Ink,
                            fontWeight = FontWeight.Black,
                            fontSize = if (big) 16.sp else 13.sp,
                        )
                    }
                }
            }

            if (pm.chromeVisible) {
            // 0.72 stutter: the timeline runs in its OWN recomposition
            // scope - time text + slider redraw on every timeupdate while
            // the buttons and pills stay composed and skip. The old
            // whole-bar recomposition over the video surface was visible
            // stutter on weak TV boxes.
            BarTimeline(
                cur = pm.cur,
                dur = pm.dur,
                scrub = pm.scrub,
                big = big,
                marks = pm.skips,
                sliderFR = pm.sliderFR,
                onScrub = { pm.scrub = it },
                onScrubDone = {
                    // read the LIVE scrub here: the Slider finishes before the
                    // recomposition carrying its newest value lands (the stale
                    // parameter used to seek to n-1 or skip the seek entirely)
                    val s2 = pm.scrub
                    if (s2 >= 0) {
                        seekTo(s2)
                        pm.scrub = -1f
                    }
                },
            )
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Box(
                    modifier = Modifier
                        .size(if (big) 56.dp else 48.dp)
                        .focusRequester(pm.playFR)
                        .focusRingCircle()
                        .glow(CircleShape, elevation = 12.dp)
                        .background(Accent, CircleShape)
                        .clickable { togglePlay() },
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(
                        if (pm.playing) Icons.Filled.Pause else Icons.Filled.PlayArrow,
                        contentDescription = if (pm.playing) "Pause" else "Play",
                        tint = Ink,
                        modifier = Modifier.size(if (pm.playing) 22.dp else 28.dp),
                    )
                }
                BarPill("-10s", big) { seekRel(-10f) }
                BarPill("+30s", big) { seekRel(30f) }
                // Next Episode (design pack bar): series/anime only - and
                // only when the next episode is real AND aired (0.73: the
                // shared nextEpisodeAvailable guard, so a dated future
                // season can never render a dead pill).
                if (title.type != "movie" && nextEpisodeAvailable()) {
                    BarPill("Next Episode", big, icon = Icons.Filled.SkipNext) {
                        goNext()
                    }
                }
                // Mute + rate exist only on mirrors we can actually drive
                // (website: no dead buttons - VidRift/VidZen expose neither
                // a volume nor a rate command). The HLS slot is fully ours,
                // and VidBolt speaks volume + speed through its own
                // message contract (0.41/0.42).
                if (pm.mirror == "cinesrc" || pm.mirror == "anipm" || pm.mirror == "hls" || pm.mirror == "vidbolt") {
                Box(
                    modifier = Modifier
                        .size(if (big) 56.dp else 48.dp)
                        .focusRingCircle()
                        .background(Pill, CircleShape)
                        .clickable {
                            pm.muted = !pm.muted
                            val hp = pm.hlsPlayer
                            if (pm.mirror == "hls" && hp != null) hp.volume = if (pm.muted) 0f else 1f
                            cmd("window.__sb && window.__sb.mute(" + pm.muted + ")")
                        },
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(
                        if (pm.muted) Icons.AutoMirrored.Filled.VolumeOff else Icons.AutoMirrored.Filled.VolumeUp,
                        contentDescription = "Mute",
                        tint = Color.White,
                        modifier = Modifier.size(20.dp),
                    )
                }
                BarPill(
                    RATES[pm.rateIdx].let { if (it == it.toInt().toFloat()) it.toInt().toString() + "x" else it.toString() + "x" },
                    big,
                ) {
                    pm.rateIdx = (pm.rateIdx + 1) % RATES.size
                    val hp = pm.hlsPlayer
                    if (pm.mirror == "hls" && hp != null) hp.playbackParameters = PlaybackParameters(RATES[pm.rateIdx])
                    cmd("window.__sb && window.__sb.rate(" + RATES[pm.rateIdx] + ")")
                }
                }
                // CineSrc quality changer (website QLEVELS cycle):
                // Auto -> 1080p -> 720p -> 480p. Each pick rides the embed
                // URL, so the stream reopens at the current position.
                if (pm.mirror == "cinesrc") {
                    BarPill(if (pm.cinesrcQ.isEmpty()) "Auto" else pm.cinesrcQ + "p", big) {
                        pm.cinesrcQ = CINE_Q[(CINE_Q.indexOf(pm.cinesrcQ).let { if (it < 0) 0 else it } + 1) % CINE_Q.size]
                        val at = pm.cur
                        load(startAt = at)
                    }
                }
                // AniPM quality ladder (only real, player-reported values -
                // never invent 4K: house rule).
                if (pm.anipmQs.isNotEmpty()) {
                    BarPill(pm.anipmQ?.let { it.toString() + "p" } ?: "Q", big) {
                        val i = pm.anipmQ?.let { q -> pm.anipmQs.indexOfFirst { it == q } } ?: -1
                        val next = pm.anipmQs[(i + 1) % pm.anipmQs.size]
                        pm.anipmQ = next
                        cmd("window.__sb && window.__sb.q(" + next + ")")
                    }
                }
                // Sub/Dub pill (anime on AniPM - setLanguage live). DBZ
                // default dub is decided at URL build; this switches.
                if (title.type == "anime" && pm.mirror == "anipm") {
                    BarPill(if (pm.anipmLang == "dub") "Dub" else "Sub", big) {
                        val next = if (pm.anipmLang == "dub") "sub" else "dub"
                        pm.anipmLang = next
                        cmd("window.__sb && window.__sb.lang('" + next + "')")
                    }
                }
                Spacer(modifier = Modifier.weight(1f))
                // Design pack bar: one Audio & Subtitles entry - the merged
                // panel carries the SERVER picker as its first column (the
                // separate server sheet is gone: no redundant buttons).
                BarPill("Audio & Subtitles", big, icon = Icons.Filled.Subtitles) { pm.showSubs = true }
                // Movies have no episodes - the switcher is series/anime only.
                if (title.type != "movie") {
                    BarPill("Episodes", big, icon = Icons.Filled.Menu) { pm.showEps = true }
                }
                // No Home pill: Back already goes home (Netflix-style) - one
                // less target on the bar and one less button to hunt on TV.
            }
            // 10-foot legend (design pack): the remote map as key chips, so
            // TV users always know what OK / L-R / U-D / BACK do here.
            if (big) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    modifier = Modifier.padding(top = 8.dp),
                ) {
                    KeyChip("OK")
                    Text("Play/Pause", color = Dim, fontSize = 11.sp, fontWeight = FontWeight.Bold)
                    Spacer(modifier = Modifier.width(10.dp))
                    KeyChip("\u25C0  \u25B6")
                    Text("Scrub 10s", color = Dim, fontSize = 11.sp, fontWeight = FontWeight.Bold)
                    Spacer(modifier = Modifier.width(10.dp))
                    KeyChip("\u25B2  \u25BC")
                    Text("Navigate", color = Dim, fontSize = 11.sp, fontWeight = FontWeight.Bold)
                    Spacer(modifier = Modifier.width(10.dp))
                    KeyChip("BACK")
                    Text("Exit", color = Dim, fontSize = 11.sp, fontWeight = FontWeight.Bold)
                }
            }
            }
        }
        }
        }
        barLayer(this)

        // Episodes sheet (design pack episode-picker): series line, season
        // stepper + Auto-play Next, range tabs and the real episode cards.
        // Bounded to the screen so the D-pad always lands on something
        // VISIBLE (0.38 fix: the old bottom-anchored Load pill sat below
        // the fold and focus escaped to the player behind the sheet).
        val epsLayer: @Composable BoxScope.() -> Unit = {
        if (pm.showEps) {
            // The sheet browses on its OWN season cursor (0.88): when it walks
            // away from the playing season the separate browse list serves it -
            // the playing season's list (next-episode math) and the save key
            // never move until a card is tapped.
            val onPlayingSeason = pm.sheetSeason == pm.epSeason
            val sheetList = if (onPlayingSeason) pm.epsList else pm.sheetEps
            val sheetBusy = if (onPlayingSeason) pm.epsBusy else pm.sheetBusy
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .background(Color(0x99000000))
                    .focusProperties { exit = { FocusRequester.Cancel } }
                    .pointerInput(Unit) { detectTapGestures { pm.showEps = false } },
                contentAlignment = Alignment.Center,
            ) {
                Column(
                    horizontalAlignment = Alignment.CenterHorizontally,
                    modifier = Modifier
                        .padding(if (big) 24.dp else 12.dp)
                        .widthIn(max = if (big) 1360.dp else 560.dp)
                        .heightIn(max = LocalConfiguration.current.screenHeightDp.dp * (if (big) 0.94f else 0.96f))
                        .background(Card, RoundedCornerShape(20.dp))
                        .padding(if (big) 20.dp else 16.dp)
                        .verticalScroll(rememberScrollState())
                        .focusGroup(),
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Box(
                            modifier = Modifier
                                .size(if (big) 46.dp else 40.dp)
                                .focusRing(RoundedCornerShape(12.dp))
                                .background(Color(0x2600F0B5), RoundedCornerShape(12.dp)),
                            contentAlignment = Alignment.Center,
                        ) {
                            Icon(
                                Icons.Filled.Menu,
                                contentDescription = null,
                                tint = Accent,
                                modifier = Modifier.size(20.dp),
                            )
                        }
                        Spacer(modifier = Modifier.width(12.dp))
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                "Episodes",
                                color = Color.White,
                                fontWeight = FontWeight.Black,
                                fontSize = if (big) 21.sp else 18.sp,
                            )
                            Text(
                                title.name +
                                    (if (title.type != "movie") "  \u2022  Season " + pm.sheetSeason +
                                        (if (sheetList.isNotEmpty()) "  \u2022  " + sheetList.size + " Total Episodes" else "") else ""),
                                color = Dim,
                                fontFamily = BodyFont,
                                fontSize = 11.sp,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                        }
                        BarPill("Close", big) { pm.showEps = false }
                    }
                    Spacer(modifier = Modifier.height(12.dp))
                    if (title.type != "movie") {
                        // Controls row (design pack): the season stepper and
                        // the Auto-play Next toggle side by side.
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            BarPill("S  -", big) { pm.sheetSeason = (pm.sheetSeason - 1).coerceAtLeast(1) }
                            Spacer(modifier = Modifier.width(10.dp))
                            Text(
                                "Season " + pm.sheetSeason,
                                color = Color.White,
                                fontWeight = FontWeight.Black,
                                fontSize = if (big) 17.sp else 15.sp,
                            )
                            Spacer(modifier = Modifier.width(10.dp))
                            BarPill("S  +", big) { pm.sheetSeason += 1 }
                            Spacer(modifier = Modifier.weight(1f))
                            Text(
                                "Auto-play Next",
                                color = Color.White,
                                fontWeight = FontWeight.Bold,
                                fontSize = 13.sp,
                            )
                            Spacer(modifier = Modifier.width(8.dp))
                            BarPill(if (pm.autoSkip) "ON" else "OFF", big) {
                                pm.autoSkip = !pm.autoSkip
                                Store.setAutoSkip(ctx, pm.autoSkip)
                            }
                        }
                        Spacer(modifier = Modifier.height(12.dp))
                        // Quick-select (design pack): range chips ("Episodes
                        // 1-10", "11-20"...) drive a 10-card window - the
                        // sheet stays smooth on 1,400-episode seasons.
                        val total = sheetList.size
                        val rangeSize = 10
                        var rangeStart by remember(pm.sheetSeason) { mutableIntStateOf(-1) }
                        val winStart = when {
                            total <= rangeSize -> 0
                            rangeStart >= 0 -> rangeStart.coerceIn(0, (total - 1).coerceAtLeast(0))
                            else -> {
                                val idx = sheetList.indexOfFirst { it.n == pm.epNumber && onPlayingSeason }.let { if (it < 0) 0 else it }
                                (idx / rangeSize) * rangeSize
                            }
                        }
                        val win = if (total <= rangeSize) sheetList else {
                            sheetList.subList(winStart, minOf(winStart + rangeSize, total))
                        }
                        // Saved progress for THIS title: the one slot the
                        // Store keeps - cards read resume/off it honestly.
                        val savedProg = Store.progressList(ctx).firstOrNull {
                            it.type == title.type && it.id == title.id
                        }
                        if (total > rangeSize) {
                            LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                val rangeStarts = (0 until total step rangeSize).toList()
                                items(rangeStarts.size) { i ->
                                    val s = rangeStarts[i]
                                    val e = minOf(s + rangeSize, total)
                                    val on = s == winStart
                                    Box(
                                        modifier = Modifier
                                            .focusRing(RoundedCornerShape(50), pop = false)
                                            .background(if (on) Accent else Pill, RoundedCornerShape(50))
                                            .clickable { rangeStart = s }
                                            .padding(horizontal = 12.dp, vertical = 8.dp),
                                    ) {
                                        Text(
                                            "Episodes " + pm.epsList[s].n + "-" + pm.epsList[e - 1].n,
                                            color = if (on) Ink else Color.White,
                                            fontWeight = FontWeight.Black,
                                            fontSize = 11.sp,
                                        )
                                    }
                                }
                            }
                            Spacer(modifier = Modifier.height(8.dp))
                        }
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Text(
                                "SELECT AN EPISODE TO RESUME OR JUMP DIRECTLY",
                                color = Color.White,
                                fontWeight = FontWeight.Bold,
                                fontSize = if (big) 12.sp else 11.sp,
                                letterSpacing = 0.5.sp,
                            )
                            Spacer(modifier = Modifier.weight(1f))
                            Text(
                                if (total > 0) "Showing " + (win.firstOrNull()?.n ?: 0) + "-" + (win.lastOrNull()?.n ?: 0) + " of " + total
                                else if (sheetBusy) "Loading..." else "No episode data",
                                color = Dim,
                                fontWeight = FontWeight.Bold,
                                fontSize = 10.sp,
                                letterSpacing = 1.sp,
                            )
                        }
                        Spacer(modifier = Modifier.height(8.dp))
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .heightIn(max = if (big) 360.dp else 300.dp)
                                .verticalScroll(rememberScrollState()),
                        ) {
                            if (sheetBusy && sheetList.isEmpty()) {
                                CircularProgressIndicator(
                                    color = Accent,
                                    modifier = Modifier.padding(16.dp).size(if (big) 36.dp else 26.dp),
                                )
                            }
                            // Entry focus lands on the CURRENT episode's
                            // card (or the first in the window) so the D-pad
                            // starts INSIDE the cards - never on something
                            // below the fold (0.38 focus-escape fix).
                            val cols = if (big) 5 else 2
                            val entryN = if (onPlayingSeason && win.any { it.n == pm.epNumber }) pm.epNumber
                                else win.firstOrNull()?.n ?: -1
                            win.chunked(cols).forEach { rowEps ->
                                Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                                    rowEps.forEach { ep ->
                                        val resumeEp = savedProg?.takeIf {
                                            it.season == pm.sheetSeason && it.episode == ep.n && it.cur > 5f &&
                                                !(it.dur > 0 && it.cur >= it.dur * 0.95f)
                                        }
                                        QuickEpCard(
                                            ep = ep,
                                            big = big,
                                            selected = onPlayingSeason && ep.n == pm.epNumber,
                                            upNext = onPlayingSeason && ep.n == pm.epNumber + 1 && ep.aired,
                                            resume = resumeEp,
                                            modifier = Modifier
                                                .weight(1f)
                                                .then(if (ep.n == entryN) Modifier.focusRequester(pm.epsFirstFR) else Modifier),
                                        ) {
                                            val at = resumeEp?.cur ?: 0f
                                            // card tap is the ONLY commit of
                                            // the browse season into playback
                                            pm.epSeason = pm.sheetSeason
                                            pm.epNumber = ep.n
                                            pm.showEps = false
                                            save(0f, pm.dur)
                                            pm.cur = at
                                            pm.playing = true
                                            load(startAt = at)
                                        }
                                    }
                                    if (rowEps.size < cols) {
                                        repeat(cols - rowEps.size) {
                                            Spacer(modifier = Modifier.weight(1f))
                                        }
                                    }
                                }
                                Spacer(modifier = Modifier.height(10.dp))
                            }
                        }
                        Spacer(modifier = Modifier.height(12.dp))
                    }
                    // TV legend (design pack episode-picker footer): OK on a
                    // card plays it, BACK resumes what is on screen now.
                    if (big) {
                        Spacer(modifier = Modifier.height(12.dp))
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            KeyChip("OK")
                            Text("Play Episode", color = Dim, fontSize = 11.sp, fontWeight = FontWeight.Bold)
                            Spacer(modifier = Modifier.width(10.dp))
                            KeyChip("\u25C0  \u25B6")
                            Text("Navigate Episodes", color = Dim, fontSize = 11.sp, fontWeight = FontWeight.Bold)
                            Spacer(modifier = Modifier.width(10.dp))
                            KeyChip("BACK")
                            Text("Resume Current", color = Dim, fontSize = 11.sp, fontWeight = FontWeight.Bold)
                        }
                    }
                }
            }
        }
        }
        epsLayer(this)

        // Audio & Subtitles panel (design pack TV overlay): SERVERS, AUDIO,
        // SUBTITLES and STYLING & SYNC under one glass header - the server
        // picker lives HERE now (0.36 request), no separate sheet.
        val subsLayer: @Composable BoxScope.() -> Unit = {
        if (pm.showSubs) {
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .background(Color(0x99000000))
                    .focusProperties { exit = { FocusRequester.Cancel } }
                    .pointerInput(Unit) { detectTapGestures { pm.showSubs = false } },
                contentAlignment = Alignment.Center,
            ) {
                Column(
                    modifier = Modifier
                        .padding(if (big) 24.dp else 12.dp)
                        .widthIn(max = if (big) 1320.dp else 560.dp)
                        // Bounded height so the panel scrolls INSIDE the
                        // screen - an unbounded scroll column let the
                        // styling blocks run off the bottom edge (0.37 fix).
                        .heightIn(max = LocalConfiguration.current.screenHeightDp.dp * (if (big) 0.94f else 0.96f))
                        .background(Card, RoundedCornerShape(20.dp))
                        .padding(if (big) 22.dp else 16.dp)
                        .verticalScroll(rememberScrollState()),
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text(
                            "Audio & Subtitles",
                            color = Color.White,
                            fontWeight = FontWeight.Black,
                            fontSize = if (big) 22.sp else 18.sp,
                        )
                        Spacer(modifier = Modifier.weight(1f))
                        // Live status dots (design pack panel header): the
                        // active server + the active caption language.
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Box(modifier = Modifier.size(7.dp).background(Accent, CircleShape))
                            Spacer(modifier = Modifier.width(6.dp))
                            Text(MIRROR_NAMES[pm.mirror] ?: pm.mirror, color = Soft, fontWeight = FontWeight.Bold, fontSize = 11.sp)
                            Text("  /  ", color = Dim, fontSize = 11.sp)
                            Box(modifier = Modifier.size(7.dp).background(Accent, CircleShape))
                            Spacer(modifier = Modifier.width(6.dp))
                            Text(pm.subs?.lang ?: "Subs off", color = Soft, fontWeight = FontWeight.Bold, fontSize = 11.sp)
                        }
                        Spacer(modifier = Modifier.width(12.dp))
                        BarPill("Close", big) { pm.showSubs = false }
                    }
                    Spacer(modifier = Modifier.height(14.dp))

                    Row(
                        horizontalArrangement = Arrangement.spacedBy(16.dp),
                        verticalAlignment = Alignment.Top,
                    ) {
                        // COLUMN 1: SERVERS (website server-list rules -
                        // Doraemon never lists VidBolt, unmapped anime never
                        // lists AniPM). Switching keeps the position.
                        Column(modifier = Modifier.weight(1f)) {
                            PanelColTitle("SERVERS")
                            Spacer(modifier = Modifier.height(6.dp))
                            serverList.forEachIndexed { i, id ->
                                OptRow(
                                    label = MIRROR_NAMES[id] ?: id,
                                    detail = if (id == pm.mirror) "Playing now" else "Keeps your position",
                                    chip = if (id == pm.mirror) "ACTIVE" else "",
                                    active = id == pm.mirror,
                                    big = big,
                                    modifier = if (i == 0) Modifier.focusRequester(pm.serverFirstFR) else Modifier,
                                ) {
                                    if (id != pm.mirror) {
                                        val at = pm.cur
                                        pm.mirror = id
                                        pm.playing = true
                                        load(startAt = at)
                                        com.streambox.nativeapp.party.Party.onLocalSource(id) // the room follows
                                    }
                                    pm.showSubs = false
                                }
                                Spacer(modifier = Modifier.height(6.dp))
                            }
                            // QUALITY (0.50): VidBolt's own reported ladder.
                            // Rows come from its mobile-panel delegation
                            // (option + value echoed verbatim) or its resolve
                            // files per language (sourceQuality by the exact
                            // quality label). Never invented - a stream that
                            // reports only one rung shows only that rung.
                            if (pm.mirror == "vidbolt") {
                                Spacer(modifier = Modifier.height(10.dp))
                                PanelColTitle("QUALITY")
                                Spacer(modifier = Modifier.height(6.dp))
                                val derived = pm.vbQualsByLang[pm.vbAudioSel]
                                    ?: pm.vbQualsByLang.values.flatten().distinct()
                                val qualRows: List<Triple<String, String, String>> =
                                    if (pm.vbQualRows.isNotEmpty()) pm.vbQualRows
                                    else derived
                                        .sortedByDescending { q -> q.takeWhile { it.isDigit() }.toIntOrNull() ?: 0 }
                                        .map { Triple(it, it, "sourceQuality") }
                                if (qualRows.isEmpty()) {
                                    OptRow(
                                        label = "Auto",
                                        detail = "VidBolt quality appears once the stream loads",
                                        chip = "DEFAULT",
                                        active = true,
                                        big = big,
                                    )
                                } else {
                                    qualRows.forEach { (lbl, value, option) ->
                                        val on = pm.vbQualSel == value
                                        OptRow(
                                            label = lbl,
                                            detail = "VidBolt quality - keeps your position",
                                            chip = if (on) "ACTIVE" else "",
                                            active = on,
                                            big = big,
                                        ) {
                                            pm.vbQualSel = value
                                            cmd(
                                                "window.__sb && window.__sb.vbqual('" +
                                                    option.replace("'", "") + "','" +
                                                    value.replace("'", "") + "')"
                                            )
                                        }
                                        Spacer(modifier = Modifier.height(6.dp))
                                    }
                                }
                            }
                            // MOTION (FluidMotion engine, 0.110): ONE
                            // compact row that cycles the six motion modes
                            // on tap. Frame-rate matching is real on the
                            // owned Media3 surface (Surface.setFrameRate);
                            // provider embeds render in a WebView where
                            // frames are NOT accessible - the row says so
                            // honestly instead of inventing a picture.
                            Spacer(modifier = Modifier.height(10.dp))
                            PanelColTitle("MOTION")
                            Spacer(modifier = Modifier.height(6.dp))
                            OptRow(
                                label = "Motion",
                                detail = FluidMotion.describe(),
                                chip = pm.fluidMode.label,
                                active = pm.fluidMode != FluidMotion.Profile.OFF,
                                big = big,
                            ) {
                                pm.fluidMode = FluidMotion.cycleMode(ctx)
                            }
                            // PER-SOURCE STATUS (0.200): the honest
                            // provider-compatibility line from the brief's
                            // vocabulary. Genuine MEMC is NEVER claimed
                            // where frames are inaccessible (QA locked) and
                            // hardware enhancement is only claimed by a
                            // documented-API detection - the survey found
                            // none, so it says so.
                            Spacer(modifier = Modifier.height(6.dp))
                            OptRow(
                                label = "Source status",
                                detail = FluidMotion.sourceStatus(),
                                chip = "",
                                active = pm.mirror == "hls",
                                big = big,
                            )
                            OptRow(
                                label = "Hardware motion enhancement",
                                detail = FluidMotion.hardwareMemcStatus(),
                                chip = "",
                                active = false,
                                big = big,
                            )
                            // EXPERIMENTAL CAPTURE MEMC (0.200): default
                            // OFF. A capture starts ONLY through the
                            // platform's MediaProjection consent dialog;
                            // measured latency auto-disables it above 250ms
                            // (A/V sync protection) and StabilityGuard
                            // rejects it during recovery. The pipeline
                            // measures real motion - it does NOT synthesize
                            // frames yet and never claims to.
                            val capState by CaptureMemc.state.collectAsState()
                            Spacer(modifier = Modifier.height(6.dp))
                            OptRow(
                                label = "Capture MEMC (experimental)",
                                detail = if (capState.running) {
                                    "Capturing with consent - " +
                                        (if (capState.latencyMs >= 0f) capState.latencyMs.toInt().toString() + " ms measured" else "latency Unavailable") +
                                        " - experimental pipeline not yet generating frames"
                                } else {
                                    capState.lastReason
                                },
                                chip = if (capState.wanted) "ON" else "OFF",
                                active = capState.wanted,
                                big = big,
                            ) {
                                if (capState.wanted) {
                                    CaptureMemc.stop("user turned capture off")
                                } else {
                                    // consent FIRST - capture never starts
                                    // without the platform's own dialog
                                    runCatching {
                                        val mgr = ctx.getSystemService(android.content.Context.MEDIA_PROJECTION_SERVICE)
                                            as? android.media.projection.MediaProjectionManager
                                        val intent = mgr?.createScreenCaptureIntent()
                                        if (intent != null) captureLauncher.launch(intent)
                                        else CaptureMemc.noteUnavailable()
                                    }.onFailure {
                                        CaptureMemc.noteUnavailable()
                                    }
                                }
                            }
                            if (capState.wanted || capState.framesIn > 0L) {
                                Spacer(modifier = Modifier.height(6.dp))
                                OptRow(
                                    label = "Capture pipeline",
                                    detail = "frames " + capState.framesIn +
                                        " - latency " + (if (capState.latencyMs >= 0f) capState.latencyMs.toInt().toString() + " ms" else "Unavailable") +
                                        " - motion blocks " + (if (capState.motionBlocks >= 0) capState.motionBlocks.toString() else "Unavailable") +
                                        " - experimental pipeline not yet generating frames",
                                    chip = if (capState.running) "LIVE" else if (capState.autoDisabled) "AUTO OFF" else "WAIT",
                                    active = capState.running,
                                    big = big,
                                )
                            }
                            // STABILITY (StabilityGuard, 0.120): the
                            // repair-first recovery ladder - L1 sync repair
                            // (never reload), L2 audio continuity, L3
                            // controlled kick, L4 budgeted restart through
                            // the existing reopen-at-position path. Each
                            // row gates a REAL subsystem (never decorative)
                            // and the status line is live engine state.
                            Spacer(modifier = Modifier.height(10.dp))
                            PanelColTitle("STABILITY")
                            Spacer(modifier = Modifier.height(6.dp))
                            val guardState by StabilityGuard.state.collectAsState()
                            OptRow(
                                label = "Stability protection",
                                detail = StabilityGuard.describe(),
                                chip = (if (pm.stabOn) "ON" else "OFF") + " L" + guardState.level,
                                active = pm.stabOn,
                                big = big,
                            ) {
                                pm.stabOn = !pm.stabOn
                                StabilityGuard.setProtection(ctx, pm.stabOn)
                            }
                            Spacer(modifier = Modifier.height(6.dp))
                            OptRow(
                                label = "Audio continuity",
                                detail = "Unmute nudges + audio focus and route recovery",
                                chip = if (pm.stabAudio) "ON" else "OFF",
                                active = pm.stabAudio,
                                big = big,
                            ) {
                                pm.stabAudio = !pm.stabAudio
                                StabilityGuard.setAudio(ctx, pm.stabAudio)
                            }
                            Spacer(modifier = Modifier.height(6.dp))
                            OptRow(
                                label = "Subtitle auto-resync",
                                detail = "Caption clock re-anchors at the real position",
                                chip = if (pm.stabSubs) "ON" else "OFF",
                                active = pm.stabSubs,
                                big = big,
                            ) {
                                pm.stabSubs = !pm.stabSubs
                                StabilityGuard.setSubResync(ctx, pm.stabSubs)
                            }
                        }
                        // COLUMN 2: AUDIO (honest only): AniPM drives its
                        // dub|sub route live; every other embed owns its own
                        // audio - we say so instead of shipping dead buttons.
                        Column(modifier = Modifier.weight(1f)) {
                            PanelColTitle("AUDIO TRACKS")
                            Spacer(modifier = Modifier.height(6.dp))
                            if (pm.mirror == "anipm") {
                                listOf("dub" to "English (Dub)", "sub" to "Japanese (Sub)").forEach { (code, name) ->
                                    val on = pm.anipmLang == code
                                    val pinned = (if (title.name.contains("dragon ball", true)) "dub" else "sub") == code
                                    OptRow(
                                        label = name,
                                        detail = if (code == "dub") "English dub track" else "Japanese audio track",
                                        chip = if (on) "ACTIVE" else if (pinned) "DEFAULT" else "",
                                        active = on,
                                        big = big,
                                    ) {
                                        pm.anipmLang = code
                                        cmd("window.__sb && window.__sb.lang('" + code + "')")
                                    }
                                    Spacer(modifier = Modifier.height(6.dp))
                                }
                            } else if (pm.mirror == "vidbolt") {
                                // 0.71 honesty: when a K-Drama has no
                                // Tagalog dub on ANY server right now, say
                                // so - the dub itself is provider-side and
                                // their catalog rotates. Korean is the
                                // house fallback and Filipino subtitles
                                // stay available below.
                                if (pm.contentLang == "ko" && pm.vbAudios.none {
                                        it.first.contains("tagalog", true) ||
                                            it.first.contains("filipino", true) ||
                                            it.first.equals("fil", true) ||
                                            it.first.equals("tl", true) ||
                                            it.first.equals("tgl", true)
                                    }
                                ) {
                                    OptRow(
                                        label = "No Tagalog dub available",
                                        detail = "Korean audio selected - Filipino subtitles are in the Subtitles column",
                                        chip = "FALLBACK",
                                        active = false,
                                        big = big,
                                    )
                                    Spacer(modifier = Modifier.height(6.dp))
                                }
                                // VidBolt's REAL audio tracks (0.41): the
                                // labels its resolved stream reports. Until
                                // the stream lands there is nothing to pick,
                                // so we say so instead of dead buttons.
                                if (pm.vbAudios.isEmpty()) {
                                    OptRow(
                                        label = "Original Audio",
                                        detail = "VidBolt tracks appear once the stream loads",
                                        chip = "DEFAULT",
                                        active = true,
                                        big = big,
                                    )
                                } else {
                                    pm.vbAudios.forEach { (lbl, value) ->
                                        val on = pm.vbAudioSel == value
                                        OptRow(
                                            label = lbl,
                                            detail = "VidBolt audio track",
                                            chip = if (on) "ACTIVE" else "",
                                            active = on,
                                            big = big,
                                        ) {
                                            pm.koManual = true
                                            pm.vbAudioSel = value
                                            cmd("window.__sb && window.__sb.vbaudio('" + value.replace("'", "") + "')")
                                        }
                                        Spacer(modifier = Modifier.height(6.dp))
                                    }
                                }
                            } else {
                                OptRow(
                                    label = "Original Audio",
                                    detail = "The provider player owns audio",
                                    chip = "DEFAULT",
                                    active = true,
                                    big = big,
                                )
                            }
                        }
                        // COLUMN 3: SUBTITLES - the language the chain
                        // searches in, Off/active, then the real results.
                        Column(modifier = Modifier.weight(1.15f)) {
                            PanelColTitle("SUBTITLES")
                            Spacer(modifier = Modifier.height(6.dp))
                            // K-dramas (0.68): no chain chrome at all - the
                            // provider's own English tracks below do the work.
                            if (pm.contentLang != "ko") {
                                LazyRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                    items(SUBLANGS.size) { i ->
                                        val (code, label) = SUBLANGS[i]
                                        val on = code == pm.wyzLang
                                        Box(
                                            modifier = Modifier
                                                .focusRing(RoundedCornerShape(50), pop = false)
                                                .background(if (on) Accent else Pill, RoundedCornerShape(50))
                                                .clickable { pm.wyzLang = code }
                                                .padding(horizontal = 12.dp, vertical = 8.dp),
                                        ) {
                                            Text(
                                                label,
                                                color = if (on) Ink else Color.White,
                                                fontWeight = FontWeight.Black,
                                                fontSize = 12.sp,
                                            )
                                        }
                                    }
                                }
                                Spacer(modifier = Modifier.height(8.dp))
                            }
                            if (pm.subMsg.isNotEmpty()) {
                                Text(pm.subMsg, color = Amber, fontFamily = BodyFont, fontSize = 11.sp)
                                Spacer(modifier = Modifier.height(6.dp))
                            }

                            val loadedSub = pm.subs
                            OptRow(
                                label = "Off",
                                detail = "No captions",
                                chip = if (loadedSub == null) "ACTIVE" else "",
                                active = loadedSub == null,
                                big = big,
                            ) {
                                pm.subs = null
                                pm.subMsg = ""
                                subSync3Invalidate() // 3.0: no subs = no analysis target
                                // Forgetting the pick keeps it gone after reopen.
                                Store.saveSubPick(ctx, title.type, title.id, pm.epSeason, pm.epNumber, null)
                            }
                            Spacer(modifier = Modifier.height(6.dp))
                            if (loadedSub != null) {
                                OptRow(
                                    label = loadedSub.name,
                                    detail = loadedSub.lang + "  -  " + loadedSub.cues.size + " lines",
                                    chip = "ACTIVE",
                                    active = true,
                                    big = big,
                                )
                                Spacer(modifier = Modifier.height(6.dp))
                            }
                            if (pm.contentLang != "ko") {
                                if (pm.wyzBusy) {
                                    CircularProgressIndicator(
                                        color = Accent,
                                        modifier = Modifier.padding(10.dp).size(24.dp),
                                    )
                                } else {
                                    pm.wyzItems.take(10).forEach { item ->
                                        OptRow(
                                            label = item.release,
                                            detail = listOf(
                                                item.display,
                                                item.origin,
                                                if (item.downloads > 0) item.downloads.toString() else "",
                                                if (item.cc) "CC" else "",
                                            ).filter { it.isNotEmpty() }.joinToString("  -  "),
                                            chip = "",
                                            active = false,
                                            big = big,
                                        ) { loadFrom(item) }
                                        Spacer(modifier = Modifier.height(6.dp))
                                    }
                                    if (pm.wyzItems.isEmpty()) {
                                        OptRow(
                                            label = "Try backups (TSDB + BetaSeries)",
                                            detail = "Same title, different releases",
                                            chip = "",
                                            active = false,
                                            big = big,
                                        ) { pm.bsTick += 1 }
                                        Spacer(modifier = Modifier.height(6.dp))
                                    }
                                }
                            }
                            OptRow(
                                label = "Load .srt / .vtt file",
                                detail = "Your own subtitle file",
                                chip = "",
                                active = false,
                                big = big,
                            ) {
                                runCatching { pickSub.launch(arrayOf("*/*")) }
                            }
                            // AniPM's own tracks (player-side) - real labels
                            // only, website setSubtitles parity.
                            if (pm.anipmSubLabels.isNotEmpty()) {
                                Spacer(modifier = Modifier.height(8.dp))
                                PanelColTitle("PLAYER TRACKS")
                                Spacer(modifier = Modifier.height(6.dp))
                                OptRow(
                                    label = "Off",
                                    detail = "Player captions off",
                                    chip = if (pm.anipmSubIdx < 0) "ACTIVE" else "",
                                    active = pm.anipmSubIdx < 0,
                                    big = big,
                                ) {
                                    pm.anipmSubIdx = -1
                                    pm.subsOwn = true // player captions off - ours shows again
                                    pm.subsAutoDone = true // the user chose - no auto-pick may speak
                                    cmd("window.__sb && window.__sb.subs(false)")
                                }
                                Spacer(modifier = Modifier.height(6.dp))
                                pm.anipmSubLabels.forEachIndexed { i, lbl ->
                                    OptRow(
                                        label = lbl,
                                        detail = "Player track",
                                        chip = if (pm.anipmSubIdx == i) "ACTIVE" else "",
                                        active = pm.anipmSubIdx == i,
                                        big = big,
                                    ) {
                                        pm.anipmSubIdx = i
                                        pm.subsAutoDone = true // the user chose - no auto-pick may speak
                                        val pu = pm.anipmSubUrls[lbl]
                                        if (pu != null && pu.startsWith("http")) {
                                            // their exact subtitle file, OUR styled overlay
                                            pm.subsOwn = true
                                            cmd("window.__sb && window.__sb.subs(false)")
                                            loadProviderIntoOurs(lbl, pu)
                                        } else {
                                            pm.subsOwn = false // no file url: their in-frame text
                                            cmd("window.__sb && window.__sb.subs(true, '" + lbl.replace("'", "") + "')")
                                        }
                                    }
                                    Spacer(modifier = Modifier.height(6.dp))
                                }
                            }
                            // VidBolt's own subtitle tracks (0.41/0.43): real
                            // labels + command values from the stream - Off
                            // first, then each provider track.
                            if (pm.mirror == "vidbolt" && pm.vbSubs.isNotEmpty()) {
                                Spacer(modifier = Modifier.height(8.dp))
                                PanelColTitle("VIDBOLT TRACKS")
                                Spacer(modifier = Modifier.height(6.dp))
                                OptRow(
                                    label = "Off",
                                    detail = "Provider captions off",
                                    chip = if (pm.vbSubSel.isEmpty() || pm.vbSubSel == "-1") "ACTIVE" else "",
                                    active = pm.vbSubSel.isEmpty() || pm.vbSubSel == "-1",
                                    big = big,
                                ) {
                                    pm.koManual = true
                                    pm.vbSubSel = "-1"
                                    pm.subsOwn = true // player captions off - ours shows again
                                    pm.subsAutoDone = true // the user chose - no auto-pick may speak
                                    cmd("window.__sb && window.__sb.vbsub(-1)")
                                }
                                Spacer(modifier = Modifier.height(6.dp))
                                pm.vbSubs.forEach { (lbl, value) ->
                                    val on = pm.vbSubSel == value
                                    OptRow(
                                        label = lbl,
                                        detail = "Provider track",
                                        chip = if (on) "ACTIVE" else "",
                                        active = on,
                                        big = big,
                                    ) {
                                        pm.koManual = true
                                        pm.vbSubSel = value
                                        pm.subsOwn = false // their track renders in-frame
                                        pm.subsAutoDone = true // the user chose - no auto-pick may speak
                                        cmd("window.__sb && window.__sb.vbsub('" + value.replace("'", "") + "')")
                                    }
                                    Spacer(modifier = Modifier.height(6.dp))
                                }
                            }
                        }
                        // COLUMN 4: STYLING & SYNC TUNING - the existing
                        // glass island rides as the fourth column.
                        Column(modifier = Modifier.weight(1.25f)) {
                    // STYLING & SYNC TUNING (design pack blocks): every
                    // control is a label row + its own chip row so nothing
                    // wraps mid-control on the 10-foot UI (0.37 fix - the
                    // old one-line steppers squeezed the column to jelly).
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .background(Pill, RoundedCornerShape(16.dp))
                            .padding(14.dp),
                    ) {
                        Text(
                            "STYLING & SYNC TUNING",
                            color = Dim,
                            fontWeight = FontWeight.Bold,
                            fontSize = 10.sp,
                            letterSpacing = 1.5.sp,
                        )
                        Spacer(modifier = Modifier.height(12.dp))
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Text("TEXT SIZE", color = Color.White, fontWeight = FontWeight.Bold, fontSize = 11.sp)
                            Spacer(modifier = Modifier.weight(1f))
                            Text(
                                pm.subStyle.size.toString() + "sp",
                                color = Accent,
                                fontWeight = FontWeight.Black,
                                fontSize = 12.sp,
                            )
                        }
                        Spacer(modifier = Modifier.height(8.dp))
                        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            listOf(14 to "Normal", 18 to "Large", 24 to "Huge").forEach { (v, name) ->
                                StyleChip(name, pm.subStyle.size == v, big) {

                                    pm.subStyle = pm.subStyle.copy(size = v)
                                    Store.saveSubStyle(ctx, pm.subStyle)
                                }
                            }
                            StyleChip("A-", on = false, big = big) {

                                pm.subStyle = pm.subStyle.copy(size = (pm.subStyle.size - 2).coerceIn(12, 26))
                                Store.saveSubStyle(ctx, pm.subStyle)
                            }
                            StyleChip("A+", on = false, big = big) {

                                pm.subStyle = pm.subStyle.copy(size = (pm.subStyle.size + 2).coerceIn(12, 26))
                                Store.saveSubStyle(ctx, pm.subStyle)
                            }
                        }
                        Spacer(modifier = Modifier.height(12.dp))
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Text("TIMING SYNC", color = Color.White, fontWeight = FontWeight.Bold, fontSize = 11.sp)
                            Spacer(modifier = Modifier.weight(1f))
                            Text(
                                pm.subOffset.let { (if (it >= 0) "+" else "") + String.format("%.1f", it) + "s" },
                                color = Accent,
                                fontWeight = FontWeight.Black,
                                fontSize = 12.sp,
                            )
                        }
                        Spacer(modifier = Modifier.height(8.dp))
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                        ) {
                            StyleChip("-0.5s", on = false, big = big) {
                                val o = Math.round((pm.subOffset - 0.5f) * 10) / 10f
                                pm.subOffset = o.coerceIn(-30f, 30f)
                                saveUserTiming()
                            }
                            StyleChip("<", on = false, big = big) {
                                val o = Math.round((pm.subOffset - 0.5f) * 10) / 10f
                                pm.subOffset = o.coerceIn(-30f, 30f)
                                saveUserTiming()
                            }
                            StyleChip(">", on = false, big = big) {
                                val o = Math.round((pm.subOffset + 0.5f) * 10) / 10f
                                pm.subOffset = o.coerceIn(-30f, 30f)
                                saveUserTiming()
                            }
                            StyleChip("+0.5s", on = false, big = big) {
                                val o = Math.round((pm.subOffset + 0.5f) * 10) / 10f
                                pm.subOffset = o.coerceIn(-30f, 30f)
                                saveUserTiming()
                            }
                        }
                        Spacer(modifier = Modifier.height(8.dp))
                        // SYNC NOW (LISTEN) (3.0 -> 4.0): audio-aware sync -
                        // listens to the actual speech and aligns cue timing,
                        // on-device (no upload, works offline). Engine 4.0
                        // uses whichever surface can hear the audio: the
                        // Media3 tap on the direct slot, or the
                        // AudioPlaybackCapture listener on a provider WebView.
                        StyleChip(
                            "Sync Now (Listen)",
                            on = pm.subSync3State == "verified" || pm.subSync3State == "estimated",
                            big = big,
                        ) {
                            val hlsTap = pm.subSync3Tap
                            val pbTap = pm.playbackTap
                            when {
                                hlsTap != null && pm.hlsPlayer != null -> {
                                    pm.subSync3Forced = true
                                    pm.subSync3Win = 0
                                    pm.subSync3State = "capturing"
                                    hlsTap.want.set(true)
                                    pm.subMsg = "Checking dialogue timing..."
                                }
                                pbTap != null -> {
                                    pm.subSync3Forced = true
                                    pm.subSync3Win = 0
                                    pm.subSync3State = "capturing"
                                    pbTap.want.set(true)
                                    pm.subMsg = "Checking dialogue timing..."
                                }
                                else -> {
                                    pm.subSync3State = "unavailable"
                                    pm.subMsg = "Audio unavailable from this provider - enable Audio Sync (listen) or use the manual sync."
                                }
                            }
                        }
                        Spacer(modifier = Modifier.height(8.dp))
                        // AUDIO SYNC (LISTEN) - Engine 4.0. The one lawful way
                        // to hear a provider WebView's audio on Android.
                        // Starts ONLY through the platform MediaProjection
                        // consent dialog; declined = off, said plainly. PCM is
                        // analyzed and released: nothing recorded, nothing
                        // uploaded, playback audio never altered.
                        StyleChip(
                            if (pm.playbackTap != null) "Audio Sync: Listening" else "Audio Sync (listen)",
                            on = pm.playbackTap != null,
                            big = big,
                        ) {
                            val existing = pm.playbackTap
                            if (existing != null) {
                                existing.stop()
                                pm.playbackTap = null
                                pm.subMsg = "Audio capture stopped."
                            } else if (!com.streambox.nativeapp.playback.PlaybackAudioTap.supported) {
                                pm.subSync3State = "unavailable"
                                pm.subMsg = "Audio capture needs Android 10+ - the manual sync tools stay in charge."
                            } else {
                                runCatching {
                                    val mgr = ctx.getSystemService(android.content.Context.MEDIA_PROJECTION_SERVICE)
                                        as? android.media.projection.MediaProjectionManager
                                    val intent = mgr?.createScreenCaptureIntent()
                                    if (intent != null) audioCaptureLauncher.launch(intent)
                                    else pm.subMsg = "Audio capture unavailable on this device."
                                }.onFailure {
                                    pm.subMsg = "Audio capture unavailable on this device."
                                }
                            }
                        }
                        Spacer(modifier = Modifier.height(8.dp))
                        // SYNC THIS LINE (0.230): tap when the words on screen
                        // match what is being said - one tap cures a constant
                        // lead/lag ("one step faster" class). Remembered per
                        // title like every other timing setting.
                        StyleChip("Sync This Line", on = false, big = big) {
                            val f = pm.subs
                            if (f != null) {
                                val t = pm.capClock.now(
                                    truth = if (pm.scrub >= 0f) pm.scrub else pm.cur,
                                    rate = RATES[pm.rateIdx],
                                    paused = !pm.playing,
                                    seeking = pm.scrub >= 0f || pm.pendingSeek >= 0f ||
                                        System.currentTimeMillis() - pm.lastSeekCmdAt < 1500L,
                                    nowMs = System.currentTimeMillis(),
                                    provMsgAt = pm.lastProvMsgAt,
                                )
                                // 3.0: scale-aware (display = cue*scale - offN)
                                val shown = cueAt(f.cues, (t + pm.subOffset) / pm.subScale)
                                if (shown != null) {
                                    pm.subOffset = (shown.s * pm.subScale - t).coerceIn(-30f, 30f)
                                    saveUserTiming()
                                    pm.subMsg = "Timing corrected."
                                }
                            }
                        }
                        // 3.0: RESET - zero the correction and let the
                        // engine re-earn timing from audio again (the §13
                        // parity gap the native report listed, closed).
                        StyleChip("Reset", on = false, big = big) {
                            pm.subScale = 1f
                            pm.subOffset = 0f
                            saveUserTiming()
                            pm.subUser = false // the engine may re-earn now
                            pm.subSync3Win = 0
                            pm.subSync3State = "idle"
                            pm.subMsg = "Timing reset."
                        }
                        Spacer(modifier = Modifier.height(12.dp))
                        // ---- Engine 4.0: SUBTITLE DIAGNOSTICS (Section 14).
                        // Real values only. Never a made-up percentage, never a
                        // fake progress bar, and speech-TIMING evidence is
                        // never shown as dialogue verification (Section 15).
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Text("SUBTITLE DIAGNOSTICS", color = Color.White, fontWeight = FontWeight.Bold, fontSize = 11.sp)
                            Spacer(modifier = Modifier.weight(1f))
                            StyleChip("Copy Diagnostics", on = false, big = big) {
                                copyDiagnostics()
                            }
                        }
                        Spacer(modifier = Modifier.height(6.dp))
                        val audioReachable = pm.playbackTap != null ||
                            (pm.subSync3Tap != null && pm.hlsPlayer != null)
                        val capturedSec = pm.playbackTap?.capturedSec()
                            ?: pm.subSync3Tap?.capturedSec() ?: 0f
                        val diagRows = listOf(
                            "Provider" to pm.mirror,
                            "Player" to if (pm.hlsPlayer != null) "native Media3 (audio reachable)" else "WebView embed",
                            "Media time" to String.format(java.util.Locale.US, "%.1fs", pm.cur),
                            "Audio access" to if (audioReachable) "REACHABLE" else "UNREACHABLE (cross-origin embed)",
                            "Audio capture" to when {
                                pm.subSync3Tap != null && pm.hlsPlayer != null -> "Media3 passthrough tap"
                                pm.playbackTap != null -> "AudioPlaybackCapture (consented)"
                                else -> "not started"
                            },
                            "Captured" to String.format(java.util.Locale.US, "%.1fs", capturedSec),
                            "Signal level" to (pm.playbackTap?.lastPeak
                                ?.let { String.format(java.util.Locale.US, "%.5f", it) } ?: "unknown"),
                            "Silence seen" to String.format(java.util.Locale.US, "%.1fs", pm.playbackTap?.silenceSec ?: 0f),
                            "Subtitle file" to (pm.subs?.name ?: "none"),
                            "Cues" to (pm.subs?.cues?.size ?: 0).toString(),
                            "Sync mode" to if (pm.subUser) "manual override active" else pm.subSyncMode,
                            "Engine state" to pm.subSync3State,
                            "Evidence" to SubAlign4.evidenceLabel(pm.subEvidence),
                            "Applied" to String.format(java.util.Locale.US, "offset %+.3fs / scale %.5f", pm.subOffset, pm.subScale),
                            "Anchors" to pm.subSync3Results.size.toString(),
                            "Last success" to pm.sub4LastSuccess.ifEmpty { "never this session" },
                            "Last rejection" to pm.sub4LastReject.ifEmpty { "none" },
                            "Engine" to ("4.0" + if (pm.sub4Note.isNotEmpty()) " / " + pm.sub4Note else ""),
                        )
                        diagRows.forEach { (k, v) ->
                            Text("$k: $v", color = Color(0xFF9BA8BA), fontSize = 10.sp)
                        }
                        Spacer(modifier = Modifier.height(6.dp))
                        // honest banner: what this platform can and cannot do
                        Text(
                            if (audioReachable) {
                                "Audio is reachable here. Automatic dialogue alignment can run."
                            } else {
                                "This provider's audio cannot be reached without Audio Sync (listen) " +
                                    "and Android 10+. Automatic audio sync is UNSUPPORTED here - manual " +
                                    "anchors and saved corrections still work."
                            },
                            color = if (audioReachable) Color(0xFF6EE7B7) else Color(0xFFFBBF24),
                            fontSize = 10.sp,
                        )
                        // ---- Smart Video Enhancement 1.0 (picture).
                        // Applied to the WebView's rendered output, so it
                        // reaches cross-origin provider embeds - unlike the
                        // existing Crisp CSS pass, which cannot. Never
                        // touches device brightness, and never our own UI.
                        Spacer(modifier = Modifier.height(12.dp))
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Text("PICTURE ENHANCEMENT", color = Color.White, fontWeight = FontWeight.Bold, fontSize = 11.sp)
                            Spacer(modifier = Modifier.weight(1f))
                            Text(
                                if (pm.picOn) pm.picPreset.label else "Original",
                                color = Accent,
                                fontWeight = FontWeight.Black,
                                fontSize = 12.sp,
                            )
                        }
                        Spacer(modifier = Modifier.height(8.dp))
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                        ) {
                            com.streambox.nativeapp.playback.PictureEnhance.Preset.entries
                                .filter { it != com.streambox.nativeapp.playback.PictureEnhance.Preset.CUSTOM }
                                .forEach { pr ->
                                    StyleChip(pr.label, on = pm.picOn && pm.picPreset == pr, big = big) {
                                        picSetPreset(pr)
                                    }
                                }
                        }
                        Spacer(modifier = Modifier.height(8.dp))
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                        ) {
                            StyleChip(
                                if (pm.picOn && pm.picPreset == com.streambox.nativeapp.playback.PictureEnhance.Preset.NIGHTVISION)
                                    "Night Vision: On" else "Night Vision",
                                on = pm.picOn && pm.picPreset == com.streambox.nativeapp.playback.PictureEnhance.Preset.NIGHTVISION,
                                big = big,
                            ) { picQuickNight() }
                            StyleChip("Original", on = !pm.picOn, big = big) {
                                picSetPreset(com.streambox.nativeapp.playback.PictureEnhance.Preset.ORIGINAL)
                            }
                        }
                        Spacer(modifier = Modifier.height(8.dp))
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Text("Strength", color = Color.White, fontWeight = FontWeight.Bold, fontSize = 11.sp)
                            Spacer(modifier = Modifier.weight(1f))
                            Text(
                                (pm.picStrength * 100).toInt().toString() + "%",
                                color = Accent, fontWeight = FontWeight.Black, fontSize = 12.sp,
                            )
                        }
                        Spacer(modifier = Modifier.height(4.dp))
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                        ) {
                            StyleChip("-", on = false, big = big) {
                                pm.picStrength = (pm.picStrength - 0.1f).coerceIn(0f, 1f)
                                Store.setPictureStrength(ctx, pm.picStrength)
                                picApply()
                            }
                            StyleChip("+", on = false, big = big) {
                                pm.picStrength = (pm.picStrength + 0.1f).coerceIn(0f, 1f)
                                Store.setPictureStrength(ctx, pm.picStrength)
                                picApply()
                            }
                        }
                        Spacer(modifier = Modifier.height(6.dp))
                        // Honest capability note: never claim a control works
                        // when this Android version cannot express it.
                        Text(
                            pm.picCompat.ifEmpty {
                                com.streambox.nativeapp.playback.PictureEnhance.compatNote(android.os.Build.VERSION.SDK_INT)
                            },
                            color = Dim,
                            fontSize = 10.sp,
                        )
                        Text(
                            "Picture only - captions, menus and the TV bar are never affected, and device brightness is never changed.",
                            color = Dim,
                            fontSize = 10.sp,
                        )
                        Spacer(modifier = Modifier.height(12.dp))
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Text("POSITION", color = Color.White, fontWeight = FontWeight.Bold, fontSize = 11.sp)
                        }
                        Spacer(modifier = Modifier.height(8.dp))
                        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            listOf("top" to "Top", "center" to "Center", "bottom" to "Bottom").forEach { (v, name) ->
                                StyleChip(name, pm.subPos == v, big) {
                                    pm.subPos = v
                                    // 3.0: a POSITION change must not wipe the
                                    // earned sync identity - re-save with it
                                    Store.saveSubsPref(
                                        ctx, title.type, title.id, pm.subPos, pm.subOffset,
                                        pm.subPref.scale, pm.subPref.fp, pm.subPref.fileId,
                                        pm.subPref.method, pm.subPref.engine,
                                    )
                                }
                            }
                        }
                        Spacer(modifier = Modifier.height(12.dp))
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Text("TEXT COLOR", color = Color.White, fontWeight = FontWeight.Bold, fontSize = 11.sp)
                        }
                        Spacer(modifier = Modifier.height(8.dp))
                        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            listOf(0 to "White", 1 to "Yellow", 2 to "Cyan").forEach { (idx, name) ->
                                StyleChip(name, pm.subStyle.color == idx, big) {

                                    pm.subStyle = pm.subStyle.copy(color = idx)
                                    Store.saveSubStyle(ctx, pm.subStyle)
                                }
                            }
                        }
                        Spacer(modifier = Modifier.height(12.dp))
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Text("BACKGROUND PLATE", color = Color.White, fontWeight = FontWeight.Bold, fontSize = 11.sp)
                        }
                        Spacer(modifier = Modifier.height(8.dp))
                        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            listOf(0 to "None", 60 to "Semi (50%)", 100 to "Solid (100%)").forEach { (v, name) ->
                                StyleChip(name, pm.subStyle.bg == v, big) {

                                    pm.subStyle = pm.subStyle.copy(bg = v)
                                    Store.saveSubStyle(ctx, pm.subStyle)
                                }
                            }
                        }
                    }
                        }
                    }
                    // Live preview - the caption exactly as it rides the
                    // player (design pack's preview line).
                    Spacer(modifier = Modifier.height(12.dp))
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Box(modifier = Modifier.size(7.dp).background(Accent, CircleShape))
                        Spacer(modifier = Modifier.width(8.dp))
                        Text(
                            "LIVE SUBTITLE PREVIEW",
                            color = Dim,
                            fontWeight = FontWeight.Bold,
                            fontSize = 10.sp,
                            letterSpacing = 1.5.sp,
                        )
                    }
                    Spacer(modifier = Modifier.height(6.dp))
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .background(Color(0xFF000000).copy(alpha = pm.subStyle.bg / 100f), RoundedCornerShape(10.dp))
                            .padding(horizontal = 14.dp, vertical = 12.dp),
                        contentAlignment = Alignment.Center,
                    ) {
                        Text(
                            "Sample: StreamBox captions ride in this exact style.",
                            color = when (pm.subStyle.color) {
                                1 -> Color(0xFFFFE066)
                                2 -> Color(0xFF7FE7F5)
                                else -> Color.White
                            },
                            fontWeight = FontWeight.Bold,
                            textAlign = TextAlign.Center,
                            fontSize = pm.subStyle.size.sp,
                        )
                    }
                    // TV 10-foot legend (design pack panel footer).
                    if (big) {
                        Spacer(modifier = Modifier.height(12.dp))
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            KeyChip("OK")
                            Text("Select", color = Dim, fontSize = 11.sp, fontWeight = FontWeight.Bold)
                            Spacer(modifier = Modifier.width(10.dp))
                            KeyChip("BACK")
                            Text("Return to Video", color = Dim, fontSize = 11.sp, fontWeight = FontWeight.Bold)
                            Spacer(modifier = Modifier.width(10.dp))
                            KeyChip("\u25C0  \u25B6")
                            Text("Switch Column", color = Dim, fontSize = 11.sp, fontWeight = FontWeight.Bold)
                            Spacer(modifier = Modifier.width(10.dp))
                            KeyChip("\u25B2  \u25BC")
                            Text("Navigate Options", color = Dim, fontSize = 11.sp, fontWeight = FontWeight.Bold)
                            Spacer(modifier = Modifier.weight(1f))
                            Text(
                                "ANDROID TV 10-FOOT HUD",
                                color = Color(0xFF3B4A63),
                                fontWeight = FontWeight.Bold,
                                fontSize = 10.sp,
                                letterSpacing = 1.5.sp,
                            )
                        }
                    }
                }
            }
        }
        }
        subsLayer(this)

        // Slow-network note (0.75): transient, honest, auto-hides.
        if (pm.netNote.isNotEmpty()) {
            NetNotePill(pm.netNote, big, Modifier.align(Alignment.TopCenter))
        }

        // Thank You screen (0.73): the last panel on the box so it owns
        // the whole surface when the season has nothing left to play.
        if (pm.showThanks) {
            ThanksOverlay(
                title = title,
                big = big,
                similar = pm.thanksSimilar,
                onReplay = { replayThanks() },
                onOpen = onOpen,
                onHome = onHome,
            )
        }
    }
}

/** Player timeline (0.72 perf): its own recomposition scope so the
    timeupdate heartbeat only redraws the time text + slider - the rest of
    the bar stays composed and skips. Weak TV boxes stuttered on the old
    whole-bar recomposition over the live video surface.
    0.73: the skip marks HIGHLIGHT the track - recap/intro/outro/preview
    ranges paint as colored segments on the slider (plus a one-line legend)
    so the intro/outro/recap timestamps are visible BEFORE they arrive. */
@Composable
private fun BarTimeline(
    cur: Float,
    dur: Float,
    scrub: Float,
    big: Boolean,
    marks: IntroDb.Skips,
    sliderFR: FocusRequester,
    onScrub: (Float) -> Unit,
    onScrubDone: () -> Unit,
) {
    val legend = remember(marks) {
        fun part(name: String, r: IntroDb.TRange): String {
            if (r.end == null) return name + " " + fmt(r.start) + "+"
            return name + " " + fmt(r.start) + "-" + fmt(r.end!!)
        }
        val bits = ArrayList<String>()
        for (r in marks.recap) bits.add(part("Recap", r))
        for (r in marks.intro) bits.add(part("Intro", r))
        for (r in marks.credits) bits.add(if (r.end != null) part("Outro", r) else part("Next", r))
        for (r in marks.preview) bits.add(part("Preview", r))
        bits.joinToString("  ·  ")
    }
    Column {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(
                fmt(if (scrub >= 0) scrub else cur),
                color = Accent,
                fontWeight = FontWeight.Bold,
                fontSize = if (big) 16.sp else 13.sp,
            )
            Text(
                "  /  " + fmt(dur),
                color = Dim,
                fontWeight = FontWeight.Bold,
                fontSize = if (big) 15.sp else 12.sp,
            )
            Box(
                modifier = Modifier
                    .weight(1f)
                    .padding(horizontal = 10.dp),
            ) {
                Slider(
                    value = if (scrub >= 0) scrub else cur,
                    onValueChange = { onScrub(it) },
                    onValueChangeFinished = { onScrubDone() },
                    valueRange = 0f..(if (dur > 0) dur else 1f),
                    modifier = Modifier
                        .fillMaxWidth()
                        .focusRequester(sliderFR),
                    colors = SliderDefaults.colors(
                        thumbColor = Accent,
                        activeTrackColor = Accent,
                        inactiveTrackColor = Color(0xFF243247),
                    ),
                )
                // Skip-mark highlights ON the track (the "little highlight"
                // request): one rounded segment per known range, translucent
                // so the thumb and progress stay readable.
                if (dur > 0f) {
                    Canvas(Modifier.matchParentSize()) {
                        fun seg(r: IntroDb.TRange, color: Color) {
                            val s = (r.start / dur).coerceIn(0f, 1f)
                            val e = ((r.end ?: dur) / dur).coerceIn(0f, 1f)
                            if (e - s < 0.004f) return
                            drawRoundRect(
                                color = color.copy(alpha = 0.8f),
                                topLeft = Offset(s * size.width, size.height / 2f - 3.dp.toPx()),
                                size = Size((e - s) * size.width, 6.dp.toPx()),
                                cornerRadius = CornerRadius(3.dp.toPx()),
                            )
                        }
                        for (r in marks.recap) seg(r, Soft)
                        for (r in marks.intro) seg(r, Accent)
                        for (r in marks.credits) seg(r, Cyan)
                        for (r in marks.preview) seg(r, Dim)
                    }
                }
            }
            Text(
                "-" + fmt(if (dur > 0) (dur - (if (scrub >= 0) scrub else cur)).coerceAtLeast(0f) else 0f),
                color = Accent,
                fontWeight = FontWeight.Bold,
                fontSize = if (big) 15.sp else 12.sp,
            )
            // (the total duration already lives in the time row's left side -
            // the old second "(total)" copy here was pure noise)
        }
        if (legend.isNotEmpty()) {
            Text(
                legend,
                color = Dim,
                fontWeight = FontWeight.Bold,
                fontSize = if (big) 11.sp else 10.sp,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.padding(top = 2.dp),
            )
        }
    }
}

/** Transient slow-network note (0.75): one honest line over the player,
    auto-hides after a few seconds. Extracted composable (player-layers
    rule - big UI trees never inline into PlayerScreen). */
@Composable
private fun NetNotePill(text: String, big: Boolean, modifier: Modifier = Modifier) {
    Box(modifier = modifier.padding(top = 12.dp), contentAlignment = Alignment.TopCenter) {
        Text(
            text,
            color = Soft,
            fontWeight = FontWeight.Bold,
            fontSize = if (big) 13.sp else 11.sp,
            maxLines = 1,
            modifier = Modifier
                .background(Pill, RoundedCornerShape(50))
                .padding(horizontal = 14.dp, vertical = 8.dp),
        )
    }
}

/** End-of-season screen (0.73): "Thank you for watching" + More Like This.
    Extracted composable - the player-layers rule (big UI trees never
    inline into PlayerScreen; JVM 64KB method limit). TV: the D-pad lands
    on the first button and every target carries its focus ring. */
@Composable
private fun ThanksOverlay(
    title: Title,
    big: Boolean,
    similar: List<Title>,
    onReplay: () -> Unit,
    onOpen: (Title) -> Unit,
    onHome: () -> Unit,
) {
    val firstFR = remember { FocusRequester() }
    LaunchedEffect(Unit) { runCatching { firstFR.requestFocus() } }
    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(Color(0xF20B111E))
            .verticalScroll(rememberScrollState()),
        contentAlignment = Alignment.TopCenter,
    ) {
        Column(
            horizontalAlignment = Alignment.CenterHorizontally,
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 24.dp, vertical = 40.dp),
        ) {
            Text(
                "Thank you for watching",
                color = Accent,
                fontWeight = FontWeight.Black,
                fontSize = if (big) 36.sp else 27.sp,
                textAlign = TextAlign.Center,
            )
            Text(
                title.name,
                color = Color.White,
                fontWeight = FontWeight.Bold,
                fontSize = if (big) 20.sp else 16.sp,
                textAlign = TextAlign.Center,
                modifier = Modifier.padding(top = 8.dp),
            )
            Text(
                "You are all caught up - nothing left to play right now.",
                color = Dim,
                fontWeight = FontWeight.Bold,
                fontSize = if (big) 14.sp else 12.sp,
                textAlign = TextAlign.Center,
                modifier = Modifier.padding(top = 4.dp),
            )
            Row(
                horizontalArrangement = Arrangement.spacedBy(12.dp),
                modifier = Modifier.padding(top = 22.dp),
            ) {
                BarPill("Replay", big, modifier = Modifier.focusRequester(firstFR)) { onReplay() }
                BarPill("Back to Browse", big) { onHome() }
            }
            if (similar.isNotEmpty()) {
                Text(
                    "MORE LIKE THIS",
                    color = Dim,
                    fontWeight = FontWeight.Black,
                    fontSize = 11.sp,
                    letterSpacing = 1.5.sp,
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(top = 28.dp, bottom = 10.dp),
                )
                LazyRow(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    items(similar) { s -> PosterCard(s, onOpen) }
                }
            }
        }
    }
}

/** Compact chip for the Styling & Sync blocks (design pack): one line,
    never wraps, ring hugs the pill. */
@Composable
private fun StyleChip(label: String, on: Boolean, big: Boolean, onClick: () -> Unit) {
    Box(
        modifier = Modifier
            .focusRing(RoundedCornerShape(50), pop = false)
            .background(if (on) Accent else Card, RoundedCornerShape(50))
            .clickable(onClick = onClick)
            .padding(horizontal = if (big) 12.dp else 9.dp, vertical = 8.dp),
    ) {
        Text(
            label,
            color = if (on) Ink else Color.White,
            fontWeight = FontWeight.Bold,
            fontSize = 11.sp,
            maxLines = 1,
        )
    }
}

/** Column title for the Audio & Subtitles panel (design pack columns). */
@Composable
private fun PanelColTitle(label: String) {
    Text(
        label,
        color = Dim,
        fontWeight = FontWeight.Bold,
        fontSize = 10.sp,
        letterSpacing = 1.5.sp,
    )
}

/** Radio-style option row for the Audio & Subtitles panel (design pack):
    check circle + label + detail + a right chip (ACTIVE / DEFAULT). A null
    onClick renders a display-only row - never a dead button. */
@Composable
private fun OptRow(
    label: String,
    detail: String,
    chip: String,
    active: Boolean,
    big: Boolean,
    modifier: Modifier = Modifier,
    onClick: (() -> Unit)? = null,
) {
    Row(
        verticalAlignment = Alignment.CenterVertically,
        modifier = modifier
            .fillMaxWidth()
            .then(if (onClick != null) Modifier.focusRing(RoundedCornerShape(12.dp), pop = false) else Modifier)
            .background(if (active) Color(0x1A00F0B5) else Pill, RoundedCornerShape(12.dp))
            .then(if (onClick != null) Modifier.clickable(onClick = onClick) else Modifier)
            .padding(horizontal = 10.dp, vertical = 8.dp),
    ) {
        Box(
            modifier = Modifier
                .size(20.dp)
                .background(if (active) Accent else Color(0x33FFFFFF), CircleShape),
            contentAlignment = Alignment.Center,
        ) {
            if (active) {
                Icon(
                    Icons.Filled.Check,
                    contentDescription = null,
                    tint = Ink,
                    modifier = Modifier.size(13.dp),
                )
            }
        }
        Spacer(modifier = Modifier.width(10.dp))
        Column(modifier = Modifier.weight(1f)) {
            Text(
                label,
                color = Color.White,
                fontWeight = FontWeight.Bold,
                fontSize = if (big) 13.sp else 12.sp,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            if (detail.isNotBlank()) {
                Text(
                    detail,
                    color = Dim,
                    fontSize = 10.sp,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
        }
        if (chip.isNotBlank()) {
            Spacer(modifier = Modifier.width(8.dp))
            Box(
                modifier = Modifier
                    .background(if (active) Color(0x3300F0B5) else Color(0x1AFFFFFF), RoundedCornerShape(4.dp))
                    .padding(horizontal = 6.dp, vertical = 2.dp),
            ) {
                Text(
                    chip,
                    color = if (active) Accent else Dim,
                    fontWeight = FontWeight.Black,
                    fontSize = 10.sp,
                    letterSpacing = 1.sp,
                )
            }
        }
    }
}

@Composable
private fun CircleBtn(label: String, big: Boolean, onClick: () -> Unit) {
    Box(
        modifier = Modifier
            .size(if (big) 68.dp else 58.dp)
            .focusRingCircle()
            .background(Color(0x990B111E), CircleShape)
            .clickable(onClick = onClick),
        contentAlignment = Alignment.Center,
    ) {
        Text(label, color = Color.White, fontWeight = FontWeight.Black, fontSize = if (big) 16.sp else 13.sp)
    }
}

@Composable
private fun BarPill(
    label: String,
    big: Boolean,
    icon: ImageVector? = null,
    modifier: Modifier = Modifier,
    onClick: () -> Unit,
) {
    Row(
        verticalAlignment = Alignment.CenterVertically,
        modifier = modifier
            .height(if (big) 52.dp else 44.dp)
            .focusRing(RoundedCornerShape(50))
            .background(Pill, RoundedCornerShape(50))
            .clickable(onClick = onClick)
            .padding(horizontal = if (big) 16.dp else 13.dp),
    ) {
        if (icon != null) {
            Icon(icon, contentDescription = null, tint = Color.White, modifier = Modifier.size(18.dp))
            Spacer(modifier = Modifier.width(6.dp))
        }
        Text(label, color = Color.White, fontWeight = FontWeight.Bold, fontSize = if (big) 15.sp else 12.sp)
    }
}

/** Tiny key cap for the TV remote legends (design pack 10-foot HUD). */
@Composable
fun KeyChip(label: String) {
    Box(
        modifier = Modifier
            .background(Glass, RoundedCornerShape(6.dp))
            .padding(horizontal = 8.dp, vertical = 3.dp),
    ) {
        Text(
            label,
            color = Color.White,
            fontWeight = FontWeight.Bold,
            fontSize = 10.sp,
            letterSpacing = 0.5.sp,
        )
    }
}

/** Episode card for the Episodes sheet (design pack): real still + NOW
    PLAYING / RESUME / UNWATCHED / COMING SOON state, runtime, synopsis and
    TMDB rating - nothing invented, unaired stays a schedule row. */
@Composable
private fun QuickEpCard(
    ep: Ep,
    big: Boolean,
    selected: Boolean,
    upNext: Boolean,
    resume: Progress?,
    modifier: Modifier = Modifier,
    onClick: () -> Unit,
) {
    // "NEW" is reserved for the episode of THIS WEEK - the only thing that
    // may ever carry the marker (0.38 rule).
    val weekAgo = remember {
        java.text.SimpleDateFormat("yyyy-MM-dd", java.util.Locale.US)
            .format(java.util.Date(System.currentTimeMillis() - 7L * 24 * 3600 * 1000))
    }
    val isNew = ep.aired && ep.air.isNotBlank() && ep.air >= weekAgo
    Column(
        modifier = modifier
            .focusRing(RoundedCornerShape(14.dp))
            .background(if (selected) Color(0x1A00F0B5) else Pill, RoundedCornerShape(14.dp))
            // Unaired episodes are schedule rows, not play targets.
            .then(if (ep.aired) Modifier.clickable(onClick = onClick) else Modifier)
            .padding(10.dp),
    ) {
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .aspectRatio(16f / 9f)
                .clip(RoundedCornerShape(10.dp))
                .background(Card),
        ) {
            if (ep.still != null) {
                AsyncImage(
                    model = ImageRequest.Builder(LocalContext.current).data(ep.still).crossfade(100).build(),
                    contentDescription = ep.name,
                    contentScale = ContentScale.Crop,
                    modifier = Modifier.fillMaxSize(),
                )
            } else {
                Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                    Text("E" + ep.n, color = Dim, fontWeight = FontWeight.Black, fontSize = if (big) 20.sp else 16.sp)
                }
            }
            // Status chip (design pack card caps).
            Box(
                modifier = Modifier
                    .align(Alignment.TopStart)
                    .padding(6.dp)
                    .background(Color(0xE60B111E), RoundedCornerShape(50))
                    .padding(horizontal = 7.dp, vertical = 2.dp),
            ) {
                Text(
                    when {
                        !ep.aired -> "COMING SOON"
                        selected -> "NOW PLAYING"
                        resume != null -> "RESUME"
                        upNext -> "UP NEXT"
                        isNew -> "NEW"
                        else -> "UNWATCHED"
                    },
                    color = when {
                        !ep.aired -> Amber
                        selected || resume != null -> Accent
                        upNext -> Cyan
                        isNew -> Accent
                        else -> Soft
                    },
                    fontWeight = FontWeight.Black,
                    fontSize = 10.sp,
                    letterSpacing = 1.sp,
                )
            }
            if (ep.runtime > 0) {
                Box(
                    modifier = Modifier
                        .align(Alignment.TopEnd)
                        .padding(6.dp)
                        .background(Color(0xE60B111E), RoundedCornerShape(50))
                        .padding(horizontal = 7.dp, vertical = 2.dp),
                ) {
                    Text(
                        ep.runtime.toString() + "m",
                        color = Soft,
                        fontWeight = FontWeight.Bold,
                        fontSize = 9.sp,
                    )
                }
            }
            if (resume != null && resume.dur > 0) {
                Box(
                    modifier = Modifier
                        .align(Alignment.BottomStart)
                        .fillMaxWidth(fraction = (resume.cur / resume.dur).coerceIn(0.05f, 1f))
                        .height(3.dp)
                        .background(Accent),
                )
            }
        }
        Spacer(modifier = Modifier.height(6.dp))
        Text(
            "EPISODE " + ep.n.toString().padStart(2, '0'),
            color = Dim,
            fontWeight = FontWeight.Bold,
            fontSize = 8.sp,
            letterSpacing = 1.5.sp,
        )
        Spacer(modifier = Modifier.height(2.dp))
        Text(
            if (ep.name.isNotBlank() && ep.name != "Episode " + ep.n) ep.name else "Episode " + ep.n,
            color = Color.White,
            fontWeight = FontWeight.Bold,
            fontSize = if (big) 13.sp else 11.sp,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
        if (ep.overview.isNotBlank()) {
            Spacer(modifier = Modifier.height(3.dp))
            Text(
                ep.overview,
                color = Dim,
                fontFamily = BodyFont,
                fontSize = 10.sp,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )
        }
        Spacer(modifier = Modifier.height(4.dp))
        Row(verticalAlignment = Alignment.CenterVertically) {
            if (ep.vote > 0) {
                Icon(Icons.Filled.Star, contentDescription = null, tint = Accent, modifier = Modifier.size(11.dp))
                Spacer(modifier = Modifier.width(3.dp))
                Text(
                    String.format("%.1f", ep.vote),
                    color = Soft,
                    fontWeight = FontWeight.Bold,
                    fontSize = 10.sp,
                )
            }
            if (resume != null && resume.dur > 0) {
                Spacer(modifier = Modifier.width(8.dp))
                Text(
                    fmt((resume.dur - resume.cur).coerceAtLeast(0f)) + " left",
                    color = Accent,
                    fontWeight = FontWeight.Bold,
                    fontSize = 10.sp,
                )
            }
        }
    }
}
