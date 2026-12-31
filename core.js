/* 家庭短片 · 纯计算部分：时间分配、字幕分页、镜头路径、文件名、图片头信息。
   浏览器里挂在 window.FFCore，Node 测试里用 require。不碰 DOM。 */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.FFCore = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const MAX_SECONDS = 180;      // 声音上限 3 分钟
  const LEAD = 0.6;             // 画面先亮 0.6 秒，声音再开始
  const TAIL = 1.4;             // 说完后画面再停 1.4 秒，慢慢暗下去
  const FADE_IN = 0.8;
  const FADE_OUT = 1.2;
  const XFADE = 0.9;            // 两张照片之间的叠化
  const MIN_PHOTO = 2.2;        // 每张照片至少停留
  const RTL = new Set(["ar", "he", "fa", "ur"]);
  const NO_SPACE = new Set(["zh", "ja", "zh-Hans", "zh-Hant", "yue", "th", "lo", "my", "km"]);

  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  // 先慢后快再慢，两端速度为 0：不急停、不急转
  const ease = t => { t = clamp(t, 0, 1); return t * t * t * (t * (t * 6 - 15) + 10); };
  const baseLang = l => String(l || "").split("-")[0].toLowerCase();
  const isRTL = l => RTL.has(baseLang(l));
  const noSpace = l => NO_SPACE.has(l) || NO_SPACE.has(baseLang(l));

  /* ---------- 时间轴 ---------- */
  // 成片总长：有声音按声音，否则按字幕最后一个词；再加前后留白。至少每张照片 MIN_PHOTO 秒。
  function filmDuration(audioSec, words, nPhotos) {
    let speech = audioSec || 0;
    if (!speech && words && words.length) speech = words[words.length - 1].end;
    const body = Math.max(speech, (nPhotos || 1) * MIN_PHOTO - LEAD - TAIL, 1.5);
    return +(LEAD + body + TAIL).toFixed(3);
  }

  // 词与词之间的空当（成片时间），作为换照片的候选点；越长越好
  function gapsOf(words) {
    const g = [];
    for (let i = 0; i + 1 < words.length; i++) {
      const a = words[i].end + LEAD, b = words[i + 1].start + LEAD;
      const strong = /[.!?。！？…؟।]$/.test(words[i].text) ? 1 : /[,;:，、；：،]$/.test(words[i].text) ? 0.5 : 0;
      g.push({ t: (a + b) / 2, len: Math.max(0, b - a), strong, after: i });
    }
    return g;
  }

  // 按说话长短自动分配每张照片的时间；切点尽量落在句子停顿处。
  // 返回 [{start,end}]，首尾相接覆盖 [0,total]。
  function allocatePhotos(nPhotos, total, words) {
    if (nPhotos <= 0) return [];
    if (nPhotos === 1) return [{ start: 0, end: total }];
    words = words || [];
    const minLen = Math.min(MIN_PHOTO, total / nPhotos);
    const ideal = total / nPhotos;
    const gaps = gapsOf(words);
    const cuts = [];
    let prev = 0;
    for (let k = 1; k < nPhotos; k++) {
      const target = ideal * k;
      const remaining = nPhotos - k;
      const lo = prev + minLen, hi = total - remaining * minLen;
      let best = clamp(target, lo, hi), bestScore = Infinity;
      for (const g of gaps) {
        if (g.t < lo || g.t > hi) continue;
        const dist = Math.abs(g.t - target) / ideal;           // 离理想位置多远（按一张照片的时长算）
        if (dist > 0.45) continue;
        const score = dist - 0.25 * g.strong - 0.15 * Math.min(1, g.len / 0.6);
        if (score < bestScore) { bestScore = score; best = g.t; }
      }
      cuts.push(+best.toFixed(3));
      prev = best;
    }
    const segs = [];
    let s = 0;
    for (const c of cuts) { segs.push({ start: s, end: c }); s = c; }
    segs.push({ start: s, end: total });
    return segs;
  }

  // 某一时刻在画面上的照片：主照片 + 叠化中的下一张（alpha 为下一张的不透明度）
  function photosAt(t, segs) {
    for (let i = 0; i < segs.length; i++) {
      const sg = segs[i];
      if (t < sg.end || i === segs.length - 1) {
        const next = segs[i + 1];
        if (next && t > sg.end - XFADE / 2) {
          const a = ease((t - (sg.end - XFADE / 2)) / XFADE);
          return { a: i, b: i + 1, mix: a };
        }
        const prevSeg = segs[i - 1];
        if (prevSeg && t < sg.start + XFADE / 2) {
          const a = ease((t - (sg.start - XFADE / 2)) / XFADE);
          return { a: i - 1, b: i, mix: a };
        }
        return { a: i, b: -1, mix: 0 };
      }
    }
    return { a: 0, b: -1, mix: 0 };
  }

  // 成片开头淡入、结尾淡出
  function fadeAt(t, total) {
    return Math.min(ease(t / FADE_IN), ease((total - t) / FADE_OUT));
  }

  /* ---------- 字幕 ---------- */
  function unitLen(text, lang) {
    // 中日韩一个字算 1，其余按字符数 0.55 估（拉丁字母比汉字窄）
    let n = 0;
    for (const ch of text) n += /[\u3000-\u9fff\uac00-\ud7af\uf900-\ufaff\uff00-\uffef]/.test(ch) ? 1 : 0.55;
    return n;
  }
  function joinWords(words, lang) {
    let s = "";
    words.forEach((w, i) => { s += (i && !w.join && !noSpace(lang) ? " " : "") + w.text; });
    return s;
  }
  const END_RE = /[.!?。！？…؟।]$/, COMMA_RE = /[,，、;；:：،]$/;
  // 不加空格的语言（中文、日文）里，哪些字之间是词的分界：尽量不把一个词拆到两行
  function wordBreaks(words, idxs, lang) {
    const ok = new Set();
    if (!noSpace(lang) || typeof Intl === "undefined" || !Intl.Segmenter) { idxs.forEach((_, k) => ok.add(k)); return ok; }
    let text = "", starts = [];
    idxs.forEach(i => { starts.push(text.length); text += words[i].text; });
    const cuts = new Set();
    try { for (const s of new Intl.Segmenter(lang, { granularity: "word" }).segment(text)) cuts.add(s.index); } catch { idxs.forEach((_, k) => ok.add(k)); return ok; }
    starts.forEach((p, k) => { if (cuts.has(p)) ok.add(k); });
    return ok;
  }
  // 一页里的词分成 1～2 行：长度尽量均匀，优先在标点后、词与词之间断开
  function splitLines(words, idxs, lang, maxUnits) {
    const sp = noSpace(lang) ? 0 : 0.55;
    const lens = idxs.map(i => unitLen(words[i].text, lang));
    const total = lens.reduce((a, b) => a + b, 0) + sp * Math.max(0, idxs.length - 1);
    if (total <= maxUnits || idxs.length < 2) return [idxs];
    const breaks = wordBreaks(words, idxs, lang);
    let best = 1, bestScore = Infinity, acc = 0;
    for (let k = 1; k < idxs.length; k++) {
      acc += lens[k - 1] + (k > 1 ? sp : 0);
      const rest = total - acc - sp;
      let score = Math.abs(acc - rest) / total;
      if (Math.max(acc, rest) > maxUnits) score += 1;
      const prevText = words[idxs[k - 1]].text;
      if (END_RE.test(prevText) || COMMA_RE.test(prevText)) score -= 0.3;
      if (!breaks.has(k)) score += 0.3;
      if (!noSpace(lang) && words[idxs[k]].join) score += 1.5;   // 韩文等：一个词里的几个音节不拆开
      if (score < bestScore) { bestScore = score; best = k; }
    }
    return [idxs.slice(0, best), idxs.slice(best)];
  }
  // 字幕分页：每页最多 2 行，每行不超过 maxUnits；在句末、长停顿处换页。
  // 返回 [{start,end,lines:[[词序号...], ...]}]，时间为成片时间。
  function buildCaptions(words, lang, opts) {
    opts = opts || {};
    // 单位按「一个汉字宽」算，拉丁字母约 0.55 个；两类语言每行同样宽
    const maxUnits = opts.maxUnits || (noSpace(lang) ? 13 : 14);
    const sp = noSpace(lang) ? 0 : 0.55;
    const groups = [];
    let cur = [], len = 0;
    const flush = () => { if (cur.length) groups.push(cur); cur = []; len = 0; };
    for (let i = 0; i < words.length; i++) {
      const w = words[i];
      if (!w.text || !w.text.trim()) continue;
      const l = unitLen(w.text, lang) + (cur.length && !w.join ? sp : 0);
      const prev = cur.length ? words[cur[cur.length - 1]] : null;
      const pause = prev ? w.start - prev.end : 0;
      if (prev && (pause > 0.9 || (END_RE.test(prev.text) && (pause > 0.25 || len > maxUnits * 0.6)) || (len + l > maxUnits * 2 && !(w.join && !noSpace(lang) && len + l < maxUnits * 2.4)))) {
        // 超长时，尽量退回到本页里最后一个逗号后面换页
        if (len + l > maxUnits * 2 && !(pause > 0.9) && !END_RE.test(prev.text)) {
          let k = cur.length - 1;
          while (k > 0 && !COMMA_RE.test(words[cur[k]].text) && !END_RE.test(words[cur[k]].text)) k--;
          if (k > 0 && k >= cur.length * 0.4) {
            const rest = cur.slice(k + 1); cur = cur.slice(0, k + 1); flush();
            cur = rest; len = rest.reduce((a, j, n) => a + unitLen(words[j].text, lang) + (n ? sp : 0), 0);
          } else flush();
        } else flush();
      }
      cur.push(i); len += unitLen(w.text, lang) + (cur.length > 1 ? sp : 0);
    }
    flush();
    // 一句话被分成两页、后一页只剩一两个词时，把两页重新对半分，不留孤零零的尾巴
    const lenOf = arr => arr.reduce((s, j, n) => s + unitLen(words[j].text, lang) + (n && !words[j].join ? sp : 0), 0);
    for (let g = 0; g + 1 < groups.length; g++) {
      const a = groups[g], b = groups[g + 1];
      const lastA = words[a[a.length - 1]], firstB = words[b[0]];
      if (lenOf(b) < maxUnits * 0.45 && !END_RE.test(lastA.text) && firstB.start - lastA.end < 0.9) {
        const all = a.concat(b), tot = lenOf(all);
        const parts = splitLines(words, all, lang, tot * 0.62);
        if (parts.length === 2) { groups[g] = parts[0]; groups[g + 1] = parts[1]; }
      }
    }
    const pages = groups.map(g => ({ start: words[g[0]].start + LEAD, end: words[g[g.length - 1]].end + LEAD, lines: splitLines(words, g, lang, maxUnits) }));
    // 每页多停一会儿，直到下一页开始（最多 1.2 秒）
    for (let p = 0; p < pages.length; p++) {
      const next = pages[p + 1];
      const hold = next ? Math.min(1.2, Math.max(0, next.start - pages[p].end - 0.05)) : 1.2;
      pages[p].end = +(pages[p].end + hold).toFixed(3);
    }
    return pages;
  }
  function pageAt(t, pages) {
    for (const p of pages) if (t >= p.start - 0.12 && t < p.end) return p;
    return null;
  }

  /* ---------- 打字代替录音：给每个词估一个时间 ---------- */
  function tokenize(text, lang) {
    const out = [];
    const clean = String(text || "").replace(/\s+/g, " ").trim();
    if (!clean) return out;
    if (noSpace(lang)) {
      // 一个字一个单位；标点粘在前一个字后面；连续的拉丁字母/数字算一个词
      const re = /[A-Za-z0-9'’.-]+|[^\sA-Za-z0-9]/g;
      let m;
      while ((m = re.exec(clean))) {
        const tok = m[0];
        if (/^[，。！？、；：,.!?;:…」』）)》"”]$/.test(tok) && out.length) out[out.length - 1].text += tok;
        else out.push({ text: tok, join: true });
      }
      return out;
    }
    for (const t of clean.split(" ")) if (t) out.push({ text: t, join: false });
    return out;
  }
  function textToWords(text, lang) {
    const toks = tokenize(text, lang);
    let t = 0.2;
    return toks.map(tok => {
      const n = Math.max(1, unitLen(tok.text.replace(/[^\p{L}\p{N}]/gu, ""), lang));
      const dur = noSpace(lang) ? 0.26 * n : 0.12 + 0.11 * n;
      const w = { text: tok.text, start: +t.toFixed(3), end: +(t + dur).toFixed(3), join: tok.join };
      t += dur + (/[.!?。！？…؟।]$/.test(tok.text) ? 0.55 : /[,，、;；:：،]$/.test(tok.text) ? 0.25 : 0.04);
      return w;
    });
  }

  /* ---------- 镜头 ---------- */
  // 照片在画面上的可见窗口（照片归一化坐标）。stageAspect：照片框宽高比；photoAspect：照片宽高比。
  function windowSize(stageAspect, photoAspect, zoom) {
    const w = Math.min(1, stageAspect / photoAspect) / zoom;
    const h = Math.min(1, photoAspect / stageAspect) / zoom;
    return { w, h };
  }
  // 把镜头中心收在照片里面：窗口永远不出照片边缘（另留 margin 给立体位移）
  function clampView(cx, cy, zoom, stageAspect, photoAspect, margin) {
    const m = margin || 0;
    const { w, h } = windowSize(stageAspect, photoAspect, zoom);
    const hw = Math.min(0.5, w / 2 + m), hh = Math.min(0.5, h / 2 + m);
    return { cx: clamp(cx, hw, 1 - hw), cy: clamp(cy, hh, 1 - hh), zoom };
  }
  const BASE_ZOOM = 1.08;       // 默认留一点余量，立体位移时不露边
  const FOCUS_ZOOM = 1.75;      // 「说到哪里，看到哪里」推近的倍数
  const FOCUS_MOVE = 1.8;       // 推过去用的时间（秒），说到那个词时正好到位

  // 默认慢移动：每张照片换一个方向，慢慢推近一点
  function defaultPose(idx, u) {
    const dirs = [[-1, -0.4], [1, -0.3], [-0.6, 0.6], [0.8, 0.5], [0, -1], [0, 1]];
    const d = dirs[idx % dirs.length];
    const k = ease(u) - 0.5;
    return { cx: 0.5 + d[0] * 0.035 * k * 2, cy: 0.5 + d[1] * 0.03 * k * 2, zoom: BASE_ZOOM + 0.1 * ease(u) };
  }

  // 镜头在 t 时刻的位置。seg：这张照片的 {start,end}；focuses：[{t, x, y}] 成片时间、照片坐标
  function cameraAt(t, idx, seg, focuses, stageAspect, photoAspect, reduced) {
    const span = Math.max(0.001, seg.end - seg.start + XFADE);
    const u = clamp((t - (seg.start - XFADE / 2)) / span, 0, 1);
    let pose = reduced ? { cx: 0.5, cy: 0.5, zoom: BASE_ZOOM } : defaultPose(idx, u);
    if (!reduced) {
      // 照片比照片框宽（或高）时，沿长的方向慢慢扫过去，整张照片都能看到
      const ws = windowSize(stageAspect, photoAspect, pose.zoom);
      const sx = Math.max(0, (1 - ws.w) / 2), sy = Math.max(0, (1 - ws.h) / 2);
      const dir = idx % 2 ? -1 : 1, k = (ease(u) - 0.5) * 2;
      if (sx > 0.04) pose.cx = 0.5 + dir * sx * 0.85 * k;
      if (sy > 0.04) pose.cy = 0.5 + dir * sy * 0.85 * k;
    }
    const list = (focuses || []).filter(f => f.t >= seg.start - 0.05 && f.t <= seg.end + 0.05).sort((a, b) => a.t - b.t);
    let cur = clampView(pose.cx, pose.cy, pose.zoom, stageAspect, photoAspect, 0.02);
    for (let k = 0; k < list.length; k++) {
      const f = list[k];
      const prevT = k ? list[k - 1].t : seg.start - XFADE / 2;
      const begin = Math.max(prevT + 0.15, f.t - FOCUS_MOVE);
      if (t < begin) break;
      const target = clampView(f.x, f.y, FOCUS_ZOOM, stageAspect, photoAspect, 0.02);
      // 到位以后极慢地再推近一点点，画面不死
      const settle = t > f.t ? Math.min(0.06, (t - f.t) * 0.02) : 0;
      const e = ease((t - begin) / Math.max(0.3, f.t - begin));
      const z = lerp(cur.zoom, target.zoom + settle, e);
      cur = clampView(lerp(cur.cx, target.cx, e), lerp(cur.cy, target.cy, e), z, stageAspect, photoAspect, 0.02);
    }
    // 立体位移的方向：跟着镜头移动方向轻轻晃
    const sway = reduced ? 0 : Math.sin((u * 2 - 1) * Math.PI * 0.5);
    const dirs = [[1, 0.35], [-1, 0.3], [0.7, -0.6], [-0.8, -0.4], [0.2, 1], [-0.2, -1]];
    const d = dirs[idx % dirs.length];
    return { cx: cur.cx, cy: cur.cy, zoom: cur.zoom, px: d[0] * sway, py: d[1] * sway, push: reduced ? 0 : ease(u) };
  }

  // 用户点的「词 → 照片位置」换成镜头关键点（成片时间 + 属于哪张照片）
  function focusKeys(pins, words, segs) {
    const out = segs.map(() => []);
    for (const [wi, p] of Object.entries(pins || {})) {
      const w = words[+wi];
      if (!w) continue;
      const t = w.start + LEAD;
      let idx = segs.findIndex(s => t >= s.start && t < s.end);
      if (idx < 0) idx = segs.length - 1;
      out[idx].push({ t, x: p.x, y: p.y, word: +wi });
    }
    return out;
  }

  // 照片框在画面里的位置：比例接近就铺满，差得多就整张放下、背后垫一层虚化的同一张照片
  function stageRect(frameW, frameH, photoAspect, captionBand) {
    const fa = frameW / frameH;
    const keep = Math.min(fa / photoAspect, photoAspect / fa);
    if (keep >= 0.74) return { x: 0, y: 0, w: frameW, h: frameH, cover: true };
    const availH = frameH * (1 - (captionBand || 0.3));
    // 竖屏放横照片时，照片框最多裁成方形：画面更大，镜头慢慢从一边移到另一边
    const sa = frameW < frameH ? Math.min(photoAspect, 1.0) : photoAspect;
    let w = frameW, h = w / sa;
    if (h > availH) { h = availH; w = h * sa; }
    const y = Math.max(frameH * 0.08, (availH - h) / 2 + frameH * 0.06);
    return { x: (frameW - w) / 2, y, w, h, cover: false };
  }

  /* ---------- 文件名 ---------- */
  function fileName(date, w, h, mime) {
    const d = date || new Date();
    const p = n => String(n).padStart(2, "0");
    const ext = /mp4/i.test(mime || "mp4") ? "mp4" : /webm/i.test(mime) ? "webm" : /quicktime|mov/i.test(mime) ? "mov" : "mp4";
    return `family-film_${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}_${w}x${h}.${ext}`;
  }

  /* ---------- 图片头：方向与尺寸（不解码整张图） ---------- */
  function exifOrientation(buf) {
    const v = new DataView(buf);
    if (v.byteLength < 4 || v.getUint16(0) !== 0xffd8) return 1;
    let off = 2;
    while (off + 4 < v.byteLength) {
      const marker = v.getUint16(off);
      const size = v.getUint16(off + 2);
      if (marker === 0xffe1 && off + 10 < v.byteLength && v.getUint32(off + 4) === 0x45786966) {
        const tiff = off + 10;
        const little = v.getUint16(tiff) === 0x4949;
        const g16 = o => v.getUint16(o, little), g32 = o => v.getUint32(o, little);
        const ifd = tiff + g32(tiff + 4);
        if (ifd + 2 > v.byteLength) return 1;
        const n = g16(ifd);
        for (let i = 0; i < n; i++) {
          const e = ifd + 2 + i * 12;
          if (e + 12 > v.byteLength) break;
          if (g16(e) === 0x0112) { const o = g16(e + 8); return o >= 1 && o <= 8 ? o : 1; }
        }
        return 1;
      }
      if ((marker & 0xff00) !== 0xff00 || marker === 0xffda) break;
      off += 2 + size;
    }
    return 1;
  }
  function imageSize(buf) {
    const v = new DataView(buf), n = v.byteLength;
    if (n > 24 && v.getUint32(0) === 0x89504e47) return { w: v.getUint32(16), h: v.getUint32(20), type: "png" };
    if (n > 4 && v.getUint16(0) === 0xffd8) {
      let off = 2;
      while (off + 9 < n) {
        const marker = v.getUint16(off), size = v.getUint16(off + 2);
        if (marker >= 0xffc0 && marker <= 0xffcf && ![0xffc4, 0xffc8, 0xffcc].includes(marker))
          return { w: v.getUint16(off + 7), h: v.getUint16(off + 5), type: "jpeg" };
        if ((marker & 0xff00) !== 0xff00) break;
        off += 2 + size;
      }
      return null;
    }
    if (n > 30 && v.getUint32(0) === 0x52494646 && v.getUint32(8) === 0x57454250) {
      const tag = String.fromCharCode(v.getUint8(12), v.getUint8(13), v.getUint8(14), v.getUint8(15));
      if (tag === "VP8X") return { w: 1 + (v.getUint8(24) | v.getUint8(25) << 8 | v.getUint8(26) << 16), h: 1 + (v.getUint8(27) | v.getUint8(28) << 8 | v.getUint8(29) << 16), type: "webp" };
      if (tag === "VP8 ") return { w: v.getUint16(26, true) & 0x3fff, h: v.getUint16(28, true) & 0x3fff, type: "webp" };
      if (tag === "VP8L") { const b = v.getUint32(21, true); return { w: 1 + (b & 0x3fff), h: 1 + ((b >> 14) & 0x3fff), type: "webp" }; }
    }
    return null;
  }
  function isHeic(buf, name, type) {
    if (/heic|heif/i.test(type || "") || /\.(heic|heif)$/i.test(name || "")) return true;
    if (buf && buf.byteLength > 12) {
      const v = new DataView(buf);
      const brand = String.fromCharCode(v.getUint8(8), v.getUint8(9), v.getUint8(10), v.getUint8(11));
      return v.getUint32(4) === 0x66747970 && /^(heic|heix|hevc|mif1|msf1|heim|heis)$/.test(brand);
    }
    return false;
  }
  // 缩小到长边不超过 maxSide
  function fitSize(w, h, maxSide) {
    const s = Math.min(1, maxSide / Math.max(w, h));
    return { w: Math.max(1, Math.round(w * s)), h: Math.max(1, Math.round(h * s)) };
  }

  function fmtTime(sec) {
    sec = Math.max(0, sec || 0);
    const m = Math.floor(sec / 60), s = Math.floor(sec % 60);
    return `${m}:${String(s).padStart(2, "0")}`;
  }

  return {
    MAX_SECONDS, LEAD, TAIL, XFADE, FADE_IN, FADE_OUT, MIN_PHOTO, BASE_ZOOM, FOCUS_ZOOM, FOCUS_MOVE,
    clamp, lerp, ease, isRTL, noSpace, baseLang,
    filmDuration, allocatePhotos, photosAt, fadeAt,
    buildCaptions, splitLines, pageAt, joinWords, unitLen, tokenize, textToWords,
    windowSize, clampView, cameraAt, focusKeys, stageRect, defaultPose,
    fileName, exifOrientation, imageSize, isHeic, fitSize, fmtTime,
  };
});
