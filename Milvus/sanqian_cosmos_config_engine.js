(function (global) {
  "use strict";

  var PRESET_STORE_KEY = "sanqian_style_presets_v1";
  var DRAFT_KEY_PREFIX = "sanqian_draft_";
  var MAX_COMPILED_STYLE_CHARS = 8000;

  var ST_PLACEHOLDER_IDS = {
    chatHistory: true,
    worldInfoBefore: true,
    worldInfoAfter: true,
    dialogueExamples: true,
    personaDescription: true,
    charDescription: true,
    charPersonality: true,
    scenario: true
  };

  var FORMAT_RISK_REGEX = /<thinking>|<\/thinking>|<status|<html|<div|<style|状态栏|思维链|chain\s*of\s*thought|markdown\s*表格|字数不少于|至少\s*\d+\s*字|严禁使用\s*json/i;

  var BUILTIN_PRESETS = [
    {
      id: "builtin_gongbi",
      name: "古风工笔",
      sourceType: "builtin",
      builtin: true,
      description: "细腻典雅，重光影器物与留白，句式错落有致。",
      entries: [
        {
          id: "b1",
          name: "叙事与描写基调",
          role: "system",
          enabled: true,
          hasFormatRisk: false,
          content: "旁白采用克制而细腻的古风工笔质感，善用光影、声响、气味与细微肢体动作烘托氛围，句式长短错落，留有余韵，避免堆砌空洞辞藻与现代网络流行语。"
        }
      ]
    },
    {
      id: "builtin_quanmou",
      name: "冷峻权谋",
      sourceType: "builtin",
      builtin: true,
      description: "锋利克制，潜台词密集，短句推进，重博弈张力。",
      entries: [
        {
          id: "b2",
          name: "博弈与节奏指导",
          role: "system",
          enabled: true,
          hasFormatRisk: false,
          content: "整体行文冷峻克制，以精准短句推进节奏。注重人物眼神停顿、语气微妙转折与言外之意，不直接直白剖白心理，而是通过试探、沉默与反讽展现暗流涌动的张力。"
        }
      ]
    },
    {
      id: "builtin_baimiao",
      name: "苍凉白描",
      sourceType: "builtin",
      builtin: true,
      description: "少用修饰，以冷静细节与环境反衬暗涌情绪。",
      entries: [
        {
          id: "b3",
          name: "白描与氛围指导",
          role: "system",
          enabled: true,
          hasFormatRisk: false,
          content: "采用冷静克制的白描手法，尽量减少夸张形容词，通过环境细节、物件特写与人物下意识的小动作折射内心波动，带有淡淡的疏离感与电影镜头感。"
        }
      ]
    },
    {
      id: "builtin_lingdong",
      name: "灵动轻快",
      sourceType: "builtin",
      builtin: true,
      description: "节奏鲜活，画面感强，善用动作反差制造趣味。",
      entries: [
        {
          id: "b4",
          name: "鲜活节奏指导",
          role: "system",
          enabled: true,
          hasFormatRisk: false,
          content: "行文灵动鲜活、画面感极强，善于捕捉角色嘴硬心软、暗中较劲或突如其来的反差瞬间，对话交锋利落有来有回，让场景充满生动烟火气。"
        }
      ]
    }
  ];

  function buildCandidateIds(chatId) {
    var ids = [];
    if (chatId === undefined || chatId === null || chatId === "") return ids;
    ids.push(chatId);
    var strId = String(chatId);
    if (ids.indexOf(strId) === -1) ids.push(strId);
    if (/^\d+$/.test(strId)) {
      var numId = Number(strId);
      if (!isNaN(numId) && ids.indexOf(numId) === -1) ids.push(numId);
    }
    return ids;
  }

  function idbGet(store, key) {
    return new Promise(function (resolve) {
      try {
        var req = store.get(key);
        req.onsuccess = function () {
          resolve(req.result ? req.result.value : undefined);
        };
        req.onerror = function () {
          resolve(undefined);
        };
      } catch (e) {
        resolve(undefined);
      }
    });
  }

  function idbPut(store, record) {
    return new Promise(function (resolve, reject) {
      try {
        var req = store.put(record);
        req.onsuccess = function () {
          resolve(true);
        };
        req.onerror = function (err) {
          reject(err);
        };
      } catch (e) {
        reject(e);
      }
    });
  }

  function idbDelete(store, key) {
    return new Promise(function (resolve) {
      try {
        var req = store.delete(key);
        req.onsuccess = function () {
          resolve(true);
        };
        req.onerror = function () {
          resolve(false);
        };
      } catch (e) {
        resolve(false);
      }
    });
  }

  // ==================== 1. 草稿持久化 ====================
  function createEmptyDraft() {
    return {
      storyTrend: "",
      myIdentity: "",
      theirIdentity: "",
      storyBackground: "",
      styleText: "",
      styleDescription: "",
      activePresetId: "",
      activePresetName: ""
    };
  }

  async function loadUniverseDraft(chatId) {
    var candidates = buildCandidateIds(chatId);
    if (candidates.length === 0 || typeof global.openDB !== "function") {
      return createEmptyDraft();
    }
    try {
      var db = await global.openDB();
      var tx = db.transaction("user_settings", "readonly");
      var store = tx.objectStore("user_settings");
      for (var i = 0; i < candidates.length; i++) {
        var val = await idbGet(store, DRAFT_KEY_PREFIX + candidates[i]);
        if (val && typeof val === "object") {
          return Object.assign(createEmptyDraft(), val);
        }
      }
    } catch (e) {
      console.error("[SanqianCosmosConfigEngine] loadUniverseDraft failed:", e);
    }
    return createEmptyDraft();
  }

  async function saveUniverseDraft(chatId, draft) {
    if (chatId === undefined || chatId === null || chatId === "" || typeof global.openDB !== "function") {
      return false;
    }
    try {
      var db = await global.openDB();
      var tx = db.transaction("user_settings", "readwrite");
      var store = tx.objectStore("user_settings");
      var payload = Object.assign(createEmptyDraft(), draft || {}, { updatedAt: Date.now() });
      await idbPut(store, { key: DRAFT_KEY_PREFIX + chatId, value: payload });
      return true;
    } catch (e) {
      console.error("[SanqianCosmosConfigEngine] saveUniverseDraft failed:", e);
      return false;
    }
  }

  async function clearUniverseDraft(chatId) {
    var candidates = buildCandidateIds(chatId);
    if (candidates.length === 0 || typeof global.openDB !== "function") return false;
    try {
      var db = await global.openDB();
      var tx = db.transaction("user_settings", "readwrite");
      var store = tx.objectStore("user_settings");
      for (var i = 0; i < candidates.length; i++) {
        await idbDelete(store, DRAFT_KEY_PREFIX + candidates[i]);
      }
      return true;
    } catch (e) {
      return false;
    }
  }

  // ==================== 2. SillyTavern 预设解析与全局预设库 ====================
  function stripExtension(name) {
    return String(name || "未命名预设").replace(/\.(json|txt|md)$/i, "").trim() || "未命名预设";
  }

  function hasFormatRiskContent(text) {
    if (!text) return false;
    return FORMAT_RISK_REGEX.test(String(text));
  }

  function parseSillyTavernPreset(rawText, fileName) {
    var baseName = stripExtension(fileName);
    var text = String(rawText || "").replace(/^\uFEFF/, "").trim();
    if (!text) {
      throw new Error("文件内容为空，无法解析");
    }

    var parsedJson = null;
    if (text.charAt(0) === "{" || text.charAt(0) === "[") {
      try {
        parsedJson = JSON.parse(text);
      } catch (e) {
        parsedJson = null;
      }
    }

    // Format A: SillyTavern Chat Completion Preset JSON (prompts[] + prompt_order[])
    if (parsedJson && typeof parsedJson === "object" && Array.isArray(parsedJson.prompts)) {
      var promptMap = {};
      for (var i = 0; i < parsedJson.prompts.length; i++) {
        var p = parsedJson.prompts[i];
        if (!p || typeof p !== "object") continue;
        var pid = String(p.identifier || p.name || ("prompt_" + i));
        promptMap[pid] = p;
      }

      var orderList = null;
      if (Array.isArray(parsedJson.prompt_order) && parsedJson.prompt_order.length > 0) {
        for (var oi = 0; oi < parsedJson.prompt_order.length; oi++) {
          var po = parsedJson.prompt_order[oi];
          if (po && po.character_id === 100001 && Array.isArray(po.order)) {
            orderList = po.order;
            break;
          }
        }
        if (!orderList) {
          for (var oj = 0; oj < parsedJson.prompt_order.length; oj++) {
            if (parsedJson.prompt_order[oj] && Array.isArray(parsedJson.prompt_order[oj].order)) {
              orderList = parsedJson.prompt_order[oj].order;
              break;
            }
          }
        }
      }

      var orderedEntries = [];
      var visited = {};

      var pushPromptItem = function (pObj, overrideEnabled, fallbackIdx) {
        if (!pObj) return;
        var id = String(pObj.identifier || ("p_" + fallbackIdx));
        var content = typeof pObj.content === "string" ? pObj.content.trim() : "";
        if (pObj.marker === true && !content) return;
        if (ST_PLACEHOLDER_IDS[id] && !content) return;
        if (!content) return;
        var enabled = overrideEnabled !== undefined ? Boolean(overrideEnabled) : (pObj.enabled !== false);
        orderedEntries.push({
          id: id,
          name: String(pObj.name || id).trim(),
          role: pObj.role || "system",
          enabled: enabled,
          hasFormatRisk: hasFormatRiskContent(content),
          content: content
        });
      };

      if (Array.isArray(orderList)) {
        for (var k = 0; k < orderList.length; k++) {
          var ord = orderList[k];
          if (!ord || !ord.identifier) continue;
          var key = String(ord.identifier);
          visited[key] = true;
          if (promptMap[key]) {
            pushPromptItem(promptMap[key], ord.enabled, k);
          }
        }
      }

      for (var m = 0; m < parsedJson.prompts.length; m++) {
        var rem = parsedJson.prompts[m];
        if (!rem) continue;
        var remId = String(rem.identifier || rem.name || ("prompt_" + m));
        if (visited[remId]) continue;
        visited[remId] = true;
        pushPromptItem(rem, undefined, m);
      }

      if (orderedEntries.length === 0) {
        throw new Error("未在 SillyTavern 预设中找到有效的文本模块");
      }

      return {
        id: "st_" + Date.now() + "_" + Math.floor(Math.random() * 1000),
        name: (parsedJson.name && String(parsedJson.name).trim()) || baseName,
        sourceType: "sillytavern",
        builtin: false,
        description: "酒馆 Chat Completion 预设 · " + orderedEntries.length + " 个模块",
        createdAt: Date.now(),
        entries: orderedEntries
      };
    }

    // Format B: SillyTavern System Prompt / Instruct JSON
    if (parsedJson && typeof parsedJson === "object" && !Array.isArray(parsedJson)) {
      var sysEntries = [];
      var fields = [
        { k: "system_prompt", label: "系统提示词" },
        { k: "content", label: "主文风指令" },
        { k: "main_prompt", label: "主提示词" },
        { k: "jailbreak_prompt", label: "补充规则" },
        { k: "styleDescription", label: "文风描述" }
      ];
      for (var fi = 0; fi < fields.length; fi++) {
        var f = fields[fi];
        if (typeof parsedJson[f.k] === "string" && parsedJson[f.k].trim()) {
          var c = parsedJson[f.k].trim();
          sysEntries.push({
            id: f.k,
            name: f.label,
            role: "system",
            enabled: true,
            hasFormatRisk: hasFormatRiskContent(c),
            content: c
          });
        }
      }
      if (sysEntries.length > 0) {
        return {
          id: "st_" + Date.now() + "_" + Math.floor(Math.random() * 1000),
          name: (parsedJson.name && String(parsedJson.name).trim()) || baseName,
          sourceType: "sillytavern",
          builtin: false,
          description: "酒馆系统预设 · " + sysEntries.length + " 个模块",
          createdAt: Date.now(),
          entries: sysEntries
        };
      }
    }

    // Format C: Plain TXT / MD document
    var sections = [];
    var headingParts = text.split(/\n(?=#{1,3}\s+)/);
    if (headingParts.length > 1 && headingParts.length <= 12) {
      for (var si = 0; si < headingParts.length; si++) {
        var chunk = headingParts[si].trim();
        if (!chunk) continue;
        var firstLineEnd = chunk.indexOf("\n");
        var title = firstLineEnd > 0 ? chunk.slice(0, firstLineEnd).replace(/^#+\s*/, "").trim() : ("分段 " + (si + 1));
        var body = firstLineEnd > 0 ? chunk.slice(firstLineEnd + 1).trim() : chunk;
        if (!body) body = chunk;
        sections.push({
          id: "sec_" + si,
          name: title || ("分段 " + (si + 1)),
          role: "system",
          enabled: true,
          hasFormatRisk: hasFormatRiskContent(body),
          content: body
        });
      }
    } else {
      sections.push({
        id: "main_txt",
        name: "正文文风指导",
        role: "system",
        enabled: true,
        hasFormatRisk: hasFormatRiskContent(text),
        content: text
      });
    }

    return {
      id: "doc_" + Date.now() + "_" + Math.floor(Math.random() * 1000),
      name: baseName,
      sourceType: "document",
      builtin: false,
      description: "外部文本文风 · " + sections.length + " 个模块",
      createdAt: Date.now(),
      entries: sections
    };
  }

  function compilePresetText(preset, vars) {
    if (!preset || !Array.isArray(preset.entries)) return "";
    var charName = (vars && vars.charName) || "对方";
    var userName = (vars && vars.userName) || "我";
    var parts = [];
    for (var i = 0; i < preset.entries.length; i++) {
      var entry = preset.entries[i];
      if (!entry || entry.enabled === false || !entry.content) continue;
      var block = String(entry.content)
        .replace(/\{\{\s*char\s*\}\}/gi, charName)
        .replace(/\{\{\s*user\s*\}\}/gi, userName)
        .replace(/\{\{\s*original\s*\}\}/gi, "")
        .trim();
      if (block) {
        parts.push("[" + (entry.name || "模块") + "]\n" + block);
      }
    }
    var joined = parts.join("\n\n").replace(/\n{3,}/g, "\n\n").trim();
    if (joined.length > MAX_COMPILED_STYLE_CHARS) {
      joined = joined.slice(0, MAX_COMPILED_STYLE_CHARS) + "\n...(超出长度已自动截断)";
    }
    return joined;
  }

  function getPresetStats(preset) {
    var entries = (preset && Array.isArray(preset.entries)) ? preset.entries : [];
    var enabledCount = 0;
    var charCount = 0;
    var riskCount = 0;
    for (var i = 0; i < entries.length; i++) {
      var e = entries[i];
      if (!e) continue;
      if (e.enabled !== false) {
        enabledCount++;
        charCount += String(e.content || "").length;
        if (e.hasFormatRisk) riskCount++;
      }
    }
    return {
      totalCount: entries.length,
      enabledCount: enabledCount,
      charCount: charCount,
      riskCount: riskCount
    };
  }

  async function loadCustomPresetsRaw() {
    if (typeof global.openDB !== "function") return [];
    try {
      var db = await global.openDB();
      var tx = db.transaction("user_settings", "readonly");
      var store = tx.objectStore("user_settings");
      var list = await idbGet(store, PRESET_STORE_KEY);
      return Array.isArray(list) ? list : [];
    } catch (e) {
      return [];
    }
  }

  async function saveCustomPresetsRaw(list) {
    if (typeof global.openDB !== "function") return false;
    try {
      var db = await global.openDB();
      var tx = db.transaction("user_settings", "readwrite");
      var store = tx.objectStore("user_settings");
      await idbPut(store, { key: PRESET_STORE_KEY, value: list });
      return true;
    } catch (e) {
      return false;
    }
  }

  async function loadStylePresets() {
    var custom = await loadCustomPresetsRaw();
    return custom.concat(BUILTIN_PRESETS);
  }

  async function saveStylePreset(preset) {
    if (!preset || !preset.id) return loadStylePresets();
    var custom = await loadCustomPresetsRaw();
    var idx = -1;
    for (var i = 0; i < custom.length; i++) {
      if (custom[i] && custom[i].id === preset.id) {
        idx = i;
        break;
      }
    }
    if (idx >= 0) {
      custom[idx] = preset;
    } else {
      custom.unshift(preset);
    }
    await saveCustomPresetsRaw(custom);
    return custom.concat(BUILTIN_PRESETS);
  }

  async function deleteStylePreset(presetId) {
    var custom = await loadCustomPresetsRaw();
    var next = custom.filter(function (p) {
      return p && p.id !== presetId;
    });
    await saveCustomPresetsRaw(next);
    return next.concat(BUILTIN_PRESETS);
  }

  async function findStylePresetById(presetId) {
    if (!presetId) return null;
    var all = await loadStylePresets();
    for (var i = 0; i < all.length; i++) {
      if (all[i] && all[i].id === presetId) return all[i];
    }
    return null;
  }

  // ==================== 3. 平行宇宙剧本 Prompt 组装器（灵魂守恒 · 身份剥离 + 滑动窗口） ====================
  function formatPreviousStory(scriptData, userChoice) {
    if (!Array.isArray(scriptData) || scriptData.length === 0) {
      return "目前是故事的开端，请直接拉开本平行宇宙的序幕。";
    }
    var formatLine = function (line) {
      return line && line.name ? (line.name + "：" + (line.text || "")) : ("旁白：" + (line && line.text || ""));
    };
    var body = "";
    if (scriptData.length <= 40) {
      body = "【前情提要】\n" + scriptData.map(formatLine).join("\n");
    } else {
      var head = scriptData.slice(0, 4).map(formatLine).join("\n");
      var tail = scriptData.slice(-36).map(formatLine).join("\n");
      var omitted = scriptData.length - 40;
      body = "【开篇定调（前4幕）】\n" + head + "\n\n...(中间略去 " + omitted + " 幕已演剧情)...\n\n【近期剧情（最近36幕）】\n" + tail;
    }
    if (userChoice) {
      body += "\n\n【最新剧情走向】：用户动作/发言 -> \"" + userChoice + "\"\n请顺着这个选择继续往下演绎。";
    }
    return body;
  }

  function buildUniverseScriptPrompts(ctx) {
    var chatData = (ctx && ctx.chatData) || {};
    var universeParams = (ctx && ctx.universeParams) || {};
    var scriptData = (ctx && ctx.scriptData) || [];
    var userChoice = (ctx && ctx.userChoice) || "";
    var sceneConfig = (ctx && ctx.sceneConfig) || {};
    var myPersona = (ctx && ctx.myPersona) || null;
    var activePreset = (ctx && ctx.activePreset) || null;

    var charName = chatData.name || "神秘人";
    var userRealName = (myPersona && myPersona.name) || "";
    var myIdLabel = (universeParams.myIdentity && universeParams.myIdentity.trim()) || userRealName || "未指定";
    var theirIdLabel = (universeParams.theirIdentity && universeParams.theirIdentity.trim()) || "未指定";

    // 编译文风（优先：已激活预设 + 手动补充文风描述）
    var compiledPresetText = activePreset
      ? compilePresetText(activePreset, { charName: charName, userName: myIdLabel })
      : (universeParams.activePresetCompiledText || "");
    var manualStyle = (universeParams.styleDescription && universeParams.styleDescription.trim()) || "";
    var hasCustomStyle = Boolean(compiledPresetText || manualStyle);

    // System Prompt：彻底去除“东汉历史”与冲突的“幽默脑洞”硬编码
    var sysPrompt = hasCustomStyle
      ? "你是一位极具文学表现力与角色共情力的顶级视觉小说（Galgame）编剧。你擅长在完全架空的平行宇宙中，彻底剥离角色的现实履历与世界观束缚，同时精准保留角色的灵魂底色（思维习惯、性格与说话口吻），并严格遵循用户指定的叙事文风与纯 JSON 输出格式。"
      : "你是一位脑洞大开、节奏灵动且极具角色把控力的顶级视觉小说（Galgame）编剧。你擅长在完全架空的平行宇宙中，彻底剥离角色的现实履历，同时精准保留角色原本的性格底色、思维习惯与说话口吻，写出鲜活抓人的互动剧本。";

    // 1. 平行宇宙世界层（不注入主线世界书！）
    var universeSetup = [
      "【本平行宇宙设定（本故事的唯一现实世界，彻底脱离原世界历史与设定）】",
      "故事背景：" + (universeParams.storyBackground || "自由架空场景"),
      "故事走向：" + (universeParams.storyTrend || "自由发展"),
      "我的当前形态/身份：" + myIdLabel,
      charName + "的当前形态/身份：" + theirIdLabel
    ].join("\n");

    // 2. 灵魂守恒 · 身份剥离层（绝不传现实 background）
    var profile = chatData.profile || {};
    var soulParts = [];
    if (profile.personality) soulParts.push("性格特点：" + profile.personality);
    if (profile.style) soulParts.push("语言风格：" + profile.style);
    if (profile.mbti) soulParts.push("MBTI思维倾向：" + profile.mbti);
    if (soulParts.length === 0) soulParts.push("性格与说话方式保持其鲜明个性");

    var userSoulLine = (myPersona && myPersona.personality)
      ? ("我的思维与性格底色：" + myPersona.personality + "（仅保留性格习惯，不要带入现实中的身份背景或头衔）")
      : "我的性格底色：随剧情自然反应";

    var soulBlock = [
      "【平行宇宙灵魂守恒法则（极重要，务必严格遵守）】",
      "1. 身份与世界彻底隔离：严禁串戏提及任何原世界的官职、朝代、地名或历史背景。双方在当前宇宙的唯一物理形态/身份就是上方设定的「" + myIdLabel + "」与「" + theirIdLabel + "」。",
      "2. 灵魂内核 100% 保留并转译：哪怕角色变成了动物、异族或全然不同的职业，也必须原汁原味保留其原本的性格底色、思维方式、小动作癖好与说话口吻（例如原本嘴欠爱挑衅，化身猫时也要是一只嘴欠、爪子欠、行事逻辑与原性格如出一辙的猫）。",
      "3. 角色【" + charName + "】的灵魂内核：" + soulParts.join("；"),
      "4. " + userSoulLine
    ].join("\n");

    // 3. 文风预设层（带 JSON 护栏）
    var styleBlock = "";
    if (hasCustomStyle) {
      var stylePieces = [];
      if (compiledPresetText) {
        stylePieces.push("【激活的文风预设：" + (activePreset ? activePreset.name : (universeParams.activePresetName || "自定义预设")) + "】\n" + compiledPresetText);
      }
      if (manualStyle) {
        stylePieces.push("【补充文风要求】\n" + manualStyle);
      }
      styleBlock = [
        "【叙事文风与写作指导（高优先级；仅作用于文笔、节奏、视角、描写与氛围，严禁覆盖下方的纯 JSON 输出结构，严禁输出 HTML/状态栏/思维链）】",
        stylePieces.join("\n\n")
      ].join("\n");
    } else {
      styleBlock = "【旁白文风要求】\n生动形象，画面感强，贴合故事背景与氛围。";
    }

    // 4. 可用立绘与背景资源清单（严格枚举白名单）
    var mainSpriteNames = (sceneConfig.mainSprites || []).map(function (s) { return s.name; }).filter(Boolean);
    var otherSpriteNames = sceneConfig.enableOtherSprites
      ? (sceneConfig.otherSprites || []).map(function (s) { return s.name; }).filter(Boolean)
      : [];
    var bgNames = (sceneConfig.backgrounds || []).map(function (b) { return b.name; }).filter(Boolean);
    var visualResourceHint = "";
    if (mainSpriteNames.length > 0 || otherSpriteNames.length > 0 || bgNames.length > 0) {
      visualResourceHint = "\n【可用立绘与背景资源白名单（spriteName / bgKeyword 必须从下方列表中原样精准挑选，严禁自造不存在的名称）】\n" +
        (mainSpriteNames.length > 0 ? "- 主角【" + charName + "】可用表情立绘白名单：[" + mainSpriteNames.join(" | ") + "]\n" : "") +
        (otherSpriteNames.length > 0 ? "- NPC 可用立绘白名单：[" + otherSpriteNames.join(" | ") + "]（若无匹配该 NPC 的立绘请留空字符串 \"\"）\n" : "") +
        (bgNames.length > 0 ? "- 可用背景场景白名单：[" + bgNames.join(" | ") + "]\n" : "");
    }

    var previousStory = formatPreviousStory(scriptData, userChoice);

    var userPrompt = [
      universeSetup,
      "",
      soulBlock,
      "",
      styleBlock,
      visualResourceHint,
      previousStory,
      "",
      "【任务与要求】",
      "1. 请基于以上信息，生成紧接下来的剧情，必须包含 8 到 10 条内容（包括旁白描写和角色对话）。",
      "2. 旁白与叙事风格【必须】严格遵循上方的「叙事文风与写作指导」。",
      "3. 角色【" + charName + "】的台词、反应与肢体动作，必须同时贴合「当前形态/身份（" + theirIdLabel + "）」与「原有灵魂内核（思维习惯与说话风格）」。",
      "4. 剧情里可适当穿插符合本平行宇宙背景的 NPC 角色（如丛林中的其他生物、路人等），增加场景丰满度。",
      "5. 【特别注意】：不要生成与用户同名（" + (userRealName || myIdLabel) + "）的 NPC 角色。",
      "6. 每条 dialogue 必须包含布尔字段 isMain（主角【" + charName + "】本人发言为 true，其他任何 NPC 发言为 false）与 spriteName（主角发言时从主角表情立绘白名单中精确选一个最贴合当下情绪的名称；NPC 发言时从 NPC 立绘白名单选匹配项，无则留空 \"\"）。",
      "7. 必须严格输出纯 JSON 格式！不要包裹 ```json，不要输出任何思维链或 HTML，直接输出以 { 开头、} 结尾的 JSON 对象。",
      "",
      "【JSON 输出格式严格要求】",
      "{",
      '  "lines": [',
      '    { "type": "narration", "text": "（旁白内容，严格遵守文风要求）", "bgKeyword": "可选，从可用背景场景白名单中选一个名称" },',
      '    { "type": "dialogue", "isMain": true, "speaker": "' + charName + '", "spriteName": "从主角表情立绘白名单原样选一个名称（无则留空）", "emotion": "当下神态词如微笑/冷笑/挑眉/惊讶", "text": "台词内容" },',
      '    { "type": "dialogue", "isMain": false, "speaker": "NPC姓名", "spriteName": "从NPC立绘白名单选匹配项（无则留空）", "emotion": "当下神态词", "text": "NPC台词内容" }',
      "  ]",
      "}"
    ].join("\n");

    return {
      sysPrompt: sysPrompt,
      userPrompt: userPrompt
    };
  }

  // ==================== 4. 极简手绘 SVG 图标（0 Emoji） ====================
  function svgIcon(React, pathNodes, size, color) {
    return React.createElement(
      "svg",
      {
        width: size || 14,
        height: size || 14,
        viewBox: "0 0 24 24",
        fill: "none",
        stroke: color || "currentColor",
        strokeWidth: "1.8",
        strokeLinecap: "round",
        strokeLinejoin: "round",
        style: { flexShrink: 0 }
      },
      pathNodes
    );
  }

  function renderDiceSvg(React, size) {
    return svgIcon(React, [
      React.createElement("rect", { key: "r", x: "4", y: "4", width: "16", height: "16", rx: "3" }),
      React.createElement("circle", { key: "c1", cx: "9", cy: "9", r: "1", fill: "currentColor" }),
      React.createElement("circle", { key: "c2", cx: "15", cy: "15", r: "1", fill: "currentColor" }),
      React.createElement("circle", { key: "c3", cx: "15", cy: "9", r: "1", fill: "currentColor" }),
      React.createElement("circle", { key: "c4", cx: "9", cy: "15", r: "1", fill: "currentColor" })
    ], size);
  }

  function renderUploadSvg(React, size) {
    return svgIcon(React, [
      React.createElement("path", { key: "p1", d: "M12 15V4" }),
      React.createElement("path", { key: "p2", d: "M7.5 8.5L12 4l4.5 4.5" }),
      React.createElement("path", { key: "p3", d: "M4 16v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" })
    ], size);
  }

  function renderSparkSvg(React, size) {
    return svgIcon(React, [
      React.createElement("path", { key: "p1", d: "M12 3l1.8 6.2L20 11l-6.2 1.8L12 19l-1.8-6.2L4 11l6.2-1.8L12 3z" })
    ], size);
  }

  function renderCheckSvg(React, size) {
    return svgIcon(React, [
      React.createElement("path", { key: "p1", d: "M5 12.5l4.5 4.5L19 7.5" })
    ], size);
  }

  function renderChevronSvg(React, rotated) {
    return React.createElement(
      "svg",
      {
        width: 13,
        height: 13,
        viewBox: "0 0 24 24",
        fill: "none",
        stroke: "currentColor",
        strokeWidth: "2",
        strokeLinecap: "round",
        strokeLinejoin: "round",
        style: {
          flexShrink: 0,
          transform: rotated ? "rotate(180deg)" : "rotate(0deg)",
          transition: "transform 0.18s ease"
        }
      },
      React.createElement("path", { d: "M6 9l6 6 6-6" })
    );
  }

  // ==================== 5. 1~4 号风铃统一抽屉组件（BellConfigCard） ====================
  function callLLMAsync(sysPrompt, userPrompt) {
    return new Promise(function (resolve, reject) {
      if (typeof global.sendToLLM !== "function") {
        reject(new Error("请先在设置中配置 API"));
        return;
      }
      global.sendToLLM(
        [
          { role: "system", content: sysPrompt },
          { role: "user", content: userPrompt }
        ],
        null,
        function (reply) {
          resolve(String(reply || "").replace(/```[\s\S]*?```/g, function (m) {
            return m.replace(/^```\w*\s*|\s*```$/g, "");
          }).trim());
        },
        function (err) {
          reject(err || new Error("AI 响应失败"));
        }
      );
    });
  }

  function BellConfigCard(props) {
    var React = global.React;
    if (!React) return null;

    var activeBell = props.activeBell;
    var chatData = props.chatData || {};
    var myPersona = props.myPersona || null;
    var draft = props.draft || createEmptyDraft();
    var onUpdateDraft = props.onUpdateDraft;
    var presets = Array.isArray(props.presets) ? props.presets : BUILTIN_PRESETS;
    var onPresetsChange = props.onPresetsChange;

    var genTargetState = React.useState(null); // "me" | "them" | "pair" | "trend" | "bg" | "mimic" | "adopt" | "refine"
    var genTarget = genTargetState[0];
    var setGenTarget = genTargetState[1];

    var mimicState = React.useState("");
    var mimicResult = mimicState[0];
    var setMimicResult = mimicState[1];

    var styleTabState = React.useState("presets"); // "presets" | "mimic"
    var styleTab = styleTabState[0];
    var setStyleTab = styleTabState[1];

    var expandedState = React.useState("");
    var expandedPresetId = expandedState[0];
    var setExpandedPresetId = expandedState[1];

    var confirmDelState = React.useState("");
    var confirmDelId = confirmDelState[0];
    var setConfirmDelId = confirmDelState[1];

    var noticeState = React.useState("");
    var notice = noticeState[0];
    var setNotice = noticeState[1];

    var fileInputRef = React.useRef(null);

    var showNotice = function (msg) {
      setNotice(msg);
      setTimeout(function () {
        setNotice(function (cur) { return cur === msg ? "" : cur; });
      }, 2800);
    };

    var patchDraft = function (patch) {
      if (onUpdateDraft) onUpdateDraft(patch);
    };

    // --- Bell 1: AI 灵感骰子（不读主线世界书） ---
    var handleGenerateTrend = function () {
      if (genTarget) return;
      setGenTarget("trend");
      var profile = chatData.profile || {};
      var uPrompt = [
        "请为一个完全架空的平行宇宙双人互动剧本，想一句 15~30 字以内、富有戏剧张力的「故事走向」。",
        draft.storyBackground ? ("当前故事背景：" + draft.storyBackground) : "故事背景不限（可自由脑洞，不要拘泥于历史）",
        (draft.myIdentity || draft.theirIdentity)
          ? ("双方身份：我=" + (draft.myIdentity || "未定") + "，对方=" + (draft.theirIdentity || "未定"))
          : "",
        "对方性格底色：" + (profile.personality || "鲜明有趣") + "，说话风格：" + (profile.style || "自然"),
        "要求：直接输出一句话走向，不要带引号和解释。"
      ].filter(Boolean).join("\n");

      callLLMAsync("你是擅长构思平行宇宙戏剧冲突的剧本策划师。", uPrompt)
        .then(function (res) {
          patchDraft({ storyTrend: res.replace(/^["“]|["”]$/g, "").trim() });
        })
        .catch(function (err) {
          showNotice(err.message || "灵感生成失败");
        })
        .finally(function () {
          setGenTarget(null);
        });
    };

    // --- Bell 2: 脱离主线世界书的「宇宙决定」 ---
    var handleGenerateIdentity = function (mode) {
      if (genTarget) return;
      setGenTarget(mode);
      var profile = chatData.profile || {};
      var bgHint = draft.storyBackground ? ("当前平行宇宙背景：" + draft.storyBackground) : "完全自由的平行宇宙（可以是现代、奇幻、动物丛林、科幻、悬疑等任意世界，绝不局限于古代历史）";
      var trendHint = draft.storyTrend ? ("故事走向：" + draft.storyTrend) : "";

      if (mode === "pair") {
        var pairPrompt = [
          bgHint,
          trendHint,
          "请为「我」和「" + (chatData.name || "对方") + "」设计一对在当前宇宙中极具戏剧张力或反差羁绊的平行宇宙身份（可以是人类职业、奇幻种族、甚至像猫与老鼠这样的动物形态）。",
          "参考灵魂底色（只用于匹配气质，绝不出现原世界身份）：",
          "- 我性格：" + ((myPersona && myPersona.personality) || "机敏独立"),
          "- 对方性格：" + (profile.personality || "个性鲜明") + "，口吻：" + (profile.style || "独特"),
          '请严格输出纯 JSON：{"myIdentity":"不超过10字","theirIdentity":"不超过10字"}'
        ].filter(Boolean).join("\n");

        callLLMAsync("你是平行宇宙角色身份构思大师，只输出纯 JSON。", pairPrompt)
          .then(function (res) {
            var cleaned = res.replace(/```json|```/g, "").trim();
            var m = cleaned.match(/\{[\s\S]*\}/);
            var obj = JSON.parse(m ? m[0] : cleaned);
            if (obj.myIdentity || obj.theirIdentity) {
              patchDraft({
                myIdentity: String(obj.myIdentity || draft.myIdentity || "").trim(),
                theirIdentity: String(obj.theirIdentity || draft.theirIdentity || "").trim()
              });
            }
          })
          .catch(function (err) {
            showNotice(err.message || "双人身份生成失败");
          })
          .finally(function () {
            setGenTarget(null);
          });
        return;
      }

      var singlePrompt = mode === "me"
        ? [
            bgHint,
            trendHint,
            draft.theirIdentity ? ("对方在当前宇宙的身份是：" + draft.theirIdentity + "，请为我设计一个与之有强羁绊、反差或博弈关系的身份。") : "",
            "我的性格底色：" + ((myPersona && myPersona.personality) || "机敏独立"),
            "要求：彻底脱离现实世界身份，可以是职业、奇幻角色或动物等任意形态，不超过 10 个字，直接输出身份名称。"
          ].filter(Boolean).join("\n")
        : [
            bgHint,
            trendHint,
            draft.myIdentity ? ("我在当前宇宙的身份是：" + draft.myIdentity + "，请为对方设计一个与之有强羁绊、捕食/搭档/宿敌等张力关系的身份。") : "",
            "对方灵魂底色（保留性格神韵，但不要用现实世界官职或头衔）：" + (profile.personality || "个性鲜明") + "；说话风格：" + (profile.style || "独特"),
            "要求：彻底脱离现实世界身份，不超过 10 个字，直接输出身份名称。"
          ].filter(Boolean).join("\n");

      callLLMAsync("你是平行宇宙身份构思师，直接输出简短身份名称。", singlePrompt)
        .then(function (res) {
          var clean = res.replace(/^["“]|["”]$/g, "").split("\n")[0].trim();
          if (mode === "me") patchDraft({ myIdentity: clean });
          else patchDraft({ theirIdentity: clean });
        })
        .catch(function (err) {
          showNotice(err.message || "宇宙信号不佳，请重试");
        })
        .finally(function () {
          setGenTarget(null);
        });
    };

    // --- Bell 3: AI 扩写平行宇宙背景 ---
    var handleExpandBackground = function () {
      if (genTarget) return;
      setGenTarget("bg");
      var seed = (draft.storyBackground || "").trim();
      var uPrompt = seed
        ? ("请将以下平行宇宙故事背景种子扩写成 50~90 字、有画面感和规则细节的设定（不要带入任何固定历史朝代，除非种子本身提到）：\n" + seed)
        : "请随机脑洞一个 50~80 字、极具沉浸感与故事性的平行宇宙世界背景（例如雨林生态、赛博霓虹、深海孤岛、奇幻列车等），直接输出背景描述。";
      callLLMAsync("你是擅长构建架空世界观的编剧。", uPrompt)
        .then(function (res) {
          patchDraft({ storyBackground: res.trim() });
        })
        .catch(function (err) {
          showNotice(err.message || "背景生成失败");
        })
        .finally(function () {
          setGenTarget(null);
        });
    };

    // --- Bell 4: SillyTavern 文件导入 ---
    var handleImportFile = function (e) {
      var file = e && e.target && e.target.files && e.target.files[0];
      if (!file) return;
      var reader = new FileReader();
      reader.onload = function () {
        try {
          var preset = parseSillyTavernPreset(reader.result, file.name);
          saveStylePreset(preset).then(function (nextList) {
            if (onPresetsChange) onPresetsChange(nextList);
            patchDraft({ activePresetId: preset.id, activePresetName: preset.name });
            setExpandedPresetId(preset.id);
            showNotice("已导入并启用：" + preset.name + "（" + preset.entries.length + " 个模块）");
          });
        } catch (err) {
          showNotice("导入失败：" + (err.message || "文件格式不支持"));
        }
      };
      reader.onerror = function () {
        showNotice("读取文件失败");
      };
      reader.readAsText(file, "utf-8");
      e.target.value = "";
    };

    var handleTogglePresetEntry = function (preset, entryId) {
      var updated = Object.assign({}, preset, {
        entries: preset.entries.map(function (en) {
          if (en.id !== entryId) return en;
          return Object.assign({}, en, { enabled: en.enabled === false });
        })
      });
      if (preset.builtin) {
        // 内置预设若调整，另存为自定义副本以免污染内置
        var copy = Object.assign({}, updated, {
          id: "custom_" + Date.now(),
          name: preset.name + "（自定）",
          builtin: false,
          sourceType: "custom"
        });
        saveStylePreset(copy).then(function (nextList) {
          if (onPresetsChange) onPresetsChange(nextList);
          patchDraft({ activePresetId: copy.id, activePresetName: copy.name });
        });
      } else {
        saveStylePreset(updated).then(function (nextList) {
          if (onPresetsChange) onPresetsChange(nextList);
        });
      }
    };

    var handleRefinePresetWithAI = function (preset) {
      if (genTarget) return;
      var compiled = compilePresetText(preset, { charName: chatData.name || "角色", userName: "我" });
      if (!compiled) {
        showNotice("当前预设没有启用的模块");
        return;
      }
      setGenTarget("refine");
      var uPrompt = [
        "以下是一份外部导入的写作/文风预设，可能篇幅较长或夹杂非剧本格式指令。",
        "请你提炼出其中真正关于【文笔质感、叙事节奏、感官描写、情绪留白与人物张力】的精华要求，剔除所有 HTML/状态栏/思维链/字数硬指标，浓缩为 250~450 字的清晰文风指导（纯文本，不要 Markdown）。",
        "",
        compiled.slice(0, 6500)
      ].join("\n");

      callLLMAsync("你是专业文学编辑，擅长将复杂写作预设提炼为精炼的视觉小说文风指南。", uPrompt)
        .then(function (res) {
          var refined = {
            id: "refined_" + Date.now(),
            name: preset.name + " · 精简版",
            sourceType: "custom",
            builtin: false,
            description: "AI 提炼精简文风 · 安全无格式冲突",
            createdAt: Date.now(),
            entries: [
              {
                id: "refined_main",
                name: "精简文风指导",
                role: "system",
                enabled: true,
                hasFormatRisk: false,
                content: res.trim()
              }
            ]
          };
          return saveStylePreset(refined).then(function (nextList) {
            if (onPresetsChange) onPresetsChange(nextList);
            patchDraft({ activePresetId: refined.id, activePresetName: refined.name });
            setExpandedPresetId(refined.id);
            showNotice("已生成并启用精简版预设");
          });
        })
        .catch(function (err) {
          showNotice(err.message || "提炼失败");
        })
        .finally(function () {
          setGenTarget(null);
        });
    };

    // --- Bell 4 Tab 2: 仿写与直接提炼 ---
    var handleMimic = function () {
      if (!(draft.styleText || "").trim()) {
        showNotice("请先输入 3~5 句示范文字");
        return;
      }
      setGenTarget("mimic");
      callLLMAsync(
        "你是文学素养极高的文风模仿大师。",
        "请模仿以下段落的【文风】（仅模仿语气、用词习惯、句式长短，不要照抄内容，写一段 100 字左右的全新风景或日常描写）：\n\n" + draft.styleText
      )
        .then(function (res) {
          setMimicResult(res);
        })
        .catch(function (err) {
          showNotice(err.message || "模仿失败");
        })
        .finally(function () {
          setGenTarget(null);
        });
    };

    var handleExtractStyle = function () {
      var refText = [draft.styleText || "", mimicResult || ""].join("\n").trim();
      if (!refText) {
        showNotice("请先输入示范文字");
        return;
      }
      setGenTarget("adopt");
      callLLMAsync(
        "你是专业文学评论家，擅长精准总结文学风格。",
        "请阅读以下参考文本，用精炼、条理清晰的方式总结这段文字的【文风特点】（180 字以内，纯文本，不要 Markdown）：\n\n" + refText
      )
        .then(function (res) {
          patchDraft({ styleDescription: res.trim() });
          showNotice("已提炼文风描述");
        })
        .catch(function (err) {
          showNotice(err.message || "提炼失败");
        })
        .finally(function () {
          setGenTarget(null);
        });
    };

    var handleSaveManualAsPreset = function () {
      var text = (draft.styleDescription || "").trim();
      if (!text) {
        showNotice("请先填写或提炼文风描述");
        return;
      }
      var title = (typeof global.prompt === "function")
        ? global.prompt("请输入文风预设名称：", "我的文风预设")
        : "我的文风预设";
      if (title === null) return;
      var newPreset = {
        id: "custom_" + Date.now(),
        name: (title && title.trim()) || "我的文风预设",
        sourceType: "custom",
        builtin: false,
        description: "手动收藏文风 · " + text.length + " 字",
        createdAt: Date.now(),
        entries: [
          {
            id: "manual_main",
            name: "核心文风指导",
            role: "system",
            enabled: true,
            hasFormatRisk: false,
            content: text
          }
        ]
      };
      saveStylePreset(newPreset).then(function (nextList) {
        if (onPresetsChange) onPresetsChange(nextList);
        patchDraft({ activePresetId: newPreset.id, activePresetName: newPreset.name });
        setStyleTab("presets");
        showNotice("已存入预设库并启用");
      });
    };

    var noticeBanner = notice
      ? React.createElement(
          "div",
          {
            style: {
              padding: "7px 11px",
              borderRadius: "10px",
              background: "rgba(90, 125, 108, 0.12)",
              border: "1px solid rgba(90, 125, 108, 0.28)",
              color: "#3F5E4E",
              fontSize: "11px",
              fontWeight: "bold"
            }
          },
          notice
        )
      : null;

    // ==================== BELL 1: 故事走向 ====================
    if (activeBell === 1) {
      var trendTags = ["搞笑日常", "悬疑探案", "权谋博弈", "宿命破镜", "奇幻怪谈"];
      return React.createElement(
        "div",
        { style: { display: "flex", flexDirection: "column", gap: "10px" } },
        noticeBanner,
        React.createElement("textarea", {
          value: draft.storyTrend || "",
          onChange: function (e) { patchDraft({ storyTrend: e.target.value }); },
          placeholder: "请输入您期望的故事走向（例如：猫鼠斗智、雨夜追凶、假戏真做）...",
          className: "w-full h-28 p-3.5 rounded-xl border border-[#D6724B] bg-white text-[#5A5F4D] text-sm outline-none resize-none"
        }),
        React.createElement(
          "div",
          { style: { display: "flex", flexWrap: "wrap", gap: "7px" } },
          trendTags.map(function (tag) {
            var active = draft.storyTrend === tag;
            return React.createElement(
              "button",
              {
                key: tag,
                type: "button",
                onClick: function () { patchDraft({ storyTrend: tag }); },
                style: {
                  padding: "6px 11px",
                  borderRadius: "999px",
                  fontSize: "12px",
                  fontWeight: "bold",
                  background: active ? "#D6724B" : "#F4ECE2",
                  color: active ? "#FFFDF8" : "#7A6552",
                  border: active ? "1px solid #D6724B" : "1px solid #E5D6C5",
                  cursor: "pointer"
                }
              },
              tag
            );
          })
        ),
        React.createElement(
          "button",
          {
            type: "button",
            disabled: Boolean(genTarget),
            onClick: handleGenerateTrend,
            style: {
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: "6px",
              padding: "9px 12px",
              borderRadius: "10px",
              border: "1px solid #D8CBB8",
              background: "#F9F6F0",
              color: "#5A5F4D",
              fontSize: "12px",
              fontWeight: "bold",
              cursor: genTarget ? "wait" : "pointer",
              opacity: genTarget ? 0.6 : 1
            }
          },
          renderDiceSvg(React, 14),
          React.createElement("span", null, genTarget === "trend" ? "正在构思冲突走向..." : "AI 灵感骰子（随机生成冲突走向）")
        )
      );
    }

    // ==================== BELL 2: 双方身份（灵魂守恒 · 身份剥离） ====================
    if (activeBell === 2) {
      return React.createElement(
        "div",
        { style: { display: "flex", flexDirection: "column", gap: "10px" } },
        noticeBanner,
        React.createElement(
          "div",
          {
            style: {
              padding: "9px 11px",
              borderRadius: "10px",
              background: "#F6F3EC",
              border: "1px solid #E6DFD0",
              fontSize: "11px",
              color: "#6F685C",
              lineHeight: "1.55"
            }
          },
          "平行宇宙仅替换身份与形态（可以是任意职业、异族甚至猫与老鼠），双方原本的性格底色、思维习惯与说话口吻会自动保留并转译。"
        ),
        React.createElement(
          "div",
          { className: "bg-[#F9F7F5] p-3.5 rounded-xl border border-[#EAE6D6]" },
          React.createElement("div", { className: "text-xs font-bold text-[#8C917B] mb-2" }, "我在本宇宙的身份 / 形态（" + ((myPersona && myPersona.name) || "我") + "）"),
          React.createElement("input", {
            type: "text",
            value: draft.myIdentity || "",
            onChange: function (e) { patchDraft({ myIdentity: e.target.value }); },
            placeholder: "如：丛林里的机灵老鼠 / 落魄画师 / 太空拾荒者...",
            className: "w-full p-2.5 rounded-lg border border-[#D8D3C8] outline-none text-sm text-[#5A5F4D] bg-white mb-2.5"
          }),
          React.createElement(
            "button",
            {
              type: "button",
              disabled: Boolean(genTarget),
              onClick: function () { handleGenerateIdentity("me"); },
              className: "w-full py-2 rounded-lg bg-gradient-to-r from-[#9EB0CE] to-[#7F98BA] text-white font-bold text-xs shadow-sm disabled:opacity-50"
            },
            genTarget === "me" ? "宇宙降临中..." : "宇宙决定（我的身份）"
          )
        ),
        React.createElement(
          "div",
          { className: "bg-[#F9F7F5] p-3.5 rounded-xl border border-[#EAE6D6]" },
          React.createElement("div", { className: "text-xs font-bold text-[#8C917B] mb-2" }, "TA 在本宇宙的身份 / 形态（" + (chatData.name || "对方") + "）"),
          React.createElement("input", {
            type: "text",
            value: draft.theirIdentity || "",
            onChange: function (e) { patchDraft({ theirIdentity: e.target.value }); },
            placeholder: "如：嘴欠的丛林野猫 / 腹黑典当行老板...",
            className: "w-full p-2.5 rounded-lg border border-[#D8D3C8] outline-none text-sm text-[#5A5F4D] bg-white mb-2.5"
          }),
          React.createElement(
            "button",
            {
              type: "button",
              disabled: Boolean(genTarget),
              onClick: function () { handleGenerateIdentity("them"); },
              className: "w-full py-2 rounded-lg bg-gradient-to-r from-[#DFA9A9] to-[#D6724B] text-white font-bold text-xs shadow-sm disabled:opacity-50"
            },
            genTarget === "them" ? "宇宙降临中..." : "宇宙决定（结合我的身份生成羁绊）"
          )
        ),
        React.createElement(
          "button",
          {
            type: "button",
            disabled: Boolean(genTarget),
            onClick: function () { handleGenerateIdentity("pair"); },
            style: {
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: "6px",
              padding: "9px 12px",
              borderRadius: "10px",
              border: "1px solid #C9B99B",
              background: "#FBF7EE",
              color: "#6B5A3E",
              fontSize: "12px",
              fontWeight: "bold",
              cursor: genTarget ? "wait" : "pointer",
              opacity: genTarget ? 0.6 : 1
            }
          },
          renderDiceSvg(React, 14),
          React.createElement("span", null, genTarget === "pair" ? "正在配对双人羁绊身份..." : "一键生成双人羁绊身份（按故事背景成对脑洞）")
        )
      );
    }

    // ==================== BELL 3: 故事背景 ====================
    if (activeBell === 3) {
      var bgTags = [
        { label: "原始丛林", text: "枝叶遮天蔽日的原始丛林，溪流与古树交错，弱肉强食却又暗藏奇妙生机。" },
        { label: "赛博霓虹城", text: "终年落酸雨的霓虹赛博都市，地下黑市与高空财团塔楼仅隔一道霓虹幕墙。" },
        { label: "民国旧公馆", text: "十里洋场深处的老洋房公馆，留声机与暗流交织，每扇门后都有未说破的秘密。" },
        { label: "深海孤岛灯塔", text: "雾气终年不散的孤岛灯塔，海潮日夜拍岸，外界船只一月才靠岸一次。" },
        { label: "江湖夜雨客栈", text: "荒岭孤道旁的一间破旧客栈，夜雨倾盆，各路身份不明的来客被困同一屋檐下。" }
      ];
      return React.createElement(
        "div",
        { style: { display: "flex", flexDirection: "column", gap: "10px" } },
        noticeBanner,
        React.createElement("textarea", {
          value: draft.storyBackground || "",
          onChange: function (e) { patchDraft({ storyBackground: e.target.value }); },
          placeholder: "请输入本平行宇宙的故事背景（完全脱离主线世界观，例如：热带丛林、魔法学院、深夜便利店）...",
          className: "w-full h-28 p-3.5 rounded-xl border border-[#A8C8BA] bg-white text-[#5A5F4D] text-sm outline-none resize-none"
        }),
        React.createElement(
          "div",
          { style: { display: "flex", flexWrap: "wrap", gap: "6px" } },
          bgTags.map(function (item) {
            return React.createElement(
              "button",
              {
                key: item.label,
                type: "button",
                onClick: function () { patchDraft({ storyBackground: item.text }); },
                style: {
                  padding: "5px 10px",
                  borderRadius: "999px",
                  fontSize: "11px",
                  fontWeight: "bold",
                  background: "#EFF5F1",
                  color: "#4B6B5B",
                  border: "1px solid #C9DDD2",
                  cursor: "pointer"
                }
              },
              item.label
            );
          })
        ),
        React.createElement(
          "button",
          {
            type: "button",
            disabled: Boolean(genTarget),
            onClick: handleExpandBackground,
            style: {
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: "6px",
              padding: "9px 12px",
              borderRadius: "10px",
              border: "1px solid #C4D6CC",
              background: "#F5FAF7",
              color: "#446253",
              fontSize: "12px",
              fontWeight: "bold",
              cursor: genTarget ? "wait" : "pointer",
              opacity: genTarget ? 0.6 : 1
            }
          },
          renderSparkSvg(React, 14),
          React.createElement("span", null, genTarget === "bg" ? "正在扩写平行宇宙..." : (draft.storyBackground && draft.storyBackground.trim() ? "AI 扩写丰富当前背景" : "AI 随机生成架空背景"))
        )
      );
    }

    // ==================== BELL 4: 文风预设（含 SillyTavern 导入 + 仿写提炼） ====================
    if (activeBell === 4) {
      return React.createElement(
        "div",
        { style: { display: "flex", flexDirection: "column", gap: "10px" } },
        noticeBanner,
        React.createElement("input", {
          ref: fileInputRef,
          type: "file",
          accept: ".json,.txt,.md",
          style: { display: "none" },
          onChange: handleImportFile
        }),
        React.createElement(
          "div",
          {
            style: {
              display: "flex",
              gap: "6px",
              padding: "4px",
              borderRadius: "12px",
              background: "#F1ECE2"
            }
          },
          [
            { key: "presets", label: "预设库 / 酒馆导入" },
            { key: "mimic", label: "仿写与自定义提炼" }
          ].map(function (tb) {
            var active = styleTab === tb.key;
            return React.createElement(
              "button",
              {
                key: tb.key,
                type: "button",
                onClick: function () { setStyleTab(tb.key); },
                style: {
                  flex: 1,
                  padding: "7px 8px",
                  borderRadius: "9px",
                  border: "none",
                  background: active ? "#FFFFFF" : "transparent",
                  color: active ? "#4A513E" : "#837B6D",
                  fontSize: "12px",
                  fontWeight: "bold",
                  boxShadow: active ? "0 1px 4px rgba(0,0,0,0.08)" : "none",
                  cursor: "pointer"
                }
              },
              tb.label
            );
          })
        ),
        styleTab === "presets"
          ? React.createElement(
              "div",
              { style: { display: "flex", flexDirection: "column", gap: "9px" } },
              React.createElement(
                "div",
                { style: { display: "flex", gap: "8px" } },
                React.createElement(
                  "button",
                  {
                    type: "button",
                    onClick: function () { fileInputRef.current && fileInputRef.current.click(); },
                    style: {
                      flex: 1,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      gap: "6px",
                      padding: "9px 10px",
                      borderRadius: "10px",
                      border: "1px dashed #B9976B",
                      background: "#FBF7EF",
                      color: "#6C5435",
                      fontSize: "12px",
                      fontWeight: "bold",
                      cursor: "pointer"
                    }
                  },
                  renderUploadSvg(React, 14),
                  React.createElement("span", null, "导入 SillyTavern (.json) / .txt / .md")
                ),
                draft.activePresetId &&
                  React.createElement(
                    "button",
                    {
                      type: "button",
                      onClick: function () { patchDraft({ activePresetId: "", activePresetName: "" }); },
                      style: {
                        padding: "9px 11px",
                        borderRadius: "10px",
                        border: "1px solid #DFD8CA",
                        background: "#F8F6F1",
                        color: "#7B7468",
                        fontSize: "11px",
                        fontWeight: "bold",
                        cursor: "pointer",
                        flexShrink: 0
                      }
                    },
                    "停用预设"
                  )
              ),
              React.createElement(
                "div",
                {
                  className: "no-scrollbar",
                  style: {
                    maxHeight: "42vh",
                    overflowY: "auto",
                    display: "flex",
                    flexDirection: "column",
                    gap: "8px"
                  }
                },
                presets.map(function (preset) {
                  var isSelected = draft.activePresetId === preset.id;
                  var isExpanded = expandedPresetId === preset.id;
                  var stats = getPresetStats(preset);
                  var badgeText = preset.sourceType === "sillytavern" ? "酒馆JSON" : preset.builtin ? "内置" : "自定";
                  var isConfirmDel = confirmDelId === preset.id;

                  return React.createElement(
                    "div",
                    {
                      key: preset.id,
                      style: {
                        borderRadius: "12px",
                        border: isSelected ? "1.5px solid #5A7D6C" : "1px solid #E6E0D3",
                        background: isSelected ? "#F3F8F5" : "#FAF8F4",
                        overflow: "hidden"
                      }
                    },
                    React.createElement(
                      "div",
                      {
                        style: {
                          padding: "10px 12px",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: "8px"
                        }
                      },
                      React.createElement(
                        "div",
                        {
                          style: { minWidth: 0, flex: 1, cursor: "pointer" },
                          onClick: function () {
                            patchDraft({
                              activePresetId: isSelected ? "" : preset.id,
                              activePresetName: isSelected ? "" : preset.name
                            });
                          }
                        },
                        React.createElement(
                          "div",
                          { style: { display: "flex", alignItems: "center", gap: "6px" } },
                          React.createElement(
                            "span",
                            {
                              style: {
                                fontSize: "10px",
                                padding: "1px 6px",
                                borderRadius: "999px",
                                fontWeight: "bold",
                                background: preset.sourceType === "sillytavern" ? "#D6724B" : preset.builtin ? "#6C7D6E" : "#8B785D",
                                color: "#FFFDF8",
                                flexShrink: 0
                              }
                            },
                            badgeText
                          ),
                          React.createElement(
                            "span",
                            {
                              style: {
                                fontSize: "13px",
                                fontWeight: "bold",
                                color: "#3E4335",
                                overflow: "hidden",
                                textOverflow: "ellipsis",
                                whiteSpace: "nowrap"
                              }
                            },
                            preset.name
                          )
                        ),
                        React.createElement(
                          "div",
                          { style: { fontSize: "11px", color: "#847C6F", marginTop: "3px" } },
                          "已启 " + stats.enabledCount + "/" + stats.totalCount + " 模块 · 约 " + stats.charCount + " 字" +
                            (stats.riskCount > 0 ? " · 含 " + stats.riskCount + " 处格式提示" : "")
                        )
                      ),
                      React.createElement(
                        "div",
                        { style: { display: "flex", alignItems: "center", gap: "6px", flexShrink: 0 } },
                        React.createElement(
                          "button",
                          {
                            type: "button",
                            onClick: function () {
                              setExpandedPresetId(isExpanded ? "" : preset.id);
                            },
                            style: {
                              display: "inline-flex",
                              alignItems: "center",
                              gap: "3px",
                              padding: "4px 8px",
                              borderRadius: "8px",
                              border: "1px solid #DDD6C8",
                              background: "#FFFFFF",
                              color: "#6C6559",
                              fontSize: "11px",
                              cursor: "pointer"
                            }
                          },
                          React.createElement("span", null, "模块"),
                          renderChevronSvg(React, isExpanded)
                        ),
                        React.createElement(
                          "button",
                          {
                            type: "button",
                            onClick: function () {
                              patchDraft({
                                activePresetId: isSelected ? "" : preset.id,
                                activePresetName: isSelected ? "" : preset.name
                              });
                            },
                            style: {
                              display: "inline-flex",
                              alignItems: "center",
                              gap: "3px",
                              padding: "5px 10px",
                              borderRadius: "8px",
                              border: "none",
                              background: isSelected ? "#5A7D6C" : "#5A5F4D",
                              color: "#FFFDF8",
                              fontSize: "11px",
                              fontWeight: "bold",
                              cursor: "pointer"
                            }
                          },
                          isSelected && renderCheckSvg(React, 12),
                          React.createElement("span", null, isSelected ? "已启用" : "启用")
                        )
                      )
                    ),
                    isExpanded &&
                      React.createElement(
                        "div",
                        {
                          style: {
                            borderTop: "1px solid #E8E2D6",
                            padding: "10px 12px",
                            background: "#FFFFFF",
                            display: "flex",
                            flexDirection: "column",
                            gap: "7px"
                          }
                        },
                        (preset.entries || []).map(function (entry) {
                          var checked = entry.enabled !== false;
                          return React.createElement(
                            "label",
                            {
                              key: entry.id,
                              style: {
                                display: "flex",
                                alignItems: "flex-start",
                                gap: "8px",
                                padding: "6px 8px",
                                borderRadius: "8px",
                                background: checked ? "#F9F7F2" : "#F4F3F0",
                                opacity: checked ? 1 : 0.6,
                                cursor: "pointer"
                              }
                            },
                            React.createElement("input", {
                              type: "checkbox",
                              checked: checked,
                              onChange: function () { handleTogglePresetEntry(preset, entry.id); },
                              style: { marginTop: "2px", accentColor: "#5A7D6C" }
                            }),
                            React.createElement(
                              "div",
                              { style: { minWidth: 0, flex: 1 } },
                              React.createElement(
                                "div",
                                { style: { display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" } },
                                React.createElement("span", { style: { fontSize: "12px", fontWeight: "bold", color: "#43483B" } }, entry.name),
                                React.createElement("span", { style: { fontSize: "10px", color: "#938B7D" } }, String(entry.content || "").length + "字"),
                                entry.hasFormatRisk &&
                                  React.createElement(
                                    "span",
                                    {
                                      style: {
                                        fontSize: "10px",
                                        padding: "1px 6px",
                                        borderRadius: "999px",
                                        background: "#FDF0D8",
                                        color: "#A5641A",
                                        border: "1px solid #EBD0A0"
                                      }
                                    },
                                    "含格式指令，建议关闭或提炼"
                                  )
                              ),
                              React.createElement(
                                "div",
                                {
                                  style: {
                                    fontSize: "11px",
                                    color: "#756E62",
                                    marginTop: "2px",
                                    lineHeight: "1.45",
                                    display: "-webkit-box",
                                    WebkitLineClamp: 2,
                                    WebkitBoxOrient: "vertical",
                                    overflow: "hidden"
                                  }
                                },
                                entry.content
                              )
                            )
                          );
                        }),
                        React.createElement(
                          "div",
                          { style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px", marginTop: "4px" } },
                          React.createElement(
                            "button",
                            {
                              type: "button",
                              disabled: Boolean(genTarget),
                              onClick: function () { handleRefinePresetWithAI(preset); },
                              style: {
                                display: "inline-flex",
                                alignItems: "center",
                                gap: "4px",
                                padding: "5px 10px",
                                borderRadius: "8px",
                                border: "1px solid #C8D9CE",
                                background: "#F2F8F4",
                                color: "#3E6251",
                                fontSize: "11px",
                                fontWeight: "bold",
                                cursor: genTarget ? "wait" : "pointer",
                                opacity: genTarget ? 0.6 : 1
                              }
                            },
                            renderSparkSvg(React, 12),
                            React.createElement("span", null, genTarget === "refine" ? "提炼中..." : "AI 提炼为精简安全版")
                          ),
                          !preset.builtin &&
                            React.createElement(
                              "button",
                              {
                                type: "button",
                                onClick: function () {
                                  if (!isConfirmDel) {
                                    setConfirmDelId(preset.id);
                                    return;
                                  }
                                  deleteStylePreset(preset.id).then(function (nextList) {
                                    if (onPresetsChange) onPresetsChange(nextList);
                                    if (draft.activePresetId === preset.id) {
                                      patchDraft({ activePresetId: "", activePresetName: "" });
                                    }
                                    setConfirmDelId("");
                                    showNotice("已删除预设");
                                  });
                                },
                                style: {
                                  padding: "5px 10px",
                                  borderRadius: "8px",
                                  border: isConfirmDel ? "1px solid #C85A4B" : "1px solid #E2DAD0",
                                  background: isConfirmDel ? "#C85A4B" : "transparent",
                                  color: isConfirmDel ? "#FFFFFF" : "#8D8578",
                                  fontSize: "11px",
                                  cursor: "pointer"
                                }
                              },
                              isConfirmDel ? "确认删除" : "删除预设"
                            )
                        )
                      )
                  );
                })
              )
            )
          : React.createElement(
              "div",
              { style: { display: "flex", flexDirection: "column", gap: "8px" } },
              React.createElement(
                "div",
                { style: { display: "flex", gap: "6px" } },
                [
                  { label: "华丽", text: "只见他衣袂飘飘，宛若惊鸿。剑尖挑起一地落花，犹如漫天繁星倾泻而下，端的是风华绝代。" },
                  { label: "朴实", text: "他大步走来，手里提着半斤猪肉，额头上满是汗珠。把肉往案板上一摔，喘了口粗气。" },
                  { label: "冷峻", text: "烛火晃了一下，他没有抬头，只把茶盏往桌沿推了半寸。屋里安静得能听见雨滴砸在瓦上的脆响。" }
                ].map(function (sample) {
                  return React.createElement(
                    "button",
                    {
                      key: sample.label,
                      type: "button",
                      onClick: function () { patchDraft({ styleText: sample.text }); },
                      className: "flex-1 py-1.5 rounded-lg bg-[#F9F7F5] border border-[#EAE6D6] text-[#5A5F4D] text-xs font-bold"
                    },
                    sample.label
                  );
                })
              ),
              React.createElement("textarea", {
                value: draft.styleText || "",
                onChange: function (e) { patchDraft({ styleText: e.target.value }); },
                placeholder: "可贴入 3~5 句喜欢的示范文字，直接提炼文风或让 AI 先试写一段...",
                className: "w-full h-20 p-3 rounded-xl border border-[#D6724B] bg-white text-[#5A5F4D] text-xs outline-none resize-none"
              }),
              React.createElement(
                "div",
                { style: { display: "flex", gap: "8px" } },
                React.createElement(
                  "button",
                  {
                    type: "button",
                    disabled: Boolean(genTarget),
                    onClick: handleMimic,
                    className: "flex-1 py-2 rounded-lg bg-gradient-to-r from-[#DFA9A9] to-[#D6724B] text-white font-bold text-xs disabled:opacity-50"
                  },
                  genTarget === "mimic" ? "模仿试写中..." : "AI 模仿试写"
                ),
                React.createElement(
                  "button",
                  {
                    type: "button",
                    disabled: Boolean(genTarget),
                    onClick: handleExtractStyle,
                    className: "flex-1 py-2 rounded-lg bg-[#5A7D6C] text-white font-bold text-xs disabled:opacity-50"
                  },
                  genTarget === "adopt" ? "提炼文风中..." : "直接提炼文风"
                )
              ),
              mimicResult &&
                React.createElement(
                  "div",
                  {
                    style: {
                      padding: "8px 10px",
                      borderRadius: "10px",
                      background: "#F9F7F2",
                      border: "1px solid #EAE4D7",
                      fontSize: "11px",
                      color: "#605A50",
                      lineHeight: "1.5",
                      maxHeight: "82px",
                      overflowY: "auto"
                    }
                  },
                  mimicResult
                ),
              React.createElement(
                "div",
                { style: { display: "flex", flexDirection: "column", gap: "4px" } },
                React.createElement(
                  "div",
                  { style: { display: "flex", justifyContent: "space-between", alignItems: "center" } },
                  React.createElement("span", { style: { fontSize: "11px", fontWeight: "bold", color: "#7D7669" } }, "补充文风描述（可直接手写）"),
                  React.createElement(
                    "button",
                    {
                      type: "button",
                      onClick: handleSaveManualAsPreset,
                      style: {
                        fontSize: "11px",
                        color: "#5A7D6C",
                        background: "transparent",
                        border: "none",
                        fontWeight: "bold",
                        cursor: "pointer"
                      }
                    },
                    "+ 存为永久预设"
                  )
                ),
                React.createElement("textarea", {
                  value: draft.styleDescription || "",
                  onChange: function (e) { patchDraft({ styleDescription: e.target.value }); },
                  placeholder: "可直接填写文风要求（将与已启用的预设叠加生效）...",
                  className: "w-full h-20 p-3 rounded-xl border border-[#DDD6C7] bg-white text-[#5A5F4D] text-xs outline-none resize-none"
                })
              )
            )
      );
    }

    return null;
  }

  global.SanqianCosmosConfigEngine = {
    BUILTIN_PRESETS: BUILTIN_PRESETS,
    createEmptyDraft: createEmptyDraft,
    loadUniverseDraft: loadUniverseDraft,
    saveUniverseDraft: saveUniverseDraft,
    clearUniverseDraft: clearUniverseDraft,
    parseSillyTavernPreset: parseSillyTavernPreset,
    compilePresetText: compilePresetText,
    getPresetStats: getPresetStats,
    loadStylePresets: loadStylePresets,
    saveStylePreset: saveStylePreset,
    deleteStylePreset: deleteStylePreset,
    findStylePresetById: findStylePresetById,
    formatPreviousStory: formatPreviousStory,
    buildUniverseScriptPrompts: buildUniverseScriptPrompts,
    BellConfigCard: BellConfigCard
  };
})(typeof window !== "undefined" ? window : globalThis);

