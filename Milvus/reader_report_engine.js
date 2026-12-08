(function (global) {
  "use strict";

  var VERSION = "1.0.0";
  var DB_NAME = "readerReportDB";
  var STORE_SESSIONS = "sessions";
  var STORE_SHARES = "shares";
  var HL_DB_NAME = "readerHighlightDB";
  var HL_STORE_NAME = "highlights";
  var HEARTBEAT_MS = 30000;

  var MORANDI_PALETTE = [
    { bg: "#F4E6D8", border: "#DEC6AE", text: "#6E4F35" },
    { bg: "#E4EFE7", border: "#BDD6C5", text: "#3E664F" },
    { bg: "#F5E2DF", border: "#DFB8B2", text: "#7D443B" },
    { bg: "#E2ECF4", border: "#BDD0E0", text: "#3E5B73" },
    { bg: "#ECE6F2", border: "#CEC2DB", text: "#584A6B" },
    { bg: "#F3EEDB", border: "#DBD1AE", text: "#6B5E36" }
  ];

  function safeStr(val) {
    if (val == null) return "";
    return String(val).trim();
  }

  function pad2(n) {
    return n < 10 ? "0" + n : String(n);
  }

  function toDateKey(tsOrDate) {
    var d = tsOrDate instanceof Date ? tsOrDate : new Date(tsOrDate || Date.now());
    if (isNaN(d.getTime())) return "";
    return d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate());
  }

  function parseFlexibleDateKey(str) {
    var s = safeStr(str);
    if (!s) return "";
    var m = s.match(/^(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})/);
    if (m) return m[1] + "-" + pad2(Number(m[2])) + "-" + pad2(Number(m[3]));
    var d = new Date(s);
    if (!isNaN(d.getTime())) return toDateKey(d);
    return "";
  }

  function formatDurationLabel(totalSec) {
    var sec = Math.max(0, Math.round(Number(totalSec) || 0));
    if (sec === 0) return "0 分钟";
    if (sec < 60) return "< 1 分钟";
    var mins = Math.round(sec / 60);
    var h = Math.floor(mins / 60);
    var m = mins % 60;
    if (h > 0) return h + " 小时 " + (m > 0 ? m + " 分" : "");
    return m + " 分钟";
  }

  function getPeriodRange(periodType, nowInput) {
    var now = nowInput instanceof Date ? nowInput : new Date();
    var endMs = now.getTime();
    var start;
    var label = "";

    if (periodType === "week") {
      var day = now.getDay();
      var diffToMon = day === 0 ? 6 : day - 1;
      start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - diffToMon, 0, 0, 0, 0);
      label = "本周 · " + (start.getMonth() + 1) + "." + start.getDate() + " — " + (now.getMonth() + 1) + "." + now.getDate();
    } else if (periodType === "month") {
      start = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
      label = now.getFullYear() + " 年 " + (now.getMonth() + 1) + " 月";
    } else {
      start = new Date(now.getFullYear(), 0, 1, 0, 0, 0, 0);
      label = now.getFullYear() + " 年度阅读报告";
    }
    return {
      periodType: periodType,
      startMs: start.getTime(),
      endMs: endMs,
      startKey: toDateKey(start),
      endKey: toDateKey(now),
      label: label
    };
  }

  function computeLongestStreak(dateKeys) {
    if (!Array.isArray(dateKeys) || !dateKeys.length) return 0;
    var uniqMap = {};
    var dayNums = [];
    for (var i = 0; i < dateKeys.length; i++) {
      var k = parseFlexibleDateKey(dateKeys[i]);
      if (!k || uniqMap[k]) continue;
      uniqMap[k] = true;
      var parts = k.split("-");
      var utcDay = Math.floor(Date.UTC(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2])) / 86400000);
      dayNums.push(utcDay);
    }
    if (!dayNums.length) return 0;
    dayNums.sort(function (a, b) { return a - b; });
    var best = 1;
    var cur = 1;
    for (var j = 1; j < dayNums.length; j++) {
      if (dayNums[j] === dayNums[j - 1] + 1) {
        cur += 1;
        if (cur > best) best = cur;
      } else {
        cur = 1;
      }
    }
    return best;
  }

  // ---------------------------------------------------------------------------
  // 1. IndexedDB Persistence (readerReportDB + Read-Only Bridge to Highlights)
  // ---------------------------------------------------------------------------
  function openReportDB() {
    return new Promise(function (resolve, reject) {
      if (typeof indexedDB === "undefined") {
        reject(new Error("IndexedDB unavailable"));
        return;
      }
      var req = indexedDB.open(DB_NAME, 1);
      req.onerror = function () { reject(req.error); };
      req.onupgradeneeded = function (ev) {
        var db = ev.target.result;
        if (!db.objectStoreNames.contains(STORE_SESSIONS)) {
          db.createObjectStore(STORE_SESSIONS, { keyPath: "id" });
        }
        if (!db.objectStoreNames.contains(STORE_SHARES)) {
          db.createObjectStore(STORE_SHARES, { keyPath: "id" });
        }
      };
      req.onsuccess = function () { resolve(req.result); };
    });
  }

  function putRecord(storeName, rec) {
    return openReportDB()
      .then(function (db) {
        return new Promise(function (resolve) {
          try {
            var tx = db.transaction([storeName], "readwrite");
            tx.objectStore(storeName).put(rec);
            tx.oncomplete = function () { resolve(rec); };
            tx.onerror = function () { resolve(rec); };
          } catch (e) { resolve(rec); }
        });
      })
      .catch(function () { return rec; });
  }

  function getAllFromStore(storeName) {
    return openReportDB()
      .then(function (db) {
        return new Promise(function (resolve) {
          try {
            var tx = db.transaction([storeName], "readonly");
            var req = tx.objectStore(storeName).getAll();
            req.onsuccess = function () { resolve(Array.isArray(req.result) ? req.result : []); };
            req.onerror = function () { resolve([]); };
          } catch (e) { resolve([]); }
        });
      })
      .catch(function () { return []; });
  }

  function readAllHighlightsFromIDB() {
    return new Promise(function (resolve) {
      if (typeof indexedDB === "undefined") return resolve([]);
      try {
        var req = indexedDB.open(HL_DB_NAME);
        req.onerror = function () { resolve([]); };
        req.onsuccess = function () {
          var db = req.result;
          if (!db.objectStoreNames.contains(HL_STORE_NAME)) {
            db.close();
            resolve([]);
            return;
          }
          try {
            var tx = db.transaction([HL_STORE_NAME], "readonly");
            var gReq = tx.objectStore(HL_STORE_NAME).getAll();
            gReq.onsuccess = function () { resolve(Array.isArray(gReq.result) ? gReq.result : []); };
            gReq.onerror = function () { resolve([]); };
          } catch (e) { resolve([]); }
        };
      } catch (e) { resolve([]); }
    });
  }

  function readAllBooksSafe() {
    var p;
    if (global.bookStore && typeof global.bookStore.getAll === "function") {
      p = Promise.resolve(global.bookStore.getAll()).catch(function () { return []; });
    } else {
      try {
        var raw = typeof localStorage !== "undefined" ? localStorage.getItem("morandi_books_meta") : "[]";
        p = Promise.resolve(JSON.parse(raw || "[]"));
      } catch (e) { p = Promise.resolve([]); }
    }
    return p.then(function (shelf) {
      var list = Array.isArray(shelf) ? shelf.slice() : [];
      try {
        if (typeof localStorage !== "undefined") {
          var custom = JSON.parse(localStorage.getItem("custom_commission_books") || "[]");
          if (Array.isArray(custom)) list = list.concat(custom);
        }
      } catch (e) { }
      return list;
    });
  }

  function recordReadingChunk(opts) {
    var o = opts || {};
    var dur = Math.round(Number(o.durationSec) || 0);
    if (dur < 3) return Promise.resolve(null);
    var now = Number(o.timestamp) || Date.now();
    var rec = {
      id: "rs_" + now + "_" + Math.random().toString(36).slice(2, 6),
      bookId: String(o.bookId != null ? o.bookId : "unknown"),
      bookTitle: safeStr(o.bookTitle) || "未命名书卷",
      author: safeStr(o.author) || "佚名",
      companionId: o.companionId != null ? String(o.companionId) : "",
      companionName: safeStr(o.companionName),
      hour: new Date(now).getHours(),
      dateKey: toDateKey(now),
      durationSec: dur,
      timestamp: now
    };
    if (global.ReaderCheckinWidgetEngine && typeof global.ReaderCheckinWidgetEngine.onReadingChunk === "function") {
      try { global.ReaderCheckinWidgetEngine.onReadingChunk(dur); } catch (e) {}
    }
    return putRecord(STORE_SESSIONS, rec);
  }

  function recordShareEvent(opts) {
    var o = opts || {};
    var now = Number(o.timestamp) || Date.now();
    var targetName = safeStr(o.targetName);
    if (!targetName) return Promise.resolve(null);
    var rec = {
      id: "sh_" + now + "_" + Math.random().toString(36).slice(2, 6),
      bookId: String(o.bookId != null ? o.bookId : ""),
      bookTitle: safeStr(o.bookTitle) || "未命名书卷",
      targetName: targetName,
      dateKey: toDateKey(now),
      timestamp: now
    };
    return putRecord(STORE_SHARES, rec);
  }

  // ---------------------------------------------------------------------------
  // 2. Deterministic Period Aggregator
  // ---------------------------------------------------------------------------
  function cleanAuthorName(author, bookTitle) {
    var a = safeStr(author);
    if (a && a !== "本地导入" && a !== "佚名" && a !== "未知") return a;
    var t = safeStr(bookTitle).replace(/[《》]/g, "");
    if (t) return t.slice(0, 6);
    return "无名氏";
  }

  function aggregateReportData(input) {
    var inp = input || {};
    var range = getPeriodRange(inp.periodType || "week", inp.now);
    var sessions = Array.isArray(inp.sessions) ? inp.sessions : [];
    var shares = Array.isArray(inp.shares) ? inp.shares : [];
    var highlights = Array.isArray(inp.highlights) ? inp.highlights : [];
    var books = Array.isArray(inp.books) ? inp.books : [];
    var punchDates = Array.isArray(inp.punchDates) ? inp.punchDates : [];

    var inRangeTs = function (ts) {
      var n = Number(ts) || 0;
      return n >= range.startMs && n <= range.endMs;
    };
    var inRangeKey = function (dk) {
      var k = parseFlexibleDateKey(dk);
      return Boolean(k && k >= range.startKey && k <= range.endKey);
    };

    var pSessions = sessions.filter(function (s) { return s && (inRangeTs(s.timestamp) || inRangeKey(s.dateKey)); });
    var pShares = shares.filter(function (s) { return s && (inRangeTs(s.timestamp) || inRangeKey(s.dateKey)); });
    var pHighlights = highlights.filter(function (h) { return h && inRangeTs(h.createdAt || h.updatedAt); });

    // 1. Duration & Reading Days & Streak
    var totalDurationSec = 0;
    var daySet = {};
    var periodAuthorCounts = {};

    for (var i = 0; i < pSessions.length; i++) {
      var ss = pSessions[i];
      totalDurationSec += Math.max(0, Number(ss.durationSec) || 0);
      var dk = parseFlexibleDateKey(ss.dateKey || toDateKey(ss.timestamp));
      if (dk) daySet[dk] = true;
      var au = cleanAuthorName(ss.author, ss.bookTitle);
      periodAuthorCounts[au] = (periodAuthorCounts[au] || 0) + 1;
    }

    for (var p = 0; p < punchDates.length; p++) {
      var pk = parseFlexibleDateKey(punchDates[p]);
      if (pk && inRangeKey(pk)) daySet[pk] = true;
    }

    for (var h = 0; h < pHighlights.length; h++) {
      var hk = toDateKey(pHighlights[h].createdAt || pHighlights[h].updatedAt);
      if (hk && inRangeKey(hk)) daySet[hk] = true;
    }

    var uniqueDays = Object.keys(daySet);
    var longestStreakDays = computeLongestStreak(uniqueDays);

    // 2. Favorite Share Target
    var shareByChar = {};
    for (var sh = 0; sh < pShares.length; sh++) {
      var tn = safeStr(pShares[sh].targetName);
      if (!tn) continue;
      shareByChar[tn] = (shareByChar[tn] || 0) + 1;
    }
    var favoriteShareChar = null;
    Object.keys(shareByChar).forEach(function (name) {
      if (!favoriteShareChar || shareByChar[name] > favoriteShareChar.count) {
        favoriteShareChar = { name: name, count: shareByChar[name] };
      }
    });

    // 3. Authors for Physics Pool (fallback to bookshelf authors if period has none yet)
    var isBookshelfFallback = false;
    var authorEntries = Object.keys(periodAuthorCounts).map(function (name) {
      return { name: name, weight: periodAuthorCounts[name] };
    });
    if (authorEntries.length === 0 && books.length > 0) {
      isBookshelfFallback = true;
      var shelfCounts = {};
      for (var b = 0; b < books.length; b++) {
        var bk = books[b];
        if (!bk) continue;
        var aName = cleanAuthorName(bk.author, bk.title);
        shelfCounts[aName] = (shelfCounts[aName] || 0) + 1;
      }
      authorEntries = Object.keys(shelfCounts).map(function (name) {
        return { name: name, weight: shelfCounts[name] };
      });
    }
    authorEntries.sort(function (a, b) { return b.weight - a.weight; });
    authorEntries = authorEntries.slice(0, 22);

    // 4. Top 3 Annotated Books & Highlight Stats
    var byBook = {};
    var totalNotes = 0;
    var totalHighlights = 0;
    var totalHighlightedChars = 0;
    var colorCounts = { amber: 0, jade: 0, rose: 0, sky: 0 };
    var featuredNote = null;

    var bookMetaMap = {};
    for (var bm = 0; bm < books.length; bm++) {
      if (books[bm] && books[bm].id != null) {
        bookMetaMap[String(books[bm].id)] = books[bm];
      }
    }

    for (var idx = 0; idx < pHighlights.length; idx++) {
      var hl = pHighlights[idx];
      var bid = String(hl.bookId || "unknown");
      var meta = bookMetaMap[bid];
      if (!byBook[bid]) {
        byBook[bid] = {
          bookId: bid,
          title: safeStr(hl.bookTitle) || (meta && safeStr(meta.title)) || "未命名书卷",
          author: safeStr(hl.bookAuthor) || (meta && safeStr(meta.author)) || "佚名",
          noteCount: 0,
          highlightCount: 0,
          totalCount: 0
        };
      }
      var hasNote = Boolean(safeStr(hl.note));
      if (hasNote) {
        byBook[bid].noteCount += 1;
        totalNotes += 1;
        if (!featuredNote || safeStr(hl.note).length > safeStr(featuredNote.note).length) {
          featuredNote = {
            bookTitle: byBook[bid].title,
            quote: safeStr(hl.quote),
            note: safeStr(hl.note)
          };
        }
      }
      byBook[bid].highlightCount += 1;
      byBook[bid].totalCount += 1;
      totalHighlights += 1;
      totalHighlightedChars += safeStr(hl.quote).length;
      if (colorCounts[hl.color] !== undefined) colorCounts[hl.color] += 1;
      else colorCounts.amber += 1;
    }

    var rankedBooks = Object.keys(byBook).map(function (k) { return byBook[k]; });
    rankedBooks.sort(function (a, b) {
      var scoreDiff = (b.noteCount * 2 + b.highlightCount) - (a.noteCount * 2 + a.highlightCount);
      if (scoreDiff !== 0) return scoreDiff;
      return b.totalCount - a.totalCount;
    });

    return {
      periodType: range.periodType,
      periodKey: range.periodType + "_" + range.startKey,
      periodLabel: range.label,
      totalDurationSec: totalDurationSec,
      durationLabel: formatDurationLabel(totalDurationSec),
      totalReadingDays: uniqueDays.length,
      longestStreakDays: longestStreakDays,
      totalShares: pShares.length,
      favoriteShareChar: favoriteShareChar,
      authors: authorEntries,
      isBookshelfFallback: isBookshelfFallback,
      topAnnotatedBooks: rankedBooks.slice(0, 3),
      mostAnnotatedBook: rankedBooks[0] || null,
      totalNotes: totalNotes,
      totalHighlights: totalHighlights,
      totalHighlightedChars: totalHighlightedChars,
      colorCounts: colorCounts,
      featuredNote: featuredNote,
      rawPeriodSessions: pSessions,
      rawPeriodShares: pShares
    };
  }

  function computeReadingReport(periodType) {
    var punchDates = [];
    try {
      if (typeof localStorage !== "undefined") {
        var raw = JSON.parse(localStorage.getItem("reader_weekly_punch") || "[]");
        if (Array.isArray(raw)) punchDates = raw;
      }
    } catch (e) { }

    return Promise.all([
      getAllFromStore(STORE_SESSIONS),
      getAllFromStore(STORE_SHARES),
      readAllHighlightsFromIDB(),
      readAllBooksSafe()
    ]).then(function (all) {
      return aggregateReportData({
        periodType: periodType || "week",
        sessions: all[0],
        shares: all[1],
        highlights: all[2],
        books: all[3],
        punchDates: punchDates
      });
    });
  }

  // ---------------------------------------------------------------------------
  // 3. React Hook: Session Tracker (Attached in ReaderDetailPage)
  // ---------------------------------------------------------------------------
  function useReadingSessionTracker(book, isOpen, activeChar) {
    var R = global.React;
    if (!R) return;
    var bookId = book && book.id;
    var bookTitle = book && book.title;
    var bookAuthor = book && book.author;
    var compRef = R.useRef({ id: "", name: "" });
    compRef.current = {
      id: activeChar && activeChar.id != null ? String(activeChar.id) : "",
      name: safeStr(activeChar && (activeChar.name || (activeChar.profile && activeChar.profile.name)))
    };

    R.useEffect(function () {
      if (!isOpen || bookId == null) return;
      var lastTick = Date.now();
      var paused = typeof document !== "undefined" && document.visibilityState === "hidden";

      function flushNow() {
        var now = Date.now();
        if (!paused) {
          var elapsedSec = Math.round((now - lastTick) / 1000);
          if (elapsedSec >= 3) {
            recordReadingChunk({
              bookId: bookId,
              bookTitle: bookTitle,
              author: bookAuthor,
              companionId: compRef.current.id,
              companionName: compRef.current.name,
              durationSec: Math.min(elapsedSec, 180),
              timestamp: now
            });
          }
        }
        lastTick = now;
      }

      var onVis = function () {
        if (document.visibilityState === "hidden") {
          flushNow();
          paused = true;
        } else {
          paused = false;
          lastTick = Date.now();
        }
      };

      var intervalId = setInterval(flushNow, HEARTBEAT_MS);
      if (typeof document !== "undefined") {
        document.addEventListener("visibilitychange", onVis);
      }
      return function () {
        clearInterval(intervalId);
        if (typeof document !== "undefined") {
          document.removeEventListener("visibilitychange", onVis);
        }
        flushNow();
      };
    }, [bookId, bookTitle, bookAuthor, isOpen]);
  }

  // ---------------------------------------------------------------------------
  // 4. Zero-Dependency 2D Physics Author Drop Canvas
  // ---------------------------------------------------------------------------
  function drawRoundedPill(ctx, x, y, w, h, r, angle, palette, label) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    var hw = w / 2;
    var hh = h / 2;
    var rr = Math.min(r, hw, hh);
    ctx.beginPath();
    ctx.moveTo(-hw + rr, -hh);
    ctx.lineTo(hw - rr, -hh);
    ctx.quadraticCurveTo(hw, -hh, hw, -hh + rr);
    ctx.lineTo(hw, hh - rr);
    ctx.quadraticCurveTo(hw, hh, hw - rr, hh);
    ctx.lineTo(-hw + rr, hh);
    ctx.quadraticCurveTo(-hw, hh, -hw, hh - rr);
    ctx.lineTo(-hw, -hh + rr);
    ctx.quadraticCurveTo(-hw, -hh, -hw + rr, -hh);
    ctx.closePath();

    ctx.fillStyle = palette.bg;
    ctx.fill();
    ctx.lineWidth = 1.25;
    ctx.strokeStyle = palette.border;
    ctx.stroke();

    ctx.fillStyle = palette.text;
    ctx.font = "600 13px 'Noto Serif SC', 'Noto Sans SC', serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(label, 0, 0.5);
    ctx.restore();
  }

  function AuthorPhysicsCanvas(props) {
    var R = global.React;
    if (!R) return null;
    var authors = Array.isArray(props && props.authors) ? props.authors : [];
    var dropKey = props && props.dropKey ? props.dropKey : 0;

    var canvasRef = R.useRef(null);

    R.useEffect(function () {
      var canvas = canvasRef.current;
      if (!canvas) return;
      var ctx = canvas.getContext("2d");
      if (!ctx) return;

      var W = canvas.clientWidth || 320;
      var H = 220;
      var dpr = Math.min(2.5, (typeof window !== "undefined" && window.devicePixelRatio) || 1);
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
      ctx.scale(dpr, dpr);

      // Build bodies
      var bodies = [];
      ctx.font = "600 13px 'Noto Serif SC', 'Noto Sans SC', serif";
      for (var i = 0; i < authors.length; i++) {
        var item = authors[i];
        var label = safeStr(item.name).slice(0, 10);
        var textW = ctx.measureText(label).width;
        var extra = Math.min(14, (item.weight - 1) * 3);
        var pw = Math.max(58, Math.min(W - 32, Math.round(textW + 26 + extra)));
        var ph = Math.round(30 + Math.min(6, (item.weight - 1) * 1.5));
        bodies.push({
          label: label,
          w: pw,
          h: ph,
          r: Math.max(pw * 0.42, ph * 0.56),
          x: Math.max(pw / 2 + 8, Math.min(W - pw / 2 - 8, (W * 0.18) + Math.random() * (W * 0.64))),
          y: -28 - i * 34,
          vx: (Math.random() - 0.5) * 2.2,
          vy: 0.4 + Math.random() * 0.8,
          angle: (Math.random() - 0.5) * 0.28,
          va: (Math.random() - 0.5) * 0.02,
          palette: MORANDI_PALETTE[i % MORANDI_PALETTE.length]
        });
      }

      var dragged = null;
      var lastPx = 0;
      var lastPy = 0;

      function getLocalPt(ev) {
        var rect = canvas.getBoundingClientRect();
        return { x: ev.clientX - rect.left, y: ev.clientY - rect.top };
      }

      function onPointerDown(ev) {
        var pt = getLocalPt(ev);
        for (var k = bodies.length - 1; k >= 0; k--) {
          var b = bodies[k];
          if (Math.abs(pt.x - b.x) <= b.w * 0.55 && Math.abs(pt.y - b.y) <= b.h * 0.65) {
            dragged = b;
            lastPx = pt.x;
            lastPy = pt.y;
            b.vx = 0;
            b.vy = 0;
            break;
          }
        }
        // If tapped empty area, give all pills a playful upward nudge
        if (!dragged) {
          for (var m = 0; m < bodies.length; m++) {
            bodies[m].vy -= 2.2 + Math.random() * 2.2;
            bodies[m].vx += (Math.random() - 0.5) * 3.0;
          }
        }
      }

      function onPointerMove(ev) {
        if (!dragged) return;
        var pt = getLocalPt(ev);
        dragged.vx = (pt.x - lastPx) * 0.85;
        dragged.vy = (pt.y - lastPy) * 0.85;
        dragged.x = Math.max(dragged.w / 2, Math.min(W - dragged.w / 2, pt.x));
        dragged.y = Math.max(dragged.h / 2, Math.min(H - dragged.h / 2, pt.y));
        lastPx = pt.x;
        lastPy = pt.y;
      }

      function onPointerUp() {
        dragged = null;
      }

      canvas.addEventListener("pointerdown", onPointerDown);
      window.addEventListener("pointermove", onPointerMove);
      window.addEventListener("pointerup", onPointerUp);

      var rafId = 0;
      var gravity = 0.42;
      var damping = 0.985;
      var restitution = 0.44;

      function step() {
        ctx.clearRect(0, 0, W, H);

        // Subtle dot-grid background
        ctx.fillStyle = "rgba(120, 110, 95, 0.14)";
        for (var gx = 16; gx < W; gx += 22) {
          for (var gy = 16; gy < H; gy += 22) {
            ctx.fillRect(gx, gy, 1.2, 1.2);
          }
        }

        for (var i = 0; i < bodies.length; i++) {
          var b = bodies[i];
          if (b === dragged) continue;
          b.vy += gravity;
          b.vx *= damping;
          b.vy *= damping;
          b.va *= 0.94;
          b.x += b.vx;
          b.y += b.vy;
          b.angle += b.va;
          if (b.angle > 0.35) { b.angle = 0.35; b.va *= -0.5; }
          if (b.angle < -0.35) { b.angle = -0.35; b.va *= -0.5; }

          var hw = b.w / 2;
          var hh = b.h / 2;
          if (b.x - hw < 6) { b.x = 6 + hw; b.vx = Math.abs(b.vx) * restitution; }
          if (b.x + hw > W - 6) { b.x = W - 6 - hw; b.vx = -Math.abs(b.vx) * restitution; }
          if (b.y + hh > H - 6) {
            b.y = H - 6 - hh;
            if (Math.abs(b.vy) < 0.7) b.vy = 0;
            else b.vy = -Math.abs(b.vy) * restitution;
            b.vx *= 0.88;
            b.angle *= 0.92;
          }
        }

        // Pairwise pill-pill collision separation (2 iterations for crisp stacking)
        for (var iter = 0; iter < 2; iter++) {
          for (var a = 0; a < bodies.length; a++) {
            for (var c = a + 1; c < bodies.length; c++) {
              var b1 = bodies[a];
              var b2 = bodies[c];
              if (b1.y < -15 || b2.y < -15) continue;
              var dx = b2.x - b1.x;
              var dy = b2.y - b1.y;
              var overlapX = (b1.w + b2.w) * 0.5 + 3 - Math.abs(dx);
              var overlapY = (b1.h + b2.h) * 0.5 + 3 - Math.abs(dy);
              if (overlapX > 0 && overlapY > 0) {
                if (overlapX < overlapY) {
                  var sx = dx >= 0 ? 1 : -1;
                  var pushX = overlapX * 0.5;
                  if (b1 !== dragged) b1.x -= sx * pushX;
                  if (b2 !== dragged) b2.x += sx * pushX;
                  var avgVx = (b1.vx + b2.vx) * 0.5;
                  b1.vx = avgVx - sx * 0.35;
                  b2.vx = avgVx + sx * 0.35;
                } else {
                  var sy = dy >= 0 ? 1 : -1;
                  var pushY = overlapY * 0.5;
                  if (b1 !== dragged) b1.y -= sy * pushY;
                  if (b2 !== dragged) b2.y += sy * pushY;
                  var avgVy = (b1.vy + b2.vy) * 0.5;
                  b1.vy = avgVy - sy * 0.25;
                  b2.vy = avgVy + sy * 0.25;
                }
              }
            }
          }
        }

        for (var d = 0; d < bodies.length; d++) {
          var bd = bodies[d];
          drawRoundedPill(ctx, bd.x, bd.y, bd.w, bd.h, bd.h / 2, bd.angle, bd.palette, bd.label);
        }

        rafId = requestAnimationFrame(step);
      }

      rafId = requestAnimationFrame(step);
      return function () {
        cancelAnimationFrame(rafId);
        canvas.removeEventListener("pointerdown", onPointerDown);
        window.removeEventListener("pointermove", onPointerMove);
        window.removeEventListener("pointerup", onPointerUp);
      };
    }, [authors, dropKey]);

    if (!authors.length) {
      return R.createElement(
        "div",
        { style: { height: "140px", display: "flex", alignItems: "center", justifyContent: "center", fontSize: "12px", color: "#968E80" } },
        "翻开书卷阅读后，作家名字将在此化作印章掉落"
      );
    }

    return R.createElement("canvas", {
      ref: canvasRef,
      style: {
        width: "100%",
        height: "220px",
        display: "block",
        touchAction: "none",
        cursor: "grab"
      }
    });
  }

  // ---------------------------------------------------------------------------
  // 5. Hand-Drawn SVGs & Minimalist Report Modal + Top-Right Entry Button
  // ---------------------------------------------------------------------------
  function svgReportIcon(R, s) {
    return R.createElement("svg", { width: s || 20, height: s || 20, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.75, strokeLinecap: "round", strokeLinejoin: "round" },
      R.createElement("rect", { x: 4, y: 3.5, width: 16, height: 17, rx: 2.5 }),
      R.createElement("path", { d: "M8.5 16v-4" }),
      R.createElement("path", { d: "M12 16V9" }),
      R.createElement("path", { d: "M15.5 16v-6" })
    );
  }
  function svgBack(R) {
    return R.createElement("svg", { width: 20, height: 20, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round" },
      R.createElement("path", { d: "m15 18-6-6 6-6" })
    );
  }
  function svgDropAgain(R) {
    return R.createElement("svg", { width: 12, height: 12, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round" },
      R.createElement("path", { d: "M21 12a9 9 0 0 0-15.5-6.3L3 8M3 3v5h5M3 12a9 9 0 0 0 15.5 6.3L21 16M21 21v-5h-5" })
    );
  }

  function ReaderReportModal(props) {
    var R = global.React;
    if (!R || !props || !props.open) return null;

    var modeState = R.useState("local");
    var mode = modeState[0];
    var setMode = modeState[1];

    var periodState = R.useState("week");
    var period = periodState[0];
    var setPeriod = periodState[1];

    var dataState = R.useState(null);
    var report = dataState[0];
    var setReport = dataState[1];

    var dropKeyState = R.useState(1);
    var dropKey = dropKeyState[0];
    var setDropKey = dropKeyState[1];

    var extraState = R.useState(null);
    var extra = extraState[0];
    var setExtra = extraState[1];

    var insightState = R.useState(null);
    var insight = insightState[0];
    var setInsight = insightState[1];

    R.useEffect(function () {
      var alive = true;
      var aiEng = global.ReaderReportAiEngine;
      computeReadingReport(period).then(function (res) {
        if (!alive) return;
        setReport(res);
        setDropKey(function (k) { return k + 1; });
        if (aiEng) {
          var compStats = aiEng.computeCompanionStats(res.rawPeriodSessions, res.rawPeriodShares);
          var clockStats = aiEng.computeCircadianStats(res.rawPeriodSessions);
          Promise.all([
            aiEng.loadStudyMasteryStats(),
            aiEng.loadCachedInsight(res.periodKey)
          ]).then(function (pair) {
            if (!alive) return;
            setExtra({ companionStats: compStats, clockStats: clockStats, mastery: pair[0] });
            setInsight(pair[1] || null);
          });
        }
      });
      return function () { alive = false; };
    }, [period, props.open]);

    var periods = [
      { id: "week", label: "周报" },
      { id: "month", label: "月报" },
      { id: "year", label: "年报" }
    ];

    var cardStyle = {
      backgroundColor: "#FFFFFF",
      borderRadius: "18px",
      border: "1px solid #ECE7DC",
      padding: "16px",
      boxShadow: "0 2px 10px rgba(48, 42, 32, 0.04)"
    };

    var maxTopCount = report && report.topAnnotatedBooks && report.topAnnotatedBooks[0]
      ? Math.max(1, report.topAnnotatedBooks[0].totalCount)
      : 1;

    var modalNode = R.createElement(
      "div",
      {
        style: {
          position: "fixed",
          inset: 0,
          zIndex: 100350,
          backgroundColor: "#FAF8F4",
          color: "#3A3730",
          display: "flex",
          flexDirection: "column",
          overflow: "hidden"
        }
      },
      // Top minimalist nav
      R.createElement(
        "div",
        {
          style: {
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "14px 16px 10px",
            backgroundColor: "#FAF8F4",
            borderBottom: "1px solid #ECE7DC",
            flexShrink: 0
          }
        },
        R.createElement(
          "button",
          {
            type: "button",
            onClick: props.onClose,
            style: { border: "none", background: "none", color: "#524D43", cursor: "pointer", padding: "4px", display: "inline-flex", alignItems: "center" }
          },
          svgBack(R)
        ),
        global.WeReadAnnualPosterEngine && global.WeReadAnnualPosterEngine.WeReadPosterView
          ? R.createElement(
              "div",
              {
                style: {
                  display: "inline-flex",
                  backgroundColor: "#EFEBE2",
                  borderRadius: "999px",
                  padding: "2px",
                  gap: "2px"
                }
              },
              [
                { id: "local", label: "本地书架" },
                { id: "weread", label: "微信读书年报" }
              ].map(function (m) {
                var act = mode === m.id;
                return R.createElement(
                  "button",
                  {
                    key: m.id,
                    type: "button",
                    onClick: function () { setMode(m.id); },
                    style: {
                      border: "none",
                      borderRadius: "999px",
                      padding: "5px 12px",
                      backgroundColor: act ? "#FFFFFF" : "transparent",
                      color: act ? "#3A3730" : "#7F786A",
                      fontSize: "12.5px",
                      fontWeight: act ? 700 : 500,
                      letterSpacing: "0.03em",
                      cursor: "pointer",
                      boxShadow: act ? "0 1px 4px rgba(0,0,0,0.06)" : "none"
                    }
                  },
                  m.label
                );
              })
            )
          : R.createElement("div", { style: { fontSize: "16px", fontWeight: 700, letterSpacing: "0.08em", color: "#3A3730" } }, "读书总计报告"),
        mode === "local" && global.ReaderReportAiEngine && report
          ? R.createElement(global.ReaderReportAiEngine.ReaderReportForwardButton, { report: report, extra: extra, insight: insight })
          : R.createElement("div", { style: { width: "28px" } })
      ),
      // Segmented Period Tabs (local mode only)
      mode === "local"
        ? R.createElement(
            "div",
            { style: { padding: "12px 16px 6px", display: "flex", flexDirection: "column", alignItems: "center", gap: "6px", flexShrink: 0 } },
            R.createElement(
              "div",
              {
                style: {
                  display: "flex",
                  backgroundColor: "#EFEBE2",
                  borderRadius: "999px",
                  padding: "3px",
                  width: "100%",
                  maxWidth: "280px"
                }
              },
              periods.map(function (p) {
                var active = period === p.id;
                return R.createElement(
                  "button",
                  {
                    key: p.id,
                    type: "button",
                    onClick: function () { setPeriod(p.id); },
                    style: {
                      flex: 1,
                      padding: "6px 0",
                      borderRadius: "999px",
                      border: "none",
                      backgroundColor: active ? "#FFFFFF" : "transparent",
                      color: active ? "#3A3730" : "#80796B",
                      fontSize: "12.5px",
                      fontWeight: active ? 700 : 500,
                      cursor: "pointer",
                      boxShadow: active ? "0 2px 6px rgba(0,0,0,0.06)" : "none"
                    }
                  },
                  p.label
                );
              })
            ),
            report ? R.createElement("div", { style: { fontSize: "11px", color: "#8C8577", letterSpacing: "0.04em" } }, report.periodLabel) : null
          )
        : null,
      // Scrollable Body
      mode === "weread" && global.WeReadAnnualPosterEngine && global.WeReadAnnualPosterEngine.WeReadPosterView
        ? R.createElement(
            "div",
            { style: { flex: 1, overflowY: "auto", padding: "10px 16px 40px", WebkitOverflowScrolling: "touch" } },
            R.createElement(global.WeReadAnnualPosterEngine.WeReadPosterView, null)
          )
        : R.createElement(
        "div",
        {
          style: {
            flex: 1,
            overflowY: "auto",
            padding: "10px 16px 36px",
            display: "flex",
            flexDirection: "column",
            gap: "14px",
            maxWidth: "480px",
            width: "100%",
            margin: "0 auto"
          }
        },
        !report
          ? R.createElement("div", { style: { textAlign: "center", padding: "40px 0", fontSize: "13px", color: "#8C8577" } }, "正在整理书卷记录...")
          : R.createElement(
            R.Fragment,
            null,
            global.ReaderReportAiEngine
              ? R.createElement(global.ReaderReportAiEngine.ReaderAiInsightCard, { report: report, extra: extra, insight: insight, onInsightChange: setInsight })
              : null,
            // Section 1: Core 4 Metrics Grid
            R.createElement(
              "div",
              { style: { display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: "10px" } },
              R.createElement(
                "div",
                { style: cardStyle },
                R.createElement("div", { style: { fontSize: "11px", color: "#8C8577", marginBottom: "6px" } }, "累计阅读时长"),
                R.createElement("div", { style: { fontSize: "20px", fontWeight: 800, color: "#3A3730", fontVariantNumeric: "tabular-nums" } }, report.durationLabel)
              ),
              R.createElement(
                "div",
                { style: cardStyle },
                R.createElement("div", { style: { fontSize: "11px", color: "#8C8577", marginBottom: "6px" } }, "最长连续阅读"),
                R.createElement("div", { style: { fontSize: "20px", fontWeight: 800, color: "#B8512A", fontVariantNumeric: "tabular-nums" } }, report.longestStreakDays + " 天")
              ),
              R.createElement(
                "div",
                { style: cardStyle },
                R.createElement("div", { style: { fontSize: "11px", color: "#8C8577", marginBottom: "6px" } }, "累计阅读天数"),
                R.createElement("div", { style: { fontSize: "20px", fontWeight: 800, color: "#4E6856", fontVariantNumeric: "tabular-nums" } }, report.totalReadingDays + " 天")
              ),
              R.createElement(
                "div",
                { style: cardStyle },
                R.createElement("div", { style: { fontSize: "11px", color: "#8C8577", marginBottom: "6px" } }, "最爱分享"),
                R.createElement(
                  "div",
                  { style: { fontSize: "17px", fontWeight: 800, color: "#3A3730", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } },
                  report.favoriteShareChar ? report.favoriteShareChar.name : "暂无分享"
                ),
                report.favoriteShareChar
                  ? R.createElement("div", { style: { fontSize: "10.5px", color: "#8C8577", marginTop: "2px" } }, "共转发 " + report.favoriteShareChar.count + " 次 · 总分享 " + report.totalShares + " 次")
                  : R.createElement("div", { style: { fontSize: "10.5px", color: "#9C9486", marginTop: "2px" } }, "长按正文可转发书摘")
              )
            ),
            global.ReaderReportAiEngine && extra
              ? R.createElement(global.ReaderReportAiEngine.ReaderCompanionAndClockCards, { extra: extra, cardStyle: cardStyle })
              : null,
            // Section 2: Physics Author Drop Pool
            R.createElement(
              "div",
              { style: Object.assign({}, cardStyle, { padding: "14px 14px 10px" }) },
              R.createElement(
                "div",
                { style: { display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "8px" } },
                R.createElement(
                  "div",
                  null,
                  R.createElement("div", { style: { fontSize: "13.5px", fontWeight: 700, color: "#3A3730" } }, "读过的作家"),
                  R.createElement("div", { style: { fontSize: "11px", color: "#8C8577", marginTop: "1px" } }, report.isBookshelfFallback ? "书架藏书作家 · 可点击或拖拽抛掷" : "共邂逅 " + report.authors.length + " 位执笔人 · 可点击抛掷")
                ),
                R.createElement(
                  "button",
                  {
                    type: "button",
                    onClick: function () { setDropKey(function (k) { return k + 1; }); },
                    style: {
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "4px",
                      padding: "4px 9px",
                      borderRadius: "999px",
                      border: "1px solid #E2DBD0",
                      backgroundColor: "#FAF8F4",
                      color: "#5E574B",
                      fontSize: "11px",
                      fontWeight: 600,
                      cursor: "pointer"
                    }
                  },
                  svgDropAgain(R),
                  R.createElement("span", null, "重落")
                )
              ),
              R.createElement(
                "div",
                { style: { borderRadius: "14px", backgroundColor: "#FAF8F3", border: "1px solid #EFEAE0", overflow: "hidden" } },
                R.createElement(AuthorPhysicsCanvas, { authors: report.authors, dropKey: dropKey })
              )
            ),
            // Section 3: Top 3 Most Annotated Books
            R.createElement(
              "div",
              { style: cardStyle },
              R.createElement("div", { style: { fontSize: "13.5px", fontWeight: 700, color: "#3A3730", marginBottom: "10px" } }, "批注与高亮最多的前三本"),
              report.topAnnotatedBooks.length === 0
                ? R.createElement("div", { style: { fontSize: "12px", color: "#968E80", textAlign: "center", padding: "14px 0" } }, "本周期暂无高亮或批注，长按阅读页文字即可留下印记")
                : R.createElement(
                  "div",
                  { style: { display: "flex", flexDirection: "column", gap: "10px" } },
                  report.topAnnotatedBooks.map(function (bk, idx) {
                    var pct = Math.max(12, Math.round((bk.totalCount / maxTopCount) * 100));
                    return R.createElement(
                      "div",
                      { key: bk.bookId, style: { display: "flex", flexDirection: "column", gap: "4px" } },
                      R.createElement(
                        "div",
                        { style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px" } },
                        R.createElement(
                          "div",
                          { style: { display: "flex", alignItems: "center", gap: "8px", minWidth: 0, flex: 1 } },
                          R.createElement("span", { style: { fontSize: "12px", fontWeight: 800, color: idx === 0 ? "#B8512A" : "#8C8577", width: "20px" } }, "0" + (idx + 1)),
                          R.createElement("span", { style: { fontSize: "13px", fontWeight: 700, color: "#3A3730", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } }, "《" + bk.title + "》")
                        ),
                        R.createElement("span", { style: { fontSize: "11px", color: "#6F685B", flexShrink: 0, fontVariantNumeric: "tabular-nums" } }, bk.noteCount + " 批注 · " + bk.highlightCount + " 高亮")
                      ),
                      R.createElement(
                        "div",
                        { style: { height: "5px", borderRadius: "999px", backgroundColor: "#F2EEE5", overflow: "hidden", marginLeft: "28px" } },
                        R.createElement("div", { style: { width: pct + "%", height: "100%", borderRadius: "999px", backgroundColor: idx === 0 ? "#D6724B" : (idx === 1 ? "#6E8B74" : "#9BA89E") } })
                      )
                    );
                  })
                )
            ),
            // Section 4: Annotation Highlights & Featured Note
            R.createElement(
              "div",
              { style: cardStyle },
              R.createElement("div", { style: { fontSize: "13.5px", fontWeight: 700, color: "#3A3730", marginBottom: "10px" } }, "批注之最与墨迹统计"),
              R.createElement(
                "div",
                { style: { display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: "8px", marginBottom: report.featuredNote ? "12px" : "0" } },
                R.createElement(
                  "div",
                  { style: { padding: "9px", borderRadius: "12px", backgroundColor: "#FAF8F3", textAlign: "center" } },
                  R.createElement("div", { style: { fontSize: "10.5px", color: "#8C8577" } }, "批注最多"),
                  R.createElement("div", { style: { fontSize: "12.5px", fontWeight: 700, color: "#3A3730", marginTop: "3px", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } }, report.mostAnnotatedBook ? report.mostAnnotatedBook.title : "—")
                ),
                R.createElement(
                  "div",
                  { style: { padding: "9px", borderRadius: "12px", backgroundColor: "#FAF8F3", textAlign: "center" } },
                  R.createElement("div", { style: { fontSize: "10.5px", color: "#8C8577" } }, "个人批注"),
                  R.createElement("div", { style: { fontSize: "15px", fontWeight: 800, color: "#4E6856", marginTop: "2px", fontVariantNumeric: "tabular-nums" } }, report.totalNotes + " 条")
                ),
                R.createElement(
                  "div",
                  { style: { padding: "9px", borderRadius: "12px", backgroundColor: "#FAF8F3", textAlign: "center" } },
                  R.createElement("div", { style: { fontSize: "10.5px", color: "#8C8577" } }, "划词总字数"),
                  R.createElement("div", { style: { fontSize: "15px", fontWeight: 800, color: "#B8512A", marginTop: "2px", fontVariantNumeric: "tabular-nums" } }, report.totalHighlightedChars)
                )
              ),
              report.featuredNote
                ? R.createElement(
                  "div",
                  { style: { padding: "10px 12px", borderRadius: "12px", backgroundColor: "#FAF7F0", borderLeft: "3px solid #D6724B" } },
                  R.createElement("div", { style: { fontSize: "10.5px", color: "#8C8577", marginBottom: "4px" } }, "最走心批注 · 《" + report.featuredNote.bookTitle + "》"),
                  R.createElement("div", { style: { fontSize: "12px", color: "#6E675A", marginBottom: "5px", lineHeight: 1.5 } }, "「" + report.featuredNote.quote.slice(0, 70) + (report.featuredNote.quote.length > 70 ? "…" : "") + "」"),
                  R.createElement("div", { style: { fontSize: "12.5px", fontWeight: 600, color: "#3A3730", lineHeight: 1.55 } }, report.featuredNote.note)
                )
                : null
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

  function ReaderReportEntryButton() {
    var R = global.React;
    if (!R) return null;

    var openState = R.useState(false);
    var open = openState[0];
    var setOpen = openState[1];

    return R.createElement(
      R.Fragment,
      null,
      R.createElement(
        "button",
        {
          type: "button",
          title: "读书总计报告",
          onClick: function (e) {
            e.stopPropagation();
            setOpen(true);
          },
          style: {
            position: "absolute",
            right: "16px",
            top: "50%",
            transform: "translateY(-50%)",
            width: "34px",
            height: "34px",
            borderRadius: "10px",
            border: "none",
            background: "transparent",
            color: "#5A554B",
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            cursor: "pointer",
            padding: 0
          }
        },
        svgReportIcon(R, 21)
      ),
      R.createElement(ReaderReportModal, {
        open: open,
        onClose: function () { setOpen(false); }
      })
    );
  }

  global.ReaderReportEngine = {
    version: VERSION,
    getPeriodRange: getPeriodRange,
    computeLongestStreak: computeLongestStreak,
    formatDurationLabel: formatDurationLabel,
    recordReadingChunk: recordReadingChunk,
    recordShareEvent: recordShareEvent,
    aggregateReportData: aggregateReportData,
    computeReadingReport: computeReadingReport,
    useReadingSessionTracker: useReadingSessionTracker,
    AuthorPhysicsCanvas: AuthorPhysicsCanvas,
    ReaderReportModal: ReaderReportModal,
    ReaderReportEntryButton: ReaderReportEntryButton
  };
})(typeof window !== "undefined" ? window : globalThis);

