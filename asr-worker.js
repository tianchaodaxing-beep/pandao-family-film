/* 声音变字幕的后台线程：tinyasr（Apache-2.0）的 WebAssembly，单线程。
   只收发字节和 JSON，不联网（模型由页面从本站下载后传进来）。 */
"use strict";
let x = null, MEM = null, vad = null;
const models = {};
const BEAM = 0; // 0 = 库默认（beam 4），录音整段识别，准一点

const mem = () => new Uint8Array(MEM.buffer);
function str(p) { if (!p) return null; const m = mem(); let e = p; while (m[e]) e++; return new TextDecoder().decode(m.slice(p, e)); }
function put(b) { const p = x.tinyasr_alloc(b.length); mem().set(b, p); return [p, b.length]; }
function cstr(s) { return put(new TextEncoder().encode(s + "\0")); }
function free([p, n]) { x.tinyasr_dealloc(p, n); }
function withPcm(a, f) {
  const p = x.tinyasr_alloc(a.length * 4);
  new Float32Array(MEM.buffer, p, a.length).set(a);
  try { return f(p); } finally { x.tinyasr_dealloc(p, a.length * 4); }
}

async function init(m) {
  const now = () => performance.now() / 1000;
  let bytes = m.relaxed && WebAssembly.validate(m.relaxed) ? m.relaxed : m.wasm;
  const { instance } = await WebAssembly.instantiate(bytes, { env: { now } });
  x = instance.exports; MEM = x.memory;
  vad = new Uint8Array(m.vad);
}

function load(file, buf) {
  if (models[file]) return;
  const a = put(new Uint8Array(buf)), v = put(vad), err = x.tinyasr_alloc(256);
  mem()[err] = 0;
  const p = x.tinyasr_load(a[0], a[1], v[0], v[1], err, 256);
  free(a); free(v);
  const e = str(err); x.tinyasr_dealloc(err, 256);
  if (!p) throw new Error(e || "could not load " + file);
  models[file] = p;
}

function transcribe(file, lang, pcm) {
  const l = cstr(lang || ""), err = x.tinyasr_alloc(512);
  mem()[err] = 0;
  const f = x.tinyasr_file_new(models[file], l[0], BEAM, err, 512);
  const e = str(err);
  free(l); x.tinyasr_dealloc(err, 512);
  if (!f) throw new Error(e || "could not start recognition");
  const total = pcm.length / 16000, words = [];
  const drain = () => {
    for (let r; (r = x.tinyasr_file_next(f));) {
      words.push(...JSON.parse(str(r)));
      postMessage({ type: "progress", done: total > 0 ? Math.min(1, x.tinyasr_file_position(f) / total) : 1 });
    }
  };
  for (let off = 0; off < pcm.length; off += 80000) {
    const ch = pcm.subarray(off, Math.min(off + 80000, pcm.length));
    withPcm(ch, p => x.tinyasr_file_push(f, p, ch.length));
    drain();
  }
  x.tinyasr_file_finish(f);
  drain();
  x.tinyasr_file_free(f);
  return words;
}

onmessage = async ev => {
  const m = ev.data;
  try {
    if (m.type === "init") { await init(m); postMessage({ type: "ready" }); }
    else if (m.type === "model") { load(m.file, m.buf); postMessage({ type: "loaded", file: m.file }); }
    else if (m.type === "file") {
      const t = performance.now();
      const words = transcribe(m.file, m.lang, m.pcm);
      postMessage({ type: "done", words, ms: performance.now() - t });
    }
  } catch (err) { postMessage({ type: "error", text: String((err && err.message) || err) }); }
};
