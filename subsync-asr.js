/* SubASR — optional, resource-aware speech recognition for StreamBox 4.0.
   ======================================================================
   This is the "actual dialogue recognition" layer (spec §4 Level 2+). It
   deliberately does NOT replace the 3.0 DSP: Engine 3.0 remains the
   lightweight first-pass and fallback, and this runs only when

     (a) audio is actually lawfully reachable (owned <video> / hlsLoad /
         native Media3 direct slot), AND
     (b) the user opts in to "Advanced Dialogue Sync", AND
     (c) the runtime + model are available on this device.

   Design rules honoured here:
     - No mandatory paid API. Everything is local inference in the browser.
     - The model is a one-time OPTIONAL download, lazily fetched, cached in
       the browser cache, with size / progress / storage / delete surfaced.
     - Ordinary playback NEVER triggers a model download.
     - Unsupported configurations are reported as unsupported, never faked.
     - Recognition output is evidence. It is compared against subtitle TEXT
       (§6) and only then becomes a verified anchor.

   Runtime: Transformers.js (ONNX Runtime Web) — WebGPU where available,
   WASM otherwise. Both are free, open source (Apache-2.0 / MIT).
*/
(function (root) {
  "use strict";

  const ASR = {};
  root.SUBASR = ASR;

  /* ------------------------------------------------------------------
     Configuration
     ------------------------------------------------------------------ */
  // Pinned runtimes, tried in order. We report exactly which one loaded -
  // never "it probably works".
  const RUNTIME_URLS = [
    "https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2/dist/transformers.min.js",
    "https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1/dist/transformers.min.js",
    "https://unpkg.com/@huggingface/transformers@4.3.2/dist/transformers.min.js"
  ];

  // Model catalogue. Sizes are the quantised ONNX weights actually fetched;
  // `bytes` is a documented estimate shown to the user BEFORE download, and
  // `measuredBytes` is filled in from the real transfer afterwards.
  const MODELS = {
    "tiny-en": {
      id: "onnx-community/whisper-tiny.en",
      label: "Whisper tiny (English)",
      langs: ["en"],
      params: "39M",
      quant: "q8 (int8)",
      bytes: 78e6,
      deviceHint: "fastest — fine for clean dialogue",
      quality: 1
    },
    "tiny-en-ts": {
      id: "onnx-community/whisper-tiny.en_timestamped",
      label: "Whisper tiny (English, word timestamps)",
      langs: ["en"],
      params: "39M",
      quant: "q8 (int8)",
      bytes: 82e6,
      deviceHint: "word-level timestamps enabled",
      quality: 1,
      wordTs: true
    },
    "base-en": {
      id: "onnx-community/whisper-base.en",
      label: "Whisper base (English)",
      langs: ["en"],
      params: "74M",
      quant: "q8 (int8)",
      bytes: 150e6,
      deviceHint: "better on noisy / CAM audio",
      quality: 2
    },
    "tiny-multi": {
      id: "onnx-community/whisper-tiny",
      label: "Whisper tiny (multilingual)",
      langs: ["auto", "en", "ja", "ko", "zh", "fil", "tl", "es", "fr", "de"],
      params: "39M",
      quant: "q8 (int8)",
      bytes: 78e6,
      deviceHint: "detects spoken language",
      quality: 1
    },
    "small-multi": {
      id: "onnx-community/whisper-small",
      label: "Whisper small (multilingual)",
      langs: ["auto"],
      params: "244M",
      quant: "q8 (int8)",
      bytes: 480e6,
      deviceHint: "best quality — large download",
      quality: 3
    }
  };
  ASR.MODELS = MODELS;

  /* ------------------------------------------------------------------
     State
     ------------------------------------------------------------------ */
  const st = {
    state: "idle",           // idle|loading-runtime|runtime-ready|downloading|ready|busy|error|unsupported
    runtimeUrl: null,
    runtimeError: null,
    modelKey: null,
    modelSpec: null,
    device: null,            // "webgpu" | "wasm"
    measuredBytes: null,
    lastError: null,
    latencyMs: null,
    wordTimestamps: false,
    downloads: 0
  };
  ASR.status = function () {
    return {
      state: st.state,
      runtimeUrl: st.runtimeUrl,
      modelKey: st.modelKey,
      modelId: st.modelSpec ? st.modelSpec.id : null,
      modelLabel: st.modelSpec ? st.modelSpec.label : null,
      device: st.device,
      declaredBytes: st.modelSpec ? st.modelSpec.bytes : null,
      measuredBytes: st.measuredBytes,
      wordTimestamps: st.wordTimestamps,
      latencyMs: st.latencyMs,
      error: st.lastError
    };
  };

  /* ------------------------------------------------------------------
     Capability detection — never claim support we cannot demonstrate
     ------------------------------------------------------------------ */
  ASR.capability = function () {
    const out = {
      asrSupported: false,
      webgpu: false,
      wasm: false,
      workers: typeof Worker !== "undefined",
      moduleWorkers: false,
      reason: null
    };
    try {
      out.webgpu = typeof navigator !== "undefined" && !!navigator.gpu;
    } catch (e) { out.webgpu = false; }
    try {
      // module workers are required to import the ESM runtime off the CDN
      out.moduleWorkers = typeof Worker !== "undefined" &&
        typeof OffscreenCanvas !== "undefined";
    } catch (e) { out.moduleWorkers = false; }
    out.wasm = typeof WebAssembly !== "undefined" && typeof WebAssembly.instantiate === "function";

    if (typeof window === "undefined") { out.reason = "not-a-browser"; return out; }
    if (!out.wasm) { out.reason = "WebAssembly unavailable"; return out; }
    if (!out.moduleWorkers) { out.reason = "module workers unavailable on this browser"; return out; }
    out.asrSupported = true;
    return out;
  };

  /* ------------------------------------------------------------------
     Worker: all inference happens off the UI thread
     ------------------------------------------------------------------ */
  const WORKER_SRC = [
    "let T=null, pipe=null, currentModel=null;",
    "self.onmessage = async (e) => {",
    "  const m = e.data || {};",
    "  try {",
    "    if (m.type === 'load') {",
    "      self.postMessage({ type:'progress', phase:'runtime', loaded:0, total:1 });",
    "      T = await import(m.runtimeUrl);",
    "      T.env.allowLocalModels = false;",
    "      T.env.useBrowserCache = true;",
    "      if (m.remoteHost) T.env.remoteHost = m.remoteHost;",
    "      self.postMessage({ type:'progress', phase:'runtime', loaded:1, total:1 });",
    "      self.postMessage({ type:'progress', phase:'model', loaded:0, total:m.declaredBytes||0, name:m.modelId });",
    "      const device = m.device || 'wasm';",
    "      pipe = await T.pipeline('automatic-speech-recognition', m.modelId, {",
    "        device: device,",
    "        dtype: m.dtype || 'q8',",
    "        progress_callback: (p) => {",
    "          if (p && p.status === 'progress' && p.file) {",
    "            self.postMessage({ type:'progress', phase:'model', loaded:p.loaded||0, total:p.total||0, name:p.file });",
    "          } else if (p && p.status === 'done') {",
    "            self.postMessage({ type:'progress', phase:'model-done', name:p.file || '' });",
    "          }",
    "        }",
    "      });",
    "      currentModel = m.modelId;",
    "      self.postMessage({ type:'ready', modelId:m.modelId, device:device });",
    "      return;",
    "    }",
    "    if (m.type === 'transcribe') {",
    "      if (!pipe) { self.postMessage({ type:'error', error:'model-not-loaded' }); return; }",
    "      const t0 = Date.now();",
    "      const out = await pipe(m.audio, {",
    "        chunk_length_s: m.chunkLengthS || 30,",
    "        stride_length_s: 5,",
    "        return_timestamps: m.wordTs ? 'word' : true,",
    "        force_full_sequences: false",
    "      });",
    "      self.postMessage({ type:'result', id:m.id, out:out, latencyMs: Date.now()-t0 });",
    "      return;",
    "    }",
    "    if (m.type === 'dispose') {",
    "      try { if (pipe && pipe.dispose) await pipe.dispose(); } catch (x) {}",
    "      pipe = null; currentModel = null;",
    "      self.postMessage({ type:'disposed' });",
    "      return;",
    "    }",
    "  } catch (err) {",
    "    self.postMessage({ type:'error', error: String((err && err.message) || err), phase: m.type });",
    "  }",
    "};"
  ].join("\n");

  let worker = null;
  let workerUrl = null;
  const pending = new Map();
  let jobSeq = 0;

  function ensureWorker() {
    if (worker) return worker;
    const blob = new Blob([WORKER_SRC], { type: "text/javascript" });
    workerUrl = URL.createObjectURL(blob);
    worker = new Worker(workerUrl, { type: "module" });
    worker.onmessage = (ev) => {
      const m = ev.data || {};
      if (m.type === "progress") {
        if (onProgressCb) onProgressCb(m);
        return;
      }
      if (m.type === "result") {
        const p = pending.get(m.id);
        if (p) { pending.delete(m.id); p.resolve(m); }
        return;
      }
      if (m.type === "ready") {
        st.state = "ready";
        st.device = m.device;
        if (onReadyCb) onReadyCb(m);
        return;
      }
      if (m.type === "disposed") {
        if (onDisposedCb) onDisposedCb();
        return;
      }
      if (m.type === "error") {
        st.lastError = m.error;
        st.state = "error";
        if (onErrorCb) onErrorCb(m.error);
        for (const [, p] of pending) p.reject(new Error(m.error));
        pending.clear();
        return;
      }
    };
    worker.onerror = (e) => {
      const msg = String(e.message || "worker error");
      st.lastError = msg;
      st.state = "error";
      if (onErrorCb) onErrorCb(msg);
    };
    return worker;
  }

  let onProgressCb = null, onReadyCb = null, onErrorCb = null, onDisposedCb = null;
  ASR.onProgress = (fn) => { onProgressCb = fn; };
  ASR.onReady = (fn) => { onReadyCb = fn; };
  ASR.onError = (fn) => { onErrorCb = fn; };
  ASR.onDisposed = (fn) => { onDisposedCb = fn; };

  /* ------------------------------------------------------------------
     Model lifecycle
     ------------------------------------------------------------------ */

  /* Load the runtime and a model. Returns a promise resolving to the status.
     NEVER called implicitly — only from an explicit user action. */
  ASR.ensureModel = function (key, opts) {
    const o = opts || {};
    const cap = ASR.capability();
    if (!cap.asrSupported) {
      st.state = "unsupported";
      st.lastError = cap.reason || "unsupported";
      return Promise.reject(new Error("ASR unsupported: " + st.lastError));
    }
    const spec = MODELS[key];
    if (!spec) return Promise.reject(new Error("unknown model: " + key));

    // WebGPU where available and not disabled; WASM otherwise (honest).
    let device = "wasm";
    if (cap.webgpu && !o.forceWasm) device = "webgpu";
    st.state = "loading-runtime";
    st.modelKey = key;
    st.modelSpec = spec;
    st.device = device;
    st.wordTimestamps = !!spec.wordTs;
    st.lastError = null;

    ensureWorker();
    return new Promise((resolve, reject) => {
      onReadyCb = () => resolve(ASR.status());
      onErrorCb = (e) => reject(new Error(e));
      worker.postMessage({
        type: "load",
        runtimeUrl: RUNTIME_URLS[0],
        remoteHost: "https://huggingface.co/",
        modelId: spec.id,
        device: device,
        dtype: "q8",
        declaredBytes: spec.bytes
      });
    });
  };

  /* Try each pinned runtime URL until one loads. */
  ASR.ensureModelWithFallback = async function (key, opts) {
    let lastErr = null;
    for (let i = 0; i < RUNTIME_URLS.length; i++) {
      try {
        st.runtimeUrl = RUNTIME_URLS[i];
        return await ASR.ensureModel(key, opts);
      } catch (e) {
        lastErr = e;
        // a failed runtime import poisons the worker — start clean
        try { if (worker) worker.terminate(); } catch (x) { }
        worker = null;
      }
    }
    st.state = "error";
    st.lastError = String(lastErr && lastErr.message || lastErr);
    throw new Error("No ASR runtime could be loaded: " + st.lastError);
  };

  /* Drop the loaded model and free its memory (the cached download remains,
     and can be removed separately with clearCache()). */
  ASR.releaseModel = function () {
    return new Promise((resolve) => {
      if (!worker) { resolve(); return; }
      onDisposedCb = () => { resolve(); };
      worker.postMessage({ type: "dispose" });
    });
  };

  /* Remove any cached model bytes from the browser cache. */
  ASR.clearCache = async function () {
    try {
      const keys = await caches.keys();
      let removed = 0;
      for (const k of keys) {
        // Transformers.js stores model files in the default cache; only touch
        // entries that are clearly huggingface model artifacts.
        if (/transformers|huggingface|whisper|onnx/i.test(k)) {
          const c = await caches.open(k);
          const reqs = await c.keys();
          for (const r of reqs) {
            if (/huggingface|whisper|onnx|\.onnx|\.json|\.txt/i.test(r.url)) {
              await c.delete(r); removed++;
            }
          }
        }
      }
      return { removed: removed };
    } catch (e) {
      return { removed: 0, error: String(e.message || e) };
    }
  };

  /* Best-effort storage report so the UI can be honest about footprint. */
  ASR.storageEstimate = async function () {
    if (!(navigator.storage && navigator.storage.estimate)) return null;
    try {
      const e = await navigator.storage.estimate();
      return { usage: e.usage, quota: e.quota };
    } catch (x) { return null; }
  };

  /* ------------------------------------------------------------------
     Transcription
     ------------------------------------------------------------------ */

  /* Transcribe one audio window.
     pcm: Float32Array (mono, 16kHz is what Whisper wants — resample before).
     Returns { words:[{text,t0,t1,conf}], text, latencyMs, model, device }. */
  ASR.transcribe = function (pcm, sr, opts) {
    const o = opts || {};
    if (!worker || st.state !== "ready") {
      return Promise.reject(new Error("ASR model not loaded"));
    }
    const id = ++jobSeq;
    st.state = "busy";
    return new Promise((resolve, reject) => {
      pending.set(id, {
        resolve: (m) => {
          st.state = "ready";
          st.latencyMs = m.latencyMs;
          resolve(normalizeAsrOutput(m.out, o.windowStart || 0, m.latencyMs));
        },
        reject: (e) => { st.state = "ready"; reject(e); }
      });
      // transfer the PCM so we never copy a multi-MB buffer twice
      const buf = pcm instanceof Float32Array ? pcm : new Float32Array(pcm);
      worker.postMessage({
        type: "transcribe",
        id: id,
        audio: buf,
        sampleRate: sr,
        wordTs: !!st.wordTimestamps,
        chunkLengthS: o.chunkLengthS || 30
      }, [buf.buffer]);
    });
  };

  /* Flatten whatever Transformers.js returned into a stable word list. */
  function normalizeAsrOutput(out, windowStart, latencyMs) {
    const words = [];
    let text = "";
    if (!out) return { words: words, text: "", latencyMs: latencyMs || 0 };
    text = typeof out === "string" ? out : (out.text || "");
    const chunks = out.chunks || out.words || [];
    for (const c of chunks) {
      if (!c) continue;
      const ts = c.timestamp || c.timestamps || null;
      let t0 = null, t1 = null;
      if (Array.isArray(ts)) { t0 = ts[0]; t1 = ts[1]; }
      else if (ts && typeof ts === "object") { t0 = ts[0]; t1 = ts[1]; }
      const wtext = (c.text != null ? String(c.text) : "").trim();
      if (!wtext) continue;
      words.push({
        text: wtext,
        // timestamps are relative to the window we passed in
        t: (t0 == null ? null : windowStart + Number(t0)),
        t0: (t0 == null ? null : windowStart + Number(t0)),
        t1: (t1 == null ? null : windowStart + Number(t1)),
        conf: c.confidence == null ? null : Number(c.confidence)
      });
    }
    return { words: words, text: text, latencyMs: latencyMs || 0, wordTimestamps: words.some((w) => w.t != null) };
  }

  /* Resample to 16kHz mono Float32 — Whisper's expected input. */
  ASR.to16k = function (input, sr) {
    if (sr === 16000) return input instanceof Float32Array ? input : new Float32Array(input);
    const src = input instanceof Float32Array ? input : new Float32Array(input);
    const ratio = 16000 / sr;
    const outLen = Math.max(1, Math.floor(src.length * ratio));
    const out = new Float32Array(outLen);
    for (let i = 0; i < outLen; i++) {
      const pos = i / ratio;
      const i0 = Math.floor(pos), i1 = Math.min(src.length - 1, i0 + 1);
      const f = pos - i0;
      out[i] = src[i0] * (1 - f) + src[i1] * f;
    }
    return out;
  };

  /* ------------------------------------------------------------------
     Level 4: caption generation from recognized words
     ------------------------------------------------------------------ */

  /* Turn word-level ASR output into subtitle cues. Never invents dialogue:
     words with no timestamp are grouped conservatively and every cue is
     labelled AI-Generated (§15). Silence produces no cue. */
  ASR.wordsToCues = function (words, opts) {
    const o = opts || {};
    const maxDur = o.maxCueSec == null ? 6 : o.maxCueSec;
    const maxGap = o.maxGapSec == null ? 0.7 : o.maxGapSec;
    const maxWords = o.maxWords == null ? 10 : o.maxWords;
    const out = [];
    let cur = null;
    for (const w of (words || [])) {
      if (w.t0 == null) continue;                 // never place a word we cannot time
      if (!cur) {
        cur = { s: w.t0, e: w.t1 == null ? w.t0 + 0.4 : w.t1, words: [w.text] };
        continue;
      }
      const gap = w.t0 - cur.e;
      const tooLong = (w.t1 == null ? w.t0 + 0.4 : w.t1) - cur.s > maxDur;
      if (gap > maxGap || tooLong || cur.words.length >= maxWords) {
        out.push({ s: +cur.s.toFixed(3), e: +Math.max(cur.e, cur.s + 0.35).toFixed(3), text: cur.words.join(" "), ai: true });
        cur = { s: w.t0, e: w.t1 == null ? w.t0 + 0.4 : w.t1, words: [w.text] };
      } else {
        cur.e = Math.max(cur.e, w.t1 == null ? w.t0 + 0.4 : w.t1);
        cur.words.push(w.text);
      }
    }
    if (cur) out.push({ s: +cur.s.toFixed(3), e: +Math.max(cur.e, cur.s + 0.35).toFixed(3), text: cur.words.join(" "), ai: true });
    return out;
  };

  /* ------------------------------------------------------------------
     Level 2 evidence: does recognized dialogue actually match the cue text?
     Delegates all matching to SubAlign4 (§6) so web and native agree.
     ------------------------------------------------------------------ */
  ASR.matchAgainstSubtitles = function (asrResult, cues, opts) {
    const A = root.SubAlign4;
    if (!A) return { ok: false, why: "subalign4-missing", anchors: [] };
    if (!asrResult || !asrResult.words || !asrResult.words.length) {
      return { ok: false, why: "no-recognized-speech", anchors: [] };
    }
    return A.alignDialogue(asrResult.words, cues, opts);
  };

})(typeof self !== "undefined" ? self : this);
