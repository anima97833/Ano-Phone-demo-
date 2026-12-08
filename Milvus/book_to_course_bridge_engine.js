(function (global) {
  "use strict";

  var VERSION = "1.0.0";
  var LEARNING_DB_NAME = "learningSystemDB";
  var LEARNING_STORE_NAME = "learningData";
  var MAX_EXCERPT_CHARS = 3000;
  var WINDOW_CHARS = 3000;
  var FALLBACK_DIGEST_CHARS = 1500;
  var SHORT_BOOK_THRESHOLD = 80;

  function safeStr(val) {
    if (val == null) return "";
    return String(val).trim();
  }

  function cleanText(raw) {
    if (raw == null) return "";
    return String(raw)
      .replace(/\r\n/g, "\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
  }

  function isPlaceholderText(text) {
    var t = cleanText(text);
    if (!t || t.length < SHORT_BOOK_THRESHOLD) return true;
    if (t === "预设书籍内容..." || t === "暂无正文") return true;
    return false;
  }

  function truncateWithHeadMidTail(text, maxChars) {
    var limit = typeof maxChars === "number" && maxChars > 200 ? maxChars : MAX_EXCERPT_CHARS;
    var clean = cleanText(text);
    if (clean.length <= limit) return clean;

    var sep = "\n……（中略）……\n";
    var usable = Math.max(120, limit - sep.length * 2);
    var headLen = Math.floor(usable * 0.55);
    var midLen = Math.floor(usable * 0.25);
    var tailLen = Math.max(40, usable - headLen - midLen);

    var head = clean.slice(0, headLen).trim();
    var midStart = Math.max(headLen, Math.floor((clean.length - midLen) / 2));
    var mid = clean.slice(midStart, midStart + midLen).trim();
    var tail = clean.slice(clean.length - tailLen).trim();

    var combined = head + sep + mid + sep + tail;
    return combined.length <= limit ? combined : combined.slice(0, limit);
  }

  function buildFallbackDigest(fullText, summary) {
    var clean = cleanText(fullText);
    if (!clean || clean === "预设书籍内容..." || clean === "暂无正文") {
      return safeStr(summary).slice(0, FALLBACK_DIGEST_CHARS);
    }
    return truncateWithHeadMidTail(clean, FALLBACK_DIGEST_CHARS);
  }

  function normalizeChapters(chapters) {
    if (!Array.isArray(chapters)) return [];
    var out = [];
    for (var i = 0; i < chapters.length && out.length < 120; i++) {
      var ch = chapters[i];
      if (!ch || typeof ch !== "object") continue;
      var offset = typeof ch.charOffset === "number"
        ? ch.charOffset
        : (typeof ch.offset === "number"
          ? ch.offset
          : (typeof ch.startIndex === "number" ? ch.startIndex : -1));
      if (offset < 0) continue;
      out.push({
        title: safeStr(ch.title) || ("第 " + (out.length + 1) + " 节"),
        charOffset: offset
      });
    }
    out.sort(function (a, b) { return a.charOffset - b.charOffset; });
    return out;
  }

  function readCustomCommissionBooks() {
    try {
      if (typeof localStorage === "undefined") return [];
      var raw = localStorage.getItem("custom_commission_books");
      if (!raw) return [];
      var parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch (e) {
      return [];
    }
  }

  function listAvailableBooks() {
    var shelfPromise;
    try {
      if (global.bookStore && typeof global.bookStore.getAll === "function") {
        shelfPromise = Promise.resolve(global.bookStore.getAll()).catch(function () { return []; });
      } else if (typeof localStorage !== "undefined") {
        var metaRaw = localStorage.getItem("morandi_books_meta");
        var metaList = metaRaw ? JSON.parse(metaRaw) : [];
        shelfPromise = Promise.resolve(Array.isArray(metaList) ? metaList : []);
      } else {
        shelfPromise = Promise.resolve([]);
      }
    } catch (e) {
      shelfPromise = Promise.resolve([]);
    }

    return shelfPromise.then(function (shelfBooks) {
      var list = [];
      var seen = {};
      var arr = Array.isArray(shelfBooks) ? shelfBooks : [];
      for (var i = 0; i < arr.length; i++) {
        var b = arr[i];
        if (!b || b.id == null) continue;
        var key = String(b.id);
        if (seen[key]) continue;
        seen[key] = true;
        list.push({
          id: b.id,
          title: safeStr(b.title) || "未命名书籍",
          author: safeStr(b.author) || "佚名",
          summary: safeStr(b.summary),
          color: safeStr(b.color) || "#A8C8BA",
          cover: safeStr(b.cover),
          chapters: normalizeChapters(b.chapters),
          fullText: typeof b.fullText === "string" ? b.fullText : "",
          sourceType: "bookshelf"
        });
      }

      var customBooks = readCustomCommissionBooks();
      for (var j = 0; j < customBooks.length; j++) {
        var cb = customBooks[j];
        if (!cb || cb.id == null) continue;
        var cKey = String(cb.id);
        if (seen[cKey]) continue;
        seen[cKey] = true;
        list.push({
          id: cb.id,
          title: safeStr(cb.title) || "藏书阁定制卷",
          author: safeStr(cb.author || cb.artistName) || "名士",
          summary: safeStr(cb.summary || cb.synopsis),
          color: safeStr(cb.color) || "#D4AB90",
          cover: safeStr(cb.cover),
          chapters: normalizeChapters(cb.chapters),
          fullText: typeof cb.fullText === "string" ? cb.fullText : "",
          sourceType: "custom_library"
        });
      }
      return list;
    });
  }

  function tryGetBookStoreContent(bookId) {
    if (!global.bookStore || typeof global.bookStore.getContent !== "function") {
      return Promise.resolve("");
    }
    var candidates = [bookId];
    var asNum = Number(bookId);
    var asStr = String(bookId);
    if (!isNaN(asNum) && asNum !== bookId) candidates.push(asNum);
    if (asStr !== bookId) candidates.push(asStr);

    var idx = 0;
    function next() {
      if (idx >= candidates.length) return Promise.resolve("");
      var key = candidates[idx++];
      return Promise.resolve()
        .then(function () { return global.bookStore.getContent(key); })
        .then(function (res) {
          var txt = cleanText(res);
          if (txt) return txt;
          return next();
        })
        .catch(function () {
          return next();
        });
    }
    return next();
  }

  function loadBookFullText(book) {
    if (!book || book.id == null) {
      return Promise.resolve({ text: "", charCount: 0, isShort: true });
    }
    return tryGetBookStoreContent(book.id).then(function (content) {
      var text = cleanText(content);
      if (!text && typeof localStorage !== "undefined") {
        try {
          text = cleanText(localStorage.getItem("book_content_" + book.id) || "");
        } catch (e) {}
      }
      if (!text && typeof book.fullText === "string") {
        text = cleanText(book.fullText);
      }
      if (!text) {
        var customBooks = readCustomCommissionBooks();
        for (var i = 0; i < customBooks.length; i++) {
          if (customBooks[i] && String(customBooks[i].id) === String(book.id)) {
            text = cleanText(customBooks[i].fullText || "");
            break;
          }
        }
      }
      return {
        text: text,
        charCount: text.length,
        isShort: isPlaceholderText(text)
      };
    });
  }

  function isMarkdownTocLine(line) {
    return /^\s*[-*+]\s*\[[^\]]+\]\(#[^)]+\)\s*$/.test(line);
  }

  function isTocTitle(title) {
    var t = safeStr(title).replace(/^#+\s*/, "").replace(/\s+/g, "").toLowerCase();
    return t === "目录" || t === "目次" || t === "toc" || t === "tableofcontents" || t === "contents";
  }

  function findLeadingTocEndOffset(clean) {
    if (!clean) return 0;
    var lines = clean.split("\n");
    var tocCount = 0;
    var lastTocEndOffset = 0;
    var offset = 0;
    var scanLimit = Math.min(lines.length, 260);
    for (var i = 0; i < scanLimit; i++) {
      var raw = lines[i];
      var ln = raw.trim();
      var nextOffset = offset + raw.length + 1;
      if (ln) {
        if (isMarkdownTocLine(ln)) {
          tocCount += 1;
          lastTocEndOffset = nextOffset;
        } else if (tocCount >= 3) {
          break;
        }
      }
      offset = nextOffset;
    }
    return tocCount >= 3 ? lastTocEndOffset : 0;
  }

  function stripLeadingMarkdownToc(text) {
    var clean = cleanText(text);
    if (!clean) return "";
    var cut = findLeadingTocEndOffset(clean);
    return cut > 0 ? clean.slice(cut).trim() : clean;
  }

  function detectChaptersFromText(fullText) {
    var clean = cleanText(fullText);
    if (!clean) return [];
    var tocEndOffset = findLeadingTocEndOffset(clean);
    var lines = clean.split("\n");
    var candidates = [];
    var offset = 0;
    var mdHeadingRe = /^#{1,4}\s+(.+)$/;
    var cnHeadingRe = /^(?:第\s*[0-9零一二三四五六七八九十百千万两]+\s*[章节回卷集篇部节幕]|(?:Chapter|CHAPTER|Part|PART|Section)\s+\d+|卷[一二三四五六七八九十百0-9]+|【第.{1,10}[章节回节]】)/;

    for (var i = 0; i < lines.length; i++) {
      var rawLine = lines[i];
      var trimmed = rawLine.trim();
      if (offset >= tocEndOffset && trimmed && !isMarkdownTocLine(trimmed) && trimmed.length <= 48) {
        var title = "";
        var mdMatch = trimmed.match(mdHeadingRe);
        if (mdMatch) {
          title = safeStr(mdMatch[1]).replace(/\s*#+\s*$/, "");
        } else if (cnHeadingRe.test(trimmed)) {
          title = trimmed;
        }
        if (title && !isTocTitle(title)) {
          candidates.push({ title: title, charOffset: offset });
        }
      }
      offset += rawLine.length + 1;
    }

    if (candidates.length < 2) return [];

    // Filter out consecutive TOC-like lines that have tiny gaps (< 30 chars)
    var valid = [];
    for (var j = 0; j < candidates.length; j++) {
      var cur = candidates[j];
      var nextOffset = j + 1 < candidates.length ? candidates[j + 1].charOffset : clean.length;
      if (nextOffset - cur.charOffset >= 40) {
        valid.push(cur);
      }
    }
    return valid.length >= 2 ? valid.slice(0, 120) : [];
  }

  function resolveEffectiveChapters(fullText, chapters) {
    var norm = normalizeChapters(chapters);
    if (norm.length >= 2) return norm;
    var detected = detectChaptersFromText(fullText);
    return detected.length >= 2 ? detected : norm;
  }

  function buildChapterGroups(clean, normChapters, startChapter) {
    var groups = [];
    var total = normChapters.length;
    if (!total) return groups;
    var baseIdx = Math.max(0, Math.min(total - 1, Number(startChapter) || 0));
    var cursor = baseIdx;
    var guard = 0;

    while (cursor < total && guard < total + 2) {
      guard += 1;
      var startIdx = cursor;
      var segStart = Math.min(normChapters[startIdx].charOffset, clean.length);
      var endIdx = startIdx;
      var segEnd = endIdx + 1 < total
        ? Math.min(normChapters[endIdx + 1].charOffset, clean.length)
        : clean.length;

      // Pack consecutive short chapters into one group without overlapping the next group
      while (segEnd - segStart < 600 && endIdx + 1 < total) {
        var candidateEnd = endIdx + 2 < total
          ? Math.min(normChapters[endIdx + 2].charOffset, clean.length)
          : clean.length;
        if (candidateEnd - segStart > MAX_EXCERPT_CHARS) break;
        endIdx += 1;
        segEnd = candidateEnd;
      }

      groups.push({
        startIdx: startIdx,
        endIdx: endIdx,
        segStart: segStart,
        segEnd: segEnd
      });
      cursor = endIdx + 1;
    }
    return groups;
  }

  function sliceBookForLevel(fullText, chapters, levelNum, startChapter) {
    var rawClean = cleanText(fullText);
    if (!rawClean) {
      return {
        segmentLabel: "全书摘要",
        excerpt: "",
        chapterIndex: 0,
        totalSegments: 0
      };
    }

    var lvlIdx = Math.max(0, (Number(levelNum) || 1) - 1);
    var normChapters = resolveEffectiveChapters(rawClean, chapters);

    if (normChapters.length > 0) {
      var groups = buildChapterGroups(rawClean, normChapters, startChapter);
      if (groups.length > 0) {
        var gIdx = lvlIdx % groups.length;
        var grp = groups[gIdx];
        var rawSeg = rawClean.slice(grp.segStart, grp.segEnd).trim();
        var excerpt = truncateWithHeadMidTail(rawSeg, MAX_EXCERPT_CHARS);
        var label = grp.endIdx > grp.startIdx
          ? normChapters[grp.startIdx].title + " ~ " + normChapters[grp.endIdx].title
          : normChapters[grp.startIdx].title;

        return {
          segmentLabel: label + "（第 " + (gIdx + 1) + "/" + groups.length + " 组 · 共 " + normChapters.length + " 节）",
          excerpt: excerpt,
          chapterIndex: grp.startIdx,
          endChapterIndex: grp.endIdx,
          totalSegments: groups.length
        };
      }
    }

    var bodyOnly = stripLeadingMarkdownToc(rawClean);
    var totalChunks = Math.max(1, Math.ceil(bodyOnly.length / WINDOW_CHARS));
    var baseChunk = Math.max(0, Number(startChapter) || 0);
    var chunkIdx = (baseChunk + lvlIdx) % totalChunks;
    var winStart = chunkIdx * WINDOW_CHARS;
    var winEnd = Math.min(bodyOnly.length, winStart + WINDOW_CHARS);
    var sliceText = truncateWithHeadMidTail(bodyOnly.slice(winStart, winEnd), MAX_EXCERPT_CHARS);

    return {
      segmentLabel: "正文第 " + (chunkIdx + 1) + "/" + totalChunks + " 节选段",
      excerpt: sliceText,
      chapterIndex: chunkIdx,
      totalSegments: totalChunks
    };
  }

  function buildBookMaterialForLevel(course, targetLevel) {
    if (!course || !course.sourceBook) return Promise.resolve("");
    var sb = course.sourceBook;
    return loadBookFullText({ id: sb.bookId, sourceType: sb.sourceType })
      .then(function (loaded) {
        var excerpt = "";
        var segLabel = "";
        var fromFallback = false;

        if (loaded && !loaded.isShort && loaded.text) {
          var sliced = sliceBookForLevel(loaded.text, sb.chaptersMeta, targetLevel, sb.startChapter || 0);
          excerpt = sliced.excerpt;
          segLabel = sliced.segmentLabel;
        } else if (safeStr(sb.fallbackDigest)) {
          excerpt = truncateWithHeadMidTail(sb.fallbackDigest, MAX_EXCERPT_CHARS);
          segLabel = "原书核心摘录（离线兜底）";
          fromFallback = true;
        }

        if (!excerpt) return "";

        var lines = [];
        lines.push("【本课指定原著精读素材（最高优先级 · 严禁脱离原著胡编）】");
        lines.push("书名：《" + (sb.title || "未命名") + "》 · 作者：" + (sb.author || "佚名"));
        lines.push("本关对应进度：" + segLabel + (fromFallback ? "" : "（第 " + (Number(targetLevel) || 1) + " 关）"));
        lines.push("出题铁律：本关所有概念卡、单选题、判断题、填空题与配对题，必须直接取材于下方原著节选中的人物、事件、观点、典故、术语或核心文句；导师讲解也请紧密结合原文剖析。");
        lines.push("--- 原著节选开始 ---");
        lines.push(excerpt);
        lines.push("--- 原著节选结束 ---");
        return lines.join("\n");
      })
      .catch(function () {
        return "";
      });
  }

  function buildBookContextForTeachers(course) {
    if (!course || !course.sourceBook) return "";
    var sb = course.sourceBook;
    var digest = safeStr(sb.fallbackDigest).slice(0, 420);
    var lines = [
      "【本课源自阅读书架原著】",
      "书名：《" + (sb.title || "未命名") + "》 · 作者：" + (sb.author || "佚名")
    ];
    if (digest) {
      lines.push("内容节选概览：" + digest);
    }
    lines.push("请优先挑选或生成与该书题材、文风与时代背景高度契合的授课导师。");
    return lines.join("\n");
  }

  function openLearningDB() {
    return new Promise(function (resolve, reject) {
      if (typeof indexedDB === "undefined") {
        reject(new Error("IndexedDB unavailable"));
        return;
      }
      var req = indexedDB.open(LEARNING_DB_NAME);
      req.onerror = function () { reject(req.error); };
      req.onupgradeneeded = function (ev) {
        var db = ev.target.result;
        if (!db.objectStoreNames.contains(LEARNING_STORE_NAME)) {
          db.createObjectStore(LEARNING_STORE_NAME, { keyPath: "id" });
        }
      };
      req.onsuccess = function () {
        var db = req.result;
        if (db.objectStoreNames.contains(LEARNING_STORE_NAME)) {
          resolve(db);
        } else {
          var nextVer = (db.version || 1) + 1;
          db.close();
          var upReq = indexedDB.open(LEARNING_DB_NAME, nextVer);
          upReq.onerror = function () { reject(upReq.error); };
          upReq.onupgradeneeded = function (ev) {
            var udb = ev.target.result;
            if (!udb.objectStoreNames.contains(LEARNING_STORE_NAME)) {
              udb.createObjectStore(LEARNING_STORE_NAME, { keyPath: "id" });
            }
          };
          upReq.onsuccess = function () { resolve(upReq.result); };
        }
      };
    });
  }

  function readLearningData() {
    return openLearningDB()
      .then(function (db) {
        return new Promise(function (resolve) {
          try {
            var tx = db.transaction([LEARNING_STORE_NAME], "readonly");
            var store = tx.objectStore(LEARNING_STORE_NAME);
            var req = store.get(1);
            req.onsuccess = function () { resolve(req.result || null); };
            req.onerror = function () { resolve(null); };
          } catch (e) {
            resolve(null);
          }
        });
      })
      .catch(function () { return null; });
  }

  function writeLearningData(payload) {
    return openLearningDB().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction([LEARNING_STORE_NAME], "readwrite");
        var store = tx.objectStore(LEARNING_STORE_NAME);
        store.put(Object.assign({ id: 1 }, payload));
        tx.oncomplete = function () { resolve(); };
        tx.onerror = function () { reject(tx.error); };
      });
    });
  }

  function findExistingCourseByBookId(courses, bookId) {
    if (!Array.isArray(courses) || bookId == null) return null;
    var target = String(bookId);
    for (var i = 0; i < courses.length; i++) {
      var c = courses[i];
      if (c && c.sourceBook && String(c.sourceBook.bookId) === target) {
        return c;
      }
    }
    return null;
  }

  function dispatchCourseImported(course, courses, activeCourseId) {
    try {
      if (typeof global.dispatchEvent === "function" && typeof CustomEvent === "function") {
        global.dispatchEvent(new CustomEvent("t13LearningCourseImported", {
          detail: {
            course: course,
            courses: courses,
            activeCourseId: activeCourseId
          }
        }));
      }
    } catch (e) {}
  }

  function createCourseFromBook(book, options) {
    var opts = options || {};
    var level = safeStr(opts.level) || "一般";
    var startChapter = Math.max(0, Number(opts.startChapter) || 0);
    var forceNew = Boolean(opts.forceNew);

    return Promise.all([loadBookFullText(book), readLearningData()]).then(function (pair) {
      var loaded = pair[0];
      var saved = pair[1] || {};
      var courses = Array.isArray(saved.courses) ? saved.courses.slice() : [];

      if (!forceNew) {
        var existing = findExistingCourseByBookId(courses, book.id);
        if (existing) {
          return {
            status: "duplicate",
            existingCourse: existing,
            courses: courses
          };
        }
      }

      var title = safeStr(book.title) || "未命名书籍";
      var author = safeStr(book.author);
      var chaptersMeta = resolveEffectiveChapters(loaded.text, book.chapters);
      var fallbackDigest = buildFallbackDigest(stripLeadingMarkdownToc(loaded.text), book.summary);
      var courseLabel = "《" + title + "》精读课" + (author ? " · " + author : "");

      var newCourse = {
        id: "course_book_" + Date.now(),
        content: courseLabel,
        level: level,
        teachers: [],
        levels: [],
        unlockedLevel: 1,
        learnedConcepts: [],
        sourceBook: {
          bookId: book.id,
          title: title,
          author: author || "佚名",
          sourceType: book.sourceType || "bookshelf",
          totalChars: loaded.charCount || 0,
          chapterCount: chaptersMeta.length,
          chaptersMeta: chaptersMeta,
          startChapter: startChapter,
          fallbackDigest: fallbackDigest
        }
      };

      var nextCourses = courses.concat([newCourse]);
      var nextPayload = {
        courses: nextCourses,
        activeCourseId: newCourse.id,
        leaderboardData: Array.isArray(saved.leaderboardData) ? saved.leaderboardData : [],
        teachers: Array.isArray(saved.teachers) ? saved.teachers : []
      };

      return writeLearningData(nextPayload).then(function () {
        dispatchCourseImported(newCourse, nextCourses, newCourse.id);
        return {
          status: "created",
          course: newCourse,
          courses: nextCourses
        };
      });
    });
  }

  function activateExistingCourse(courseId) {
    return readLearningData().then(function (saved) {
      var data = saved || {};
      var courses = Array.isArray(data.courses) ? data.courses : [];
      var target = null;
      for (var i = 0; i < courses.length; i++) {
        if (courses[i] && courses[i].id === courseId) {
          target = courses[i];
          break;
        }
      }
      if (!target) return null;
      var nextPayload = {
        courses: courses,
        activeCourseId: target.id,
        leaderboardData: Array.isArray(data.leaderboardData) ? data.leaderboardData : [],
        teachers: Array.isArray(data.teachers) ? data.teachers : []
      };
      return writeLearningData(nextPayload).then(function () {
        dispatchCourseImported(target, courses, target.id);
        return target;
      });
    });
  }

  function renderScrollCapSvg(R, size) {
    var s = size || 16;
    return R.createElement(
      "svg",
      {
        width: s,
        height: s,
        viewBox: "0 0 24 24",
        fill: "none",
        stroke: "currentColor",
        strokeWidth: 1.75,
        strokeLinecap: "round",
        strokeLinejoin: "round",
        style: { flexShrink: 0 }
      },
      R.createElement("path", { d: "M4 6.5C4 5.4 4.9 4.5 6 4.5H18C19.1 4.5 20 5.4 20 6.5V18.5C20 19.6 19.1 20.5 18 20.5H6C4.9 20.5 4 19.6 4 18.5V6.5Z" }),
      R.createElement("path", { d: "M8 4.5V20.5" }),
      R.createElement("path", { d: "M11.5 9.5H16.5" }),
      R.createElement("path", { d: "M11.5 13H15.5" })
    );
  }

  function renderCloseSvg(R) {
    return R.createElement(
      "svg",
      {
        width: 15,
        height: 15,
        viewBox: "0 0 24 24",
        fill: "none",
        stroke: "currentColor",
        strokeWidth: 2,
        strokeLinecap: "round"
      },
      R.createElement("line", { x1: 6, y1: 6, x2: 18, y2: 18 }),
      R.createElement("line", { x1: 18, y1: 6, x2: 6, y2: 18 })
    );
  }

  function BookToCourseModal(props) {
    var R = global.React;
    if (!R || !props || !props.open || !props.book) return null;

    var book = props.book;
    var onClose = typeof props.onClose === "function" ? props.onClose : function () {};
    var onCreated = typeof props.onCreated === "function" ? props.onCreated : function () {};

    var levelState = R.useState("一般");
    var level = levelState[0];
    var setLevel = levelState[1];

    var startChapState = R.useState(0);
    var startChapter = startChapState[0];
    var setStartChapter = startChapState[1];

    var inspectState = R.useState({ loading: true, charCount: 0, isShort: false, detectedChapters: [], chunkCount: 0 });
    var inspect = inspectState[0];
    var setInspect = inspectState[1];

    var statusState = R.useState({ busy: false, duplicate: null, doneMsg: "", errorMsg: "" });
    var status = statusState[0];
    var setStatus = statusState[1];

    var chapters = inspect.detectedChapters.length > 0 ? inspect.detectedChapters : normalizeChapters(book.chapters);

    R.useEffect(function () {
      var alive = true;
      setInspect({ loading: true, charCount: 0, isShort: false, detectedChapters: [], chunkCount: 0 });
      setStatus({ busy: false, duplicate: null, doneMsg: "", errorMsg: "" });
      setStartChapter(0);
      loadBookFullText(book).then(function (res) {
        if (!alive) return;
        var effChapters = resolveEffectiveChapters(res.text || "", book.chapters);
        var bodyLen = stripLeadingMarkdownToc(res.text || "").length;
        setInspect({
          loading: false,
          charCount: res.charCount || 0,
          isShort: Boolean(res.isShort),
          detectedChapters: effChapters,
          chunkCount: bodyLen > 0 ? Math.max(1, Math.ceil(bodyLen / WINDOW_CHARS)) : 0
        });
      });
      return function () { alive = false; };
    }, [book && book.id]);

    function handleSubmit(forceNew) {
      if (status.busy) return;
      setStatus({ busy: true, duplicate: null, doneMsg: "", errorMsg: "" });
      createCourseFromBook(book, {
        level: level,
        startChapter: startChapter,
        forceNew: Boolean(forceNew)
      }).then(function (res) {
        if (res.status === "duplicate") {
          setStatus({
            busy: false,
            duplicate: res.existingCourse,
            doneMsg: "",
            errorMsg: ""
          });
          return;
        }
        setStatus({
          busy: false,
          duplicate: null,
          doneMsg: "已生成书籍课程并设为当前学习档案，可前往「游戏 → 学习档案」点拔恩师并生成第 1 关。",
          errorMsg: ""
        });
        onCreated(res.course, res.courses);
      }).catch(function (err) {
        setStatus({
          busy: false,
          duplicate: null,
          doneMsg: "",
          errorMsg: "写入学习档案失败：" + (err && err.message ? err.message : "请重试")
        });
      });
    }

    function handleActivateExisting() {
      if (!status.duplicate) return;
      activateExistingCourse(status.duplicate.id).then(function (course) {
        setStatus({
          busy: false,
          duplicate: null,
          doneMsg: "已为您切换至已有课程「" + (course ? course.content : "") + "」。",
          errorMsg: ""
        });
        if (course) onCreated(course);
      });
    }

    var levelsList = ["简单", "一般", "困难"];

    return R.createElement(
      "div",
      {
        onClick: onClose,
        style: {
          position: "fixed",
          inset: 0,
          backgroundColor: "rgba(32, 29, 24, 0.48)",
          zIndex: 100320,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: "16px"
        }
      },
      R.createElement(
        "div",
        {
          onClick: function (e) { e.stopPropagation(); },
          style: {
            width: "100%",
            maxWidth: "360px",
            backgroundColor: "#FDFCF8",
            borderRadius: "22px",
            border: "1.5px solid #C8D6C5",
            boxShadow: "0 18px 40px rgba(36, 33, 27, 0.22)",
            padding: "18px",
            color: "#4A4F41",
            maxHeight: "82vh",
            overflowY: "auto"
          }
        },
        R.createElement(
          "div",
          { style: { display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "12px" } },
          R.createElement(
            "div",
            { style: { display: "flex", alignItems: "center", gap: "7px", fontSize: "16px", fontWeight: 700, color: "#4A5243" } },
            renderScrollCapSvg(R, 18),
            R.createElement("span", null, "书籍转学习档案课程")
          ),
          R.createElement(
            "button",
            {
              type: "button",
              onClick: onClose,
              style: {
                border: "none",
                background: "#F0ECE2",
                color: "#6B6659",
                width: "26px",
                height: "26px",
                borderRadius: "50%",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                cursor: "pointer"
              }
            },
            renderCloseSvg(R)
          )
        ),
        R.createElement(
          "div",
          {
            style: {
              padding: "10px 12px",
              borderRadius: "12px",
              backgroundColor: "#F6F3EB",
              border: "1px solid #E5DFD2",
              marginBottom: "12px"
            }
          },
          R.createElement("div", { style: { fontSize: "14px", fontWeight: 700, color: "#3E4337" } }, "《" + (book.title || "未命名书籍") + "》"),
          R.createElement(
            "div",
            { style: { fontSize: "11px", color: "#767164", marginTop: "4px" } },
            "作者：" + (book.author || "佚名") + " · " + (inspect.loading ? "正在读取正文..." : "约 " + inspect.charCount + " 字" + (chapters.length > 0 ? " · 已识别 " + chapters.length + " 章" : " · 自动分段精读"))
          )
        ),
        inspect.isShort && !inspect.loading
          ? R.createElement(
              "div",
              {
                style: {
                  fontSize: "11px",
                  lineHeight: 1.5,
                  color: "#8A5A2B",
                  backgroundColor: "#FBF4E6",
                  border: "1px solid #EBD7B3",
                  borderRadius: "10px",
                  padding: "8px 10px",
                  marginBottom: "12px"
                }
              },
              "提示：该书正文过短或尚未导入全文，建议先上传 TXT/EPUB/DOCX 完整文本，或仍可基于当前简介创建课程。"
            )
          : null,
        R.createElement("div", { style: { fontSize: "12px", fontWeight: 700, color: "#6E7363", marginBottom: "6px" } }, "选择学习难度"),
        R.createElement(
          "div",
          { style: { display: "flex", gap: "8px", marginBottom: "12px" } },
          levelsList.map(function (lv) {
            var active = level === lv;
            return R.createElement(
              "button",
              {
                key: lv,
                type: "button",
                onClick: function () { setLevel(lv); },
                style: {
                  flex: 1,
                  padding: "8px 0",
                  borderRadius: "10px",
                  fontSize: "12px",
                  fontWeight: 700,
                  cursor: "pointer",
                  border: active ? "1.5px solid #5E6756" : "1.5px solid #E2DCCE",
                  backgroundColor: active ? "#5E6756" : "#FFFFFF",
                  color: active ? "#FFFCF7" : "#5A5F4D"
                }
              },
              lv
            );
          })
        ),
        chapters.length > 1
          ? R.createElement(
              "div",
              { style: { marginBottom: "12px" } },
              R.createElement("div", { style: { fontSize: "12px", fontWeight: 700, color: "#6E7363", marginBottom: "6px" } }, "起始章节（后续关卡自动按章顺序推进）"),
              R.createElement(
                "select",
                {
                  value: startChapter,
                  onChange: function (e) { setStartChapter(Number(e.target.value) || 0); },
                  style: {
                    width: "100%",
                    padding: "8px 10px",
                    borderRadius: "10px",
                    border: "1.5px solid #E2DCCE",
                    backgroundColor: "#FFFFFF",
                    color: "#4A4F41",
                    fontSize: "12px",
                    outline: "none"
                  }
                },
                chapters.map(function (ch, idx) {
                  return R.createElement("option", { key: idx, value: idx }, "第 " + (idx + 1) + " 节 · " + ch.title);
                })
              )
            )
          : inspect.chunkCount > 1
            ? R.createElement(
                "div",
                { style: { marginBottom: "12px" } },
                R.createElement("div", { style: { fontSize: "12px", fontWeight: 700, color: "#6E7363", marginBottom: "6px" } }, "未检测到显式目录 · 已自动按字数切分为 " + inspect.chunkCount + " 段"),
                R.createElement(
                  "select",
                  {
                    value: startChapter,
                    onChange: function (e) { setStartChapter(Number(e.target.value) || 0); },
                    style: {
                      width: "100%",
                      padding: "8px 10px",
                      borderRadius: "10px",
                      border: "1.5px solid #E2DCCE",
                      backgroundColor: "#FFFFFF",
                      color: "#4A4F41",
                      fontSize: "12px",
                      outline: "none"
                    }
                  },
                  Array.from({ length: inspect.chunkCount }, function (_, idx) {
                    var sPos = idx * WINDOW_CHARS + 1;
                    var ePos = Math.min(inspect.charCount, (idx + 1) * WINDOW_CHARS);
                    return R.createElement("option", { key: idx, value: idx }, "从第 " + (idx + 1) + " 段开始（约 " + sPos + " ~ " + ePos + " 字）");
                  })
                )
              )
            : null,
        status.duplicate
          ? R.createElement(
              "div",
              {
                style: {
                  padding: "10px",
                  borderRadius: "10px",
                  backgroundColor: "#F5F7F2",
                  border: "1px solid #C8D6C5",
                  marginBottom: "10px",
                  fontSize: "12px"
                }
              },
              R.createElement("div", { style: { marginBottom: "8px", color: "#4A5243" } }, "学习档案中已存在该书课程「" + status.duplicate.content + "」（难度：" + status.duplicate.level + "）。"),
              R.createElement(
                "div",
                { style: { display: "flex", gap: "8px" } },
                R.createElement(
                  "button",
                  {
                    type: "button",
                    onClick: handleActivateExisting,
                    style: {
                      flex: 1,
                      padding: "7px 8px",
                      borderRadius: "8px",
                      border: "1px solid #5E6756",
                      backgroundColor: "#5E6756",
                      color: "#FFFFFF",
                      fontSize: "12px",
                      fontWeight: 600,
                      cursor: "pointer"
                    }
                  },
                  "切换至已有课程"
                ),
                R.createElement(
                  "button",
                  {
                    type: "button",
                    onClick: function () { handleSubmit(true); },
                    style: {
                      flex: 1,
                      padding: "7px 8px",
                      borderRadius: "8px",
                      border: "1px solid #C8B8A2",
                      backgroundColor: "#FFFFFF",
                      color: "#6B5E4E",
                      fontSize: "12px",
                      fontWeight: 600,
                      cursor: "pointer"
                    }
                  },
                  "另建新课程"
                )
              )
            )
          : null,
        status.doneMsg
          ? R.createElement(
              "div",
              {
                style: {
                  padding: "10px",
                  borderRadius: "10px",
                  backgroundColor: "#EEF5EF",
                  border: "1px solid #B7D2BC",
                  color: "#3F6A4A",
                  fontSize: "12px",
                  lineHeight: 1.5,
                  marginBottom: "10px"
                }
              },
              status.doneMsg
            )
          : null,
        status.errorMsg
          ? R.createElement(
              "div",
              {
                style: {
                  padding: "8px 10px",
                  borderRadius: "10px",
                  backgroundColor: "#FDEEEE",
                  border: "1px solid #EBC0C0",
                  color: "#A33B3B",
                  fontSize: "12px",
                  marginBottom: "10px"
                }
              },
              status.errorMsg
            )
          : null,
        R.createElement(
          "div",
          { style: { display: "flex", gap: "8px", marginTop: "4px" } },
          R.createElement(
            "button",
            {
              type: "button",
              onClick: onClose,
              style: {
                flex: 1,
                padding: "10px 0",
                borderRadius: "12px",
                border: "1.5px solid #D8CFC0",
                backgroundColor: "#FFFFFF",
                color: "#767164",
                fontSize: "13px",
                fontWeight: 700,
                cursor: "pointer"
              }
            },
            status.doneMsg ? "完成" : "取消"
          ),
          !status.doneMsg
            ? R.createElement(
                "button",
                {
                  type: "button",
                  disabled: status.busy,
                  onClick: function () { handleSubmit(false); },
                  style: {
                    flex: 1.4,
                    padding: "10px 0",
                    borderRadius: "12px",
                    border: "1.5px solid #5E6756",
                    backgroundColor: "#5E6756",
                    color: "#FFFCF7",
                    fontSize: "13px",
                    fontWeight: 700,
                    cursor: status.busy ? "default" : "pointer",
                    opacity: status.busy ? 0.7 : 1
                  }
                },
                status.busy ? "正在建课..." : "创建书籍课程"
              )
            : null
        )
      )
    );
  }

  function ReaderToCourseButton(props) {
    var R = global.React;
    if (!R || !props || !props.book) return null;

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
          onClick: function (e) {
            e.stopPropagation();
            setOpen(true);
          },
          style: {
            width: "100%",
            marginTop: "10px",
            padding: "10px 14px",
            borderRadius: "999px",
            border: "1.5px solid rgba(94, 103, 86, 0.32)",
            backgroundColor: "rgba(255, 252, 247, 0.92)",
            color: "#4A5243",
            fontSize: "13px",
            fontWeight: 600,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: "6px",
            cursor: "pointer",
            boxShadow: "0 4px 12px rgba(74, 82, 67, 0.08)"
          }
        },
        renderScrollCapSvg(R, 15),
        R.createElement("span", null, "转入学习档案 · AI 生成精读课程")
      ),
      R.createElement(BookToCourseModal, {
        open: open,
        book: props.book,
        onClose: function () { setOpen(false); }
      })
    );
  }

  function LearningBookImportBar(props) {
    var R = global.React;
    if (!R) return null;

    var onImported = props && typeof props.onImported === "function" ? props.onImported : function () {};
    var expandedState = R.useState(false);
    var expanded = expandedState[0];
    var setExpanded = expandedState[1];

    var booksState = R.useState([]);
    var books = booksState[0];
    var setBooks = booksState[1];

    var loadingState = R.useState(false);
    var loading = loadingState[0];
    var setLoading = loadingState[1];

    var pickedState = R.useState(null);
    var pickedBook = pickedState[0];
    var setPickedBook = pickedState[1];

    function toggleList() {
      var next = !expanded;
      setExpanded(next);
      if (next) {
        setLoading(true);
        listAvailableBooks().then(function (list) {
          setBooks(list);
          setLoading(false);
        }).catch(function () {
          setBooks([]);
          setLoading(false);
        });
      }
    }

    return R.createElement(
      "div",
      { style: { marginBottom: "14px" } },
      R.createElement(
        "button",
        {
          type: "button",
          onClick: toggleList,
          style: {
            width: "100%",
            padding: "10px 12px",
            borderRadius: "14px",
            border: "1.5px dashed #A8C8BA",
            backgroundColor: "#F3F8F5",
            color: "#4A6655",
            fontSize: "13px",
            fontWeight: 700,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: "6px",
            cursor: "pointer"
          }
        },
        renderScrollCapSvg(R, 15),
        R.createElement("span", null, expanded ? "收起阅读书架选书" : "从阅读书架导入书籍建课")
      ),
      expanded
        ? R.createElement(
            "div",
            {
              style: {
                marginTop: "8px",
                padding: "8px",
                borderRadius: "12px",
                backgroundColor: "#FAF8F3",
                border: "1px solid #E5DFD2",
                maxHeight: "170px",
                overflowY: "auto",
                display: "flex",
                flexDirection: "column",
                gap: "6px"
              }
            },
            loading
              ? R.createElement("div", { style: { fontSize: "12px", color: "#8C877A", textAlign: "center", padding: "10px 0" } }, "正在读取阅读书架...")
              : books.length === 0
                ? R.createElement("div", { style: { fontSize: "12px", color: "#8C877A", textAlign: "center", padding: "10px 6px" } }, "阅读书架暂无书籍，可先在阅读 APP 上传 TXT/EPUB/DOCX 或收藏藏书阁卷宗。")
                : books.map(function (b) {
                    return R.createElement(
                      "button",
                      {
                        key: String(b.id),
                        type: "button",
                        onClick: function () { setPickedBook(b); },
                        style: {
                          width: "100%",
                          textAlign: "left",
                          padding: "8px 10px",
                          borderRadius: "10px",
                          border: "1px solid #E6E0D3",
                          backgroundColor: "#FFFFFF",
                          cursor: "pointer",
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          gap: "8px"
                        }
                      },
                      R.createElement(
                        "div",
                        { style: { minWidth: 0, flex: 1 } },
                        R.createElement("div", { style: { fontSize: "12px", fontWeight: 700, color: "#4A4F41", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } }, "《" + b.title + "》"),
                        R.createElement("div", { style: { fontSize: "10px", color: "#8B8679", marginTop: "2px" } }, (b.author || "佚名") + (b.sourceType === "custom_library" ? " · 藏书阁" : " · 今日阅读"))
                      ),
                      R.createElement(
                        "span",
                        {
                          style: {
                            fontSize: "11px",
                            fontWeight: 600,
                            color: "#5E6756",
                            backgroundColor: "#EEF3EC",
                            padding: "3px 8px",
                            borderRadius: "999px",
                            flexShrink: 0
                          }
                        },
                        "选定"
                      )
                    );
                  })
          )
        : null,
      R.createElement(BookToCourseModal, {
        open: Boolean(pickedBook),
        book: pickedBook,
        onClose: function () { setPickedBook(null); },
        onCreated: function (course, allCourses) {
          setPickedBook(null);
          setExpanded(false);
          onImported(course, allCourses);
        }
      })
    );
  }

  global.BookToCourseBridgeEngine = {
    version: VERSION,
    listAvailableBooks: listAvailableBooks,
    loadBookFullText: loadBookFullText,
    truncateWithHeadMidTail: truncateWithHeadMidTail,
    stripLeadingMarkdownToc: stripLeadingMarkdownToc,
    detectChaptersFromText: detectChaptersFromText,
    buildFallbackDigest: buildFallbackDigest,
    sliceBookForLevel: sliceBookForLevel,
    buildBookMaterialForLevel: buildBookMaterialForLevel,
    buildBookContextForTeachers: buildBookContextForTeachers,
    createCourseFromBook: createCourseFromBook,
    activateExistingCourse: activateExistingCourse,
    BookToCourseModal: BookToCourseModal,
    ReaderToCourseButton: ReaderToCourseButton,
    LearningBookImportBar: LearningBookImportBar
  };
})(typeof window !== "undefined" ? window : globalThis);

