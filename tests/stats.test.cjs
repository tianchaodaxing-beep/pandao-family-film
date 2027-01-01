"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const S = require("../stats.js");

test("事件白名单：只允许四个漏斗事件，拒绝未知事件", () => {
  S.reset();
  assert.equal(S.buildPayload("unknown_event", { lang: "zh" }, ""), null);
  assert.equal(S.track("click_photo", { lang: "zh" }), null);
  const p = S.buildPayload("page_view", { lang: "zh" }, "?src=pandao_ai");
  assert.deepEqual(p, { e: "page_view", lang: "zh", src: "pandao_ai", v: S.VERSION });
});

test("隐私零泄露：强制剥离照片名、音频、字幕、Cookie、用户标识等一切多余字段", () => {
  S.reset();
  const dirty = {
    lang: "zh-CN",
    m: "photo",
    fileName: "grandpa_1988.jpg",
    audioBlob: "base64...",
    transcript: "爷爷从来不多说话",
    cookie: "sid=123",
    userId: "u_999",
    ip: "1.2.3.4",
  };
  const p = S.buildPayload("create_start", dirty, "?lang=zh&src=PANDAO_AI!@#&email=test@a.com&phone=13800138000");
  assert.deepEqual(Object.keys(p).sort(), ["e", "lang", "m", "src", "v"]);
  assert.equal(p.lang, "zh");
  assert.equal(p.m, "photo");
  assert.equal(p.src, "pandao_ai");
  assert.equal(JSON.stringify(p).includes("grandpa"), false);
  assert.equal(JSON.stringify(p).includes("13800138000"), false);
  assert.equal(JSON.stringify(p).includes("test@a.com"), false);
});

test("渠道来源清洗与默认值", () => {
  assert.equal(S.cleanSrc(""), "direct");
  assert.equal(S.cleanSrc("?utm_source=Douyin-Video_01"), "douyin-video_01");
  assert.equal(S.cleanSrc("?src=" + "a".repeat(60)).length, 32);
  assert.equal(S.cleanSrc("?src=!!!"), "direct");
});

test("端点校验：拒绝非法的 javascript/data 协议", () => {
  assert.equal(S.cleanEndpoint("https://stats.example.com/e"), "https://stats.example.com/e");
  assert.equal(S.cleanEndpoint("/__stats"), "/__stats");
  assert.equal(S.cleanEndpoint("javascript:alert(1)"), "");
  assert.equal(S.cleanEndpoint("//evil.com/x"), "");
});

test("去重防抖：page_view 只报 1 次，demo 与真实制作分别去重，export_success 每次记录", () => {
  S.reset();
  S.configure({ endpoint: "" });
  assert.ok(S.track("page_view", { lang: "zh" }));
  assert.equal(S.track("page_view", { lang: "zh" }), null);

  assert.ok(S.track("create_start", { lang: "zh", m: "demo" }));
  assert.equal(S.track("create_start", { lang: "zh", m: "demo" }), null);

  assert.ok(S.track("create_start", { lang: "zh", m: "photo" }));
  assert.equal(S.track("create_start", { lang: "zh", m: "audio" }), null);

  assert.ok(S.track("lang_switch", { lang: "en" }));
  assert.ok(S.track("export_success", { lang: "en", m: "portrait_mp4" }));
  assert.ok(S.track("export_success", { lang: "en", m: "landscape_mp4" }));

  const q = S.getQueue();
  assert.equal(q.length, 6);
  assert.deepEqual(q.map(x => x.e), [
    "page_view", "create_start", "create_start", "lang_switch", "export_success", "export_success",
  ]);
});
