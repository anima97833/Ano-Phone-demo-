(function (global) {
  "use strict";

  var VERSION = "1.0.0";
  var DB_NAME = "readerClozeDB";
  var STORE_NAME = "slots";
  var SOLVED_KEY = "reader_cloze_solved_v1";
  var DENSITY_KEY = "reader_cloze_words_per_page_v1";
  var MAX_BATCH_CHARS = 6000;
  var LLM_TIMEOUT_MS = 120000;
  var HTTP_TIMEOUT_MS = 6000;

  var clozeCache = new Map();
  var activeRunId = 0;

  function safeStr(val) {
    if (val == null) return "";
    return String(val).trim();
  }

  function normalizePara(text) {
    return safeStr(text).replace(/\s+/g, " ");
  }

  function hashParagraph(text) {
    var s = normalizePara(text);
    var h = 5381;
    for (var i = 0; i < s.length; i++) {
      h = ((h << 5) + h) ^ s.charCodeAt(i);
    }
    return (h >>> 0).toString(36) + "_" + s.length;
  }

  function makeClozeKey(bookId, targetLang, paraText) {
    return String(bookId || "default") + "::" + safeStr(targetLang).toLowerCase() + "::" + hashParagraph(paraText);
  }

  function getWordsPerPage() {
    try {
      if (typeof localStorage === "undefined") return 8;
      var v = Number(localStorage.getItem(DENSITY_KEY));
      if (isFinite(v) && v >= 3 && v <= 20) return Math.round(v);
    } catch (e) {}
    return 8;
  }

  function setWordsPerPage(n) {
    var clamped = Math.max(3, Math.min(20, Math.round(Number(n) || 8)));
    try {
      if (typeof localStorage !== "undefined") {
        localStorage.setItem(DENSITY_KEY, String(clamped));
      }
    } catch (e) {}
    notifyUpdated();
    return clamped;
  }

  function readSolvedMap() {
    try {
      if (typeof localStorage === "undefined") return {};
      var raw = localStorage.getItem(SOLVED_KEY);
      if (!raw) return {};
      var parsed = JSON.parse(raw);
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch (e) {
      return {};
    }
  }

  function makeSolvedKey(bookId, targetLang, src, target) {
    return String(bookId || "default") + "::" + safeStr(targetLang).toLowerCase() + "::" + safeStr(src) + "->" + safeStr(target).toLowerCase();
  }

  function isSlotSolved(bookId, targetLang, src, target) {
    var map = readSolvedMap();
    return Boolean(map[makeSolvedKey(bookId, targetLang, src, target)]);
  }

  function markSlotSolved(bookId, targetLang, src, target) {
    var map = readSolvedMap();
    map[makeSolvedKey(bookId, targetLang, src, target)] = Date.now();
    try {
      if (typeof localStorage !== "undefined") {
        localStorage.setItem(SOLVED_KEY, JSON.stringify(map));
      }
    } catch (e) {}
    notifyUpdated();
  }

  function notifyUpdated() {
    try {
      if (typeof global.dispatchEvent === "function" && typeof Event === "function") {
        global.dispatchEvent(new Event("readerTranslationUpdated"));
      }
    } catch (e) {}
  }

  function openDB() {
    return new Promise(function (resolve, reject) {
      if (typeof indexedDB === "undefined") {
        reject(new Error("IndexedDB unavailable"));
        return;
      }
      var req = indexedDB.open(DB_NAME, 1);
      req.onerror = function () { reject(req.error); };
      req.onupgradeneeded = function (ev) {
        var db = ev.target.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          var store = db.createObjectStore(STORE_NAME, { keyPath: "key" });
          store.createIndex("bookId", "bookId", { unique: false });
        }
      };
      req.onsuccess = function () { resolve(req.result); };
    });
  }

  function saveEntriesToDB(entries) {
    if (!Array.isArray(entries) || !entries.length) return Promise.resolve();
    for (var i = 0; i < entries.length; i++) {
      clozeCache.set(entries[i].key, entries[i].slots);
    }
    return openDB()
      .then(function (db) {
        return new Promise(function (resolve) {
          try {
            var tx = db.transaction([STORE_NAME], "readwrite");
            var store = tx.objectStore(STORE_NAME);
            for (var j = 0; j < entries.length; j++) {
              store.put(entries[j]);
            }
            tx.oncomplete = function () { resolve(); };
            tx.onerror = function () { resolve(); };
          } catch (e) {
            resolve();
          }
        });
      })
      .catch(function () {});
  }

  function preloadBookCloze(bookId) {
    if (bookId == null) return Promise.resolve(0);
    var targetId = String(bookId);
    return openDB()
      .then(function (db) {
        return new Promise(function (resolve) {
          try {
            var tx = db.transaction([STORE_NAME], "readonly");
            var store = tx.objectStore(STORE_NAME);
            var idx = store.index("bookId");
            var req = idx.getAll(targetId);
            req.onsuccess = function () {
              var rows = Array.isArray(req.result) ? req.result : [];
              for (var i = 0; i < rows.length; i++) {
                if (rows[i] && rows[i].key && Array.isArray(rows[i].slots)) {
                  clozeCache.set(rows[i].key, rows[i].slots);
                }
              }
              if (rows.length > 0) notifyUpdated();
              resolve(rows.length);
            };
            req.onerror = function () { resolve(0); };
          } catch (e) {
            resolve(0);
          }
        });
      })
      .catch(function () { return 0; });
  }

  function clearBookCloze(bookId) {
    var prefix = String(bookId || "default") + "::";
    clozeCache.forEach(function (_, k) {
      if (k.indexOf(prefix) === 0) clozeCache.delete(k);
    });
    var targetId = String(bookId || "default");
    return openDB()
      .then(function (db) {
        return new Promise(function (resolve) {
          try {
            var tx = db.transaction([STORE_NAME], "readwrite");
            var store = tx.objectStore(STORE_NAME);
            var idx = store.index("bookId");
            var cursorReq = idx.openCursor(targetId);
            cursorReq.onsuccess = function (ev) {
              var cursor = ev.target.result;
              if (cursor) {
                cursor.delete();
                cursor.continue();
              }
            };
            tx.oncomplete = function () { notifyUpdated(); resolve(); };
            tx.onerror = function () { notifyUpdated(); resolve(); };
          } catch (e) {
            notifyUpdated();
            resolve();
          }
        });
      })
      .catch(function () { notifyUpdated(); });
  }

  function getClozeSlots(bookId, targetLang, cleanLineText) {
    var norm = normalizePara(cleanLineText);
    if (!norm) return null;
    return clozeCache.get(makeClozeKey(bookId, targetLang, norm)) || null;
  }

  function stripBlockPrefix(line) {
    if (global.ReaderTranslationEngine && typeof global.ReaderTranslationEngine.stripBlockPrefix === "function") {
      return global.ReaderTranslationEngine.stripBlockPrefix(line);
    }
    var trimmed = safeStr(line);
    if (!trimmed) return "";
    if (/^(?:---+|\*\*\*+|___+)$/.test(trimmed)) return "";
    if (/^[-*+]\s*\[[^\]]+\]\(#[^)]+\)$/.test(trimmed)) return "";
    var hMatch = trimmed.match(/^#{1,4}\s+(.+)$/);
    if (hMatch) return safeStr(hMatch[1]).replace(/\s*#+\s*$/, "");
    var bqMatch = trimmed.match(/^>\s?(.*)$/);
    if (bqMatch) return safeStr(bqMatch[1]);
    var liMatch = trimmed.match(/^[-*+]\s+(.+)$/);
    if (liMatch) return safeStr(liMatch[1]);
    return trimmed;
  }

  function parseClozeBatchJSON(reply) {
    if (!reply || typeof reply !== "string") return [];
    var cleaned = reply
      .replace(/^[\s\S]*?```(?:json)?\s*/i, function (m) { return m.indexOf("```") !== -1 ? "" : m; })
      .replace(/```[\s\S]*$/g, "")
      .trim();
    if (!cleaned) cleaned = reply.trim();

    function normalizeArr(arr) {
      if (!Array.isArray(arr)) return [];
      var out = [];
      for (var i = 0; i < arr.length; i++) {
        var it = arr[i];
        if (!it || typeof it !== "object") continue;
        var idx = typeof it.i === "number" ? it.i : i;
        var slots = Array.isArray(it.slots) ? it.slots : [];
        var validSlots = [];
        for (var j = 0; j < slots.length; j++) {
          var s = slots[j];
          if (s && safeStr(s.src) && safeStr(s.target)) {
            validSlots.push({
              src: safeStr(s.src),
              target: safeStr(s.target),
              hint: safeStr(s.hint),
              phonetic: safeStr(s.phonetic)
            });
          }
        }
        out.push({ i: idx, slots: validSlots });
      }
      return out;
    }

    var candidates = [cleaned, cleaned.replace(/,\s*([}\]])/g, "$1")];
    var m = cleaned.match(/\[[\s\S]*\]/);
    if (m) {
      candidates.push(m[0]);
      candidates.push(m[0].replace(/,\s*([}\]])/g, "$1"));
    }
    for (var c = 0; c < candidates.length; c++) {
      try {
        var parsed = JSON.parse(candidates[c]);
        var norm = normalizeArr(parsed);
        if (norm.length > 0) return norm;
      } catch (e) {}
    }

    // Truncated JSON salvage
    var startB = cleaned.indexOf("[");
    if (startB === -1) return [];
    var salvaged = [];
    var inStr = false;
    var esc = false;
    var depth = 0;
    var objStart = -1;
    for (var pos = startB + 1; pos < cleaned.length; pos++) {
      var ch = cleaned[pos];
      if (inStr) {
        if (esc) esc = false;
        else if (ch === "\\") esc = true;
        else if (ch === "\"") inStr = false;
        continue;
      }
      if (ch === "\"") inStr = true;
      else if (ch === "{") {
        if (depth === 0) objStart = pos;
        depth += 1;
      } else if (ch === "}") {
        if (depth > 0) {
          depth -= 1;
          if (depth === 0 && objStart !== -1) {
            try {
              var obj = JSON.parse(cleaned.slice(objStart, pos + 1).replace(/,\s*([}\]])/g, "$1"));
              var normOne = normalizeArr([obj]);
              if (normOne.length) salvaged.push(normOne[0]);
            } catch (e) {}
            objStart = -1;
          }
        }
      }
    }
    return salvaged;
  }

  function callClozeLLM(items, targetLang, totalTargetWords) {
    return new Promise(function (resolve, reject) {
      if (typeof global.sendToLLM !== "function") {
        reject(new Error("AI 服务不可用，请先在设置中配置 API"));
        return;
      }
      var settled = false;
      var timer = setTimeout(function () {
        if (settled) return;
        settled = true;
        reject(new Error("挖空生成超时，请重试"));
      }, LLM_TIMEOUT_MS);

      var sysPrompt =
        "你是一位专业的外语词汇教学专家。请从用户提供的若干原文段落中，挑选出适合学习「" + targetLang + "」的高价值实词或短语进行挖空。\n" +
        "严格要求：\n" +
        "1. 全部段落合计挑选约 " + totalTargetWords + " 个词，按段落字数均匀分配（短段可 0~1 个，长段 1~3 个）；\n" +
        "2. 每个 slot 的 src 必须是对应原文段落中【一字不差】存在的连续子串，不可改写、不可包含 ** 或 * 符号；\n" +
        "3. target 为该词在当前语境下最地道准确的「" + targetLang + "」单词/短语；hint 为简短词性与释义（8字以内）；phonetic 为读音或罗马音/音标；\n" +
        "4. 严禁输出任何多余说明或 Markdown 围栏，直接返回纯 JSON 数组：[{\"i\":0,\"slots\":[{\"src\":\"温习\",\"target\":\"review\",\"hint\":\"动词·复习\",\"phonetic\":\"/rɪˈvjuː/\"}]}]。";

      var payload = items.map(function (it, idx) { return { i: idx, s: it.text }; });
      var userPrompt = "请为以下 " + payload.length + " 段文本生成约 " + totalTargetWords + " 个「" + targetLang + "」挖空词槽，严格返回 JSON 数组：\n" + JSON.stringify(payload);

      try {
        global.sendToLLM(
          [
            { role: "system", content: sysPrompt },
            { role: "user", content: userPrompt }
          ],
          null,
          function (reply) {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            resolve(reply);
          },
          function (err) {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            reject(new Error(typeof err === "string" ? err : (err && err.message ? err.message : "AI 请求失败")));
          }
        );
      } catch (e) {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        reject(e);
      }
    });
  }

  function abortClozeGeneration() {
    activeRunId += 1;
  }

  function generateClozeForPageRange(opts) {
    var o = opts || {};
    var bookId = o.bookId != null ? String(o.bookId) : "default";
    var pages = Array.isArray(o.pages) ? o.pages : [];
    var targetLang = safeStr(o.targetLang) || "英语 (English)";
    var wordsPerPage = Math.max(3, Math.min(20, Math.round(Number(o.wordsPerPage) || getWordsPerPage())));
    var forceRegenerate = Boolean(o.forceRegenerate);
    var onProgress = typeof o.onProgress === "function" ? o.onProgress : function () {};

    if (!pages.length) return Promise.resolve({ slotCount: 0, skippedCount: 0, aborted: false });

    var total = pages.length;
    var s = Math.max(1, Math.min(total, Number(o.startPage) || 1));
    var e = Math.max(s, Math.min(total, Number(o.endPage) || s));
    if (e - s + 1 > 10) e = s + 9;
    var pageSpan = e - s + 1;
    var runId = ++activeRunId;

    return preloadBookCloze(bookId).then(function () {
      if (runId !== activeRunId) return { slotCount: 0, skippedCount: 0, aborted: true };

      var missing = [];
      var skippedCount = 0;
      var seen = {};
      for (var pIdx = s - 1; pIdx < e; pIdx++) {
        var lines = String(pages[pIdx] || "").replace(/\r\n/g, "\n").split("\n");
        for (var i = 0; i < lines.length; i++) {
          var clean = stripBlockPrefix(lines[i]);
          if (!clean || clean.length < 4) continue;
          var key = makeClozeKey(bookId, targetLang, clean);
          if (!forceRegenerate && clozeCache.has(key)) {
            skippedCount += 1;
            continue;
          }
          if (seen[key]) continue;
          seen[key] = true;
          missing.push({ key: key, text: clean });
        }
      }

      if (missing.length === 0) {
        return { slotCount: 0, skippedCount: skippedCount, aborted: false };
      }

      var batches = [];
      var curBatch = [];
      var curChars = 0;
      for (var m = 0; m < missing.length; m++) {
        if (curBatch.length > 0 && curChars + missing[m].text.length > MAX_BATCH_CHARS) {
          batches.push(curBatch);
          curBatch = [];
          curChars = 0;
        }
        curBatch.push(missing[m]);
        curChars += missing[m].text.length;
      }
      if (curBatch.length > 0) batches.push(curBatch);

      var totalDesiredWords = Math.max(3, Math.round(wordsPerPage * pageSpan));
      var bIdx = 0;
      var generatedSlots = 0;

      function nextBatch() {
        if (runId !== activeRunId) return Promise.resolve({ slotCount: generatedSlots, skippedCount: skippedCount, aborted: true });
        if (bIdx >= batches.length) return Promise.resolve({ slotCount: generatedSlots, skippedCount: skippedCount, aborted: false });

        var batch = batches[bIdx++];
        var batchQuota = Math.max(3, Math.round((totalDesiredWords * batch.length) / missing.length));
        onProgress({
          step: bIdx,
          totalSteps: batches.length,
          message: batches.length === 1
            ? "正在单次生成第 " + s + "~" + e + " 页挖空词表（约 " + batchQuota + " 词）..."
            : "正在生成第 " + bIdx + "/" + batches.length + " 批挖空词表..."
        });

        return callClozeLLM(batch, targetLang, batchQuota).then(function (reply) {
          if (runId !== activeRunId) return { slotCount: generatedSlots, skippedCount: skippedCount, aborted: true };
          var parsed = parseClozeBatchJSON(reply);
          var mapByIdx = {};
          for (var p = 0; p < parsed.length; p++) {
            mapByIdx[parsed[p].i] = parsed[p].slots;
          }
          var toSave = [];
          for (var k = 0; k < batch.length; k++) {
            var srcItem = batch[k];
            var rawSlots = mapByIdx[k] || [];
            // Validate every src substring actually exists in srcItem.text
            var plainText = srcItem.text.replace(/\*\*([^*]+)\*\*/g, "$1").replace(/\*([^*]+)\*/g, "$1");
            var checked = [];
            for (var q = 0; q < rawSlots.length; q++) {
              var sl = rawSlots[q];
              if (sl.src.length >= 1 && (srcItem.text.indexOf(sl.src) !== -1 || plainText.indexOf(sl.src) !== -1)) {
                checked.push(sl);
              }
            }
            generatedSlots += checked.length;
            toSave.push({
              key: srcItem.key,
              bookId: bookId,
              targetLang: targetLang,
              slots: checked,
              updatedAt: Date.now()
            });
          }
          return saveEntriesToDB(toSave).then(function () {
            notifyUpdated();
            return nextBatch();
          });
        });
      }

      return nextBatch();
    });
  }

  // ---------------------------------------------------------------------------
  // Smart answer verification (NFC + case/space/punct insensitive)
  // ---------------------------------------------------------------------------
  function normalizeAnswer(str) {
    var s = safeStr(str);
    if (typeof s.normalize === "function") s = s.normalize("NFC");
    return s
      .toLowerCase()
      .replace(/[\s\u3000.,!?;:'"()\[\]<>。！？，、；：“”‘’（）【】《》—\-·]+/g, "");
  }

  function checkClozeAnswer(userInput, target) {
    var normIn = normalizeAnswer(userInput);
    if (!normIn) return false;
    var variants = safeStr(target).split(/[\/|,，;；]/);
    for (var i = 0; i < variants.length; i++) {
      var v = normalizeAnswer(variants[i]);
      if (v && normIn === v) return true;
    }
    return normIn === normalizeAnswer(target);
  }

  // ---------------------------------------------------------------------------
  // Google Translate Free API + MyMemory Fallback + AI Fallback
  // ---------------------------------------------------------------------------
  function resolveGoogleLangCode(langLabel) {
    var s = safeStr(langLabel).toLowerCase();
    if (s.indexOf("英") !== -1 || s.indexOf("english") !== -1 || s === "en") return "en";
    if (s.indexOf("日") !== -1 || s.indexOf("日本") !== -1 || s === "ja") return "ja";
    if (s.indexOf("韩") !== -1 || s.indexOf("한국") !== -1 || s === "ko") return "ko";
    if (s.indexOf("法") !== -1 || s.indexOf("français") !== -1 || s === "fr") return "fr";
    if (s.indexOf("德") !== -1 || s.indexOf("deutsch") !== -1 || s === "de") return "de";
    if (s.indexOf("西") !== -1 || s.indexOf("español") !== -1 || s === "es") return "es";
    if (s.indexOf("俄") !== -1 || s.indexOf("рус") !== -1 || s === "ru") return "ru";
    if (s.indexOf("粤") !== -1 || s.indexOf("廣東") !== -1 || s.indexOf("繁") !== -1) return "zh-TW";
    if (s.indexOf("中") !== -1 || s.indexOf("文言") !== -1 || s.indexOf("汉") !== -1 || s === "zh") return "zh-CN";
    if (s.indexOf("意") !== -1 || s.indexOf("ital") !== -1) return "it";
    if (s.indexOf("泰") !== -1 || s.indexOf("thai") !== -1) return "th";
    if (s.indexOf("拉丁") !== -1 || s.indexOf("latin") !== -1) return "la";
    return "en";
  }

  function detectSmartTargetCode(text, preferredLangLabel) {
    var clean = safeStr(text);
    var prefCode = resolveGoogleLangCode(preferredLangLabel);
    var cjkMatches = clean.match(/[\u4e00-\u9fff]/g);
    var cjkRatio = clean.length > 0 ? (cjkMatches ? cjkMatches.length : 0) / clean.length : 0;
    // If user selected mostly non-Chinese text (e.g. English/Korean/Japanese word), translate back to Chinese!
    if (cjkRatio < 0.3 && prefCode !== "zh-CN" && prefCode !== "zh-TW") {
      return "zh-CN";
    }
    return prefCode;
  }

  function parseGoogleTranslateResponse(json) {
    if (!Array.isArray(json) || !Array.isArray(json[0])) return "";
    var out = "";
    for (var i = 0; i < json[0].length; i++) {
      if (Array.isArray(json[0][i]) && typeof json[0][i][0] === "string") {
        out += json[0][i][0];
      }
    }
    return safeStr(out);
  }

  function fetchWithTimeout(url, timeoutMs) {
    var ms = timeoutMs || HTTP_TIMEOUT_MS;
    if (typeof fetch !== "function") return Promise.reject(new Error("fetch unavailable"));
    var controller = typeof AbortController === "function" ? new AbortController() : null;
    var timer = setTimeout(function () {
      if (controller) controller.abort();
    }, ms);
    return fetch(url, controller ? { signal: controller.signal } : undefined)
      .then(function (resp) {
        clearTimeout(timer);
        if (!resp.ok) throw new Error("HTTP " + resp.status);
        return resp.json();
      })
      .catch(function (err) {
        clearTimeout(timer);
        throw err;
      });
  }

  function quickTranslateText(text, preferredLangLabel) {
    var q = safeStr(text);
    if (!q) return Promise.resolve({ ok: false, error: "选中文本为空" });
    var tl = detectSmartTargetCode(q, preferredLangLabel);
    var googleUrl = "https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=" + encodeURIComponent(tl) + "&dt=t&q=" + encodeURIComponent(q);

    return fetchWithTimeout(googleUrl, HTTP_TIMEOUT_MS)
      .then(function (json) {
        var translated = parseGoogleTranslateResponse(json);
        if (!translated) throw new Error("谷歌翻译返回为空");
        return { ok: true, translated: translated, targetCode: tl, provider: "Google 翻译" };
      })
      .catch(function () {
        // Fallback: MyMemory free public API
        var sl = tl === "zh-CN" ? "en" : "zh-CN";
        var mmUrl = "https://api.mymemory.translated.net/get?q=" + encodeURIComponent(q.slice(0, 450)) + "&langpair=" + encodeURIComponent(sl + "|" + tl);
        return fetchWithTimeout(mmUrl, HTTP_TIMEOUT_MS)
          .then(function (json) {
            var translated = safeStr(json && json.responseData && json.responseData.translatedText);
            if (!translated) throw new Error("备用翻译返回为空");
            return { ok: true, translated: translated, targetCode: tl, provider: "备用词典翻译" };
          })
          .catch(function () {
            return {
              ok: false,
              targetCode: tl,
              canUseAI: typeof global.sendToLLM === "function",
              error: "谷歌翻译接口暂不可达（可能受网络环境限制）"
            };
          });
      });
  }

  function quickTranslateWithAI(text, preferredLangLabel) {
    var q = safeStr(text);
    if (!q) return Promise.resolve({ ok: false, error: "文本为空" });
    var tl = detectSmartTargetCode(q, preferredLangLabel);
    var langName = tl === "zh-CN" ? "简体中文" : (safeStr(preferredLangLabel) || "英语");
    return new Promise(function (resolve) {
      if (typeof global.sendToLLM !== "function") {
        resolve({ ok: false, error: "未配置 AI API" });
        return;
      }
      global.sendToLLM(
        [
          { role: "system", content: "你是简洁精准的翻译助手。直接输出译文，不要任何多余解释。" },
          { role: "user", content: "请将以下内容翻译为" + langName + "：\n" + q }
        ],
        null,
        function (reply) {
          resolve({ ok: true, translated: safeStr(reply), targetCode: tl, provider: "AI 快捷翻译" });
        },
        function () {
          resolve({ ok: false, error: "AI 翻译请求失败" });
        }
      );
    });
  }

  // ---------------------------------------------------------------------------
  // Cloze Inline Renderer & Interactive Input Modal (0 Emoji SVGs)
  // ---------------------------------------------------------------------------
  function svgPencilMini(R) {
    return R.createElement("svg", { width: 10, height: 10, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2.2, strokeLinecap: "round", strokeLinejoin: "round", style: { marginLeft: "2px", verticalAlign: "middle" } },
      R.createElement("path", { d: "M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" })
    );
  }

  function svgCheckMini(R) {
    return R.createElement("svg", { width: 10, height: 10, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2.6, strokeLinecap: "round", strokeLinejoin: "round", style: { marginLeft: "3px", verticalAlign: "middle" } },
      R.createElement("path", { d: "M5 13l4 4L19 7" })
    );
  }

  function openClozeModalEvent(detail) {
    try {
      if (typeof global.dispatchEvent === "function" && typeof CustomEvent === "function") {
        global.dispatchEvent(new CustomEvent("readerOpenClozeModal", { detail: detail }));
      }
    } catch (e) {}
  }

  function renderClozeLine(R, lineText, slots, ctx) {
    if (!R || !lineText || !Array.isArray(slots) || !slots.length) return null;
    var bookId = ctx && ctx.bookId;
    var targetLang = ctx && ctx.targetLang;
    var keyPrefix = (ctx && ctx.keyPrefix) || "clz";
    var renderFallbackInline = ctx && typeof ctx.renderFallbackInline === "function" ? ctx.renderFallbackInline : function (t) { return t; };

    var hits = [];
    for (var i = 0; i < slots.length; i++) {
      var sl = slots[i];
      if (!sl || !sl.src) continue;
      var pos = lineText.indexOf(sl.src);
      if (pos !== -1) {
        hits.push({ slot: sl, start: pos, end: pos + sl.src.length });
      }
    }
    if (!hits.length) return null;

    hits.sort(function (a, b) { return a.start - b.start; });
    var parts = [];
    var cursor = 0;

    for (var j = 0; j < hits.length; j++) {
      var h = hits[j];
      if (h.start < cursor) continue;
      if (h.start > cursor) {
        parts.push(renderFallbackInline(lineText.slice(cursor, h.start), keyPrefix + "-p-" + j));
      }
      var solved = isSlotSolved(bookId, targetLang, h.slot.src, h.slot.target);
      parts.push(
        R.createElement(
          "span",
          {
            key: keyPrefix + "-slot-" + j,
            className: solved ? "reader-cloze-chip solved" : "reader-cloze-chip",
            onClick: (function (slotObj, isDone) {
              return function (e) {
                e.preventDefault();
                e.stopPropagation();
                openClozeModalEvent({
                  bookId: bookId,
                  targetLang: targetLang,
                  slot: slotObj,
                  sentence: lineText.replace(/\*\*([^*]+)\*\*/g, "$1").replace(/\*([^*]+)\*/g, "$1"),
                  solved: isDone
                });
              };
            })(h.slot, solved),
            onMouseDown: function (e) { e.stopPropagation(); },
            onTouchStart: function (e) { e.stopPropagation(); },
            style: solved
              ? {
                  display: "inline-flex",
                  alignItems: "center",
                  padding: "0 6px",
                  margin: "0 2px",
                  borderRadius: "6px",
                  backgroundColor: "rgba(94, 154, 122, 0.16)",
                  borderBottom: "1.5px solid #4F8A6B",
                  color: "#2F684A",
                  fontWeight: 700,
                  cursor: "pointer"
                }
              : {
                  display: "inline-flex",
                  alignItems: "center",
                  padding: "0 6px",
                  margin: "0 2px",
                  borderRadius: "6px",
                  backgroundColor: "rgba(214, 114, 75, 0.12)",
                  borderBottom: "1.5px dashed #C86A43",
                  color: "#A84E29",
                  fontWeight: 600,
                  cursor: "pointer"
                }
          },
          solved ? h.slot.target : h.slot.src,
          solved ? svgCheckMini(R) : svgPencilMini(R)
        )
      );
      cursor = h.end;
    }

    if (cursor < lineText.length) {
      parts.push(renderFallbackInline(lineText.slice(cursor), keyPrefix + "-tail"));
    }
    return parts;
  }

  function ClozeInputModal() {
    var R = global.React;
    if (!R) return null;

    var modalState = R.useState(null);
    var data = modalState[0];
    var setData = modalState[1];

    var inputState = R.useState("");
    var val = inputState[0];
    var setVal = inputState[1];

    var resultState = R.useState(""); // "" | "right" | "wrong"
    var result = resultState[0];
    var setResult = resultState[1];

    var revealState = R.useState(false);
    var revealed = revealState[0];
    var setRevealed = revealState[1];

    R.useEffect(function () {
      var onOpen = function (ev) {
        var d = ev && ev.detail;
        if (!d || !d.slot) return;
        setData(d);
        setVal(d.solved ? d.slot.target : "");
        setResult(d.solved ? "right" : "");
        setRevealed(Boolean(d.solved));
      };
      if (typeof global.addEventListener === "function") {
        global.addEventListener("readerOpenClozeModal", onOpen);
      }
      return function () {
        if (typeof global.removeEventListener === "function") {
          global.removeEventListener("readerOpenClozeModal", onOpen);
        }
      };
    }, []);

    if (!data || !data.slot) return null;
    var sl = data.slot;

    function handleCheck() {
      if (checkClozeAnswer(val, sl.target)) {
        setResult("right");
        setRevealed(true);
        markSlotSolved(data.bookId, data.targetLang, sl.src, sl.target);
      } else {
        setResult("wrong");
      }
    }

    var modalNode = R.createElement(
      "div",
      {
        onClick: function (e) { e.stopPropagation(); setData(null); },
        style: {
          position: "fixed",
          inset: 0,
          backgroundColor: "rgba(24, 21, 17, 0.48)",
          zIndex: 100380,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: "16px 16px max(24px, env(safe-area-inset-bottom, 24px))"
        }
      },
      R.createElement(
        "div",
        {
          onClick: function (e) { e.stopPropagation(); },
          style: {
            width: "100%",
            maxWidth: "340px",
            maxHeight: "82vh",
            overflowY: "auto",
            backgroundColor: "#FDFCF8",
            borderRadius: "20px",
            border: "1.5px solid #DFD6C5",
            boxShadow: "0 18px 40px rgba(24, 20, 14, 0.24)",
            padding: "16px",
            color: "#433E35",
            display: "flex",
            flexDirection: "column",
            gap: "10px"
          }
        },
        R.createElement(
          "div",
          { style: { display: "flex", alignItems: "center", justifyContent: "space-between" } },
          R.createElement("div", { style: { fontSize: "14px", fontWeight: 700, color: "#4A5243" } }, "挖空拼写 · " + (data.targetLang || "")),
          R.createElement(
            "button",
            {
              type: "button",
              onClick: function () { setData(null); },
              style: { border: "none", background: "#EFEADF", color: "#6A6254", width: "26px", height: "26px", borderRadius: "50%", cursor: "pointer", fontWeight: 700 }
            },
            "×"
          )
        ),
        R.createElement(
          "div",
          { style: { padding: "8px 10px", borderRadius: "10px", backgroundColor: "#F6F2E8", fontSize: "12px", lineHeight: 1.55, color: "#5A5346" } },
          "源语提示：",
          R.createElement("strong", { style: { color: "#B8512A" } }, sl.src),
          sl.hint ? R.createElement("span", { style: { marginLeft: "6px", opacity: 0.75 } }, "（" + sl.hint + "）") : null
        ),
        R.createElement("input", {
          type: "text",
          autoFocus: true,
          value: val,
          placeholder: "请输入对应的目标语单词...",
          onChange: function (e) { setVal(e.target.value); if (result === "wrong") setResult(""); },
          onKeyDown: function (e) { if (e.key === "Enter") handleCheck(); },
          style: {
            width: "100%",
            padding: "9px 11px",
            borderRadius: "11px",
            border: result === "right" ? "1.5px solid #4F8A6B" : (result === "wrong" ? "1.5px solid #C85444" : "1.5px solid #D9D0BF"),
            backgroundColor: "#FFFFFF",
            color: "#332E27",
            fontSize: "14px",
            outline: "none"
          }
        }),
        result === "right"
          ? R.createElement("div", { style: { fontSize: "12px", fontWeight: 700, color: "#367252" } }, "拼写正确！标准答案：" + sl.target + (sl.phonetic ? "  " + sl.phonetic : ""))
          : (result === "wrong"
            ? R.createElement("div", { style: { fontSize: "12px", fontWeight: 600, color: "#B84434" } }, "差一点点，请检查拼写再试一次，或点击「看答案」。")
            : null),
        revealed && result !== "right"
          ? R.createElement(
              "div",
              { style: { padding: "7px 10px", borderRadius: "9px", backgroundColor: "#F1F5EE", border: "1px solid #C8D9C0", fontSize: "12px", color: "#3E5D46" } },
              "参考答案：",
              R.createElement("strong", null, sl.target),
              sl.phonetic ? R.createElement("span", { style: { marginLeft: "6px", opacity: 0.8 } }, sl.phonetic) : null
            )
          : null,
        R.createElement(
          "div",
          { style: { display: "flex", gap: "8px" } },
          R.createElement(
            "button",
            {
              type: "button",
              onClick: function () { setRevealed(function (v) { return !v; }); },
              style: { flex: 1, padding: "8px 0", borderRadius: "10px", border: "1px solid #D6CBB8", backgroundColor: "#FFFFFF", color: "#5E5649", fontSize: "12px", fontWeight: 600, cursor: "pointer" }
            },
            revealed ? "隐藏答案" : "看答案"
          ),
          R.createElement(
            "button",
            {
              type: "button",
              onClick: handleCheck,
              style: { flex: 1.3, padding: "8px 0", borderRadius: "10px", border: "none", backgroundColor: "#5E6756", color: "#FFFCF7", fontSize: "12px", fontWeight: 700, cursor: "pointer" }
            },
            "核对答案"
          )
        )
      )
    );
    var RDOM = global.ReactDOM;
    if (RDOM && typeof RDOM.createPortal === "function" && typeof document !== "undefined" && document.body) {
      return RDOM.createPortal(modalNode, document.body);
    }
    return modalNode;
  }

  global.ReaderClozeQuickTransEngine = {
    version: VERSION,
    getWordsPerPage: getWordsPerPage,
    setWordsPerPage: setWordsPerPage,
    makeClozeKey: makeClozeKey,
    preloadBookCloze: preloadBookCloze,
    clearBookCloze: clearBookCloze,
    getClozeSlots: getClozeSlots,
    isSlotSolved: isSlotSolved,
    markSlotSolved: markSlotSolved,
    parseClozeBatchJSON: parseClozeBatchJSON,
    generateClozeForPageRange: generateClozeForPageRange,
    abortClozeGeneration: abortClozeGeneration,
    checkClozeAnswer: checkClozeAnswer,
    resolveGoogleLangCode: resolveGoogleLangCode,
    detectSmartTargetCode: detectSmartTargetCode,
    parseGoogleTranslateResponse: parseGoogleTranslateResponse,
    quickTranslateText: quickTranslateText,
    quickTranslateWithAI: quickTranslateWithAI,
    renderClozeLine: renderClozeLine,
    ClozeInputModal: ClozeInputModal
  };
})(typeof window !== "undefined" ? window : globalThis);

