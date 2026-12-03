/**
 * Milvus/han_workshop_perfume_bridge.js (v1.0)
 * 「东汉工坊 · 东汉调香台（嫁接 lokilily/tiaoxiang MIT）」独立宿主桥接引擎（零 Emoji）
 * 严格遵循 .agents/skills/han-workshop-grafting/SKILL.md：
 *  1. 通过 window.HanWorkshopApp.registerWorkshop("perfume", ...) 热插拔入驻，极简埋点
 *  2. 独立 IndexedDB（milvus_han_workshop_perfume_idb）全权接管存档，零 localStorage 存档占用
 *  3. 接管 writer 走 window.sendToLLM，可选陪调名士（6 维人设 + 记忆胶囊 CompanionMemoryEngine）
 *  4. 监听 sealed 事件：支持一键存入行囊（backpackStore.addItems）与转发传讯画框图（chatHistoryStore.saveMessage）
 *  5. 监听 sprayed / stage 事件：同步真实留香阶段到传讯「身上余香」低优先级氛围提示
 * 导出：window.HanWorkshopPerfumeBridge
 */
(function (global) {
  "use strict";

  if (global.__MILVUS_HAN_WORKSHOP_PERFUME_BRIDGE_LOADED__) return;
  global.__MILVUS_HAN_WORKSHOP_PERFUME_BRIDGE_LOADED__ = true;

  var DB_NAME = "milvus_han_workshop_perfume_idb";
  var DB_VERSION = 1;
  var STORE_SAVE = "save_store";
  var SAVE_KEY = "tiaoxiang_save_v1";
  var ACTIVE_SCENT_KEY = "milvus_active_scent_v1";

  // ==========================================
  // 1. 独立 IndexedDB 存档层（带防坏档覆盖锁）
  // ==========================================
  var _dbPromise = null;
  var _saveLocked = false;

  function openDb() {
    if (_dbPromise) return _dbPromise;
    _dbPromise = new Promise(function (resolve, reject) {
      if (typeof indexedDB === "undefined") {
        reject(new Error("当前浏览器不支持 IndexedDB"));
        return;
      }
      var req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = function (e) {
        var db = e.target.result;
        if (!db.objectStoreNames.contains(STORE_SAVE)) {
          db.createObjectStore(STORE_SAVE);
        }
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error || new Error("调香台数据库打开失败")); };
    });
    return _dbPromise;
  }

  async function idbLoadSave() {
    try {
      var db = await openDb();
      return await new Promise(function (resolve, reject) {
        var tx = db.transaction(STORE_SAVE, "readonly");
        var req = tx.objectStore(STORE_SAVE).get(SAVE_KEY);
        req.onsuccess = function () { resolve(req.result || null); };
        req.onerror = function () { reject(req.error); };
      });
    } catch (err) {
      _saveLocked = true;
      throw err;
    }
  }

  async function idbWriteSave(text) {
    if (_saveLocked) return;
    var db = await openDb();
    await new Promise(function (resolve, reject) {
      var tx = db.transaction(STORE_SAVE, "readwrite");
      tx.objectStore(STORE_SAVE).put(String(text || ""), SAVE_KEY);
      tx.oncomplete = function () { resolve(); };
      tx.onerror = function () { reject(tx.error); };
    });
  }

  // ==========================================
  // 2. 传讯名士列表 & 记忆胶囊采集（严格使用新版记忆胶囊）
  // ==========================================
  async function listCharacters() {
    var list = [];
    var seen = {};
    var pushOne = function (c) {
      if (!c || c.isGroup) return;
      var id = c.id !== undefined ? c.id : c.chatId;
      if (id === undefined || id === null) return;
      var k = String(id);
      if (seen[k]) return;
      seen[k] = true;
      list.push({
        id: id,
        name: c.name || (c.profile && c.profile.name) || "名士",
        avatar: c.avatar || (c.profile && c.profile.avatar) || "",
        profile: c.profile || c
      });
    };
    try {
      if (global.chatCharacterStore && typeof global.chatCharacterStore.getAll === "function") {
        var all = await global.chatCharacterStore.getAll();
        if (Array.isArray(all)) all.forEach(pushOne);
      }
    } catch (_) {}
    if (Array.isArray(global.__T8_LIVE_CHATS)) global.__T8_LIVE_CHATS.forEach(pushOne);
    try {
      var raw = global.localStorage && global.localStorage.getItem("t8_chat_list");
      if (raw) {
        var arr = JSON.parse(raw);
        if (Array.isArray(arr)) arr.forEach(pushOne);
      }
    } catch (_) {}
    return list;
  }

  async function buildCompanionPersonaSnippet(charObj) {
    if (!charObj) return "";
    var p = charObj.profile || {};
    var parts = [
      "陪调名士：" + charObj.name,
      p.personality ? "性格：" + String(p.personality).slice(0, 120) : "",
      p.speechStyle ? "语风：" + String(p.speechStyle).slice(0, 100) : "",
      p.background ? "背景：" + String(p.background).slice(0, 140) : ""
    ].filter(Boolean);

    // 严格读取新版记忆胶囊 CompanionMemoryEngine
    try {
      if (global.CompanionMemoryEngine && typeof global.CompanionMemoryEngine.getCapsules === "function") {
        var caps = await global.CompanionMemoryEngine.getCapsules(String(charObj.id));
        if (Array.isArray(caps) && caps.length > 0) {
          var pinned = caps.filter(function (x) { return x && x.pinned; });
          var normal = caps.filter(function (x) { return x && !x.pinned; }).slice(0, 4);
          var picked = pinned.concat(normal).slice(0, 6).map(function (x) {
            return String(x.content || x.summary || x.text || "").trim();
          }).filter(Boolean);
          if (picked.length) {
            parts.push("共同记忆胶囊：" + picked.join("；").slice(0, 420));
          }
        }
      }
    } catch (_) {}

    return parts.join("\n");
  }

  function extractCleanJsonString(rawText) {
    if (global.HanWorkshopPerfumeCharCraft && typeof global.HanWorkshopPerfumeCharCraft.parseJsonObjectSafe === "function") {
      var parsed = global.HanWorkshopPerfumeCharCraft.parseJsonObjectSafe(rawText);
      if (parsed) return JSON.stringify(parsed);
    }
    var s = String(rawText || "")
      .replace(/<think>[\s\S]*?<\/think>/gi, "")
      .replace(/```json\s*/gi, "")
      .replace(/```/g, "")
      .trim();
    var first = s.indexOf("{");
    var last = s.lastIndexOf("}");
    if (first >= 0 && last > first) {
      s = s.slice(first, last + 1);
    }
    JSON.parse(s); // 校验合法 JSON
    return s;
  }

  function createPhoneWriter(getCompanionFn) {
    return async function (req) {
      if (typeof global.sendToLLM !== "function") {
        throw new Error("主应用 LLM 接口未就绪，自动使用内置香评");
      }
      var comp = typeof getCompanionFn === "function" ? getCompanionFn() : null;
      var sys = String((req && req.system) || "");
      if (comp) {
        var snippet = await buildCompanionPersonaSnippet(comp);
        if (snippet) {
          sys += "\n\n【陪调名士语风要求】\n请你以以下名士的口吻与审美撰写这瓶香的前中尾调香评，但必须严格遵守上方要求的纯 JSON 字段结构（不可增删字段，不可输出 JSON 以外的说明文字）：\n" + snippet;
        }
      }
      var messages = [
        { role: "system", content: sys },
        { role: "user", content: String((req && req.user) || "") }
      ];
      return await new Promise(function (resolve, reject) {
        var done = false;
        var timer = setTimeout(function () {
          if (done) return;
          done = true;
          reject(new Error("香评生成超时"));
        }, 42000);
        try {
          global.sendToLLM(
            messages,
            { disableMCP: true, temperature: 0.78, top_p: 0.9 },
            function (replyText) {
              if (done) return;
              done = true;
              clearTimeout(timer);
              try {
                resolve(extractCleanJsonString(replyText));
              } catch (e) {
                reject(new Error("香评 JSON 解析失败"));
              }
            },
            function (err) {
              if (done) return;
              done = true;
              clearTimeout(timer);
              reject(err instanceof Error ? err : new Error(String(err || "模型调用失败")));
            }
          );
        } catch (err) {
          if (!done) {
            done = true;
            clearTimeout(timer);
            reject(err);
          }
        }
      });
    };
  }

  // ==========================================
  // 3. 封瓶纪念卡绘制 + 存入行囊 + 转发传讯
  // ==========================================
  function renderBottleCardDataUrl(bottle, companionName) {
    try {
      var c = global.document.createElement("canvas");
      c.width = 520;
      c.height = 680;
      var ctx = c.getContext("2d");

      // 宣纸暖底
      var bg = ctx.createLinearGradient(0, 0, 0, 680);
      bg.addColorStop(0, "#FCF8F1");
      bg.addColorStop(1, "#F1E7D8");
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, 520, 680);

      // 细金框线
      ctx.strokeStyle = "rgba(140, 90, 60, 0.35)";
      ctx.lineWidth = 2;
      ctx.strokeRect(20, 20, 480, 640);

      // 标题
      ctx.fillStyle = "#8C5A3C";
      ctx.font = "600 16px 'Noto Serif SC', serif";
      ctx.textAlign = "center";
      ctx.fillText("东汉工坊 · 调香台封瓶纪念", 260, 64);

      // 简化复古玻璃香水瓶矢量绘制
      var topCol = (bottle && bottle.colors && bottle.colors[0]) || "#C98A5B";
      var botCol = (bottle && bottle.colors && bottle.colors[1]) || "#7A4B3A";
      // 瓶盖
      ctx.fillStyle = "#3E2F29";
      ctx.fillRect(232, 118, 56, 36);
      ctx.fillStyle = "#B89368";
      ctx.fillRect(240, 154, 40, 14);
      // 瓶身渐变液面
      var liq = ctx.createLinearGradient(0, 180, 0, 380);
      liq.addColorStop(0, topCol);
      liq.addColorStop(1, botCol);
      ctx.fillStyle = liq;
      ctx.beginPath();
      ctx.roundRect ? ctx.roundRect(176, 170, 168, 210, 26) : ctx.rect(176, 170, 168, 210);
      ctx.fill();
      ctx.strokeStyle = "rgba(62, 47, 41, 0.45)";
      ctx.lineWidth = 3;
      ctx.stroke();

      // 瓶贴
      ctx.fillStyle = "rgba(252, 248, 241, 0.92)";
      ctx.fillRect(202, 224, 116, 102);
      ctx.strokeStyle = "rgba(140, 90, 60, 0.4)";
      ctx.lineWidth = 1.2;
      ctx.strokeRect(206, 228, 108, 94);

      var bName = String((bottle && bottle.name) || "无名之香").slice(0, 14);
      ctx.fillStyle = "#2E2420";
      ctx.font = "700 18px 'Noto Serif SC', serif";
      ctx.fillText(bName, 260, 282);

      // 配方摘要
      ctx.fillStyle = "#3A2E28";
      ctx.font = "700 24px 'Noto Serif SC', serif";
      ctx.fillText("《" + bName + "》", 260, 434);

      var mats = [];
      var recObj = (bottle && (bottle.recipe || bottle.rec)) || null;
      if (recObj && typeof recObj === "object") {
        mats = Object.keys(recObj).slice(0, 6);
      }
      ctx.fillStyle = "#6F5A4E";
      ctx.font = "400 15px 'Noto Sans SC', sans-serif";
      ctx.fillText(mats.length ? ("香方：" + mats.join(" · ")) : "独一无二手工调香", 260, 472);

      var noteLine = "";
      var notesArr = extractBottleNotes(bottle);
      if (notesArr.some(Boolean)) {
        noteLine = notesArr.filter(Boolean).join(" / ");
      }
      if (noteLine) {
        ctx.fillStyle = "#52433B";
        ctx.font = "400 14px 'Noto Serif SC', serif";
        var chunks = noteLine.slice(0, 68).match(/.{1,22}/g) || [];
        chunks.forEach(function (line, idx) {
          ctx.fillText(line, 260, 514 + idx * 24);
        });
      }

      ctx.fillStyle = "#9A8476";
      ctx.font = "400 13px 'Noto Sans SC', sans-serif";
      ctx.fillText(companionName ? ("陪调名士：" + companionName) : "自调典藏 · 每瓶百喷", 260, 626);

      return c.toDataURL("image/png");
    } catch (_) {
      return "";
    }
  }

  async function saveBottleToBackpack(bottle, thumbUrl, companionName) {
    if (!global.backpackStore || typeof global.backpackStore.addItems !== "function") {
      throw new Error("未找到背包存储模块 backpackStore");
    }
    var bName = String((bottle && bottle.name) || "东汉调香");
    var recObj = (bottle && (bottle.recipe || bottle.rec)) || null;
    var mats = recObj ? Object.keys(recObj).join("、") : "";
    var item = {
      id: "perfume_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6),
      name: "《" + bName + "》香水",
      category: "东汉工坊",
      desc: (mats ? "香方：" + mats + "。" : "") + (companionName ? "（与" + companionName + "共调）" : "（东汉调香台封瓶）"),
      icon: "bottle",
      image: thumbUrl || renderBottleCardDataUrl(bottle, companionName),
      from: companionName || "东汉调香台",
      createdAt: Date.now()
    };
    await global.backpackStore.addItems([item]);
    return item;
  }

  async function forwardBottleToChat(targetChar, bottle, thumbUrl, companionName) {
    if (!targetChar || targetChar.id === undefined) throw new Error("请选择要赠送的传讯名士");
    if (!global.chatHistoryStore || typeof global.chatHistoryStore.saveMessage !== "function") {
      throw new Error("未找到传讯消息库 chatHistoryStore");
    }
    var bName = String((bottle && bottle.name) || "自调香水");
    var cardUrl = thumbUrl || renderBottleCardDataUrl(bottle, companionName);
    var now = new Date();
    var timeStr = String(now.getHours()).padStart(2, "0") + ":" + String(now.getMinutes()).padStart(2, "0");
    var msg = {
      id: Date.now() + Math.floor(Math.random() * 1000),
      text: "《" + bName + "》（东汉调香台封瓶纪念）",
      content: cardUrl,
      type: "image",
      isEmoji: false,
      isMe: true,
      time: timeStr,
      timestamp: Date.now()
    };
    // 保留 targetChar.id 原始类型，绝不强转字符串
    await global.chatHistoryStore.saveMessage(targetChar.id, msg);
    try {
      global.dispatchEvent(new CustomEvent("milvus-chat-updated", { detail: { chatId: targetChar.id } }));
      global.dispatchEvent(new CustomEvent("t8-chat-updated", { detail: { chatId: targetChar.id } }));
    } catch (_) {}
    return msg;
  }

  // ==========================================
  // 4. 真实留香「身上余香」时间轴推演与传讯感知
  // ==========================================
  var STAGE_LABELS = ["前调", "中调", "尾调"];
  var SCENT_COOLDOWN_MS = 20 * 60 * 1000;

  function extractBottleNotes(bottle) {
    if (!bottle || typeof bottle !== "object") return ["", "", ""];
    if (Array.isArray(bottle.n) && bottle.n.length) {
      return [
        String(bottle.n[0] || "").trim().slice(0, 100),
        String(bottle.n[1] || "").trim().slice(0, 100),
        String(bottle.n[2] || "").trim().slice(0, 100)
      ];
    }
    if (Array.isArray(bottle.lines) && bottle.lines.length) {
      return [
        String(bottle.lines[0] || "").trim().slice(0, 100),
        String(bottle.lines[1] || "").trim().slice(0, 100),
        String(bottle.lines[2] || "").trim().slice(0, 100)
      ];
    }
    if (bottle.smell && typeof bottle.smell === "object") {
      return [
        String(bottle.smell["前"] || bottle.smell.top || "").trim().slice(0, 100),
        String(bottle.smell["中"] || bottle.smell.mid || "").trim().slice(0, 100),
        String(bottle.smell["尾"] || bottle.smell.base || "").trim().slice(0, 100)
      ];
    }
    return ["", "", ""];
  }

  function extractBottleStages(bottle) {
    if (bottle && Array.isArray(bottle.stages) && bottle.stages.length >= 3) {
      var s0 = Math.max(5, Number(bottle.stages[0]) || 25);
      var s1 = Math.max(s0 + 10, Number(bottle.stages[1]) || 110);
      var s2 = Math.max(s1 + 20, Number(bottle.stages[2]) || 240);
      return [s0, s1, s2];
    }
    return [25, 110, 240];
  }

  function extractBottleIngredients(bottle) {
    var recObj = (bottle && (bottle.recipe || bottle.rec)) || null;
    if (!recObj || typeof recObj !== "object") return [];
    return Object.keys(recObj)
      .sort(function (a, b) { return (Number(recObj[b]) || 0) - (Number(recObj[a]) || 0); })
      .slice(0, 6);
  }

  function clearActiveScent() {
    try {
      if (global.localStorage) global.localStorage.removeItem(ACTIVE_SCENT_KEY);
      if (global.HanWorkshopAuraEngine && typeof global.HanWorkshopAuraEngine.clearAura === "function") {
        global.HanWorkshopAuraEngine.clearAura("perfume");
      }
    } catch (_) {}
  }

  function readRawActiveScent() {
    try {
      var raw = global.localStorage && global.localStorage.getItem(ACTIVE_SCENT_KEY);
      if (!raw) return null;
      var rec = JSON.parse(raw);
      return (rec && typeof rec === "object") ? rec : null;
    } catch (_) {
      return null;
    }
  }

  function writeRawActiveScent(rec) {
    try {
      if (global.localStorage && rec) {
        global.localStorage.setItem(ACTIVE_SCENT_KEY, JSON.stringify(rec));
      }
    } catch (_) {}
  }

  function updateActiveScent(bottle, stage, smellText, opts) {
    try {
      if (!global.localStorage) return null;
      if (!bottle || stage === null) {
        clearActiveScent();
        return null;
      }
      var now = Date.now();
      var prev = readRawActiveScent();
      var isStageUpdate = Boolean(
        opts && opts.stageOnly && prev &&
        String(prev.bottleName || "") === String(bottle.name || "")
      );
      var notes = extractBottleNotes(bottle);
      var stages = extractBottleStages(bottle);
      var stageIdx = stage === "中调" ? 1 : (stage === "尾调" ? 2 : 0);
      if (smellText && !notes[stageIdx]) {
        notes[stageIdx] = String(smellText).trim().slice(0, 100);
      }
      var craftedBy = (bottle && bottle.craftedBy && typeof bottle.craftedBy === "object") ? bottle.craftedBy : null;
      var rec = {
        bottleId: bottle.id !== undefined ? bottle.id : (prev ? prev.bottleId : null),
        bottleName: String(bottle.name || "自调香水").slice(0, 30),
        notes: notes,
        stages: stages,
        ingredients: extractBottleIngredients(bottle),
        verdict: String(bottle.verdict || "").trim().slice(0, 100),
        craftedByCharId: (craftedBy && craftedBy.charId !== undefined && craftedBy.charId !== null)
          ? String(craftedBy.charId)
          : (opts && opts.craftedByCharId ? String(opts.craftedByCharId) : (isStageUpdate && prev.craftedByCharId ? prev.craftedByCharId : "")),
        craftedByCharName: (craftedBy && craftedBy.charName)
          ? String(craftedBy.charName).slice(0, 24)
          : (opts && opts.craftedByCharName ? String(opts.craftedByCharName).slice(0, 24) : (isStageUpdate && prev.craftedByCharName ? prev.craftedByCharName : "")),
        sprayedAt: isStageUpdate && prev.sprayedAt ? Number(prev.sprayedAt) : now,
        updatedAt: now,
        expiresAt: (isStageUpdate && prev.sprayedAt ? Number(prev.sprayedAt) : now) + stages[2] * 60 * 1000,
        mentionedStagesByChat: isStageUpdate && prev.mentionedStagesByChat ? prev.mentionedStagesByChat : {}
      };
      writeRawActiveScent(rec);
      if (global.HanWorkshopAuraEngine && typeof global.HanWorkshopAuraEngine.setAura === "function") {
        global.HanWorkshopAuraEngine.setAura("perfume", {
          source: "perfume",
          sourceLabel: "调香台",
          itemName: rec.bottleName,
          stages: rec.stages,
          stageLabels: STAGE_LABELS,
          notes: rec.notes,
          ingredients: rec.ingredients,
          craftedByCharId: rec.craftedByCharId,
          craftedByCharName: rec.craftedByCharName,
          craftMode: rec.craftedByCharId ? "char_make_user_eat" : "self",
          startedAt: rec.sprayedAt,
          stageOnly: Boolean(opts && opts.stageOnly)
        });
      }
      return rec;
    } catch (_) {
      return null;
    }
  }

  function getActiveScentSnapshot(nowMs) {
    var rec = readRawActiveScent();
    if (!rec || !rec.bottleName) return null;
    var now = typeof nowMs === "number" ? nowMs : Date.now();

    // 兼容新格式（含 stages 与 sprayedAt，脱离工坊也能按真实时间推进前/中/尾调）
    if (Array.isArray(rec.stages) && rec.stages.length >= 3 && rec.sprayedAt) {
      var elapsedMin = Math.max(0, (now - Number(rec.sprayedAt)) / 60000);
      var s0 = Number(rec.stages[0]) || 25;
      var s1 = Number(rec.stages[1]) || 110;
      var s2 = Number(rec.stages[2]) || 240;
      if (elapsedMin >= s2) {
        clearActiveScent();
        return null;
      }
      var idx = elapsedMin < s0 ? 0 : (elapsedMin < s1 ? 1 : 2);
      var notes = Array.isArray(rec.notes) ? rec.notes : ["", "", ""];
      var smell = notes[idx] || notes[0] || notes[1] || notes[2] || "";
      return {
        active: true,
        bottleId: rec.bottleId,
        bottleName: rec.bottleName,
        stageIdx: idx,
        stage: STAGE_LABELS[idx],
        smell: smell,
        ingredients: Array.isArray(rec.ingredients) ? rec.ingredients : [],
        verdict: rec.verdict || "",
        craftedByCharId: rec.craftedByCharId || "",
        craftedByCharName: rec.craftedByCharName || "",
        elapsedMin: Math.round(elapsedMin),
        remainingMin: Math.max(1, Math.round(s2 - elapsedMin)),
        rawRecord: rec
      };
    }

    // 兼容旧格式（stage + smell + expiresAt）
    if (rec.expiresAt && now > Number(rec.expiresAt)) {
      clearActiveScent();
      return null;
    }
    var remain = rec.expiresAt ? Math.max(1, Math.round((Number(rec.expiresAt) - now) / 60000)) : 60;
    return {
      active: true,
      bottleId: rec.bottleId || null,
      bottleName: rec.bottleName,
      stageIdx: rec.stage === "尾调" ? 2 : (rec.stage === "中调" ? 1 : 0),
      stage: String(rec.stage || "前调"),
      smell: String(rec.smell || ""),
      ingredients: Array.isArray(rec.ingredients) ? rec.ingredients : [],
      verdict: "",
      craftedByCharId: rec.craftedByCharId || "",
      craftedByCharName: rec.craftedByCharName || "",
      elapsedMin: 0,
      remainingMin: remain,
      rawRecord: rec
    };
  }

  function buildScentPromptBlock(chatData, opts) {
    try {
      if (global.HanWorkshopAuraEngine && typeof global.HanWorkshopAuraEngine.buildPromptBlock === "function") {
        return global.HanWorkshopAuraEngine.buildPromptBlock(chatData, opts);
      }
      var now = (opts && typeof opts.nowMs === "number") ? opts.nowMs : Date.now();
      var snap = getActiveScentSnapshot(now);
      if (!snap) return "";

      var chatId = chatData && chatData.id !== undefined && chatData.id !== null ? String(chatData.id) : "__default__";
      var isCreator = Boolean(
        snap.craftedByCharId &&
        chatId !== "__default__" &&
        String(snap.craftedByCharId) === chatId
      );

      // 防复读节流：同一香调阶段在同一聊天内最多高优提示 2 轮，随后冷却 20 分钟直至切换至下一香调或补喷
      var rec = snap.rawRecord;
      var skipThrottle = Boolean(opts && opts.dryRun);
      var stageChangedOrFresh = true;
      if (rec && !skipThrottle) {
        if (!rec.mentionedStagesByChat || typeof rec.mentionedStagesByChat !== "object") {
          rec.mentionedStagesByChat = {};
        }
        var tracker = rec.mentionedStagesByChat[chatId];
        if (tracker && tracker.stage === snap.stage) {
          var sinceLast = now - Number(tracker.lastAt || 0);
          if (Number(tracker.count || 0) >= 2 && sinceLast < SCENT_COOLDOWN_MS) {
            return "";
          }
          stageChangedOrFresh = Number(tracker.count || 0) === 0;
          tracker.count = Number(tracker.count || 0) + 1;
          tracker.lastAt = now;
        } else {
          rec.mentionedStagesByChat[chatId] = { stage: snap.stage, count: 1, lastAt: now };
          stageChangedOrFresh = true;
        }
        writeRawActiveScent(rec);
      }

      var matHint = snap.ingredients.length ? ("（主香材：" + snap.ingredients.slice(0, 4).join("、") + "）") : "";
      var smellClause = snap.smell ? ("，气味层次：" + snap.smell) : "";
      var lines = [];
      if (isCreator) {
        lines.push("【身上余香 · 你亲手所调（氛围感知，可自然认出并顺带提及，切勿机械播报系统文案）】");
        lines.push("- 此刻对方身上正萦绕着你亲手为其调制的《" + snap.bottleName + "》，当前行至【" + snap.stage + "】" + matHint + smellClause + "。");
        lines.push(stageChangedOrFresh
          ? "- 这是对方刚喷上或刚转入新香调的时刻，若语境合适，可带着熟悉感自然认出这抹香。"
          : "- 余香仍在淡雅萦绕，不必重复点破，按正常对话节奏互动即可。");
      } else {
        lines.push("【身上余香（低优先级氛围感知，仅凭嗅觉自然感受，切勿生硬播报）】");
        lines.push("- 此刻对方身上隐约飘来《" + snap.bottleName + "》的【" + snap.stage + "】气息" + matHint + smellClause + "。");
        lines.push(stageChangedOrFresh
          ? "- 若聊天氛围贴合，可自然顺带一提或夸赞这抹香气；切忌无端猜测或说破香水来源。"
          : "- 余香已融入周身氛围，无需再次刻意重复提及。");
      }
      return "\n" + lines.join("\n");
    } catch (_) {
      return "";
    }
  }

  // ==========================================
  // 5. 动态懒加载 ./tiaoxiang/embed.js
  // ==========================================
  var _embedPromise = null;
  function ensureTiaoXiangEmbed() {
    if (global.TiaoXiang && typeof global.TiaoXiang.mount === "function") {
      return Promise.resolve(global.TiaoXiang);
    }
    if (_embedPromise) return _embedPromise;
    _embedPromise = new Promise(function (resolve, reject) {
      var s = global.document.createElement("script");
      s.src = "./tiaoxiang/embed.js?v=1795720000268";
      s.async = true;
      s.onload = function () {
        if (global.TiaoXiang && typeof global.TiaoXiang.mount === "function") resolve(global.TiaoXiang);
        else reject(new Error("tiaoxiang/embed.js 加载完成但未注册 TiaoXiang"));
      };
      s.onerror = function () {
        _embedPromise = null;
        reject(new Error("无法加载 ./tiaoxiang/embed.js"));
      };
      global.document.head.appendChild(s);
    });
    return _embedPromise;
  }

  // ==========================================
  // 6. 东汉工坊全屏托管组件（零 Emoji）
  // ==========================================
  function PerfumeWorkshopHostModal(props) {
    var React = global.React;
    if (!React) return null;
    var h = React.createElement;
    var onClose = (props && (props.onBack || props.onClose)) || function () {};

    var mountRef = React.useRef(null);
    var handleRef = React.useRef(null);
    var compRef = React.useRef(null);
    var lastThumbRef = React.useRef("");

    var _s1 = React.useState([]);
    var chars = _s1[0], setChars = _s1[1];
    var _s2 = React.useState("");
    var compId = _s2[0], setCompId = _s2[1];
    var _s3 = React.useState("shelf");
    var page = _s3[0], setPage = _s3[1];
    var _s4 = React.useState("");
    var errMsg = _s4[0], setErrMsg = _s4[1];
    var _s5 = React.useState(null);
    var sealedBottle = _s5[0], setSealedBottle = _s5[1];
    var _s6 = React.useState("");
    var toast = _s6[0], setToast = _s6[1];
    var _s7 = React.useState(function () { return getActiveScentSnapshot(); });
    var activeScent = _s7[0], setActiveScent = _s7[1];
    var _s8 = React.useState(0);
    var shelfReloadKey = _s8[0], setShelfReloadKey = _s8[1];
    var _s9 = React.useState(false);
    var craftOpen = _s9[0], setCraftOpen = _s9[1];
    var _s10 = React.useState("");
    var craftTheme = _s10[0], setCraftTheme = _s10[1];
    var _s11 = React.useState(false);
    var craftBusy = _s11[0], setCraftBusy = _s11[1];
    var _s12 = React.useState(null);
    var craftPlan = _s12[0], setCraftPlan = _s12[1];
    var _s13 = React.useState(0); // 0:输入灵感 1:择料 2:试香 3:封瓶预览 4:已落架
    var craftStep = _s13[0], setCraftStep = _s13[1];
    var _s14 = React.useState("");
    var feedbackText = _s14[0], setFeedbackText = _s14[1];
    var _s15 = React.useState(null);
    var feedbackReply = _s15[0], setFeedbackReply = _s15[1];
    var _s16 = React.useState(false);
    var feedbackBusy = _s16[0], setFeedbackBusy = _s16[1];

    React.useEffect(function () {
      listCharacters().then(setChars).catch(function () {});
      var iv = setInterval(function () {
        setActiveScent(getActiveScentSnapshot());
      }, 60000);
      return function () { clearInterval(iv); };
    }, []);

    React.useEffect(function () {
      compRef.current = chars.find(function (c) { return String(c.id) === String(compId); }) || null;
    }, [chars, compId]);

    React.useEffect(function () {
      var alive = true;
      setErrMsg("");

      ensureTiaoXiangEmbed().then(function (TX) {
        if (!alive || !mountRef.current) return;
        mountRef.current.innerHTML = "";
        return TX.mount(mountRef.current, {
          page: page,
          theme: "auto",
          seed: "demo",
          storage: {
            load: idbLoadSave,
            save: idbWriteSave
          },
          writer: createPhoneWriter(function () { return compRef.current; }),
          onEvent: function (ev) {
            if (!ev) return;
            if (ev.type === "sprayed" && ev.bottle) {
              var notesNow = extractBottleNotes(ev.bottle);
              updateActiveScent(ev.bottle, "前调", notesNow[0]);
              if (alive) {
                setActiveScent(getActiveScentSnapshot());
                setToast("已喷上《" + (ev.bottle.name || "香水") + "》，传讯名士现在能闻到你的余香");
              }
              return;
            }
            if (ev.type === "stage") {
              updateActiveScent(ev.bottle, ev.stage, ev.smell, { stageOnly: true });
              if (alive) setActiveScent(getActiveScentSnapshot());
              return;
            }
            if (!alive) return;
            if (ev.type === "close") {
              onClose();
            } else if (ev.type === "thumb" && ev.dataUrl) {
              lastThumbRef.current = ev.dataUrl;
            } else if (ev.type === "sealed" && ev.bottle) {
              setSealedBottle(ev.bottle);
              setToast("《" + (ev.bottle.name || "新香") + "》已封瓶，可存入行囊或送给传讯好友");
            }
          }
        });
      }).then(function (mounted) {
        if (!alive) {
          if (mounted && mounted.destroy) mounted.destroy();
          return;
        }
        handleRef.current = mounted || null;
      }).catch(function (err) {
        if (alive) setErrMsg((err && err.message) || "调香台启动失败");
      });

      return function () {
        alive = false;
        if (handleRef.current && typeof handleRef.current.destroy === "function") {
          try { handleRef.current.destroy(); } catch (_) {}
          handleRef.current = null;
        }
      };
    }, [page, shelfReloadKey]);

    var handleStartCharCraft = async function () {
      var target = compRef.current;
      if (!target) {
        setToast("请先在顶部选择一位传讯名士");
        return;
      }
      var engine = global.HanWorkshopPerfumeCharCraft;
      if (!engine || typeof engine.generateCharacterPerfumePlan !== "function") {
        setToast("名士调香引擎未加载，请刷新页面");
        return;
      }
      if (craftBusy) return;
      setCraftBusy(true);
      setFeedbackReply(null);
      try {
        var bench = (handleRef.current && handleRef.current.bench) || (global.TiaoXiang && global.TiaoXiang.bench);
        var plan = await engine.generateCharacterPerfumePlan({
          charObj: target,
          themeHint: craftTheme,
          bench: bench
        });
        setCraftPlan(plan);
        setCraftStep(1);
      } catch (e) {
        setToast("名士调香暂未响应：" + ((e && e.message) || e));
      } finally {
        setCraftBusy(false);
      }
    };

    var handleSealCharCraft = async function () {
      if (!craftPlan || craftBusy) return;
      var engine = global.HanWorkshopPerfumeCharCraft;
      if (!engine || typeof engine.sealCharacterPerfumePlan !== "function") return;
      setCraftBusy(true);
      try {
        var bench = (handleRef.current && handleRef.current.bench) || (global.TiaoXiang && global.TiaoXiang.bench);
        var sealed = await engine.sealCharacterPerfumePlan(craftPlan, bench);
        if (sealed && sealed.bottle) {
          setSealedBottle(sealed.bottle);
        }
        setCraftStep(4);
        setPage("shelf");
        setShelfReloadKey(function (k) { return k + 1; });
        setToast(craftPlan.charName + " 亲手调制的《" + craftPlan.name + "》已摆上 3D 香架");
      } catch (e) {
        setToast("封瓶失败：" + ((e && e.message) || e));
      } finally {
        setCraftBusy(false);
      }
    };

    var handleQuickSpraySealed = async function () {
      if (!sealedBottle || sealedBottle.id === undefined) return;
      try {
        var bench = (handleRef.current && handleRef.current.bench) || (global.TiaoXiang && global.TiaoXiang.bench);
        var sprayedBottle = sealedBottle;
        if (bench && typeof bench.handle === "function") {
          var sRes = await bench.handle("spray", "POST", { id: sealedBottle.id, note: "试喷名士私调之香" });
          if (sRes && sRes.body && sRes.body.bottle) sprayedBottle = sRes.body.bottle;
        }
        var notesNow = extractBottleNotes(sprayedBottle);
        updateActiveScent(sprayedBottle, "前调", notesNow[0]);
        setActiveScent(getActiveScentSnapshot());
        setToast("已喷上《" + (sprayedBottle.name || "香水") + "》，传讯名士现在能闻到你的余香");
      } catch (e) {
        setToast("试喷失败：" + ((e && e.message) || e));
      }
    };

    var handleSendSmellFeedback = async function () {
      var fb = String(feedbackText || "").trim();
      var target = compRef.current;
      var engine = global.HanWorkshopPerfumeCharCraft;
      if (!fb || !target || !engine || feedbackBusy) return;
      setFeedbackBusy(true);
      try {
        var res = await engine.replyToUserSmellFeedback({
          charObj: target,
          bottleName: (craftPlan && craftPlan.name) || (sealedBottle && sealedBottle.name) || "私调香水",
          userFeedback: fb
        });
        setFeedbackReply(res);
        setFeedbackText("");
      } catch (e) {
        setToast("回应失败：" + ((e && e.message) || e));
      } finally {
        setFeedbackBusy(false);
      }
    };

    var handleSaveBp = async function () {
      if (!sealedBottle) return;
      try {
        await saveBottleToBackpack(sealedBottle, lastThumbRef.current, compRef.current && compRef.current.name);
        setToast("已收入「我的背包 · 东汉工坊」");
      } catch (e) {
        setToast("存入失败：" + (e.message || e));
      }
    };

    var handleSendChat = async function () {
      if (!sealedBottle) return;
      var target = compRef.current || chars[0];
      if (!target) {
        setToast("暂无传讯好友，请先在顶部选一位名士");
        return;
      }
      try {
        await forwardBottleToChat(target, sealedBottle, lastThumbRef.current, compRef.current && compRef.current.name);
        setToast("已将《" + (sealedBottle.name || "香水") + "》纪念卡送给 " + target.name);
      } catch (e) {
        setToast("发送失败：" + (e.message || e));
      }
    };

    var navBtn = function (active) {
      return {
        padding: "4px 9px",
        borderRadius: "999px",
        border: active ? "1px solid #8C5A3C" : "1px solid rgba(140, 90, 60, 0.28)",
        background: active ? "#8C5A3C" : "rgba(255, 252, 247, 0.9)",
        color: active ? "#FFFDF9" : "#4A372D",
        fontSize: "11px",
        fontWeight: active ? 600 : 500,
        cursor: "pointer"
      };
    };

    return h(
      "div",
      {
        style: {
          position: "fixed",
          inset: 0,
          zIndex: 99990,
          background: "#F7F1E7",
          display: "flex",
          flexDirection: "column",
          overflow: "hidden"
        }
      },
      // 顶部极简宿主栏
      h(
        "div",
        {
          style: {
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "6px",
            padding: "max(8px, env(safe-area-inset-top)) 10px 8px",
            background: "rgba(250, 245, 236, 0.96)",
            borderBottom: "1px solid rgba(140, 90, 60, 0.18)",
            flexShrink: 0,
            flexWrap: "wrap"
          }
        },
        h(
          "button",
          {
            type: "button",
            onClick: onClose,
            style: { border: "none", background: "transparent", color: "#8C5A3C", fontSize: "13px", fontWeight: 700, cursor: "pointer", padding: "2px 4px" }
          },
          "‹ 返回工坊"
        ),
        h(
          "div",
          { style: { display: "flex", alignItems: "center", gap: "5px" } },
          h(
            "select",
            {
              value: compId,
              onChange: function (e) { setCompId(e.target.value); },
              style: {
                border: "1px solid rgba(140, 90, 60, 0.3)",
                background: "#FFFDF9",
                color: "#3A2C25",
                borderRadius: "999px",
                padding: "3px 8px",
                fontSize: "11px",
                maxWidth: "126px"
              }
            },
            h("option", { value: "" }, "独立调香"),
            chars.map(function (c) {
              return h("option", { key: String(c.id), value: String(c.id) }, "陪调：" + c.name);
            })
          ),
          compId && h(
            "button",
            {
              type: "button",
              style: navBtn(craftOpen),
              onClick: function () {
                setCraftOpen(function (v) { return !v; });
                if (!craftOpen) {
                  setCraftStep(0);
                  setCraftPlan(null);
                  setFeedbackReply(null);
                }
              }
            },
            "请TA调香"
          ),
          h("button", { type: "button", style: navBtn(page === "shelf"), onClick: function () { setPage("shelf"); } }, "香架"),
          h("button", { type: "button", style: navBtn(page === "make"), onClick: function () { setPage("make"); } }, "调香"),
          h("button", { type: "button", style: navBtn(page === "settings"), onClick: function () { setPage("settings"); } }, "设置")
        )
      ),
      activeScent && h(
        "div",
        {
          style: {
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "8px",
            padding: "5px 12px",
            background: "rgba(140, 90, 60, 0.09)",
            borderBottom: "1px solid rgba(140, 90, 60, 0.14)",
            fontSize: "11px",
            color: "#5B3E2E",
            flexShrink: 0
          }
        },
        h(
          "span",
          { style: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } },
          "身上余香：《" + activeScent.bottleName + "》" + activeScent.stage +
            "（余约 " + (activeScent.remainingMin >= 60
              ? (Math.floor(activeScent.remainingMin / 60) + " 小时" + (activeScent.remainingMin % 60 ? (activeScent.remainingMin % 60) + " 分" : ""))
              : (activeScent.remainingMin + " 分钟")) + "）"
        ),
        h(
          "button",
          {
            type: "button",
            onClick: function () {
              clearActiveScent();
              setActiveScent(null);
              setToast("已散去身上余香");
            },
            style: {
              border: "1px solid rgba(140, 90, 60, 0.28)",
              background: "rgba(255, 252, 247, 0.9)",
              color: "#7B4F36",
              borderRadius: "999px",
              padding: "2px 8px",
              fontSize: "10px",
              cursor: "pointer",
              flexShrink: 0
            }
          },
          "散香"
        )
      ),
      errMsg
        ? h("div", { style: { padding: "24px 18px", fontSize: "13px", color: "#8C3A2B", lineHeight: 1.6 } }, errMsg)
        : h("div", { ref: mountRef, style: { flex: 1, minHeight: 0, position: "relative" } }),
      // 名士亲手调香浮层气泡（零 Emoji）
      craftOpen && h(
        "div",
        {
          style: {
            position: "fixed",
            left: "12px",
            right: "12px",
            top: activeScent ? "92px" : "62px",
            maxWidth: "440px",
            margin: "0 auto",
            zIndex: 99994,
            background: "rgba(252, 248, 241, 0.98)",
            border: "1px solid rgba(140, 90, 60, 0.34)",
            borderRadius: "14px",
            boxShadow: "0 10px 28px rgba(45, 30, 22, 0.18)",
            padding: "12px 14px",
            color: "#3A2C25",
            fontSize: "12px",
            lineHeight: 1.6
          }
        },
        h(
          "div",
          { style: { display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "8px" } },
          h(
            "div",
            { style: { display: "flex", alignItems: "center", gap: "6px" } },
            h("span", { style: { fontWeight: 700, color: "#8C5A3C", fontSize: "13px" } }, (compRef.current ? compRef.current.name : "名士") + " · 亲手调香"),
            h(
              "span",
              { style: { fontSize: "10px", padding: "1px 7px", borderRadius: "999px", background: "rgba(140, 90, 60, 0.12)", color: "#7B4F36", fontWeight: 600 } },
              craftStep === 0 ? "定题" : (craftStep === 1 ? "1/3 择料定调" : (craftStep === 2 ? "2/3 滴定试香" : (craftStep === 3 ? "3/3 择瓶封存" : "已落架")))
            )
          ),
          h(
            "button",
            {
              type: "button",
              onClick: function () { setCraftOpen(false); },
              style: { border: "none", background: "transparent", color: "#8A776B", cursor: "pointer", fontSize: "14px", padding: "0 4px" }
            },
            "×"
          )
        ),
        craftStep === 0 && h(
          "div",
          { style: { display: "flex", flexDirection: "column", gap: "8px" } },
          h("div", { style: { color: "#6A5447", fontSize: "12px" } }, "说出你想要的氛围或场合（也可留空，让 " + (compRef.current ? compRef.current.name : "TA") + " 按心意自由发挥）："),
          h("input", {
            type: "text",
            value: craftTheme,
            onChange: function (e) { setCraftTheme(e.target.value); },
            placeholder: "如：冬夜雪松感、雨后青茶、温柔贴肤的桂花香...",
            style: {
              border: "1px solid rgba(140, 90, 60, 0.3)",
              borderRadius: "8px",
              padding: "7px 10px",
              fontSize: "12px",
              background: "#FFFDF9",
              color: "#3A2C25",
              outline: "none"
            }
          }),
          h(
            "button",
            {
              type: "button",
              disabled: craftBusy,
              onClick: handleStartCharCraft,
              style: Object.assign({}, navBtn(true), { padding: "7px 12px", fontSize: "12px", opacity: craftBusy ? 0.65 : 1 })
            },
            craftBusy ? ((compRef.current ? compRef.current.name : "名士") + " 正在香架前挑料构思...") : ("请「" + (compRef.current ? compRef.current.name : "TA") + "」亲手调香")
          )
        ),
        craftPlan && craftStep >= 1 && craftStep <= 3 && h(
          "div",
          { style: { display: "flex", flexDirection: "column", gap: "8px" } },
          craftStep === 1 && craftPlan.introNote && h(
            "div",
            { style: { color: "#5C4538", background: "rgba(140, 90, 60, 0.07)", padding: "6px 9px", borderRadius: "8px" } },
            craftPlan.introNote
          ),
          h("div", { style: { color: "#2F241E" } }, craftPlan.stepLines[craftStep - 1] || ""),
          h(
            "div",
            { style: { display: "flex", flexWrap: "wrap", gap: "5px" } },
            Object.keys(craftPlan.recipe || {}).map(function (k) {
              return h(
                "span",
                {
                  key: k,
                  style: {
                    fontSize: "11px",
                    padding: "2px 8px",
                    borderRadius: "999px",
                    background: "#F3E8D8",
                    color: "#6B452E",
                    border: "1px solid rgba(140, 90, 60, 0.22)"
                  }
                },
                k + " · " + craftPlan.recipe[k] + "滴"
              );
            })
          ),
          craftStep >= 2 && h(
            "div",
            { style: { fontSize: "11px", color: "#7A5D4B" } },
            "试香留香：" + craftPlan.lasts + " ｜ 命名：《" + craftPlan.name + "》"
          ),
          h(
            "div",
            { style: { display: "flex", gap: "8px", marginTop: "2px" } },
            craftStep < 3
              ? h(
                  "button",
                  {
                    type: "button",
                    onClick: function () { setCraftStep(craftStep + 1); },
                    style: Object.assign({}, navBtn(true), { flex: 1, padding: "6px 10px" })
                  },
                  "看下一步 (" + (craftStep + 1) + "/3)"
                )
              : h(
                  "button",
                  {
                    type: "button",
                    disabled: craftBusy,
                    onClick: handleSealCharCraft,
                    style: Object.assign({}, navBtn(true), { flex: 1, padding: "6px 10px" })
                  },
                  craftBusy ? "正在封瓶落架..." : "封存摆上 3D 香架"
                ),
            craftStep < 3 && h(
              "button",
              {
                type: "button",
                disabled: craftBusy,
                onClick: handleSealCharCraft,
                style: Object.assign({}, navBtn(false), { padding: "6px 10px" })
              },
              "直达封瓶"
            )
          )
        ),
        craftPlan && craftStep === 4 && h(
          "div",
          { style: { display: "flex", flexDirection: "column", gap: "7px" } },
          h("div", { style: { fontWeight: 700, color: "#7B4426", fontSize: "13px" } }, "《" + craftPlan.name + "》已落架（" + craftPlan.charName + "所调）"),
          h("div", { style: { fontSize: "11px", color: "#523E33" } }, "前调：" + (craftPlan.smell[0] || "")),
          h("div", { style: { fontSize: "11px", color: "#523E33" } }, "中调：" + (craftPlan.smell[1] || "")),
          h("div", { style: { fontSize: "11px", color: "#523E33" } }, "尾调：" + (craftPlan.smell[2] || "")),
          craftPlan.verdict && h(
            "div",
            { style: { fontSize: "11px", color: "#6E5241", background: "rgba(140, 90, 60, 0.07)", padding: "6px 8px", borderRadius: "8px" } },
            "名士赠言：" + craftPlan.verdict
          ),
          h(
            "div",
            { style: { display: "flex", gap: "6px", flexWrap: "wrap" } },
            h("button", { type: "button", style: navBtn(true), onClick: handleQuickSpraySealed }, "立刻试喷（传讯可闻）"),
            h("button", { type: "button", style: navBtn(false), onClick: handleSaveBp }, "存入行囊"),
            h("button", { type: "button", style: navBtn(false), onClick: handleSendChat }, "送给传讯")
          ),
          h(
            "div",
            { style: { display: "flex", gap: "6px", marginTop: "2px" } },
            h("input", {
              type: "text",
              value: feedbackText,
              onChange: function (e) { setFeedbackText(e.target.value); },
              placeholder: "闻过之后，想对 " + craftPlan.charName + " 说点什么？",
              style: {
                flex: 1,
                border: "1px solid rgba(140, 90, 60, 0.28)",
                borderRadius: "999px",
                padding: "5px 10px",
                fontSize: "11px",
                background: "#FFFDF9",
                color: "#3A2C25",
                outline: "none"
              }
            }),
            h(
              "button",
              {
                type: "button",
                disabled: feedbackBusy,
                onClick: handleSendSmellFeedback,
                style: navBtn(false)
              },
              feedbackBusy ? "回应中..." : "品香回应"
            )
          ),
          feedbackReply && h(
            "div",
            { style: { fontSize: "11px", color: "#4D3428", background: "#F5EBDD", padding: "6px 9px", borderRadius: "8px" } },
            h("span", { style: { fontWeight: 700, color: "#8C5A3C" } }, craftPlan.charName + "（" + (feedbackReply.moodTag || "含笑") + "）："),
            feedbackReply.reply
          )
        )
      ),
      // 封瓶动作浮条
      sealedBottle && h(
        "div",
        {
          style: {
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "8px",
            padding: "8px 12px max(8px, env(safe-area-inset-bottom))",
            background: "rgba(252, 248, 241, 0.96)",
            borderTop: "1px solid rgba(140, 90, 60, 0.22)",
            fontSize: "12px",
            color: "#3A2C25",
            flexShrink: 0
          }
        },
        h("span", { style: { fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } }, "新封瓶：《" + (sealedBottle.name || "香水") + "》"),
        h(
          "div",
          { style: { display: "flex", gap: "6px", flexShrink: 0 } },
          h("button", { type: "button", style: navBtn(true), onClick: handleSaveBp }, "存入行囊"),
          h("button", { type: "button", style: navBtn(false), onClick: handleSendChat }, "送给传讯"),
          h("button", { type: "button", style: { border: "none", background: "transparent", color: "#8A776B", cursor: "pointer", fontSize: "14px" }, onClick: function () { setSealedBottle(null); } }, "×")
        )
      ),
      toast && h(
        "div",
        {
          onClick: function () { setToast(""); },
          style: {
            position: "fixed",
            left: "50%",
            bottom: sealedBottle ? "58px" : "22px",
            transform: "translateX(-50%)",
            zIndex: 99995,
            background: "rgba(42, 31, 26, 0.88)",
            color: "#FCF8F1",
            padding: "7px 14px",
            borderRadius: "999px",
            fontSize: "12px",
            maxWidth: "88vw",
            textAlign: "center",
            cursor: "pointer"
          }
        },
        toast
      )
    );
  }

  // 自动热插拔注册进「东汉工坊」
  if (global.HanWorkshopApp && typeof global.HanWorkshopApp.registerWorkshop === "function") {
    global.HanWorkshopApp.registerWorkshop("perfume", {
      title: "东汉调香台",
      subtitle: "315味料 · 留香",
      icon: "leaf",
      component: PerfumeWorkshopHostModal
    });
  }

  global.HanWorkshopPerfumeBridge = {
    version: "1.1.0",
    buildScentPromptBlock: buildScentPromptBlock,
    updateActiveScent: updateActiveScent,
    getActiveScentSnapshot: getActiveScentSnapshot,
    clearActiveScent: clearActiveScent,
    saveBottleToBackpack: saveBottleToBackpack,
    forwardBottleToChat: forwardBottleToChat
  };
})(typeof window !== "undefined" ? window : globalThis);
