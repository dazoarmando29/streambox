package com.streambox.nativeapp.api

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/** 0.273 subtitle compatibility (real-hardware report: "{\an7}Kuro (black)"
    rendered literally, provider subs "kinda fast"): every server's files run
    through ONE clean pipeline - ASS/SSA override blocks never render, ASS
    escapes become real breaks, .ass files parse with correct centisecond
    timing, and SRT/VTT behavior is regression-pinned. */
class SubsTest {

    // ---- cleanText: the universal cue hygiene --------------------------

    @Test
    fun `ass override blocks never render - the an7 report class`() {
        assertEquals("Kuro (black)", Subs.cleanText("{\\an7}Kuro (black)"))
        assertEquals("Hi", Subs.cleanText("{\\i1}Hi{\\i0}"))
        assertEquals("kara", Subs.cleanText("{\\k20}ka{\\k10}ra"))
        assertEquals("top", Subs.cleanText("{\\an8\\pos(120,40)}top"))
        assertEquals("", Subs.cleanText("{\\an7}"))
    }

    @Test
    fun `ass escapes become real breaks and spaces`() {
        assertEquals("Line one\nLine two", Subs.cleanText("Line one\\NLine two"))
        assertEquals("Line one\nLine two", Subs.cleanText("Line one\\nLine two"))
        assertEquals("a b", Subs.cleanText("a\\hb"))
    }

    @Test
    fun `html-ish tags disappear like before`() {
        assertEquals("Italic", Subs.cleanText("<i>Italic</i>"))
        assertEquals("Red", Subs.cleanText("<font color=\"#ff0000\">Red</font>"))
        assertEquals("white text", Subs.cleanText("<c.white>white text</c>"))
        assertEquals("Hello World", Subs.cleanText("<v Name>Hello World"))
    }

    @Test
    fun `cleanText is idempotent`() {
        val messy = "{\\an7}Kuro (black)\\N<i>second</i> line"
        assertEquals(Subs.cleanText(messy), Subs.cleanText(Subs.cleanText(messy)))
    }

    // ---- parse: SRT with ASS leftovers (the leak in the photo) ---------

    @Test
    fun `srt carrying ass leftovers parses clean`() {
        val srt = "1\n00:00:01,000 --> 00:00:03,000\n{\\an7}Kuro (black)\n\n" +
            "2\n00:00:04,000 --> 00:00:06,000\n<i>Second</i> line\n"
        val cues = Subs.parse(srt)
        assertEquals(2, cues.size)
        assertEquals("Kuro (black)", cues[0].text)
        assertEquals("Second line", cues[1].text)
    }

    @Test
    fun `srt timing stays exactly right`() {
        val cues = Subs.parse("1\n00:01:23,456 --> 00:01:25,000\nhello\n")
        assertEquals(1, cues.size)
        assertEquals(83.456f, cues[0].s, 0.001f)
        assertEquals(85.0f, cues[0].e, 0.001f)
    }

    // ---- parse: real ASS/SSA files (centiseconds!) ---------------------

    @Test
    fun `ass dialogue parses with correct centisecond timing`() {
        val ass = "[Script Info]\nTitle: test\n\n[Events]\n" +
            "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n" +
            "Dialogue: 0,0:00:01.50,0:00:03.25,Default,,0,0,0,,{\\an7}Hello\\NWorld\n" +
            "Dialogue: 0,0:01:00.05,0:01:02.00,Default,,0,0,0,,Second cue, with comma\n"
        val cues = Subs.parse(ass)
        assertEquals(2, cues.size)
        // .50 is FIFTY CENTIseconds = 0.50s - never 0.050s (the "kinda fast" class)
        assertEquals(1.50f, cues[0].s, 0.001f)
        assertEquals(3.25f, cues[0].e, 0.001f)
        assertEquals("Hello\nWorld", cues[0].text)
        assertEquals(60.05f, cues[1].s, 0.001f)
        assertEquals("Second cue, with comma", cues[1].text)
    }

    @Test
    fun `ass format line may reorder columns`() {
        val ass = "[Events]\n" +
            "Format: Start, End, Text\n" +
            "Dialogue: 0:00:02.00,0:00:04.00,Reordered{\\i1} text\n"
        val cues = Subs.parse(ass)
        assertEquals(1, cues.size)
        assertEquals(2.0f, cues[0].s, 0.001f)
        assertEquals("Reordered text", cues[0].text)
    }

    @Test
    fun `ass comments and headers never pollute cues`() {
        val ass = "[Events]\n" +
            "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n" +
            "Comment: 0,0:00:00.00,0:00:01.00,Default,,0,0,0,,not a cue\n" +
            "Dialogue: 0,0:00:01.00,0:00:02.00,Default,,0,0,0,,real cue\n"
        val cues = Subs.parse(ass)
        assertEquals(1, cues.size)
        assertEquals("real cue", cues[0].text)
    }

    @Test
    fun `vtt keeps working and strips tags and blocks alike`() {
        val vtt = "WEBVTT\n\n00:00:01.000 --> 00:00:03.000\n{\\an8}<b>Top</b> line\n"
        val cues = Subs.parse(vtt)
        assertEquals(1, cues.size)
        assertEquals("Top line", cues[0].text)
    }

    // ---- the shipped helpers agree with clean text ---------------------

    @Test
    fun `usable and quality read the same clean cues`() {
        val cues = Subs.parse(
            "1\n00:00:01,000 --> 00:00:03,000\n{\\an7}a\n\n" +
                "2\n00:00:04,000 --> 00:00:06,000\n{\\i1}b\n\n" +
                "3\n00:00:07,000 --> 00:00:09,000\nc\n",
        )
        assertTrue("clean cues must stay usable", usable(cues))
        assertEquals(1f, quality(cues, 12f), 0.001f)
    }
}
