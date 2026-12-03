/**
 * Milvus/han_workshop_snowman_bridge.js
 * 「东汉工坊 · 雪人坊（冬日雪境工坊）」独立宿主桥接引擎
 *
 * 严格遵循 .agents/skills/han-workshop-grafting/SKILL.md：
 * 1. 通过 window.HanWorkshopApp.registerWorkshop("snowman", ...) 热插拔入驻，零改动 app.min.js
 * 2. 全屏托管同源 <iframe src="./雪人坊.html">，使用独立 WORKSHOP_SNOW_* 命名空间兼容 file:// 与 http://
 * 3. 七维上下文按需采集（角色 6 维 + 身份配置库 + 情侣空间 + 开启世界书 + 严格记忆胶囊 + 传讯近 15 条 + 双轨视觉）
 * 4. 全通道雪人枚举（6 天色配色 / 4 骨架预设 / 30 配饰 / 8 雪地印章 / 雪地刻字 / 340x66 手绘落款 SVG）+ 三层容错 JSON 修复
 * 5. 独立历史库 milvus_han_workshop_snowman_idb + 存入行囊 backpackStore.addItems + 传讯 260px 画框图转发
 * 6. 全程零 Emoji
 */
(function (global) {
  "use strict";

  if (global.__MILVUS_HAN_WORKSHOP_SNOWMAN_BRIDGE_LOADED__) return;
  global.__MILVUS_HAN_WORKSHOP_SNOWMAN_BRIDGE_LOADED__ = true;

  var PAGE_VERSION = "1795720000272";
  var PAGE_SRC = encodeURI("./雪人坊.html") + "?v=" + PAGE_VERSION;

  var SNOW_ENUMS = {
    palette: ["coral_bliss", "dreamy_pastel", "mint_sakura", "peach_sky", "snowy_field", "night_lamp_lily"],
    preset: ["classic_tophat", "lily_bouquet_snowman", "pastel_bunny", "couple_mini"],
    decor: [
      "coal_eyes", "pebble_eyes", "happy_arc_eyes", "hawthorn_nose", "carrot_nose",
      "coal_smile", "twig_smile", "plum_huadian", "rouge_blush",
      "bamboo_douli", "fur_nuanmao", "tiger_hat", "silk_hood", "jade_hairpin", "pottery_bowl",
      "crimson_cape", "brocade_scarf", "celadon_sash", "jade_pendant",
      "red_plum_branch", "branch_arm_left", "branch_arm_right", "tanghulu_stick",
      "hand_lantern", "oil_paper_umbrella", "coal_buttons_3", "winter_sparrow",
      "pine_tree_snow", "stone_lantern", "red_fu_banner", "bamboo_fence"
    ],
    stamp: [
      "heart_stamp", "star_stamp", "snowflake_stamp", "paw_print",
      "boot_footprint", "flower_stamp", "moon_stamp", "coral_tree_stamp"
    ]
  };

  var SNOW_ENUM_HINT_TEXT =
    "【冬日雪境工坊 · 雪人坊 完整合法枚举 ID（严禁编造列表外的 ID）】\n" +
    "- 天色雪景 paletteId：coral_bliss(珊瑚初雪) / dreamy_pastel(梦幻粉彩) / mint_sakura(薄荷樱雪) / peach_sky(蜜桃晴空) / snowy_field(雾林雪原) / night_lamp_lily(风雪夜街)\n" +
    "- 雪人骨架 presetId：classic_tophat(竹笠红裘·三层古风) / lily_bouquet_snowman(怀梅雪人·手工雪团) / pastel_bunny(虎帽雪兔·软萌双耳) / couple_mini(双人踏雪·并肩双雪人)\n" +
    "- 配饰 decorIds（数组 4~8 件，建议覆盖帽饰/围巾/五官/手持/庭院背景，避免画面空洞）：\n" +
    "  * 五官：coal_eyes(墨豆圆眼) / pebble_eyes(青石双眸) / happy_arc_eyes(弯眉笑眼) / hawthorn_nose(红山楂鼻) / carrot_nose(霜萝卜鼻) / coal_smile(炭豆笑唇) / twig_smile(枯枝弯笑) / plum_huadian(额间梅花钿) / rouge_blush(胭脂晕红)\n" +
    "  * 帽饰：bamboo_douli(覆雪竹笠) / fur_nuanmao(貂边暖帽) / tiger_hat(祈福虎头帽) / silk_hood(素锦风帽) / jade_hairpin(玉簪发冠) / pottery_bowl(陶钵雪帽)\n" +
    "  * 围巾披风：crimson_cape(狐裘红斗篷) / brocade_scarf(云纹织锦巾) / celadon_sash(天青素绫带) / jade_pendant(平安玉佩结)\n" +
    "  * 手持与点缀：red_plum_branch(怀抱红梅枝) / branch_arm_left(左梅枝手臂) / branch_arm_right(右梅枝手臂) / tanghulu_stick(冰糖葫芦) / hand_lantern(手提宫灯) / oil_paper_umbrella(雪中油纸伞) / coal_buttons_3(三粒墨玉扣) / winter_sparrow(停肩寒雀)\n" +
    "  * 庭院雪景：pine_tree_snow(覆雪青松) / stone_lantern(庭院石灯笼) / red_fu_banner(岁寒福字贴) / bamboo_fence(覆雪竹篱笆)\n" +
    "- 雪地印章 stampIds（数组 1~3 种）：heart_stamp(雪地爱心) / star_stamp(五角星印) / snowflake_stamp(六角冰晶) / paw_print(猫咪梅花爪) / boot_footprint(冬靴脚印串) / flower_stamp(五瓣小花) / moon_stamp(弯月印记) / coral_tree_stamp(爱心树)";

  var AFFECTION_CRAFT_GUIDELINE =
    "【心意与堆雪工艺法则（非常重要）】\n" +
    "1. 请根据你的角色设定、世界书、记忆胶囊与近期传讯关系，判断你对收礼人的情感温度：\n" +
    "   - 若你是爱慕、偏爱、深爱、宠溺或格外珍视对方的角色：就算平日清冷、克制、嘴硬，也会认真挑好雪景天色、戴齐雅致帽饰与围巾、添上手持红梅或宫灯与庭院远景、在雪地刻下真心短句，绝不敷衍！\n" +
    "   - 清冷雅致型：风雪夜街/雾林雪原 + 覆雪竹笠/玉簪发冠 + 天青素绫带 + 怀抱红梅枝/雪中油纸伞/停肩寒雀 + 庭院石灯笼/覆雪青松 + 弯月/冰晶印章。\n" +
    "   - 热烈宠溺型：珊瑚初雪/蜜桃晴空 + 祈福虎头帽/貂边暖帽 + 狐裘红斗篷/云纹织锦巾 + 冰糖葫芦/手提宫灯 + 岁寒福字贴 + 爱心/猫爪/小花印章。\n" +
    "2. 避免单调空雪人：常规挑选 5~7 件风格呼应的配饰，并在雪地前刻上 2~10 字不含 Emoji 的动人短句。";

  var visionUnsupportedSession = false;

  function pickValid(val, list, fallback) {
    return list.indexOf(val) >= 0 ? val : fallback;
  }

  function normalizeList(raw, validList, minCount, maxCount, defaults) {
    var out = [];
    if (Array.isArray(raw)) {
      for (var i = 0; i < raw.length; i++) {
        var id = typeof raw[i] === "string" ? raw[i].trim() : (raw[i] && raw[i].id);
        if (id && validList.indexOf(id) >= 0 && out.indexOf(id) < 0) {
          out.push(id);
          if (out.length >= maxCount) break;
        }
      }
    }
    if (out.length < minCount && Array.isArray(defaults)) {
      for (var j = 0; j < defaults.length && out.length < minCount; j++) {
        if (out.indexOf(defaults[j]) < 0) out.push(defaults[j]);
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
      if (!c || c.isGroup) return;
      var id = c.id !== undefined ? c.id : c.chatId;
      if (id === undefined || id === null) return;
      var key = String(id);
      if (seen[key]) return;
      seen[key] = true;
      var p = c.profile || c;
      list.push({
        id: id,
        name: String(c.name || p.name || "踏雪知音"),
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
      id: charId || "winter_companion",
      name: "踏雪知音",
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
        worldBookText = String(global.getWorldBookContext(charObj.id) || "").slice(0, 1200);
      } else if (global.worldBookStore && typeof global.worldBookStore.getData === "function") {
        var wbData = await global.worldBookStore.getData();
        var entries = Array.isArray(wbData) ? wbData : (wbData && Array.isArray(wbData.entries) ? wbData.entries : []);
        worldBookText = entries
          .filter(function (e) { return e && e.enable !== false && e.enabled !== false; })
          .map(function (e) { return String(e.title || e.name || "") + "：" + String(e.content || e.text || "").slice(0, 180); })
          .filter(Boolean).slice(0, 6).join("\n").slice(0, 1200);
      }
    } catch (_) {}

    // 严格读取新版「记忆胶囊」CompanionMemoryEngine
    var memoryCapsuleText = "";
    try {
      if (global.CompanionMemoryEngine && typeof global.CompanionMemoryEngine.getCapsules === "function") {
        var caps = await global.CompanionMemoryEngine.getCapsules(String(charObj.id));
        if (Array.isArray(caps) && caps.length) {
          var pinned = caps.filter(function (x) { return x && x.pinned === true; });
          var normal = caps.filter(function (x) { return x && !x.pinned; }).slice(0, 6);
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
      "你现在就是「" + c.name + "」，此刻正与「" + u.name + "」在东汉工坊「冬日雪境工坊 · 雪人坊」里一起踏雪滚雪团、替雪人戴帽系巾、在雪地上刻字压印章。",
      "【你的 6 维设定（最高优先级，严禁 OOC 或套话）】\n" + sixLines.join("\n"),
      "【与你共创的对象】姓名：" + u.name + (u.identity ? "；身份：" + u.identity : ""),
      ctx.coupleHint ? "【亲密关系】" + ctx.coupleHint : "",
      ctx.worldBookText ? "【开启的世界书】\n" + ctx.worldBookText : "",
      ctx.memoryCapsuleText ? "【记忆胶囊】\n" + ctx.memoryCapsuleText : "",
      ctx.recentChatText ? "【近期传讯往来】\n" + ctx.recentChatText : "",
      AFFECTION_CRAFT_GUIDELINE,
      "全局输出铁律：全程禁止任何 Emoji；严格只输出合法纯 JSON 对象。"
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
          if (stack.length > 0 && stack[stack.length - 1] === "[") {
            var rest = str.slice(i);
            if (/^"[A-Za-z_][A-Za-z0-9_]*"\s*:/.test(rest)) {
              var trimmed = out.replace(/\s+$/, "");
              if (trimmed.charAt(trimmed.length - 1) === ",") {
                var lastComma = out.lastIndexOf(",");
                out = out.slice(0, lastComma) + "]" + out.slice(lastComma);
              } else {
                out += "],";
              }
              stack.pop();
            }
          }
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
    var strKeys = [
      "introNote", "paletteId", "presetId", "snowText", "snowTextStyle",
      "title", "to", "msg", "signatureSvg", "line",
      "reactionTag", "comment", "dialogue", "reply", "moodTag"
    ];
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
    var arrKeys = ["decorIds", "stampIds", "stepLines"];
    for (var j = 0; j < arrKeys.length; j++) {
      var ak = arrKeys[j];
      var are = new RegExp('"' + ak + '"\\s*:\\s*\\[([\\s\\S]*?)(?:\\]|(?=,\\s*"[A-Za-z_][A-Za-z0-9_]*"\\s*:))');
      var am = str.match(are);
      if (am && am[1]) {
        var items = [];
        var ire = /"((?:\\.|[^"\\])*)"/g;
        var im;
        while ((im = ire.exec(am[1])) !== null) {
          try { items.push(JSON.parse('"' + im[1].replace(/\n/g, "\\n").replace(/\r/g, "\\r") + '"')); }
          catch (_) { items.push(im[1]); }
        }
        if (items.length > 0) {
          result[ak] = items;
          found++;
        }
      }
    }
    return found > 0 ? result : null;
  }

  function parseJsonObjectSafe(raw) {
    var cleaned = String(raw || "")
      .replace(/<think>[\s\S]*?<\/think>/gi, "")
      .replace(/```json|```/gi, "")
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

  async function callLlmDualTrack(systemPrompt, userText, imageDataUrl, customLlmFn) {
    if (typeof customLlmFn === "function") {
      return String((await customLlmFn([
        { role: "system", content: systemPrompt },
        { role: "user", content: userText }
      ])) || "");
    }
    if (typeof global.sendToLLM !== "function") throw new Error("主程序未配置 AI 接口");

    var callOnce = function (messages) {
      return new Promise(function (resolve, reject) {
        global.sendToLLM(
          messages,
          { disableMCP: true, temperature: 0.85, top_p: 0.92, max_tokens: 1800 },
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

  // ==================== 3. 四大 AI 共创处理器 ====================

  async function handleStepRelay(payload, opts) {
    var p = payload || {};
    var ctx = await collectCharacterFullContext(p.charId);
    var stepIdx = Math.max(0, Math.min(4, Number(p.stepIdx) || 0));
    var userPrompt =
      SNOW_ENUM_HINT_TEXT +
      "\n\n【接力共创：当前轮到你执行第 " + (stepIdx + 1) + " 步】\n" +
      "当前雪地状态：" + String(p.visualSnapshotText || "新铺初雪") + "\n" +
      '请严格返回纯 JSON：{"paletteId":"合法配色","presetId":"合法骨架","decorIds":["合法配饰ID"],"snowText":"2~10字雪地刻字(无Emoji)","stampIds":["合法印章ID"],"line":"20~55字台词"}';

    var raw = await callLlmDualTrack(buildSystemPrompt(ctx), userPrompt, p.imageDataUrl, opts && opts.customLlmFn);
    var parsed = parseJsonObjectSafe(raw) || {};
    return {
      stepIdx: stepIdx,
      paletteId: pickValid(parsed.paletteId, SNOW_ENUMS.palette, "coral_bliss"),
      presetId: pickValid(parsed.presetId, SNOW_ENUMS.preset, "lily_bouquet_snowman"),
      decorIds: normalizeList(parsed.decorIds, SNOW_ENUMS.decor, 2, 6, ["fur_nuanmao", "crimson_cape", "red_plum_branch"]),
      snowText: String(parsed.snowText || "岁岁常相见").replace(/[\uD800-\uDFFF]/g, "").trim().slice(0, 12),
      stampIds: normalizeList(parsed.stampIds, SNOW_ENUMS.stamp, 1, 3, ["snowflake_stamp"]),
      line: String(parsed.line || "这一步我替雪人添了些暖意，你瞧瞧合不合心意。").trim().slice(0, 90)
    };
  }

  async function handleCharFullMake(payload, opts) {
    var p = payload || {};
    var ctx = await collectCharacterFullContext(p.charId);
    var userPrompt =
      SNOW_ENUM_HINT_TEXT +
      "\n\n【模式：你亲手为「" + ctx.userPersona.name + "」堆一座冬日雪人并刻雪留字】\n" +
      "请一次性规划 5 个步骤（0择天色堆雪团、1戴帽披巾配饰装扮、2雪地刻字、3雪地压印章、4题词落款封存明信片），给出 stepLines（长度 5 数组）、title、to、msg 与简洁矢量落款 signatureSvg（340x66，单引号属性）。\n" +
      '请严格返回纯 JSON：{"introNote":"20~55字开场白","paletteId":"合法配色","presetId":"合法骨架","decorIds":["合法配饰1","合法配饰2","合法配饰3","合法配饰4","合法配饰5"],"snowText":"2~10字雪地刻字(无Emoji)","snowTextStyle":"intaglio或emboss","stampIds":["合法印章1","合法印章2"],"title":"作品名(2~12字)","to":"致对方","msg":"30~75字冬日寄语","stepLines":["步1","步2","步3","步4","步5"],"signatureSvg":"<svg xmlns=\'http://www.w3.org/2000/svg\' width=\'340\' height=\'66\'>...</svg>"}';

    var raw = await callLlmDualTrack(buildSystemPrompt(ctx), userPrompt, "", opts && opts.customLlmFn);
    var parsed = parseJsonObjectSafe(raw) || {};
    var steps = Array.isArray(parsed.stepLines) && parsed.stepLines.length >= 5
      ? parsed.stepLines.slice(0, 5).map(function (s) { return String(s || "").trim().slice(0, 90); })
      : [
          "趁新雪还松软，先替你滚出圆实匀称的雪团骨架。",
          "挑好暖帽、披风与红梅枝一一替它装扮妥当。",
          "蹲下身用梅枝在雪人脚前刻下一行冬日短句。",
          "顺手在雪地四周压出几枚清雅的雪印点缀。",
          "题好字落完款，这幅冬日雪境明信片便归你了。"
        ];
    return {
      introNote: String(parsed.introNote || "雪刚停，我先在院中替你堆一座雪人。").trim().slice(0, 90),
      paletteId: pickValid(parsed.paletteId, SNOW_ENUMS.palette, "night_lamp_lily"),
      presetId: pickValid(parsed.presetId, SNOW_ENUMS.preset, "lily_bouquet_snowman"),
      decorIds: normalizeList(parsed.decorIds, SNOW_ENUMS.decor, 4, 8, [
        "pebble_eyes", "hawthorn_nose", "bamboo_douli", "crimson_cape", "red_plum_branch", "stone_lantern"
      ]),
      snowText: String(parsed.snowText || "愿岁岁常相见").replace(/[\uD800-\uDFFF]/g, "").trim().slice(0, 12),
      snowTextStyle: parsed.snowTextStyle === "emboss" ? "emboss" : "intaglio",
      stampIds: normalizeList(parsed.stampIds, SNOW_ENUMS.stamp, 1, 3, ["snowflake_stamp", "moon_stamp"]),
      title: String(parsed.title || "初雪寒梅雪人").trim().slice(0, 18),
      to: String(parsed.to || ("致：" + ctx.userPersona.name)).trim().slice(0, 22),
      msg: String(parsed.msg || "大雪落满肩头，把这片雪境与欢喜一并寄给你。").trim().slice(0, 85),
      stepLines: steps,
      signatureSvg: sanitizeSketchSvg(parsed.signatureSvg || "", 340, 66)
    };
  }

  async function handleCharTaste(payload, opts) {
    var p = payload || {};
    var ctx = await collectCharacterFullContext(p.charId);
    var userPrompt =
      "【赏雪品评】「" + ctx.userPersona.name + "」亲手堆了一座冬日雪人并递来雪境明信片：\n" +
      "雪境详情：" + String(p.visualSnapshotText || p.summary || "冬日雪人") + "\n" +
      '请结合具体雪景配色、配饰、雪地刻字与细节用本人真实口吻品评，严禁套话，严格返回纯 JSON：{"reactionTag":"2~5字反应","comment":"35~90字赏雪品评","dialogue":"12~32字一句话"}';

    var raw = await callLlmDualTrack(buildSystemPrompt(ctx), userPrompt, p.imageDataUrl, opts && opts.customLlmFn);
    var parsed = parseJsonObjectSafe(raw) || {};
    return {
      charName: ctx.charObj.name,
      reactionTag: String(parsed.reactionTag || "眉眼温软").trim().slice(0, 10),
      comment: String(parsed.comment || "雪团堆得圆实讨喜，连雪地上的刻字与配饰都藏着细心巧思。").trim().slice(0, 160),
      dialogue: String(parsed.dialogue || "等下次落雪，我陪你再堆一对更大的。").trim().slice(0, 65)
    };
  }

  async function handleUserFeedbackReply(payload, opts) {
    var p = payload || {};
    var ctx = await collectCharacterFullContext(p.charId);
    var userPrompt =
      "【赏雪二次回应】你刚堆了「" + String(p.title || "冬日雪人") + "」送给「" + ctx.userPersona.name + "」，对方看完说：「" + String(p.userFeedback || "好可爱") + "」\n" +
      '请用本人真实口吻简短回应（20~65字），严格返回纯 JSON：{"reply":"回应台词","moodTag":"2~5字心境"}';

    var raw = await callLlmDualTrack(buildSystemPrompt(ctx), userPrompt, "", opts && opts.customLlmFn);
    var parsed = parseJsonObjectSafe(raw) || {};
    return {
      reply: String(parsed.reply || "你喜欢这雪人便好，冷天记得暖手，改日再陪你踏雪。").trim().slice(0, 120),
      moodTag: String(parsed.moodTag || "含笑垂眸").trim().slice(0, 10)
    };
  }

  // ==================== 4. 独立历史库 + 行囊 + 传讯画框转发 ====================

  var SNOW_DB_NAME = "milvus_han_workshop_snowman_idb";
  var SNOW_DB_VER = 1;
  var SNOW_STORE = "snowmen";
  var _snowDbPromise = null;

  function openSnowHistoryDB() {
    if (_snowDbPromise) return _snowDbPromise;
    _snowDbPromise = new Promise(function (resolve, reject) {
      if (typeof indexedDB === "undefined") { reject(new Error("不支持 IndexedDB")); return; }
      var req = indexedDB.open(SNOW_DB_NAME, SNOW_DB_VER);
      req.onupgradeneeded = function (ev) {
        var db = ev.target.result;
        if (!db.objectStoreNames.contains(SNOW_STORE)) {
          db.createObjectStore(SNOW_STORE, { keyPath: "id" });
        }
      };
      req.onsuccess = function (ev) { resolve(ev.target.result); };
      req.onerror = function (ev) { _snowDbPromise = null; reject(ev.target.error); };
    });
    return _snowDbPromise;
  }

  function compressDataUrl(dataUrl, maxWidth, quality) {
    return new Promise(function (resolve) {
      if (!dataUrl || typeof Image === "undefined" || typeof document === "undefined") {
        resolve(String(dataUrl || ""));
        return;
      }
      var img = new Image();
      img.onload = function () {
        try {
          var w = img.width || maxWidth;
          var h = img.height || maxWidth;
          if (w > maxWidth) {
            h = Math.round(h * (maxWidth / w));
            w = maxWidth;
          }
          var c = document.createElement("canvas");
          c.width = w;
          c.height = h;
          c.getContext("2d").drawImage(img, 0, 0, w, h);
          resolve(c.toDataURL("image/jpeg", quality || 0.84));
        } catch (_) {
          resolve(dataUrl);
        }
      };
      img.onerror = function () { resolve(dataUrl); };
      img.src = dataUrl;
    });
  }

  async function saveSnowHistoryRecord(rec) {
    var r = rec || {};
    var thumb = await compressDataUrl(r.posterDataUrl || "", 680, 0.84);
    var clean = {
      id: String(r.id || ("snowman_" + Date.now())),
      title: String(r.title || r.cakeName || "冬日雪境").trim().slice(0, 28),
      desc: String(r.desc || r.cakeDesc || "冬日雪境工坊亲手堆制的雪人明信片").trim().slice(0, 240),
      mode: String(r.mode || "user_make_char_eat"),
      charId: String(r.charId || ""),
      charName: String(r.charName || "自制"),
      posterDataUrl: thumb,
      createdAt: Number(r.createdAt || Date.now())
    };
    try {
      var db = await openSnowHistoryDB();
      await new Promise(function (resolve, reject) {
        var tx = db.transaction(SNOW_STORE, "readwrite");
        tx.objectStore(SNOW_STORE).put(clean);
        tx.oncomplete = function () { resolve(); };
        tx.onerror = function (ev) { reject(ev.target.error); };
      });
      return { ok: true, id: clean.id };
    } catch (e) {
      return { ok: false, error: String(e && e.message || e) };
    }
  }

  async function listSnowHistoryRecords() {
    try {
      var db = await openSnowHistoryDB();
      var all = await new Promise(function (resolve) {
        var tx = db.transaction(SNOW_STORE, "readonly");
        var req = tx.objectStore(SNOW_STORE).getAll();
        req.onsuccess = function () { resolve(Array.isArray(req.result) ? req.result : []); };
        req.onerror = function () { resolve([]); };
      });
      all.sort(function (a, b) { return (b.createdAt || 0) - (a.createdAt || 0); });
      return all.slice(0, 36);
    } catch (_) {
      return [];
    }
  }

  async function deleteSnowHistoryRecord(id) {
    try {
      var db = await openSnowHistoryDB();
      await new Promise(function (resolve, reject) {
        var tx = db.transaction(SNOW_STORE, "readwrite");
        tx.objectStore(SNOW_STORE).delete(String(id));
        tx.oncomplete = function () { resolve(); };
        tx.onerror = function (ev) { reject(ev.target.error); };
      });
      return { ok: true };
    } catch (e) {
      return { ok: false, error: String(e && e.message || e) };
    }
  }

  async function saveSnowToBackpack(payload) {
    var p = payload || {};
    if (!global.backpackStore || typeof global.backpackStore.addItems !== "function") {
      return { ok: false, message: "未找到行囊存储模块 backpackStore" };
    }
    var thumb = await compressDataUrl(p.posterDataUrl || "", 680, 0.84);
    var item = {
      id: "snowman_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6),
      name: "《" + String(p.title || p.cakeName || "冬日雪人").trim().slice(0, 20) + "》雪境明信片",
      category: "东汉工坊",
      desc: String(p.desc || p.cakeDesc || "冬日雪境工坊亲手堆制的雪人纪念明信片").trim().slice(0, 180),
      icon: "snowman",
      image: thumb,
      from: String(p.charName || "雪人坊"),
      createdAt: Date.now()
    };
    try {
      await global.backpackStore.addItems([item]);
      return { ok: true, message: "已收入「我的背包 · 东汉工坊」" };
    } catch (e) {
      return { ok: false, message: "存入行囊失败：" + String(e && e.message || e) };
    }
  }

  async function sendSnowToChat(payload) {
    var p = payload || {};
    if (!global.chatHistoryStore || typeof global.chatHistoryStore.saveMessage !== "function") {
      return { ok: false, message: "未找到传讯消息库 chatHistoryStore" };
    }
    try {
      var roster = await getLightCharacterRoster();
      var target = roster.find(function (c) { return String(c.id) === String(p.charId); });
      var targetId = target ? target.id : p.charId;
      var targetName = (target && target.name) || String(p.charName || "好友");
      if (targetId === undefined || targetId === null || targetId === "") {
        return { ok: false, message: "请先选择要寄出的传讯好友" };
      }
      var thumb = await compressDataUrl(p.posterDataUrl || "", 720, 0.86);
      var now = new Date();
      var timeStr = String(now.getHours()).padStart(2, "0") + ":" + String(now.getMinutes()).padStart(2, "0");
      var note = String(p.forwardNote || "").trim();
      var title = String(p.title || p.cakeName || "冬日雪境").trim();
      var msg = {
        id: Date.now() + Math.floor(Math.random() * 1000),
        text: "《" + title + "》" + (note ? " · " + note : "") + "（东汉工坊手作纪念图）",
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

  // ==================== 5. 全屏 iframe 宿主容器与热插拔注册 ====================

  function setDesktopPetPaused(flag) {
    try {
      if (global.HomeDollPetEngine && typeof global.HomeDollPetEngine.setExternalPause === "function") {
        global.HomeDollPetEngine.setExternalPause(Boolean(flag));
      }
    } catch (_) {}
  }

  function SnowmanWorkshopHostModal(props) {
    var React = global.React;
    if (!React) return null;
    var h = React.createElement;
    var useEffect = React.useEffect;
    var useRef = React.useRef;

    var onClose = props && (props.onClose || props.onBack);
    var iframeRef = useRef(null);

    useEffect(function () {
      setDesktopPetPaused(true);
      return function () { setDesktopPetPaused(false); };
    }, []);

    async function pushLightSync() {
      var win = iframeRef.current && iframeRef.current.contentWindow;
      if (!win) return;
      var roster = await getLightCharacterRoster();
      var userP = getActiveUserPersona();
      win.postMessage(
        {
          type: "WORKSHOP_SNOW_HOST_SYNC",
          payload: {
            edition: "snow",
            characters: roster.map(function (c) { return { id: c.id, name: c.name, mbti: c.mbti }; }),
            userName: userP.name,
            apiReady: hasApiConfigured()
          }
        },
        "*"
      );
    }

    useEffect(function () {
      var onMessage = async function (ev) {
        var data = ev && ev.data;
        if (!data || typeof data !== "object" || !data.type) return;
        var win = iframeRef.current && iframeRef.current.contentWindow;
        if (win && ev.source && ev.source !== win) return;

        if (data.type === "WORKSHOP_SNOW_CLOSE" || data.type === "WORKSHOP_CAKE_CLOSE") {
          if (typeof onClose === "function") onClose();
          return;
        }
        if (data.type === "WORKSHOP_SNOW_REQUEST_SYNC" || data.type === "WORKSHOP_CAKE_REQUEST_SYNC") {
          await pushLightSync();
          return;
        }
        if (!win) return;

        var reqId = data.requestId;
        var p = data.payload || {};
        if (data.type === "WORKSHOP_SNOW_STEP_RELAY_REQUEST") {
          try {
            var res1 = await handleStepRelay(p);
            win.postMessage({ type: "WORKSHOP_SNOW_STEP_RELAY_RESPONSE", requestId: reqId, result: res1 }, "*");
          } catch (e1) {
            win.postMessage({ type: "WORKSHOP_SNOW_STEP_RELAY_RESPONSE", requestId: reqId, error: String(e1 && e1.message || e1) }, "*");
          }
        } else if (data.type === "WORKSHOP_SNOW_FULL_MAKE_REQUEST") {
          try {
            var res2 = await handleCharFullMake(p);
            win.postMessage({ type: "WORKSHOP_SNOW_FULL_MAKE_RESPONSE", requestId: reqId, result: res2 }, "*");
          } catch (e2) {
            win.postMessage({ type: "WORKSHOP_SNOW_FULL_MAKE_RESPONSE", requestId: reqId, error: String(e2 && e2.message || e2) }, "*");
          }
        } else if (data.type === "WORKSHOP_SNOW_TASTE_REQUEST") {
          try {
            var res3 = await handleCharTaste(p);
            win.postMessage({ type: "WORKSHOP_SNOW_TASTE_RESPONSE", requestId: reqId, result: res3 }, "*");
          } catch (e3) {
            win.postMessage({ type: "WORKSHOP_SNOW_TASTE_RESPONSE", requestId: reqId, error: String(e3 && e3.message || e3) }, "*");
          }
        } else if (data.type === "WORKSHOP_SNOW_FEEDBACK_REQUEST") {
          try {
            var res4 = await handleUserFeedbackReply(p);
            win.postMessage({ type: "WORKSHOP_SNOW_FEEDBACK_RESPONSE", requestId: reqId, result: res4 }, "*");
          } catch (e4) {
            win.postMessage({ type: "WORKSHOP_SNOW_FEEDBACK_RESPONSE", requestId: reqId, error: String(e4 && e4.message || e4) }, "*");
          }
        } else if (data.type === "WORKSHOP_SNOW_SAVE_BACKPACK") {
          var bpRes = await saveSnowToBackpack(p);
          win.postMessage({ type: "WORKSHOP_SNOW_ACTION_RESULT", requestId: reqId, result: bpRes }, "*");
        } else if (data.type === "WORKSHOP_SNOW_SEND_CHAT") {
          var chRes = await sendSnowToChat(p);
          win.postMessage({ type: "WORKSHOP_SNOW_ACTION_RESULT", requestId: reqId, result: chRes }, "*");
        } else if (data.type === "WORKSHOP_SNOW_SAVE_HISTORY") {
          var shRes = await saveSnowHistoryRecord(p);
          win.postMessage({ type: "WORKSHOP_SNOW_ACTION_RESULT", requestId: reqId, result: shRes }, "*");
        } else if (data.type === "WORKSHOP_SNOW_LIST_HISTORY") {
          var lhRes = await listSnowHistoryRecords();
          win.postMessage({ type: "WORKSHOP_SNOW_ACTION_RESULT", requestId: reqId, result: lhRes }, "*");
        } else if (data.type === "WORKSHOP_SNOW_DELETE_HISTORY") {
          var dhRes = await deleteSnowHistoryRecord(p && p.id);
          win.postMessage({ type: "WORKSHOP_SNOW_ACTION_RESULT", requestId: reqId, result: dhRes }, "*");
        }
      };

      global.addEventListener("message", onMessage);
      return function () { global.removeEventListener("message", onMessage); };
    }, [onClose]);

    return h(
      "div",
      {
        id: "milvus-han-workshop-snowman-overlay",
        style: {
          position: "fixed",
          inset: 0,
          zIndex: 99991,
          width: "100%",
          height: "100dvh",
          maxHeight: "100%",
          background: "#26232B",
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
          touchAction: "none"
        }
      },
      h("iframe", {
        ref: iframeRef,
        src: PAGE_SRC,
        title: "东汉工坊 · 雪人坊（冬日雪境工坊）",
        onLoad: function () { pushLightSync(); },
        style: {
          flex: 1,
          width: "100%",
          height: "100%",
          border: "none",
          display: "block",
          background: "#26232B"
        }
      })
    );
  }

  function registerNow() {
    if (global.HanWorkshopApp && typeof global.HanWorkshopApp.registerWorkshop === "function") {
      global.HanWorkshopApp.registerWorkshop("snowman", {
        title: "雪人坊",
        subtitle: "冬日雪境 · 共创",
        icon: "snowman",
        status: "ready",
        component: SnowmanWorkshopHostModal
      });
    }
  }
  registerNow();

  global.HanWorkshopSnowmanBridge = {
    version: "1.0.0",
    pageSrc: PAGE_SRC,
    SNOW_ENUMS: SNOW_ENUMS,
    parseJsonObjectSafe: parseJsonObjectSafe,
    sanitizeSketchSvg: sanitizeSketchSvg,
    collectCharacterFullContext: collectCharacterFullContext,
    handleStepRelay: handleStepRelay,
    handleCharFullMake: handleCharFullMake,
    handleCharTaste: handleCharTaste,
    handleUserFeedbackReply: handleUserFeedbackReply,
    saveSnowHistoryRecord: saveSnowHistoryRecord,
    listSnowHistoryRecords: listSnowHistoryRecords,
    deleteSnowHistoryRecord: deleteSnowHistoryRecord,
    saveSnowToBackpack: saveSnowToBackpack,
    sendSnowToChat: sendSnowToChat,
    registerNow: registerNow
  };
})(typeof window !== "undefined" ? window : globalThis);

