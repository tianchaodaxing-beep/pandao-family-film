/* 家庭短片 · 页面逻辑 */
(function () {
  "use strict";
  const C = FFCore, I = FFI18n, E = FFEngine, R = FFRender;
  const T = typeof FFStats !== "undefined" ? FFStats : null;
  const $ = id => document.getElementById(id);
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;

  const S = {
    lang: "en", speak: "en", photos: [], audio: null, typed: "", words: [], orient: "portrait",
    bgm: "warm-piano", bgmBuf: null, customBgmBuf: null, customBgmName: "", customBgmKey: 0,
    demo: false, exported: true, t: 0, playing: false, mix: null, mixKey: "", film: null, uid: 0,
    pendingLong: null, depthBusy: false, depthFailed: false, editIdx: -1, pinWord: -1, abort: null, exporting: false,
  };
  const BGM_LIST = [
    { id: "warm-piano", url: "bgm/warm-piano.mp3", key: "bgmWarm" },
    { id: "summer-guitar", url: "bgm/summer-guitar.mp3", key: "bgmGuitar" },
    { id: "quiet-memories", url: "bgm/quiet-memories.mp3", key: "bgmQuiet" },
    { id: "none", url: null, key: "bgmNone" },
  ];
  const tt = (k, v) => I.t(S.lang, k, v);

  /* ---------- 语言 ---------- */
  function initLang() {
    let q = null, saved = null;
    try { q = new URLSearchParams(location.search).get("lang"); } catch {}
    try { saved = localStorage.getItem("ff.lang"); } catch {}
    q = q && q.toLowerCase().split("-")[0];
    S.lang = I.L[q] ? q : I.L[saved] ? saved : I.pick(navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language]);
    S.speak = S.lang;
  }
  function setMsg(el, key, vars) {
    if (!el) return;
    if (!key) { el.hidden = true; delete el.dataset.msg; el.textContent = ""; return; }
    el.dataset.msg = JSON.stringify([key, vars || null]);
    el.textContent = tt(key, vars || undefined);
    el.hidden = false;
  }
  function applyLang() {
    const L = I.L[S.lang];
    document.documentElement.lang = L._html;
    document.documentElement.dir = L._dir;
    document.title = tt("pageTitle");
    const md = document.querySelector('meta[name="description"]'); if (md) md.content = tt("metaDesc");
    document.querySelectorAll("[data-t]").forEach(el => { el.textContent = tt(el.dataset.t); });
    document.querySelectorAll("[data-msg]").forEach(el => { const [k, v] = JSON.parse(el.dataset.msg); el.textContent = tt(k, v || undefined); });
    $("langName").textContent = L._name;
    $("typeText").placeholder = tt("typePh");
    $("seek").setAttribute("aria-label", tt("play"));
    $("preview").setAttribute("aria-label", tt("appName"));
    $("wordTime").setAttribute("aria-label", tt("editTime"));
    document.querySelector(".brand").setAttribute("aria-label", tt("appName"));
    $("langBtn").setAttribute("aria-label", tt("uiLang") + ": " + L._name);
    renderLangList();
    renderBgmSelect();
    renderThumbs();
    renderWords();
    updatePlayBtn();
    updateVoiceInfo();
    if (S.demo) { syncDemoLang(); }
  }
  function renderBgmSelect() {
    const sel = $("bgmSelect"); if (!sel) return;
    sel.innerHTML = "";
    for (const item of BGM_LIST) {
      const o = document.createElement("option");
      o.value = item.id; o.textContent = tt(item.key);
      sel.appendChild(o);
    }
    if (S.customBgmBuf) {
      const o = document.createElement("option");
      o.value = "custom";
      const shortName = S.customBgmName.length > 26 ? S.customBgmName.slice(0, 23) + "…" : S.customBgmName;
      o.textContent = tt("bgmCustom", { name: shortName });
      sel.appendChild(o);
    }
    sel.value = S.bgm;
  }
  async function ensureBgm() {
    if (S.bgm === "custom") { S.bgmBuf = S.customBgmBuf; return S.customBgmBuf; }
    const item = BGM_LIST.find(x => x.id === S.bgm);
    if (!item || !item.url) { S.bgmBuf = null; return null; }
    try {
      const buf = await E.loadBgm(item.url);
      if (S.bgm === item.id) S.bgmBuf = buf;
      return S.bgm === item.id ? buf : null;
    } catch (e) { console.warn("bgm", e); return null; }
  }
  async function setBgm(id) {
    if (id !== "custom" && !BGM_LIST.some(x => x.id === id)) return;
    if (id === "custom" && !S.customBgmBuf) return;
    const wasPlaying = S.playing;
    if (wasPlaying) pause();
    setMsg($("bgmErr"), null);
    S.bgm = id; S.bgmBuf = id === "custom" ? S.customBgmBuf : null; S.mix = null; S.mixKey = "";
    if ($("bgmSelect")) $("bgmSelect").value = id;
    await ensureBgm();
    if (S.film) await ensureMix();
    if (wasPlaying) play();
  }
  async function bgmFromFile(file) {
    setMsg($("bgmErr"), null);
    try {
      const buf = await E.decodeAudio(await file.arrayBuffer());
      if (!buf || !buf.duration) throw new Error("empty");
      S.customBgmBuf = buf;
      S.customBgmName = file.name || "audio";
      S.customBgmKey += 1;
      S.bgm = "custom";
      renderBgmSelect();
      await setBgm("custom");
    } catch (e) {
      console.warn("custom bgm", e);
      setMsg($("bgmErr"), "bgmBad");
    }
  }
  function renderLangList() {
    const ul = $("langList");
    ul.innerHTML = "";
    for (const code of I.ORDER) {
      const li = document.createElement("li");
      li.setAttribute("role", "option"); li.tabIndex = -1; li.dataset.code = code;
      li.setAttribute("aria-selected", code === S.lang ? "true" : "false");
      li.lang = I.L[code]._html; li.dir = I.L[code]._dir;
      li.textContent = I.L[code]._name;
      ul.appendChild(li);
    }
  }
  function toggleLang(open) {
    const ul = $("langList"), b = $("langBtn");
    const show = open === undefined ? ul.hidden : open;
    ul.hidden = !show; b.setAttribute("aria-expanded", show ? "true" : "false");
    if (show) { const cur = ul.querySelector('[aria-selected="true"]') || ul.firstChild; cur && cur.focus(); }
  }
  function setLang(code) {
    if (!I.L[code]) return;
    const changed = code !== S.lang;
    const followSpeak = S.speak === S.lang && !S.words.length && !S.audio;
    S.lang = code;
    try { localStorage.setItem("ff.lang", code); } catch {}
    try { const u = new URL(location.href); u.searchParams.set("lang", code); history.replaceState(null, "", u); } catch {}
    if (followSpeak) { S.speak = code; $("speakLang").value = code; }
    applyLang();
    toggleLang(false);
    $("langBtn").focus();
    if (changed) T && T.track("lang_switch", { lang: code });
  }

  /* ---------- 页面状态 ---------- */
  function currentStep() {
    if (!S.photos.length) return 1;
    if (!S.audio && !S.typed) return 2;
    if (!S.words.length) return S.audio ? 3 : 2;
    return 4;
  }
  function updateSteps() {
    const cur = currentStep();
    for (let k = 1; k <= 4; k++) $("step" + k).classList.toggle("current", k === cur);
    $("photoLbl").classList.toggle("primary", !S.photos.length);
    $("photoLbl").classList.toggle("secondary", !!S.photos.length);
    const ready = S.photos.length && S.words.length;
    $("saveBtn").disabled = !ready || S.exporting;
    $("barSave").disabled = !ready || S.exporting;
    $("stageEmpty").hidden = !!S.photos.length;
    $("dragHint").hidden = S.photos.length < 2;
    $("addMore").hidden = !S.photos.length || S.photos.length >= 10;
    $("asrBtn").hidden = !(S.audio && !S.words.length);
    $("noWords").hidden = !!S.words.length;
    $("demoChip").hidden = !S.demo;
  }

  /* ---------- 照片 ---------- */
  async function addFiles(files) {
    setMsg($("photoErr"), null);
    if (S.demo) clearDemo();
    let list = Array.from(files || []);
    const room = 10 - S.photos.length;
    if (list.length > room) { list = list.slice(0, Math.max(0, room)); setMsg($("photoErr"), "photoMax"); }
    const errs = [];
    let added = 0;
    for (const f of list) {
      try { const p = await E.loadPhoto(f); p.id = ++S.uid; S.photos.push(p); added++; }
      catch (e) { errs.push(e && e.code === "HEIC" ? ["heic", { name: f.name }] : ["photoBad", { name: f.name }]); }
    }
    if (added > 0) T && T.track("create_start", { lang: S.lang, m: "photo" });
    if (errs.length) setMsg($("photoErr"), errs[0][0], errs[0][1]);
    photosChanged();
    runDepth();
  }
  function photosChanged() {
    preview.setPhotos(S.photos);
    renderThumbs();
    rebuild();
  }
  async function runDepth() {
    if (S.depthBusy) return;
    if (preview.mode !== "webgl") { setMsg($("depthMsg"), "depthFlat"); return; }
    S.depthBusy = true;
    try {
      for (;;) {
        const todo = S.photos.filter(p => !p.depth);
        if (!todo.length) break;
        const p = todo[0];
        const n = S.photos.indexOf(p) + 1;
        setMsg($("depthMsg"), "depthWork", { n, m: S.photos.length });
        try {
          if (S.depthFailed) throw new Error("skip");
          const td = performance.now();
          p.depth = await E.estimateDepth(p.bitmap);
          console.info("depth", p.depth.model, Math.round(performance.now() - td) + "ms");
        } catch (e) {
          if (!S.depthFailed) console.warn("depth", e);
          S.depthFailed = true;
          p.depth = E.guessDepth();
        }
        preview.refreshDepth();
        if (!S.playing) drawNow();
      }
      setMsg($("depthMsg"), S.depthFailed ? "depthFlat" : null);
    } finally { S.depthBusy = false; }
  }
  function removePhoto(i) {
    const [p] = S.photos.splice(i, 1);
    if (p && p.thumb && p.thumb.startsWith("blob:")) URL.revokeObjectURL(p.thumb);
    S.words.forEach(w => { if (w.pin && w.pin.photo === (p && p.id)) delete w.pin; });
    photosChanged();
  }
  function movePhoto(from, to) {
    if (to < 0 || to >= S.photos.length || from === to) return;
    const [p] = S.photos.splice(from, 1);
    S.photos.splice(to, 0, p);
    photosChanged();
    const el = $("thumbs").children[to]; el && el.focus();
  }
  function renderThumbs() {
    const ol = $("thumbs");
    ol.innerHTML = "";
    const segs = S.film ? S.film.segs : [];
    const curIdx = segs.length ? C.photosAt(S.t, segs).a : -1;
    S.photos.forEach((p, i) => {
      const li = document.createElement("li");
      li.className = "thumb" + (i === curIdx ? " on" : "");
      li.tabIndex = 0;
      li.dataset.i = i;
      li.setAttribute("aria-label", tt("photoN", { n: i + 1 }));
      const img = document.createElement("img"); img.src = p.thumb; img.alt = ""; img.draggable = false;
      const del = document.createElement("button");
      del.type = "button"; del.className = "thumb-del"; del.setAttribute("aria-label", tt("photoDel"));
      del.innerHTML = '<svg class="ico sm"><use href="#i-x"/></svg>';
      del.addEventListener("click", ev => { ev.stopPropagation(); removePhoto(i); });
      const num = document.createElement("span"); num.className = "thumb-n"; num.textContent = i + 1;
      li.append(img, num, del);
      ol.appendChild(li);
    });
  }
  // 拖动换顺序（手指、鼠标都行）；键盘用左右方向键
  function setupThumbDrag() {
    const ol = $("thumbs");
    let drag = null;
    ol.addEventListener("pointerdown", ev => {
      const li = ev.target.closest(".thumb");
      if (!li || ev.target.closest(".thumb-del")) return;
      drag = { li, from: +li.dataset.i, x0: ev.clientX, moved: false, id: ev.pointerId };
    });
    ol.addEventListener("pointermove", ev => {
      if (!drag || ev.pointerId !== drag.id) return;
      const dx = ev.clientX - drag.x0;
      if (!drag.moved && Math.abs(dx) < 8) return;
      if (!drag.moved) { drag.moved = true; drag.li.setPointerCapture(ev.pointerId); drag.li.classList.add("dragging"); }
      drag.li.style.transform = `translateX(${dx}px)`;
      ev.preventDefault();
    });
    const end = ev => {
      if (!drag || ev.pointerId !== drag.id) return;
      const d = drag; drag = null;
      if (!d.moved) { const i = d.from; if (S.film && S.film.segs[i]) seekTo(S.film.segs[i].start + 0.01); return; }
      d.li.style.transform = ""; d.li.classList.remove("dragging");
      const items = [...ol.children];
      let to = d.from;
      const x = ev.clientX;
      const centers = items.map(el => { const r = el.getBoundingClientRect(); return r.left + r.width / 2; });
      const rtl = document.documentElement.dir === "rtl";
      let best = Infinity;
      centers.forEach((c, k) => { const dd = Math.abs(c - x); if (dd < best) { best = dd; to = k; } });
      if (rtl && false) to = items.length - 1 - to;
      movePhoto(d.from, to);
    };
    ol.addEventListener("pointerup", end);
    ol.addEventListener("pointercancel", ev => { if (drag) { drag.li.style.transform = ""; drag.li.classList.remove("dragging"); drag = null; } });
    ol.addEventListener("keydown", ev => {
      const li = ev.target.closest(".thumb"); if (!li) return;
      const i = +li.dataset.i, rtl = document.documentElement.dir === "rtl";
      if (ev.key === "ArrowLeft") { movePhoto(i, rtl ? i + 1 : i - 1); ev.preventDefault(); }
      else if (ev.key === "ArrowRight") { movePhoto(i, rtl ? i - 1 : i + 1); ev.preventDefault(); }
      else if (ev.key === "Delete" || ev.key === "Backspace") { removePhoto(i); ev.preventDefault(); }
      else if (ev.key === "Enter" || ev.key === " ") { if (S.film && S.film.segs[i]) seekTo(S.film.segs[i].start + 0.01); ev.preventDefault(); }
    });
  }

  /* ---------- 声音 ---------- */
  function clearVoiceErr() { setMsg($("voiceErrText"), null); $("voiceErr").hidden = true; $("useFirst").hidden = true; }
  function voiceErr(key, vars, showUseFirst) {
    setMsg($("voiceErrText"), key, vars); $("voiceErr").hidden = false; $("useFirst").hidden = !showUseFirst;
  }
  async function audioFromFile(file) {
    clearVoiceErr();
    try {
      const buf = await E.decodeAudio(await file.arrayBuffer());
      useAudio(buf);
    } catch (e) { console.warn(e); voiceErr("audioBad"); }
  }
  function useAudio(buf, trimmedTo) {
    if (!trimmedTo && buf.duration > C.MAX_SECONDS + 0.3) {
      S.pendingLong = buf;
      voiceErr("tooLong", { len: C.fmtTime(buf.duration) }, true);
      return;
    }
    if (S.demo) clearDemo(true);
    S.audio = { buffer: buf, dur: Math.min(buf.duration, trimmedTo || buf.duration) };
    S.typed = ""; S.words = []; S.mix = null; S.mixKey = "";
    $("typeUI").hidden = true;
    updateVoiceInfo();
    drawWave();
    rebuild();
    showAsrNote();
    T && T.track("create_start", { lang: S.lang, m: trimmedTo !== undefined ? "record" : "audio" });
  }
  function updateVoiceInfo() {
    const el = $("voiceInfo");
    if (S.audio) setMsg(el, "voiceReady", { t: C.fmtTime(S.audio.dur) });
    else if (S.typed) setMsg(el, "voiceTyped");
    else setMsg(el, null);
  }
  let rec = null;
  async function startRec() {
    clearVoiceErr();
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || typeof MediaRecorder === "undefined") return voiceErr("micNone");
    let stream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }); }
    catch (e) {
      const n = e && e.name;
      let denied = n === "NotAllowedError" || n === "SecurityError" || n === "PermissionDeniedError";
      // 有的浏览器在根本没有麦克风时也报「不允许」：查一下设备列表再决定怎么说
      if (denied) {
        try { const ds = await navigator.mediaDevices.enumerateDevices(); if (!ds.some(d => d.kind === "audioinput")) denied = false; } catch {}
      }
      return voiceErr(denied ? "micDenied" : "micNone");
    }
    const mr = new MediaRecorder(stream);
    const parts = [];
    mr.ondataavailable = e => e.data && e.data.size && parts.push(e.data);
    const t0 = performance.now();
    rec = { mr, stream, parts, t0, timer: 0, auto: false };
    mr.onstop = async () => {
      clearInterval(rec.timer);
      stream.getTracks().forEach(t => t.stop());
      $("recUI").hidden = true; $("voiceBtns").hidden = false;
      const auto = rec.auto; rec = null;
      try {
        const blob = new Blob(parts, { type: mr.mimeType || "audio/webm" });
        const buf = await E.decodeAudio(await blob.arrayBuffer());
        useAudio(buf, Math.min(buf.duration, C.MAX_SECONDS));
        if (auto) voiceErr("recAuto");
      } catch (e) { voiceErr("audioBad"); }
    };
    mr.start(250);
    $("voiceBtns").hidden = true; $("recUI").hidden = false;
    const tick = () => {
      const s = (performance.now() - t0) / 1000;
      $("recTime").textContent = tt("recording", { t: C.fmtTime(s) }) + " / 3:00";
      if (s >= C.MAX_SECONDS && rec) { rec.auto = true; mr.stop(); }
    };
    tick(); rec.timer = setInterval(tick, 250);
    $("stopBtn").focus();
  }
  function setTyped(text, keepDemo) {
    const words = C.textToWords(text, S.speak);
    if (!words.length) { voiceErr("needWords"); return; }
    if (S.demo && !keepDemo) clearDemo(true);
    // 保留原来词上的「镜头看哪里」（同一个位置的词）
    const old = S.words;
    S.typed = text; S.audio = null; S.mix = null; S.mixKey = "";
    S.words = words;
    old.forEach((w, i) => { if (w.pin && S.words[i]) S.words[i].pin = w.pin; });
    clearVoiceErr();
    updateVoiceInfo(); drawWave(); renderWords(); rebuild();
    if (!keepDemo) T && T.track("create_start", { lang: S.lang, m: "type" });
  }

  /* ---------- 字幕 ---------- */
  async function showAsrNote() {
    const sp = E.SPEECH[S.speak] || E.SPEECH.en;
    const cached = await E.isCached("models/asr/" + sp.file + ".gz");
    const name = (I.SPOKEN.find(x => x[0] === S.speak) || [0, S.speak])[1];
    if (cached || !S.audio) setMsg($("asrNote"), null); else setMsg($("asrNote"), "asrFirst", { lang: name, mb: sp.mb });
    updateSteps();
  }
  async function runAsr() {
    if (!S.audio) return;
    setMsg($("asrErr"), null);
    $("asrBtn").disabled = true;
    $("asrProg").hidden = false;
    const bar = $("asrBar"), lbl = $("asrLbl");
    try {
      const pcm = await E.toPcm16k(S.audio.buffer, S.audio.dur);
      const words = await E.transcribe(pcm, S.speak, (stage, f) => {
        bar.style.width = Math.round((stage === "download" ? f * 0.7 : stage === "load" ? 0.75 : 0.75 + 0.25 * f) * 100) + "%";
        setMsg(lbl, stage === "download" ? "asrDl" : stage === "load" ? "asrLoad" : "asrListen", { p: Math.round(f * 100) });
      });
      if (!words.length) { setMsg($("asrErr"), "asrEmpty"); }
      else { S.words = words; renderWords(); rebuild(); }
      setMsg($("asrNote"), null);
    } catch (e) {
      console.warn(e);
      setMsg($("asrErr"), "asrErr", { msg: String(e && e.message || e) });
    } finally {
      $("asrBtn").disabled = false; $("asrProg").hidden = true; bar.style.width = "0";
      updateSteps();
    }
  }
  function renderWords() {
    const box = $("words");
    box.innerHTML = "";
    box.hidden = !S.words.length;
    box.dir = C.isRTL(S.speak) ? "rtl" : "ltr";
    box.lang = S.speak;
    box.classList.toggle("tight", C.noSpace(S.speak));
    S.words.forEach((w, i) => {
      const b = document.createElement("button");
      b.type = "button"; b.className = "word" + (w.pin ? " pinned" : "") + (i && w.join && !C.noSpace(S.speak) ? " j" : ""); b.dataset.i = i;
      b.textContent = w.text;
      if (w.pin) { const s = document.createElementNS("http://www.w3.org/2000/svg", "svg"); s.setAttribute("class", "ico pin-ico"); s.innerHTML = '<use href="#i-pin"/>'; b.prepend(s); }
      box.appendChild(b);
    });
    const n = S.words.filter(w => w.pin).length;
    if (n) setMsg($("pinCount"), "pins", { n }); else setMsg($("pinCount"), null);
    updateSteps();
  }
  function highlightWord() {
    const box = $("words"); if (box.hidden) return;
    const t = S.t - C.LEAD;
    let cur = -1;
    for (let i = 0; i < S.words.length; i++) if (t >= S.words[i].start - 0.02 && t < S.words[i].end + 0.12) { cur = i; break; }
    const prev = box.querySelector(".word.now");
    if (prev && +prev.dataset.i !== cur) prev.classList.remove("now");
    if (cur >= 0 && box.children[cur]) box.children[cur].classList.add("now");
  }

  /* 改字面板 */
  function openSheet(i) {
    const w = S.words[i]; if (!w) return;
    S.editIdx = i;
    pause();
    $("wordInput").value = w.text;
    $("wordInput").dir = C.isRTL(S.speak) ? "rtl" : "ltr";
    const total = S.film ? S.film.total : 180;
    $("wordTime").max = Math.max(1, total).toFixed(2);
    $("wordTime").value = w.start;
    updateSheet();
    $("sheet").hidden = false;
    seekTo(w.start + C.LEAD);
    $("wordInput").focus();
  }
  function updateSheet() {
    const w = S.words[S.editIdx]; if (!w) return;
    $("wordTimeLbl").textContent = (w.start + C.LEAD).toFixed(1) + " s";
    $("pinDel").hidden = !w.pin;
    $("pinBtnLbl").textContent = tt(w.pin ? "pinMove" : "pin");
    if (w.pin) setMsg($("pinTip"), "pinTip", { w: w.text }); else setMsg($("pinTip"), null);
  }
  function closeSheet() {
    $("sheet").hidden = true;
    const b = $("words").children[S.editIdx];
    S.editIdx = -1;
    b && b.focus();
  }
  function shiftWord(i, newStart) {
    const w = S.words[i];
    const prev = S.words[i - 1], next = S.words[i + 1];
    const lo = prev ? prev.start + 0.02 : 0, hi = next ? next.start - 0.02 : (S.film ? S.film.total - C.LEAD - C.TAIL : 180);
    const s = C.clamp(newStart, lo, Math.max(lo, hi));
    const dur = w.end - w.start;
    w.start = +s.toFixed(3); w.end = +Math.min(s + dur, next ? next.start : s + dur).toFixed(3);
    if (w.end <= w.start) w.end = +(w.start + 0.05).toFixed(3);
    $("wordTime").value = w.start;
    updateSheet(); rebuild(); seekTo(w.start + C.LEAD);
  }
  function saveWord() {
    const i = S.editIdx, w = S.words[i]; if (!w) return;
    const v = $("wordInput").value.trim();
    if (!v) return deleteWord();
    w.text = v;
    renderWords(); rebuild(); closeSheet();
  }
  function deleteWord() {
    const i = S.editIdx; if (i < 0) return;
    S.words.splice(i, 1);
    $("sheet").hidden = true; S.editIdx = -1;
    renderWords(); rebuild();
  }

  /* 「说到哪里，看到哪里」：点照片上的位置 */
  function photoIndexAt(t) {
    if (!S.film) return 0;
    const i = S.film.segs.findIndex(s => t >= s.start && t < s.end);
    return i < 0 ? S.film.segs.length - 1 : i;
  }
  function startPin() {
    const i = S.editIdx, w = S.words[i]; if (!w || !S.photos.length) return;
    S.pinWord = i;
    $("sheet").hidden = true;
    const pi = photoIndexAt(w.start + C.LEAD);
    S.pinPhoto = pi;
    S.pinCursor = w.pin && w.pin.photo === S.photos[pi].id ? { x: w.pin.x, y: w.pin.y } : { x: 0.5, y: 0.5 };
    $("pinLayer").hidden = false;
    drawPinCanvas();
    $("stage").scrollIntoView({ block: "center", behavior: reducedMotion ? "auto" : "smooth" });
    $("pinCanvas").focus();
  }
  function drawPinCanvas() {
    const cv = $("pinCanvas"), box = cv.parentElement;
    const p = S.photos[S.pinPhoto]; if (!p) return;
    const bw = box.clientWidth, bh = box.clientHeight, a = p.bitmap.width / p.bitmap.height;
    let w = bw, h = bw / a; if (h > bh) { h = bh; w = bh * a; }
    const dpr = Math.min(2, devicePixelRatio || 1);
    cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
    cv.style.width = w + "px"; cv.style.height = h + "px";
    const x = cv.getContext("2d");
    x.drawImage(p.bitmap, 0, 0, cv.width, cv.height);
    // 已经点过的位置
    S.words.forEach((ww, k) => {
      if (!ww.pin || ww.pin.photo !== p.id || k === S.pinWord) return;
      dot(x, ww.pin.x * cv.width, ww.pin.y * cv.height, dpr, "rgba(255,255,255,0.85)");
    });
    if (S.pinCursor) dot(x, S.pinCursor.x * cv.width, S.pinCursor.y * cv.height, dpr, "#ffcf5a", true);
  }
  function dot(x, cx, cy, dpr, color, ring) {
    x.save();
    x.beginPath(); x.arc(cx, cy, 10 * dpr, 0, Math.PI * 2);
    x.fillStyle = color; x.shadowColor = "rgba(0,0,0,.6)"; x.shadowBlur = 6 * dpr; x.fill();
    if (ring) { x.lineWidth = 3 * dpr; x.strokeStyle = "#fff"; x.stroke(); x.beginPath(); x.arc(cx, cy, 26 * dpr, 0, Math.PI * 2); x.lineWidth = 2 * dpr; x.strokeStyle = "rgba(255,207,90,.9)"; x.stroke(); }
    x.restore();
  }
  function placePin(x, y) {
    const w = S.words[S.pinWord], p = S.photos[S.pinPhoto];
    if (!w || !p) return;
    w.pin = { x: C.clamp(x, 0, 1), y: C.clamp(y, 0, 1), photo: p.id };
    $("pinLayer").hidden = true;
    const i = S.pinWord; S.pinWord = -1;
    renderWords(); rebuild();
    S.editIdx = i; $("sheet").hidden = false; updateSheet();
    // 从推近前一点开始放，让人看到镜头推过去
    seekTo(Math.max(0, w.start + C.LEAD - C.FOCUS_MOVE - 0.4));
    $("pinBtn").focus();
  }
  function setupPin() {
    const cv = $("pinCanvas");
    cv.tabIndex = 0;
    cv.addEventListener("click", ev => {
      const r = cv.getBoundingClientRect();
      placePin((ev.clientX - r.left) / r.width, (ev.clientY - r.top) / r.height);
    });
    cv.addEventListener("keydown", ev => {
      const c = S.pinCursor || { x: 0.5, y: 0.5 }, d = ev.shiftKey ? 0.1 : 0.03;
      if (ev.key === "ArrowLeft") c.x = C.clamp(c.x - d, 0, 1);
      else if (ev.key === "ArrowRight") c.x = C.clamp(c.x + d, 0, 1);
      else if (ev.key === "ArrowUp") c.y = C.clamp(c.y - d, 0, 1);
      else if (ev.key === "ArrowDown") c.y = C.clamp(c.y + d, 0, 1);
      else if (ev.key === "Enter" || ev.key === " ") { placePin(c.x, c.y); ev.preventDefault(); return; }
      else if (ev.key === "Escape") { cancelPin(); return; }
      else return;
      ev.preventDefault(); S.pinCursor = c; drawPinCanvas();
    });
    $("pinCancel").addEventListener("click", cancelPin);
  }
  function cancelPin() {
    $("pinLayer").hidden = true;
    const i = S.pinWord; S.pinWord = -1;
    if (i >= 0) { S.editIdx = i; $("sheet").hidden = false; updateSheet(); $("pinBtn").focus(); }
  }

  /* ---------- 成片计算与预览 ---------- */
  const preview = new R.Renderer($("preview"));
  function pinsFor(segs) {
    const pins = {};
    S.words.forEach((w, i) => {
      if (!w.pin) return;
      const pi = S.photos.findIndex(p => p.id === w.pin.photo);
      const t = w.start + C.LEAD;
      const at = segs.findIndex(s => t >= s.start && t < s.end);
      if (pi >= 0 && (at === pi || (at < 0 && pi === segs.length - 1))) pins[i] = w.pin;
    });
    return pins;
  }
  function makeFilm() {
    if (!S.photos.length) return null;
    const words = S.words;
    const total = C.filmDuration(S.audio ? S.audio.dur : 0, words, S.photos.length);
    const segs = C.allocatePhotos(S.photos.length, total, words);
    const focus = C.focusKeys(pinsFor(segs), words, segs);
    const pages = C.buildCaptions(words, S.speak);
    return { total, segs, focus, pages, words, lang: S.speak, reduced: false };
  }
  function rebuild() {
    S.film = makeFilm();
    S.exported = S.demo ? true : false;
    if (!S.photos.length && !S.audio && !S.typed) S.exported = true;
    $("saveDone").hidden = true; setMsg($("saveNote"), null); setMsg($("saveErr"), null);
    if (S.film) S.t = Math.min(S.t, S.film.total);
    // 停着的时候不停在全黑的第一帧
    if (S.film && !S.playing && S.t === 0) S.t = Math.min(C.FADE_IN + 0.2, S.film.total);
    sizeStage();
    drawNow();
    updateSteps();
    updateTime();
    if ((S.audio || S.bgm !== "none") && S.film) ensureMix();
  }
  async function ensureMix() {
    const bgmBuf = S.bgm !== "none" ? (S.bgmBuf || await ensureBgm()) : null;
    if (!S.audio && !bgmBuf) { S.mix = null; S.mixKey = ""; return null; }
    const key = [S.audio ? S.audio.dur.toFixed(3) : "0", S.film.total.toFixed(3), S.bgm, S.bgm === "custom" ? S.customBgmKey : 0, bgmBuf ? 1 : 0].join("|");
    if (S.mixKey === key && S.mix) return S.mix;
    S.mixKey = key;
    const mix = await E.filmAudio(S.audio ? S.audio.buffer : null, S.film.total, S.audio ? S.audio.dur : 0, bgmBuf);
    if (S.mixKey === key) S.mix = mix;
    return mix;
  }
  function sizeStage() {
    const st = $("stage"), land = S.orient === "landscape";
    st.classList.toggle("portrait", !land); st.classList.toggle("landscape", land);
    const [w, h] = land ? [960, 540] : [540, 960];
    preview.resize(w, h);
  }
  function drawNow() {
    if (!S.film) { const c = $("preview").getContext("2d"); c.fillStyle = "#10241b"; c.fillRect(0, 0, $("preview").width, $("preview").height); return; }
    preview.draw(S.t, S.film, Math.round(S.t * 30));
    highlightWord();
    drawWaveProgress();
    markThumb();
  }
  function markThumb() {
    if (!S.film) return;
    const a = C.photosAt(S.t, S.film.segs).a;
    [...$("thumbs").children].forEach((li, i) => li.classList.toggle("on", i === a));
  }
  function updateTime() {
    const total = S.film ? S.film.total : 0;
    $("timeLbl").textContent = `${C.fmtTime(S.t)} / ${C.fmtTime(total)}`;
    $("seek").value = total ? Math.round(S.t / total * 1000) : 0;
  }
  let src = null, raf = 0, t0 = 0, clock = null;
  async function play() {
    if (!S.film || S.playing) return;
    if (S.t >= S.film.total - 0.05) S.t = 0;
    S.playing = true; updatePlayBtn();
    const ctx = E.audioCtx();
    try { if (ctx.state === "suspended") await ctx.resume(); } catch {}
    if (S.audio || S.bgm !== "none") {
      const mix = await ensureMix();
      if (!S.playing) return;
      if (mix) {
        src = ctx.createBufferSource(); src.buffer = mix; src.connect(ctx.destination);
        src.start(0, S.t);
        t0 = ctx.currentTime - S.t; clock = () => ctx.currentTime - t0;
      } else { t0 = performance.now() / 1000 - S.t; clock = () => performance.now() / 1000 - t0; }
    } else { t0 = performance.now() / 1000 - S.t; clock = () => performance.now() / 1000 - t0; }
    const loop = () => {
      if (!S.playing) return;
      S.t = clock();
      if (S.t >= S.film.total) { pause(); S.t = Math.min(C.FADE_IN + 0.2, S.film.total); drawNow(); updateTime(); return; }
      drawNow(); updateTime();
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
  }
  function pause() {
    if (!S.playing) return;
    S.playing = false; cancelAnimationFrame(raf);
    if (src) { try { src.stop(); } catch {} src.disconnect(); src = null; }
    updatePlayBtn();
  }
  function seekTo(t) {
    const was = S.playing; pause();
    S.t = C.clamp(t, 0, S.film ? S.film.total : 0);
    drawNow(); updateTime();
    if (was) play();
  }
  function updatePlayBtn() {
    const b = $("playBtn");
    b.querySelector("use").setAttribute("href", S.playing ? "#i-pause" : "#i-play");
    b.querySelector(".sr").textContent = tt(S.playing ? "pause" : "play");
    b.setAttribute("aria-label", tt(S.playing ? "pause" : "play"));
  }

  /* 波形 */
  let peaks = null;
  function drawWave() {
    peaks = null;
    if (S.audio) {
      const d = S.audio.buffer.getChannelData(0), n = 160, len = Math.floor(Math.min(d.length, S.audio.dur * S.audio.buffer.sampleRate) / n);
      peaks = new Float32Array(n);
      let mx = 1e-4;
      for (let i = 0; i < n; i++) { let m = 0; for (let k = i * len; k < (i + 1) * len; k += 16) m = Math.max(m, Math.abs(d[k])); peaks[i] = m; mx = Math.max(mx, m); }
      for (let i = 0; i < n; i++) peaks[i] = Math.sqrt(peaks[i] / mx);
    }
    drawWaveProgress();
  }
  function drawWaveProgress() {
    const cv = $("wave"), x = cv.getContext("2d"), W = cv.width, H = cv.height;
    x.clearRect(0, 0, W, H);
    const total = S.film ? S.film.total : 1;
    const rtl = document.documentElement.dir === "rtl";
    if (!peaks) {
      x.fillStyle = "#b9dcc9";
      for (let i = 0; i < 80; i++) x.fillRect(i * W / 80 + 2, H / 2 - 2, W / 80 - 5, 4);
      return;
    }
    const n = peaks.length, bw = W / n;
    const pos = S.audio ? (S.t - C.LEAD) / S.audio.dur : 0;
    for (let i = 0; i < n; i++) {
      const h = Math.max(4, peaks[i] * (H - 8));
      const k = rtl ? n - 1 - i : i;
      x.fillStyle = i / n < pos ? "#1f7a55" : "#a9d6bf";
      x.fillRect(k * bw + 1, (H - h) / 2, Math.max(1, bw - 2.5), h);
    }
  }

  /* ---------- 示例 ---------- */
  const DEMO = [
    { img: "demo/1.jpg", depth: "demo/1-depth.png", pin: { x: 0.48, y: 0.56 } },
    { img: "demo/2.jpg", depth: "demo/2-depth.png", pin: { x: 0.48, y: 0.48 } },
    { img: "demo/3.jpg", depth: "demo/3-depth.png", pin: { x: 0.50, y: 0.50 } },
  ];
  const DEMO_VOICE_ZH = { audio: "demo/voice-zh.mp3", words: "demo/words-zh.json" };
  let demoVoiceCache = null;
  async function loadDepthPng(url) {
    const bm = await createImageBitmap(await (await fetch(url)).blob());
    const c = document.createElement("canvas"); c.width = bm.width; c.height = bm.height;
    const x = c.getContext("2d", { willReadFrequently: true }); x.drawImage(bm, 0, 0);
    const px = x.getImageData(0, 0, c.width, c.height).data, d = new Uint8Array(c.width * c.height);
    for (let i = 0; i < d.length; i++) d[i] = px[i * 4];
    return { data: d, w: c.width, h: c.height, model: "demo" };
  }
  async function getDemoVoiceZh() {
    if (demoVoiceCache) return demoVoiceCache;
    const [ab, words] = await Promise.all([
      fetch(DEMO_VOICE_ZH.audio).then(r => { if (!r.ok) throw new Error("audio"); return r.arrayBuffer(); }),
      fetch(DEMO_VOICE_ZH.words).then(r => { if (!r.ok) throw new Error("words"); return r.json(); }),
    ]);
    const buffer = await E.decodeAudio(ab);
    demoVoiceCache = { buffer, dur: buffer.duration, words };
    return demoVoiceCache;
  }
  async function applyDemoVoiceZh() {
    try {
      const v = await getDemoVoiceZh();
      if (!S.demo || S.lang !== "zh") return false;
      S.audio = { buffer: v.buffer, dur: v.dur, demo: true };
      S.typed = "";
      S.words = v.words.map(w => ({ ...w }));
      S.mix = null; S.mixKey = "";
      clearVoiceErr();
      addDemoPin();
      updateVoiceInfo(); drawWave(); renderWords(); rebuild();
      return true;
    } catch (e) {
      console.warn("demo voice", e);
      if (S.demo && S.lang === "zh") { setTyped(tt("demoText"), true); addDemoPin(); }
      return false;
    }
  }
  function syncDemoLang() {
    pause();
    S.speak = S.lang; $("speakLang").value = S.speak;
    if (S.lang === "zh") { applyDemoVoiceZh(); }
    else {
      if (S.audio && S.audio.demo) { S.audio = null; S.mix = null; S.mixKey = ""; }
      setTyped(tt("demoText"), true);
      addDemoPin();
      renderWords(); rebuild();
    }
  }
  async function loadDemo() {
    pause();
    clearAll();
    $("demoBtn").disabled = true;
    try {
      for (const d of DEMO) {
        const blob = await (await fetch(d.img)).blob();
        const p = await E.loadPhoto(new File([blob], d.img.split("/").pop(), { type: "image/jpeg" }));
        p.id = ++S.uid; p.demo = true;
        try { p.depth = await loadDepthPng(d.depth); } catch { p.depth = null; }
        S.photos.push(p);
      }
      S.demo = true;
      S.speak = S.lang; $("speakLang").value = S.speak;
      if (S.bgm === "none") { S.bgm = "warm-piano"; if ($("bgmSelect")) $("bgmSelect").value = S.bgm; }
      preview.setPhotos(S.photos);
      await ensureBgm();
      if (S.lang === "zh") {
        await applyDemoVoiceZh();
      } else {
        setTyped(tt("demoText"), true);
        addDemoPin();
      }
      renderThumbs(); renderWords(); rebuild();
      S.t = 0; drawNow();
      runDepth();
      T && T.track("create_start", { lang: S.lang, m: "demo" });
      $("stage").scrollIntoView({ block: "center", behavior: reducedMotion ? "auto" : "smooth" });
      if (!reducedMotion) play();
    } finally { $("demoBtn").disabled = false; }
  }
  function addDemoPin() {
    const film = makeFilm(); if (!film) return;
    // 在第二张照片上挑一个词：说到它时镜头推向爷爷递西瓜的手与笑脸
    const seg = film.segs[1] || film.segs[0];
    let best = -1;
    S.words.forEach((w, i) => { const t = w.start + C.LEAD; if (best < 0 && t > seg.start + C.FOCUS_MOVE + 0.6 && t < seg.end - 0.6) best = i; });
    if (best < 0) return;
    const pi = film.segs.indexOf(seg);
    S.words[best].pin = { ...DEMO[pi].pin, photo: S.photos[pi].id };
  }
  function clearDemo(keepVoice) {
    if (!S.demo) return;
    S.demo = false;
    S.photos = S.photos.filter(p => !p.demo);
    if (!keepVoice) {
      if (S.audio && S.audio.demo) { S.audio = null; S.mix = null; S.mixKey = ""; }
      S.typed = ""; S.words = [];
    } else if (S.typed || (S.audio && S.audio.demo)) {
      if (S.audio && S.audio.demo) { S.audio = null; S.mix = null; S.mixKey = ""; }
      S.typed = ""; S.words = [];
    }
    preview.setPhotos(S.photos);
    renderThumbs(); renderWords(); updateVoiceInfo(); drawWave();
  }
  function clearAll() {
    S.photos = []; S.audio = null; S.typed = ""; S.words = []; S.mix = null; S.mixKey = ""; S.t = 0; S.demo = false;
    preview.setPhotos([]);
    renderThumbs(); renderWords(); updateVoiceInfo(); drawWave(); clearVoiceErr();
  }

  /* ---------- 存成视频 ---------- */
  async function exportFilm() {
    if (!S.photos.length) { setMsg($("saveErr"), "needPhoto"); return; }
    if (!S.words.length) { setMsg($("saveErr"), "needWords"); return; }
    pause();
    const land = S.orient === "landscape";
    const [W, H] = land ? [1920, 1080] : [1080, 1920];
    const canvas = $("exportCanvas");
    const r = new R.Renderer(canvas, { force2d: preview.mode !== "webgl" });
    r.resize(W, H);
    r.setPhotos(S.photos);
    const film = makeFilm();
    S.exporting = true; updateSteps();
    setMsg($("saveErr"), null); setMsg($("saveNote"), null); $("saveDone").hidden = true;
    $("saveProg").hidden = false; $("saveBtn").hidden = true;
    const bar = $("saveBar"), lbl = $("saveLbl");
    const prog = f => { bar.style.width = Math.round(f * 100) + "%"; setMsg(lbl, "saving", { p: Math.round(f * 100) }); };
    prog(0);
    S.abort = new AbortController();
    try {
      const bgmBuf = S.bgm !== "none" ? (S.bgmBuf || await ensureBgm()) : null;
      const mix = (S.audio || bgmBuf) ? await E.filmAudio(S.audio ? S.audio.buffer : null, film.total, S.audio ? S.audio.dur : 0, bgmBuf) : null;
      const args = { canvas, w: W, h: H, fps: 30, total: film.total, draw: (t, n) => r.draw(t, film, n), audio: mix, onProgress: prog, signal: S.abort.signal };
      let out;
      if (await E.canWebCodecs(W, H, 30, !!mix)) out = await E.exportWebCodecs(args);
      else { setMsg($("saveNote"), "slowRec", { t: C.fmtTime(film.total) }); out = await E.exportRecorder(args); }
      const name = C.fileName(new Date(), W, H, out.mime);
      const link = $("dlLink");
      if (link.href && link.href.startsWith("blob:")) URL.revokeObjectURL(link.href);
      link.href = URL.createObjectURL(out.blob); link.download = name;
      link.dataset.mime = out.mime; link.dataset.codec = out.vcodec || ""; link.dataset.acodec = out.acodec || "";
      setMsg($("savedLbl"), "saved", { size: (out.blob.size / 1048576).toFixed(1) + " MB" });
      $("saveDone").hidden = false;
      if (/webm/.test(out.mime)) setMsg($("saveNote"), "webmNote");
      const file = new File([out.blob], name, { type: out.mime });
      $("shareBtn").hidden = !(navigator.canShare && navigator.canShare({ files: [file] }));
      $("shareBtn").onclick = () => navigator.share({ files: [file] }).catch(() => {});
      S.exported = true;
      S.lastExport = { name, size: out.blob.size, mime: out.mime, vcodec: out.vcodec, acodec: out.acodec };
      const fmt = (/webm/i.test(out.mime) ? "webm" : "mp4");
      const em = (S.demo ? "demo_" : "") + S.orient + "_" + fmt;
      T && T.track("export_success", { lang: S.lang, m: em });
      link.focus();
    } catch (e) {
      if (e && e.name === "AbortError") setMsg($("saveErr"), "canceled");
      else { console.warn(e); setMsg($("saveErr"), "saveFail", { msg: String(e && e.message || e) }); }
    } finally {
      S.exporting = false; S.abort = null;
      $("saveProg").hidden = true; $("saveBtn").hidden = false;
      updateSteps();
    }
  }
  function setOrient(o) {
    S.orient = o;
    $("oPortrait").setAttribute("aria-checked", o === "portrait" ? "true" : "false");
    $("oLandscape").setAttribute("aria-checked", o === "landscape" ? "true" : "false");
    rebuild();
  }

  /* ---------- 绑定 ---------- */
  function bind() {
    $("langBtn").addEventListener("click", () => toggleLang());
    $("langList").addEventListener("click", ev => { const li = ev.target.closest("li"); if (li) setLang(li.dataset.code); });
    $("langList").addEventListener("keydown", ev => {
      const items = [...$("langList").children], i = items.indexOf(document.activeElement);
      if (ev.key === "ArrowDown") { (items[i + 1] || items[0]).focus(); ev.preventDefault(); }
      else if (ev.key === "ArrowUp") { (items[i - 1] || items[items.length - 1]).focus(); ev.preventDefault(); }
      else if (ev.key === "Enter" || ev.key === " ") { if (i >= 0) setLang(items[i].dataset.code); ev.preventDefault(); }
      else if (ev.key === "Escape") { toggleLang(false); $("langBtn").focus(); }
    });
    document.addEventListener("click", ev => { if (!ev.target.closest(".lang")) toggleLang(false); });

    $("photoInput").addEventListener("change", ev => { addFiles(ev.target.files); ev.target.value = ""; });
    $("addMore").addEventListener("click", () => $("photoInput").click());
    document.addEventListener("dragover", ev => { if (ev.dataTransfer && [...ev.dataTransfer.types].includes("Files")) ev.preventDefault(); });
    document.addEventListener("drop", ev => {
      if (!ev.dataTransfer || !ev.dataTransfer.files.length) return;
      ev.preventDefault();
      const fs = [...ev.dataTransfer.files];
      const imgs = fs.filter(f => /^image\//.test(f.type) || /\.(heic|heif)$/i.test(f.name));
      const aud = fs.find(f => /^(audio|video)\//.test(f.type));
      if (imgs.length) addFiles(imgs);
      if (aud) audioFromFile(aud);
    });
    setupThumbDrag();

    const sel = $("speakLang");
    for (const [code, name] of I.SPOKEN) { const o = document.createElement("option"); o.value = code; o.textContent = name; o.lang = code; sel.appendChild(o); }
    sel.value = S.speak;
    sel.addEventListener("change", () => {
      S.speak = sel.value;
      if (S.audio) { S.words = []; renderWords(); showAsrNote(); }
      else if (S.typed) setTyped(S.typed, S.demo);
      rebuild();
    });
    $("recBtn").addEventListener("click", startRec);
    $("stopBtn").addEventListener("click", () => rec && rec.mr.stop());
    $("audioInput").addEventListener("change", ev => { const f = ev.target.files[0]; if (f) audioFromFile(f); ev.target.value = ""; });
    $("typeBtn").addEventListener("click", () => { $("typeUI").hidden = !$("typeUI").hidden; if (!$("typeUI").hidden) { if (S.typed && !S.demo) $("typeText").value = S.typed; $("typeText").focus(); } });
    $("typeOk").addEventListener("click", () => { const v = $("typeText").value.trim(); if (!v) return voiceErr("needWords"); setTyped(v); $("typeUI").hidden = true; });
    $("useFirst").addEventListener("click", () => { const b = S.pendingLong; S.pendingLong = null; clearVoiceErr(); if (b) useAudio(b, C.MAX_SECONDS); });
    $("bgmSelect").addEventListener("change", ev => { setBgm(ev.target.value); });
    $("bgmFileInput").addEventListener("change", ev => { const f = ev.target.files[0]; if (f) bgmFromFile(f); ev.target.value = ""; });

    $("asrBtn").addEventListener("click", runAsr);
    $("words").addEventListener("click", ev => { const b = ev.target.closest(".word"); if (b) openSheet(+b.dataset.i); });
    $("wordSave").addEventListener("click", saveWord);
    $("wordDel").addEventListener("click", deleteWord);
    $("wordInput").addEventListener("keydown", ev => { if (ev.key === "Enter") saveWord(); });
    $("sheet").addEventListener("keydown", ev => { if (ev.key === "Escape") closeSheet(); });
    $("sheet").addEventListener("click", ev => { if (ev.target === $("sheet")) closeSheet(); });
    $("wordTime").addEventListener("input", ev => shiftWord(S.editIdx, +ev.target.value));
    $("tEarlier").addEventListener("click", () => shiftWord(S.editIdx, S.words[S.editIdx].start - 0.1));
    $("tLater").addEventListener("click", () => shiftWord(S.editIdx, S.words[S.editIdx].start + 0.1));
    $("pinBtn").addEventListener("click", startPin);
    $("pinDel").addEventListener("click", () => { const w = S.words[S.editIdx]; if (w) { delete w.pin; renderWords(); rebuild(); updateSheet(); } });
    setupPin();

    $("playBtn").addEventListener("click", () => (S.playing ? pause() : play()));
    $("seek").addEventListener("input", ev => { if (S.film) seekTo(+ev.target.value / 1000 * S.film.total); });
    $("preview").addEventListener("click", () => (S.playing ? pause() : play()));

    $("oPortrait").addEventListener("click", () => setOrient("portrait"));
    $("oLandscape").addEventListener("click", () => setOrient("landscape"));
    $("saveBtn").addEventListener("click", exportFilm);
    $("barSave").addEventListener("click", () => { $("step4").scrollIntoView({ block: "center", behavior: reducedMotion ? "auto" : "smooth" }); exportFilm(); });
    $("cancelBtn").addEventListener("click", () => S.abort && S.abort.abort());
    $("demoBtn").addEventListener("click", loadDemo);

    window.addEventListener("beforeunload", ev => {
      if (S.exporting || (!S.exported && (S.photos.length || S.audio || S.typed))) { ev.preventDefault(); ev.returnValue = tt("leaveWarn"); return tt("leaveWarn"); }
    });
    window.addEventListener("resize", () => { if (!$("pinLayer").hidden) drawPinCanvas(); });
  }

  initLang();
  bind();
  applyLang();
  sizeStage();
  rebuild();
  drawWave();
  T && T.track("page_view", { lang: S.lang });
  // 测试用的只读入口
  window.__ff = { S, preview, C, E, T, rebuild, makeFilm, seekTo, loadDemo, exportFilm, setLang, setBgm, placePin: (x, y) => placePin(x, y) };
})();
