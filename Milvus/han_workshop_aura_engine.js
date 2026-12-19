/**
 * Milvus/han_workshop_aura_engine.js (v1.0)
 * 「东汉工坊 · 多槽位感官余韵引擎」（独立模块，零 Emoji，零膨胀 app.min.js）
 *
 * 四大物理槽位（互不覆盖，单槽新顶旧）：
 *  1. perfume（腕间香水槽 · 前/中/尾三段真实时间曲线）
 *  2. sachet （衣襟香囊槽 · 8 小时持久草木清香，可与香水共存）
 *  3. soap   （沐浴皂香槽 · 4 小时净手沐浴贴肤洁净余香，可与香水/香囊共存）
 *  4. food   （食饮余味槽 · 蛋糕/饮品/糖葫芦/烤串 45~75 分钟自然消散）
 *
 * 特性：
 *  - 自动兼容并迁移旧 localStorage["milvus_active_scent_v1"]
 *  - 实时推演当前阶段、自动过期清理、分槽 20 分钟防复读冷却（最多保留 12 个近期会话）
 *  - 制作者身份专属感知 + 他方名士严格隐私隔离
 *  - 总 Prompt 预算严格控制在 160 字以内，最多激活 2 个最新槽位，绝不刷屏
 * 导出：window.HanWorkshopAuraEngine
 */
(function (global) {
  "use strict";

  if (global.__MILVUS_HAN_WORKSHOP_AURA_ENGINE_LOADED__) return;
  global.__MILVUS_HAN_WORKSHOP_AURA_ENGINE_LOADED__ = true;

  var STORAGE_KEY = "milvus_han_workshop_auras_v1";
  var LEGACY_SCENT_KEY = "milvus_active_scent_v1";
  var VALID_SLOTS = ["perfume", "sachet", "soap", "food"];
  var COOLDOWN_MS = 20 * 60 * 1000;
  var MAX_TRACKED_CHATS = 12;
  var MAX_PROMPT_CHARS = 160;

  var WORKSHOP_PRESETS = {
    perfume: {
      slot: "perfume",
      sourceLabel: "调香台",
      stages: [25, 110, 240],
      stageLabels: ["前调", "中调", "尾调"]
    },
    sachet: {
      slot: "sachet",
      sourceLabel: "香囊坊",
      stages: [90, 300, 480],
      stageLabels: ["初佩清香", "衣襟幽香", "淡香将尽"]
    },
    soap: {
      slot: "soap",
      sourceLabel: "皂角工坊",
      stages: [35, 120, 240],
      stageLabels: ["初浴皂香", "肤间清润", "淡香贴肤"]
    },
    cake: {
      slot: "food",
      sourceLabel: "蛋糕坊",
      stages: [18, 42, 60],
      stageLabels: ["刚出炉甜香", "奶油果香余韵", "微甜淡散"]
    },
    drink: {
      slot: "food",
      sourceLabel: "饮品工坊",
      stages: [20, 45, 60],
      stageLabels: ["手捧热饮茶果香", "唇齿回甘余韵", "淡香将散"]
    },
    tanghulu: {
      slot: "food",
      sourceLabel: "糖葫芦坊",
      stages: [15, 32, 45],
      stageLabels: ["焦糖果香正脆", "酸甜糖韵未散", "微甜余香"]
    },
    skewer: {
      slot: "food",
      sourceLabel: "烧烤夜市摊",
      stages: [25, 55, 75],
      stageLabels: ["炭火孜然烟火气", "微辛烤香未散", "淡淡椒盐余味"]
    }
  };

  function emitChanged(detail) {
    try {
      if (typeof global.dispatchEvent === "function" && typeof CustomEvent === "function") {
        global.dispatchEvent(new CustomEvent("milvus-workshop-aura-changed", { detail: detail || {} }));
      }
    } catch (_) {}
  }

  function readStore() {
    try {
      if (!global.localStorage) return {};
      var raw = global.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        var parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) return parsed;
      }
    } catch (_) {}
    return {};
  }

  function writeStore(obj) {
    try {
      if (!global.localStorage) return;
      global.localStorage.setItem(STORAGE_KEY, JSON.stringify(obj || {}));
    } catch (_) {}
  }

  function trimChatTrackers(map) {
    if (!map || typeof map !== "object") return {};
    var keys = Object.keys(map);
    if (keys.length <= MAX_TRACKED_CHATS) return map;
    keys.sort(function (a, b) {
      return Number((map[b] && map[b].lastAt) || 0) - Number((map[a] && map[a].lastAt) || 0);
    });
    var next = {};
    for (var i = 0; i < MAX_TRACKED_CHATS; i++) {
      next[keys[i]] = map[keys[i]];
    }
    return next;
  }

  // 一次性兼容迁移旧版 milvus_active_scent_v1 -> perfume 槽
  function migrateLegacyPerfumeIfNeeded(store) {
    try {
      if (store.perfume || !global.localStorage) return store;
      var raw = global.localStorage.getItem(LEGACY_SCENT_KEY);
      if (!raw) return store;
      var rec = JSON.parse(raw);
      if (!rec || !rec.bottleName) return store;
      var now = Date.now();
      var stages = (Array.isArray(rec.stages) && rec.stages.length >= 3) ? rec.stages : [25, 110, 240];
      var startedAt = Number(rec.sprayedAt || rec.updatedAt || now);
      var expiresAt = Number(rec.expiresAt || (startedAt + stages[2] * 60000));
      if (now >= expiresAt) return store;
      var notes = Array.isArray(rec.notes) && rec.notes.length >= 3
        ? rec.notes
        : [String(rec.smell || ""), String(rec.smell || ""), String(rec.smell || "")];
      store.perfume = {
        slot: "perfume",
        source: "perfume",
        sourceLabel: "调香台",
        itemName: String(rec.bottleName).slice(0, 28),
        stages: stages,
        stageLabels: ["前调", "中调", "尾调"],
        notes: notes,
        ingredients: Array.isArray(rec.ingredients) ? rec.ingredients.slice(0, 6) : [],
        craftedByCharId: String(rec.craftedByCharId || ""),
        craftedByCharName: String(rec.craftedByCharName || ""),
        craftMode: rec.craftedByCharId ? "char_make_user_eat" : "self",
        startedAt: startedAt,
        updatedAt: Number(rec.updatedAt || now),
        expiresAt: expiresAt,
        mentionedByChat: (rec.mentionedStagesByChat && typeof rec.mentionedStagesByChat === "object") ? trimChatTrackers(rec.mentionedStagesByChat) : {}
      };
      writeStore(store);
    } catch (_) {}
    return store;
  }

  function normalizeStages(rawStages, fallback) {
    var fb = fallback || [25, 110, 240];
    if (Array.isArray(rawStages) && rawStages.length >= 3) {
      var s0 = Math.max(5, Number(rawStages[0]) || fb[0]);
      var s1 = Math.max(s0 + 5, Number(rawStages[1]) || fb[1]);
      var s2 = Math.max(s1 + 10, Number(rawStages[2]) || fb[2]);
      return [s0, s1, s2];
    }
    return fb.slice();
  }

  function setAura(slot, payload) {
    if (VALID_SLOTS.indexOf(slot) < 0) return null;
    var p = payload || {};
    var now = typeof p.nowMs === "number" ? p.nowMs : Date.now();
    var preset = WORKSHOP_PRESETS[p.source] || WORKSHOP_PRESETS[slot] || WORKSHOP_PRESETS.food;
    var store = migrateLegacyPerfumeIfNeeded(readStore());
    var prev = store[slot] || null;
    var isStageOnly = Boolean(p.stageOnly && prev && prev.itemName === String(p.itemName || "").slice(0, 28));

    var stages = normalizeStages(p.stages, preset.stages);
    var stageLabels = (Array.isArray(p.stageLabels) && p.stageLabels.length >= 3)
      ? p.stageLabels.slice(0, 3).map(function (x) { return String(x || "").trim().slice(0, 14); })
      : preset.stageLabels.slice();
    var notes = Array.isArray(p.notes) && p.notes.length
      ? [
          String(p.notes[0] || "").trim().slice(0, 80),
          String(p.notes[1] || p.notes[0] || "").trim().slice(0, 80),
          String(p.notes[2] || p.notes[1] || p.notes[0] || "").trim().slice(0, 80)
        ]
      : [String(p.desc || p.smell || "").trim().slice(0, 80), "", ""];

    var startedAt = isStageOnly && prev.startedAt ? Number(prev.startedAt) : Number(p.startedAt || now);
    var rec = {
      slot: slot,
      source: String(p.source || slot),
      sourceLabel: String(p.sourceLabel || preset.sourceLabel || "东汉工坊").slice(0, 12),
      itemName: String(p.itemName || p.name || "工坊新作").trim().slice(0, 28),
      stages: stages,
      stageLabels: stageLabels,
      notes: notes,
      ingredients: Array.isArray(p.ingredients) ? p.ingredients.slice(0, 5).map(function (x) { return String(x || "").trim().slice(0, 14); }).filter(Boolean) : [],
      craftedByCharId: p.craftedByCharId !== undefined && p.craftedByCharId !== null
        ? String(p.craftedByCharId)
        : (isStageOnly && prev ? String(prev.craftedByCharId || "") : ""),
      craftedByCharName: p.craftedByCharName
        ? String(p.craftedByCharName).slice(0, 20)
        : (isStageOnly && prev ? String(prev.craftedByCharName || "") : ""),
      craftMode: String(p.craftMode || (isStageOnly && prev ? prev.craftMode : "self")),
      startedAt: startedAt,
      updatedAt: now,
      expiresAt: startedAt + stages[2] * 60000,
      mentionedByChat: isStageOnly && prev && prev.mentionedByChat ? trimChatTrackers(prev.mentionedByChat) : {}
    };

    store[slot] = rec;
    writeStore(store);
    emitChanged({ action: "set", slot: slot, record: rec });
    return rec;
  }

  function clearAura(slot) {
    if (VALID_SLOTS.indexOf(slot) < 0) return;
    var store = readStore();
    if (store[slot]) {
      delete store[slot];
      writeStore(store);
    }
    if (slot === "perfume" && global.localStorage) {
      try { global.localStorage.removeItem(LEGACY_SCENT_KEY); } catch (_) {}
    }
    emitChanged({ action: "clear", slot: slot });
  }

  function clearAllAuras() {
    writeStore({});
    if (global.localStorage) {
      try { global.localStorage.removeItem(LEGACY_SCENT_KEY); } catch (_) {}
    }
    emitChanged({ action: "clear_all" });
  }

  function evalSlotSnapshot(rec, now) {
    if (!rec || !rec.itemName) return null;
    var stages = normalizeStages(rec.stages, [25, 110, 240]);
    var startedAt = Number(rec.startedAt || rec.updatedAt || now);
    var elapsedMin = Math.max(0, (now - startedAt) / 60000);
    if (elapsedMin >= stages[2]) return null;
    var idx = elapsedMin < stages[0] ? 0 : (elapsedMin < stages[1] ? 1 : 2);
    var labels = Array.isArray(rec.stageLabels) && rec.stageLabels.length >= 3 ? rec.stageLabels : ["初韵", "正浓", "淡散"];
    var notes = Array.isArray(rec.notes) ? rec.notes : ["", "", ""];
    return {
      slot: rec.slot,
      source: rec.source,
      sourceLabel: rec.sourceLabel || "东汉工坊",
      itemName: rec.itemName,
      stageIdx: idx,
      stage: labels[idx] || labels[0],
      note: notes[idx] || notes[0] || notes[1] || notes[2] || "",
      ingredients: Array.isArray(rec.ingredients) ? rec.ingredients : [],
      craftedByCharId: rec.craftedByCharId || "",
      craftedByCharName: rec.craftedByCharName || "",
      craftMode: rec.craftMode || "self",
      elapsedMin: Math.round(elapsedMin),
      remainingMin: Math.max(1, Math.round(stages[2] - elapsedMin)),
      updatedAt: Number(rec.updatedAt || startedAt),
      raw: rec
    };
  }

  function getActiveAuras(nowMs) {
    var now = typeof nowMs === "number" ? nowMs : Date.now();
    var store = migrateLegacyPerfumeIfNeeded(readStore());
    var dirty = false;
    var list = [];
    for (var i = 0; i < VALID_SLOTS.length; i++) {
      var slot = VALID_SLOTS[i];
      if (!store[slot]) continue;
      var snap = evalSlotSnapshot(store[slot], now);
      if (!snap) {
        delete store[slot];
        dirty = true;
      } else {
        list.push(snap);
      }
    }
    if (dirty) writeStore(store);
    list.sort(function (a, b) { return b.updatedAt - a.updatedAt; });
    return list;
  }

  function getSlotSnapshot(slot, nowMs) {
    var list = getActiveAuras(nowMs);
    for (var i = 0; i < list.length; i++) {
      if (list[i].slot === slot) return list[i];
    }
    return null;
  }

  // 统一工坊成品上报适配器（供香囊/蛋糕/饮品/糖葫芦/烤串桥接 3 行调用）
  function reportCraftFinished(workshopType, record) {
    var preset = WORKSHOP_PRESETS[workshopType];
    if (!preset) return null;
    var r = record || {};
    var itemName = String(r.itemName || r.cakeName || r.title || r.name || (preset.sourceLabel + "新作")).trim().slice(0, 28);
    var desc = String(r.desc || r.cakeDesc || r.summary || "").trim().slice(0, 80);
    var mode = String(r.mode || "self");
    var charId = (r.charId !== undefined && r.charId !== null && String(r.charId) !== "local_master") ? String(r.charId) : "";
    var charName = (r.charName && r.charName !== "自制") ? String(r.charName).slice(0, 20) : "";

    var note0 = desc;
    if (!note0) {
      if (workshopType === "sachet") note0 = "腰间衣襟间隐约透出《" + itemName + "》的草木幽香";
      else if (workshopType === "soap") note0 = "刚用《" + itemName + "》净手沐浴，周身透出温润洁净的皂香";
      else if (workshopType === "cake") note0 = "周身沾着刚品尝完《" + itemName + "》的焙烤奶油甜香";
      else if (workshopType === "drink") note0 = "手边留着《" + itemName + "》的茶香与果韵回甘";
      else if (workshopType === "tanghulu") note0 = "带着刚吃过《" + itemName + "》的脆焦糖与鲜果酸甜香";
      else if (workshopType === "skewer") note0 = "衣袖间沾着刚撸完《" + itemName + "》的炭火孜然烟火气";
    }
    var customNotes = Array.isArray(r.notes) && r.notes.length >= 3 ? r.notes : null;
    var note1 = customNotes ? String(customNotes[1] || "").trim().slice(0, 80) : (desc ? ("仍留着淡淡的" + desc.slice(0, 36)) : ("仍有《" + itemName + "》的余韵萦绕"));
    var note2 = customNotes ? String(customNotes[2] || "").trim().slice(0, 80) : ("周身只余一丝极淡的《" + itemName + "》尾韵");
    if (customNotes && customNotes[0]) note0 = String(customNotes[0]).trim().slice(0, 80);

    return setAura(preset.slot, {
      source: workshopType,
      sourceLabel: preset.sourceLabel,
      itemName: itemName,
      stages: preset.stages,
      stageLabels: preset.stageLabels,
      notes: [note0, note1, note2],
      ingredients: Array.isArray(r.ingredients) ? r.ingredients : [],
      craftedByCharId: charId,
      craftedByCharName: charName,
      craftMode: mode
    });
  }

  function formatSingleAuraLine(snap, isCreator, isPrimary) {
    var slotPrefix = snap.slot === "perfume"
      ? "腕间香水"
      : (snap.slot === "sachet"
        ? "衣襟香囊"
        : (snap.slot === "soap" ? "沐浴皂香" : "刚享用的" + snap.sourceLabel));
    var ownerPhrase = "";
    if (isCreator) {
      if (snap.craftMode === "user_make_char_eat") {
        ownerPhrase = snap.slot === "soap" ? "（对方刚亲手制给你品香的）" : "（对方刚亲手做给你尝的）";
      } else {
        ownerPhrase = "（你亲手为其所制）";
      }
    }
    var noteText = snap.note ? ("：" + snap.note.slice(0, isPrimary ? 34 : 20)) : "";
    return "- " + slotPrefix + "《" + snap.itemName + "》" + ownerPhrase + "【" + snap.stage + "】" + noteText;
  }

  function buildPromptBlock(chatData, opts) {
    try {
      var now = (opts && typeof opts.nowMs === "number") ? opts.nowMs : Date.now();
      var dryRun = Boolean(opts && opts.dryRun);
      var active = getActiveAuras(now);
      if (!active.length) return "";

      var chatId = (chatData && chatData.id !== undefined && chatData.id !== null) ? String(chatData.id) : "__default__";
      var store = readStore();
      var dirty = false;
      var eligible = [];

      for (var i = 0; i < active.length; i++) {
        var snap = active[i];
        var rawRec = store[snap.slot];
        if (!rawRec) continue;
        var map = (rawRec.mentionedByChat && typeof rawRec.mentionedByChat === "object") ? rawRec.mentionedByChat : {};
        var tracker = map[chatId];
        var onCooldown = Boolean(
          tracker &&
          tracker.stage === snap.stage &&
          Number(tracker.count || 0) >= 2 &&
          (now - Number(tracker.lastAt || 0)) < COOLDOWN_MS
        );
        if (onCooldown) continue;
        eligible.push(snap);
        if (eligible.length >= 2) break;
      }

      if (!eligible.length) return "";

      var header = "【此刻随身感官氛围（低优先级，仅顺带自然提及一处，勿生硬播报，勿泄露他人来源）】";
      var lines = [header];
      var usedChars = header.length;

      for (var j = 0; j < eligible.length; j++) {
        var item = eligible[j];
        var isCreator = Boolean(item.craftedByCharId && chatId !== "__default__" && String(item.craftedByCharId) === chatId);
        var line = formatSingleAuraLine(item, isCreator, j === 0);
        if (j > 0 && (usedChars + line.length + 1) > MAX_PROMPT_CHARS) break;
        if (usedChars + line.length + 1 > MAX_PROMPT_CHARS) {
          line = line.slice(0, Math.max(24, MAX_PROMPT_CHARS - usedChars - 2)) + "…";
        }
        lines.push(line);
        usedChars += line.length + 1;

        if (!dryRun && store[item.slot]) {
          var m = store[item.slot].mentionedByChat || {};
          var prevT = m[chatId];
          if (prevT && prevT.stage === item.stage) {
            prevT.count = Number(prevT.count || 0) + 1;
            prevT.lastAt = now;
          } else {
            m[chatId] = { stage: item.stage, count: 1, lastAt: now };
          }
          store[item.slot].mentionedByChat = trimChatTrackers(m);
          dirty = true;
        }
      }

      if (dirty) writeStore(store);
      return lines.length > 1 ? ("\n" + lines.join("\n")) : "";
    } catch (_) {
      return "";
    }
  }

  global.HanWorkshopAuraEngine = {
    version: "1.0.0",
    VALID_SLOTS: VALID_SLOTS,
    WORKSHOP_PRESETS: WORKSHOP_PRESETS,
    setAura: setAura,
    clearAura: clearAura,
    clearAllAuras: clearAllAuras,
    getActiveAuras: getActiveAuras,
    getSlotSnapshot: getSlotSnapshot,
    reportCraftFinished: reportCraftFinished,
    buildPromptBlock: buildPromptBlock
  };
})(typeof window !== "undefined" ? window : globalThis);

