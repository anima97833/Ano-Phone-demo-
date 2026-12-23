/**
 * Milvus/couple_xunmi_companion_engine.js
 * 情侣空间「与你相伴」→「寻觅 · 自定义人物互动」独立宿主引擎
 *
 * 架构红线：
 * 1. 全屏 iframe 承载 ./寻觅-人物互动.html，退出前执行两段式清理（停白噪音/释放 WakeLock/存档/释放 ObjectURL）再卸载 DOM
 * 2. 严格遵循 han-avatar-delivery（剔除群聊/系统元数据 + Number/String 双键 5 级头像解析）
 * 3. 默认进入「寻觅水波名录页」，并推送当前情侣空间伴侣 taCharacter，支持自动翻至 TA 所在页
 * 4. 接收 XUNMI_COMPANION_COMPLETE 将相伴专注记录无损回流至 t9_companion_records_<taCharacter.id>
 * 5. 全程零 Emoji，不加限制性 sandbox 确保移动端上传立绘与导入导出 JSON 畅通
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(root);
  } else {
    root.CoupleXunMiEngine = factory(root);
  }
})(typeof window !== "undefined" ? window : globalThis, function (global) {
  "use strict";

  var ROOT_ID = "milvus-couple-xunmi-root";
  var TOAST_ID = "milvus-couple-xunmi-toast";
  var IFRAME_SRC = "./寻觅-人物互动.html";
  var IFRAME_VERSION = "20261223v3";

  var runtime = {
    isOpen: false,
    closing: false,
    rootEl: null,
    iframeEl: null,
    taCharacter: null,
    hostCharacters: [],
    messageHandler: null,
    closeFallbackTimer: null,
    toastTimer: null,
    seenSessionIds: {}
  };

  // ===================== 0. 基础工具 =====================
  function safeJsonParse(raw, fallback) {
    try { return JSON.parse(raw); } catch (_) { return fallback; }
  }

  function flashToast(text) {
    try {
      if (!global.document || !global.document.body || !text) return;
      if (runtime.toastTimer) {
        clearTimeout(runtime.toastTimer);
        runtime.toastTimer = null;
      }
      var old = global.document.getElementById(TOAST_ID);
      if (old && old.parentNode) old.parentNode.removeChild(old);
      var el = global.document.createElement("div");
      el.id = TOAST_ID;
      el.textContent = text;
      el.style.cssText =
        "position:fixed;left:50%;top:max(18px,env(safe-area-inset-top));transform:translateX(-50%);" +
        "z-index:100260;background:rgba(24,32,32,0.94);color:#F5E6C8;padding:9px 16px;" +
        "border-radius:999px;font-size:12px;font-weight:600;letter-spacing:0.4px;" +
        "box-shadow:0 10px 28px rgba(0,0,0,0.34);border:1px solid rgba(235,206,152,0.45);" +
        "max-width:88vw;text-align:center;pointer-events:none;transition:opacity 0.28s ease;";
      global.document.body.appendChild(el);
      runtime.toastTimer = setTimeout(function () {
        el.style.opacity = "0";
        setTimeout(function () {
          if (el.parentNode) el.parentNode.removeChild(el);
        }, 300);
      }, 2400);
    } catch (_) { }
  }

  function postToIframe(msg) {
    try {
      if (runtime.iframeEl && runtime.iframeEl.contentWindow) {
        runtime.iframeEl.contentWindow.postMessage(msg, "*");
      }
    } catch (_) { }
  }

  // ===================== 1. 传讯名士过滤与 5 级头像解析 (han-avatar-delivery) =====================
  function isValidSingleCharacter(c) {
    if (!c || typeof c !== "object") return false;
    var rawName = c.name || (c.profile && c.profile.name) || "";
    var n = String(rawName).trim();
    if (!n || n === "未知角色" || n === "未知" || n === "?" || n === "传讯名士") return false;
    var id = String(c.id == null ? "" : c.id).trim();
    if (!id) return false;
    if (
      c.isGroup ||
      c.type === "group" ||
      c.type === "decor" ||
      c.type === "moments" ||
      c.type === "system" ||
      id.indexOf("group") === 0 ||
      id.indexOf("style_") === 0 ||
      id === "moments_data" ||
      Array.isArray(c.members) ||
      (c.profile && Array.isArray(c.profile.members))
    ) {
      return false;
    }
    return true;
  }

  function isDirectImageUrl(s) {
    if (typeof s !== "string") return false;
    var v = s.trim();
    if (!v) return false;
    return (
      v.indexOf("data:image") === 0 ||
      v.indexOf("http://") === 0 ||
      v.indexOf("https://") === 0 ||
      v.indexOf("blob:") === 0 ||
      v.indexOf("/") === 0 ||
      v.indexOf("./") === 0 ||
      /\.(png|jpe?g|webp|gif|svg|avif)(\?.*)?$/i.test(v)
    );
  }

  function getXiuyiAvatarMap() {
    try {
      return safeJsonParse(global.localStorage && global.localStorage.getItem("绣衣楼头像"), {}) || {};
    } catch (_) {
      return {};
    }
  }

  async function resolveCharAvatar(raw, xiuyiAvatarMap) {
    var candidates = [];
    var pushCand = function (v) {
      if (v === undefined || v === null || v === "") return;
      if (typeof v === "string") {
        var trimmed = v.trim();
        if (!trimmed) return;
        if (candidates.indexOf(trimmed) < 0) candidates.push(trimmed);
        if (/^\d+$/.test(trimmed)) {
          var asNum = Number(trimmed);
          if (candidates.indexOf(asNum) < 0) candidates.push(asNum);
        }
      } else if (typeof v === "number" && isFinite(v)) {
        if (candidates.indexOf(v) < 0) candidates.push(v);
        var asStr = String(v);
        if (candidates.indexOf(asStr) < 0) candidates.push(asStr);
      }
    };

    var charName = "";
    if (raw && typeof raw === "object") {
      charName = String(raw.name || (raw.profile && raw.profile.name) || "").trim();
      pushCand(raw.avatar);
      if (raw.profile) pushCand(raw.profile.avatar);
      pushCand(raw.avatarId);
      pushCand(raw.id);
    }
    if (charName && xiuyiAvatarMap && xiuyiAvatarMap[charName]) {
      pushCand(xiuyiAvatarMap[charName]);
    }

    var store = global.avatarStore || null;
    for (var i = 0; i < candidates.length; i++) {
      var cand = candidates[i];
      if (typeof cand === "string" && isDirectImageUrl(cand)) {
        if (cand.indexOf("dicebear.com") >= 0) continue;
        return cand;
      }
      try {
        if (store && typeof store.get === "function") {
          var rec = await store.get(cand);
          var data = rec && (rec.avatarData || rec.data || rec.url);
          if (typeof data === "string" && isDirectImageUrl(data) && data.indexOf("dicebear.com") < 0) {
            return data;
          }
        }
      } catch (_) { }
      try {
        if (typeof global.resolveAvatarUrl === "function") {
          var resolved = await global.resolveAvatarUrl(cand, "");
          if (typeof resolved === "string" && isDirectImageUrl(resolved) && resolved.indexOf("dicebear.com") < 0) {
            return resolved;
          }
        }
      } catch (_) { }
    }
    return "";
  }

  async function buildHostSyncPayload(taCharacter) {
    var xiuyiMap = getXiuyiAvatarMap();
    var charAvatars = {};

    // 1. 先载入绣衣楼头像静态兜底
    try {
      var mapKeys = Object.keys(xiuyiMap || {});
      for (var k = 0; k < mapKeys.length; k++) {
        var mk = String(mapKeys[k] || "").trim();
        var mv = xiuyiMap[mk];
        if (mk && typeof mv === "string" && isDirectImageUrl(mv) && mv.indexOf("dicebear.com") < 0) {
          charAvatars[mk] = mv;
        }
      }
    } catch (_) { }

    // 2. 扫描单聊传讯名士，按 5 级链路覆盖为最新真实头像，并汇总有序名录
    var hostCharacters = [];
    var seenNames = {};
    try {
      if (global.chatCharacterStore && typeof global.chatCharacterStore.getAll === "function") {
        var all = await global.chatCharacterStore.getAll();
        var valid = (Array.isArray(all) ? all : []).filter(isValidSingleCharacter);
        for (var i = 0; i < valid.length; i++) {
          var c = valid[i];
          var name = String(c.name || (c.profile && c.profile.name) || "").trim();
          if (!name) continue;
          var av = await resolveCharAvatar(c, xiuyiMap);
          if (av) charAvatars[name] = av;
          if (!seenNames[name]) {
            seenNames[name] = true;
            hostCharacters.push({
              rawId: c.id,
              id: c.id != null ? String(c.id) : name,
              name: name,
              avatar: av || charAvatars[name] || ""
            });
          }
        }
      }
    } catch (_) { }

    // 3. 解析当前情侣空间伴侣 taCharacter，确保其排在名录首位便于快速寻觅
    var focusCharName = "";
    var taInfo = null;
    if (taCharacter && typeof taCharacter === "object") {
      focusCharName = String(taCharacter.name || (taCharacter.profile && taCharacter.profile.name) || "").trim();
      var taAvatar = await resolveCharAvatar(taCharacter, xiuyiMap);
      if (focusCharName && taAvatar) charAvatars[focusCharName] = taAvatar;
      taInfo = {
        id: taCharacter.id != null ? String(taCharacter.id) : "",
        name: focusCharName,
        avatar: taAvatar || (focusCharName ? (charAvatars[focusCharName] || "") : "")
      };
      if (focusCharName) {
        var existIdx = hostCharacters.findIndex(function (x) { return x.name === focusCharName; });
        if (existIdx > 0) {
          var moved = hostCharacters.splice(existIdx, 1)[0];
          if (taInfo.avatar) moved.avatar = taInfo.avatar;
          hostCharacters.unshift(moved);
        } else if (existIdx < 0) {
          hostCharacters.unshift({
            rawId: taCharacter.id != null ? taCharacter.id : focusCharName,
            id: taInfo.id || focusCharName,
            name: focusCharName,
            avatar: taInfo.avatar
          });
        }
      }
    }

    runtime.hostCharacters = hostCharacters.slice();

    return {
      type: "XUNMI_HOST_SYNC",
      entryMode: "xunmi_roster",
      focusCharName: focusCharName,
      taCharacter: taInfo,
      charAvatars: charAvatars,
      hostCharacters: hostCharacters.map(function (h) {
        return { id: h.id, name: h.name, avatar: h.avatar };
      })
    };
  }

  async function syncHostDataToIframe() {
    var payload = await buildHostSyncPayload(runtime.taCharacter);
    postToIframe(payload);
  }

  // ===================== 2. 相伴番茄钟专注记录回流 =====================
  function recordCompanionCompletion(payload, taCharacter) {
    var p = payload && typeof payload === "object" ? payload : {};
    var sessionId = String(p.sessionId || "").trim();
    if (sessionId && runtime.seenSessionIds[sessionId]) {
      return { ok: true, deduplicated: true };
    }
    if (sessionId) runtime.seenSessionIds[sessionId] = true;

    var minutes = Math.max(1, Math.round(Number(p.minutes) || 25));
    var task = String(p.task || "专心致志").trim().slice(0, 60) || "专心致志";
    var charName = String(p.charName || (taCharacter && taCharacter.name) || "故人").trim().slice(0, 24);
    var completedAt = Number(p.completedAt) || Date.now();
    var targetId = (taCharacter && taCharacter.id != null) ? String(taCharacter.id) : "default";
    var storageKey = "t9_companion_records_" + targetId;

    var rec = {
      id: sessionId || ("xunmi_" + completedAt),
      date: new Date(completedAt).toLocaleString(),
      timestamp: completedAt,
      task: task,
      duration: minutes,
      charName: charName,
      companionType: "xunmi",
      summary: charName + "相伴完成「" + task + "」（" + minutes + " 分钟）"
    };

    try {
      if (global.localStorage) {
        var list = safeJsonParse(global.localStorage.getItem(storageKey), []);
        if (!Array.isArray(list)) list = [];
        list.unshift(rec);
        if (list.length > 200) list = list.slice(0, 200);
        global.localStorage.setItem(storageKey, JSON.stringify(list));
      }
    } catch (_) { }

    try {
      if (typeof global.dispatchEvent === "function" && typeof global.CustomEvent === "function") {
        global.dispatchEvent(new global.CustomEvent("t9CompanionRecordsUpdated", {
          detail: { charId: targetId, record: rec }
        }));
      }
    } catch (_) { }

    flashToast("相伴记录已归档：" + charName + " · " + minutes + " 分钟");
    return { ok: true, deduplicated: false, record: rec };
  }

  // ===================== 2.5 传讯角色配音自动朗读热区台词 =====================
  function stopHostVoicePlayback() {
    try {
      if (global.VoiceStudioEngine && typeof global.VoiceStudioEngine.stopPlayback === "function") {
        global.VoiceStudioEngine.stopPlayback();
      }
    } catch (_) {}
    try {
      if (global.BuiltinVoiceBridge && typeof global.BuiltinVoiceBridge.stop === "function") {
        global.BuiltinVoiceBridge.stop();
      }
    } catch (_) {}
  }

  function resolveVoiceCandidateIds(payload) {
    var p = payload && typeof payload === "object" ? payload : {};
    var hostCharId = String(p.hostCharId || "").trim();
    var charName = String(p.charName || "").trim();
    var cands = [];
    var pushId = function (v) {
      if (v === undefined || v === null || v === "") return;
      if (cands.indexOf(v) < 0) cands.push(v);
      if (typeof v === "string" && /^\d+$/.test(v)) {
        var n = Number(v);
        if (cands.indexOf(n) < 0) cands.push(n);
      } else if (typeof v === "number" && isFinite(v)) {
        var s = String(v);
        if (cands.indexOf(s) < 0) cands.push(s);
      }
    };

    var list = Array.isArray(runtime.hostCharacters) ? runtime.hostCharacters : [];
    var matched = null;
    if (hostCharId) {
      matched = list.find(function (c) { return c && (String(c.id) === hostCharId || String(c.rawId) === hostCharId); }) || null;
    }
    if (!matched && charName) {
      matched = list.find(function (c) { return c && c.name === charName; }) || null;
    }
    if (matched) {
      pushId(matched.rawId);
      pushId(matched.id);
    }
    if (hostCharId) pushId(hostCharId);
    if (runtime.taCharacter && charName && runtime.taCharacter.name === charName) {
      pushId(runtime.taCharacter.id);
    }
    return cands;
  }

  function speakLineForCharacter(payload) {
    var p = payload && typeof payload === "object" ? payload : {};
    var text = String(p.text || "").trim();
    if (!text) return { ok: false, reason: "empty_text" };

    var vse = global.VoiceStudioEngine;
    if (!vse || typeof vse.playTextForCharacter !== "function") {
      return { ok: false, reason: "no_voice_engine" };
    }

    var cands = resolveVoiceCandidateIds(p);
    var matchedKey = null;
    for (var i = 0; i < cands.length; i++) {
      var cid = cands[i];
      var hasCloud = typeof vse.hasVoiceForCharacter === "function" && vse.hasVoiceForCharacter(cid);
      var hasBuiltin = typeof vse.shouldUseBuiltinForCharacter === "function" && vse.shouldUseBuiltinForCharacter(cid);
      if (hasCloud || hasBuiltin) {
        matchedKey = cid;
        break;
      }
    }
    if (matchedKey === null) {
      return { ok: false, reason: "voice_not_configured" };
    }

    stopHostVoicePlayback();
    try {
      if (typeof vse.primeVoiceAudio === "function") vse.primeVoiceAudio();
    } catch (_) {}

    var msgKey = "xunmi_hs_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6);
    try {
      var promise = vse.playTextForCharacter(text, matchedKey, { msgKey: msgKey });
      if (promise && typeof promise.catch === "function") {
        promise.catch(function () {});
      }
      return { ok: true, charId: matchedKey, msgKey: msgKey };
    } catch (_) {
      return { ok: false, reason: "play_failed" };
    }
  }

  // ===================== 3. 全屏 iframe 生命周期 =====================
  function finishCloseCleanup() {
    stopHostVoicePlayback();
    if (runtime.closeFallbackTimer) {
      clearTimeout(runtime.closeFallbackTimer);
      runtime.closeFallbackTimer = null;
    }
    runtime.isOpen = false;
    runtime.closing = false;

    if (runtime.messageHandler) {
      global.removeEventListener("message", runtime.messageHandler);
      runtime.messageHandler = null;
    }
    if (runtime.iframeEl) {
      try { runtime.iframeEl.src = "about:blank"; } catch (_) { }
      runtime.iframeEl = null;
    }
    if (runtime.rootEl && runtime.rootEl.parentNode) {
      runtime.rootEl.parentNode.removeChild(runtime.rootEl);
    }
    runtime.rootEl = null;

    try {
      if (typeof global.dispatchEvent === "function" && typeof global.CustomEvent === "function") {
        global.dispatchEvent(new global.CustomEvent("milvusFullscreenAppChanged", {
          detail: { appId: "coupleXunMi", open: false }
        }));
      }
    } catch (_) { }
  }

  function close() {
    if (!runtime.isOpen && !runtime.rootEl) return;
    if (runtime.closing) {
      finishCloseCleanup();
      return;
    }
    runtime.closing = true;
    // 两段式清理：先通知子页停白噪音/释 WakeLock/存档，收到确认或 160ms 超时后卸载 iframe
    postToIframe({ type: "XUNMI_FLUSH_AND_CLEANUP" });
    runtime.closeFallbackTimer = setTimeout(function () {
      finishCloseCleanup();
    }, 160);
  }

  function isOpen() {
    return Boolean(runtime.isOpen);
  }

  function open(opts) {
    var o = opts && typeof opts === "object" ? opts : {};
    runtime.taCharacter = o.taCharacter || null;

    if (runtime.isOpen && runtime.rootEl) {
      syncHostDataToIframe();
      return;
    }
    if (!global.document || !global.document.body) return;

    var old = global.document.getElementById(ROOT_ID);
    if (old && old.parentNode) old.parentNode.removeChild(old);

    runtime.isOpen = true;
    runtime.closing = false;

    var root = global.document.createElement("div");
    root.id = ROOT_ID;
    root.style.cssText =
      "position:fixed;inset:0;width:100%;height:100dvh;max-height:100%;z-index:99990;" +
      "background:#141E20;overflow:hidden;touch-action:manipulation;overscroll-behavior:contain;";

    var iframe = global.document.createElement("iframe");
    iframe.src = IFRAME_SRC + "?v=" + IFRAME_VERSION;
    iframe.setAttribute("title", "寻觅 · 自定义人物互动");
    iframe.setAttribute("allow", "autoplay; wake-lock");
    iframe.style.cssText = "width:100%;height:100%;border:0;display:block;background:#141E20;";

    iframe.addEventListener("load", function () {
      syncHostDataToIframe();
    });

    root.appendChild(iframe);
    runtime.rootEl = root;
    runtime.iframeEl = iframe;

    runtime.messageHandler = function (ev) {
      if (!runtime.iframeEl || ev.source !== runtime.iframeEl.contentWindow) return;
      var data = ev.data;
      if (!data || typeof data !== "object" || !data.type) return;

      if (data.type === "XUNMI_CLOSE") {
        close();
        return;
      }
      if (data.type === "XUNMI_CLEANUP_DONE") {
        if (runtime.closing) finishCloseCleanup();
        return;
      }
      if (data.type === "XUNMI_READY" || data.type === "XUNMI_REQUEST_SYNC") {
        syncHostDataToIframe();
        return;
      }
      if (data.type === "XUNMI_COMPANION_COMPLETE") {
        var res = recordCompanionCompletion(data.payload || {}, runtime.taCharacter);
        postToIframe({
          type: "XUNMI_COMPANION_COMPLETE_ACK",
          ok: Boolean(res && res.ok),
          deduplicated: Boolean(res && res.deduplicated)
        });
        return;
      }
      if (data.type === "XUNMI_SPEAK_LINE") {
        speakLineForCharacter(data.payload || {});
        return;
      }
      if (data.type === "XUNMI_STOP_VOICE") {
        stopHostVoicePlayback();
        return;
      }
    };

    global.addEventListener("message", runtime.messageHandler);
    global.document.body.appendChild(root);

    try {
      if (typeof global.dispatchEvent === "function" && typeof global.CustomEvent === "function") {
        global.dispatchEvent(new global.CustomEvent("milvusFullscreenAppChanged", {
          detail: { appId: "coupleXunMi", open: true }
        }));
      }
    } catch (_) { }
  }

  return {
    open: open,
    close: close,
    isOpen: isOpen,
    isValidSingleCharacter: isValidSingleCharacter,
    resolveCharAvatar: resolveCharAvatar,
    buildHostSyncPayload: buildHostSyncPayload,
    recordCompanionCompletion: recordCompanionCompletion,
    speakLineForCharacter: speakLineForCharacter,
    stopHostVoicePlayback: stopHostVoicePlayback
  };
});

