/**
 * Milvus/auto_moment_scheduler_engine.js
 * 「传讯 · 名士定时朋友圈与行为约束引擎」+「聊天支线防吞主线看门狗」独立模块化引擎
 *
 * 架构红线：
 * 1. 核心配置、约束校验、定时调度、设置面板 UI 与支线防覆盖看门狗 100% 独立封装，零膨胀 app.min.js
 * 2. 全程零 Emoji，零数据库版本升级，默认关闭定时发圈（绝不未经允许偷跑 API）
 * 3. 同时约束「定时发朋友圈」与「对话内 [发朋友圈:...] 标签」的每日上限与开关
 * 4. 支线防吞主线看门狗：在用户身处聊天支线（__branch_）期间，拦截任何误向主线 ID 执行的全量 saveMessages 覆写
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(root);
  } else {
    root.AutoMomentSchedulerEngine = factory(root);
  }
})(typeof window !== "undefined" ? window : globalThis, function (global) {
  "use strict";

  var PREFS_KEY = "milvus_auto_moment_prefs_v1";
  var TOAST_ID = "milvus-auto-moment-toast";
  var _busyPosting = false;
  var _schedulerTimer = null;
  var _guardInstalled = false;

  function safeJsonParse(raw, fallback) {
    try { return JSON.parse(raw); } catch (_) { return fallback; }
  }

  function getDateKey(ts) {
    var d = new Date(ts || Date.now());
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  }

  function createDefaultPref() {
    return {
      enabled: false,
      allowChatTagMoment: true,
      intervalHours: 6,
      dailyLimit: 2,
      quietHoursEnabled: true,
      imageMode: "auto", // "auto" | "text_only"
      lastPostedAt: 0,
      dailyCountDate: "",
      dailyCount: 0
    };
  }

  function getAllPrefs() {
    try {
      var raw = global.localStorage && global.localStorage.getItem(PREFS_KEY);
      var parsed = safeJsonParse(raw || "{}", {});
      return (parsed && typeof parsed === "object" && !Array.isArray(parsed)) ? parsed : {};
    } catch (_) {
      return {};
    }
  }

  function saveAllPrefs(map) {
    try {
      if (global.localStorage) {
        global.localStorage.setItem(PREFS_KEY, JSON.stringify(map || {}));
      }
    } catch (_) {}
  }

  function getPref(charId, nowTs) {
    var key = String(charId || "");
    var all = getAllPrefs();
    var merged = Object.assign(createDefaultPref(), (key && all[key]) ? all[key] : {});
    var today = getDateKey(nowTs);
    if (merged.dailyCountDate !== today) {
      merged.dailyCountDate = today;
      merged.dailyCount = 0;
    }
    return merged;
  }

  function savePref(charId, patch) {
    var key = String(charId || "");
    if (!key) return createDefaultPref();
    var all = getAllPrefs();
    var cur = getPref(key);
    var next = Object.assign({}, cur, patch || {});
    all[key] = next;
    saveAllPrefs(all);
    return next;
  }

  function isQuietHour(ts) {
    var h = new Date(ts || Date.now()).getHours();
    return h >= 23 || h < 7;
  }

  // ==================== 1. 四重行为约束校验 ====================

  function canPostMomentNow(charId, triggerSource, nowTs) {
    var now = Number(nowTs) || Date.now();
    var pref = getPref(charId, now);
    var src = String(triggerSource || "scheduler");

    if (src === "manual_test") {
      return { allowed: true, reason: "manual_test", pref: pref };
    }

    if (pref.dailyLimit > 0 && pref.dailyCount >= pref.dailyLimit) {
      return { allowed: false, reason: "daily_limit_reached", pref: pref };
    }

    if (src === "chat_tag") {
      if (pref.allowChatTagMoment === false) {
        return { allowed: false, reason: "chat_tag_disabled", pref: pref };
      }
      return { allowed: true, reason: "ok", pref: pref };
    }

    // scheduler
    if (!pref.enabled) {
      return { allowed: false, reason: "scheduler_disabled", pref: pref };
    }
    if (pref.quietHoursEnabled && isQuietHour(now)) {
      return { allowed: false, reason: "quiet_hours", pref: pref };
    }
    var intervalMs = Math.max(1, Number(pref.intervalHours) || 6) * 3600 * 1000;
    if (pref.lastPostedAt > 0 && (now - pref.lastPostedAt) < intervalMs) {
      return { allowed: false, reason: "interval_cooldown", nextAt: pref.lastPostedAt + intervalMs, pref: pref };
    }
    return { allowed: true, reason: "ok", pref: pref };
  }

  function recordMomentPosted(charId, nowTs) {
    var now = Number(nowTs) || Date.now();
    var cur = getPref(charId, now);
    return savePref(charId, {
      lastPostedAt: now,
      dailyCountDate: getDateKey(now),
      dailyCount: (Number(cur.dailyCount) || 0) + 1
    });
  }

  function flashToast(text) {
    try {
      if (!global.document || !global.document.body || !text) return;
      var old = global.document.getElementById(TOAST_ID);
      if (old && old.parentNode) old.parentNode.removeChild(old);
      var el = global.document.createElement("div");
      el.id = TOAST_ID;
      el.textContent = text;
      el.style.cssText =
        "position:fixed;left:50%;top:max(18px,env(safe-area-inset-top));transform:translateX(-50%);" +
        "z-index:100150;background:rgba(46,37,29,0.94);color:#FBF5E8;padding:8px 15px;" +
        "border-radius:999px;font-size:12px;font-weight:600;letter-spacing:0.3px;" +
        "box-shadow:0 8px 24px rgba(0,0,0,0.26);border:1px solid rgba(214,162,92,0.45);" +
        "max-width:88vw;text-align:center;pointer-events:none;transition:opacity 0.3s ease;";
      global.document.body.appendChild(el);
      setTimeout(function () { el.style.opacity = "0"; }, 2600);
      setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 2950);
    } catch (_) {}
  }

  // ==================== 2. 定时主动发圈生成器 ====================

  function loadActiveUserPersonaText() {
    try {
      var list = safeJsonParse((global.localStorage && global.localStorage.getItem("user_personas")) || "[]", []);
      var activeId = global.localStorage && global.localStorage.getItem("active_persona_id");
      if (Array.isArray(list) && list.length > 0) {
        var hit = activeId ? list.find(function (p) { return p && String(p.id) === String(activeId); }) : list[0];
        if (!hit) hit = list[0];
        if (hit && hit.name) {
          return "用户姓名：" + hit.name + (hit.personality ? "；性格：" + hit.personality : "") + (hit.background ? "；背景：" + hit.background : "");
        }
      }
    } catch (_) {}
    return "用户：广陵王";
  }

  async function publishScheduledMomentForChar(character) {
    if (!character || !character.id || typeof global.sendToLLM !== "function") return false;
    var check = canPostMomentNow(character.id, "scheduler");
    if (!check.allowed) return false;

    var pref = check.pref;
    var profile = character.profile || {};
    var recentChatText = "";
    try {
      // 严格仅读取主线聊天记录（character.id），绝不读取支线！
      if (global.chatHistoryStore && typeof global.chatHistoryStore.getMessages === "function") {
        var res = await global.chatHistoryStore.getMessages(character.id, 1, 200);
        var msgs = (res && Array.isArray(res.messages)) ? res.messages.slice(-12) : [];
        if (msgs.length > 0) {
          recentChatText = msgs.map(function (m) {
            return (m.isMe ? "用户" : (character.name || "我")) + "：" + String(m.text || "[互动]").slice(0, 80);
          }).join("\n");
        }
      }
    } catch (_) {}

    var sixLines = [
      "角色姓名：" + (character.name || "名士") + "（ID：" + character.id + "）",
      profile.mbti ? ("MBTI：" + profile.mbti) : "",
      profile.zodiac || profile.constellation ? ("星座：" + (profile.zodiac || profile.constellation)) : "",
      profile.speechStyle || profile.languageStyle ? ("语言风格：" + (profile.speechStyle || profile.languageStyle)) : "",
      profile.personality || character.personality ? ("性格特点：" + (profile.personality || character.personality)) : "",
      profile.background || character.description ? ("个人背景：" + String(profile.background || character.description).slice(0, 220)) : ""
    ].filter(Boolean).join("\n");

    var prompt = [
      "你现在就是以下角色，此刻你想自主发一条自然真实的朋友圈日常动态：",
      sixLines,
      "当前用户设定：" + loadActiveUserPersonaText(),
      recentChatText ? ("【你与用户近期主线聊天记录（可自然呼应，勿生硬复读）】\n" + recentChatText) : "",
      '请严格输出合法 JSON（不要输出其他文字，严禁使用 Emoji）：{"moment_text":"20~90字贴合本人语气的朋友圈文案","image_prompt":"20~35 words English visual scene prompt, no text, no watermark"}'
    ].filter(Boolean).join("\n\n");

    var rawReply = await new Promise(function (resolve, reject) {
      var done = false;
      var timer = setTimeout(function () { if (!done) { done = true; reject(new Error("timeout")); } }, 30000);
      global.sendToLLM(
        [
          { role: "system", content: "你是角色朋友圈动态生成器，严格按 JSON 输出符合角色口吻的自然日常动态。" },
          { role: "user", content: prompt }
        ],
        { temperature: 0.85, top_p: 0.94, disableMCP: true },
        function (txt) { if (!done) { done = true; clearTimeout(timer); resolve(String(txt || "")); } },
        function (err) { if (!done) { done = true; clearTimeout(timer); reject(new Error(String(err || "LLM_ERR"))); } }
      );
    });

    var momentText = "";
    var imagePrompt = "";
    var mJson = rawReply.match(/\{[\s\S]*\}/);
    if (mJson) {
      var parsed = safeJsonParse(mJson[0], null);
      if (parsed && parsed.moment_text) {
        momentText = String(parsed.moment_text).trim();
        imagePrompt = String(parsed.image_prompt || "").trim();
      }
    }
    if (!momentText) return false;

    var imageUrl = null;
    if (pref.imageMode !== "text_only" && typeof global.generateAIImage === "function" && imagePrompt) {
      try {
        var cleanEn = imagePrompt.replace(/[\u4e00-\u9fa5]/g, "").trim();
        if (cleanEn.length >= 10) {
          imageUrl = await global.generateAIImage(cleanEn + ", cinematic lighting, aesthetic, no text, no watermark", { ignoreDisabled: false });
        }
      } catch (_) {}
    }

    var now = Date.now();
    var newMoment = {
      id: now,
      char: {
        id: character.id,
        name: character.name || "名士",
        avatar: character.avatar || null,
        avatarColor: character.avatarColor || "#85C9D9",
        avatarBg: character.avatarBg || character.avatarColor || "#85C9D9",
        iconColor: character.iconColor || "#666",
        themeColor: character.themeColor || "#EAD6D6"
      },
      text: momentText,
      color: character.themeColor || "#EAD6D6",
      image: imageUrl,
      timestamp: now,
      time: new Date(now).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
      likes: [],
      comments: []
    };

    var existingMoments = [];
    try {
      if (global.chatCharacterStore && typeof global.chatCharacterStore.get === "function") {
        var idbRec = await global.chatCharacterStore.get("moments_data");
        if (idbRec && Array.isArray(idbRec.data)) existingMoments = idbRec.data;
      }
    } catch (_) {}
    if (existingMoments.length === 0) {
      existingMoments = safeJsonParse((global.localStorage && global.localStorage.getItem("t8_moments")) || "[]", []);
    }
    var updatedMoments = [newMoment].concat(existingMoments.filter(function (m) { return m && m.id !== newMoment.id; }));
    if (typeof global.saveMomentsToLocalStorageSafe === "function") {
      global.saveMomentsToLocalStorageSafe(updatedMoments);
    } else if (global.localStorage) {
      try { global.localStorage.setItem("t8_moments", JSON.stringify(updatedMoments.slice(0, 80))); } catch (_) {}
    }
    try {
      if (global.chatCharacterStore && typeof global.chatCharacterStore.save === "function") {
        await global.chatCharacterStore.save({ id: "moments_data", data: updatedMoments, updatedAt: now });
      }
    } catch (_) {}

    recordMomentPosted(character.id, now);
    if (typeof global.dispatchEvent === "function" && typeof global.CustomEvent === "function") {
      global.dispatchEvent(new global.CustomEvent("momentsUpdated", { detail: { moment: newMoment } }));
    }
    flashToast("「" + (character.name || "名士") + "」刚发了一条新朋友圈");
    return true;
  }

  async function tickScheduler() {
    if (_busyPosting) return;
    if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
    var allPrefs = getAllPrefs();
    var enabledIds = Object.keys(allPrefs).filter(function (id) {
      return allPrefs[id] && allPrefs[id].enabled;
    });
    if (enabledIds.length === 0) return;

    var chars = [];
    try {
      if (global.chatCharacterStore && typeof global.chatCharacterStore.getAll === "function") {
        chars = await global.chatCharacterStore.getAll();
      }
    } catch (_) {}
    if (!Array.isArray(chars) || chars.length === 0) {
      chars = safeJsonParse((global.localStorage && global.localStorage.getItem("t8_chat_list")) || "[]", []);
    }

    for (var i = 0; i < enabledIds.length; i++) {
      var cid = enabledIds[i];
      if (!canPostMomentNow(cid, "scheduler").allowed) continue;
      var hit = chars.find(function (c) { return c && String(c.id) === String(cid); });
      if (!hit) continue;
      _busyPosting = true;
      try {
        await publishScheduledMomentForChar(hit);
      } catch (_) {}
      _busyPosting = false;
      break; // 单次心跳最多发 1 条，防并发限流
    }
  }

  function startScheduler() {
    if (_schedulerTimer || typeof setInterval !== "function") return;
    _schedulerTimer = setInterval(function () {
      tickScheduler().catch(function () {});
    }, 60000);
  }

  // ==================== 3. 聊天支线「防吞主线」看门狗 ====================

  function installBranchMainlineGuard() {
    if (_guardInstalled) return true;
    var store = global.chatHistoryStore;
    if (!store || typeof store.saveMessages !== "function") return false;
    if (store.__milvusBranchGuardWrapped) {
      _guardInstalled = true;
      return true;
    }

    var origSaveMessages = store.saveMessages.bind(store);
    store.saveMessages = async function (characterId, messages) {
      var ctx = global.__MILVUS_ACTIVE_CHAT_STORAGE__;
      var targetId = characterId;
      if (
        !global.__MILVUS_ALLOW_MAINLINE_MERGE__ &&
        ctx &&
        ctx.activeBranchId &&
        ctx.activeBranchId !== "main" &&
        ctx.activeStorageId &&
        String(ctx.activeStorageId).indexOf("__branch_") > 0 &&
        String(characterId) === String(ctx.baseChatId)
      ) {
        // 拦截支线期间误写主线的全量 saveMessages，安全纠偏至当前支线存储键
        try {
          console.warn("[BranchMainlineGuard] 已拦截支线期对主线(" + characterId + ")的误覆写，自动重定向至支线:", ctx.activeStorageId);
        } catch (_) {}
        targetId = ctx.activeStorageId;
      }
      return origSaveMessages(targetId, messages);
    };
    store.__milvusBranchGuardWrapped = true;
    _guardInstalled = true;
    return true;
  }

  // ==================== 4. 对话偏好设置内嵌控制台组件 ====================

  function AutoMomentSettingsCard(props) {
    var React = global.React;
    if (!React || !props || props.isGroup) return null;
    var h = React.createElement;
    var chatData = props.chatData || {};
    var charId = chatData.id !== undefined ? String(chatData.id) : "";
    var charName = chatData.name || "名士";
    if (!charId) return null;

    var statePair = React.useState(function () { return getPref(charId); });
    var pref = statePair[0], setPref = statePair[1];

    React.useEffect(function () {
      setPref(getPref(charId));
    }, [charId]);

    function update(patch) {
      var next = savePref(charId, patch);
      setPref(next);
    }

    var pillBtn = function (active) {
      return {
        border: active ? "1px solid #C25528" : "1px solid #E5D7C6",
        background: active ? "rgba(194,85,40,0.12)" : "#FFFFFF",
        color: active ? "#B0461E" : "#6E5D4E",
        borderRadius: "999px",
        padding: "3px 9px",
        fontSize: "11px",
        fontWeight: active ? 700 : 500,
        cursor: "pointer"
      };
    };

    var nextStr = "未开启定时";
    if (pref.enabled) {
      if (pref.dailyCount >= pref.dailyLimit) {
        nextStr = "今日已达发圈上限，明日恢复";
      } else if (pref.lastPostedAt > 0) {
        var nextAt = pref.lastPostedAt + (Number(pref.intervalHours) || 6) * 3600 * 1000;
        if (nextAt <= Date.now()) nextStr = "待下次心跳触发";
        else {
          var nd = new Date(nextAt);
          nextStr = "预计 " + String(nd.getHours()).padStart(2, "0") + ":" + String(nd.getMinutes()).padStart(2, "0") + " 后可发";
        }
      } else {
        nextStr = "已开启，将按周期择机发布";
      }
    }

    return h(
      "div",
      {
        style: {
          marginTop: "10px",
          paddingTop: "10px",
          borderTop: "1px dashed #F1D5B5",
          display: "flex",
          flexDirection: "column",
          gap: "9px",
          width: "100%"
        }
      },
      h(
        "div",
        { style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px" } },
        h(
          "div",
          null,
          h("div", { style: { fontSize: "12.5px", fontWeight: 700, color: "#4A3626" } }, "定时主动发朋友圈"),
          h("div", { style: { fontSize: "10.5px", color: "#8C7866", marginTop: "2px" } }, "开启后「" + charName + "」将结合主线聊天与人设按周期发圈（默认关）")
        ),
        h(
          "label",
          { className: "toggle-switch" },
          h("input", {
            type: "checkbox",
            className: "toggle-input",
            checked: Boolean(pref.enabled),
            onChange: function (e) { update({ enabled: e.target.checked }); }
          }),
          h("span", { className: "toggle-slider" })
        )
      ),
      h(
        "div",
        { style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px" } },
        h(
          "div",
          null,
          h("div", { style: { fontSize: "12px", fontWeight: 600, color: "#4A3626" } }, "允许对话中顺手发圈"),
          h("div", { style: { fontSize: "10.5px", color: "#8C7866" } }, "关闭后角色聊天回复不再自动附带发朋友圈行为")
        ),
        h(
          "label",
          { className: "toggle-switch" },
          h("input", {
            type: "checkbox",
            className: "toggle-input",
            checked: pref.allowChatTagMoment !== false,
            onChange: function (e) { update({ allowChatTagMoment: e.target.checked }); }
          }),
          h("span", { className: "toggle-slider" })
        )
      ),
      h(
        "div",
        { style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: "6px", flexWrap: "wrap", fontSize: "11.5px", color: "#6E5D4E" } },
        h("span", null, "定时间隔："),
        h(
          "div",
          { style: { display: "flex", gap: "5px", flexWrap: "wrap" } },
          [2, 6, 12, 24].map(function (hrs) {
            return h("button", { key: hrs, type: "button", style: pillBtn(Number(pref.intervalHours) === hrs), onClick: function () { update({ intervalHours: hrs }); } }, hrs + "小时");
          })
        )
      ),
      h(
        "div",
        { style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: "6px", flexWrap: "wrap", fontSize: "11.5px", color: "#6E5D4E" } },
        h("span", null, "每日发圈上限："),
        h(
          "div",
          { style: { display: "flex", gap: "5px", flexWrap: "wrap" } },
          [1, 2, 3, 5].map(function (lim) {
            return h("button", { key: lim, type: "button", style: pillBtn(Number(pref.dailyLimit) === lim), onClick: function () { update({ dailyLimit: lim }); } }, lim + "条/天");
          })
        )
      ),
      h(
        "div",
        { style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: "6px", flexWrap: "wrap", fontSize: "11.5px", color: "#6E5D4E" } },
        h("span", null, "深夜静音(23-7点) & 配图："),
        h(
          "div",
          { style: { display: "flex", gap: "5px", flexWrap: "wrap" } },
          h("button", { type: "button", style: pillBtn(Boolean(pref.quietHoursEnabled)), onClick: function () { update({ quietHoursEnabled: !pref.quietHoursEnabled }); } }, pref.quietHoursEnabled ? "静音：开" : "静音：关"),
          h("button", { type: "button", style: pillBtn(pref.imageMode === "text_only"), onClick: function () { update({ imageMode: pref.imageMode === "text_only" ? "auto" : "text_only" }); } }, pref.imageMode === "text_only" ? "仅纯文字" : "按全局配图")
        )
      ),
      h(
        "div",
        { style: { fontSize: "10.5px", color: "#8C7866", background: "rgba(254,215,170,0.22)", borderRadius: "8px", padding: "5px 9px" } },
        "今日已发 " + pref.dailyCount + " / " + pref.dailyLimit + " 条 · " + nextStr
      )
    );
  }

  // 自动启动心跳与安装看门狗（若 chatHistoryStore 尚未挂好则延后重试一次）
  startScheduler();
  if (!installBranchMainlineGuard() && typeof setTimeout === "function") {
    setTimeout(installBranchMainlineGuard, 1500);
  }

  return {
    version: "1.0.0",
    getPref: getPref,
    savePref: savePref,
    canPostMomentNow: canPostMomentNow,
    recordMomentPosted: recordMomentPosted,
    publishScheduledMomentForChar: publishScheduledMomentForChar,
    tickScheduler: tickScheduler,
    installBranchMainlineGuard: installBranchMainlineGuard,
    AutoMomentSettingsCard: AutoMomentSettingsCard
  };
});

