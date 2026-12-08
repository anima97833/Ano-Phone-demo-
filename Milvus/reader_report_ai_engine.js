(function (global) {
  "use strict";

  var VERSION = "1.0.0";
  var AI_DB_NAME = "readerReportAiDB";
  var AI_STORE_NAME = "insights";
  var CARD_TYPE = "reader_report_card";
  var LLM_TIMEOUT_MS = 95000;

  function safeStr(val) {
    if (val == null) return "";
    return String(val).trim();
  }

  function pad2(n) {
    return n < 10 ? "0" + n : String(n);
  }

  // ---------------------------------------------------------------------------
  // 1. Companion Affinity & 24h Circadian Clock & Mastery Stats
  // ---------------------------------------------------------------------------
  function getCompanionTier(score) {
    if (score >= 200) return "秉烛同卷";
    if (score >= 100) return "青灯知音";
    if (score >= 40) return "竹窗共读";
    return "案头初逢";
  }

  function computeCompanionStats(sessions, shares) {
    var sList = Array.isArray(sessions) ? sessions : [];
    var shList = Array.isArray(shares) ? shares : [];
    var byName = {};

    for (var i = 0; i < sList.length; i++) {
      var s = sList[i];
      var name = safeStr(s && s.companionName);
      if (!name) continue;
      if (!byName[name]) {
        byName[name] = { name: name, charId: safeStr(s.companionId), durationSec: 0, sessionCount: 0, shareCount: 0, score: 0 };
      }
      if (!byName[name].charId && s.companionId) byName[name].charId = safeStr(s.companionId);
      byName[name].durationSec += Math.max(0, Number(s.durationSec) || 0);
      byName[name].sessionCount += 1;
    }

    for (var j = 0; j < shList.length; j++) {
      var sh = shList[j];
      var tName = safeStr(sh && sh.targetName);
      if (!tName) continue;
      if (!byName[tName]) {
        byName[tName] = { name: tName, charId: "", durationSec: 0, sessionCount: 0, shareCount: 0, score: 0 };
      }
      byName[tName].shareCount += 1;
    }

    var rankings = Object.keys(byName).map(function (k) {
      var item = byName[k];
      var mins = item.durationSec / 60;
      item.score = Math.round(mins * 2 + item.shareCount * 20 + item.sessionCount * 5);
      item.tier = getCompanionTier(item.score);
      return item;
    });
    rankings.sort(function (a, b) { return b.score - a.score; });

    return {
      chiefCompanion: rankings[0] || null,
      rankings: rankings
    };
  }

  function getHourStyleTitle(hour) {
    if (hour >= 5 && hour < 10) return "晨光清读派";
    if (hour >= 10 && hour < 14) return "午窗小憩派";
    if (hour >= 14 && hour < 18) return "清茶闲卷派";
    if (hour >= 18 && hour < 22) return "晚灯独读派";
    return "深夜秉烛派";
  }

  function computeCircadianStats(sessions) {
    var sList = Array.isArray(sessions) ? sessions : [];
    var hours = new Array(24);
    for (var h = 0; h < 24; h++) hours[h] = 0;

    var latestNight = null;
    var latestNightScore = -1;

    for (var i = 0; i < sList.length; i++) {
      var s = sList[i];
      if (!s) continue;
      var ts = Number(s.timestamp) || 0;
      var d = ts > 0 ? new Date(ts) : null;
      var hr = typeof s.hour === "number" && s.hour >= 0 && s.hour <= 23
        ? s.hour
        : (d && !isNaN(d.getTime()) ? d.getHours() : -1);
      if (hr >= 0 && hr <= 23) {
        hours[hr] += Math.max(0.5, (Number(s.durationSec) || 0) / 60);
        // Late night score: 22:00..23:59 -> 0..119, 00:00..04:59 -> 120..419 (later past midnight ranks higher)
        if (d && (hr >= 22 || hr < 5)) {
          var mins = d.getMinutes();
          var nightScore = hr >= 22 ? (hr - 22) * 60 + mins : (hr + 2) * 60 + mins;
          if (nightScore > latestNightScore) {
            latestNightScore = nightScore;
            latestNight = {
              bookTitle: safeStr(s.bookTitle) || "书卷",
              timeLabel: (d.getMonth() + 1) + "月" + d.getDate() + "日 " + pad2(hr) + ":" + pad2(mins),
              hour: hr
            };
          }
        }
      }
    }

    var peakHour = -1;
    var maxMins = 0;
    for (var k = 0; k < 24; k++) {
      if (hours[k] > maxMins) {
        maxMins = hours[k];
        peakHour = k;
      }
    }

    return {
      hours: hours,
      maxMins: maxMins,
      peakHour: peakHour,
      peakLabel: peakHour >= 0 ? pad2(peakHour) + ":00 ~ " + pad2((peakHour + 1) % 24) + ":00 · " + getHourStyleTitle(peakHour) : "静待首次翻卷",
      latestNight: latestNight
    };
  }

  function countStoreRecords(dbName, storeName) {
    return new Promise(function (resolve) {
      if (typeof indexedDB === "undefined") return resolve(0);
      try {
        var req = indexedDB.open(dbName);
        req.onerror = function () { resolve(0); };
        req.onsuccess = function () {
          var db = req.result;
          if (!db.objectStoreNames.contains(storeName)) {
            db.close();
            resolve(0);
            return;
          }
          try {
            var tx = db.transaction([storeName], "readonly");
            var cReq = tx.objectStore(storeName).count();
            cReq.onsuccess = function () { resolve(Number(cReq.result) || 0); };
            cReq.onerror = function () { resolve(0); };
          } catch (e) { resolve(0); }
        };
      } catch (e) { resolve(0); }
    });
  }

  function loadStudyMasteryStats() {
    var clozeSolvedCount = 0;
    try {
      if (typeof localStorage !== "undefined") {
        var raw = JSON.parse(localStorage.getItem("reader_cloze_solved_v1") || "{}");
        if (raw && typeof raw === "object") clozeSolvedCount = Object.keys(raw).length;
      }
    } catch (e) {}

    return Promise.all([
      countStoreRecords("readerBookmarksWallpaperDB", "bookmarks"),
      countStoreRecords("readerTranslationDB", "entries")
    ]).then(function (pair) {
      return {
        bookmarkCount: pair[0] || 0,
        translatedParasCount: pair[1] || 0,
        clozeSolvedCount: clozeSolvedCount
      };
    });
  }

  // ---------------------------------------------------------------------------
  // 2. AI Insight Persistence (readerReportAiDB) & Robust JSON Parser
  // ---------------------------------------------------------------------------
  function openAiDB() {
    return new Promise(function (resolve, reject) {
      if (typeof indexedDB === "undefined") return reject(new Error("IndexedDB unavailable"));
      var req = indexedDB.open(AI_DB_NAME, 1);
      req.onerror = function () { reject(req.error); };
      req.onupgradeneeded = function (ev) {
        var db = ev.target.result;
        if (!db.objectStoreNames.contains(AI_STORE_NAME)) {
          db.createObjectStore(AI_STORE_NAME, { keyPath: "periodKey" });
        }
      };
      req.onsuccess = function () { resolve(req.result); };
    });
  }

  function loadCachedInsight(periodKey) {
    if (!periodKey) return Promise.resolve(null);
    return openAiDB()
      .then(function (db) {
        return new Promise(function (resolve) {
          try {
            var tx = db.transaction([AI_STORE_NAME], "readonly");
            var req = tx.objectStore(AI_STORE_NAME).get(String(periodKey));
            req.onsuccess = function () { resolve(req.result || null); };
            req.onerror = function () { resolve(null); };
          } catch (e) { resolve(null); }
        });
      })
      .catch(function () { return null; });
  }

  function saveCachedInsight(rec) {
    if (!rec || !rec.periodKey) return Promise.resolve(rec);
    return openAiDB()
      .then(function (db) {
        return new Promise(function (resolve) {
          try {
            var tx = db.transaction([AI_STORE_NAME], "readwrite");
            tx.objectStore(AI_STORE_NAME).put(rec);
            tx.oncomplete = function () { resolve(rec); };
            tx.onerror = function () { resolve(rec); };
          } catch (e) { resolve(rec); }
        });
      })
      .catch(function () { return rec; });
  }

  function parseInsightJSONSafe(reply) {
    if (!reply || typeof reply !== "string") return null;
    var cleaned = reply
      .replace(/^[\s\S]*?```(?:json)?\s*/i, function (m) { return m.indexOf("```") !== -1 ? "" : m; })
      .replace(/```[\s\S]*$/g, "")
      .trim();
    if (!cleaned) cleaned = reply.trim();

    function normalizeObj(obj) {
      if (!obj || typeof obj !== "object") return null;
      var title = safeStr(obj.readingTitle || obj.title);
      var summary = safeStr(obj.personaSummary || obj.summary);
      var letter = safeStr(obj.companionLetter || obj.letter);
      if (!title && !summary && !letter) return null;
      var kws = Array.isArray(obj.keywords)
        ? obj.keywords.map(safeStr).filter(Boolean).slice(0, 4)
        : [];
      return {
        readingTitle: title || "青灯寻墨客",
        keywords: kws.length ? kws : ["静读", "留痕", "书香"],
        personaSummary: summary,
        companionLetter: letter,
        nextPeriodWish: safeStr(obj.nextPeriodWish || obj.wish)
      };
    }

    var tries = [cleaned, cleaned.replace(/,\s*([}\]])/g, "$1")];
    var brace = cleaned.match(/\{[\s\S]*\}/);
    if (brace) {
      tries.push(brace[0]);
      tries.push(brace[0].replace(/,\s*([}\]])/g, "$1"));
    }
    for (var i = 0; i < tries.length; i++) {
      try {
        var norm = normalizeObj(JSON.parse(tries[i]));
        if (norm) return norm;
      } catch (e) {}
    }

    // Truncated JSON regex salvage for individual string fields
    function extractField(key) {
      var re = new RegExp("\"" + key + "\"\\s*:\\s*\"((?:\\\\.|[^\"\\\\])*)\"");
      var m = cleaned.match(re);
      if (!m) return "";
      try { return JSON.parse("\"" + m[1] + "\""); } catch (e) { return m[1]; }
    }
    var sTitle = extractField("readingTitle") || extractField("title");
    var sSummary = extractField("personaSummary") || extractField("summary");
    var sLetter = extractField("companionLetter") || extractField("letter");
    var sWish = extractField("nextPeriodWish") || extractField("wish");
    if (sTitle || sSummary || sLetter) {
      return {
        readingTitle: safeStr(sTitle) || "青灯寻墨客",
        keywords: ["静读", "书香", "秉烛"],
        personaSummary: safeStr(sSummary),
        companionLetter: safeStr(sLetter),
        nextPeriodWish: safeStr(sWish)
      };
    }
    return null;
  }

  function findCompanionPersona(name, charId) {
    if (!name && !charId) return Promise.resolve(null);
    var loader = global.chatCharacterStore && typeof global.chatCharacterStore.getAll === "function"
      ? Promise.resolve(global.chatCharacterStore.getAll()).catch(function () { return []; })
      : Promise.resolve([]);
    return loader.then(function (list) {
      if (!Array.isArray(list)) return null;
      for (var i = 0; i < list.length; i++) {
        var c = list[i];
        if (!c) continue;
        if ((charId && String(c.id) === String(charId)) || (name && safeStr(c.name) === name)) {
          return c;
        }
      }
      return null;
    });
  }

  function generateAiReadingInsight(report, extra) {
    if (!report) return Promise.reject(new Error("缺少阅读数据"));
    if (typeof global.sendToLLM !== "function") {
      return Promise.reject(new Error("AI 服务不可用，请先在设置中配置 API"));
    }
    var ex = extra || {};
    var chief = ex.companionStats && ex.companionStats.chiefCompanion;

    return findCompanionPersona(chief && chief.name, chief && chief.charId).then(function (charObj) {
      var compDesc = chief
        ? ("首席伴读名士：" + chief.name + "（伴读值 " + chief.score + "，" + chief.tier + "）" +
          (charObj && charObj.profile ? "；性格：" + safeStr(charObj.profile.personality) + "；说话风格：" + safeStr(charObj.profile.style || charObj.profile.speakingStyle) : ""))
        : "暂无指定伴读名士（请以「藏书阁执笔人」温和雅致口吻写赠言）";

      var sysPrompt =
        "你是一位兼具微信读书年度报告文艺感与东汉雅致书斋气质的文学策展人。请基于用户的真实阅读数据，生成一份细腻、克制、戳心、绝不浮夸的深度读书报告评语。\n" +
        "严格要求：只返回纯 JSON 对象，不要 Markdown 围栏，字段如下：\n" +
        "{\"readingTitle\":\"4~8字古风文艺称号\",\"keywords\":[\"关键词1\",\"关键词2\",\"关键词3\"],\"personaSummary\":\"80~120字细腻阅读人格侧写\",\"companionLetter\":\"60~95字第一人称伴读名士亲笔赠言（严格贴合该名士性格口吻）\",\"nextPeriodWish\":\"一句温柔的下一周期阅读寄语\"}";

      var factSummary = [
        "报告周期：" + report.periodLabel,
        "累计阅读时长：" + report.durationLabel + "，累计阅读 " + report.totalReadingDays + " 天，最长连续 " + report.longestStreakDays + " 天",
        "黄金阅读时段：" + ((ex.clockStats && ex.clockStats.peakLabel) || "未知") + (ex.clockStats && ex.clockStats.latestNight ? "；最晚阖卷：" + ex.clockStats.latestNight.timeLabel + " 读《" + ex.clockStats.latestNight.bookTitle + "》" : ""),
        "读过的作家：" + (report.authors && report.authors.length ? report.authors.slice(0, 6).map(function (a) { return a.name; }).join("、") : "暂无"),
        "批注最多的书：" + (report.topAnnotatedBooks && report.topAnnotatedBooks.length ? report.topAnnotatedBooks.map(function (b) { return "《" + b.title + "》(" + b.noteCount + "批注/" + b.highlightCount + "高亮)"; }).join("、") : "暂无"),
        "精选个人批注：" + (report.featuredNote ? "读《" + report.featuredNote.bookTitle + "》写下：「" + report.featuredNote.note.slice(0, 80) + "」" : "暂无"),
        "精读修业：书签 " + ((ex.mastery && ex.mastery.bookmarkCount) || 0) + " 枚，译文 " + ((ex.mastery && ex.mastery.translatedParasCount) || 0) + " 段，攻克挖空词 " + ((ex.mastery && ex.mastery.clozeSolvedCount) || 0) + " 个",
        compDesc
      ].join("\n");

      return new Promise(function (resolve, reject) {
        var settled = false;
        var timer = setTimeout(function () {
          if (settled) return;
          settled = true;
          reject(new Error("AI 生成书斋评语超时，请重试"));
        }, LLM_TIMEOUT_MS);

        global.sendToLLM(
          [
            { role: "system", content: sysPrompt },
            { role: "user", content: "以下为本周期真实阅读统计，请严格返回纯 JSON：\n" + factSummary }
          ],
          null,
          function (reply) {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            var parsed = parseInsightJSONSafe(reply);
            if (!parsed) {
              reject(new Error("AI 返回格式异常，请重试"));
              return;
            }
            var record = Object.assign({}, parsed, {
              periodKey: report.periodKey || (report.periodType + "_cur"),
              companionName: chief ? chief.name : "藏书阁执笔人",
              updatedAt: Date.now()
            });
            saveCachedInsight(record).then(resolve);
          },
          function (err) {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            reject(new Error(typeof err === "string" ? err : (err && err.message ? err.message : "AI 请求失败")));
          }
        );
      });
    });
  }

  // ---------------------------------------------------------------------------
  // 3. han-chat-card-forward: Forward Report Card (reader_report_card)
  // ---------------------------------------------------------------------------
  function buildReportCardMessage(report, extra, insight, forwardNote) {
    var now = Date.now();
    var d = new Date(now);
    var timeStr = pad2(d.getHours()) + ":" + pad2(d.getMinutes());
    var chief = extra && extra.companionStats && extra.companionStats.chiefCompanion;
    var title = (insight && insight.readingTitle) ? ("「" + insight.readingTitle + "」" + report.periodLabel) : report.periodLabel;

    return {
      id: "fwd_rep_" + now + "_" + Math.random().toString(36).slice(2, 6),
      type: CARD_TYPE,
      isMe: true,
      sender: "user",
      timestamp: now,
      time: timeStr,
      text: "[读书报告] " + title,
      content: {
        periodLabel: report.periodLabel,
        readingTitle: (insight && insight.readingTitle) || "",
        durationLabel: report.durationLabel,
        totalReadingDays: report.totalReadingDays,
        longestStreakDays: report.longestStreakDays,
        chiefCompanion: chief ? (chief.name + "（伴读值 " + chief.score + " · " + chief.tier + "）") : "",
        topBook: report.mostAnnotatedBook ? ("《" + report.mostAnnotatedBook.title + "》") : "",
        totalNotes: report.totalNotes || 0,
        personaSummary: (insight && insight.personaSummary) || "",
        companionLetter: (insight && insight.companionLetter) || "",
        companionName: (insight && insight.companionName) || (chief ? chief.name : ""),
        forwardNote: safeStr(forwardNote).slice(0, 120)
      }
    };
  }

  function formatReaderReportCardForLLM(msg) {
    var c = (msg && msg.content) || {};
    var lines = [
      "[用户转发了一份读书总计报告卡片]",
      "周期：" + (c.periodLabel || "近期") + (c.readingTitle ? " · 阅读称号：「" + c.readingTitle + "」" : ""),
      "阅读数据：累计 " + (c.durationLabel || "0分钟") + "，阅读 " + (c.totalReadingDays || 0) + " 天，最长连续 " + (c.longestStreakDays || 0) + " 天"
    ];
    if (c.chiefCompanion) lines.push("首席伴读名士：" + c.chiefCompanion);
    if (c.topBook) lines.push("批注最多之书：" + c.topBook + "（共写个人批注 " + (c.totalNotes || 0) + " 条）");
    if (c.personaSummary) lines.push("AI 阅读画像：" + c.personaSummary);
    if (c.companionLetter) lines.push("伴读赠言：" + c.companionLetter);
    if (c.forwardNote) lines.push("转发附言：" + c.forwardNote);
    return {
      role: msg && msg.isMe === false ? "assistant" : "user",
      content: lines.join("\n")
    };
  }

  function forwardReportToCharacter(targetChar, report, extra, insight, forwardNote) {
    if (!targetChar) return Promise.resolve({ ok: false, cancelled: true });
    var rawBaseId = targetChar.rawId !== undefined ? targetChar.rawId : targetChar.id;
    var tlPromise = global.ChatBranchTimelineEngine && typeof global.ChatBranchTimelineEngine.pickTimelineForChar === "function"
      ? Promise.resolve(global.ChatBranchTimelineEngine.pickTimelineForChar({ rawId: rawBaseId, id: rawBaseId, name: targetChar.name }))
      : Promise.resolve({ storageId: rawBaseId, branchId: "main", isBranch: false, timelineLabel: "主线" });

    return tlPromise.then(function (tl) {
      if (!tl) return { ok: false, cancelled: true };
      var isBranch = Boolean(tl.isBranch);
      var targetStorageId = isBranch ? String(tl.storageId) : rawBaseId;
      var cardMsg = buildReportCardMessage(report, extra, insight, forwardNote);
      var msgs = [cardMsg];
      var noteTxt = safeStr(forwardNote);
      if (noteTxt) {
        var now2 = Date.now() + 1;
        msgs.push({
          id: "fwd_rep_note_" + now2 + "_" + Math.random().toString(36).slice(2, 5),
          type: "text",
          isMe: true,
          sender: "user",
          timestamp: now2,
          time: cardMsg.time,
          text: noteTxt
        });
      }

      var chain = Promise.resolve();
      msgs.forEach(function (m) {
        chain = chain.then(function () {
          if (global.chatHistoryStore && typeof global.chatHistoryStore.saveMessage === "function") {
            return Promise.resolve(global.chatHistoryStore.saveMessage(targetStorageId, m)).catch(function () {});
          }
        });
      });

      return chain.then(function () {
        var previewText = noteTxt || cardMsg.text;
        try {
          if (typeof localStorage !== "undefined") {
            var hKey = "t8_chat_history_" + String(targetStorageId);
            var hist = JSON.parse(localStorage.getItem(hKey) || "[]");
            if (Array.isArray(hist)) {
              localStorage.setItem(hKey, JSON.stringify(hist.concat(msgs).slice(-120)));
            }
          }
        } catch (e) {}

        if (isBranch) {
          if (global.ChatBranchTimelineEngine && typeof global.ChatBranchTimelineEngine.updateBranchPreviewAfterForward === "function") {
            try { global.ChatBranchTimelineEngine.updateBranchPreviewAfterForward(rawBaseId, tl.branchId, previewText, cardMsg.timestamp); } catch (e) {}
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
              global.chatCharacterStore.save(Object.assign({}, targetChar.rawObj, { lastMessage: previewText, lastTime: cardMsg.time, timestamp: cardMsg.timestamp }));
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

        return { ok: true, targetName: targetChar.name, timelineLabel: tl.timelineLabel || (isBranch ? "支线" : "主线") };
      });
    });
  }

  // ---------------------------------------------------------------------------
  // 4. Hand-Drawn SVGs & React UI Components (0 Emoji)
  // ---------------------------------------------------------------------------
  function svgSpark(R, s) {
    return R.createElement("svg", { width: s || 14, height: s || 14, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.85, strokeLinecap: "round", strokeLinejoin: "round", style: { flexShrink: 0 } },
      R.createElement("path", { d: "M12 3l1.9 5.6L19.5 10.5l-5.6 1.9L12 18l-1.9-5.6L4.5 10.5l5.6-1.9Z" })
    );
  }
  function svgSend(R, s) {
    return R.createElement("svg", { width: s || 15, height: s || 15, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.85, strokeLinecap: "round", strokeLinejoin: "round", style: { flexShrink: 0 } },
      R.createElement("path", { d: "M22 2L11 13M22 2L15 22l-4-9-9-4Z" })
    );
  }

  function ReaderReportCardBubble(props) {
    var R = global.React;
    if (!R || !props || !props.msg) return null;
    var c = props.msg.content || {};
    var openState = R.useState(false);
    var detailOpen = openState[0];
    var setDetailOpen = openState[1];

    return R.createElement(
      R.Fragment,
      null,
      R.createElement(
        "div",
        {
          onClick: function (e) { e.stopPropagation(); setDetailOpen(true); },
          style: {
            width: "232px",
            backgroundColor: "#FDFBF6",
            border: "1px solid #E2D9C8",
            borderRadius: "14px",
            padding: "11px 12px",
            color: "#3F3A31",
            cursor: "pointer",
            boxShadow: "0 3px 10px rgba(48, 42, 32, 0.08)",
            textAlign: "left"
          }
        },
        R.createElement(
          "div",
          { style: { display: "flex", alignItems: "center", justifyContent: "space-between", fontSize: "11px", fontWeight: 700, color: "#8C6F4D", marginBottom: "6px" } },
          R.createElement("span", null, "读书报告 · " + (c.periodLabel || "近期")),
          R.createElement("span", { style: { fontSize: "10px", color: "#9C9280" } }, "详情 ›")
        ),
        c.readingTitle
          ? R.createElement("div", { style: { fontSize: "14px", fontWeight: 800, color: "#B8512A", marginBottom: "5px" } }, "「" + c.readingTitle + "」")
          : null,
        R.createElement("div", { style: { fontSize: "12px", color: "#544D41", lineHeight: 1.55 } }, "累计 " + (c.durationLabel || "0 分钟") + " · 连续 " + (c.longestStreakDays || 0) + " 天"),
        c.chiefCompanion
          ? R.createElement("div", { style: { fontSize: "11px", color: "#6E7F6B", marginTop: "4px", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } }, "首席伴读：" + c.chiefCompanion)
          : null
      ),
      detailOpen
        ? R.createElement(
            "div",
            {
              onClick: function () { setDetailOpen(false); },
              style: { position: "fixed", inset: 0, backgroundColor: "rgba(24,21,17,0.52)", zIndex: 100360, display: "flex", alignItems: "center", justifyContent: "center", padding: "18px" }
            },
            R.createElement(
              "div",
              {
                onClick: function (e) { e.stopPropagation(); },
                style: { width: "100%", maxWidth: "350px", maxHeight: "80vh", overflowY: "auto", backgroundColor: "#FDFBF6", borderRadius: "20px", border: "1.5px solid #DFD5C3", padding: "18px", color: "#3F3A31", display: "flex", flexDirection: "column", gap: "10px" }
              },
              R.createElement("div", { style: { display: "flex", justifyContent: "space-between", alignItems: "center" } },
                R.createElement("span", { style: { fontSize: "13px", fontWeight: 700, color: "#8C6F4D" } }, c.periodLabel || "读书总计报告"),
                R.createElement("button", { type: "button", onClick: function () { setDetailOpen(false); }, style: { border: "none", background: "#EFEADF", color: "#6A6254", width: "26px", height: "26px", borderRadius: "50%", cursor: "pointer", fontWeight: 700 } }, "×")
              ),
              c.readingTitle ? R.createElement("div", { style: { fontSize: "18px", fontWeight: 800, color: "#B8512A" } }, "「" + c.readingTitle + "」") : null,
              R.createElement("div", { style: { fontSize: "12.5px", color: "#544D41", lineHeight: 1.6 } }, "累计阅读 " + (c.durationLabel || "0 分钟") + "，共 " + (c.totalReadingDays || 0) + " 天（最长连续 " + (c.longestStreakDays || 0) + " 天）。" + (c.topBook ? "批注最多：" + c.topBook + "。" : "")),
              c.chiefCompanion ? R.createElement("div", { style: { fontSize: "12px", color: "#4F6B56", fontWeight: 600 } }, "首席伴读：" + c.chiefCompanion) : null,
              c.personaSummary ? R.createElement("div", { style: { padding: "10px 12px", borderRadius: "12px", backgroundColor: "#F6F2E8", fontSize: "12.5px", lineHeight: 1.65 } }, c.personaSummary) : null,
              c.companionLetter ? R.createElement("div", { style: { padding: "10px 12px", borderRadius: "12px", backgroundColor: "#FAF5EC", borderLeft: "3px solid #D6724B", fontSize: "12.5px", lineHeight: 1.65 } }, R.createElement("div", { style: { fontSize: "11px", color: "#8C7D6B", marginBottom: "4px" } }, (c.companionName || "伴读名士") + " 亲笔赠言"), c.companionLetter) : null
            )
          )
        : null
    );
  }

  function ReaderCompanionAndClockCards(props) {
    var R = global.React;
    if (!R || !props || !props.extra) return null;
    var ex = props.extra;
    var cardStyle = props.cardStyle || { backgroundColor: "#FFFFFF", borderRadius: "18px", border: "1px solid #ECE7DC", padding: "16px" };
    var chief = ex.companionStats && ex.companionStats.chiefCompanion;
    var clock = ex.clockStats || { hours: new Array(24).fill(0), maxMins: 0, peakLabel: "静待首次翻卷", latestNight: null };
    var mastery = ex.mastery || { bookmarkCount: 0, translatedParasCount: 0, clozeSolvedCount: 0 };

    return R.createElement(
      R.Fragment,
      null,
      // 1. Companion Affinity Card
      R.createElement(
        "div",
        { style: cardStyle },
        R.createElement("div", { style: { fontSize: "13.5px", fontWeight: 700, color: "#3A3730", marginBottom: "10px" } }, "伴读名士值"),
        !chief
          ? R.createElement("div", { style: { fontSize: "12px", color: "#968E80", textAlign: "center", padding: "10px 0" } }, "邀请传讯名士共读或转发书摘，即可点亮你的首席伴读")
          : R.createElement(
              "div",
              { style: { display: "flex", flexDirection: "column", gap: "8px" } },
              R.createElement(
                "div",
                { style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: "10px", padding: "10px 12px", borderRadius: "14px", backgroundColor: "#FAF7F0", border: "1px solid #EFE7D8" } },
                R.createElement(
                  "div",
                  null,
                  R.createElement("div", { style: { display: "flex", alignItems: "center", gap: "6px" } },
                    R.createElement("span", { style: { fontSize: "15px", fontWeight: 800, color: "#3A3730" } }, chief.name),
                    R.createElement("span", { style: { fontSize: "10.5px", fontWeight: 700, padding: "2px 7px", borderRadius: "999px", backgroundColor: "#F6E4DB", color: "#B8512A" } }, chief.tier)
                  ),
                  R.createElement("div", { style: { fontSize: "11px", color: "#7E776A", marginTop: "3px" } }, "陪读 " + Math.round(chief.durationSec / 60) + " 分钟 · 转发书摘 " + chief.shareCount + " 次")
                ),
                R.createElement(
                  "div",
                  { style: { textAlign: "right" } },
                  R.createElement("div", { style: { fontSize: "20px", fontWeight: 800, color: "#B8512A", fontVariantNumeric: "tabular-nums" } }, chief.score),
                  R.createElement("div", { style: { fontSize: "10px", color: "#8C8577" } }, "伴读值")
                )
              ),
              ex.companionStats.rankings.length > 1
                ? R.createElement(
                    "div",
                    { style: { display: "flex", flexWrap: "wrap", gap: "6px" } },
                    ex.companionStats.rankings.slice(1, 5).map(function (r) {
                      return R.createElement("span", { key: r.name, style: { fontSize: "11px", color: "#6E675B", backgroundColor: "#F5F2EB", padding: "3px 8px", borderRadius: "999px" } }, r.name + " · " + r.score);
                    })
                  )
                : null
            )
      ),
      // 2. 24h Reading Clock SVG Card
      R.createElement(
        "div",
        { style: cardStyle },
        R.createElement(
          "div",
          { style: { display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "8px" } },
          R.createElement("div", { style: { fontSize: "13.5px", fontWeight: 700, color: "#3A3730" } }, "24 小时秉烛时刻"),
          R.createElement("span", { style: { fontSize: "11px", color: "#B8512A", fontWeight: 600 } }, clock.peakLabel)
        ),
        R.createElement(
          "svg",
          { viewBox: "0 0 240 56", style: { width: "100%", height: "62px", display: "block" } },
          clock.hours.map(function (mins, hr) {
            var hPx = clock.maxMins > 0 ? Math.max(3, Math.round((mins / clock.maxMins) * 38)) : 3;
            var isPeak = hr === clock.peakHour && mins > 0;
            return R.createElement("rect", {
              key: hr,
              x: hr * 10 + 2,
              y: 42 - hPx,
              width: 6,
              height: hPx,
              rx: 2,
              fill: isPeak ? "#D6724B" : (mins > 0 ? "#8FA38E" : "#EAE5DA")
            });
          }),
          [0, 6, 12, 18, 23].map(function (mark) {
            return R.createElement("text", { key: mark, x: mark * 10 + 5, y: 54, fontSize: "7.5", textAnchor: "middle", fill: "#968E80" }, pad2(mark) + "h");
          })
        ),
        clock.latestNight
          ? R.createElement("div", { style: { fontSize: "11.5px", color: "#6F685B", marginTop: "6px" } }, "最晚阖卷：" + clock.latestNight.timeLabel + " 仍在读《" + clock.latestNight.bookTitle + "》")
          : null
      ),
      // 3. Cross-Feature Study Mastery
      R.createElement(
        "div",
        { style: Object.assign({}, cardStyle, { display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: "8px", textAlign: "center" }) },
        R.createElement("div", null, R.createElement("div", { style: { fontSize: "16px", fontWeight: 800, color: "#3A3730" } }, mastery.bookmarkCount), R.createElement("div", { style: { fontSize: "10.5px", color: "#8C8577", marginTop: "2px" } }, "折页书签")),
        R.createElement("div", null, R.createElement("div", { style: { fontSize: "16px", fontWeight: 800, color: "#4E6856" } }, mastery.clozeSolvedCount), R.createElement("div", { style: { fontSize: "10.5px", color: "#8C8577", marginTop: "2px" } }, "攻克挖空词")),
        R.createElement("div", null, R.createElement("div", { style: { fontSize: "16px", fontWeight: 800, color: "#B8512A" } }, mastery.translatedParasCount), R.createElement("div", { style: { fontSize: "10.5px", color: "#8C8577", marginTop: "2px" } }, "外语精译段"))
      )
    );
  }

  function ReaderAiInsightCard(props) {
    var R = global.React;
    if (!R || !props || !props.report) return null;

    var report = props.report;
    var extra = props.extra;
    var insight = props.insight;
    var onInsightChange = typeof props.onInsightChange === "function" ? props.onInsightChange : function () {};

    var busyState = R.useState(false);
    var busy = busyState[0];
    var setBusy = busyState[1];

    var errState = R.useState("");
    var errMsg = errState[0];
    var setErrMsg = errState[1];

    function handleGenerate() {
      if (busy) return;
      setBusy(true);
      setErrMsg("");
      generateAiReadingInsight(report, extra).then(function (rec) {
        setBusy(false);
        onInsightChange(rec);
      }).catch(function (err) {
        setBusy(false);
        setErrMsg(err && err.message ? err.message : "生成失败");
      });
    }

    return R.createElement(
      "div",
      {
        style: {
          backgroundColor: "#FFFDF9",
          borderRadius: "18px",
          border: "1.5px solid #E5D7C3",
          padding: "16px",
          boxShadow: "0 4px 16px rgba(120, 92, 60, 0.06)",
          display: "flex",
          flexDirection: "column",
          gap: "10px"
        }
      },
      R.createElement(
        "div",
        { style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px" } },
        R.createElement(
          "div",
          { style: { display: "flex", alignItems: "center", gap: "6px", fontSize: "13.5px", fontWeight: 700, color: "#5A4A36" } },
          svgSpark(R, 15),
          R.createElement("span", null, "AI 书斋深度评语")
        ),
        R.createElement(
          "button",
          {
            type: "button",
            disabled: busy,
            onClick: handleGenerate,
            style: {
              padding: "5px 11px",
              borderRadius: "999px",
              border: "none",
              backgroundColor: "#5E6756",
              color: "#FFFCF7",
              fontSize: "11.5px",
              fontWeight: 700,
              cursor: busy ? "default" : "pointer",
              opacity: busy ? 0.65 : 1
            }
          },
          busy ? "执笔推敲中..." : (insight ? "重新生成" : "生成 AI 评语")
        )
      ),
      errMsg ? R.createElement("div", { style: { fontSize: "11.5px", color: "#B84434" } }, errMsg) : null,
      !insight
        ? R.createElement("div", { style: { fontSize: "12px", color: "#8C8375", lineHeight: 1.6 } }, "结合你的真实阅读时长、秉烛时刻、批注金句与首席伴读名士人设，仅需 1 次请求生成微信读书式年度书斋画像与名士亲笔赠言。")
        : R.createElement(
            R.Fragment,
            null,
            R.createElement("div", { style: { fontSize: "19px", fontWeight: 800, color: "#B8512A", letterSpacing: "0.04em" } }, "「" + insight.readingTitle + "」"),
            R.createElement(
              "div",
              { style: { display: "flex", flexWrap: "wrap", gap: "6px" } },
              (insight.keywords || []).map(function (kw, idx) {
                return R.createElement("span", { key: idx, style: { fontSize: "11px", fontWeight: 600, padding: "3px 9px", borderRadius: "999px", backgroundColor: "#F4EDE1", color: "#6E5A42" } }, "# " + kw);
              })
            ),
            insight.personaSummary ? R.createElement("div", { style: { fontSize: "12.5px", lineHeight: 1.7, color: "#433E35" } }, insight.personaSummary) : null,
            insight.companionLetter
              ? R.createElement(
                  "div",
                  { style: { padding: "11px 12px", borderRadius: "12px", backgroundColor: "#FAF5EB", borderLeft: "3px solid #D6724B" } },
                  R.createElement("div", { style: { fontSize: "11px", fontWeight: 700, color: "#8C6F4D", marginBottom: "4px" } }, (insight.companionName || "首席伴读") + " · 亲笔赠言"),
                  R.createElement("div", { style: { fontSize: "12.5px", lineHeight: 1.65, color: "#3F3A31" } }, insight.companionLetter)
                )
              : null,
            insight.nextPeriodWish ? R.createElement("div", { style: { fontSize: "11.5px", color: "#7E776A", fontStyle: "italic" } }, "寄语：" + insight.nextPeriodWish) : null
          )
    );
  }

  function ReaderReportForwardButton(props) {
    var R = global.React;
    if (!R || !props || !props.report) return null;

    var openState = R.useState(false);
    var open = openState[0];
    var setOpen = openState[1];

    var charsState = R.useState([]);
    var chars = charsState[0];
    var setChars = charsState[1];

    var noteState = R.useState("");
    var fwdNote = noteState[0];
    var setFwdNote = noteState[1];

    var toastState = R.useState("");
    var toastMsg = toastState[0];
    var setToastMsg = toastState[1];

    R.useEffect(function () {
      if (!open) return;
      var loader = global.ReaderHighlightForwardEngine && typeof global.ReaderHighlightForwardEngine.loadSingleChatCharacters === "function"
        ? global.ReaderHighlightForwardEngine.loadSingleChatCharacters()
        : Promise.resolve([]);
      loader.then(setChars);
    }, [open]);

    function handleSend(ch) {
      forwardReportToCharacter(ch, props.report, props.extra, props.insight, fwdNote).then(function (res) {
        if (res && res.ok) {
          setOpen(false);
          setFwdNote("");
          setToastMsg("已转发读书报告给「" + res.targetName + "」（" + res.timelineLabel + "）");
          setTimeout(function () { setToastMsg(""); }, 2600);
        }
      });
    }

    return R.createElement(
      R.Fragment,
      null,
      R.createElement(
        "button",
        {
          type: "button",
          title: "转发读书报告给传讯名士",
          onClick: function () { setOpen(true); },
          style: { border: "none", background: "none", color: "#524D43", cursor: "pointer", padding: "4px", display: "inline-flex", alignItems: "center" }
        },
        svgSend(R, 18)
      ),
      open
        ? R.createElement(
            "div",
            {
              onClick: function () { setOpen(false); },
              style: { position: "fixed", inset: 0, backgroundColor: "rgba(24,21,17,0.5)", zIndex: 100370, display: "flex", alignItems: "center", justifyContent: "center", padding: "16px" }
            },
            R.createElement(
              "div",
              {
                onClick: function (e) { e.stopPropagation(); },
                style: { width: "100%", maxWidth: "340px", backgroundColor: "#FDFCF8", borderRadius: "20px", border: "1.5px solid #DFD6C5", padding: "16px", color: "#433E35", display: "flex", flexDirection: "column", gap: "10px", maxHeight: "76vh" }
              },
              R.createElement("div", { style: { display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: "14px", fontWeight: 700 } },
                R.createElement("span", null, "转发读书报告给名士"),
                R.createElement("button", { type: "button", onClick: function () { setOpen(false); }, style: { border: "none", background: "#EFEADF", width: "26px", height: "26px", borderRadius: "50%", cursor: "pointer" } }, "×")
              ),
              R.createElement("input", {
                type: "text",
                value: fwdNote,
                placeholder: "附上一句话（可选）",
                onChange: function (e) { setFwdNote(e.target.value); },
                style: { width: "100%", padding: "8px 10px", borderRadius: "10px", border: "1px solid #DFD6C5", fontSize: "12px", outline: "none" }
              }),
              R.createElement(
                "div",
                { style: { overflowY: "auto", maxHeight: "230px", display: "flex", flexDirection: "column", gap: "6px" } },
                chars.map(function (ch) {
                  return R.createElement(
                    "button",
                    {
                      key: ch.id,
                      type: "button",
                      onClick: function () { handleSend(ch); },
                      style: { width: "100%", display: "flex", alignItems: "center", gap: "10px", padding: "8px 10px", borderRadius: "12px", border: "1px solid #ECE5D8", backgroundColor: "#FFFFFF", cursor: "pointer", textAlign: "left" }
                    },
                    ch.avatarUrl
                      ? R.createElement("img", { src: ch.avatarUrl, alt: ch.name, style: { width: "30px", height: "30px", borderRadius: "50%", objectFit: "cover" } })
                      : R.createElement("div", { style: { width: "30px", height: "30px", borderRadius: "50%", backgroundColor: ch.avatarColor || "#8C9B84", color: "#FFF", display: "inline-flex", alignItems: "center", justifyContent: "center", fontSize: "12px", fontWeight: 700 } }, (ch.name || "名")[0]),
                    R.createElement("span", { style: { fontSize: "13px", fontWeight: 600, flex: 1 } }, ch.name),
                    R.createElement("span", { style: { fontSize: "11px", color: "#8A7E6B" } }, "发送 ›")
                  );
                })
              )
            )
          )
        : null,
      toastMsg
        ? R.createElement("div", { style: { position: "fixed", top: "60px", left: "50%", transform: "translateX(-50%)", zIndex: 100380, backgroundColor: "#2C2925", color: "#F7F3EA", borderRadius: "999px", padding: "7px 14px", fontSize: "12px", fontWeight: 600, whiteSpace: "nowrap" } }, toastMsg)
        : null
    );
  }

  global.ReaderReportCardBubble = ReaderReportCardBubble;
  global.formatReaderReportCardForLLM = formatReaderReportCardForLLM;
  global.ReaderReportAiEngine = {
    version: VERSION,
    CARD_TYPE: CARD_TYPE,
    computeCompanionStats: computeCompanionStats,
    computeCircadianStats: computeCircadianStats,
    loadStudyMasteryStats: loadStudyMasteryStats,
    loadCachedInsight: loadCachedInsight,
    saveCachedInsight: saveCachedInsight,
    parseInsightJSONSafe: parseInsightJSONSafe,
    generateAiReadingInsight: generateAiReadingInsight,
    buildReportCardMessage: buildReportCardMessage,
    formatReaderReportCardForLLM: formatReaderReportCardForLLM,
    forwardReportToCharacter: forwardReportToCharacter,
    ReaderReportCardBubble: ReaderReportCardBubble,
    ReaderCompanionAndClockCards: ReaderCompanionAndClockCards,
    ReaderAiInsightCard: ReaderAiInsightCard,
    ReaderReportForwardButton: ReaderReportForwardButton
  };
})(typeof window !== "undefined" ? window : globalThis);

