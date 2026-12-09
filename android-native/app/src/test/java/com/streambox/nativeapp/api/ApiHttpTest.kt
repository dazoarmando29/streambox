package com.streambox.nativeapp.api

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.util.zip.GZIPOutputStream

/** Deterministic tests for the HTTP/cache helpers (§16/§17/§18) - pure JVM,
    no sockets. */
class ApiHttpTest {

    @Test
    fun `evict cache - bounded with oldest dropped`() {
        val map = LinkedHashMap<String, Api.CachedResp>()
        for (i in 1..10) map["k$i"] = Api.CachedResp(i.toLong(), JSONObject())
        Api.evictCache(map, 4)
        assertEquals(4, map.size)
        assertTrue("oldest entries must be dropped", !map.containsKey("k1") && !map.containsKey("k2"))
        assertTrue("newest entries must survive", map.containsKey("k7") && map.containsKey("k10"))
    }

    @Test
    fun `evict cache - under the cap does nothing`() {
        val map = LinkedHashMap<String, Api.CachedResp>()
        map["a"] = Api.CachedResp(1, JSONObject())
        Api.evictCache(map, 4)
        assertEquals(1, map.size)
    }

    @Test
    fun `gunzip - transparent gzip decode`() {
        val body = "hello streaming world"
        val bos = ByteArrayOutputStream()
        GZIPOutputStream(bos).use { it.write(body.toByteArray()) }
        val decoded = Api.maybeGunzip("gzip", ByteArrayInputStream(bos.toByteArray()))!!
            .bufferedReader().use { it.readText() }
        assertEquals("gzip bodies must decode transparently", body, decoded)
    }

    @Test
    fun `gunzip - identity passthrough and null safety`() {
        val plain = "plain body"
        val out = Api.maybeGunzip(null, ByteArrayInputStream(plain.toByteArray()))!!
            .bufferedReader().use { it.readText() }
        assertEquals(plain, out)
        assertEquals("identity for other encodings", plain,
            Api.maybeGunzip("identity", ByteArrayInputStream(plain.toByteArray()))!!.bufferedReader().use { it.readText() })
        assertTrue("null streams stay null", Api.maybeGunzip("gzip", null) == null)
    }
}
