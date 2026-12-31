"use strict";
// 单元测试：时间分配、字幕断行、镜头、从右到左、文件命名、图片头。运行：node --test tests/
const test = require("node:test");
const assert = require("node:assert/strict");
const C = require("../core.js");

const ZH = "那年秋天，我们一家人挤在小土屋里吃晚饭，爸爸总把最大的那块饼留给妈妈。后来我们都长大了，可是那盏煤油灯，我一直记得。";
const EN = "That autumn, the whole family squeezed into our little house for supper. Dad always saved the biggest piece of bread for Mom. We all grew up, but I still remember that lamp.";

test("时间分配：首尾相接、覆盖全片、每张不少于下限", () => {
  const words = C.textToWords(ZH, "zh");
  for (const n of [1, 2, 3, 5, 10]) {
    const total = C.filmDuration(0, words, n);
    const segs = C.allocatePhotos(n, total, words);
    assert.equal(segs.length, n);
    assert.equal(segs[0].start, 0);
    assert.ok(Math.abs(segs[n - 1].end - total) < 1e-9);
    for (let i = 1; i < n; i++) assert.equal(segs[i].start, segs[i - 1].end);
    for (const s of segs) assert.ok(s.end - s.start >= Math.min(C.MIN_PHOTO, total / n) - 1e-6, `${n} 张时有一段太短`);
  }
});

test("时间分配：按说话长短分，换照片尽量落在句子停顿处", () => {
  const words = C.textToWords(EN, "en");
  const total = C.filmDuration(0, words, 3);
  const segs = C.allocatePhotos(3, total, words);
  // 每个切点要么落在两个词之间的空当里，要么离理想位置不远
  for (const cut of segs.slice(1).map(s => s.start)) {
    const t = cut - C.LEAD;
    const inside = words.some(w => t > w.start + 0.02 && t < w.end - 0.02);
    assert.ok(!inside, `切点 ${cut} 落在一个词的中间`);
  }
  // 10 张照片、很短的话：总长自动加长，每张至少 MIN_PHOTO
  const short = C.textToWords("你好。", "zh");
  const tot10 = C.filmDuration(0, short, 10);
  assert.ok(tot10 >= 10 * C.MIN_PHOTO - 1e-6);
});

test("成片总长：有录音按录音算，前后留白", () => {
  assert.equal(C.filmDuration(20, [], 3), +(C.LEAD + 20 + C.TAIL).toFixed(3));
  assert.ok(C.filmDuration(0, [], 1) > 0);
});

test("叠化：换照片时两张都在，进度单调", () => {
  const segs = [{ start: 0, end: 5 }, { start: 5, end: 10 }];
  assert.deepEqual(C.photosAt(2, segs), { a: 0, b: -1, mix: 0 });
  const mid = C.photosAt(5, segs);
  assert.equal(mid.a, 0); assert.equal(mid.b, 1);
  assert.ok(mid.mix > 0.4 && mid.mix < 0.6);
  assert.equal(C.photosAt(9, segs).a, 1);
});

test("字幕断行：中文每行不超过上限，不把一个词拆成两行，标点处优先换行", () => {
  const words = C.textToWords(ZH, "zh");
  const pages = C.buildCaptions(words, "zh");
  const lines = pages.flatMap(p => p.lines.map(l => l.map(i => words[i].text).join("")));
  for (const p of pages) assert.ok(p.lines.length <= 2);
  for (const l of lines) assert.ok(C.unitLen(l, "zh") <= 13 + 1, `行太长：${l}`);
  assert.equal(lines.join(""), ZH, "字幕丢字或多字");
  assert.ok(lines.some(l => /，$/.test(l)), "没有在逗号处换行");
  // 不拆开「晚饭」「妈妈」「煤油灯」
  for (const w of ["晚饭", "妈妈", "煤油灯", "一直"]) assert.ok(lines.some(l => l.includes(w)), `「${w}」被拆到两行`);
});

test("字幕断行：英文按词断开，行长合适，句末换页", () => {
  const words = C.textToWords(EN, "en");
  const pages = C.buildCaptions(words, "en");
  assert.ok(pages.length >= 3);
  for (const p of pages) for (const l of p.lines) assert.ok(C.unitLen(l.map(i => words[i].text).join(" "), "en") <= 24 + 3);
  // 每页的时间：开始早于结束，页与页不重叠
  for (let i = 0; i < pages.length; i++) {
    assert.ok(pages[i].start < pages[i].end);
    if (i) assert.ok(pages[i].start >= pages[i - 1].end - 1e-6);
  }
  assert.ok(pages.some(p => /\.$/.test(words[p.lines.at(-1).at(-1)].text)));
  // 不留孤零零的一个词成一页
  for (const p of pages) assert.ok(p.lines.flat().length > 1, `只有一个词的一页：${words[p.lines[0][0]].text}`);
});

test("字幕断行：韩文一个词里的几个音节不拆到两行", () => {
  // 模拟识别结果：每个音节一个单位，词内的音节 join=true
  const syl = [["한", 0], ["잔", 1], ["의", 1], ["커", 0], ["피", 1], ["가", 1], ["소", 0], ["비", 1], ["자", 1], ["에", 1], ["게", 1], ["전", 0], ["해", 1], ["지", 1], ["기", 1], ["위", 0], ["해", 1], ["선", 1]];
  const words = syl.map(([t, j], i) => ({ text: t, start: i * 0.2, end: i * 0.2 + 0.15, join: !!j }));
  const pages = C.buildCaptions(words, "ko");
  for (const p of pages) for (const l of p.lines) assert.ok(!words[l[0]].join || l[0] === 0, `一行从词中间开始：${words[l[0]].text}`);
});

test("字幕断行：阿拉伯文、印地文不丢词", () => {
  for (const [lang, s] of [["ar", "في ذلك الخريف كانت العائلة كلها تتعشى معًا في بيتنا الصغير. كان المال قليلًا، لكن الضحك لم يغب عن المائدة."],
    ["hi", "उस पतझड़ में पूरा परिवार हमारे छोटे से घर में साथ बैठकर खाना खाता था। पैसे कम थे, पर खाने की मेज़ पर हँसी कभी कम नहीं हुई।"]]) {
    const words = C.textToWords(s, lang);
    const pages = C.buildCaptions(words, lang);
    const flat = pages.flatMap(p => p.lines.flat());
    assert.deepEqual(flat, words.map((_, i) => i));
  }
});

test("从右到左：阿拉伯文、乌尔都文是 RTL，其余不是", () => {
  assert.equal(C.isRTL("ar"), true);
  assert.equal(C.isRTL("ar-EG"), true);
  assert.equal(C.isRTL("ur"), true);
  for (const l of ["zh", "en", "es", "hi", "pt", "fr", "ja", "ko", "vi"]) assert.equal(C.isRTL(l), false, l);
  assert.equal(C.noSpace("zh"), true); assert.equal(C.noSpace("ja"), true); assert.equal(C.noSpace("ko"), false);
});

test("打字代替录音：每个字有时间，时间递增；中文一个字一个单位，标点粘在前一个字上", () => {
  const w = C.textToWords("那年夏天，爸爸骑车。", "zh");
  assert.deepEqual(w.map(x => x.text), ["那", "年", "夏", "天，", "爸", "爸", "骑", "车。"]);
  for (let i = 1; i < w.length; i++) assert.ok(w[i].start >= w[i - 1].end);
  const e = C.textToWords("Hello there, Mom.", "en");
  assert.deepEqual(e.map(x => x.text), ["Hello", "there,", "Mom."]);
  assert.equal(C.textToWords("   ", "en").length, 0);
});

test("镜头：永远不出照片边缘", () => {
  for (const [sa, pa] of [[1, 4 / 3], [0.5625, 4 / 3], [16 / 9, 4 / 3], [0.75, 0.75], [1, 0.6]]) {
    const seg = { start: 0, end: 8 };
    const focus = [{ t: 3, x: 0.02, y: 0.98 }, { t: 6, x: 0.99, y: 0.01 }];
    for (let t = -0.5; t <= 8.5; t += 0.05) {
      const c = C.cameraAt(t, 1, seg, focus, sa, pa, false);
      const ws = C.windowSize(sa, pa, c.zoom);
      assert.ok(c.cx - ws.w / 2 >= -1e-9 && c.cx + ws.w / 2 <= 1 + 1e-9, `横向出界 t=${t}`);
      assert.ok(c.cy - ws.h / 2 >= -1e-9 && c.cy + ws.h / 2 <= 1 + 1e-9, `纵向出界 t=${t}`);
    }
  }
});

test("镜头：说到那个词时正好推到位，过程连续、不急停急转", () => {
  const seg = { start: 0, end: 10 }, sa = 1, pa = 4 / 3;
  const focus = [{ t: 6, x: 0.3, y: 0.4 }];
  const at = C.cameraAt(6, 0, seg, focus, sa, pa, false);
  const target = C.clampView(0.3, 0.4, C.FOCUS_ZOOM, sa, pa, 0.02);
  assert.ok(Math.abs(at.cx - target.cx) < 0.01 && Math.abs(at.cy - target.cy) < 0.01, "到点时镜头不在位置上");
  assert.ok(Math.abs(at.zoom - C.FOCUS_ZOOM) < 0.02);
  // 速度连续：相邻两帧的速度差很小（没有突然起步或刹车）
  const dt = 1 / 30;
  let prevV = null, maxJerk = 0;
  for (let t = 3; t < 7.5; t += dt) {
    const a = C.cameraAt(t, 0, seg, focus, sa, pa, false), b = C.cameraAt(t + dt, 0, seg, focus, sa, pa, false);
    const v = Math.hypot(b.cx - a.cx, b.cy - a.cy) / dt;
    if (prevV !== null) maxJerk = Math.max(maxJerk, Math.abs(v - prevV));
    prevV = v;
  }
  assert.ok(maxJerk < 0.02, `速度跳变太大 ${maxJerk}`);
});

test("镜头：没点任何位置也会慢慢动；减少动态效果时不动", () => {
  const seg = { start: 0, end: 6 };
  const a = C.cameraAt(0.5, 0, seg, [], 0.5625, 1, false), b = C.cameraAt(5.5, 0, seg, [], 0.5625, 1, false);
  assert.ok(Math.abs(a.cx - b.cx) + Math.abs(a.zoom - b.zoom) > 0.02);
  const r1 = C.cameraAt(0.5, 0, seg, [], 1, 1, true), r2 = C.cameraAt(5.5, 0, seg, [], 1, 1, true);
  assert.equal(r1.cx, r2.cx); assert.equal(r1.zoom, r2.zoom);
});

test("「说到哪里」：词的时间换成成片时间，归到正确的照片", () => {
  const words = [{ text: "a", start: 1, end: 1.2 }, { text: "b", start: 8, end: 8.3 }];
  const segs = [{ start: 0, end: 5 }, { start: 5, end: 12 }];
  const k = C.focusKeys({ 1: { x: 0.2, y: 0.3 } }, words, segs);
  assert.equal(k[0].length, 0);
  assert.equal(k[1].length, 1);
  assert.equal(k[1][0].t, 8 + C.LEAD);
});

test("文件命名：按实际格式给扩展名，带日期和尺寸", () => {
  const d = new Date(2026, 11, 31, 18, 5);
  assert.equal(C.fileName(d, 1080, 1920, "video/mp4"), "family-film_20261231-1805_1080x1920.mp4");
  assert.equal(C.fileName(d, 1920, 1080, "video/webm;codecs=vp9"), "family-film_20261231-1805_1920x1080.webm");
  assert.match(C.fileName(d, 1080, 1920, "video/quicktime"), /\.mov$/);
});

test("照片框：比例接近就铺满；竖屏放横照片时不小于方形", () => {
  const a = C.stageRect(1920, 1080, 4 / 3, 0.3);
  assert.equal(a.cover, true);
  const b = C.stageRect(1080, 1920, 4 / 3, 0.3);
  assert.equal(b.cover, false);
  assert.ok(b.w === 1080 && Math.abs(b.h - 1080) < 1);
  assert.equal(C.stageRect(1080, 1920, 0.75, 0.3).cover, true);
});

function jpegWithOrientation(o, w, h) {
  // 最小的 JPEG 头：SOI + APP1(Exif, Orientation) + SOF0(尺寸)
  const exif = [0x45, 0x78, 0x69, 0x66, 0, 0, 0x4d, 0x4d, 0, 0x2a, 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, o, 0, 0, 0, 0, 0, 0];
  const app1 = [0xff, 0xe1, 0, exif.length + 2, ...exif];
  const sof = [0xff, 0xc0, 0, 11, 8, h >> 8, h & 255, w >> 8, w & 255, 1, 1, 0x11, 0];
  return new Uint8Array([0xff, 0xd8, ...app1, ...sof, 0xff, 0xd9]).buffer;
}
test("图片头：读出手机竖拍的方向信息和尺寸，认出 HEIC", () => {
  for (const o of [1, 3, 6, 8]) assert.equal(C.exifOrientation(jpegWithOrientation(o, 4032, 3024)), o);
  assert.deepEqual(C.imageSize(jpegWithOrientation(6, 4032, 3024)), { w: 4032, h: 3024, type: "jpeg" });
  const heic = new Uint8Array([0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70, 0x68, 0x65, 0x69, 0x63, 0, 0, 0, 0]).buffer;
  assert.equal(C.isHeic(heic, "a.jpg", ""), true);
  assert.equal(C.isHeic(new ArrayBuffer(16), "IMG_1.HEIC", ""), true);
  assert.equal(C.isHeic(jpegWithOrientation(1, 10, 10), "a.jpg", "image/jpeg"), false);
  assert.deepEqual(C.fitSize(8000, 6000, 2048), { w: 2048, h: 1536 });
  assert.deepEqual(C.fitSize(800, 600, 2048), { w: 800, h: 600 });
});
