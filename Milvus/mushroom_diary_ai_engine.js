/**
 * 躬耕南阳 · 菌林培育 — 菌子日记 AI 创作、手绘圈点渲染与 IndexedDB 独立存储引擎
 * 独立挂载 window.MushroomDiaryAIEngine，零侵入宿主代码
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(root);
  } else {
    root.MushroomDiaryAIEngine = factory(root);
  }
})(typeof window !== "undefined" ? window : globalThis, function (global) {
  "use strict";

  var DB_NAME = "MilvusMushroomDiaryDB";
  var DB_VERSION = 1;
  var STORE_NAME = "diary_batches";

  var STAGE_LABEL = { s: "一阶小号", m: "二阶中号", l: "三阶菌王" };
  var RARITY_LABEL = { common: "凡品", rare: "良品", epic: "珍品", legendary: "绝品" };

  // ==================== 1. 独立 IndexedDB 持久化 ====================
  var _dbPromise = null;

  function openDiaryDB() {
    if (_dbPromise) return _dbPromise;
    _dbPromise = new Promise(function (resolve, reject) {
      if (!global.indexedDB) {
        reject(new Error("IDB_UNSUPPORTED"));
        return;
      }
      var req = global.indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = function (ev) {
        var db = ev.target.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          var store = db.createObjectStore(STORE_NAME, { keyPath: "id" });
          store.createIndex("createdAt", "createdAt", { unique: false });
        }
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error || new Error("IDB_OPEN_FAILED")); };
    });
    return _dbPromise;
  }

  async function saveBatch(batch) {
    if (!batch || !batch.id) return false;
    try {
      var db = await openDiaryDB();
      return await new Promise(function (resolve, reject) {
        var tx = db.transaction(STORE_NAME, "readwrite");
        tx.objectStore(STORE_NAME).put(batch);
        tx.oncomplete = function () { resolve(true); };
        tx.onerror = function () { reject(tx.error); };
      });
    } catch (e) {
      return false;
    }
  }

  async function listBatches() {
    try {
      var db = await openDiaryDB();
      return await new Promise(function (resolve, reject) {
        var tx = db.transaction(STORE_NAME, "readonly");
        var req = tx.objectStore(STORE_NAME).getAll();
        req.onsuccess = function () {
          var rows = Array.isArray(req.result) ? req.result : [];
          rows.sort(function (a, b) { return (b.createdAt || 0) - (a.createdAt || 0); });
          resolve(rows);
        };
        req.onerror = function () { reject(req.error); };
      });
    } catch (e) {
      return [];
    }
  }

  async function deleteBatch(id) {
    if (!id) return false;
    try {
      var db = await openDiaryDB();
      return await new Promise(function (resolve, reject) {
        var tx = db.transaction(STORE_NAME, "readwrite");
        tx.objectStore(STORE_NAME).delete(id);
        tx.oncomplete = function () { resolve(true); };
        tx.onerror = function () { reject(tx.error); };
      });
    } catch (e) {
      return false;
    }
  }

  // ==================== 2. 主手机 LLM API 解析 ====================
  function resolveLlmConfig() {
    var configs = [];
    var idx = 0;

    function tryReadFrom(win) {
      if (!win) return;
      try {
        if (configs.length === 0 && Array.isArray(win.api_configs) && win.api_configs.length > 0) {
          configs = win.api_configs;
          idx = Number(win.selected_api_config_index) || 0;
        }
        if (configs.length === 0 && win.localStorage) {
          var raw = win.localStorage.getItem("api_configs");
          if (raw) {
            var parsed = JSON.parse(raw);
            if (Array.isArray(parsed) && parsed.length > 0) configs = parsed;
          }
          var si = win.localStorage.getItem("selected_api_config_index");
          if (si !== null && si !== "") idx = parseInt(si, 10) || 0;
        }
      } catch (_) {}
    }

    tryReadFrom(global);
    if (configs.length === 0 && global.parent && global.parent !== global) {
      tryReadFrom(global.parent);
    }

    var cfg = configs[idx] || configs[0];
    if (!cfg || !cfg.url) return null;

    var base = String(cfg.url).trim().replace(/\/+$/, "");
    var endpoint = /\/chat\/completions$/i.test(base)
      ? base
      : cfg.type === "official"
      ? (/\/v1$/i.test(base) ? base + "/chat/completions" : base + "/v1/chat/completions")
      : (/\/v1$/i.test(base) ? base + "/chat/completions" : base + "/api/chat/completions");

    return {
      endpoint: endpoint,
      apiKey: cfg.apiKey || cfg.key || "",
      model: cfg.model || "gpt-4o-mini"
    };
  }

  // ==================== 3. 菌子详情与样本构建 ====================
  function getLore(speciesName, variantName, stage) {
    var stageIdx = stage === "l" ? 2 : (stage === "m" ? 1 : 0);
    if (global.MushroomDexUIEngine && typeof global.MushroomDexUIEngine.resolveMushroomLore === "function") {
      var res = global.MushroomDexUIEngine.resolveMushroomLore(speciesName, variantName, stageIdx, "");
      if (res && res.desc) return res.desc;
    }
    return "一株在南阳菌林里慢悠悠长大的可爱菌子。";
  }

  function buildCatalogLookup(speciesList) {
    var byName = {};
    var allEntries = [];
    var stages = ["s", "m", "l"];
    (speciesList || []).forEach(function (sp) {
      if (!sp || !Array.isArray(sp.variants)) return;
      sp.variants.forEach(function (v) {
        if (!v || !v.files) return;
        stages.forEach(function (st) {
          var file = v.files[st];
          if (!file) return;
          var displayName = file.replace(/\.png$/, "");
          var entry = {
            speciesId: sp.id,
            speciesName: sp.name,
            variantId: v.id,
            variantName: v.name || "",
            rarity: v.rarity || "common",
            stage: st,
            file: file,
            displayName: displayName,
            lore: getLore(sp.name, v.name || "", st)
          };
          byName[displayName] = entry;
          allEntries.push(entry);
        });
      });
    });
    return { byName: byName, allEntries: allEntries };
  }

  function shuffle(arr) {
    var copy = arr.slice();
    for (var i = copy.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = copy[i];
      copy[i] = copy[j];
      copy[j] = t;
    }
    return copy;
  }

  function pickBatchAuthors(species, unlockedSet) {
    if (!species || !Array.isArray(species.variants)) return [];
    var stages = ["s", "m", "l"];
    var byVariant = [];

    species.variants.forEach(function (v) {
      if (!v || !v.files) return;
      var grownInVariant = [];
      stages.forEach(function (st) {
        var file = v.files[st];
        if (file && unlockedSet.has(file)) {
          grownInVariant.push({
            speciesId: species.id,
            speciesName: species.name,
            variantId: v.id,
            variantName: v.name || "",
            rarity: v.rarity || "common",
            stage: st,
            file: file,
            displayName: file.replace(/\.png$/, ""),
            lore: getLore(species.name, v.name || "", st)
          });
        }
      });
      if (grownInVariant.length > 0) {
        byVariant.push(grownInVariant[Math.floor(Math.random() * grownInVariant.length)]);
      }
    });

    if (byVariant.length === 0) return [];
    var shuffled = shuffle(byVariant);
    var targetCount = Math.min(shuffled.length, 2 + Math.floor(Math.random() * 3)); // 2 ~ 4 篇
    return shuffled.slice(0, Math.max(1, targetCount));
  }

  function pickNeighborPool(speciesList, unlockedSet, excludeFiles) {
    var candidates = [];
    var stages = ["s", "m", "l"];
    (speciesList || []).forEach(function (sp) {
      if (!sp || !Array.isArray(sp.variants)) return;
      sp.variants.forEach(function (v) {
        if (!v || !v.files) return;
        stages.forEach(function (st) {
          var file = v.files[st];
          if (file && unlockedSet.has(file) && !excludeFiles.has(file)) {
            candidates.push({
              speciesName: sp.name,
              variantName: v.name || "",
              rarity: v.rarity || "common",
              stage: st,
              file: file,
              displayName: file.replace(/\.png$/, ""),
              lore: getLore(sp.name, v.name || "", st)
            });
          }
        });
      });
    });
    return shuffle(candidates).slice(0, 6);
  }

  function extractJsonPayload(rawText) {
    if (!rawText) return null;
    var cleaned = String(rawText).trim();
    var fenceMatch = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fenceMatch && fenceMatch[1]) cleaned = fenceMatch[1].trim();
    try {
      return JSON.parse(cleaned);
    } catch (_) {}
    var objMatch = cleaned.match(/\{[\s\S]*\}/);
    if (objMatch) {
      try { return JSON.parse(objMatch[0]); } catch (_) {}
    }
    var arrMatch = cleaned.match(/\[[\s\S]*\]/);
    if (arrMatch) {
      try { return { entries: JSON.parse(arrMatch[0]) }; } catch (_) {}
    }
    return null;
  }

  function formatDateLabel(ts) {
    var d = new Date(ts);
    var y = d.getFullYear();
    var m = String(d.getMonth() + 1).padStart(2, "0");
    var day = String(d.getDate()).padStart(2, "0");
    var hh = String(d.getHours()).padStart(2, "0");
    var mm = String(d.getMinutes()).padStart(2, "0");
    return y + "/" + m + "/" + day + " " + hh + ":" + mm;
  }

  async function generateBatch(opts) {
    var speciesList = Array.isArray(opts && opts.speciesList) ? opts.speciesList : [];
    var speciesId = opts && opts.speciesId;
    var unlockedFiles = Array.isArray(opts && opts.unlockedFiles) ? opts.unlockedFiles : [];
    var unlockedSet = new Set(unlockedFiles);

    var species = speciesList.find(function (s) { return s.id === speciesId; });
    if (!species) throw new Error("NO_SPECIES");

    var authors = pickBatchAuthors(species, unlockedSet);
    if (authors.length === 0) throw new Error("NO_GROWN_IN_SPECIES");

    var llm = resolveLlmConfig();
    if (!llm) throw new Error("NO_LLM_CONFIG");

    var excludeSet = new Set(authors.map(function (a) { return a.file; }));
    var neighbors = pickNeighborPool(speciesList, unlockedSet, excludeSet);

    var authorDesc = authors.map(function (a, i) {
      return (i + 1) + ". 名称：「" + a.displayName + "」｜体型：" + (STAGE_LABEL[a.stage] || "一阶小号")
        + "｜品级：" + (RARITY_LABEL[a.rarity] || "凡品")
        + "｜图鉴详情与外观设定：" + a.lore;
    }).join("\n");

    var neighborDesc = neighbors.length > 0
      ? neighbors.map(function (n) {
        return "- 「" + n.displayName + "」（" + (STAGE_LABEL[n.stage] || "") + "）：" + n.lore;
      }).join("\n")
      : "（今日菌林很安静，可只写自己的小事或对泥土、露水、阳光、主公的观察）";

    var systemPrompt = [
      "你是《如鸢·躬耕南阳》菌林里一群刚刚学会写日记的小蘑菇。",
      "写作要求：",
      "1. 【孩童心智 + 活人感】：每只菌子的心智像 6~8 岁小孩——天真、爱胡思乱想、爱记小仇又容易被露水/太阳哄好，偶尔一本正经说出可爱的冷幽默（例如“一只小菌子开始了这场苦难人世的旅程”“菌的一生，如履薄冰……”），不要写成人鸡汤或AI套话，像真实随手涂写的小日记。",
      "2. 【紧扣设定与外观】：必须紧密结合每只菌子的名称、体型大小（小号奶声奶气、中号爱逞强、三阶菌王爱装大人）和图鉴详情里提到的颜色/性格/习性来写今天发生的小事。",
      "3. 【邻居互动（可选）】：可以根据性格自然提及候选邻居中的 0~2 只菌子（贴合对方的外观与详情），不要每篇都硬塞；如果提到某只邻居菌子，请用 [[m:完整菌子名称]] 包裹（例如 [[m:小号萌萌猫爪菌]]）。",
      "4. 【手绘蜡笔圈点】：像小孩用红蜡笔在日记本上圈圈点点一样，每篇自然穿插 2~4 处手绘标记：",
      "   - 波浪下划线：[[u:重点词]]",
      "   - 椭圆圈出来：[[o:关键词]]",
      "   - 行尾小涂鸦（整篇放 1~2 个即可）：[[d:face]]（小菌子脸）、[[d:star]]（小星星）、[[d:bubble]]（小气泡）、[[d:sprout]]（小嫩芽）",
      "5. 【字数不限】：按每只菌子的性格自由发挥，高冷的可以短小嘴硬，话痨的可以多写几行，自然换行分段。",
      "6. 【严格 JSON 输出】：只输出一个 JSON 对象，不要附加任何解释或代码块，格式为：",
      '{"entries":[{"name":"严格与上方作者名称一致","body":"日记正文（用\\n换行）"}]}'
    ].join("\n");

    var userPrompt = [
      "请为以下 " + authors.length + " 只「" + species.name + "」家族的不同细分菌子，各自写一篇今天的日记：",
      authorDesc,
      "",
      "今日菌林里的其他邻居菌子（可选互动，提及请参考其外观与详情）：",
      neighborDesc
    ].join("\n");

    var controller = typeof AbortController !== "undefined" ? new AbortController() : null;
    var timer = controller ? setTimeout(function () { controller.abort(); }, 45000) : null;

    var headers = { "Content-Type": "application/json" };
    if (llm.apiKey) headers.Authorization = "Bearer " + llm.apiKey;

    var resp;
    try {
      resp = await fetch(llm.endpoint, {
        method: "POST",
        headers: headers,
        signal: controller ? controller.signal : undefined,
        body: JSON.stringify({
          model: llm.model,
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: userPrompt }
          ],
          temperature: 0.92,
          max_tokens: 2600
        })
      });
    } finally {
      if (timer) clearTimeout(timer);
    }

    if (!resp.ok) {
      throw new Error("LLM_HTTP_" + resp.status);
    }
    var json = await resp.json();
    var content = (json && json.choices && json.choices[0] && json.choices[0].message && json.choices[0].message.content) || "";
    var parsed = extractJsonPayload(content);
    var rawEntries = (parsed && Array.isArray(parsed.entries)) ? parsed.entries : [];
    if (rawEntries.length === 0) {
      throw new Error("LLM_PARSE_FAILED");
    }

    var finalEntries = authors.map(function (author, idx) {
      var matched = rawEntries.find(function (e) {
        return e && e.name && (e.name.trim() === author.displayName || e.name.indexOf(author.displayName) >= 0);
      }) || rawEntries[idx];
      var body = matched && matched.body ? String(matched.body).trim() : "";
      if (!body) {
        body = "今天阳光照在菌帽上暖洋洋的，我蹲在泥巴里发了一会儿呆。[[d:face]]";
      }
      return {
        file: author.file,
        displayName: author.displayName,
        stage: author.stage,
        rarity: author.rarity,
        body: body
      };
    });

    var now = Date.now();
    var batch = {
      id: "diary_" + now + "_" + Math.random().toString(36).slice(2, 7),
      createdAt: now,
      dateLabel: formatDateLabel(now),
      speciesId: species.id,
      speciesName: species.name,
      entries: finalEntries
    };

    await saveBatch(batch);
    return batch;
  }

  // ==================== 4. 手绘红棕蜡笔圈点 + 提及菌子微缩立绘渲染器 ====================
  var DOODLE_SVGS = {
    face: '<svg class="mg-dry-doodle" viewBox="0 0 38 24"><path d="M9 13 C9 5, 25 5, 25 13 C25 19, 9 19, 9 13 Z" fill="none" stroke="#D27662" stroke-width="1.5" stroke-linecap="round"/><path d="M4 11 C7 12, 8 13, 9 13 M25 13 C27 12, 29 11, 31 9" fill="none" stroke="#D27662" stroke-width="1.4" stroke-linecap="round"/><circle cx="14.5" cy="12.5" r="1.1" fill="#D27662"/><circle cx="19.5" cy="12.5" r="1.1" fill="#D27662"/><circle cx="33" cy="6" r="2.1" fill="none" stroke="#D27662" stroke-width="1.2"/></svg>',
    star: '<svg class="mg-dry-doodle" viewBox="0 0 24 24"><path d="M12 3 L14.2 9.2 L20.5 10.5 L15 14.5 L16.2 20.5 L12 17 L7.8 20.5 L9 14.5 L3.5 10.5 L9.8 9.2 Z" fill="none" stroke="#D27662" stroke-width="1.5" stroke-linejoin="round"/></svg>',
    bubble: '<svg class="mg-dry-doodle" viewBox="0 0 28 22"><circle cx="9" cy="14" r="5" fill="none" stroke="#D27662" stroke-width="1.4"/><circle cx="19" cy="8" r="3" fill="none" stroke="#D27662" stroke-width="1.3"/><circle cx="24" cy="4" r="1.5" fill="none" stroke="#D27662" stroke-width="1.2"/></svg>',
    sprout: '<svg class="mg-dry-doodle" viewBox="0 0 26 24"><path d="M13 20 L13 10 M13 12 C8 12, 5 8, 7 5 C11 5, 13 8, 13 12 Z M13 11 C17 10, 21 7, 19 4 C16 4, 14 7, 13 11 Z" fill="none" stroke="#D27662" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>'
  };

  function escapeHtml(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function renderMentionChip(name, entry, getAssetUrl) {
    if (!entry) return escapeHtml(name);
    var url = typeof getAssetUrl === "function" ? getAssetUrl(entry.file) : encodeURI("躬耕南阳-菌子/" + entry.file);
    return '<span class="mg-dry-mention" title="' + escapeHtml(entry.displayName) + '"><span class="mg-dry-mention-ico"><img class="stage-' + (entry.stage || "s") + '" src="' + url + '" alt="" /></span><span>' + escapeHtml(name) + "</span></span>";
  }

  function renderRichDiaryHtml(rawText, speciesList, getAssetUrl, authorDisplayName) {
    if (!rawText) return "";
    var catalog = buildCatalogLookup(speciesList || []);
    var byName = catalog.byName;

    // 1. 先对未加 [[m:...]] 标记但正文直接提及的其他菌子名自动补挂标记（排除作者自己）
    var working = String(rawText);
    var sortedNames = Object.keys(byName)
      .filter(function (n) { return n && n !== authorDisplayName; })
      .sort(function (a, b) { return b.length - a.length; });

    // 先把已有的 [[...]] 保护起来
    var tokens = [];
    working = working.replace(/\[\[([uomd]):([^\[\]]+)\]\]/g, function (full, type, val) {
      var idx = tokens.length;
      tokens.push({ type: type, val: val.trim() });
      return "@@TOK_" + idx + "@@";
    });

    // 在纯文本段里自动识别提及的其他菌子名
    sortedNames.forEach(function (name) {
      if (working.indexOf(name) === -1) return;
      working = working.split(name).join(function () {
        var idx = tokens.length;
        tokens.push({ type: "m", val: name });
        return "@@TOK_" + idx + "@@";
      }());
    });

    // 清理可能残缺的 [[ 或 ]]
    working = working.replace(/\[\[|\]\]/g, "");
    var html = escapeHtml(working);

    // 2. 还原全部富文本标记为手绘红棕蜡笔 SVG 与内联微缩菌子立绘
    html = html.replace(/@@TOK_(\d+)@@/g, function (_, numStr) {
      var tok = tokens[Number(numStr)];
      if (!tok) return "";
      if (tok.type === "u") {
        return '<span class="mg-dry-u">' + escapeHtml(tok.val) + "</span>";
      }
      if (tok.type === "o") {
        return '<span class="mg-dry-o">' + escapeHtml(tok.val) + "</span>";
      }
      if (tok.type === "d") {
        return DOODLE_SVGS[tok.val] || DOODLE_SVGS.face;
      }
      if (tok.type === "m") {
        var exact = byName[tok.val];
        if (!exact) {
          var fuzzyKey = Object.keys(byName).find(function (k) {
            return k.indexOf(tok.val) >= 0 || tok.val.indexOf(k) >= 0;
          });
          if (fuzzyKey) exact = byName[fuzzyKey];
        }
        return renderMentionChip(tok.val, exact, getAssetUrl);
      }
      return escapeHtml(tok.val);
    });

    return html.replace(/\n/g, "<br/>");
  }

  return {
    saveBatch: saveBatch,
    listBatches: listBatches,
    deleteBatch: deleteBatch,
    generateBatch: generateBatch,
    renderRichDiaryHtml: renderRichDiaryHtml,
    resolveLlmConfig: resolveLlmConfig
  };
});

