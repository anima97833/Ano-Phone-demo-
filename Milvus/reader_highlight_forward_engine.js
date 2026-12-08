(function (global) {
  "use strict";

  var VERSION = "1.0.0";
  var DB_NAME = "readerHighlightDB";
  var STORE_NAME = "highlights";
  var CARD_TYPE = "reader_excerpt_card";

  var HIGHLIGHT_COLORS = [
    { id: "amber", label: "暖杏", bg: "rgba(247, 224, 150, 0.52)", border: "#D4A43A", dot: "#E8BE5A" },
    { id: "jade", label: "黛青", bg: "rgba(186, 222, 202, 0.52)", border: "#5E9A7A", dot: "#7BB596" },
    { id: "rose", label: "朱砂", bg: "rgba(245, 198, 190, 0.52)", border: "#D06B5A", dot: "#E38A7B" },
    { id: "sky", label: "晴蓝", bg: "rgba(192, 220, 240, 0.52)", border: "#5C91B8", dot: "#7FB0D4" }
  ];

  var highlightsByBook = new Map();

  function safeStr(val) {
    if (val == null) return "";
    return String(val).trim();
  }

  function hashText(text) {
    var s = safeStr(text).replace(/\s+/g, " ");
    var h = 5381;
    for (var i = 0; i < s.length; i++) {
      h = ((h << 5) + h) ^ s.charCodeAt(i);
    }
    return (h >>> 0).toString(36) + "_" + s.length;
  }

  function getColorObj(colorId) {
    for (var i = 0; i < HIGHLIGHT_COLORS.length; i++) {
      if (HIGHLIGHT_COLORS[i].id === colorId) return HIGHLIGHT_COLORS[i];
    }
    return HIGHLIGHT_COLORS[0];
  }

  function notifyHighlightsUpdated(bookId) {
    try {
      if (typeof global.dispatchEvent === "function" && typeof CustomEvent === "function") {
        global.dispatchEvent(new CustomEvent("readerHighlightsUpdated", { detail: { bookId: String(bookId || "") } }));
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
          var store = db.createObjectStore(STORE_NAME, { keyPath: "id" });
          store.createIndex("bookId", "bookId", { unique: false });
        }
      };
      req.onsuccess = function () { resolve(req.result); };
    });
  }

  function preloadHighlights(bookId) {
    if (bookId == null) return Promise.resolve([]);
    var key = String(bookId);
    return openDB()
      .then(function (db) {
        return new Promise(function (resolve) {
          try {
            var tx = db.transaction([STORE_NAME], "readonly");
            var store = tx.objectStore(STORE_NAME);
            var idx = store.index("bookId");
            var req = idx.getAll(key);
            req.onsuccess = function () {
              var rows = Array.isArray(req.result) ? req.result : [];
              rows.sort(function (a, b) { return (a.createdAt || 0) - (b.createdAt || 0); });
              highlightsByBook.set(key, rows);
              notifyHighlightsUpdated(key);
              resolve(rows);
            };
            req.onerror = function () { resolve([]); };
          } catch (e) {
            resolve([]);
          }
        });
      })
      .catch(function () { return highlightsByBook.get(key) || []; });
  }

  function getBookHighlights(bookId) {
    if (bookId == null) return [];
    return highlightsByBook.get(String(bookId)) || [];
  }

  function saveHighlight(opts) {
    var o = opts || {};
    var bookId = String(o.bookId != null ? o.bookId : "default");
    var quote = safeStr(o.quote);
    if (!quote) return Promise.resolve(null);

    var list = (highlightsByBook.get(bookId) || []).slice();
    var existingIdx = -1;
    if (o.id) {
      for (var i = 0; i < list.length; i++) {
        if (list[i].id === o.id) { existingIdx = i; break; }
      }
    }
    if (existingIdx === -1) {
      for (var j = 0; j < list.length; j++) {
        if (list[j].quote === quote) { existingIdx = j; break; }
      }
    }

    var now = Date.now();
    var record = existingIdx >= 0
      ? Object.assign({}, list[existingIdx], {
          color: o.color || list[existingIdx].color || "amber",
          note: o.note !== undefined ? safeStr(o.note) : (list[existingIdx].note || ""),
          updatedAt: now
        })
      : {
          id: "hl_" + now + "_" + Math.random().toString(36).slice(2, 6),
          bookId: bookId,
          bookTitle: safeStr(o.bookTitle) || "未命名书卷",
          bookAuthor: safeStr(o.bookAuthor) || "佚名",
          quote: quote,
          paraHash: hashText(o.paraText || quote),
          color: o.color || "amber",
          note: safeStr(o.note),
          createdAt: now,
          updatedAt: now
        };

    if (existingIdx >= 0) list[existingIdx] = record;
    else list.push(record);
    highlightsByBook.set(bookId, list);
    notifyHighlightsUpdated(bookId);

    return openDB()
      .then(function (db) {
        return new Promise(function (resolve) {
          try {
            var tx = db.transaction([STORE_NAME], "readwrite");
            tx.objectStore(STORE_NAME).put(record);
            tx.oncomplete = function () { resolve(record); };
            tx.onerror = function () { resolve(record); };
          } catch (e) {
            resolve(record);
          }
        });
      })
      .catch(function () { return record; });
  }

  function deleteHighlight(bookId, highlightId) {
    var key = String(bookId != null ? bookId : "default");
    var list = (highlightsByBook.get(key) || []).filter(function (h) { return h.id !== highlightId; });
    highlightsByBook.set(key, list);
    notifyHighlightsUpdated(key);

    return openDB()
      .then(function (db) {
        return new Promise(function (resolve) {
          try {
            var tx = db.transaction([STORE_NAME], "readwrite");
            tx.objectStore(STORE_NAME).delete(highlightId);
            tx.oncomplete = function () { resolve(); };
            tx.onerror = function () { resolve(); };
          } catch (e) {
            resolve();
          }
        });
      })
      .catch(function () {});
  }

  function splitSentences(paraText) {
    var clean = safeStr(paraText);
    if (!clean) return [];
    var parts = clean.match(/[^。！？!?]+[。！？!?]?/g) || [clean];
    var out = [];
    for (var i = 0; i < parts.length; i++) {
      var s = safeStr(parts[i]);
      if (s.length >= 2) out.push(s);
    }
    return out.length > 0 ? out : [clean];
  }

  // ---------------------------------------------------------------------------
  // han-avatar-delivery + han-chat-card-forward standard character loader
  // ---------------------------------------------------------------------------
  function isValidSingleChar(c) {
    if (!c || typeof c !== "object") return false;
    var idStr = String(c.id != null ? c.id : "");
    if (!idStr) return false;
    if (c.isGroup || c.type === "group" || c.type === "decor" || idStr.indexOf("group") === 0) return false;
    var name = safeStr(c.name || (c.profile && c.profile.name));
    if (!name) return false;
    return true;
  }

  function isDirectImgUrl(v) {
    if (!v || typeof v !== "string") return false;
    return v.indexOf("data:image") === 0 || v.indexOf("http://") === 0 || v.indexOf("https://") === 0 || v.indexOf("blob:") === 0 || v.indexOf("/") === 0 || v.indexOf("./") === 0;
  }

  function resolveCharAvatar(rawObj) {
    if (!rawObj) return Promise.resolve("");
    var direct = rawObj.avatar || (rawObj.profile && rawObj.profile.avatar) || "";
    if (isDirectImgUrl(direct)) return Promise.resolve(direct);

    var id = rawObj.id;
    var tryResolveFn = function () {
      if (typeof global.resolveAvatarUrl === "function") {
        return Promise.resolve(global.resolveAvatarUrl(direct || id, "")).catch(function () { return ""; });
      }
      return Promise.resolve("");
    };

    return tryResolveFn().then(function (url) {
      if (isDirectImgUrl(url)) return url;
      var store = global.avatarStore;
      if (!store || typeof store.get !== "function") return "";
      var keys = [id];
      var numId = Number(id);
      var strId = String(id);
      if (!isNaN(numId) && numId !== id) keys.push(numId);
      if (strId !== id) keys.push(strId);
      if (direct && keys.indexOf(direct) === -1) keys.push(direct);

      var idx = 0;
      function nextKey() {
        if (idx >= keys.length) return Promise.resolve("");
        var k = keys[idx++];
        return Promise.resolve()
          .then(function () { return store.get(k); })
          .then(function (item) {
            var data = item && (item.avatarData || item.data || item.url);
            if (isDirectImgUrl(data)) return data;
            return nextKey();
          })
          .catch(function () { return nextKey(); });
      }
      return nextKey();
    });
  }

  function loadSingleChatCharacters() {
    var loader;
    if (global.chatCharacterStore && typeof global.chatCharacterStore.getAll === "function") {
      loader = Promise.resolve(global.chatCharacterStore.getAll()).catch(function () { return []; });
    } else {
      try {
        var list = JSON.parse((typeof localStorage !== "undefined" && localStorage.getItem("t8_chat_list")) || "[]");
        loader = Promise.resolve(Array.isArray(list) ? list : []);
      } catch (e) {
        loader = Promise.resolve([]);
      }
    }

    return loader.then(function (all) {
      var filtered = (Array.isArray(all) ? all : []).filter(isValidSingleChar);
      var seen = {};
      var deduped = [];
      for (var i = 0; i < filtered.length; i++) {
        var c = filtered[i];
        var k = String(c.id);
        if (seen[k]) continue;
        seen[k] = true;
        deduped.push(c);
      }
      return Promise.all(deduped.map(function (c) {
        return resolveCharAvatar(c).then(function (avatarUrl) {
          return {
            id: String(c.id),
            rawId: c.id,
            name: safeStr(c.name || (c.profile && c.profile.name)),
            avatarUrl: avatarUrl || "",
            avatarColor: c.avatarColor || "#8C9B84",
            rawObj: c
          };
        });
      }));
    });
  }

  // ---------------------------------------------------------------------------
  // han-chat-card-forward: Message builder, dual-track persistence, Bubble, LLM
  // ---------------------------------------------------------------------------
  function buildReaderExcerptCardMessage(payload, opts) {
    var p = payload || {};
    var now = Date.now();
    var d = new Date(now);
    var pad2 = function (n) { return n < 10 ? "0" + n : String(n); };
    var timeStr = pad2(d.getHours()) + ":" + pad2(d.getMinutes());
    var bookTitle = safeStr(p.bookTitle) || "未命名书卷";
    var quote = safeStr(p.quote).slice(0, 600);
    var note = safeStr(p.note).slice(0, 400);
    var forwardNote = safeStr(opts && opts.forwardNote).slice(0, 120);

    return {
      id: "fwd_excerpt_" + now + "_" + Math.random().toString(36).slice(2, 6),
      type: CARD_TYPE,
      isMe: true,
      sender: "user",
      timestamp: now,
      time: timeStr,
      text: "[书摘] 《" + bookTitle + "》",
      content: {
        bookTitle: bookTitle,
        bookAuthor: safeStr(p.bookAuthor) || "佚名",
        quote: quote,
        note: note,
        color: p.color || "amber",
        forwardNote: forwardNote
      }
    };
  }

  function formatReaderExcerptCardForLLM(msg) {
    var c = (msg && msg.content) || {};
    var parts = [
      "[用户从阅读书架转发了一条书摘" + (c.note ? "与个人批注" : "") + "]",
      "书名：《" + (c.bookTitle || "未命名书卷") + "》（作者：" + (c.bookAuthor || "佚名") + "）",
      "摘录原文：「" + (c.quote || "") + "」"
    ];
    if (c.note) parts.push("用户的批注感想：" + c.note);
    if (c.forwardNote) parts.push("转发附言：" + c.forwardNote);
    return {
      role: msg && msg.isMe === false ? "assistant" : "user",
      content: parts.join("\n")
    };
  }

  function forwardExcerptToCharacter(targetChar, payload, forwardNote) {
    if (!targetChar) return Promise.resolve({ ok: false, cancelled: true });
    var rawBaseId = targetChar.rawId !== undefined ? targetChar.rawId : targetChar.id;
    var timelinePromise = Promise.resolve({
      storageId: rawBaseId,
      branchId: "main",
      isBranch: false,
      timelineLabel: "主线"
    });

    if (global.ChatBranchTimelineEngine && typeof global.ChatBranchTimelineEngine.pickTimelineForChar === "function") {
      timelinePromise = Promise.resolve(global.ChatBranchTimelineEngine.pickTimelineForChar({
        rawId: rawBaseId,
        id: rawBaseId,
        name: targetChar.name
      }));
    }

    return timelinePromise.then(function (timelineOpt) {
      if (!timelineOpt) return { ok: false, cancelled: true };
      var isBranch = Boolean(timelineOpt.isBranch);
      var targetStorageId = isBranch ? String(timelineOpt.storageId) : rawBaseId;
      var cardMsg = buildReaderExcerptCardMessage(payload, { forwardNote: forwardNote });
      var msgsToSave = [cardMsg];
      var trimmedNote = safeStr(forwardNote);
      if (trimmedNote) {
        var now2 = Date.now() + 1;
        msgsToSave.push({
          id: "fwd_note_" + now2 + "_" + Math.random().toString(36).slice(2, 5),
          type: "text",
          isMe: true,
          sender: "user",
          timestamp: now2,
          time: cardMsg.time,
          text: trimmedNote
        });
      }

      var saveSeq = Promise.resolve();
      msgsToSave.forEach(function (m) {
        saveSeq = saveSeq.then(function () {
          if (global.chatHistoryStore && typeof global.chatHistoryStore.saveMessage === "function") {
            return Promise.resolve(global.chatHistoryStore.saveMessage(targetStorageId, m)).catch(function () {});
          }
        });
      });

      return saveSeq.then(function () {
        var previewText = trimmedNote || cardMsg.text;
        try {
          if (typeof localStorage !== "undefined") {
            var histKey = "t8_chat_history_" + String(targetStorageId);
            var existingHist = JSON.parse(localStorage.getItem(histKey) || "[]");
            if (Array.isArray(existingHist)) {
              existingHist = existingHist.concat(msgsToSave);
              localStorage.setItem(histKey, JSON.stringify(existingHist.slice(-120)));
            }
          }
        } catch (e) {}

        if (isBranch) {
          if (global.ChatBranchTimelineEngine && typeof global.ChatBranchTimelineEngine.updateBranchPreviewAfterForward === "function") {
            try {
              global.ChatBranchTimelineEngine.updateBranchPreviewAfterForward(rawBaseId, timelineOpt.branchId, previewText, cardMsg.timestamp);
            } catch (e) {}
          }
        } else {
          try {
            if (typeof localStorage !== "undefined") {
              var chatList = JSON.parse(localStorage.getItem("t8_chat_list") || "[]");
              if (Array.isArray(chatList)) {
                for (var i = 0; i < chatList.length; i++) {
                  if (chatList[i] && String(chatList[i].id) === String(rawBaseId)) {
                    chatList[i].lastMessage = previewText;
                    chatList[i].lastTime = cardMsg.time;
                    chatList[i].timestamp = cardMsg.timestamp;
                  }
                }
                localStorage.setItem("t8_chat_list", JSON.stringify(chatList));
              }
            }
            if (targetChar.rawObj && global.chatCharacterStore && typeof global.chatCharacterStore.save === "function") {
              var updatedObj = Object.assign({}, targetChar.rawObj, {
                lastMessage: previewText,
                lastTime: cardMsg.time,
                timestamp: cardMsg.timestamp
              });
              global.chatCharacterStore.save(updatedObj);
            }
          } catch (e) {}
        }

        try {
          if (typeof global.dispatchEvent === "function" && typeof CustomEvent === "function") {
            global.dispatchEvent(new CustomEvent("milvusChatMessagesUpdated", { detail: { chatId: targetStorageId, isBranch: isBranch } }));
            global.dispatchEvent(new CustomEvent("reloadChats"));
            global.dispatchEvent(new CustomEvent("t8-chat-updated", { detail: { chatId: targetStorageId, isBranch: isBranch } }));
          }
        } catch (e) {}

        try {
          if (global.ReaderReportEngine && typeof global.ReaderReportEngine.recordShareEvent === "function") {
            global.ReaderReportEngine.recordShareEvent({ bookTitle: payload && payload.bookTitle, targetName: targetChar.name });
          }
        } catch (e) {}

        return {
          ok: true,
          targetName: targetChar.name,
          timelineLabel: timelineOpt.timelineLabel || (isBranch ? "支线" : "主线")
        };
      });
    });
  }

  // ---------------------------------------------------------------------------
  // Hand-drawn minimalist SVGs (0 Emoji)
  // ---------------------------------------------------------------------------
  function svgNote(R, s) {
    return R.createElement("svg", { width: s || 14, height: s || 14, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.9, strokeLinecap: "round", strokeLinejoin: "round" },
      R.createElement("path", { d: "M12 20h9" }),
      R.createElement("path", { d: "M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" })
    );
  }
  function svgForward(R, s) {
    return R.createElement("svg", { width: s || 14, height: s || 14, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.9, strokeLinecap: "round", strokeLinejoin: "round" },
      R.createElement("path", { d: "M22 2L11 13" }),
      R.createElement("path", { d: "M22 2L15 22l-4-9-9-4Z" })
    );
  }
  function svgTranslate(R, s) {
    return R.createElement("svg", { width: s || 14, height: s || 14, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.9, strokeLinecap: "round", strokeLinejoin: "round" },
      R.createElement("path", { d: "M4 6h9M8.5 4v2" }),
      R.createElement("path", { d: "M6 6c.4 3.5 2.4 6.2 5.5 7.5" }),
      R.createElement("path", { d: "M11.5 6c-.5 3.5-2.7 6.2-6 7.5" }),
      R.createElement("path", { d: "M13.5 20l3.2-8.5L20 20" }),
      R.createElement("path", { d: "M14.7 17.3h4.1" })
    );
  }
  function svgCopy(R, s) {
    return R.createElement("svg", { width: s || 14, height: s || 14, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.9, strokeLinecap: "round", strokeLinejoin: "round" },
      R.createElement("rect", { x: 9, y: 9, width: 11, height: 11, rx: 2 }),
      R.createElement("path", { d: "M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" })
    );
  }
  function svgBookMark(R, s) {
    return R.createElement("svg", { width: s || 14, height: s || 14, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.85, strokeLinecap: "round", strokeLinejoin: "round" },
      R.createElement("path", { d: "M6 4h12a1 1 0 0 1 1 1v16l-7-4-7 4V5a1 1 0 0 1 1-1Z" })
    );
  }
  function svgClose(R, s) {
    return R.createElement("svg", { width: s || 14, height: s || 14, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round" },
      R.createElement("line", { x1: 6, y1: 6, x2: 18, y2: 18 }),
      R.createElement("line", { x1: 18, y1: 6, x2: 6, y2: 18 })
    );
  }

  // ---------------------------------------------------------------------------
  // Read-only detail modal & Chat Bubble (han-chat-card-forward Step 4)
  // ---------------------------------------------------------------------------
  function ReaderExcerptDetailModal(props) {
    var R = global.React;
    if (!R || !props || !props.open || !props.content) return null;
    var c = props.content;
    var colObj = getColorObj(c.color);

    return R.createElement(
      "div",
      {
        onClick: props.onClose,
        style: {
          position: "fixed",
          inset: 0,
          backgroundColor: "rgba(26, 23, 19, 0.52)",
          zIndex: 100340,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: "18px"
        }
      },
      R.createElement(
        "div",
        {
          onClick: function (e) { e.stopPropagation(); },
          style: {
            width: "100%",
            maxWidth: "350px",
            backgroundColor: "#FDFBF6",
            borderRadius: "20px",
            border: "1.5px solid #DFD5C3",
            boxShadow: "0 18px 40px rgba(24, 20, 14, 0.24)",
            padding: "18px",
            color: "#433E35",
            maxHeight: "78vh",
            overflowY: "auto"
          }
        },
        R.createElement(
          "div",
          { style: { display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "12px" } },
          R.createElement(
            "div",
            { style: { display: "flex", alignItems: "center", gap: "6px", fontSize: "14px", fontWeight: 700, color: "#5A5243" } },
            svgBookMark(R, 15),
            R.createElement("span", null, "书摘笺")
          ),
          R.createElement(
            "button",
            {
              type: "button",
              onClick: props.onClose,
              style: { width: "26px", height: "26px", borderRadius: "50%", border: "none", backgroundColor: "#EFEADF", color: "#6A6254", display: "inline-flex", alignItems: "center", justifyContent: "center", cursor: "pointer" }
            },
            svgClose(R, 14)
          )
        ),
        R.createElement("div", { style: { fontSize: "15px", fontWeight: 700, marginBottom: "3px" } }, "《" + (c.bookTitle || "未命名书卷") + "》"),
        R.createElement("div", { style: { fontSize: "11px", color: "#887F6E", marginBottom: "12px" } }, "作者：" + (c.bookAuthor || "佚名")),
        R.createElement(
          "div",
          {
            style: {
              padding: "12px 13px",
              borderRadius: "12px",
              backgroundColor: colObj.bg,
              borderLeft: "3px solid " + colObj.border,
              fontSize: "13.5px",
              lineHeight: 1.7,
              color: "#3A352C",
              whiteSpace: "pre-wrap"
            }
          },
          c.quote || ""
        ),
        c.note
          ? R.createElement(
              "div",
              { style: { marginTop: "12px", padding: "10px 12px", borderRadius: "12px", backgroundColor: "#F5F1E7", border: "1px solid #E5DEC9" } },
              R.createElement("div", { style: { fontSize: "11px", fontWeight: 700, color: "#7B6F5B", marginBottom: "4px" } }, "读书批注"),
              R.createElement("div", { style: { fontSize: "13px", lineHeight: 1.6, color: "#4A4439", whiteSpace: "pre-wrap" } }, c.note)
            )
          : null
      )
    );
  }

  function ReaderExcerptCardBubble(props) {
    var R = global.React;
    if (!R || !props || !props.msg) return null;
    var c = props.msg.content || {};
    var colObj = getColorObj(c.color);

    var openState = R.useState(false);
    var detailOpen = openState[0];
    var setDetailOpen = openState[1];

    return R.createElement(
      R.Fragment,
      null,
      R.createElement(
        "div",
        {
          onClick: function (e) {
            e.stopPropagation();
            setDetailOpen(true);
          },
          style: {
            width: "228px",
            backgroundColor: "#FDFBF6",
            border: "1px solid #E2D9C8",
            borderRadius: "14px",
            padding: "10px 12px",
            color: "#433E35",
            cursor: "pointer",
            boxShadow: "0 3px 10px rgba(48, 42, 32, 0.08)",
            textAlign: "left"
          }
        },
        R.createElement(
          "div",
          { style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: "6px", marginBottom: "6px" } },
          R.createElement(
            "div",
            { style: { display: "flex", alignItems: "center", gap: "5px", fontSize: "11px", fontWeight: 700, color: "#7E6B4F", minWidth: 0 } },
            svgBookMark(R, 12),
            R.createElement("span", { style: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } }, "书摘 · 《" + (c.bookTitle || "书卷") + "》")
          ),
          R.createElement("span", { style: { fontSize: "10px", color: "#9A8F7C", flexShrink: 0 } }, "详情 ›")
        ),
        R.createElement(
          "div",
          {
            style: {
              padding: "6px 8px",
              borderRadius: "8px",
              backgroundColor: colObj.bg,
              borderLeft: "2.5px solid " + colObj.border,
              fontSize: "12px",
              lineHeight: 1.5,
              color: "#3A352C",
              display: "-webkit-box",
              WebkitLineClamp: 3,
              WebkitBoxOrient: "vertical",
              overflow: "hidden"
            }
          },
          c.quote || ""
        ),
        c.note
          ? R.createElement(
              "div",
              {
                style: {
                  marginTop: "6px",
                  fontSize: "11px",
                  color: "#6F6656",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap"
                }
              },
              "批注：" + c.note
            )
          : null
      ),
      R.createElement(ReaderExcerptDetailModal, {
        open: detailOpen,
        content: c,
        onClose: function () { setDetailOpen(false); }
      })
    );
  }

  // ---------------------------------------------------------------------------
  // Forward Picker Modal & Note Modal + WeRead Floating Action Bar
  // ---------------------------------------------------------------------------
  function ForwardPickerModal(props) {
    var R = global.React;
    if (!R || !props || !props.open || !props.payload) return null;

    var charsState = R.useState([]);
    var chars = charsState[0];
    var setChars = charsState[1];

    var loadingState = R.useState(true);
    var loading = loadingState[0];
    var setLoading = loadingState[1];

    var noteState = R.useState("");
    var forwardNote = noteState[0];
    var setForwardNote = noteState[1];

    var busyState = R.useState(false);
    var busy = busyState[0];
    var setBusy = busyState[1];

    R.useEffect(function () {
      var alive = true;
      setLoading(true);
      setForwardNote("");
      loadSingleChatCharacters().then(function (list) {
        if (!alive) return;
        setChars(list);
        setLoading(false);
      });
      return function () { alive = false; };
    }, [props.open]);

    function handlePick(ch) {
      if (busy) return;
      setBusy(true);
      forwardExcerptToCharacter(ch, props.payload, forwardNote).then(function (res) {
        setBusy(false);
        if (res && res.ok) {
          if (typeof props.onForwarded === "function") {
            props.onForwarded("已转发书摘给「" + res.targetName + "」（" + res.timelineLabel + "）");
          }
          props.onClose();
        }
      }).catch(function () {
        setBusy(false);
      });
    }

    return R.createElement(
      "div",
      {
        onClick: props.onClose,
        style: {
          position: "fixed",
          inset: 0,
          backgroundColor: "rgba(24, 21, 17, 0.5)",
          zIndex: 100330,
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
            maxWidth: "350px",
            backgroundColor: "#FDFCF8",
            borderRadius: "20px",
            border: "1.5px solid #DFD6C5",
            boxShadow: "0 18px 40px rgba(24, 20, 14, 0.24)",
            padding: "16px",
            color: "#433E35",
            maxHeight: "78vh",
            display: "flex",
            flexDirection: "column",
            gap: "10px"
          }
        },
        R.createElement(
          "div",
          { style: { display: "flex", alignItems: "center", justifyContent: "space-between" } },
          R.createElement(
            "div",
            { style: { display: "flex", alignItems: "center", gap: "6px", fontSize: "15px", fontWeight: 700 } },
            svgForward(R, 15),
            R.createElement("span", null, "转发书摘给传讯名士")
          ),
          R.createElement(
            "button",
            {
              type: "button",
              onClick: props.onClose,
              style: { width: "26px", height: "26px", borderRadius: "50%", border: "none", backgroundColor: "#EFEADF", color: "#6A6254", display: "inline-flex", alignItems: "center", justifyContent: "center", cursor: "pointer" }
            },
            svgClose(R, 14)
          )
        ),
        R.createElement(
          "div",
          { style: { padding: "8px 10px", borderRadius: "10px", backgroundColor: "#F6F2E8", fontSize: "12px", lineHeight: 1.5, color: "#595244", maxHeight: "72px", overflow: "hidden" } },
          "「" + safeStr(props.payload.quote).slice(0, 80) + (safeStr(props.payload.quote).length > 80 ? "…" : "") + "」"
        ),
        R.createElement("input", {
          type: "text",
          value: forwardNote,
          placeholder: "附上一句想对 TA 说的话（可选）",
          onChange: function (e) { setForwardNote(e.target.value); },
          style: {
            width: "100%",
            padding: "8px 10px",
            borderRadius: "10px",
            border: "1px solid #DFD6C5",
            backgroundColor: "#FFFFFF",
            fontSize: "12px",
            color: "#433E35",
            outline: "none"
          }
        }),
        R.createElement(
          "div",
          { style: { overflowY: "auto", maxHeight: "240px", display: "flex", flexDirection: "column", gap: "6px" } },
          loading
            ? R.createElement("div", { style: { textAlign: "center", fontSize: "12px", color: "#8C8476", padding: "14px 0" } }, "正在加载传讯名士...")
            : chars.length === 0
              ? R.createElement("div", { style: { textAlign: "center", fontSize: "12px", color: "#8C8476", padding: "14px 0" } }, "暂无可转发的传讯名士")
              : chars.map(function (ch) {
                  return R.createElement(
                    "button",
                    {
                      key: ch.id,
                      type: "button",
                      disabled: busy,
                      onClick: function () { handlePick(ch); },
                      style: {
                        width: "100%",
                        display: "flex",
                        alignItems: "center",
                        gap: "10px",
                        padding: "8px 10px",
                        borderRadius: "12px",
                        border: "1px solid #ECE5D8",
                        backgroundColor: "#FFFFFF",
                        cursor: busy ? "default" : "pointer",
                        textAlign: "left"
                      }
                    },
                    ch.avatarUrl
                      ? R.createElement("img", { src: ch.avatarUrl, alt: ch.name, style: { width: "32px", height: "32px", borderRadius: "50%", objectFit: "cover", flexShrink: 0 } })
                      : R.createElement("div", { style: { width: "32px", height: "32px", borderRadius: "50%", backgroundColor: ch.avatarColor, color: "#FFFFFF", display: "inline-flex", alignItems: "center", justifyContent: "center", fontSize: "13px", fontWeight: 700, flexShrink: 0 } }, (ch.name || "名")[0]),
                    R.createElement("span", { style: { fontSize: "13px", fontWeight: 600, color: "#433E35", flex: 1 } }, ch.name),
                    R.createElement("span", { style: { fontSize: "11px", color: "#8A7E6B" } }, "发送 ›")
                  );
                })
        )
      )
    );
  }

  function ReaderHighlightOverlay(props) {
    var R = global.React;
    if (!R || !props) return null;

    var book = props.book || {};
    var sel = props.selection;
    var onClearSelection = typeof props.onClearSelection === "function" ? props.onClearSelection : function () {};

    var activeQuoteState = R.useState("");
    var activeQuote = activeQuoteState[0];
    var setActiveQuote = activeQuoteState[1];

    var noteModalState = R.useState(null);
    var noteModal = noteModalState[0];
    var setNoteModal = noteModalState[1];

    var noteInputState = R.useState("");
    var noteInput = noteInputState[0];
    var setNoteInput = noteInputState[1];

    var noteColorState = R.useState("amber");
    var noteColor = noteColorState[0];
    var setNoteColor = noteColorState[1];

    var fwdPayloadState = R.useState(null);
    var fwdPayload = fwdPayloadState[0];
    var setFwdPayload = fwdPayloadState[1];

    var toastState = R.useState("");
    var toastMsg = toastState[0];
    var setToastMsg = toastState[1];

    var quickTrState = R.useState(null);
    var quickTr = quickTrState[0];
    var setQuickTr = quickTrState[1];

    R.useEffect(function () {
      if (sel && sel.quote) {
        setActiveQuote(sel.quote);
      }
      setQuickTr(null);
    }, [sel]);

    function showToast(msg) {
      setToastMsg(msg);
      setTimeout(function () { setToastMsg(""); }, 2600);
    }

    var quoteToUse = activeQuote || (sel && sel.quote) || "";
    var existing = sel && sel.existingHighlight ? sel.existingHighlight : null;
    var sentences = sel && sel.paraText && !existing ? splitSentences(sel.paraText) : [];

    function handleHighlightColor(colorId) {
      if (!quoteToUse) return;
      saveHighlight({
        id: existing ? existing.id : undefined,
        bookId: book.id,
        bookTitle: book.title,
        bookAuthor: book.author,
        quote: quoteToUse,
        paraText: (sel && sel.paraText) || quoteToUse,
        color: colorId
      }).then(function () {
        showToast("已添加高亮标记");
        onClearSelection();
      });
    }

    function openNoteEditor() {
      if (!quoteToUse) return;
      setNoteInput(existing && existing.note ? existing.note : "");
      setNoteColor(existing && existing.color ? existing.color : "amber");
      setNoteModal({
        id: existing ? existing.id : undefined,
        quote: quoteToUse,
        paraText: (sel && sel.paraText) || quoteToUse
      });
      onClearSelection();
    }

    function handleSaveNote() {
      if (!noteModal) return;
      saveHighlight({
        id: noteModal.id,
        bookId: book.id,
        bookTitle: book.title,
        bookAuthor: book.author,
        quote: noteModal.quote,
        paraText: noteModal.paraText,
        color: noteColor,
        note: noteInput
      }).then(function () {
        setNoteModal(null);
        showToast("批注已保存");
      });
    }

    function handleCopy() {
      if (!quoteToUse) return;
      try {
        if (typeof navigator !== "undefined" && navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(quoteToUse);
        }
      } catch (e) {}
      showToast("已复制选中文字");
      onClearSelection();
    }

    function handleQuickTranslate(useAI) {
      var qtEngine = global.ReaderClozeQuickTransEngine;
      if (!quoteToUse || !qtEngine) return;
      var prefLang = global.ReaderTranslationEngine && typeof global.ReaderTranslationEngine.getEffectiveTargetLang === "function"
        ? global.ReaderTranslationEngine.getEffectiveTargetLang()
        : "英语 (English)";
      setQuickTr({ loading: true, text: "", provider: "", error: "", canUseAI: false });
      var promise = useAI
        ? qtEngine.quickTranslateWithAI(quoteToUse, prefLang)
        : qtEngine.quickTranslateText(quoteToUse, prefLang);
      promise.then(function (res) {
        if (res && res.ok) {
          setQuickTr({ loading: false, text: res.translated, provider: res.provider || "Google 翻译", error: "", canUseAI: false });
        } else {
          setQuickTr({ loading: false, text: "", provider: "", error: (res && res.error) || "翻译失败", canUseAI: Boolean(res && res.canUseAI) });
        }
      });
    }

    var menuTop = sel && typeof sel.y === "number" ? Math.max(76, Math.min(sel.y - 68, (typeof window !== "undefined" ? window.innerHeight - 160 : 480))) : 140;

    return R.createElement(
      R.Fragment,
      null,
      sel && quoteToUse
        ? R.createElement(
            "div",
            {
              onClick: function (e) {
                e.stopPropagation();
                onClearSelection();
              },
              style: { position: "fixed", inset: 0, zIndex: 100260 }
            },
            R.createElement(
              "div",
              {
                onClick: function (e) { e.stopPropagation(); },
                style: {
                  position: "fixed",
                  top: menuTop + "px",
                  left: "50%",
                  transform: "translateX(-50%)",
                  width: "min(92vw, 340px)",
                  backgroundColor: "#2C2925",
                  color: "#F7F3EA",
                  borderRadius: "14px",
                  padding: "10px 12px",
                  boxShadow: "0 12px 28px rgba(18, 15, 11, 0.34)",
                  display: "flex",
                  flexDirection: "column",
                  gap: "8px"
                }
              },
              R.createElement(
                "div",
                { style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px" } },
                R.createElement(
                  "div",
                  { style: { display: "flex", alignItems: "center", gap: "8px" } },
                  HIGHLIGHT_COLORS.map(function (c) {
                    var active = existing && existing.color === c.id;
                    return R.createElement("button", {
                      key: c.id,
                      type: "button",
                      title: c.label + "高亮",
                      onClick: function () { handleHighlightColor(c.id); },
                      style: {
                        width: "20px",
                        height: "20px",
                        borderRadius: "50%",
                        backgroundColor: c.dot,
                        border: active ? "2px solid #FFFFFF" : "1.5px solid rgba(255,255,255,0.28)",
                        cursor: "pointer",
                        padding: 0
                      }
                    });
                  })
                ),
                R.createElement(
                  "div",
                  { style: { display: "flex", alignItems: "center", gap: "10px", fontSize: "12px" } },
                  R.createElement(
                    "button",
                    { type: "button", onClick: openNoteEditor, style: { border: "none", background: "none", color: "#F7F3EA", display: "inline-flex", alignItems: "center", gap: "4px", cursor: "pointer", padding: 0, fontWeight: 600 } },
                    svgNote(R, 13),
                    R.createElement("span", null, existing && existing.note ? "看批注" : "批注")
                  ),
                  global.ReaderClozeQuickTransEngine
                    ? R.createElement(
                        "button",
                        { type: "button", onClick: function () { handleQuickTranslate(false); }, style: { border: "none", background: "none", color: "#F7F3EA", display: "inline-flex", alignItems: "center", gap: "3px", cursor: "pointer", padding: 0, fontWeight: 600 } },
                        svgTranslate(R, 13),
                        R.createElement("span", null, "译")
                      )
                    : null,
                  R.createElement(
                    "button",
                    {
                      type: "button",
                      onClick: function () {
                        setFwdPayload({
                          bookTitle: book.title,
                          bookAuthor: book.author,
                          quote: quoteToUse,
                          note: existing ? existing.note : "",
                          color: existing ? existing.color : "amber"
                        });
                        onClearSelection();
                      },
                      style: { border: "none", background: "none", color: "#F7F3EA", display: "inline-flex", alignItems: "center", gap: "4px", cursor: "pointer", padding: 0, fontWeight: 600 }
                    },
                    svgForward(R, 13),
                    R.createElement("span", null, "转发")
                  ),
                  R.createElement(
                    "button",
                    { type: "button", onClick: handleCopy, style: { border: "none", background: "none", color: "#F7F3EA", display: "inline-flex", alignItems: "center", gap: "4px", cursor: "pointer", padding: 0 } },
                    svgCopy(R, 13)
                  ),
                  existing
                    ? R.createElement(
                        "button",
                        {
                          type: "button",
                          onClick: function () {
                            deleteHighlight(book.id, existing.id).then(function () {
                              showToast("已取消高亮");
                              onClearSelection();
                            });
                          },
                          style: { border: "none", background: "none", color: "#E89A8E", fontSize: "11px", cursor: "pointer", padding: 0 }
                        },
                        "取消"
                      )
                    : null
                )
              ),
              quickTr
                ? R.createElement(
                    "div",
                    { style: { borderTop: "1px solid rgba(255,255,255,0.14)", paddingTop: "7px", fontSize: "12px", lineHeight: 1.55, color: "#F3EDE2" } },
                    quickTr.loading
                      ? R.createElement("div", { style: { opacity: 0.72 } }, "正在调用谷歌翻译...")
                      : quickTr.text
                        ? R.createElement(
                            "div",
                            { style: { display: "flex", flexDirection: "column", gap: "4px" } },
                            R.createElement("div", { style: { fontSize: "10px", opacity: 0.65, display: "flex", justifyContent: "space-between", alignItems: "center" } },
                              R.createElement("span", null, quickTr.provider),
                              R.createElement("button", {
                                type: "button",
                                onClick: function () {
                                  try { if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(quickTr.text); } catch (e) {}
                                  showToast("已复制译文");
                                },
                                style: { border: "none", background: "rgba(255,255,255,0.12)", color: "#F7F3EA", borderRadius: "6px", padding: "1px 6px", fontSize: "10px", cursor: "pointer" }
                              }, "复制译文")
                            ),
                            R.createElement("div", { style: { maxHeight: "96px", overflowY: "auto", whiteSpace: "pre-wrap" } }, quickTr.text)
                          )
                        : R.createElement(
                            "div",
                            { style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px", color: "#F2B0A2" } },
                            R.createElement("span", { style: { fontSize: "11px" } }, quickTr.error),
                            quickTr.canUseAI
                              ? R.createElement("button", {
                                  type: "button",
                                  onClick: function () { handleQuickTranslate(true); },
                                  style: { border: "none", background: "#D6724B", color: "#FFF", borderRadius: "7px", padding: "3px 8px", fontSize: "11px", fontWeight: 600, cursor: "pointer", flexShrink: 0 }
                                }, "改用 AI 译")
                              : null
                          )
                  )
                : null,
              sentences.length > 1
                ? R.createElement(
                    "div",
                    { style: { borderTop: "1px solid rgba(255,255,255,0.12)", paddingTop: "6px", display: "flex", gap: "6px", overflowX: "auto" } },
                    R.createElement(
                      "button",
                      {
                        type: "button",
                        onClick: function () { setActiveQuote(sel.paraText); },
                        style: {
                          padding: "3px 8px",
                          borderRadius: "999px",
                          border: "none",
                          backgroundColor: quoteToUse === sel.paraText ? "#D6724B" : "rgba(255,255,255,0.12)",
                          color: "#FFF",
                          fontSize: "11px",
                          whiteSpace: "nowrap",
                          cursor: "pointer"
                        }
                      },
                      "整段"
                    ),
                    sentences.map(function (st, idx) {
                      var isPicked = quoteToUse === st;
                      return R.createElement(
                        "button",
                        {
                          key: idx,
                          type: "button",
                          onClick: function () { setActiveQuote(st); },
                          style: {
                            padding: "3px 8px",
                            borderRadius: "999px",
                            border: "none",
                            backgroundColor: isPicked ? "#D6724B" : "rgba(255,255,255,0.12)",
                            color: "#FFF",
                            fontSize: "11px",
                            whiteSpace: "nowrap",
                            cursor: "pointer"
                          }
                        },
                        "句" + (idx + 1) + "：" + st.slice(0, 8) + (st.length > 8 ? "…" : "")
                      );
                    })
                  )
                : null
            )
          )
        : null,
      noteModal
        ? R.createElement(
            "div",
            {
              onClick: function () { setNoteModal(null); },
              style: { position: "fixed", inset: 0, backgroundColor: "rgba(24,21,17,0.48)", zIndex: 100320, display: "flex", alignItems: "center", justifyContent: "center", padding: "16px" }
            },
            R.createElement(
              "div",
              {
                onClick: function (e) { e.stopPropagation(); },
                style: { width: "100%", maxWidth: "350px", backgroundColor: "#FDFCF8", borderRadius: "20px", border: "1.5px solid #DFD6C5", padding: "16px", color: "#433E35", display: "flex", flexDirection: "column", gap: "10px" }
              },
              R.createElement(
                "div",
                { style: { display: "flex", alignItems: "center", justifyContent: "space-between" } },
                R.createElement("div", { style: { display: "flex", alignItems: "center", gap: "6px", fontSize: "15px", fontWeight: 700 } }, svgNote(R, 15), R.createElement("span", null, "读书批注")),
                R.createElement("button", { type: "button", onClick: function () { setNoteModal(null); }, style: { width: "26px", height: "26px", borderRadius: "50%", border: "none", backgroundColor: "#EFEADF", color: "#6A6254", display: "inline-flex", alignItems: "center", justifyContent: "center", cursor: "pointer" } }, svgClose(R, 14))
              ),
              R.createElement("div", { style: { padding: "8px 10px", borderRadius: "10px", backgroundColor: getColorObj(noteColor).bg, borderLeft: "3px solid " + getColorObj(noteColor).border, fontSize: "12px", lineHeight: 1.55, maxHeight: "96px", overflowY: "auto" } }, noteModal.quote),
              R.createElement("textarea", {
                value: noteInput,
                onChange: function (e) { setNoteInput(e.target.value); },
                placeholder: "写下你对这句话的想法、批注或摘录感想...",
                rows: 4,
                style: { width: "100%", padding: "10px", borderRadius: "12px", border: "1px solid #DFD6C5", backgroundColor: "#FFFFFF", fontSize: "13px", color: "#433E35", resize: "none", outline: "none" }
              }),
              R.createElement(
                "div",
                { style: { display: "flex", gap: "8px" } },
                R.createElement(
                  "button",
                  {
                    type: "button",
                    onClick: function () {
                      setFwdPayload({
                        bookTitle: book.title,
                        bookAuthor: book.author,
                        quote: noteModal.quote,
                        note: noteInput,
                        color: noteColor
                      });
                      setNoteModal(null);
                    },
                    style: { flex: 1, padding: "9px 0", borderRadius: "11px", border: "1px solid #D6CBB8", backgroundColor: "#FFFFFF", color: "#5E5649", fontSize: "12px", fontWeight: 700, cursor: "pointer" }
                  },
                  "转发给名士"
                ),
                R.createElement(
                  "button",
                  {
                    type: "button",
                    onClick: handleSaveNote,
                    style: { flex: 1.2, padding: "9px 0", borderRadius: "11px", border: "none", backgroundColor: "#5E6756", color: "#FFFCF7", fontSize: "12px", fontWeight: 700, cursor: "pointer" }
                  },
                  "保存批注"
                )
              )
            )
          )
        : null,
      R.createElement(ForwardPickerModal, {
        open: Boolean(fwdPayload),
        payload: fwdPayload,
        onClose: function () { setFwdPayload(null); },
        onForwarded: showToast
      }),
      toastMsg
        ? R.createElement(
            "div",
            {
              style: {
                position: "fixed",
                top: "62px",
                left: "50%",
                transform: "translateX(-50%)",
                zIndex: 100360,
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

  var globalSuppressClickUntil = 0;

  function createReaderGestureHandlers(opts) {
    var o = opts || {};
    var onTapZone = typeof o.onTapZone === "function" ? o.onTapZone : function () {};
    var onSelectText = typeof o.onSelectText === "function" ? o.onSelectText : function () {};
    var timer = null;
    var startX = 0;
    var startY = 0;
    var longPressed = false;

    function markSuppressClick() {
      globalSuppressClickUntil = Date.now() + 450;
    }

    function clearTimer() {
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
    }

    function findParaEl(target) {
      var el = target;
      while (el && el.nodeType === 1) {
        if (el.getAttribute && el.getAttribute("data-reader-para")) return el;
        el = el.parentElement;
      }
      return null;
    }

    function beginPress(clientX, clientY, target) {
      clearTimer();
      longPressed = false;
      startX = clientX;
      startY = clientY;
      var paraEl = findParaEl(target);
      if (!paraEl) return;
      var paraText = safeStr(paraEl.getAttribute("data-reader-para"));
      if (!paraText) return;
      timer = setTimeout(function () {
        longPressed = true;
        markSuppressClick();
        var sents = splitSentences(paraText);
        var initialQuote = sents.length > 0 ? sents[0] : paraText;
        onSelectText({
          quote: initialQuote,
          paraText: paraText,
          y: clientY
        });
      }, 420);
    }

    function checkNativeSelection(fallbackY, target) {
      try {
        if (typeof global.getSelection !== "function") return false;
        var selObj = global.getSelection();
        var text = selObj ? safeStr(selObj.toString()) : "";
        if (text && text.length >= 2) {
          markSuppressClick();
          var y = fallbackY || 180;
          try {
            if (selObj.rangeCount > 0) {
              var rect = selObj.getRangeAt(0).getBoundingClientRect();
              if (rect && rect.top > 0) y = rect.top;
            }
          } catch (e) {}
          var paraEl = findParaEl(target);
          var paraText = paraEl ? safeStr(paraEl.getAttribute("data-reader-para")) : text;
          onSelectText({ quote: text, paraText: paraText || text, y: y });
          return true;
        }
      } catch (e) {}
      return false;
    }

    return {
      onTouchStart: function (e) {
        if (!e.touches || e.touches.length !== 1) return;
        beginPress(e.touches[0].clientX, e.touches[0].clientY, e.target);
      },
      onTouchMove: function (e) {
        if (!e.touches || !e.touches.length) return;
        if (Math.abs(e.touches[0].clientX - startX) > 10 || Math.abs(e.touches[0].clientY - startY) > 10) {
          clearTimer();
        }
      },
      onTouchEnd: function (e) {
        clearTimer();
        if (longPressed) {
          longPressed = false;
          return;
        }
        var y = e.changedTouches && e.changedTouches[0] ? e.changedTouches[0].clientY : startY;
        checkNativeSelection(y, e.target);
      },
      onMouseDown: function (e) {
        if (e.button !== 0) return;
        beginPress(e.clientX, e.clientY, e.target);
      },
      onMouseMove: function (e) {
        if (timer && (Math.abs(e.clientX - startX) > 8 || Math.abs(e.clientY - startY) > 8)) {
          clearTimer();
        }
      },
      onMouseUp: function (e) {
        clearTimer();
        if (longPressed) {
          longPressed = false;
          return;
        }
        checkNativeSelection(e.clientY, e.target);
      },
      onClick: function (e) {
        if (Date.now() < globalSuppressClickUntil) {
          return;
        }
        try {
          if (typeof global.getSelection === "function" && safeStr(global.getSelection().toString()).length >= 2) {
            return;
          }
        } catch (err) {}
        var rect = e.currentTarget && e.currentTarget.getBoundingClientRect ? e.currentTarget.getBoundingClientRect() : null;
        if (!rect || !rect.width) {
          onTapZone("menu");
          return;
        }
        var ratio = (e.clientX - rect.left) / rect.width;
        if (ratio < 0.3) onTapZone("prev");
        else if (ratio > 0.7) onTapZone("next");
        else onTapZone("menu");
      }
    };
  }

  global.ReaderExcerptCardBubble = ReaderExcerptCardBubble;
  global.formatReaderExcerptCardForLLM = formatReaderExcerptCardForLLM;
  global.ReaderHighlightForwardEngine = {
    version: VERSION,
    CARD_TYPE: CARD_TYPE,
    HIGHLIGHT_COLORS: HIGHLIGHT_COLORS,
    getColorObj: getColorObj,
    hashText: hashText,
    splitSentences: splitSentences,
    preloadHighlights: preloadHighlights,
    getBookHighlights: getBookHighlights,
    saveHighlight: saveHighlight,
    deleteHighlight: deleteHighlight,
    loadSingleChatCharacters: loadSingleChatCharacters,
    buildReaderExcerptCardMessage: buildReaderExcerptCardMessage,
    formatReaderExcerptCardForLLM: formatReaderExcerptCardForLLM,
    forwardExcerptToCharacter: forwardExcerptToCharacter,
    createReaderGestureHandlers: createReaderGestureHandlers,
    ReaderExcerptCardBubble: ReaderExcerptCardBubble,
    ReaderHighlightOverlay: ReaderHighlightOverlay
  };
})(typeof window !== "undefined" ? window : globalThis);

