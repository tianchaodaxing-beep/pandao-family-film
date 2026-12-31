/* 家庭短片 · 引擎：读照片、算远近、声音变字幕、存成视频。全部在本机做，只从本站取模型文件。 */
(function (root) {
  "use strict";
  const C = root.FFCore;
  const CACHE = "family-film-models-v1";

  /* ---------- 下载（带进度，存进浏览器，下次不用再下） ---------- */
  async function fetchCached(url, onProgress, signal) {
    let cache = null;
    try { if (root.caches && root.isSecureContext) cache = await caches.open(CACHE); } catch { cache = null; }
    if (cache) {
      const hit = await cache.match(url);
      if (hit) { const b = await hit.arrayBuffer(); onProgress && onProgress(b.byteLength, b.byteLength, true); return b; }
    }
    const r = await fetch(url, { signal });
    if (!r.ok) throw new Error(`${url}: ${r.status}`);
    const total = +r.headers.get("content-length") || 0;
    let buf;
    if (r.body && r.body.getReader) {
      const rd = r.body.getReader(), parts = [];
      let got = 0;
      for (;;) {
        const { done, value } = await rd.read();
        if (done) break;
        parts.push(value); got += value.length;
        onProgress && onProgress(got, total || got, false);
      }
      buf = await new Blob(parts).arrayBuffer();
    } else buf = await r.arrayBuffer();
    if (cache) { try { await cache.put(url, new Response(buf.slice(0), { headers: { "Content-Type": "application/octet-stream" } })); } catch {} }
    return buf;
  }
  async function isCached(url) {
    try { if (!root.caches || !root.isSecureContext) return false; const c = await caches.open(CACHE); return !!(await c.match(url)); } catch { return false; }
  }
  async function gunzip(buf) {
    const b = new Uint8Array(buf, 0, Math.min(2, buf.byteLength));
    if (b[0] !== 0x1f || b[1] !== 0x8b) return buf;
    if (typeof DecompressionStream === "undefined") throw new Error("NO_DECOMPRESS");
    return new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
  }

  /* ---------- 声音变字幕 ---------- */
  const SPEECH = {
    zh: { file: "zh.tzf", code: "zh-Hans", mb: 37 }, "zh-Hant": { file: "zh.tzf", code: "zh-Hant", mb: 37 },
    en: { file: "en-ru-uk.tzf", code: "en", mb: 33 }, es: { file: "en-es-it-pt.tzf", code: "es", mb: 32 },
    pt: { file: "en-es-it-pt.tzf", code: "pt", mb: 32 }, ar: { file: "ar.tzf", code: "ar", mb: 31 },
    hi: { file: "hi-mr-ur.tzf", code: "hi", mb: 32 }, fr: { file: "fr-de.tzf", code: "fr", mb: 32 },
    ja: { file: "ja.tzf", code: "ja", mb: 39 }, ko: { file: "ko.tzf", code: "ko", mb: 38 }, vi: { file: "vi.tzf", code: "vi", mb: 37 },
  };
  const ASR_BASE = "models/asr/";
  let asr = null;
  function asrWorker() {
    if (asr) return asr;
    const w = new Worker("asr-worker.js");
    const st = { w, ready: null, loaded: {}, wait: null };
    st.ready = (async () => {
      const [wasm, relaxed, vad] = await Promise.all([
        fetch("vendor/tinyasr/tinyasr.wasm").then(r => r.arrayBuffer()),
        fetch("vendor/tinyasr/tinyasr-relaxed.wasm").then(r => r.ok ? r.arrayBuffer() : null).catch(() => null),
        fetch(ASR_BASE + "silero_vad.onnx.gz").then(r => r.arrayBuffer()).then(gunzip),
      ]);
      await call(st, { type: "init", wasm, relaxed, vad }, [wasm, vad].concat(relaxed ? [relaxed] : []), "ready");
    })();
    asr = st;
    return st;
  }
  function call(st, msg, transfer, until, onProgress) {
    return new Promise((res, rej) => {
      st.w.onmessage = ev => {
        const m = ev.data;
        if (m.type === "progress") { onProgress && onProgress(m.done); return; }
        if (m.type === "error") return rej(new Error(m.text));
        if (m.type === until) res(m);
      };
      st.w.onerror = e => rej(new Error(e.message || "worker error"));
      st.w.postMessage(msg, transfer || []);
    });
  }
  // onStage(stage, fraction)：download / load / listen
  async function transcribe(pcm16k, lang, onStage) {
    const sp = SPEECH[lang] || SPEECH.en;
    const st = asrWorker();
    await st.ready;
    if (!st.loaded[sp.file]) {
      const raw = await fetchCached(ASR_BASE + sp.file + ".gz", (a, b, cached) => onStage && onStage(cached ? "load" : "download", b ? a / b : 0, a, b));
      onStage && onStage("load", 1);
      const buf = await gunzip(raw);
      await call(st, { type: "model", file: sp.file, buf }, [buf], "loaded");
      st.loaded[sp.file] = true;
    }
    onStage && onStage("listen", 0);
    const copy = new Float32Array(pcm16k);
    const r = await call(st, { type: "file", file: sp.file, lang: sp.code, pcm: copy }, [copy.buffer], "done", f => onStage && onStage("listen", f));
    const tight = C.noSpace(lang);
    return r.words.filter(w => w.text && w.text !== "\n" && w.text !== "\n\n").map(w => ({
      text: String(w.text).trim(), start: +(+w.start).toFixed(3), end: +Math.max(+w.end, +w.start + 0.05).toFixed(3),
      join: tight ? true : !!w.join,
    })).filter(w => w.text);
  }

  /* ---------- 声音 ---------- */
  let actx = null;
  function audioCtx() {
    if (!actx) { const A = root.AudioContext || root.webkitAudioContext; actx = new A(); }
    return actx;
  }
  async function decodeAudio(arrayBuf) {
    const ctx = audioCtx();
    return await new Promise((res, rej) => {
      const p = ctx.decodeAudioData(arrayBuf.slice(0), res, rej);
      if (p && p.then) p.then(res, rej);
    });
  }
  async function resample(buffer, rate, channels, from, len) {
    from = from || 0;
    const dur = Math.min(buffer.duration - from, len || Infinity);
    const off = new OfflineAudioContext(channels, Math.max(1, Math.ceil(dur * rate)), rate);
    const s = off.createBufferSource(); s.buffer = buffer; s.connect(off.destination); s.start(0, from, dur);
    return await off.startRendering();
  }
  async function toPcm16k(buffer, maxSec) {
    const b = await resample(buffer, 16000, 1, 0, maxSec);
    return b.getChannelData(0);
  }
  // 加载并缓存本地背景音乐，全程走本站静态文件、不连外网
  const bgmCache = new Map();
  async function loadBgm(url) {
    if (!url) return null;
    if (bgmCache.has(url)) return bgmCache.get(url);
    const p = fetch(url).then(r => { if (!r.ok) throw new Error("bgm:" + r.status); return r.arrayBuffer(); }).then(decodeAudio);
    bgmCache.set(url, p);
    try { return await p; } catch (e) { bgmCache.delete(url); throw e; }
  }
  // 成片的声音：支持人声 + 怀旧背景音乐自动闪避混音（人声开口自动调轻、结尾轻轻托起再淡出），也支持纯打字配乐
  async function filmAudio(buffer, total, maxSec, bgmBuf) {
    if (!buffer && !bgmBuf) return null;
    const rate = 48000;
    const off = new OfflineAudioContext(2, Math.max(1, Math.ceil(total * rate)), rate);
    const len = buffer ? Math.min(buffer.duration, maxSec || Infinity) : 0;
    if (buffer) {
      const s = off.createBufferSource(); s.buffer = buffer;
      const g = off.createGain();
      const comp = off.createDynamicsCompressor();
      comp.threshold.value = -22; comp.knee.value = 12; comp.ratio.value = 2.5; comp.attack.value = 0.01; comp.release.value = 0.25;
      const make = off.createGain(); make.gain.value = 1.25;
      s.connect(comp); comp.connect(make); make.connect(g); g.connect(off.destination);
      g.gain.setValueAtTime(0, 0);
      g.gain.setValueAtTime(0, C.LEAD);
      g.gain.linearRampToValueAtTime(1, C.LEAD + 0.08);
      g.gain.setValueAtTime(1, Math.max(C.LEAD + 0.1, C.LEAD + len - 0.15));
      g.gain.linearRampToValueAtTime(0, C.LEAD + len);
      s.start(C.LEAD, 0, len);
    }
    if (bgmBuf) {
      const bs = off.createBufferSource(); bs.buffer = bgmBuf; bs.loop = true;
      const bg = off.createGain();
      if (buffer) {
        // 有人声时轻微挖出人声中频段，配乐温暖托底、绝不压字
        const eq = off.createBiquadFilter();
        eq.type = "peaking"; eq.frequency.value = 2200; eq.Q.value = 1.0; eq.gain.value = -3;
        bs.connect(eq); eq.connect(bg); bg.connect(off.destination);
        const speechEnd = Math.min(total - 0.2, C.LEAD + len);
        const swellAt = Math.min(Math.max(speechEnd + 0.35, C.LEAD + 0.4), total - 0.25);
        const fadeStart = Math.max(swellAt, total - C.FADE_OUT);
        bg.gain.setValueAtTime(0.0001, 0);
        bg.gain.linearRampToValueAtTime(0.28, Math.min(0.45, C.LEAD));
        bg.gain.linearRampToValueAtTime(0.17, Math.min(total - 0.3, C.LEAD + 0.35));
        bg.gain.setValueAtTime(0.17, Math.max(C.LEAD + 0.35, speechEnd - 0.15));
        bg.gain.linearRampToValueAtTime(0.30, swellAt);
        if (fadeStart > swellAt + 0.02) bg.gain.setValueAtTime(0.30, fadeStart);
        bg.gain.linearRampToValueAtTime(0.0001, total);
      } else {
        bs.connect(bg); bg.connect(off.destination);
        const fadeStart = Math.max(0.6, total - C.FADE_OUT);
        bg.gain.setValueAtTime(0.0001, 0);
        bg.gain.linearRampToValueAtTime(0.62, Math.min(0.6, total * 0.25));
        bg.gain.setValueAtTime(0.62, fadeStart);
        bg.gain.linearRampToValueAtTime(0.0001, total);
      }
      bs.start(0, 0, total);
    }
    return await off.startRendering();
  }

  /* ---------- 照片 ---------- */
  const MAX_SIDE = 2048;
  async function loadPhoto(file) {
    const head = await file.slice(0, 256 * 1024).arrayBuffer();
    if (C.isHeic(head, file.name, file.type)) {
      try { const bm = await createImageBitmap(file); return finishPhoto(bm, file, 1); }
      catch { const e = new Error("HEIC"); e.code = "HEIC"; throw e; }
    }
    const size = C.imageSize(head);
    const orient = C.exifOrientation(head);
    let bm;
    try {
      if (size && Math.max(size.w, size.h) > MAX_SIDE) {
        // 先按目标尺寸解码，避免把几千万像素整张读进内存
        const swap = orient >= 5;
        const fit = C.fitSize(swap ? size.h : size.w, swap ? size.w : size.h, MAX_SIDE);
        bm = await createImageBitmap(file, { imageOrientation: "from-image", resizeWidth: fit.w, resizeHeight: fit.h, resizeQuality: "high" });
      } else bm = await createImageBitmap(file, { imageOrientation: "from-image" });
    } catch (e) {
      bm = await viaImg(file);
    }
    return finishPhoto(bm, file, orient, size);
  }
  function viaImg(file) {
    return new Promise((res, rej) => {
      const url = URL.createObjectURL(file), im = new Image();
      im.onload = () => { URL.revokeObjectURL(url); res(im); };
      im.onerror = () => { URL.revokeObjectURL(url); const e = new Error("DECODE"); e.code = "DECODE"; rej(e); };
      im.src = url;
    });
  }
  // 统一缩到长边 ≤ MAX_SIDE；浏览器没按方向信息转的，自己转
  async function finishPhoto(src, file, orient, size) {
    let w = src.width || src.naturalWidth, h = src.height || src.naturalHeight;
    let rot = 1;
    if (orient >= 5 && size && w === size.w && h === size.h && size.w !== size.h) rot = orient; // 浏览器没转
    else if (orient > 1 && orient < 5 && size && w === size.w && h === size.h && !supportsAutoOrient()) rot = orient;
    const swap = rot >= 5;
    const fit = C.fitSize(swap ? h : w, swap ? w : h, MAX_SIDE);
    const c = document.createElement("canvas"); c.width = fit.w; c.height = fit.h;
    const x = c.getContext("2d");
    x.imageSmoothingQuality = "high";
    x.save();
    const W = fit.w, H = fit.h;
    const T = { 2: [-1, 0, 0, 1, W, 0], 3: [-1, 0, 0, -1, W, H], 4: [1, 0, 0, -1, 0, H], 5: [0, 1, 1, 0, 0, 0],
      6: [0, 1, -1, 0, W, 0], 7: [0, -1, -1, 0, W, H], 8: [0, -1, 1, 0, 0, H] }[rot];
    if (T) x.transform(...T);
    x.drawImage(src, 0, 0, swap ? H : W, swap ? W : H);
    x.restore();
    if (src.close) src.close();
    const bitmap = await createImageBitmap(c);
    const thumb = await new Promise(r => {
      const t = document.createElement("canvas"); const tf = C.fitSize(fit.w, fit.h, 320);
      t.width = tf.w; t.height = tf.h; t.getContext("2d").drawImage(c, 0, 0, tf.w, tf.h);
      t.toBlob(b => r(URL.createObjectURL(b)), "image/jpeg", 0.8);
    });
    return { bitmap, thumb, name: file.name || "", orient, depth: null };
  }
  let autoOrient = null;
  function supportsAutoOrient() {
    if (autoOrient === null) autoOrient = typeof CSS !== "undefined" && CSS.supports && CSS.supports("image-orientation", "from-image");
    return autoOrient;
  }

  /* ---------- 照片分远近（onnxruntime-web 的 WASM，不需要 WebGPU） ---------- */
  const DEPTH = {
    da: { url: "models/depth/depth-anything-v2-small-q4f16.onnx", input: "pixel_values", norm: "imagenet", kind: "relative", side: 392, multiple: 14 },
    fast: { url: "models/depth/fastdepth-320x256.onnx", input: "input.1", norm: "unit", kind: "metric", fixed: [320, 256] },
  };
  let depthState = null;
  async function depthSession() {
    if (depthState) return depthState;
    depthState = (async () => {
      if (!root.ort) throw new Error("NO_ORT");
      const ort = root.ort;
      ort.env.wasm.wasmPaths = new URL("vendor/ort/", location.href).href;
      ort.env.wasm.numThreads = root.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 1) : 1;
      // 放进后台线程算，算远近时页面不卡
      ort.env.wasm.proxy = typeof Worker !== "undefined";
      for (const key of ["da", "fast"]) {
        try {
          const spec = DEPTH[key];
          const bytes = new Uint8Array(await fetchCached(spec.url));
          let session = null, lastErr = null;
          // 有的图在 all 级优化时会报 SimplifiedLayerNormFusion 之类的错，降到 basic 就能加载
          for (const level of ["all", "basic"]) {
            try { session = await ort.InferenceSession.create(bytes, { executionProviders: ["wasm"], graphOptimizationLevel: level }); break; }
            catch (e) { lastErr = e; }
          }
          if (!session) throw lastErr;
          const meta = session.inputMetadata && session.inputMetadata[0];
          return { ort, session, spec, key, f16: !!(meta && /float16/.test(meta.type || "")) };
        } catch (e) { console.warn("depth model", key, e); }
      }
      throw new Error("NO_DEPTH");
    })();
    try { return await depthState; } catch (e) { depthState = null; throw e; }
  }
  function toHalf(f32) {
    const out = new Uint16Array(f32.length), fv = new Float32Array(1), iv = new Uint32Array(fv.buffer);
    for (let i = 0; i < f32.length; i++) {
      fv[0] = f32[i]; const x = iv[0];
      const s = (x >> 16) & 0x8000, e = ((x >> 23) & 0xff) - 112, m = x & 0x7fffff;
      out[i] = e <= 0 ? s : e >= 31 ? s | 0x7c00 : s | (e << 10) | (m >> 13);
    }
    return out;
  }
  function fromHalf(u16) {
    const out = new Float32Array(u16.length);
    for (let i = 0; i < u16.length; i++) {
      const h = u16[i], s = h & 0x8000 ? -1 : 1, e = (h >> 10) & 0x1f, m = h & 0x3ff;
      out[i] = e === 0 ? s * m * 5.96e-8 : e === 31 ? s * 65504 : s * Math.pow(2, e - 15) * (1 + m / 1024);
    }
    return out;
  }
  async function estimateDepth(bitmap) {
    const st = await depthSession();
    const { ort, session, spec } = st;
    let w, h;
    if (spec.fixed) [w, h] = spec.fixed;
    else {
      const s = spec.side / Math.max(bitmap.width, bitmap.height);
      const snap = v => Math.max(spec.multiple, Math.round(v * s / spec.multiple) * spec.multiple);
      w = snap(bitmap.width); h = snap(bitmap.height);
    }
    const c = document.createElement("canvas"); c.width = w; c.height = h;
    const x = c.getContext("2d", { willReadFrequently: true });
    x.imageSmoothingQuality = "high"; x.drawImage(bitmap, 0, 0, w, h);
    const px = x.getImageData(0, 0, w, h).data;
    const n = w * h, input = new Float32Array(n * 3);
    const mean = spec.norm === "imagenet" ? [0.485, 0.456, 0.406] : [0, 0, 0];
    const std = spec.norm === "imagenet" ? [0.229, 0.224, 0.225] : [1, 1, 1];
    for (let ch = 0; ch < 3; ch++) for (let i = 0; i < n; i++) input[ch * n + i] = (px[i * 4 + ch] / 255 - mean[ch]) / std[ch];
    const tensor = st.f16 ? new ort.Tensor("float16", toHalf(input), [1, 3, h, w]) : new ort.Tensor("float32", input, [1, 3, h, w]);
    const out = await session.run({ [spec.input]: tensor });
    const t = out[session.outputNames[0]];
    let raw = t.type === "float16" ? (t.data instanceof Uint16Array ? fromHalf(t.data) : Float32Array.from(t.data)) : t.data;
    const dims = t.dims, oh = dims[dims.length - 2], ow = dims[dims.length - 1];
    let near = new Float32Array(ow * oh);
    if (spec.kind === "metric") {
      const lo = Math.log(0.6), hi = Math.log(8);
      for (let i = 0; i < near.length; i++) near[i] = (hi - Math.log(Math.min(8, Math.max(0.6, raw[i])))) / (hi - lo);
    } else near.set(raw.subarray ? raw.subarray(0, near.length) : raw.slice(0, near.length));
    // 按 2% / 98% 分位拉到 0..1
    const sorted = Float32Array.from(near).sort();
    const a = sorted[Math.floor(sorted.length * 0.02)], b = sorted[Math.floor(sorted.length * 0.98)];
    const span = Math.max(1e-6, b - a);
    const data8 = new Uint8Array(near.length);
    for (let i = 0; i < near.length; i++) data8[i] = Math.round(255 * Math.min(1, Math.max(0, (near[i] - a) / span)));
    // 柔一下边缘，移动时不撕裂
    const soft = boxBlur(boxBlur(data8, ow, oh, 2), ow, oh, 1);
    return { data: soft, w: ow, h: oh, model: st.key };
  }
  function boxBlur(src, w, h, r) {
    const tmp = new Uint8Array(src.length), out = new Uint8Array(src.length);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let s = 0, k = 0;
      for (let d = -r; d <= r; d++) { const xx = x + d; if (xx >= 0 && xx < w) { s += src[y * w + xx]; k++; } }
      tmp[y * w + x] = s / k;
    }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let s = 0, k = 0;
      for (let d = -r; d <= r; d++) { const yy = y + d; if (yy >= 0 && yy < h) { s += tmp[yy * w + x]; k++; } }
      out[y * w + x] = s / k;
    }
    return out;
  }
  // 算不了远近时用的近似：画面下方近、上方远，中间略近
  function guessDepth(w, h) {
    w = w || 64; h = h || 64;
    const d = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const v = 0.25 + 0.55 * (y / (h - 1)) + 0.15 * (1 - Math.min(1, Math.hypot(x / w - 0.5, y / h - 0.55) * 2));
      d[y * w + x] = Math.round(255 * Math.min(1, v));
    }
    return { data: d, w, h, model: "guess" };
  }

  /* ---------- 存成视频 ---------- */
  async function pickVideoCodec(w, h, fps) {
    if (typeof VideoEncoder === "undefined") return null;
    for (const codec of ["avc1.640028", "avc1.4d0028", "avc1.42e028", "avc1.640032"]) {
      const cfg = { codec, width: w, height: h, bitrate: w * h > 1.5e6 ? 6_000_000 : 4_000_000, framerate: fps, avc: { format: "avc" } };
      try { const s = await VideoEncoder.isConfigSupported(cfg); if (s.supported) return cfg; } catch {}
    }
    return null;
  }
  async function pickAudioCodec() {
    if (typeof AudioEncoder === "undefined") return null;
    for (const [codec, mux] of [["mp4a.40.2", "aac"], ["opus", "opus"]]) {
      const cfg = { codec, sampleRate: 48000, numberOfChannels: 2, bitrate: 128000 };
      try { const s = await AudioEncoder.isConfigSupported(cfg); if (s.supported) return { cfg, mux }; } catch {}
    }
    return null;
  }
  async function canWebCodecs(w, h, fps, needAudio) {
    const v = await pickVideoCodec(w, h, fps);
    if (!v || typeof Mp4Muxer === "undefined") return false;
    if (needAudio && !(await pickAudioCodec())) return false;
    return true;
  }

  // draw(t, frameNo) 把第 t 秒的画面画到 canvas 上
  async function exportWebCodecs({ canvas, w, h, fps, total, draw, audio, onProgress, signal }) {
    const vcfg = await pickVideoCodec(w, h, fps);
    const acodec = audio ? await pickAudioCodec() : null;
    const muxer = new Mp4Muxer.Muxer({
      target: new Mp4Muxer.ArrayBufferTarget(),
      video: { codec: "avc", width: w, height: h, frameRate: fps },
      audio: acodec ? { codec: acodec.mux, numberOfChannels: 2, sampleRate: 48000 } : undefined,
      fastStart: "in-memory",
      firstTimestampBehavior: "offset",
    });
    let fail = null;
    const venc = new VideoEncoder({ output: (c, m) => muxer.addVideoChunk(c, m), error: e => { fail = e; } });
    venc.configure(vcfg);
    let aenc = null;
    if (acodec) {
      aenc = new AudioEncoder({ output: (c, m) => muxer.addAudioChunk(c, m), error: e => { fail = e; } });
      aenc.configure(acodec.cfg);
      // 声音先整段送进编码器
      const L = audio.getChannelData(0), R = audio.numberOfChannels > 1 ? audio.getChannelData(1) : L;
      const step = 4800;
      for (let off = 0; off < L.length; off += step) {
        const n = Math.min(step, L.length - off);
        const data = new Float32Array(n * 2);
        data.set(L.subarray(off, off + n), 0); data.set(R.subarray(off, off + n), n);
        const ad = new AudioData({ format: "f32-planar", sampleRate: 48000, numberOfFrames: n, numberOfChannels: 2, timestamp: Math.round(off / 48000 * 1e6), data });
        aenc.encode(ad); ad.close();
      }
    }
    const frames = Math.round(total * fps);
    for (let i = 0; i < frames; i++) {
      if (signal && signal.aborted) { try { venc.close(); aenc && aenc.close(); } catch {} throw new DOMException("cancel", "AbortError"); }
      if (fail) throw fail;
      draw(i / fps, i);
      const vf = new VideoFrame(canvas, { timestamp: Math.round(i * 1e6 / fps), duration: Math.round(1e6 / fps) });
      venc.encode(vf, { keyFrame: i % (fps * 2) === 0 });
      vf.close();
      while (venc.encodeQueueSize > 4) await new Promise(r => setTimeout(r, 4));
      if (i % 3 === 0) { onProgress && onProgress(i / frames); await new Promise(r => setTimeout(r, 0)); }
    }
    await venc.flush();
    if (aenc) await aenc.flush();
    if (fail) throw fail;
    muxer.finalize();
    onProgress && onProgress(1);
    return { blob: new Blob([muxer.target.buffer], { type: "video/mp4" }), mime: "video/mp4", vcodec: vcfg.codec, acodec: acodec ? acodec.cfg.codec : null };
  }

  // 退路：浏览器不能直接编码时，实时播放一遍录下来（多长的片子就要等多久）
  async function exportRecorder({ canvas, w, h, fps, total, draw, audio, onProgress, signal }) {
    if (typeof MediaRecorder === "undefined" || !canvas.captureStream) throw new Error("NO_EXPORT");
    const types = ["video/mp4;codecs=avc1.42E01E,mp4a.40.2", "video/mp4", "video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"];
    const mime = types.find(t => MediaRecorder.isTypeSupported(t)) || "";
    const stream = canvas.captureStream(fps);
    let src = null;
    const ctx = audioCtx();
    if (ctx.state === "suspended") await ctx.resume();
    if (audio) {
      const dest = ctx.createMediaStreamDestination();
      src = ctx.createBufferSource(); src.buffer = audio; src.connect(dest);
      dest.stream.getAudioTracks().forEach(t => stream.addTrack(t));
    }
    const rec = new MediaRecorder(stream, { mimeType: mime || undefined, videoBitsPerSecond: 6_000_000 });
    const parts = [];
    rec.ondataavailable = e => e.data && e.data.size && parts.push(e.data);
    const stopped = new Promise(r => rec.onstop = r);
    draw(0, 0);
    rec.start(500);
    const t0 = ctx.currentTime + 0.05;
    if (src) src.start(t0);
    await new Promise((res, rej) => {
      let n = 0;
      const tick = () => {
        if (signal && signal.aborted) { try { src && src.stop(); } catch {} rec.stop(); return rej(new DOMException("cancel", "AbortError")); }
        const t = ctx.currentTime - t0;
        if (t >= total) return res();
        draw(Math.max(0, t), n++);
        onProgress && onProgress(Math.max(0, t) / total);
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    rec.stop(); await stopped;
    stream.getTracks().forEach(t => t.stop());
    const type = (rec.mimeType || mime || "video/webm").split(";")[0];
    onProgress && onProgress(1);
    return { blob: new Blob(parts, { type }), mime: type, vcodec: rec.mimeType, acodec: null };
  }

  root.FFEngine = {
    SPEECH, fetchCached, isCached, gunzip, transcribe, decodeAudio, toPcm16k, loadBgm, filmAudio, audioCtx,
    loadPhoto, estimateDepth, guessDepth, depthSession,
    canWebCodecs, exportWebCodecs, exportRecorder,
  };
})(self);
