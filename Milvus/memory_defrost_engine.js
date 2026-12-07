/**
 * Milvus/memory_defrost_engine.js
 * 「传讯 · 记忆胶囊：渐进解冻与分级权重」独立模块化引擎
 *
 * 架构红线：
 * 1. 独立模块化引擎（Milvus/app.min.js 0 行改动，Milvus/companion_memory_engine.js 仅做轻量埋点）；100% 零 Emoji（手绘极简矢量 SVG）
 * 2. 100% 纯前端原创实现（零后端依赖、零 AGPL 源码复用），完全兼容现有 milvus_companion_mem_idb 旧胶囊数据
 * 3. 四大核心能力：
 *    - P1–P5 五级优先级权重体系 + 时间缓降（置顶旧胶囊自动映射 P1，普通旧胶囊自动映射 P3）
 *    - 按角色隔离的渐进式解冻曲线（第1轮稳核心 P1–P2 / 第2轮聚焦话题 / 第3轮+全量，5分钟闲置归零，显式追问词实时穿透）
 *    - 新旧胶囊冲突检测与软降权（将过时旧胶囊降为 P5 冷置而非物理删除，pinned 绝对免降权，自动联动副 API routeScope: "memory_capsule"）
 *    - 记忆健康统计看板 + 向量维度校验 + 可中断分批重算 Embedding
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(root);
  } else {
    root.MemoryDefrostEngine = factory(root);
  }
})(typeof window !== "undefined" ? window : globalThis, function (global) {
  "use strict";

  var VERSION = "1.0.0";
  var PREFS_KEY = "milvus_memory_defrost_prefs_v1";
  var EXPLICIT_RECALL_RE = /还记得|记不记得|上次|之前说过|那时候|以前|那次|答应过|约定|忘了吗|提过|说过/i;

  var PRIORITY_META = {
    1: { id: 1, tag: "P1", label: "核心底线", weight: 1.35, color: "#9B2C2C", bg: "#FCEAEA", desc: "核心身份、关系底线、置顶记忆（永不衰减）" },
    2: { id: 2, tag: "P2", label: "重要偏好", weight: 1.18, color: "#8C541E", bg: "#FBF1E3", desc: "稳定习惯、喜好忌口、重要承诺（永不衰减）" },
    3: { id: 3, tag: "P3", label: "一般记忆", weight: 1.00, color: "#3E6342", bg: "#EBF4EC", desc: "常规日常事件与互动经历（默认分级）" },
    4: { id: 4, tag: "P4", label: "临时次要", weight: 0.78, color: "#546E7A", bg: "#EDF2F4", desc: "一次性琐事、短期状态" },
    5: { id: 5, tag: "P5", label: "过时冷置", weight: 0.35, color: "#7D756C", bg: "#F2EFEA", desc: "已被新记忆替代或过时内容（仅追问时浮现）" }
  };

  // 按 charId 隔离的内存会话解冻状态：{ [charId]: { stage: number, lastTs: number } }
  var _sessionMap = {};
  var _regenAbortFlag = false;
  var _styleInjected = false;
  var _modalEl = null;

  // ==================== 1. 偏好配置与工具 ====================

  function escHtml(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function loadPrefs() {
    var def = {
      defrostEnabled: true,
      resetMinutes: 5,
      autoReconcileConflicts: true
    };
    try {
      var raw = global.localStorage && global.localStorage.getItem(PREFS_KEY);
      if (!raw) return def;
      var p = JSON.parse(raw);
      if (!p || typeof p !== "object") return def;
      return {
        defrostEnabled: p.defrostEnabled !== false,
        resetMinutes: Math.max(1, Math.min(60, Number(p.resetMinutes) || 5)),
        autoReconcileConflicts: p.autoReconcileConflicts !== false
      };
    } catch (_) {
      return def;
    }
  }

  function savePrefs(patch) {
    var next = Object.assign(loadPrefs(), patch || {});
    try {
      if (global.localStorage) {
        global.localStorage.setItem(PREFS_KEY, JSON.stringify(next));
      }
    } catch (_) {}
    return next;
  }

  // ==================== 2. P1–P5 无损兼容规范化与加权打分 ====================

  function normalizePriority(item) {
    if (!item || typeof item !== "object") return 3;
    if (item.pinned === true) return 1;
    var p = Math.round(Number(item.priority));
    if (isFinite(p) && p >= 1 && p <= 5) return p;
    return 3;
  }

  function getPriorityMeta(priorityOrItem) {
    var p = (typeof priorityOrItem === "object" && priorityOrItem !== null)
      ? normalizePriority(priorityOrItem)
      : Math.max(1, Math.min(5, Math.round(Number(priorityOrItem)) || 3));
    return PRIORITY_META[p] || PRIORITY_META[3];
  }

  function safeCosineSimilarity(a, b) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length === 0 || a.length !== b.length) return 0;
    var dot = 0, na = 0, nb = 0;
    for (var i = 0; i < a.length; i++) {
      var x = Number(a[i]) || 0;
      var y = Number(b[i]) || 0;
      dot += x * y;
      na += x * x;
      nb += y * y;
    }
    if (na <= 0 || nb <= 0) return 0;
    return Math.max(0, Math.min(1, dot / (Math.sqrt(na) * Math.sqrt(nb))));
  }

  function computeBigramScore(query, doc) {
    var clean = function (s) { return String(s || "").toLowerCase().replace(/[\s\p{P}\p{S}]+/gu, ""); };
    var a = clean(query);
    var b = clean(doc);
    if (!a || !b) return 0;
    if (a.length < 2 || b.length < 2) return b.indexOf(a) >= 0 ? 0.5 : 0;
    var setA = {};
    var countA = 0;
    for (var i = 0; i < a.length - 1; i++) {
      var g = a.slice(i, i + 2);
      if (!setA[g]) { setA[g] = true; countA++; }
    }
    var hit = 0;
    var seenB = {};
    for (var j = 0; j < b.length - 1; j++) {
      var bg = b.slice(j, j + 2);
      if (setA[bg] && !seenB[bg]) { seenB[bg] = true; hit++; }
    }
    return countA > 0 ? Math.min(1, hit / countA) : 0;
  }

  function computeTimeDecay(item, nowTs) {
    var p = normalizePriority(item);
    // P1 核心底线与 P2 重要偏好永不时间衰减
    if (p <= 2) return 1.0;
    var ts = Number(item && (item.updatedAt || item.createdAt || item.timestamp)) || 0;
    if (!ts) return 0.92;
    var days = Math.max(0, ((nowTs || Date.now()) - ts) / 86400000);
    // 60 天内平滑缓降至下限 0.65
    var decay = 1 - Math.min(0.35, (days / 180) * 0.35);
    return Math.max(0.65, decay);
  }

  function computeWeightedScore(item, opts) {
    var o = opts || {};
    var text = String((item && (item.content || item.summary || item.text)) || "");
    var semSim = 0;
    if (Array.isArray(o.queryEmbedding) && Array.isArray(item && item.embedding) && o.queryEmbedding.length === item.embedding.length) {
      semSim = safeCosineSimilarity(o.queryEmbedding, item.embedding);
    }
    var bgSim = o.query ? computeBigramScore(o.query, text) : 0;
    var baseSim = semSim > 0 ? (0.65 * semSim + 0.35 * bgSim) : (bgSim > 0 ? bgSim : 0.08);
    var pMeta = getPriorityMeta(item);
    var weight = (o.explicitRecall && pMeta.id === 5) ? 1.0 : pMeta.weight;
    var decay = computeTimeDecay(item, o.nowTs);
    return baseSim * weight * decay;
  }

  // ==================== 3. 渐进式解冻调度器（Progressive Injection） ====================

  function isExplicitRecallQuery(queryText) {
    return EXPLICIT_RECALL_RE.test(String(queryText || ""));
  }

  function getDefrostStage(charId, nowTs) {
    var cid = String(charId || "default");
    var prefs = loadPrefs();
    var now = nowTs || Date.now();
    var rec = _sessionMap[cid];
    var resetMs = (prefs.resetMinutes || 5) * 60 * 1000;
    if (!rec || (now - rec.lastTs) > resetMs) {
      rec = { stage: 0, lastTs: now };
      _sessionMap[cid] = rec;
    }
    return rec;
  }

  function resetDefrostSession(charId) {
    if (charId !== undefined && charId !== null) {
      delete _sessionMap[String(charId)];
    } else {
      _sessionMap = {};
    }
  }

  /**
   * 对候选胶囊/日总结应用渐进式解冻调度与 P1–P5 加权排序：
   * - Stage 1（首轮破冰）：仅解冻核心 P1–P2（上限 3 条），避免开场灌满上下文
   * - Stage 2（聚焦话题）：按相关性精准取 2 条（P1–P4）
   * - Stage 3+（深聊全量）：开放完整预算（默认 4 条），仍抑制 P5 过时项
   * - 显式追问（“还记得/上次/之前说过...”）：直接穿透解冻，全量检索（含 P5）
   */
  function applyDefrostSchedule(opts) {
    var o = opts || {};
    var charId = String(o.charId || "default");
    var candidates = Array.isArray(o.candidates) ? o.candidates.slice() : [];
    var query = String(o.query || "");
    var now = o.nowTs || Date.now();
    var maxResults = Math.max(1, Number(o.maxResults) || 4);
    var prefs = loadPrefs();

    if (!candidates.length) {
      return { stage: 0, bypassed: false, selected: [], totalCandidates: 0 };
    }

    var explicitRecall = isExplicitRecallQuery(query);
    var scored = candidates.map(function (item) {
      return {
        item: item,
        priority: normalizePriority(item),
        score: computeWeightedScore(item, { query: query, queryEmbedding: o.queryEmbedding, nowTs: now, explicitRecall: explicitRecall })
      };
    });
    scored.sort(function (a, b) {
      if (b.score !== a.score) return b.score - a.score;
      return a.priority - b.priority;
    });

    if (!prefs.defrostEnabled || explicitRecall) {
      var fullList = scored
        .filter(function (x) { return explicitRecall || x.priority < 5; })
        .slice(0, maxResults)
        .map(function (x) { return x.item; });
      return {
        stage: explicitRecall ? 3 : 0,
        bypassed: explicitRecall,
        selected: fullList,
        totalCandidates: candidates.length
      };
    }

    var sess = getDefrostStage(charId, now);
    sess.stage = Math.min(3, sess.stage + 1);
    sess.lastTs = now;

    var chosen = [];
    if (sess.stage === 1) {
      // 第 1 轮：优先解冻 P1–P2 核心记忆（上限 3 条）；若无 P1–P2 则温和补 1 条最高分 P3
      var coreOnly = scored.filter(function (x) { return x.priority <= 2; }).slice(0, Math.min(3, maxResults));
      if (coreOnly.length > 0) {
        chosen = coreOnly.map(function (x) { return x.item; });
      } else {
        var topP3 = scored.filter(function (x) { return x.priority === 3; }).slice(0, 1);
        chosen = topP3.map(function (x) { return x.item; });
      }
    } else if (sess.stage === 2) {
      // 第 2 轮：聚焦当前话题，精准解冻 2 条 P1–P4 高相关记忆
      chosen = scored
        .filter(function (x) { return x.priority <= 4; })
        .slice(0, Math.min(2, maxResults))
        .map(function (x) { return x.item; });
    } else {
      // 第 3 轮及以上：完整解冻（抑制 P5 过时项）
      chosen = scored
        .filter(function (x) { return x.priority <= 4; })
        .slice(0, maxResults)
        .map(function (x) { return x.item; });
    }

    return {
      stage: sess.stage,
      bypassed: false,
      selected: chosen,
      totalCandidates: candidates.length
    };
  }

  // ==================== 4. 冲突检测与过时软降权（P5） ====================

  async function reconcileConflicts(newCapsule, existingCapsules, opts) {
    var prefs = loadPrefs();
    var o = opts || {};
    if (!prefs.autoReconcileConflicts || !newCapsule || !Array.isArray(existingCapsules) || !existingCapsules.length) {
      return { demotedIds: [], checkedCount: 0 };
    }
    var newText = String(newCapsule.content || newCapsule.summary || "").trim();
    if (!newText) return { demotedIds: [], checkedCount: 0 };

    // 仅检测未置顶且尚未冷置（priority < 5）的历史胶囊
    var pool = existingCapsules.filter(function (c) {
      if (!c || c.id === newCapsule.id) return false;
      if (c.pinned === true) return false; // 置顶记忆绝对免降权
      if (normalizePriority(c) >= 5) return false;
      var txt = String(c.content || c.summary || "").trim();
      if (!txt) return false;
      var sim = (Array.isArray(newCapsule.embedding) && Array.isArray(c.embedding) && newCapsule.embedding.length === c.embedding.length)
        ? safeCosineSimilarity(newCapsule.embedding, c.embedding)
        : 0;
      var bg = computeBigramScore(newText, txt);
      return sim >= 0.72 || bg >= 0.10;
    }).slice(0, 6);

    if (!pool.length) return { demotedIds: [], checkedCount: 0 };

    var listText = pool.map(function (c, i) {
      return (i + 1) + ". [ID:" + c.id + "] " + String(c.content || c.summary || "").slice(0, 120);
    }).join("\n");

    var messages = [
      {
        role: "system",
        content: "你是记忆冲突审校器。请判断「新记忆」是否更新、推翻或完全涵盖了「旧记忆列表」中的某几条。只输出纯 JSON：{\"supersededIds\":[\"旧记忆ID\"]}；若无冲突或只是补充，输出 {\"supersededIds\":[]}。"
      },
      {
        role: "user",
        content: "【新记忆】\n" + newText + "\n\n【旧记忆列表】\n" + listText
      }
    ];

    var rawReply = "";
    try {
      if (typeof o.customJudgeFn === "function") {
        rawReply = await o.customJudgeFn(messages);
      } else if (global.SecondaryApiEngine && typeof global.SecondaryApiEngine.tryDirectCompletion === "function") {
        var sub = await global.SecondaryApiEngine.tryDirectCompletion("memory_capsule", messages, { temperature: 0.1, max_tokens: 120 });
        if (sub && sub.ok && sub.content) rawReply = sub.content;
      }
      if (!rawReply && typeof global.sendToLLM === "function") {
        rawReply = await new Promise(function (resolve) {
          global.sendToLLM(
            messages,
            { temperature: 0.1, max_tokens: 120, disableMCP: true, routeScope: "memory_capsule" },
            function (r) { resolve(String(r || "")); },
            function () { resolve(""); }
          );
        });
      }
    } catch (_) {
      return { demotedIds: [], checkedCount: pool.length };
    }

    var demotedIds = [];
    try {
      var cleaned = String(rawReply || "").replace(/```(?:json)?|```/gi, "").trim();
      var fb = cleaned.indexOf("{"), lb = cleaned.lastIndexOf("}");
      var parsed = JSON.parse(fb >= 0 && lb > fb ? cleaned.slice(fb, lb + 1) : cleaned);
      var ids = Array.isArray(parsed && parsed.supersededIds) ? parsed.supersededIds : [];
      var validSet = {};
      pool.forEach(function (c) { validSet[String(c.id)] = c; });
      for (var k = 0; k < ids.length; k++) {
        var target = validSet[String(ids[k])];
        if (!target || target.pinned === true) continue;
        target.priority = 5;
        target.supersededBy = newCapsule.id;
        target.updatedAt = Date.now();
        if (typeof o.onUpdateCapsule === "function") {
          await o.onUpdateCapsule(target);
        }
        demotedIds.push(target.id);
      }
    } catch (_) {}

    return { demotedIds: demotedIds, checkedCount: pool.length };
  }

  // ==================== 5. 记忆健康统计与一键重算向量 ====================

  function computeMemoryHealth(capsules, currentEmbedModel) {
    var list = Array.isArray(capsules) ? capsules : [];
    var counts = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    var hasEmbed = 0;
    var missingEmbed = 0;
    var mismatchModel = 0;
    var curModel = String(currentEmbedModel || "").trim();

    list.forEach(function (c) {
      if (!c) return;
      var p = normalizePriority(c);
      counts[p] = (counts[p] || 0) + 1;
      var okVec = Array.isArray(c.embedding) && c.embedding.length > 0;
      if (okVec) {
        hasEmbed++;
        if (curModel && c.embedModel && c.embedModel !== curModel) mismatchModel++;
      } else {
        missingEmbed++;
      }
    });

    return {
      total: list.length,
      counts: counts,
      hasEmbed: hasEmbed,
      missingEmbed: missingEmbed,
      mismatchModel: mismatchModel,
      needReEmbed: missingEmbed + mismatchModel,
      coveragePct: list.length > 0 ? Math.round((hasEmbed / list.length) * 100) : 100
    };
  }

  function cancelRegenerate() {
    _regenAbortFlag = true;
  }

  async function regenerateEmbeddings(capsules, opts) {
    var o = opts || {};
    var list = Array.isArray(capsules) ? capsules : [];
    var computeFn = o.computeEmbedding;
    var saveFn = o.saveCapsule;
    var forceAll = Boolean(o.forceAll);
    var curModel = String(o.currentEmbedModel || "").trim();
    var delayMs = typeof o.delayMs === "number" ? o.delayMs : 280;

    if (typeof computeFn !== "function" || typeof saveFn !== "function") {
      throw new Error("缺少向量计算或保存回调");
    }

    var targets = list.filter(function (c) {
      if (!c) return false;
      var txt = String(c.content || c.summary || "").trim();
      if (!txt) return false;
      if (forceAll) return true;
      var okVec = Array.isArray(c.embedding) && c.embedding.length > 0;
      if (!okVec) return true;
      if (curModel && c.embedModel && c.embedModel !== curModel) return true;
      return false;
    });

    _regenAbortFlag = false;
    var done = 0, updated = 0, failed = 0;
    for (var i = 0; i < targets.length; i++) {
      if (_regenAbortFlag) break;
      var cap = targets[i];
      try {
        var vec = await computeFn(String(cap.content || cap.summary || ""));
        if (Array.isArray(vec) && vec.length > 0) {
          cap.embedding = vec;
          if (curModel) cap.embedModel = curModel;
          cap.updatedAt = Date.now();
          await saveFn(cap);
          updated++;
        } else {
          failed++;
        }
      } catch (_) {
        failed++;
      }
      done++;
      if (typeof o.onProgress === "function") {
        o.onProgress({ done: done, total: targets.length, updated: updated, failed: failed, aborted: _regenAbortFlag });
      }
      if (delayMs > 0 && i < targets.length - 1 && !_regenAbortFlag) {
        await new Promise(function (r) { setTimeout(r, delayMs); });
      }
    }

    return { total: targets.length, done: done, updated: updated, failed: failed, aborted: _regenAbortFlag };
  }

  // ==================== 6. 零 Emoji 手绘 SVG「记忆健康与解冻面板」UI ====================

  var SVG = {
    close: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M18 6L6 18M6 6l12 12"/></svg>',
    layers: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 3 2 8.5 12 14 22 8.5 12 3"/><polyline points="2 13.5 12 19 22 13.5"/></svg>',
    refresh: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-2.64-6.36"/><polyline points="21 3 21 9 15 9"/></svg>',
    stop: '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><rect x="6" y="6" width="12" height="12" rx="2"/></svg>'
  };

  function injectStyles() {
    if (_styleInjected || typeof document === "undefined") return;
    _styleInjected = true;
    var css = [
      ".han-defrost-overlay{position:fixed;inset:0;z-index:100210;background:rgba(28,23,19,0.54);backdrop-filter:blur(4px);display:none;flex-direction:column;justify-content:flex-end;font-family:-apple-system,BlinkMacSystemFont,'PingFang SC','Microsoft YaHei',sans-serif;color:#3E3730;}",
      ".han-defrost-overlay.open{display:flex;}",
      ".han-defrost-sheet{width:100%;max-height:82vh;background:#FAF7F2;border-top-left-radius:22px;border-top-right-radius:22px;display:flex;flex-direction:column;overflow:hidden;border-top:1px solid #E5DAC8;box-shadow:0 -12px 32px rgba(0,0,0,0.24);}",
      ".han-defrost-head{display:flex;align-items:center;justify-content:space-between;padding:14px 16px;background:#FDFCF8;border-bottom:1px solid #EAE3D7;}",
      ".han-defrost-body{flex:1;overflow-y:auto;padding:14px 16px 28px;display:flex;flex-direction:column;gap:12px;}",
      ".han-defrost-card{background:#FFF;border:1px solid #EAE2D5;border-radius:14px;padding:12px 14px;}",
      ".han-defrost-row{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:6px 0;}",
      ".han-defrost-row + .han-defrost-row{border-top:1px solid #F3EEE6;}",
      ".han-defrost-bars{display:grid;grid-template-columns:repeat(5,1fr);gap:6px;margin-top:8px;}",
      ".han-defrost-bar-item{border-radius:10px;padding:7px 4px;text-align:center;border:1px solid rgba(0,0,0,0.05);}",
      ".han-defrost-btn{display:inline-flex;align-items:center;justify-content:center;gap:5px;padding:7px 12px;border-radius:10px;border:1px solid #D8CEBD;background:#FFF;color:#4A4237;font-size:12px;font-weight:700;cursor:pointer;}",
      ".han-defrost-btn.primary{background:#4E7E6E;border-color:#4E7E6E;color:#FFF;}",
      ".han-defrost-btn.danger{background:#FEF2F2;border-color:#FECACA;color:#C53030;}",
      ".han-defrost-btn:disabled{opacity:0.55;cursor:not-allowed;}",
      ".han-defrost-pbtn{padding:2px 7px;border-radius:8px;font-size:10.5px;font-weight:700;border:1px solid transparent;cursor:pointer;}",
      ".han-defrost-cap-item{padding:9px 0;border-top:1px dashed #ECE5D8;display:flex;flex-direction:column;gap:5px;}"
    ].join("\n");
    var st = document.createElement("style");
    st.id = "han-memory-defrost-style";
    st.textContent = css;
    document.head.appendChild(st);
  }

  function closeHealthModal() {
    _regenAbortFlag = true;
    if (_modalEl) {
      _modalEl.classList.remove("open");
      _modalEl.innerHTML = "";
    }
  }

  async function openHealthModal(opts) {
    if (typeof document === "undefined" || !document.body) return;
    injectStyles();
    var o = opts || {};
    var charId = String(o.charId || "");
    var charName = String(o.charName || "名士");
    var getCapsulesFn = o.getCapsules;
    var saveCapsuleFn = o.saveCapsule;
    var computeEmbedFn = o.computeEmbedding;
    var currentEmbedModel = String(o.currentEmbedModel || "");

    if (!_modalEl || !document.body.contains(_modalEl)) {
      _modalEl = document.createElement("div");
      _modalEl.className = "han-defrost-overlay";
      _modalEl.onclick = function (e) { if (e.target === _modalEl) closeHealthModal(); };
      document.body.appendChild(_modalEl);
    }

    var isRegenerating = false;
    var progressText = "";

    async function render() {
      var prefs = loadPrefs();
      var capsules = typeof getCapsulesFn === "function" ? (await getCapsulesFn(charId)) : [];
      var health = computeMemoryHealth(capsules, currentEmbedModel);

      var barsHtml = [1, 2, 3, 4, 5].map(function (p) {
        var meta = PRIORITY_META[p];
        return '<div class="han-defrost-bar-item" style="background:' + meta.bg + ';color:' + meta.color + ';">' +
          '<div style="font-size:11px;font-weight:800;">' + meta.tag + "</div>" +
          '<div style="font-size:15px;font-weight:800;margin:2px 0;">' + (health.counts[p] || 0) + "</div>" +
          '<div style="font-size:9.5px;opacity:0.85;">' + meta.label + "</div>" +
        "</div>";
      }).join("");

      var capRowsHtml = capsules.length
        ? capsules.slice(0, 30).map(function (c) {
            var curP = normalizePriority(c);
            var btns = [1, 2, 3, 4, 5].map(function (p) {
              var m = PRIORITY_META[p];
              var act = p === curP;
              return '<button type="button" class="han-defrost-pbtn" data-cid="' + escHtml(c.id) + '" data-p="' + p + '" style="background:' + (act ? m.color : m.bg) + ';color:' + (act ? "#FFF" : m.color) + ';border-color:' + (act ? m.color : "transparent") + ';">' + m.tag + "</button>";
            }).join("");
            return '<div class="han-defrost-cap-item">' +
              '<div style="font-size:12px;color:#463E35;line-height:1.5;">' + escHtml(String(c.content || c.summary || "").slice(0, 110)) + "</div>" +
              '<div style="display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap;">' +
                '<span style="font-size:10.5px;color:#8D8274;">' + (c.pinned ? "已置顶 · " : "") + (c.supersededBy ? "已被新记忆替代 · " : "") + (Array.isArray(c.embedding) && c.embedding.length ? "已向量化" : "待向量化") + "</span>" +
                '<div style="display:flex;gap:4px;">' + btns + "</div>" +
              "</div>" +
            "</div>";
          }).join("")
        : '<div style="font-size:12px;color:#948A7D;text-align:center;padding:18px 0;">该名士暂无记忆胶囊</div>';

      _modalEl.innerHTML =
        '<div class="han-defrost-sheet">' +
          '<div class="han-defrost-head">' +
            '<div style="display:flex;align-items:center;gap:8px;">' +
              '<span style="color:#4E7E6E;display:inline-flex;">' + SVG.layers + "</span>" +
              '<div><div style="font-size:15px;font-weight:700;">' + escHtml(charName) + ' · 记忆解冻与健康</div><div style="font-size:11px;color:#877C6E;">P1–P5 分级权重 · 渐进解冻曲线 · 向量重算</div></div>' +
            "</div>" +
            '<button type="button" id="hdCloseBtn" style="width:30px;height:30px;border-radius:50%;border:1px solid #E2D9C9;background:#FFF;color:#5A5247;display:inline-flex;align-items:center;justify-content:center;cursor:pointer;">' + SVG.close + "</button>" +
          "</div>" +
          '<div class="han-defrost-body">' +
            '<div class="han-defrost-card">' +
              '<div style="font-size:12.5px;font-weight:700;color:#463E35;display:flex;justify-content:space-between;"><span>记忆分级分布（共 ' + health.total + ' 条）</span><span style="color:#4E7E6E;">向量覆盖率 ' + health.coveragePct + "%</span></div>" +
              '<div class="han-defrost-bars">' + barsHtml + "</div>" +
              '<div style="display:flex;gap:8px;margin-top:10px;align-items:center;flex-wrap:wrap;">' +
                '<button type="button" class="han-defrost-btn primary" id="hdRegenBtn" ' + (isRegenerating || typeof computeEmbedFn !== "function" ? "disabled" : "") + ">" + SVG.refresh + "<span>" + (isRegenerating ? "重算中..." : ("补全/重算向量" + (health.needReEmbed > 0 ? " (" + health.needReEmbed + ")" : ""))) + "</span></button>" +
                (isRegenerating ? '<button type="button" class="han-defrost-btn danger" id="hdStopBtn">' + SVG.stop + "<span>停止</span></button>" : "") +
                (progressText ? '<span style="font-size:11px;color:#6E6458;">' + escHtml(progressText) + "</span>" : "") +
              "</div>" +
            "</div>" +

            '<div class="han-defrost-card">' +
              '<div class="han-defrost-row" style="padding-top:0;">' +
                '<div><div style="font-size:13px;font-weight:700;">启用渐进式解冻曲线</div><div style="font-size:11px;color:#877C6E;">首轮仅给 P1–P2 核心记忆，第2轮聚焦话题，5分钟闲置重置（追问旧事自动穿透）</div></div>' +
                '<input type="checkbox" id="hdDefrostChk" ' + (prefs.defrostEnabled ? "checked" : "") + ' style="width:18px;height:18px;accent-color:#4E7E6E;cursor:pointer;" />' +
              "</div>" +
              '<div class="han-defrost-row" style="padding-bottom:0;">' +
                '<div><div style="font-size:13px;font-weight:700;">冲突记忆自动冷置（P5）</div><div style="font-size:11px;color:#877C6E;">新胶囊推翻旧偏好时自动将旧项降为 P5（绝不删原记录，置顶项免降权）</div></div>' +
                '<input type="checkbox" id="hdReconcileChk" ' + (prefs.autoReconcileConflicts ? "checked" : "") + ' style="width:18px;height:18px;accent-color:#4E7E6E;cursor:pointer;" />' +
              "</div>" +
            "</div>" +

            '<div class="han-defrost-card">' +
              '<div style="font-size:12.5px;font-weight:700;color:#463E35;margin-bottom:4px;">胶囊优先级微调（点击 P1–P5 即时生效）</div>' +
              capRowsHtml +
            "</div>" +
          "</div>" +
        "</div>";

      _modalEl.querySelector("#hdCloseBtn").onclick = closeHealthModal;
      _modalEl.querySelector("#hdDefrostChk").onchange = function (e) { savePrefs({ defrostEnabled: Boolean(e.target.checked) }); };
      _modalEl.querySelector("#hdReconcileChk").onchange = function (e) { savePrefs({ autoReconcileConflicts: Boolean(e.target.checked) }); };

      var regenBtn = _modalEl.querySelector("#hdRegenBtn");
      if (regenBtn && typeof computeEmbedFn === "function" && typeof saveCapsuleFn === "function") {
        regenBtn.onclick = async function () {
          if (isRegenerating) return;
          isRegenerating = true;
          progressText = "准备计算...";
          render();
          try {
            var res = await regenerateEmbeddings(capsules, {
              computeEmbedding: computeEmbedFn,
              saveCapsule: saveCapsuleFn,
              currentEmbedModel: currentEmbedModel,
              forceAll: health.needReEmbed === 0,
              onProgress: function (pg) {
                progressText = pg.done + "/" + pg.total + "（成功 " + pg.updated + "）";
                render();
              }
            });
            progressText = res.aborted ? ("已中断（完成 " + res.updated + " 条）") : ("完成：更新 " + res.updated + " 条" + (res.failed ? ("，跳过 " + res.failed + " 条") : ""));
          } catch (err) {
            progressText = "重算失败：" + ((err && err.message) || err);
          }
          isRegenerating = false;
          render();
          if (typeof o.onChanged === "function") o.onChanged();
        };
      }

      var stopBtn = _modalEl.querySelector("#hdStopBtn");
      if (stopBtn) stopBtn.onclick = function () { cancelRegenerate(); };

      _modalEl.querySelectorAll(".han-defrost-pbtn").forEach(function (btn) {
        btn.onclick = async function () {
          var cid = btn.getAttribute("data-cid");
          var nextP = Number(btn.getAttribute("data-p")) || 3;
          var target = capsules.find(function (x) { return String(x.id) === String(cid); });
          if (!target || typeof saveCapsuleFn !== "function") return;
          target.priority = nextP;
          target.pinned = nextP === 1;
          if (nextP < 5) delete target.supersededBy;
          target.updatedAt = Date.now();
          await saveCapsuleFn(target);
          render();
          if (typeof o.onChanged === "function") o.onChanged();
        };
      });
    }

    await render();
    _modalEl.classList.add("open");
  }

  return {
    version: VERSION,
    PRIORITY_META: PRIORITY_META,
    loadPrefs: loadPrefs,
    savePrefs: savePrefs,
    normalizePriority: normalizePriority,
    getPriorityMeta: getPriorityMeta,
    safeCosineSimilarity: safeCosineSimilarity,
    computeBigramScore: computeBigramScore,
    computeWeightedScore: computeWeightedScore,
    isExplicitRecallQuery: isExplicitRecallQuery,
    resetDefrostSession: resetDefrostSession,
    applyDefrostSchedule: applyDefrostSchedule,
    reconcileConflicts: reconcileConflicts,
    computeMemoryHealth: computeMemoryHealth,
    regenerateEmbeddings: regenerateEmbeddings,
    cancelRegenerate: cancelRegenerate,
    openHealthModal: openHealthModal,
    closeHealthModal: closeHealthModal
  };
});
