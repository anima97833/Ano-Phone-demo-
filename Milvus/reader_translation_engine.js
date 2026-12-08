(function (global) {
  "use strict";

  var VERSION = "1.0.0";
  var DB_NAME = "readerTranslationDB";
  var STORE_NAME = "entries";
  var PREFS_KEY = "reader_translation_prefs_v1";
  var MAX_PAGES_PER_BATCH = 10;
  var MAX_BATCH_CHARS = 6000;
  var LLM_TIMEOUT_MS = 120000;

  var PRESET_LANGUAGES = [
    "英语 (English)",
    "日语 (日本語)",
    "韩语 (한국어)",
    "法语 (Français)",
    "德语 (Deutsch)",
    "西班牙语 (Español)",
    "俄语 (Русский)",
    "文言文 (古汉语)",
    "粤语 (廣東話)",
    "自定义语言"
  ];

  var memCache = new Map();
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

  function makeCacheKey(bookId, targetLang, paraText) {
    return String(bookId || "default") + "::" + safeStr(targetLang).toLowerCase() + "::" + hashParagraph(paraText);
  }

  function readPrefs() {
    var fallback = {
      enabled: false,
      mode: "bilingual",
      targetLang: PRESET_LANGUAGES[0],
      customLang: ""
    };
    try {
      if (typeof localStorage === "undefined") return fallback;
      var raw = localStorage.getItem(PREFS_KEY);
      if (!raw) return fallback;
      var parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== "object") return fallback;
      return {
        enabled: Boolean(parsed.enabled),
        mode: parsed.mode === "target_only" ? "target_only" : (parsed.mode === "cloze" ? "cloze" : "bilingual"),
        targetLang: safeStr(parsed.targetLang) || PRESET_LANGUAGES[0],
        customLang: safeStr(parsed.customLang)
      };
    } catch (e) {
      return fallback;
    }
  }

  function writePrefs(nextPrefs) {
    var rawMode = nextPrefs && nextPrefs.mode;
    var clean = {
      enabled: Boolean(nextPrefs && nextPrefs.enabled),
      mode: rawMode === "target_only" ? "target_only" : (rawMode === "cloze" ? "cloze" : "bilingual"),
      targetLang: safeStr(nextPrefs && nextPrefs.targetLang) || PRESET_LANGUAGES[0],
      customLang: safeStr(nextPrefs && nextPrefs.customLang)
    };
    try {
      if (typeof localStorage !== "undefined") {
        localStorage.setItem(PREFS_KEY, JSON.stringify(clean));
      }
    } catch (e) {}
    notifyUpdated();
    return clean;
  }

  function getEffectiveTargetLang(prefs) {
    var p = prefs || readPrefs();
    if (p.targetLang === "自定义语言") {
      return safeStr(p.customLang) || "英语 (English)";
    }
    return safeStr(p.targetLang) || "英语 (English)";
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
      memCache.set(entries[i].key, entries[i].translated);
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

  function preloadBookTranslations(bookId) {
    if (bookId == null) return Promise.resolve(0);
    if (global.ReaderClozeQuickTransEngine && typeof global.ReaderClozeQuickTransEngine.preloadBookCloze === "function") {
      global.ReaderClozeQuickTransEngine.preloadBookCloze(bookId);
    }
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
                if (rows[i] && rows[i].key && typeof rows[i].translated === "string") {
                  memCache.set(rows[i].key, rows[i].translated);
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

  function clearBookTranslations(bookId) {
    var prefix = String(bookId || "default") + "::";
    memCache.forEach(function (_, k) {
      if (k.indexOf(prefix) === 0) memCache.delete(k);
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
            tx.oncomplete = function () {
              notifyUpdated();
              resolve();
            };
            tx.onerror = function () {
              notifyUpdated();
              resolve();
            };
          } catch (e) {
            notifyUpdated();
            resolve();
          }
        });
      })
      .catch(function () {
        notifyUpdated();
      });
  }

  function stripBlockPrefix(line) {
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

  function getTranslatedText(bookId, targetLang, cleanLineText) {
    var norm = normalizePara(cleanLineText);
    if (!norm) return "";
    var key = makeCacheKey(bookId, targetLang, norm);
    return memCache.get(key) || "";
  }

  function getActiveTranslationConfig(bookId) {
    var prefs = readPrefs();
    if (!prefs.enabled) return null;
    return {
      enabled: true,
      bookId: bookId,
      mode: prefs.mode,
      targetLang: getEffectiveTargetLang(prefs)
    };
  }

  function parseTranslationBatchJSON(reply, expectedCount) {
    if (!reply || typeof reply !== "string") return [];
    var cleaned = reply
      .replace(/^[\s\S]*?```(?:json)?\s*/i, function (m) { return m.indexOf("```") !== -1 ? "" : m; })
      .replace(/```[\s\S]*$/g, "")
      .trim();
    if (!cleaned) cleaned = reply.trim();

    function normalizeArray(arr) {
      if (!Array.isArray(arr)) return [];
      var out = [];
      for (var i = 0; i < arr.length; i++) {
        var item = arr[i];
        if (typeof item === "string") {
          out.push({ i: i, t: item });
        } else if (item && typeof item === "object") {
          var idx = typeof item.i === "number" ? item.i : (typeof item.index === "number" ? item.index : i);
          var txt = typeof item.t === "string" ? item.t : (typeof item.text === "string" ? item.text : (typeof item.translation === "string" ? item.translation : ""));
          if (txt) out.push({ i: idx, t: txt });
        }
      }
      return out;
    }

    var candidates = [cleaned, cleaned.replace(/,\s*([}\]])/g, "$1")];
    var arrMatch = cleaned.match(/\[[\s\S]*\]/);
    if (arrMatch) {
      candidates.push(arrMatch[0]);
      candidates.push(arrMatch[0].replace(/,\s*([}\]])/g, "$1"));
    }

    for (var c = 0; c < candidates.length; c++) {
      try {
        var parsed = JSON.parse(candidates[c]);
        var res = normalizeArray(parsed);
        if (res.length > 0) return res;
      } catch (e) {}
    }

    // Truncated JSON salvage: harvest complete {"i": ..., "t": "..."} objects
    var startBracket = cleaned.indexOf("[");
    if (startBracket === -1) return [];
    var salvaged = [];
    var inStr = false;
    var escaped = false;
    var depth = 0;
    var objStart = -1;

    for (var pos = startBracket + 1; pos < cleaned.length; pos++) {
      var ch = cleaned[pos];
      if (inStr) {
        if (escaped) escaped = false;
        else if (ch === "\\") escaped = true;
        else if (ch === "\"") inStr = false;
        continue;
      }
      if (ch === "\"") {
        inStr = true;
      } else if (ch === "{") {
        if (depth === 0) objStart = pos;
        depth += 1;
      } else if (ch === "}") {
        if (depth > 0) {
          depth -= 1;
          if (depth === 0 && objStart !== -1) {
            var rawObj = cleaned.slice(objStart, pos + 1).replace(/,\s*([}\]])/g, "$1");
            try {
              var obj = JSON.parse(rawObj);
              if (obj && typeof obj === "object" && (typeof obj.t === "string" || typeof obj.text === "string")) {
                salvaged.push({
                  i: typeof obj.i === "number" ? obj.i : salvaged.length,
                  t: typeof obj.t === "string" ? obj.t : obj.text
                });
              }
            } catch (e) {}
            objStart = -1;
          }
        }
      }
    }
    return expectedCount > 0 ? salvaged.slice(0, expectedCount) : salvaged;
  }

  function callTranslateLLM(items, targetLang) {
    return new Promise(function (resolve, reject) {
      if (typeof global.sendToLLM !== "function") {
        reject(new Error("AI 服务不可用，请先在设置中配置 API"));
        return;
      }
      var settled = false;
      var timer = setTimeout(function () {
        if (settled) return;
        settled = true;
        reject(new Error("翻译请求超时，请重试"));
      }, LLM_TIMEOUT_MS);

      var sysPrompt =
        "你是一位精通多语种文学翻译的专业译者。请将用户提供的分段文本精准翻译为「" + targetLang + "」。" +
        "严格要求：1) 保留原文中的行内 Markdown 格式（如 **粗体**、*斜体*）；2) 保持文学韵味与对话人物语气；" +
        "3) 严禁合并或拆分段落，必须按输入编号逐条返回纯 JSON 数组，格式为 [{\"i\":0,\"t\":\"译文\"}, ...]，不要输出任何多余解释或 Markdown 代码块。";

      var payload = items.map(function (it, idx) {
        return { i: idx, s: it.text };
      });
      var userPrompt = "请将以下 " + payload.length + " 段文本翻译为「" + targetLang + "」，严格返回 JSON 数组：\n" + JSON.stringify(payload);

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

  function abortTranslation() {
    activeRunId += 1;
  }

  function clampPageRange(startPage, endPage, totalPages) {
    var total = Math.max(1, Number(totalPages) || 1);
    var s = Math.max(1, Math.min(total, Number(startPage) || 1));
    var e = Math.max(s, Math.min(total, Number(endPage) || s));
    if (e - s + 1 > MAX_PAGES_PER_BATCH) {
      e = s + MAX_PAGES_PER_BATCH - 1;
    }
    return { startPage: s, endPage: e };
  }

  function translatePageRange(opts) {
    var o = opts || {};
    var bookId = o.bookId != null ? String(o.bookId) : "default";
    var pages = Array.isArray(o.pages) ? o.pages : [];
    var targetLang = safeStr(o.targetLang) || getEffectiveTargetLang();
    var onProgress = typeof o.onProgress === "function" ? o.onProgress : function () {};

    if (!pages.length) {
      return Promise.resolve({ translatedCount: 0, skippedCount: 0, aborted: false });
    }

    var range = clampPageRange(o.startPage, o.endPage, pages.length);
    var runId = ++activeRunId;

    var translatedTotal = 0;
    var skippedTotal = 0;

    return preloadBookTranslations(bookId).then(function () {
      if (runId !== activeRunId) {
        return { translatedCount: 0, skippedCount: 0, aborted: true };
      }

      // Collect ALL uncached paragraphs across the entire selected page range into one unified list
      var allMissing = [];
      var seenAcrossPages = {};
      for (var pIdx = range.startPage - 1; pIdx < range.endPage; pIdx++) {
        var pageText = String(pages[pIdx] || "").replace(/\r\n/g, "\n");
        var rawLines = pageText.split("\n");
        for (var i = 0; i < rawLines.length; i++) {
          var clean = stripBlockPrefix(rawLines[i]);
          if (!clean) continue;
          var key = makeCacheKey(bookId, targetLang, clean);
          if (memCache.has(key)) {
            skippedTotal += 1;
            continue;
          }
          if (seenAcrossPages[key]) continue;
          seenAcrossPages[key] = true;
          allMissing.push({ key: key, text: clean });
        }
      }

      if (allMissing.length === 0) {
        return { translatedCount: 0, skippedCount: skippedTotal, aborted: false };
      }

      // Pack into minimum number of API calls (<= 6000 chars => strictly 1 single API call!)
      var batches = [];
      var curBatch = [];
      var curChars = 0;
      for (var m = 0; m < allMissing.length; m++) {
        var item = allMissing[m];
        if (curBatch.length > 0 && curChars + item.text.length > MAX_BATCH_CHARS) {
          batches.push(curBatch);
          curBatch = [];
          curChars = 0;
        }
        curBatch.push(item);
        curChars += item.text.length;
      }
      if (curBatch.length > 0) batches.push(curBatch);

      var bIdx = 0;
      function runNextBatch() {
        if (runId !== activeRunId) {
          return Promise.resolve({ translatedCount: translatedTotal, skippedCount: skippedTotal, aborted: true });
        }
        if (bIdx >= batches.length) {
          return Promise.resolve({ translatedCount: translatedTotal, skippedCount: skippedTotal, aborted: false });
        }
        var batch = batches[bIdx++];
        onProgress({
          step: bIdx,
          totalSteps: batches.length,
          message: batches.length === 1
            ? "正在单次请求翻译第 " + range.startPage + "~" + range.endPage + " 页（共 " + batch.length + " 段）..."
            : "正在翻译第 " + bIdx + "/" + batches.length + " 批（第 " + range.startPage + "~" + range.endPage + " 页）..."
        });
        return callTranslateLLM(batch, targetLang).then(function (reply) {
          if (runId !== activeRunId) {
            return { translatedCount: translatedTotal, skippedCount: skippedTotal, aborted: true };
          }
          var parsed = parseTranslationBatchJSON(reply, batch.length);
          var toSave = [];
          for (var k = 0; k < parsed.length; k++) {
            var pItem = parsed[k];
            var src = batch[pItem.i];
            if (src && pItem.t) {
              toSave.push({
                key: src.key,
                bookId: bookId,
                targetLang: targetLang,
                translated: safeStr(pItem.t),
                updatedAt: Date.now()
              });
            }
          }
          translatedTotal += toSave.length;
          return saveEntriesToDB(toSave).then(function () {
            notifyUpdated();
            return runNextBatch();
          });
        });
      }

      return runNextBatch();
    });
  }

  function renderTranslateSvg(R) {
    return R.createElement(
      "svg",
      {
        width: 15,
        height: 15,
        viewBox: "0 0 24 24",
        fill: "none",
        stroke: "currentColor",
        strokeWidth: 1.85,
        strokeLinecap: "round",
        strokeLinejoin: "round",
        style: { flexShrink: 0 }
      },
      R.createElement("path", { d: "M4 6h9M8.5 4v2" }),
      R.createElement("path", { d: "M6 6c.4 3.5 2.4 6.2 5.5 7.5" }),
      R.createElement("path", { d: "M11.5 6c-.5 3.5-2.7 6.2-6 7.5" }),
      R.createElement("path", { d: "M13.5 20l3.2-8.5L20 20" }),
      R.createElement("path", { d: "M14.7 17.3h4.1" })
    );
  }

  function ReaderTranslationSettingsSection(props) {
    var R = global.React;
    if (!R || !props) return null;

    var bookId = props.bookId;
    var pages = Array.isArray(props.pages) ? props.pages : [];
    var currentPage = Number(props.currentPage) || 0;
    var totalPages = Math.max(1, pages.length);
    var isNight = Boolean(props.isNight);
    var cardText = props.cardText || (isNight ? "#E5E2DC" : "#4A463D");
    var subtleText = props.subtleText || (isNight ? "rgba(229,226,220,0.65)" : "rgba(74,70,61,0.62)");
    var btnBg = props.btnBg || (isNight ? "rgba(255,255,255,0.08)" : "#F1EBDF");
    var borderCol = props.borderCol || (isNight ? "rgba(255,255,255,0.12)" : "rgba(92,82,66,0.15)");

    var prefsState = R.useState(readPrefs);
    var prefs = prefsState[0];
    var setPrefs = prefsState[1];

    var rangeState = R.useState({
      start: currentPage + 1,
      end: currentPage + 1
    });
    var range = rangeState[0];
    var setRange = rangeState[1];

    var busyState = R.useState(false);
    var busy = busyState[0];
    var setBusy = busyState[1];

    var msgState = R.useState("");
    var statusMsg = msgState[0];
    var setStatusMsg = msgState[1];

    var clzEngine = global.ReaderClozeQuickTransEngine;
    var wordsState = R.useState(function () {
      return clzEngine && typeof clzEngine.getWordsPerPage === "function" ? clzEngine.getWordsPerPage() : 8;
    });
    var wordsPerPage = wordsState[0];
    var setWordsPerPageState = wordsState[1];

    function changeWordsPerPage(nextVal) {
      var clamped = clzEngine && typeof clzEngine.setWordsPerPage === "function"
        ? clzEngine.setWordsPerPage(nextVal)
        : Math.max(3, Math.min(20, Number(nextVal) || 8));
      setWordsPerPageState(clamped);
    }

    R.useEffect(function () {
      var cur = Math.max(1, Math.min(totalPages, currentPage + 1));
      setRange({ start: cur, end: cur });
    }, [currentPage, totalPages]);

    R.useEffect(function () {
      if (prefs.enabled && bookId != null) {
        preloadBookTranslations(bookId);
      }
    }, [prefs.enabled, bookId]);

    function updatePrefs(patch) {
      var merged = Object.assign({}, prefs, patch);
      setPrefs(writePrefs(merged));
    }

    function applyQuickRange(count) {
      var s = Math.max(1, Math.min(totalPages, currentPage + 1));
      var e = Math.min(totalPages, s + count - 1);
      setRange({ start: s, end: e });
    }

    function handleStartTranslate() {
      if (busy) return;
      var effLang = getEffectiveTargetLang(prefs);
      var clamped = clampPageRange(range.start, range.end, totalPages);
      setRange({ start: clamped.startPage, end: clamped.endPage });
      setBusy(true);

      if (prefs.mode === "cloze" && clzEngine && typeof clzEngine.generateClozeForPageRange === "function") {
        setStatusMsg("准备生成第 " + clamped.startPage + " ~ " + clamped.endPage + " 页挖空词表（约 " + wordsPerPage + " 词/页）...");
        clzEngine.generateClozeForPageRange({
          bookId: bookId,
          pages: pages,
          startPage: clamped.startPage,
          endPage: clamped.endPage,
          targetLang: effLang,
          wordsPerPage: wordsPerPage,
          onProgress: function (p) { setStatusMsg(p.message); }
        }).then(function (res) {
          setBusy(false);
          if (res.aborted) {
            setStatusMsg("已中止，已生成的 " + res.slotCount + " 个挖空词已保留。");
          } else if (res.slotCount === 0 && res.skippedCount > 0) {
            setStatusMsg("所选页已有挖空缓存（如需按新数量重新挖空，可先点「清缓存」）。");
          } else {
            setStatusMsg("挖空生成完成：新增 " + res.slotCount + " 个目标语词槽，点击文中虚线词即可拼写校验。");
          }
        }).catch(function (err) {
          setBusy(false);
          setStatusMsg("挖空生成失败：" + (err && err.message ? err.message : "请检查 API 配置"));
        });
        return;
      }

      setStatusMsg("准备翻译第 " + clamped.startPage + " ~ " + clamped.endPage + " 页...");

      translatePageRange({
        bookId: bookId,
        pages: pages,
        startPage: clamped.startPage,
        endPage: clamped.endPage,
        targetLang: effLang,
        onProgress: function (p) {
          setStatusMsg(p.message);
        }
      }).then(function (res) {
        setBusy(false);
        if (res.aborted) {
          setStatusMsg("已中止，已翻完的 " + res.translatedCount + " 段已保留。");
        } else if (res.translatedCount === 0 && res.skippedCount > 0) {
          setStatusMsg("所选页已全部缓存译文，无需重复调用 AI。");
        } else {
          setStatusMsg("翻译完成：新增 " + res.translatedCount + " 段（缓存复用 " + res.skippedCount + " 段）。");
        }
      }).catch(function (err) {
        setBusy(false);
        setStatusMsg("翻译失败：" + (err && err.message ? err.message : "请检查 API 配置"));
      });
    }

    var pillStyle = {
      flex: 1,
      padding: "6px 8px",
      borderRadius: "9px",
      fontSize: "12px",
      fontWeight: 600,
      cursor: "pointer",
      border: "1px solid " + borderCol,
      backgroundColor: btnBg,
      color: cardText,
      textAlign: "center"
    };
    var pillActiveStyle = Object.assign({}, pillStyle, {
      border: "1.5px solid #D6724B",
      backgroundColor: isNight ? "rgba(214, 114, 75, 0.24)" : "#FBECE5",
      color: isNight ? "#F6B094" : "#B54C28"
    });

    var inputStyle = {
      width: "54px",
      padding: "4px 6px",
      borderRadius: "8px",
      border: "1px solid " + borderCol,
      backgroundColor: isNight ? "rgba(255,255,255,0.06)" : "#FFFFFF",
      color: cardText,
      fontSize: "12px",
      textAlign: "center",
      outline: "none"
    };

    return R.createElement(
      "div",
      {
        style: {
          marginTop: "6px",
          paddingTop: "12px",
          borderTop: "1px dashed " + borderCol,
          display: "flex",
          flexDirection: "column",
          gap: "10px"
        }
      },
      R.createElement(
        "div",
        { style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: "10px" } },
        R.createElement(
          "div",
          { style: { display: "flex", alignItems: "center", gap: "6px", fontSize: "13px", fontWeight: 700, color: cardText } },
          renderTranslateSvg(R),
          R.createElement("span", null, "AI 选页翻译")
        ),
        R.createElement(
          "button",
          {
            type: "button",
            onClick: function () { updatePrefs({ enabled: !prefs.enabled }); },
            style: {
              width: "42px",
              height: "24px",
              borderRadius: "999px",
              border: "none",
              padding: "2px",
              backgroundColor: prefs.enabled ? "#D6724B" : (isNight ? "rgba(255,255,255,0.2)" : "#D8D2C5"),
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              justifyContent: prefs.enabled ? "flex-end" : "flex-start",
              transition: "background-color 0.18s ease"
            }
          },
          R.createElement("span", {
            style: {
              width: "20px",
              height: "20px",
              borderRadius: "50%",
              backgroundColor: "#FFFFFF",
              boxShadow: "0 1px 3px rgba(0,0,0,0.22)"
            }
          })
        )
      ),
      prefs.enabled
        ? R.createElement(
            "div",
            { style: { display: "flex", flexDirection: "column", gap: "9px" } },
            R.createElement(
              "div",
              { style: { display: "flex", gap: "6px" } },
              R.createElement(
                "button",
                {
                  type: "button",
                  onClick: function () { updatePrefs({ mode: "bilingual" }); },
                  style: prefs.mode === "bilingual" ? pillActiveStyle : pillStyle
                },
                "双语对照"
              ),
              R.createElement(
                "button",
                {
                  type: "button",
                  onClick: function () { updatePrefs({ mode: "target_only" }); },
                  style: prefs.mode === "target_only" ? pillActiveStyle : pillStyle
                },
                "全外文阅读"
              ),
              R.createElement(
                "button",
                {
                  type: "button",
                  onClick: function () { updatePrefs({ mode: "cloze" }); },
                  style: prefs.mode === "cloze" ? pillActiveStyle : pillStyle
                },
                "挖空阅读"
              )
            ),
            prefs.mode === "cloze"
              ? R.createElement(
                  "div",
                  { style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: "6px", fontSize: "12px", color: subtleText } },
                  R.createElement("span", null, "每页挖空约"),
                  R.createElement(
                    "div",
                    { style: { display: "flex", alignItems: "center", gap: "5px" } },
                    [5, 10, 15].map(function (preset) {
                      var act = wordsPerPage === preset;
                      return R.createElement(
                        "button",
                        {
                          key: preset,
                          type: "button",
                          onClick: function () { changeWordsPerPage(preset); },
                          style: {
                            padding: "3px 7px",
                            borderRadius: "7px",
                            fontSize: "11px",
                            fontWeight: 600,
                            cursor: "pointer",
                            border: act ? "1px solid #D6724B" : "1px solid " + borderCol,
                            backgroundColor: act ? (isNight ? "rgba(214,114,75,0.22)" : "#FBECE5") : btnBg,
                            color: act ? (isNight ? "#F6B094" : "#B54C28") : cardText
                          }
                        },
                        preset + "词"
                      );
                    }),
                    R.createElement("button", { type: "button", onClick: function () { changeWordsPerPage(wordsPerPage - 1); }, style: { width: "24px", height: "24px", borderRadius: "6px", border: "1px solid " + borderCol, backgroundColor: btnBg, color: cardText, cursor: "pointer", fontWeight: 700, padding: 0 } }, "-"),
                    R.createElement("span", { style: { minWidth: "30px", textAlign: "center", fontWeight: 700, color: cardText, fontVariantNumeric: "tabular-nums" } }, wordsPerPage + "词"),
                    R.createElement("button", { type: "button", onClick: function () { changeWordsPerPage(wordsPerPage + 1); }, style: { width: "24px", height: "24px", borderRadius: "6px", border: "1px solid " + borderCol, backgroundColor: btnBg, color: cardText, cursor: "pointer", fontWeight: 700, padding: 0 } }, "+")
                  )
                )
              : null,
            R.createElement(
              "div",
              { style: { display: "flex", alignItems: "center", gap: "8px" } },
              R.createElement("span", { style: { fontSize: "12px", color: subtleText, flexShrink: 0 } }, "目标语种"),
              R.createElement(
                "select",
                {
                  value: prefs.targetLang,
                  onChange: function (e) { updatePrefs({ targetLang: e.target.value }); },
                  style: {
                    flex: 1,
                    padding: "6px 8px",
                    borderRadius: "9px",
                    border: "1px solid " + borderCol,
                    backgroundColor: isNight ? "#2F3238" : "#FFFFFF",
                    color: cardText,
                    fontSize: "12px",
                    outline: "none"
                  }
                },
                PRESET_LANGUAGES.map(function (lang) {
                  return R.createElement("option", { key: lang, value: lang }, lang);
                })
              )
            ),
            prefs.targetLang === "自定义语言"
              ? R.createElement("input", {
                  type: "text",
                  value: prefs.customLang,
                  placeholder: "输入任意目标语言（如：意大利语、拉丁语、古英语）",
                  onChange: function (e) { updatePrefs({ customLang: e.target.value }); },
                  style: {
                    width: "100%",
                    padding: "6px 10px",
                    borderRadius: "9px",
                    border: "1px solid " + borderCol,
                    backgroundColor: isNight ? "rgba(255,255,255,0.06)" : "#FFFFFF",
                    color: cardText,
                    fontSize: "12px",
                    outline: "none"
                  }
                })
              : null,
            R.createElement(
              "div",
              { style: { display: "flex", flexDirection: "column", gap: "6px" } },
              R.createElement(
                "div",
                { style: { display: "flex", gap: "6px" } },
                R.createElement("button", { type: "button", onClick: function () { applyQuickRange(1); }, style: Object.assign({}, pillStyle, { fontSize: "11px", padding: "5px 4px" }) }, "仅当前页"),
                R.createElement("button", { type: "button", onClick: function () { applyQuickRange(3); }, style: Object.assign({}, pillStyle, { fontSize: "11px", padding: "5px 4px" }) }, "本页起 3 页"),
                R.createElement("button", { type: "button", onClick: function () { applyQuickRange(5); }, style: Object.assign({}, pillStyle, { fontSize: "11px", padding: "5px 4px" }) }, "本页起 5 页")
              ),
              R.createElement(
                "div",
                { style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: "6px", fontSize: "12px", color: subtleText } },
                R.createElement("span", null, "翻译页码（共 " + totalPages + " 页，单批≤10页）"),
                R.createElement(
                  "div",
                  { style: { display: "flex", alignItems: "center", gap: "4px" } },
                  R.createElement("input", {
                    type: "number",
                    min: 1,
                    max: totalPages,
                    value: range.start,
                    onChange: function (e) { setRange({ start: Number(e.target.value) || 1, end: range.end }); },
                    style: inputStyle
                  }),
                  R.createElement("span", null, "~"),
                  R.createElement("input", {
                    type: "number",
                    min: 1,
                    max: totalPages,
                    value: range.end,
                    onChange: function (e) { setRange({ start: range.start, end: Number(e.target.value) || range.start }); },
                    style: inputStyle
                  })
                )
              )
            ),
            R.createElement(
              "div",
              { style: { display: "flex", gap: "8px", alignItems: "center" } },
              busy
                ? R.createElement(
                    "button",
                    {
                      type: "button",
                      onClick: function () {
                        abortTranslation();
                        if (clzEngine && typeof clzEngine.abortClozeGeneration === "function") clzEngine.abortClozeGeneration();
                      },
                      style: {
                        flex: 1,
                        padding: "8px 12px",
                        borderRadius: "10px",
                        border: "1px solid #C85A44",
                        backgroundColor: "#C85A44",
                        color: "#FFFFFF",
                        fontSize: "12px",
                        fontWeight: 700,
                        cursor: "pointer"
                      }
                    },
                    "停止"
                  )
                : R.createElement(
                    "button",
                    {
                      type: "button",
                      onClick: handleStartTranslate,
                      style: {
                        flex: 1,
                        padding: "8px 12px",
                        borderRadius: "10px",
                        border: "none",
                        backgroundColor: "#D6724B",
                        color: "#FFFFFF",
                        fontSize: "12px",
                        fontWeight: 700,
                        cursor: "pointer"
                      }
                    },
                    prefs.mode === "cloze" ? "生成所选页挖空词" : "开始翻译所选页"
                  ),
              R.createElement(
                "button",
                {
                  type: "button",
                  disabled: busy,
                  onClick: function () {
                    var jobs = [clearBookTranslations(bookId)];
                    if (clzEngine && typeof clzEngine.clearBookCloze === "function") {
                      jobs.push(clzEngine.clearBookCloze(bookId));
                    }
                    Promise.all(jobs).then(function () {
                      setStatusMsg("已清除本书译文与挖空缓存。");
                    });
                  },
                  style: {
                    padding: "8px 10px",
                    borderRadius: "10px",
                    border: "1px solid " + borderCol,
                    backgroundColor: btnBg,
                    color: subtleText,
                    fontSize: "11px",
                    cursor: busy ? "default" : "pointer",
                    opacity: busy ? 0.5 : 1
                  }
                },
                "清缓存"
              )
            ),
            statusMsg
              ? R.createElement(
                  "div",
                  { style: { fontSize: "11px", color: subtleText, lineHeight: 1.45 } },
                  statusMsg
                )
              : null
          )
        : null
    );
  }

  global.ReaderTranslationEngine = {
    version: VERSION,
    PRESET_LANGUAGES: PRESET_LANGUAGES,
    hashParagraph: hashParagraph,
    makeCacheKey: makeCacheKey,
    readPrefs: readPrefs,
    writePrefs: writePrefs,
    getEffectiveTargetLang: getEffectiveTargetLang,
    getActiveTranslationConfig: getActiveTranslationConfig,
    getTranslatedText: getTranslatedText,
    stripBlockPrefix: stripBlockPrefix,
    preloadBookTranslations: preloadBookTranslations,
    clearBookTranslations: clearBookTranslations,
    parseTranslationBatchJSON: parseTranslationBatchJSON,
    clampPageRange: clampPageRange,
    translatePageRange: translatePageRange,
    abortTranslation: abortTranslation,
    ReaderTranslationSettingsSection: ReaderTranslationSettingsSection
  };
})(typeof window !== "undefined" ? window : globalThis);

