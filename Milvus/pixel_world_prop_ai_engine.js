/* ============================================================================
 * 像素世界 · 宿主侧五维物体接触状态 AI 推演引擎
 * 独立模块化引擎（主宿主侧），0 修改 Milvus/app.min.js，0 Emoji
 * 上下文严格融合：
 *   1. 自身角色 6 维配置（姓名+ID / MBTI / 星座 / 语言风格 / 性格特点 / 个人背景）
 *   2. 设置-身份配置库当前激活用户设定
 *   3. 设置-世界书设置中已开启的世界书条目
 *   4. 该物体的属性设定、行为类型与当前接触阶段
 *   5. 用户与该名士的传讯上下文（约 50 条）
 * 导出：window.PixelWorldPropAIEngine (UMD)
 * ============================================================================ */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(typeof globalThis !== "undefined" ? globalThis : root);
  } else {
    root.PixelWorldPropAIEngine = factory(root);
  }
})(typeof self !== "undefined" ? self : this, function (global) {
  "use strict";

  var CHAT_HISTORY_LIMIT = 50;
  var MAX_SINGLE_MSG_LEN = 90;
  var MAX_CHAT_TOTAL_CHARS = 2600;

  function toStorageCharKey(rawCharId) {
    if (typeof rawCharId === "number" && isFinite(rawCharId)) return rawCharId;
    var s = String(rawCharId == null ? "" : rawCharId).trim();
    if (/^\d+$/.test(s)) return Number(s);
    return s;
  }

  // ===================== 1. 角色 6 维配置读取 =====================
  function extractCharacterSixDim(raw, fallbackName, fallbackId) {
    var obj = raw && typeof raw === "object" ? raw : {};
    var p = obj.profile && typeof obj.profile === "object" ? obj.profile : {};
    var name = obj.name || p.name || fallbackName || "名士";
    var id = obj.id != null ? String(obj.id) : String(fallbackId || "");
    var mbti = obj.mbti || p.mbti || "";
    var zodiac = obj.zodiac || obj.constellation || p.zodiac || p.constellation || "";
    var speechStyle = obj.speechStyle || obj.languageStyle || p.speechStyle || p.languageStyle || "";
    var personality = obj.personality || obj.traits || p.personality || p.traits || "";
    var background = obj.background || obj.bio || obj.setting || p.background || p.bio || p.setting || "";

    var lines = ["角色姓名和ID：" + name + (id ? "（ID：" + id + "）" : "")];
    if (mbti) lines.push("MBTI 性格类型：" + mbti);
    if (zodiac) lines.push("星座：" + zodiac);
    if (speechStyle) lines.push("语言风格：" + speechStyle);
    if (personality) lines.push("性格特点：" + personality);
    if (background) lines.push("个人背景：" + String(background).slice(0, 500));
    return lines.join("\n");
  }

  function isValidSingleChar(raw) {
    if (!raw || typeof raw !== "object") return false;
    if (raw.isGroup || raw.type === "group" || raw.chatType === "group") return false;
    if (Array.isArray(raw.members) && raw.members.length > 0) return false;
    var name = String(raw.name || (raw.profile && raw.profile.name) || "").trim();
    if (!name || name === "未命名" || name === "匿名") return false;
    if (raw.id == null || String(raw.id).trim() === "") return false;
    return true;
  }

  async function loadAllValidCharacters() {
    try {
      if (!global.chatCharacterStore || typeof global.chatCharacterStore.getAll !== "function") return [];
      var all = await global.chatCharacterStore.getAll();
      if (!Array.isArray(all)) return [];
      return all.filter(isValidSingleChar);
    } catch (_) {
      return [];
    }
  }

  function shuffleCopy(arr) {
    var copy = Array.isArray(arr) ? arr.slice() : [];
    for (var i = copy.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var tmp = copy[i];
      copy[i] = copy[j];
      copy[j] = tmp;
    }
    return copy;
  }

  function sampleRandomCharacters(allChars, fallbackNames) {
    var pool = Array.isArray(allChars) && allChars.length ? allChars.slice() : [];
    if (!pool.length && Array.isArray(fallbackNames) && fallbackNames.length) {
      pool = fallbackNames.map(function (n, idx) {
        return { id: "npc_" + idx, name: String(n || "名士") };
      });
    }
    var maxCount = Math.min(6, pool.length);
    // 随机 0 ~ 6 个名士（若池子不足 6 人则上限为池子人数）
    var count = Math.floor(Math.random() * (maxCount + 1));
    if (count <= 0) return [];
    return shuffleCopy(pool).slice(0, count);
  }

  // ===================== 2. 身份配置库 & 世界书读取 =====================
  function readActiveUserPersonaText() {
    var persona = null;
    try {
      if (global.PixelWorldRosterEngine && typeof global.PixelWorldRosterEngine.readActiveUserPersona === "function") {
        persona = global.PixelWorldRosterEngine.readActiveUserPersona();
      }
    } catch (_) {}
    if (!persona) {
      try {
        var raw = global.localStorage && global.localStorage.getItem("user_personas");
        var list = raw ? JSON.parse(raw) : [];
        if (Array.isArray(list) && list.length) {
          var activeId =
            global.localStorage.getItem("active_persona_id") ||
            global.localStorage.getItem("active_user_persona_id") ||
            "";
          var found = (activeId && list.find(function (p) { return p && String(p.id) === String(activeId); })) || list[0];
          if (found) {
            persona = {
              name: String(found.name || "我").trim(),
              gender: String(found.gender || "").trim(),
              age: String(found.age || "").trim(),
              identity: String(found.identity || found.background || found.role || "").trim(),
              personality: String(found.personality || found.desc || found.persona || found.style || "").trim()
            };
          }
        }
      } catch (_) {}
    }
    if (!persona) return "";
    var lines = ["用户称呼/姓名：" + (persona.name || "我")];
    if (persona.gender) lines.push("性别：" + persona.gender);
    if (persona.age) lines.push("年龄：" + persona.age);
    if (persona.identity) lines.push("身份与背景：" + String(persona.identity).slice(0, 300));
    if (persona.personality) lines.push("性格与人设：" + String(persona.personality).slice(0, 360));
    return lines.join("\n");
  }

  async function readEnabledWorldBookText(queryText) {
    try {
      if (typeof global.getWorldBookContext === "function") {
        var wb = await global.getWorldBookContext(queryText || "江南青瓷街区");
        if (typeof wb === "string" && wb.trim()) return wb.trim().slice(0, 1500);
      }
    } catch (_) {}
    try {
      if (!global.localStorage) return "";
      var rawWb = global.localStorage.getItem("worldBooks") || global.localStorage.getItem("milvus_world_books");
      if (rawWb) {
        var arr = JSON.parse(rawWb);
        if (Array.isArray(arr)) {
          var enabled = arr
            .filter(function (x) { return x && x.enabled !== false && (x.content || x.description); })
            .slice(0, 10)
            .map(function (x) {
              return (x.title || x.name || "世界书") + "：" + String(x.content || x.description).slice(0, 180);
            });
          if (enabled.length) return enabled.join("\n");
        }
      }
    } catch (_) {}
    return "";
  }

  // ===================== 3. 读取并清洗近 50 条传讯上下文 =====================
  function cleanChatMessagesToSnippet(msgs, charName, limit, maxTotalChars) {
    if (!Array.isArray(msgs) || !msgs.length) return "";
    var recent = msgs.slice(-(limit || CHAT_HISTORY_LIMIT));
    var budget = maxTotalChars || MAX_CHAT_TOTAL_CHARS;
    var lines = [];
    var totalLen = 0;

    for (var i = 0; i < recent.length; i++) {
      var m = recent[i];
      if (!m || typeof m !== "object") continue;
      var rawTxt = typeof m.text === "string"
        ? m.text
        : (typeof m.content === "string" ? m.content : "");
      // 剥离 base64 图片数据，保留可读文字
      rawTxt = rawTxt.replace(/data:image\/[a-zA-Z0-9+.-]+;base64,[A-Za-z0-9+/=]+/g, "[图片]");
      rawTxt = rawTxt.replace(/\s+/g, " ").trim();
      if (!rawTxt) continue;
      if (rawTxt.length > MAX_SINGLE_MSG_LEN) {
        rawTxt = rawTxt.slice(0, MAX_SINGLE_MSG_LEN) + "...";
      }
      var who = (m.sender === "user" || m.role === "user") ? "用户" : (charName || "名士");
      var line = who + "：" + rawTxt;
      lines.push(line);
      totalLen += line.length + 1;
    }

    // 超出总字数预算时从最旧的开始裁掉，确保保留最新对话脉络
    while (totalLen > budget && lines.length > 6) {
      var removed = lines.shift();
      totalLen -= (removed.length + 1);
    }
    return lines.join("\n");
  }

  async function readChatContext50(charId, charName, maxTotalChars) {
    if (!charId) return "";
    try {
      if (!global.chatHistoryStore || typeof global.chatHistoryStore.get !== "function") return "";
      var key = toStorageCharKey(charId);
      var rec = await global.chatHistoryStore.get(key);
      if (!rec && typeof key === "number") {
        rec = await global.chatHistoryStore.get(String(key));
      }
      var msgs = Array.isArray(rec) ? rec : (rec && Array.isArray(rec.messages) ? rec.messages : []);
      return cleanChatMessagesToSnippet(msgs, charName, CHAT_HISTORY_LIMIT, maxTotalChars);
    } catch (_) {
      return "";
    }
  }

  // ===================== 4. 多名士单日接触 Prompt 组装与 3 级容错解析 =====================
  function buildDailyEncounterPrompt(ctx) {
    var prop = ctx.propConfig || {};
    var bhLabelMap = {
      none: "静物观赏",
      strike: "靠近击打（会主动攻击或击退靠近者）",
      heal: "休憩治愈",
      attract: "吸引围观",
      bounce: "弹跳惊奇机关",
      custom: "自由奇门物性"
    };
    var propLines = [
      "观察日期：" + (ctx.dateStr || "今日"),
      "物体名称：" + (prop.title || "街区造物"),
      "触发行为：" + (bhLabelMap[prop.behavior] || prop.behavior || "静物观赏"),
      "物性详细设定：" + (prop.description || "由用户亲手绘制并安置在街区的特色物件"),
      "所在街区与天时：" + (ctx.sceneLabel || "江南青瓷街区")
    ];
    if (ctx.dayLogsText) {
      propLines.push("当日街区实录线索：" + ctx.dayLogsText);
    }

    var charBlocks = (ctx.pickedChars || []).map(function (c, idx) {
      var parts = [
        "--- 造访名士 " + (idx + 1) + " ---",
        c.profileText
      ];
      if (c.chatSnippet) {
        parts.push("【该名士与用户的近期传讯上下文（近 50 条节选）】\n" + c.chatSnippet);
      }
      return parts.join("\n");
    }).join("\n\n");

    var systemPrompt = [
      "你正在为《青瓷像素大世界》的「像素风单日物体接触档案」生成一份沉浸式、极具活人感的街区观察记录。",
      "今天（" + (ctx.dateStr || "今日") + "）共有 " + (ctx.pickedChars ? ctx.pickedChars.length : 0) + " 位传讯名士先后经过并接触了物体「" + (prop.title || "该物体") + "」。",
      "请严格结合每位名士自身的 6 维角色配置、用户身份配置库设定、开启的世界书条目、该物体的属性情况，以及每位名士与用户在传讯中的近 50 条上下文，分别为每一位造访名士推演当日与该物体的接触状态。",
      "严禁使用任何 Emoji。必须严格输出合法 JSON 对象，字段如下（不要输出任何额外解释）：",
      "{",
      '  "daySummary": "20~55字当日街区总记，概括这一天该物体前发生的热闹或趣事",',
      '  "visitors": [',
      "    {",
      '      "charName": "名士姓名（必须与下方给定姓名一致）",',
      '      "timeSlot": "如：辰时初 / 午后 / 暮色时分",',
      '      "statusTitle": "6~14字状态头衔，如：猝不及防 · 拂袖避枝",',
      '      "moodTag": "2~4字情绪标签，如：啼笑皆非",',
      '      "stats": [',
      '        { "label": "3~4字指标1", "value": 0到100整数 },',
      '        { "label": "3~4字指标2", "value": 0到100整数 },',
      '        { "label": "3~4字指标3", "value": 0到100整数 }',
      "      ],",
      '      "sceneText": "55~115字实景微剧场描写，精准体现该物体的属性效果与该名士的动作神情",',
      '      "spokenLine": "1~2句贴合角色语言风格与传讯记忆的当下自然口语",',
      '      "thoughtAboutUser": "20~55字内心念头，自然呼应用户身份设定或传讯里的回忆"',
      "    }",
      "  ]",
      "}",
      "",
      "【一、物体属性与当日街区信息】",
      propLines.join("\n"),
      ctx.userPersonaText ? ("\n【二、用户身份配置库设定】\n" + ctx.userPersonaText) : "",
      ctx.worldBookText ? ("\n【三、开启的世界书条目】\n" + ctx.worldBookText) : "",
      "\n【四、当日随机造访的 " + (ctx.pickedChars ? ctx.pickedChars.length : 0) + " 位名士配置与各自近 50 条传讯上下文】\n" + charBlocks
    ].filter(Boolean).join("\n");

    var names = (ctx.pickedChars || []).map(function (c) { return c.name; }).join("、");
    var userPrompt = "请立即为日期「" + (ctx.dateStr || "今日") + "」造访「" + (prop.title || "该物体") + "」的 " + (ctx.pickedChars ? ctx.pickedChars.length : 0) + " 位名士（" + names + "）生成单日接触档案 JSON。";
    return { systemPrompt: systemPrompt, userPrompt: userPrompt };
  }

  function normalizeSingleVisitor(v, fallbackChar) {
    if (!v || typeof v !== "object") return null;
    var name = String(v.charName || v.name || (fallbackChar && fallbackChar.name) || "名士").trim();
    var title = String(v.statusTitle || v.title || "").trim();
    var scene = String(v.sceneText || v.scene || v.description || "").trim();
    var spoken = String(v.spokenLine || v.quote || v.dialogue || "").trim();
    var thought = String(v.thoughtAboutUser || v.thought || "").trim();
    if (!title && !scene && !spoken) return null;

    var rawStats = Array.isArray(v.stats) ? v.stats : [];
    var stats = [];
    for (var i = 0; i < rawStats.length && stats.length < 3; i++) {
      var st = rawStats[i];
      if (!st || typeof st !== "object") continue;
      var val = Math.round(Number(st.value));
      if (!isFinite(val)) val = 60;
      stats.push({
        label: String(st.label || st.name || ("指标" + (stats.length + 1))).trim().slice(0, 4),
        value: Math.max(0, Math.min(100, val))
      });
    }
    if (!stats.length) {
      stats = [
        { label: "戒备值", value: 45 },
        { label: "兴致值", value: 74 },
        { label: "从容度", value: 68 }
      ];
    }
    return {
      charId: (fallbackChar && fallbackChar.charId) || "",
      charName: name,
      timeSlot: String(v.timeSlot || "日间").trim().slice(0, 8),
      statusTitle: title || (name + " · 接触状态"),
      moodTag: String(v.moodTag || v.mood || "实景推演").trim().slice(0, 6),
      stats: stats,
      sceneText: scene || spoken,
      spokenLine: spoken,
      thoughtAboutUser: thought
    };
  }

  function normalizeDailyReport(obj, ctx) {
    if (!obj || typeof obj !== "object") return null;
    var rawList = Array.isArray(obj.visitors) ? obj.visitors : (Array.isArray(obj.items) ? obj.items : null);
    if (!rawList && (obj.statusTitle || obj.sceneText)) {
      rawList = [obj];
    }
    if (!Array.isArray(rawList) || !rawList.length) return null;

    var picked = (ctx && Array.isArray(ctx.pickedChars)) ? ctx.pickedChars : [];
    var visitors = [];
    for (var i = 0; i < rawList.length; i++) {
      var norm = normalizeSingleVisitor(rawList[i], picked[i] || null);
      if (norm) visitors.push(norm);
    }
    if (!visitors.length) return null;
    return {
      dateStr: (ctx && ctx.dateStr) || "",
      visitorCount: visitors.length,
      daySummary: String(obj.daySummary || obj.summary || ("当日共有 " + visitors.length + " 位名士行经此处。")).trim(),
      visitors: visitors
    };
  }

  function parseDailyEncounterResponse(rawText, ctx) {
    var text = String(rawText || "").trim();
    if (!text) return null;

    try {
      var d1 = normalizeDailyReport(JSON.parse(text), ctx);
      if (d1) return d1;
    } catch (_) {}

    try {
      var stripped = text.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();
      var start = stripped.indexOf("{");
      var end = stripped.lastIndexOf("}");
      if (start >= 0 && end > start) {
        var slice = stripped.slice(start, end + 1).replace(/,\s*([}\]])/g, "$1");
        var d2 = normalizeDailyReport(JSON.parse(slice), ctx);
        if (d2) return d2;
      }
    } catch (_) {}

    return null;
  }

  function buildQuietDayReport(dateStr, propConfig) {
    var title = (propConfig && propConfig.title) || "此物";
    var bh = (propConfig && propConfig.behavior) || "none";
    var quietDesc = bh === "strike"
      ? ("这一日街区风轻云淡，路过之人远远绕开「" + title + "」的三步之界，它独自晃了晃枝叶，竟一整日没逮着挨打的有缘人。")
      : ("这一日「" + title + "」静立街隅，日光与晚风轮番掠过，倒是一整日都未有传讯名士近前打扰，留得满院清静。");
    return {
      dateStr: dateStr || "",
      visitorCount: 0,
      daySummary: quietDesc,
      visitors: []
    };
  }

  // ===================== 5. 宿主 sendToLLM 双兼容调用（参数顺序：msgs, options, onSuccess, onError） =====================
  function callHostLLM(messages, options) {
    return new Promise(function (resolve) {
      if (typeof global.sendToLLM !== "function") {
        resolve("");
        return;
      }
      var settled = false;
      var finish = function (val) {
        if (settled) return;
        settled = true;
        resolve(val || "");
      };
      var timer = setTimeout(function () { finish(""); }, 120000);
      var onDone = function (res) {
        if (res === undefined || res === null || res === "") return;
        clearTimeout(timer);
        finish(res);
      };
      var onErr = function () {
        clearTimeout(timer);
        finish("");
      };
      try {
        var ret = global.sendToLLM(
          messages,
          options || { temperature: 0.85, max_tokens: 1400 },
          onDone,
          onErr
        );
        if (ret && typeof ret.then === "function") {
          ret.then(function (val) {
            if (val !== undefined && val !== null && val !== "") {
              onDone(val);
            }
          }, onErr);
        } else if (typeof ret === "string" && ret.trim()) {
          onDone(ret);
        }
      } catch (_) {
        onErr();
      }
    });
  }

  async function generateEncounterState(payload) {
    var p = payload && typeof payload === "object" ? payload : {};
    var dateStr = String(p.dateStr || "").trim() || new Date().toISOString().slice(0, 10);
    var propConfig = p.propConfig && typeof p.propConfig === "object" ? p.propConfig : {};

    var allChars = await loadAllValidCharacters();
    var sampled = sampleRandomCharacters(allChars, p.fallbackNpcNames || []);

    // 随机抽到 0 位名士：返回静谧无人日档案
    if (!sampled.length) {
      return {
        ok: true,
        data: buildQuietDayReport(dateStr, propConfig)
      };
    }

    // 为每位随机抽中的名士组装 6 维配置 + 各自近 50 条传讯上下文（按人数智能分配字数预算）
    var perCharBudget = Math.max(520, Math.floor(3400 / sampled.length));
    var pickedChars = [];
    for (var i = 0; i < sampled.length; i++) {
      var raw = sampled[i];
      var cid = raw.id != null ? String(raw.id) : "";
      var cname = String(raw.name || (raw.profile && raw.profile.name) || "名士").trim();
      var profileText = extractCharacterSixDim(raw, cname, cid);
      var chatSnippet = await readChatContext50(cid, cname, perCharBudget);
      pickedChars.push({
        charId: cid,
        name: cname,
        profileText: profileText,
        chatSnippet: chatSnippet
      });
    }

    var userPersonaText = readActiveUserPersonaText();
    var wbQuery = [
      propConfig.title || "",
      propConfig.description || "",
      pickedChars.map(function (c) { return c.name; }).join(" "),
      p.sceneLabel || ""
    ].filter(Boolean).join(" ");
    var worldBookText = await readEnabledWorldBookText(wbQuery);

    var ctx = {
      dateStr: dateStr,
      propConfig: propConfig,
      sceneLabel: p.sceneLabel || "江南青瓷街区",
      dayLogsText: String(p.dayLogsText || ""),
      userPersonaText: userPersonaText,
      worldBookText: worldBookText,
      pickedChars: pickedChars
    };

    var built = buildDailyEncounterPrompt(ctx);
    var reply = await callHostLLM(
      [
        { role: "system", content: built.systemPrompt },
        { role: "user", content: built.userPrompt }
      ],
      { temperature: 0.85, max_tokens: Math.min(2200, 420 * pickedChars.length + 260) }
    );

    var rawStr = "";
    if (typeof reply === "string") {
      rawStr = reply;
    } else if (reply && typeof reply === "object") {
      rawStr =
        reply.content ||
        reply.text ||
        (reply.choices && reply.choices[0] && reply.choices[0].message && reply.choices[0].message.content) ||
        "";
    }

    var parsed = parseDailyEncounterResponse(rawStr, ctx);
    if (!parsed) {
      return { ok: false, data: null };
    }
    return { ok: true, data: parsed };
  }

  return {
    CHAT_HISTORY_LIMIT: CHAT_HISTORY_LIMIT,
    extractCharacterSixDim: extractCharacterSixDim,
    sampleRandomCharacters: sampleRandomCharacters,
    cleanChatMessagesToSnippet: cleanChatMessagesToSnippet,
    buildDailyEncounterPrompt: buildDailyEncounterPrompt,
    parseDailyEncounterResponse: parseDailyEncounterResponse,
    buildQuietDayReport: buildQuietDayReport,
    generateEncounterState: generateEncounterState
  };
});

