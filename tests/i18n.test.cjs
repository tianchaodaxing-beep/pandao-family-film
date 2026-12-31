"use strict";
// 十种语言的键值齐全、占位一致、方向正确、没有禁用词
const test = require("node:test");
const assert = require("node:assert/strict");
const I = require("../i18n.js");
const fs = require("node:fs");
const path = require("node:path");

const LANGS = ["zh", "en", "es", "ar", "hi", "pt", "fr", "ja", "ko", "vi"];

test("十种语言都在，顺序固定", () => {
  assert.deepEqual(I.ORDER, LANGS);
  for (const l of LANGS) assert.ok(I.L[l], l);
});

test("每种语言的键和中文完全一致，没有空值", () => {
  const keys = Object.keys(I.L.zh).sort();
  for (const l of LANGS) {
    const k = Object.keys(I.L[l]).sort();
    assert.deepEqual(k, keys, `${l} 的键不一致：少 ${keys.filter(x => !k.includes(x))}，多 ${k.filter(x => !keys.includes(x))}`);
    for (const key of k) assert.ok(String(I.L[l][key]).trim(), `${l}.${key} 是空的`);
  }
});

test("占位 {xxx} 每种语言都一样", () => {
  const ph = s => (String(s).match(/\{\w+\}/g) || []).sort().join(",");
  for (const key of Object.keys(I.L.zh)) for (const l of LANGS) assert.equal(ph(I.L[l][key]), ph(I.L.zh[key]), `${l}.${key}`);
});

test("页面里用到的每个 data-t 和 app.js 里用到的键都有翻译", () => {
  const root = path.join(__dirname, "..");
  const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
  const app = fs.readFileSync(path.join(root, "app.js"), "utf8");
  const used = new Set([...html.matchAll(/data-t="(\w+)"/g)].map(m => m[1]));
  for (const m of app.matchAll(/(?:tt|setMsg\([^,]+,)\s*\(?\s*"(\w+)"/g)) used.add(m[1]);
  for (const m of app.matchAll(/(?:voiceErr|setMsg\(\$\("\w+"\))\s*,?\s*\(?"(\w+)"/g)) used.add(m[1]);
  for (const k of used) assert.ok(k in I.L.zh, `缺少键 ${k}`);
});

test("阿拉伯文从右到左，其余从左到右；html lang 正确", () => {
  for (const l of LANGS) assert.equal(I.L[l]._dir, l === "ar" ? "rtl" : "ltr", l);
  assert.equal(I.L.zh._html, "zh-CN");
  assert.equal(I.L.pt._html, "pt-BR");
});

test("按浏览器语言选：认地区码，不认识的退回英文", () => {
  assert.equal(I.pick(["ko-KR", "en"]), "ko");
  assert.equal(I.pick(["pt-BR"]), "pt");
  assert.equal(I.pick(["zh-TW"]), "zh");
  assert.equal(I.pick(["de-DE", "fr-FR"]), "fr");
  assert.equal(I.pick(["de-DE"]), "en");
  assert.equal(I.pick([]), "en");
});

test("不写「首创」「全球唯一」一类说法，也不写 AI 生成之类的备注", () => {
  const bad = [/首创/, /全球唯一/, /没有同类/, /first[- ]ever/i, /world'?s first/i, /only one in the world/i, /AI[ -]?(生成|generated)/i, /人工智能生成/];
  for (const l of LANGS) for (const [k, v] of Object.entries(I.L[l])) for (const re of bad) assert.ok(!re.test(v), `${l}.${k}: ${v}`);
});

test("说话的语言列表：十种语言都有（中文另有繁体）", () => {
  const codes = I.SPOKEN.map(x => x[0]);
  for (const l of LANGS) assert.ok(codes.includes(l), l);
});
