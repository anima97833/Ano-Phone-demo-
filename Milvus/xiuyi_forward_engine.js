/**
 * Milvus/xiuyi_forward_engine.js
 * 「绣衣楼公告 & 捡手机生成器 → 传讯私聊卡片转发」独立模块化引擎
 *
 * 架构红线：
 * 1. 零改动/极轻埋点接入 Milvus/app.min.js，全程零 Emoji，零数据库版本升级
 * 2. 统一消息类型：type = "xiuyi_forward_card"，支持 subType = "notice" | "phone_fiction"
 * 3. 传讯聊天气泡仅展示来源角标与标题，点击展开完整详情浮层（公告含正文+全部评论；捡手机含完整对话与按需懒加载配图）
 * 4. 转发仅写入名士聊天主线并刷新列表，绝不自动触发 AI 回复；待用户手动点击「触发 AI 回复」时，
 *    通过 window.formatXiuyiForwardCardForLLM 将完整内容注入主聊天管线（自动结合 6 维角色设定、身份配置库、开启世界书与上下文）
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(root);
  } else {
    var api = factory(root);
    root.XiuyiForwardEngine = api;
    root.XiuyiForwardCardBubble = api.XiuyiForwardCardBubble;
    root.formatXiuyiForwardCardForLLM = api.formatXiuyiForwardCardForLLM;
  }
})(typeof window !== "undefined" ? window : globalThis, function (global) {
  "use strict";

  var PICKER_OVERLAY_ID = "milvus-xiuyi-forward-picker-overlay";
  var DETAIL_OVERLAY_ID = "milvus-xiuyi-forward-detail-overlay";
  var TOAST_ID = "milvus-xiuyi-forward-toast";

  // ==================== 1. 文本清洗、XSS 防护与安全工具 ====================

  function escHtml(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function stripHtmlToText(html) {
    var s = String(html || "");
    if (!s) return "";
    return s
      .replace(/<\s*br\s*\/?>/gi, "\n")
      .replace(/<\/\s*(?:p|div|li|h[1-6]|tr)\s*>/gi, "\n")
      .replace(/<[^>]+>/g, "")
      .replace(/&nbsp;/gi, " ")
      .replace(/&amp;/gi, "&")
      .replace(/&lt;/gi, "<")
      .replace(/&gt;/gi, ">")
      .replace(/&quot;/gi, '"')
      .replace(/&#39;/gi, "'")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
  }

  function sanitizeNoticeHtml(html) {
    var s = String(html || "");
    if (!s) return "";
    // 移除危险标签与事件处理器，保留常见排版标签
    s = s
      .replace(/<\s*(script|style|iframe|object|embed|form)[^>]*>[\s\S]*?<\/\s*\1\s*>/gi, "")
      .replace(/<\s*(script|style|iframe|object|embed|form)[^>]*\/?>/gi, "")
      .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "")
      .replace(/javascript\s*:/gi, "");
    return s.trim();
  }

  function safeJsonParse(raw, fallback) {
    try { return JSON.parse(raw); } catch (_) { return fallback; }
  }

  function nowTimeStr(ts) {
    var d = new Date(ts || Date.now());
    return String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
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
        "z-index:100120;background:rgba(44,33,26,0.94);color:#FBF5E8;padding:9px 16px;" +
        "border-radius:999px;font-size:12px;font-weight:600;letter-spacing:0.3px;" +
        "box-shadow:0 10px 28px rgba(0,0,0,0.28);border:1px solid rgba(196,144,92,0.45);" +
        "max-width:88vw;text-align:center;pointer-events:none;transition:opacity 0.3s ease;";
      global.document.body.appendChild(el);
      setTimeout(function () { el.style.opacity = "0"; }, 2600);
      setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 2950);
    } catch (_) {}
  }

  // ==================== 2. 传讯名士名录与异步头像/媒体读取 ====================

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
      } else {
        if (!map[k].avatar && (c.avatar || c.avatarId)) {
          map[k].avatar = c.avatar || c.avatarId;
        }
      }
    }

    try {
      if (global.chatCharacterStore && typeof global.chatCharacterStore.getAll === "function") {
        var list = await global.chatCharacterStore.getAll();
        if (Array.isArray(list)) list.forEach(addChar);
      }
    } catch (_) {}

    try {
      var lsRaw = global.localStorage && global.localStorage.getItem("t8_chat_list");
      var lsList = safeJsonParse(lsRaw || "[]", []);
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

  async function resolvePhoneFictionImageRef(imageRef) {
    if (!imageRef) return "";
    var ref = String(imageRef).trim();
    if (!ref) return "";
    if (ref.indexOf("data:image/") === 0 || ref.indexOf("http") === 0 || ref.indexOf("blob:") === 0) {
      return ref;
    }
    try {
      if (typeof global.openDB === "function" && global.STORES && global.STORES.AVATARS) {
        var db = await global.openDB();
        var rec = await new Promise(function (resolve) {
          try {
            var tx = db.transaction(global.STORES.AVATARS, "readonly");
            var req = tx.objectStore(global.STORES.AVATARS).get(ref);
            req.onsuccess = function () { resolve(req.result || null); };
            req.onerror = function () { resolve(null); };
          } catch (_) { resolve(null); }
        });
        if (rec) {
          return String(rec.avatarData || rec.data || rec.value || rec.url || "");
        }
      }
    } catch (_) {}
    return await resolveAvatarSrc(ref);
  }

  // ==================== 3. 统一卡片消息构造与传讯写入 ====================

  function normalizeNoticeComments(comments) {
    if (!Array.isArray(comments)) return [];
    return comments
      .filter(function (c) { return c && (c.text || c.content); })
      .slice(0, 60)
      .map(function (c) {
        return {
          author: String(c.author || c.character || c.name || "楼内密探").trim().slice(0, 24),
          text: String(c.text || c.content || "").trim().slice(0, 300),
          time: String(c.time || c.timestamp || "").trim().slice(0, 24)
        };
      });
  }

  function buildNoticeForwardMessage(notice, comments, tabName, forwardNote) {
    var n = notice || {};
    var now = Date.now();
    var title = String(n.title || "绣衣楼公告").trim().slice(0, 80);
    var tag = String(tabName || n.tag || "绣衣要闻").trim().slice(0, 16);
    var publishTime = String(n.time || "").trim().slice(0, 32);
    var rawHtml = String(n.content || "");
    var bodyText = stripHtmlToText(rawHtml);
    var bodyHtml = sanitizeNoticeHtml(rawHtml);
    var cleanComments = normalizeNoticeComments(comments);
    var note = String(forwardNote || "").trim().slice(0, 160);

    return {
      id: "xy_fwd_" + now + "_" + Math.random().toString(36).slice(2, 6),
      type: "xiuyi_forward_card",
      isMe: true,
      sender: "user",
      time: nowTimeStr(now),
      timestamp: now,
      text: "[绣衣楼公告] 《" + title + "》",
      content: {
        subType: "notice",
        noticeId: n.id !== undefined ? String(n.id) : "",
        title: title,
        tag: tag,
        publishTime: publishTime,
        bodyHtml: bodyHtml,
        bodyText: bodyText,
        comments: cleanComments,
        forwardNote: note
      }
    };
  }

  function normalizePhoneFictionLines(messages) {
    if (!Array.isArray(messages)) return [];
    return messages.slice(0, 80).map(function (m) {
      var kind = String((m && m.kind) || "text");
      var side = String((m && m.side) || "left");
      var speakerName = String((m && m.speakerName) || (side === "right" ? "我" : "对方")).trim().slice(0, 24);
      var text = String((m && m.text) || "").trim().slice(0, 320);
      if (kind === "voice") {
        text = text || ("[语音 " + (m.duration || 5) + "秒]");
      } else if (kind === "transfer") {
        text = text || ("[转账 " + (m.amount || "若干") + " 钱" + (m.note ? " · " + m.note : "") + "]");
      } else if (kind === "recall") {
        text = text || (speakerName + "撤回了一条消息");
      } else if (kind === "image") {
        text = text || "[图片]";
      }
      return {
        side: side,
        kind: kind,
        speakerName: speakerName,
        text: text,
        time: String((m && m.time) || "").trim().slice(0, 16),
        imageRef: kind === "image" && m && m.imageRef ? String(m.imageRef) : ""
      };
    });
  }

  function buildPhoneFictionForwardMessage(scriptData, forwardNote) {
    var d = scriptData || {};
    var now = Date.now();
    var contactName = String(d.contactName || "楼内密探").trim().slice(0, 24);
    var title = String(d.title || ("与 " + contactName + " 的对话记录")).trim().slice(0, 80);
    var modeLabel = d.mode === "offline" ? "线下实录" : "捡手机实录";
    var lines = normalizePhoneFictionLines(d.messages);
    var note = String(forwardNote || "").trim().slice(0, 160);

    return {
      id: "xy_fwd_" + now + "_" + Math.random().toString(36).slice(2, 6),
      type: "xiuyi_forward_card",
      isMe: true,
      sender: "user",
      time: nowTimeStr(now),
      timestamp: now,
      text: "[捡手机实录] 《" + title + "》",
      content: {
        subType: "phone_fiction",
        title: title,
        tag: modeLabel,
        contactName: contactName,
        messageCount: lines.length,
        scriptLines: lines,
        forwardNote: note
      }
    };
  }

  async function sendForwardCardToCharacter(charItem, cardMsg, timelineOpt) {
    if (!charItem || !cardMsg) throw new Error("缺少转发目标或卡片内容");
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
        id: "xy_fwd_note_" + (now + 1) + "_" + Math.random().toString(36).slice(2, 5),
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

    var previewText = cardMsg.text || "[绣衣楼转发]";
    if (tl.isBranch) {
      if (global.ChatBranchTimelineEngine && typeof global.ChatBranchTimelineEngine.updateBranchPreviewAfterForward === "function") {
        await global.ChatBranchTimelineEngine.updateBranchPreviewAfterForward(baseId, tl.branchId, previewText, now);
      }
    } else {
      // 同步兼容旧版 localStorage 聊天记录缓存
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

      // 同步会话列表预览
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

    // 派发实时刷新事件（绝不自动触发 AI 回复）
    if (typeof global.dispatchEvent === "function" && typeof global.CustomEvent === "function") {
      global.dispatchEvent(new global.CustomEvent("reloadChats"));
      global.dispatchEvent(new global.CustomEvent("milvus-forum-share-sent", { detail: { charId: String(targetId), msg: cardMsg } }));
      global.dispatchEvent(new global.CustomEvent("chatHistoryUpdated", { detail: { chatId: String(targetId) } }));
      global.dispatchEvent(new global.CustomEvent("milvus-chat-updated", { detail: { charId: String(targetId), msg: cardMsg } }));
      global.dispatchEvent(new global.CustomEvent("t8-chat-updated", { detail: { charId: String(targetId), msg: cardMsg } }));
    }

    return { ok: true, charId: String(targetId), charName: targetName, timelineLabel: tl.timelineLabel, msgId: cardMsg.id };
  }

  // ==================== 4. LLM 语境格式化器（供主聊天手动触发 AI 回复时读取） ====================

  function formatXiuyiForwardCardForLLM(msg, chatData) {
    var c = (msg && msg.content && typeof msg.content === "object") ? msg.content : {};
    var role = msg && msg.isMe ? "user" : "assistant";
    var charName = String((chatData && chatData.name) || "").trim();

    if (c.subType === "phone_fiction") {
      var title = String(c.title || "捡手机对话记录");
      var lines = Array.isArray(c.scriptLines) ? c.scriptLines : [];
      var formattedLines = [];
      var charBudget = 2200;
      var used = 0;
      for (var i = 0; i < Math.min(lines.length, 40); i++) {
        var ln = lines[i];
        var prefix = ln.side === "center"
          ? "[旁白/系统]"
          : (ln.speakerName || (ln.side === "right" ? "我" : "对方")) + "：";
        var row = prefix + (ln.kind === "image" ? "[发送了一张图片]" : String(ln.text || ""));
        if (used + row.length > charBudget) {
          formattedLines.push("……（其余 " + (lines.length - i) + " 条略）");
          break;
        }
        formattedLines.push(row);
        used += row.length;
      }
      var pfPrompt = [
        "【对方转发了一张绣衣楼「捡手机实录」卡片给你】",
        "标题：《" + title + "》（" + (c.tag || "捡手机实录") + "，共 " + lines.length + " 条记录）",
        "--- 对话实录内容 ---",
        formattedLines.length > 0 ? formattedLines.join("\n") : "（暂无具体对话内容）",
        "--- 结束 ---",
        "请结合你自身的人设（姓名、MBTI、星座、语言风格、性格特点、个人背景）、对方的身份设定、已开启的世界书以及你们的聊天上下文，像真的点开看完了这份对话实录一样自然回应。"
      ].join("\n");
      return { role: role, content: pfPrompt };
    }

    // 默认：绣衣楼公告
    var nTitle = String(c.title || "绣衣楼公告");
    var nTag = String(c.tag || "绣衣要闻");
    var nTime = String(c.publishTime || "");
    var nBody = String(c.bodyText || stripHtmlToText(c.bodyHtml || "")).slice(0, 1600);
    var nComments = Array.isArray(c.comments) ? c.comments.slice(0, 25) : [];
    var commentText = nComments.length > 0
      ? nComments.map(function (cm, idx) {
          return (idx + 1) + ". " + (cm.author || "密探") + (cm.time ? "（" + cm.time + "）" : "") + "：" + String(cm.text || "").slice(0, 120);
        }).join("\n")
      : "（暂无楼内评论）";

    var noticePrompt = [
      "【对方转发了一则绣衣楼公告卡片给你】",
      "分类：" + nTag + (nTime ? " ｜ 发布时间：" + nTime : ""),
      "公告标题：《" + nTitle + "》",
      "--- 公告正文详情 ---",
      nBody || "（正文为空）",
      "--- 楼内评论区（共 " + nComments.length + " 条） ---",
      commentText,
      "--- 结束 ---",
      "请严格结合" + (charName ? "你（" + charName + "）" : "你") + "自身的角色设定（姓名/ID、MBTI、星座、语言风格、性格特点、个人背景）、用户身份设定、当前开启的世界书以及你们之间的传讯上下文，自然点评这则公告与评论区内容。"
    ].join("\n");

    return { role: role, content: noticePrompt };
  }

  // ==================== 5. 详情浮层（点击聊天卡片展开） ====================

  function openDetailModal(cardContent) {
    if (typeof document === "undefined" || !cardContent) return;
    var old = document.getElementById(DETAIL_OVERLAY_ID);
    if (old && old.parentNode) old.parentNode.removeChild(old);

    var isPF = cardContent.subType === "phone_fiction";
    var mask = document.createElement("div");
    mask.id = DETAIL_OVERLAY_ID;
    mask.style.cssText =
      "position:fixed;inset:0;z-index:100110;background:rgba(22,17,14,0.68);backdrop-filter:blur(6px);" +
      "display:flex;align-items:center;justify-content:center;padding:16px;box-sizing:border-box;" +
      "font-family:'Noto Serif SC','Songti SC',-apple-system,sans-serif;";

    var bodyHtml = "";
    if (isPF) {
      var lines = Array.isArray(cardContent.scriptLines) ? cardContent.scriptLines : [];
      var linesHtml = lines.length === 0
        ? '<div style="text-align:center;padding:28px 12px;color:#8C7C6B;font-size:12.5px;">这份捡手机实录暂无内容。</div>'
        : lines.map(function (ln, idx) {
            if (ln.side === "center" || ln.kind === "system" || ln.kind === "time" || ln.kind === "recall") {
              return '<div style="text-align:center;margin:8px 0;"><span style="display:inline-block;padding:3px 10px;border-radius:999px;background:rgba(120,104,88,0.14);color:#756657;font-size:11px;">' + escHtml(ln.text) + "</span></div>";
            }
            var isRight = ln.side === "right";
            var bubbleBg = isRight ? "#5E6756" : "#FFFFFF";
            var bubbleClr = isRight ? "#FAF6EE" : "#2E241C";
            var align = isRight ? "flex-end" : "flex-start";
            var imgSlot = ln.kind === "image" && ln.imageRef
              ? '<div data-pf-img-ref="' + escHtml(ln.imageRef) + '" data-pf-img-idx="' + idx + '" style="margin-top:4px;font-size:11px;opacity:0.8;">图片加载中…</div>'
              : "";
            return (
              '<div style="display:flex;flex-direction:column;align-items:' + align + ';margin-bottom:9px;">' +
                '<div style="font-size:10.5px;color:#8A7A6A;margin:0 4px 3px;">' + escHtml(ln.speakerName || "") + (ln.time ? " · " + escHtml(ln.time) : "") + "</div>" +
                '<div style="max-width:82%;padding:8px 11px;border-radius:12px;background:' + bubbleBg + ";color:" + bubbleClr + ';font-size:12.5px;line-height:1.58;border:1px solid rgba(130,110,88,0.18);word-break:break-word;">' +
                  (ln.kind === "image" && ln.imageRef ? "" : escHtml(ln.text)) +
                  imgSlot +
                "</div>" +
              "</div>"
            );
          }).join("");

      bodyHtml =
        '<div style="padding:14px 16px;border-bottom:1px solid #E8DFCF;display:flex;justify-content:space-between;align-items:flex-start;gap:10px;background:#F7F2E8;">' +
          '<div style="min-width:0;">' +
            '<div style="display:inline-block;font-size:10.5px;font-weight:700;color:#476359;background:rgba(71,99,89,0.12);padding:2px 8px;border-radius:999px;margin-bottom:5px;">绣衣楼 · ' + escHtml(cardContent.tag || "捡手机实录") + "</div>" +
            '<div style="font-size:15px;font-weight:800;color:#2D231B;line-height:1.4;">' + escHtml(cardContent.title || "捡手机对话记录") + "</div>" +
            '<div style="font-size:11px;color:#8A7968;margin-top:3px;">共 ' + lines.length + " 条对话记录</div>" +
          "</div>" +
          '<button type="button" id="xy-detail-close" style="border:1px solid #D7CBB8;background:#FFFDF9;color:#5C4A3A;border-radius:999px;padding:4px 11px;font-size:11.5px;cursor:pointer;flex-shrink:0;">收起</button>' +
        "</div>" +
        '<div style="padding:14px 14px 18px;overflow-y:auto;flex:1;background:#F2ECE1;">' + linesHtml + "</div>";
    } else {
      var cmList = Array.isArray(cardContent.comments) ? cardContent.comments : [];
      var cmHtml = cmList.length === 0
        ? '<div style="font-size:12px;color:#938373;padding:12px 0;text-align:center;">暂无楼内议论</div>'
        : cmList.map(function (cm) {
            return (
              '<div style="padding:9px 11px;border-radius:10px;background:#FFFDF8;border:1px solid #EAE0CF;margin-bottom:8px;">' +
                '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;">' +
                  '<span style="font-size:12px;font-weight:700;color:#5E3A26;">' + escHtml(cm.author || "楼内密探") + "</span>" +
                  '<span style="font-size:10.5px;color:#9A8B7A;">' + escHtml(cm.time || "") + "</span>" +
                "</div>" +
                '<div style="font-size:12.5px;color:#3E3228;line-height:1.6;word-break:break-word;">' + escHtml(cm.text || "") + "</div>" +
              "</div>"
            );
          }).join("");

      var safeBody = cardContent.bodyHtml
        ? sanitizeNoticeHtml(cardContent.bodyHtml)
        : escHtml(cardContent.bodyText || "（暂无正文）").replace(/\n/g, "<br>");

      bodyHtml =
        '<div style="padding:14px 16px;border-bottom:1px solid #E8DFCF;display:flex;justify-content:space-between;align-items:flex-start;gap:10px;background:#FBF5E8;">' +
          '<div style="min-width:0;">' +
            '<div style="display:inline-block;font-size:10.5px;font-weight:700;color:#9B3226;background:rgba(155,50,38,0.1);padding:2px 8px;border-radius:999px;margin-bottom:5px;">绣衣楼公告 · ' + escHtml(cardContent.tag || "绣衣要闻") + "</div>" +
            '<div style="font-size:15.5px;font-weight:800;color:#2E2118;line-height:1.42;">' + escHtml(cardContent.title || "绣衣楼公告") + "</div>" +
            (cardContent.publishTime ? '<div style="font-size:11px;color:#8D7C6B;margin-top:3px;">' + escHtml(cardContent.publishTime) + "</div>" : "") +
          "</div>" +
          '<button type="button" id="xy-detail-close" style="border:1px solid #D7CBB8;background:#FFFDF9;color:#5C4A3A;border-radius:999px;padding:4px 11px;font-size:11.5px;cursor:pointer;flex-shrink:0;">收起</button>' +
        "</div>" +
        '<div style="padding:14px 16px 18px;overflow-y:auto;flex:1;background:#FAF5EC;">' +
          '<div style="background:#FFFFFF;border:1px solid #EAE0CF;border-radius:12px;padding:13px 14px;font-size:13px;line-height:1.75;color:#352A21;word-break:break-word;">' + safeBody + "</div>" +
          '<div style="margin-top:14px;margin-bottom:8px;font-size:12px;font-weight:800;color:#6E5440;display:flex;align-items:center;justify-content:space-between;">' +
            '<span>楼内评论区</span><span style="font-weight:500;color:#968574;">共 ' + cmList.length + " 条</span>" +
          "</div>" +
          cmHtml +
        "</div>";
    }

    mask.innerHTML =
      '<div style="width:min(92vw,396px);max-height:82vh;border-radius:16px;overflow:hidden;display:flex;flex-direction:column;' +
      'background:#FAF5EC;border:1.5px solid #CBB99E;box-shadow:0 20px 50px rgba(0,0,0,0.45);">' +
      bodyHtml +
      "</div>";

    document.body.appendChild(mask);
    mask.addEventListener("click", function (ev) { if (ev.target === mask) mask.remove(); });
    var closeBtn = mask.querySelector("#xy-detail-close");
    if (closeBtn) closeBtn.addEventListener("click", function () { mask.remove(); });

    // 捡手机图片按需懒加载
    if (isPF) {
      var imgSlots = mask.querySelectorAll("[data-pf-img-ref]");
      imgSlots.forEach(function (node) {
        var ref = node.getAttribute("data-pf-img-ref");
        resolvePhoneFictionImageRef(ref).then(function (src) {
          if (!src) {
            node.textContent = "[图片]";
            return;
          }
          node.innerHTML = '<img src="' + escHtml(src) + '" alt="配图" style="max-width:100%;max-height:180px;border-radius:8px;display:block;border:1px solid rgba(0,0,0,0.1);"/>';
        });
      });
    }
  }

  // ==================== 6. 名士转发选择弹窗（公告 & 捡手机共用） ====================

  async function openForwardPickerInternal(mode, payload) {
    if (typeof document === "undefined") return;
    var old = document.getElementById(PICKER_OVERLAY_ID);
    if (old && old.parentNode) old.parentNode.removeChild(old);

    var chars = await loadMessengerCharacters();
    var isPF = mode === "phone_fiction";
    var previewTitle = isPF
      ? String((payload && payload.title) || "捡手机对话记录")
      : String((payload && payload.notice && payload.notice.title) || "绣衣楼公告");
    var previewSub = isPF
      ? ("绣衣楼 · " + ((payload && payload.mode === "offline") ? "线下实录" : "捡手机实录") + " · 共 " + ((payload && Array.isArray(payload.messages) && payload.messages.length) || 0) + " 条消息")
      : ("绣衣楼公告 · " + String((payload && payload.tabName) || "绣衣要闻") + " · 含 " + ((payload && Array.isArray(payload.comments) && payload.comments.length) || 0) + " 条评论");

    var mask = document.createElement("div");
    mask.id = PICKER_OVERLAY_ID;
    mask.style.cssText =
      "position:fixed;inset:0;z-index:100105;background:rgba(20,16,13,0.66);backdrop-filter:blur(6px);" +
      "display:flex;align-items:center;justify-content:center;padding:16px;box-sizing:border-box;" +
      "font-family:'Noto Serif SC','Songti SC',-apple-system,sans-serif;";

    mask.innerHTML =
      '<div style="width:min(92vw,384px);max-height:84vh;background:#FBF7F0;border:1.5px solid #CBB99E;border-radius:18px;' +
      'box-shadow:0 20px 52px rgba(0,0,0,0.42);display:flex;flex-direction:column;overflow:hidden;">' +
        '<div style="padding:14px 16px 12px;border-bottom:1px solid #EAE0CF;display:flex;justify-content:space-between;align-items:center;">' +
          '<div>' +
            '<div style="font-size:15px;font-weight:800;color:#2F231A;">转发至传讯名士</div>' +
            '<div style="font-size:11px;color:#8D7C6B;margin-top:2px;">仅投递卡片至聊天主线，点击触发 AI 回复后对方才会回应</div>' +
          "</div>" +
          '<button type="button" id="xy-fwd-close" style="border:1px solid #D7CBB8;background:#FFFDF9;color:#5C4A3A;border-radius:999px;padding:4px 10px;font-size:11.5px;cursor:pointer;">取消</button>' +
        "</div>" +
        '<div style="padding:10px 14px 0;">' +
          '<div style="background:#FFFDF9;border:1px solid #E3D6C1;border-left:3.5px solid ' + (isPF ? "#476359" : "#9B3226") + ';border-radius:10px;padding:9px 11px;">' +
            '<div style="font-size:10.5px;color:' + (isPF ? "#476359" : "#9B3226") + ';font-weight:700;">' + escHtml(previewSub) + "</div>" +
            '<div style="font-size:13px;font-weight:700;color:#2E2118;margin-top:3px;line-height:1.4;">' + escHtml(previewTitle) + "</div>" +
          "</div>" +
          '<input id="xy-fwd-search" type="text" placeholder="搜索传讯中的名士…" style="width:100%;box-sizing:border-box;margin-top:9px;padding:7px 11px;border-radius:10px;border:1px solid #DDD1BE;background:#FFFFFF;font-size:12px;color:#2E2118;outline:none;"/>' +
          '<input id="xy-fwd-note" type="text" placeholder="附带一句悄悄话（可选，随卡片一起发出）…" maxlength="120" style="width:100%;box-sizing:border-box;margin-top:7px;padding:7px 11px;border-radius:10px;border:1px solid #DDD1BE;background:#FFFFFF;font-size:12px;color:#2E2118;outline:none;"/>' +
        "</div>" +
        '<div id="xy-fwd-list" style="padding:10px 14px 14px;overflow-y:auto;flex:1;display:grid;gap:7px;"></div>' +
      "</div>";

    document.body.appendChild(mask);
    mask.addEventListener("click", function (ev) { if (ev.target === mask) mask.remove(); });
    mask.querySelector("#xy-fwd-close").addEventListener("click", function () { mask.remove(); });

    var listBox = mask.querySelector("#xy-fwd-list");
    var searchInp = mask.querySelector("#xy-fwd-search");
    var noteInp = mask.querySelector("#xy-fwd-note");
    var sending = false;

    function renderList(filterText) {
      var q = String(filterText || "").trim().toLowerCase();
      var hit = chars.filter(function (c) { return !q || c.name.toLowerCase().indexOf(q) >= 0; });
      if (hit.length === 0) {
        listBox.innerHTML = '<div style="text-align:center;padding:24px 8px;font-size:12px;color:#8E7D6C;">' +
          (chars.length === 0 ? "传讯中暂未添加任何名士，请先前往传讯添加好友。" : "未找到匹配的名士") + "</div>";
        return;
      }
      listBox.innerHTML = hit.map(function (c) {
        return (
          '<button type="button" data-char-id="' + escHtml(c.idStr) + '" style="display:flex;align-items:center;justify-content:space-between;gap:10px;padding:8px 10px;border-radius:12px;border:1px solid #E7DCCB;background:#FFFFFF;cursor:pointer;text-align:left;width:100%;box-sizing:border-box;">' +
            '<div style="display:flex;align-items:center;gap:10px;min-width:0;">' +
              '<div data-av-slot="' + escHtml(c.idStr) + '" style="width:36px;height:36px;border-radius:50%;background:linear-gradient(135deg,#B86B4B,#8C412A);color:#FFF8F0;font-size:14px;font-weight:700;display:flex;align-items:center;justify-content:center;flex-shrink:0;overflow:hidden;">' + escHtml(c.name.slice(0, 1)) + "</div>" +
              '<div style="font-size:13px;font-weight:700;color:#33261C;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">' + escHtml(c.name) + "</div>" +
            "</div>" +
            '<span style="font-size:11px;font-weight:700;color:' + (isPF ? "#476359" : "#9B3226") + ';padding:3px 10px;border-radius:999px;background:' + (isPF ? "rgba(71,99,89,0.1)" : "rgba(155,50,38,0.09)") + ';flex-shrink:0;">发送卡片</span>' +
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
              var msg = isPF
                ? buildPhoneFictionForwardMessage(payload, note)
                : buildNoticeForwardMessage(payload.notice, payload.comments, payload.tabName, note);
              var r = await sendForwardCardToCharacter(c, msg, tl);
              mask.remove();
              flashToast("已转发卡片至「" + c.name + "」" + (r && r.timelineLabel ? "（" + r.timelineLabel + "）" : ""));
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
  }

  function openNoticeForwardPicker(notice, comments, tabName) {
    return openForwardPickerInternal("notice", {
      notice: notice || {},
      comments: Array.isArray(comments) ? comments : [],
      tabName: tabName || "绣衣要闻"
    });
  }

  function openPhoneFictionForwardPicker(scriptData) {
    var d = scriptData || {};
    if (!Array.isArray(d.messages) || d.messages.length === 0) {
      flashToast("当前剧本暂无消息，先写几句再转发给传讯吧");
      return;
    }
    return openForwardPickerInternal("phone_fiction", d);
  }

  // ==================== 7. 传讯聊天气泡卡片组件（只显示标题，点击展全貌） ====================

  function XiuyiForwardCardBubble(props) {
    var React = global.React;
    if (!React || !props || !props.msg) return null;
    var h = React.createElement;
    var c = (props.msg.content && typeof props.msg.content === "object") ? props.msg.content : {};
    var isPF = c.subType === "phone_fiction";
    var accent = isPF ? "#476359" : "#9B3226";
    var bg = isPF
      ? "linear-gradient(155deg, #F6FAF7 0%, #EAF2ED 100%)"
      : "linear-gradient(155deg, #FCF8EF 0%, #F4EBD9 100%)";
    var border = isPF ? "1px solid rgba(71,99,89,0.28)" : "1px solid rgba(155,50,38,0.28)";
    var badgeText = isPF
      ? ("绣衣楼 · " + (c.tag || "捡手机实录"))
      : ("绣衣楼公告 · " + (c.tag || "绣衣要闻"));
    var footerText = isPF
      ? ("点击查阅完整对话（共 " + (Number(c.messageCount) || (Array.isArray(c.scriptLines) ? c.scriptLines.length : 0)) + " 条） ›")
      : ("点击展开公告详情与 " + (Array.isArray(c.comments) ? c.comments.length : 0) + " 条评论 ›");

    var iconSvg = isPF
      ? h("svg", { width: 14, height: 14, viewBox: "0 0 24 24", fill: "none", stroke: accent, strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round" },
          h("rect", { x: 5, y: 2, width: 14, height: 20, rx: 2.5 }),
          h("line", { x1: 9, y1: 18, x2: 15, y2: 18 })
        )
      : h("svg", { width: 14, height: 14, viewBox: "0 0 24 24", fill: "none", stroke: accent, strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round" },
          h("path", { d: "M4 5h16v14H4z" }),
          h("line", { x1: 8, y1: 9, x2: 16, y2: 9 }),
          h("line", { x1: 8, y1: 13, x2: 13, y2: 13 })
        );

    return h(
      "div",
      {
        role: "button",
        tabIndex: 0,
        onClick: function (e) {
          if (e && e.stopPropagation) e.stopPropagation();
          openDetailModal(c);
        },
        style: {
          width: "228px",
          maxWidth: "74vw",
          background: bg,
          border: border,
          borderRadius: "14px",
          padding: "11px 12px 10px",
          cursor: "pointer",
          boxShadow: "0 4px 14px rgba(42,30,20,0.1)",
          fontFamily: "'Noto Serif SC', 'Songti SC', -apple-system, sans-serif",
          textAlign: "left",
          userSelect: "none"
        }
      },
      h(
        "div",
        { style: { display: "flex", alignItems: "center", gap: "6px", marginBottom: "6px" } },
        iconSvg,
        h("span", { style: { fontSize: "10.5px", fontWeight: 700, color: accent, letterSpacing: "0.4px" } }, badgeText)
      ),
      h(
        "div",
        {
          style: {
            fontSize: "13.5px",
            fontWeight: 800,
            color: "#2B2118",
            lineHeight: 1.42,
            display: "-webkit-box",
            WebkitLineClamp: 2,
            WebkitBoxOrient: "vertical",
            overflow: "hidden",
            wordBreak: "break-word"
          }
        },
        String(c.title || (isPF ? "捡手机对话记录" : "绣衣楼公告"))
      ),
      h(
        "div",
        {
          style: {
            marginTop: "8px",
            paddingTop: "6px",
            borderTop: "1px dashed rgba(120,98,74,0.24)",
            fontSize: "10.5px",
            color: "#7E6D5C",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center"
          }
        },
        h("span", null, footerText)
      )
    );
  }

  return {
    version: "1.0.0",
    stripHtmlToText: stripHtmlToText,
    sanitizeNoticeHtml: sanitizeNoticeHtml,
    buildNoticeForwardMessage: buildNoticeForwardMessage,
    buildPhoneFictionForwardMessage: buildPhoneFictionForwardMessage,
    sendForwardCardToCharacter: sendForwardCardToCharacter,
    openNoticeForwardPicker: openNoticeForwardPicker,
    openPhoneFictionForwardPicker: openPhoneFictionForwardPicker,
    openDetailModal: openDetailModal,
    XiuyiForwardCardBubble: XiuyiForwardCardBubble,
    formatXiuyiForwardCardForLLM: formatXiuyiForwardCardForLLM
  };
});

