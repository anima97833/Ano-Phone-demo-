/**
 * Milvus/han_workshop_soul3d_bridge.js
 * 「东汉工坊 · 棉花手作（2D / 3D 双轨进门器 + 3D 魂魂捏捏宿主桥接引擎）」
 *
 * 严格遵循 .agents/skills/han-workshop-grafting/SKILL.md：
 * 1. 通过 window.HanWorkshopApp.registerWorkshop("slot_5", ...) 升级「棉花手作」为 2D / 3D 双轨进门浮层，零改动 app.min.js
 * 2. 2D 轨道直接复用 window.HanWorkshopDollBridge.HostModal（棉花手作.html）；3D 轨道全屏托管 ./魂魂捏捏.html
 * 3. 七维上下文采集（6 维人设 + 用户人设 + 情侣关系 + 开启世界书 + 严格新版记忆胶囊 CompanionMemoryEngine + 近 15 条传讯 + 双轨视觉）
 * 4. 全通道 3D 魂魂参数枚举校验 + 三层容错 JSON 解析 + 三模式共创（我做TA评 / 接力 / TA做我赏手动分步）+ AI 识图编发宿主透传
 * 5. 独立历史库 milvus_han_workshop_soul3d_idb + 存入我的背包 backpackStore.addItems + 传讯画框大图转发（type:"image", isEmoji:false）
 * 6. 全程零 Emoji
 */
(function (global) {
  "use strict";

  if (global.__MILVUS_HAN_WORKSHOP_SOUL3D_BRIDGE_LOADED__) return;
  global.__MILVUS_HAN_WORKSHOP_SOUL3D_BRIDGE_LOADED__ = true;

  var PAGE_VERSION = "1795720000298";
  var PAGE_SRC = encodeURI("./魂魂捏捏.html") + "?v=" + PAGE_VERSION;

  var SOUL3D_ENUMS = {
    eyeStyle: ["serene", "cool", "teardrop", "squint", "angry", "sleepy", "scar_blush"],
    mouthStyle: ["dash", "smile", "grin", "dot"],
    hairStyle: ["bald", "elven", "twintails", "ahoge"],
    crownStyle: ["none", "ice", "halo", "horns"],
    tiaraStyle: ["none", "rune"],
    weaponStyle: ["none", "spear", "wand", "lollipop"],
    weaponPose: ["hand", "chest", "float"]
  };

  var SOUL3D_ENUM_HINT_TEXT =
    "【3D 魂魂捏捏 完整合法参数表（严禁编造列表外枚举值）】\n" +
    "- 体色三段渐变（合法 #RRGGBB）：bodyTopColor（头顶主色）/ bodyMidColor（躯干过渡色）/ bodyBotColor（魂尾渐变色）\n" +
    "- 体型数值：bodyFat（0.75~1.35 丰腴度）/ bodyTall（0.80~1.30 身高）/ tailLen（0.60~1.50 魂尾长度）\n" +
    "- 眉眼表情：\n" +
    "  * eyeStyle：serene(静谧垂眸) / cool(冷峻锐目) / teardrop(泪痣星眸) / squint(笑眯弯眼) / angry(微愠挑眉) / sleepy(慵懒半阖) / scar_blush(战痕羞红)\n" +
    "  * mouthStyle：dash(淡定一字) / smile(温柔浅笑) / grin(得意畅笑) / dot(软萌小点)\n" +
    "  * blush：true 或 false（颊边红晕）\n" +
    "  * faceOffsetY（-0.25~0.25 五官高度）/ eyeSpacing（0.80~1.25 眼距）\n" +
    "- 发型发色：\n" +
    "  * hairStyle：bald(光润灵体) / elven(精灵长发) / twintails(灵动双马尾) / ahoge(俏皮呆毛)\n" +
    "  * hairLength（0.60~1.50 发长）/ hairColor（#RRGGBB 发色）\n" +
    "- 头饰冠冕：\n" +
    "  * crownStyle：none(无) / ice(冰晶冠) / halo(圣光环) / horns(灵角)\n" +
    "  * tiaraStyle：none(无) / rune(古纹额饰)\n" +
    "- 随身法器：\n" +
    "  * weaponStyle：none(无) / spear(长枪) / wand(法杖) / lollipop(糖杖)\n" +
    "  * weaponPose：hand(手持) / chest(抱胸) / float(悬浮身侧)";

  var AFFECTION_CRAFT_GUIDELINE =
    "【心意与 3D 捏魂工艺法则（非常重要）】\n" +
    "1. 请务必将「角色说话语气（傲娇/清冷/毒舌/克制/温柔）」与「3D 捏魂审美认真度」彻底解耦：\n" +
    "   - 哪怕嘴上傲娇挑剔或故作淡定，只要对方是你珍视或默契的知音，配色三段渐变必须和谐通透，眉眼、发型、冠冕与法器搭配必须有完整审美观与辨识度，绝不敷衍丑化。\n" +
    "   - 清冷雅致系示例：月白/冰青/黛紫三段渐变 + serene/cool 眉眼 + elven 发式 + ice/rune 头饰 + spear/wand 悬浮。\n" +
    "   - 温柔软萌系示例：乳白/樱粉/浅紫三段渐变 + teardrop/squint 眉眼 + blush:true + twintails/ahoge + halo + lollipop。\n" +
    "2. 严禁输出任何 Emoji；所有字符串保持自然贴人设的中文表达。";

  var CHAR_CRAFT_STAGES = [
    {
      step: 1,
      label: "第一步 · 灵体配色与体型",
      desc: "决定魂魂的三段渐变灵气色泽与圆润比例（bodyTopColor / bodyMidColor / bodyBotColor / bodyFat / bodyTall / tailLen）。",
      keys: ["bodyTopColor", "bodyMidColor", "bodyBotColor", "bodyFat", "bodyTall", "tailLen"]
    },
    {
      step: 2,
      label: "第二步 · 眉眼神情与颊晕",
      desc: "勾勒最能代表心意的眉眼、嘴型与脸颊腮红（eyeStyle / mouthStyle / blush / faceOffsetY / eyeSpacing）。",
      keys: ["eyeStyle", "mouthStyle", "blush", "faceOffsetY", "eyeSpacing"]
    },
    {
      step: 3,
      label: "第三步 · 发丝轮廓与发色",
      desc: "挑选契合气质的发型、发长与发色（hairStyle / hairLength / hairColor）。",
      keys: ["hairStyle", "hairLength", "hairColor"]
    },
    {
      step: 4,
      label: "第四步 · 冠冕与额间印记",
      desc: "戴上画龙点睛的冠冕或古纹额饰（crownStyle / tiaraStyle）。",
      keys: ["crownStyle", "tiaraStyle"]
    },
    {
      step: 5,
      label: "第五步 · 随身法器与落款定名",
      desc: "配齐随身法器与握姿（weaponStyle / weaponPose），并为这只 3D 魂魂起名、写下寄语与手绘落款 SVG。",
      keys: ["weaponStyle", "weaponPose"]
    }
  ];

  var visionUnsupportedSession = false;

  function clampNum(v, min, max, fallback) {
    var n = Number(v);
    if (!isFinite(n)) return fallback;
    return Math.max(min, Math.min(max, n));
  }

  function validHex(v) {
    if (typeof v !== "string") return "";
    var s = v.trim();
    if (/^#[0-9a-fA-F]{6}$/.test(s)) return s;
    if (/^#[0-9a-fA-F]{3}$/.test(s)) {
      return "#" + s[1] + s[1] + s[2] + s[2] + s[3] + s[3];
    }
    return "";
  }

  function sanitizeSoulPatch(raw) {
    if (!raw || typeof raw !== "object") return {};
    var out = {};
    var hexKeys = ["bodyTopColor", "bodyMidColor", "bodyBotColor", "hairColor"];
    for (var i = 0; i < hexKeys.length; i++) {
      var hk = hexKeys[i];
      if (raw[hk] !== undefined) {
        var hx = validHex(raw[hk]);
        if (hx) out[hk] = hx;
      }
    }
    if (raw.bodyFat !== undefined) out.bodyFat = Number(clampNum(raw.bodyFat, 0.75, 1.35, 1.0).toFixed(2));
    if (raw.bodyTall !== undefined) out.bodyTall = Number(clampNum(raw.bodyTall, 0.80, 1.30, 1.0).toFixed(2));
    if (raw.tailLen !== undefined) out.tailLen = Number(clampNum(raw.tailLen, 0.60, 1.50, 1.0).toFixed(2));
    if (raw.faceOffsetY !== undefined) out.faceOffsetY = Number(clampNum(raw.faceOffsetY, -0.25, 0.25, 0.0).toFixed(2));
    if (raw.eyeSpacing !== undefined) out.eyeSpacing = Number(clampNum(raw.eyeSpacing, 0.80, 1.25, 1.0).toFixed(2));
    if (raw.hairLength !== undefined) out.hairLength = Number(clampNum(raw.hairLength, 0.60, 1.50, 1.0).toFixed(2));
    if (typeof raw.blush === "boolean") out.blush = raw.blush;

    var enumKeys = Object.keys(SOUL3D_ENUMS);
    for (var j = 0; j < enumKeys.length; j++) {
      var ek = enumKeys[j];
      if (typeof raw[ek] === "string") {
        var val = raw[ek].trim();
        if (SOUL3D_ENUMS[ek].indexOf(val) >= 0) out[ek] = val;
      }
    }
    return out;
  }

  function hasApiConfigured() {
    try {
      var mm = JSON.parse((global.localStorage && global.localStorage.getItem("minimax_api_config")) || "null");
      if (mm && mm.apiKey) return true;
      var cfgs = JSON.parse((global.localStorage && global.localStorage.getItem("api_configs")) || "[]");
      if (Array.isArray(cfgs) && cfgs.some(function (c) { return c && c.url && c.apiKey; })) return true;
      var single = JSON.parse((global.localStorage && (global.localStorage.getItem("api_config") || global.localStorage.getItem("t8_api_config"))) || "null");
      if (single && (single.apiKey || single.key)) return true;
      return typeof global.sendToLLM === "function";
    } catch (_) {
      return typeof global.sendToLLM === "function";
    }
  }

  function sanitizeSketchSvg(rawSvg, width, height) {
    if (!rawSvg || typeof rawSvg !== "string") return "";
    var s = String(rawSvg).trim();
    var m = s.match(/<svg[\s\S]*?<\/svg>/i);
    if (!m) return "";
    s = m[0];
    s = s.replace(/<script[\s\S]*?<\/script>/gi, "");
    s = s.replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, "");
    s = s.replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "");
    s = s.replace(/javascript\s*:/gi, "");
    s = s.replace(/<rect[^>]*fill\s*=\s*["'](#fff|#ffffff|white|rgb\(\s*255\s*,\s*255\s*,\s*255\s*\))["'][^>]*\/?>/gi, "");
    s = s.replace(/&(?!(?:amp|lt|gt|quot|apos|#\d+|#x[0-9a-f]+);)/gi, "&amp;");
    var w = width || 340;
    var h = height || 66;
    if (!/xmlns\s*=/i.test(s)) s = s.replace(/<svg/i, '<svg xmlns="http://www.w3.org/2000/svg"');
    if (!/viewBox\s*=/i.test(s)) s = s.replace(/<svg/i, '<svg viewBox="0 0 ' + w + " " + h + '"');
    s = s.replace(/(<svg[^>]*?)\s+width\s*=\s*["'][^"']*["']/i, "$1");
    s = s.replace(/(<svg[^>]*?)\s+height\s*=\s*["'][^"']*["']/i, "$1");
    s = s.replace(/<svg/i, '<svg width="' + w + '" height="' + h + '"');
    if (!/<(?:path|circle|ellipse|line|polyline|polygon|rect|text)\b/i.test(s)) return "";
    return s;
  }

  // ==================== 1. 七维上下文采集器（严格新版记忆胶囊） ====================

  async function getLightCharacterRoster() {
    var list = [];
    var seen = {};
    var addOne = function (c) {
      if (!c || typeof c !== "object" || c.isGroup) return;
      if (String(c.id || "").indexOf("group") === 0 || c.type === "group" || c.type === "decor" || c.type === "moments") return;
      var id = c.id !== undefined ? c.id : c.chatId;
      if (id === undefined || id === null) return;
      var key = String(id);
      if (seen[key]) return;
      seen[key] = true;
      var p = c.profile || c;
      list.push({
        id: id,
        name: String(c.name || p.name || "知音"),
        mbti: String(p.mbti || ""),
        zodiac: String(p.zodiac || ""),
        languageStyle: String(p.languageStyle || p.speechStyle || ""),
        personality: String(p.personality || ""),
        background: String(p.background || "")
      });
    };
    try {
      if (global.chatCharacterStore && typeof global.chatCharacterStore.getAll === "function") {
        var all = await global.chatCharacterStore.getAll();
        if (Array.isArray(all)) all.forEach(addOne);
      }
    } catch (_) {}
    if (Array.isArray(global.__T8_LIVE_CHATS)) global.__T8_LIVE_CHATS.forEach(addOne);
    try {
      var raw = global.localStorage && global.localStorage.getItem("t8_chat_list");
      if (raw) {
        var arr = JSON.parse(raw);
        if (Array.isArray(arr)) arr.forEach(addOne);
      }
    } catch (_) {}
    try {
      var settingsMap = JSON.parse((global.localStorage && global.localStorage.getItem("character_settings")) || "{}");
      if (settingsMap && typeof settingsMap === "object") {
        list.forEach(function (item) {
          var extra = settingsMap[String(item.id)] || settingsMap[item.name];
          if (extra && typeof extra === "object") {
            if (!item.mbti && extra.mbti) item.mbti = String(extra.mbti);
            if (!item.zodiac && extra.zodiac) item.zodiac = String(extra.zodiac);
            if (!item.languageStyle && (extra.languageStyle || extra.speechStyle)) item.languageStyle = String(extra.languageStyle || extra.speechStyle);
            if (!item.personality && extra.personality) item.personality = String(extra.personality);
            if (!item.background && extra.background) item.background = String(extra.background);
          }
        });
      }
    } catch (_) {}
    return list;
  }

  function getActiveUserPersona() {
    try {
      var activeId = global.localStorage && (global.localStorage.getItem("active_user_persona_id") || global.localStorage.getItem("active_persona_id") || global.localStorage.getItem("t8_active_user_persona_id"));
      var raw = global.localStorage && (global.localStorage.getItem("user_personas") || global.localStorage.getItem("t8_user_personas"));
      var list = raw ? JSON.parse(raw) : [];
      if (Array.isArray(list) && list.length) {
        var found = activeId ? list.find(function (x) { return String(x.id) === String(activeId); }) : list[0];
        if (found) {
          return {
            name: String(found.name || "知音"),
            identity: String(found.identity || found.bio || ""),
            personality: String(found.personality || "")
          };
        }
      }
      var fallbackName = (global.localStorage && (global.localStorage.getItem("t8_user_name") || global.localStorage.getItem("user_name"))) || "知音";
      return { name: String(fallbackName), identity: "", personality: "" };
    } catch (_) {
      return { name: "知音", identity: "", personality: "" };
    }
  }

  async function collectCharacterFullContext(charId) {
    var roster = await getLightCharacterRoster();
    var charObj = roster.find(function (c) { return String(c.id) === String(charId); }) || roster[0] || {
      id: charId || "soul3d_companion",
      name: "工坊知音",
      mbti: "", zodiac: "", languageStyle: "", personality: "", background: ""
    };
    var userP = getActiveUserPersona();

    var coupleHint = "";
    try {
      var cpId = global.localStorage && (global.localStorage.getItem("couple_partner_id") || global.localStorage.getItem("couple_space_partner"));
      var cpState = JSON.parse((global.localStorage && global.localStorage.getItem("t8_couple_space_state")) || "null");
      if ((cpId && (String(cpId) === String(charObj.id) || String(cpId) === charObj.name)) ||
          (cpState && (String(cpState.partnerId || cpState.charId || "") === String(charObj.id) || cpState.partnerName === charObj.name))) {
        coupleHint = "你们已在情侣空间结为亲密伴侣，感情深厚默契。";
      }
    } catch (_) {}

    var worldBookText = "";
    try {
      if (typeof global.getWorldBookContext === "function") {
        worldBookText = String(global.getWorldBookContext(charObj.id) || "").slice(0, 1100);
      } else if (global.worldBookStore && typeof global.worldBookStore.getData === "function") {
        var wbData = await global.worldBookStore.getData();
        var entries = Array.isArray(wbData) ? wbData : (wbData && Array.isArray(wbData.entries) ? wbData.entries : []);
        worldBookText = entries
          .filter(function (e) { return e && e.enable !== false && e.enabled !== false; })
          .map(function (e) { return String(e.title || e.name || "") + "：" + String(e.content || e.text || "").slice(0, 160); })
          .filter(Boolean).slice(0, 6).join("\n").slice(0, 1100);
      }
    } catch (_) {}

    // 严格读取新版「记忆胶囊」CompanionMemoryEngine
    var memoryCapsuleText = "";
    try {
      if (global.CompanionMemoryEngine && typeof global.CompanionMemoryEngine.getCapsules === "function") {
        var caps = await global.CompanionMemoryEngine.getCapsules(String(charObj.id));
        if (Array.isArray(caps) && caps.length) {
          var pinned = caps.filter(function (x) { return x && x.pinned === true; });
          var normal = caps.filter(function (x) { return x && !x.pinned; }).slice(0, 7);
          memoryCapsuleText = pinned.concat(normal).map(function (x) {
            return String(x.content || x.summary || x.text || "").trim();
          }).filter(Boolean).join("；").slice(0, 1100);
        }
      }
    } catch (_) {}

    var recentChatText = "";
    try {
      if (global.chatHistoryStore && typeof global.chatHistoryStore.getMessages === "function") {
        var res = await global.chatHistoryStore.getMessages(charObj.id, 1, 20);
        var msgs = (res && Array.isArray(res.messages)) ? res.messages : (Array.isArray(res) ? res : []);
        recentChatText = msgs.slice(-15).map(function (m) {
          var txt = String(m && (m.text || m.content) || "").replace(/data:image\/[^;\s]+;base64,[A-Za-z0-9+/=]+/g, "[图片]").trim();
          if (!txt) return "";
          return (m.isMe ? userP.name : charObj.name) + "：" + txt.slice(0, 80);
        }).filter(Boolean).join("\n").slice(0, 900);
      }
    } catch (_) {}

    return {
      charObj: charObj,
      userPersona: userP,
      coupleHint: coupleHint,
      worldBookText: worldBookText,
      memoryCapsuleText: memoryCapsuleText,
      recentChatText: recentChatText
    };
  }

  function buildSystemPrompt(ctx) {
    var c = ctx.charObj;
    var u = ctx.userPersona;
    var sixLines = ["- 角色姓名与 ID：" + c.name + "（ID：" + c.id + "）"];
    if (c.mbti) sixLines.push("- MBTI：" + c.mbti);
    if (c.zodiac) sixLines.push("- 星座：" + c.zodiac);
    if (c.languageStyle) sixLines.push("- 语言风格（必须严格遵从）：" + c.languageStyle.slice(0, 260));
    if (c.personality) sixLines.push("- 性格特点：" + c.personality.slice(0, 220));
    if (c.background) sixLines.push("- 个人背景：" + c.background.slice(0, 240));

    return [
      "你现在就是「" + c.name + "」，此刻正与「" + u.name + "」在东汉工坊「棉花手作 · 3D 魂魂捏捏」工坊里一起捏制一只 3D 立体小灵体（魂魂娃娃）。",
      "【你的 6 维设定（最高优先级，严禁 OOC 或套话）】\n" + sixLines.join("\n"),
      "【与你共创的对象】姓名：" + u.name + (u.identity ? "；身份：" + u.identity : ""),
      ctx.coupleHint ? "【亲密关系】" + ctx.coupleHint : "",
      ctx.worldBookText ? "【开启的世界书】\n" + ctx.worldBookText : "",
      ctx.memoryCapsuleText ? "【你与用户的共同记忆胶囊】\n" + ctx.memoryCapsuleText : "",
      ctx.recentChatText ? "【近期传讯往来】\n" + ctx.recentChatText : "",
      AFFECTION_CRAFT_GUIDELINE,
      "全局输出铁律：全程禁止任何 Emoji；严格只输出合法纯 JSON 对象，不要附加解释文字。"
    ].filter(Boolean).join("\n\n");
  }

  // ==================== 2. 三层容错 JSON 解析器 ====================

  function repairJsonText(str) {
    var out = "";
    var inStr = false;
    var esc = false;
    var stack = [];
    for (var i = 0; i < str.length; i++) {
      var ch = str[i];
      if (inStr) {
        if (esc) { out += ch; esc = false; }
        else if (ch === "\\") { out += ch; esc = true; }
        else if (ch === "\"") { out += ch; inStr = false; }
        else if (ch === "\n") { out += "\\n"; }
        else if (ch === "\r") { out += "\\r"; }
        else if (ch === "\t") { out += "\\t"; }
        else { out += ch; }
      } else {
        if (ch === "\"") {
          out += ch;
          inStr = true;
        } else {
          if (ch === "{" || ch === "[") stack.push(ch);
          else if ((ch === "}" && stack[stack.length - 1] === "{") || (ch === "]" && stack[stack.length - 1] === "[")) {
            stack.pop();
          }
          out += ch;
        }
      }
    }
    if (inStr) out += "\"";
    out = out.replace(/,\s*([}\]])/g, "$1");
    while (stack.length > 0) {
      var top = stack.pop();
      out += (top === "[" ? "]" : "}");
    }
    return out;
  }

  function rescueJsonFields(str) {
    var result = {};
    var found = 0;
    var strKeys = ["speech", "title", "note", "moodTag", "signatureSvg", "sketchSvg"];
    for (var i = 0; i < strKeys.length; i++) {
      var k = strKeys[i];
      var re = new RegExp('"' + k + '"\\s*:\\s*"((?:\\\\.|[^"\\\\])*)"');
      var m = str.match(re);
      if (m && m[1] !== undefined) {
        try { result[k] = JSON.parse('"' + m[1].replace(/\n/g, "\\n").replace(/\r/g, "\\r") + '"'); }
        catch (_) { result[k] = m[1]; }
        found++;
      }
    }
    var patchMatch = str.match(/"patch"\s*:\s*(\{[\s\S]*?\})/);
    if (patchMatch && patchMatch[1]) {
      try {
        result.patch = JSON.parse(repairJsonText(patchMatch[1]));
        found++;
      } catch (_) {}
    }
    return found > 0 ? result : null;
  }

  function parseLooseJsonObject(rawText) {
    if (!rawText) return null;
    var cleaned = String(rawText)
      .replace(/^[\s\uFEFF]+|[\s\uFEFF]+$/g, "")
      .replace(/```(?:json)?\s*/gi, "")
      .replace(/```/g, "")
      .trim();
    if (!cleaned) return null;
    try {
      var d = JSON.parse(cleaned);
      if (d && typeof d === "object" && !Array.isArray(d)) return d;
    } catch (_) {}
    var firstBrace = cleaned.indexOf("{");
    var lastBrace = cleaned.lastIndexOf("}");
    var slice = firstBrace >= 0 ? (lastBrace > firstBrace ? cleaned.slice(firstBrace, lastBrace + 1) : cleaned.slice(firstBrace)) : cleaned;
    try {
      var p = JSON.parse(slice);
      if (p && typeof p === "object" && !Array.isArray(p)) return p;
    } catch (_) {}
    try {
      var r = JSON.parse(repairJsonText(slice));
      if (r && typeof r === "object" && !Array.isArray(r)) return r;
    } catch (_) {}
    return rescueJsonFields(slice);
  }

  async function callLlmDualTrack(systemPrompt, userText, imageDataUrl, maxTokens) {
    if (typeof global.sendToLLM !== "function") {
      throw new Error("主程序未配置 AI 接口，请先在设置中配置模型");
    }
    var callOnce = function (messages) {
      return new Promise(function (resolve, reject) {
        global.sendToLLM(
          messages,
          { disableMCP: true, temperature: 0.85, top_p: 0.92, max_tokens: maxTokens || 1800 },
          function (res) { resolve(String(res || "")); },
          function (err) { reject(new Error(String(err || "LLM_ERR"))); }
        );
      });
    };

    if (imageDataUrl && !visionUnsupportedSession) {
      try {
        return await callOnce([
          { role: "system", content: systemPrompt },
          {
            role: "user",
            content: [
              { type: "text", text: userText },
              { type: "image_url", image_url: { url: imageDataUrl } }
            ]
          }
        ]);
      } catch (_) {
        visionUnsupportedSession = true;
      }
    }
    return await callOnce([
      { role: "system", content: systemPrompt },
      { role: "user", content: userText }
    ]);
  }

  function formatStateSnapshotText(snap) {
    if (!snap || typeof snap !== "object") return "初始灵体状态";
    var lines = [];
    if (snap.bodyTopColor || snap.bodyMidColor || snap.bodyBotColor) {
      lines.push("体色渐变：顶 " + (snap.bodyTopColor || "-") + " / 中 " + (snap.bodyMidColor || "-") + " / 尾 " + (snap.bodyBotColor || "-"));
    }
    lines.push("体型：胖瘦 " + (snap.bodyFat != null ? snap.bodyFat : 1) + " / 身高 " + (snap.bodyTall != null ? snap.bodyTall : 1) + " / 尾长 " + (snap.tailLen != null ? snap.tailLen : 1));
    lines.push("眉眼：" + (snap.eyeStyle || "serene") + "，嘴型：" + (snap.mouthStyle || "dash") + "，腮红：" + (snap.blush ? "有" : "无"));
    lines.push("发型：" + (snap.hairStyle || "bald") + "（发色 " + (snap.hairColor || "-") + "，发长 " + (snap.hairLength != null ? snap.hairLength : 1) + "）" + (snap.tubeCount ? "，另含手工 3D 圆管发束 " + snap.tubeCount + " 缕" : ""));
    lines.push("头饰：冠冕 " + (snap.crownStyle || "none") + " / 额饰 " + (snap.tiaraStyle || "none"));
    lines.push("法器：" + (snap.weaponStyle || "none") + "（姿态 " + (snap.weaponPose || "hand") + "）");
    return lines.join("；");
  }

  // ==================== 3. 三模式 AI 共创业务处理器 ====================

  async function handleAiEvaluate(payload) {
    var p = payload || {};
    var ctx = await collectCharacterFullContext(p.charId);
    var sys = buildSystemPrompt(ctx);
    var snapText = formatStateSnapshotText(p.stateSnapshot);
    var userNote = String(p.userNote || "").trim();
    var userPrompt =
      "【当前模式：模式 A · 我做 TA 评】\n" +
      "用户「" + ctx.userPersona.name + "」刚刚捏好了一只 3D 魂魂，当前参数：\n" + snapText + "\n" +
      (userNote ? "用户对你说的话：" + userNote + "\n" : "") +
      "请你结合画面（如有）与当前参数，以你的口吻给出真实贴人设的点评、专属命名、寄语，并绘制一个 340x66 的极简手绘单色落款 SVG（线条 2~5 笔，stroke=\"#5c4332\"，透明背景）。\n" +
      "严格输出纯 JSON：\n" +
      '{"moodTag":"2~4字心情","speech":"35~95字贴人设点评","title":"2~8字作品名","note":"12~36字纪念寄语","sketchSvg":"<svg viewBox=\'0 0 340 66\' xmlns=\'http://www.w3.org/2000/svg\'>...</svg>"}';

    var raw = await callLlmDualTrack(sys, userPrompt, p.visionDataUrl || "");
    var obj = parseLooseJsonObject(raw) || {};
    return {
      ok: true,
      charName: ctx.charObj.name,
      moodTag: String(obj.moodTag || "细赏").slice(0, 8),
      speech: String(obj.speech || "这只小灵体倒有几分神韵，配色与眉眼都颇见心思。").slice(0, 220),
      title: String(obj.title || "星砂小魂").slice(0, 16),
      note: String(obj.note || "掌心一团灵光，留作今日手作记念。").slice(0, 80),
      sketchSvg: sanitizeSketchSvg(obj.sketchSvg || obj.signatureSvg || "", 340, 66)
    };
  }

  async function handleAiRelay(payload) {
    var p = payload || {};
    var ctx = await collectCharacterFullContext(p.charId);
    var sys = buildSystemPrompt(ctx);
    var snapText = formatStateSnapshotText(p.stateSnapshot);
    var userAction = String(p.userAction || "微调了 3D 魂魂的造型").trim();
    var round = Math.max(1, Number(p.round || 1));

    var userPrompt =
      "【当前模式：模式 B · 你一步我一步接力共创（第 " + round + " 轮）】\n" +
      "当前 3D 魂魂状态：" + snapText + "\n" +
      "用户刚才的操作/留言：" + userAction + "\n\n" +
      SOUL3D_ENUM_HINT_TEXT + "\n\n" +
      "现在轮到你动手接力：请从上述合法参数中挑选 1~3 个需要调整或补充的字段写入 patch，让这只魂魂更有灵魂且与用户前一步自然呼应。\n" +
      "严格输出纯 JSON：\n" +
      '{"moodTag":"2~4字心绪","speech":"30~80字你边捏边说的话","patch":{"eyeStyle":"...","hairColor":"#..."}}';

    var raw = await callLlmDualTrack(sys, userPrompt, p.visionDataUrl || "");
    var obj = parseLooseJsonObject(raw) || {};
    var safePatch = sanitizeSoulPatch(obj.patch || obj);
    if (Object.keys(safePatch).length === 0) {
      safePatch = { eyeStyle: "teardrop", blush: true, crownStyle: "halo" };
    }
    return {
      ok: true,
      charName: ctx.charObj.name,
      round: round,
      moodTag: String(obj.moodTag || "接力").slice(0, 8),
      speech: String(obj.speech || "我替它顺手添了一笔，你看看这样可合眼缘？").slice(0, 220),
      patch: safePatch
    };
  }

  async function handleAiCharStep(payload) {
    var p = payload || {};
    var ctx = await collectCharacterFullContext(p.charId);
    var sys = buildSystemPrompt(ctx);
    var stepIdx = Math.max(1, Math.min(CHAR_CRAFT_STAGES.length, Number(p.step || 1)));
    var stage = CHAR_CRAFT_STAGES[stepIdx - 1];
    var isFinal = stepIdx === CHAR_CRAFT_STAGES.length;
    var snapText = formatStateSnapshotText(p.stateSnapshot);
    var themeHint = String(p.themeHint || "").trim();

    var userPrompt =
      "【当前模式：模式 C · TA 做我赏（手动分步共创，第 " + stepIdx + "/" + CHAR_CRAFT_STAGES.length + " 步）】\n" +
      "本步任务：" + stage.label + " —— " + stage.desc + "\n" +
      "当前魂魂状态：" + snapText + "\n" +
      (themeHint ? "用户心愿主题：" + themeHint + "\n" : "") + "\n" +
      SOUL3D_ENUM_HINT_TEXT + "\n\n" +
      "请只针对本步对应字段输出 patch（本步重点键：" + stage.keys.join(", ") + "）。" +
      (isFinal ? "因为这是最后一步，请同时给出作品名 title、寄语 note 与 340x66 极简手绘单色落款 sketchSvg（stroke=\"#5c4332\"）。" : "") + "\n" +
      "严格输出纯 JSON：\n" +
      (isFinal
        ? '{"moodTag":"2~4字","speech":"35~90字收尾台词","patch":{"weaponStyle":"...","weaponPose":"..."},"title":"2~8字作品名","note":"12~36字寄语","sketchSvg":"<svg viewBox=\'0 0 340 66\' xmlns=\'http://www.w3.org/2000/svg\'>...</svg>"}'
        : '{"moodTag":"2~4字","speech":"30~75字边捏边说的话","patch":{...}}');

    var raw = await callLlmDualTrack(sys, userPrompt, p.visionDataUrl || "");
    var obj = parseLooseJsonObject(raw) || {};
    var rawPatch = sanitizeSoulPatch(obj.patch || obj);
    var filteredPatch = {};
    for (var i = 0; i < stage.keys.length; i++) {
      var k = stage.keys[i];
      if (rawPatch[k] !== undefined) filteredPatch[k] = rawPatch[k];
    }
    if (Object.keys(filteredPatch).length === 0) {
      if (stepIdx === 1) filteredPatch = { bodyTopColor: "#eef6ff", bodyMidColor: "#b8d4ff", bodyBotColor: "#7a98e6", bodyFat: 1.04, bodyTall: 1.02, tailLen: 1.05 };
      else if (stepIdx === 2) filteredPatch = { eyeStyle: "teardrop", mouthStyle: "smile", blush: true };
      else if (stepIdx === 3) filteredPatch = { hairStyle: "elven", hairLength: 1.08, hairColor: "#f2f6ff" };
      else if (stepIdx === 4) filteredPatch = { crownStyle: "halo", tiaraStyle: "rune" };
      else filteredPatch = { weaponStyle: "wand", weaponPose: "float" };
    }

    return {
      ok: true,
      charName: ctx.charObj.name,
      step: stepIdx,
      totalSteps: CHAR_CRAFT_STAGES.length,
      stageLabel: stage.label,
      isFinal: isFinal,
      moodTag: String(obj.moodTag || "专注").slice(0, 8),
      speech: String(obj.speech || "这一步先替它定好雏形，你细看看。").slice(0, 220),
      patch: filteredPatch,
      title: isFinal ? String(obj.title || "灵光小魂").slice(0, 16) : "",
      note: isFinal ? String(obj.note || "一捏一塑，皆是此刻心意。").slice(0, 80) : "",
      sketchSvg: isFinal ? sanitizeSketchSvg(obj.sketchSvg || obj.signatureSvg || "", 340, 66) : ""
    };
  }

  function getDefaultStagePatch(stepIdx) {
    if (stepIdx === 1) return { bodyTopColor: "#eef6ff", bodyMidColor: "#b8d4ff", bodyBotColor: "#7a98e6", bodyFat: 1.04, bodyTall: 1.02, tailLen: 1.06 };
    if (stepIdx === 2) return { eyeStyle: "teardrop", mouthStyle: "smile", blush: true };
    if (stepIdx === 3) return { hairStyle: "elven", hairLength: 1.08, hairColor: "#f2f6ff" };
    if (stepIdx === 4) return { crownStyle: "halo", tiaraStyle: "rune" };
    return { weaponStyle: "wand", weaponPose: "float" };
  }

  function normalizeCharCraftPlan(obj, charName) {
    var src = obj && typeof obj === "object" ? obj : {};
    var rawSteps = Array.isArray(src.steps) ? src.steps : [];
    var outSteps = [];
    for (var i = 0; i < CHAR_CRAFT_STAGES.length; i++) {
      var stage = CHAR_CRAFT_STAGES[i];
      var stepNum = stage.step;
      var item = rawSteps.find(function (s) { return s && Number(s.step) === stepNum; }) || rawSteps[i] || {};
      var rawPatch = sanitizeSoulPatch(item.patch || item);
      var filtered = {};
      for (var kIdx = 0; kIdx < stage.keys.length; kIdx++) {
        var key = stage.keys[kIdx];
        if (rawPatch[key] !== undefined) filtered[key] = rawPatch[key];
      }
      if (Object.keys(filtered).length === 0) {
        filtered = getDefaultStagePatch(stepNum);
      }
      outSteps.push({
        step: stepNum,
        totalSteps: CHAR_CRAFT_STAGES.length,
        stageLabel: stage.label,
        isFinal: stepNum === CHAR_CRAFT_STAGES.length,
        moodTag: String(item.moodTag || (stepNum === 5 ? "落成" : "专注")).slice(0, 8),
        speech: String(item.speech || ("这一步先替它定好" + stage.label.replace(/^第.步\s*·\s*/, "") + "，你瞧瞧。")).slice(0, 180),
        patch: filtered
      });
    }
    return {
      ok: true,
      charName: String(charName || "名士"),
      totalSteps: CHAR_CRAFT_STAGES.length,
      steps: outSteps,
      title: String(src.title || "灵光小魂").slice(0, 16),
      note: String(src.note || "一捏一塑，皆是此刻心意。").slice(0, 80),
      sketchSvg: sanitizeSketchSvg(src.sketchSvg || src.signatureSvg || "", 340, 66)
    };
  }

  async function handleAiCharPlanAll(payload) {
    var p = payload || {};
    var ctx = await collectCharacterFullContext(p.charId);
    var sys = buildSystemPrompt(ctx);
    var snapText = formatStateSnapshotText(p.stateSnapshot);
    var themeHint = String(p.themeHint || "").trim();

    var stageGuide = CHAR_CRAFT_STAGES.map(function (st) {
      return st.step + ". " + st.label + "（patch 键：" + st.keys.join(", ") + "）";
    }).join("\n");

    var userPrompt =
      "【当前模式：模式 C · TA 做我赏（单次 API 一次性生成全部 5 步蓝图）】\n" +
      "当前初始状态：" + snapText + "\n" +
      (themeHint ? "用户心愿主题：" + themeHint + "\n" : "") + "\n" +
      "请你一口气构思并完整输出全部 5 个捏制步骤，每步都要有贴合你人设的简短边捏边说台词（25~55字）与该步对应的合法 patch：\n" +
      stageGuide + "\n\n" +
      SOUL3D_ENUM_HINT_TEXT + "\n\n" +
      "同时在顶层给出最终作品名 title（2~8字）、纪念寄语 note（12~36字），以及 340x66 极简手绘单色落款 sketchSvg（2~5 笔，stroke=\"#5c4332\"，透明背景）。\n" +
      "严格只输出以下结构的纯 JSON 对象：\n" +
      '{"steps":[{"step":1,"moodTag":"构思","speech":"...","patch":{"bodyTopColor":"#...","bodyMidColor":"#...","bodyBotColor":"#...","bodyFat":1.02,"bodyTall":1.0,"tailLen":1.05}},{"step":2,"moodTag":"细描","speech":"...","patch":{"eyeStyle":"...","mouthStyle":"...","blush":true}},{"step":3,"moodTag":"梳妆","speech":"...","patch":{"hairStyle":"...","hairLength":1.05,"hairColor":"#..."}},{"step":4,"moodTag":"点睛","speech":"...","patch":{"crownStyle":"...","tiaraStyle":"..."}},{"step":5,"moodTag":"落成","speech":"...","patch":{"weaponStyle":"...","weaponPose":"..."}}],"title":"...","note":"...","sketchSvg":"<svg viewBox=\'0 0 340 66\' xmlns=\'http://www.w3.org/2000/svg\'>...</svg>"}';

    var raw = await callLlmDualTrack(sys, userPrompt, p.visionDataUrl || "", 2400);
    var obj = parseLooseJsonObject(raw) || {};
    return normalizeCharCraftPlan(obj, ctx.charObj.name);
  }

  async function handleAiHairVision(payload) {
    var p = payload || {};
    var promptText = String(p.prompt || "").trim();
    var imageDataUrl = String(p.imageDataUrl || "").trim();
    if (!promptText) return { ok: false, error: "缺少识图提示词" };
    if (!imageDataUrl) return { ok: false, error: "请先上传发型参考图" };
    var raw = await callLlmDualTrack(
      "你是 3D Q版角色发型建模师。严格按照用户要求输出纯 JSON，不要附加任何 Markdown 或说明。",
      promptText,
      imageDataUrl
    );
    var parsed = parseLooseJsonObject(raw);
    if (!parsed) return { ok: false, error: "未能从模型返回中解析出合法的 3D 圆管发型 JSON" };
    return { ok: true, data: parsed, raw: raw };
  }

  // ==================== 4. 独立历史库 IDB + 背包 + 传讯画框转发 ====================

  var SOUL3D_DB_NAME = "milvus_han_workshop_soul3d_idb";
  var SOUL3D_STORE = "works";

  function openSoul3DHistoryDB() {
    return new Promise(function (resolve, reject) {
      if (!global.indexedDB) { reject(new Error("当前环境不支持 IndexedDB")); return; }
      var req = global.indexedDB.open(SOUL3D_DB_NAME, 1);
      req.onupgradeneeded = function (ev) {
        var db = ev.target.result;
        if (!db.objectStoreNames.contains(SOUL3D_STORE)) {
          db.createObjectStore(SOUL3D_STORE, { keyPath: "id" });
        }
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function (ev) { reject(ev.target.error || new Error("打开历史库失败")); };
    });
  }

  function compressDataUrl(dataUrl, maxSide, quality) {
    return new Promise(function (resolve) {
      if (!dataUrl || typeof Image === "undefined" || typeof document === "undefined") { resolve(dataUrl || ""); return; }
      var img = new Image();
      img.onerror = function () { resolve(dataUrl); };
      img.onload = function () {
        try {
          var limit = maxSide || 680;
          var w = img.naturalWidth || img.width || 600;
          var h = img.naturalHeight || img.height || 600;
          if (w > limit || h > limit) {
            var r = Math.min(limit / w, limit / h);
            w = Math.max(1, Math.round(w * r));
            h = Math.max(1, Math.round(h * r));
          }
          var c = document.createElement("canvas");
          c.width = w;
          c.height = h;
          c.getContext("2d").drawImage(img, 0, 0, w, h);
          resolve(c.toDataURL("image/jpeg", quality || 0.84) || dataUrl);
        } catch (_) { resolve(dataUrl); }
      };
      img.src = dataUrl;
    });
  }

  async function saveSoul3DHistoryRecord(payload) {
    var p = payload || {};
    try {
      var db = await openSoul3DHistoryDB();
      var thumb = await compressDataUrl(p.posterDataUrl || "", 600, 0.82);
      var rec = {
        id: String(p.id || ("soul3d_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6))),
        title: String(p.title || "星砂小魂").trim().slice(0, 24),
        mode: String(p.mode || "free"),
        charId: p.charId !== undefined ? p.charId : "",
        charName: String(p.charName || ""),
        speech: String(p.speech || "").slice(0, 240),
        note: String(p.note || "").slice(0, 120),
        sketchSvg: sanitizeSketchSvg(p.sketchSvg || "", 340, 66),
        stateSnapshot: p.stateSnapshot || null,
        posterDataUrl: thumb,
        createdAt: Date.now()
      };
      await new Promise(function (resolve, reject) {
        var tx = db.transaction(SOUL3D_STORE, "readwrite");
        tx.objectStore(SOUL3D_STORE).put(rec);
        tx.oncomplete = function () { resolve(); };
        tx.onerror = function (ev) { reject(ev.target.error); };
      });
      return { ok: true, record: rec, message: "已收入 3D 魂魂作品历史库" };
    } catch (e) {
      return { ok: false, message: "存入历史库失败：" + String(e && e.message || e) };
    }
  }

  async function listSoul3DHistoryRecords() {
    try {
      var db = await openSoul3DHistoryDB();
      var all = await new Promise(function (resolve) {
        var tx = db.transaction(SOUL3D_STORE, "readonly");
        var req = tx.objectStore(SOUL3D_STORE).getAll();
        req.onsuccess = function () { resolve(Array.isArray(req.result) ? req.result : []); };
        req.onerror = function () { resolve([]); };
      });
      all.sort(function (a, b) { return (b.createdAt || 0) - (a.createdAt || 0); });
      return all.slice(0, 36);
    } catch (_) {
      return [];
    }
  }

  async function deleteSoul3DHistoryRecord(id) {
    try {
      var db = await openSoul3DHistoryDB();
      await new Promise(function (resolve, reject) {
        var tx = db.transaction(SOUL3D_STORE, "readwrite");
        tx.objectStore(SOUL3D_STORE).delete(String(id));
        tx.oncomplete = function () { resolve(); };
        tx.onerror = function (ev) { reject(ev.target.error); };
      });
      return { ok: true };
    } catch (e) {
      return { ok: false, error: String(e && e.message || e) };
    }
  }

  async function saveSoul3DToBackpack(payload) {
    var p = payload || {};
    var bp = global.backpackStore;
    if (!bp || (typeof bp.addItems !== "function" && typeof bp.add !== "function" && typeof bp.save !== "function" && typeof bp.put !== "function")) {
      return { ok: false, message: "未检测到「我的背包」存储模块" };
    }
    var thumb = await compressDataUrl(p.posterDataUrl || "", 540, 0.84);
    var title = String(p.title || "星砂小魂").trim().slice(0, 24);
    var item = {
      id: "soul3d_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6),
      name: "《" + title + "》3D 魂魂",
      price: 0,
      merchant: "东汉工坊 · 3D 魂魂捏捏",
      type: "3D 灵体手作",
      category: "decor",
      description: String(p.note || "东汉工坊亲手捏制的 3D 立体小灵体纪念作").trim().slice(0, 140),
      desc: String(p.note || "东汉工坊亲手捏制的 3D 立体小灵体纪念作").trim().slice(0, 140),
      image: thumb,
      from: String(p.charName || "3D 魂魂捏捏"),
      acquiredAt: Date.now(),
      createdAt: Date.now()
    };
    try {
      if (typeof bp.addItems === "function") await bp.addItems([item]);
      else if (typeof bp.add === "function") await bp.add(item);
      else if (typeof bp.save === "function") await bp.save(item);
      else await bp.put(item);
      return { ok: true, message: "已收入「设置 → 隐私 → 我的背包」：" + item.name };
    } catch (e) {
      return { ok: false, message: "存入背包失败：" + String(e && e.message || e) };
    }
  }

  async function sendSoul3DToChat(payload) {
    var p = payload || {};
    if (!global.chatHistoryStore || typeof global.chatHistoryStore.saveMessage !== "function") {
      return { ok: false, message: "未检测到传讯消息存储模块" };
    }
    try {
      var roster = await getLightCharacterRoster();
      var target = roster.find(function (c) { return String(c.id) === String(p.charId); });
      var targetId = target ? target.id : p.charId;
      var targetName = (target && target.name) || String(p.charName || "好友");
      if (targetId === undefined || targetId === null || targetId === "") {
        return { ok: false, message: "请先选择要赠予的传讯好友" };
      }
      var thumb = await compressDataUrl(p.posterDataUrl || "", 640, 0.85);
      var now = new Date();
      var timeStr = String(now.getHours()).padStart(2, "0") + ":" + String(now.getMinutes()).padStart(2, "0");
      var note = String(p.forwardNote || p.note || "").trim().slice(0, 120);
      var title = String(p.title || "星砂小魂").trim().slice(0, 24);
      var msg = {
        id: Date.now() + Math.floor(Math.random() * 1000),
        text: "《" + title + "》" + (note ? " · " + note : "") + "（东汉工坊 3D 魂魂手作纪念图）",
        content: thumb,
        type: "image",
        isEmoji: false,
        isMe: true,
        time: timeStr,
        timestamp: Date.now()
      };
      // 保留 targetId 原始类型，绝不强转字符串
      await global.chatHistoryStore.saveMessage(targetId, msg);
      try {
        global.dispatchEvent(new CustomEvent("milvus-chat-updated", { detail: { chatId: targetId } }));
        global.dispatchEvent(new CustomEvent("t8-chat-updated", { detail: { chatId: targetId } }));
        global.dispatchEvent(new CustomEvent("reloadChats"));
      } catch (_) {}
      return { ok: true, message: "已成功寄送至「" + targetName + "」的传讯聊天" };
    } catch (e) {
      return { ok: false, message: "转发传讯失败：" + String(e && e.message || e) };
    }
  }

  async function bindSoul3DToBroadcast(payload) {
    var p = payload || {};
    var store = global.HomeDollPetStore;
    if (!store || typeof store.savePet !== "function") {
      return { ok: false, message: "未检测到桌宠存储模块 HomeDollPetStore，无法入驻广陵播报" };
    }
    var rawCharId = String(p.charId || "").trim();
    if (!rawCharId) {
      return { ok: false, message: "请先选择一位要绑定的传讯角色" };
    }
    try {
      var roster = await getLightCharacterRoster();
      var target = roster.find(function (c) { return String(c.id) === rawCharId; });
      var charName = (target && target.name) || String(p.charName || "广陵主播").trim();
      var title = String(p.title || "星砂小魂").trim().slice(0, 20);
      var petId = "soul3d_anchor_" + rawCharId.replace(/[^a-zA-Z0-9_-]/g, "_") + "_" + Date.now();
      var petRecord = {
        id: petId,
        name: charName + " · " + title,
        type: "soul3d",
        thumbnail: String(p.transparentPngDataUrl || ""),
        meta: {
          soulState: p.stateSnapshot || {},
          waveThumbnail: String(p.wavePngDataUrl || ""),
          boundCharId: rawCharId,
          boundCharName: charName,
          title: title,
          note: String(p.note || "").slice(0, 120),
          createdAt: Date.now()
        }
      };
      var saved = await store.savePet(petRecord);
      var finalPetId = (saved && saved.id) ? String(saved.id) : petId;

      var boundBroadcast = false;
      if (global.GuanglingNewsEngine && typeof global.GuanglingNewsEngine.saveSettings === "function") {
        await global.GuanglingNewsEngine.saveSettings({
          anchorCharId: rawCharId,
          anchorName: charName,
          anchorMode: "pet",
          anchorPetId: finalPetId,
          anchorPetType: "soul3d",
          anchorScale: 1.08,
          anchorOffsetX: 0,
          anchorOffsetY: 0.02
        });
        boundBroadcast = true;
      }

      return {
        ok: true,
        petId: finalPetId,
        boundBroadcast: boundBroadcast,
        message: boundBroadcast
          ? "已将《" + title + "》绑定至「" + charName + "」并设为广陵播报 3D 主播！打开广陵联播即可开播。"
          : "已将《" + title + "》保存为「" + charName + "」的专属 3D 魂魂，可在广陵播报主播库中选用。"
      };
    } catch (e) {
      return { ok: false, message: "入驻广陵播报失败：" + String(e && e.message || e) };
    }
  }

  // ==================== 5. 3D 魂魂全屏托管容器 & 2D/3D 双轨进门浮层 ====================

  function setDesktopPetPaused(flag) {
    try {
      if (global.HomeDollPetEngine && typeof global.HomeDollPetEngine.setExternalPause === "function") {
        global.HomeDollPetEngine.setExternalPause(Boolean(flag));
      }
    } catch (_) {}
  }

  function Soul3DWorkshopHostModal(props) {
    var React = global.React;
    if (!React) return null;
    var h = React.createElement;
    var useEffect = React.useEffect;
    var useRef = React.useRef;

    var onClose = props && (props.onClose || props.onBack);
    var onExitHall = props && props.onExitHall;
    var iframeRef = useRef(null);

    useEffect(function () {
      setDesktopPetPaused(true);
      return function () { setDesktopPetPaused(false); };
    }, []);

    useEffect(function () {
      var pushBootstrap = async function () {
        var win = iframeRef.current && iframeRef.current.contentWindow;
        if (!win) return;
        var roster = await getLightCharacterRoster();
        var userP = getActiveUserPersona();
        var history = await listSoul3DHistoryRecords();
        win.postMessage({
          type: "WORKSHOP_SOUL3D_BOOTSTRAP",
          payload: {
            embedded: true,
            apiReady: hasApiConfigured(),
            userName: userP.name,
            roster: roster,
            stages: CHAR_CRAFT_STAGES,
            history: history
          }
        }, "*");
      };

      var onMessage = async function (ev) {
        var data = ev && ev.data;
        if (!data || typeof data !== "object" || !data.type) return;
        if (String(data.type).indexOf("WORKSHOP_SOUL3D_") !== 0) return;
        var win = iframeRef.current && iframeRef.current.contentWindow;
        if (win && ev.source && ev.source !== win) return;

        if (data.type === "WORKSHOP_SOUL3D_CLOSE") {
          if (typeof onClose === "function") onClose();
          return;
        }
        if (data.type === "WORKSHOP_SOUL3D_EXIT_HALL") {
          if (typeof onExitHall === "function") onExitHall();
          else if (typeof onClose === "function") onClose();
          return;
        }
        if (data.type === "WORKSHOP_SOUL3D_READY" || data.type === "WORKSHOP_SOUL3D_REQUEST_SYNC") {
          await pushBootstrap();
          return;
        }
        if (!win) return;

        var reqId = data.requestId;
        var p = data.payload || {};
        var reply = function (res) {
          try {
            win.postMessage({ type: "WORKSHOP_SOUL3D_RESPONSE", requestId: reqId, result: res }, "*");
          } catch (_) {}
        };

        try {
          if (data.type === "WORKSHOP_SOUL3D_AI_EVALUATE") {
            reply(await handleAiEvaluate(p));
          } else if (data.type === "WORKSHOP_SOUL3D_AI_RELAY") {
            reply(await handleAiRelay(p));
          } else if (data.type === "WORKSHOP_SOUL3D_AI_CHAR_PLAN") {
            reply(await handleAiCharPlanAll(p));
          } else if (data.type === "WORKSHOP_SOUL3D_AI_CHAR_STEP") {
            reply(await handleAiCharStep(p));
          } else if (data.type === "WORKSHOP_SOUL3D_AI_HAIR_VISION") {
            reply(await handleAiHairVision(p));
          } else if (data.type === "WORKSHOP_SOUL3D_HISTORY_SAVE") {
            var sv = await saveSoul3DHistoryRecord(p);
            sv.history = await listSoul3DHistoryRecords();
            reply(sv);
          } else if (data.type === "WORKSHOP_SOUL3D_HISTORY_LIST") {
            reply({ ok: true, history: await listSoul3DHistoryRecords() });
          } else if (data.type === "WORKSHOP_SOUL3D_HISTORY_DELETE") {
            var dl = await deleteSoul3DHistoryRecord(p.id);
            dl.history = await listSoul3DHistoryRecords();
            reply(dl);
          } else if (data.type === "WORKSHOP_SOUL3D_SAVE_BACKPACK") {
            reply(await saveSoul3DToBackpack(p));
          } else if (data.type === "WORKSHOP_SOUL3D_SEND_CHAT") {
            reply(await sendSoul3DToChat(p));
          } else if (data.type === "WORKSHOP_SOUL3D_BIND_BROADCAST") {
            reply(await bindSoul3DToBroadcast(p));
          }
        } catch (err) {
          reply({ ok: false, error: String(err && err.message || err || "操作失败") });
        }
      };

      global.addEventListener("message", onMessage);
      return function () { global.removeEventListener("message", onMessage); };
    }, [onClose, onExitHall]);

    return h(
      "div",
      {
        style: {
          position: "fixed",
          inset: 0,
          zIndex: 1025,
          background: "#161124",
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
          touchAction: "none"
        }
      },
      h("iframe", {
        ref: iframeRef,
        src: PAGE_SRC,
        title: "东汉工坊 · 3D 魂魂捏捏",
        style: {
          flex: 1,
          width: "100%",
          height: "100%",
          border: "none",
          display: "block",
          background: "#161124"
        }
      })
    );
  }

  function renderSvgEmblem2D(h) {
    return h(
      "svg",
      { viewBox: "0 0 64 64", width: 52, height: 52, fill: "none", stroke: "#8f5b3c", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round" },
      h("circle", { cx: 32, cy: 26, r: 14, fill: "#fdf6ec" }),
      h("path", { d: "M21 15 C18 7 25 6 26 14" }),
      h("path", { d: "M43 15 C46 7 39 6 38 14" }),
      h("circle", { cx: 27, cy: 25, r: 1.8, fill: "#8f5b3c" }),
      h("circle", { cx: 37, cy: 25, r: 1.8, fill: "#8f5b3c" }),
      h("path", { d: "M29 30 Q32 33 35 30" }),
      h("path", { d: "M22 40 Q32 37 42 40 L45 54 Q32 58 19 54 Z", fill: "#f7e5d2" }),
      h("path", { d: "M26 46 L38 46", strokeDasharray: "3 3" })
    );
  }

  function renderSvgEmblem3D(h) {
    return h(
      "svg",
      { viewBox: "0 0 64 64", width: 52, height: 52, fill: "none", stroke: "#6c5ce7", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round" },
      h("path", { d: "M32 10 C19 10 15 22 17 36 C19 46 25 53 32 55 C39 53 45 46 47 36 C49 22 45 10 32 10 Z", fill: "#eef2ff" }),
      h("ellipse", { cx: 32, cy: 8, rx: 11, ry: 3.2, stroke: "#d49b38" }),
      h("path", { d: "M24 27 Q27 24 30 27" }),
      h("path", { d: "M34 27 Q37 24 40 27" }),
      h("path", { d: "M29 33 Q32 35.5 35 33" }),
      h("path", { d: "M12 20 L15 23 M15 20 L12 23", stroke: "#d49b38" }),
      h("circle", { cx: 52, cy: 19, r: 2, fill: "#d49b38", stroke: "none" })
    );
  }

  function CottonCraftDualEntryModal(props) {
    var React = global.React;
    if (!React) return null;
    var h = React.createElement;
    var useState = React.useState;
    var onClose = props && (props.onClose || props.onBack);

    var statePair = useState("select");
    var mode = statePair[0];
    var setMode = statePair[1];

    if (mode === "2d") {
      var DollModal = global.HanWorkshopDollBridge && global.HanWorkshopDollBridge.HostModal;
      if (typeof DollModal === "function") {
        return h(DollModal, { onClose: function () { setMode("select"); } });
      }
    }

    if (mode === "3d") {
      return h(Soul3DWorkshopHostModal, {
        onClose: function () { setMode("select"); },
        onExitHall: onClose
      });
    }

    return h(
      "div",
      {
        style: {
          position: "fixed",
          inset: 0,
          zIndex: 1018,
          background: "linear-gradient(160deg, #f8f2e8 0%, #efe4d4 52%, #e6d7c4 100%)",
          display: "flex",
          flexDirection: "column",
          overflowY: "auto",
          fontFamily: "'Noto Serif SC', 'Songti SC', Georgia, serif",
          color: "#3c2b21"
        }
      },
      h(
        "div",
        {
          style: {
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "16px 18px 10px",
            borderBottom: "1px solid rgba(143, 91, 60, 0.16)",
            background: "rgba(255, 251, 245, 0.72)",
            backdropFilter: "blur(8px)",
            position: "sticky",
            top: 0,
            zIndex: 2
          }
        },
        h(
          "button",
          {
            type: "button",
            onClick: function () { if (typeof onClose === "function") onClose(); },
            style: {
              border: "1px solid rgba(143, 91, 60, 0.28)",
              background: "#fffaf2",
              color: "#5b3b29",
              borderRadius: "999px",
              padding: "6px 14px",
              fontSize: "13px",
              cursor: "pointer",
              fontFamily: "inherit"
            }
          },
          "返回工坊"
        ),
        h(
          "div",
          { style: { textAlign: "center" } },
          h("div", { style: { fontSize: "17px", fontWeight: 700, letterSpacing: "2px", color: "#3d261a" } }, "棉花手作"),
          h("div", { style: { fontSize: "11px", color: "#8a6d59", marginTop: "2px" } }, "择一案台 · 2D 缝娃或 3D 捏魂")
        ),
        h("div", { style: { width: "74px" } })
      ),
      h(
        "div",
        {
          style: {
            flex: 1,
            display: "flex",
            flexDirection: "column",
            justifyContent: "center",
            padding: "22px 18px 34px",
            maxWidth: "560px",
            width: "100%",
            margin: "0 auto",
            gap: "16px",
            boxSizing: "border-box"
          }
        },
        h(
          "div",
          {
            onClick: function () { setMode("2d"); },
            role: "button",
            tabIndex: 0,
            style: {
              background: "linear-gradient(135deg, #fffdf9 0%, #fbf1e4 100%)",
              border: "1.5px solid rgba(173, 121, 84, 0.34)",
              borderRadius: "18px",
              padding: "20px 18px",
              boxShadow: "0 8px 24px rgba(102, 66, 40, 0.10)",
              display: "flex",
              alignItems: "center",
              gap: "16px",
              cursor: "pointer"
            }
          },
          h(
            "div",
            {
              style: {
                width: "68px",
                height: "68px",
                borderRadius: "16px",
                background: "#f8ebd9",
                border: "1px solid rgba(173, 121, 84, 0.28)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0
              }
            },
            renderSvgEmblem2D(h)
          ),
          h(
            "div",
            { style: { flex: 1, minWidth: 0 } },
            h(
              "div",
              { style: { display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" } },
              h("span", { style: { fontSize: "17px", fontWeight: 700, color: "#4a2c1c" } }, "2D 棉花手作"),
              h("span", { style: { fontSize: "11px", padding: "2px 8px", borderRadius: "999px", background: "#f2dec6", color: "#7c4b2c" } }, "平面手缝")
            ),
            h(
              "div",
              { style: { fontSize: "12.5px", color: "#765a47", lineHeight: 1.55, marginTop: "6px" } },
              "挑肤色、绣眉眼、配衣饰，生成专属棉花娃娃出生证，可设为桌面小宠或赠予传讯好友。"
            )
          )
        ),
        h(
          "div",
          {
            onClick: function () { setMode("3d"); },
            role: "button",
            tabIndex: 0,
            style: {
              background: "linear-gradient(135deg, #241b3c 0%, #34265a 58%, #412f6f 100%)",
              border: "1.5px solid rgba(182, 162, 245, 0.42)",
              borderRadius: "18px",
              padding: "20px 18px",
              boxShadow: "0 10px 28px rgba(45, 31, 88, 0.24)",
              display: "flex",
              alignItems: "center",
              gap: "16px",
              cursor: "pointer",
              color: "#f4f1ff"
            }
          },
          h(
            "div",
            {
              style: {
                width: "68px",
                height: "68px",
                borderRadius: "16px",
                background: "rgba(255, 255, 255, 0.12)",
                border: "1px solid rgba(212, 198, 255, 0.34)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0
              }
            },
            renderSvgEmblem3D(h)
          ),
          h(
            "div",
            { style: { flex: 1, minWidth: 0 } },
            h(
              "div",
              { style: { display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" } },
              h("span", { style: { fontSize: "17px", fontWeight: 700, color: "#ffffff" } }, "3D 魂魂捏捏"),
              h("span", { style: { fontSize: "11px", padding: "2px 8px", borderRadius: "999px", background: "rgba(212, 155, 56, 0.26)", color: "#f6d99a", border: "1px solid rgba(246, 217, 154, 0.35)" } }, "3D 立体 · 名士共创")
            ),
            h(
              "div",
              { style: { fontSize: "12.5px", color: "rgba(236, 232, 255, 0.86)", lineHeight: 1.55, marginTop: "6px" } },
              "360 度捏塑立体灵体、自由圆管编发与法器锻造，支持传讯名士三模式 AI 共创、手绘落款纪念卡与背包收藏。"
            )
          )
        )
      )
    );
  }

  // Hot-plug upgrade on 东汉工坊 slot_5 ("棉花手作") -> 2D/3D dual-entry hub
  if (global.HanWorkshopApp && typeof global.HanWorkshopApp.registerWorkshop === "function") {
    global.HanWorkshopApp.registerWorkshop("slot_5", {
      title: "棉花手作",
      subtitle: "2D 棉花娃 · 3D 魂魂捏捏",
      icon: "doll",
      component: CottonCraftDualEntryModal
    });
  }

  global.HanWorkshopSoul3DBridge = {
    version: "1.1.0",
    DualEntryModal: CottonCraftDualEntryModal,
    HostModal: Soul3DWorkshopHostModal,
    SOUL3D_ENUMS: SOUL3D_ENUMS,
    sanitizeSoulPatch: sanitizeSoulPatch,
    sanitizeSketchSvg: sanitizeSketchSvg,
    normalizeCharCraftPlan: normalizeCharCraftPlan,
    saveSoul3DToBackpack: saveSoul3DToBackpack,
    sendSoul3DToChat: sendSoul3DToChat,
    bindSoul3DToBroadcast: bindSoul3DToBroadcast,
    listSoul3DHistoryRecords: listSoul3DHistoryRecords
  };
})(typeof window !== "undefined" ? window : globalThis);

