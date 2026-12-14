/**
 * Milvus/best_debater_engine.js
 * 「游戏 · 最佳辩手」独立模块化引擎
 *
 * 核心能力：
 * 1. 1:1 复刻图1 左侧弧形旋转卡轮（支持上下拖拽、鼠标滚轮与点击旋正）
 * 2. 10 套詹青云/庞颖风格经典思辨辩题
 * 3. 双模式简约大气辩论场：
 *    - 名士互辩（1v1 / 2v2，用户当评委，支持评委插话追问与 BBKing 终审颁奖）
 *    - 双人亲战（用户 vs 名士 1v1 互辩）
 * 4. 精准上下文注入（角色完整配置 + 世界书 + 群聊近30条 / 私聊30~50条 + 记忆胶囊 + 用户身份库）
 * 5. 专属 IndexedDB（milvus_best_debater_idb）实时持久化 + 原生 Canvas 报刊战报长图导出
 * 6. 全程零 Emoji（手绘极简矢量 SVG），严格遵循 han-avatar-delivery 单人名士筛选规范
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(root);
  } else {
    root.BestDebaterEngine = factory(root);
  }
})(typeof window !== "undefined" ? window : globalThis, function (global) {
  "use strict";

  var DB_NAME = "milvus_best_debater_idb";
  var DB_VERSION = 2;
  var STORE_DEBATES = "debates";
  var STORE_CUSTOM_TOPICS = "custom_topics";

  var CUSTOM_PALETTES = [
    { bg: "#4B3629", fg: "#F7F1E8", sub: "#D2C0B2", accent: "#E6C9A8", border: "#664C3B" },
    { bg: "#26343B", fg: "#F0F4F6", sub: "#A6BAC4", accent: "#D0E0E8", border: "#3B4E57" },
    { bg: "#EBE6DC", fg: "#23211E", sub: "#766F64", accent: "#7A6348", border: "#D5CEC0" },
    { bg: "#2B2733", fg: "#F3F1F7", sub: "#B5AEC2", accent: "#DDD5EB", border: "#423C4E" }
  ];

  var DEBATE_STAGES = ["立论陈词", "交叉驳论", "自由交锋", "总结陈词"];

  // ==================== 1. 10 套预制经典思辨辩题（图1 高级编辑部色盘） ====================
  var DEBATE_TOPICS = [
    {
      id: "deb_true_love_lie",
      code: "01",
      title: "真爱是不是谎言",
      tagline: "当浪漫叙事遭遇理性解构，我们信奉的是爱本身，还是被美化的幻觉？",
      proStance: "真爱本质上是人类对抗孤独编织的动人谎言",
      conStance: "真爱并非谎言，是超越利弊算计的真实交付",
      palette: { bg: "#5B3221", fg: "#F6EFE7", sub: "#D8BFB0", accent: "#E4C5A8", border: "#744430" }
    },
    {
      id: "deb_ai_lover_memory",
      code: "02",
      title: "爱人离世，你会把TA的记忆交给AI吗",
      tagline: "如果数字永生能让思念有回响，拒绝放手究竟是深情还是执念？",
      proStance: "会，让爱意与声音在另一个维度延续陪伴",
      conStance: "不会，体面告别与不可替代的残缺才是爱的尊严",
      palette: { bg: "#EFECE6", fg: "#23211E", sub: "#756F65", accent: "#8C7458", border: "#DCD6CA" }
    },
    {
      id: "deb_brief_company",
      code: "03",
      title: "短暂的陪伴是恩赐还是惩罚",
      tagline: "明知终有一别，那段炽热而短暂的同行究竟照亮了余生，还是拉长了黑夜？",
      proStance: "是恩赐，曾被真诚照亮过便足以抵御往后长夜",
      conStance: "是惩罚，习惯了失而复得般的温暖再坠入孤寂更痛",
      palette: { bg: "#1A1B1E", fg: "#F3F1EC", sub: "#9E9B95", accent: "#C9B38C", border: "#2F3136" }
    },
    {
      id: "deb_erase_sadness_pill",
      code: "04",
      title: "人类要不要发明“消除悲伤的药”",
      tagline: "当情绪可以被精准修剪，没有眼泪的世界是乌托邦还是精神荒漠？",
      proStance: "要发明，免除无意义的煎熬与创伤是文明的善意",
      conStance: "不要发明，悲伤是衡量幸福深度与共情能力的刻度",
      palette: { bg: "#1E352B", fg: "#EFF4F0", sub: "#A3B8AE", accent: "#CFE0D6", border: "#2E4D40" }
    },
    {
      id: "deb_bright_moon_pain",
      code: "05",
      title: "恨明月高悬，“不独照我”还是“独不照我”更痛",
      tagline: "偏爱落空的失落，与被整个世界遗忘的孤绝，哪一种更锥心刺骨？",
      proStance: "“不独照我”更痛，最怕视若珍宝的偏爱沦为普度众生",
      conStance: "“独不照我”更痛，众人皆沐清辉唯我置身寒夜",
      palette: { bg: "#2E3338", fg: "#F2F4F6", sub: "#A3ACB5", accent: "#D1D8DF", border: "#424850" }
    },
    {
      id: "deb_beauty_freedom",
      code: "06",
      title: "爱美之于现代人，是自由还是不自由",
      tagline: "镜前的精致装扮，究竟是取悦自我的铠甲，还是无形凝视编织的牢笼？",
      proStance: "是自由，主动定义审美与悦己表达是现代人的权利",
      conStance: "是不自由，当容貌与评价体系绑定，选择便成了规训",
      palette: { bg: "#6A3E2E", fg: "#FAF2EB", sub: "#DFC4B7", accent: "#F0D5C2", border: "#84503D" }
    },
    {
      id: "deb_birth_lottery",
      code: "07",
      title: "无法选择自己的出生，是幸运还是不幸",
      tagline: "如果人生开局是一场无法重抽的盲盒，未知本身究竟偏向温柔还是残酷？",
      proStance: "是幸运，未知与不可控让每段生命都拥有破局的尊严",
      conStance: "是不幸，命运在个人尚未发声前便已写下悬殊的起点",
      palette: { bg: "#E7E2D8", fg: "#252320", sub: "#746D63", accent: "#6E5A43", border: "#D3CBBF" }
    },
    {
      id: "deb_contentment_attitude",
      code: "08",
      title: "知足常乐是积极还是消极的生活态度",
      tagline: "在无限内卷的时代，懂得停下来欣赏手中所有，是清醒还是妥协？",
      proStance: "是积极，看清边界后与自我和解、稳住内核的大智慧",
      conStance: "是消极，容易沦为停止向上生长与安于现状的温柔借口",
      palette: { bg: "#20242A", fg: "#F3F4F6", sub: "#9CA3AF", accent: "#D6C5A7", border: "#343A43" }
    },
    {
      id: "deb_cold_vs_irritable",
      code: "09",
      title: "冷漠的爱人与暴躁的爱人，谁更难忍受",
      tagline: "在亲密关系里，零下十度的沉默冰窖与骤雨惊雷的失控风暴，何者更致命？",
      proStance: "冷漠更难忍受，钝刀割肉的无声忽视会彻底耗尽爱意",
      conStance: "暴躁更难忍受，情绪风暴带来的恐惧与撕裂难以愈合",
      palette: { bg: "#243B35", fg: "#EFF5F2", sub: "#A3BCB4", accent: "#D5E5DF", border: "#35534B" }
    },
    {
      id: "deb_see_life_ending",
      code: "10",
      title: "如果能提前看到人生的结局，你要不要看",
      tagline: "面对命运提前递来的终章剧透，你是选择心中有数，还是留住未知的震撼？",
      proStance: "要看，手握终局坐标才能更从容地珍惜过程与重要之人",
      conStance: "不要看，正因结局未定，此刻的每一次选择才闪闪发光",
      palette: { bg: "#3B3530", fg: "#F5F1EB", sub: "#BDB4A9", accent: "#E3D4BF", border: "#524A43" }
    }
  ];

  // ==================== 2. 专属 IndexedDB（milvus_best_debater_idb） ====================
  function openDebateDB() {
    return new Promise(function (resolve, reject) {
      if (typeof indexedDB === "undefined") {
        reject(new Error("当前环境不支持 IndexedDB"));
        return;
      }
      var req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = function (e) {
        var db = e.target.result;
        if (!db.objectStoreNames.contains(STORE_DEBATES)) {
          db.createObjectStore(STORE_DEBATES, { keyPath: "id" });
        }
        if (!db.objectStoreNames.contains(STORE_CUSTOM_TOPICS)) {
          db.createObjectStore(STORE_CUSTOM_TOPICS, { keyPath: "id" });
        }
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error || new Error("打开最佳辩手数据库失败")); };
    });
  }

  async function loadAllDebates() {
    try {
      var db = await openDebateDB();
      return await new Promise(function (resolve) {
        var tx = db.transaction(STORE_DEBATES, "readonly");
        var req = tx.objectStore(STORE_DEBATES).getAll();
        req.onsuccess = function () {
          var arr = Array.isArray(req.result) ? req.result : [];
          arr.sort(function (a, b) { return (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0); });
          resolve(arr);
        };
        req.onerror = function () { resolve([]); };
      });
    } catch (e) {
      return [];
    }
  }

  async function saveDebateRecord(record) {
    if (!record || !record.id) return false;
    try {
      var db = await openDebateDB();
      return await new Promise(function (resolve) {
        var tx = db.transaction(STORE_DEBATES, "readwrite");
        var req = tx.objectStore(STORE_DEBATES).put(record);
        req.onsuccess = function () { resolve(true); };
        req.onerror = function () { resolve(false); };
      });
    } catch (e) {
      return false;
    }
  }

  async function deleteDebateRecord(recordId) {
    try {
      var db = await openDebateDB();
      return await new Promise(function (resolve) {
        var tx = db.transaction(STORE_DEBATES, "readwrite");
        var req = tx.objectStore(STORE_DEBATES).delete(recordId);
        req.onsuccess = function () { resolve(true); };
        req.onerror = function () { resolve(false); };
      });
    } catch (e) {
      return false;
    }
  }

  async function loadCustomTopics() {
    try {
      var db = await openDebateDB();
      if (!db.objectStoreNames.contains(STORE_CUSTOM_TOPICS)) return [];
      return await new Promise(function (resolve) {
        var tx = db.transaction(STORE_CUSTOM_TOPICS, "readonly");
        var req = tx.objectStore(STORE_CUSTOM_TOPICS).getAll();
        req.onsuccess = function () {
          var arr = Array.isArray(req.result) ? req.result : [];
          arr.sort(function (a, b) { return (a.createdAt || 0) - (b.createdAt || 0); });
          resolve(arr);
        };
        req.onerror = function () { resolve([]); };
      });
    } catch (e) {
      return [];
    }
  }

  async function saveCustomTopic(topic) {
    if (!topic || !topic.id) return false;
    try {
      var db = await openDebateDB();
      if (!db.objectStoreNames.contains(STORE_CUSTOM_TOPICS)) return false;
      return await new Promise(function (resolve) {
        var tx = db.transaction(STORE_CUSTOM_TOPICS, "readwrite");
        var req = tx.objectStore(STORE_CUSTOM_TOPICS).put(topic);
        req.onsuccess = function () { resolve(true); };
        req.onerror = function () { resolve(false); };
      });
    } catch (e) {
      return false;
    }
  }

  async function deleteCustomTopic(topicId) {
    try {
      var db = await openDebateDB();
      if (!db.objectStoreNames.contains(STORE_CUSTOM_TOPICS)) return false;
      return await new Promise(function (resolve) {
        var tx = db.transaction(STORE_CUSTOM_TOPICS, "readwrite");
        var req = tx.objectStore(STORE_CUSTOM_TOPICS).delete(topicId);
        req.onsuccess = function () { resolve(true); };
        req.onerror = function () { resolve(false); };
      });
    } catch (e) {
      return false;
    }
  }

  function buildCustomTopicRecord(opts) {
    var o = opts || {};
    var now = Number(o.createdAt) || Date.now();
    var isCharCreated = Boolean(o.isCharCreated);
    var creatorName = String(o.creatorName || "我").trim().slice(0, 20);
    var title = String(o.title || "").trim().slice(0, 36);
    var proStance = String(o.proStance || "").trim().slice(0, 60);
    var conStance = String(o.conStance || "").trim().slice(0, 60);
    var tagline = String(o.tagline || "").trim().slice(0, 80) ||
      (isCharCreated ? ("由 " + creatorName + " 亲笔拟定的思辨辩题") : ("由 " + creatorName + " 发起的自定义辩题"));
    var pal = CUSTOM_PALETTES[now % CUSTOM_PALETTES.length];
    return {
      id: o.id || ("custom_deb_" + now + "_" + Math.random().toString(36).slice(2, 6)),
      code: isCharCreated ? "名士" : "自建",
      title: title || "自定义思辨辩题",
      tagline: tagline,
      proStance: proStance || "正方支持该观点",
      conStance: conStance || "反方反对该观点",
      creatorName: creatorName,
      isCustom: true,
      palette: o.palette || pal,
      createdAt: now
    };
  }

  function buildCharCreateTopicPrompt(ctx) {
    var creatorChar = ctx.creatorChar;
    var myPersona = ctx.myPersona;
    var hint = String(ctx.topicHint || "").trim();
    var worldContext = ctx.worldContext || "";
    var memoryContext = ctx.memoryContext || "";
    var privateContext = ctx.privateContext || "";
    var creatorName = (creatorChar && creatorChar.name) || "名士";
    var userName = (creatorChar && creatorChar.profile && creatorChar.profile.userNickname) || (myPersona && myPersona.name) || "用户";

    var sysPrompt = "你现在完全化身角色【" + creatorName + "】，正受邀为一场顶级华语思辨辩论赛（类似詹青云、庞颖所在的辩论赛）亲自拟定一道极具交锋感、正反双方势均力敌的辩题。这道题既要有哲学/情感/人性深度，又要带点你自身的性格底色、私心或与【" + userName + "】相关的隐秘共鸣。必须严格输出纯 JSON 对象。";

    var blocks = [];
    blocks.push(formatCharacterProfile(creatorChar, "出题名士完整配置"));
    var uLines = ["【参考对象：用户身份配置】", "- 称呼：" + userName];
    if (myPersona) {
      if (myPersona.name) uLines.push("- 身份名：" + myPersona.name);
      if (myPersona.personality) uLines.push("- 性格设定：" + myPersona.personality);
      if (myPersona.background) uLines.push("- 身份背景：" + myPersona.background);
    }
    blocks.push(uLines.join("\n"));
    if (worldContext && String(worldContext).trim()) {
      blocks.push("【已开启的世界书设定】\n" + String(worldContext).trim().slice(0, 1800));
    }
    if (memoryContext) blocks.push("【记忆胶囊】\n" + memoryContext);
    if (privateContext) blocks.push("【传讯私聊近期互动上下文】\n" + privateContext);

    blocks.push([
      "【出题任务】",
      "- 出题方向：" + (hint || "完全由你按自身性格与你们的过往自由发挥，拟一道最想看大家激烈交锋的辩题"),
      "- 必须严格输出纯 JSON 对象，不要包裹 ```json，直接以 { 开头、} 结尾：",
      '{ "title": "辩题标题（10~24字，带思辨张力）", "proStance": "正方清晰持方（12~34字）", "conStance": "反方清晰持方（12~34字）", "tagline": "一句带本人语气的思辨导语（16~45字）" }'
    ].join("\n"));

    return { sysPrompt: sysPrompt, userPrompt: blocks.join("\n\n") };
  }

  function parseCharTopicJson(reply, fallbackCreator) {
    var raw = String(reply || "").replace(/```json|```/gi, "").trim();
    var tryParse = function (s) {
      if (!s) return null;
      try { return JSON.parse(s); } catch (e) { return null; }
    };
    var obj = tryParse(raw);
    if (!obj) {
      var m = raw.match(/\{[\s\S]*\}/);
      if (m) {
        var cleaned = m[0].replace(/,\s*([}\]])/g, "$1");
        while (cleaned.length > 2 && !obj) {
          obj = tryParse(cleaned);
          if (obj) break;
          if (cleaned.charAt(cleaned.length - 1) === "}") cleaned = cleaned.slice(0, -1).trim();
          else break;
        }
      }
    }
    var pickField = function (key) {
      if (obj && typeof obj[key] === "string" && obj[key].trim()) return obj[key].trim();
      var re = new RegExp('"' + key + '"\\s*:\\s*"((?:[^"\\\\]|\\\\.)*)"');
      var mt = raw.match(re);
      return mt ? mt[1].replace(/\\"/g, '"').trim() : "";
    };
    return {
      title: pickField("title") || ((fallbackCreator || "名士") + "的思辨考题"),
      proStance: pickField("proStance") || "正方：支持此观点的核心价值",
      conStance: pickField("conStance") || "反方：质疑此观点的隐性代价",
      tagline: pickField("tagline") || ("由 " + (fallbackCreator || "名士") + " 亲笔拟定")
    };
  }

  async function generateTopicByCharAI(opts) {
    var creatorChar = opts.creatorChar;
    var myPersona = opts.myPersona;
    var topicHint = opts.topicHint || "";
    var onProgress = opts.onProgress;

    if (onProgress) onProgress("正在采集 " + creatorChar.name + " 的人设与记忆...");
    var worldContext = await collectEnabledWorldBookContext();
    var memoryContext = await collectMemoryCapsules(creatorChar);
    var pMsgs = await safeGetChatMessages(creatorChar.id);
    var uName = (creatorChar.profile && creatorChar.profile.userNickname) || (myPersona && myPersona.name) || "用户";
    var privateContext = formatRecentMessages(pMsgs, creatorChar.name, uName, 30);

    if (onProgress) onProgress(creatorChar.name + " 正在拟定思辨辩题...");
    var built = buildCharCreateTopicPrompt({
      creatorChar: creatorChar,
      myPersona: myPersona,
      topicHint: topicHint,
      worldContext: worldContext,
      memoryContext: memoryContext,
      privateContext: privateContext
    });
    var reply = await callLLMJson(built.sysPrompt, built.userPrompt);
    return parseCharTopicJson(reply, creatorChar.name);
  }

  // ==================== 3. han-avatar-delivery 单人名士筛选 & 上下文采集 ====================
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

  function isGroupRecord(c) {
    if (!c || typeof c !== "object") return false;
    var id = String(c.id == null ? "" : c.id);
    return Boolean(c.isGroup || c.type === "group" || id.indexOf("group") === 0 || Array.isArray(c.members) || (c.profile && Array.isArray(c.profile.members)));
  }

  function getActiveUserPersona() {
    try {
      var list = JSON.parse(global.localStorage.getItem("user_personas") || "[]");
      var aid = global.localStorage.getItem("active_persona_id");
      if (aid && Array.isArray(list)) {
        return list.find(function (p) { return p && p.id == aid; }) || null;
      }
    } catch (e) {}
    return null;
  }

  async function safeGetChatMessages(chatId) {
    if (!global.chatHistoryStore || typeof global.chatHistoryStore.getMessages !== "function") return [];
    var candidates = [chatId];
    var s = String(chatId);
    if (candidates.indexOf(s) === -1) candidates.push(s);
    if (/^\d+$/.test(s)) {
      var n = Number(s);
      if (candidates.indexOf(n) === -1) candidates.push(n);
    }
    for (var i = 0; i < candidates.length; i++) {
      try {
        var msgs = await global.chatHistoryStore.getMessages(candidates[i]);
        if (Array.isArray(msgs) && msgs.length > 0) return msgs;
        if (msgs && Array.isArray(msgs.messages) && msgs.messages.length > 0) return msgs.messages;
      } catch (e) {}
    }
    return [];
  }

  function formatRecentMessages(msgs, charName, userName, limit) {
    if (!Array.isArray(msgs) || msgs.length === 0) return "";
    var valid = msgs.filter(function (m) {
      return m && !m.recalled && !m.tap && typeof m.text === "string" && m.text.trim();
    });
    var slice = valid.slice(-(limit || 30));
    return slice.map(function (m) {
      var sender = m.type === "narration"
        ? "旁白"
        : m.isMe
          ? (userName || "用户")
          : (m.sender || charName || "对方");
      var clean = m.text.replace(/\[发表情\s*[:：][^\]]+\]/g, "").trim().slice(0, 140);
      return sender + "：" + clean;
    }).join("\n");
  }

  async function collectEnabledWorldBookContext() {
    var worldContext = "";
    if (typeof global.getWorldBookContext === "function") {
      try { worldContext = await global.getWorldBookContext(); } catch (e) {}
    }
    if (worldContext && String(worldContext).trim()) return String(worldContext).trim();
    try {
      if (global.worldBookStore && typeof global.worldBookStore.getData === "function") {
        var wbData = await global.worldBookStore.getData();
        var entries = Array.isArray(wbData) ? wbData : (wbData && Array.isArray(wbData.entries) ? wbData.entries : []);
        var enabled = entries.filter(function (it) {
          return it && it.enabled !== false && it.isEnabled !== false && (it.content || it.text);
        });
        if (enabled.length > 0) {
          return enabled.slice(0, 12).map(function (it) {
            var title = it.title || it.name || it.key || "条目";
            return "「" + title + "」" + String(it.content || it.text || "").trim().slice(0, 220);
          }).join("\n");
        }
      }
    } catch (e) {}
    return "";
  }

  function memberMatchesChar(m, charIdStr, charName) {
    if (m == null) return false;
    if (typeof m === "string" || typeof m === "number") {
      var s = String(m).trim();
      return (charIdStr && s === charIdStr) || (charName && s === charName);
    }
    if (typeof m === "object") {
      var mid = m.id != null ? String(m.id).trim() : "";
      var mname = String(m.name || m.nickname || (m.profile && m.profile.name) || "").trim();
      return (charIdStr && mid === charIdStr) || (charName && mname === charName);
    }
    return false;
  }

  async function collectMultiCharGroupContext(speakerChar, otherChars, allRawChats, limit) {
    var maxLines = limit || 30;
    var groups = (allRawChats || []).filter(isGroupRecord);
    var spId = String(speakerChar && speakerChar.id != null ? speakerChar.id : "").trim();
    var spName = String(speakerChar && speakerChar.name || "").trim();
    var others = Array.isArray(otherChars) ? otherChars.filter(Boolean) : [];
    var tier1 = [];
    var tier2 = [];

    for (var i = 0; i < groups.length; i++) {
      var g = groups[i];
      var mems = (g.profile && Array.isArray(g.profile.members)) ? g.profile.members : (Array.isArray(g.members) ? g.members : []);
      var hasSpeaker = mems.some(function (m) { return memberMatchesChar(m, spId, spName); });
      var gMsgs = await safeGetChatMessages(g.id);
      if (!gMsgs || gMsgs.length === 0) continue;
      if (!hasSpeaker && spName) {
        hasSpeaker = gMsgs.some(function (msg) {
          return msg && (String(msg.sender || "").trim() === spName || String(msg.senderId || "") === spId);
        });
      }
      if (!hasSpeaker) continue;
      var hasOther = others.some(function (oc) {
        var oId = String(oc.id != null ? oc.id : "").trim();
        var oName = String(oc.name || "").trim();
        return mems.some(function (m) { return memberMatchesChar(m, oId, oName); });
      });
      var entry = { name: g.name || "传讯群聊", msgs: gMsgs };
      if (hasOther) tier1.push(entry);
      else tier2.push(entry);
    }

    var ordered = tier1.concat(tier2);
    var collected = [];
    var remaining = maxLines;
    for (var j = 0; j < ordered.length && remaining > 0; j++) {
      var take = ordered.length === 1 ? remaining : Math.min(remaining, Math.max(8, Math.ceil(maxLines / ordered.length)));
      var formatted = formatRecentMessages(ordered[j].msgs, ordered[j].name, "用户", take);
      if (formatted) {
        collected.push("【群聊：" + ordered[j].name + "】\n" + formatted);
        remaining -= formatted.split("\n").length;
      }
    }
    return collected.join("\n\n").slice(-3200);
  }

  async function collectMemoryCapsules(charData) {
    if (!charData) return "";
    var cid = String(charData.id != null ? charData.id : "").trim();
    var parts = [];
    try {
      if (global.CompanionMemoryEngine && typeof global.CompanionMemoryEngine.getCapsules === "function" && cid) {
        var caps = await global.CompanionMemoryEngine.getCapsules(cid);
        if (Array.isArray(caps) && caps.length > 0) {
          var pinned = caps.filter(function (c) { return c && c.pinned === true; });
          var normal = caps.filter(function (c) { return c && !c.pinned; }).slice(0, 6);
          var picked = pinned.concat(normal);
          var capText = picked.map(function (c) {
            return (c.title ? ("「" + c.title + "」") : "") + String(c.summary || c.content || c.text || "").trim();
          }).filter(Boolean).join("\n");
          if (capText) parts.push(capText);
        }
        if (typeof global.CompanionMemoryEngine.dbGetAllByChar === "function" && global.CompanionMemoryEngine.STORE_SUMMARIES) {
          var sums = await global.CompanionMemoryEngine.dbGetAllByChar(global.CompanionMemoryEngine.STORE_SUMMARIES, cid);
          if (Array.isArray(sums) && sums.length > 0) {
            var sumText = sums.filter(function (s) { return s && !s.archived; }).slice(-3).map(function (s) {
              return (s.dateKey ? (s.dateKey + "：") : "") + String(s.summary || s.content || "").trim();
            }).filter(Boolean).join("\n");
            if (sumText) parts.push(sumText);
          }
        }
      }
    } catch (e) {}
    return parts.join("\n").slice(0, 1800);
  }

  function collectForumPostContext(topic, speakerChar, maxPosts) {
    var limit = maxPosts || 4;
    if (!global.localStorage) return "";
    try {
      var seen = {};
      var allPosts = [];
      for (var i = 0; i < global.localStorage.length; i++) {
        var key = global.localStorage.key(i);
        if (!key || key.indexOf("area_content_") !== 0) continue;
        var raw = global.localStorage.getItem(key);
        if (!raw) continue;
        var parsed = null;
        try { parsed = JSON.parse(raw); } catch (_) { parsed = null; }
        var items = parsed && Array.isArray(parsed.items) ? parsed.items : [];
        for (var j = 0; j < items.length; j++) {
          var it = items[j];
          if (!it || !it.title) continue;
          var pid = String(it.id != null ? it.id : it.title);
          if (seen[pid]) continue;
          seen[pid] = true;
          var author = String(it.author || it.userName || it.nickname || it.poster || it.creator || "论坛匿名楼主").trim();
          var content = String(it.content || it.body || it.summary || "").trim();
          var commentList = [];
          try {
            var cRaw = global.localStorage.getItem("post_comments_" + pid);
            if (cRaw) {
              var cArr = JSON.parse(cRaw);
              if (Array.isArray(cArr)) commentList = cArr;
            }
          } catch (_) {}
          if (commentList.length === 0 && Array.isArray(it.commentList)) {
            commentList = it.commentList;
          }
          allPosts.push({
            id: pid,
            areaName: (parsed && (parsed.areaName || parsed.title || parsed.name)) || "",
            author: author,
            title: String(it.title || "").trim(),
            content: content,
            likes: Number(it.likes || 0),
            commentsCount: Number(it.comments || commentList.length || 0),
            commentList: commentList
          });
        }
      }
      if (allPosts.length === 0) return "";

      var topicWords = String((topic && topic.title) || "").replace(/[《》？?！!，,。.\s]/g, "");
      var spName = String((speakerChar && speakerChar.name) || "").trim();

      allPosts.sort(function (a, b) {
        var scoreOf = function (p) {
          var blob = p.title + " " + p.content + " " + p.author;
          var s = (p.likes || 0) + (p.commentsCount || 0) * 2 + (p.commentList.length > 0 ? 15 : 0);
          if (spName && blob.indexOf(spName) !== -1) s += 80;
          for (var k = 0; k < topicWords.length - 1; k += 2) {
            var bi = topicWords.slice(k, k + 2);
            if (bi.length === 2 && blob.indexOf(bi) !== -1) s += 35;
          }
          return s;
        };
        return scoreOf(b) - scoreOf(a);
      });

      var picked = allPosts.slice(0, limit);
      return picked.map(function (p, idx) {
        var lines = [
          (idx + 1) + ". 《" + p.title.slice(0, 48) + "》（发帖人：" + p.author + (p.areaName ? (" · 板块：" + p.areaName) : "") + "）"
        ];
        if (p.content) lines.push("   内容详情：" + p.content.replace(/\s+/g, " ").slice(0, 180));
        var topComments = (p.commentList || []).filter(function (c) {
          return c && (c.text || c.content);
        }).slice(0, 5);
        if (topComments.length > 0) {
          lines.push("   精选评论：");
          topComments.forEach(function (c) {
            var cname = String(c.author || c.userName || c.name || c.nickname || "网友").trim();
            var ctxt = String(c.text || c.content || "").replace(/\s+/g, " ").trim().slice(0, 90);
            if (ctxt) lines.push("   - " + cname + "：" + ctxt);
          });
        }
        return lines.join("\n");
      }).join("\n\n").slice(0, 1800);
    } catch (e) {
      return "";
    }
  }

  function formatCharacterProfile(c, label) {
    if (!c) return "";
    var p = c.profile || {};
    var mbti = p.mbti || c.mbti || "";
    var zodiac = p.constellation || p.zodiac || p.starSign || c.constellation || c.zodiac || "";
    var style = p.style || p.languageStyle || p.speakingStyle || p.tone || c.style || c.languageStyle || "";
    var personality = p.personality || p.traits || p.persona || c.personality || c.traits || "";
    var background = p.background || p.bio || p.setting || p.story || c.background || c.bio || "";
    var lines = [
      "【" + (label || "角色配置") + "】",
      "- 角色姓名和ID：" + (c.name || p.name || "未命名") + "（ID: " + (c.id !== undefined ? c.id : "未知") + "）",
      "- MBTI 性格类型：" + (mbti || "未特别指定（请结合性格与背景保持一致）"),
      "- 星座：" + (zodiac || "未特别指定"),
      "- 语言风格：" + (style || "自然贴合角色口吻"),
      "- 性格特点：" + (personality || "请保持角色鲜明个性"),
      "- 个人背景：" + (background || "请结合角色身份与过往经历")
    ];
    return lines.join("\n");
  }

  // ==================== 4. 辩论 Prompt 引擎与 4 级容错解析 ====================
  function getStageLabelByTurnCount(turnCount) {
    if (turnCount < 2) return DEBATE_STAGES[0];
    if (turnCount < 4) return DEBATE_STAGES[1];
    if (turnCount < 8) return DEBATE_STAGES[2];
    return DEBATE_STAGES[3];
  }

  function formatDebateHistoryWindow(turns) {
    var list = Array.isArray(turns) ? turns : [];
    if (list.length === 0) return "（尚无发言，由你率先开篇立论）";
    var selected = [];
    if (list.length <= 9) {
      selected = list;
    } else {
      // 保留前 2 条开场立论 + 最近 7 条交锋
      selected = list.slice(0, 2).concat([{ isEllipsis: true }]).concat(list.slice(-7));
    }
    return selected.map(function (t) {
      if (t.isEllipsis) return "...（中段交锋略）...";
      if (t.side === "judge") {
        return "[评委插话追问]：" + t.speech;
      }
      var sideTag = t.side === "pro" ? "正方" : "反方";
      return "[" + sideTag + " · " + t.speakerName + "（" + (t.stage || "交锋") + "）]" +
        (t.quote ? " 金句：「" + t.quote + "」 " : " ") + t.speech;
    }).join("\n");
  }

  function buildDebateSpeechPrompt(ctx) {
    var speakerChar = ctx.speakerChar;
    var side = ctx.side; // "pro" | "con"
    var mode = ctx.mode; // "judge_watch" | "user_duel"
    var topic = ctx.topic;
    var stage = ctx.stage || "自由交锋";
    var otherChars = ctx.otherChars || [];
    var myPersona = ctx.myPersona;
    var worldContext = ctx.worldContext || "";
    var forumContext = ctx.forumContext || "";
    var groupContext = ctx.groupContext || "";
    var privateContext = ctx.privateContext || "";
    var memoryContext = ctx.memoryContext || "";
    var turns = ctx.turns || [];

    var speakerName = (speakerChar && speakerChar.name) || "辩手";
    var mySideLabel = side === "pro" ? "正方" : "反方";
    var myStance = side === "pro" ? topic.proStance : topic.conStance;
    var oppStance = side === "pro" ? topic.conStance : topic.proStance;
    var userName = (speakerChar && speakerChar.profile && speakerChar.profile.userNickname) || (myPersona && myPersona.name) || "用户";

    var sysPrompt = "你现在完全化身角色【" + speakerName + "】，正站在一场高水准思辨辩论赛的舞台上（风格接近詹青云、庞颖所在的华语顶级辩论赛：既有锋利的逻辑拆解、类比与价值升华，又必须 100% 紧扣你自身的六维角色配置——角色姓名和ID、MBTI思维习惯、星座特质、语言风格、性格特点与个人背景）。你代表【" + mySideLabel + "】，持方为「" + myStance + "」。当你举例子或借事说理时，必须优先从【已开启的世界书设定】、【论坛近期帖子（发帖人/内容详情/评论）】、【传讯中你与用户的近30条私聊】、【你在群聊里与他人的聊天条目】及【自身个人背景】中自然取材，严禁编造脱离世界观的泛泛假例子或使用AI论文八股腔。必须严格输出纯 JSON 对象。";

    var blocks = [];
    blocks.push([
      "【本场辩题与立场】",
      "- 辩题：《" + topic.title + "》",
      "- 我方立场（" + mySideLabel + "）：" + myStance,
      "- 对方立场：" + oppStance,
      "- 当前赛程环节：" + stage
    ].join("\n"));

    blocks.push(formatCharacterProfile(speakerChar, "你自身完整六维角色配置（立论与措辞必须严格遵循）"));

    var uLines = [mode === "user_duel" ? "【你的对手：用户身份配置】" : "【场下评委/观战用户身份配置】", "- 称呼：" + userName];
    if (myPersona) {
      if (myPersona.name) uLines.push("- 身份名：" + myPersona.name);
      if (myPersona.personality) uLines.push("- 性格设定：" + myPersona.personality);
      if (myPersona.background) uLines.push("- 身份背景：" + myPersona.background);
    }
    blocks.push(uLines.join("\n"));

    if (otherChars.length > 0) {
      var oppProfiles = otherChars.map(function (oc) {
        return formatCharacterProfile(oc, "同场其他辩手：" + oc.name);
      }).join("\n\n");
      blocks.push(oppProfiles);
    }

    if (worldContext && String(worldContext).trim()) {
      blocks.push("【已开启的世界书设定（举例与世界观依据）】\n" + String(worldContext).trim().slice(0, 2000));
    }

    if (forumContext && String(forumContext).trim()) {
      blocks.push("【论坛近期热帖与评论（含发帖人、内容详情与评论，可作为鲜活辩论例证）】\n" + String(forumContext).trim());
    }

    if (memoryContext) {
      blocks.push("【你的记忆胶囊】\n" + memoryContext);
    }

    if (privateContext) {
      blocks.push("【传讯中你与用户的近期私聊上下文（最多30条，可自然引用共同经历）】\n" + privateContext);
    }

    if (groupContext) {
      blocks.push("【你在传讯群聊里与他人的近期聊天条目（最多30条，可自然引用群内趣事与对话）】\n" + groupContext);
    }

    blocks.push("【本场已发生的辩论实录】\n" + formatDebateHistoryWindow(turns));

    blocks.push([
      "【本轮发言要求】",
      "1. 严格围绕你的六维角色配置（姓名/ID、MBTI 思维路径、星座特质、语言风格、性格特点、个人背景）展开立论与反驳，口吻必须一眼能认出是【" + speakerName + "】本人；",
      "2. 若上方已有对方发言或评委追问，务必先精准拆解对方的核心论点或漏洞，再推进我方立论；",
      "3. 辩论中若举例子、打比方或借事说理，请优先自然取材自【已开启的世界书】、【论坛帖子与评论（可提及发帖人、帖子内容或评论观点）】、【你与用户的近期传讯私聊】、【群聊里你与他人的聊天条目】或【自身个人背景】，只挑选最贴合本轮论点的 1~2 处自然化用，切忌生硬罗列，也不要编造毫无来由的“小明/小红”式假例子；",
      "4. 发言字数控制在 120~240 字，流畅口语化且富有思辨金句；",
      "5. 必须严格输出纯 JSON 对象，不要包裹 ```json，直接以 { 开头、} 结尾：",
      '{ "quote": "提炼本轮最具杀伤力的一句金句（12~28字）", "speech": "你的正式辩词正文" }'
    ].join("\n"));

    return {
      sysPrompt: sysPrompt,
      userPrompt: blocks.join("\n\n")
    };
  }

  function parseDebateSpeechJson(reply) {
    var raw = String(reply || "").replace(/```json|```/gi, "").trim();
    var tryParse = function (str) {
      if (!str) return null;
      try { return JSON.parse(str); } catch (e) { return null; }
    };

    var obj = tryParse(raw);
    if (!obj) {
      var mObj = raw.match(/\{[\s\S]*\}/);
      if (mObj) {
        var cleaned = mObj[0].replace(/,\s*([}\]])/g, "$1");
        while (cleaned.length > 2 && !obj) {
          obj = tryParse(cleaned);
          if (obj) break;
          if (cleaned.charAt(cleaned.length - 1) === "}") cleaned = cleaned.slice(0, -1).trim();
          else break;
        }
      }
    }

    var quote = (obj && typeof obj.quote === "string" && obj.quote.trim()) || "";
    var speech = (obj && typeof obj.speech === "string" && obj.speech.trim()) || "";

    if (!quote) {
      var mq = raw.match(/"quote"\s*:\s*"((?:[^"\\]|\\.)*)"/);
      if (mq) quote = mq[1].replace(/\\"/g, '"').replace(/\\n/g, " ").trim();
    }
    if (!speech) {
      var ms = raw.match(/"speech"\s*:\s*"((?:[^"\\]|\\.)*)"/);
      if (ms) speech = ms[1].replace(/\\"/g, '"').replace(/\\n/g, "\n").trim();
    }

    if (!speech) {
      speech = raw.replace(/^\{|\}$/g, "").trim();
    }
    if (!quote && speech) {
      var firstSent = speech.split(/[。！？!?]/)[0] || speech;
      quote = firstSent.trim().slice(0, 30);
    }

    return {
      quote: quote.slice(0, 42),
      speech: speech || "（沉思片刻，缓缓抬眸看向对面）"
    };
  }

  function buildPostMatchReactionPrompt(ctx) {
    var topic = ctx.topic;
    var winnerLabel = ctx.winnerLabel;
    var bbkingName = ctx.bbkingName;
    var judgeNote = ctx.judgeNote || "";
    var debaters = ctx.debaters || [];

    var sysPrompt = "你是一个精准的角色群像导演。辩论赛刚刚结束，评委宣布了结果。请让参战的每位角色各用一句极具个人特色的赛后感言回应评委与对手。必须严格输出纯 JSON。";
    var profiles = debaters.map(function (d) {
      return formatCharacterProfile(d.charObj, d.side === "pro" ? "正方辩手" : "反方辩手");
    }).join("\n\n");

    var userPrompt = [
      "【辩题】《" + topic.title + "》",
      "【终审结果】获胜方：" + winnerLabel + "；本场最佳辩手（BBKing）：" + (bbkingName || "无"),
      judgeNote ? ("【评委寄语】" + judgeNote) : "",
      profiles,
      '请严格输出纯 JSON：{ "reactions": [ { "name": "角色名", "line": "15~45字贴合人设的赛后感言" } ] }'
    ].filter(Boolean).join("\n\n");

    return { sysPrompt: sysPrompt, userPrompt: userPrompt };
  }

  function parseReactionsJson(reply, names) {
    var raw = String(reply || "").replace(/```json|```/gi, "").trim();
    var arr = null;
    try {
      var p = JSON.parse(raw);
      if (p && Array.isArray(p.reactions)) arr = p.reactions;
    } catch (e) {
      var fb = raw.indexOf("[");
      var lb = raw.lastIndexOf("]");
      if (fb !== -1 && lb > fb) {
        try { arr = JSON.parse(raw.slice(fb, lb + 1)); } catch (_) {}
      }
    }
    if (!Array.isArray(arr)) return [];
    return arr.map(function (it, idx) {
      return {
        name: String((it && it.name) || (names && names[idx]) || "辩手").trim(),
        line: String((it && (it.line || it.text)) || "").trim()
      };
    }).filter(function (x) { return Boolean(x.line); });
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
        function (err) { reject(new Error((err && err.message) || String(err || "AI 发言生成失败"))); }
      );
    });
  }

  async function generateDebaterTurn(opts) {
    var speakerChar = opts.speakerChar;
    var side = opts.side;
    var mode = opts.mode;
    var topic = opts.topic;
    var stage = opts.stage;
    var otherChars = opts.otherChars || [];
    var myPersona = opts.myPersona;
    var allRawChats = opts.allRawChats || [];
    var turns = opts.turns || [];

    var worldContext = await collectEnabledWorldBookContext();
    var forumContext = collectForumPostContext(topic, speakerChar, 4);
    var memoryContext = await collectMemoryCapsules(speakerChar);
    var pMsgs = await safeGetChatMessages(speakerChar.id);
    var uName = (speakerChar.profile && speakerChar.profile.userNickname) || (myPersona && myPersona.name) || "用户";
    var privateContext = formatRecentMessages(pMsgs, speakerChar.name, uName, 30);
    var groupContext = await collectMultiCharGroupContext(speakerChar, otherChars, allRawChats, 30);

    var built = buildDebateSpeechPrompt({
      speakerChar: speakerChar,
      side: side,
      mode: mode,
      topic: topic,
      stage: stage,
      otherChars: otherChars,
      myPersona: myPersona,
      worldContext: worldContext,
      forumContext: forumContext,
      groupContext: groupContext,
      privateContext: privateContext,
      memoryContext: memoryContext,
      turns: turns
    });

    var reply = await callLLMJson(built.sysPrompt, built.userPrompt);
    return parseDebateSpeechJson(reply);
  }

  // ==================== 5. 原生 Canvas 简约报刊风战报长图导出 ====================
  function wrapCanvasText(ctx, text, maxWidth) {
    var chars = String(text || "").split("");
    var lines = [];
    var cur = "";
    for (var i = 0; i < chars.length; i++) {
      if (chars[i] === "\n") {
        lines.push(cur);
        cur = "";
        continue;
      }
      var test = cur + chars[i];
      if (ctx.measureText(test).width > maxWidth && cur) {
        lines.push(cur);
        cur = chars[i];
      } else {
        cur = test;
      }
    }
    if (cur) lines.push(cur);
    return lines.length > 0 ? lines : [""];
  }

  function exportDebateReportToPng(record) {
    if (typeof document === "undefined" || !record) return;
    var W = 820;
    var padX = 52;
    var contentW = W - padX * 2;
    var tCanvas = document.createElement("canvas");
    var tctx = tCanvas.getContext("2d");

    var turns = Array.isArray(record.turns) ? record.turns : [];
    var layouts = [];
    var totalH = 260;

    for (var i = 0; i < turns.length; i++) {
      var t = turns[i];
      tctx.font = "italic 600 18px 'Noto Serif SC', 'Songti SC', serif";
      var qLines = t.quote ? wrapCanvasText(tctx, "「" + t.quote + "」", contentW - 36) : [];
      tctx.font = "400 18px 'Noto Serif SC', 'Songti SC', serif";
      var sLines = wrapCanvasText(tctx, t.speech || "", contentW - 32);
      var boxH = 54 + (qLines.length > 0 ? (qLines.length * 26 + 18) : 0) + sLines.length * 29 + 24;
      layouts.push({ turn: t, qLines: qLines, sLines: sLines, boxH: boxH });
      totalH += boxH + 18;
    }

    if (record.verdict) {
      totalH += 170;
    }
    totalH += 70;

    var canvas = document.createElement("canvas");
    canvas.width = W;
    canvas.height = totalH;
    var ctx = canvas.getContext("2d");

    ctx.fillStyle = "#F7F5F0";
    ctx.fillRect(0, 0, W, totalH);

    // 顶栏刊头
    ctx.fillStyle = "#8C8478";
    ctx.font = "600 14px 'Noto Serif SC', 'Songti SC', serif";
    ctx.textAlign = "center";
    ctx.fillText("BEST DEBATER · 思辨实录", W / 2, 48);

    ctx.fillStyle = "#211F1C";
    ctx.font = "700 28px 'Noto Serif SC', 'Songti SC', serif";
    ctx.fillText("《" + (record.topicTitle || "最佳辩手") + "》", W / 2, 92);

    // 正反立场栏
    ctx.fillStyle = "#EAE5DC";
    ctx.fillRect(padX, 118, contentW, 102);
    ctx.textAlign = "left";
    ctx.fillStyle = "#9E4738";
    ctx.font = "700 16px 'Noto Serif SC', 'Songti SC', serif";
    ctx.fillText("正方：" + (record.proStance || ""), padX + 18, 152);
    ctx.fillStyle = "#2B5B6C";
    ctx.fillText("反方：" + (record.conStance || ""), padX + 18, 194);

    var y = 248;
    for (var j = 0; j < layouts.length; j++) {
      var item = layouts[j];
      var tr = item.turn;
      var accentColor = tr.side === "pro" ? "#9E4738" : (tr.side === "con" ? "#2B5B6C" : "#6B5D45");

      ctx.fillStyle = "#FFFFFF";
      ctx.fillRect(padX, y, contentW, item.boxH);
      ctx.fillStyle = accentColor;
      ctx.fillRect(padX, y, 5, item.boxH);

      ctx.fillStyle = accentColor;
      ctx.font = "700 16px 'Noto Serif SC', 'Songti SC', serif";
      var sideName = tr.side === "pro" ? "正方" : (tr.side === "con" ? "反方" : "评委");
      ctx.fillText(sideName + " · " + (tr.speakerName || "") + (tr.stage ? "  [" + tr.stage + "]" : ""), padX + 20, y + 32);

      var curY = y + 60;
      if (item.qLines.length > 0) {
        ctx.fillStyle = "#574B3A";
        ctx.font = "italic 600 17px 'Noto Serif SC', 'Songti SC', serif";
        for (var ql = 0; ql < item.qLines.length; ql++) {
          ctx.fillText(item.qLines[ql], padX + 20, curY);
          curY += 26;
        }
        curY += 10;
      }

      ctx.fillStyle = "#35322E";
      ctx.font = "400 17px 'Noto Serif SC', 'Songti SC', serif";
      for (var sl = 0; sl < item.sLines.length; sl++) {
        ctx.fillText(item.sLines[sl], padX + 20, curY);
        curY += 29;
      }
      y += item.boxH + 18;
    }

    if (record.verdict) {
      ctx.fillStyle = "#23211E";
      ctx.fillRect(padX, y + 8, contentW, 134);
      ctx.fillStyle = "#E4C5A8";
      ctx.font = "700 20px 'Noto Serif SC', 'Songti SC', serif";
      ctx.textAlign = "center";
      ctx.fillText("终审裁决：" + (record.verdict.winnerLabel || "") + "   |   最佳辩手：" + (record.verdict.bbkingName || "—"), W / 2, y + 58);
      if (record.verdict.judgeNote) {
        ctx.fillStyle = "#DED8CE";
        ctx.font = "400 16px 'Noto Serif SC', 'Songti SC', serif";
        ctx.fillText("评委寄语：" + String(record.verdict.judgeNote).slice(0, 40), W / 2, y + 102);
      }
    }

    ctx.fillStyle = "#9C9488";
    ctx.font = "400 13px 'Noto Serif SC', 'Songti SC', serif";
    ctx.textAlign = "center";
    ctx.fillText("最佳辩手 · " + new Date(record.createdAt || Date.now()).toLocaleString(), W / 2, totalH - 26);

    var a = document.createElement("a");
    a.href = canvas.toDataURL("image/png");
    a.download = "最佳辩手_" + (record.topicTitle || "实录") + "_" + Date.now() + ".png";
    a.click();
  }

  // ==================== 6. 手绘极简矢量 SVG 图标（0 Emoji） ====================
  function renderScalesSvg(React, size, color) {
    return React.createElement(
      "svg",
      {
        width: size || 16,
        height: size || 16,
        viewBox: "0 0 24 24",
        fill: "none",
        stroke: color || "currentColor",
        strokeWidth: "1.6",
        strokeLinecap: "round",
        strokeLinejoin: "round",
        style: { display: "block", flexShrink: 0 }
      },
      React.createElement("path", { d: "M12 3V21" }),
      React.createElement("path", { d: "M7 21H17" }),
      React.createElement("path", { d: "M5 7H19" }),
      React.createElement("path", { d: "M5 7L2.5 13C3.6 14.3 6.4 14.3 7.5 13L5 7Z" }),
      React.createElement("path", { d: "M19 7L16.5 13C17.6 14.3 20.4 14.3 21.5 13L19 7Z" })
    );
  }

  function renderLaurelSvg(React, size, color) {
    return React.createElement(
      "svg",
      {
        width: size || 16,
        height: size || 16,
        viewBox: "0 0 24 24",
        fill: "none",
        stroke: color || "currentColor",
        strokeWidth: "1.6",
        strokeLinecap: "round",
        strokeLinejoin: "round",
        style: { display: "block", flexShrink: 0 }
      },
      React.createElement("path", { d: "M7 20C4.5 17 3.5 13 4.5 8.5C5.2 5.8 7 4 9 3" }),
      React.createElement("path", { d: "M17 20C19.5 17 20.5 13 19.5 8.5C18.8 5.8 17 4 15 3" }),
      React.createElement("path", { d: "M12 6L13.5 9.2L17 9.6L14.4 12L15.1 15.5L12 13.8L8.9 15.5L9.6 12L7 9.6L10.5 9.2L12 6Z" })
    );
  }

  function renderAvatarNode(React, charObj, size) {
    if (!charObj) return null;
    if (global.WaterMirrorAvatar) {
      var xiuyiMap = {};
      try { xiuyiMap = JSON.parse(global.localStorage.getItem("绣衣楼头像") || "{}"); } catch (e) {}
      return React.createElement(global.WaterMirrorAvatar, {
        avatar: charObj.avatar || xiuyiMap[charObj.name] || "",
        avatarId: charObj.avatarId || charObj.id,
        name: charObj.name,
        size: size || 30
      });
    }
    return React.createElement(
      "div",
      {
        style: {
          width: (size || 30) + "px",
          height: (size || 30) + "px",
          borderRadius: "50%",
          background: "#E2DCD1",
          color: "#4B453D",
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          fontSize: "12px",
          fontWeight: "bold",
          flexShrink: 0
        }
      },
      String(charObj.name || "?").slice(0, 1)
    );
  }

  // ==================== 7. 主应用 UI（图1 左侧弧形卡轮 + 简约辩论场） ====================
  function BestDebaterApp(props) {
    var React = global.React;
    if (!React) return null;
    var onClose = props.onClose;

    var viewState = React.useState("wheel"); // "wheel" | "stage" | "history"
    var view = viewState[0];
    var setView = viewState[1];

    // 左侧弧形圆盘卡轮滚动位置（浮点索引）
    var scrollPosState = React.useState(1); // 默认聚焦 NO.02 暖象牙卡（与图1视觉一致）
    var scrollPos = scrollPosState[0];
    var setScrollPos = scrollPosState[1];
    var dragRef = React.useRef({ active: false, startY: 0, startPos: 1, moved: false });

    var charsState = React.useState([]);
    var characters = charsState[0];
    var setCharacters = charsState[1];

    var rawChatsState = React.useState([]);
    var allRawChats = rawChatsState[0];
    var setAllRawChats = rawChatsState[1];

    var historyState = React.useState([]);
    var historyList = historyState[0];
    var setHistoryList = historyState[1];

    var customTopicsState = React.useState([]);
    var customTopics = customTopicsState[0];
    var setCustomTopics = customTopicsState[1];

    var allTopics = React.useMemo(function () {
      return DEBATE_TOPICS.concat(customTopics);
    }, [customTopics]);

    // 自定义出题抽屉状态（用户出题 / 名士出题）
    var createOpenState = React.useState(false);
    var showCreateTopicDrawer = createOpenState[0];
    var setShowCreateTopicDrawer = createOpenState[1];

    var createTabState = React.useState("user"); // "user" | "char"
    var createTab = createTabState[0];
    var setCreateTab = createTabState[1];

    var draftTopicTitleState = React.useState("");
    var draftTopicTitle = draftTopicTitleState[0];
    var setDraftTopicTitle = draftTopicTitleState[1];

    var draftProStanceState = React.useState("");
    var draftProStance = draftProStanceState[0];
    var setDraftProStance = draftProStanceState[1];

    var draftConStanceState = React.useState("");
    var draftConStance = draftConStanceState[0];
    var setDraftConStance = draftConStanceState[1];

    var draftTaglineState = React.useState("");
    var draftTagline = draftTaglineState[0];
    var setDraftTagline = draftTaglineState[1];

    var createCharIdState = React.useState("");
    var createCharId = createCharIdState[0];
    var setCreateCharId = createCharIdState[1];

    var createTopicHintState = React.useState("");
    var createTopicHint = createTopicHintState[0];
    var setCreateTopicHint = createTopicHintState[1];

    var createBusyState = React.useState("");
    var createBusyMsg = createBusyState[0];
    var setCreateBusyMsg = createBusyState[1];

    var draftCreatorMetaState = React.useState({ isCharCreated: false, creatorName: "" });
    var draftCreatorMeta = draftCreatorMetaState[0];
    var setDraftCreatorMeta = draftCreatorMetaState[1];

    // 阵容配置抽屉
    var setupOpenState = React.useState(false);
    var showSetupDrawer = setupOpenState[0];
    var setShowSetupDrawer = setupOpenState[1];

    var modeState = React.useState("judge_watch"); // "judge_watch" | "user_duel"
    var setupMode = modeState[0];
    var setSetupMode = modeState[1];

    var formatState = React.useState("1v1"); // "1v1" | "2v2"
    var watchFormat = formatState[0];
    var setWatchFormat = formatState[1];

    var proIdsState = React.useState([]);
    var proIds = proIdsState[0];
    var setProIds = proIdsState[1];

    var conIdsState = React.useState([]);
    var conIds = conIdsState[0];
    var setConIds = conIdsState[1];

    var duelCharIdState = React.useState("");
    var duelCharId = duelCharIdState[0];
    var setDuelCharId = duelCharIdState[1];

    var userSideState = React.useState("pro"); // "pro" | "con"
    var userSide = userSideState[0];
    var setUserSide = userSideState[1];

    // 当前进行中的辩论记录
    var curDebateState = React.useState(null);
    var currentDebate = curDebateState[0];
    var setCurrentDebate = curDebateState[1];

    var busyState = React.useState("");
    var busyMsg = busyState[0];
    var setBusyMsg = busyState[1];

    var inputState = React.useState("");
    var inputText = inputState[0];
    var setInputText = inputState[1];

    // 终审裁决弹窗
    var verdictOpenState = React.useState(false);
    var showVerdictModal = verdictOpenState[0];
    var setShowVerdictModal = verdictOpenState[1];

    var verdictWinnerState = React.useState("pro"); // "pro" | "con" | "draw"
    var verdictWinner = verdictWinnerState[0];
    var setVerdictWinner = verdictWinnerState[1];

    var verdictBBKingState = React.useState("");
    var verdictBBKing = verdictBBKingState[0];
    var setVerdictBBKing = verdictBBKingState[1];

    var verdictNoteState = React.useState("");
    var verdictNote = verdictNoteState[0];
    var setVerdictNote = verdictNoteState[1];

    var stageScrollRef = React.useRef(null);
    var myPersona = React.useMemo(getActiveUserPersona, []);
    var userDisplayName = (myPersona && myPersona.name) || "我";

    React.useEffect(function () {
      var cancelled = false;
      (async function () {
        var raw = [];
        if (global.chatCharacterStore && typeof global.chatCharacterStore.getAll === "function") {
          try { raw = (await global.chatCharacterStore.getAll()) || []; } catch (e) {}
        }
        var singles = raw.filter(isValidSingleCharacter);
        var hist = await loadAllDebates();
        var cTopics = await loadCustomTopics();
        if (cancelled) return;
        setAllRawChats(raw);
        setCharacters(singles);
        setHistoryList(hist);
        setCustomTopics(cTopics);
        if (singles.length > 0) {
          setDuelCharId(String(singles[0].id));
          setCreateCharId(String(singles[0].id));
          setProIds([String(singles[0].id)]);
        }
        if (singles.length > 1) {
          setConIds([String(singles[1].id)]);
        }
      })();
      return function () { cancelled = true; };
    }, []);

    var totalTopics = Math.max(1, allTopics.length);
    var activeTopicIndex = ((Math.round(scrollPos) % totalTopics) + totalTopics) % totalTopics;
    var focusedTopic = allTopics[activeTopicIndex] || allTopics[0];

    var handleSaveCustomTopic = async function () {
      if (!draftTopicTitle.trim()) {
        global.alert && global.alert("请输入辩题标题");
        return;
      }
      if (!draftProStance.trim() || !draftConStance.trim()) {
        global.alert && global.alert("请填写正方与反方立场");
        return;
      }
      var isCharGen = Boolean(draftCreatorMeta && draftCreatorMeta.isCharCreated);
      var newTopic = buildCustomTopicRecord({
        title: draftTopicTitle,
        proStance: draftProStance,
        conStance: draftConStance,
        tagline: draftTagline,
        creatorName: isCharGen ? draftCreatorMeta.creatorName : userDisplayName,
        isCharCreated: isCharGen
      });
      await saveCustomTopic(newTopic);
      var nextCustom = await loadCustomTopics();
      setCustomTopics(nextCustom);
      setShowCreateTopicDrawer(false);
      setDraftTopicTitle("");
      setDraftProStance("");
      setDraftConStance("");
      setDraftTagline("");
      setCreateTopicHint("");
      setDraftCreatorMeta({ isCharCreated: false, creatorName: "" });
      // 自动旋正到刚刚新建的辩题
      setScrollPos(DEBATE_TOPICS.length + nextCustom.length - 1);
    };

    var handleCharGenerateTopic = async function () {
      if (createBusyMsg) return;
      var cObj = findCharById(createCharId);
      if (!cObj) {
        global.alert && global.alert("请先选择一位出题名士");
        return;
      }
      setCreateBusyMsg("正在请 " + cObj.name + " 构思辩题...");
      try {
        var res = await generateTopicByCharAI({
          creatorChar: cObj,
          myPersona: myPersona,
          topicHint: createTopicHint,
          onProgress: setCreateBusyMsg
        });
        setDraftTopicTitle(res.title || "");
        setDraftProStance(res.proStance || "");
        setDraftConStance(res.conStance || "");
        setDraftTagline(res.tagline || "");
        setDraftCreatorMeta({ isCharCreated: true, creatorName: cObj.name });
      } catch (err) {
        global.alert && global.alert((err && err.message) || "名士出题失败，请重试");
      } finally {
        setCreateBusyMsg("");
      }
    };

    var handleDeleteFocusedCustomTopic = async function () {
      if (!focusedTopic || !focusedTopic.isCustom) return;
      if (global.confirm && !global.confirm("确认删除自建辩题《" + focusedTopic.title + "》吗？已产生的历史归档不受影响。")) {
        return;
      }
      await deleteCustomTopic(focusedTopic.id);
      var nextCustom = await loadCustomTopics();
      setCustomTopics(nextCustom);
      setScrollPos(1);
    };

    var findCharById = function (idStr) {
      return characters.find(function (c) { return String(c.id) === String(idStr); }) || null;
    };

    var snapScrollTo = function (targetPos) {
      setScrollPos(Math.round(targetPos));
    };

    var handleWheelPointerDown = function (e) {
      var y = e.touches ? e.touches[0].clientY : e.clientY;
      dragRef.current = { active: true, startY: y, startPos: scrollPos, moved: false };
    };

    var handleWheelPointerMove = function (e) {
      if (!dragRef.current.active) return;
      var y = e.touches ? e.touches[0].clientY : e.clientY;
      var dy = y - dragRef.current.startY;
      if (Math.abs(dy) > 6) dragRef.current.moved = true;
      setScrollPos(dragRef.current.startPos - dy / 92);
    };

    var handleWheelPointerUp = function () {
      if (!dragRef.current.active) return;
      dragRef.current.active = false;
      setScrollPos(function (p) { return Math.round(p); });
    };

    var handleMouseWheel = function (e) {
      if (Math.abs(e.deltaY) < 4) return;
      setScrollPos(function (p) { return Math.round(p + (e.deltaY > 0 ? 1 : -1)); });
    };

    var toggleSideChar = function (side, idStr) {
      var maxCount = watchFormat === "2v2" ? 2 : 1;
      if (side === "pro") {
        if (proIds.indexOf(idStr) !== -1) {
          setProIds(proIds.filter(function (x) { return x !== idStr; }));
        } else {
          setConIds(conIds.filter(function (x) { return x !== idStr; }));
          var nextP = proIds.concat([idStr]).slice(-maxCount);
          setProIds(nextP);
        }
      } else {
        if (conIds.indexOf(idStr) !== -1) {
          setConIds(conIds.filter(function (x) { return x !== idStr; }));
        } else {
          setProIds(proIds.filter(function (x) { return x !== idStr; }));
          var nextC = conIds.concat([idStr]).slice(-maxCount);
          setConIds(nextC);
        }
      }
    };

    var scrollStageToBottom = function () {
      setTimeout(function () {
        if (stageScrollRef.current) {
          stageScrollRef.current.scrollTop = stageScrollRef.current.scrollHeight;
        }
      }, 60);
    };

    var computeNextWatchSpeaker = function (rec) {
      if (!rec) return null;
      var speakTurns = (rec.turns || []).filter(function (t) { return t.side === "pro" || t.side === "con"; });
      var seq = [];
      var maxTeam = Math.max((rec.proTeam || []).length, (rec.conTeam || []).length);
      for (var i = 0; i < maxTeam; i++) {
        if (rec.proTeam[i]) seq.push({ side: "pro", member: rec.proTeam[i] });
        if (rec.conTeam[i]) seq.push({ side: "con", member: rec.conTeam[i] });
      }
      if (seq.length === 0) return null;
      return seq[speakTurns.length % seq.length];
    };

    var triggerAISpeechForRecord = async function (rec, speakerSide, speakerMember) {
      var spObj = findCharById(speakerMember.id);
      if (!spObj) {
        global.alert && global.alert("未找到辩手角色配置：" + speakerMember.name);
        return rec;
      }
      var topicObj = allTopics.find(function (t) { return t.id === rec.topicId; }) || {
        id: rec.topicId,
        title: rec.topicTitle,
        proStance: rec.proStance,
        conStance: rec.conStance
      };
      var speakCount = (rec.turns || []).filter(function (t) { return t.side !== "judge"; }).length;
      var stage = getStageLabelByTurnCount(speakCount);
      var allMembers = (rec.proTeam || []).concat(rec.conTeam || []);
      var otherChars = allMembers
        .filter(function (m) { return !m.isUser && String(m.id) !== String(spObj.id); })
        .map(function (m) { return findCharById(m.id); })
        .filter(Boolean);

      setBusyMsg(spObj.name + " 正在组织" + stage + "...");
      try {
        var aiRes = await generateDebaterTurn({
          speakerChar: spObj,
          side: speakerSide,
          mode: rec.mode,
          topic: topicObj,
          stage: stage,
          otherChars: otherChars,
          myPersona: myPersona,
          allRawChats: allRawChats,
          turns: rec.turns || []
        });
        var newTurn = {
          id: "turn_" + Date.now() + "_" + Math.random().toString(36).slice(2, 5),
          side: speakerSide,
          speakerId: spObj.id,
          speakerName: spObj.name,
          stage: stage,
          quote: aiRes.quote,
          speech: aiRes.speech,
          createdAt: Date.now()
        };
        var nextRec = Object.assign({}, rec, {
          turns: (rec.turns || []).concat([newTurn]),
          updatedAt: Date.now()
        });
        setCurrentDebate(nextRec);
        await saveDebateRecord(nextRec);
        setHistoryList(await loadAllDebates());
        scrollStageToBottom();
        return nextRec;
      } catch (err) {
        global.alert && global.alert((err && err.message) || "发言生成失败，请重试");
        return rec;
      } finally {
        setBusyMsg("");
      }
    };

    var handleStartDebate = async function (charSpeaksFirstInDuel) {
      var topic = focusedTopic;
      if (setupMode === "judge_watch") {
        var reqCount = watchFormat === "2v2" ? 2 : 1;
        if (proIds.length < reqCount || conIds.length < reqCount) {
          global.alert && global.alert("请为正方与反方各选齐 " + reqCount + " 位传讯名士");
          return;
        }
        var proTeam = proIds.map(function (id) {
          var c = findCharById(id);
          return { id: c.id, name: c.name, isUser: false };
        });
        var conTeam = conIds.map(function (id) {
          var c = findCharById(id);
          return { id: c.id, name: c.name, isUser: false };
        });
        var newRec = {
          id: "deb_" + Date.now(),
          mode: "judge_watch",
          topicId: topic.id,
          topicTitle: topic.title,
          proStance: topic.proStance,
          conStance: topic.conStance,
          proTeam: proTeam,
          conTeam: conTeam,
          turns: [],
          verdict: null,
          createdAt: Date.now(),
          updatedAt: Date.now()
        };
        setShowSetupDrawer(false);
        setCurrentDebate(newRec);
        setView("stage");
        await saveDebateRecord(newRec);
        setHistoryList(await loadAllDebates());
        // 自动触发正方一辩开篇立论
        await triggerAISpeechForRecord(newRec, "pro", proTeam[0]);
      } else {
        var opp = findCharById(duelCharId);
        if (!opp) {
          global.alert && global.alert("请选择一位对手名士");
          return;
        }
        var uMember = { id: "__user__", name: userDisplayName, isUser: true };
        var cMember = { id: opp.id, name: opp.name, isUser: false };
        var duelRec = {
          id: "deb_" + Date.now(),
          mode: "user_duel",
          topicId: topic.id,
          topicTitle: topic.title,
          proStance: topic.proStance,
          conStance: topic.conStance,
          proTeam: userSide === "pro" ? [uMember] : [cMember],
          conTeam: userSide === "con" ? [uMember] : [cMember],
          userSide: userSide,
          turns: [],
          verdict: null,
          createdAt: Date.now(),
          updatedAt: Date.now()
        };
        setShowSetupDrawer(false);
        setCurrentDebate(duelRec);
        setView("stage");
        await saveDebateRecord(duelRec);
        setHistoryList(await loadAllDebates());
        if (charSpeaksFirstInDuel) {
          await triggerAISpeechForRecord(duelRec, userSide === "pro" ? "con" : "pro", cMember);
        }
      }
    };

    var handleJudgeInterject = async function () {
      if (!currentDebate || !inputText.trim() || busyMsg) return;
      var note = inputText.trim();
      setInputText("");
      var jTurn = {
        id: "turn_" + Date.now(),
        side: "judge",
        speakerId: "__judge__",
        speakerName: userDisplayName + "（评委）",
        stage: "评委追问",
        quote: "",
        speech: note,
        createdAt: Date.now()
      };
      var nextRec = Object.assign({}, currentDebate, {
        turns: (currentDebate.turns || []).concat([jTurn]),
        updatedAt: Date.now()
      });
      setCurrentDebate(nextRec);
      await saveDebateRecord(nextRec);
      setHistoryList(await loadAllDebates());
      scrollStageToBottom();
    };

    var handleUserDuelSubmit = async function () {
      if (!currentDebate || !inputText.trim() || busyMsg) return;
      var speech = inputText.trim();
      setInputText("");
      var uSide = currentDebate.userSide || "pro";
      var speakCount = (currentDebate.turns || []).length;
      var stage = getStageLabelByTurnCount(speakCount);
      var firstSentence = speech.split(/[。！？!?]/)[0] || speech;
      var uTurn = {
        id: "turn_" + Date.now(),
        side: uSide,
        speakerId: "__user__",
        speakerName: userDisplayName,
        stage: stage,
        quote: firstSentence.trim().slice(0, 28),
        speech: speech,
        createdAt: Date.now()
      };
      var nextRec = Object.assign({}, currentDebate, {
        turns: (currentDebate.turns || []).concat([uTurn]),
        updatedAt: Date.now()
      });
      setCurrentDebate(nextRec);
      await saveDebateRecord(nextRec);
      setHistoryList(await loadAllDebates());
      scrollStageToBottom();

      // 自动触发名士对手回击
      var oppSide = uSide === "pro" ? "con" : "pro";
      var oppMember = (oppSide === "pro" ? nextRec.proTeam[0] : nextRec.conTeam[0]);
      if (oppMember && !oppMember.isUser) {
        await triggerAISpeechForRecord(nextRec, oppSide, oppMember);
      }
    };

    var handleSubmitVerdict = async function () {
      if (!currentDebate || busyMsg) return;
      var winnerLabel = verdictWinner === "pro" ? "正方胜" : (verdictWinner === "con" ? "反方胜" : "势均力敌");
      var allMembers = (currentDebate.proTeam || []).concat(currentDebate.conTeam || []);
      var bbking = verdictBBKing || (allMembers[0] && allMembers[0].name) || "";
      var aiDebaters = allMembers
        .filter(function (m) { return !m.isUser; })
        .map(function (m) {
          var isPro = (currentDebate.proTeam || []).some(function (x) { return String(x.id) === String(m.id); });
          return { side: isPro ? "pro" : "con", charObj: findCharById(m.id) };
        })
        .filter(function (d) { return Boolean(d.charObj); });

      setShowVerdictModal(false);
      var reactions = [];
      if (aiDebaters.length > 0 && typeof global.sendToLLM === "function") {
        setBusyMsg("正在采集辩手们的赛后感言...");
        try {
          var rPrompt = buildPostMatchReactionPrompt({
            topic: { title: currentDebate.topicTitle },
            winnerLabel: winnerLabel,
            bbkingName: bbking,
            judgeNote: verdictNote.trim(),
            debaters: aiDebaters
          });
          var rReply = await callLLMJson(rPrompt.sysPrompt, rPrompt.userPrompt);
          reactions = parseReactionsJson(rReply, aiDebaters.map(function (d) { return d.charObj.name; }));
        } catch (e) {}
        setBusyMsg("");
      }

      var finalRec = Object.assign({}, currentDebate, {
        verdict: {
          winner: verdictWinner,
          winnerLabel: winnerLabel,
          bbkingName: bbking,
          judgeNote: verdictNote.trim(),
          reactions: reactions,
          judgedAt: Date.now()
        },
        updatedAt: Date.now()
      });
      setCurrentDebate(finalRec);
      await saveDebateRecord(finalRec);
      setHistoryList(await loadAllDebates());
      setVerdictNote("");
      scrollStageToBottom();
    };

    // 图1 左侧弧形卡轮响应式几何参数（适配小屏手机，防止底部裁剪）
    var isNarrow = typeof global.innerWidth === "number" && global.innerWidth < 540;
    var wheelRadius = isNarrow ? 255 : 375;
    var wheelCenterX = isNarrow ? -182 : -235;
    var cardW = isNarrow ? 186 : 242;
    var cardH = isNarrow ? 98 : 132;

    var nextSpeakerObj = currentDebate && currentDebate.mode === "judge_watch" && !currentDebate.verdict
      ? computeNextWatchSpeaker(currentDebate)
      : null;

    var allCurrentMembers = currentDebate ? (currentDebate.proTeam || []).concat(currentDebate.conTeam || []) : [];

    return React.createElement(
      "div",
      {
        style: {
          position: "fixed",
          inset: 0,
          zIndex: 9995,
          background: view === "stage" ? "#F7F5F0" : "#F6F6F3",
          color: "#22201D",
          display: "flex",
          flexDirection: "column",
          fontFamily: "'Noto Serif SC', 'Source Han Serif SC', 'Songti SC', serif",
          overflow: "hidden"
        }
      },
      // 极简顶栏
      React.createElement(
        "div",
        {
          style: {
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "13px 16px",
            borderBottom: "1px solid rgba(140,132,120,0.16)",
            background: "rgba(246,246,243,0.92)",
            flexShrink: 0,
            zIndex: 30
          }
        },
        React.createElement(
          "button",
          {
            type: "button",
            onClick: function () {
              if (view !== "wheel") setView("wheel");
              else if (onClose) onClose();
            },
            style: {
              padding: "5px 12px",
              borderRadius: "999px",
              border: "1px solid rgba(120,112,100,0.25)",
              background: "#FFFFFF",
              color: "#3A3630",
              fontSize: "12px",
              fontWeight: "bold",
              cursor: "pointer"
            }
          },
          view === "wheel" ? "← 返回" : "← 辩题卡轮"
        ),
        React.createElement(
          "div",
          { style: { display: "flex", alignItems: "center", gap: "6px", fontSize: "15px", fontWeight: "bold", letterSpacing: "2px", color: "#22201D" } },
          renderScalesSvg(React, 15, "#5B3221"),
          view === "history" ? "辩论归档" : view === "stage" ? "辩论席" : "最佳辩手"
        ),
        React.createElement(
          "button",
          {
            type: "button",
            onClick: function () { setView(view === "history" ? "wheel" : "history"); },
            style: {
              padding: "5px 12px",
              borderRadius: "999px",
              border: "1px solid rgba(120,112,100,0.25)",
              background: view === "history" ? "#1E1D1B" : "#FFFFFF",
              color: view === "history" ? "#FFFFFF" : "#3A3630",
              fontSize: "12px",
              fontWeight: "bold",
              cursor: "pointer"
            }
          },
          "归档 (" + historyList.length + ")"
        )
      ),

      // ==================== VIEW 1: 图1 左侧弧形旋转卡轮 ====================
      view === "wheel" && React.createElement(
        "div",
        {
          className: "no-scrollbar",
          style: {
            flex: 1,
            position: "relative",
            display: "flex",
            flexDirection: "column",
            overflowY: "auto",
            overflowX: "hidden",
            WebkitOverflowScrolling: "touch",
            userSelect: "none"
          },
          onWheel: handleMouseWheel
        },
        // 上部：左侧弧形旋转卡轮舞台
        React.createElement(
          "div",
          {
            style: {
              flex: isNarrow ? "0 0 auto" : "1 1 auto",
              height: isNarrow ? "256px" : "330px",
              minHeight: isNarrow ? "240px" : "300px",
              position: "relative",
              overflow: "hidden",
              touchAction: "none"
            },
            onMouseDown: handleWheelPointerDown,
            onMouseMove: handleWheelPointerMove,
            onMouseUp: handleWheelPointerUp,
            onMouseLeave: handleWheelPointerUp,
            onTouchStart: handleWheelPointerDown,
            onTouchMove: handleWheelPointerMove,
            onTouchEnd: handleWheelPointerUp
          },
          // 右上极简提示
          React.createElement(
            "div",
            {
              style: {
                position: "absolute",
                right: "16px",
                top: "12px",
                fontSize: "10.5px",
                color: "#999287",
                letterSpacing: "1.5px",
                textAlign: "right",
                pointerEvents: "none"
              }
            },
            "上下拨动卡轮 · 择题开辩"
          ),
          // 沿左侧圆弧排布的编辑部卡片（预制 10 套 + 自建/名士出题）
          allTopics.map(function (tpl, idx) {
            var rawDiff = idx - scrollPos;
            var diff = ((rawDiff % totalTopics) + totalTopics + totalTopics / 2) % totalTopics - totalTopics / 2;
            if (Math.abs(diff) > 3.6) return null;
            var angleDeg = diff * 19;
            var rad = angleDeg * Math.PI / 180;
            var x = wheelCenterX + Math.cos(rad) * wheelRadius;
            var yOffset = Math.sin(rad) * wheelRadius;
            var isFocused = Math.abs(diff) < 0.45;
            var scale = isFocused ? 1.04 : Math.max(0.86, 1 - Math.abs(diff) * 0.04);
            var pal = tpl.palette || CUSTOM_PALETTES[0];

            return React.createElement(
              "div",
              {
                key: tpl.id,
                onClick: function () {
                  if (dragRef.current.moved) return;
                  if (!isFocused) {
                    snapScrollTo(scrollPos + diff);
                  } else {
                    setShowSetupDrawer(true);
                  }
                },
                style: {
                  position: "absolute",
                  left: Math.round(x) + "px",
                  top: "50%",
                  width: cardW + "px",
                  height: cardH + "px",
                  marginTop: -(cardH / 2) + "px",
                  transform: "translate3d(0," + Math.round(yOffset) + "px,0) rotate(" + angleDeg.toFixed(1) + "deg) scale(" + scale.toFixed(3) + ")",
                  transformOrigin: "center center",
                  transition: dragRef.current.active ? "none" : "transform 0.42s cubic-bezier(0.22, 0.85, 0.32, 1), box-shadow 0.3s ease",
                  zIndex: Math.round(60 - Math.abs(diff) * 12),
                  borderRadius: "14px",
                  background: pal.bg,
                  color: pal.fg,
                  border: "1px solid " + pal.border,
                  boxShadow: isFocused
                    ? "0 14px 32px rgba(24,20,16,0.22)"
                    : "0 6px 16px rgba(24,20,16,0.10)",
                  padding: isNarrow ? "11px 13px" : "14px 16px",
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "space-between",
                  cursor: "pointer",
                  overflow: "hidden"
                }
              },
              React.createElement(
                "div",
                { style: { display: "flex", alignItems: "center", justifyContent: "space-between" } },
                React.createElement("span", { style: { fontSize: "9.5px", letterSpacing: "1.8px", color: pal.sub, fontWeight: "bold" } }, (tpl.isCustom ? (tpl.code + " · ") : "NO.") + (tpl.isCustom ? (tpl.creatorName || "自定义") : tpl.code)),
                renderScalesSvg(React, 13, pal.accent)
              ),
              React.createElement(
                "div",
                {
                  style: {
                    fontSize: isNarrow ? "13.5px" : "15.5px",
                    fontWeight: "bold",
                    lineHeight: "1.32",
                    color: pal.fg,
                    display: "-webkit-box",
                    WebkitLineClamp: 2,
                    WebkitBoxOrient: "vertical",
                    overflow: "hidden"
                  }
                },
                tpl.title
              ),
              React.createElement(
                "div",
                { style: { fontSize: "9.5px", color: pal.accent, letterSpacing: "1px", opacity: isFocused ? 1 : 0.72 } },
                isFocused ? "轻触进入阵容配置 ›" : "点击旋正此辩题"
              )
            );
          }),
          // 右侧上下微调按钮
          React.createElement(
            "div",
            {
              style: {
                position: "absolute",
                right: "14px",
                top: "50%",
                transform: "translateY(-50%)",
                display: "flex",
                flexDirection: "column",
                gap: "8px",
                zIndex: 40
              }
            },
            React.createElement("button", {
              type: "button",
              onClick: function () { snapScrollTo(scrollPos - 1); },
              style: { width: "32px", height: "32px", borderRadius: "50%", border: "1px solid #D6D0C5", background: "rgba(255,255,255,0.92)", color: "#3A3630", fontSize: "13px", cursor: "pointer" }
            }, "↑"),
            React.createElement("button", {
              type: "button",
              onClick: function () { snapScrollTo(scrollPos + 1); },
              style: { width: "32px", height: "32px", borderRadius: "50%", border: "1px solid #D6D0C5", background: "rgba(255,255,255,0.92)", color: "#3A3630", fontSize: "13px", cursor: "pointer" }
            }, "↓")
          )
        ),

        // 底部聚焦辩题详情条 + 开辩 CTA + 自定义出题入口
        React.createElement(
          "div",
          {
            style: {
              padding: isNarrow ? "12px 14px max(24px, env(safe-area-inset-bottom))" : "14px 18px 22px",
              background: "#FFFFFF",
              borderTop: "1px solid #E8E3D9",
              flexShrink: 0,
              display: "flex",
              flexDirection: "column",
              gap: "8px"
            }
          },
          React.createElement(
            "div",
            { style: { display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: "8px" } },
            React.createElement("div", { style: { fontSize: isNarrow ? "14.5px" : "16px", fontWeight: "bold", color: "#22201D", lineHeight: "1.35" } }, "《" + focusedTopic.title + "》"),
            React.createElement(
              "div",
              { style: { display: "flex", alignItems: "center", gap: "6px", flexShrink: 0 } },
              focusedTopic.isCustom && React.createElement("button", {
                type: "button",
                onClick: handleDeleteFocusedCustomTopic,
                style: { padding: "2px 8px", borderRadius: "999px", border: "1px solid #E2DAD0", background: "#FAF8F4", color: "#8E8478", fontSize: "10.5px", cursor: "pointer" }
              }, "删除"),
              React.createElement("span", { style: { fontSize: "11px", color: "#9C9488" } }, (activeTopicIndex + 1) + " / " + totalTopics)
            )
          ),
          React.createElement("div", { style: { fontSize: "11.5px", color: "#7B746A", lineHeight: "1.45" } }, focusedTopic.tagline),
          React.createElement(
            "div",
            { style: { display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px", marginTop: "2px" } },
            React.createElement(
              "div",
              { style: { padding: "8px 9px", borderRadius: "10px", background: "#FAF4F2", borderLeft: "3px solid #9E4738" } },
              React.createElement("div", { style: { fontSize: "10px", fontWeight: "bold", color: "#9E4738" } }, "正方"),
              React.createElement("div", { style: { fontSize: "11px", color: "#4E433E", marginTop: "2px", lineHeight: "1.4", wordBreak: "break-word" } }, focusedTopic.proStance)
            ),
            React.createElement(
              "div",
              { style: { padding: "8px 9px", borderRadius: "10px", background: "#F2F7F8", borderLeft: "3px solid #2B5B6C" } },
              React.createElement("div", { style: { fontSize: "10px", fontWeight: "bold", color: "#2B5B6C" } }, "反方"),
              React.createElement("div", { style: { fontSize: "11px", color: "#3D494E", marginTop: "2px", lineHeight: "1.4", wordBreak: "break-word" } }, focusedTopic.conStance)
            )
          ),
          React.createElement(
            "div",
            { style: { display: "flex", gap: "8px", marginTop: "4px" } },
            React.createElement("button", {
              type: "button",
              onClick: function () { setShowCreateTopicDrawer(true); },
              style: {
                padding: "10px 12px",
                borderRadius: "12px",
                border: "1px solid #CBBFA9",
                background: "#EFE9DC",
                color: "#574B37",
                fontSize: "12px",
                fontWeight: "bold",
                cursor: "pointer",
                flexShrink: 0
              }
            }, "+ 自定义出题"),
            React.createElement("button", {
              type: "button",
              onClick: function () { setShowSetupDrawer(true); },
              style: {
                flex: 1,
                padding: "10px 12px",
                borderRadius: "12px",
                border: "none",
                background: "#1E1D1B",
                color: "#FFFFFF",
                fontSize: "12.5px",
                fontWeight: "bold",
                letterSpacing: "1px",
                cursor: "pointer"
              }
            }, "配置辩手阵容 · 开启思辨")
          )
        )
      ),

      // ==================== VIEW 2: 简约大气辩论场 ====================
      view === "stage" && currentDebate && React.createElement(
        "div",
        { style: { flex: 1, display: "flex", flexDirection: "column", overflow: "hidden", maxWidth: "800px", width: "100%", margin: "0 auto" } },
        // 顶部辩题与正反方记分横幅
        React.createElement(
          "div",
          { style: { padding: "12px 16px", background: "#FFFFFF", borderBottom: "1px solid #E8E3D9", flexShrink: 0 } },
          React.createElement(
            "div",
            { style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px" } },
            React.createElement("div", { style: { fontSize: "15px", fontWeight: "bold", color: "#22201D" } }, "《" + currentDebate.topicTitle + "》"),
            React.createElement("button", {
              type: "button",
              onClick: function () { exportDebateReportToPng(currentDebate); },
              style: { padding: "4px 10px", borderRadius: "999px", border: "1px solid #D3CBBF", background: "#F4F0E8", color: "#5E513F", fontSize: "11px", fontWeight: "bold", cursor: "pointer", flexShrink: 0 }
            }, "导出战报长图")
          ),
          React.createElement(
            "div",
            { style: { display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px", marginTop: "8px" } },
            React.createElement(
              "div",
              { style: { padding: "7px 10px", borderRadius: "10px", background: "#FAF4F2", borderLeft: "3px solid #9E4738" } },
              React.createElement("div", { style: { fontSize: "10.5px", fontWeight: "bold", color: "#9E4738" } }, "正方 · " + (currentDebate.proTeam || []).map(function (m) { return m.name; }).join(" / ")),
              React.createElement("div", { style: { fontSize: "11px", color: "#5B4F49", marginTop: "2px", lineHeight: "1.35" } }, currentDebate.proStance)
            ),
            React.createElement(
              "div",
              { style: { padding: "7px 10px", borderRadius: "10px", background: "#F2F7F8", borderLeft: "3px solid #2B5B6C" } },
              React.createElement("div", { style: { fontSize: "10.5px", fontWeight: "bold", color: "#2B5B6C" } }, "反方 · " + (currentDebate.conTeam || []).map(function (m) { return m.name; }).join(" / ")),
              React.createElement("div", { style: { fontSize: "11px", color: "#445257", marginTop: "2px", lineHeight: "1.35" } }, currentDebate.conStance)
            )
          )
        ),

        // 中央辩词实录流
        React.createElement(
          "div",
          {
            ref: stageScrollRef,
            className: "no-scrollbar",
            style: { flex: 1, overflowY: "auto", padding: "14px 14px 24px", display: "flex", flexDirection: "column", gap: "12px" }
          },
          (currentDebate.turns || []).length === 0 && !busyMsg && React.createElement(
            "div",
            { style: { textAlign: "center", padding: "40px 16px", color: "#9A9388", fontSize: "12.5px" } },
            currentDebate.mode === "user_duel" ? "辩论席已就绪，请在下方输入你的开篇立论。" : "点击下方按钮开启首轮交锋。"
          ),
          (currentDebate.turns || []).map(function (turn) {
            if (turn.side === "judge") {
              return React.createElement(
                "div",
                {
                  key: turn.id,
                  style: {
                    alignSelf: "center",
                    maxWidth: "92%",
                    padding: "10px 14px",
                    borderRadius: "12px",
                    background: "#EFEBE2",
                    border: "1px solid #DCD4C4",
                    color: "#4F4536",
                    fontSize: "12px",
                    lineHeight: "1.55",
                    textAlign: "center"
                  }
                },
                React.createElement("div", { style: { fontSize: "10.5px", fontWeight: "bold", color: "#7E6D52", marginBottom: "3px" } }, turn.speakerName + " · 现场追问"),
                turn.speech
              );
            }

            var isPro = turn.side === "pro";
            var accent = isPro ? "#9E4738" : "#2B5B6C";
            var spCharObj = findCharById(turn.speakerId);

            return React.createElement(
              "div",
              {
                key: turn.id,
                style: {
                  background: "#FFFFFF",
                  borderRadius: "14px",
                  border: "1px solid #E7E2D8",
                  borderLeft: "4px solid " + accent,
                  padding: "13px 14px",
                  boxShadow: "0 2px 10px rgba(30,26,20,0.04)"
                }
              },
              React.createElement(
                "div",
                { style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px", marginBottom: "8px" } },
                React.createElement(
                  "div",
                  { style: { display: "flex", alignItems: "center", gap: "8px" } },
                  spCharObj ? renderAvatarNode(React, spCharObj, 28) : React.createElement("div", { style: { width: "28px", height: "28px", borderRadius: "50%", background: accent, color: "#FFFFFF", display: "flex", alignItems: "center", justifyContent: "center", fontSize: "11px", fontWeight: "bold" } }, String(turn.speakerName || "我").slice(0, 1)),
                  React.createElement(
                    "div",
                    null,
                    React.createElement("span", { style: { fontSize: "13px", fontWeight: "bold", color: "#282521" } }, turn.speakerName),
                    React.createElement("span", { style: { marginLeft: "6px", fontSize: "10px", fontWeight: "bold", padding: "2px 7px", borderRadius: "999px", background: isPro ? "#F9ECE9" : "#EBF3F5", color: accent } }, isPro ? "正方" : "反方")
                  )
                ),
                React.createElement("span", { style: { fontSize: "10.5px", color: "#9C9488" } }, turn.stage || "交锋")
              ),
              turn.quote && React.createElement(
                "div",
                {
                  style: {
                    padding: "7px 10px",
                    marginBottom: "8px",
                    borderRadius: "8px",
                    background: "#F8F6F1",
                    borderLeft: "2px solid " + accent,
                    fontSize: "12.5px",
                    fontStyle: "italic",
                    fontWeight: "bold",
                    color: "#4B4236",
                    lineHeight: "1.5"
                  }
                },
                "「" + turn.quote + "」"
              ),
              React.createElement(
                "div",
                { style: { fontSize: "13px", color: "#34312C", lineHeight: "1.72", whiteSpace: "pre-wrap" } },
                turn.speech
              )
            );
          }),

          busyMsg && React.createElement(
            "div",
            { style: { padding: "12px", borderRadius: "12px", background: "#ECE6DA", color: "#5E513F", textAlign: "center", fontSize: "12.5px", fontWeight: "bold" } },
            busyMsg
          ),

          // 终审裁决颁奖卡
          currentDebate.verdict && React.createElement(
            "div",
            {
              style: {
                padding: "16px",
                borderRadius: "16px",
                background: "#1E1D1B",
                color: "#F4EFE6",
                display: "flex",
                flexDirection: "column",
                gap: "10px"
              }
            },
            React.createElement(
              "div",
              { style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px" } },
              React.createElement(
                "div",
                { style: { display: "flex", alignItems: "center", gap: "6px", color: "#E4C5A8", fontSize: "13px", fontWeight: "bold", letterSpacing: "1px" } },
                renderLaurelSvg(React, 16, "#E4C5A8"),
                "评委终审裁决"
              ),
              React.createElement("span", { style: { fontSize: "12px", fontWeight: "bold", padding: "3px 10px", borderRadius: "999px", background: "rgba(228,197,168,0.18)", color: "#E4C5A8" } }, currentDebate.verdict.winnerLabel)
            ),
            React.createElement(
              "div",
              { style: { fontSize: "15px", fontWeight: "bold", color: "#FFFFFF" } },
              "本场最佳辩手（BBKing）：" + (currentDebate.verdict.bbkingName || "—")
            ),
            currentDebate.verdict.judgeNote && React.createElement(
              "div",
              { style: { fontSize: "12px", color: "#CFC8BC", lineHeight: "1.6", paddingTop: "4px", borderTop: "1px dashed rgba(255,255,255,0.16)" } },
              "评委寄语：" + currentDebate.verdict.judgeNote
            ),
            Array.isArray(currentDebate.verdict.reactions) && currentDebate.verdict.reactions.length > 0 && React.createElement(
              "div",
              { style: { display: "flex", flexDirection: "column", gap: "6px", paddingTop: "6px", borderTop: "1px dashed rgba(255,255,255,0.16)" } },
              React.createElement("div", { style: { fontSize: "11px", color: "#B8AF9F" } }, "辩手赛后感言"),
              currentDebate.verdict.reactions.map(function (rx, idx) {
                return React.createElement(
                  "div",
                  { key: idx, style: { fontSize: "12px", color: "#ECE6DC", lineHeight: "1.5" } },
                  React.createElement("strong", { style: { color: "#E4C5A8" } }, rx.name + "："),
                  rx.line
                );
              })
            )
          )
        ),

        // 底部交互操作坞（未终审时显示）
        !currentDebate.verdict && React.createElement(
          "div",
          { style: { padding: "10px 14px 16px", background: "#FFFFFF", borderTop: "1px solid #E8E3D9", flexShrink: 0, display: "flex", flexDirection: "column", gap: "8px" } },
          currentDebate.mode === "judge_watch"
            ? React.createElement(
                React.Fragment,
                null,
                React.createElement(
                  "div",
                  { style: { display: "flex", gap: "8px" } },
                  React.createElement("input", {
                    type: "text",
                    value: inputText,
                    onChange: function (e) { setInputText(e.target.value); },
                    placeholder: "评委可随时插话追问（如：请反方回应刚才的漏洞）...",
                    style: { flex: 1, padding: "8px 11px", borderRadius: "10px", border: "1px solid #DDD6C8", background: "#FAF8F4", fontSize: "12px", outline: "none", fontFamily: "inherit" }
                  }),
                  React.createElement("button", {
                    type: "button",
                    disabled: Boolean(busyMsg) || !inputText.trim(),
                    onClick: handleJudgeInterject,
                    style: { padding: "8px 12px", borderRadius: "10px", border: "1px solid #CBBFA9", background: "#EFE9DC", color: "#574B37", fontSize: "12px", fontWeight: "bold", cursor: "pointer" }
                  }, "追问")
                ),
                React.createElement(
                  "div",
                  { style: { display: "flex", gap: "8px" } },
                  nextSpeakerObj && React.createElement("button", {
                    type: "button",
                    disabled: Boolean(busyMsg),
                    onClick: function () { triggerAISpeechForRecord(currentDebate, nextSpeakerObj.side, nextSpeakerObj.member); },
                    style: { flex: 1, padding: "11px", borderRadius: "12px", border: "none", background: busyMsg ? "#9C9488" : "#1E1D1B", color: "#FFFFFF", fontSize: "12.5px", fontWeight: "bold", cursor: busyMsg ? "default" : "pointer" }
                  }, "下一位发言：" + nextSpeakerObj.member.name + "（" + (nextSpeakerObj.side === "pro" ? "正方" : "反方") + "）"),
                  React.createElement("button", {
                    type: "button",
                    disabled: Boolean(busyMsg) || (currentDebate.turns || []).length === 0,
                    onClick: function () {
                      setVerdictBBKing((allCurrentMembers[0] && allCurrentMembers[0].name) || "");
                      setShowVerdictModal(true);
                    },
                    style: { padding: "11px 16px", borderRadius: "12px", border: "1px solid #5B3221", background: "#FAF4F2", color: "#5B3221", fontSize: "12.5px", fontWeight: "bold", cursor: "pointer" }
                  }, "终审裁决")
                )
              )
            : React.createElement(
                React.Fragment,
                null,
                React.createElement("textarea", {
                  value: inputText,
                  onChange: function (e) { setInputText(e.target.value); },
                  placeholder: "输入你的辩词，提交后对手将立即反驳...",
                  style: { width: "100%", minHeight: "64px", padding: "9px 11px", borderRadius: "10px", border: "1px solid #DDD6C8", background: "#FAF8F4", fontSize: "12.5px", lineHeight: "1.55", outline: "none", resize: "none", fontFamily: "inherit" }
                }),
                React.createElement(
                  "div",
                  { style: { display: "flex", gap: "8px" } },
                  React.createElement("button", {
                    type: "button",
                    disabled: Boolean(busyMsg) || !inputText.trim(),
                    onClick: handleUserDuelSubmit,
                    style: { flex: 1, padding: "10px", borderRadius: "12px", border: "none", background: busyMsg ? "#9C9488" : "#1E1D1B", color: "#FFFFFF", fontSize: "12.5px", fontWeight: "bold", cursor: busyMsg ? "default" : "pointer" }
                  }, "提交辩词 · 交锋"),
                  React.createElement("button", {
                    type: "button",
                    disabled: Boolean(busyMsg) || (currentDebate.turns || []).length === 0,
                    onClick: function () {
                      setVerdictBBKing((allCurrentMembers[0] && allCurrentMembers[0].name) || "");
                      setShowVerdictModal(true);
                    },
                    style: { padding: "10px 14px", borderRadius: "12px", border: "1px solid #5B3221", background: "#FAF4F2", color: "#5B3221", fontSize: "12px", fontWeight: "bold", cursor: "pointer" }
                  }, "结束裁决")
                )
              )
        )
      ),

      // ==================== VIEW 3: 辩论归档列表 ====================
      view === "history" && React.createElement(
        "div",
        {
          className: "no-scrollbar",
          style: { flex: 1, overflowY: "auto", padding: "16px", maxWidth: "740px", width: "100%", margin: "0 auto", display: "flex", flexDirection: "column", gap: "10px" }
        },
        historyList.length === 0
          ? React.createElement("div", { style: { textAlign: "center", padding: "60px 16px", color: "#9A9388", fontSize: "13px" } }, "暂无辩论归档，回到卡轮挑一道辩题开辩吧。")
          : historyList.map(function (rec) {
              return React.createElement(
                "div",
                {
                  key: rec.id,
                  onClick: function () { setCurrentDebate(rec); setView("stage"); },
                  style: {
                    padding: "14px 16px",
                    borderRadius: "14px",
                    background: "#FFFFFF",
                    border: "1px solid #E6E1D6",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: "10px",
                    cursor: "pointer"
                  }
                },
                React.createElement(
                  "div",
                  { style: { minWidth: 0, flex: 1 } },
                  React.createElement("div", { style: { fontSize: "14px", fontWeight: "bold", color: "#282521" } }, "《" + rec.topicTitle + "》"),
                  React.createElement(
                    "div",
                    { style: { fontSize: "11.5px", color: "#7A7368", marginTop: "4px" } },
                    (rec.proTeam || []).map(function (m) { return m.name; }).join("/") + "  vs  " + (rec.conTeam || []).map(function (m) { return m.name; }).join("/")
                  ),
                  React.createElement(
                    "div",
                    { style: { fontSize: "10.5px", color: "#9C9488", marginTop: "3px" } },
                    (rec.verdict ? ("已终审 · " + rec.verdict.winnerLabel + " · BBKing：" + rec.verdict.bbkingName) : ("进行中 · 共 " + (rec.turns || []).length + " 轮发言")) + " · " + new Date(rec.createdAt || Date.now()).toLocaleDateString()
                  )
                ),
                React.createElement("button", {
                  type: "button",
                  onClick: async function (e) {
                    e.stopPropagation();
                    await deleteDebateRecord(rec.id);
                    setHistoryList(await loadAllDebates());
                  },
                  style: { padding: "5px 10px", borderRadius: "8px", border: "1px solid #E5DFD4", background: "#FAF8F4", color: "#8E8679", fontSize: "11px", cursor: "pointer", flexShrink: 0 }
                }, "删除")
              );
            })
      ),

      // ==================== 阵容配置抽屉 ====================
      showSetupDrawer && React.createElement(
        "div",
        {
          onClick: function () { setShowSetupDrawer(false); },
          style: { position: "fixed", inset: 0, background: "rgba(20,19,17,0.52)", zIndex: 10002, display: "flex", flexDirection: "column", justifyContent: "flex-end" }
        },
        React.createElement(
          "div",
          {
            onClick: function (e) { e.stopPropagation(); },
            className: "no-scrollbar",
            style: { width: "100%", maxHeight: "84vh", overflowY: "auto", background: "#FAF8F4", borderTopLeftRadius: "24px", borderTopRightRadius: "24px", padding: "20px", display: "flex", flexDirection: "column", gap: "14px" }
          },
          React.createElement(
            "div",
            { style: { display: "flex", justifyContent: "space-between", alignItems: "center" } },
            React.createElement(
              "div",
              null,
              React.createElement("div", { style: { fontSize: "16px", fontWeight: "bold", color: "#22201D" } }, "《" + focusedTopic.title + "》"),
              React.createElement("div", { style: { fontSize: "11px", color: "#8A8377", marginTop: "2px" } }, "配置本场辩论模式与参战阵容")
            ),
            React.createElement("button", { type: "button", onClick: function () { setShowSetupDrawer(false); }, style: { background: "none", border: "none", fontSize: "22px", color: "#999", cursor: "pointer" } }, "×")
          ),
          // 双模式切换
          React.createElement(
            "div",
            { style: { display: "flex", gap: "8px", padding: "4px", borderRadius: "12px", background: "#ECE8DF" } },
            [
              { k: "judge_watch", label: "名士互辩 · 我当评委" },
              { k: "user_duel", label: "双人亲战 · 我 vs 名士" }
            ].map(function (m) {
              var act = setupMode === m.k;
              return React.createElement("button", {
                key: m.k,
                type: "button",
                onClick: function () { setSetupMode(m.k); },
                style: { flex: 1, padding: "8px", borderRadius: "9px", border: "none", background: act ? "#1E1D1B" : "transparent", color: act ? "#FFFFFF" : "#6B655B", fontSize: "12px", fontWeight: "bold", cursor: "pointer" }
              }, m.label);
            })
          ),
          setupMode === "judge_watch"
            ? React.createElement(
                React.Fragment,
                null,
                React.createElement(
                  "div",
                  { style: { display: "flex", alignItems: "center", justifyContent: "space-between" } },
                  React.createElement("span", { style: { fontSize: "12px", fontWeight: "bold", color: "#5E574D" } }, "赛制人数"),
                  React.createElement(
                    "div",
                    { style: { display: "flex", gap: "6px" } },
                    ["1v1", "2v2"].map(function (f) {
                      var act = watchFormat === f;
                      return React.createElement("button", {
                        key: f,
                        type: "button",
                        onClick: function () {
                          setWatchFormat(f);
                          if (f === "1v1") {
                            setProIds(proIds.slice(0, 1));
                            setConIds(conIds.slice(0, 1));
                          }
                        },
                        style: { padding: "4px 12px", borderRadius: "999px", border: act ? "1px solid #1E1D1B" : "1px solid #D7D0C3", background: act ? "#1E1D1B" : "#FFFFFF", color: act ? "#FFFFFF" : "#6B645A", fontSize: "11.5px", fontWeight: "bold", cursor: "pointer" }
                      }, f);
                    })
                  )
                ),
                // 正方选人
                React.createElement(
                  "div",
                  null,
                  React.createElement("div", { style: { fontSize: "12px", fontWeight: "bold", color: "#9E4738", marginBottom: "6px" } }, "正方辩手（已选 " + proIds.length + "/" + (watchFormat === "2v2" ? 2 : 1) + "）"),
                  React.createElement(
                    "div",
                    { className: "no-scrollbar", style: { display: "flex", gap: "8px", overflowX: "auto", paddingBottom: "4px" } },
                    characters.map(function (c) {
                      var idStr = String(c.id);
                      var act = proIds.indexOf(idStr) !== -1;
                      return React.createElement(
                        "div",
                        {
                          key: c.id,
                          onClick: function () { toggleSideChar("pro", idStr); },
                          style: { flexShrink: 0, padding: "5px 10px", borderRadius: "12px", border: act ? "1.5px solid #9E4738" : "1px solid #E2DDD2", background: act ? "#FAF0ED" : "#FFFFFF", display: "flex", alignItems: "center", gap: "6px", cursor: "pointer" }
                        },
                        renderAvatarNode(React, c, 26),
                        React.createElement("span", { style: { fontSize: "12px", fontWeight: "bold", color: "#34302B" } }, c.name)
                      );
                    })
                  )
                ),
                // 反方选人
                React.createElement(
                  "div",
                  null,
                  React.createElement("div", { style: { fontSize: "12px", fontWeight: "bold", color: "#2B5B6C", marginBottom: "6px" } }, "反方辩手（已选 " + conIds.length + "/" + (watchFormat === "2v2" ? 2 : 1) + "）"),
                  React.createElement(
                    "div",
                    { className: "no-scrollbar", style: { display: "flex", gap: "8px", overflowX: "auto", paddingBottom: "4px" } },
                    characters.map(function (c) {
                      var idStr = String(c.id);
                      var act = conIds.indexOf(idStr) !== -1;
                      return React.createElement(
                        "div",
                        {
                          key: c.id,
                          onClick: function () { toggleSideChar("con", idStr); },
                          style: { flexShrink: 0, padding: "5px 10px", borderRadius: "12px", border: act ? "1.5px solid #2B5B6C" : "1px solid #E2DDD2", background: act ? "#EBF3F5" : "#FFFFFF", display: "flex", alignItems: "center", gap: "6px", cursor: "pointer" }
                        },
                        renderAvatarNode(React, c, 26),
                        React.createElement("span", { style: { fontSize: "12px", fontWeight: "bold", color: "#34302B" } }, c.name)
                      );
                    })
                  )
                ),
                React.createElement("button", {
                  type: "button",
                  onClick: function () { handleStartDebate(false); },
                  style: { width: "100%", padding: "12px", borderRadius: "12px", border: "none", background: "#1E1D1B", color: "#FFFFFF", fontSize: "13px", fontWeight: "bold", cursor: "pointer" }
                }, "正式开辩（结合人设、世界书与群聊上下文）")
              )
            : React.createElement(
                React.Fragment,
                null,
                React.createElement(
                  "div",
                  null,
                  React.createElement("div", { style: { fontSize: "12px", fontWeight: "bold", color: "#5E574D", marginBottom: "6px" } }, "选择交锋名士"),
                  React.createElement(
                    "div",
                    { className: "no-scrollbar", style: { display: "flex", gap: "8px", overflowX: "auto", paddingBottom: "4px" } },
                    characters.map(function (c) {
                      var act = String(c.id) === String(duelCharId);
                      return React.createElement(
                        "div",
                        {
                          key: c.id,
                          onClick: function () { setDuelCharId(String(c.id)); },
                          style: { flexShrink: 0, padding: "5px 10px", borderRadius: "12px", border: act ? "1.5px solid #1E1D1B" : "1px solid #E2DDD2", background: act ? "#EAE3D3" : "#FFFFFF", display: "flex", alignItems: "center", gap: "6px", cursor: "pointer" }
                        },
                        renderAvatarNode(React, c, 26),
                        React.createElement("span", { style: { fontSize: "12px", fontWeight: "bold", color: "#34302B" } }, c.name)
                      );
                    })
                  )
                ),
                React.createElement(
                  "div",
                  { style: { display: "flex", gap: "8px" } },
                  [
                    { k: "pro", label: "我执正方", col: "#9E4738" },
                    { k: "con", label: "我执反方", col: "#2B5B6C" }
                  ].map(function (s) {
                    var act = userSide === s.k;
                    return React.createElement("button", {
                      key: s.k,
                      type: "button",
                      onClick: function () { setUserSide(s.k); },
                      style: { flex: 1, padding: "9px", borderRadius: "10px", border: act ? ("1.5px solid " + s.col) : "1px solid #DCD5C7", background: act ? s.col : "#FFFFFF", color: act ? "#FFFFFF" : "#5E574D", fontSize: "12.5px", fontWeight: "bold", cursor: "pointer" }
                    }, s.label);
                  })
                ),
                React.createElement(
                  "div",
                  { style: { display: "flex", gap: "10px" } },
                  React.createElement("button", {
                    type: "button",
                    onClick: function () { handleStartDebate(false); },
                    style: { flex: 1, padding: "12px", borderRadius: "12px", border: "1px solid #CBBFA9", background: "#EFE9DC", color: "#574B37", fontSize: "12.5px", fontWeight: "bold", cursor: "pointer" }
                  }, "我先立论"),
                  React.createElement("button", {
                    type: "button",
                    onClick: function () { handleStartDebate(true); },
                    style: { flex: 1, padding: "12px", borderRadius: "12px", border: "none", background: "#1E1D1B", color: "#FFFFFF", fontSize: "12.5px", fontWeight: "bold", cursor: "pointer" }
                  }, "请 TA 先立论")
                )
              )
        )
      ),

      // ==================== 评委终审裁决弹窗 ====================
      showVerdictModal && React.createElement(
        "div",
        {
          onClick: function () { setShowVerdictModal(false); },
          style: { position: "fixed", inset: 0, background: "rgba(20,19,17,0.58)", zIndex: 10005, display: "flex", alignItems: "center", justifyContent: "center", padding: "16px" }
        },
        React.createElement(
          "div",
          {
            onClick: function (e) { e.stopPropagation(); },
            style: { width: "100%", maxWidth: "420px", background: "#FAF8F4", borderRadius: "20px", padding: "20px", display: "flex", flexDirection: "column", gap: "12px" }
          },
          React.createElement("div", { style: { fontSize: "16px", fontWeight: "bold", color: "#22201D" } }, "评委终审裁决"),
          React.createElement(
            "div",
            { style: { display: "flex", gap: "8px" } },
            [
              { k: "pro", label: "正方胜" },
              { k: "con", label: "反方胜" },
              { k: "draw", label: "势均力敌" }
            ].map(function (w) {
              var act = verdictWinner === w.k;
              return React.createElement("button", {
                key: w.k,
                type: "button",
                onClick: function () { setVerdictWinner(w.k); },
                style: { flex: 1, padding: "8px", borderRadius: "10px", border: act ? "1.5px solid #1E1D1B" : "1px solid #DCD5C7", background: act ? "#1E1D1B" : "#FFFFFF", color: act ? "#FFFFFF" : "#5E574D", fontSize: "12px", fontWeight: "bold", cursor: "pointer" }
              }, w.label);
            })
          ),
          React.createElement("div", { style: { fontSize: "12px", fontWeight: "bold", color: "#5E574D" } }, "授予本场最佳辩手（BBKing）"),
          React.createElement(
            "div",
            { style: { display: "flex", gap: "8px", flexWrap: "wrap" } },
            allCurrentMembers.map(function (m) {
              var act = verdictBBKing === m.name;
              return React.createElement("button", {
                key: String(m.id),
                type: "button",
                onClick: function () { setVerdictBBKing(m.name); },
                style: { padding: "6px 12px", borderRadius: "999px", border: act ? "1.5px solid #5B3221" : "1px solid #DCD5C7", background: act ? "#5B3221" : "#FFFFFF", color: act ? "#FFFFFF" : "#4A443C", fontSize: "12px", fontWeight: "bold", cursor: "pointer" }
              }, m.name);
            })
          ),
          React.createElement("textarea", {
            value: verdictNote,
            onChange: function (e) { setVerdictNote(e.target.value); },
            placeholder: "写下你的评委终审寄语（可选）...",
            style: { width: "100%", minHeight: "64px", padding: "9px 11px", borderRadius: "10px", border: "1px solid #DCD5C7", background: "#FFFFFF", fontSize: "12px", outline: "none", resize: "none", fontFamily: "inherit" }
          }),
          React.createElement(
            "div",
            { style: { display: "flex", gap: "8px" } },
            React.createElement("button", {
              type: "button",
              onClick: function () { setShowVerdictModal(false); },
              style: { flex: 1, padding: "10px", borderRadius: "10px", border: "1px solid #DCD5C7", background: "#FFFFFF", color: "#6E675C", fontSize: "12.5px", cursor: "pointer" }
            }, "再辩一会"),
            React.createElement("button", {
              type: "button",
              onClick: handleSubmitVerdict,
              style: { flex: 1, padding: "10px", borderRadius: "10px", border: "none", background: "#1E1D1B", color: "#FFFFFF", fontSize: "12.5px", fontWeight: "bold", cursor: "pointer" }
            }, "落槌定音 · 归档")
          )
        )
      ),

      // ==================== 自定义出题双 Tab 抽屉（我来出题 / 请名士出题） ====================
      showCreateTopicDrawer && React.createElement(
        "div",
        {
          onClick: function () { if (!createBusyMsg) setShowCreateTopicDrawer(false); },
          style: { position: "fixed", inset: 0, background: "rgba(20,19,17,0.54)", zIndex: 10006, display: "flex", flexDirection: "column", justifyContent: "flex-end" }
        },
        React.createElement(
          "div",
          {
            onClick: function (e) { e.stopPropagation(); },
            className: "no-scrollbar",
            style: { width: "100%", maxHeight: "86vh", overflowY: "auto", background: "#FAF8F4", borderTopLeftRadius: "24px", borderTopRightRadius: "24px", padding: "20px", display: "flex", flexDirection: "column", gap: "12px" }
          },
          React.createElement(
            "div",
            { style: { display: "flex", justifyContent: "space-between", alignItems: "center" } },
            React.createElement(
              "div",
              null,
              React.createElement("div", { style: { fontSize: "16px", fontWeight: "bold", color: "#22201D" } }, "新建思辨辩题"),
              React.createElement("div", { style: { fontSize: "11px", color: "#8A8377", marginTop: "2px" } }, "自己拟定辩题，或请一位传讯名士结合人设与记忆出题")
            ),
            React.createElement("button", { type: "button", onClick: function () { if (!createBusyMsg) setShowCreateTopicDrawer(false); }, style: { background: "none", border: "none", fontSize: "22px", color: "#999", cursor: "pointer" } }, "×")
          ),
          React.createElement(
            "div",
            { style: { display: "flex", gap: "8px", padding: "4px", borderRadius: "12px", background: "#ECE8DF" } },
            [
              { k: "user", label: "我来出题" },
              { k: "char", label: "请名士出题" }
            ].map(function (t) {
              var act = createTab === t.k;
              return React.createElement("button", {
                key: t.k,
                type: "button",
                onClick: function () {
                  setCreateTab(t.k);
                  if (t.k === "user") setDraftCreatorMeta({ isCharCreated: false, creatorName: "" });
                },
                style: { flex: 1, padding: "8px", borderRadius: "9px", border: "none", background: act ? "#1E1D1B" : "transparent", color: act ? "#FFFFFF" : "#6B655B", fontSize: "12.5px", fontWeight: "bold", cursor: "pointer" }
              }, t.label);
            })
          ),
          createTab === "char" && React.createElement(
            "div",
            { style: { display: "flex", flexDirection: "column", gap: "10px", padding: "12px", borderRadius: "14px", background: "#F2EFE8", border: "1px solid #E5DFD2" } },
            React.createElement("div", { style: { fontSize: "12px", fontWeight: "bold", color: "#5E574D" } }, "选择出题名士"),
            React.createElement(
              "div",
              { className: "no-scrollbar", style: { display: "flex", gap: "8px", overflowX: "auto", paddingBottom: "4px" } },
              characters.map(function (c) {
                var act = String(c.id) === String(createCharId);
                return React.createElement(
                  "div",
                  {
                    key: c.id,
                    onClick: function () { setCreateCharId(String(c.id)); },
                    style: { flexShrink: 0, padding: "5px 10px", borderRadius: "12px", border: act ? "1.5px solid #1E1D1B" : "1px solid #E0DACD", background: act ? "#EAE3D3" : "#FFFFFF", display: "flex", alignItems: "center", gap: "6px", cursor: "pointer" }
                  },
                  renderAvatarNode(React, c, 26),
                  React.createElement("span", { style: { fontSize: "12px", fontWeight: "bold", color: "#34302B" } }, c.name)
                );
              })
            ),
            React.createElement("input", {
              type: "text",
              value: createTopicHint,
              onChange: function (e) { setCreateTopicHint(e.target.value); },
              placeholder: "可选方向：如「关于权力与偏爱」（留空由名士自由发挥）",
              style: { width: "100%", padding: "9px 11px", borderRadius: "10px", border: "1px solid #DCD5C7", background: "#FFFFFF", fontSize: "12px", outline: "none", fontFamily: "inherit" }
            }),
            React.createElement("button", {
              type: "button",
              disabled: Boolean(createBusyMsg),
              onClick: handleCharGenerateTopic,
              style: { width: "100%", padding: "9px", borderRadius: "10px", border: "none", background: createBusyMsg ? "#9C9488" : "#5B3221", color: "#FFFFFF", fontSize: "12px", fontWeight: "bold", cursor: createBusyMsg ? "default" : "pointer" }
            }, createBusyMsg || "请 TA 亲自拟定辩题")
          ),
          React.createElement("input", {
            type: "text",
            value: draftTopicTitle,
            onChange: function (e) { setDraftTopicTitle(e.target.value); },
            placeholder: "辩题标题（如：如果能抹去一段痛苦回忆，要不要抹去）",
            style: { width: "100%", padding: "10px 12px", borderRadius: "10px", border: "1px solid #DDD6C8", background: "#FFFFFF", fontSize: "13px", fontWeight: "bold", outline: "none", fontFamily: "inherit" }
          }),
          React.createElement("input", {
            type: "text",
            value: draftProStance,
            onChange: function (e) { setDraftProStance(e.target.value); },
            placeholder: "正方立场（必填）",
            style: { width: "100%", padding: "9px 12px", borderRadius: "10px", border: "1px solid #E3C8C2", background: "#FAF4F2", fontSize: "12px", outline: "none", fontFamily: "inherit" }
          }),
          React.createElement("input", {
            type: "text",
            value: draftConStance,
            onChange: function (e) { setDraftConStance(e.target.value); },
            placeholder: "反方立场（必填）",
            style: { width: "100%", padding: "9px 12px", borderRadius: "10px", border: "1px solid #C5D9DF", background: "#F2F7F8", fontSize: "12px", outline: "none", fontFamily: "inherit" }
          }),
          React.createElement("input", {
            type: "text",
            value: draftTagline,
            onChange: function (e) { setDraftTagline(e.target.value); },
            placeholder: "一句话思辨导语（可选）",
            style: { width: "100%", padding: "9px 12px", borderRadius: "10px", border: "1px solid #DDD6C8", background: "#FFFFFF", fontSize: "12px", outline: "none", fontFamily: "inherit" }
          }),
          React.createElement("button", {
            type: "button",
            disabled: Boolean(createBusyMsg),
            onClick: handleSaveCustomTopic,
            style: { width: "100%", padding: "12px", borderRadius: "12px", border: "none", background: "#1E1D1B", color: "#FFFFFF", fontSize: "13px", fontWeight: "bold", cursor: "pointer", marginTop: "2px" }
          }, "保存并加入辩题卡轮")
        )
      )
    );
  }

  return {
    DEBATE_TOPICS: DEBATE_TOPICS,
    DEBATE_STAGES: DEBATE_STAGES,
    isValidSingleCharacter: isValidSingleCharacter,
    getStageLabelByTurnCount: getStageLabelByTurnCount,
    formatDebateHistoryWindow: formatDebateHistoryWindow,
    buildDebateSpeechPrompt: buildDebateSpeechPrompt,
    parseDebateSpeechJson: parseDebateSpeechJson,
    buildPostMatchReactionPrompt: buildPostMatchReactionPrompt,
    parseReactionsJson: parseReactionsJson,
    buildCustomTopicRecord: buildCustomTopicRecord,
    buildCharCreateTopicPrompt: buildCharCreateTopicPrompt,
    parseCharTopicJson: parseCharTopicJson,
    generateTopicByCharAI: generateTopicByCharAI,
    loadCustomTopics: loadCustomTopics,
    saveCustomTopic: saveCustomTopic,
    deleteCustomTopic: deleteCustomTopic,
    loadAllDebates: loadAllDebates,
    saveDebateRecord: saveDebateRecord,
    deleteDebateRecord: deleteDebateRecord,
    exportDebateReportToPng: exportDebateReportToPng,
    BestDebaterApp: BestDebaterApp
  };
});

