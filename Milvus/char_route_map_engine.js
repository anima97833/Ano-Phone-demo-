/**
 * Milvus/char_route_map_engine.js
 * 「传讯 · 私聊活点路线图」独立模块化引擎
 *
 * 架构红线：
 * 1. 0 行改动 Milvus/app.min.js；独立 IndexedDB（milvus_char_route_map_idb）；全程零 Emoji
 * 2. 实时锚定刚聊完的私聊上下文（recentMessages + getRecentMessages）+ 角色 6 维 + 身份配置库 + 开启世界书 + 当日记忆胶囊（CompanionMemoryEngine）
 * 3. 单次 API 同时完成「审批同意/婉拒 + 2.5D 区域构造 + 预计活动轨迹」，拒绝时提供「软声再求」与「绣衣楼暗线」防卡死出口
 * 4. 2.5D 等轴测浮岛矢量渲染器（5 大主题 / 9 种微缩古风建筑 / 12 槽位防重叠 / 奶油石径 / 白底尖角标签 / 实时活点小脚印巡游）
 * 5. 同意审批与「约定在此碰头」自动通过 insertCenterMessage 回写私聊居中灰字；支持同日多张历史路线图回看
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(root);
  } else {
    root.CharRouteMapEngine = factory(root);
  }
})(typeof window !== "undefined" ? window : globalThis, function (global) {
  "use strict";

  var DB_NAME = "milvus_char_route_map_idb";
  var DB_VER = 1;
  var STORE_ROUTES = "routes";
  var _dbPromise = null;

  // 12 个预校准 2.5D 等轴测安全槽位（保证建筑与悬浮气泡标签零重叠、零裁切）
  var ISOMETRIC_SLOTS = [
    { slot: 0,  x: 195, y: 128 },
    { slot: 1,  x: 325, y: 112 },
    { slot: 2,  x: 455, y: 132 },
    { slot: 3,  x: 132, y: 205 },
    { slot: 4,  x: 262, y: 192 },
    { slot: 5,  x: 392, y: 196 },
    { slot: 6,  x: 512, y: 212 },
    { slot: 7,  x: 186, y: 282 },
    { slot: 8,  x: 320, y: 274 },
    { slot: 9,  x: 454, y: 286 },
    { slot: 10, x: 254, y: 344 },
    { slot: 11, x: 392, y: 342 }
  ];

  var THEMES = {
    meadow: {
      name: "青草浮岛",
      bg: "#9d7cb8",
      topFill: "#8fd158",
      topStroke: "#76b942",
      cliffTop: "#8b5a42",
      cliffBot: "#5c3928",
      road: "#efe8c8",
      treeTop: "#5aa552",
      treeLight: "#7bc66c",
      routeColor: "#d94b3d",
      water: false
    },
    market: {
      name: "东市坊市",
      bg: "#9a7c9e",
      topFill: "#d6c39c",
      topStroke: "#bfa87e",
      cliffTop: "#8b5d44",
      cliffBot: "#5e3b29",
      road: "#f7eed8",
      treeTop: "#6ca056",
      treeLight: "#8ec074",
      routeColor: "#c83e32",
      water: false
    },
    watertown: {
      name: "曲水江南",
      bg: "#7f8eb3",
      topFill: "#8dc672",
      topStroke: "#72ad58",
      cliffTop: "#7d5b49",
      cliffBot: "#533a2d",
      road: "#f2ebd2",
      treeTop: "#4f9a66",
      treeLight: "#72be88",
      routeColor: "#d45a3a",
      water: true
    },
    manor: {
      name: "府邸官署",
      bg: "#847e9e",
      topFill: "#b8c4a8",
      topStroke: "#9aa88a",
      cliffTop: "#78574a",
      cliffBot: "#4d352c",
      road: "#f0e9d6",
      treeTop: "#558a5c",
      treeLight: "#74ac7b",
      routeColor: "#b83b32",
      water: false
    },
    nightmarket: {
      name: "华灯夜市",
      bg: "#342a52",
      topFill: "#4d567d",
      topStroke: "#3e4669",
      cliffTop: "#362b4a",
      cliffBot: "#211930",
      road: "#7c7596",
      treeTop: "#3b6e68",
      treeLight: "#53948c",
      routeColor: "#f3c15b",
      water: false
    }
  };

  var VALID_ICON_TYPES = ["gate", "stall", "tavern", "pavilion", "shop", "bridge", "manor", "garden", "stage"];
  var VALID_DECOR_TYPES = ["tree", "pine", "blossom", "lantern", "palm", "rock", "snow_pine", "crystal"];

  function safeHex(val, fallback) {
    if (typeof val !== "string") return fallback;
    var s = val.trim();
    if (/^#[0-9a-fA-F]{6}$/.test(s)) return s;
    if (/^#[0-9a-fA-F]{3}$/.test(s)) return "#" + s[1] + s[1] + s[2] + s[2] + s[3] + s[3];
    return fallback;
  }

  function shiftHex(hex, delta) {
    var h = safeHex(hex, "#8fd158").slice(1);
    var r = Math.max(0, Math.min(255, parseInt(h.slice(0, 2), 16) + delta));
    var g = Math.max(0, Math.min(255, parseInt(h.slice(2, 4), 16) + delta));
    var b = Math.max(0, Math.min(255, parseInt(h.slice(4, 6), 16) + delta));
    return "#" + [r, g, b].map(function (v) { return v.toString(16).padStart(2, "0"); }).join("");
  }

  function sanitizeThemeSpec(rawSpec, legacyKey) {
    var base = THEMES[legacyKey] || THEMES.meadow;
    var sp = rawSpec && typeof rawSpec === "object" ? rawSpec : {};
    var topFill = safeHex(sp.topFill, base.topFill);
    var decorColor = safeHex(sp.decorColor, base.treeTop);
    var decorType = VALID_DECOR_TYPES.indexOf(String(sp.decorType || "").trim()) >= 0 ? String(sp.decorType).trim() : "tree";
    return {
      themeName: String(sp.themeName || base.name || "自定义浮岛").trim().slice(0, 14),
      bg: safeHex(sp.bg, base.bg),
      topFill: topFill,
      topStroke: safeHex(sp.topStroke, shiftHex(topFill, -22)),
      cliffTop: safeHex(sp.cliffTop, base.cliffTop),
      cliffBot: safeHex(sp.cliffBot, base.cliffBot),
      road: safeHex(sp.road, base.road),
      routeColor: safeHex(sp.routeColor, base.routeColor),
      decorType: decorType,
      treeTop: decorColor,
      treeLight: shiftHex(decorColor, 26),
      water: sp.hasWater !== undefined ? Boolean(sp.hasWater) : Boolean(base.water),
      waterColor: safeHex(sp.waterColor, "#62b4d9"),
      roofColor: safeHex(sp.roofColor, "#526c75"),
      wallColor: safeHex(sp.wallColor, "#f0e2c8")
    };
  }

  // ==================== 1. 本地日期与上下文采集器 ====================

  function pad2(n) { return n < 10 ? "0" + n : String(n); }

  function getLocalDateKey(input) {
    var d = input instanceof Date ? input : (input ? new Date(input) : new Date());
    if (isNaN(d.getTime())) return "";
    return d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate());
  }

  function getShichenLabel(d) {
    var h = (d || new Date()).getHours();
    var arr = ["子时", "丑时", "寅时", "卯时", "辰时", "巳时", "午时", "未时", "申时", "酉时", "戌时", "亥时"];
    return arr[Math.floor(((h + 1) % 24) / 2)] || "申时";
  }

  function parseTs(raw) {
    if (!raw) return 0;
    if (typeof raw === "number") return raw > 1e12 ? raw : (raw > 1e9 && raw < 1e11 ? raw * 1000 : 0);
    var s = String(raw).trim();
    var m13 = s.match(/(1\d{12})/);
    if (m13) return Number(m13[1]);
    var p = Date.parse(s);
    return isNaN(p) ? 0 : p;
  }

  async function collectRouteContext(rawCharId, opts) {
    var o = opts || {};
    var now = new Date();
    var todayKey = getLocalDateKey(now);
    var charObj = {
      id: rawCharId,
      name: String(o.charName || (o.chatData && o.chatData.name) || "名士"),
      mbti: "", zodiac: "", languageStyle: "", personality: "", background: ""
    };

    var mergeProfile = function (src) {
      if (!src || typeof src !== "object") return;
      var p = src.profile || src;
      if (src.name && (!charObj.name || charObj.name === "名士")) charObj.name = String(src.name);
      if (p.name && (!charObj.name || charObj.name === "名士")) charObj.name = String(p.name);
      if (!charObj.mbti && p.mbti) charObj.mbti = String(p.mbti);
      if (!charObj.zodiac && (p.zodiac || p.constellation)) charObj.zodiac = String(p.zodiac || p.constellation);
      if (!charObj.languageStyle && (p.languageStyle || p.speechStyle || p.speakingStyle)) {
        charObj.languageStyle = String(p.languageStyle || p.speechStyle || p.speakingStyle);
      }
      if (!charObj.personality && p.personality) charObj.personality = String(p.personality);
      if (!charObj.background && (p.background || p.bio || p.description)) {
        charObj.background = String(p.background || p.bio || p.description);
      }
    };

    mergeProfile(o.chatData);
    try {
      if (global.chatCharacterStore && typeof global.chatCharacterStore.getAll === "function") {
        var allC = await global.chatCharacterStore.getAll();
        var fc = Array.isArray(allC) ? allC.find(function (c) { return c && String(c.id) === String(rawCharId); }) : null;
        if (fc) { if (fc.id !== undefined) charObj.id = fc.id; mergeProfile(fc); }
      }
    } catch (_) {}
    try {
      var sm = JSON.parse((global.localStorage && global.localStorage.getItem("character_settings")) || "{}");
      if (sm && typeof sm === "object") mergeProfile(sm[String(charObj.id)] || sm[charObj.name]);
    } catch (_) {}

    // 用户身份配置库
    var userPersona = { name: String(o.userName || "主公"), identity: "", personality: "" };
    try {
      var activeId = global.localStorage && (
        global.localStorage.getItem("active_persona_id") ||
        global.localStorage.getItem("active_user_persona_id") ||
        global.localStorage.getItem("t8_active_user_persona_id")
      );
      var upList = JSON.parse((global.localStorage && (global.localStorage.getItem("user_personas") || global.localStorage.getItem("t8_user_personas"))) || "[]");
      if (Array.isArray(upList) && upList.length) {
        var activeUP = activeId ? upList.find(function (x) { return String(x.id) === String(activeId); }) : upList[0];
        if (activeUP) {
          userPersona = {
            name: String(activeUP.name || userPersona.name),
            identity: String(activeUP.identity || activeUP.bio || ""),
            personality: String(activeUP.personality || "")
          };
        }
      }
    } catch (_) {}

    // 开启的世界书
    var worldBookText = "";
    try {
      if (typeof global.getWorldBookContext === "function") {
        worldBookText = String(global.getWorldBookContext(charObj.id) || "").slice(0, 800);
      } else if (global.worldBookStore && typeof global.worldBookStore.getData === "function") {
        var wb = await global.worldBookStore.getData();
        var entries = Array.isArray(wb) ? wb : (wb && Array.isArray(wb.entries) ? wb.entries : []);
        worldBookText = entries
          .filter(function (e) { return e && e.enable !== false && e.enabled !== false; })
          .map(function (e) { return String(e.title || e.name || "") + "：" + String(e.content || e.text || "").slice(0, 140); })
          .filter(Boolean).slice(0, 5).join("\n").slice(0, 800);
      }
    } catch (_) {}

    // 当日记忆胶囊（严格 CompanionMemoryEngine）
    var todayCapsuleText = "";
    try {
      if (global.CompanionMemoryEngine && typeof global.CompanionMemoryEngine.getCapsules === "function") {
        var caps = await global.CompanionMemoryEngine.getCapsules(String(charObj.id));
        if (Array.isArray(caps)) {
          todayCapsuleText = caps.filter(function (c) {
            var ts = parseTs(c && (c.createdAt || c.timestamp || c.updatedAt || c.date));
            return ts > 0 && getLocalDateKey(ts) === todayKey;
          }).map(function (c) { return String(c.content || c.summary || c.text || "").trim(); })
            .filter(Boolean).slice(0, 5).join("；").slice(0, 500);
        }
      }
    } catch (_) {}

    // 实时合并刚才的私聊记录（0ms 命中上一秒刚说的话）
    var mergedMsgs = [];
    var seen = {};
    var addMsg = function (m) {
      if (!m || typeof m !== "object") return;
      var k = String(m.id !== undefined ? m.id : "") + "|" + String(m.text || "").slice(0, 28);
      if (seen[k]) return;
      seen[k] = true;
      mergedMsgs.push(m);
    };
    try {
      if (global.chatHistoryStore && typeof global.chatHistoryStore.getRecentMessages === "function") {
        var keys = [charObj.id];
        if (typeof charObj.id === "string" && /^\d+$/.test(charObj.id)) keys.push(Number(charObj.id));
        else if (typeof charObj.id === "number") keys.push(String(charObj.id));
        for (var i = 0; i < keys.length; i++) {
          var r = await global.chatHistoryStore.getRecentMessages(keys[i], 30);
          var arr = Array.isArray(r) ? r : (r && Array.isArray(r.messages) ? r.messages : []);
          if (arr.length) { arr.forEach(addMsg); break; }
        }
      }
    } catch (_) {}
    if (Array.isArray(o.recentMessages)) o.recentMessages.forEach(addMsg);

    var recentChatLines = mergedMsgs.slice(-25).map(function (m) {
      var txt = String((m && (m.text || (typeof m.content === "string" ? m.content : ""))) || "")
        .replace(/data:image\/[^;\s]+;base64,[A-Za-z0-9+/=]+/g, "[图片]").trim();
      if (!txt) return "";
      return (m.isMe ? userPersona.name : charObj.name) + "：" + txt.slice(0, 100);
    }).filter(Boolean).join("\n").slice(0, 1400);

    return {
      todayKey: todayKey,
      shichen: getShichenLabel(now),
      charObj: charObj,
      userPersona: userPersona,
      worldBookText: worldBookText,
      todayCapsuleText: todayCapsuleText,
      recentChatLines: recentChatLines,
      recentCount: mergedMsgs.length
    };
  }

  // ==================== 2. 三层容错 JSON 解析 + 12 槽位防碰撞校准 ====================

  function repairJsonText(str) {
    var out = "", inStr = false, esc = false, stack = [];
    for (var i = 0; i < str.length; i++) {
      var ch = str[i];
      if (inStr) {
        if (esc) { out += ch; esc = false; }
        else if (ch === "\\") { out += ch; esc = true; }
        else if (ch === "\"") { out += ch; inStr = false; }
        else if (ch === "\n") out += "\\n";
        else if (ch === "\r") out += "\\r";
        else if (ch === "\t") out += "\\t";
        else out += ch;
      } else {
        if (ch === "\"") { out += ch; inStr = true; }
        else {
          if (ch === "{" || ch === "[") stack.push(ch);
          else if ((ch === "}" && stack[stack.length - 1] === "{") || (ch === "]" && stack[stack.length - 1] === "[")) stack.pop();
          out += ch;
        }
      }
    }
    if (inStr) out += "\"";
    out = out.replace(/,\s*([}\]])/g, "$1");
    while (stack.length > 0) out += (stack.pop() === "[" ? "]" : "}");
    return out;
  }

  function parseLooseJsonObject(rawText) {
    if (!rawText) return null;
    var cleaned = String(rawText).replace(/^[\s\uFEFF]+|[\s\uFEFF]+$/g, "").replace(/```(?:json)?\s*/gi, "").replace(/```/g, "").trim();
    if (!cleaned) return null;
    try { var d = JSON.parse(cleaned); if (d && typeof d === "object" && !Array.isArray(d)) return d; } catch (_) {}
    var fb = cleaned.indexOf("{"), lb = cleaned.lastIndexOf("}");
    var slice = fb >= 0 ? (lb > fb ? cleaned.slice(fb, lb + 1) : cleaned.slice(fb)) : cleaned;
    try { var p = JSON.parse(slice); if (p && typeof p === "object" && !Array.isArray(p)) return p; } catch (_) {}
    try { var r = JSON.parse(repairJsonText(slice)); if (r && typeof r === "object" && !Array.isArray(r)) return r; } catch (_) {}
    return null;
  }

  function normalizeRouteBlueprint(rawObj, charName, forceIntel) {
    var src = rawObj && typeof rawObj === "object" ? rawObj : {};
    var approved = forceIntel ? true : (src.approved !== false);
    var replySpeech = String(src.replySpeech || (approved ? "路线发你便是，省得你待会儿找不着人。" : "行踪岂能轻易示人，改日再说。")).trim().slice(0, 140);

    if (!approved) {
      return { approved: false, replySpeech: replySpeech, areaName: "", theme: "meadow", summary: "", nodes: [], routeOrder: [] };
    }

    var themeKey = THEMES[src.theme] ? src.theme : "meadow";
    var themeSpec = sanitizeThemeSpec(src.themeSpec || src.palette, themeKey);
    var rawNodes = Array.isArray(src.nodes) ? src.nodes : [];
    var usedSlots = {};
    var defaultSlots = [1, 4, 5, 7, 8, 9, 2];
    var nodes = [];

    var pickFreeSlot = function (wanted) {
      var w = Number(wanted);
      if (isFinite(w) && w >= 0 && w < ISOMETRIC_SLOTS.length && !usedSlots[w]) {
        usedSlots[w] = true;
        return w;
      }
      for (var i = 0; i < defaultSlots.length; i++) {
        if (!usedSlots[defaultSlots[i]]) { usedSlots[defaultSlots[i]] = true; return defaultSlots[i]; }
      }
      for (var j = 0; j < ISOMETRIC_SLOTS.length; j++) {
        if (!usedSlots[j]) { usedSlots[j] = true; return j; }
      }
      return 0;
    };

    for (var i = 0; i < Math.min(7, rawNodes.length); i++) {
      var n = rawNodes[i];
      if (!n || typeof n !== "object") continue;
      var nm = String(n.name || "").trim().slice(0, 14);
      if (!nm) continue;
      var sl = pickFreeSlot(n.slot);
      var ic = VALID_ICON_TYPES.indexOf(String(n.iconType || "").trim()) >= 0 ? String(n.iconType).trim() : "pavilion";
      nodes.push({
        id: String(n.id || ("n" + (nodes.length + 1))),
        slot: sl,
        name: nm,
        iconType: ic,
        timeSlot: String(n.timeSlot || ("第 " + (nodes.length + 1) + " 站")).slice(0, 10),
        activity: String(n.activity || "在此处稍作停留，顺路瞧瞧周围光景。").slice(0, 90),
        innerThought: String(n.innerThought || "此刻风物正好，倒也不算白走这一遭。").slice(0, 90),
        isHighlight: Boolean(n.isHighlight)
      });
    }

    // 兜底：若模型返回节点过少，自动补足 4 个自然风物站
    var fallbacks = [
      { name: "长街牌坊", iconType: "gate", timeSlot: "启程", activity: "从坊口慢步出发，顺道看看今日街景。" },
      { name: "烟火食摊", iconType: "stall", timeSlot: "片刻后", activity: "在热气腾腾的摊子前挑两样爱吃的点心。" },
      { name: "临水茶肆", iconType: "tavern", timeSlot: "稍歇", activity: "坐下啜半盏清茶，顺便打听几句坊间趣闻。" },
      { name: "石桥归途", iconType: "bridge", timeSlot: "回程", activity: "沿着石桥慢悠悠往回走，吹会儿晚风。" }
    ];
    while (nodes.length < 4) {
      var fb = fallbacks[nodes.length % fallbacks.length];
      nodes.push({
        id: "n" + (nodes.length + 1),
        slot: pickFreeSlot(defaultSlots[nodes.length]),
        name: fb.name,
        iconType: fb.iconType,
        timeSlot: fb.timeSlot,
        activity: fb.activity,
        innerThought: "走走停停，倒也惬意。",
        isHighlight: nodes.length === 1
      });
    }

    var idSet = {};
    nodes.forEach(function (x) { idSet[x.id] = true; });
    var order = [];
    if (Array.isArray(src.routeOrder)) {
      src.routeOrder.forEach(function (rid) {
        var s = String(rid || "");
        if (idSet[s] && order.indexOf(s) < 0) order.push(s);
      });
    }
    nodes.forEach(function (x) { if (order.indexOf(x.id) < 0) order.push(x.id); });

    return {
      approved: true,
      replySpeech: replySpeech,
      areaName: String(src.areaName || (charName + " 今日行迹图")).trim().slice(0, 22),
      theme: themeKey,
      themeSpec: themeSpec,
      summary: String(src.summary || "按此刻心意漫步坊间，沿途歇脚赏景。").trim().slice(0, 90),
      nodes: nodes,
      routeOrder: order,
      isIntelMode: Boolean(forceIntel)
    };
  }

  async function requestRoutePlan(charId, opts) {
    var o = opts || {};
    var ctx = await collectRouteContext(charId, o);
    if (typeof global.sendToLLM !== "function") {
      throw new Error("未检测到 AI 接口，请先在设置中配置模型");
    }
    var c = ctx.charObj;
    var u = ctx.userPersona;
    var reason = String(o.reason || "").trim();
    var forceIntel = Boolean(o.forceIntel);

    var sixLines = ["- 角色姓名与 ID：" + c.name + "（ID：" + c.id + "）"];
    if (c.mbti) sixLines.push("- MBTI：" + c.mbti);
    if (c.zodiac) sixLines.push("- 星座：" + c.zodiac);
    if (c.languageStyle) sixLines.push("- 语言风格：" + c.languageStyle.slice(0, 240));
    if (c.personality) sixLines.push("- 性格特点：" + c.personality.slice(0, 220));
    if (c.background) sixLines.push("- 个人背景：" + c.background.slice(0, 220));

    var sysPrompt = [
      "你现在就是「" + c.name + "」，当前时辰约「" + ctx.shichen + "」。",
      "【你的 6 维设定】\n" + sixLines.join("\n"),
      "【申请人】" + u.name + (u.identity ? "（" + u.identity + "）" : ""),
      ctx.worldBookText ? "【开启世界书】\n" + ctx.worldBookText : "",
      ctx.todayCapsuleText ? "【今日记忆胶囊】\n" + ctx.todayCapsuleText : "",
      "【刚才的传讯私聊上下文（最高权重，地图地点必须紧扣这里刚聊到的去处与打算！）】\n" + (ctx.recentChatLines || "暂无最新对话，请按当前时辰与你的人设推演最合理的今日出行路线。"),
      forceIntel
        ? "【绣衣楼暗线模式】本次必须将 approved 设为 true，直接生成该角色的预计活动区域活点地图，replySpeech 写成绣衣楼密探呈报的一句简短线报。"
        : "【申请审批规则】用户正在向你申请查看你的预计出行路线图。绝大多数亲近/日常情况下请大方或嘴硬心软地同意（approved: true）；仅在极度保密/闹别扭人设下才可偶发婉拒（approved: false）。",
      "【动态场景主题与地图规范（不限古今与地域，完全按刚才聊到的场景自由构思！）】\n" +
      "- 请根据聊天内容自由构思 themeSpec：无论是古代东市、雪山温泉、海边礁石、大漠驿站、樱花书院、现代咖啡街、游乐园、雨夜霓虹街还是秘境花海，都请为其定制专属 themeName、和谐的高颜值浮岛配色（bg / topFill / cliffTop / cliffBot / road / routeColor / roofColor / wallColor）与地貌点缀：\n" +
      "  * decorType 仅限：tree(圆冠绿树) / pine(青松) / blossom(花树落樱) / lantern(灯柱火笼) / palm(海岛棕榈) / rock(山石沙岩) / snow_pine(覆雪松) / crystal(星晶奇石)\n" +
      "  * hasWater：若场景含溪流/河道/海岸/温泉池则设为 true，并指定 waterColor\n" +
      "- nodes 包含 5~6 个该区域的微缩地标构造，每个节点从 slot 0~11 中挑不重复的槽位：\n" +
      "  * 后排左中右：0, 1, 2；中排左到右：3, 4, 5, 6；前排左中右：7, 8, 9；最前沿：10, 11\n" +
      "- iconType 仅限：gate(入口门楼) / stall(小吃摊铺) / tavern(茶楼饮品馆) / pavilion(凉亭书斋观景台) / shop(商铺杂货店) / bridge(桥渡水榭) / manor(主楼宅邸) / garden(花林公园) / stage(戏台广场)\n" +
      "- 全程严禁任何 Emoji；严格只输出纯 JSON 对象。"
    ].filter(Boolean).join("\n\n");

    var userPrompt =
      (reason ? ("用户的申请附言：「" + reason + "」\n") : "用户发起了「查看今日预计路线」申请。\n") +
      "请严格输出如下 JSON：\n" +
      '{"approved":true,"replySpeech":"20~65字贴人设回复","areaName":"4~14字区域名","themeSpec":{"themeName":"2~8字自定义主题名","bg":"#9d7cb8","topFill":"#8fd158","cliffTop":"#8b5a42","cliffBot":"#5c3928","road":"#efe8c8","routeColor":"#d94b3d","decorType":"tree","decorColor":"#5aa552","hasWater":false,"waterColor":"#62b4d9","roofColor":"#526c75","wallColor":"#f0e2c8"},"summary":"20~55字行程概览","nodes":[{"id":"n1","slot":1,"name":"地点名","iconType":"gate","timeSlot":"时间点","activity":"20~55字在此地的具体活动","innerThought":"15~45字角色心声","isHighlight":false}],"routeOrder":["n1","n2","n3","n4","n5"]}';

    var raw = await new Promise(function (resolve, reject) {
      global.sendToLLM(
        [{ role: "system", content: sysPrompt }, { role: "user", content: userPrompt }],
        { disableMCP: true, temperature: 0.85, top_p: 0.92, max_tokens: 2200 },
        function (res) { resolve(String(res || "")); },
        function (err) { reject(new Error(String(err || "LLM_ERR"))); }
      );
    });

    var parsed = parseLooseJsonObject(raw) || {};
    var bp = normalizeRouteBlueprint(parsed, c.name, forceIntel);
    if (!bp.approved) {
      return { approved: false, replySpeech: bp.replySpeech, ctx: ctx };
    }

    var record = {
      id: String(c.id) + "__" + Date.now(),
      charId: String(c.id),
      charName: c.name,
      dateKey: ctx.todayKey,
      shichen: ctx.shichen,
      reason: reason,
      areaName: bp.areaName,
      theme: bp.theme,
      themeSpec: bp.themeSpec,
      summary: bp.summary,
      replySpeech: bp.replySpeech,
      nodes: bp.nodes,
      routeOrder: bp.routeOrder,
      isIntelMode: bp.isIntelMode,
      createdAt: Date.now()
    };
    await saveRouteRecord(record);

    // 同意后自动向私聊插入居中灰字
    if (typeof global.dispatchEvent === "function" && typeof global.CustomEvent === "function") {
      try {
        var grayTxt = record.isIntelMode
          ? ("绣衣楼暗线呈上了 " + c.name + " 的「" + record.areaName + "」活点图")
          : (c.name + " 同意了你的路线查看申请，已共享「" + record.areaName + "」");
        global.dispatchEvent(new global.CustomEvent("insertCenterMessage", {
          detail: { chatId: c.id, text: grayTxt }
        }));
      } catch (_) {}
    }

    return { approved: true, record: record, ctx: ctx };
  }

  // ==================== 3. 2.5D 等轴测浮岛矢量渲染器（参考图同款质感） ====================

  function escSvg(s) {
    return String(s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  function renderBuildingStamp(iconType, x, y, isHighlight, th) {
    var roof = (th && th.roofColor) || "#526c75";
    var roofDark = shiftHex(roof, -32);
    var wall = (th && th.wallColor) || "#f0e2c8";
    var wallDark = shiftHex(wall, -46);
    var glow = isHighlight ? '<ellipse cx="0" cy="8" rx="34" ry="15" fill="rgba(255,215,96,0.38)"/>' : "";
    var sh = '<ellipse cx="0" cy="10" rx="28" ry="12" fill="rgba(42,28,18,0.22)"/>';
    var body = "";

    if (iconType === "gate") {
      body =
        '<rect x="-20" y="-22" width="6" height="30" rx="1.5" fill="#9c3f35" stroke="#5a211b" stroke-width="1.5"/>' +
        '<rect x="14" y="-22" width="6" height="30" rx="1.5" fill="#9c3f35" stroke="#5a211b" stroke-width="1.5"/>' +
        '<rect x="-24" y="-24" width="48" height="7" rx="2" fill="' + wall + '" stroke="' + wallDark + '" stroke-width="1.4"/>' +
        '<path d="M-30 -24 L0 -37 L30 -24 Z" fill="' + roof + '" stroke="' + roofDark + '" stroke-width="1.6"/>' +
        '<rect x="-9" y="-22" width="18" height="6" rx="1" fill="#3a2820"/>';
    } else if (iconType === "stall") {
      body =
        '<rect x="-22" y="-8" width="44" height="18" rx="3" fill="' + wall + '" stroke="' + wallDark + '" stroke-width="1.5"/>' +
        '<rect x="-18" y="-18" width="4" height="12" fill="#7c4e2c"/>' +
        '<rect x="14" y="-18" width="4" height="12" fill="#7c4e2c"/>' +
        '<path d="M-26 -16 L26 -16 L22 -28 L-22 -28 Z" fill="' + roof + '" stroke="' + roofDark + '" stroke-width="1.5"/>' +
        '<path d="M-14 -28 L-16 -16 M0 -28 L0 -16 M14 -28 L16 -16" stroke="#f9ecd6" stroke-width="3"/>' +
        '<circle cx="-7" cy="-2" r="4.5" fill="#f3c778" stroke="#8a5a24" stroke-width="1.2"/>' +
        '<circle cx="7" cy="-2" r="4.5" fill="#f3c778" stroke="#8a5a24" stroke-width="1.2"/>';
    } else if (iconType === "tavern") {
      body =
        '<rect x="-22" y="-14" width="44" height="24" rx="2" fill="' + wall + '" stroke="' + wallDark + '" stroke-width="1.5"/>' +
        '<rect x="-6" y="-2" width="12" height="12" rx="2" fill="#6b442a"/>' +
        '<path d="M-28 -14 L0 -26 L28 -14 Z" fill="' + roof + '" stroke="' + roofDark + '" stroke-width="1.5"/>' +
        '<rect x="-15" y="-28" width="30" height="12" fill="' + wall + '" stroke="' + wallDark + '" stroke-width="1.3"/>' +
        '<path d="M-20 -28 L0 -39 L20 -28 Z" fill="' + roof + '" stroke="' + roofDark + '" stroke-width="1.5"/>' +
        '<circle cx="22" cy="-8" r="4.5" fill="#e66445" stroke="#7c2818" stroke-width="1.2"/>';
    } else if (iconType === "bridge") {
      body =
        '<ellipse cx="0" cy="6" rx="30" ry="12" fill="' + ((th && th.waterColor) || "#6ab5d9") + '" opacity="0.85"/>' +
        '<path d="M-26 6 Q0 -16 26 6 L26 12 Q0 -6 -26 12 Z" fill="' + wall + '" stroke="' + wallDark + '" stroke-width="1.6"/>' +
        '<path d="M-22 2 Q0 -18 22 2" fill="none" stroke="' + roof + '" stroke-width="2.4" stroke-linecap="round"/>';
    } else if (iconType === "shop") {
      body =
        '<rect x="-21" y="-18" width="42" height="28" rx="3" fill="' + wall + '" stroke="' + wallDark + '" stroke-width="1.5"/>' +
        '<path d="M-26 -18 L0 -32 L26 -18 Z" fill="' + roof + '" stroke="' + roofDark + '" stroke-width="1.5"/>' +
        '<rect x="-13" y="-8" width="11" height="10" rx="1.5" fill="#6c8fa3" stroke="#3c5261" stroke-width="1.2"/>' +
        '<rect x="3" y="-6" width="10" height="16" rx="1.5" fill="#70472c"/>';
    } else if (iconType === "manor") {
      body =
        '<rect x="-24" y="-12" width="48" height="22" rx="2" fill="' + wall + '" stroke="' + wallDark + '" stroke-width="1.5"/>' +
        '<rect x="-14" y="-26" width="28" height="14" rx="2" fill="' + wall + '" stroke="' + wallDark + '" stroke-width="1.4"/>' +
        '<path d="M-22 -26 L0 -38 L22 -26 Z" fill="' + roof + '" stroke="' + roofDark + '" stroke-width="1.5"/>' +
        '<rect x="-5" y="-2" width="10" height="12" fill="#8f362c"/>';
    } else if (iconType === "garden") {
      var gc = (th && th.treeTop) || "#64ad5c";
      var gcl = (th && th.treeLight) || "#7bc46f";
      body =
        '<rect x="-3" y="-8" width="6" height="18" rx="2" fill="#7b5236"/>' +
        '<circle cx="0" cy="-18" r="14" fill="' + gc + '" stroke="' + shiftHex(gc, -36) + '" stroke-width="1.5"/>' +
        '<circle cx="-11" cy="-12" r="9" fill="' + gcl + '" stroke="' + shiftHex(gc, -36) + '" stroke-width="1.3"/>' +
        '<circle cx="11" cy="-12" r="9" fill="' + gc + '" stroke="' + shiftHex(gc, -36) + '" stroke-width="1.3"/>' +
        '<circle cx="-5" cy="-21" r="2.4" fill="#f598a8"/>' +
        '<circle cx="6" cy="-15" r="2.4" fill="#f598a8"/>';
    } else if (iconType === "stage") {
      body =
        '<rect x="-24" y="-4" width="48" height="14" rx="2" fill="#a86d46" stroke="#5e3a22" stroke-width="1.5"/>' +
        '<rect x="-20" y="-22" width="4" height="18" fill="#a33c32"/>' +
        '<rect x="16" y="-22" width="4" height="18" fill="#a33c32"/>' +
        '<path d="M-28 -22 L0 -36 L28 -22 Z" fill="' + roof + '" stroke="' + roofDark + '" stroke-width="1.6"/>' +
        '<rect x="-12" y="-19" width="24" height="13" fill="' + wall + '" stroke="' + wallDark + '" stroke-width="1.1"/>';
    } else {
      body =
        '<rect x="-16" y="-2" width="32" height="12" rx="2" fill="' + wall + '" stroke="' + wallDark + '" stroke-width="1.4"/>' +
        '<rect x="-13" y="-18" width="4" height="16" fill="#9c3e33"/>' +
        '<rect x="9" y="-18" width="4" height="16" fill="#9c3e33"/>' +
        '<path d="M-24 -18 L0 -35 L24 -18 Z" fill="' + roof + '" stroke="' + roofDark + '" stroke-width="1.6"/>' +
        '<circle cx="0" cy="-36" r="3" fill="#e5b856"/>';
    }

    return '<g transform="translate(' + x + ',' + y + ')">' + glow + sh + body + '</g>';
  }

  function renderDecorStamp(th, x, y) {
    var dt = th.decorType || "tree";
    var c1 = th.treeTop || "#5aa552";
    var c2 = th.treeLight || "#7bc66c";
    var inner = "";
    if (dt === "pine" || dt === "snow_pine") {
      inner =
        '<rect x="-2" y="-2" width="4" height="9" fill="#6f4b32"/>' +
        '<polygon points="0,-22 -11,-5 11,-5" fill="' + c1 + '"/>' +
        '<polygon points="0,-16 -13,0 13,0" fill="' + c2 + '"/>' +
        (dt === "snow_pine" ? '<polygon points="0,-22 -6,-13 6,-13" fill="#f4f9ff"/>' : "");
    } else if (dt === "lantern") {
      inner =
        '<rect x="-2" y="-14" width="4" height="20" rx="1.5" fill="#5e4332"/>' +
        '<circle cx="0" cy="-16" r="10" fill="#ffd978" opacity="0.28"/>' +
        '<rect x="-5" y="-21" width="10" height="11" rx="4" fill="#e86842" stroke="#7d2b18" stroke-width="1.2"/>';
    } else if (dt === "rock") {
      inner =
        '<polygon points="-12,6 -6,-9 6,-7 13,6" fill="' + c1 + '" stroke="' + shiftHex(c1, -28) + '" stroke-width="1.2"/>' +
        '<polygon points="-4,6 2,-5 10,6" fill="' + c2 + '"/>';
    } else if (dt === "palm") {
      inner =
        '<path d="M0 6 Q3 -4 1 -15" stroke="#8a603c" stroke-width="4" stroke-linecap="round"/>' +
        '<path d="M1 -15 Q-10 -20 -14 -11 M1 -15 Q11 -20 15 -11 M1 -15 Q-6 -24 2 -25 M1 -15 Q8 -24 12 -18" stroke="' + c1 + '" stroke-width="3.2" stroke-linecap="round"/>';
    } else if (dt === "crystal") {
      inner =
        '<polygon points="0,-20 -7,4 7,4" fill="' + c1 + '" stroke="#ffffff" stroke-width="1"/>' +
        '<polygon points="7,-12 2,5 12,5" fill="' + c2 + '"/>';
    } else if (dt === "blossom") {
      inner =
        '<rect x="-2" y="-3" width="4" height="9" rx="1.5" fill="#7a5136"/>' +
        '<circle cx="0" cy="-11" r="10" fill="#f29cb0"/>' +
        '<circle cx="-5" cy="-14" r="6" fill="#fbc2cf"/>' +
        '<circle cx="6" cy="-9" r="5" fill="#e58098"/>';
    } else {
      inner =
        '<rect x="-2" y="-3" width="4" height="9" rx="1.5" fill="#7a5136"/>' +
        '<circle cx="0" cy="-10" r="10" fill="' + c1 + '"/>' +
        '<circle cx="-4" cy="-13" r="6" fill="' + c2 + '"/>';
    }
    return '<g transform="translate(' + x + ',' + (y + 4) + ')" opacity="0.94"><ellipse cx="0" cy="7" rx="12" ry="5" fill="rgba(40,26,16,0.18)"/>' + inner + '</g>';
  }

  function renderIsometricMapSvg(rec, activeStepIdx) {
    var th = sanitizeThemeSpec(rec.themeSpec, rec.theme);
    var nodes = Array.isArray(rec.nodes) ? rec.nodes : [];
    var order = Array.isArray(rec.routeOrder) && rec.routeOrder.length ? rec.routeOrder : nodes.map(function (n) { return n.id; });
    var nodeById = {};
    var usedSlots = {};
    nodes.forEach(function (n) {
      var sp = ISOMETRIC_SLOTS[n.slot] || ISOMETRIC_SLOTS[0];
      nodeById[n.id] = { node: n, x: sp.x, y: sp.y };
      usedSlots[n.slot] = true;
    });

    // 1. 浮岛轮廓（参考图同款厚边立体圆角浮岛）
    var islandPath = "M 135 92 L 495 86 Q 562 96 574 166 L 566 286 Q 554 352 468 370 L 210 388 Q 112 382 88 312 L 72 204 Q 70 116 135 92 Z";
    var svg = [];
    svg.push('<svg viewBox="0 0 640 460" width="100%" height="100%" xmlns="http://www.w3.org/2000/svg" style="display:block;border-radius:14px;background:' + th.bg + ';">');
    // 浮岛投影与双层立体厚土断层
    svg.push('<g transform="translate(0,30)" opacity="0.22"><path d="' + islandPath + '" fill="#1e1428"/></g>');
    svg.push('<g transform="translate(0,19)"><path d="' + islandPath + '" fill="' + th.cliffBot + '"/></g>');
    svg.push('<g transform="translate(0,10)"><path d="' + islandPath + '" fill="' + th.cliffTop + '"/></g>');
    svg.push('<path d="' + islandPath + '" fill="' + th.topFill + '" stroke="' + th.topStroke + '" stroke-width="3"/>');

    // 曲水河道装饰（当 AI 定制主题包含水系时自动绘制）
    if (th.water) {
      svg.push('<path d="M 86 244 Q 240 200 356 262 T 566 238" fill="none" stroke="' + th.waterColor + '" stroke-width="26" stroke-linecap="round" opacity="0.76"/>');
      svg.push('<path d="M 86 244 Q 240 200 356 262 T 566 238" fill="none" stroke="' + shiftHex(th.waterColor, 44) + '" stroke-width="6" stroke-dasharray="10 14" stroke-linecap="round" opacity="0.65"/>');
    }

    // 2. 奶油色蜿蜒石径（按 routeOrder 连接各站）
    var orderedPts = order.map(function (id) { return nodeById[id]; }).filter(Boolean);
    if (orderedPts.length >= 2) {
      var roadD = "M " + orderedPts[0].x + " " + (orderedPts[0].y + 8);
      for (var rIdx = 1; rIdx < orderedPts.length; rIdx++) {
        var prev = orderedPts[rIdx - 1];
        var curr = orderedPts[rIdx];
        var mx = (prev.x + curr.x) * 0.5;
        var my = (prev.y + curr.y) * 0.5 + (rIdx % 2 === 0 ? -12 : 12);
        roadD += " Q " + mx + " " + (my + 8) + " " + curr.x + " " + (curr.y + 8);
      }
      svg.push('<path d="' + roadD + '" fill="none" stroke="' + th.road + '" stroke-width="18" stroke-linecap="round" stroke-linejoin="round" opacity="0.92"/>');
      // 活点轨迹虚线
      svg.push('<path d="' + roadD + '" fill="none" stroke="' + th.routeColor + '" stroke-width="3.2" stroke-dasharray="7 7" stroke-linecap="round" opacity="0.88"/>');
    }

    // 3. 空白槽位按 AI 定制地貌自动点缀微缩景物（树/松/樱/灯/沙岩/棕榈/雪松/星晶）
    for (var sIdx = 0; sIdx < ISOMETRIC_SLOTS.length; sIdx++) {
      if (usedSlots[sIdx]) continue;
      var sp = ISOMETRIC_SLOTS[sIdx];
      svg.push(renderDecorStamp(th, sp.x, sp.y));
    }

    // 4. 按 y 深度排序绘制 2.5D 微缩建筑 + 悬浮白底尖角气泡标签
    var sortedDraw = orderedPts.slice().sort(function (a, b) { return a.y - b.y; });
    var activeNodeId = (orderedPts[activeStepIdx] && orderedPts[activeStepIdx].node.id) || "";

    for (var dIdx = 0; dIdx < sortedDraw.length; dIdx++) {
      var item = sortedDraw[dIdx];
      var stepNum = order.indexOf(item.node.id) + 1;
      var isAct = item.node.id === activeNodeId;
      var labelW = Math.max(66, Math.min(136, item.node.name.length * 13 + 26));
      var lx = item.x - labelW * 0.5;
      var ly = item.y - 68;

      svg.push('<g class="crm-map-node" data-step-idx="' + (stepNum - 1) + '" style="cursor:pointer;">');
      svg.push(renderBuildingStamp(item.node.iconType, item.x, item.y, isAct || item.node.isHighlight, th));
      // 站序小徽章
      svg.push('<circle cx="' + (item.x + 22) + '" cy="' + (item.y + 8) + '" r="10" fill="' + (isAct ? th.routeColor : "#4a382c") + '" stroke="#fffaf0" stroke-width="2"/>');
      svg.push('<text x="' + (item.x + 22) + '" y="' + (item.y + 12) + '" text-anchor="middle" fill="#fffaf0" font-size="10.5" font-weight="700">' + stepNum + '</text>');
      // 白底尖角气泡标签（参考图同款）
      svg.push(
        '<g transform="translate(0,0)">' +
          '<rect x="' + lx + '" y="' + ly + '" width="' + labelW + '" height="24" rx="8" fill="' + (isAct ? "#fff7e2" : "#ffffff") + '" stroke="' + (isAct ? th.routeColor : "rgba(60,44,34,0.22)") + '" stroke-width="' + (isAct ? "2" : "1.2") + '"/>' +
          '<polygon points="' + (item.x - 5) + ',' + (ly + 24) + ' ' + (item.x + 5) + ',' + (ly + 24) + ' ' + item.x + ',' + (ly + 30) + '" fill="' + (isAct ? "#fff7e2" : "#ffffff") + '"/>' +
          '<text x="' + item.x + '" y="' + (ly + 16) + '" text-anchor="middle" fill="' + (isAct ? "#9e2e24" : "#3a2b22") + '" font-size="11.5" font-weight="700" font-family="Noto Serif SC, Songti SC, sans-serif">' + escSvg(item.node.name) + '</text>' +
        '</g>'
      );
      svg.push('</g>');
    }

    // 5. 活点角色当前坐标徽章（带脉冲光圈）
    var curPt = orderedPts[activeStepIdx] || orderedPts[0];
    if (curPt) {
      var chInitial = escSvg(String(rec.charName || "名").slice(0, 1));
      svg.push(
        '<g transform="translate(' + (curPt.x - 24) + ',' + (curPt.y - 12) + ')">' +
          '<circle cx="0" cy="0" r="16" fill="' + th.routeColor + '" opacity="0.26">' +
            '<animate attributeName="r" values="12;20;12" dur="1.8s" repeatCount="indefinite"/>' +
            '<animate attributeName="opacity" values="0.38;0.08;0.38" dur="1.8s" repeatCount="indefinite"/>' +
          '</circle>' +
          '<circle cx="0" cy="0" r="11" fill="' + th.routeColor + '" stroke="#fffaf0" stroke-width="2.2"/>' +
          '<text x="0" y="4" text-anchor="middle" fill="#fffaf0" font-size="11" font-weight="700">' + chInitial + '</text>' +
        '</g>'
      );
    }

    svg.push('</svg>');
    return svg.join("");
  }

  // ==================== 4. 独立 IndexedDB 持久化层 ====================

  function openRouteDB() {
    if (_dbPromise) return _dbPromise;
    _dbPromise = new Promise(function (resolve, reject) {
      if (!global.indexedDB) { reject(new Error("不支持 IndexedDB")); return; }
      var req = global.indexedDB.open(DB_NAME, DB_VER);
      req.onupgradeneeded = function (ev) {
        var db = ev.target.result;
        if (!db.objectStoreNames.contains(STORE_ROUTES)) {
          var st = db.createObjectStore(STORE_ROUTES, { keyPath: "id" });
          st.createIndex("by_char", "charId", { unique: false });
        }
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function (ev) { reject(ev.target.error || new Error("打开路线库失败")); };
    });
    return _dbPromise;
  }

  async function saveRouteRecord(rec) {
    try {
      var db = await openRouteDB();
      await new Promise(function (resolve, reject) {
        var tx = db.transaction(STORE_ROUTES, "readwrite");
        tx.objectStore(STORE_ROUTES).put(rec);
        tx.oncomplete = function () { resolve(); };
        tx.onerror = function (ev) { reject(ev.target.error); };
      });
      return true;
    } catch (_) { return false; }
  }

  async function listCharRouteHistory(charId) {
    try {
      var db = await openRouteDB();
      var list = await new Promise(function (resolve) {
        var tx = db.transaction(STORE_ROUTES, "readonly");
        var req = tx.objectStore(STORE_ROUTES).index("by_char").getAll(String(charId));
        req.onsuccess = function () { resolve(Array.isArray(req.result) ? req.result : []); };
        req.onerror = function () { resolve([]); };
      });
      list.sort(function (a, b) { return (b.createdAt || 0) - (a.createdAt || 0); });
      return list;
    } catch (_) { return []; }
  }

  async function deleteRouteRecord(id) {
    try {
      var db = await openRouteDB();
      await new Promise(function (resolve, reject) {
        var tx = db.transaction(STORE_ROUTES, "readwrite");
        tx.objectStore(STORE_ROUTES).delete(String(id));
        tx.oncomplete = function () { resolve(); };
        tx.onerror = function (ev) { reject(ev.target.error); };
      });
      return true;
    } catch (_) { return false; }
  }

  // ==================== 5. 独立双 Tab 活点路线图浮层 UI（零 Emoji） ====================

  function ensureStyles() {
    if (typeof document === "undefined" || document.getElementById("char-route-map-styles")) return;
    var st = document.createElement("style");
    st.id = "char-route-map-styles";
    st.textContent = [
      ".crm-mask{position:fixed;inset:0;z-index:99986;background:rgba(24,18,32,0.66);backdrop-filter:blur(7px);display:flex;align-items:center;justify-content:center;padding:12px;box-sizing:border-box;font-family:'Noto Serif SC','Songti SC',Georgia,serif;}",
      ".crm-card{width:min(95vw,500px);max-height:90dvh;display:flex;flex-direction:column;background:linear-gradient(168deg,#fcf8f0 0%,#f3ead9 100%);border:1.5px solid rgba(130,96,68,0.34);border-radius:20px;box-shadow:0 22px 56px rgba(20,12,28,0.46);color:#3a271c;overflow:hidden;}",
      ".crm-head{display:flex;align-items:center;justify-content:space-between;padding:13px 16px 10px;border-bottom:1px solid rgba(130,96,68,0.16);background:rgba(255,252,246,0.78);}",
      ".crm-title{font-size:16px;font-weight:700;letter-spacing:1px;color:#3c2518;}",
      ".crm-sub{font-size:11px;color:#826652;margin-top:2px;}",
      ".crm-btn{border:1px solid rgba(130,96,68,0.3);background:#fffaf2;color:#5c3d28;border-radius:999px;padding:5px 12px;font-size:12px;cursor:pointer;font-family:inherit;}",
      ".crm-btn.primary{background:linear-gradient(135deg,#8d4e38,#6a3524);border-color:#6a3524;color:#fff8ee;font-weight:700;}",
      ".crm-btn:disabled{opacity:0.55;cursor:not-allowed;}",
      ".crm-tabs{display:flex;gap:8px;padding:10px 16px 0;}",
      ".crm-tab{flex:1;padding:7px 10px;border-radius:10px;border:1px solid rgba(130,96,68,0.22);background:rgba(255,250,242,0.7);color:#7b5c44;font-size:12.5px;cursor:pointer;font-family:inherit;}",
      ".crm-tab.active{background:#6d4530;border-color:#6d4530;color:#fff8ee;font-weight:700;}",
      ".crm-body{flex:1;overflow-y:auto;padding:12px 16px 16px;}",
      ".crm-map-stage{width:100%;overflow:auto;border-radius:14px;border:1.5px solid rgba(130,96,68,0.28);box-shadow:0 8px 20px rgba(34,20,46,0.16);background:#9d7cb8;}",
      ".crm-map-inner{width:100%;transition:width 0.2s ease;}",
      ".crm-map-inner.zoomed{width:142%;}",
      ".crm-quote{background:#fffdf8;border:1px solid rgba(130,96,68,0.24);border-left:3.5px solid #b54537;border-radius:12px;padding:9px 12px;margin:10px 0;font-size:12.5px;line-height:1.55;color:#472d1d;}",
      ".crm-steps-bar{display:flex;gap:6px;overflow-x:auto;padding:6px 0 8px;scrollbar-width:none;}",
      ".crm-step-pill{flex-shrink:0;padding:4px 10px;border-radius:999px;border:1px solid rgba(130,96,68,0.26);background:#fffdf8;color:#6b4e38;font-size:11.5px;cursor:pointer;font-family:inherit;}",
      ".crm-step-pill.active{background:#b83f33;border-color:#b83f33;color:#fff8ee;font-weight:700;}",
      ".crm-stop-card{background:#fffcf4;border:1.5px solid rgba(130,96,68,0.3);border-radius:14px;padding:11px 13px;margin-top:6px;}",
      ".crm-input{width:100%;box-sizing:border-box;padding:9px 11px;border-radius:10px;border:1px solid rgba(130,96,68,0.3);background:#fffdf9;color:#3c2518;font-size:12.5px;font-family:inherit;}",
      ".crm-hist-row{display:flex;align-items:center;justify-content:space-between;gap:10px;background:#fffdf9;border:1px solid rgba(130,96,68,0.22);border-radius:12px;padding:10px 12px;margin-bottom:8px;cursor:pointer;}"
    ].join("\n");
    document.head.appendChild(st);
  }

  function openModal(opts) {
    if (typeof document === "undefined") return;
    ensureStyles();
    var old = document.getElementById("char-route-map-overlay");
    if (old) old.remove();

    var o = opts || {};
    var charId = o.charId !== undefined ? o.charId : (o.chatData && o.chatData.id);
    var charName = String(o.charName || (o.chatData && o.chatData.name) || "名士");

    var activeTab = "current"; // "current" | "history"
    var currentRecord = null;
    var refusedSpeech = "";
    var activeStepIdx = 0;
    var zoomed = false;
    var autoPlayTimer = null;
    var isPlaying = false;
    var isLoading = false;
    var statusErr = "";
    var historyList = [];
    var reasonDraft = "";

    var mask = document.createElement("div");
    mask.id = "char-route-map-overlay";
    mask.className = "crm-mask";
    mask.innerHTML =
      '<div class="crm-card" role="dialog" aria-modal="true">' +
        '<div class="crm-head">' +
          '<div><div class="crm-title">' + escSvg(charName) + ' · 活点路线图</div>' +
          '<div class="crm-sub" id="crm-sub">申请查看 TA 的预计活动区域与行迹</div></div>' +
          '<button type="button" class="crm-btn" id="crm-close">关闭</button>' +
        '</div>' +
        '<div class="crm-tabs">' +
          '<button type="button" class="crm-tab active" id="crm-tab-cur">当前路线</button>' +
          '<button type="button" class="crm-tab" id="crm-tab-hist">历史路线</button>' +
        '</div>' +
        '<div class="crm-body" id="crm-body"></div>' +
      '</div>';
    document.body.appendChild(mask);

    function stopAutoPlay() {
      if (autoPlayTimer) { clearInterval(autoPlayTimer); autoPlayTimer = null; }
      isPlaying = false;
    }
    function closeModal() { stopAutoPlay(); mask.remove(); }

    mask.addEventListener("click", function (ev) { if (ev.target === mask) closeModal(); });
    mask.querySelector("#crm-close").addEventListener("click", closeModal);

    var tabCur = mask.querySelector("#crm-tab-cur");
    var tabHist = mask.querySelector("#crm-tab-hist");
    var bodyEl = mask.querySelector("#crm-body");

    function renderMapView(rec, fromHistory) {
      var order = Array.isArray(rec.routeOrder) && rec.routeOrder.length ? rec.routeOrder : (rec.nodes || []).map(function (x) { return x.id; });
      if (activeStepIdx >= order.length) activeStepIdx = 0;
      var curNodeId = order[activeStepIdx];
      var curNode = (rec.nodes || []).find(function (n) { return n.id === curNodeId; }) || (rec.nodes && rec.nodes[0]);

      var html = "";
      if (fromHistory) {
        html += '<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:8px;">' +
          '<span style="font-size:12px;font-weight:700;color:#6d4530;">历史路线 · ' + escSvg(rec.dateKey) + ' ' + escSvg(rec.shichen || "") + '</span>' +
          '<button type="button" class="crm-btn" id="crm-back-hist">返回列表</button></div>';
      }
      var themeLabel = (rec.themeSpec && rec.themeSpec.themeName) ? rec.themeSpec.themeName : ((THEMES[rec.theme] && THEMES[rec.theme].name) || "");
      html += '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px;">' +
        '<div><div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;"><span style="font-size:14px;font-weight:700;color:#3c2518;">' + escSvg(rec.areaName) + (rec.isIntelMode ? "（密探暗线）" : "") + '</span>' +
        (themeLabel ? '<span style="font-size:10.5px;padding:1px 7px;border-radius:999px;background:rgba(130,96,68,0.13);color:#6e4b30;">' + escSvg(themeLabel) + '</span>' : "") + '</div>' +
        '<div style="font-size:11.5px;color:#826652;margin-top:2px;">' + escSvg(rec.summary) + '</div></div>' +
        '<div style="display:flex;gap:6px;flex-shrink:0;">' +
          '<button type="button" class="crm-btn" id="crm-play-btn">' + (isPlaying ? "暂停巡游" : "活点巡游") + '</button>' +
          '<button type="button" class="crm-btn" id="crm-zoom-btn">' + (zoomed ? "还原" : "放大") + '</button>' +
        '</div></div>';

      html += '<div class="crm-map-stage"><div class="crm-map-inner' + (zoomed ? " zoomed" : "") + '">' + renderIsometricMapSvg(rec, activeStepIdx) + '</div></div>';
      html += '<div class="crm-quote">「' + escSvg(rec.replySpeech) + '」</div>';

      html += '<div class="crm-steps-bar">';
      for (var i = 0; i < order.length; i++) {
        var nd = (rec.nodes || []).find(function (x) { return x.id === order[i]; });
        if (!nd) continue;
        html += '<button type="button" class="crm-step-pill' + (i === activeStepIdx ? " active" : "") + '" data-step="' + i + '">' + (i + 1) + '. ' + escSvg(nd.name) + '</button>';
      }
      html += '</div>';

      if (curNode) {
        html += '<div class="crm-stop-card">' +
          '<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:6px;">' +
            '<span style="font-size:14px;font-weight:700;color:#3c2518;">' + escSvg(curNode.name) + '</span>' +
            '<span style="font-size:11px;padding:2px 8px;border-radius:999px;background:rgba(184,63,51,0.12);color:#9e2e24;font-weight:700;">' + escSvg(curNode.timeSlot) + '</span>' +
          '</div>' +
          '<div style="font-size:12.5px;color:#5a402e;line-height:1.55;">预计活动：' + escSvg(curNode.activity) + '</div>' +
          '<div style="font-size:12px;color:#7d5c45;line-height:1.55;margin-top:6px;padding:7px 9px;border-radius:9px;background:rgba(130,96,68,0.08);">心声：' + escSvg(curNode.innerThought) + '</div>' +
          '<div style="display:flex;justify-content:flex-end;gap:8px;margin-top:10px;">' +
            '<button type="button" class="crm-btn primary" id="crm-meet-btn">约定在此碰头</button>' +
            (!fromHistory ? '<button type="button" class="crm-btn" id="crm-new-req">重新申请新路线</button>' : "") +
          '</div>' +
        '</div>';
      }

      bodyEl.innerHTML = html;

      bodyEl.querySelector("#crm-back-hist")?.addEventListener("click", function () { stopAutoPlay(); currentRecord = null; render(); });
      bodyEl.querySelector("#crm-zoom-btn")?.addEventListener("click", function () { zoomed = !zoomed; render(); });
      bodyEl.querySelector("#crm-play-btn")?.addEventListener("click", function () {
        if (isPlaying) { stopAutoPlay(); render(); return; }
        isPlaying = true;
        autoPlayTimer = setInterval(function () {
          activeStepIdx = (activeStepIdx + 1) % Math.max(1, order.length);
          render();
        }, 2100);
        render();
      });
      bodyEl.querySelector("#crm-new-req")?.addEventListener("click", function () {
        stopAutoPlay();
        currentRecord = null;
        refusedSpeech = "";
        statusErr = "";
        render();
      });
      bodyEl.querySelector("#crm-meet-btn")?.addEventListener("click", function () {
        if (!curNode) return;
        if (typeof global.dispatchEvent === "function" && typeof global.CustomEvent === "function") {
          global.dispatchEvent(new global.CustomEvent("insertCenterMessage", {
            detail: { chatId: charId, text: "你与 " + charName + " 约好了在「" + curNode.name + "」碰头" }
          }));
        }
        var btn = bodyEl.querySelector("#crm-meet-btn");
        if (btn) { btn.textContent = "已写入私聊约定"; btn.disabled = true; }
      });

      bodyEl.querySelectorAll("[data-step]").forEach(function (b) {
        b.addEventListener("click", function () { stopAutoPlay(); activeStepIdx = Number(b.getAttribute("data-step")); render(); });
      });
      bodyEl.querySelectorAll(".crm-map-node").forEach(function (g) {
        g.addEventListener("click", function () { stopAutoPlay(); activeStepIdx = Number(g.getAttribute("data-step-idx")); render(); });
      });
    }

    function render() {
      tabCur.classList.toggle("active", activeTab === "current");
      tabHist.classList.toggle("active", activeTab === "history");

      if (activeTab === "history") {
        if (currentRecord) { renderMapView(currentRecord, true); return; }
        if (!historyList.length) {
          bodyEl.innerHTML = '<div style="text-align:center;padding:34px 12px;font-size:12.5px;color:#826652;">暂未留存「' + escSvg(charName) + '」的历史路线图。</div>';
          return;
        }
        var hh = "";
        for (var i = 0; i < historyList.length; i++) {
          var r = historyList[i];
          hh += '<div class="crm-hist-row" data-hidx="' + i + '">' +
            '<div style="flex:1;min-width:0;">' +
              '<div style="font-size:13.5px;font-weight:700;color:#3c2518;">' + escSvg(r.areaName) + '</div>' +
              '<div style="font-size:11.5px;color:#826652;margin-top:3px;">' + escSvg(r.dateKey) + ' · ' + escSvg(r.shichen || "") + ' · ' + (r.nodes ? r.nodes.length : 0) + ' 处地标</div>' +
            '</div>' +
            '<button type="button" class="crm-btn" data-del-id="' + escSvg(r.id) + '" style="font-size:11px;padding:3px 9px;">删除</button>' +
          '</div>';
        }
        bodyEl.innerHTML = hh;
        bodyEl.querySelectorAll(".crm-hist-row").forEach(function (row) {
          row.addEventListener("click", function (ev) {
            if (ev.target && ev.target.getAttribute && ev.target.getAttribute("data-del-id")) return;
            currentRecord = historyList[Number(row.getAttribute("data-hidx"))] || null;
            activeStepIdx = 0;
            render();
          });
        });
        bodyEl.querySelectorAll("[data-del-id]").forEach(function (btn) {
          btn.addEventListener("click", async function (ev) {
            ev.stopPropagation();
            await deleteRouteRecord(btn.getAttribute("data-del-id"));
            historyList = await listCharRouteHistory(charId);
            render();
          });
        });
        return;
      }

      if (currentRecord) { renderMapView(currentRecord, false); return; }

      // 申请查看界面（或傲娇婉拒兜底界面）
      var html = '<div style="text-align:center;padding:12px 6px;">';
      html += '<svg viewBox="0 0 120 90" width="110" height="82" fill="none" style="display:inline-block;margin-bottom:6px;">' +
        '<path d="M18 24 L98 20 Q110 24 112 38 L108 66 Q104 76 86 78 L34 82 Q16 80 12 64 L10 38 Q10 26 18 24 Z" fill="#8fd158" stroke="#6ea83f" stroke-width="2.5"/>' +
        '<path d="M26 56 Q56 34 92 52" stroke="#f0e8c8" stroke-width="8" stroke-linecap="round"/>' +
        '<path d="M26 56 Q56 34 92 52" stroke="#c94336" stroke-width="2.4" stroke-dasharray="5 5" stroke-linecap="round"/>' +
        '<circle cx="92" cy="52" r="6" fill="#c94336" stroke="#fffaf0" stroke-width="2"/>' +
      '</svg>';
      html += '<div style="font-size:14.5px;font-weight:700;color:#3c2518;">向「' + escSvg(charName) + '」申请查看活点路线</div>';
      html += '<div style="font-size:12px;color:#826652;margin:6px 0 12px;line-height:1.55;">将结合你们刚才传讯里聊到的去处与打算，绘制 2.5D 区域构造与 TA 的预计活动轨迹</div>';

      if (refusedSpeech) {
        html += '<div class="crm-quote" style="text-align:left;">' + escSvg(charName) + ' 婉拒了查看：「' + escSvg(refusedSpeech) + '」</div>';
      }

      html += '<input type="text" class="crm-input" id="crm-reason-input" value="' + escSvg(reasonDraft) + '" placeholder="附上一句申请缘由（可选，如：听说你要去东市，发我看看路线）" maxlength="60"/>';
      html += '<div style="display:flex;gap:8px;justify-content:center;margin-top:12px;flex-wrap:wrap;">' +
        '<button type="button" class="crm-btn primary" id="crm-send-req"' + (isLoading ? " disabled" : "") + '>' + (isLoading ? "正在申请并绘制活点图..." : (refusedSpeech ? "软声再求一次" : "发送路线查看申请")) + '</button>' +
        (refusedSpeech ? '<button type="button" class="crm-btn" id="crm-force-intel"' + (isLoading ? " disabled" : "") + '>动用绣衣楼暗线</button>' : "") +
      '</div>';
      if (statusErr) {
        html += '<div style="margin-top:10px;font-size:12px;color:#b03228;">' + escSvg(statusErr) + '</div>';
      }
      html += '</div>';
      bodyEl.innerHTML = html;

      var inp = bodyEl.querySelector("#crm-reason-input");
      inp?.addEventListener("input", function () { reasonDraft = inp.value; });
      bodyEl.querySelector("#crm-send-req")?.addEventListener("click", function () { triggerRequest(false); });
      bodyEl.querySelector("#crm-force-intel")?.addEventListener("click", function () { triggerRequest(true); });
    }

    async function triggerRequest(forceIntel) {
      if (isLoading) return;
      isLoading = true;
      statusErr = "";
      render();
      try {
        var res = await requestRoutePlan(charId, {
          charName: charName,
          chatData: o.chatData,
          recentMessages: o.recentMessages,
          userName: o.userName,
          reason: reasonDraft,
          forceIntel: forceIntel
        });
        if (!res.approved) {
          refusedSpeech = res.replySpeech || "行踪不便示人。";
        } else {
          refusedSpeech = "";
          currentRecord = res.record;
          activeStepIdx = 0;
          historyList = await listCharRouteHistory(charId);
        }
      } catch (err) {
        statusErr = "绘制失败：" + String(err && err.message || err);
      } finally {
        isLoading = false;
        render();
      }
    }

    tabCur.addEventListener("click", function () { stopAutoPlay(); activeTab = "current"; render(); });
    tabHist.addEventListener("click", async function () {
      stopAutoPlay();
      activeTab = "history";
      currentRecord = null;
      historyList = await listCharRouteHistory(charId);
      render();
    });

    (async function boot() {
      historyList = await listCharRouteHistory(charId);
      render();
    })();
  }

  return {
    version: "1.0.0",
    DB_NAME: DB_NAME,
    ISOMETRIC_SLOTS: ISOMETRIC_SLOTS,
    THEMES: THEMES,
    normalizeRouteBlueprint: normalizeRouteBlueprint,
    renderIsometricMapSvg: renderIsometricMapSvg,
    collectRouteContext: collectRouteContext,
    requestRoutePlan: requestRoutePlan,
    listCharRouteHistory: listCharRouteHistory,
    deleteRouteRecord: deleteRouteRecord,
    openModal: openModal
  };
});

