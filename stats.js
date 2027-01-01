/* 家庭短片 · 轻量隐私计数（无 Cookie、无指纹、不读用户照片/录音/文件名/文本）。
   默认未配置端点时不发外网请求；配置端点后仅按白名单上报四类匿名计数事件，离线或失败静默降级。 */
(function (root, factory) {
  const api = factory(root);
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.FFStats = api;
})(typeof self !== "undefined" ? self : this, function (root) {
  "use strict";

  const VERSION = "1.0.2";
  const EVENTS = new Set(["page_view", "lang_switch", "create_start", "export_success"]);
  const LANGS = new Set(["zh", "en", "es", "ar", "hi", "pt", "fr", "ja", "ko", "vi"]);
  const MODES = new Set([
    "photo", "audio", "record", "type", "demo",
    "portrait_mp4", "landscape_mp4", "portrait_webm", "landscape_webm",
    "demo_portrait_mp4", "demo_landscape_mp4", "demo_portrait_webm", "demo_landscape_webm",
  ]);
  const MAX_QUEUE = 64;

  let endpoint = "";
  let sentPageView = false;
  let sentDemoStart = false;
  let sentRealStart = false;
  const queue = [];

  function cleanEndpoint(url) {
    const s = String(url || "").trim();
    if (!s) return "";
    if (/^https?:\/\//i.test(s) || /^\/[^/]/.test(s)) return s;
    return "";
  }

  function cleanSrc(search) {
    try {
      const sp = new URLSearchParams(search || "");
      const raw = (sp.get("src") || sp.get("utm_source") || "").toLowerCase().trim();
      const cleaned = raw.replace(/[^a-z0-9_-]/g, "").slice(0, 32);
      return cleaned || "direct";
    } catch {
      return "direct";
    }
  }

  function readMetaEndpoint() {
    try {
      if (!root.document) return "";
      const el = root.document.querySelector('meta[name="ff-stats-endpoint"]');
      return cleanEndpoint(el ? el.getAttribute("content") : "");
    } catch {
      return "";
    }
  }

  function buildPayload(event, info, search) {
    if (!EVENTS.has(event)) return null;
    const rawLang = info && typeof info.lang === "string" ? info.lang.toLowerCase().split("-")[0] : "";
    const lang = LANGS.has(rawLang) ? rawLang : "en";
    const payload = {
      e: event,
      lang,
      src: cleanSrc(search !== undefined ? search : (root.location ? root.location.search : "")),
      v: VERSION,
    };
    if (info && typeof info.m === "string" && MODES.has(info.m)) {
      payload.m = info.m;
    }
    return payload;
  }

  function send(payload) {
    const url = endpoint || readMetaEndpoint();
    if (!url) return false;
    if (root.navigator && root.navigator.onLine === false) return false;
    const body = JSON.stringify(payload);
    try {
      if (root.navigator && typeof root.navigator.sendBeacon === "function") {
        const blob = new Blob([body], { type: "text/plain;charset=UTF-8" });
        if (root.navigator.sendBeacon(url, blob)) return true;
      }
    } catch {}
    try {
      if (typeof root.fetch === "function") {
        root.fetch(url, {
          method: "POST",
          mode: "cors",
          credentials: "omit",
          keepalive: true,
          headers: { "Content-Type": "text/plain;charset=UTF-8" },
          body,
        }).catch(() => {});
        return true;
      }
    } catch {}
    return false;
  }

  function track(event, info) {
    const payload = buildPayload(event, info);
    if (!payload) return null;
    if (event === "page_view") {
      if (sentPageView) return null;
      sentPageView = true;
    } else if (event === "create_start") {
      if (payload.m === "demo") {
        if (sentDemoStart) return null;
        sentDemoStart = true;
      } else {
        if (sentRealStart) return null;
        sentRealStart = true;
      }
    }
    if (queue.length < MAX_QUEUE) queue.push(payload);
    send(payload);
    return payload;
  }

  function configure(opts) {
    if (opts && Object.prototype.hasOwnProperty.call(opts, "endpoint")) {
      endpoint = cleanEndpoint(opts.endpoint);
    }
  }

  function reset() {
    sentPageView = false;
    sentDemoStart = false;
    sentRealStart = false;
    queue.length = 0;
  }

  function getQueue() {
    return queue.map(item => ({ ...item }));
  }

  return {
    VERSION, EVENTS, LANGS, MODES,
    cleanEndpoint, cleanSrc, buildPayload, track, configure, reset, getQueue,
  };
});
