(function (global) {
  "use strict";

  var VERSION = "1.0.0";
  var DB_NAME = "readerBookmarksWallpaperDB";
  var STORE_BOOKMARKS = "bookmarks";
  var STORE_WALLPAPERS = "wallpapers";
  var WALLPAPER_KEY = "reader_bg_main";
  var WALLPAPER_CFG_KEY = "reader_wallpaper_cfg_v1";
  var QUICKJUMP_PREF_KEY = "reader_quickjump_enabled_v1";
  var PULL_THRESHOLD = 68;

  var bookmarksByBook = new Map();
  var wallpaperDataUrl = "";
  var wallpaperLoaded = false;

  function safeStr(val) {
    if (val == null) return "";
    return String(val).trim();
  }

  function stripMd(str) {
    return String(str || "")
      .replace(/^#{1,6}\s+/gm, "")
      .replace(/^>\s?/gm, "")
      .replace(/\*\*([^*]+)\*\*/g, "$1")
      .replace(/__([^_]+)__/g, "$1")
      .replace(/\*([^*]+)\*/g, "$1")
      .replace(/_([^_]+)_/g, "$1")
      .replace(/`([^`]+)`/g, "$1")
      .replace(/\s+/g, " ")
      .trim();
  }

  function extractPageSnippet(pageText) {
    var lines = String(pageText || "").replace(/\r\n/g, "\n").split("\n");
    for (var i = 0; i < lines.length; i++) {
      var ln = safeStr(lines[i]);
      if (!ln) continue;
      if (/^(?:---+|\*\*\*+|___+)$/.test(ln)) continue;
      if (/^[-*+]\s*\[[^\]]+\]\(#[^)]+\)$/.test(ln)) continue;
      var cleaned = stripMd(ln);
      if (cleaned.length >= 2) {
        return cleaned.slice(0, 38);
      }
    }
    return "本页书签";
  }

  function findTextPageIndex(pages, text, fallbackPage) {
    var arr = Array.isArray(pages) ? pages : [];
    var total = arr.length;
    if (!total) return 0;
    var fb = Math.max(0, Math.min(total - 1, Number(fallbackPage) || 0));
    var rawTarget = safeStr(text);
    if (!rawTarget || rawTarget.length < 2) return fb;

    var cleanTarget = stripMd(rawTarget);
    var shortPrefix = cleanTarget.slice(0, Math.min(18, cleanTarget.length));

    for (var i = 0; i < total; i++) {
      var p = String(arr[i] || "");
      if (p.indexOf(rawTarget) !== -1) return i;
    }
    if (cleanTarget.length >= 2) {
      for (var j = 0; j < total; j++) {
        if (stripMd(arr[j]).indexOf(cleanTarget) !== -1) return j;
      }
    }
    if (shortPrefix.length >= 6) {
      for (var k = 0; k < total; k++) {
        if (stripMd(arr[k]).indexOf(shortPrefix) !== -1) return k;
      }
    }
    return fb;
  }

  function emit(name, detail) {
    try {
      if (typeof global.dispatchEvent === "function" && typeof CustomEvent === "function") {
        global.dispatchEvent(new CustomEvent(name, { detail: detail || {} }));
      }
    } catch (e) { }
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
        if (!db.objectStoreNames.contains(STORE_BOOKMARKS)) {
          var bs = db.createObjectStore(STORE_BOOKMARKS, { keyPath: "id" });
          bs.createIndex("bookId", "bookId", { unique: false });
        }
        if (!db.objectStoreNames.contains(STORE_WALLPAPERS)) {
          db.createObjectStore(STORE_WALLPAPERS, { keyPath: "key" });
        }
      };
      req.onsuccess = function () { resolve(req.result); };
    });
  }

  // ---------------------------------------------------------------------------
  // 1. Bookmarks Persistence
  // ---------------------------------------------------------------------------
  function preloadBookmarks(bookId) {
    if (bookId == null) return Promise.resolve([]);
    var key = String(bookId);
    return openDB()
      .then(function (db) {
        return new Promise(function (resolve) {
          try {
            var tx = db.transaction([STORE_BOOKMARKS], "readonly");
            var idx = tx.objectStore(STORE_BOOKMARKS).index("bookId");
            var req = idx.getAll(key);
            req.onsuccess = function () {
              var rows = Array.isArray(req.result) ? req.result : [];
              rows.sort(function (a, b) { return (a.pageIndex || 0) - (b.pageIndex || 0); });
              bookmarksByBook.set(key, rows);
              emit("readerBookmarksUpdated", { bookId: key });
              resolve(rows);
            };
            req.onerror = function () { resolve([]); };
          } catch (e) { resolve([]); }
        });
      })
      .catch(function () { return bookmarksByBook.get(key) || []; });
  }

  function getBookBookmarks(bookId) {
    if (bookId == null) return [];
    return bookmarksByBook.get(String(bookId)) || [];
  }

  function findBookmarkForPage(bookId, pages, pageIndex) {
    var list = getBookBookmarks(bookId);
    for (var i = 0; i < list.length; i++) {
      var bm = list[i];
      var resolved = findTextPageIndex(pages, bm.snippet, bm.pageIndex);
      if (resolved === pageIndex) return bm;
    }
    return null;
  }

  function deleteBookmark(bookId, bookmarkId) {
    var key = String(bookId != null ? bookId : "default");
    var next = (bookmarksByBook.get(key) || []).filter(function (b) { return b.id !== bookmarkId; });
    bookmarksByBook.set(key, next);
    emit("readerBookmarksUpdated", { bookId: key });
    return openDB()
      .then(function (db) {
        return new Promise(function (resolve) {
          try {
            var tx = db.transaction([STORE_BOOKMARKS], "readwrite");
            tx.objectStore(STORE_BOOKMARKS).delete(bookmarkId);
            tx.oncomplete = function () { resolve(); };
            tx.onerror = function () { resolve(); };
          } catch (e) { resolve(); }
        });
      })
      .catch(function () { });
  }

  function togglePageBookmark(opts) {
    var o = opts || {};
    var bookId = String(o.bookId != null ? o.bookId : "default");
    var pages = Array.isArray(o.pages) ? o.pages : [];
    var pageIndex = Math.max(0, Math.min(Math.max(0, pages.length - 1), Number(o.pageIndex) || 0));

    var existing = findBookmarkForPage(bookId, pages, pageIndex);
    if (existing) {
      return deleteBookmark(bookId, existing.id).then(function () {
        return { action: "removed", bookmark: existing };
      });
    }

    var now = Date.now();
    var rec = {
      id: "bm_" + now + "_" + Math.random().toString(36).slice(2, 6),
      bookId: bookId,
      pageIndex: pageIndex,
      snippet: extractPageSnippet(pages[pageIndex] || ""),
      createdAt: now
    };
    var next = (bookmarksByBook.get(bookId) || []).concat([rec]);
    next.sort(function (a, b) { return (a.pageIndex || 0) - (b.pageIndex || 0); });
    bookmarksByBook.set(bookId, next);
    emit("readerBookmarksUpdated", { bookId: bookId });

    return openDB()
      .then(function (db) {
        return new Promise(function (resolve) {
          try {
            var tx = db.transaction([STORE_BOOKMARKS], "readwrite");
            tx.objectStore(STORE_BOOKMARKS).put(rec);
            tx.oncomplete = function () { resolve({ action: "added", bookmark: rec }); };
            tx.onerror = function () { resolve({ action: "added", bookmark: rec }); };
          } catch (e) { resolve({ action: "added", bookmark: rec }); }
        });
      })
      .catch(function () { return { action: "added", bookmark: rec }; });
  }

  // ---------------------------------------------------------------------------
  // 2. Custom Wallpaper (IndexedDB + Config)
  // ---------------------------------------------------------------------------
  function readWallpaperConfig() {
    var fb = { enabled: false, overlayOpacity: 0.62 };
    try {
      if (typeof localStorage === "undefined") return fb;
      var raw = localStorage.getItem(WALLPAPER_CFG_KEY);
      if (!raw) return fb;
      var p = JSON.parse(raw);
      var op = Number(p && p.overlayOpacity);
      return {
        enabled: Boolean(p && p.enabled),
        overlayOpacity: isFinite(op) && op >= 0.2 && op <= 0.92 ? op : 0.62
      };
    } catch (e) {
      return fb;
    }
  }

  function saveWallpaperConfig(next) {
    var op = Number(next && next.overlayOpacity);
    var clean = {
      enabled: Boolean(next && next.enabled),
      overlayOpacity: isFinite(op) && op >= 0.2 && op <= 0.92 ? op : 0.62
    };
    try {
      if (typeof localStorage !== "undefined") {
        localStorage.setItem(WALLPAPER_CFG_KEY, JSON.stringify(clean));
      }
    } catch (e) { }
    emit("readerWallpaperUpdated", { config: clean });
    return clean;
  }

  function preloadWallpaper() {
    if (wallpaperLoaded && wallpaperDataUrl) return Promise.resolve(wallpaperDataUrl);
    return openDB()
      .then(function (db) {
        return new Promise(function (resolve) {
          try {
            var tx = db.transaction([STORE_WALLPAPERS], "readonly");
            var req = tx.objectStore(STORE_WALLPAPERS).get(WALLPAPER_KEY);
            req.onsuccess = function () {
              wallpaperLoaded = true;
              wallpaperDataUrl = (req.result && req.result.dataUrl) || "";
              emit("readerWallpaperUpdated", { hasImage: Boolean(wallpaperDataUrl) });
              resolve(wallpaperDataUrl);
            };
            req.onerror = function () { resolve(""); };
          } catch (e) { resolve(""); }
        });
      })
      .catch(function () { return wallpaperDataUrl; });
  }

  function compressImageToDataUrl(file, maxEdge, quality) {
    return new Promise(function (resolve, reject) {
      if (!file) return reject(new Error("未选择图片"));
      var reader = new FileReader();
      reader.onerror = function () { reject(new Error("读取图片失败")); };
      reader.onload = function () {
        var rawUrl = reader.result;
        if (typeof Image === "undefined" || typeof document === "undefined") {
          resolve(String(rawUrl || ""));
          return;
        }
        var img = new Image();
        img.onerror = function () { resolve(String(rawUrl || "")); };
        img.onload = function () {
          try {
            var w = img.naturalWidth || img.width || maxEdge;
            var h = img.naturalHeight || img.height || maxEdge;
            var scale = Math.min(1, maxEdge / Math.max(w, h));
            var cw = Math.max(1, Math.round(w * scale));
            var ch = Math.max(1, Math.round(h * scale));
            var canvas = document.createElement("canvas");
            canvas.width = cw;
            canvas.height = ch;
            var ctx = canvas.getContext("2d");
            ctx.drawImage(img, 0, 0, cw, ch);
            resolve(canvas.toDataURL("image/jpeg", quality));
          } catch (e) {
            resolve(String(rawUrl || ""));
          }
        };
        img.src = rawUrl;
      };
      reader.readAsDataURL(file);
    });
  }

  function uploadWallpaperFile(file) {
    return compressImageToDataUrl(file, 1280, 0.84).then(function (dataUrl) {
      wallpaperDataUrl = dataUrl;
      wallpaperLoaded = true;
      return openDB()
        .then(function (db) {
          return new Promise(function (resolve, reject) {
            var tx = db.transaction([STORE_WALLPAPERS], "readwrite");
            tx.objectStore(STORE_WALLPAPERS).put({
              key: WALLPAPER_KEY,
              dataUrl: dataUrl,
              updatedAt: Date.now()
            });
            tx.oncomplete = function () { resolve(); };
            tx.onerror = function () { reject(tx.error); };
          });
        })
        .catch(function () { })
        .then(function () {
          var cfg = readWallpaperConfig();
          saveWallpaperConfig({ enabled: true, overlayOpacity: cfg.overlayOpacity });
          return dataUrl;
        });
    });
  }

  function clearWallpaper() {
    wallpaperDataUrl = "";
    wallpaperLoaded = true;
    var cfg = readWallpaperConfig();
    saveWallpaperConfig({ enabled: false, overlayOpacity: cfg.overlayOpacity });
    return openDB()
      .then(function (db) {
        return new Promise(function (resolve) {
          try {
            var tx = db.transaction([STORE_WALLPAPERS], "readwrite");
            tx.objectStore(STORE_WALLPAPERS).delete(WALLPAPER_KEY);
            tx.oncomplete = function () { resolve(); };
            tx.onerror = function () { resolve(); };
          } catch (e) { resolve(); }
        });
      })
      .catch(function () { });
  }

  function hexToRgba(hex, alpha) {
    var h = safeStr(hex).replace("#", "");
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    if (h.length !== 6) return "rgba(250, 246, 238, " + alpha + ")";
    var r = parseInt(h.slice(0, 2), 16);
    var g = parseInt(h.slice(2, 4), 16);
    var b = parseInt(h.slice(4, 6), 16);
    if (isNaN(r) || isNaN(g) || isNaN(b)) return "rgba(250, 246, 238, " + alpha + ")";
    return "rgba(" + r + ", " + g + ", " + b + ", " + alpha + ")";
  }

  // ---------------------------------------------------------------------------
  // 3. Hand-Drawn SVGs (0 Emoji)
  // ---------------------------------------------------------------------------
  function svgBookmark(R, filled, s) {
    return R.createElement("svg", { width: s || 15, height: s || 15, viewBox: "0 0 24 24", fill: filled ? "currentColor" : "none", stroke: "currentColor", strokeWidth: 1.85, strokeLinecap: "round", strokeLinejoin: "round", style: { flexShrink: 0 } },
      R.createElement("path", { d: "M6 4h12a1 1 0 0 1 1 1v16l-7-4-7 4V5a1 1 0 0 1 1-1Z" })
    );
  }
  function svgCompass(R, s) {
    return R.createElement("svg", { width: s || 15, height: s || 15, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.85, strokeLinecap: "round", strokeLinejoin: "round", style: { flexShrink: 0 } },
      R.createElement("circle", { cx: 12, cy: 12, r: 9 }),
      R.createElement("polygon", { points: "16.2 7.8 14.1 14.1 7.8 16.2 9.9 9.9 16.2 7.8" })
    );
  }
  function svgImage(R, s) {
    return R.createElement("svg", { width: s || 14, height: s || 14, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.85, strokeLinecap: "round", strokeLinejoin: "round", style: { flexShrink: 0 } },
      R.createElement("rect", { x: 3, y: 4, width: 18, height: 16, rx: 2.5 }),
      R.createElement("circle", { cx: 8.5, cy: 9.5, r: 1.5 }),
      R.createElement("path", { d: "M21 15l-5-5L5 20" })
    );
  }
  function svgTrashMini(R) {
    return R.createElement("svg", { width: 12, height: 12, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.9, strokeLinecap: "round", strokeLinejoin: "round" },
      R.createElement("path", { d: "M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4.5A1.5 1.5 0 0 1 10.5 3h3A1.5 1.5 0 0 1 15 4.5V7" })
    );
  }

  // ---------------------------------------------------------------------------
  // 4. ReaderBookmarkWallpaperLayer (Wallpaper + Scrim + Pull-Down + Corner Ribbon)
  // ---------------------------------------------------------------------------
  function ReaderBookmarkWallpaperLayer(props) {
    var R = global.React;
    if (!R || !props || props.isOpen === false) return null;

    var bookId = props.bookId;
    var pages = Array.isArray(props.pages) ? props.pages : [];
    var currentPage = Number(props.currentPage) || 0;
    var curTheme = props.curTheme || { bg: "#FAF6EE" };
    var contentRef = props.contentRef;

    var wpCfgState = R.useState(readWallpaperConfig);
    var wpCfg = wpCfgState[0];
    var setWpCfg = wpCfgState[1];

    var wpUrlState = R.useState(wallpaperDataUrl);
    var wpUrl = wpUrlState[0];
    var setWpUrl = wpUrlState[1];

    var tickState = R.useState(0);
    var setTick = tickState[1];

    var pullState = R.useState({ active: false, dy: 0 });
    var pull = pullState[0];
    var setPull = pullState[1];

    var toastState = R.useState("");
    var toastMsg = toastState[0];
    var setToastMsg = toastState[1];

    R.useEffect(function () {
      preloadWallpaper().then(function (url) { setWpUrl(url || ""); });
      if (bookId != null) preloadBookmarks(bookId);

      var onWp = function () {
        setWpCfg(readWallpaperConfig());
        setWpUrl(wallpaperDataUrl || "");
      };
      var onBm = function () { setTick(function (n) { return n + 1; }); };
      if (typeof global.addEventListener === "function") {
        global.addEventListener("readerWallpaperUpdated", onWp);
        global.addEventListener("readerBookmarksUpdated", onBm);
      }
      return function () {
        if (typeof global.removeEventListener === "function") {
          global.removeEventListener("readerWallpaperUpdated", onWp);
          global.removeEventListener("readerBookmarksUpdated", onBm);
        }
      };
    }, [bookId]);

    // Pull-down gesture attached cleanly to contentRef.current
    var latestRef = R.useRef({ bookId: bookId, pages: pages, currentPage: currentPage });
    latestRef.current = { bookId: bookId, pages: pages, currentPage: currentPage };

    R.useEffect(function () {
      var el = contentRef && contentRef.current;
      if (!el) return;

      var tracking = false;
      var startX = 0;
      var startY = 0;
      var curDy = 0;

      function triggerToggle() {
        var cur = latestRef.current;
        togglePageBookmark({
          bookId: cur.bookId,
          pages: cur.pages,
          pageIndex: cur.currentPage
        }).then(function (res) {
          if (!res) return;
          var msg = res.action === "added"
            ? "已将第 " + (cur.currentPage + 1) + " 页保存为书签"
            : "已取消第 " + (cur.currentPage + 1) + " 页书签";
          setToastMsg(msg);
          setTimeout(function () { setToastMsg(""); }, 2200);
        });
      }

      function onTouchStart(e) {
        if (!e.touches || e.touches.length !== 1) return;
        if ((el.scrollTop || 0) > 2) return;
        tracking = true;
        startX = e.touches[0].clientX;
        startY = e.touches[0].clientY;
        curDy = 0;
      }
      function onTouchMove(e) {
        if (!tracking || !e.touches || e.touches.length !== 1) return;
        var dx = e.touches[0].clientX - startX;
        var dy = e.touches[0].clientY - startY;
        if (dy > 16 && dy > Math.abs(dx) * 1.4 && (el.scrollTop || 0) <= 2) {
          curDy = Math.min(100, dy);
          setPull({ active: true, dy: curDy });
        } else if (dy < 0 || Math.abs(dx) > 24) {
          tracking = false;
          curDy = 0;
          setPull({ active: false, dy: 0 });
        }
      }
      function onTouchEnd() {
        if (!tracking) return;
        var fired = curDy >= PULL_THRESHOLD;
        tracking = false;
        curDy = 0;
        setPull({ active: false, dy: 0 });
        if (fired) triggerToggle();
      }

      el.addEventListener("touchstart", onTouchStart, { passive: true });
      el.addEventListener("touchmove", onTouchMove, { passive: true });
      el.addEventListener("touchend", onTouchEnd, { passive: true });
      el.addEventListener("touchcancel", onTouchEnd, { passive: true });
      return function () {
        el.removeEventListener("touchstart", onTouchStart);
        el.removeEventListener("touchmove", onTouchMove);
        el.removeEventListener("touchend", onTouchEnd);
        el.removeEventListener("touchcancel", onTouchEnd);
      };
    }, [contentRef && contentRef.current]);

    var isBookmarked = Boolean(findBookmarkForPage(bookId, pages, currentPage));
    var showWallpaper = Boolean(wpCfg.enabled && wpUrl);
    var pullReady = pull.dy >= PULL_THRESHOLD;

    return R.createElement(
      R.Fragment,
      null,
      showWallpaper
        ? R.createElement(
          "div",
          {
            style: {
              position: "absolute",
              inset: 0,
              zIndex: 0,
              pointerEvents: "none",
              backgroundImage: "url(" + wpUrl + ")",
              backgroundSize: "cover",
              backgroundPosition: "center",
              backgroundRepeat: "no-repeat"
            }
          },
          R.createElement("div", {
            style: {
              position: "absolute",
              inset: 0,
              backgroundColor: hexToRgba(curTheme.bg || "#FAF6EE", wpCfg.overlayOpacity)
            }
          })
        )
        : null,
      isBookmarked
        ? R.createElement(
          "div",
          {
            title: "本页已存书签（下拉可取消）",
            style: {
              position: "absolute",
              top: "6px",
              right: "14px",
              zIndex: 8,
              color: "#C44D3A",
              pointerEvents: "none",
              opacity: 0.92,
              filter: "drop-shadow(0 2px 4px rgba(0,0,0,0.12))"
            }
          },
          svgBookmark(R, true, 18)
        )
        : null,
      pull.active
        ? R.createElement(
          "div",
          {
            style: {
              position: "absolute",
              top: Math.min(54, Math.max(10, pull.dy * 0.55)) + "px",
              left: "50%",
              transform: "translateX(-50%)",
              zIndex: 40,
              pointerEvents: "none",
              backgroundColor: pullReady ? "#B94A34" : "rgba(52, 48, 42, 0.86)",
              color: "#FFFDF9",
              borderRadius: "999px",
              padding: "5px 12px",
              fontSize: "11.5px",
              fontWeight: 600,
              display: "inline-flex",
              alignItems: "center",
              gap: "5px",
              boxShadow: "0 6px 16px rgba(0,0,0,0.18)"
            }
          },
          svgBookmark(R, pullReady, 13),
          R.createElement("span", null, pullReady ? (isBookmarked ? "松手取消本页书签" : "松手保存为书签") : (isBookmarked ? "继续下拉取消书签" : "继续下拉添加书签"))
        )
        : null,
      toastMsg
        ? R.createElement(
          "div",
          {
            style: {
              position: "fixed",
              top: "60px",
              left: "50%",
              transform: "translateX(-50%)",
              zIndex: 100370,
              backgroundColor: "#2C2925",
              color: "#F7F3EA",
              borderRadius: "999px",
              padding: "7px 14px",
              fontSize: "12px",
              fontWeight: 600,
              boxShadow: "0 8px 20px rgba(0,0,0,0.22)",
              whiteSpace: "nowrap"
            }
          },
          toastMsg
        )
        : null
    );
  }

  // ---------------------------------------------------------------------------
  // 5. ReaderWallpaperControls (Embedded right under Paper Themes)
  // ---------------------------------------------------------------------------
  function ReaderWallpaperControls(props) {
    var R = global.React;
    if (!R || !props) return null;

    var isNight = Boolean(props.isNight);
    var cardText = props.cardText || (isNight ? "#E5E2DC" : "#4A463D");
    var subtleText = props.subtleText || (isNight ? "rgba(229,226,220,0.65)" : "rgba(74,70,61,0.62)");
    var btnBg = props.btnBg || (isNight ? "rgba(255,255,255,0.08)" : "#F1EBDF");
    var borderCol = props.borderCol || (isNight ? "rgba(255,255,255,0.12)" : "rgba(92,82,66,0.15)");

    var cfgState = R.useState(readWallpaperConfig);
    var cfg = cfgState[0];
    var setCfg = cfgState[1];

    var hasImgState = R.useState(Boolean(wallpaperDataUrl));
    var hasImg = hasImgState[0];
    var setHasImg = hasImgState[1];

    var busyState = R.useState(false);
    var busy = busyState[0];
    var setBusy = busyState[1];

    R.useEffect(function () {
      preloadWallpaper().then(function (u) { setHasImg(Boolean(u)); });
      var onWp = function () {
        setCfg(readWallpaperConfig());
        setHasImg(Boolean(wallpaperDataUrl));
      };
      if (typeof global.addEventListener === "function") {
        global.addEventListener("readerWallpaperUpdated", onWp);
      }
      return function () {
        if (typeof global.removeEventListener === "function") {
          global.removeEventListener("readerWallpaperUpdated", onWp);
        }
      };
    }, []);

    function handleFileChange(e) {
      var file = e.target && e.target.files && e.target.files[0];
      e.target.value = "";
      if (!file) return;
      setBusy(true);
      uploadWallpaperFile(file).then(function () {
        setBusy(false);
      }).catch(function () {
        setBusy(false);
      });
    }

    var opacityPresets = [
      { label: "轻透", val: 0.40 },
      { label: "柔光", val: 0.62 },
      { label: "护眼", val: 0.80 }
    ];

    return R.createElement(
      "div",
      { style: { display: "flex", flexDirection: "column", gap: "7px", marginTop: "6px" } },
      R.createElement(
        "div",
        { style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px" } },
        R.createElement(
          "label",
          {
            style: {
              display: "inline-flex",
              alignItems: "center",
              gap: "5px",
              padding: "5px 10px",
              borderRadius: "9px",
              border: "1px solid " + borderCol,
              backgroundColor: btnBg,
              color: cardText,
              fontSize: "11.5px",
              fontWeight: 600,
              cursor: "pointer"
            }
          },
          svgImage(R, 13),
          R.createElement("span", null, busy ? "正在处理..." : (hasImg ? "更换自定义壁纸" : "上传自定义壁纸")),
          R.createElement("input", { type: "file", accept: "image/*", style: { display: "none" }, onChange: handleFileChange })
        ),
        hasImg
          ? R.createElement(
            "div",
            { style: { display: "flex", alignItems: "center", gap: "6px" } },
            R.createElement(
              "button",
              {
                type: "button",
                onClick: function () { saveWallpaperConfig({ enabled: !cfg.enabled, overlayOpacity: cfg.overlayOpacity }); },
                style: {
                  padding: "4px 9px",
                  borderRadius: "8px",
                  fontSize: "11px",
                  fontWeight: 600,
                  cursor: "pointer",
                  border: cfg.enabled ? "1px solid #D6724B" : "1px solid " + borderCol,
                  backgroundColor: cfg.enabled ? (isNight ? "rgba(214,114,75,0.22)" : "#FBECE5") : btnBg,
                  color: cfg.enabled ? (isNight ? "#F6B094" : "#B54C28") : subtleText
                }
              },
              cfg.enabled ? "壁纸已启用" : "启用壁纸"
            ),
            R.createElement(
              "button",
              {
                type: "button",
                onClick: function () { clearWallpaper(); },
                style: {
                  padding: "4px 7px",
                  borderRadius: "8px",
                  fontSize: "11px",
                  border: "1px solid " + borderCol,
                  backgroundColor: "transparent",
                  color: subtleText,
                  cursor: "pointer"
                }
              },
              "清除"
            )
          )
          : R.createElement("span", { style: { fontSize: "11px", color: subtleText } }, "存入本地 IndexedDB")
      ),
      hasImg && cfg.enabled
        ? R.createElement(
          "div",
          { style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px", fontSize: "11px", color: subtleText } },
          R.createElement("span", null, "护眼柔光遮罩"),
          R.createElement(
            "div",
            { style: { display: "flex", gap: "6px" } },
            opacityPresets.map(function (p) {
              var act = Math.abs(cfg.overlayOpacity - p.val) < 0.08;
              return R.createElement(
                "button",
                {
                  key: p.label,
                  type: "button",
                  onClick: function () { saveWallpaperConfig({ enabled: true, overlayOpacity: p.val }); },
                  style: {
                    padding: "3px 8px",
                    borderRadius: "7px",
                    fontSize: "11px",
                    fontWeight: 600,
                    cursor: "pointer",
                    border: act ? "1px solid #D6724B" : "1px solid " + borderCol,
                    backgroundColor: act ? (isNight ? "rgba(214,114,75,0.22)" : "#FBECE5") : btnBg,
                    color: act ? (isNight ? "#F6B094" : "#B54C28") : cardText
                  }
                },
                p.label
              );
            })
          )
        )
        : null
    );
  }

  // ---------------------------------------------------------------------------
  // 6. ReaderQuickJumpSection (Bookmarks / My Highlights / Char Annotations)
  // ---------------------------------------------------------------------------
  function ReaderQuickJumpSection(props) {
    var R = global.React;
    if (!R || !props) return null;

    var bookId = props.bookId;
    var pages = Array.isArray(props.pages) ? props.pages : [];
    var currentPage = Number(props.currentPage) || 0;
    var annotations = Array.isArray(props.annotations) ? props.annotations : [];
    var onJumpPage = typeof props.onJumpPage === "function" ? props.onJumpPage : function () { };
    var onCloseSheet = typeof props.onCloseSheet === "function" ? props.onCloseSheet : function () { };
    var isNight = Boolean(props.isNight);
    var cardText = props.cardText || (isNight ? "#E5E2DC" : "#4A463D");
    var subtleText = props.subtleText || (isNight ? "rgba(229,226,220,0.65)" : "rgba(74,70,61,0.62)");
    var btnBg = props.btnBg || (isNight ? "rgba(255,255,255,0.08)" : "#F1EBDF");
    var borderCol = props.borderCol || (isNight ? "rgba(255,255,255,0.12)" : "rgba(92,82,66,0.15)");

    var enabledState = R.useState(function () {
      try { return localStorage.getItem(QUICKJUMP_PREF_KEY) === "1"; } catch (e) { return false; }
    });
    var enabled = enabledState[0];
    var setEnabled = enabledState[1];

    var tabState = R.useState("bookmarks"); // "bookmarks" | "highlights" | "notes"
    var tab = tabState[0];
    var setTab = tabState[1];

    var tickState = R.useState(0);
    var setTick = tickState[1];

    R.useEffect(function () {
      if (bookId != null) preloadBookmarks(bookId);
      var onUpd = function () { setTick(function (n) { return n + 1; }); };
      if (typeof global.addEventListener === "function") {
        global.addEventListener("readerBookmarksUpdated", onUpd);
        global.addEventListener("readerHighlightsUpdated", onUpd);
      }
      return function () {
        if (typeof global.removeEventListener === "function") {
          global.removeEventListener("readerBookmarksUpdated", onUpd);
          global.removeEventListener("readerHighlightsUpdated", onUpd);
        }
      };
    }, [bookId]);

    function toggleEnabled() {
      var next = !enabled;
      setEnabled(next);
      try { localStorage.setItem(QUICKJUMP_PREF_KEY, next ? "1" : "0"); } catch (e) { }
    }

    var bookmarks = getBookBookmarks(bookId);
    var hlEngine = global.ReaderHighlightForwardEngine;
    var userHighlights = bookId != null && hlEngine && typeof hlEngine.getBookHighlights === "function"
      ? hlEngine.getBookHighlights(bookId)
      : [];

    var curIsBookmarked = Boolean(findBookmarkForPage(bookId, pages, currentPage));

    function jumpTo(pIdx) {
      onJumpPage(pIdx);
      onCloseSheet();
    }

    var tabBtnStyle = function (active) {
      return {
        flex: 1,
        padding: "5px 4px",
        borderRadius: "8px",
        fontSize: "11.5px",
        fontWeight: 600,
        cursor: "pointer",
        border: active ? "1.5px solid #D6724B" : "1px solid " + borderCol,
        backgroundColor: active ? (isNight ? "rgba(214,114,75,0.22)" : "#FBECE5") : btnBg,
        color: active ? (isNight ? "#F6B094" : "#B54C28") : cardText,
        textAlign: "center"
      };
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
          gap: "9px"
        }
      },
      R.createElement(
        "div",
        { style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: "10px" } },
        R.createElement(
          "div",
          { style: { display: "flex", alignItems: "center", gap: "6px", fontSize: "13px", fontWeight: 700, color: cardText } },
          svgCompass(R, 15),
          R.createElement("span", null, "快捷直达（书签 / 高亮 / 批注）")
        ),
        R.createElement(
          "button",
          {
            type: "button",
            onClick: toggleEnabled,
            style: {
              width: "42px",
              height: "24px",
              borderRadius: "999px",
              border: "none",
              padding: "2px",
              backgroundColor: enabled ? "#D6724B" : (isNight ? "rgba(255,255,255,0.2)" : "#D8D2C5"),
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              justifyContent: enabled ? "flex-end" : "flex-start"
            }
          },
          R.createElement("span", { style: { width: "20px", height: "20px", borderRadius: "50%", backgroundColor: "#FFFFFF", boxShadow: "0 1px 3px rgba(0,0,0,0.22)" } })
        )
      ),
      enabled
        ? R.createElement(
          "div",
          { style: { display: "flex", flexDirection: "column", gap: "8px" } },
          R.createElement(
            "div",
            { style: { display: "flex", gap: "6px" } },
            R.createElement("button", { type: "button", onClick: function () { setTab("bookmarks"); }, style: tabBtnStyle(tab === "bookmarks") }, "书签 (" + bookmarks.length + ")"),
            R.createElement("button", { type: "button", onClick: function () { setTab("highlights"); }, style: tabBtnStyle(tab === "highlights") }, "我的高亮 (" + userHighlights.length + ")"),
            R.createElement("button", { type: "button", onClick: function () { setTab("notes"); }, style: tabBtnStyle(tab === "notes") }, "名士批注 (" + annotations.length + ")")
          ),
          tab === "bookmarks"
            ? R.createElement(
              "div",
              { style: { display: "flex", flexDirection: "column", gap: "6px", maxHeight: "150px", overflowY: "auto" } },
              R.createElement(
                "button",
                {
                  type: "button",
                  onClick: function () {
                    togglePageBookmark({ bookId: bookId, pages: pages, pageIndex: currentPage });
                  },
                  style: {
                    padding: "6px 10px",
                    borderRadius: "9px",
                    border: "1px dashed " + borderCol,
                    backgroundColor: "transparent",
                    color: cardText,
                    fontSize: "11.5px",
                    fontWeight: 600,
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: "5px",
                    cursor: "pointer"
                  }
                },
                svgBookmark(R, curIsBookmarked, 13),
                R.createElement("span", null, curIsBookmarked ? "取消当前页（第 " + (currentPage + 1) + " 页）书签" : "将当前页（第 " + (currentPage + 1) + " 页）存为书签（正文下拉也可添加）")
              ),
              bookmarks.length === 0
                ? R.createElement("div", { style: { fontSize: "11.5px", color: subtleText, textAlign: "center", padding: "8px 0" } }, "暂无书签，在正文页向下拉动即可保存书签")
                : bookmarks.map(function (bm) {
                  var pIdx = findTextPageIndex(pages, bm.snippet, bm.pageIndex);
                  return R.createElement(
                    "div",
                    {
                      key: bm.id,
                      onClick: function () { jumpTo(pIdx); },
                      style: {
                        padding: "7px 9px",
                        borderRadius: "9px",
                        border: "1px solid " + borderCol,
                        backgroundColor: btnBg,
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: "8px",
                        cursor: "pointer"
                      }
                    },
                    R.createElement(
                      "div",
                      { style: { minWidth: 0, flex: 1 } },
                      R.createElement("div", { style: { fontSize: "11px", fontWeight: 700, color: "#C44D3A" } }, "第 " + (pIdx + 1) + " 页"),
                      R.createElement("div", { style: { fontSize: "11.5px", color: cardText, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } }, bm.snippet || "书签页")
                    ),
                    R.createElement(
                      "button",
                      {
                        type: "button",
                        title: "删除书签",
                        onClick: function (e) { e.stopPropagation(); deleteBookmark(bookId, bm.id); },
                        style: { border: "none", background: "none", color: subtleText, cursor: "pointer", padding: "4px" }
                      },
                      svgTrashMini(R)
                    )
                  );
                })
            )
            : null,
          tab === "highlights"
            ? R.createElement(
              "div",
              { style: { display: "flex", flexDirection: "column", gap: "6px", maxHeight: "150px", overflowY: "auto" } },
              userHighlights.length === 0
                ? R.createElement("div", { style: { fontSize: "11.5px", color: subtleText, textAlign: "center", padding: "10px 0" } }, "暂无个人高亮或批注，长按或划选正文即可添加")
                : userHighlights.map(function (hl) {
                  var pIdx = findTextPageIndex(pages, hl.quote, 0);
                  var colObj = hlEngine && typeof hlEngine.getColorObj === "function" ? hlEngine.getColorObj(hl.color) : { border: "#D4A43A" };
                  return R.createElement(
                    "div",
                    {
                      key: hl.id,
                      onClick: function () { jumpTo(pIdx); },
                      style: {
                        padding: "7px 9px",
                        borderRadius: "9px",
                        border: "1px solid " + borderCol,
                        borderLeft: "3px solid " + colObj.border,
                        backgroundColor: btnBg,
                        cursor: "pointer"
                      }
                    },
                    R.createElement(
                      "div",
                      { style: { display: "flex", justifyContent: "space-between", fontSize: "11px", fontWeight: 700, color: subtleText, marginBottom: "2px" } },
                      R.createElement("span", null, hl.note ? "高亮 + 批注" : "高亮词句"),
                      R.createElement("span", { style: { color: "#D6724B" } }, "第 " + (pIdx + 1) + " 页 ›")
                    ),
                    R.createElement("div", { style: { fontSize: "12px", color: cardText, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } }, "「" + hl.quote + "」"),
                    hl.note ? R.createElement("div", { style: { fontSize: "11px", color: subtleText, marginTop: "2px", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } }, "批注：" + hl.note) : null
                  );
                })
            )
            : null,
          tab === "notes"
            ? R.createElement(
              "div",
              { style: { display: "flex", flexDirection: "column", gap: "6px", maxHeight: "150px", overflowY: "auto" } },
              annotations.length === 0
                ? R.createElement("div", { style: { fontSize: "11.5px", color: subtleText, textAlign: "center", padding: "10px 0" } }, "暂无名士陪读批注，邀请角色共读并点击批注即可生成")
                : annotations.map(function (nt, idx) {
                  var pIdx = findTextPageIndex(pages, nt.quote, nt.pageIndex);
                  return R.createElement(
                    "div",
                    {
                      key: nt.id || idx,
                      onClick: function () { jumpTo(pIdx); },
                      style: {
                        padding: "7px 9px",
                        borderRadius: "9px",
                        border: "1px solid " + borderCol,
                        borderLeft: "3px solid #6E8268",
                        backgroundColor: btnBg,
                        cursor: "pointer"
                      }
                    },
                    R.createElement(
                      "div",
                      { style: { display: "flex", justifyContent: "space-between", fontSize: "11px", fontWeight: 700, color: subtleText, marginBottom: "2px" } },
                      R.createElement("span", null, (nt.charName || "名士") + " 批注"),
                      R.createElement("span", { style: { color: "#D6724B" } }, "第 " + (pIdx + 1) + " 页 ›")
                    ),
                    R.createElement("div", { style: { fontSize: "12px", color: cardText, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } }, "「" + (nt.quote || "") + "」"),
                    nt.comment ? R.createElement("div", { style: { fontSize: "11px", color: subtleText, marginTop: "2px", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } }, nt.comment) : null
                  );
                })
            )
            : null
        )
        : null
    );
  }

  global.ReaderBookmarkWallpaperEngine = {
    version: VERSION,
    extractPageSnippet: extractPageSnippet,
    findTextPageIndex: findTextPageIndex,
    preloadBookmarks: preloadBookmarks,
    getBookBookmarks: getBookBookmarks,
    findBookmarkForPage: findBookmarkForPage,
    togglePageBookmark: togglePageBookmark,
    deleteBookmark: deleteBookmark,
    readWallpaperConfig: readWallpaperConfig,
    saveWallpaperConfig: saveWallpaperConfig,
    preloadWallpaper: preloadWallpaper,
    uploadWallpaperFile: uploadWallpaperFile,
    clearWallpaper: clearWallpaper,
    hexToRgba: hexToRgba,
    ReaderBookmarkWallpaperLayer: ReaderBookmarkWallpaperLayer,
    ReaderWallpaperControls: ReaderWallpaperControls,
    ReaderQuickJumpSection: ReaderQuickJumpSection
  };
})(typeof window !== "undefined" ? window : globalThis);

