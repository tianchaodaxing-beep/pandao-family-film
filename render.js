/* 家庭短片 · 画面：WebGL2 按远近分层移动照片 + 叠化 + 调色；画不了 WebGL 时退回 2D 平移加慢推近。
   字幕用 2D 画在最上层。预览和导出用的是同一个函数，所以存出来的视频跟预览一样。 */
(function (root) {
  "use strict";
  const C = root.FFCore;

  const VS = `#version 300 es
in vec2 a;
uniform vec4 u_rect;   // 照片框：x,y,w,h（像素，左上为原点）
uniform vec2 u_frame;
out vec2 v_uv;
void main(){
  v_uv = a;
  vec2 p = u_rect.xy + a * u_rect.zw;
  vec2 clip = vec2(p.x / u_frame.x * 2.0 - 1.0, 1.0 - p.y / u_frame.y * 2.0);
  gl_Position = vec4(clip, 0.0, 1.0);
}`;

  // 照片：在深度图上一步步找交点（近处移得多、能挡住后面），再调色、暗角、颗粒
  const FS = `#version 300 es
precision highp float;
in vec2 v_uv;
uniform sampler2D u_img;
uniform sampler2D u_depth;
uniform vec4 u_win;     // 可见窗口：中心 cx,cy，宽 w，高 h（照片坐标 0..1）
uniform vec2 u_shift;   // 立体位移（照片坐标）
uniform float u_dolly;  // 往里走的感觉：近处比远处放大得多
uniform float u_focal;  // 不动的那一层深度
uniform float u_alpha;
uniform float u_fade;
uniform float u_bg;     // 1 = 背后的虚化层
uniform float u_seed;
uniform vec4 u_rect;
uniform vec4 u_stage;   // 照片框位置（给背景层画阴影用）
uniform vec2 u_frame;
uniform float u_radius;
uniform float u_hasDepth;
out vec4 o;
float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
void main(){
  vec2 base = vec2(u_win.x - u_win.z * 0.5, u_win.y - u_win.w * 0.5) + v_uv * u_win.zw;
  vec2 uv = base;
  if (u_bg < 0.5 && u_hasDepth > 0.5) {
    vec2 toC = (base - u_win.xy);
    const int N = 28;
    vec2 hit = base;
    float prevLayer = 1.0; float prevD = 0.0; vec2 prevP = base;
    for (int i = 0; i <= N; i++) {
      float layer = 1.0 - float(i) / float(N);
      vec2 off = (u_shift + toC * u_dolly) * (layer - u_focal);
      vec2 p = base - off;
      float d = texture(u_depth, p).r;
      if (d >= layer) {
        // 在上一步和这一步之间插值，边缘不起台阶
        float a0 = prevD - prevLayer, a1 = d - layer;
        float k = i == 0 ? 1.0 : clamp(-a0 / (a1 - a0 + 1e-5), 0.0, 1.0);
        hit = mix(prevP, p, k);
        break;
      }
      prevLayer = layer; prevD = d; prevP = p; hit = p;
    }
    uv = hit;
  }
  vec3 c = texture(u_img, clamp(uv, 0.0005, 0.9995)).rgb;
  // 调色：轻微暖调、提一点暗部、柔一点高光
  c = pow(c, vec3(0.96));
  c = mix(c, c * vec3(1.05, 1.0, 0.92) + vec3(0.012, 0.008, 0.0), 0.7);
  c = c / (1.0 + 0.08 * c);
  float l = dot(c, vec3(0.299, 0.587, 0.114));
  c = mix(vec3(l), c, 0.94);
  vec2 fc = vec2(gl_FragCoord.x, u_frame.y - gl_FragCoord.y);
  if (u_bg > 0.5) {
    c *= 0.42;
    // 照片框四周的一圈柔和阴影
    vec2 q = abs(fc - (u_stage.xy + u_stage.zw * 0.5)) - u_stage.zw * 0.5;
    float dist = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0);
    c *= mix(0.55, 1.0, smoothstep(0.0, u_frame.x * 0.06, dist));
  }
  // 暗角
  vec2 n = fc / u_frame - 0.5;
  n.x *= u_frame.x / u_frame.y;
  c *= 1.0 - 0.32 * smoothstep(0.35, 0.95, length(n) * 1.25);
  // 颗粒
  c += (hash(fc + u_seed) - 0.5) * 0.035;
  float a = u_alpha;
  if (u_bg < 0.5 && u_radius > 0.0) {
    vec2 q = abs(v_uv - 0.5) * u_rect.zw - (u_rect.zw * 0.5 - u_radius);
    float dist = length(max(q, 0.0)) - u_radius;
    a *= 1.0 - smoothstep(-1.0, 1.0, dist);
  }
  o = vec4(c * u_fade * a, a);
}`;

  function compile(gl, type, src) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    return s;
  }

  // 背景虚化图：小尺寸上模糊后再放大
  function blurred(bitmap) {
    const w = 160, h = Math.max(8, Math.round(160 * bitmap.height / bitmap.width));
    const c = document.createElement("canvas"); c.width = w; c.height = h;
    const x = c.getContext("2d");
    if ("filter" in x) { x.filter = "blur(6px) saturate(1.1)"; x.drawImage(bitmap, -12, -12, w + 24, h + 24); }
    else {
      const t = document.createElement("canvas"); t.width = 24; t.height = Math.max(4, Math.round(24 * h / w));
      t.getContext("2d").drawImage(bitmap, 0, 0, t.width, t.height);
      x.imageSmoothingQuality = "high"; x.drawImage(t, 0, 0, w, h);
    }
    return c;
  }

  function webglOK() {
    try { const c = document.createElement("canvas"); return !!c.getContext("webgl2"); } catch { return false; }
  }

  // 「怎么摆」：照片框放在哪、背后垫什么、字幕放在哪、字多大。
  // 镜头怎么动（core.cameraAt）、字怎么亮（drawCaption 里的时间部分）不在这里。换样子只改这里，或加一个新的 look。
  const LOOKS = {
    screen: {
      background: "blur",
      stage(W, H, aspect) { const r = C.stageRect(W, H, aspect, 0.3); r.radius = r.cover ? 0 : Math.round(W * 0.012); return r; },
      caption(W, H, stage, nLines, lh, fs) {
        if (stage.cover) return { top: H * (W < H ? 0.80 : 0.86) - nLines * lh, scrim: true };
        return { top: Math.min(H * 0.86 - nLines * lh, stage.y + stage.h + Math.max(fs * 1.4, (H - stage.y - stage.h) * 0.22)), scrim: false };
      },
      fontSize(W, H) { return Math.round(Math.min(W, H) * (W < H ? 0.062 : 0.05)); },
    },
  };

  class Renderer {
    constructor(out, opts) {
      this.look = LOOKS[(opts && opts.look) || "screen"] || LOOKS.screen;
      this.out = out;                       // 最终画布（2D），预览和导出都从这里拿画面
      this.ctx = out.getContext("2d", { alpha: false });
      this.mode = opts && opts.force2d ? "2d" : (webglOK() ? "webgl" : "2d");
      this.photos = [];
      if (this.mode === "webgl") {
        try { this.initGL(); } catch (e) { console.warn("webgl fallback", e); this.mode = "2d"; }
      }
    }
    initGL() {
      const c = document.createElement("canvas");
      const gl = c.getContext("webgl2", { premultipliedAlpha: true, preserveDrawingBuffer: true, antialias: false });
      if (!gl) throw new Error("no webgl2");
      this.glc = c; this.gl = gl;
      const p = gl.createProgram();
      gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, VS));
      gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, FS));
      gl.bindAttribLocation(p, 0, "a");
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
      this.prog = p;
      this.u = {};
      for (const n of ["u_rect", "u_frame", "u_img", "u_depth", "u_win", "u_shift", "u_dolly", "u_focal", "u_alpha", "u_fade", "u_bg", "u_seed", "u_radius", "u_hasDepth", "u_stage"])
        this.u[n] = gl.getUniformLocation(p, n);
      const buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      this.flatDepth = this.tex(new Uint8Array([128]), 1, 1, true);
    }
    tex(src, w, h, isDepth) {
      const gl = this.gl, t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      if (isDepth) gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, w, h, 0, gl.RED, gl.UNSIGNED_BYTE, src);
      else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, isDepth ? gl.LINEAR : gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      if (!isDepth) gl.generateMipmap(gl.TEXTURE_2D);
      return t;
    }
    // photos: [{bitmap, depth:{data,w,h}|null}]
    setPhotos(list) {
      const gl = this.gl;
      for (const p of this.photos) if (gl) { gl.deleteTexture(p.img); gl.deleteTexture(p.bgt); if (p.dep && p.dep !== this.flatDepth) gl.deleteTexture(p.dep); }
      this.photos = list.map(ph => {
        const bg = ph.bg || (ph.bg = blurred(ph.bitmap));
        const o = { src: ph, aspect: ph.bitmap.width / ph.bitmap.height, bg };
        if (gl) {
          o.img = this.tex(ph.bitmap);
          o.bgt = this.tex(bg);
          o.dep = ph.depth ? this.tex(ph.depth.data, ph.depth.w, ph.depth.h, true) : this.flatDepth;
          o.hasDepth = !!ph.depth;
          o.depthKey = ph.depth;
        }
        return o;
      });
    }
    refreshDepth() {
      if (!this.gl) return;
      for (const o of this.photos) {
        if (o.src.depth && o.depthKey !== o.src.depth) {
          o.dep = this.tex(o.src.depth.data, o.src.depth.w, o.src.depth.h, true);
          o.hasDepth = true; o.depthKey = o.src.depth;
        }
      }
    }
    resize(w, h) {
      if (this.out.width !== w || this.out.height !== h) { this.out.width = w; this.out.height = h; }
      if (this.glc && (this.glc.width !== w || this.glc.height !== h)) { this.glc.width = w; this.glc.height = h; }
    }

    // film: {segs, total, focus:[[{t,x,y}]], pages, words, lang, reduced, captionsOn}
    draw(t, film, frameNo) {
      const W = this.out.width, H = this.out.height, ctx = this.ctx;
      const fade = C.fadeAt(t, film.total);
      const at = C.photosAt(t, film.segs);
      const layers = [[at.a, 1]];
      if (at.b >= 0) layers.push([at.b, at.mix]);
      const band = 0;
      if (this.mode === "webgl") {
        const gl = this.gl;
        gl.viewport(0, 0, W, H);
        gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT);
        gl.useProgram(this.prog);
        gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        gl.uniform2f(this.u.u_frame, W, H);
        gl.uniform1f(this.u.u_seed, (frameNo || 0) % 97 * 1.37);
        for (const [i, alpha] of layers) this.drawPhotoGL(i, alpha, t, film, fade, band);
        ctx.drawImage(this.glc, 0, 0);
      } else {
        ctx.fillStyle = "#000"; ctx.fillRect(0, 0, W, H);
        for (const [i, alpha] of layers) this.drawPhoto2D(i, alpha, t, film, fade, band);
      }
      if (film.captionsOn !== false) this.drawCaption(t, film, fade);
    }
    layout(i) {
      const o = this.photos[i];
      if (!o) return { o: null, r: null };
      return { o, r: this.look.stage(this.out.width, this.out.height, o.aspect) };
    }
    camera(i, t, film, r) {
      const o = this.photos[i];
      return C.cameraAt(t, i, film.segs[i], film.focus ? film.focus[i] : [], r.w / r.h, o.aspect, film.reduced);
    }
    drawPhotoGL(i, alpha, t, film, fade, band) {
      const gl = this.gl, u = this.u;
      const { o, r } = this.layout(i, film, band);
      if (!o) return;
      const cam = this.camera(i, t, film, r);
      const W = this.out.width, H = this.out.height;
      // 背后的虚化层（铺满画面）
      if (!r.cover && this.look.background === "blur") {
        const fw = C.windowSize(W / H, o.aspect, 1.15 + 0.05 * cam.push);
        gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, o.bgt);
        gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.flatDepth);
        gl.uniform1i(u.u_img, 0); gl.uniform1i(u.u_depth, 1);
        gl.uniform4f(u.u_rect, 0, 0, W, H);
        gl.uniform4f(u.u_win, 0.5, 0.5, fw.w, fw.h);
        gl.uniform1f(u.u_bg, 1); gl.uniform1f(u.u_hasDepth, 0);
        gl.uniform2f(u.u_shift, 0, 0); gl.uniform1f(u.u_dolly, 0); gl.uniform1f(u.u_focal, 0.5);
        gl.uniform1f(u.u_alpha, alpha); gl.uniform1f(u.u_fade, fade); gl.uniform1f(u.u_radius, 0);
        gl.uniform4f(u.u_stage, r.x, r.y, r.w, r.h);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }
      const ws = C.windowSize(r.w / r.h, o.aspect, cam.zoom);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, o.img);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, o.dep);
      gl.uniform1i(u.u_img, 0); gl.uniform1i(u.u_depth, 1);
      gl.uniform4f(u.u_rect, r.x, r.y, r.w, r.h);
      gl.uniform4f(u.u_win, cam.cx, cam.cy, ws.w, ws.h);
      gl.uniform1f(u.u_bg, 0); gl.uniform1f(u.u_hasDepth, o.hasDepth ? 1 : 0);
      const amp = 0.022 * Math.min(ws.w, ws.h);
      gl.uniform2f(u.u_shift, cam.px * amp, cam.py * amp * 0.6);
      gl.uniform1f(u.u_dolly, film.reduced ? 0 : 0.05 + 0.05 * cam.push);
      gl.uniform1f(u.u_focal, 0.35);
      gl.uniform1f(u.u_alpha, alpha); gl.uniform1f(u.u_fade, fade);
      gl.uniform1f(u.u_radius, r.radius || 0);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    drawPhoto2D(i, alpha, t, film, fade, band) {
      const ctx = this.ctx;
      const { o, r } = this.layout(i, film, band);
      if (!o) return;
      const cam = this.camera(i, t, film, r);
      const W = this.out.width, H = this.out.height;
      const bm = o.src.bitmap;
      ctx.save();
      ctx.globalAlpha = alpha;
      if (!r.cover && this.look.background === "blur") {
        const fw = C.windowSize(W / H, o.aspect, 1.15 + 0.05 * cam.push);
        const bw = o.bg.width, bh = o.bg.height;
        ctx.filter = "none";
        ctx.drawImage(o.bg, (0.5 - fw.w / 2) * bw, (0.5 - fw.h / 2) * bh, fw.w * bw, fw.h * bh, 0, 0, W, H);
        ctx.fillStyle = "rgba(0,0,0,0.58)"; ctx.fillRect(0, 0, W, H);
      }
      const ws = C.windowSize(r.w / r.h, o.aspect, cam.zoom);
      const sx = (cam.cx - ws.w / 2) * bm.width, sy = (cam.cy - ws.h / 2) * bm.height;
      ctx.drawImage(bm, sx, sy, ws.w * bm.width, ws.h * bm.height, r.x, r.y, r.w, r.h);
      ctx.restore();
      // 暗角 + 淡入淡出
      if (alpha >= 1 || i === film.segs.length - 1) {
        const g = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.max(W, H) * 0.75);
        g.addColorStop(0, "rgba(0,0,0,0)"); g.addColorStop(1, "rgba(0,0,0,0.35)");
        ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      }
      if (fade < 1) { ctx.fillStyle = `rgba(0,0,0,${(1 - fade) * alpha})`; ctx.fillRect(0, 0, W, H); }
    }

    // 字幕：说到的字亮起来，正在说的字带一点暖色
    drawCaption(t, film, fade) {
      const pages = film.pages || [];
      const page = C.pageAt(t, pages);
      if (!page) return;
      const ctx = this.ctx, W = this.out.width, H = this.out.height;
      const words = film.words, lang = film.lang;
      const rtl = C.isRTL(lang), tight = C.noSpace(lang);
      const fs = this.look.fontSize(W, H);
      const lh = Math.round(fs * 1.42);
      const font = `600 ${fs}px ${fontFor(lang)}`;
      ctx.save();
      ctx.font = font;
      ctx.textBaseline = "alphabetic";
      ctx.direction = rtl ? "rtl" : "ltr";
      const space = tight ? 0 : ctx.measureText(" ").width;
      const appear = C.ease((t - (page.start - 0.12)) / 0.3) * C.ease((page.end - t) / 0.3);
      // 位置：照片框下方，或者铺满时放在下面
      const lay = this.layout(C.photosAt(t, film.segs).a);
      const r0 = lay.r || { cover: true, x: 0, y: 0, w: W, h: H };
      const nLines = page.lines.length;
      const place = this.look.caption(W, H, r0, nLines, lh, fs);
      const top = place.top;
      if (place.scrim) {
        const g = ctx.createLinearGradient(0, top - lh * 1.4, 0, H);
        g.addColorStop(0, "rgba(0,0,0,0)"); g.addColorStop(1, `rgba(0,0,0,${0.55 * appear * fade})`);
        ctx.fillStyle = g; ctx.fillRect(0, top - lh * 1.4, W, H - top + lh * 1.4);
      }
      ctx.shadowColor = "rgba(0,0,0,0.65)"; ctx.shadowBlur = fs * 0.35; ctx.shadowOffsetY = fs * 0.06;
      // 一页里各行用同一个字号：有一行太宽，整页一起缩小
      const measured = page.lines.map(line => {
        const ws = line.map(i => ({ i, w: words[i], width: ctx.measureText(words[i].text).width }));
        const total = ws.reduce((s, x, k) => s + x.width + (k && !(tight || x.w.join) ? space : 0), 0);
        return { ws, total };
      });
      const maxW = W * 0.88;
      const widest = Math.max(...measured.map(m => m.total));
      const scale = widest > maxW ? maxW / widest : 1;
      if (scale < 1) ctx.font = `600 ${Math.floor(fs * scale)}px ${fontFor(lang)}`;
      const sp = space * scale;
      measured.forEach(({ ws, total }, li) => {
        let x = rtl ? (W + total * scale) / 2 : (W - total * scale) / 2;
        const y = top + lh * (li + 1) - lh * 0.25;
        ctx.textAlign = rtl ? "right" : "left";
        ws.forEach((it, k) => {
          const wdt = it.width * scale;
          if (k && !(tight || it.w.join)) x += rtl ? -sp : sp;
          const s = it.w.start + C.LEAD, e = it.w.end + C.LEAD;
          const lit = C.clamp((t - s + 0.05) / Math.max(0.08, Math.min(0.35, e - s)), 0, 1);
          const now = t >= s - 0.02 && t < e + 0.12;
          const a = (0.5 + 0.5 * lit) * appear * fade;
          ctx.fillStyle = now ? `rgba(255,226,160,${a})` : `rgba(255,255,255,${a})`;
          ctx.fillText(it.w.text, x, y);
          x += rtl ? -wdt : wdt;
        });
      });
      ctx.restore();
    }
  }

  function fontFor(lang) {
    const b = C.baseLang(lang);
    const stacks = {
      zh: '"PingFang SC","Hiragino Sans GB","Microsoft YaHei","Noto Sans SC","Noto Sans CJK SC",sans-serif',
      ja: '"Hiragino Sans","Yu Gothic","Meiryo","Noto Sans JP","Noto Sans CJK JP",sans-serif',
      ko: '"Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR","Noto Sans CJK KR",sans-serif',
      ar: '"Geeza Pro","Segoe UI","Noto Naskh Arabic","Noto Sans Arabic",Tahoma,sans-serif',
      hi: '"Kohinoor Devanagari","Nirmala UI","Noto Sans Devanagari",Mangal,sans-serif',
    };
    if (lang === "zh-Hant") return '"PingFang TC","Microsoft JhengHei","Noto Sans TC",sans-serif';
    return stacks[b] || '"Segoe UI","Helvetica Neue",Roboto,"Noto Sans",Arial,sans-serif';
  }

  root.FFRender = { Renderer, webglOK, fontFor, LOOKS };
})(self);
