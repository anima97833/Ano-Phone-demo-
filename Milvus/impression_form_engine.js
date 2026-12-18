(function (global) {
  "use strict";

  var DB_NAME = "milvus_impression_forms_idb";
  var DB_VERSION = 2;
  var STORE_RECORDS = "records";
  var STORE_CUSTOM_TEMPLATES = "custom_templates";

  // ==================== 1. 10 套预制高人气印象填表主题 ====================
  var TEMPLATES = [
    {
      id: "tpl_first_now",
      code: "01",
      title: "初印象与现印象",
      subtitle: "第一眼误解与如今真实心动",
      questions: [
        "第一眼见到TA时的初印象",
        "如今对TA最真实的现印象",
        "相处后发现最意外的反差",
        "TA最容易让人心软的瞬间",
        "TA最让你想吐槽的小毛病",
        "最能代表TA的一个词",
        "TA生气或吃醋时的真实样子",
        "和TA待在一起时的安心感",
        "TA绝对不会轻易承认的弱点",
        "你偷偷记住的TA的一个习惯",
        "如果用一句话形容你们的关系",
        "现在最想亲口对TA说的话"
      ]
    },
    {
      id: "tpl_meaningless_28",
      code: "02",
      title: "无意义二十八问",
      subtitle: "全网热梗 · 用世间万物侧写TA",
      questions: [
        "01. TA像哪种天气",
        "02. 属于一天中的哪个时刻",
        "03. 靠近时闻到的气味",
        "04. 触碰TA时的温度感",
        "05. 最贴合TA的织物或材质",
        "06. 像世界上的哪一种声响",
        "07. 如果是一种水果",
        "08. 如果是一杯饮品或茶酒",
        "09. 第一直觉像哪种动物",
        "10. 像哪一种植物或花卉",
        "11. 脑海中浮现的代表色",
        "12. 像哪一种矿石或玉石",
        "13. 像哪一件乐器的音色",
        "14. 最契合一年中的哪个季节",
        "15. 像一间怎样的房间",
        "16. 像哪一种建筑或风景",
        "17. 像哪一种天象或星辰",
        "18. 如果是一把兵器或器物",
        "19. 属于二十四节气中的哪一个",
        "20. TA的字迹给人的感觉",
        "21. 走路或靠近时的步态节奏",
        "22. TA会做怎样的梦",
        "23. 像一本书里的哪一页",
        "24. 像哪一件被珍藏的旧物",
        "25. TA告别时会怎么转身",
        "26. TA会把秘密藏在哪里",
        "27. 别人看不见的真实底色",
        "28. 若写成结局，会是怎样的宿命"
      ]
    },
    {
      id: "tpl_imagery",
      code: "03",
      title: "万物意象侧写",
      subtitle: "光影、草木、诗句与未出口的词",
      questions: [
        "一缕属于TA的光影",
        "一味像TA的药材或香料",
        "一盏最配TA的茶或酒",
        "一句写尽TA神韵的诗",
        "一幅与TA气质相合的画",
        "一首听见就会想起TA的曲",
        "一场关于TA的雨或雪",
        "一座像极了TA的城",
        "一件TA绝不离身的贴身器物",
        "一处被TA藏得极深的伤口",
        "一个TA从未示人的秘密愿望",
        "一句停在唇边没说出口的话"
      ]
    },
    {
      id: "tpl_danger_zone",
      code: "04",
      title: "危险关系与底线",
      subtitle: "偏执、护短、嘴硬与不可触碰的禁区",
      questions: [
        "吵架冷战时谁会先低头",
        "三秒惹毛TA的最快方式",
        "哄好TA百试百灵的唯一秘诀",
        "TA吃醋时的嘴硬程度",
        "嘴上说不要，心里其实在想",
        "绝对不能触碰的逆鳞底线",
        "如果被背叛，TA会如何报复",
        "TA最护短、最讲不通道理的一面",
        "最怕被对方看穿的脆弱时刻",
        "占有欲爆发时的危险信号",
        "在权力与偏爱之间的真实排序",
        "哪怕与世界为敌也要守住的事"
      ]
    },
    {
      id: "tpl_midnight_10",
      code: "05",
      title: "深夜枕边悄悄话",
      subtitle: "卸下防备后的十个真心话",
      questions: [
        "深夜失眠时最常想起的事",
        "内心深处最害怕失去的东西",
        "从未对任何人说过的隐秘心事",
        "觉得对方最令人心动的瞬间",
        "如果明天世界终结，最后一句说什么",
        "最想和对方一起虚度的一个下午",
        "曾经悄悄替对方做过的小事",
        "最希望被对方怎样称呼或对待",
        "若能回到过去，最想改写哪一幕",
        "天亮之前想留给对方的一句话"
      ]
    },
    {
      id: "tpl_workplace",
      code: "06",
      title: "同僚背调与摸鱼表",
      subtitle: "靠谱程度、甩锅技巧与真实职场评价",
      questions: [
        "共事靠谱程度打分（满分10分）",
        "上班/值守时的摸鱼嫌疑",
        "出事时更擅长甩锅还是背锅",
        "议事开会时TA的真实内心OS",
        "拿到俸禄后第一件会做的事",
        "最适合当上司、下属还是搭档",
        "加班熬夜时的精神状态",
        "在同僚圈子里的真实口碑",
        "最不想和TA一起接的差事",
        "关键时刻最让人服气的本事",
        "如果要给TA颁一个职场锦旗",
        "年度绩效评语一句话总结"
      ]
    },
    {
      id: "tpl_modern_if",
      code: "07",
      title: "现代平行时空IF表",
      subtitle: "如果穿到现代，TA会过怎样的生活",
      questions: [
        "穿到现代最可能从事的职业",
        "手机微信头像会用什么图",
        "个性签名大概率会写什么",
        "朋友圈更新频率与画风",
        "深夜点外卖最常点什么",
        "如果养宠物，会养什么",
        "周末放假是宅家还是出门",
        "回微信消息的速度与习惯",
        "去KTV或聚会时的真实表现",
        "购物车里最常囤的东西",
        "谈恋爱是直球黏人还是嘴硬傲娇",
        "现代街头偶遇时会发生什么"
      ]
    },
    {
      id: "tpl_heartbeat",
      code: "08",
      title: "心动与嘴硬体检表",
      subtitle: "关于偏爱、占有欲与被拿捏的瞬间",
      questions: [
        "表达喜欢是直球还是弯弯绕",
        "嘴硬指数（0% ~ 100%）",
        "暗中吃飞醋时的小动作",
        "生病或受伤时怎么照顾对方",
        "收到对方礼物时的第一反应",
        "最容易被对方哪句话瞬间拿捏",
        "想念对方却见不到时会做什么",
        "在人群中一眼锁定对方的原因",
        "最容易脸红或失态的场景",
        "愿意为对方破例的一条原则",
        "对这段关系最贪心的念头",
        "心动体检最终诊断结论"
      ]
    },
    {
      id: "tpl_roast",
      code: "09",
      title: "塑料情谊吐槽大会",
      subtitle: "损友互啄 · 绝不留情面的毒舌真相",
      questions: [
        "最想往TA嘴里塞抹布的瞬间",
        "TA最大的自我认知误区",
        "你手里攥着的TA最离谱的糗事",
        "如果互换身体一天，你会拿TA干嘛",
        "最受不了TA的一个怪癖",
        "TA装帅/装深沉翻车的名场面",
        "如果把TA挂二手平台，商品简介怎么写",
        "TA最让人血压飙升的口头禅",
        "绝不肯借给TA的一样东西",
        "喝醉酒后TA会干出什么蠢事",
        "虽然嘴上嫌弃但还是忍不住帮TA的事",
        "用一句损友狠话结束本表"
      ]
    },
    {
      id: "tpl_year_end",
      code: "10",
      title: "岁末私藏与来年寄语",
      subtitle: "致共同走过的时光与未完待续",
      questions: [
        "这段日子里最难忘的一个共同瞬间",
        "最想认真感谢对方的一件事",
        "一直想道歉却没好意思开口的事",
        "在对方身上学到最珍贵的东西",
        "送给TA今年的专属年度关键词",
        "如果把共同回忆装进漂流瓶，你会放什么",
        "来年最想和TA一起完成的小事",
        "希望来年TA少一点什么烦恼",
        "想对一年后的TA说的一句话",
        "落款前最后一句私藏祝福"
      ]
    }
  ];

  // ==================== 2. 专属 IndexedDB（milvus_impression_forms_idb） ====================
  function openFormDB() {
    return new Promise(function (resolve, reject) {
      if (typeof indexedDB === "undefined") {
        reject(new Error("当前环境不支持 IndexedDB"));
        return;
      }
      var req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = function (e) {
        var db = e.target.result;
        if (!db.objectStoreNames.contains(STORE_RECORDS)) {
          db.createObjectStore(STORE_RECORDS, { keyPath: "id" });
        }
        if (!db.objectStoreNames.contains(STORE_CUSTOM_TEMPLATES)) {
          db.createObjectStore(STORE_CUSTOM_TEMPLATES, { keyPath: "id" });
        }
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error || new Error("打开印象表数据库失败")); };
    });
  }

  async function loadAllFormRecords() {
    try {
      var db = await openFormDB();
      return await new Promise(function (resolve) {
        var tx = db.transaction(STORE_RECORDS, "readonly");
        var req = tx.objectStore(STORE_RECORDS).getAll();
        req.onsuccess = function () {
          var arr = Array.isArray(req.result) ? req.result : [];
          arr.sort(function (a, b) { return (b.createdAt || 0) - (a.createdAt || 0); });
          resolve(arr);
        };
        req.onerror = function () { resolve([]); };
      });
    } catch (e) {
      return [];
    }
  }

  async function saveFormRecord(record) {
    if (!record || !record.id) return false;
    try {
      var db = await openFormDB();
      return await new Promise(function (resolve) {
        var tx = db.transaction(STORE_RECORDS, "readwrite");
        var req = tx.objectStore(STORE_RECORDS).put(record);
        req.onsuccess = function () { resolve(true); };
        req.onerror = function () { resolve(false); };
      });
    } catch (e) {
      return false;
    }
  }

  async function deleteFormRecord(recordId) {
    try {
      var db = await openFormDB();
      return await new Promise(function (resolve) {
        var tx = db.transaction(STORE_RECORDS, "readwrite");
        var req = tx.objectStore(STORE_RECORDS).delete(recordId);
        req.onsuccess = function () { resolve(true); };
        req.onerror = function () { resolve(false); };
      });
    } catch (e) {
      return false;
    }
  }

  async function loadCustomTemplates() {
    try {
      var db = await openFormDB();
      if (!db.objectStoreNames.contains(STORE_CUSTOM_TEMPLATES)) return [];
      return await new Promise(function (resolve) {
        var tx = db.transaction(STORE_CUSTOM_TEMPLATES, "readonly");
        var req = tx.objectStore(STORE_CUSTOM_TEMPLATES).getAll();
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

  async function saveCustomTemplate(tpl) {
    if (!tpl || !tpl.id) return false;
    try {
      var db = await openFormDB();
      if (!db.objectStoreNames.contains(STORE_CUSTOM_TEMPLATES)) return false;
      return await new Promise(function (resolve) {
        var tx = db.transaction(STORE_CUSTOM_TEMPLATES, "readwrite");
        var req = tx.objectStore(STORE_CUSTOM_TEMPLATES).put(tpl);
        req.onsuccess = function () { resolve(true); };
        req.onerror = function () { resolve(false); };
      });
    } catch (e) {
      return false;
    }
  }

  async function deleteCustomTemplate(tplId) {
    try {
      var db = await openFormDB();
      if (!db.objectStoreNames.contains(STORE_CUSTOM_TEMPLATES)) return false;
      return await new Promise(function (resolve) {
        var tx = db.transaction(STORE_CUSTOM_TEMPLATES, "readwrite");
        var req = tx.objectStore(STORE_CUSTOM_TEMPLATES).delete(tplId);
        req.onsuccess = function () { resolve(true); };
        req.onerror = function () { resolve(false); };
      });
    } catch (e) {
      return false;
    }
  }

  function parseBatchQuestionsText(rawText) {
    return String(rawText || "")
      .split(/\r?\n/)
      .map(function (line) { return line.trim(); })
      .filter(Boolean)
      .slice(0, 40);
  }

  function buildCustomTemplateRecord(opts) {
    var o = opts || {};
    var now = Number(o.createdAt) || Date.now();
    var title = String(o.title || "").trim().slice(0, 28);
    var creatorName = String(o.creatorName || "我").trim().slice(0, 20);
    var isCharCreated = Boolean(o.isCharCreated);
    var questions = Array.isArray(o.questions)
      ? o.questions.map(function (q) { return String(q || "").trim(); }).filter(Boolean).slice(0, 40)
      : parseBatchQuestionsText(o.questionsText || "");
    var subtitle = String(o.subtitle || "").trim().slice(0, 40) ||
      (isCharCreated ? ("由 " + creatorName + " 亲笔出题") : ("由 " + creatorName + " 自建"));
    return {
      id: o.id || ("custom_tpl_" + now + "_" + Math.random().toString(36).slice(2, 6)),
      code: isCharCreated ? "名士" : "自建",
      title: title || (isCharCreated ? (creatorName + "的专属问卷") : "自定义印象表"),
      subtitle: subtitle,
      creatorName: creatorName,
      isCustom: true,
      questions: questions,
      createdAt: now
    };
  }

  // ==================== 3. han-avatar-delivery 标准单人名士过滤 ====================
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
      } catch (e) {}
    }
    return [];
  }

  function formatRecentMessages(msgs, charName, userName, limit) {
    if (!Array.isArray(msgs) || msgs.length === 0) return "";
    var valid = msgs.filter(function (m) {
      return m && !m.recalled && !m.tap && typeof m.text === "string" && m.text.trim();
    });
    var slice = valid.slice(-(limit || 40));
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

  async function collectSharedGroupContext(charA, charB, allRawChats, limit) {
    var maxLines = limit || 30;
    var groups = (allRawChats || []).filter(isGroupRecord);
    var nameA = String(charA && charA.name || "").trim();
    var nameB = String(charB && charB.name || "").trim();
    var collected = [];

    for (var i = 0; i < groups.length; i++) {
      var g = groups[i];
      var mems = (g.profile && Array.isArray(g.profile.members)) ? g.profile.members : (Array.isArray(g.members) ? g.members : []);
      var hasA = mems.some(function (m) { return m && (String(m.id) === String(charA.id) || m.name === nameA); });
      var hasB = mems.some(function (m) { return m && (String(m.id) === String(charB.id) || m.name === nameB); });
      if (!hasA || !hasB) continue;
      var gMsgs = await safeGetChatMessages(g.id);
      var formatted = formatRecentMessages(gMsgs, g.name, "用户", maxLines);
      if (formatted) {
        collected.push("【群聊：" + (g.name || "雅集") + "】\n" + formatted);
      }
    }
    return collected.join("\n\n").slice(-3200);
  }

  function collectMemoryCapsules(charData) {
    try {
      var savedMem = JSON.parse(global.localStorage.getItem("t8_memory_config") || "{}");
      var mems = Array.isArray(savedMem.memories) ? savedMem.memories : [];
      if (mems.length === 0) return "";
      var charName = String(charData && charData.name || "");
      // 优先选择提及该角色或全局挂载的记忆胶囊
      var sorted = mems.slice().sort(function (a, b) {
        var aHit = charName && JSON.stringify(a).indexOf(charName) !== -1 ? 1 : 0;
        var bHit = charName && JSON.stringify(b).indexOf(charName) !== -1 ? 1 : 0;
        return bHit - aHit;
      });
      return sorted.slice(0, 8).map(function (m) {
        return (m.title ? "「" + m.title + "」" : "") + (m.content || m.text || "");
      }).filter(Boolean).join("\n").slice(0, 1800);
    } catch (e) {
      return "";
    }
  }

  function formatCharacterProfile(c, label) {
    if (!c) return "";
    var p = c.profile || {};
    var lines = [
      "【" + (label || "角色配置") + "】",
      "- 角色姓名与ID：" + (c.name || "未命名") + "（ID: " + (c.id !== undefined ? c.id : "未知") + "）"
    ];
    if (p.mbti) lines.push("- MBTI 性格类型：" + p.mbti);
    if (p.constellation || p.zodiac) lines.push("- 星座：" + (p.constellation || p.zodiac));
    if (p.style) lines.push("- 语言风格：" + p.style);
    if (p.personality) lines.push("- 性格特点：" + p.personality);
    if (p.background) lines.push("- 个人背景：" + p.background);
    return lines.join("\n");
  }

  // ==================== 4. AI 填表 Prompt 组装与防截断分批生成 ====================
  function splitQuestionsIntoBatches(questions, maxPerBatch) {
    var list = Array.isArray(questions) ? questions : [];
    var cap = maxPerBatch || 14;
    if (list.length <= cap) return [list];
    var mid = Math.ceil(list.length / 2);
    return [list.slice(0, mid), list.slice(mid)];
  }

  function buildImpressionFillPrompt(ctx) {
    var fillerChar = ctx.fillerChar;
    var targetType = ctx.targetType; // "char" | "user"
    var targetChar = ctx.targetChar;
    var myPersona = ctx.myPersona;
    var templateTitle = ctx.templateTitle || "印象填表";
    var questionsBatch = ctx.questionsBatch || [];
    var worldContext = ctx.worldContext || "";
    var groupContext = ctx.groupContext || "";
    var privateContext = ctx.privateContext || "";
    var memoryContext = ctx.memoryContext || "";

    var fillerName = (fillerChar && fillerChar.name) || "角色";
    var targetName = targetType === "user"
      ? ((fillerChar && fillerChar.profile && fillerChar.profile.userNickname) || (myPersona && myPersona.name) || "你")
      : ((targetChar && targetChar.name) || "对方");

    var sysPrompt = [
      "你现在完全化身填写者【" + fillerName + "】，正在亲手填写一份关于对方【" + targetName + "】的「" + templateTitle + "」。",
      "【最高铁律 · 严禁填错对象】整份问卷的每一道题问的都是被填写对象【" + targetName + "】，绝不是你【" + fillerName + "】自己！",
      "例如题目问“最喜欢的颜色”“口头禅”“隐藏的一面”“软肋”，全部必须是在描述、评价或猜测【" + targetName + "】，严禁写成【" + fillerName + "】的自我介绍。",
      "回答必须严格贴合你【" + fillerName + "】自身的性格、MBTI、星座、语言风格、个人背景、已开启的世界书设定及双方真实互动经历，自然使用“你”或对方称呼来指代【" + targetName + "】，绝不要像AI客服那样敷衍。必须严格输出纯 JSON 格式。"
    ].join("\n");

    var blocks = [];
    blocks.push(formatCharacterProfile(fillerChar, "填写者视角与口吻设定（这是你自己：" + fillerName + "，仅用于决定你的语气与视角，切勿把题目答成你的自我介绍）"));

    if (worldContext && String(worldContext).trim()) {
      blocks.push("【已开启的世界书设定】\n" + String(worldContext).trim().slice(0, 2200));
    }

    if (targetType === "user") {
      var uLines = ["【本次问卷的唯一被填写对象：" + targetName + "（所有题目必须围绕 TA 来写）】", "- 称呼：" + targetName];
      if (myPersona) {
        if (myPersona.name) uLines.push("- 身份名：" + myPersona.name);
        if (myPersona.personality) uLines.push("- 性格设定：" + myPersona.personality);
        if (myPersona.background) uLines.push("- 身份背景：" + myPersona.background);
      }
      blocks.push(uLines.join("\n"));
    } else if (targetChar) {
      blocks.push(formatCharacterProfile(targetChar, "本次问卷的唯一被填写对象：" + targetName + "（所有题目必须围绕 TA 来写）"));
    }

    if (targetType === "user") {
      if (memoryContext) blocks.push("【记忆胶囊】\n" + memoryContext);
      if (privateContext) blocks.push("【传讯私聊近期互动上下文（30~50条）】\n" + privateContext);
    } else {
      if (groupContext) blocks.push("【双方在群聊中的近期互动上下文（最多30条）】\n" + groupContext);
    }

    var qListText = questionsBatch.map(function (q, idx) {
      return (idx + 1) + ". " + q + "（描写对象：【" + targetName + "】）";
    }).join("\n");

    blocks.push([
      "【本次需要填写的题目（共 " + questionsBatch.length + " 题 · 全部描写对象均为：" + targetName + "）】",
      qListText,
      "",
      "【输出要求】",
      "1. 铁律复核：每一题的答案都必须是在写【" + targetName + "】，绝对禁止写成【" + fillerName + "】自己的情况！",
      "2. 请严格以【" + fillerName + "】的口吻、语气和性格回答每一题，每题字数 10~45 字为宜（精炼传神，像亲手填表一样自然）。",
      "3. JSON 中的 q 字段请保留原题干文字（不要带上括号里的描写对象提示），必须严格输出纯 JSON 对象，不要包裹 ```json，直接以 { 开头、} 结尾：",
      '{ "answers": [ { "q": "原题目", "a": "你写给' + targetName + '的亲笔内容" } ] }'
    ].join("\n"));

    return {
      sysPrompt: sysPrompt,
      userPrompt: blocks.join("\n\n")
    };
  }

  function parseAnswersJson(reply, expectedQuestions) {
    var raw = String(reply || "").replace(/```json|```/gi, "").trim();
    var arr = null;

    var tryParse = function (str) {
      if (!str) return null;
      try { return JSON.parse(str); } catch (e) { return null; }
    };

    // 1. 直接解析整段 JSON
    var parsed = tryParse(raw);
    if (parsed && Array.isArray(parsed.answers)) arr = parsed.answers;
    else if (Array.isArray(parsed)) arr = parsed;

    // 2. 精准提取 "answers": [...] 数组（免疫尾部多余 }} 如 "}]}} ）
    if (!arr) {
      var firstBracket = raw.indexOf("[");
      var lastBracket = raw.lastIndexOf("]");
      if (firstBracket !== -1 && lastBracket > firstBracket) {
        var arrSlice = raw.slice(firstBracket, lastBracket + 1);
        var parsedArr = tryParse(arrSlice);
        if (Array.isArray(parsedArr)) {
          arr = parsedArr;
        }
      }
    }

    // 3. 容错：去掉尾随逗号后重试
    if (!arr) {
      var mObj = raw.match(/\{[\s\S]*\}/);
      if (mObj) {
        var cleaned = mObj[0].replace(/,\s*([}\]])/g, "$1");
        while (cleaned.length > 2 && !arr) {
          var p2 = tryParse(cleaned);
          if (p2 && Array.isArray(p2.answers)) { arr = p2.answers; break; }
          if (cleaned.charAt(cleaned.length - 1) === "}") cleaned = cleaned.slice(0, -1).trim();
          else break;
        }
      }
    }

    // 4. 终极逐项正则兜底（免疫单个答案内未转义引号或截断）
    if (!arr) {
      var extracted = [];
      var itemRe = /"a"\s*:\s*"((?:[^"\\]|\\.)*)"/g;
      var m;
      while ((m = itemRe.exec(raw)) !== null) {
        var val = m[1].replace(/\\"/g, '"').replace(/\\n/g, "\n").trim();
        extracted.push({ a: val });
      }
      if (extracted.length > 0) arr = extracted;
    }

    var out = [];
    for (var i = 0; i < expectedQuestions.length; i++) {
      var qText = expectedQuestions[i];
      var ans = "";
      if (arr && arr[i]) {
        if (typeof arr[i] === "string") ans = arr[i].trim();
        else ans = String(arr[i].a || arr[i].answer || arr[i].text || "").trim();
      }
      out.push({ q: qText, a: ans || "（沉吟片刻，暂未落笔）" });
    }
    return out;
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
        function (err) { reject(new Error((err && err.message) || String(err || "AI 填表失败"))); }
      );
    });
  }

  async function generateColumnByAI(opts) {
    var template = opts.template;
    var fillerChar = opts.fillerChar;
    var targetType = opts.targetType;
    var targetChar = opts.targetChar;
    var myPersona = opts.myPersona;
    var allRawChats = opts.allRawChats || [];
    var onProgress = opts.onProgress;

    var worldContext = "";
    if (typeof global.getWorldBookContext === "function") {
      try { worldContext = await global.getWorldBookContext(); } catch (e) {}
    }

    var groupContext = "";
    var privateContext = "";
    var memoryContext = "";

    if (targetType === "user") {
      memoryContext = collectMemoryCapsules(fillerChar);
      var pMsgs = await safeGetChatMessages(fillerChar.id);
      var uName = (fillerChar.profile && fillerChar.profile.userNickname) || (myPersona && myPersona.name) || "用户";
      privateContext = formatRecentMessages(pMsgs, fillerChar.name, uName, 45);
    } else {
      groupContext = await collectSharedGroupContext(fillerChar, targetChar, allRawChats, 30);
    }

    var batches = splitQuestionsIntoBatches(template.questions, 14);
    var allAnswers = [];

    for (var b = 0; b < batches.length; b++) {
      if (onProgress) onProgress(fillerChar.name + " 正在填写（第 " + (b + 1) + "/" + batches.length + " 批）...");
      var built = buildImpressionFillPrompt({
        fillerChar: fillerChar,
        targetType: targetType,
        targetChar: targetChar,
        myPersona: myPersona,
        templateTitle: template.title,
        questionsBatch: batches[b],
        worldContext: worldContext,
        groupContext: groupContext,
        privateContext: privateContext,
        memoryContext: memoryContext
      });
      var reply = await callLLMJson(built.sysPrompt, built.userPrompt);
      var parsedBatch = parseAnswersJson(reply, batches[b]);
      allAnswers = allAnswers.concat(parsedBatch);
    }
    return allAnswers;
  }

  // ==================== 4B. 角色亲笔出题建表（AI 生成自定义问卷） ====================
  function buildCharCreateTemplatePrompt(ctx) {
    var creatorChar = ctx.creatorChar;
    var myPersona = ctx.myPersona;
    var topicHint = String(ctx.topicHint || "").trim();
    var questionCount = Number(ctx.questionCount) || 12;
    if (questionCount < 4) questionCount = 4;
    if (questionCount > 28) questionCount = 28;
    var worldContext = ctx.worldContext || "";
    var memoryContext = ctx.memoryContext || "";
    var privateContext = ctx.privateContext || "";

    var creatorName = (creatorChar && creatorChar.name) || "名士";
    var userName = (creatorChar && creatorChar.profile && creatorChar.profile.userNickname) || (myPersona && myPersona.name) || "对方";

    var sysPrompt = "你现在完全化身角色【" + creatorName + "】，正打算亲手设计一份专属的「印象填表」问卷（可用于你与【" + userName + "】互填，或交给其他人填）。请完全按照你自身的性格、MBTI、星座、语言风格、私心与你们的过往经历来构思标题、副标题与问题列表：问题要有网感、有反差感、有你独特的试探或趣味，绝不要像千篇一律的官方心理测试。必须严格输出纯 JSON 格式。";

    var blocks = [];
    blocks.push(formatCharacterProfile(creatorChar, "出题者自身完整角色配置"));

    var uLines = ["【参考对象：用户身份配置】", "- 称呼：" + userName];
    if (myPersona) {
      if (myPersona.name) uLines.push("- 身份名：" + myPersona.name);
      if (myPersona.personality) uLines.push("- 性格设定：" + myPersona.personality);
      if (myPersona.background) uLines.push("- 身份背景：" + myPersona.background);
    }
    blocks.push(uLines.join("\n"));

    if (worldContext && String(worldContext).trim()) {
      blocks.push("【已开启的世界书设定】\n" + String(worldContext).trim().slice(0, 2000));
    }
    if (memoryContext) {
      blocks.push("【记忆胶囊】\n" + memoryContext);
    }
    if (privateContext) {
      blocks.push("【传讯私聊近期互动上下文】\n" + privateContext);
    }

    blocks.push([
      "【出题任务】",
      "- 出题方向：" + (topicHint || "完全自由发挥，结合你自己的性格与你们的关系设计一份最想让对方填写的问卷"),
      "- 题目数量：恰好 " + questionCount + " 道题",
      "- 每道题字数控制在 6~26 字，简洁犀利、适合放入极简印象表格左侧题干列。",
      "- 必须严格输出纯 JSON 对象，不要包裹 ```json，直接以 { 开头、} 结尾：",
      '{ "title": "表格标题（6~14字）", "subtitle": "一句带本人语气的副标题（8~24字）", "questions": ["题目1", "题目2"] }'
    ].join("\n"));

    return {
      sysPrompt: sysPrompt,
      userPrompt: blocks.join("\n\n")
    };
  }

  function parseCharTemplateJson(reply, fallbackTitle, expectedCount) {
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

    var title = (obj && typeof obj.title === "string" && obj.title.trim()) || "";
    var subtitle = (obj && typeof obj.subtitle === "string" && obj.subtitle.trim()) || "";
    var questions = [];

    if (obj && Array.isArray(obj.questions)) {
      questions = obj.questions.map(function (item) {
        if (typeof item === "string") return item.trim();
        if (item && typeof item === "object") return String(item.q || item.question || item.text || "").trim();
        return "";
      }).filter(Boolean);
    }

    // 兜底：若对象解析失败，直接提取 questions 数组
    if (questions.length === 0) {
      var fb = raw.indexOf("[");
      var lb = raw.lastIndexOf("]");
      if (fb !== -1 && lb > fb) {
        var arr = tryParse(raw.slice(fb, lb + 1));
        if (Array.isArray(arr)) {
          questions = arr.map(function (x) {
            return typeof x === "string" ? x.trim() : String((x && (x.q || x.question || x.text)) || "").trim();
          }).filter(Boolean);
        }
      }
    }

    // 兜底：逐行正则提取 title / subtitle
    if (!title) {
      var mt = raw.match(/"title"\s*:\s*"((?:[^"\\]|\\.)*)"/);
      if (mt) title = mt[1].replace(/\\"/g, '"').trim();
    }
    if (!subtitle) {
      var ms = raw.match(/"subtitle"\s*:\s*"((?:[^"\\]|\\.)*)"/);
      if (ms) subtitle = ms[1].replace(/\\"/g, '"').trim();
    }

    // 终极兜底：按行切分编号题
    if (questions.length === 0) {
      questions = raw.split(/\r?\n/)
        .map(function (line) { return line.replace(/^\s*[\d一二三四五六七八九十]+[.、)\s]+/, "").replace(/^["'\-\*\s]+|["',\s]+$/g, "").trim(); })
        .filter(function (line) { return line.length >= 4 && line.length <= 48 && !/^[\{\}\[\]]$/.test(line) && line.indexOf('"title"') === -1 && line.indexOf('"subtitle"') === -1; })
        .slice(0, expectedCount || 16);
    }

    return {
      title: (title || fallbackTitle || "名士定制印象表").slice(0, 28),
      subtitle: subtitle.slice(0, 40),
      questions: questions.slice(0, 40)
    };
  }

  async function generateTemplateByCharAI(opts) {
    var creatorChar = opts.creatorChar;
    var myPersona = opts.myPersona;
    var topicHint = opts.topicHint || "";
    var questionCount = Number(opts.questionCount) || 12;
    var onProgress = opts.onProgress;

    if (onProgress) onProgress("正在采集 " + creatorChar.name + " 的人设与记忆...");
    var worldContext = "";
    if (typeof global.getWorldBookContext === "function") {
      try { worldContext = await global.getWorldBookContext(); } catch (e) {}
    }
    var memoryContext = collectMemoryCapsules(creatorChar);
    var pMsgs = await safeGetChatMessages(creatorChar.id);
    var uName = (creatorChar.profile && creatorChar.profile.userNickname) || (myPersona && myPersona.name) || "用户";
    var privateContext = formatRecentMessages(pMsgs, creatorChar.name, uName, 35);

    if (onProgress) onProgress(creatorChar.name + " 正在提笔构思题目...");
    var built = buildCharCreateTemplatePrompt({
      creatorChar: creatorChar,
      myPersona: myPersona,
      topicHint: topicHint,
      questionCount: questionCount,
      worldContext: worldContext,
      memoryContext: memoryContext,
      privateContext: privateContext
    });

    var reply = await callLLMJson(built.sysPrompt, built.userPrompt);
    return parseCharTemplateJson(reply, creatorChar.name + "的专属印象表", questionCount);
  }

  // ==================== 5. 原生 Canvas 高清莫兰迪表格导出 ====================
  function wrapCanvasText(ctx, text, maxWidth) {
    var chars = String(text || "").split("");
    var lines = [];
    var cur = "";
    for (var i = 0; i < chars.length; i++) {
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

  function exportRecordToPng(record) {
    if (typeof document === "undefined" || !record) return;
    var hasRight = Boolean(record.rightCol && Array.isArray(record.rightCol.answers) && record.rightCol.answers.length > 0);
    var W = hasRight ? 920 : 720;
    var padX = 48;
    var leftW = hasRight ? 210 : 220;
    var colGap = 24;
    var col1W = hasRight ? Math.floor((W - padX * 2 - leftW - colGap * 2) / 2) : (W - padX * 2 - leftW - colGap);
    var col2W = col1W;

    var tempCanvas = document.createElement("canvas");
    var tctx = tempCanvas.getContext("2d");
    var leftAnswers = (record.leftCol && record.leftCol.answers) || [];
    var rightAnswers = hasRight ? record.rightCol.answers : [];

    var rowLayouts = [];
    var totalH = 190;
    for (var i = 0; i < leftAnswers.length; i++) {
      var q = leftAnswers[i].q || "";
      var a1 = leftAnswers[i].a || "";
      var a2 = (hasRight && rightAnswers[i]) ? (rightAnswers[i].a || "") : "";
      tctx.font = "600 20px 'Noto Serif SC', 'Songti SC', serif";
      var qLines = wrapCanvasText(tctx, q, leftW - 12);
      tctx.font = "500 20px 'Noto Serif SC', 'Songti SC', serif";
      var a1Lines = wrapCanvasText(tctx, a1, col1W - 24);
      var a2Lines = hasRight ? wrapCanvasText(tctx, a2, col2W - 24) : [];
      var maxLineCount = Math.max(qLines.length, a1Lines.length, a2Lines.length, 1);
      var rowH = Math.max(76, maxLineCount * 32 + 34);
      rowLayouts.push({ qLines: qLines, a1Lines: a1Lines, a2Lines: a2Lines, rowH: rowH });
      totalH += rowH;
    }
    totalH += 80;

    var canvas = document.createElement("canvas");
    canvas.width = W;
    canvas.height = totalH;
    var ctx = canvas.getContext("2d");

    // 莫兰迪亚麻米白底
    ctx.fillStyle = "#F4F1EC";
    ctx.fillRect(0, 0, W, totalH);

    // 右侧高光燕麦列（复刻图 2 VVIP 列质感）
    var highlightX = hasRight ? (padX + leftW + colGap + col1W + colGap) : (padX + leftW + colGap);
    var highlightW = hasRight ? col2W : col1W;
    ctx.fillStyle = "#E6DFCE";
    ctx.fillRect(highlightX, 92, highlightW, totalH - 150);

    // 顶部主标题
    ctx.fillStyle = "#524C44";
    ctx.font = "700 30px 'Noto Serif SC', 'Songti SC', serif";
    ctx.textAlign = "center";
    ctx.fillText(record.templateTitle || "印象填表", W / 2, 58);

    // 列标题
    ctx.font = "700 21px 'Noto Serif SC', 'Songti SC', serif";
    ctx.fillStyle = "#8B7D65";
    ctx.fillText((record.leftCol && record.leftCol.header) || "印象记录", padX + leftW + colGap + col1W / 2, 138);
    if (hasRight) {
      ctx.fillStyle = "#7D6B4E";
      ctx.fillText((record.rightCol && record.rightCol.header) || "互填对照", highlightX + col2W / 2, 138);
    }

    var y = 175;
    for (var r = 0; r < rowLayouts.length; r++) {
      var rl = rowLayouts[r];
      // 柔和横向虚线
      ctx.save();
      ctx.setLineDash([4, 5]);
      ctx.strokeStyle = "rgba(138, 128, 114, 0.35)";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(padX, y);
      ctx.lineTo(W - padX, y);
      ctx.stroke();
      ctx.restore();

      var textYStart = y + 36;
      // 左侧题目
      ctx.fillStyle = "#58524A";
      ctx.font = "600 19px 'Noto Serif SC', 'Songti SC', serif";
      ctx.textAlign = "left";
      for (var ql = 0; ql < rl.qLines.length; ql++) {
        ctx.fillText(rl.qLines[ql], padX + 4, textYStart + ql * 30);
      }

      // 第一列内容
      ctx.fillStyle = "#6B645A";
      ctx.font = "500 19px 'Noto Serif SC', 'Songti SC', serif";
      ctx.textAlign = "center";
      for (var l1 = 0; l1 < rl.a1Lines.length; l1++) {
        ctx.fillText(rl.a1Lines[l1], padX + leftW + colGap + col1W / 2, textYStart + l1 * 30);
      }

      // 第二列内容
      if (hasRight) {
        ctx.fillStyle = "#5A4D39";
        for (var l2 = 0; l2 < rl.a2Lines.length; l2++) {
          ctx.fillText(rl.a2Lines[l2], highlightX + col2W / 2, textYStart + l2 * 30);
        }
      }

      y += rl.rowH;
    }

    ctx.fillStyle = "#9C9488";
    ctx.font = "400 14px 'Noto Serif SC', 'Songti SC', serif";
    ctx.textAlign = "center";
    ctx.fillText("印象填表 · " + new Date(record.createdAt || Date.now()).toLocaleDateString(), W / 2, totalH - 26);

    var a = document.createElement("a");
    a.href = canvas.toDataURL("image/png");
    a.download = (record.templateTitle || "印象填表") + "_" + Date.now() + ".png";
    a.click();
  }

  // ==================== 6. 极简手绘 SVG 图标（0 Emoji） ====================
  function renderForwardSvgIcon(React, size, color) {
    var sz = size || 14;
    var col = color || "currentColor";
    return React.createElement(
      "svg",
      {
        width: sz,
        height: sz,
        viewBox: "0 0 24 24",
        fill: "none",
        stroke: col,
        strokeWidth: "1.8",
        strokeLinecap: "round",
        strokeLinejoin: "round",
        style: { display: "block", flexShrink: 0 }
      },
      React.createElement("path", { d: "M22 2L11 13" }),
      React.createElement("path", { d: "M22 2L15 22L11 13L2 9L22 2Z" })
    );
  }

  function renderPlusSvgIcon(React, size, color) {
    var sz = size || 14;
    var col = color || "currentColor";
    return React.createElement(
      "svg",
      {
        width: sz,
        height: sz,
        viewBox: "0 0 24 24",
        fill: "none",
        stroke: col,
        strokeWidth: "2",
        strokeLinecap: "round",
        strokeLinejoin: "round",
        style: { display: "block", flexShrink: 0 }
      },
      React.createElement("path", { d: "M12 5V19" }),
      React.createElement("path", { d: "M5 12H19" })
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
        size: size || 34
      });
    }
    return React.createElement(
      "div",
      {
        style: {
          width: (size || 34) + "px",
          height: (size || 34) + "px",
          borderRadius: "50%",
          background: "#DFD7C8",
          color: "#5C5447",
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          fontSize: "13px",
          fontWeight: "bold",
          flexShrink: 0
        }
      },
      String(charObj.name || "?").slice(0, 1)
    );
  }

  // ==================== 7. 主应用 UI（图1 3D环形轮盘 + 图2 莫兰迪对照表） ====================
  function ImpressionFormApp(props) {
    var React = global.React;
    if (!React) return null;
    var onClose = props.onClose;

    var viewState = React.useState("carousel"); // "carousel" | "table" | "history"
    var view = viewState[0];
    var setView = viewState[1];

    // 3D 环形轮盘旋转角度
    var angleState = React.useState(0);
    var wheelAngle = angleState[0];
    var setWheelAngle = angleState[1];
    var dragRef = React.useRef({ active: false, startX: 0, startAngle: 0, moved: false });

    var charsState = React.useState([]);
    var characters = charsState[0];
    var setCharacters = charsState[1];

    var rawChatsState = React.useState([]);
    var allRawChats = rawChatsState[0];
    var setAllRawChats = rawChatsState[1];

    var recordsState = React.useState([]);
    var historyRecords = recordsState[0];
    var setHistoryRecords = recordsState[1];

    var customTplsState = React.useState([]);
    var customTemplates = customTplsState[0];
    var setCustomTemplates = customTplsState[1];

    var allTemplates = React.useMemo(function () {
      return TEMPLATES.concat(customTemplates);
    }, [customTemplates]);

    var setupOpenState = React.useState(false);
    var showSetupDrawer = setupOpenState[0];
    var setShowSetupDrawer = setupOpenState[1];

    // 新建表格抽屉状态（用户建表 / 角色出题建表）
    var createOpenState = React.useState(false);
    var showCreateDrawer = createOpenState[0];
    var setShowCreateDrawer = createOpenState[1];

    var createTabState = React.useState("user"); // "user" | "char"
    var createTab = createTabState[0];
    var setCreateTab = createTabState[1];

    var draftTitleState = React.useState("");
    var draftTitle = draftTitleState[0];
    var setDraftTitle = draftTitleState[1];

    var draftSubtitleState = React.useState("");
    var draftSubtitle = draftSubtitleState[0];
    var setDraftSubtitle = draftSubtitleState[1];

    var draftQuestionsTextState = React.useState("");
    var draftQuestionsText = draftQuestionsTextState[0];
    var setDraftQuestionsText = draftQuestionsTextState[1];

    var createCharIdState = React.useState("");
    var createCharId = createCharIdState[0];
    var setCreateCharId = createCharIdState[1];

    var createTopicHintState = React.useState("");
    var createTopicHint = createTopicHintState[0];
    var setCreateTopicHint = createTopicHintState[1];

    var createQCountState = React.useState(12);
    var createQCount = createQCountState[0];
    var setCreateQCount = createQCountState[1];

    var createBusyState = React.useState("");
    var createBusyMsg = createBusyState[0];
    var setCreateBusyMsg = createBusyState[1];

    var draftCreatorMetaState = React.useState({ isCharCreated: false, creatorName: "" });
    var draftCreatorMeta = draftCreatorMetaState[0];
    var setDraftCreatorMeta = draftCreatorMetaState[1];

    var activeTplState = React.useState(TEMPLATES[0]);
    var activeTemplate = activeTplState[0];
    var setActiveTemplate = activeTplState[1];

    // 选人配置状态
    var relModeState = React.useState("char_user"); // "char_user" | "char_char"
    var relMode = relModeState[0];
    var setRelMode = relModeState[1];

    var mutualState = React.useState(true);
    var isMutual = mutualState[0];
    var setIsMutual = mutualState[1];

    var charAState = React.useState("");
    var charAId = charAState[0];
    var setCharAId = charAState[1];

    var charBState = React.useState("");
    var charBId = charBState[0];
    var setCharBId = charBState[1];

    var curRecordState = React.useState(null);
    var currentRecord = curRecordState[0];
    var setCurrentRecord = curRecordState[1];

    var busyMsgState = React.useState("");
    var busyMsg = busyMsgState[0];
    var setBusyMsg = busyMsgState[1];

    var myPersona = React.useMemo(getActiveUserPersona, []);
    var userDisplayName = (myPersona && myPersona.name) || "我";

    // 加载单人名士列表 & 历史归档
    React.useEffect(function () {
      var cancelled = false;
      (async function () {
        var raw = [];
        if (global.chatCharacterStore && typeof global.chatCharacterStore.getAll === "function") {
          try { raw = (await global.chatCharacterStore.getAll()) || []; } catch (e) {}
        }
        var singles = raw.filter(isValidSingleCharacter);
        var recs = await loadAllFormRecords();
        var cTpls = await loadCustomTemplates();
        if (cancelled) return;
        setAllRawChats(raw);
        setCharacters(singles);
        setHistoryRecords(recs);
        setCustomTemplates(cTpls);
        if (singles.length > 0) {
          setCharAId(String(singles[0].id));
          setCreateCharId(String(singles[0].id));
        }
        if (singles.length > 1) setCharBId(String(singles[1].id));
      })();
      return function () { cancelled = true; };
    }, []);

    var tplLen = Math.max(1, allTemplates.length);
    var stepDeg = 360 / tplLen;
    var activeIndex = ((Math.round(-wheelAngle / stepDeg) % tplLen) + tplLen) % tplLen;
    var frontTemplate = allTemplates[activeIndex] || allTemplates[0];

    var spinToIndex = function (idx, totalOverride) {
      var len = totalOverride || tplLen;
      var sDeg = 360 / len;
      var curIdx = ((Math.round(-wheelAngle / sDeg) % len) + len) % len;
      var diff = idx - curIdx;
      if (diff > len / 2) diff -= len;
      if (diff < -len / 2) diff += len;
      setWheelAngle(function (a) { return Math.round(a / sDeg) * sDeg - diff * sDeg; });
    };

    var openForwardModal = function (rec) {
      if (!rec) return;
      if (global.ImpressionFormForwardEngine && typeof global.ImpressionFormForwardEngine.openForwardPicker === "function") {
        global.ImpressionFormForwardEngine.openForwardPicker(rec);
      } else {
        global.alert && global.alert("传讯转发引擎尚未加载，请刷新页面后重试");
      }
    };

    var handleSaveCustomTemplate = async function () {
      var qList = parseBatchQuestionsText(draftQuestionsText);
      if (qList.length < 2) {
        global.alert && global.alert("请至少输入 2 道题目（每行一题）");
        return;
      }
      var isCharGen = Boolean(draftCreatorMeta && draftCreatorMeta.isCharCreated);
      var newTpl = buildCustomTemplateRecord({
        title: draftTitle,
        subtitle: draftSubtitle,
        questions: qList,
        creatorName: isCharGen ? draftCreatorMeta.creatorName : userDisplayName,
        isCharCreated: isCharGen
      });
      await saveCustomTemplate(newTpl);
      var nextCustom = await loadCustomTemplates();
      var nextTotal = TEMPLATES.length + nextCustom.length;
      setCustomTemplates(nextCustom);
      setShowCreateDrawer(false);
      setDraftTitle("");
      setDraftSubtitle("");
      setDraftQuestionsText("");
      setCreateTopicHint("");
      setDraftCreatorMeta({ isCharCreated: false, creatorName: "" });
      // 自动旋转至新加入的卡片正面
      var newIdx = nextTotal - 1;
      setWheelAngle(-newIdx * (360 / nextTotal));
    };

    var handleCharGenerateTemplate = async function () {
      if (createBusyMsg) return;
      var cObj = findCharById(createCharId);
      if (!cObj) {
        global.alert && global.alert("请先选择一位出题名士");
        return;
      }
      setCreateBusyMsg("正在邀请 " + cObj.name + " 构思表格...");
      try {
        var res = await generateTemplateByCharAI({
          creatorChar: cObj,
          myPersona: myPersona,
          topicHint: createTopicHint,
          questionCount: createQCount,
          onProgress: setCreateBusyMsg
        });
        if (!res.questions || res.questions.length === 0) {
          throw new Error("未解析出有效题目，请重试");
        }
        setDraftTitle(res.title || (cObj.name + "的专属印象表"));
        setDraftSubtitle(res.subtitle || ("由 " + cObj.name + " 亲笔出题"));
        setDraftQuestionsText(res.questions.join("\n"));
        setDraftCreatorMeta({ isCharCreated: true, creatorName: cObj.name });
      } catch (err) {
        global.alert && global.alert(err.message || "名士出题失败，请重试");
      } finally {
        setCreateBusyMsg("");
      }
    };

    var handleDeleteFrontCustomTemplate = async function () {
      if (!frontTemplate || !frontTemplate.isCustom) return;
      if (global.confirm && !global.confirm("确认删除自建表格《" + frontTemplate.title + "》吗？已生成的历史记录不受影响。")) {
        return;
      }
      await deleteCustomTemplate(frontTemplate.id);
      var nextCustom = await loadCustomTemplates();
      setCustomTemplates(nextCustom);
      setWheelAngle(0);
    };

    var handlePointerDown = function (e) {
      var x = e.touches ? e.touches[0].clientX : e.clientX;
      dragRef.current = { active: true, startX: x, startAngle: wheelAngle, moved: false };
    };

    var handlePointerMove = function (e) {
      if (!dragRef.current.active) return;
      var x = e.touches ? e.touches[0].clientX : e.clientX;
      var dx = x - dragRef.current.startX;
      if (Math.abs(dx) > 6) dragRef.current.moved = true;
      setWheelAngle(dragRef.current.startAngle + dx * 0.34);
    };

    var handlePointerUp = function () {
      if (!dragRef.current.active) return;
      dragRef.current.active = false;
      setWheelAngle(function (a) { return Math.round(a / stepDeg) * stepDeg; });
    };

    var findCharById = function (idStr) {
      return characters.find(function (c) { return String(c.id) === String(idStr); }) || null;
    };

    var handleStartFill = async function (userFillsFirst) {
      var cA = findCharById(charAId);
      var cB = findCharById(charBId);
      if (!cA) {
        global.alert && global.alert("请先选择一位传讯名士");
        return;
      }
      if (relMode === "char_char" && (!cB || String(cA.id) === String(cB.id))) {
        global.alert && global.alert("请选择两位不同的名士");
        return;
      }

      setShowSetupDrawer(false);
      setView("table");

      // 模式 1：用户手填 + 可选右侧角色互填
      if (relMode === "char_user" && userFillsFirst) {
        var emptyLeft = activeTemplate.questions.map(function (q) { return { q: q, a: "" }; });
        var draftRec = {
          id: "imp_" + Date.now(),
          templateId: activeTemplate.id,
          templateTitle: activeTemplate.title,
          mode: isMutual ? "user_char_mutual" : "user_to_char",
          leftCol: {
            editable: true,
            fillerName: userDisplayName,
            targetName: cA.name,
            header: userDisplayName + " 眼中的 " + cA.name,
            answers: emptyLeft
          },
          rightCol: isMutual ? {
            editable: false,
            fillerId: cA.id,
            fillerName: cA.name,
            targetName: userDisplayName,
            header: cA.name + " 眼中的 " + userDisplayName,
            answers: []
          } : null,
          createdAt: Date.now()
        };
        setCurrentRecord(draftRec);
        await saveFormRecord(draftRec);
        setHistoryRecords(await loadAllFormRecords());
        return;
      }

      // 模式 2：AI 自动生成（角色填用户 / 角色填角色 / 角色互填）
      setBusyMsg("正在采集人设与聊天上下文...");
      try {
        if (relMode === "char_user") {
          var ansCharToUser = await generateColumnByAI({
            template: activeTemplate,
            fillerChar: cA,
            targetType: "user",
            myPersona: myPersona,
            allRawChats: allRawChats,
            onProgress: setBusyMsg
          });
          var rec1 = {
            id: "imp_" + Date.now(),
            templateId: activeTemplate.id,
            templateTitle: activeTemplate.title,
            mode: isMutual ? "char_user_mutual" : "char_to_user",
            leftCol: isMutual
              ? {
                  editable: true,
                  fillerName: userDisplayName,
                  targetName: cA.name,
                  header: userDisplayName + " 眼中的 " + cA.name + "（可手填）",
                  answers: activeTemplate.questions.map(function (q) { return { q: q, a: "" }; })
                }
              : {
                  editable: false,
                  fillerId: cA.id,
                  fillerName: cA.name,
                  targetName: userDisplayName,
                  header: cA.name + " 眼中的 " + userDisplayName,
                  answers: ansCharToUser
                },
            rightCol: isMutual
              ? {
                  editable: false,
                  fillerId: cA.id,
                  fillerName: cA.name,
                  targetName: userDisplayName,
                  header: cA.name + " 眼中的 " + userDisplayName,
                  answers: ansCharToUser
                }
              : null,
            createdAt: Date.now()
          };
          setCurrentRecord(rec1);
          await saveFormRecord(rec1);
          setHistoryRecords(await loadAllFormRecords());
        } else {
          // 角色 A 填 角色 B（+ 可选 B 填 A 互填）
          var ansAB = await generateColumnByAI({
            template: activeTemplate,
            fillerChar: cA,
            targetType: "char",
            targetChar: cB,
            allRawChats: allRawChats,
            onProgress: setBusyMsg
          });
          var ansBA = null;
          if (isMutual) {
            ansBA = await generateColumnByAI({
              template: activeTemplate,
              fillerChar: cB,
              targetType: "char",
              targetChar: cA,
              allRawChats: allRawChats,
              onProgress: setBusyMsg
            });
          }
          var rec2 = {
            id: "imp_" + Date.now(),
            templateId: activeTemplate.id,
            templateTitle: activeTemplate.title,
            mode: isMutual ? "char_char_mutual" : "char_to_char",
            leftCol: {
              editable: false,
              fillerId: cA.id,
              fillerName: cA.name,
              targetName: cB.name,
              header: cA.name + " 眼中的 " + cB.name,
              answers: ansAB
            },
            rightCol: isMutual
              ? {
                  editable: false,
                  fillerId: cB.id,
                  fillerName: cB.name,
                  targetName: cA.name,
                  header: cB.name + " 眼中的 " + cA.name,
                  answers: ansBA
                }
              : null,
            createdAt: Date.now()
          };
          setCurrentRecord(rec2);
          await saveFormRecord(rec2);
          setHistoryRecords(await loadAllFormRecords());
        }
      } catch (err) {
        global.alert && global.alert(err.message || "AI 填写失败，请重试");
      } finally {
        setBusyMsg("");
      }
    };

    var handleTriggerRightMutualAI = async function () {
      if (!currentRecord || !currentRecord.rightCol || busyMsg) return;
      var cA = findCharById(currentRecord.rightCol.fillerId);
      var tpl = allTemplates.find(function (t) { return t.id === currentRecord.templateId; }) || activeTemplate;
      if (!cA) return;
      setBusyMsg("正在邀请 " + cA.name + " 填写对你的印象...");
      try {
        var ans = await generateColumnByAI({
          template: tpl,
          fillerChar: cA,
          targetType: "user",
          myPersona: myPersona,
          allRawChats: allRawChats,
          onProgress: setBusyMsg
        });
        var nextRec = Object.assign({}, currentRecord, {
          rightCol: Object.assign({}, currentRecord.rightCol, { answers: ans })
        });
        setCurrentRecord(nextRec);
        await saveFormRecord(nextRec);
        setHistoryRecords(await loadAllFormRecords());
      } catch (err) {
        global.alert && global.alert(err.message || "生成失败");
      } finally {
        setBusyMsg("");
      }
    };

    var handleUpdateUserCell = function (rowIdx, val) {
      if (!currentRecord || !currentRecord.leftCol) return;
      var nextAnswers = currentRecord.leftCol.answers.map(function (item, idx) {
        return idx === rowIdx ? Object.assign({}, item, { a: val }) : item;
      });
      var nextRec = Object.assign({}, currentRecord, {
        leftCol: Object.assign({}, currentRecord.leftCol, { answers: nextAnswers })
      });
      setCurrentRecord(nextRec);
      saveFormRecord(nextRec);
    };

    var baseRadius = (typeof global.innerWidth === "number" && global.innerWidth < 460) ? 210 : 285;
    var ringRadius = Math.round(baseRadius * Math.max(1, allTemplates.length / 10));

    return React.createElement(
      "div",
      {
        style: {
          position: "fixed",
          inset: 0,
          zIndex: 9995,
          background: view === "table" ? "#F4F1EC" : "#F5F4F1",
          color: "#2C2A26",
          display: "flex",
          flexDirection: "column",
          fontFamily: "'Noto Serif SC', 'Source Han Serif SC', 'Songti SC', 'STSong', serif",
          overflow: "hidden"
        }
      },
      // 顶栏
      React.createElement(
        "div",
        {
          style: {
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "13px 16px",
            borderBottom: "1px solid rgba(140, 132, 118, 0.18)",
            flexShrink: 0
          }
        },
        React.createElement(
          "button",
          {
            type: "button",
            onClick: function () {
              if (view !== "carousel") setView("carousel");
              else if (onClose) onClose();
            },
            style: {
              padding: "5px 11px",
              borderRadius: "999px",
              border: "1px solid rgba(120, 112, 100, 0.25)",
              background: "#FFFFFF",
              color: "#4A463F",
              fontSize: "12px",
              fontWeight: "bold",
              cursor: "pointer"
            }
          },
          view === "carousel" ? "← 返回" : "← 主题轮盘"
        ),
        React.createElement(
          "div",
          { style: { fontSize: "15px", fontWeight: "bold", letterSpacing: "2px", color: "#3A3630" } },
          view === "history" ? "印象归档" : view === "table" && currentRecord ? currentRecord.templateTitle : "印象填表"
        ),
        React.createElement(
          "button",
          {
            type: "button",
            onClick: function () { setView(view === "history" ? "carousel" : "history"); },
            style: {
              padding: "5px 11px",
              borderRadius: "999px",
              border: "1px solid rgba(120, 112, 100, 0.25)",
              background: view === "history" ? "#2A2927" : "#FFFFFF",
              color: view === "history" ? "#FFFFFF" : "#4A463F",
              fontSize: "12px",
              fontWeight: "bold",
              cursor: "pointer"
            }
          },
          "归档 (" + historyRecords.length + ")"
        )
      ),

      // ==================== VIEW 1: 图1 极简 3D 环形旋转主题轮盘 ====================
      view === "carousel" && React.createElement(
        "div",
        {
          style: {
            flex: 1,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            position: "relative",
            userSelect: "none",
            touchAction: "pan-y"
          },
          onMouseDown: handlePointerDown,
          onMouseMove: handlePointerMove,
          onMouseUp: handlePointerUp,
          onMouseLeave: handlePointerUp,
          onTouchStart: handlePointerDown,
          onTouchMove: handlePointerMove,
          onTouchEnd: handlePointerUp
        },
        React.createElement(
          "div",
          { style: { fontSize: "11px", color: "#8F887D", letterSpacing: "2px", marginBottom: "22px" } },
          "左右滑动旋转 · 轻触正中卡片开启填表"
        ),
        React.createElement(
          "div",
          {
            style: {
              width: "100%",
              height: "280px",
              perspective: "1100px",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              overflow: "visible"
            }
          },
          React.createElement(
            "div",
            {
              style: {
                position: "relative",
                width: "152px",
                height: "224px",
                transformStyle: "preserve-3d",
                transform: "translateZ(-" + ringRadius + "px) rotateY(" + wheelAngle + "deg)",
                transition: dragRef.current.active ? "none" : "transform 0.42s cubic-bezier(0.22, 0.85, 0.32, 1)"
              }
            },
            allTemplates.map(function (tpl, idx) {
              var cardAngle = idx * stepDeg;
              var isFront = idx === activeIndex;
              return React.createElement(
                "div",
                {
                  key: tpl.id,
                  onClick: function () {
                    if (dragRef.current.moved) return;
                    if (!isFront) {
                      spinToIndex(idx);
                    } else {
                      setActiveTemplate(tpl);
                      setShowSetupDrawer(true);
                    }
                  },
                  style: {
                    position: "absolute",
                    inset: 0,
                    transformStyle: "preserve-3d",
                    transform: "rotateY(" + cardAngle + "deg) translateZ(" + ringRadius + "px)",
                    cursor: "pointer"
                  }
                },
                // 素白正面卡片（复刻图1）
                React.createElement(
                  "div",
                  {
                    style: {
                      position: "absolute",
                      inset: 0,
                      backfaceVisibility: "hidden",
                      WebkitBackfaceVisibility: "hidden",
                      borderRadius: "16px",
                      background: "#FFFFFF",
                      border: isFront ? "1.5px solid #2A2927" : "1px solid #C8C4BC",
                      boxShadow: isFront ? "0 14px 32px rgba(30,28,24,0.14)" : "0 4px 12px rgba(30,28,24,0.06)",
                      padding: "18px 14px",
                      display: "flex",
                      flexDirection: "column",
                      justifyContent: "space-between",
                      alignItems: "center",
                      textAlign: "center"
                    }
                  },
                  React.createElement("div", { style: { fontSize: "11px", color: "#9C968B", letterSpacing: "2px", fontWeight: "bold" } }, "NO." + tpl.code),
                  React.createElement(
                    "div",
                    null,
                    React.createElement("div", { style: { fontSize: "17px", fontWeight: "bold", color: "#23211E", lineHeight: "1.35" } }, tpl.title),
                    React.createElement("div", { style: { fontSize: "11px", color: "#8A8378", marginTop: "8px", lineHeight: "1.5" } }, tpl.subtitle)
                  ),
                  React.createElement(
                    "div",
                    {
                      style: {
                        fontSize: "10px",
                        padding: "3px 10px",
                        borderRadius: "999px",
                        background: isFront ? "#23211E" : "#F2EFE9",
                        color: isFront ? "#FFFFFF" : "#7B756A",
                        fontWeight: "bold"
                      }
                    },
                    isFront ? ("进入 · " + tpl.questions.length + " 题") : (tpl.questions.length + " 题")
                  )
                ),
                // 炭黑背面卡片（复刻图1黑背纵深效果）
                React.createElement(
                  "div",
                  {
                    style: {
                      position: "absolute",
                      inset: 0,
                      backfaceVisibility: "hidden",
                      WebkitBackfaceVisibility: "hidden",
                      transform: "rotateY(180deg)",
                      borderRadius: "16px",
                      background: "#1E1F22",
                      border: "1px solid #35373C",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      color: "rgba(255,255,255,0.28)",
                      fontSize: "12px",
                      letterSpacing: "3px"
                    }
                  },
                  tpl.code
                )
              );
            })
          )
        ),
        // 底部左右切换 & 立即填表按钮 + 新建表格入口
        React.createElement(
          "div",
          { style: { display: "flex", alignItems: "center", gap: "14px", marginTop: "28px" } },
          React.createElement("button", {
            type: "button",
            onClick: function () { spinToIndex((activeIndex - 1 + tplLen) % tplLen); },
            style: { width: "36px", height: "36px", borderRadius: "50%", border: "1px solid #D0CBC2", background: "#FFFFFF", color: "#3A3630", fontSize: "15px", cursor: "pointer" }
          }, "‹"),
          React.createElement("button", {
            type: "button",
            onClick: function () { setActiveTemplate(frontTemplate); setShowSetupDrawer(true); },
            style: {
              padding: "10px 26px",
              borderRadius: "999px",
              border: "none",
              background: "#23211E",
              color: "#FFFFFF",
              fontSize: "13px",
              fontWeight: "bold",
              letterSpacing: "1px",
              cursor: "pointer"
            }
          }, "选择此主题填表"),
          React.createElement("button", {
            type: "button",
            onClick: function () { spinToIndex((activeIndex + 1) % tplLen); },
            style: { width: "36px", height: "36px", borderRadius: "50%", border: "1px solid #D0CBC2", background: "#FFFFFF", color: "#3A3630", fontSize: "15px", cursor: "pointer" }
          }, "›")
        ),
        React.createElement(
          "div",
          { style: { display: "flex", alignItems: "center", gap: "10px", marginTop: "14px" } },
          React.createElement(
            "button",
            {
              type: "button",
              onClick: function () { setShowCreateDrawer(true); },
              style: {
                display: "inline-flex",
                alignItems: "center",
                gap: "5px",
                padding: "7px 16px",
                borderRadius: "999px",
                border: "1px solid #CBBFA9",
                background: "#EAE3D3",
                color: "#574B37",
                fontSize: "12px",
                fontWeight: "bold",
                cursor: "pointer"
              }
            },
            renderPlusSvgIcon(React, 13, "#574B37"),
            "新建表格（自建 / 请名士出题）"
          ),
          frontTemplate && frontTemplate.isCustom && React.createElement(
            "button",
            {
              type: "button",
              onClick: handleDeleteFrontCustomTemplate,
              style: {
                padding: "7px 12px",
                borderRadius: "999px",
                border: "1px solid #E2DAD0",
                background: "#FFFFFF",
                color: "#8E8478",
                fontSize: "11.5px",
                cursor: "pointer"
              }
            },
            "删除此自建表"
          )
        )
      ),

      // ==================== VIEW 2: 图2 莫兰迪奶茶极简对照表 ====================
      view === "table" && React.createElement(
        "div",
        {
          className: "no-scrollbar",
          style: { flex: 1, overflowY: "auto", padding: "16px 14px 36px", maxWidth: "780px", width: "100%", margin: "0 auto" }
        },
        busyMsg && React.createElement(
          "div",
          {
            style: {
              padding: "14px",
              borderRadius: "14px",
              background: "#EAE3D3",
              color: "#6B5B42",
              textAlign: "center",
              fontSize: "13px",
              fontWeight: "bold",
              marginBottom: "14px"
            }
          },
          busyMsg
        ),
        currentRecord && React.createElement(
          React.Fragment,
          null,
          // 顶部操作栏（互填触发 + 导出长图）
          React.createElement(
            "div",
            { style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px", marginBottom: "14px", flexWrap: "wrap" } },
            React.createElement(
              "div",
              { style: { fontSize: "11px", color: "#8C8376" } },
              "已自动存入历史归档 · " + new Date(currentRecord.createdAt || Date.now()).toLocaleString()
            ),
            React.createElement(
              "div",
              { style: { display: "flex", gap: "8px" } },
              currentRecord.rightCol && (!currentRecord.rightCol.answers || currentRecord.rightCol.answers.length === 0) && React.createElement("button", {
                type: "button",
                disabled: Boolean(busyMsg),
                onClick: handleTriggerRightMutualAI,
                style: {
                  padding: "6px 12px",
                  borderRadius: "999px",
                  border: "none",
                  background: "#5A7D6C",
                  color: "#FFFFFF",
                  fontSize: "11.5px",
                  fontWeight: "bold",
                  cursor: "pointer"
                }
              }, "请 " + currentRecord.rightCol.fillerName + " 也来填我"),
              React.createElement(
                "button",
                {
                  type: "button",
                  onClick: function () { openForwardModal(currentRecord); },
                  style: {
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "5px",
                    padding: "6px 12px",
                    borderRadius: "999px",
                    border: "1px solid #2A2927",
                    background: "#2A2927",
                    color: "#FFFFFF",
                    fontSize: "11.5px",
                    fontWeight: "bold",
                    cursor: "pointer"
                  }
                },
                renderForwardSvgIcon(React, 12, "#FFFFFF"),
                "转发给名士"
              ),
              React.createElement("button", {
                type: "button",
                onClick: function () { exportRecordToPng(currentRecord); },
                style: {
                  padding: "6px 12px",
                  borderRadius: "999px",
                  border: "1px solid #CBBFA9",
                  background: "#EAE3D3",
                  color: "#695A42",
                  fontSize: "11.5px",
                  fontWeight: "bold",
                  cursor: "pointer"
                }
              }, "导出高清长图")
            )
          ),
          // 莫兰迪表格主体（复刻图2：左题目列 + 中内容列 + 右暖燕麦高光列）
          (function () {
            var hasRight = Boolean(currentRecord.rightCol && currentRecord.rightCol.answers && currentRecord.rightCol.answers.length > 0);
            var gridCols = hasRight ? "minmax(88px, 0.95fr) 1.25fr 1.25fr" : "minmax(100px, 0.9fr) 1.6fr";
            var rows = (currentRecord.leftCol && currentRecord.leftCol.answers) || [];
            var rightRows = hasRight ? currentRecord.rightCol.answers : [];

            return React.createElement(
              "div",
              { style: { borderRadius: "16px", overflow: "hidden", background: "#F4F1EC" } },
              // 表头
              React.createElement(
                "div",
                { style: { display: "grid", gridTemplateColumns: gridCols, alignItems: "stretch" } },
                React.createElement("div", { style: { padding: "14px 8px" } }),
                React.createElement(
                  "div",
                  {
                    style: {
                      padding: "14px 10px",
                      textAlign: "center",
                      fontSize: "13px",
                      fontWeight: "bold",
                      color: "#8B7D65",
                      background: hasRight ? "transparent" : "#E6DFCE"
                    }
                  },
                  currentRecord.leftCol.header
                ),
                hasRight && React.createElement(
                  "div",
                  {
                    style: {
                      padding: "14px 10px",
                      textAlign: "center",
                      fontSize: "13px",
                      fontWeight: "bold",
                      color: "#7A6748",
                      background: "#E6DFCE"
                    }
                  },
                  currentRecord.rightCol.header
                )
              ),
              // 行数据
              rows.map(function (row, idx) {
                var rAns = hasRight && rightRows[idx] ? rightRows[idx].a : "";
                return React.createElement(
                  "div",
                  {
                    key: idx,
                    style: {
                      display: "grid",
                      gridTemplateColumns: gridCols,
                      alignItems: "stretch",
                      borderTop: "1px dashed rgba(138, 128, 114, 0.30)"
                    }
                  },
                  React.createElement(
                    "div",
                    {
                      style: {
                        padding: "14px 8px",
                        fontSize: "12.5px",
                        fontWeight: "bold",
                        color: "#58524A",
                        lineHeight: "1.5",
                        display: "flex",
                        alignItems: "center"
                      }
                    },
                    row.q
                  ),
                  React.createElement(
                    "div",
                    {
                      style: {
                        padding: "12px 10px",
                        fontSize: "12.5px",
                        color: "#6B645A",
                        lineHeight: "1.65",
                        background: hasRight ? "transparent" : "#E6DFCE",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        textAlign: "center"
                      }
                    },
                    currentRecord.leftCol.editable
                      ? React.createElement("textarea", {
                          value: row.a || "",
                          onChange: function (e) { handleUpdateUserCell(idx, e.target.value); },
                          placeholder: "点击填写你的印象...",
                          style: {
                            width: "100%",
                            minHeight: "48px",
                            padding: "6px 7px",
                            borderRadius: "8px",
                            border: "1px solid rgba(155, 145, 130, 0.3)",
                            background: "rgba(255,255,255,0.68)",
                            color: "#4E4840",
                            fontSize: "12px",
                            lineHeight: "1.5",
                            outline: "none",
                            resize: "vertical",
                            fontFamily: "inherit"
                          }
                        })
                      : row.a
                  ),
                  hasRight && React.createElement(
                    "div",
                    {
                      style: {
                        padding: "12px 10px",
                        fontSize: "12.5px",
                        color: "#574B37",
                        lineHeight: "1.65",
                        background: "#E6DFCE",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        textAlign: "center"
                      }
                    },
                    rAns
                  ),
                  global.ImpressionFormReviewEngine &&
                  typeof global.ImpressionFormReviewEngine.RowAnnotationBar === "function" &&
                  React.createElement(global.ImpressionFormReviewEngine.RowAnnotationBar, {
                    record: currentRecord,
                    rowIdx: idx,
                    question: row.q,
                    leftAnswer: row.a || "",
                    rightAnswer: rAns || "",
                    findCharById: findCharById,
                    findCharByName: function (nm) {
                      return characters.find(function (c) { return c && c.name === nm; }) || null;
                    },
                    myPersona: myPersona,
                    onSaveRowAnnotation: async function (rIdx, noteObj) {
                      var nextMap = Object.assign({}, currentRecord.rowAnnotations || {});
                      if (noteObj) nextMap[String(rIdx)] = noteObj;
                      else delete nextMap[String(rIdx)];
                      var nextRec = Object.assign({}, currentRecord, { rowAnnotations: nextMap });
                      setCurrentRecord(nextRec);
                      await saveFormRecord(nextRec);
                      setHistoryRecords(await loadAllFormRecords());
                    }
                  })
                );
              })
            );
          })(),
          global.ImpressionFormReviewEngine &&
          typeof global.ImpressionFormReviewEngine.MutualReviewPanel === "function" &&
          React.createElement(global.ImpressionFormReviewEngine.MutualReviewPanel, {
            record: currentRecord,
            findCharById: findCharById,
            findCharByName: function (nm) {
              return characters.find(function (c) { return c && c.name === nm; }) || null;
            },
            myPersona: myPersona,
            onSaveReview: async function (nextReview) {
              var nextRec = Object.assign({}, currentRecord, { mutualReview: nextReview });
              setCurrentRecord(nextRec);
              await saveFormRecord(nextRec);
              setHistoryRecords(await loadAllFormRecords());
            }
          })
        )
      ),

      // ==================== VIEW 3: 历史归档列表 ====================
      view === "history" && React.createElement(
        "div",
        {
          className: "no-scrollbar",
          style: { flex: 1, overflowY: "auto", padding: "16px", maxWidth: "720px", width: "100%", margin: "0 auto", display: "flex", flexDirection: "column", gap: "10px" }
        },
        historyRecords.length === 0
          ? React.createElement("div", { style: { textAlign: "center", padding: "60px 16px", color: "#9A9388", fontSize: "13px" } }, "暂无已填印象表，回到主题轮盘挑一套开始吧。")
          : historyRecords.map(function (rec) {
              return React.createElement(
                "div",
                {
                  key: rec.id,
                  onClick: function () { setCurrentRecord(rec); setView("table"); },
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
                  React.createElement("div", { style: { fontSize: "14px", fontWeight: "bold", color: "#38342E" } }, rec.templateTitle),
                  React.createElement(
                    "div",
                    { style: { fontSize: "11.5px", color: "#7E776B", marginTop: "4px" } },
                    (rec.leftCol && rec.leftCol.header) + (rec.rightCol ? ("  vs  " + rec.rightCol.header) : "")
                  ),
                  React.createElement("div", { style: { fontSize: "10.5px", color: "#A49D91", marginTop: "3px" } }, new Date(rec.createdAt || Date.now()).toLocaleString())
                ),
                React.createElement(
                  "div",
                  { style: { display: "flex", alignItems: "center", gap: "6px", flexShrink: 0 } },
                  React.createElement(
                    "button",
                    {
                      type: "button",
                      title: "转发给传讯名士",
                      onClick: function (e) {
                        e.stopPropagation();
                        openForwardModal(rec);
                      },
                      style: {
                        display: "inline-flex",
                        alignItems: "center",
                        gap: "4px",
                        padding: "5px 10px",
                        borderRadius: "8px",
                        border: "1px solid #CBBFA9",
                        background: "#EFE9DC",
                        color: "#5C4E3A",
                        fontSize: "11px",
                        fontWeight: "bold",
                        cursor: "pointer"
                      }
                    },
                    renderForwardSvgIcon(React, 11, "#5C4E3A"),
                    "转发"
                  ),
                  React.createElement("button", {
                    type: "button",
                    onClick: async function (e) {
                      e.stopPropagation();
                      await deleteFormRecord(rec.id);
                      setHistoryRecords(await loadAllFormRecords());
                    },
                    style: { padding: "5px 10px", borderRadius: "8px", border: "1px solid #E5DFD4", background: "#FAF8F4", color: "#8E8679", fontSize: "11px", cursor: "pointer" }
                  }, "删除")
                )
              );
            })
      ),

      // ==================== 选人 & 互填配置抽屉 ====================
      showSetupDrawer && React.createElement(
        "div",
        {
          onClick: function () { setShowSetupDrawer(false); },
          style: {
            position: "fixed",
            inset: 0,
            background: "rgba(20, 19, 17, 0.52)",
            zIndex: 10002,
            display: "flex",
            flexDirection: "column",
            justifyContent: "flex-end"
          }
        },
        React.createElement(
          "div",
          {
            onClick: function (e) { e.stopPropagation(); },
            className: "no-scrollbar",
            style: {
              width: "100%",
              maxHeight: "82vh",
              overflowY: "auto",
              background: "#FAF8F4",
              borderTopLeftRadius: "24px",
              borderTopRightRadius: "24px",
              padding: "20px",
              display: "flex",
              flexDirection: "column",
              gap: "14px"
            }
          },
          React.createElement(
            "div",
            { style: { display: "flex", justifyContent: "space-between", alignItems: "center" } },
            React.createElement(
              "div",
              null,
              React.createElement("div", { style: { fontSize: "16px", fontWeight: "bold", color: "#2C2925" } }, activeTemplate.title),
              React.createElement("div", { style: { fontSize: "11px", color: "#8A8377", marginTop: "2px" } }, activeTemplate.subtitle + " · 共 " + activeTemplate.questions.length + " 题")
            ),
            React.createElement("button", { type: "button", onClick: function () { setShowSetupDrawer(false); }, style: { background: "none", border: "none", fontSize: "22px", color: "#999", cursor: "pointer" } }, "×")
          ),
          // 关系模式切换：用户↔角色 / 角色↔角色
          React.createElement(
            "div",
            { style: { display: "flex", gap: "8px", padding: "4px", borderRadius: "12px", background: "#ECE8DF" } },
            [
              { k: "char_user", label: "用户 ↔ 角色" },
              { k: "char_char", label: "角色 ↔ 角色" }
            ].map(function (m) {
              var act = relMode === m.k;
              return React.createElement("button", {
                key: m.k,
                type: "button",
                onClick: function () { setRelMode(m.k); },
                style: {
                  flex: 1,
                  padding: "8px",
                  borderRadius: "9px",
                  border: "none",
                  background: act ? "#23211E" : "transparent",
                  color: act ? "#FFFFFF" : "#6B655B",
                  fontSize: "12.5px",
                  fontWeight: "bold",
                  cursor: "pointer"
                }
              }, m.label);
            })
          ),
          // 角色 A 选择列表
          React.createElement(
            "div",
            null,
            React.createElement("div", { style: { fontSize: "12px", fontWeight: "bold", color: "#6D665C", marginBottom: "8px" } }, relMode === "char_user" ? "选择传讯名士" : "选择填写者（名士 A）"),
            React.createElement(
              "div",
              { className: "no-scrollbar", style: { display: "flex", gap: "8px", overflowX: "auto", paddingBottom: "4px" } },
              characters.map(function (c) {
                var act = String(c.id) === String(charAId);
                return React.createElement(
                  "div",
                  {
                    key: c.id,
                    onClick: function () { setCharAId(String(c.id)); },
                    style: {
                      flexShrink: 0,
                      padding: "6px 10px",
                      borderRadius: "12px",
                      border: act ? "1.5px solid #23211E" : "1px solid #E2DDD2",
                      background: act ? "#EAE3D3" : "#FFFFFF",
                      display: "flex",
                      alignItems: "center",
                      gap: "6px",
                      cursor: "pointer"
                    }
                  },
                  renderAvatarNode(React, c, 28),
                  React.createElement("span", { style: { fontSize: "12px", fontWeight: "bold", color: "#34302B" } }, c.name)
                );
              })
            )
          ),
          // 角色 B 选择列表（仅角色↔角色模式）
          relMode === "char_char" && React.createElement(
            "div",
            null,
            React.createElement("div", { style: { fontSize: "12px", fontWeight: "bold", color: "#6D665C", marginBottom: "8px" } }, "选择被填写对象（名士 B）"),
            React.createElement(
              "div",
              { className: "no-scrollbar", style: { display: "flex", gap: "8px", overflowX: "auto", paddingBottom: "4px" } },
              characters.map(function (c) {
                var act = String(c.id) === String(charBId);
                return React.createElement(
                  "div",
                  {
                    key: c.id,
                    onClick: function () { setCharBId(String(c.id)); },
                    style: {
                      flexShrink: 0,
                      padding: "6px 10px",
                      borderRadius: "12px",
                      border: act ? "1.5px solid #23211E" : "1px solid #E2DDD2",
                      background: act ? "#EAE3D3" : "#FFFFFF",
                      display: "flex",
                      alignItems: "center",
                      gap: "6px",
                      cursor: "pointer"
                    }
                  },
                  renderAvatarNode(React, c, 28),
                  React.createElement("span", { style: { fontSize: "12px", fontWeight: "bold", color: "#34302B" } }, c.name)
                );
              })
            )
          ),
          // 双向互填开关
          React.createElement(
            "div",
            { style: { display: "flex", alignItems: "center", justifyContent: "space-between", padding: "10px 12px", borderRadius: "12px", background: "#F2EFE8" } },
            React.createElement(
              "div",
              null,
              React.createElement("div", { style: { fontSize: "12.5px", fontWeight: "bold", color: "#3E3A34" } }, "开启双向互填对照表"),
              React.createElement("div", { style: { fontSize: "11px", color: "#8A8276", marginTop: "2px" } }, relMode === "char_user" ? "生成「你眼中的TA」与「TA眼中的你」双列对照" : "A 填 B 与 B 填 A 同屏双列对照")
            ),
            React.createElement("input", {
              type: "checkbox",
              checked: isMutual,
              onChange: function () { setIsMutual(!isMutual); },
              style: { width: "17px", height: "17px", accentColor: "#23211E" }
            })
          ),
          // 开始按钮
          relMode === "char_user"
            ? React.createElement(
                "div",
                { style: { display: "flex", gap: "10px" } },
                React.createElement("button", {
                  type: "button",
                  onClick: function () { handleStartFill(true); },
                  style: {
                    flex: 1,
                    padding: "12px",
                    borderRadius: "12px",
                    border: "1px solid #CBBFA9",
                    background: "#EFE9DC",
                    color: "#574B37",
                    fontSize: "13px",
                    fontWeight: "bold",
                    cursor: "pointer"
                  }
                }, "我先手填对TA的印象"),
                React.createElement("button", {
                  type: "button",
                  onClick: function () { handleStartFill(false); },
                  style: {
                    flex: 1,
                    padding: "12px",
                    borderRadius: "12px",
                    border: "none",
                    background: "#23211E",
                    color: "#FFFFFF",
                    fontSize: "13px",
                    fontWeight: "bold",
                    cursor: "pointer"
                  }
                }, "直接请TA填写我")
              )
            : React.createElement("button", {
                type: "button",
                onClick: function () { handleStartFill(false); },
                style: {
                  width: "100%",
                  padding: "12px",
                  borderRadius: "12px",
                  border: "none",
                  background: "#23211E",
                  color: "#FFFFFF",
                  fontSize: "13px",
                  fontWeight: "bold",
                  cursor: "pointer"
                }
              }, isMutual ? "开始双人互填（结合群聊上下文）" : "请名士 A 填写对名士 B 的印象")
        )
      ),

      // ==================== 新建自定义表格双 Tab 抽屉（我来建表 / 请角色建表） ====================
      showCreateDrawer && React.createElement(
        "div",
        {
          onClick: function () { if (!createBusyMsg) setShowCreateDrawer(false); },
          style: {
            position: "fixed",
            inset: 0,
            background: "rgba(20, 19, 17, 0.54)",
            zIndex: 10004,
            display: "flex",
            flexDirection: "column",
            justifyContent: "flex-end"
          }
        },
        React.createElement(
          "div",
          {
            onClick: function (e) { e.stopPropagation(); },
            className: "no-scrollbar",
            style: {
              width: "100%",
              maxHeight: "86vh",
              overflowY: "auto",
              background: "#FAF8F4",
              borderTopLeftRadius: "24px",
              borderTopRightRadius: "24px",
              padding: "20px",
              display: "flex",
              flexDirection: "column",
              gap: "12px"
            }
          },
          React.createElement(
            "div",
            { style: { display: "flex", justifyContent: "space-between", alignItems: "center" } },
            React.createElement(
              "div",
              null,
              React.createElement("div", { style: { fontSize: "16px", fontWeight: "bold", color: "#2C2925" } }, "新建印象表格"),
              React.createElement("div", { style: { fontSize: "11px", color: "#8A8377", marginTop: "2px" } }, "支持自己批量写题，或让传讯名士结合人设与记忆亲自出题")
            ),
            React.createElement("button", { type: "button", onClick: function () { if (!createBusyMsg) setShowCreateDrawer(false); }, style: { background: "none", border: "none", fontSize: "22px", color: "#999", cursor: "pointer" } }, "×")
          ),
          // 双 Tab 切换
          React.createElement(
            "div",
            { style: { display: "flex", gap: "8px", padding: "4px", borderRadius: "12px", background: "#ECE8DF" } },
            [
              { k: "user", label: "我来建表" },
              { k: "char", label: "请名士出题建表" }
            ].map(function (t) {
              var act = createTab === t.k;
              return React.createElement("button", {
                key: t.k,
                type: "button",
                onClick: function () {
                  setCreateTab(t.k);
                  if (t.k === "user") setDraftCreatorMeta({ isCharCreated: false, creatorName: "" });
                },
                style: {
                  flex: 1,
                  padding: "8px",
                  borderRadius: "9px",
                  border: "none",
                  background: act ? "#23211E" : "transparent",
                  color: act ? "#FFFFFF" : "#6B655B",
                  fontSize: "12.5px",
                  fontWeight: "bold",
                  cursor: "pointer"
                }
              }, t.label);
            })
          ),
          // Tab 2 专属：选名士 + 出题方向 + 题数 + 一键生成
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
                    style: {
                      flexShrink: 0,
                      padding: "5px 10px",
                      borderRadius: "12px",
                      border: act ? "1.5px solid #23211E" : "1px solid #E0DACD",
                      background: act ? "#EAE3D3" : "#FFFFFF",
                      display: "flex",
                      alignItems: "center",
                      gap: "6px",
                      cursor: "pointer"
                    }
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
              placeholder: "可选出题方向：如「拷问我有多了解他」（留空由名士自由发挥）",
              style: {
                width: "100%",
                padding: "9px 11px",
                borderRadius: "10px",
                border: "1px solid #DCD5C7",
                background: "#FFFFFF",
                color: "#3A3630",
                fontSize: "12px",
                outline: "none",
                fontFamily: "inherit"
              }
            }),
            React.createElement(
              "div",
              { style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px", flexWrap: "wrap" } },
              React.createElement(
                "div",
                { style: { display: "flex", alignItems: "center", gap: "6px" } },
                React.createElement("span", { style: { fontSize: "11.5px", color: "#6E675C" } }, "题数："),
                [8, 12, 16].map(function (cnt) {
                  var act = createQCount === cnt;
                  return React.createElement("button", {
                    key: cnt,
                    type: "button",
                    onClick: function () { setCreateQCount(cnt); },
                    style: {
                      padding: "4px 10px",
                      borderRadius: "999px",
                      border: act ? "1px solid #23211E" : "1px solid #D7D0C3",
                      background: act ? "#23211E" : "#FFFFFF",
                      color: act ? "#FFFFFF" : "#6B645A",
                      fontSize: "11.5px",
                      fontWeight: "bold",
                      cursor: "pointer"
                    }
                  }, cnt + " 题");
                })
              ),
              React.createElement("button", {
                type: "button",
                disabled: Boolean(createBusyMsg),
                onClick: handleCharGenerateTemplate,
                style: {
                  padding: "7px 14px",
                  borderRadius: "999px",
                  border: "none",
                  background: createBusyMsg ? "#9C9488" : "#5A7D6C",
                  color: "#FFFFFF",
                  fontSize: "12px",
                  fontWeight: "bold",
                  cursor: createBusyMsg ? "default" : "pointer"
                }
              }, createBusyMsg || "请 TA 亲自出题")
            )
          ),
          // 公共可编辑表单区（自建直接写；角色生成后自动回填供微调）
          React.createElement(
            "div",
            { style: { display: "flex", flexDirection: "column", gap: "8px" } },
            React.createElement("input", {
              type: "text",
              value: draftTitle,
              onChange: function (e) { setDraftTitle(e.target.value); },
              placeholder: "表格标题（如：深夜真心话十问）",
              style: {
                width: "100%",
                padding: "10px 12px",
                borderRadius: "10px",
                border: "1px solid #DDD6C8",
                background: "#FFFFFF",
                color: "#2F2C27",
                fontSize: "13px",
                fontWeight: "bold",
                outline: "none",
                fontFamily: "inherit"
              }
            }),
            React.createElement("input", {
              type: "text",
              value: draftSubtitle,
              onChange: function (e) { setDraftSubtitle(e.target.value); },
              placeholder: "一句话副标题（可选）",
              style: {
                width: "100%",
                padding: "9px 12px",
                borderRadius: "10px",
                border: "1px solid #DDD6C8",
                background: "#FFFFFF",
                color: "#5C564D",
                fontSize: "12px",
                outline: "none",
                fontFamily: "inherit"
              }
            }),
            React.createElement(
              "div",
              { style: { display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: "11.5px", color: "#7B7468", marginTop: "2px" } },
              React.createElement("span", null, "题目列表（每行一题，支持直接整段粘贴）"),
              React.createElement("span", { style: { fontWeight: "bold", color: "#574B37" } }, "已识别 " + parseBatchQuestionsText(draftQuestionsText).length + " 题")
            ),
            React.createElement("textarea", {
              value: draftQuestionsText,
              onChange: function (e) { setDraftQuestionsText(e.target.value); },
              placeholder: "第一行写第1题\n第二行写第2题\n第三行写第3题\n...",
              style: {
                width: "100%",
                minHeight: "148px",
                padding: "10px 12px",
                borderRadius: "12px",
                border: "1px solid #DDD6C8",
                background: "#FFFFFF",
                color: "#3A3630",
                fontSize: "12.5px",
                lineHeight: "1.65",
                outline: "none",
                resize: "vertical",
                fontFamily: "inherit"
              }
            }),
            React.createElement("button", {
              type: "button",
              disabled: Boolean(createBusyMsg),
              onClick: handleSaveCustomTemplate,
              style: {
                width: "100%",
                padding: "12px",
                borderRadius: "12px",
                border: "none",
                background: "#23211E",
                color: "#FFFFFF",
                fontSize: "13px",
                fontWeight: "bold",
                letterSpacing: "1px",
                cursor: "pointer",
                marginTop: "4px"
              }
            }, "保存并加入主题轮盘")
          )
        )
      )
    );
  }

  global.ImpressionFormEngine = {
    TEMPLATES: TEMPLATES,
    isValidSingleCharacter: isValidSingleCharacter,
    splitQuestionsIntoBatches: splitQuestionsIntoBatches,
    buildImpressionFillPrompt: buildImpressionFillPrompt,
    parseAnswersJson: parseAnswersJson,
    parseBatchQuestionsText: parseBatchQuestionsText,
    buildCustomTemplateRecord: buildCustomTemplateRecord,
    buildCharCreateTemplatePrompt: buildCharCreateTemplatePrompt,
    parseCharTemplateJson: parseCharTemplateJson,
    generateTemplateByCharAI: generateTemplateByCharAI,
    loadCustomTemplates: loadCustomTemplates,
    saveCustomTemplate: saveCustomTemplate,
    deleteCustomTemplate: deleteCustomTemplate,
    loadAllFormRecords: loadAllFormRecords,
    saveFormRecord: saveFormRecord,
    deleteFormRecord: deleteFormRecord,
    exportRecordToPng: exportRecordToPng,
    ImpressionFormApp: ImpressionFormApp
  };
})(typeof window !== "undefined" ? window : globalThis);

