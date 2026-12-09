/**
 * Milvus/plot_astrolabe_engine.js
 * 「传讯私聊 · 构思仪」独立模块化引擎
 *
 * 核心能力：
 * 1. 读取当前私聊角色完整配置（姓名、ID、MBTI、星座、语言风格、性格特点、个人背景）
 *    + 用户从设置-身份配置库选择的当前激活身份
 *    + 用户在设置-世界书设置中开启的世界书条目
 * 2. 多维倾向自由组合：格局尺度（小家日常/市井烟火/东汉政局/权谋暗涌等）× 脑洞基调（温馨/心动拉扯/悬疑刀糖/荒诞离谱等）× 可选灵感词
 * 3. 一次生成 10 个高质感可玩情节（剧目名 + 标签 + 梗概 + 开场引子），支持防撞车一键「换一批」
 * 4. 专属 IndexedDB（milvus_plot_astrolabe_idb）按角色持久化（最近一批 + 收藏夹 + 倾向偏好）
 * 5. 支持收藏、复制开场引子、一键填入私聊输入框（React 兼容 input 事件触发）
 * 6. 全程零 Emoji（手绘极简矢量 SVG）
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(root);
  } else {
    root.PlotAstrolabeEngine = factory(root);
  }
})(typeof window !== "undefined" ? window : globalThis, function (global) {
  "use strict";

  var DB_NAME = "milvus_plot_astrolabe_idb";
  var DB_VERSION = 1;
  var STORE_STATES = "char_states";
  var MODAL_ID = "milvus-plot-astrolabe-modal";
  var TOAST_ID = "milvus-plot-astrolabe-toast";

  var SCALE_OPTIONS = [
    { id: "any", label: "不限混搭" },
    { id: "home", label: "小家日常" },
    { id: "market", label: "市井烟火" },
    { id: "court", label: "东汉政局" },
    { id: "scheme", label: "权谋暗涌" }
  ];

  var TONE_OPTIONS = [
    { id: "any", label: "随意惊喜" },
    { id: "warm", label: "温馨治愈" },
    { id: "tension", label: "心动拉扯" },
    { id: "suspense", label: "悬疑刀糖" },
    { id: "absurd", label: "荒诞离谱" },
    { id: "banter", label: "欢喜冤家" }
  ];

  function escHtml(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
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
        "z-index:100280;background:rgba(42,38,32,0.95);color:#FAF6EE;padding:8px 16px;" +
        "border-radius:999px;font-size:12px;font-weight:bold;letter-spacing:0.4px;" +
        "box-shadow:0 8px 24px rgba(0,0,0,0.28);border:1px solid rgba(212,184,138,0.5);" +
        "pointer-events:none;transition:opacity 0.3s ease;font-family:'Noto Serif SC','Songti SC',serif;";
      global.document.body.appendChild(el);
      setTimeout(function () { el.style.opacity = "0"; }, 2000);
      setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 2350);
    } catch (_) {}
  }

  // ==================== 1. 专属 IndexedDB（按角色隔离持久化） ====================
  function openAstrolabeDB() {
    return new Promise(function (resolve, reject) {
      if (typeof indexedDB === "undefined") {
        reject(new Error("当前环境不支持 IndexedDB"));
        return;
      }
      var req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = function (e) {
        var db = e.target.result;
        if (!db.objectStoreNames.contains(STORE_STATES)) {
          db.createObjectStore(STORE_STATES, { keyPath: "charKey" });
        }
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error || new Error("打开构思仪数据库失败")); };
    });
  }

  async function loadCharAstrolabeState(charKey) {
    var key = String(charKey || "default");
    try {
      var db = await openAstrolabeDB();
      return await new Promise(function (resolve) {
        var tx = db.transaction(STORE_STATES, "readonly");
        var req = tx.objectStore(STORE_STATES).get(key);
        req.onsuccess = function () {
          resolve(req.result || {
            charKey: key,
            lastBatch: [],
            favorites: [],
            prefs: { scale: "any", tone: "any", keyword: "" },
            updatedAt: 0
          });
        };
        req.onerror = function () {
          resolve({ charKey: key, lastBatch: [], favorites: [], prefs: { scale: "any", tone: "any", keyword: "" }, updatedAt: 0 });
        };
      });
    } catch (_) {
      return { charKey: key, lastBatch: [], favorites: [], prefs: { scale: "any", tone: "any", keyword: "" }, updatedAt: 0 };
    }
  }

  async function saveCharAstrolabeState(stateObj) {
    if (!stateObj || !stateObj.charKey) return false;
    try {
      var db = await openAstrolabeDB();
      return await new Promise(function (resolve) {
        var tx = db.transaction(STORE_STATES, "readwrite");
        var req = tx.objectStore(STORE_STATES).put(stateObj);
        req.onsuccess = function () { resolve(true); };
        req.onerror = function () { resolve(false); };
      });
    } catch (_) {
      return false;
    }
  }

  // ==================== 2. 上下文采集器 + 10 情节 Prompt 构造器 ====================
  function getActiveUserPersona() {
    try {
      var list = JSON.parse(global.localStorage.getItem("user_personas") || "[]");
      var aid = global.localStorage.getItem("active_persona_id");
      if (aid && Array.isArray(list)) {
        return list.find(function (p) { return p && p.id == aid; }) || null;
      }
    } catch (_) {}
    return null;
  }

  function formatCharacterProfile(chatData, fallbackName, fallbackId) {
    var cd = chatData || {};
    var p = cd.profile || {};
    var name = cd.name || p.name || fallbackName || "名士";
    var id = cd.id !== undefined ? cd.id : (fallbackId !== undefined ? fallbackId : "未知");
    var lines = [
      "【当前对话角色完整配置】",
      "- 角色姓名与ID：" + name + "（ID: " + id + "）"
    ];
    if (p.mbti) lines.push("- MBTI 性格类型：" + p.mbti);
    if (p.constellation || p.zodiac) lines.push("- 星座：" + (p.constellation || p.zodiac));
    if (p.style) lines.push("- 语言风格：" + p.style);
    if (p.personality) lines.push("- 性格特点：" + p.personality);
    if (p.background) lines.push("- 个人背景：" + p.background);
    return lines.join("\n");
  }

  function findOptionLabel(list, id) {
    var found = list.find(function (x) { return x.id === id; });
    return found ? found.label : "不限";
  }

  function buildPlotAstrolabePrompt(ctx) {
    var chatData = ctx.chatData || {};
    var charName = chatData.name || (chatData.profile && chatData.profile.name) || ctx.charName || "名士";
    var charId = chatData.id !== undefined ? chatData.id : ctx.charId;
    var myPersona = ctx.myPersona;
    var userName = (chatData.profile && chatData.profile.userNickname) || (myPersona && myPersona.name) || ctx.userName || "用户";
    var worldContext = ctx.worldContext || "";
    var scaleLabel = findOptionLabel(SCALE_OPTIONS, ctx.scale || "any");
    var toneLabel = findOptionLabel(TONE_OPTIONS, ctx.tone || "any");
    var keyword = String(ctx.keyword || "").trim();
    var excludeTitles = Array.isArray(ctx.excludeTitles) ? ctx.excludeTitles.filter(Boolean).slice(-20) : [];

    var sysPrompt = "你是顶级互动剧情策划师与同人脑洞大师。你要围绕角色【" + charName + "】与用户【" + userName + "】的人设、性格化学反应、身份背景以及世界书设定，精准策划 10 个极具画面感、反差感与可玩性的角色扮演情节引子。切忌敷衍套话，每一个情节都必须紧扣角色独有的性格、MBTI 行为习惯与语言风格，让用户一看就想立刻发消息开演。必须严格输出纯 JSON 对象。";

    var blocks = [];
    blocks.push(formatCharacterProfile(chatData, charName, charId));

    var uLines = ["【用户身份配置库当前设定】", "- 称呼：" + userName];
    if (myPersona) {
      if (myPersona.name) uLines.push("- 身份名：" + myPersona.name);
      if (myPersona.personality) uLines.push("- 性格设定：" + myPersona.personality);
      if (myPersona.background) uLines.push("- 身份背景：" + myPersona.background);
    }
    blocks.push(uLines.join("\n"));

    if (worldContext && String(worldContext).trim()) {
      blocks.push("【已开启的世界书条目】\n" + String(worldContext).trim().slice(0, 2400));
    }

    var prefLines = [
      "【本次构思倾向要求】",
      "- 格局尺度：" + scaleLabel + (scaleLabel === "不限混搭" ? "（请自由涵盖从小家日常、市井烟火到东汉政局权谋的多元跨度）" : ""),
      "- 脑洞基调：" + toneLabel + (toneLabel === "随意惊喜" ? "（兼顾温馨、心动拉扯、悬疑刀糖与脑洞离谱，题材丰富不单调）" : "")
    ];
    if (keyword) prefLines.push("- 用户指定灵感词：" + keyword);
    if (excludeTitles.length > 0) {
      prefLines.push("- 换一批避重约束（禁止与以下已出剧目雷同）：" + excludeTitles.join("、"));
    }
    blocks.push(prefLines.join("\n"));

    blocks.push([
      "【输出格式要求】",
      "1. 恰好生成 10 个风格鲜明、互不重复的可玩情节；",
      "2. 每个情节包含：title（6~14字剧目名）、tag（如「东汉政局·权谋」或「小家日常·离谱」）、premise（35~65字情节梗概，点明冲突与角色反差）、opening（25~50字，用户可直接发给角色的第一句开场白或场景引子）；",
      "3. 必须严格输出纯 JSON 对象，不要包裹 ```json，直接以 { 开头、} 结尾：",
      '{ "plots": [ { "title": "剧目名", "tag": "尺度·基调", "premise": "情节梗概", "opening": "可直接发送的开场引子" } ] }'
    ].join("\n"));

    return { sysPrompt: sysPrompt, userPrompt: blocks.join("\n\n") };
  }

  // ==================== 3. 4 级容错 JSON 解析器 ====================
  function parsePlotsJson(reply) {
    var raw = String(reply || "").replace(/```json|```/gi, "").trim();
    var arr = null;
    var tryParse = function (s) {
      if (!s) return null;
      try { return JSON.parse(s); } catch (_) { return null; }
    };

    // Level 1: 直接解析
    var p1 = tryParse(raw);
    if (p1 && Array.isArray(p1.plots)) arr = p1.plots;
    else if (Array.isArray(p1)) arr = p1;

    // Level 2: 精准提取 [...] 数组（免疫尾部多余大括号 }}）
    if (!arr) {
      var fb = raw.indexOf("[");
      var lb = raw.lastIndexOf("]");
      if (fb !== -1 && lb > fb) {
        var p2 = tryParse(raw.slice(fb, lb + 1).replace(/,\s*([}\]])/g, "$1"));
        if (Array.isArray(p2)) arr = p2;
      }
    }

    // Level 3: 逐个削去尾部多余大括号重试
    if (!arr) {
      var mObj = raw.match(/\{[\s\S]*\}/);
      if (mObj) {
        var cleaned = mObj[0].replace(/,\s*([}\]])/g, "$1");
        while (cleaned.length > 2 && !arr) {
          var p3 = tryParse(cleaned);
          if (p3 && Array.isArray(p3.plots)) { arr = p3.plots; break; }
          if (cleaned.charAt(cleaned.length - 1) === "}") cleaned = cleaned.slice(0, -1).trim();
          else break;
        }
      }
    }

    // Level 4: 逐项正则兜底
    if (!arr) {
      var extracted = [];
      var itemRe = /\{[^{}]*"title"\s*:\s*"((?:[^"\\]|\\.)*)"[^{}]*"premise"\s*:\s*"((?:[^"\\]|\\.)*)"[^{}]*\}/g;
      var m;
      while ((m = itemRe.exec(raw)) !== null) {
        var block = m[0];
        var mt = block.match(/"tag"\s*:\s*"((?:[^"\\]|\\.)*)"/);
        var mo = block.match(/"opening"\s*:\s*"((?:[^"\\]|\\.)*)"/);
        extracted.push({
          title: m[1].replace(/\\"/g, '"').trim(),
          tag: mt ? mt[1].replace(/\\"/g, '"').trim() : "灵感构思",
          premise: m[2].replace(/\\"/g, '"').trim(),
          opening: mo ? mo[1].replace(/\\"/g, '"').trim() : ""
        });
      }
      if (extracted.length > 0) arr = extracted;
    }

    if (!Array.isArray(arr)) return [];
    var now = Date.now();
    return arr.map(function (it, idx) {
      return {
        id: "plot_" + now + "_" + idx + "_" + Math.random().toString(36).slice(2, 5),
        title: String((it && it.title) || ("灵感构思 #" + (idx + 1))).trim().slice(0, 28),
        tag: String((it && it.tag) || "自由构思").trim().slice(0, 18),
        premise: String((it && (it.premise || it.desc || it.summary)) || "").trim().slice(0, 140),
        opening: String((it && (it.opening || it.hook || it.prompt)) || "").trim().slice(0, 120)
      };
    }).filter(function (x) { return Boolean(x.premise || x.opening); }).slice(0, 10);
  }

  function callLLMJson(sysPrompt, userPrompt) {
    return new Promise(function (resolve, reject) {
      if (typeof global.sendToLLM !== "function") {
        reject(new Error("请先在设置中配置 API 接口"));
        return;
      }
      global.sendToLLM(
        [
          { role: "system", content: sysPrompt },
          { role: "user", content: userPrompt }
        ],
        null,
        function (reply) { resolve(reply); },
        function (err) { reject(new Error((err && err.message) || String(err || "构思仪生成失败"))); }
      );
    });
  }

  // ==================== 4. 一键回填私聊输入框（React 兼容） ====================
  function fillChatInputField(text) {
    if (!global.document || !text) return false;
    var el = global.document.querySelector(".chat-input-field");
    if (!el) return false;
    try {
      var proto = el.tagName === "TEXTAREA" ? global.HTMLTextAreaElement.prototype : global.HTMLInputElement.prototype;
      var setter = Object.getOwnPropertyDescriptor(proto, "value").set;
      if (setter) setter.call(el, text);
      else el.value = text;
      el.dispatchEvent(new global.Event("input", { bubbles: true }));
      el.focus && el.focus();
      return true;
    } catch (_) {
      return false;
    }
  }

  // ==================== 5. 极简古风 DOM 浮层 UI（0 Emoji，手绘矢量 SVG） ====================
  async function openModal(opts) {
    if (!global.document || !global.document.body) return;
    var old = global.document.getElementById(MODAL_ID);
    if (old && old.parentNode) old.parentNode.removeChild(old);

    var o = opts || {};
    var chatData = o.chatData || {};
    var charName = chatData.name || (chatData.profile && chatData.profile.name) || o.charName || "名士";
    var charId = chatData.id !== undefined ? chatData.id : o.charId;
    var charKey = String(charId !== undefined && charId !== null && charId !== "" ? charId : charName);
    var myPersona = getActiveUserPersona();

    var state = await loadCharAstrolabeState(charKey);
    var activeTab = "batch"; // "batch" | "fav"
    var isBusy = false;

    var overlay = global.document.createElement("div");
    overlay.id = MODAL_ID;
    overlay.style.cssText =
      "position:fixed;inset:0;z-index:100190;background:rgba(22,19,15,0.56);" +
      "display:flex;flex-direction:column;justify-content:flex-end;" +
      "font-family:'Noto Serif SC','Source Han Serif SC','Songti SC',serif;";

    var panel = global.document.createElement("div");
    panel.style.cssText =
      "width:100%;height:90vh;max-height:92vh;background:#FAF8F4;border-top-left-radius:24px;border-top-right-radius:24px;" +
      "display:flex;flex-direction:column;overflow:hidden;color:#2C2823;box-shadow:0 -12px 36px rgba(0,0,0,0.22);";

    var closeModal = function () {
      if (overlay.parentNode) overlay.parentNode.removeChild(overlay);
    };

    var astrolabeSvg =
      '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#6E5636" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">' +
        '<circle cx="12" cy="12" r="9"/>' +
        '<ellipse cx="12" cy="12" rx="9" ry="4" transform="rotate(-28 12 12)"/>' +
        '<circle cx="12" cy="12" r="2.2" fill="#C79F5B" stroke="#6E5636"/>' +
        '<path d="M12 1.5V4M12 20V22.5"/>' +
      '</svg>';

    var starSvg = function (filled) {
      return '<svg width="13" height="13" viewBox="0 0 24 24" fill="' + (filled ? "#B8843B" : "none") + '" stroke="' + (filled ? "#B8843B" : "#8B8173") + '" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 15.1 8.3 22 9.3 17 14.1 18.2 21 12 17.7 5.8 21 7 14.1 2 9.3 8.9 8.3 12 2"/></svg>';
    };

    var isFav = function (plot) {
      return (state.favorites || []).some(function (f) { return f.title === plot.title && f.premise === plot.premise; });
    };

    var render = function () {
      var list = activeTab === "fav" ? (state.favorites || []) : (state.lastBatch || []);
      var scaleHtml = SCALE_OPTIONS.map(function (opt) {
        var act = (state.prefs.scale || "any") === opt.id;
        return '<button type="button" data-scale="' + opt.id + '" style="padding:5px 10px;border-radius:999px;border:1px solid ' + (act ? "#2C2823" : "#DDD5C6") + ';background:' + (act ? "#2C2823" : "#FFFFFF") + ';color:' + (act ? "#FFFFFF" : "#645C50") + ';font-size:11.5px;font-weight:bold;cursor:pointer;white-space:nowrap;">' + escHtml(opt.label) + '</button>';
      }).join("");

      var toneHtml = TONE_OPTIONS.map(function (opt) {
        var act = (state.prefs.tone || "any") === opt.id;
        return '<button type="button" data-tone="' + opt.id + '" style="padding:5px 10px;border-radius:999px;border:1px solid ' + (act ? "#6E5636" : "#DDD5C6") + ';background:' + (act ? "#6E5636" : "#FFFFFF") + ';color:' + (act ? "#FFFFFF" : "#645C50") + ';font-size:11.5px;font-weight:bold;cursor:pointer;white-space:nowrap;">' + escHtml(opt.label) + '</button>';
      }).join("");

      var cardsHtml = "";
      if (isBusy) {
        cardsHtml =
          '<div style="padding:48px 16px;text-align:center;color:#7C6F5D;font-size:13px;">' +
            '<div style="font-weight:bold;margin-bottom:6px;">构思仪运转中 · 正在推演 10 幕专属情节...</div>' +
            '<div style="font-size:11.5px;color:#9B9182;">正在结合 ' + escHtml(charName) + ' 的人设、你的身份设定与世界书构思</div>' +
          '</div>';
      } else if (list.length === 0) {
        cardsHtml =
          '<div style="padding:48px 18px;text-align:center;color:#978E81;font-size:12.5px;line-height:1.7;">' +
            (activeTab === "fav"
              ? "尚未收藏任何情节，回到「本次推演」点亮星标即可永久珍藏。"
              : "选好上方的格局尺度与脑洞基调，点击「推演 10 个情节」即可围绕 " + escHtml(charName) + " 生成专属剧本灵感。") +
          '</div>';
      } else {
        cardsHtml = list.map(function (item, idx) {
          var fav = isFav(item);
          return (
            '<div style="background:#FFFFFF;border:1px solid #E5DDD0;border-radius:14px;padding:13px 14px;display:flex;flex-direction:column;gap:7px;box-shadow:0 2px 8px rgba(40,32,22,0.04);">' +
              '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">' +
                '<div style="display:flex;align-items:center;gap:6px;min-width:0;">' +
                  '<span style="font-size:10.5px;font-weight:bold;color:#9E9486;">' + (idx < 9 ? "0" + (idx + 1) : (idx + 1)) + '</span>' +
                  '<span style="font-size:14px;font-weight:bold;color:#28241F;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' + escHtml(item.title) + '</span>' +
                '</div>' +
                '<span style="font-size:10px;padding:2px 8px;border-radius:999px;background:#F1ECE2;color:#6E5A40;font-weight:bold;flex-shrink:0;">' + escHtml(item.tag) + '</span>' +
              '</div>' +
              '<div style="font-size:12.5px;color:#4F483E;line-height:1.62;">' + escHtml(item.premise) + '</div>' +
              (item.opening
                ? '<div style="padding:8px 10px;border-radius:10px;background:#F8F5EE;border-left:2.5px solid #B89B6A;font-size:12px;color:#5D4E3B;line-height:1.55;">' +
                    '<span style="font-size:10.5px;font-weight:bold;color:#8D7550;margin-right:4px;">开场引子：</span>' + escHtml(item.opening) +
                  '</div>'
                : "") +
              '<div style="display:flex;align-items:center;justify-content:flex-end;gap:8px;padding-top:2px;">' +
                '<button type="button" data-action="fav" data-idx="' + idx + '" style="display:inline-flex;align-items:center;gap:4px;padding:5px 9px;border-radius:8px;border:1px solid #E3DACB;background:#FAF8F4;color:' + (fav ? "#9E6E2B" : "#7B7266") + ';font-size:11px;font-weight:bold;cursor:pointer;">' + starSvg(fav) + (fav ? "已藏" : "收藏") + '</button>' +
                '<button type="button" data-action="copy" data-idx="' + idx + '" style="padding:5px 9px;border-radius:8px;border:1px solid #E3DACB;background:#FFFFFF;color:#5E5549;font-size:11px;font-weight:bold;cursor:pointer;">复制</button>' +
                '<button type="button" data-action="apply" data-idx="' + idx + '" style="padding:5px 11px;border-radius:8px;border:none;background:#2C2823;color:#FFFFFF;font-size:11px;font-weight:bold;cursor:pointer;">填入聊天框</button>' +
              '</div>' +
            '</div>'
          );
        }).join("");
      }

      panel.innerHTML =
        '<div style="padding:14px 16px;border-bottom:1px solid #E7E0D4;display:flex;align-items:center;justify-content:space-between;background:#F6F2EA;flex-shrink:0;">' +
          '<div style="display:flex;align-items:center;gap:8px;">' +
            astrolabeSvg +
            '<div>' +
              '<div style="font-size:15.5px;font-weight:bold;color:#2A2621;letter-spacing:1px;">构思仪 · ' + escHtml(charName) + '</div>' +
              '<div style="font-size:10.5px;color:#8A8072;margin-top:1px;">融合角色配置、身份库与世界书 · 一次推演 10 幕</div>' +
            '</div>' +
          '</div>' +
          '<button type="button" data-close="1" style="width:30px;height:30px;border-radius:50%;border:1px solid #DDD5C6;background:#FFFFFF;color:#7B7266;font-size:18px;line-height:1;cursor:pointer;">×</button>' +
        '</div>' +

        // 倾向控制区
        '<div style="padding:12px 16px;border-bottom:1px solid #EAE4D8;background:#FAF8F4;display:flex;flex-direction:column;gap:8px;flex-shrink:0;">' +
          '<div class="no-scrollbar" style="display:flex;align-items:center;gap:6px;overflow-x:auto;">' +
            '<span style="font-size:11px;font-weight:bold;color:#8A8072;flex-shrink:0;">格局：</span>' + scaleHtml +
          '</div>' +
          '<div class="no-scrollbar" style="display:flex;align-items:center;gap:6px;overflow-x:auto;">' +
            '<span style="font-size:11px;font-weight:bold;color:#8A8072;flex-shrink:0;">基调：</span>' + toneHtml +
          '</div>' +
          '<div style="display:flex;gap:8px;align-items:center;">' +
            '<input type="text" data-kw="1" value="' + escHtml(state.prefs.keyword || "") + '" placeholder="可选灵感词（如：雨夜困书房 / 假装失忆 / 鸿门宴）..." style="flex:1;padding:8px 11px;border-radius:10px;border:1px solid #DDD5C6;background:#FFFFFF;color:#2C2823;font-size:12px;outline:none;font-family:inherit;" />' +
            '<button type="button" data-gen="1" ' + (isBusy ? "disabled" : "") + ' style="padding:8px 14px;border-radius:10px;border:none;background:' + (isBusy ? "#9E9486" : "#2C2823") + ';color:#FFFFFF;font-size:12px;font-weight:bold;cursor:' + (isBusy ? "default" : "pointer") + ';white-space:nowrap;flex-shrink:0;">' +
              (isBusy ? "推演中..." : (state.lastBatch && state.lastBatch.length > 0 ? "换一批 (10)" : "推演 10 个")) +
            '</button>' +
          '</div>' +
          // 列表页签
          '<div style="display:flex;gap:8px;padding-top:2px;">' +
            '<button type="button" data-tab="batch" style="flex:1;padding:6px;border-radius:9px;border:none;background:' + (activeTab === "batch" ? "#EAE3D3" : "transparent") + ';color:' + (activeTab === "batch" ? "#4F402B" : "#8A8072") + ';font-size:12px;font-weight:bold;cursor:pointer;">本次推演 (' + (state.lastBatch ? state.lastBatch.length : 0) + ')</button>' +
            '<button type="button" data-tab="fav" style="flex:1;padding:6px;border-radius:9px;border:none;background:' + (activeTab === "fav" ? "#EAE3D3" : "transparent") + ';color:' + (activeTab === "fav" ? "#4F402B" : "#8A8072") + ';font-size:12px;font-weight:bold;cursor:pointer;">我的收藏 (' + (state.favorites ? state.favorites.length : 0) + ')</button>' +
          '</div>' +
        '</div>' +

        // 10 情节卡片滚动区
        '<div class="no-scrollbar" style="flex:1;overflow-y:auto;padding:12px 14px 28px;display:flex;flex-direction:column;gap:10px;">' +
          cardsHtml +
        '</div>';
    };

    var runGenerate = async function () {
      if (isBusy) return;
      var kwEl = panel.querySelector("input[data-kw]");
      if (kwEl) state.prefs.keyword = kwEl.value.trim();
      isBusy = true;
      activeTab = "batch";
      render();

      try {
        var worldContext = "";
        if (typeof global.getWorldBookContext === "function") {
          try { worldContext = await global.getWorldBookContext(); } catch (_) {}
        }
        var excludeTitles = (state.lastBatch || []).map(function (x) { return x.title; });
        var built = buildPlotAstrolabePrompt({
          chatData: chatData,
          charId: charId,
          charName: charName,
          userName: o.userName,
          myPersona: myPersona,
          worldContext: worldContext,
          scale: state.prefs.scale,
          tone: state.prefs.tone,
          keyword: state.prefs.keyword,
          excludeTitles: excludeTitles
        });
        var reply = await callLLMJson(built.sysPrompt, built.userPrompt);
        var plots = parsePlotsJson(reply);
        if (plots.length === 0) throw new Error("未能解析出有效情节，请重试");
        state.lastBatch = plots;
        state.updatedAt = Date.now();
        await saveCharAstrolabeState(state);
        flashToast("已推演 " + plots.length + " 幕专属情节并自动保存");
      } catch (err) {
        flashToast((err && err.message) || "推演失败，请稍后重试");
      } finally {
        isBusy = false;
        render();
      }
    };

    overlay.addEventListener("click", function (e) {
      if (e.target === overlay && !isBusy) closeModal();
    });

    panel.addEventListener("click", async function (e) {
      var target = e.target;
      if (!target || !target.closest) return;

      if (target.closest("[data-close]")) {
        if (!isBusy) closeModal();
        return;
      }
      var scaleBtn = target.closest("button[data-scale]");
      if (scaleBtn) {
        state.prefs.scale = scaleBtn.getAttribute("data-scale");
        await saveCharAstrolabeState(state);
        render();
        return;
      }
      var toneBtn = target.closest("button[data-tone]");
      if (toneBtn) {
        state.prefs.tone = toneBtn.getAttribute("data-tone");
        await saveCharAstrolabeState(state);
        render();
        return;
      }
      var tabBtn = target.closest("button[data-tab]");
      if (tabBtn) {
        activeTab = tabBtn.getAttribute("data-tab");
        render();
        return;
      }
      if (target.closest("button[data-gen]")) {
        runGenerate();
        return;
      }
      var actBtn = target.closest("button[data-action]");
      if (actBtn) {
        var act = actBtn.getAttribute("data-action");
        var idx = Number(actBtn.getAttribute("data-idx"));
        var list = activeTab === "fav" ? (state.favorites || []) : (state.lastBatch || []);
        var item = list[idx];
        if (!item) return;

        if (act === "fav") {
          var exists = isFav(item);
          if (exists) {
            state.favorites = (state.favorites || []).filter(function (f) { return !(f.title === item.title && f.premise === item.premise); });
            flashToast("已移出收藏夹");
          } else {
            state.favorites = [item].concat(state.favorites || []);
            flashToast("已收藏《" + item.title + "》");
          }
          await saveCharAstrolabeState(state);
          render();
        } else if (act === "copy") {
          var copyTxt = item.opening || item.premise;
          if (global.navigator && global.navigator.clipboard && global.navigator.clipboard.writeText) {
            global.navigator.clipboard.writeText(copyTxt).then(function () { flashToast("已复制开场引子"); }).catch(function () { flashToast("复制失败，请长按选取"); });
          } else {
            flashToast("已准备文案：" + copyTxt.slice(0, 18) + "...");
          }
        } else if (act === "apply") {
          var applyTxt = item.opening || item.premise;
          var ok = fillChatInputField(applyTxt);
          closeModal();
          flashToast(ok ? "已填入私聊输入框，直接发送即可开演" : "已关闭构思仪");
        }
      }
    });

    panel.addEventListener("input", function (e) {
      if (e.target && e.target.getAttribute && e.target.getAttribute("data-kw")) {
        state.prefs.keyword = e.target.value;
      }
    });

    render();
    overlay.appendChild(panel);
    global.document.body.appendChild(overlay);
  }

  return {
    SCALE_OPTIONS: SCALE_OPTIONS,
    TONE_OPTIONS: TONE_OPTIONS,
    buildPlotAstrolabePrompt: buildPlotAstrolabePrompt,
    parsePlotsJson: parsePlotsJson,
    loadCharAstrolabeState: loadCharAstrolabeState,
    saveCharAstrolabeState: saveCharAstrolabeState,
    fillChatInputField: fillChatInputField,
    openModal: openModal
  };
});

