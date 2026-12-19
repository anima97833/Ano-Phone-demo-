/**
 * Milvus/han_workshop_soap_bridge.js
 * 「东汉工坊 · 皂角工坊（香氛皂研习所 · Soap Atelier）」独立宿主桥接引擎
 *
 * 严格遵循 .agents/skills/han-workshop-grafting/SKILL.md 与 han-avatar-delivery：
 * 1. 通过 window.HanWorkshopApp.registerWorkshop("soap", ...) 热插拔入驻，零改动 Milvus/app.min.js
 * 2. 全屏托管同源 <iframe src="./皂角工坊.html">（外层 touchAction: "manipulation" 杜绝移动端卡死）
 * 3. 七维上下文采集（角色 6 维 + 身份配置库 + 情侣空间 + 开启世界书 + 严格记忆胶囊 CompanionMemoryEngine + 传讯近 15 条 + 双轨视觉）
 * 4. 全通道 6 步制皂枚举（皂体/模具/压纹/色彩纹理/前中后调香气/植物内嵌贴花/包装标签）+ 材质感知防遮挡校验 + 420x68 落款 SVG 清洗
 * 5. 联动 HanWorkshopAuraEngine 新增「沐浴皂香」独立物理槽位（初浴皂香 / 肤间清润 / 淡香贴肤）
 * 6. 独立历史库 milvus_han_workshop_soap_idb + 存入行囊 backpackStore.addItems + 传讯 260px 画框转发 chatHistoryStore.saveMessage
 * 7. 全程 0 Emoji
 */
(function (global) {
  "use strict";

  var PAGE_VERSION = "1795720000482";
  var PAGE_SRC = encodeURI("./皂角工坊.html") + "?v=" + PAGE_VERSION;
  var HISTORY_DB_NAME = "milvus_han_workshop_soap_idb";
  var HISTORY_DB_VER = 1;
  var HISTORY_STORE = "records";

  var SOAP_ENUMS = {
    soapType: ["transparent", "creamy", "matte", "marble", "layered", "art"],
    shapeType: [
      "roundedRect", "square", "circle", "oval", "drop", "hexagon", "stone",
      "flower", "leaf", "shell", "cloud", "heart", "moon", "star", "butterfly", "rabbit"
    ],
    embossType: ["none", "flower", "leaf", "moon", "text"],
    colorMode: ["linear", "radial", "marble"],
    textureType: [
      "none", "marble", "cloud", "wave", "ink", "granule",
      "crystal", "spiral", "geometric", "weave", "petal"
    ],
    decorType: [
      "rosePetal", "lavender", "osmanthus", "daisy", "leaf",
      "orangeSlice", "lemonSlice", "oat", "flowerLine", "goldFlake"
    ],
    packagingType: [
      "none", "kraft", "vellum", "botanicalWrap", "box",
      "drawerBox", "showcaseBox", "linenBag", "sleeve"
    ],
    packageStyleId: [
      "jpMinimal", "botanical", "frenchRetro", "macaron",
      "oriental", "ocean", "apothecary"
    ],
    fragranceNotes: [
      "玫瑰", "茉莉", "薰衣草", "铃兰", "橙花", "桂花", "樱花", "牡丹",
      "柠檬", "橙子", "葡萄柚", "草莓", "桃子", "苹果", "梨", "蓝莓", "芒果",
      "雪松", "檀木", "松木", "香根草", "柏木", "温暖木质",
      "海盐", "绿茶", "薄荷", "青草", "雨后空气", "白茶", "柑橘",
      "香草", "蜂蜜", "奶香", "焦糖", "杏仁", "椰奶", "棉花糖",
      "鼠尾草", "罗勒", "迷迭香", "百里香", "洋甘菊"
    ]
  };

  var SOAP_ENUM_HINT_TEXT =
    "【皂角工坊 · 5 步完整合法枚举 ID（严禁编造列表外的枚举 ID）】\n" +
    "- 皂体材质 soapType：transparent(透明皂·晶透内嵌) / creamy(奶白皂·细腻温润) / matte(磨砂皂·柔雾颗粒) / marble(大理石纹皂·流动艺术) / layered(夹层皂·多层渐变) / art(艺术造型皂·浮雕花贝)\n" +
    "- 模具形状 shapeType：roundedRect(经典方砖) / square(正方皂) / circle(圆润饼) / oval(鹅卵椭圆) / drop(晨露水滴) / hexagon(蜂巢六边) / stone(鹅卵原石) / flower(山茶花朵) / leaf(植物叶片) / shell(海盐贝壳) / cloud(云朵皂) / heart(柔雾爱心) / moon(浪漫弯月) / star(星芒皂) / butterfly(蝶翼皂) / rabbit(小兔造型)\n" +
    "- 表面压纹 embossType：none(无压纹) / flower(花朵浮雕) / leaf(枝叶压印) / moon(星月印记) / text(字母短词压纹，配合 embossText 2~10字)\n" +
    "- 色彩模式 colorMode：linear(线性渐变) / radial(柔光径向) / marble(流动晕染)，搭配 3 个和谐 #RRGGBB 主色 colors[]\n" +
    "- 表面纹理 textureType：none(素面) / marble(大理石流纹) / cloud(透明云雾) / wave(波浪水痕) / ink(东方水墨) / granule(细砂颗粒) / crystal(水晶晶脉) / spiral(彩色旋纹) / geometric(极简几何) / weave(亚麻编织) / petal(柔和花脉)\n" +
    "- 香气金字塔（前/中/后调各选 1~2 味，可从香材库挑选：花香[玫瑰/茉莉/薰衣草/铃兰/橙花/桂花/樱花/牡丹]、果香[柠檬/橙子/葡萄柚/草莓/桃子/苹果/梨/蓝莓/芒果]、木质[雪松/檀木/松木/香根草/柏木/温暖木质]、清新[海盐/绿茶/薄荷/青草/雨后空气/白茶/柑橘]、甜香[香草/蜂蜜/奶香/焦糖/杏仁/椰奶/棉花糖]、草本[鼠尾草/罗勒/迷迭香/百里香/洋甘菊]），香气强度 intensity：1~5\n" +
    "- 植物装饰 decorations[]（务必选配 2~4 枚，避免皂面空洞）：rosePetal(玫瑰花瓣) / lavender(薰衣草穗) / osmanthus(干桂花瓣) / daisy(小雏菊) / leaf(尤加利叶) / orangeSlice(风干橙片) / lemonSlice(干柠檬片) / oat(燕麦颗粒) / flowerLine(线描花影) / goldFlake(微光金箔)；layer 可选 internal(仅透明皂内嵌) 或 surface(表面贴花)\n" +
    "- 包装形式 packagingType：none(无包装) / kraft(牛皮纸) / vellum(半透明硫酸纸·推荐) / botanicalWrap(植物纹纸) / box(经典方盒) / drawerBox(抽屉礼盒) / showcaseBox(透明展示盒·推荐) / linenBag(棉麻束口袋) / sleeve(简约腰封·推荐)\n" +
    "- 包装视觉风格 packageStyleId：jpMinimal(日式极简) / botanical(植物手账) / frenchRetro(法式复古) / macaron(奶油马卡龙) / oriental(东方草木) / ocean(清新海洋) / apothecary(复古药房)";

  var AFFECTION_CRAFT_GUIDELINE =
    "【心意与手工制皂工艺法则（非常重要）】\n" +
    "1. 请结合角色设定、世界书、记忆胶囊与近期传讯关系判断情感温度：\n" +
    "   - 若你是爱慕、偏爱、深爱或珍视对方的角色：哪怕性格清冷克制、嘴硬傲娇，也会为对方反复推敲三色晕染、层叠前中后调香材、细心点缀 2~4 枚干花草木或金箔、挑好礼盒并亲笔题写手记落款，绝不敷衍！\n" +
    "   - 性格决定风格流派，爱意决定精致度：\n" +
    "     * 清冷风雅型：transparent/matte + drop/moon/leaf/stone + ink/cloud/crystal + 白茶/雪松/雨后空气/青草 + leaf/flowerLine/goldFlake + vellum/sleeve + oriental/jpMinimal。\n" +
    "     * 热烈温柔型：marble/art/layered + flower/shell/heart/cloud + petal/spiral/wave + 玫瑰/桃子/桂花/香草/蜂蜜 + rosePetal/osmanthus/daisy/goldFlake + showcaseBox/drawerBox + frenchRetro/macaron。\n" +
    "   - 仅当角色与对方关系疏离冷淡时才可偏极简。";

  var DECOR_SCATTER_SLOTS = [
    { x: -0.26, y: -0.18, scale: 0.96, rot: -0.42 },
    { x: 0.25, y: 0.16, scale: 0.92, rot: 0.55 },
    { x: 0.18, y: -0.22, scale: 0.84, rot: 0.28 },
    { x: -0.22, y: 0.21, scale: 0.88, rot: -0.65 }
  ];

  var visionUnsupportedSession = false;

  function safeJsonParse(raw, fallback) {
    try { return JSON.parse(raw); } catch (_) { return fallback; }
  }

  function pickValid(val, list, fallback) {
    return list.indexOf(val) >= 0 ? val : fallback;
  }

  function pickHexColor(val, fallback) {
    var s = String(val || "").trim();
    return /^#[0-9a-fA-F]{6}$/.test(s) ? s : fallback;
  }

  function normalizeColorArray(arr, fallback) {
    var fb = fallback || ["#D2EAF7", "#E1F5FE", "#F9D0DE"];
    if (!Array.isArray(arr) || arr.length === 0) return fb.slice();
    var out = [];
    for (var i = 0; i < arr.length && out.length < 3; i++) {
      var c = typeof arr[i] === "string" ? arr[i] : (arr[i] && arr[i].color);
      if (/^#[0-9a-fA-F]{6}$/.test(String(c || "").trim())) {
        out.push(String(c).trim());
      }
    }
    while (out.length < 3) out.push(fb[out.length % fb.length]);
    return out;
  }

  function normalizeNoteEntries(arr, fallbackNames) {
    var out = [];
    if (Array.isArray(arr)) {
      for (var i = 0; i < arr.length && out.length < 3; i++) {
        var item = arr[i];
        var name = "";
        var ratio = 0.5;
        if (typeof item === "string") {
          name = item.trim().slice(0, 10);
        } else if (item && typeof item === "object") {
          name = String(item.name || "").trim().slice(0, 10);
          var r = Number(item.ratio);
          if (!isNaN(r) && r > 0) ratio = r > 1 ? r / 100 : r;
        }
        if (name && !out.some(function (x) { return x.name === name; })) {
          out.push({ name: name, ratio: Math.max(0.1, Math.min(1, ratio)) });
        }
      }
    }
    if (out.length === 0 && Array.isArray(fallbackNames) && fallbackNames.length) {
      for (var j = 0; j < fallbackNames.length; j++) {
        out.push({ name: fallbackNames[j], ratio: 1 / fallbackNames.length });
      }
    }
    var sum = out.reduce(function (s, x) { return s + x.ratio; }, 0) || 1;
    return out.map(function (x) {
      return { name: x.name, ratio: Number((x.ratio / sum).toFixed(2)) };
    });
  }

  function normalizeSoapDecorations(rawList, soapType, ensureMinCount) {
    var isTransparent = soapType === "transparent";
    var out = [];
    if (Array.isArray(rawList)) {
      for (var i = 0; i < rawList.length && out.length < 4; i++) {
        var it = rawList[i];
        var dtype = typeof it === "string" ? it : (it && (it.type || it.id));
        if (SOAP_ENUMS.decorType.indexOf(dtype) < 0) continue;
        var slot = DECOR_SCATTER_SLOTS[out.length % DECOR_SCATTER_SLOTS.length];
        var rawLayer = (it && it.layer) || (isTransparent && out.length % 2 === 0 ? "internal" : "surface");
        var safeLayer = isTransparent ? (rawLayer === "internal" ? "internal" : "surface") : "surface";
        var x = (it && typeof it.x === "number" && !isNaN(it.x)) ? Math.max(-0.36, Math.min(0.36, it.x)) : slot.x;
        var y = (it && typeof it.y === "number" && !isNaN(it.y)) ? Math.max(-0.32, Math.min(0.32, it.y)) : slot.y;
        var scale = (it && typeof it.scale === "number" && !isNaN(it.scale)) ? Math.max(0.55, Math.min(1.45, it.scale)) : slot.scale;
        var rot = (it && typeof it.rot === "number" && !isNaN(it.rot)) ? Math.max(-3.14, Math.min(3.14, it.rot)) : slot.rot;
        out.push({
          type: dtype,
          layer: safeLayer,
          x: x,
          y: y,
          scale: scale,
          rot: rot,
          alpha: safeLayer === "internal" ? 0.86 : 0.94
        });
      }
    }
    if (ensureMinCount && out.length < 2) {
      var defaults = isTransparent ? ["rosePetal", "goldFlake", "leaf"] : ["osmanthus", "goldFlake", "leaf"];
      for (var k = 0; k < defaults.length && out.length < 2; k++) {
        var slot2 = DECOR_SCATTER_SLOTS[out.length % DECOR_SCATTER_SLOTS.length];
        out.push({
          type: defaults[k],
          layer: isTransparent && out.length === 0 ? "internal" : "surface",
          x: slot2.x,
          y: slot2.y,
          scale: slot2.scale,
          rot: slot2.rot,
          alpha: 0.9
        });
      }
    }
    return out;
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
    var w = width || 420;
    var h = height || 68;
    s = s.replace(/<svg\b([^>]*)>/i, function (_, attrs) {
      var a = String(attrs || "")
        .replace(/\bwidth\s*=\s*["'][^"']*["']/gi, "")
        .replace(/\bheight\s*=\s*["'][^"']*["']/gi, "");
      if (!/\bxmlns\s*=/i.test(a)) a += ' xmlns="http://www.w3.org/2000/svg"';
      if (!/\bviewBox\s*=/i.test(a)) a += ' viewBox="0 0 ' + w + " " + h + '"';
      return '<svg width="' + w + '" height="' + h + '" ' + a.trim() + ">";
    });
    return s;
  }

  // ==================== 1. han-avatar-delivery 单人名士筛选与头像解析 ====================

  function isValidSingleCharacter(c) {
    if (!c || typeof c !== "object") return false;
    var n = String(c.name || c.nickname || (c.profile && c.profile.name) || "").trim();
    if (!n || n === "未知角色" || n === "未知" || n === "?" || n === "传讯名士") return false;
    var id = String(c.id == null ? "" : c.id).trim();
    if (!id) return false;
    if (
      c.isGroup || c.type === "group" || c.type === "decor" || c.type === "moments" || c.type === "system" ||
      id.indexOf("group") === 0 || id.indexOf("style_") === 0 || id === "moments_data" ||
      Array.isArray(c.members) || (c.profile && Array.isArray(c.profile.members))
    ) return false;
    return true;
  }

  function isUsableAvatarUrl(v) {
    if (!v || typeof v !== "string") return false;
    var s = v.trim();
    if (!s || s === "idb" || s.indexOf("idb:") === 0) return false;
    return /^(data:image\/|https?:\/\/|blob:|\/|\.\/|assets\/|Milvus\/|image\/)/i.test(s);
  }

  async function resolveCharAvatar(c) {
    if (!c) return "";
    var name = String(c.name || c.nickname || "").trim();
    var xiuyiMap = {};
    try {
      if (global.localStorage) xiuyiMap = safeJsonParse(global.localStorage.getItem("绣衣楼头像") || "{}", {});
    } catch (_) {}
    if (global.avatarStore && typeof global.avatarStore.get === "function") {
      var keys = [];
      if (c.id !== undefined && c.id !== null) {
        keys.push(c.id);
        var sid = String(c.id);
        if (keys.indexOf(sid) === -1) keys.push(sid);
        if (/^\d+$/.test(sid)) {
          var nid = Number(sid);
          if (keys.indexOf(nid) === -1) keys.push(nid);
        }
      }
      if (c.avatarId && keys.indexOf(c.avatarId) === -1) keys.push(c.avatarId);
      for (var i = 0; i < keys.length; i++) {
        try {
          var val = await global.avatarStore.get(keys[i]);
          if (isUsableAvatarUrl(val)) return val;
        } catch (_) {}
      }
    }
    if (isUsableAvatarUrl(c.avatar)) return c.avatar;
    if (name && isUsableAvatarUrl(xiuyiMap[name])) return xiuyiMap[name];
    return "";
  }

  async function loadAllCharacters() {
    var rawList = [];
    try {
      if (global.chatCharacterStore && typeof global.chatCharacterStore.getAll === "function") {
        var dbList = await global.chatCharacterStore.getAll();
        if (Array.isArray(dbList) && dbList.length) rawList = dbList;
      }
    } catch (_) {}
    if (rawList.length === 0 && Array.isArray(global.__T8_LIVE_CHATS)) {
      rawList = global.__T8_LIVE_CHATS;
    }
    if (rawList.length === 0 && global.localStorage) {
      rawList = safeJsonParse(global.localStorage.getItem("t8_chat_list") || "[]", []);
    }
    var seen = {};
    var out = [];
    for (var i = 0; i < rawList.length; i++) {
      var c = rawList[i];
      if (!isValidSingleCharacter(c)) continue;
      var sid = String(c.id);
      if (seen[sid]) continue;
      seen[sid] = true;
      var av = await resolveCharAvatar(c);
      out.push({
        rawId: c.id,
        id: c.id,
        name: String(c.name || c.nickname || "").trim(),
        avatar: av,
        profile: c.profile || {},
        rawObj: c
      });
    }
    return out;
  }

  // ==================== 2. 七维上下文采集（严格使用 CompanionMemoryEngine 记忆胶囊） ====================

  async function collectCharacterFullContext(charId) {
    var chars = await loadAllCharacters();
    var charObj = chars.find(function (c) { return String(c.id) === String(charId); }) || chars[0];
    if (!charObj) return { charObj: null, contextText: "" };

    var p = Object.assign({}, charObj.profile || {});
    try {
      var extraSettings = safeJsonParse((global.localStorage && global.localStorage.getItem("character_settings")) || "{}", {});
      var sItem = extraSettings[charObj.name] || extraSettings[String(charObj.id)];
      if (sItem && typeof sItem === "object") p = Object.assign({}, sItem, p);
    } catch (_) {}

    var parts = [];
    var charLines = [
      "姓名：" + charObj.name + "（ID:" + charObj.id + "）",
      p.mbti ? "MBTI：" + p.mbti : "",
      (p.constellation || p.zodiac) ? "星座：" + (p.constellation || p.zodiac) : "",
      (p.speakingStyle || p.style) ? "语言风格：" + (p.speakingStyle || p.style) : "",
      p.personality ? "性格特点：" + p.personality : "",
      (p.background || p.bio) ? "个人背景：" + String(p.background || p.bio).slice(0, 280) : ""
    ].filter(Boolean);
    parts.push("【角色 6 维设定】\n" + charLines.join("\n"));

    try {
      var personas = safeJsonParse((global.localStorage && global.localStorage.getItem("user_personas")) || "[]", []);
      var aid = global.localStorage && (global.localStorage.getItem("active_persona_id") || global.localStorage.getItem("active_user_persona_id"));
      var me = (Array.isArray(personas) && aid && personas.find(function (x) { return String(x.id) === String(aid); })) || (Array.isArray(personas) ? personas[0] : null);
      if (me) {
        parts.push(
          "【玩家身份配置】\n姓名：" + (me.name || "广陵王") +
          (me.personality ? "；性格：" + me.personality : "") +
          (me.desc || me.background ? "；背景：" + String(me.desc || me.background).slice(0, 140) : "")
        );
      }
    } catch (_) {}

    try {
      var partnerId = global.localStorage && (global.localStorage.getItem("couple_partner_id") || global.localStorage.getItem("couple_space_partner_id"));
      var partnerName = global.localStorage && (global.localStorage.getItem("couple_space_partner") || "");
      if ((partnerId && String(partnerId) === String(charObj.id)) || (partnerName && partnerName.indexOf(charObj.name) >= 0)) {
        parts.push("【亲密关系】你们已在情侣空间结伴，彼此深爱珍视。");
      }
    } catch (_) {}

    try {
      var wbText = "";
      if (typeof global.getWorldBookContext === "function") {
        wbText = (await global.getWorldBookContext()) || "";
      } else if (global.worldBookStore && typeof global.worldBookStore.getData === "function") {
        var wbData = await global.worldBookStore.getData();
        var books = (wbData && wbData.books) || [];
        wbText = books
          .filter(function (b) { return b && b.enable !== false; })
          .map(function (b) { return "【" + (b.title || b.name) + "】" + (b.content || ""); })
          .join("\n");
      }
      if (wbText && wbText.trim()) parts.push("【已开启的世界书】\n" + wbText.trim().slice(0, 1500));
    } catch (_) {}

    try {
      if (global.CompanionMemoryEngine && typeof global.CompanionMemoryEngine.getCapsules === "function") {
        var caps = await global.CompanionMemoryEngine.getCapsules(String(charObj.id));
        if (Array.isArray(caps) && caps.length > 0) {
          var pinned = caps.filter(function (c) { return c && c.pinned === true; });
          var normal = caps.filter(function (c) { return c && !c.pinned; }).slice(0, 6);
          var capText = pinned.concat(normal).map(function (c) {
            return (c.pinned ? "[置顶] " : "") + String(c.content || c.summary || c.text || "").trim();
          }).filter(Boolean).join("\n");
          if (capText) parts.push("【记忆胶囊】\n" + capText.slice(0, 1100));
        }
        if (typeof global.CompanionMemoryEngine.dbGetAllByChar === "function" && global.CompanionMemoryEngine.STORE_SUMMARIES) {
          var sums = await global.CompanionMemoryEngine.dbGetAllByChar(global.CompanionMemoryEngine.STORE_SUMMARIES, String(charObj.id));
          if (Array.isArray(sums) && sums.length > 0) {
            var recentSums = sums.filter(function (s) { return s && !s.archived; }).slice(-3).map(function (s) {
              return (s.dateKey || "") + "：" + String(s.summary || s.content || "").trim();
            }).filter(Boolean).join("\n");
            if (recentSums) parts.push("【近期日总结】\n" + recentSums.slice(0, 420));
          }
        }
      }
    } catch (_) {}

    try {
      var msgs = [];
      if (global.chatHistoryStore && typeof global.chatHistoryStore.getMessages === "function") {
        var r = await global.chatHistoryStore.getMessages(charObj.id, 1, 20);
        msgs = (r && r.messages) || (Array.isArray(r) ? r : []);
      }
      var cleanMsgs = msgs
        .filter(function (m) { return m && typeof (m.text || m.content) === "string" && String(m.text || m.content).indexOf("data:image") === -1; })
        .slice(-15)
        .map(function (m) { return (m.isMe ? "用户" : charObj.name) + "：" + String(m.text || m.content).trim().slice(0, 65); });
      if (cleanMsgs.length > 0) parts.push("【传讯近 15 条对话】\n" + cleanMsgs.join("\n"));
    } catch (_) {}

    return { charObj: charObj, contextText: parts.join("\n\n") };
  }

  // ==================== 3. 双轨视觉 LLM 调用 ====================

  function callLLM(messages, imageDataUrl, customOpts) {
    return new Promise(function (resolve, reject) {
      if (typeof global.sendToLLM !== "function") {
        return reject(new Error("未检测到 API 连接（sendToLLM）"));
      }
      var settled = false;
      var finishOk = function (val) {
        if (settled) return;
        settled = true;
        resolve(val);
      };
      var finishErr = function (err) {
        if (settled) return;
        settled = true;
        reject(err instanceof Error ? err : new Error(String((err && err.message) || err || "AI 调用失败")));
      };

      var opts = Object.assign({ disableMCP: true, temperature: 0.85, top_p: 0.92 }, customOpts || {});
      var canVision = Boolean(imageDataUrl && !visionUnsupportedSession && String(imageDataUrl).indexOf("data:image/") === 0);

      if (canVision) {
        var visionMsgs = messages.map(function (m, idx) {
          if (idx === messages.length - 1 && m.role === "user") {
            return {
              role: "user",
              content: [
                { type: "text", text: m.content },
                { type: "image_url", image_url: { url: imageDataUrl } }
              ]
            };
          }
          return m;
        });
        global.sendToLLM(
          visionMsgs,
          opts,
          function (res) { finishOk({ text: String(res || "").trim(), usedVision: true }); },
          function () {
            if (settled) return;
            visionUnsupportedSession = true;
            global.sendToLLM(
              messages,
              opts,
              function (res2) { finishOk({ text: String(res2 || "").trim(), usedVision: false }); },
              function (err2) { finishErr(err2); }
            );
          }
        );
      } else {
        global.sendToLLM(
          messages,
          opts,
          function (res) { finishOk({ text: String(res || "").trim(), usedVision: false }); },
          function (err) { finishErr(err); }
        );
      }
    });
  }

  async function callLLMText(messages, imageDataUrl, customOpts) {
    var out = await callLLM(messages, imageDataUrl, customOpts);
    return out ? out.text : "";
  }

  function parseJsonReply(raw) {
    var cleaned = String(raw || "").replace(/```json|```/gi, "").trim();
    if (typeof global.safeParseLLMJson === "function") {
      try { var d = global.safeParseLLMJson(cleaned); if (d) return d; } catch (_) {}
    }
    var m = cleaned.match(/\{[\s\S]*\}/);
    return JSON.parse(m ? m[0] : cleaned);
  }

  // ==================== 4. 三大共创 AI 处理器 & 自鉴试香 ====================

  async function handleCharFullMake(p) {
    var ctx = await collectCharacterFullContext(p.charId);
    if (!ctx.charObj) throw new Error("未找到传讯名士");
    var sys = "你是沉浸式角色扮演 AI 兼东汉皂角工坊（香氛皂研习所）调香制皂搭档。严禁使用 Emoji，必须严格输出纯 JSON。";
    var user = [
      ctx.contextText,
      AFFECTION_CRAFT_GUIDELINE,
      SOAP_ENUM_HINT_TEXT,
      "【任务】请你为对方亲手研制一块独一无二的手工香氛皂（5 步：定皂体材质模具与压纹 → 调三色晕染与表面纹理 → 配前中后调香气金字塔 → 点缀 2~4 枚植物干花/金箔 → 择礼盒包装起名落款）。严格输出纯 JSON：",
      '{"soapName":"香皂名(4~10字)","seriesName":"系列名(4~8字)","introNote":"开场白(20~45字)","soapType":"transparent","shapeType":"moon","embossType":"moon","embossText":"","colorMode":"linear","colors":["#D2EAF7","#E1F5FE","#F9D0DE"],"textureType":"cloud","scentName":"香气主题名(3~8字)","topNotes":[{"name":"海盐","ratio":0.55},{"name":"柑橘","ratio":0.45}],"middleNotes":[{"name":"白茶","ratio":0.65},{"name":"铃兰","ratio":0.35}],"baseNotes":[{"name":"雪松","ratio":0.7},{"name":"香草","ratio":0.3}],"intensity":3,"decorations":[{"type":"rosePetal","layer":"internal"},{"type":"goldFlake","layer":"surface"},{"type":"leaf","layer":"internal"}],"packagingType":"vellum","packageStyleId":"ocean","brandName":"SOAP ATELIER","note":"手记寄语(16~46字)","stepLines":["第1步选皂体模具理由","第2步调色与纹理理由","第3步调前中后调香气理由","第4步放植物装饰理由","第5步选包装与寄语理由"],"sketchSvg":"<svg xmlns=\\"http://www.w3.org/2000/svg\\" viewBox=\\"0 0 420 68\\">极简手绘花押或签名字迹线条</svg>"}'
    ].join("\n\n");

    var raw = await callLLMText([{ role: "system", content: sys }, { role: "user", content: user }]);
    var d = parseJsonReply(raw);
    var soapType = pickValid(d.soapType, SOAP_ENUMS.soapType, "transparent");
    var embossType = pickValid(d.embossType, SOAP_ENUMS.embossType, "flower");
    var embossText = String(d.embossText || "").trim().slice(0, 10);
    if (embossType === "text" && !embossText) embossText = ctx.charObj.name.slice(0, 6);

    return {
      charId: ctx.charObj.id,
      charName: ctx.charObj.name,
      soapName: String(d.soapName || "月露白茶香皂").trim().slice(0, 16),
      seriesName: String(d.seriesName || "东汉芳华系列").trim().slice(0, 14),
      introNote: String(d.introNote || "闲来挑了几味你合意的新香，亲手为你打一块香氛皂。").trim().slice(0, 80),
      soapType: soapType,
      shapeType: pickValid(d.shapeType, SOAP_ENUMS.shapeType, "roundedRect"),
      embossType: embossType,
      embossText: embossText,
      colorMode: pickValid(d.colorMode, SOAP_ENUMS.colorMode, soapType === "marble" ? "marble" : "linear"),
      colors: normalizeColorArray(d.colors, ["#D2EAF7", "#E1F5FE", "#F9D0DE"]),
      textureType: pickValid(d.textureType, SOAP_ENUMS.textureType, "cloud"),
      scentName: String(d.scentName || "晴露白茶").trim().slice(0, 14),
      topNotes: normalizeNoteEntries(d.topNotes, ["柑橘", "海盐"]),
      middleNotes: normalizeNoteEntries(d.middleNotes, ["白茶", "茉莉"]),
      baseNotes: normalizeNoteEntries(d.baseNotes, ["雪松", "香草"]),
      intensity: Math.max(1, Math.min(5, Math.round(Number(d.intensity) || 3))),
      decorations: normalizeSoapDecorations(d.decorations, soapType, true),
      packagingType: pickValid(d.packagingType, SOAP_ENUMS.packagingType, "vellum"),
      packageStyleId: pickValid(d.packageStyleId, SOAP_ENUMS.packageStyleId, "ocean"),
      brandName: String(d.brandName || "SOAP ATELIER").trim().slice(0, 16),
      note: String(d.note || "晨起净手或夜阑沐浴时用，愿清香常伴身侧。").trim().slice(0, 80),
      stepLines: Array.isArray(d.stepLines) && d.stepLines.length >= 5
        ? d.stepLines.slice(0, 5).map(function (s) { return String(s || "").trim(); })
        : [
            "先替你挑好顺手的皂体材质与模具轮廓。",
            "调匀三色晕染与细腻纹理，衬得皂面更有层次。",
            "层层叠入前中后调香材，让留香清润而不腻。",
            "点缀几枚干花草木与微光金箔，把心意封进皂里。",
            "换上合衬的礼盒腰封，落款记下这一刻的香气。"
          ],
      sketchSvg: sanitizeSketchSvg(d.sketchSvg, 420, 68)
    };
  }

  async function handleStepRelay(p) {
    var ctx = await collectCharacterFullContext(p.charId);
    if (!ctx.charObj) throw new Error("未找到传讯名士");
    var stepIndex = Number(p.stepIndex || 0);
    var stepNames = ["皂体材质与模具压纹", "三色晕染与表面纹理", "前中后调香气调配", "植物内嵌与表面贴花", "包装礼盒起名与手记"];
    var sys = "你正在和用户玩「你一步·我一步」皂角工坊接力制皂。严禁 Emoji，严格输出纯 JSON。";
    var user = [
      ctx.contextText,
      AFFECTION_CRAFT_GUIDELINE,
      SOAP_ENUM_HINT_TEXT,
      "【当前香皂状态】" + JSON.stringify(p.snapshot || {}),
      "【此前接力对话】" + JSON.stringify(p.relayHistory || []),
      "【当前轮到你执行第 " + (stepIndex + 1) + " 步：" + (stepNames[stepIndex] || "自由润色") + "】",
      '严格输出纯 JSON（只需填写当前步骤对应字段，其余可省略）：{"line":"边做边说的一句话(18~52字)","soapType":"第1步","shapeType":"第1步","embossType":"第1步","embossText":"可选","colorMode":"第2步","colors":["#RRGGBB","#RRGGBB","#RRGGBB"],"textureType":"第2步","scentName":"第3步","topNotes":[{"name":"柑橘","ratio":0.6}],"middleNotes":[{"name":"白茶","ratio":0.6}],"baseNotes":[{"name":"雪松","ratio":0.6}],"intensity":3,"decorations":[{"type":"rosePetal","layer":"surface"}],"packagingType":"第5步","packageStyleId":"第5步","soapName":"第5步必填皂名","note":"第5步必填手记"}'
    ].join("\n\n");

    var raw = await callLLMText([{ role: "system", content: sys }, { role: "user", content: user }], p.imageDataUrl);
    var d = parseJsonReply(raw);
    var curSoapType = (d.soapType && SOAP_ENUMS.soapType.indexOf(d.soapType) >= 0)
      ? d.soapType
      : ((p.snapshot && p.snapshot.soapType) || "transparent");

    var res = {
      stepIndex: stepIndex,
      charName: ctx.charObj.name,
      line: String(d.line || "这一步交给我来替你收尾润色。").trim().slice(0, 96)
    };
    if (d.soapType) res.soapType = pickValid(d.soapType, SOAP_ENUMS.soapType, "");
    if (d.shapeType) res.shapeType = pickValid(d.shapeType, SOAP_ENUMS.shapeType, "");
    if (d.embossType) res.embossType = pickValid(d.embossType, SOAP_ENUMS.embossType, "");
    if (d.embossText) res.embossText = String(d.embossText).trim().slice(0, 10);
    if (d.colorMode) res.colorMode = pickValid(d.colorMode, SOAP_ENUMS.colorMode, "");
    if (Array.isArray(d.colors) && d.colors.length) res.colors = normalizeColorArray(d.colors);
    if (d.textureType) res.textureType = pickValid(d.textureType, SOAP_ENUMS.textureType, "");
    if (d.scentName) res.scentName = String(d.scentName).trim().slice(0, 14);
    if (Array.isArray(d.topNotes) && d.topNotes.length) res.topNotes = normalizeNoteEntries(d.topNotes);
    if (Array.isArray(d.middleNotes) && d.middleNotes.length) res.middleNotes = normalizeNoteEntries(d.middleNotes);
    if (Array.isArray(d.baseNotes) && d.baseNotes.length) res.baseNotes = normalizeNoteEntries(d.baseNotes);
    if (d.intensity !== undefined && d.intensity !== null) res.intensity = Math.max(1, Math.min(5, Math.round(Number(d.intensity) || 3)));
    if (Array.isArray(d.decorations) && d.decorations.length) {
      res.decorations = normalizeSoapDecorations(d.decorations, curSoapType, false);
    }
    if (d.packagingType) res.packagingType = pickValid(d.packagingType, SOAP_ENUMS.packagingType, "");
    if (d.packageStyleId) res.packageStyleId = pickValid(d.packageStyleId, SOAP_ENUMS.packageStyleId, "");
    if (d.soapName) res.soapName = String(d.soapName).trim().slice(0, 16);
    if (d.note) res.note = String(d.note).trim().slice(0, 80);
    return res;
  }

  async function handleCharTaste(p) {
    var ctx = await collectCharacterFullContext(p.charId);
    if (!ctx.charObj) throw new Error("未找到传讯名士");
    var sys = "你是沉浸式角色扮演 AI。对方刚在皂角工坊亲手调香制作了一块手工香氛皂送给你闻香品鉴。请结合具体皂体材质、模具造型、配色纹理、前中后调香气、植物装饰与包装手记给出鲜活点评（55~115字），严禁“真好闻谢谢你”等敷衍套话与 Emoji，严格输出纯 JSON。";
    var user = [
      ctx.contextText,
      "【香氛皂详情快照】" + JSON.stringify(p.snapshot || {}),
      '严格输出纯 JSON：{"comment":"你的闻香品鉴评语(55~115字)","score":94,"tag":"四字香评"}'
    ].join("\n\n");

    var raw = await callLLMText([{ role: "system", content: sys }, { role: "user", content: user }], p.imageDataUrl);
    var d = parseJsonReply(raw);
    return {
      charName: ctx.charObj.name,
      comment: String(d.comment || "凑近细闻，前调清透而不冲鼻，尾韵贴肤温润，连皂面的草木点缀都颇见巧思。").trim(),
      score: Math.max(60, Math.min(100, Number(d.score) || 92)),
      tag: String(d.tag || "清润留芳").trim().slice(0, 8)
    };
  }

  async function handleUserFeedbackReply(p) {
    var ctx = await collectCharacterFullContext(p.charId);
    if (!ctx.charObj) throw new Error("未找到传讯名士");
    var sys = "你是沉浸式角色扮演 AI。对方试用或闻了你亲手研制的手工香氛皂后给出反馈，请按人设自然回应（35~85字），严禁 Emoji，纯文本输出。";
    var user = [
      ctx.contextText,
      "【你研制的香氛皂】" + String(p.soapName || "手作香氛皂"),
      "【对方的试香反馈】" + String(p.feedback || "真好闻！")
    ].join("\n\n");
    var reply = await callLLMText([{ role: "system", content: sys }, { role: "user", content: user }]);
    return { charName: ctx.charObj.name, reply: reply || "合你心意就好，用完这一块，我再替你换几味新香。" };
  }

  async function handleSoapSommelierSmell(p) {
    var payload = p || {};
    var sysPrompt = String(payload.sysPrompt || "").trim();
    var userPrompt = String(payload.userPrompt || "").trim();
    if (!sysPrompt || !userPrompt) {
      throw new Error("缺少芳皂自闻品鉴提示词");
    }
    var llmRes = await callLLM(
      [{ role: "system", content: sysPrompt }, { role: "user", content: userPrompt }],
      payload.imageDataUrl || "",
      { temperature: 0.55, top_p: 0.85 }
    );
    return {
      rawText: llmRes && llmRes.text ? String(llmRes.text) : "",
      usedVision: Boolean(llmRes && llmRes.usedVision)
    };
  }

  async function handleSelfTaste(p) {
    var snap = (p && p.snapshot) || {};
    var name = snap.soapName || "手作香氛皂";
    var scentName = snap.scentName || "草木清香";
    var typeName = snap.soapTypeName || "手工皂";
    var topStr = snap.topSummary || "清新前调";
    var baseStr = snap.baseSummary || "温润尾韵";
    return {
      title: name,
      tag: "温润留芳",
      comment: "掌心揉开《" + name + "》，" + typeName + "质地细腻起泡。初闻是" + scentName + "的" + topStr + "，清水洗净后肤间犹存一缕" + baseStr + "，洁净安神。"
    };
  }

  // ==================== 5. 随身感官余韵联动（HanWorkshopAuraEngine · 沐浴皂香槽） ====================

  function applyBathSoapAura(p) {
    if (!global.HanWorkshopAuraEngine || typeof global.HanWorkshopAuraEngine.reportCraftFinished !== "function") {
      return { ok: false, error: "随身余韵引擎未就绪" };
    }
    var itemName = String((p && (p.soapName || p.name)) || "手作香氛皂").trim().slice(0, 28);
    var topSummary = String((p && p.topSummary) || "").trim();
    var midSummary = String((p && p.midSummary) || "").trim();
    var baseSummary = String((p && p.baseSummary) || "").trim();
    var scentName = String((p && p.scentName) || "").trim();

    var note0 = topSummary
      ? ("刚以《" + itemName + "》净手沐浴，初漾" + topSummary + "的洁净皂香")
      : ("刚以《" + itemName + "》净手沐浴，周身透出" + (scentName || "清润") + "皂香");
    var note1 = midSummary
      ? ("肤间柔和流转着" + midSummary + "的温润清香")
      : ("肤间留着《" + itemName + "》温润细腻的皂香余韵");
    var note2 = baseSummary
      ? ("贴肤犹存一丝" + baseSummary + "的淡雅尾香")
      : ("贴肤只余一丝极淡的洁净皂香");

    var rec = global.HanWorkshopAuraEngine.reportCraftFinished("soap", {
      itemName: itemName,
      desc: note0,
      notes: [note0, note1, note2],
      ingredients: Array.isArray(p && p.ingredients) ? p.ingredients.slice(0, 5) : [],
      charId: p && p.charId,
      charName: p && p.charName,
      mode: (p && p.mode) || "self"
    });
    if (!rec) return { ok: false, error: "未能写入沐浴皂香余韵" };
    return { ok: true, message: "已开启随身「沐浴皂香」余韵（约持续 4 小时，传讯名士可自然察觉）", aura: rec };
  }

  // ==================== 6. 独立历史 IndexedDB + 存入行囊 + 260px 画框传讯转发 ====================

  function openHistoryDB() {
    return new Promise(function (resolve, reject) {
      if (typeof indexedDB === "undefined") return reject(new Error("IndexedDB unavailable"));
      var req = indexedDB.open(HISTORY_DB_NAME, HISTORY_DB_VER);
      req.onupgradeneeded = function (e) {
        var db = e.target.result;
        if (!db.objectStoreNames.contains(HISTORY_STORE)) {
          db.createObjectStore(HISTORY_STORE, { keyPath: "id" });
        }
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error || new Error("Open DB failed")); };
    });
  }

  async function saveHistoryRecord(record) {
    var db = await openHistoryDB();
    var rec = Object.assign({
      id: "soap_" + Date.now() + "_" + Math.floor(Math.random() * 1000),
      createdAt: Date.now()
    }, record || {});
    return new Promise(function (resolve, reject) {
      var tx = db.transaction(HISTORY_STORE, "readwrite");
      tx.objectStore(HISTORY_STORE).put(rec);
      tx.oncomplete = function () { resolve({ ok: true, record: rec }); };
      tx.onerror = function () { reject(tx.error || new Error("Save history failed")); };
    });
  }

  async function listHistoryRecords() {
    try {
      var db = await openHistoryDB();
      return await new Promise(function (resolve, reject) {
        var tx = db.transaction(HISTORY_STORE, "readonly");
        var req = tx.objectStore(HISTORY_STORE).getAll();
        req.onsuccess = function () {
          var list = (req.result || []).sort(function (a, b) { return (b.createdAt || 0) - (a.createdAt || 0); });
          resolve({ ok: true, list: list });
        };
        req.onerror = function () { reject(req.error); };
      });
    } catch (e) {
      return { ok: false, list: [], error: String((e && e.message) || e) };
    }
  }

  async function deleteHistoryRecord(id) {
    var db = await openHistoryDB();
    return new Promise(function (resolve, reject) {
      var tx = db.transaction(HISTORY_STORE, "readwrite");
      tx.objectStore(HISTORY_STORE).delete(id);
      tx.oncomplete = function () { resolve({ ok: true }); };
      tx.onerror = function () { reject(tx.error || new Error("Delete history failed")); };
    });
  }

  async function saveSoapToBackpack(p) {
    if (!global.backpackStore || typeof global.backpackStore.addItems !== "function") {
      return { ok: false, error: "未检测到背包系统（backpackStore.addItems）" };
    }
    var item = {
      id: "han_soap_" + Date.now() + "_" + Math.floor(Math.random() * 1000),
      name: String((p && p.name) || "手作香氛皂").trim().slice(0, 24),
      category: "东汉工坊",
      desc: String((p && p.desc) || "东汉工坊 · 皂角工坊手作香氛皂").trim().slice(0, 220),
      icon: "soap",
      image: String((p && p.image) || ""),
      from: String((p && p.from) || "东汉工坊 · 皂角工坊"),
      createdAt: Date.now()
    };
    try {
      await global.backpackStore.addItems([item]);
      return { ok: true, message: "已将《" + item.name + "》收入行囊（设置 → 隐私 → 我的背包）" };
    } catch (e) {
      return { ok: false, error: String((e && e.message) || e) };
    }
  }

  async function sendSoapToChat(p) {
    if (!global.chatHistoryStore || typeof global.chatHistoryStore.saveMessage !== "function") {
      return { ok: false, error: "未检测到传讯存储（chatHistoryStore）" };
    }
    var chars = await loadAllCharacters();
    var targetChar = chars.find(function (c) { return String(c.id) === String(p && p.targetCharId); });
    var targetStorageId = targetChar ? targetChar.rawId : (p && p.targetCharId);
    if (targetStorageId === undefined || targetStorageId === null || targetStorageId === "") {
      return { ok: false, error: "请选择一位传讯好友" };
    }
    var itemName = String((p && p.name) || "手作香氛皂").trim().slice(0, 24);
    var note = String((p && p.note) || "").trim().slice(0, 60);
    var now = Date.now();
    var d = new Date(now);
    var timeStr = (d.getHours() < 10 ? "0" : "") + d.getHours() + ":" + (d.getMinutes() < 10 ? "0" : "") + d.getMinutes();

    var msg = {
      id: now + Math.floor(Math.random() * 1000),
      text: "《" + itemName + "》" + (note ? " · " + note : "") + "（东汉工坊 · 皂角工坊纪念图）",
      content: String((p && p.image) || ""),
      type: "image",
      isEmoji: false,
      isMe: true,
      time: timeStr,
      timestamp: now
    };
    try {
      await global.chatHistoryStore.saveMessage(targetStorageId, msg);
      try { global.dispatchEvent(new CustomEvent("milvus-chat-updated", { detail: { charId: targetStorageId } })); } catch (_) {}
      try { global.dispatchEvent(new CustomEvent("t8-chat-updated", { detail: { charId: targetStorageId } })); } catch (_) {}
      return { ok: true, message: "已将《" + itemName + "》以精致画框转发给 " + (targetChar ? targetChar.name : "好友") };
    } catch (e) {
      return { ok: false, error: String((e && e.message) || e) };
    }
  }

  // ==================== 7. 全屏 iframe 宿主组件 & 热插拔注册 ====================

  function SoapWorkshopHostModal(props) {
    var React = global.React;
    if (!React) return null;
    var h = React.createElement;
    var useEffect = React.useEffect;
    var useRef = React.useRef;
    var onClose = props && (props.onClose || props.onBack);
    var iframeRef = useRef(null);

    function pushLightSync() {
      loadAllCharacters().then(function (chars) {
        var win = iframeRef.current && iframeRef.current.contentWindow;
        if (!win) return;
        win.postMessage({
          type: "WORKSHOP_SOAP_HOST_SYNC",
          payload: {
            edition: "soap",
            characters: chars.map(function (c) { return { id: c.id, name: c.name, avatar: c.avatar }; })
          }
        }, "*");
      }).catch(function () {});
    }

    useEffect(function () {
      var onMessage = async function (ev) {
        var data = ev && ev.data;
        if (!data || typeof data !== "object") return;
        var win = iframeRef.current && iframeRef.current.contentWindow;
        if (!win || ev.source !== win) return;
        var reqId = data.requestId || "";
        var p = data.payload || {};

        if (data.type === "WORKSHOP_SOAP_CLOSE") {
          if (typeof onClose === "function") onClose();
        } else if (data.type === "WORKSHOP_SOAP_REQUEST_SYNC") {
          pushLightSync();
        } else if (data.type === "WORKSHOP_SOAP_STEP_RELAY_REQUEST") {
          try {
            var r1 = await handleStepRelay(p);
            win.postMessage({ type: "WORKSHOP_SOAP_STEP_RELAY_RESPONSE", requestId: reqId, result: r1 }, "*");
          } catch (e1) {
            win.postMessage({ type: "WORKSHOP_SOAP_STEP_RELAY_RESPONSE", requestId: reqId, error: String((e1 && e1.message) || e1) }, "*");
          }
        } else if (data.type === "WORKSHOP_SOAP_FULL_MAKE_REQUEST") {
          try {
            var r2 = await handleCharFullMake(p);
            win.postMessage({ type: "WORKSHOP_SOAP_FULL_MAKE_RESPONSE", requestId: reqId, result: r2 }, "*");
          } catch (e2) {
            win.postMessage({ type: "WORKSHOP_SOAP_FULL_MAKE_RESPONSE", requestId: reqId, error: String((e2 && e2.message) || e2) }, "*");
          }
        } else if (data.type === "WORKSHOP_SOAP_TASTE_REQUEST") {
          try {
            var r3 = await handleCharTaste(p);
            win.postMessage({ type: "WORKSHOP_SOAP_TASTE_RESPONSE", requestId: reqId, result: r3 }, "*");
          } catch (e3) {
            win.postMessage({ type: "WORKSHOP_SOAP_TASTE_RESPONSE", requestId: reqId, error: String((e3 && e3.message) || e3) }, "*");
          }
        } else if (data.type === "WORKSHOP_SOAP_FEEDBACK_REQUEST") {
          try {
            var r4 = await handleUserFeedbackReply(p);
            win.postMessage({ type: "WORKSHOP_SOAP_FEEDBACK_RESPONSE", requestId: reqId, result: r4 }, "*");
          } catch (e4) {
            win.postMessage({ type: "WORKSHOP_SOAP_FEEDBACK_RESPONSE", requestId: reqId, error: String((e4 && e4.message) || e4) }, "*");
          }
        } else if (data.type === "WORKSHOP_SOAP_SELF_TASTE_REQUEST") {
          try {
            var r5 = await handleSelfTaste(p);
            win.postMessage({ type: "WORKSHOP_SOAP_SELF_TASTE_RESPONSE", requestId: reqId, result: r5 }, "*");
          } catch (e5) {
            win.postMessage({ type: "WORKSHOP_SOAP_SELF_TASTE_RESPONSE", requestId: reqId, error: String((e5 && e5.message) || e5) }, "*");
          }
        } else if (data.type === "WORKSHOP_SOAP_SOMMELIER_REQUEST") {
          try {
            var rSomm = await handleSoapSommelierSmell(p);
            win.postMessage({ type: "WORKSHOP_SOAP_SOMMELIER_RESPONSE", requestId: reqId, result: rSomm }, "*");
          } catch (eSomm) {
            win.postMessage({ type: "WORKSHOP_SOAP_SOMMELIER_RESPONSE", requestId: reqId, error: String((eSomm && eSomm.message) || eSomm) }, "*");
          }
        } else if (data.type === "WORKSHOP_SOAP_APPLY_AURA") {
          var auraRes = applyBathSoapAura(p);
          win.postMessage({ type: "WORKSHOP_SOAP_ACTION_RESULT", requestId: reqId, result: auraRes }, "*");
        } else if (data.type === "WORKSHOP_SOAP_SAVE_BACKPACK") {
          var bpRes = await saveSoapToBackpack(p);
          win.postMessage({ type: "WORKSHOP_SOAP_ACTION_RESULT", requestId: reqId, result: bpRes }, "*");
        } else if (data.type === "WORKSHOP_SOAP_SEND_CHAT") {
          var chRes = await sendSoapToChat(p);
          win.postMessage({ type: "WORKSHOP_SOAP_ACTION_RESULT", requestId: reqId, result: chRes }, "*");
        } else if (data.type === "WORKSHOP_SOAP_SAVE_HISTORY") {
          var shRes = await saveHistoryRecord(p);
          win.postMessage({ type: "WORKSHOP_SOAP_ACTION_RESULT", requestId: reqId, result: shRes }, "*");
        } else if (data.type === "WORKSHOP_SOAP_LIST_HISTORY") {
          var lhRes = await listHistoryRecords();
          win.postMessage({ type: "WORKSHOP_SOAP_ACTION_RESULT", requestId: reqId, result: lhRes }, "*");
        } else if (data.type === "WORKSHOP_SOAP_DELETE_HISTORY") {
          var dhRes = await deleteHistoryRecord(p && p.id);
          win.postMessage({ type: "WORKSHOP_SOAP_ACTION_RESULT", requestId: reqId, result: dhRes }, "*");
        }
      };

      global.addEventListener("message", onMessage);
      return function () { global.removeEventListener("message", onMessage); };
    }, [onClose]);

    return h(
      "div",
      {
        id: "milvus-han-workshop-soap-overlay",
        style: {
          position: "fixed",
          inset: 0,
          zIndex: 99991,
          width: "100%",
          height: "100dvh",
          maxHeight: "100%",
          background: "#FAFBFD",
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
          touchAction: "manipulation"
        }
      },
      h("iframe", {
        ref: iframeRef,
        src: PAGE_SRC,
        title: "东汉工坊 · 皂角工坊",
        onLoad: function () { pushLightSync(); },
        style: {
          flex: 1,
          width: "100%",
          height: "100%",
          border: "none",
          display: "block",
          background: "#FAFBFD"
        }
      })
    );
  }

  function registerNow() {
    if (global.HanWorkshopApp && typeof global.HanWorkshopApp.registerWorkshop === "function") {
      global.HanWorkshopApp.registerWorkshop("soap", {
        title: "皂角工坊",
        subtitle: "香氛制皂 · 共创",
        icon: "soap",
        status: "ready",
        component: SoapWorkshopHostModal
      });
    }
  }
  registerNow();

  global.HanWorkshopSoapBridge = {
    version: "1.0.0",
    pageSrc: PAGE_SRC,
    SOAP_ENUMS: SOAP_ENUMS,
    sanitizeSketchSvg: sanitizeSketchSvg,
    normalizeSoapDecorations: normalizeSoapDecorations,
    collectCharacterFullContext: collectCharacterFullContext,
    handleStepRelay: handleStepRelay,
    handleCharFullMake: handleCharFullMake,
    handleCharTaste: handleCharTaste,
    handleUserFeedbackReply: handleUserFeedbackReply,
    handleSelfTaste: handleSelfTaste,
    handleSoapSommelierSmell: handleSoapSommelierSmell,
    applyBathSoapAura: applyBathSoapAura,
    saveHistoryRecord: saveHistoryRecord,
    listHistoryRecords: listHistoryRecords,
    deleteHistoryRecord: deleteHistoryRecord,
    saveSoapToBackpack: saveSoapToBackpack,
    sendSoapToChat: sendSoapToChat,
    registerNow: registerNow
  };
})(typeof window !== "undefined" ? window : globalThis);

