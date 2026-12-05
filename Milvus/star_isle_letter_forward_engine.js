/**
 * Milvus/star_isle_letter_forward_engine.js
 * 「星屿邮局 · 信匣多选往来书信 → 传讯私聊卡片转发」独立模块化引擎
 *
 * 架构红线：
 * 1. 核心逻辑、名士选择窗、极简标题卡片、星邮展信全貌浮层与 LLM 语境格式化 100% 独立封装
 * 2. 全程零 Emoji，零数据库版本升级，绝不自动触发 AI 回复
 * 3. 传讯气泡卡片仅展示标题与往来简况；点击展开完整多封往来书信全貌（含寄收人、邮戳、邮票、完整正文、随信小物与配图）
 * 4. 用户在传讯手动点击「触发 AI 回复」后，window.formatStarLetterForwardCardForLLM 将书信上下文注入主聊天管线
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(root);
  } else {
    var api = factory(root);
    root.StarIsleLetterForwardEngine = api;
    root.StarLetterForwardCardBubble = api.StarLetterForwardCardBubble;
    root.formatStarLetterForwardCardForLLM = api.formatStarLetterForwardCardForLLM;
  }
})(typeof window !== "undefined" ? window : globalThis, function (global) {
  "use strict";

  var PICKER_ID = "milvus-star-letter-fwd-picker";
  var DETAIL_ID = "milvus-star-letter-fwd-detail";
  var TOAST_ID = "milvus-star-letter-fwd-toast";

  function escHtml(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function safeJsonParse(raw, fallback) {
    try { return JSON.parse(raw); } catch (_) { return fallback; }
  }

  function nowTimeStr(ts) {
    var d = new Date(ts || Date.now());
    return String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
  }

  function formatDateShort(ts) {
    if (!ts) return "";
    var d = new Date(ts);
    if (isNaN(d.getTime())) return "";
    return (d.getMonth() + 1) + "月" + d.getDate() + "日 " +
      String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
  }

  function flashToast(text) {
    try {
      if (!global.document || !global.document.body || !text) return;
      var old = global.document.getElementById(TOAST_ID);
      if (old && old.parentNode) old.parentNode.removeChild(old);
      var el = global.document.createElement("div");
      el.id = TOAST_ID;
      el.textContent = text;
      el.style.cssText =
        "position:fixed;left:50%;top:max(18px,env(safe-area-inset-top));transform:translateX(-50%);" +
        "z-index:100160;background:rgba(30,27,46,0.95);color:#F7F1E3;padding:9px 16px;" +
        "border-radius:999px;font-size:12px;font-weight:600;letter-spacing:0.3px;" +
        "box-shadow:0 10px 28px rgba(0,0,0,0.34);border:1px solid rgba(212,175,112,0.48);" +
        "max-width:88vw;text-align:center;pointer-events:none;transition:opacity 0.3s ease;";
      global.document.body.appendChild(el);
      setTimeout(function () { el.style.opacity = "0"; }, 2600);
      setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 2950);
    } catch (_) {}
  }

  function compressLetterThumb(src, maxSide, quality) {
    return new Promise(function (resolve) {
      var s = String(src || "").trim();
      if (!s) { resolve(""); return; }
      if (s.indexOf("http://") === 0 || s.indexOf("https://") === 0 || s.indexOf("./") === 0 || s.indexOf("/") === 0) {
        resolve(s);
        return;
      }
      if (s.indexOf("data:image/") !== 0) { resolve(""); return; }
      if (typeof Image === "undefined" || typeof document === "undefined") {
        resolve(s.length <= 160000 ? s : "");
        return;
      }
      var img = new Image();
      img.onerror = function () { resolve(""); };
      img.onload = function () {
        try {
          var limit = maxSide || 280;
          var w = img.naturalWidth || img.width || limit;
          var h = img.naturalHeight || img.height || limit;
          if (w > limit || h > limit) {
            var r = Math.min(limit / w, limit / h);
            w = Math.max(1, Math.round(w * r));
            h = Math.max(1, Math.round(h * r));
          }
          var canvas = document.createElement("canvas");
          canvas.width = w;
          canvas.height = h;
          canvas.getContext("2d").drawImage(img, 0, 0, w, h);
          resolve(canvas.toDataURL("image/jpeg", quality || 0.74) || "");
        } catch (_) { resolve(""); }
      };
      img.src = s;
    });
  }

  async function loadMessengerCharacters() {
    var map = {};
    var order = [];

    function addChar(c) {
      if (!c || c.id === undefined || c.id === null) return;
      if (c.isGroup || c.type === "group" || String(c.id).indexOf("group_") === 0) return;
      var name = String(c.name || c.nickname || "").trim();
      if (!name) return;
      var k = String(c.id);
      if (!map[k]) {
        map[k] = {
          rawId: c.id,
          idStr: k,
          name: name,
          avatar: c.avatar || c.avatarId || "",
          rawObj: c
        };
        order.push(k);
      } else if (!map[k].avatar && (c.avatar || c.avatarId)) {
        map[k].avatar = c.avatar || c.avatarId;
      }
    }

    try {
      if (global.chatCharacterStore && typeof global.chatCharacterStore.getAll === "function") {
        var list = await global.chatCharacterStore.getAll();
        if (Array.isArray(list)) list.forEach(addChar);
      }
    } catch (_) {}
    try {
      var lsList = safeJsonParse((global.localStorage && global.localStorage.getItem("t8_chat_list")) || "[]", []);
      if (Array.isArray(lsList)) lsList.forEach(addChar);
    } catch (_) {}
    return order.map(function (k) { return map[k]; });
  }

  async function resolveAvatarSrc(avatar) {
    if (!avatar) return "";
    if (typeof avatar === "object") {
      return String(avatar.avatarData || avatar.data || avatar.url || avatar.src || "");
    }
    var s = String(avatar).trim();
    if (!s) return "";
    if (
      s.indexOf("data:image") === 0 ||
      s.indexOf("http://") === 0 ||
      s.indexOf("https://") === 0 ||
      s.indexOf("blob:") === 0 ||
      s.indexOf("/") === 0 ||
      s.indexOf("./") === 0 ||
      /\.(png|jpe?g|webp|gif|svg)(\?.*)?$/i.test(s)
    ) {
      return s;
    }
    try {
      if (typeof global.resolveAvatarUrl === "function") {
        var r = await global.resolveAvatarUrl(s, "");
        if (r) return r;
      }
    } catch (_) {}
    try {
      var store = global.avatarStore;
      if (store && typeof store.get === "function") {
        var item = await store.get(s);
        var u = item && (item.avatarData || item.data || item.url || "");
        if (u) return u;
      }
      if (store && typeof store.getAvatar === "function") {
        var r2 = await store.getAvatar(s);
        var u2 = typeof r2 === "string" ? r2 : (r2 && (r2.avatarData || r2.data || r2.url)) || "";
        if (u2) return u2;
      }
    } catch (_) {}
    return "";
  }

  // ==================== 1. 书信集打包与落盘 ====================

  async function normalizeLettersForForward(rawLetters) {
    var sorted = (Array.isArray(rawLetters) ? rawLetters : [])
      .filter(function (l) { return l && l.content; })
      .slice()
      .sort(function (a, b) { return (Number(a.createdAt) || 0) - (Number(b.createdAt) || 0); })
      .slice(0, 12);

    var out = [];
    var imgCount = 0;
    for (var i = 0; i < sorted.length; i++) {
      var l = sorted[i];
      var fromLabel = l.revealed && l.secretRealName
        ? (l.fromName ? l.fromName + "（" + l.secretRealName + "）" : l.secretRealName)
        : String(l.fromName || "匿名笔友");
      var thumb = "";
      if (l.image && imgCount < 3) {
        thumb = await compressLetterThumb(l.image, 280, 0.74);
        if (thumb) imgCount++;
      }
      out.push({
        id: String(l.id || ("sl_" + i)),
        fromName: fromLabel.slice(0, 28),
        toName: String(l.toName || "我").trim().slice(0, 24),
        postmark: String(l.postmark || "").trim().slice(0, 24),
        stampName: String(l.stampName || "").trim().slice(0, 16),
        keepsake: String(l.keepsake || "").trim().slice(0, 40),
        createdAt: Number(l.createdAt) || Date.now(),
        content: String(l.content || "").trim(),
        image: thumb
      });
    }
    return out;
  }

  async function buildStarLetterForwardMessage(opts) {
    var o = opts || {};
    var now = Date.now();
    var ownerName = String(o.ownerName || "我").trim().slice(0, 20);
    var partnerName = String(o.partnerName || "远方笔友").trim().slice(0, 28);
    var letters = await normalizeLettersForForward(o.letters);
    var keepsakeCount = letters.filter(function (x) { return Boolean(x.keepsake); }).length;
    var title = String(o.title || (ownerName + "与" + partnerName + "的星屿书信集")).trim().slice(0, 64);
    var summaryLine = "共 " + letters.length + " 封往来" + (keepsakeCount > 0 ? (" · 含 " + keepsakeCount + " 件随信小物") : "");
    var note = String(o.forwardNote || "").trim().slice(0, 160);

    return {
      id: "slf_" + now + "_" + Math.random().toString(36).slice(2, 6),
      type: "star_letter_forward_card",
      isMe: true,
      sender: "user",
      time: nowTimeStr(now),
      timestamp: now,
      text: "[星屿书信集] 《" + title + "》",
      content: {
        title: title,
        ownerName: ownerName,
        partnerName: partnerName,
        letterCount: letters.length,
        keepsakeCount: keepsakeCount,
        summaryLine: summaryLine,
        letters: letters,
        forwardNote: note
      }
    };
  }

  async function buildStarBottleForwardMessage(opts) {
    var o = opts || {};
    var b = o.bottle || {};
    var now = Date.now();
    var authorName = String(b.authorName || "星海旅人").trim().slice(0, 28);
    var isMine = b.authorType === "user";
    var sourceTag = o.isFished ? "打捞漂流瓶" : (isMine ? "投出漂流瓶" : "星海漂流瓶");
    var title = String(o.title || ("「" + authorName + "」的" + sourceTag)).trim().slice(0, 64);
    var echoes = (Array.isArray(b.echoes) ? b.echoes : [])
      .filter(function (ec) { return ec && ec.text; })
      .slice(0, 40)
      .map(function (ec) {
        return {
          author: String(ec.author || "旅人").trim().slice(0, 24),
          authorType: String(ec.authorType || ""),
          text: String(ec.text || "").trim().slice(0, 300),
          time: Number(ec.time) || 0
        };
      });
    var rethrowCount = Math.max(0, Math.round(Number(b.rethrowCount) || 0));
    var summaryParts = [sourceTag, "含 " + echoes.length + " 条回声"];
    if (rethrowCount > 0) summaryParts.push("重投 " + rethrowCount + " 次");
    var summaryLine = summaryParts.join(" · ");
    var thumb = b.image ? await compressLetterThumb(b.image, 280, 0.74) : "";
    var vr = (b.viewerReaction && b.viewerReaction.action)
      ? {
          viewerName: String(b.viewerReaction.viewerName || "").trim().slice(0, 20),
          action: String(b.viewerReaction.action || "").trim().slice(0, 20),
          thought: String(b.viewerReaction.thought || "").trim().slice(0, 200)
        }
      : null;
    var note = String(o.forwardNote || "").trim().slice(0, 160);

    return {
      id: "slf_b_" + now + "_" + Math.random().toString(36).slice(2, 6),
      type: "star_letter_forward_card",
      isMe: true,
      sender: "user",
      time: nowTimeStr(now),
      timestamp: now,
      text: "[星海漂流瓶] 《" + title + "》",
      content: {
        subType: "sea_bottle",
        title: title,
        sourceTag: sourceTag,
        summaryLine: summaryLine,
        bottle: {
          id: String(b.id || ""),
          authorName: authorName,
          authorType: String(b.authorType || ""),
          content: String(b.content || "").trim(),
          createdAt: Number(b.createdAt) || now,
          rethrowCount: rethrowCount,
          echoes: echoes,
          viewerReaction: vr,
          image: thumb
        },
        forwardNote: note
      }
    };
  }

  async function sendStarLetterCardToCharacter(charItem, cardMsg, timelineOpt) {
    if (!charItem || !cardMsg) throw new Error("缺少转发目标或书信卡片");
    var chStore = global.chatHistoryStore;
    if (!chStore || (typeof chStore.saveMessage !== "function" && typeof chStore.saveMessages !== "function")) {
      throw new Error("未检测到传讯消息存储模块");
    }

    var baseId = charItem.rawId !== undefined ? charItem.rawId : charItem.idStr;
    var tl = timelineOpt && timelineOpt.storageId ? timelineOpt : { storageId: baseId, branchId: "main", isBranch: false, timelineLabel: "主线" };
    var targetId = tl.storageId;
    var targetName = charItem.name || "名士";
    var now = cardMsg.timestamp || Date.now();
    var timeStr = cardMsg.time || nowTimeStr(now);

    var msgsToSave = [cardMsg];
    var note = String((cardMsg.content && cardMsg.content.forwardNote) || "").trim();
    if (note) {
      msgsToSave.push({
        id: "slf_note_" + (now + 1) + "_" + Math.random().toString(36).slice(2, 5),
        type: "text",
        isMe: true,
        sender: "user",
        time: timeStr,
        timestamp: now + 1,
        text: note
      });
    }

    if (typeof chStore.saveMessage === "function") {
      for (var i = 0; i < msgsToSave.length; i++) {
        await chStore.saveMessage(targetId, msgsToSave[i]);
      }
    } else {
      var prevRes = typeof chStore.getMessages === "function" ? await chStore.getMessages(targetId, 1, 500) : null;
      var prevList = (prevRes && Array.isArray(prevRes.messages)) ? prevRes.messages : [];
      await chStore.saveMessages(targetId, prevList.concat(msgsToSave));
    }

    var previewText = cardMsg.text || "[星屿书信集]";
    if (tl.isBranch) {
      if (global.ChatBranchTimelineEngine && typeof global.ChatBranchTimelineEngine.updateBranchPreviewAfterForward === "function") {
        await global.ChatBranchTimelineEngine.updateBranchPreviewAfterForward(baseId, tl.branchId, previewText, now);
      }
    } else {
      try {
        var lsHistKey = "t8_chat_history_" + targetId;
        var rawHist = global.localStorage && global.localStorage.getItem(lsHistKey);
        if (rawHist) {
          var histArr = safeJsonParse(rawHist, null);
          if (Array.isArray(histArr)) {
            for (var j = 0; j < msgsToSave.length; j++) histArr.push(msgsToSave[j]);
            global.localStorage.setItem(lsHistKey, JSON.stringify(histArr));
          }
        }
      } catch (_) {}

      try {
        var listRaw = global.localStorage && global.localStorage.getItem("t8_chat_list");
        if (listRaw) {
          var list = safeJsonParse(listRaw, null);
          if (Array.isArray(list)) {
            var nextList = list.map(function (c) {
              return c && String(c.id) === String(targetId)
                ? Object.assign({}, c, { lastMessage: previewText, lastTime: timeStr, time: timeStr, updatedAt: now })
                : c;
            });
            global.localStorage.setItem("t8_chat_list", JSON.stringify(nextList));
          }
        }
      } catch (_) {}

      try {
        if (charItem.rawObj && global.chatCharacterStore && typeof global.chatCharacterStore.save === "function") {
          charItem.rawObj.lastMessage = previewText;
          charItem.rawObj.lastTime = timeStr;
          charItem.rawObj.time = timeStr;
          charItem.rawObj.updatedAt = now;
          await global.chatCharacterStore.save(charItem.rawObj);
        }
      } catch (_) {}
    }

    if (typeof global.dispatchEvent === "function" && typeof global.CustomEvent === "function") {
      global.dispatchEvent(new global.CustomEvent("reloadChats"));
      global.dispatchEvent(new global.CustomEvent("milvus-forum-share-sent", { detail: { charId: String(targetId), msg: cardMsg } }));
      global.dispatchEvent(new global.CustomEvent("chatHistoryUpdated", { detail: { chatId: String(targetId) } }));
      global.dispatchEvent(new global.CustomEvent("milvus-chat-updated", { detail: { charId: String(targetId), msg: cardMsg } }));
      global.dispatchEvent(new global.CustomEvent("t8-chat-updated", { detail: { charId: String(targetId), msg: cardMsg } }));
    }

    return { ok: true, charId: String(targetId), charName: targetName, timelineLabel: tl.timelineLabel, msgId: cardMsg.id };
  }

  // ==================== 2. LLM 语境格式化器 ====================

  function formatStarLetterForwardCardForLLM(msg, chatData) {
    var c = (msg && msg.content && typeof msg.content === "object") ? msg.content : {};
    var role = msg && msg.isMe ? "user" : "assistant";
    var targetCharName = String((chatData && chatData.name) || "").trim();

    if (c.subType === "sea_bottle") {
      var b = (c.bottle && typeof c.bottle === "object") ? c.bottle : {};
      var echoes = Array.isArray(b.echoes) ? b.echoes.slice(0, 25) : [];
      var echoText = echoes.length > 0
        ? echoes.map(function (ec, idx) {
            return (idx + 1) + ". " + (ec.author || "旅人") + "：" + String(ec.text || "").slice(0, 140);
          }).join("\n")
        : "（暂无瓶中回声）";
      var vrLine = (b.viewerReaction && b.viewerReaction.action)
        ? ("\n批注态度：" + (b.viewerReaction.viewerName || "") + "「" + b.viewerReaction.action + "」" + (b.viewerReaction.thought ? " — " + b.viewerReaction.thought : ""))
        : "";
      var bottlePrompt = [
        "【对方从「星屿 · 星海」转发了一张漂流瓶卡片给你】",
        "标题：《" + String(c.title || "星海漂流瓶") + "》（" + String(c.summaryLine || "星海漂流瓶") + "）",
        "投瓶人：" + String(b.authorName || "星海旅人"),
        "--- 瓶中正文 ---",
        String(b.content || "（正文为空）").slice(0, 1800) + vrLine,
        "--- 瓶中回声（共 " + echoes.length + " 条） ---",
        echoText,
        "--- 结束 ---",
        "请严格结合" + (targetCharName ? "你（" + targetCharName + "）" : "你") + "自身的角色设定（姓名/ID、MBTI 性格类型、星座、语言风格、性格特点、个人背景）、用户在设置-身份配置库中选择的设定、设置-世界书设置中开启的世界书条目、以上漂流瓶内容与回声以及你们在传讯中的聊天上下文，像真的拆开看完了这只漂流瓶一样自然回应。"
      ].join("\n");
      return { role: role, content: bottlePrompt };
    }

    var letters = Array.isArray(c.letters) ? c.letters : [];

    var blocks = [];
    var budget = 3000;
    var used = 0;
    for (var i = 0; i < Math.min(letters.length, 10); i++) {
      var l = letters[i];
      var header = "【第 " + (i + 1) + " 封】" + (l.fromName || "寄信人") + " → " + (l.toName || "收信人") +
        (l.postmark ? " ｜ 驿站：" + l.postmark : "") +
        (l.stampName ? " ｜ 邮票：" + l.stampName : "") +
        (l.keepsake ? " ｜ 随信小物：" + l.keepsake : "");
      var body = String(l.content || "");
      var remain = budget - used - header.length - 12;
      if (remain <= 60) {
        blocks.push("……（其余 " + (letters.length - i) + " 封略）");
        break;
      }
      if (body.length > remain) body = body.slice(0, remain) + "…";
      var block = header + "\n" + body;
      blocks.push(block);
      used += block.length;
    }

    var prompt = [
      "【对方从「星屿邮局 · 信匣」转发了一组往来书信卡片给你】",
      "书信集标题：《" + String(c.title || "星屿书信集") + "》（" + String(c.summaryLine || ("共 " + letters.length + " 封")) + "）",
      "--- 书信往来全文 ---",
      blocks.length > 0 ? blocks.join("\n\n") : "（暂无正文）",
      "--- 结束 ---",
      "请严格结合" + (targetCharName ? "你（" + targetCharName + "）" : "你") + "自身的角色设定（姓名/ID、MBTI 性格类型、星座、语言风格、性格特点、个人背景）、用户在设置-身份配置库中选择的设定、设置-世界书设置中开启的世界书条目、以上书信往来内容以及你们在传讯中的聊天上下文，像亲手拆开读完了这些书信一样自然回应。"
    ].join("\n");

    return { role: role, content: prompt };
  }

  // ==================== 3. 点击卡片展开全貌浮层 ====================

  function openLetterForwardDetailModal(cardContent) {
    if (typeof document === "undefined" || !cardContent) return;
    var old = document.getElementById(DETAIL_ID);
    if (old && old.parentNode) old.parentNode.removeChild(old);

    var isBottle = cardContent.subType === "sea_bottle";
    if (isBottle) {
      var b = (cardContent.bottle && typeof cardContent.bottle === "object") ? cardContent.bottle : {};
      var echoes = Array.isArray(b.echoes) ? b.echoes : [];
      var echoHtml = echoes.length === 0
        ? '<div style="font-size:12px;color:#8D7E6E;text-align:center;padding:12px 0;">暂无瓶中回声</div>'
        : echoes.map(function (ec) {
            return (
              '<div style="padding:9px 11px;border-radius:10px;background:#FFFDF8;border:1px solid #DFE6EA;margin-bottom:8px;">' +
                '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;">' +
                  '<span style="font-size:12px;font-weight:700;color:#2E4E5E;">' + escHtml(ec.author || "旅人") + "</span>" +
                  '<span style="font-size:10.5px;color:#8D99A2;">' + escHtml(formatDateShort(ec.time)) + "</span>" +
                "</div>" +
                '<div style="font-size:12.5px;color:#2C363E;line-height:1.6;word-break:break-word;">' + escHtml(ec.text || "") + "</div>" +
              "</div>"
            );
          }).join("");

      var vrHtml = (b.viewerReaction && b.viewerReaction.action)
        ? '<div style="margin-top:10px;padding:8px 10px;border-radius:10px;background:rgba(46,78,94,0.08);border:1px solid rgba(46,78,94,0.2);font-size:12px;color:#2E4E5E;">' +
            '<strong>' + escHtml(b.viewerReaction.viewerName || "观者") + "的态度：" + escHtml(b.viewerReaction.action) + "</strong>" +
            (b.viewerReaction.thought ? '<div style="margin-top:4px;color:#3D4C56;">' + escHtml(b.viewerReaction.thought) + "</div>" : "") +
          "</div>"
        : "";

      var bMask = document.createElement("div");
      bMask.id = DETAIL_ID;
      bMask.style.cssText =
        "position:fixed;inset:0;z-index:100145;background:rgba(12,20,30,0.72);backdrop-filter:blur(6px);" +
        "display:flex;align-items:center;justify-content:center;padding:16px;box-sizing:border-box;" +
        "font-family:'Noto Serif SC','Songti SC',-apple-system,sans-serif;";
      bMask.innerHTML =
        '<div style="width:min(92vw,404px);max-height:84vh;border-radius:16px;overflow:hidden;display:flex;flex-direction:column;' +
        'background:#F5F8FA;border:1.5px solid #9CB6C4;box-shadow:0 22px 54px rgba(0,0,0,0.48);">' +
          '<div style="padding:14px 16px;border-bottom:1px solid #DCE5EA;display:flex;justify-content:space-between;align-items:flex-start;gap:10px;background:linear-gradient(135deg,#1A2E3F 0%,#264559 100%);color:#F4F9FC;">' +
            '<div style="min-width:0;">' +
              '<div style="display:inline-block;font-size:10.5px;font-weight:700;color:#9AD7EA;background:rgba(154,215,234,0.16);padding:2px 8px;border-radius:999px;margin-bottom:5px;">星屿星海 · 漂流瓶</div>' +
              '<div style="font-size:15px;font-weight:800;line-height:1.4;">' + escHtml(cardContent.title || "星海漂流瓶") + "</div>" +
              '<div style="font-size:11px;color:#C2DCE8;margin-top:3px;">' + escHtml(cardContent.summaryLine || "") + "</div>" +
            "</div>" +
            '<button type="button" id="slf-detail-close" style="border:1px solid rgba(154,215,234,0.45);background:rgba(255,255,255,0.1);color:#F4F9FC;border-radius:999px;padding:4px 11px;font-size:11.5px;cursor:pointer;flex-shrink:0;">收起</button>' +
          "</div>" +
          '<div style="padding:14px 16px 18px;overflow-y:auto;flex:1;background:#EEF3F6;">' +
            '<div style="background:#FFFFFF;border:1px solid #DCE5EA;border-radius:12px;padding:13px 14px;">' +
              '<div style="display:flex;justify-content:space-between;font-size:11px;color:#788B96;margin-bottom:7px;">' +
                '<span>投瓶人：<strong>' + escHtml(b.authorName || "星海旅人") + "</strong></span>" +
                '<span>' + escHtml(formatDateShort(b.createdAt)) + "</span>" +
              "</div>" +
              '<div style="font-size:13px;line-height:1.78;color:#22303A;white-space:pre-wrap;word-break:break-word;">' + escHtml(b.content || "（暂无内容）") + "</div>" +
              vrHtml +
              (b.image ? '<div style="margin-top:10px;"><img src="' + escHtml(b.image) + '" alt="瓶中配图" style="max-width:100%;max-height:200px;border-radius:8px;display:block;border:1px solid #DCE5EA;"/></div>' : "") +
            "</div>" +
            '<div style="margin-top:14px;margin-bottom:8px;font-size:12px;font-weight:800;color:#355161;display:flex;justify-content:space-between;">' +
              '<span>瓶中回声</span><span style="font-weight:500;color:#788B96;">共 ' + echoes.length + " 条</span>" +
            "</div>" +
            echoHtml +
          "</div>" +
        "</div>";
      document.body.appendChild(bMask);
      bMask.addEventListener("click", function (ev) { if (ev.target === bMask) bMask.remove(); });
      var bClose = bMask.querySelector("#slf-detail-close");
      if (bClose) bClose.addEventListener("click", function () { bMask.remove(); });
      return;
    }

    var letters = Array.isArray(cardContent.letters) ? cardContent.letters : [];
    var cardsHtml = letters.length === 0
      ? '<div style="text-align:center;padding:28px 12px;color:#8D7C6B;font-size:12.5px;">暂无书信内容</div>'
      : letters.map(function (l, idx) {
          var metaTags = [
            l.postmark ? ("驿站：" + l.postmark) : "",
            l.stampName ? ("邮票：" + l.stampName) : "",
            formatDateShort(l.createdAt)
          ].filter(Boolean).join(" · ");
          return (
            '<div style="background:#FFFDF7;border:1px solid #E3D6BE;border-radius:12px;padding:13px 14px;margin-bottom:11px;box-shadow:0 3px 10px rgba(40,28,16,0.06);">' +
              '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding-bottom:7px;border-bottom:1px dashed #DFD2BA;margin-bottom:8px;">' +
                '<div style="font-size:12px;font-weight:800;color:#473425;">' +
                  '<span style="display:inline-block;padding:1px 7px;border-radius:999px;background:rgba(130,96,54,0.12);color:#7E582C;font-size:10.5px;margin-right:6px;">第 ' + (idx + 1) + ' 封</span>' +
                  escHtml(l.fromName) + " → " + escHtml(l.toName) +
                "</div>" +
              "</div>" +
              (metaTags ? '<div style="font-size:10.5px;color:#8F7E6B;margin-bottom:8px;">' + escHtml(metaTags) + "</div>" : "") +
              '<div style="font-size:13px;line-height:1.78;color:#33261C;white-space:pre-wrap;word-break:break-word;">' + escHtml(l.content) + "</div>" +
              (l.keepsake
                ? '<div style="margin-top:9px;padding:6px 9px;border-radius:8px;background:rgba(166,120,66,0.09);border:1px solid rgba(166,120,66,0.22);font-size:11.5px;color:#724E24;">随信附赠小物：<strong>' + escHtml(l.keepsake) + "</strong></div>"
                : "") +
              (l.image
                ? '<div style="margin-top:9px;"><img src="' + escHtml(l.image) + '" alt="书信配图" style="max-width:100%;max-height:200px;border-radius:8px;display:block;border:1px solid rgba(130,104,74,0.2);"/></div>'
                : "") +
            "</div>"
          );
        }).join("");

    var mask = document.createElement("div");
    mask.id = DETAIL_ID;
    mask.style.cssText =
      "position:fixed;inset:0;z-index:100145;background:rgba(16,14,26,0.72);backdrop-filter:blur(6px);" +
      "display:flex;align-items:center;justify-content:center;padding:16px;box-sizing:border-box;" +
      "font-family:'Noto Serif SC','Songti SC',-apple-system,sans-serif;";

    mask.innerHTML =
      '<div style="width:min(92vw,404px);max-height:84vh;border-radius:16px;overflow:hidden;display:flex;flex-direction:column;' +
      'background:#FAF4E8;border:1.5px solid #C8B28E;box-shadow:0 22px 54px rgba(0,0,0,0.48);">' +
        '<div style="padding:14px 16px;border-bottom:1px solid #E6DAC4;display:flex;justify-content:space-between;align-items:flex-start;gap:10px;background:linear-gradient(135deg,#27243D 0%,#352F52 100%);color:#FAF4E8;">' +
          '<div style="min-width:0;">' +
            '<div style="display:inline-block;font-size:10.5px;font-weight:700;color:#E7C88B;background:rgba(231,200,139,0.16);padding:2px 8px;border-radius:999px;margin-bottom:5px;">星屿邮局 · 书信往来</div>' +
            '<div style="font-size:15px;font-weight:800;line-height:1.4;">' + escHtml(cardContent.title || "星屿书信集") + "</div>" +
            '<div style="font-size:11px;color:#CFC7DF;margin-top:3px;">' + escHtml(cardContent.summaryLine || ("共 " + letters.length + " 封往来")) + "</div>" +
          "</div>" +
          '<button type="button" id="slf-detail-close" style="border:1px solid rgba(231,200,139,0.45);background:rgba(255,255,255,0.1);color:#FAF4E8;border-radius:999px;padding:4px 11px;font-size:11.5px;cursor:pointer;flex-shrink:0;">收起</button>' +
        "</div>" +
        '<div style="padding:14px 14px 18px;overflow-y:auto;flex:1;background:#F4ECE0;">' + cardsHtml + "</div>" +
      "</div>";

    document.body.appendChild(mask);
    mask.addEventListener("click", function (ev) { if (ev.target === mask) mask.remove(); });
    var closeBtn = mask.querySelector("#slf-detail-close");
    if (closeBtn) closeBtn.addEventListener("click", function () { mask.remove(); });
  }

  // ==================== 4. 宿主名士转发选择弹窗 ====================

  async function openLetterForwardPicker(opts) {
    if (typeof document === "undefined") return { ok: false, reason: "no_dom" };
    var o = opts || {};
    var letters = Array.isArray(o.letters) ? o.letters.filter(function (l) { return l && l.content; }) : [];
    if (letters.length === 0) {
      flashToast("请先勾选至少一封已拆封的往来书信");
      return { ok: false, reason: "empty" };
    }

    var old = document.getElementById(PICKER_ID);
    if (old && old.parentNode) old.parentNode.removeChild(old);

    var ownerName = String(o.ownerName || "我").trim();
    var partnerName = String(o.partnerName || "远方笔友").trim();
    var title = String(o.title || (ownerName + "与" + partnerName + "的星屿书信集")).trim();
    var keepsakeCount = letters.filter(function (l) { return Boolean(l.keepsake); }).length;
    var summaryLine = "共 " + letters.length + " 封往来" + (keepsakeCount > 0 ? (" · 含 " + keepsakeCount + " 件随信小物") : "");

    var chars = await loadMessengerCharacters();

    return await new Promise(function (resolve) {
      var settled = false;
      function finish(res) {
        if (!settled) { settled = true; resolve(res); }
      }

      var mask = document.createElement("div");
      mask.id = PICKER_ID;
      mask.style.cssText =
        "position:fixed;inset:0;z-index:100140;background:rgba(16,14,26,0.72);backdrop-filter:blur(6px);" +
        "display:flex;align-items:center;justify-content:center;padding:16px;box-sizing:border-box;" +
        "font-family:'Noto Serif SC','Songti SC',-apple-system,sans-serif;";

      mask.innerHTML =
        '<div style="width:min(92vw,386px);max-height:84vh;background:#FBF7F0;border:1.5px solid #C8B28E;border-radius:18px;' +
        'box-shadow:0 22px 54px rgba(0,0,0,0.48);display:flex;flex-direction:column;overflow:hidden;">' +
          '<div style="padding:14px 16px 12px;border-bottom:1px solid #EAE0CF;display:flex;justify-content:space-between;align-items:center;">' +
            '<div>' +
              '<div style="font-size:15px;font-weight:800;color:#2D231B;">将星屿书信转发至传讯</div>' +
              '<div style="font-size:11px;color:#8D7C6B;margin-top:2px;">仅投递卡片至聊天主线，点击触发 AI 回复后对方才会回应</div>' +
            "</div>" +
            '<button type="button" id="slf-fwd-close" style="border:1px solid #D7CBB8;background:#FFFDF9;color:#5C4A3A;border-radius:999px;padding:4px 10px;font-size:11.5px;cursor:pointer;">取消</button>' +
          "</div>" +
          '<div style="padding:10px 14px 0;">' +
            '<div style="background:linear-gradient(135deg,#28243E 0%,#363053 100%);color:#FAF4E8;border-radius:11px;padding:10px 12px;border:1px solid rgba(231,200,139,0.38);">' +
              '<div style="font-size:10.5px;color:#E7C88B;font-weight:700;">星屿邮局 · ' + escHtml(summaryLine) + "</div>" +
              '<div style="font-size:13.5px;font-weight:800;margin-top:3px;line-height:1.4;">' + escHtml(title) + "</div>" +
            "</div>" +
            '<input id="slf-fwd-search" type="text" placeholder="搜索传讯中的名士…" style="width:100%;box-sizing:border-box;margin-top:9px;padding:7px 11px;border-radius:10px;border:1px solid #DDD1BE;background:#FFFFFF;font-size:12px;color:#2E2118;outline:none;"/>' +
            '<input id="slf-fwd-note" type="text" placeholder="附带一句留言（可选，随卡片一起发出）…" maxlength="120" style="width:100%;box-sizing:border-box;margin-top:7px;padding:7px 11px;border-radius:10px;border:1px solid #DDD1BE;background:#FFFFFF;font-size:12px;color:#2E2118;outline:none;"/>' +
          "</div>" +
          '<div id="slf-fwd-list" style="padding:10px 14px 14px;overflow-y:auto;flex:1;display:grid;gap:7px;"></div>' +
        "</div>";

      document.body.appendChild(mask);
      mask.addEventListener("click", function (ev) { if (ev.target === mask) { mask.remove(); finish({ ok: false, cancelled: true }); } });
      mask.querySelector("#slf-fwd-close").addEventListener("click", function () { mask.remove(); finish({ ok: false, cancelled: true }); });

      var listBox = mask.querySelector("#slf-fwd-list");
      var searchInp = mask.querySelector("#slf-fwd-search");
      var noteInp = mask.querySelector("#slf-fwd-note");
      var sending = false;

      function renderList(filterText) {
        var q = String(filterText || "").trim().toLowerCase();
        var hit = chars.filter(function (c) { return !q || c.name.toLowerCase().indexOf(q) >= 0; });
        if (hit.length === 0) {
          listBox.innerHTML = '<div style="text-align:center;padding:24px 8px;font-size:12px;color:#8E7D6C;">' +
            (chars.length === 0 ? "传讯中暂未添加名士，请先前往传讯添加好友。" : "未找到匹配的名士") + "</div>";
          return;
        }
        listBox.innerHTML = hit.map(function (c) {
          return (
            '<button type="button" data-char-id="' + escHtml(c.idStr) + '" style="display:flex;align-items:center;justify-content:space-between;gap:10px;padding:8px 10px;border-radius:12px;border:1px solid #E7DCCB;background:#FFFFFF;cursor:pointer;text-align:left;width:100%;box-sizing:border-box;">' +
              '<div style="display:flex;align-items:center;gap:10px;min-width:0;">' +
                '<div data-av-slot="' + escHtml(c.idStr) + '" style="width:36px;height:36px;border-radius:50%;background:linear-gradient(135deg,#433B6B,#2D2849);color:#F7EBD3;font-size:14px;font-weight:700;display:flex;align-items:center;justify-content:center;flex-shrink:0;overflow:hidden;">' + escHtml(c.name.slice(0, 1)) + "</div>" +
                '<div style="font-size:13px;font-weight:700;color:#33261C;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">' + escHtml(c.name) + "</div>" +
              "</div>" +
              '<span style="font-size:11px;font-weight:700;color:#433B6B;padding:3px 10px;border-radius:999px;background:rgba(67,59,107,0.11);flex-shrink:0;">发送书信卡</span>' +
            "</button>"
          );
        }).join("");

        hit.forEach(function (c) {
          if (c.avatar) {
            resolveAvatarSrc(c.avatar).then(function (src) {
              if (!src) return;
              var slot = listBox.querySelector('[data-av-slot="' + c.idStr.replace(/"/g, '\\"') + '"]');
              if (slot) {
                slot.innerHTML = '<img src="' + escHtml(src) + '" alt="' + escHtml(c.name) + '" style="width:36px;height:36px;object-fit:cover;display:block;"/>';
              }
            });
          }
          var btn = listBox.querySelector('button[data-char-id="' + c.idStr.replace(/"/g, '\\"') + '"]');
          if (btn) {
            btn.addEventListener("click", async function () {
              if (sending) return;
              sending = true;
              var note = noteInp ? noteInp.value : "";
              try {
                var tl = (global.ChatBranchTimelineEngine && typeof global.ChatBranchTimelineEngine.pickTimelineForChar === "function")
                  ? await global.ChatBranchTimelineEngine.pickTimelineForChar(c)
                  : null;
                if (tl === null && global.ChatBranchTimelineEngine) { sending = false; return; }
                var cardMsg = await buildStarLetterForwardMessage({
                  ownerName: ownerName,
                  partnerName: partnerName,
                  title: title,
                  letters: letters,
                  forwardNote: note
                });
                var sentRes = await sendStarLetterCardToCharacter(c, cardMsg, tl);
                mask.remove();
                flashToast("已将书信集转发至「" + c.name + "」" + (sentRes && sentRes.timelineLabel ? "（" + sentRes.timelineLabel + "）" : ""));
                finish(sentRes);
              } catch (err) {
                sending = false;
                flashToast("转发失败：" + ((err && err.message) || err));
              }
            });
          }
        });
      }

      renderList("");
      if (searchInp) {
        searchInp.addEventListener("input", function (e) { renderList(e.target.value); });
      }
    });
  }

  async function openBottleForwardPicker(opts) {
    if (typeof document === "undefined") return { ok: false, reason: "no_dom" };
    var o = opts || {};
    var b = o.bottle || null;
    if (!b || !b.content) {
      flashToast("漂流瓶内容为空，无法转发");
      return { ok: false, reason: "empty" };
    }
    var old = document.getElementById(PICKER_ID);
    if (old && old.parentNode) old.parentNode.removeChild(old);

    var authorName = String(b.authorName || "星海旅人").trim();
    var sourceTag = o.isFished ? "打捞漂流瓶" : (b.authorType === "user" ? "投出漂流瓶" : "星海漂流瓶");
    var title = "「" + authorName + "」的" + sourceTag;
    var echoLen = Array.isArray(b.echoes) ? b.echoes.length : 0;
    var summaryLine = sourceTag + " · 含 " + echoLen + " 条回声";
    var chars = await loadMessengerCharacters();

    return await new Promise(function (resolve) {
      var settled = false;
      function finish(res) { if (!settled) { settled = true; resolve(res); } }

      var mask = document.createElement("div");
      mask.id = PICKER_ID;
      mask.style.cssText =
        "position:fixed;inset:0;z-index:100140;background:rgba(12,20,30,0.72);backdrop-filter:blur(6px);" +
        "display:flex;align-items:center;justify-content:center;padding:16px;box-sizing:border-box;" +
        "font-family:'Noto Serif SC','Songti SC',-apple-system,sans-serif;";

      mask.innerHTML =
        '<div style="width:min(92vw,386px);max-height:84vh;background:#F7FAFC;border:1.5px solid #9CB6C4;border-radius:18px;' +
        'box-shadow:0 22px 54px rgba(0,0,0,0.48);display:flex;flex-direction:column;overflow:hidden;">' +
          '<div style="padding:14px 16px 12px;border-bottom:1px solid #DCE5EA;display:flex;justify-content:space-between;align-items:center;">' +
            '<div>' +
              '<div style="font-size:15px;font-weight:800;color:#1F3342;">将星海漂流瓶转发至传讯</div>' +
              '<div style="font-size:11px;color:#6E828E;margin-top:2px;">仅投递卡片至聊天主线，点击触发 AI 回复后对方才会回应</div>' +
            "</div>" +
            '<button type="button" id="slf-fwd-close" style="border:1px solid #C5D4DC;background:#FFFFFF;color:#3E5563;border-radius:999px;padding:4px 10px;font-size:11.5px;cursor:pointer;">取消</button>' +
          "</div>" +
          '<div style="padding:10px 14px 0;">' +
            '<div style="background:linear-gradient(135deg,#1A2E3F 0%,#264559 100%);color:#F4F9FC;border-radius:11px;padding:10px 12px;border:1px solid rgba(154,215,234,0.38);">' +
              '<div style="font-size:10.5px;color:#9AD7EA;font-weight:700;">星屿星海 · ' + escHtml(summaryLine) + "</div>" +
              '<div style="font-size:13.5px;font-weight:800;margin-top:3px;line-height:1.4;">' + escHtml(title) + "</div>" +
            "</div>" +
            '<input id="slf-fwd-search" type="text" placeholder="搜索传讯中的名士…" style="width:100%;box-sizing:border-box;margin-top:9px;padding:7px 11px;border-radius:10px;border:1px solid #CFDCE3;background:#FFFFFF;font-size:12px;color:#1F3342;outline:none;"/>' +
            '<input id="slf-fwd-note" type="text" placeholder="附带一句留言（可选，随卡片一起发出）…" maxlength="120" style="width:100%;box-sizing:border-box;margin-top:7px;padding:7px 11px;border-radius:10px;border:1px solid #CFDCE3;background:#FFFFFF;font-size:12px;color:#1F3342;outline:none;"/>' +
          "</div>" +
          '<div id="slf-fwd-list" style="padding:10px 14px 14px;overflow-y:auto;flex:1;display:grid;gap:7px;"></div>' +
        "</div>";

      document.body.appendChild(mask);
      mask.addEventListener("click", function (ev) { if (ev.target === mask) { mask.remove(); finish({ ok: false, cancelled: true }); } });
      mask.querySelector("#slf-fwd-close").addEventListener("click", function () { mask.remove(); finish({ ok: false, cancelled: true }); });

      var listBox = mask.querySelector("#slf-fwd-list");
      var searchInp = mask.querySelector("#slf-fwd-search");
      var noteInp = mask.querySelector("#slf-fwd-note");
      var sending = false;

      function renderList(filterText) {
        var q = String(filterText || "").trim().toLowerCase();
        var hit = chars.filter(function (c) { return !q || c.name.toLowerCase().indexOf(q) >= 0; });
        if (hit.length === 0) {
          listBox.innerHTML = '<div style="text-align:center;padding:24px 8px;font-size:12px;color:#788B96;">未找到可转发的名士</div>';
          return;
        }
        listBox.innerHTML = hit.map(function (c) {
          return (
            '<button type="button" data-char-id="' + escHtml(c.idStr) + '" style="display:flex;align-items:center;justify-content:space-between;gap:10px;padding:8px 10px;border-radius:12px;border:1px solid #DCE5EA;background:#FFFFFF;cursor:pointer;text-align:left;width:100%;box-sizing:border-box;">' +
              '<div style="display:flex;align-items:center;gap:10px;min-width:0;">' +
                '<div data-av-slot="' + escHtml(c.idStr) + '" style="width:36px;height:36px;border-radius:50%;background:linear-gradient(135deg,#264559,#1A2E3F);color:#E8F6FB;font-size:14px;font-weight:700;display:flex;align-items:center;justify-content:center;flex-shrink:0;overflow:hidden;">' + escHtml(c.name.slice(0, 1)) + "</div>" +
                '<div style="font-size:13px;font-weight:700;color:#1F3342;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">' + escHtml(c.name) + "</div>" +
              "</div>" +
              '<span style="font-size:11px;font-weight:700;color:#264559;padding:3px 10px;border-radius:999px;background:rgba(38,69,89,0.11);flex-shrink:0;">发送瓶卡</span>' +
            "</button>"
          );
        }).join("");

        hit.forEach(function (c) {
          if (c.avatar) {
            resolveAvatarSrc(c.avatar).then(function (src) {
              if (!src) return;
              var slot = listBox.querySelector('[data-av-slot="' + c.idStr.replace(/"/g, '\\"') + '"]');
              if (slot) slot.innerHTML = '<img src="' + escHtml(src) + '" alt="' + escHtml(c.name) + '" style="width:36px;height:36px;object-fit:cover;display:block;"/>';
            });
          }
          var btn = listBox.querySelector('button[data-char-id="' + c.idStr.replace(/"/g, '\\"') + '"]');
          if (btn) {
            btn.addEventListener("click", async function () {
              if (sending) return;
              sending = true;
              var note = noteInp ? noteInp.value : "";
              try {
                var tl = (global.ChatBranchTimelineEngine && typeof global.ChatBranchTimelineEngine.pickTimelineForChar === "function")
                  ? await global.ChatBranchTimelineEngine.pickTimelineForChar(c)
                  : null;
                if (tl === null && global.ChatBranchTimelineEngine) { sending = false; return; }
                var cardMsg = await buildStarBottleForwardMessage({
                  bottle: b,
                  isFished: Boolean(o.isFished),
                  title: title,
                  forwardNote: note
                });
                var sentRes = await sendStarLetterCardToCharacter(c, cardMsg, tl);
                mask.remove();
                flashToast("已将漂流瓶转发至「" + c.name + "」" + (sentRes && sentRes.timelineLabel ? "（" + sentRes.timelineLabel + "）" : ""));
                finish(sentRes);
              } catch (err) {
                sending = false;
                flashToast("转发失败：" + ((err && err.message) || err));
              }
            });
          }
        });
      }

      renderList("");
      if (searchInp) searchInp.addEventListener("input", function (e) { renderList(e.target.value); });
    });
  }

  // ==================== 5. 传讯气泡卡片组件（只显标题 + 往来简况） ====================

  function StarLetterForwardCardBubble(props) {
    var React = global.React;
    if (!React || !props || !props.msg) return null;
    var h = React.createElement;
    var c = (props.msg.content && typeof props.msg.content === "object") ? props.msg.content : {};
    var isBottle = c.subType === "sea_bottle";
    var count = Number(c.letterCount) || (Array.isArray(c.letters) ? c.letters.length : 0);
    var summary = String(c.summaryLine || (isBottle ? "星海漂流瓶" : ("共 " + count + " 封往来")));
    var accent = isBottle ? "#9AD7EA" : "#E7C88B";
    var cardBg = isBottle
      ? "linear-gradient(150deg, #1A2E3F 0%, #264559 100%)"
      : "linear-gradient(150deg, #2B2742 0%, #3A3459 100%)";
    var cardBorder = isBottle
      ? "1px solid rgba(154, 215, 234, 0.42)"
      : "1px solid rgba(231, 200, 139, 0.42)";

    var iconSvg = isBottle
      ? h("svg", { width: 14, height: 14, viewBox: "0 0 24 24", fill: "none", stroke: accent, strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round" },
          h("path", { d: "M10 2h4v4l4 5v9a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2v-9l4-5V2z" }),
          h("path", { d: "M8 15c2-1 4 1 8 0" })
        )
      : h("svg", { width: 14, height: 14, viewBox: "0 0 24 24", fill: "none", stroke: accent, strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round" },
          h("rect", { x: 2, y: 4, width: 20, height: 16, rx: 2 }),
          h("path", { d: "m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" })
        );

    return h(
      "div",
      {
        role: "button",
        tabIndex: 0,
        onClick: function (e) {
          if (e && e.stopPropagation) e.stopPropagation();
          openLetterForwardDetailModal(c);
        },
        style: {
          width: "234px",
          maxWidth: "75vw",
          background: cardBg,
          color: "#FAF4E8",
          border: cardBorder,
          borderRadius: "14px",
          padding: "11px 13px 10px",
          cursor: "pointer",
          boxShadow: "0 6px 18px rgba(20, 24, 42, 0.24)",
          fontFamily: "'Noto Serif SC', 'Songti SC', -apple-system, sans-serif",
          textAlign: "left",
          userSelect: "none"
        }
      },
      h(
        "div",
        { style: { display: "flex", alignItems: "center", gap: "6px", marginBottom: "6px" } },
        iconSvg,
        h("span", { style: { fontSize: "10.5px", fontWeight: 700, color: accent, letterSpacing: "0.4px" } }, isBottle ? "星屿星海 · 漂流瓶" : "星屿邮局 · 书信往来")
      ),
      h(
        "div",
        {
          style: {
            fontSize: "13.5px",
            fontWeight: 800,
            color: "#FFFBF2",
            lineHeight: 1.44,
            display: "-webkit-box",
            WebkitLineClamp: 2,
            WebkitBoxOrient: "vertical",
            overflow: "hidden",
            wordBreak: "break-word"
          }
        },
        String(c.title || (isBottle ? "星海漂流瓶" : "星屿书信集"))
      ),
      h(
        "div",
        {
          style: {
            marginTop: "8px",
            paddingTop: "6px",
            borderTop: isBottle ? "1px dashed rgba(154, 215, 234, 0.28)" : "1px dashed rgba(231, 200, 139, 0.28)",
            fontSize: "10.5px",
            color: isBottle ? "#C2DCE8" : "#D5CEE6",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: "6px"
          }
        },
        h("span", null, summary),
        h("span", { style: { color: accent, fontWeight: 700, flexShrink: 0 } }, isBottle ? "展瓶 ›" : "展信 ›")
      )
    );
  }

  return {
    version: "1.1.0",
    buildStarLetterForwardMessage: buildStarLetterForwardMessage,
    buildStarBottleForwardMessage: buildStarBottleForwardMessage,
    sendStarLetterCardToCharacter: sendStarLetterCardToCharacter,
    openLetterForwardPicker: openLetterForwardPicker,
    openBottleForwardPicker: openBottleForwardPicker,
    openLetterForwardDetailModal: openLetterForwardDetailModal,
    StarLetterForwardCardBubble: StarLetterForwardCardBubble,
    formatStarLetterForwardCardForLLM: formatStarLetterForwardCardForLLM
  };
});

