(function (global) {
  "use strict";

  var VERSION = "1.0.0";
  var DB_NAME = "wereadPosterDB";
  var STORE_NAME = "state";
  var STATE_KEY = "dataset_v1";
  var CFG_KEY = "weread_skill_cfg_v1";
  var LLM_TIMEOUT_MS = 95000;

  var CATEGORIES = ["文学小说", "历史传记", "社科心理", "哲学思想", "艺术生活", "专业科普", "其他"];

  var CF_WORKER_SNIPPET = [
    "// 微信读书 Agent Skill 专属 Cloudflare Worker（完整独立版，直接全选粘贴部署）",
    "const CORS = {",
    "  'Access-Control-Allow-Origin': '*',",
    "  'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',",
    "  'Access-Control-Allow-Headers': 'Content-Type, Authorization, Accept'",
    "};",
    "",
    "export default {",
    "  async fetch(request, env) {",
    "    if (request.method === 'OPTIONS') {",
    "      return new Response(null, { status: 204, headers: CORS });",
    "    }",
    "    const url = new URL(request.url);",
    "    if (request.method === 'GET') {",
    "      return new Response(JSON.stringify({",
    "        ok: true,",
    "        service: 'weread-skill-cors-gateway',",
    "        hasEnvKey: Boolean(env && env.WEREAD_SKILL_KEY)",
    "      }), { status: 200, headers: { 'Content-Type': 'application/json', ...CORS } });",
    "    }",
    "    const auth = request.headers.get('Authorization') ||",
    "      (env && env.WEREAD_SKILL_KEY ? ('Bearer ' + env.WEREAD_SKILL_KEY) : '');",
    "    if (!auth) {",
    "      return new Response(JSON.stringify({ error: 'Missing Authorization Bearer wrk-... key' }), {",
    "        status: 401, headers: { 'Content-Type': 'application/json', ...CORS }",
    "      });",
    "    }",
    "    const up = await fetch('https://i.weread.qq.com/api/agent/gateway', {",
    "      method: 'POST',",
    "      headers: { 'Authorization': auth, 'Content-Type': 'application/json', 'Accept': 'application/json' },",
    "      body: await request.text()",
    "    });",
    "    return new Response(await up.text(), {",
    "      status: up.status,",
    "      headers: { 'Content-Type': up.headers.get('Content-Type') || 'application/json', ...CORS }",
    "    });",
    "  }",
    "};"
  ].join("\n");

  var STOPWORDS = {
    "我们": 1, "你们": 1, "他们": 1, "自己": 1, "一个": 1, "没有": 1, "什么": 1, "这个": 1, "那个": 1,
    "这样": 1, "那样": 1, "可以": 1, "不是": 1, "不会": 1, "不能": 1, "已经": 1, "因为": 1, "所以": 1,
    "但是": 1, "如果": 1, "虽然": 1, "还是": 1, "就是": 1, "只是": 1, "其实": 1, "不过": 1, "而且": 1,
    "或者": 1, "应该": 1, "可能": 1, "一种": 1, "一样": 1, "时候": 1, "东西": 1, "地方": 1, "觉得": 1,
    "知道": 1, "认为": 1, "以及": 1, "关于": 1, "对于": 1, "通过": 1, "为了": 1, "正在": 1, "曾经": 1,
    "非常": 1, "特别": 1, "比较": 1, "一些": 1, "一点": 1, "一下": 1, "人们": 1, "所有": 1, "一切": 1,
    "成为": 1, "开始": 1, "继续": 1, "需要": 1, "之间": 1, "之中": 1, "之后": 1, "之前": 1, "本书": 1,
    "作者": 1, "阅读": 1, "the": 1, "and": 1, "that": 1, "this": 1, "with": 1, "from": 1, "have": 1
  };

  function safeStr(val) {
    if (val == null) return "";
    return String(val).trim();
  }

  function formatDuration(totalSec) {
    var s = Math.max(0, Math.round(Number(totalSec) || 0));
    var mins = Math.round(s / 60);
    var h = Math.floor(mins / 60);
    var m = mins % 60;
    if (h > 0) return h + " 小时 " + (m > 0 ? m + " 分" : "");
    return mins + " 分钟";
  }

  function readSkillCfg() {
    var fb = { proxyUrl: "", apiKey: "" };
    try {
      if (typeof localStorage === "undefined") return fb;
      var raw = localStorage.getItem(CFG_KEY);
      if (!raw) return fb;
      var p = JSON.parse(raw);
      return { proxyUrl: safeStr(p && p.proxyUrl), apiKey: safeStr(p && p.apiKey) };
    } catch (e) { return fb; }
  }

  function saveSkillCfg(next) {
    var clean = { proxyUrl: safeStr(next && next.proxyUrl), apiKey: safeStr(next && next.apiKey) };
    try {
      if (typeof localStorage !== "undefined") localStorage.setItem(CFG_KEY, JSON.stringify(clean));
    } catch (e) {}
    return clean;
  }

  // ---------------------------------------------------------------------------
  // 1. IndexedDB Persistence (wereadPosterDB)
  // ---------------------------------------------------------------------------
  function openDB() {
    return new Promise(function (resolve, reject) {
      if (typeof indexedDB === "undefined") return reject(new Error("IndexedDB unavailable"));
      var req = indexedDB.open(DB_NAME, 1);
      req.onerror = function () { reject(req.error); };
      req.onupgradeneeded = function (ev) {
        var db = ev.target.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: "key" });
        }
      };
      req.onsuccess = function () { resolve(req.result); };
    });
  }

  function createEmptyDataset(year) {
    return {
      key: STATE_KEY,
      year: Number(year) || new Date().getFullYear(),
      summary: { totalDurationSec: 0, totalReadingDays: 0, longestStreakDays: 0 },
      books: [],
      notes: [],
      monthlyObservations: {},
      readingMap: {},
      updatedAt: Date.now()
    };
  }

  function loadDataset() {
    return openDB()
      .then(function (db) {
        return new Promise(function (resolve) {
          try {
            var tx = db.transaction([STORE_NAME], "readonly");
            var req = tx.objectStore(STORE_NAME).get(STATE_KEY);
            req.onsuccess = function () { resolve(req.result || createEmptyDataset()); };
            req.onerror = function () { resolve(createEmptyDataset()); };
          } catch (e) { resolve(createEmptyDataset()); }
        });
      })
      .catch(function () { return createEmptyDataset(); });
  }

  function saveDataset(ds) {
    var rec = Object.assign({}, createEmptyDataset(ds && ds.year), ds || {}, {
      key: STATE_KEY,
      updatedAt: Date.now()
    });
    return openDB()
      .then(function (db) {
        return new Promise(function (resolve) {
          try {
            var tx = db.transaction([STORE_NAME], "readwrite");
            tx.objectStore(STORE_NAME).put(rec);
            tx.oncomplete = function () { resolve(rec); };
            tx.onerror = function () { resolve(rec); };
          } catch (e) { resolve(rec); }
        });
      })
      .catch(function () { return rec; });
  }

  // ---------------------------------------------------------------------------
  // 2. Import Parsers (readneo JSON / Markdown + Skill Proxy + Sample Data)
  // ---------------------------------------------------------------------------
  function inferCategory(rawCat, title) {
    var s = (safeStr(rawCat) + " " + safeStr(title)).toLowerCase();
    if (/历史|史记|传记|王朝|帝国|明朝|汉|唐|宋|年代/.test(s)) return "历史传记";
    if (/心理|社会|经济|人类|传播|政治|文化|认知|行为/.test(s)) return "社科心理";
    if (/哲学|存在|伦理|逻辑|思想|禅|道|尼采|康德/.test(s)) return "哲学思想";
    if (/艺术|设计|建筑|美学|电影|音乐|生活|茶|饮食/.test(s)) return "艺术生活";
    if (/科学|算法|数学|物理|生物|技术|编程|医学/.test(s)) return "专业科普";
    if (/小说|散文|诗|故事|文学|集|录/.test(s)) return "文学小说";
    return CATEGORIES.indexOf(safeStr(rawCat)) !== -1 ? safeStr(rawCat) : "文学小说";
  }

  function inferStatus(b) {
    if (!b) return "unfinished";
    var st = safeStr(b.status).toLowerCase();
    if (st === "finished" || st === "done" || st === "已读完") return "finished";
    if (st === "skimmed" || st === "浅读") return "skimmed";
    if (st === "unfinished" || st === "未完待续") return "unfinished";
    var prog = Number(b.progress || b.readingProgress || 0);
    if (b.finished || b.finishReading || prog >= 90) return "finished";
    if (prog > 0 && prog < 20) return "skimmed";
    return "unfinished";
  }

  function extractYearFromAny(val) {
    if (typeof val === "number" && val >= 2000 && val <= 2100) return Math.round(val);
    if (typeof val === "number" && val > 1000000000) {
      var ms = val < 10000000000 ? val * 1000 : val;
      var d = new Date(ms);
      if (!isNaN(d.getTime())) return d.getFullYear();
    }
    if (typeof val === "string") {
      var m = val.match(/(20\d{2})/);
      if (m) return Number(m[1]);
    }
    return 0;
  }

  function extractMonthFromAny(val) {
    if (typeof val === "number" && val >= 1 && val <= 12) return Math.round(val);
    if (typeof val === "number" && val > 1000000000) {
      var ms = val < 10000000000 ? val * 1000 : val;
      var d = new Date(ms);
      if (!isNaN(d.getTime())) return d.getMonth() + 1;
    }
    if (typeof val === "string") {
      var m = val.match(/(\d{4})[-\/.](\d{1,2})/);
      if (m) return Math.max(1, Math.min(12, Number(m[2])));
    }
    return new Date().getMonth() + 1;
  }

  function parseReadDataStats(rdObj, targetYear) {
    var out = { yearDurationSec: 0, yearReadingDays: 0, totalDurationSec: 0, totalReadingDays: 0 };
    if (!rdObj || typeof rdObj !== "object") return out;
    var root = rdObj.data || rdObj;

    // 1. Direct summary fields
    var directSec = Number(root.totalReadTime || root.readingTime || root.totalDurationSec || root.readTime || 0);
    var directDays = Number(root.readDays || root.totalReadingDays || root.readingDays || root.readDayCount || 0);
    if (directSec > 0) out.totalDurationSec = directSec;
    if (directDays > 0) out.totalReadingDays = directDays;

    // 2. readTimes map: { "<unix_sec>": <seconds>, ... } (WeRead /readdata/detail standard format)
    var rtMap = root.readTimes || root.readTimeMap || root.dailyReadTimes || null;
    if (rtMap && typeof rtMap === "object" && !Array.isArray(rtMap)) {
      var ySec = 0, yDays = 0, aSec = 0, aDays = 0;
      Object.keys(rtMap).forEach(function (k) {
        var sec = Number(rtMap[k]) || 0;
        if (sec <= 0) return;
        aSec += sec;
        aDays += 1;
        var ts = Number(k);
        var y = extractYearFromAny(ts > 0 ? ts : k);
        if (!targetYear || y === targetYear) {
          ySec += sec;
          yDays += 1;
        }
      });
      if (ySec > 0) out.yearDurationSec = ySec;
      if (yDays > 0) out.yearReadingDays = yDays;
      if (aSec > out.totalDurationSec) out.totalDurationSec = aSec;
      if (aDays > out.totalReadingDays) out.totalReadingDays = aDays;
    }

    // 3. Array form: [{ timestamp/date, readTime/duration }]
    var rtArr = Array.isArray(root.readTimes) ? root.readTimes : (Array.isArray(root.records) ? root.records : null);
    if (rtArr) {
      var aySec = 0, ayDays = 0, aaSec = 0, aaDays = 0;
      rtArr.forEach(function (it) {
        if (!it) return;
        var sec = Number(it.readTime || it.readingTime || it.duration || it.seconds || 0);
        if (sec <= 0) return;
        aaSec += sec;
        aaDays += 1;
        var y = extractYearFromAny(it.timestamp || it.time || it.date || it.baseTime);
        if (!targetYear || y === targetYear) {
          aySec += sec;
          ayDays += 1;
        }
      });
      if (aySec > out.yearDurationSec) out.yearDurationSec = aySec;
      if (ayDays > out.yearReadingDays) out.yearReadingDays = ayDays;
      if (aaSec > out.totalDurationSec) out.totalDurationSec = aaSec;
      if (aaDays > out.totalReadingDays) out.totalReadingDays = aaDays;
    }

    return out;
  }

  function parseReadneoImport(rawText, fileName) {
    var txt = safeStr(rawText);
    var year = new Date().getFullYear();
    var books = [];
    var notes = [];
    var summary = { totalDurationSec: 0, totalReadingDays: 0, longestStreakDays: 0 };

    if (!txt) return createEmptyDataset(year);

    // 1. JSON format (readneo export / WeRead Skill JSON)
    if (txt[0] === "{" || txt[0] === "[") {
      try {
        var parsed = JSON.parse(txt);
        var rawBooks = Array.isArray(parsed)
          ? parsed
          : (parsed.books || parsed.shelf || parsed.bookList || []);
        var rawNotes = !Array.isArray(parsed)
          ? (parsed.notes || parsed.highlights || parsed.bookmarks || [])
          : [];
        var rawReviews = !Array.isArray(parsed) ? (parsed.reviews || parsed.thoughts || []) : [];

        if (!Array.isArray(parsed) && parsed.summary) {
          summary.totalDurationSec = Number(parsed.summary.totalDurationSec || parsed.summary.readingTime || 0);
          summary.totalReadingDays = Number(parsed.summary.totalReadingDays || parsed.summary.readingDays || 0);
          summary.yearDurationSec = Number(parsed.summary.yearDurationSec || 0);
          summary.yearReadingDays = Number(parsed.summary.yearReadingDays || 0);
          summary.cloudTotalNotes = Number(parsed.summary.cloudTotalNotes || 0);
          summary.longestStreakDays = Number(parsed.summary.longestStreakDays || 0);
          if (parsed.year) year = Number(parsed.year) || year;
        }

        for (var i = 0; i < rawBooks.length; i++) {
          var rb = rawBooks[i];
          if (!rb || typeof rb !== "object") continue;
          var bid = String(rb.bookId || rb.id || ("wr_" + i));
          var title = safeStr(rb.title || rb.name) || "未命名书籍";
          var timeVal = rb.finishTime || rb.readUpdateTime || rb.updateTime || rb.lastReadingDate || rb.sort || 0;
          var month = extractMonthFromAny(rb.month || timeVal);
          var readYear = extractYearFromAny(rb.readYear || rb.year || timeVal);
          var readMin = Math.round((Number(rb.readingTime || rb.durationSec || 0) / 60) || Number(rb.readMinutes || 0));
          books.push({
            id: bid,
            title: title,
            author: safeStr(rb.author) || "佚名",
            category: inferCategory(rb.category || rb.categories, title),
            cover: safeStr(rb.cover),
            month: month,
            readYear: readYear,
            status: inferStatus(rb),
            isPaper: Boolean(rb.isPaper),
            readMinutes: readMin
          });
          if (Array.isArray(rb.highlights)) {
            rb.highlights.forEach(function (hl, hi) {
              var q = safeStr(typeof hl === "string" ? hl : (hl.markText || hl.quote || hl.text));
              if (q) {
                notes.push({
                  id: "n_" + bid + "_h_" + hi,
                  bookId: bid,
                  bookTitle: title,
                  month: extractMonthFromAny((hl && hl.createTime) || month),
                  kind: "highlight",
                  text: q,
                  thoughtText: safeStr(hl && (hl.note || hl.abstract || hl.thought))
                });
              }
            });
          }
        }

        for (var j = 0; j < rawNotes.length; j++) {
          var rn = rawNotes[j];
          if (!rn) continue;
          var nBid = String(rn.bookId || rn.id || "unknown");
          var nTitle = safeStr(rn.bookTitle || rn.title) || "未命名书籍";
          var nKind = safeStr(rn.kind) || (safeStr(rn.thoughtText || rn.thought || rn.content) ? "thought" : "highlight");
          var nText = safeStr(rn.text || rn.markText || rn.quote || rn.abstract);
          var nThought = safeStr(rn.thoughtText || rn.thought || rn.note || (nKind === "thought" ? rn.content : ""));
          if (nText || nThought) {
            notes.push({
              id: "n_imp_" + j,
              bookId: nBid,
              bookTitle: nTitle,
              month: extractMonthFromAny(rn.month || rn.createTime),
              readYear: extractYearFromAny(rn.readYear || rn.year || rn.createTime),
              kind: nThought ? "thought" : (nKind === "excerpt" ? "excerpt" : "highlight"),
              text: nText || nThought,
              thoughtText: nThought
            });
          }
        }

        for (var r = 0; r < rawReviews.length; r++) {
          var rv = rawReviews[r];
          if (!rv) continue;
          var rThought = safeStr(rv.content || rv.thought || rv.text);
          var rQuote = safeStr(rv.abstract || rv.quote);
          if (rThought || rQuote) {
            notes.push({
              id: "rv_imp_" + r,
              bookId: String(rv.bookId || "unknown"),
              bookTitle: safeStr(rv.bookTitle || rv.title) || "未命名书籍",
              month: extractMonthFromAny(rv.month || rv.createTime),
              kind: "thought",
              text: rQuote || rThought,
              thoughtText: rThought
            });
          }
        }

        if (summary.totalDurationSec === 0) {
          summary.totalDurationSec = books.reduce(function (acc, b) { return acc + (b.readMinutes || 0) * 60; }, 0);
        }
        if (summary.totalReadingDays === 0 && summary.totalDurationSec > 0) {
          summary.totalReadingDays = Math.max(1, Math.round(summary.totalDurationSec / 2400));
        }

        return {
          key: STATE_KEY,
          year: year,
          summary: summary,
          books: books,
          notes: notes,
          monthlyObservations: {},
          readingMap: {},
          updatedAt: Date.now()
        };
      } catch (e) {}
    }

    // 2. Markdown format (readneo exported Markdown note file, supports single or multi-book)
    var mdTitle = safeStr(fileName).replace(/\.(md|txt)$/i, "") || "导入的微信读书笔记";
    var mdBookId = "md_" + Date.now() + "_0";
    var lines = txt.split(/\r?\n/);
    var curMonth = new Date().getMonth() + 1;
    var mdBooksMap = {};
    var mdBookIdx = 0;

    function ensureMdBook(bid, title) {
      if (!mdBooksMap[bid]) {
        mdBooksMap[bid] = {
          id: bid,
          title: title,
          author: "微信读书导入",
          category: inferCategory("", title),
          cover: "",
          month: curMonth,
          status: "finished",
          isPaper: false,
          readMinutes: 30,
          _noteCount: 0
        };
      }
      return mdBooksMap[bid];
    }

    var sawHeading = false;
    for (var li = 0; li < lines.length; li++) {
      var ln = lines[li].trim();
      if (!ln) continue;
      if (ln.indexOf("# ") === 0) {
        mdTitle = safeStr(ln.slice(2)) || mdTitle;
        if (sawHeading) {
          mdBookIdx += 1;
          mdBookId = "md_" + Date.now() + "_" + mdBookIdx;
        }
        sawHeading = true;
        ensureMdBook(mdBookId, mdTitle);
      } else if (ln.indexOf("> ") === 0) {
        var qTxt = safeStr(ln.slice(2));
        if (qTxt.length >= 4) {
          var b1 = ensureMdBook(mdBookId, mdTitle);
          b1._noteCount += 1;
          notes.push({ id: "md_h_" + li, bookId: mdBookId, bookTitle: mdTitle, month: curMonth, kind: "highlight", text: qTxt, thoughtText: "" });
        }
      } else if (
        ln.indexOf("- ") === 0 ||
        ln.indexOf("\uD83D\uDCAD") === 0 ||
        ln.indexOf("想法：") === 0 ||
        ln.indexOf("想法:") === 0 ||
        ln.indexOf("点评：") === 0 ||
        ln.indexOf("点评:") === 0
      ) {
        var tTxt = safeStr(ln.replace(/^([-*]|\uD83D\uDCAD|想法[:：]|点评[:：])\s*/, ""));
        if (tTxt.length >= 3) {
          var b2 = ensureMdBook(mdBookId, mdTitle);
          b2._noteCount += 1;
          notes.push({ id: "md_t_" + li, bookId: mdBookId, bookTitle: mdTitle, month: curMonth, kind: "thought", text: tTxt, thoughtText: tTxt });
        }
      }
    }
    var mdKeys = Object.keys(mdBooksMap);
    if (mdKeys.length === 0) ensureMdBook(mdBookId, mdTitle);
    Object.keys(mdBooksMap).forEach(function (k) {
      var mb = mdBooksMap[k];
      mb.readMinutes = Math.max(30, mb._noteCount * 8);
      delete mb._noteCount;
      books.push(mb);
    });
    summary.totalDurationSec = books.reduce(function (acc, b) { return acc + (b.readMinutes || 0) * 60; }, 0);
    summary.totalReadingDays = 1;

    return {
      key: STATE_KEY,
      year: year,
      summary: summary,
      books: books,
      notes: notes,
      monthlyObservations: {},
      readingMap: {},
      updatedAt: Date.now()
    };
  }

  function callWeReadGateway(gatewayUrl, apiKey, payload) {
    var headers = { "Content-Type": "application/json", "Accept": "application/json" };
    if (apiKey) {
      headers["Authorization"] = apiKey.indexOf("Bearer ") === 0 ? apiKey : ("Bearer " + apiKey);
    }
    return fetch(gatewayUrl, {
      method: "POST",
      headers: headers,
      body: JSON.stringify(Object.assign({ skill_version: "1.0.4" }, payload || {}))
    }).then(function (resp) {
      return resp.text().then(function (txt) {
        var data = null;
        try { data = JSON.parse(txt); } catch (e) {}
        if (resp.status === 403 || resp.status === 429) {
          throw new Error("HTTP " + resp.status + " 触发微信读书频率限制，请等待 10~15 分钟后再点同步（勿连续重试）");
        }
        if (data && typeof data === "object") {
          if (data.errcode && Number(data.errcode) !== 0) {
            throw new Error(data.errmsg || ("WeRead errcode " + data.errcode));
          }
          return data;
        }
        if (!resp.ok) {
          throw new Error("接口返回 HTTP " + resp.status + (txt ? (" · " + txt.slice(0, 80)) : ""));
        }
        return {};
      });
    });
  }

  function delayMs(ms) {
    return new Promise(function (resolve) { setTimeout(resolve, ms); });
  }

  function syncViaSkillProxy(opts) {
    var o = opts || {};
    var proxy = safeStr(o.proxyUrl).replace(/\/+$/, "");
    var apiKey = safeStr(o.apiKey);
    if (!proxy) {
      return Promise.reject(new Error("请先填写你的 Cloudflare Worker 地址（如 https://xxx.workers.dev）"));
    }
    if (typeof fetch !== "function") {
      return Promise.reject(new Error("当前环境不支持网络请求"));
    }
    var gatewayUrl = /\/weread(\/|$)/i.test(proxy) ? proxy : (proxy + "/weread");
    var currentYear = new Date().getFullYear();

    // 1. 严格对齐 readneo 规范，串行温和拉取 4 个核心接口（防 QPS 触发 403 频控）
    var shelfRes, nbRes, rdYearRes, rdAllRes;
    return callWeReadGateway(gatewayUrl, apiKey, { api_name: "/shelf/sync" })
      .then(function (r) { shelfRes = r || {}; return delayMs(200); })
      .then(function () { return callWeReadGateway(gatewayUrl, apiKey, { api_name: "/user/notebooks", count: 200 }).catch(function () { return null; }); })
      .then(function (r) { nbRes = r || {}; return delayMs(200); })
      .then(function () { return callWeReadGateway(gatewayUrl, apiKey, { api_name: "/readdata/detail", mode: "annually" }).catch(function () { return null; }); })
      .then(function (r) { rdYearRes = r || null; return delayMs(200); })
      .then(function () { return callWeReadGateway(gatewayUrl, apiKey, { api_name: "/readdata/detail", mode: "overall" }).catch(function () { return null; }); })
      .then(function (r) {
        rdAllRes = r || null;
        return [shelfRes, nbRes, rdYearRes, rdAllRes];
      }).then(function (quad) {
      var shelfRes = quad[0] || {};
      var nbRes = quad[1] || {};
      var rdYearRes = quad[2] || null;
      var rdAllRes = quad[3] || null;
      var shelfData = shelfRes.data || shelfRes;
      var nbData = nbRes.data || nbRes;

      var yearStats = parseReadDataStats(rdYearRes, currentYear);
      var allStats = parseReadDataStats(rdAllRes, 0);

      var shelfBooks = Array.isArray(shelfData.books) ? shelfData.books : [];
      var shelfAlbums = Array.isArray(shelfData.albums) ? shelfData.albums : [];
      var rawBooks = shelfBooks.concat(shelfAlbums);
      var progressList = Array.isArray(shelfData.bookProgress) ? shelfData.bookProgress : [];
      var progById = {};
      progressList.forEach(function (p) {
        if (p && p.bookId) progById[String(p.bookId)] = p;
      });

      var notebooks = Array.isArray(nbData.books) ? nbData.books : [];
      var sumNbNotes = 0;
      var nbById = {};
      notebooks.forEach(function (nb) {
        var bid = String((nb && nb.bookId) || (nb && nb.book && nb.book.bookId) || "");
        if (bid) nbById[bid] = nb;
        sumNbNotes += (Number(nb && nb.noteCount) || 0) + (Number(nb && nb.reviewCount) || 0) + (Number(nb && nb.bookmarkCount) || 0);
      });
      var cloudTotalNotes = Math.max(Number(nbData.totalNoteCount || 0), sumNbNotes);

      var mergedBooks = rawBooks.map(function (item) {
        var b = (item && item.bookInfo) ? item.bookInfo : item;
        var bid = String((b && (b.bookId || b.id)) || "");
        var pr = progById[bid] || {};
        var nb = nbById[bid] || {};
        var bestTime = (b && (b.finishTime || b.readUpdateTime || b.updateTime)) || pr.updateTime || nb.sort || 0;
        var isFin = Boolean((b && (b.finished || b.isFinished || b.finishReading)) || Number(pr.progress || (nb && nb.readingProgress) || 0) >= 95);
        return Object.assign({}, b, {
          bookId: bid,
          readingTime: Number((b && (b.recordReadingTime || b.readingTime)) || pr.recordReadingTime || pr.readingTime || 0),
          progress: Number((b && b.progress) || pr.progress || (nb && nb.readingProgress) || 0),
          finishReading: isFin ? 1 : 0,
          updateTime: bestTime,
          readYear: extractYearFromAny(bestTime)
        });
      });

      // 补充仅出现在笔记本里、不在书架里的书
      var seenIds = {};
      mergedBooks.forEach(function (b) { seenIds[String(b.bookId || b.id || "")] = true; });
      notebooks.forEach(function (nb) {
        var bk = (nb && nb.book) || nb;
        var bid = String((bk && (bk.bookId || bk.id)) || (nb && nb.bookId) || "");
        if (bid && !seenIds[bid]) {
          seenIds[bid] = true;
          var t = nb.sort || (bk && bk.updateTime) || 0;
          mergedBooks.push(Object.assign({}, bk, {
            bookId: bid,
            progress: Number(nb.readingProgress || 0),
            finishReading: Number(nb.readingProgress || 0) >= 95 ? 1 : 0,
            updateTime: t,
            readYear: extractYearFromAny(t)
          }));
        }
      });

      var rateLimited = false;
      function runPacedBatches(items, batchSize, pauseMs, workerFn) {
        var c = Promise.resolve();
        for (var i = 0; i < items.length; i += batchSize) {
          (function (slice, isFirst) {
            c = c.then(function () {
              if (rateLimited) return;
              return (isFirst ? Promise.resolve() : delayMs(pauseMs)).then(function () {
                if (rateLimited) return;
                return Promise.all(slice.map(workerFn));
              });
            });
          })(items.slice(i, i + batchSize), i === 0);
        }
        return c;
      }

      // 2. 温和串行拉取近期前 6 本书的阅读进度 (/book/getprogress，每本间隔 350ms，彻底防 403)
      var topRecent = mergedBooks.slice(0, 6);
      var progChain = runPacedBatches(topRecent, 1, 350, function (bk) {
        if (rateLimited) return Promise.resolve();
        var bid = String(bk.bookId || bk.id || "");
        if (!bid) return Promise.resolve();
        return callWeReadGateway(gatewayUrl, apiKey, { api_name: "/book/getprogress", bookId: bid })
          .then(function (res) {
            var bInfo = (res && res.book) || (res && res.data && res.data.book) || {};
            if (bInfo && typeof bInfo === "object") {
              var rt = Number(bInfo.recordReadingTime || bInfo.readingTime || 0);
              if (rt > 0) bk.readingTime = rt;
              if (Number(bInfo.progress) > 0) bk.progress = Number(bInfo.progress);
              if (Number(bInfo.progress) >= 95 || bInfo.finishTime) bk.finishReading = 1;
              var t = bInfo.finishTime || bInfo.updateTime || bInfo.startReadingTime || bk.updateTime || 0;
              if (t) {
                bk.updateTime = t;
                bk.readYear = extractYearFromAny(t);
              }
            }
          })
          .catch(function (err) {
            if (err && /HTTP (403|429)/.test(String(err.message || ""))) rateLimited = true;
          });
      });

      // 3. 温和拉取最近 15 本有笔记书籍的划线 (/book/bookmarklist) 与个人想法 (/review/list/mine，小写 bookid!)
      var sortedNotebooks = notebooks.slice().sort(function (a, b) {
        return (Number(b && b.sort) || 0) - (Number(a && a.sort) || 0);
      });
      var noteBooks = sortedNotebooks
        .map(function (nb) {
          var bid = String((nb && nb.bookId) || (nb && nb.book && nb.book.bookId) || "");
          var reviewCount = Number((nb && nb.reviewCount) || 0);
          return { bid: bid, hasReviews: reviewCount > 0 };
        })
        .filter(function (x) { return Boolean(x.bid); })
        .slice(0, 10);

      var collectedNotes = [];
      var notesChain = progChain.then(function () {
        return runPacedBatches(noteBooks, 1, 380, function (item) {
          if (rateLimited) return Promise.resolve();
          var bid = item.bid;
          var bmReq = callWeReadGateway(gatewayUrl, apiKey, { api_name: "/book/bookmarklist", bookId: bid }).catch(function (err) {
            if (err && /HTTP (403|429)/.test(String(err.message || ""))) rateLimited = true;
            return null;
          });
          var rvReq = item.hasReviews
            ? callWeReadGateway(gatewayUrl, apiKey, { api_name: "/review/list/mine", bookid: bid, count: 200 }).catch(function (err) {
                if (err && /HTTP (403|429)/.test(String(err.message || ""))) rateLimited = true;
                return null;
              })
            : Promise.resolve(null);
          return Promise.all([bmReq, rvReq]).then(function (resPair) {
            var bmData = (resPair[0] && (resPair[0].data || resPair[0])) || {};
            var rvData = (resPair[1] && (resPair[1].data || resPair[1])) || {};
            var bookTitle = (bmData.book && bmData.book.title) || (nbById[bid] && nbById[bid].book && nbById[bid].book.title) || "";
            var bms = Array.isArray(bmData.updated) ? bmData.updated : (Array.isArray(bmData.bookmarks) ? bmData.bookmarks : []);
            bms.forEach(function (bm) {
              if (bm && bm.markText) {
                collectedNotes.push({
                  bookId: bid,
                  bookTitle: bookTitle || bm.bookTitle || "",
                  markText: bm.markText,
                  createTime: bm.createTime || 0,
                  kind: "highlight"
                });
              }
            });
            var rvs = Array.isArray(rvData.reviews) ? rvData.reviews : [];
            rvs.forEach(function (rvWrap) {
              var rv = (rvWrap && rvWrap.review) || rvWrap;
              if (rv && (rv.content || rv.abstract)) {
                collectedNotes.push({
                  bookId: bid,
                  bookTitle: bookTitle || (rv.book && rv.book.title) || "",
                  markText: rv.abstract || "",
                  thought: rv.content || "",
                  createTime: rv.createTime || 0,
                  kind: "thought"
                });
              }
            });
          });
        });
      });

      return notesChain.then(function () {
        var booksYearSec = mergedBooks.reduce(function (acc, b) {
          return acc + (b.readYear === currentYear ? (Number(b.readingTime) || 0) : 0);
        }, 0);
        var booksAllSec = mergedBooks.reduce(function (acc, b) {
          return acc + (Number(b.readingTime) || 0);
        }, 0);
        var rdYearRoot = (rdYearRes && (rdYearRes.data || rdYearRes)) || {};
        var rdAllRoot = (rdAllRes && (rdAllRes.data || rdAllRes)) || {};
        var finalYearSec = Number(rdYearRoot.totalReadTime || 0) || yearStats.yearDurationSec || yearStats.totalDurationSec || booksYearSec;
        var finalAllSec = Math.max(Number(rdAllRoot.totalReadTime || 0), allStats.totalDurationSec || 0, finalYearSec, booksAllSec);
        var finalYearDays = Number(rdYearRoot.readDays || 0) || yearStats.yearReadingDays || yearStats.totalReadingDays || 0;
        var finalAllDays = Math.max(Number(rdAllRoot.readDays || 0), allStats.totalReadingDays || 0, finalYearDays);

        var normalizedJson = JSON.stringify({
          year: currentYear,
          summary: {
            yearDurationSec: finalYearSec,
            yearReadingDays: finalYearDays,
            totalDurationSec: finalAllSec,
            totalReadingDays: finalAllDays,
            cloudTotalNotes: Math.max(cloudTotalNotes, collectedNotes.length)
          },
          books: mergedBooks,
          notes: collectedNotes
        });
        return parseReadneoImport(normalizedJson, "weread_skill_sync.json");
      });
    });
  }

  function createSampleAnnualDataset(year) {
    var y = Number(year) || new Date().getFullYear();
    var books = [
      { id: "s1", title: "长安的荔枝", author: "马伯庸", category: "历史传记", cover: "", month: 1, status: "finished", isPaper: false, readMinutes: 310 },
      { id: "s2", title: "悉达多", author: "赫尔曼·黑塞", category: "哲学思想", cover: "", month: 2, status: "finished", isPaper: true, readMinutes: 240 },
      { id: "s3", title: "置身事内", author: "兰小欢", category: "社科心理", cover: "", month: 2, status: "skimmed", isPaper: false, readMinutes: 85 },
      { id: "s4", title: "红楼梦脂评汇校本", author: "曹雪芹", category: "文学小说", cover: "", month: 4, status: "unfinished", isPaper: true, readMinutes: 420 },
      { id: "s5", title: "额尔古纳河右岸", author: "迟子建", category: "文学小说", cover: "", month: 5, status: "finished", isPaper: false, readMinutes: 360 },
      { id: "s6", title: "认知觉醒", author: "周岭", category: "社科心理", cover: "", month: 7, status: "finished", isPaper: false, readMinutes: 270 },
      { id: "s7", title: "世说新语译注", author: "刘义庆", category: "历史传记", cover: "", month: 9, status: "finished", isPaper: false, readMinutes: 390 },
      { id: "s8", title: "沉思录", author: "马可·奥勒留", category: "哲学思想", cover: "", month: 11, status: "skimmed", isPaper: false, readMinutes: 95 }
    ];
    var notes = [
      { id: "sn1", bookId: "s1", bookTitle: "长安的荔枝", month: 1, kind: "highlight", text: "就算失败，我也想知道，自己倒在距离终点多远的地方。", thoughtText: "" },
      { id: "sn2", bookId: "s1", bookTitle: "长安的荔枝", month: 1, kind: "thought", text: "和光同尘，雨露均沾，花花轿子众人抬。", thoughtText: "小人物在庞大体制缝隙里拼命算账、守住底线的倔强，读完既辛酸又热血。" },
      { id: "sn3", bookId: "s2", bookTitle: "悉达多", month: 2, kind: "thought", text: "知识可以传授，但智慧不能。", thoughtText: "今年最平静的一晚，读纸书时忽然觉得焦虑不需要靠听别人讲道理来消除，得自己走过河水。" },
      { id: "sn4", bookId: "s5", bookTitle: "额尔古纳河右岸", month: 5, kind: "highlight", text: "没有路的时候，我们会迷路；路多了的时候，我们也会迷路。", thoughtText: "" },
      { id: "sn5", bookId: "s5", bookTitle: "额尔古纳河右岸", month: 5, kind: "thought", text: "驯鹿群在风雪中静静迁徙。", thoughtText: "面对失去和告别，驯鹿民族那种近乎苍凉的温柔让我忍不住红了眼眶。" },
      { id: "sn6", bookId: "s6", bookTitle: "认知觉醒", month: 7, kind: "excerpt", text: "元认知能力决定了一个人能否在情绪涌起时抽离出来审视自己。", thoughtText: "" },
      { id: "sn7", bookId: "s7", bookTitle: "世说新语译注", month: 9, kind: "thought", text: "乘兴而行，兴尽而返，何必见戴？", thoughtText: "魏晋名士那种不迎合、不内耗的洒脱劲儿，真适合拿来治精神内耗。" }
    ];
    return {
      key: STATE_KEY,
      year: y,
      summary: { totalDurationSec: 2170 * 60, totalReadingDays: 146, longestStreakDays: 21 },
      books: books,
      notes: notes,
      monthlyObservations: {},
      readingMap: {},
      updatedAt: Date.now()
    };
  }

  // ---------------------------------------------------------------------------
  // 3. Deterministic Weighted Word Cloud (excerpt x1, highlight x2, thought x3)
  // ---------------------------------------------------------------------------
  function tokenizeText(text) {
    var tokens = [];
    var s = safeStr(text);
    if (!s) return tokens;

    // English words (>= 3 letters)
    var enMatches = s.match(/[A-Za-z]{3,}/g) || [];
    for (var e = 0; e < enMatches.length; e++) {
      var lw = enMatches[e].toLowerCase();
      if (!STOPWORDS[lw]) tokens.push(lw);
    }

    // Chinese contiguous segments -> 2-char and 3-char terms
    var cnSegs = s.match(/[\u4e00-\u9fff]{2,}/g) || [];
    for (var i = 0; i < cnSegs.length; i++) {
      var seg = cnSegs[i];
      if (seg.length <= 4) {
        if (!STOPWORDS[seg]) tokens.push(seg);
      } else {
        for (var j = 0; j <= seg.length - 2; j++) {
          var bi = seg.slice(j, j + 2);
          if (!STOPWORDS[bi]) tokens.push(bi);
          if (j <= seg.length - 3) {
            var tri = seg.slice(j, j + 3);
            if (!STOPWORDS[tri]) tokens.push(tri);
          }
        }
      }
    }
    return tokens;
  }

  function computeWeightedWordCloud(books, notes) {
    var bList = Array.isArray(books) ? books : [];
    var nList = Array.isArray(notes) ? notes : [];
    var scores = {};
    var counts = {};
    var sources = {};

    var excerptCount = 0;
    var highlightCount = 0;
    var thoughtCount = 0;

    function ingest(text, weight, meta) {
      var toks = tokenizeText(text);
      var seenInDoc = {};
      for (var i = 0; i < toks.length; i++) {
        var w = toks[i];
        scores[w] = (scores[w] || 0) + weight;
        counts[w] = (counts[w] || 0) + 1;
        if (!seenInDoc[w]) {
          seenInDoc[w] = true;
          if (!sources[w]) sources[w] = [];
          if (sources[w].length < 4) sources[w].push(meta);
        }
      }
    }

    for (var i = 0; i < nList.length; i++) {
      var n = nList[i];
      if (!n) continue;
      if (n.kind === "excerpt") {
        excerptCount += 1;
        ingest(n.text, 1, { bookTitle: n.bookTitle, kind: "原文摘录", snippet: safeStr(n.text).slice(0, 60) });
      } else if (n.kind === "highlight") {
        highlightCount += 1;
        ingest(n.text, 2, { bookTitle: n.bookTitle, kind: "个人划线", snippet: safeStr(n.text).slice(0, 60) });
        if (safeStr(n.thoughtText)) {
          thoughtCount += 1;
          ingest(n.thoughtText, 3, { bookTitle: n.bookTitle, kind: "想法点评", snippet: safeStr(n.thoughtText).slice(0, 60) });
        }
      } else {
        if (safeStr(n.text) && safeStr(n.text) !== safeStr(n.thoughtText)) {
          highlightCount += 1;
          ingest(n.text, 2, { bookTitle: n.bookTitle, kind: "个人划线", snippet: safeStr(n.text).slice(0, 60) });
        }
        thoughtCount += 1;
        ingest(n.thoughtText || n.text, 3, { bookTitle: n.bookTitle, kind: "想法点评", snippet: safeStr(n.thoughtText || n.text).slice(0, 60) });
      }
    }

    var allWords = Object.keys(scores).map(function (w) {
      return { word: w, score: scores[w], count: counts[w], sources: sources[w] || [] };
    });
    allWords.sort(function (a, b) {
      if (b.score !== a.score) return b.score - a.score;
      return b.word.length - a.word.length;
    });

    // Deduplicate overlapping 2-char substrings covered by higher-ranked 3-4 char words
    var selected = [];
    for (var k = 0; k < allWords.length && selected.length < 34; k++) {
      var cand = allWords[k];
      var redundant = false;
      for (var s = 0; s < selected.length; s++) {
        if (selected[s].word.length > cand.word.length && selected[s].word.indexOf(cand.word) !== -1 && selected[s].score >= cand.score * 0.75) {
          redundant = true;
          break;
        }
      }
      if (!redundant) selected.push(cand);
    }

    var paperCount = bList.filter(function (b) { return b && b.isPaper; }).length;
    return {
      words: selected,
      corpusScope: {
        bookCount: bList.length,
        paperBookCount: paperCount,
        excerptCount: excerptCount,
        highlightCount: highlightCount,
        thoughtCount: thoughtCount
      }
    };
  }

  // ---------------------------------------------------------------------------
  // 4. 传讯名士书友群聊引擎（随机 3~5 位名士 + 6维人设 + 身份配置库 + 世界书 + 记忆胶囊）
  // ---------------------------------------------------------------------------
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

  function extractCharProfile6D(src, settingsMap) {
    var sMap = settingsMap || {};
    var idStr = String(src.id !== undefined ? src.id : "");
    var sf = sMap[idStr] || sMap[src.name] || {};
    var p = (src.profile && typeof src.profile === "object") ? src.profile : {};
    var sfp = (sf.profile && typeof sf.profile === "object") ? sf.profile : {};
    var pick = function () {
      for (var i = 0; i < arguments.length; i++) {
        var v = arguments[i];
        if (v !== undefined && v !== null && String(v).trim() !== "") return String(v).trim();
      }
      return "";
    };
    return {
      id: idStr,
      rawId: src.id,
      name: pick(src.name, p.name, sf.name, "传讯名士"),
      avatar: pick(src.avatar, p.avatar, sf.avatar, ""),
      avatarId: src.avatarId !== undefined ? src.avatarId : src.id,
      mbti: pick(p.mbti, src.mbti, sfp.mbti, ""),
      constellation: pick(p.constellation, p.zodiac, src.constellation, src.zodiac, sfp.constellation, sfp.zodiac, ""),
      languageStyle: pick(p.languageStyle, p.speechStyle, p.speakingStyle, src.languageStyle, src.speechStyle, sfp.languageStyle, sfp.speechStyle, ""),
      personality: pick(p.personality, src.personality, sfp.personality, ""),
      background: pick(p.background, p.bio, p.description, p.systemPrompt, src.background, src.bio, src.description, sfp.background, sfp.bio, "")
    };
  }

  function loadAllValidCharacters() {
    var settingsMap = {};
    try { settingsMap = JSON.parse(localStorage.getItem("character_settings") || "{}"); } catch (e) {}

    var pList;
    if (global.chatCharacterStore && typeof global.chatCharacterStore.getAll === "function") {
      pList = Promise.resolve(global.chatCharacterStore.getAll()).catch(function () { return []; });
    } else {
      pList = Promise.resolve([]);
    }
    return pList.then(function (raw) {
      var list = Array.isArray(raw) && raw.length ? raw : [];
      if (!list.length && Array.isArray(global.__T8_LIVE_CHATS)) list = global.__T8_LIVE_CHATS;
      if (!list.length) {
        try {
          var cached = JSON.parse(localStorage.getItem("t8_chat_list") || "[]");
          if (Array.isArray(cached)) list = cached;
        } catch (e) {}
      }
      var seen = {};
      var out = [];
      list.forEach(function (c) {
        if (!isValidSingleCharacter(c)) return;
        var prof = extractCharProfile6D(c, settingsMap);
        if (!prof.id || seen[prof.id]) return;
        seen[prof.id] = true;
        out.push(prof);
      });
      return out;
    });
  }

  function loadCapsulesForChar(charProf) {
    if (!global.CompanionMemoryEngine || typeof global.CompanionMemoryEngine.getCapsules !== "function") {
      return Promise.resolve("");
    }
    var keys = [charProf.id];
    if (charProf.rawId !== undefined && keys.indexOf(charProf.rawId) < 0) keys.unshift(charProf.rawId);
    var p = Promise.resolve([]);
    keys.forEach(function (k) {
      p = p.then(function (prev) {
        if (Array.isArray(prev) && prev.length > 0) return prev;
        return Promise.resolve(global.CompanionMemoryEngine.getCapsules(k)).catch(function () { return []; });
      });
    });
    return p.then(function (caps) {
      if (!Array.isArray(caps) || !caps.length) return "";
      return caps.slice(0, 4)
        .map(function (c) { return String((c && (c.summary || c.content || c.text)) || "").trim(); })
        .filter(Boolean)
        .join("；")
        .slice(0, 260);
    }).catch(function () { return ""; });
  }

  function collectSaloonContext() {
    // 1. 用户身份配置库
    var userPersona = { name: "主公", identity: "", personality: "", bio: "" };
    try {
      var upRaw = localStorage.getItem("user_personas");
      var activeId = localStorage.getItem("active_persona_id") || localStorage.getItem("active_user_persona_id") || "";
      if (upRaw) {
        var upList = JSON.parse(upRaw);
        if (Array.isArray(upList) && upList.length) {
          var activeUP = activeId
            ? upList.find(function (x) { return x && String(x.id) === String(activeId); })
            : upList[0];
          if (!activeUP) activeUP = upList[0];
          if (activeUP) {
            userPersona = {
              name: safeStr(activeUP.name) || "主公",
              identity: safeStr(activeUP.identity || activeUP.title).slice(0, 80),
              personality: safeStr(activeUP.personality).slice(0, 100),
              bio: safeStr(activeUP.bio || activeUP.description || activeUP.background).slice(0, 180)
            };
          }
        }
      }
    } catch (e) {}

    // 2. 世界书已开启条目
    var wbPromise = (function () {
      try {
        if (typeof global.getWorldBookContext === "function") {
          return Promise.resolve(global.getWorldBookContext()).then(function (r) {
            var s = safeStr(r).slice(0, 1000);
            if (s) return s;
            return "";
          }).catch(function () { return ""; });
        }
      } catch (e) {}
      return Promise.resolve("");
    })().then(function (wbText) {
      if (wbText) return wbText;
      if (global.worldBookStore && typeof global.worldBookStore.getData === "function") {
        return Promise.resolve(global.worldBookStore.getData()).then(function (wb) {
          var entries = Array.isArray(wb)
            ? wb
            : (wb && Array.isArray(wb.books) ? wb.books : (wb && Array.isArray(wb.entries) ? wb.entries : []));
          return entries
            .filter(function (e) { return e && e.enable !== false && e.enabled !== false; })
            .map(function (e) {
              var t = safeStr(e.title || e.name);
              var c = safeStr(e.content || e.text).slice(0, 200);
              return t ? ("【" + t + "】" + c) : c;
            })
            .filter(Boolean)
            .slice(0, 6)
            .join("\n")
            .slice(0, 1000);
        }).catch(function () { return ""; });
      }
      return "";
    });

    // 3. 随机挑选 3~5 位传讯名士 + 读取各自记忆胶囊
    return Promise.all([loadAllValidCharacters(), wbPromise]).then(function (pair) {
      var allChars = pair[0] || [];
      var worldBookText = pair[1] || "";
      var shuffled = allChars.slice();
      for (var i = shuffled.length - 1; i > 0; i--) {
        var j = Math.floor(Math.random() * (i + 1));
        var tmp = shuffled[i];
        shuffled[i] = shuffled[j];
        shuffled[j] = tmp;
      }
      var pickCount = Math.min(shuffled.length, Math.max(3, Math.min(5, 3 + Math.floor(Math.random() * 3))));
      var picked = shuffled.slice(0, pickCount);

      return Promise.all(picked.map(function (ch) {
        return loadCapsulesForChar(ch).then(function (caps) {
          return Object.assign({}, ch, { capsules: caps });
        });
      })).then(function (enriched) {
        return {
          userPersona: userPersona,
          worldBookText: worldBookText,
          cast: enriched
        };
      });
    });
  }

  function formatSaloonPromptContext(ctx) {
    var lines = [];
    var u = ctx.userPersona || { name: "主公" };
    lines.push("【读者（用户）身份设定】");
    lines.push("- 称呼：" + u.name + (u.identity ? ("（" + u.identity + "）") : ""));
    if (u.personality) lines.push("- 性格：" + u.personality);
    if (u.bio) lines.push("- 背景：" + u.bio);

    if (ctx.worldBookText) {
      lines.push("\n【当前开启的世界书设定】");
      lines.push(ctx.worldBookText);
    }

    lines.push("\n【本次围坐书友群聊的传讯名士（严格按各自人设与口吻发言，互相接话调侃或共鸣）】");
    (ctx.cast || []).forEach(function (c, idx) {
      var parts = [(idx + 1) + ". 姓名：" + c.name + "（ID: " + c.id + "）"];
      if (c.mbti) parts.push("MBTI：" + c.mbti);
      if (c.constellation) parts.push("星座：" + c.constellation);
      if (c.languageStyle) parts.push("语言风格：" + c.languageStyle.slice(0, 90));
      if (c.personality) parts.push("性格特点：" + c.personality.slice(0, 100));
      if (c.background) parts.push("个人背景：" + c.background.slice(0, 140));
      if (c.capsules) parts.push("与读者的记忆胶囊：" + c.capsules);
      lines.push(parts.join(" | "));
    });
    return lines.join("\n");
  }

  function callLLMJson(sysPrompt, userPrompt) {
    return new Promise(function (resolve, reject) {
      if (typeof global.sendToLLM !== "function") {
        reject(new Error("AI 服务不可用，请先在设置中配置 API"));
        return;
      }
      var settled = false;
      var timer = setTimeout(function () {
        if (settled) return;
        settled = true;
        reject(new Error("AI 请求超时，请重试"));
      }, LLM_TIMEOUT_MS);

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
          var cleaned = String(reply || "")
            .replace(/^[\s\S]*?```(?:json)?\s*/i, function (m) { return m.indexOf("```") !== -1 ? "" : m; })
            .replace(/```[\s\S]*$/g, "")
            .trim();
          try {
            resolve(JSON.parse(cleaned.replace(/,\s*([}\]])/g, "$1")));
          } catch (e1) {
            var m = cleaned.match(/\{[\s\S]*\}/);
            if (m) {
              try { return resolve(JSON.parse(m[0].replace(/,\s*([}\]])/g, "$1"))); } catch (e2) {}
            }
            reject(new Error("AI 返回格式解析失败，请重试"));
          }
        },
        function (err) {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          reject(new Error(typeof err === "string" ? err : "AI 请求失败"));
        }
      );
    });
  }

  function generateMonthlyObservations(dataset) {
    var byMonth = {};
    (dataset.books || []).forEach(function (b) {
      var m = String(b.month || 1);
      if (!byMonth[m]) byMonth[m] = { books: [], notes: [] };
      byMonth[m].books.push("《" + b.title + "》(" + (b.status === "finished" ? "已读完" : (b.status === "skimmed" ? "浅读" : "未完待续")) + ")");
    });
    (dataset.notes || []).forEach(function (n) {
      var m = String(n.month || 1);
      if (!byMonth[m]) byMonth[m] = { books: [], notes: [] };
      byMonth[m].notes.push((n.thoughtText ? "想法：" + n.thoughtText : "划线：" + n.text).slice(0, 70));
    });
    var months = Object.keys(byMonth);
    if (!months.length) return Promise.reject(new Error("暂无月度阅读记录"));

    return collectSaloonContext().then(function (ctx) {
      if (!ctx.cast.length) {
        var fbSys = "你是一位细腻克制的阅读策展人。请结合每个月的书目与用户真实划线/想法，为每个有记录的月份写一条 45~75 字的月度观察。严格返回纯 JSON：{\"1\":\"一月观察...\"}。";
        return callLLMJson(fbSys, "年度：" + dataset.year + "\n各月记录：\n" + JSON.stringify(byMonth));
      }
      var sys =
        "你正在主持一场「传讯名士书友群聊」。下面给出了本次随机抽中的 " + ctx.cast.length + " 位名士的完整人设、读者身份、世界书与记忆胶囊。\n" +
        "请针对每个有阅读记录的月份，让这几位名士在群聊里你一言我一语地聊上 3~4 句（每句 18~48 字），结合当月真实书名、读完/浅读状态与划线/想法，自然互接话茬、贴合各自 MBTI/星座/语言风格/背景与记忆胶囊，不要机械报菜名，不要用 Emoji。\n" +
        "严格返回纯 JSON 对象，键为月份数字字符串，值为对话数组：\n" +
        "{\"1\":[{\"charId\":\"角色ID\",\"charName\":\"角色姓名\",\"text\":\"群聊发言\"},...]}。\n\n" +
        formatSaloonPromptContext(ctx);
      var user = "年度：" + dataset.year + "\n各月真实阅读记录：\n" + JSON.stringify(byMonth);
      return callLLMJson(sys, user);
    });
  }

  function buildReadingMapClusters(dataset) {
    var map = {};
    var bookById = {};
    (dataset.books || []).forEach(function (b) {
      bookById[b.id] = b;
      var cat = b.category || "其他";
      if (!map[cat]) map[cat] = { category: cat, books: [], explicitFeelings: [], highlights: [] };
      map[cat].books.push(b);
    });
    (dataset.notes || []).forEach(function (n) {
      var bk = bookById[n.bookId];
      var cat = (bk && bk.category) || "其他";
      if (!map[cat]) map[cat] = { category: cat, books: [], explicitFeelings: [], highlights: [] };
      if (safeStr(n.thoughtText)) {
        map[cat].explicitFeelings.push({ bookTitle: n.bookTitle, text: safeStr(n.thoughtText) });
      }
      if (safeStr(n.text)) {
        map[cat].highlights.push({ bookTitle: n.bookTitle, text: safeStr(n.text) });
      }
    });
    return Object.keys(map).map(function (k) { return map[k]; }).sort(function (a, b) { return b.books.length - a.books.length; });
  }

  function generateReadingMapInterpretations(dataset) {
    var clusters = buildReadingMapClusters(dataset);
    if (!clusters.length) return Promise.reject(new Error("暂无书籍记录"));
    var brief = clusters.map(function (c) {
      return {
        category: c.category,
        books: c.books.map(function (b) { return b.title; }),
        explicitFeelings: c.explicitFeelings.slice(0, 4).map(function (f) { return f.text; }),
        highlights: c.highlights.slice(0, 4).map(function (h) { return h.text; })
      };
    });

    return collectSaloonContext().then(function (ctx) {
      if (!ctx.cast.length) {
        var fbSys = "你是一位严谨的阅读分析师。请按书籍类型提炼用户关注的主题，并给出温和有边界感的「可能的延伸解读」。严格返回纯 JSON：{\"文学小说\":{\"themes\":[\"主题1\"],\"interpretation\":\"...\"}}。";
        return callLLMJson(fbSys, JSON.stringify(brief));
      }
      var sys =
        "你正在主持一场「传讯名士读书地图围炉夜话」。请让本次抽中的 " + ctx.cast.length + " 位名士，针对每个书籍分类先提炼 2~3 个主题标签，再用群聊你一言我一语的形式（每类 3~4 句，每句 18~48 字）聊聊「在他们眼里，读者为什么会偏爱这类书」。\n" +
        "铁律：\n" +
        "1. 每位名士必须严格贴合自身 MBTI、星座、语言风格、性格特点、个人背景、记忆胶囊、读者身份与世界书设定，彼此自然接话；\n" +
        "2. 严格区分「推测」与「原话」，绝不能把猜测伪装成读者亲口说过的话；不使用 Emoji。\n" +
        "严格返回纯 JSON 对象：\n" +
        "{\"文学小说\":{\"themes\":[\"主题1\",\"主题2\"],\"messages\":[{\"charId\":\"角色ID\",\"charName\":\"角色姓名\",\"text\":\"群聊发言\"}]}}。\n\n" +
        formatSaloonPromptContext(ctx);
      return callLLMJson(sys, JSON.stringify(brief));
    });
  }

  function renderSaloonChatStream(R, rawContent, charLookup, xiuyiAvatarMap, fallbackText) {
    if (!rawContent) {
      return R.createElement("div", { style: { fontSize: "12px", color: "#6E6557", lineHeight: 1.6 } }, fallbackText || "");
    }
    // 兼容旧版纯字符串缓存
    if (typeof rawContent === "string") {
      return R.createElement("div", { style: { fontSize: "12px", color: "#4A443A", lineHeight: 1.6 } }, rawContent);
    }
    var msgs = Array.isArray(rawContent) ? rawContent : (Array.isArray(rawContent.messages) ? rawContent.messages : null);
    if (!msgs || !msgs.length) {
      return R.createElement("div", { style: { fontSize: "12px", color: "#4A443A", lineHeight: 1.6 } }, (rawContent && rawContent.interpretation) || fallbackText || "");
    }
    var WaterMirrorAvatar = global.WaterMirrorAvatar;
    return R.createElement(
      "div",
      { style: { display: "flex", flexDirection: "column", gap: "8px", marginTop: "4px" } },
      msgs.map(function (m, idx) {
        if (!m || !safeStr(m.text)) return null;
        var cName = safeStr(m.charName || m.name) || "名士";
        var cId = safeStr(m.charId || m.id);
        var ch = (charLookup && (charLookup[cId] || charLookup[cName])) || null;
        var avNode = WaterMirrorAvatar
          ? R.createElement(WaterMirrorAvatar, {
              avatar: (ch && ch.avatar) || (xiuyiAvatarMap && xiuyiAvatarMap[cName]) || "",
              avatarId: ch ? (ch.avatarId !== undefined ? ch.avatarId : ch.rawId) : cId,
              name: cName,
              size: 28
            })
          : R.createElement(
              "div",
              {
                style: {
                  width: "28px",
                  height: "28px",
                  borderRadius: "50%",
                  backgroundColor: "#E8E1D3",
                  color: "#5A5245",
                  fontSize: "11.5px",
                  fontWeight: 700,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  flexShrink: 0
                }
              },
              cName.slice(0, 1)
            );
        return R.createElement(
          "div",
          { key: idx, style: { display: "flex", alignItems: "flex-start", gap: "8px" } },
          R.createElement("div", { style: { flexShrink: 0, marginTop: "2px" } }, avNode),
          R.createElement(
            "div",
            { style: { flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: "2px" } },
            R.createElement("div", { style: { fontSize: "10.5px", fontWeight: 700, color: "#7B7263" } }, cName),
            R.createElement(
              "div",
              {
                style: {
                  fontSize: "12px",
                  color: "#3A3730",
                  lineHeight: 1.55,
                  backgroundColor: "#FFFFFF",
                  border: "1px solid #EAE3D5",
                  borderRadius: "4px 12px 12px 12px",
                  padding: "7px 10px"
                }
              },
              safeStr(m.text)
            )
          )
        );
      })
    );
  }

  // ---------------------------------------------------------------------------
  // 5. Minimalist Book Cover Card (Color for finished, Grayscale for skimmed/unfinished)
  // ---------------------------------------------------------------------------
  function renderBookCoverTile(R, book, onClick, compact) {
    var isFinished = book.status === "finished";
    var badge = book.status === "skimmed" ? "浅读" : (book.status === "unfinished" ? "未完" : "");
    var hPx = compact ? "78px" : "96px";
    var wPx = compact ? "56px" : "68px";

    return R.createElement(
      "div",
      {
        key: book.id,
        onClick: function () { onClick(book); },
        title: "点击纠正《" + book.title + "》的阅读状态",
        style: {
          width: wPx,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: "4px",
          cursor: "pointer",
          flexShrink: 0
        }
      },
      R.createElement(
        "div",
        {
          style: {
            width: wPx,
            height: hPx,
            borderRadius: "8px",
            overflow: "hidden",
            position: "relative",
            border: isFinished ? "1px solid #DFD3BF" : "1px dashed #CBC5B9",
            backgroundColor: isFinished ? "#EFE5D6" : "#EAE8E3",
            filter: isFinished ? "none" : "grayscale(100%) opacity(0.66)",
            boxShadow: isFinished ? "0 4px 10px rgba(72, 58, 40, 0.12)" : "none",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "6px",
            textAlign: "center"
          }
        },
        book.cover
          ? R.createElement("img", { src: book.cover, alt: book.title, referrerPolicy: "no-referrer", style: { position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" } })
          : R.createElement("span", { style: { fontSize: "10.5px", fontWeight: 700, color: isFinished ? "#5A4732" : "#7A766E", lineHeight: 1.35, wordBreak: "break-all" } }, (book.title || "书").slice(0, 8)),
        badge
          ? R.createElement("span", { style: { position: "absolute", bottom: "3px", right: "3px", fontSize: "9px", padding: "1px 4px", borderRadius: "4px", backgroundColor: "rgba(44,41,37,0.78)", color: "#FFF" } }, badge)
          : null,
        book.isPaper
          ? R.createElement("span", { style: { position: "absolute", top: "3px", left: "3px", fontSize: "8.5px", padding: "1px 4px", borderRadius: "4px", backgroundColor: "rgba(184,81,42,0.85)", color: "#FFF" } }, "纸")
          : null
      ),
      R.createElement("div", { style: { width: "100%", fontSize: "10px", color: isFinished ? "#3F3A31" : "#8E887C", textAlign: "center", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } }, book.title)
    );
  }

  // ---------------------------------------------------------------------------
  // 6. Main 4-Page WeRead Annual Poster View
  // ---------------------------------------------------------------------------
  function WeReadPosterView() {
    var R = global.React;
    if (!R) return null;

    var dsState = R.useState(null);
    var ds = dsState[0];
    var setDs = dsState[1];

    var pageState = R.useState("annual"); // "annual" | "monthly" | "cloud" | "map"
    var subPage = pageState[0];
    var setSubPage = pageState[1];

    var modalState = R.useState(""); // "" | "config" | "paper"
    var modal = modalState[0];
    var setModal = modalState[1];

    var editBookState = R.useState(null);
    var editBook = editBookState[0];
    var setEditBook = editBookState[1];

    var wordDetailState = R.useState(null);
    var wordDetail = wordDetailState[0];
    var setWordDetail = wordDetailState[1];

    var cfgState = R.useState(readSkillCfg);
    var cfg = cfgState[0];
    var setCfg = cfgState[1];

    var paperFormState = R.useState({ title: "", author: "", category: "文学小说", month: new Date().getMonth() + 1, status: "finished", note: "" });
    var paperForm = paperFormState[0];
    var setPaperForm = paperFormState[1];

    var busyMsgState = R.useState("");
    var busyMsg = busyMsgState[0];
    var setBusyMsg = busyMsgState[1];

    var guideState = R.useState(false);
    var showGuide = guideState[0];
    var setShowGuide = guideState[1];

    var copiedState = R.useState(false);
    var copiedTip = copiedState[0];
    var setCopiedTip = copiedState[1];

    var scopeState = R.useState("year"); // "year" | "all"
    var yearScope = scopeState[0];
    var setYearScope = scopeState[1];

    var charLookupState = R.useState({});
    var charLookup = charLookupState[0];
    var setCharLookup = charLookupState[1];

    var xiuyiAvatarMap = R.useMemo(function () {
      try { return JSON.parse(localStorage.getItem("绣衣楼头像") || "{}"); } catch (e) { return {}; }
    }, []);

    R.useEffect(function () {
      loadDataset().then(setDs);
      loadAllValidCharacters().then(function (list) {
        var map = {};
        (list || []).forEach(function (c) {
          map[c.id] = c;
          map[c.name] = c;
        });
        setCharLookup(map);
      });
    }, []);

    function persist(nextDs) {
      setDs(nextDs);
      saveDataset(nextDs);
    }

    function handleImportFile(e) {
      var file = e.target && e.target.files && e.target.files[0];
      e.target.value = "";
      if (!file) return;
      var reader = new FileReader();
      reader.onload = function () {
        var imported = parseReadneoImport(String(reader.result || ""), file.name);
        persist(imported);
        setModal("");
        setBusyMsg("已导入 " + imported.books.length + " 本书与 " + imported.notes.length + " 条笔记。");
      };
      reader.readAsText(file, "utf-8");
    }

    function mergeSyncedDataset(prevDs, nextDs) {
      var prev = prevDs || createEmptyDataset();
      var next = nextDs || createEmptyDataset();
      var prevBooks = Array.isArray(prev.books) ? prev.books : [];
      var nextBooks = Array.isArray(next.books) ? next.books : [];
      var prevNotes = Array.isArray(prev.notes) ? prev.notes : [];
      var nextNotes = Array.isArray(next.notes) ? next.notes : [];

      var prevById = {};
      var paperBooks = [];
      var paperIdSet = {};
      prevBooks.forEach(function (b) {
        if (!b) return;
        prevById[String(b.id)] = b;
        if (b.isPaper) {
          paperBooks.push(b);
          paperIdSet[String(b.id)] = true;
        }
      });

      var mergedBooks = nextBooks.map(function (nb) {
        var old = prevById[String(nb.id)];
        if (old && old.manualCorrected) {
          return Object.assign({}, nb, {
            status: old.status,
            month: old.month,
            category: old.category,
            manualCorrected: true
          });
        }
        return nb;
      });
      var seenBookIds = {};
      mergedBooks.forEach(function (b) { seenBookIds[String(b.id)] = true; });
      paperBooks.forEach(function (pb) {
        if (!seenBookIds[String(pb.id)]) mergedBooks.push(pb);
      });

      var paperNotes = prevNotes.filter(function (n) {
        return n && (paperIdSet[String(n.bookId)] || String(n.id || "").indexOf("pn_") === 0);
      });
      var mergedNotes = nextNotes.concat(paperNotes);

      var paperMinutes = paperBooks.reduce(function (acc, b) { return acc + (Number(b.readMinutes) || 0); }, 0);
      var baseDuration = (next.summary && Number(next.summary.totalDurationSec)) || 0;
      return Object.assign({}, next, {
        books: mergedBooks,
        notes: mergedNotes,
        summary: Object.assign({}, next.summary, {
          totalDurationSec: baseDuration + paperMinutes * 60
        }),
        monthlyObservations: Object.assign({}, prev.monthlyObservations || {}, next.monthlyObservations || {}),
        readingMap: Object.assign({}, prev.readingMap || {}, next.readingMap || {})
      });
    }

    function handleSyncProxy() {
      saveSkillCfg(cfg);
      setBusyMsg("正在通过反代拉取微信读书数据...");
      syncViaSkillProxy(cfg).then(function (imported) {
        var merged = mergeSyncedDataset(ds, imported);
        persist(merged);
        setModal("");
        setShowGuide(false);
        setBusyMsg("同步完成：" + merged.books.length + " 本书（已保留补录纸书与状态纠正）。");
      }).catch(function (err) {
        setBusyMsg("同步失败：" + (err && err.message ? err.message : "请检查配置"));
      });
    }

    function handleAddPaperBook() {
      if (!safeStr(paperForm.title)) return;
      var bid = "paper_" + Date.now();
      var newBook = {
        id: bid,
        title: safeStr(paperForm.title),
        author: safeStr(paperForm.author) || "佚名",
        category: paperForm.category || "文学小说",
        cover: "",
        month: Number(paperForm.month) || 1,
        status: paperForm.status || "finished",
        isPaper: true,
        readMinutes: 180
      };
      var nextNotes = (ds.notes || []).slice();
      if (safeStr(paperForm.note)) {
        nextNotes.push({
          id: "pn_" + Date.now(),
          bookId: bid,
          bookTitle: newBook.title,
          month: newBook.month,
          kind: "thought",
          text: safeStr(paperForm.note),
          thoughtText: safeStr(paperForm.note)
        });
      }
      persist(Object.assign({}, ds, {
        books: (ds.books || []).concat([newBook]),
        notes: nextNotes
      }));
      setPaperForm({ title: "", author: "", category: "文学小说", month: new Date().getMonth() + 1, status: "finished", note: "" });
      setModal("");
    }

    function handleUpdateBook(patch) {
      if (!editBook) return;
      var stamped = Object.assign({}, patch, { manualCorrected: true });
      var nextBooks = (ds.books || []).map(function (b) {
        return b.id === editBook.id ? Object.assign({}, b, stamped) : b;
      });
      persist(Object.assign({}, ds, { books: nextBooks }));
      setEditBook(Object.assign({}, editBook, stamped));
    }

    function handleGenMonthlyObs() {
      setBusyMsg("正在邀请随机 3~5 位传讯名士围聊逐月观察...");
      generateMonthlyObservations(ds).then(function (obsObj) {
        persist(Object.assign({}, ds, { monthlyObservations: Object.assign({}, ds.monthlyObservations, obsObj) }));
        setBusyMsg("");
      }).catch(function (err) {
        setBusyMsg(err && err.message ? err.message : "生成失败");
      });
    }

    function handleGenReadingMap() {
      setBusyMsg("正在邀请随机 3~5 位传讯名士围炉解读阅读地图...");
      generateReadingMapInterpretations(ds).then(function (mapObj) {
        persist(Object.assign({}, ds, { readingMap: mapObj }));
        setBusyMsg("");
      }).catch(function (err) {
        setBusyMsg(err && err.message ? err.message : "生成失败");
      });
    }

    if (!ds) {
      return R.createElement("div", { style: { textAlign: "center", padding: "36px 0", fontSize: "12px", color: "#8C8577" } }, "正在载入微信读书年报...");
    }

    var allBooks = ds.books || [];
    var allNotes = ds.notes || [];
    var targetYear = Number(ds.year) || new Date().getFullYear();
    var yearBooks = allBooks.filter(function (b) { return b && (Number(b.readYear) === targetYear || (!b.readYear && b.isPaper)); });
    var hasYearSplit = yearBooks.length > 0 && yearBooks.length < allBooks.length;
    var activeScope = (yearScope === "year" && yearBooks.length > 0) ? "year" : "all";
    var books = activeScope === "year" ? yearBooks : allBooks;
    var activeBookIds = {};
    books.forEach(function (b) { activeBookIds[String(b.id)] = true; });
    var notes = activeScope === "year"
      ? allNotes.filter(function (n) { return n && (Number(n.readYear) === targetYear || activeBookIds[String(n.bookId)]); })
      : allNotes;

    var finishedCount = books.filter(function (b) { return b.status === "finished"; }).length;
    var unfinishedCount = books.length - finishedCount;
    var sumObj = ds.summary || {};
    var booksDurationSec = books.reduce(function (acc, b) { return acc + (Number(b.readMinutes) || 0) * 60; }, 0);
    var displayDurationSec = activeScope === "year"
      ? (Number(sumObj.yearDurationSec) || booksDurationSec || Number(sumObj.totalDurationSec) || 0)
      : (Number(sumObj.totalDurationSec) || booksDurationSec || 0);
    var displayReadingDays = activeScope === "year"
      ? (Number(sumObj.yearReadingDays) || Number(sumObj.totalReadingDays) || 0)
      : (Number(sumObj.totalReadingDays) || 0);
    var cloudTotalNotes = Number(sumObj.cloudTotalNotes || 0);

    var cloud = computeWeightedWordCloud(books, notes);
    var clusters = buildReadingMapClusters({ books: books, notes: notes });
    var cardStyle = { backgroundColor: "#FFFFFF", borderRadius: "18px", border: "1px solid #ECE7DC", padding: "15px", boxShadow: "0 2px 10px rgba(48,42,32,0.04)" };

    var tabs = [
      { id: "annual", label: "年度汇总" },
      { id: "monthly", label: "逐月海报" },
      { id: "cloud", label: "加权词云" },
      { id: "map", label: "阅读地图" }
    ];

    return R.createElement(
      "div",
      { style: { display: "flex", flexDirection: "column", gap: "12px" } },
      // Top toolbar: Year Scope & Data Source & Paper Book Entry
      R.createElement(
        "div",
        { style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px", flexWrap: "wrap" } },
        R.createElement(
          "div",
          { style: { display: "inline-flex", alignItems: "center", gap: "6px" } },
          hasYearSplit
            ? R.createElement(
                "div",
                { style: { display: "inline-flex", backgroundColor: "#EFEBE2", borderRadius: "999px", padding: "2px" } },
                [
                  { id: "year", label: targetYear + " 年 (" + yearBooks.length + ")" },
                  { id: "all", label: "全部 (" + allBooks.length + ")" }
                ].map(function (sc) {
                  var act = activeScope === sc.id;
                  return R.createElement(
                    "button",
                    {
                      key: sc.id,
                      type: "button",
                      onClick: function () { setYearScope(sc.id); },
                      style: {
                        border: "none",
                        borderRadius: "999px",
                        padding: "3px 9px",
                        fontSize: "11px",
                        fontWeight: act ? 700 : 500,
                        backgroundColor: act ? "#FFFFFF" : "transparent",
                        color: act ? "#3A3730" : "#7F786A",
                        cursor: "pointer"
                      }
                    },
                    sc.label
                  );
                })
              )
            : R.createElement("div", { style: { fontSize: "12px", color: "#7E776A" } }, targetYear + " 年度 · 共 " + books.length + " 本书")
        ),
        R.createElement(
          "div",
          { style: { display: "flex", gap: "6px" } },
          R.createElement("button", { type: "button", onClick: function () { setModal("config"); }, style: { padding: "5px 10px", borderRadius: "999px", border: "1px solid #DFD6C5", backgroundColor: "#FFFFFF", color: "#4A453B", fontSize: "11px", fontWeight: 600, cursor: "pointer" } }, "微信读书接入 / 导入"),
          R.createElement("button", { type: "button", onClick: function () { setModal("paper"); }, style: { padding: "5px 10px", borderRadius: "999px", border: "none", backgroundColor: "#5E6756", color: "#FFFCF7", fontSize: "11px", fontWeight: 600, cursor: "pointer" } }, "+ 补录纸书")
        )
      ),
      // 4 Poster Sub-Tabs
      R.createElement(
        "div",
        { style: { display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))", gap: "6px" } },
        tabs.map(function (t) {
          var act = subPage === t.id;
          return R.createElement(
            "button",
            {
              key: t.id,
              type: "button",
              onClick: function () { setSubPage(t.id); },
              style: {
                padding: "7px 2px",
                borderRadius: "10px",
                fontSize: "11.5px",
                fontWeight: act ? 700 : 500,
                cursor: "pointer",
                border: act ? "1.5px solid #D6724B" : "1px solid #E5DFD2",
                backgroundColor: act ? "#FBECE5" : "#FFFFFF",
                color: act ? "#B54C28" : "#6E675B"
              }
            },
            t.label
          );
        })
      ),
      busyMsg ? R.createElement("div", { style: { fontSize: "11.5px", color: "#B8512A", padding: "6px 10px", borderRadius: "10px", backgroundColor: "#FDF4EE" } }, busyMsg) : null,
      // Empty onboarding state
      allBooks.length === 0
        ? R.createElement(
            "div",
            { style: Object.assign({}, cardStyle, { textAlign: "center", padding: "26px 16px", display: "flex", flexDirection: "column", gap: "10px", alignItems: "center" }) },
            R.createElement("div", { style: { fontSize: "14px", fontWeight: 700, color: "#3A3730" } }, "尚未导入微信读书记录"),
            R.createElement("div", { style: { fontSize: "12px", color: "#8C8577", lineHeight: 1.6 } }, "可点击上方「微信读书接入 / 导入」绑定 wrk Key 代理或导入 readneo 导出的 JSON/Markdown，也可以先加载示例年报体验全部 4 页海报。"),
            R.createElement("button", { type: "button", onClick: function () { persist(createSampleAnnualDataset(ds.year)); }, style: { padding: "8px 16px", borderRadius: "999px", border: "none", backgroundColor: "#D6724B", color: "#FFF", fontSize: "12px", fontWeight: 700, cursor: "pointer" } }, "加载示例年报体验")
          )
        : null,
      // VIEW 1: Annual Summary Poster
      books.length > 0 && subPage === "annual"
        ? R.createElement(
            R.Fragment,
            null,
            R.createElement(
              "div",
              { style: Object.assign({}, cardStyle, { display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: "12px" }) },
              R.createElement("div", null, R.createElement("div", { style: { fontSize: "11px", color: "#8C8577" } }, activeScope === "year" ? (targetYear + " 年度总阅读时长") : "累计总阅读时长"), R.createElement("div", { style: { fontSize: "19px", fontWeight: 800, color: "#3A3730", marginTop: "3px" } }, formatDuration(displayDurationSec))),
              R.createElement("div", null, R.createElement("div", { style: { fontSize: "11px", color: "#8C8577" } }, activeScope === "year" ? (targetYear + " 累计阅读天数") : "累计阅读天数"), R.createElement("div", { style: { fontSize: "19px", fontWeight: 800, color: "#4E6856", marginTop: "3px" } }, displayReadingDays > 0 ? (displayReadingDays + " 天") : "暂无天数记录")),
              R.createElement("div", null, R.createElement("div", { style: { fontSize: "11px", color: "#8C8577" } }, activeScope === "year" ? (targetYear + " 年共读") : "书架总计"), R.createElement("div", { style: { fontSize: "19px", fontWeight: 800, color: "#3A3730", marginTop: "3px" } }, books.length + " 本"), R.createElement("div", { style: { fontSize: "10.5px", color: "#8C8577", marginTop: "2px" } }, "已读完 " + finishedCount + " · 浅读/未完 " + unfinishedCount)),
              R.createElement("div", null, R.createElement("div", { style: { fontSize: "11px", color: "#8C8577" } }, "划线与读书笔记"), R.createElement("div", { style: { fontSize: "19px", fontWeight: 800, color: "#B8512A", marginTop: "3px" } }, notes.length + " 条"), cloudTotalNotes > notes.length ? R.createElement("div", { style: { fontSize: "10.5px", color: "#8C8577", marginTop: "2px" } }, "云端笔记本共 " + cloudTotalNotes + " 条") : null)
            ),
            R.createElement(
              "div",
              { style: cardStyle },
              R.createElement("div", { style: { display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "10px" } },
                R.createElement("span", { style: { fontSize: "13.5px", fontWeight: 700 } }, "全年书封墙"),
                R.createElement("span", { style: { fontSize: "10.5px", color: "#8C8577" } }, "点击任意书封可纠正状态")
              ),
              R.createElement(
                "div",
                { style: { display: "flex", flexWrap: "wrap", gap: "10px" } },
                books.map(function (b) { return renderBookCoverTile(R, b, setEditBook, true); })
              )
            )
          )
        : null,
      // VIEW 2: Monthly Posters
      books.length > 0 && subPage === "monthly"
        ? R.createElement(
            R.Fragment,
            null,
            R.createElement(
              "div",
              { style: { display: "flex", justifyContent: "space-between", alignItems: "center" } },
              R.createElement("span", { style: { fontSize: "12px", color: "#7E776A" } }, "已读完彩色 · 浅读/未完灰度（点书封可改）"),
              R.createElement("button", { type: "button", onClick: handleGenMonthlyObs, style: { padding: "5px 11px", borderRadius: "999px", border: "none", backgroundColor: "#5E6756", color: "#FFF", fontSize: "11px", fontWeight: 700, cursor: "pointer" } }, "名士群聊逐月观察")
            ),
            Array.from({ length: 12 }, function (_, i) { return i + 1; }).map(function (m) {
              var mBooks = books.filter(function (b) { return Number(b.month) === m; });
              var mNotes = notes.filter(function (n) { return Number(n.month) === m; });
              if (!mBooks.length && !mNotes.length) return null;
              var obs = ds.monthlyObservations && ds.monthlyObservations[String(m)];
              return R.createElement(
                "div",
                { key: m, style: cardStyle },
                R.createElement("div", { style: { display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "10px" } },
                  R.createElement("span", { style: { fontSize: "15px", fontWeight: 800, color: "#3A3730" } }, m + " 月海报"),
                  R.createElement("span", { style: { fontSize: "11px", color: "#8C8577" } }, mBooks.length + " 本书 · " + mNotes.length + " 条笔记")
                ),
                R.createElement(
                  "div",
                  { style: { display: "flex", gap: "10px", overflowX: "auto", paddingBottom: "4px" } },
                  mBooks.map(function (b) { return renderBookCoverTile(R, b, setEditBook, false); })
                ),
                R.createElement(
                  "div",
                  { style: { marginTop: "10px", padding: "9px 11px", borderRadius: "12px", backgroundColor: "#FAF7F0", borderLeft: "3px solid #D6724B" } },
                  renderSaloonChatStream(
                    R,
                    obs,
                    charLookup,
                    xiuyiAvatarMap,
                    mNotes[0] ? "当月摘录：「" + (mNotes[0].thoughtText || mNotes[0].text).slice(0, 68) + "」（点上方「名士群聊逐月观察」召唤 3~5 位名士围聊）" : "本月静读留痕，点上方按钮可召唤 3~5 位名士群聊点评。"
                  )
                )
              );
            })
          )
        : null,
      // VIEW 3: Weighted Word Cloud
      books.length > 0 && subPage === "cloud"
        ? R.createElement(
            "div",
            { style: cardStyle },
            R.createElement("div", { style: { fontSize: "14px", fontWeight: 700, marginBottom: "4px" } }, "真实词频加权词云"),
            R.createElement(
              "div",
              { style: { fontSize: "11px", color: "#8C8577", lineHeight: 1.5, marginBottom: "12px" } },
              "语料范围：共 " + cloud.corpusScope.bookCount + " 本书（含 " + cloud.corpusScope.paperBookCount + " 本纸书）· 原文摘录 " + cloud.corpusScope.excerptCount + " 条（×1）· 个人划线 " + cloud.corpusScope.highlightCount + " 条（×2）· 想法点评 " + cloud.corpusScope.thoughtCount + " 条（×3）。点击词条可看原句出处。"
            ),
            cloud.words.length === 0
              ? R.createElement("div", { style: { textAlign: "center", padding: "20px 0", fontSize: "12px", color: "#968E80" } }, "暂无可统计的划线或想法文本")
              : R.createElement(
                  "div",
                  { style: { display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "center", gap: "8px 10px", padding: "12px 6px", borderRadius: "14px", backgroundColor: "#FAF8F3" } },
                  cloud.words.map(function (w, idx) {
                    var maxS = cloud.words[0].score || 1;
                    var size = Math.round(12 + (w.score / maxS) * 14);
                    var colors = ["#B8512A", "#4E6856", "#3A3730", "#6B5878", "#4A6B82"];
                    return R.createElement(
                      "button",
                      {
                        key: w.word,
                        type: "button",
                        onClick: function () { setWordDetail(w); },
                        style: {
                          border: "none",
                          background: "none",
                          padding: "2px 4px",
                          fontSize: size + "px",
                          fontWeight: idx < 6 ? 800 : 600,
                          color: colors[idx % colors.length],
                          cursor: "pointer",
                          lineHeight: 1.25
                        }
                      },
                      w.word
                    );
                  })
                ),
            wordDetail
              ? R.createElement(
                  "div",
                  { style: { marginTop: "12px", padding: "10px 12px", borderRadius: "12px", backgroundColor: "#F6F2E8", fontSize: "12px" } },
                  R.createElement("div", { style: { display: "flex", justifyContent: "space-between", fontWeight: 700, marginBottom: "6px" } },
                    R.createElement("span", null, "「" + wordDetail.word + "」· 加权分 " + wordDetail.score + "（出现 " + wordDetail.count + " 次）"),
                    R.createElement("button", { type: "button", onClick: function () { setWordDetail(null); }, style: { border: "none", background: "none", color: "#8C8577", cursor: "pointer" } }, "收起")
                  ),
                  (wordDetail.sources || []).map(function (src, si) {
                    return R.createElement("div", { key: si, style: { fontSize: "11.5px", color: "#544D41", marginBottom: "4px", lineHeight: 1.5 } }, "[" + src.kind + " · 《" + src.bookTitle + "》] " + src.snippet);
                  })
                )
              : null
          )
        : null,
      // VIEW 4: Reading Map (Explicit Feelings vs Possible Interpretations)
      books.length > 0 && subPage === "map"
        ? R.createElement(
            R.Fragment,
            null,
            R.createElement(
              "div",
              { style: { display: "flex", justifyContent: "space-between", alignItems: "center" } },
              R.createElement("span", { style: { fontSize: "12px", color: "#7E776A" } }, "按书类梳理主题 · 区分原话感受与 AI 解读"),
              R.createElement("button", { type: "button", onClick: handleGenReadingMap, style: { padding: "5px 11px", borderRadius: "999px", border: "none", backgroundColor: "#5E6756", color: "#FFF", fontSize: "11px", fontWeight: 700, cursor: "pointer" } }, "名士围炉解读")
            ),
            clusters.map(function (c) {
              var aiNode = ds.readingMap && ds.readingMap[c.category];
              return R.createElement(
                "div",
                { key: c.category, style: Object.assign({}, cardStyle, { display: "flex", flexDirection: "column", gap: "8px" }) },
                R.createElement("div", { style: { display: "flex", justifyContent: "space-between", alignItems: "center" } },
                  R.createElement("span", { style: { fontSize: "14px", fontWeight: 800, color: "#3A3730" } }, c.category),
                  R.createElement("span", { style: { fontSize: "11px", color: "#8C8577" } }, c.books.length + " 本")
                ),
                R.createElement("div", { style: { fontSize: "11.5px", color: "#6E675B" } }, c.books.map(function (b) { return "《" + b.title + "》"; }).join("、")),
                aiNode && Array.isArray(aiNode.themes)
                  ? R.createElement("div", { style: { display: "flex", flexWrap: "wrap", gap: "5px" } }, aiNode.themes.map(function (th, ti) {
                      return R.createElement("span", { key: ti, style: { fontSize: "10.5px", padding: "2px 8px", borderRadius: "999px", backgroundColor: "#F3EDE2", color: "#6A563E", fontWeight: 600 } }, "# " + th);
                    }))
                  : null,
                // Explicit feelings (verbatim)
                R.createElement(
                  "div",
                  { style: { padding: "9px 11px", borderRadius: "10px", backgroundColor: "#F4F8F4", borderLeft: "3px solid #4E6856" } },
                  R.createElement("div", { style: { fontSize: "10.5px", fontWeight: 700, color: "#4E6856", marginBottom: "4px" } }, "我明确写过的感受（原话）"),
                  c.explicitFeelings.length === 0
                    ? R.createElement("div", { style: { fontSize: "11.5px", color: "#8A948A" } }, "该类别暂未写下个人想法，可点击书封补写感受。")
                    : c.explicitFeelings.slice(0, 3).map(function (f, fi) {
                        return R.createElement("div", { key: fi, style: { fontSize: "12px", color: "#3A3730", lineHeight: 1.55, marginBottom: "3px" } }, "「" + f.text + "」——《" + f.bookTitle + "》");
                      })
                ),
                // Possible AI interpretation (Saloon Group Chat, clearly separated from explicit feelings)
                R.createElement(
                  "div",
                  { style: { padding: "9px 11px", borderRadius: "12px", backgroundColor: "#FCF8F2", border: "1px dashed #DFCBB0" } },
                  R.createElement("div", { style: { fontSize: "10.5px", fontWeight: 700, color: "#9E6D43", marginBottom: "6px" } }, "名士围炉推测（AI 群聊解读，仅供参考）"),
                  renderSaloonChatStream(
                    R,
                    aiNode,
                    charLookup,
                    xiuyiAvatarMap,
                    "点击上方「名士围炉解读」，随机邀请 3~5 位传讯名士结合你的书单、划线与人设展开群聊推测。"
                  )
                )
              );
            })
          )
        : null,
      // MODAL: Config & Import (+ Beginner Guide)
      modal === "config"
        ? R.createElement(
            "div",
            { onClick: function () { setModal(""); setShowGuide(false); }, style: { position: "fixed", inset: 0, backgroundColor: "rgba(24,21,17,0.5)", zIndex: 100380, display: "flex", alignItems: "center", justifyContent: "center", padding: "16px" } },
            R.createElement(
              "div",
              { onClick: function (e) { e.stopPropagation(); }, style: { width: "100%", maxWidth: "370px", maxHeight: "84vh", overflowY: "auto", backgroundColor: "#FDFCF8", borderRadius: "20px", border: "1.5px solid #DFD6C5", padding: "16px", display: "flex", flexDirection: "column", gap: "10px", color: "#3A3730" } },
              R.createElement("div", { style: { display: "flex", justifyContent: "space-between", alignItems: "center", fontWeight: 700, fontSize: "14px" } },
                R.createElement("div", { style: { display: "inline-flex", alignItems: "center", gap: "6px" } },
                  R.createElement("span", null, showGuide ? "小白零基础配置教程" : "微信读书 Skill 接入 / 数据导入"),
                  R.createElement(
                    "button",
                    {
                      type: "button",
                      title: showGuide ? "返回接入表单" : "查看小白配置教程与可复制 CF 代码",
                      onClick: function () { setShowGuide(!showGuide); },
                      style: {
                        width: "22px",
                        height: "22px",
                        borderRadius: "50%",
                        border: showGuide ? "1.5px solid #5E6756" : "1.5px solid #C8BFA9",
                        backgroundColor: showGuide ? "#5E6756" : "#F5F1E8",
                        color: showGuide ? "#FFFFFF" : "#6E6555",
                        fontSize: "12px",
                        fontWeight: 800,
                        display: "inline-flex",
                        alignItems: "center",
                        justifyContent: "center",
                        cursor: "pointer",
                        padding: 0
                      }
                    },
                    "?"
                  )
                ),
                R.createElement("button", { type: "button", onClick: function () { setModal(""); setShowGuide(false); }, style: { border: "none", background: "#EFEADF", width: "26px", height: "26px", borderRadius: "50%", cursor: "pointer" } }, "×")
              ),
              showGuide
                ? R.createElement(
                    R.Fragment,
                    null,
                    R.createElement("div", { style: { fontSize: "11.5px", color: "#5C5447", lineHeight: 1.65, backgroundColor: "#F6F3EC", borderRadius: "12px", padding: "10px 12px", display: "flex", flexDirection: "column", gap: "6px" } },
                      R.createElement("div", null, R.createElement("strong", null, "第 1 步 · 获取微信读书密钥："), "浏览器打开 weread.qq.com/r/weread-skills（或微信读书 App「我 → 设置 → 微信读书 Skill」），微信扫码后复制 ", R.createElement("code", { style: { backgroundColor: "#EAE4D6", padding: "1px 4px", borderRadius: "4px" } }, "wrk-"), " 开头的 Key。"),
                      R.createElement("div", null, R.createElement("strong", null, "第 2 步 · 免费搭建 Cloudflare 中转："), "注册登录 dash.cloudflare.com → 左侧「Workers & Pages」→「Create Worker」→ 点右上角「Edit code」。"),
                      R.createElement("div", null, R.createElement("strong", null, "第 3 步 · 粘贴下方代码并部署："), "点下方按钮复制代码，全选覆盖粘贴进编辑器，点右上角「Deploy」，记下生成的 ", R.createElement("code", { style: { backgroundColor: "#EAE4D6", padding: "1px 4px", borderRadius: "4px" } }, "https://xxx.workers.dev"), " 网址。（若你已部署过本项目的统一 cf_worker.js，直接用最新版覆盖即可，无需新建。）"),
                      R.createElement("div", null, R.createElement("strong", null, "第 4 步 · 回来填好点同步："), "点下方「返回填写」，填入 Worker 网址与 wrk Key，点「在线同步微信读书」即可。以后继续在微信读书看书后，随时再点一次同步就会自动更新，你手动补录的纸书和纠正过的状态都会自动保留。")
                    ),
                    R.createElement("div", { style: { display: "flex", justifyContent: "space-between", alignItems: "center" } },
                      R.createElement("span", { style: { fontSize: "11px", fontWeight: 700, color: "#6A6254" } }, "完整独立版 CF Worker 代码（即贴即用）"),
                      R.createElement(
                        "button",
                        {
                          type: "button",
                          onClick: function () {
                            try {
                              navigator.clipboard.writeText(CF_WORKER_SNIPPET);
                              setCopiedTip(true);
                              setTimeout(function () { setCopiedTip(false); }, 2000);
                            } catch (e) {
                              setBusyMsg("复制失败，请手动全选下方代码块复制");
                            }
                          },
                          style: {
                            padding: "4px 10px",
                            borderRadius: "999px",
                            border: "none",
                            backgroundColor: copiedTip ? "#4E6856" : "#D6724B",
                            color: "#FFFFFF",
                            fontSize: "11px",
                            fontWeight: 700,
                            cursor: "pointer"
                          }
                        },
                        copiedTip ? "已复制" : "一键复制代码"
                      )
                    ),
                    R.createElement(
                      "pre",
                      {
                        style: {
                          margin: 0,
                          padding: "10px",
                          borderRadius: "10px",
                          backgroundColor: "#262420",
                          color: "#EDE8DC",
                          fontSize: "10.5px",
                          lineHeight: 1.5,
                          maxHeight: "185px",
                          overflow: "auto",
                          whiteSpace: "pre",
                          fontFamily: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace"
                        }
                      },
                      CF_WORKER_SNIPPET
                    ),
                    R.createElement("button", { type: "button", onClick: function () { setShowGuide(false); }, style: { padding: "8px", borderRadius: "9px", border: "1px solid #DFD6C5", backgroundColor: "#FFF", color: "#4D483F", fontSize: "12px", fontWeight: 700, cursor: "pointer" } }, "返回填写地址与密钥")
                  )
                : R.createElement(
                    R.Fragment,
                    null,
                    R.createElement("div", { style: { fontSize: "11px", color: "#7E776A", lineHeight: 1.55 } }, "通道 A（零部署推荐）：直接导入 readneo 导出的 JSON 或 Markdown 笔记文件："),
                    R.createElement("label", { style: { padding: "9px 12px", borderRadius: "10px", border: "1.5px dashed #A8B8A2", backgroundColor: "#F3F8F3", textAlign: "center", fontSize: "12px", fontWeight: 700, color: "#4E6856", cursor: "pointer" } },
                      "选择 JSON / Markdown 文件导入",
                      R.createElement("input", { type: "file", accept: ".json,.md,.txt", style: { display: "none" }, onChange: handleImportFile })
                    ),
                    R.createElement("div", { style: { fontSize: "11px", color: "#7E776A", lineHeight: 1.55, marginTop: "4px" } }, "通道 B（在线直连）：填入你的 Cloudflare Worker 地址与 wrk Key（不会配置？点右上角「?」看小白教程并一键复制代码）："),
                    R.createElement("input", { type: "text", value: cfg.proxyUrl, placeholder: "Worker 地址（如 https://xxx.workers.dev）", onChange: function (e) { setCfg(Object.assign({}, cfg, { proxyUrl: e.target.value })); }, style: { padding: "8px 10px", borderRadius: "9px", border: "1px solid #DFD6C5", fontSize: "12px" } }),
                    R.createElement("input", { type: "password", value: cfg.apiKey, placeholder: "微信读书 Skill Key (wrk-...，若已在 CF 配 Secret 可留空)", onChange: function (e) { setCfg(Object.assign({}, cfg, { apiKey: e.target.value })); }, style: { padding: "8px 10px", borderRadius: "9px", border: "1px solid #DFD6C5", fontSize: "12px" } }),
                    R.createElement("div", { style: { display: "flex", gap: "8px" } },
                      R.createElement("button", { type: "button", onClick: handleSyncProxy, style: { flex: 1, padding: "9px", borderRadius: "9px", border: "none", backgroundColor: "#5E6756", color: "#FFF", fontSize: "12px", fontWeight: 700, cursor: "pointer" } }, "在线同步微信读书")
                    )
                  )
            )
          )
        : null,
      // MODAL: Add Paper Book
      modal === "paper"
        ? R.createElement(
            "div",
            { onClick: function () { setModal(""); }, style: { position: "fixed", inset: 0, backgroundColor: "rgba(24,21,17,0.5)", zIndex: 100380, display: "flex", alignItems: "center", justifyContent: "center", padding: "16px" } },
            R.createElement(
              "div",
              { onClick: function (e) { e.stopPropagation(); }, style: { width: "100%", maxWidth: "350px", backgroundColor: "#FDFCF8", borderRadius: "20px", border: "1.5px solid #DFD6C5", padding: "16px", display: "flex", flexDirection: "column", gap: "9px", color: "#3A3730" } },
              R.createElement("div", { style: { display: "flex", justifyContent: "space-between", fontWeight: 700, fontSize: "14px" } },
                R.createElement("span", null, "补录纸质书"),
                R.createElement("button", { type: "button", onClick: function () { setModal(""); }, style: { border: "none", background: "#EFEADF", width: "26px", height: "26px", borderRadius: "50%", cursor: "pointer" } }, "×")
              ),
              R.createElement("input", { type: "text", placeholder: "书名（必填）", value: paperForm.title, onChange: function (e) { setPaperForm(Object.assign({}, paperForm, { title: e.target.value })); }, style: { padding: "8px 10px", borderRadius: "9px", border: "1px solid #DFD6C5", fontSize: "12.5px" } }),
              R.createElement("input", { type: "text", placeholder: "作者", value: paperForm.author, onChange: function (e) { setPaperForm(Object.assign({}, paperForm, { author: e.target.value })); }, style: { padding: "8px 10px", borderRadius: "9px", border: "1px solid #DFD6C5", fontSize: "12.5px" } }),
              R.createElement("div", { style: { display: "flex", gap: "6px" } },
                R.createElement("select", { value: paperForm.category, onChange: function (e) { setPaperForm(Object.assign({}, paperForm, { category: e.target.value })); }, style: { flex: 1, padding: "7px", borderRadius: "9px", border: "1px solid #DFD6C5", fontSize: "12px" } }, CATEGORIES.map(function (c) { return R.createElement("option", { key: c, value: c }, c); })),
                R.createElement("select", { value: paperForm.month, onChange: function (e) { setPaperForm(Object.assign({}, paperForm, { month: Number(e.target.value) })); }, style: { width: "76px", padding: "7px", borderRadius: "9px", border: "1px solid #DFD6C5", fontSize: "12px" } }, Array.from({ length: 12 }, function (_, i) { return R.createElement("option", { key: i + 1, value: i + 1 }, (i + 1) + " 月"); })),
                R.createElement("select", { value: paperForm.status, onChange: function (e) { setPaperForm(Object.assign({}, paperForm, { status: e.target.value })); }, style: { width: "92px", padding: "7px", borderRadius: "9px", border: "1px solid #DFD6C5", fontSize: "12px" } },
                  R.createElement("option", { value: "finished" }, "已读完"),
                  R.createElement("option", { value: "skimmed" }, "浅读"),
                  R.createElement("option", { value: "unfinished" }, "未完待续")
                )
              ),
              R.createElement("textarea", { rows: 3, placeholder: "写下读这本书的感受或摘录（可选）", value: paperForm.note, onChange: function (e) { setPaperForm(Object.assign({}, paperForm, { note: e.target.value })); }, style: { padding: "8px 10px", borderRadius: "9px", border: "1px solid #DFD6C5", fontSize: "12px", resize: "none" } }),
              R.createElement("button", { type: "button", onClick: handleAddPaperBook, style: { padding: "9px", borderRadius: "10px", border: "none", backgroundColor: "#5E6756", color: "#FFF", fontSize: "12.5px", fontWeight: 700, cursor: "pointer" } }, "保存补录")
            )
          )
        : null,
      // MODAL: Correct Book Status / Month / Category
      editBook
        ? R.createElement(
            "div",
            { onClick: function () { setEditBook(null); }, style: { position: "fixed", inset: 0, backgroundColor: "rgba(24,21,17,0.5)", zIndex: 100380, display: "flex", alignItems: "center", justifyContent: "center", padding: "16px" } },
            R.createElement(
              "div",
              { onClick: function (e) { e.stopPropagation(); }, style: { width: "100%", maxWidth: "340px", backgroundColor: "#FDFCF8", borderRadius: "20px", border: "1.5px solid #DFD6C5", padding: "16px", display: "flex", flexDirection: "column", gap: "10px", color: "#3A3730" } },
              R.createElement("div", { style: { display: "flex", justifyContent: "space-between", fontWeight: 700, fontSize: "14px" } },
                R.createElement("span", null, "纠正状态 · 《" + editBook.title + "》"),
                R.createElement("button", { type: "button", onClick: function () { setEditBook(null); }, style: { border: "none", background: "#EFEADF", width: "26px", height: "26px", borderRadius: "50%", cursor: "pointer" } }, "×")
              ),
              R.createElement("div", { style: { display: "flex", gap: "6px" } },
                [{ id: "finished", label: "已读完(彩)" }, { id: "skimmed", label: "浅读(灰)" }, { id: "unfinished", label: "未完(灰)" }].map(function (st) {
                  var act = editBook.status === st.id;
                  return R.createElement("button", { key: st.id, type: "button", onClick: function () { handleUpdateBook({ status: st.id }); }, style: { flex: 1, padding: "7px 2px", borderRadius: "9px", fontSize: "11.5px", fontWeight: 700, cursor: "pointer", border: act ? "1.5px solid #D6724B" : "1px solid #DFD6C5", backgroundColor: act ? "#FBECE5" : "#FFF", color: act ? "#B54C28" : "#5E574B" } }, st.label);
                })
              ),
              R.createElement("div", { style: { display: "flex", gap: "8px" } },
                R.createElement("select", { value: editBook.month, onChange: function (e) { handleUpdateBook({ month: Number(e.target.value) }); }, style: { flex: 1, padding: "7px", borderRadius: "9px", border: "1px solid #DFD6C5", fontSize: "12px" } }, Array.from({ length: 12 }, function (_, i) { return R.createElement("option", { key: i + 1, value: i + 1 }, (i + 1) + " 月"); })),
                R.createElement("select", { value: editBook.category, onChange: function (e) { handleUpdateBook({ category: e.target.value }); }, style: { flex: 1.4, padding: "7px", borderRadius: "9px", border: "1px solid #DFD6C5", fontSize: "12px" } }, CATEGORIES.map(function (c) { return R.createElement("option", { key: c, value: c }, c); }))
              ),
              R.createElement("button", { type: "button", onClick: function () { setEditBook(null); }, style: { padding: "8px", borderRadius: "10px", border: "none", backgroundColor: "#5E6756", color: "#FFF", fontSize: "12px", fontWeight: 700, cursor: "pointer" } }, "完成")
            )
          )
        : null
    );
  }

  global.WeReadAnnualPosterEngine = {
    version: VERSION,
    CF_WORKER_SNIPPET: CF_WORKER_SNIPPET,
    CATEGORIES: CATEGORIES,
    readSkillCfg: readSkillCfg,
    saveSkillCfg: saveSkillCfg,
    loadDataset: loadDataset,
    saveDataset: saveDataset,
    parseReadneoImport: parseReadneoImport,
    syncViaSkillProxy: syncViaSkillProxy,
    createSampleAnnualDataset: createSampleAnnualDataset,
    computeWeightedWordCloud: computeWeightedWordCloud,
    buildReadingMapClusters: buildReadingMapClusters,
    generateMonthlyObservations: generateMonthlyObservations,
    generateReadingMapInterpretations: generateReadingMapInterpretations,
    WeReadPosterView: WeReadPosterView
  };
})(typeof window !== "undefined" ? window : globalThis);
