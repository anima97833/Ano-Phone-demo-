/**
 * Milvus/chat_merge_forward_engine.js
 * 「传讯 · 微信式多选消息合并转发卡片」独立模块化引擎
 *
 * 架构红线：
 * 1. 核心逻辑、名士选择弹窗、极简标题卡片、全貌详情浮层与 LLM 语境格式化 100% 独立封装，零膨胀 app.min.js
 * 2. 全程零 Emoji，零数据库版本升级，绝不自动触发 AI 回复
 * 3. 传讯气泡卡片仅展示「xxx和xxx的对话」标题与极简角标；点击后展开完整对话全貌（含图片压缩缩略图点击放大）
 * 4. 严格保序 + 全消息类型适配 + 嵌套合并记录防套娃 + 图片 ≤280px 压缩防爆库
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(root);
  } else {
    var api = factory(root);
    root.ChatMergeForwardEngine = api;
    root.ChatMergeForwardCardBubble = api.ChatMergeForwardCardBubble;
    root.formatChatMergeForwardCardForLLM = api.formatChatMergeForwardCardForLLM;
  }
})(typeof window !== "undefined" ? window : globalThis, function (global) {
  "use strict";

  var PICKER_ID = "milvus-chat-merge-forward-picker";
  var DETAIL_ID = "milvus-chat-merge-forward-detail";
  var IMG_LIGHTBOX_ID = "milvus-chat-merge-img-lightbox";
  var TOAST_ID = "milvus-chat-merge-toast";

  // ==================== 1. 基础安全与显示名解析工具 ====================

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
        "z-index:100140;background:rgba(44,35,28,0.94);color:#FBF5E8;padding:9px 16px;" +
        "border-radius:999px;font-size:12px;font-weight:600;letter-spacing:0.3px;" +
        "box-shadow:0 10px 28px rgba(0,0,0,0.28);border:1px solid rgba(196,154,102,0.45);" +
        "max-width:88vw;text-align:center;pointer-events:none;transition:opacity 0.3s ease;";
      global.document.body.appendChild(el);
      setTimeout(function () { el.style.opacity = "0"; }, 2500);
      setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 2850);
    } catch (_) {}
  }

  function resolveUserDisplayName(chatData) {
    try {
      if (global.localStorage) {
        var personas = safeJsonParse(global.localStorage.getItem("user_personas") || "[]", []);
        var boundId = chatData && (chatData.userPersonaId || chatData.personaId);
        var activeId = boundId || global.localStorage.getItem("active_persona_id");
        if (Array.isArray(personas) && personas.length > 0) {
          var hit = activeId
            ? personas.find(function (p) { return p && String(p.id) === String(activeId); })
            : null;
          if (!hit) hit = personas[0];
          if (hit && hit.name && String(hit.name).trim()) {
            return String(hit.name).trim().slice(0, 16);
          }
        }
      }
    } catch (_) {}
    return "我";
  }

  function buildConversationTitle(userName, chatData, isGroup) {
    var uName = String(userName || "我").trim() || "我";
    var otherName = String((chatData && (chatData.name || (chatData.profile && chatData.profile.name))) || "名士").trim();
    if (isGroup || (chatData && (chatData.isGroup || chatData.type === "group"))) {
      return (otherName || "群聊") + "的聊天记录";
    }
    return uName + "和" + otherName + "的对话";
  }

  // ==================== 2. 图片轻量压缩与多类型消息归一化 ====================

  function compressImageForForward(src, maxSide, quality) {
    return new Promise(function (resolve) {
      var s = String(src || "").trim();
      if (!s) { resolve(""); return; }
      // 外链 URL 直接复用，避免跨域 canvas 污染
      if (s.indexOf("http://") === 0 || s.indexOf("https://") === 0 || s.indexOf("./") === 0 || s.indexOf("/") === 0) {
        resolve(s);
        return;
      }
      if (s.indexOf("data:image/") !== 0) {
        resolve("");
        return;
      }
      if (typeof Image === "undefined" || typeof document === "undefined") {
        // 无 DOM 环境（单测）下保留较小 dataUrl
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
        } catch (_) {
          resolve("");
        }
      };
      img.src = s;
    });
  }

  function extractSingleMessageSummary(m, userName, otherName) {
    var isMe = Boolean(m && (m.isMe || m.sender === "user"));
    var senderName = isMe
      ? userName
      : String((m && (m.senderName || m.characterName || m.author)) || otherName || "对方").trim().slice(0, 20);
    var time = String((m && m.time) || "").trim().slice(0, 16);
    var t = String((m && m.type) || "text");
    var c = m && m.content;

    if (m && m.tap) {
      return { senderName: senderName, isMe: isMe, kind: "system", text: String(m.text || "拍了拍"), time: time, rawImage: "" };
    }
    if (t === "image" || (m && m.isEmoji)) {
      var imgSrc = typeof c === "string" ? c : (c && (c.url || c.image || c.src)) || (m && (m.image || m.url)) || "";
      var caption = String((m && m.text) || "").trim();
      var label = caption && caption !== "[图片]" ? ("[图片] " + caption.slice(0, 80)) : "[图片]";
      return { senderName: senderName, isMe: isMe, kind: "image", text: label, time: time, rawImage: String(imgSrc || "") };
    }
    if (t === "voice") {
      var vTxt = String((m && (m.text || m.transcript)) || (c && (c.text || c.transcript)) || "").trim();
      var dur = (m && m.duration) || (c && c.duration) || "";
      return { senderName: senderName, isMe: isMe, kind: "voice", text: "[语音" + (dur ? " " + dur + "秒" : "") + "]" + (vTxt ? " " + vTxt.slice(0, 120) : ""), time: time, rawImage: "" };
    }
    if (t === "transfer" || t === "redpacket" || t === "proxy_pay_card") {
      var amt = (c && (c.amount || c.price)) || (m && m.amount) || "";
      var note = (c && (c.note || c.desc || c.title)) || (m && m.text) || "";
      return { senderName: senderName, isMe: isMe, kind: "transfer", text: "[转账/礼金" + (amt ? " " + amt : "") + "]" + (note ? " " + String(note).slice(0, 80) : ""), time: time, rawImage: "" };
    }
    if (t === "location_card") {
      var place = (c && (c.place || c.name)) || "某处";
      var lnote = (c && c.note) ? ("（" + c.note + "）") : "";
      return { senderName: senderName, isMe: isMe, kind: "card", text: "[位置] " + place + lnote, time: time, rawImage: "" };
    }
    if (t === "gift_card") {
      var gName = (c && (c.itemName || c.name)) || String((m && m.text) || "赠礼");
      return { senderName: senderName, isMe: isMe, kind: "card", text: "[赠礼] " + gName, time: time, rawImage: "" };
    }
    if (t === "chat_merge_forward_card") {
      // 防套娃：嵌套合并记录折叠为单行标题
      var nestedTitle = (c && c.title) || String((m && m.text) || "聊天记录");
      return { senderName: senderName, isMe: isMe, kind: "card", text: "[聊天记录] " + nestedTitle, time: time, rawImage: "" };
    }
    if (t === "xiuyi_forward_card" || t === "forum_share_card") {
      var fTitle = (c && c.title) || String((m && m.text) || "分享卡片");
      return { senderName: senderName, isMe: isMe, kind: "card", text: "[转发卡片] 《" + fTitle + "》", time: time, rawImage: "" };
    }

    var body = String((m && m.text) || (typeof c === "string" ? c : "") || "").trim();
    if (m && Array.isArray(m.offlineProps) && m.offlineProps.length > 0) {
      var propTags = m.offlineProps.map(function (p) {
        return (p.action === "give" ? "[递赠:" : "[展示:") + p.name + "]";
      }).join(" ");
      if (body.indexOf(propTags) < 0) body = (body ? body + " " : "") + propTags;
    }
    return {
      senderName: senderName,
      isMe: isMe,
      kind: "text",
      text: body.slice(0, 400) || "[消息]",
      time: time,
      rawImage: ""
    };
  }

  async function normalizeSelectedMessages(allMessages, selectedIds, userName, otherName) {
    var list = Array.isArray(allMessages) ? allMessages : [];
    var idSet = {};
    (Array.isArray(selectedIds) ? selectedIds : []).forEach(function (id) {
      idSet[String(id)] = true;
    });
    // 严格按原聊天时间线顺序过滤，绝不因用户乱序勾选而错乱
    var picked = list.filter(function (m) {
      return m && m.id !== undefined && idSet[String(m.id)];
    }).slice(0, 60);

    var out = [];
    var imgCount = 0;
    for (var i = 0; i < picked.length; i++) {
      var item = extractSingleMessageSummary(picked[i], userName, otherName);
      var thumb = "";
      if (item.rawImage && imgCount < 6) {
        thumb = await compressImageForForward(item.rawImage, 280, 0.74);
        if (thumb) imgCount++;
      }
      out.push({
        senderName: item.senderName,
        isMe: item.isMe,
        kind: item.kind,
        text: item.text,
        time: item.time,
        thumb: thumb
      });
    }
    return out;
  }

  // ==================== 3. 传讯名士名录与消息落盘 ====================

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

  function buildMergeForwardMessage(opts) {
    var o = opts || {};
    var now = Date.now();
    var userName = String(o.userName || resolveUserDisplayName(o.sourceChatData)).trim() || "我";
    var sourceCharName = String(o.sourceCharName || (o.sourceChatData && o.sourceChatData.name) || "名士").trim();
    var isGroup = Boolean(o.isGroup || (o.sourceChatData && (o.sourceChatData.isGroup || o.sourceChatData.type === "group")));
    var title = String(o.title || buildConversationTitle(userName, o.sourceChatData || { name: sourceCharName }, isGroup)).trim().slice(0, 64);
    var items = Array.isArray(o.items) ? o.items : [];
    var note = String(o.forwardNote || "").trim().slice(0, 160);

    return {
      id: "cmf_" + now + "_" + Math.random().toString(36).slice(2, 6),
      type: "chat_merge_forward_card",
      isMe: true,
      sender: "user",
      time: nowTimeStr(now),
      timestamp: now,
      text: "[聊天记录] " + title,
      content: {
        title: title,
        sourceChatId: o.sourceChatData && o.sourceChatData.id !== undefined ? String(o.sourceChatData.id) : "",
        sourceCharName: sourceCharName,
        userName: userName,
        isGroup: isGroup,
        messageCount: items.length,
        items: items,
        forwardNote: note
      }
    };
  }

  async function sendMergeForwardToCharacter(charItem, cardMsg, timelineOpt) {
    if (!charItem || !cardMsg) throw new Error("缺少转发目标或聊天记录卡片");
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
        id: "cmf_note_" + (now + 1) + "_" + Math.random().toString(36).slice(2, 5),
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

    var previewText = cardMsg.text || "[聊天记录]";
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

  // ==================== 4. LLM 语境格式化器（供手动触发 AI 回复使用） ====================

  function formatChatMergeForwardCardForLLM(msg, chatData) {
    var c = (msg && msg.content && typeof msg.content === "object") ? msg.content : {};
    var role = msg && msg.isMe ? "user" : "assistant";
    var title = String(c.title || "聊天记录");
    var items = Array.isArray(c.items) ? c.items : [];
    var targetCharName = String((chatData && chatData.name) || "").trim();

    var lines = [];
    var budget = 2400;
    var used = 0;
    for (var i = 0; i < Math.min(items.length, 40); i++) {
      var it = items[i];
      var row = it.kind === "system"
        ? ("[系统] " + String(it.text || ""))
        : (String(it.senderName || "对方") + (it.time ? "（" + it.time + "）" : "") + "：" + String(it.text || ""));
      if (used + row.length > budget) {
        lines.push("……（其余 " + (items.length - i) + " 条略）");
        break;
      }
      lines.push(row);
      used += row.length;
    }

    var prompt = [
      "【对方合并转发了一份传讯聊天记录卡片给你】",
      "标题：《" + title + "》（共 " + items.length + " 条对话）",
      "--- 聊天记录全貌 ---",
      lines.length > 0 ? lines.join("\n") : "（无内容）",
      "--- 结束 ---",
      "请严格结合" + (targetCharName ? "你（" + targetCharName + "）" : "你") + "自身的角色设定（姓名/ID、MBTI、星座、语言风格、性格特点、个人背景）、对方身份设定、当前开启的世界书以及你们的私聊上下文，像真的点开读完了这份对话记录一样做出真实自然的反应。"
    ].join("\n");

    return { role: role, content: prompt };
  }

  // ==================== 5. 展开全貌弹窗（点击卡片查看完整对话） ====================

  function openImageLightbox(src) {
    if (typeof document === "undefined" || !src) return;
    var old = document.getElementById(IMG_LIGHTBOX_ID);
    if (old && old.parentNode) old.parentNode.removeChild(old);
    var mask = document.createElement("div");
    mask.id = IMG_LIGHTBOX_ID;
    mask.style.cssText =
      "position:fixed;inset:0;z-index:100150;background:rgba(12,10,9,0.86);backdrop-filter:blur(6px);" +
      "display:flex;align-items:center;justify-content:center;padding:20px;box-sizing:border-box;cursor:zoom-out;";
    mask.innerHTML = '<img src="' + escHtml(src) + '" alt="原图" style="max-width:94vw;max-height:86vh;border-radius:12px;box-shadow:0 16px 40px rgba(0,0,0,0.5);"/>';
    document.body.appendChild(mask);
    mask.addEventListener("click", function () { mask.remove(); });
  }

  function openMergeDetailModal(cardContent) {
    if (typeof document === "undefined" || !cardContent) return;
    var old = document.getElementById(DETAIL_ID);
    if (old && old.parentNode) old.parentNode.removeChild(old);

    var items = Array.isArray(cardContent.items) ? cardContent.items : [];
    var rowsHtml = items.length === 0
      ? '<div style="text-align:center;padding:28px 12px;color:#8D7C6B;font-size:12.5px;">暂无对话记录</div>'
      : items.map(function (it, idx) {
          if (it.kind === "system") {
            return '<div style="text-align:center;margin:8px 0;"><span style="display:inline-block;padding:3px 10px;border-radius:999px;background:rgba(120,104,88,0.14);color:#756657;font-size:11px;">' + escHtml(it.text) + "</span></div>";
          }
          var align = it.isMe ? "flex-end" : "flex-start";
          var bg = it.isMe ? "#5E6756" : "#FFFFFF";
          var clr = it.isMe ? "#FAF6EE" : "#2D231B";
          var imgPart = it.thumb
            ? '<img data-cmf-img-idx="' + idx + '" src="' + escHtml(it.thumb) + '" alt="图片" style="max-width:180px;max-height:180px;border-radius:8px;display:block;margin-top:' + (it.text && it.text !== "[图片]" ? "6px" : "0") + ';cursor:zoom-in;border:1px solid rgba(0,0,0,0.08);"/>'
            : "";
          var txtPart = it.thumb && it.text === "[图片]" ? "" : ('<div>' + escHtml(it.text || "") + "</div>");
          return (
            '<div style="display:flex;flex-direction:column;align-items:' + align + ';margin-bottom:10px;">' +
              '<div style="font-size:10.5px;color:#8B7B6B;margin:0 4px 3px;">' + escHtml(it.senderName || "") + (it.time ? " · " + escHtml(it.time) : "") + "</div>" +
              '<div style="max-width:84%;padding:8px 11px;border-radius:12px;background:' + bg + ";color:" + clr + ';font-size:12.5px;line-height:1.6;border:1px solid rgba(130,110,88,0.18);word-break:break-word;white-space:pre-wrap;">' +
                txtPart + imgPart +
              "</div>" +
            "</div>"
          );
        }).join("");

    var mask = document.createElement("div");
    mask.id = DETAIL_ID;
    mask.style.cssText =
      "position:fixed;inset:0;z-index:100125;background:rgba(20,16,13,0.68);backdrop-filter:blur(6px);" +
      "display:flex;align-items:center;justify-content:center;padding:16px;box-sizing:border-box;" +
      "font-family:'Noto Serif SC','Songti SC',-apple-system,sans-serif;";

    mask.innerHTML =
      '<div style="width:min(92vw,396px);max-height:82vh;border-radius:16px;overflow:hidden;display:flex;flex-direction:column;' +
      'background:#FAF5EC;border:1.5px solid #CBB99E;box-shadow:0 20px 50px rgba(0,0,0,0.45);">' +
        '<div style="padding:14px 16px;border-bottom:1px solid #E8DFCF;display:flex;justify-content:space-between;align-items:flex-start;gap:10px;background:#F7F1E5;">' +
          '<div style="min-width:0;">' +
            '<div style="display:inline-block;font-size:10.5px;font-weight:700;color:#5E6756;background:rgba(94,103,86,0.12);padding:2px 8px;border-radius:999px;margin-bottom:5px;">传讯 · 聊天记录</div>' +
            '<div style="font-size:15px;font-weight:800;color:#2D231B;line-height:1.4;">' + escHtml(cardContent.title || "聊天记录") + "</div>" +
            '<div style="font-size:11px;color:#8A7968;margin-top:3px;">共 ' + items.length + " 条对话</div>" +
          "</div>" +
          '<button type="button" id="cmf-detail-close" style="border:1px solid #D7CBB8;background:#FFFDF9;color:#5C4A3A;border-radius:999px;padding:4px 11px;font-size:11.5px;cursor:pointer;flex-shrink:0;">收起</button>' +
        "</div>" +
        '<div style="padding:14px 14px 18px;overflow-y:auto;flex:1;background:#F2ECE1;">' + rowsHtml + "</div>" +
      "</div>";

    document.body.appendChild(mask);
    mask.addEventListener("click", function (ev) { if (ev.target === mask) mask.remove(); });
    var closeBtn = mask.querySelector("#cmf-detail-close");
    if (closeBtn) closeBtn.addEventListener("click", function () { mask.remove(); });
    mask.querySelectorAll("[data-cmf-img-idx]").forEach(function (imgEl) {
      imgEl.addEventListener("click", function (ev) {
        ev.stopPropagation();
        openImageLightbox(imgEl.getAttribute("src"));
      });
    });
  }

  // ==================== 6. 名士选择转发弹窗 ====================

  async function openMergeForwardPicker(opts) {
    if (typeof document === "undefined") return;
    var o = opts || {};
    var allMessages = Array.isArray(o.messages) ? o.messages : [];
    var selectedIds = Array.isArray(o.selectedIds) ? o.selectedIds : [];
    if (selectedIds.length === 0) {
      flashToast("请先勾选要合并转发的消息");
      return;
    }

    var old = document.getElementById(PICKER_ID);
    if (old && old.parentNode) old.parentNode.removeChild(old);

    var sourceChatData = o.chatData || {};
    var isGroup = Boolean(o.isGroup || sourceChatData.isGroup || sourceChatData.type === "group");
    var userName = resolveUserDisplayName(sourceChatData);
    var otherName = String(sourceChatData.name || "名士").trim();
    var title = buildConversationTitle(userName, sourceChatData, isGroup);
    var sourceIdStr = sourceChatData.id !== undefined ? String(sourceChatData.id) : "";

    var chars = await loadMessengerCharacters();
    // 将当前正在聊天的对象置底并标注，防止手滑转回原会话
    chars.sort(function (a, b) {
      var aCur = a.idStr === sourceIdStr ? 1 : 0;
      var bCur = b.idStr === sourceIdStr ? 1 : 0;
      return aCur - bCur;
    });

    var mask = document.createElement("div");
    mask.id = PICKER_ID;
    mask.style.cssText =
      "position:fixed;inset:0;z-index:100120;background:rgba(20,16,13,0.66);backdrop-filter:blur(6px);" +
      "display:flex;align-items:center;justify-content:center;padding:16px;box-sizing:border-box;" +
      "font-family:'Noto Serif SC','Songti SC',-apple-system,sans-serif;";

    mask.innerHTML =
      '<div style="width:min(92vw,384px);max-height:84vh;background:#FBF7F0;border:1.5px solid #CBB99E;border-radius:18px;' +
      'box-shadow:0 20px 52px rgba(0,0,0,0.42);display:flex;flex-direction:column;overflow:hidden;">' +
        '<div style="padding:14px 16px 12px;border-bottom:1px solid #EAE0CF;display:flex;justify-content:space-between;align-items:center;">' +
          '<div>' +
            '<div style="font-size:15px;font-weight:800;color:#2F231A;">合并转发聊天记录</div>' +
            '<div style="font-size:11px;color:#8D7C6B;margin-top:2px;">将已选 ' + selectedIds.length + ' 条消息打包为卡片发往另一位名士</div>' +
          "</div>" +
          '<button type="button" id="cmf-fwd-close" style="border:1px solid #D7CBB8;background:#FFFDF9;color:#5C4A3A;border-radius:999px;padding:4px 10px;font-size:11.5px;cursor:pointer;">取消</button>' +
        "</div>" +
        '<div style="padding:10px 14px 0;">' +
          '<div style="background:#FFFDF9;border:1px solid #E3D6C1;border-left:3.5px solid #5E6756;border-radius:10px;padding:9px 11px;">' +
            '<div style="font-size:10.5px;color:#5E6756;font-weight:700;">聊天记录 · 共 ' + selectedIds.length + " 条</div>" +
            '<div style="font-size:13.5px;font-weight:800;color:#2E2118;margin-top:3px;line-height:1.4;">' + escHtml(title) + "</div>" +
          "</div>" +
          '<input id="cmf-fwd-search" type="text" placeholder="搜索传讯中的名士…" style="width:100%;box-sizing:border-box;margin-top:9px;padding:7px 11px;border-radius:10px;border:1px solid #DDD1BE;background:#FFFFFF;font-size:12px;color:#2E2118;outline:none;"/>' +
          '<input id="cmf-fwd-note" type="text" placeholder="附带一句留言（可选，随卡片一起发出）…" maxlength="120" style="width:100%;box-sizing:border-box;margin-top:7px;padding:7px 11px;border-radius:10px;border:1px solid #DDD1BE;background:#FFFFFF;font-size:12px;color:#2E2118;outline:none;"/>' +
        "</div>" +
        '<div id="cmf-fwd-list" style="padding:10px 14px 14px;overflow-y:auto;flex:1;display:grid;gap:7px;"></div>' +
      "</div>";

    document.body.appendChild(mask);
    mask.addEventListener("click", function (ev) { if (ev.target === mask) mask.remove(); });
    mask.querySelector("#cmf-fwd-close").addEventListener("click", function () { mask.remove(); });

    var listBox = mask.querySelector("#cmf-fwd-list");
    var searchInp = mask.querySelector("#cmf-fwd-search");
    var noteInp = mask.querySelector("#cmf-fwd-note");
    var sending = false;

    function renderList(filterText) {
      var q = String(filterText || "").trim().toLowerCase();
      var hit = chars.filter(function (c) { return !q || c.name.toLowerCase().indexOf(q) >= 0; });
      if (hit.length === 0) {
        listBox.innerHTML = '<div style="text-align:center;padding:24px 8px;font-size:12px;color:#8E7D6C;">未找到可转发的名士</div>';
        return;
      }
      listBox.innerHTML = hit.map(function (c) {
        var isCur = c.idStr === sourceIdStr;
        return (
          '<button type="button" data-char-id="' + escHtml(c.idStr) + '" style="display:flex;align-items:center;justify-content:space-between;gap:10px;padding:8px 10px;border-radius:12px;border:1px solid #E7DCCB;background:' + (isCur ? "#F7F3EC" : "#FFFFFF") + ';cursor:pointer;text-align:left;width:100%;box-sizing:border-box;">' +
            '<div style="display:flex;align-items:center;gap:10px;min-width:0;">' +
              '<div data-av-slot="' + escHtml(c.idStr) + '" style="width:36px;height:36px;border-radius:50%;background:linear-gradient(135deg,#6B7862,#4C5746);color:#FFF8F0;font-size:14px;font-weight:700;display:flex;align-items:center;justify-content:center;flex-shrink:0;overflow:hidden;">' + escHtml(c.name.slice(0, 1)) + "</div>" +
              '<div style="min-width:0;">' +
                '<div style="font-size:13px;font-weight:700;color:#33261C;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">' + escHtml(c.name) + "</div>" +
                (isCur ? '<div style="font-size:10px;color:#9A8978;">当前会话</div>' : "") +
              "</div>" +
            "</div>" +
            '<span style="font-size:11px;font-weight:700;color:#5E6756;padding:3px 10px;border-radius:999px;background:rgba(94,103,86,0.12);flex-shrink:0;">转发</span>' +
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
              var normItems = await normalizeSelectedMessages(allMessages, selectedIds, userName, otherName);
              var msg = buildMergeForwardMessage({
                sourceChatData: sourceChatData,
                sourceCharName: otherName,
                userName: userName,
                isGroup: isGroup,
                title: title,
                items: normItems,
                forwardNote: note
              });
              var r = await sendMergeForwardToCharacter(c, msg, tl);
              mask.remove();
              flashToast("已将「" + title + "」转发至「" + c.name + "」" + (r && r.timelineLabel ? "（" + r.timelineLabel + "）" : ""));
              if (typeof o.onForwarded === "function") o.onForwarded({ charId: c.idStr, charName: c.name, msg: msg });
            } catch (err) {
              sending = false;
              flashToast("合并转发失败：" + ((err && err.message) || err));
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

  // ==================== 7. 传讯气泡卡片组件（仅显示「xxx和xxx的对话」标题） ====================

  function ChatMergeForwardCardBubble(props) {
    var React = global.React;
    if (!React || !props || !props.msg) return null;
    var h = React.createElement;
    var c = (props.msg.content && typeof props.msg.content === "object") ? props.msg.content : {};
    var count = Number(c.messageCount) || (Array.isArray(c.items) ? c.items.length : 0);

    return h(
      "div",
      {
        role: "button",
        tabIndex: 0,
        onClick: function (e) {
          if (e && e.stopPropagation) e.stopPropagation();
          openMergeDetailModal(c);
        },
        style: {
          width: "228px",
          maxWidth: "74vw",
          background: "linear-gradient(155deg, #FBF8F1 0%, #F1EAE0 100%)",
          border: "1px solid rgba(94, 103, 86, 0.28)",
          borderRadius: "14px",
          padding: "11px 13px 10px",
          cursor: "pointer",
          boxShadow: "0 4px 14px rgba(42, 34, 26, 0.1)",
          fontFamily: "'Noto Serif SC', 'Songti SC', -apple-system, sans-serif",
          textAlign: "left",
          userSelect: "none"
        }
      },
      h(
        "div",
        { style: { display: "flex", alignItems: "center", gap: "6px", marginBottom: "6px" } },
        h(
          "svg",
          { width: 14, height: 14, viewBox: "0 0 24 24", fill: "none", stroke: "#5E6756", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round" },
          h("path", { d: "M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" })
        ),
        h("span", { style: { fontSize: "10.5px", fontWeight: 700, color: "#5E6756", letterSpacing: "0.4px" } }, "聊天记录")
      ),
      h(
        "div",
        {
          style: {
            fontSize: "13.5px",
            fontWeight: 800,
            color: "#2B2118",
            lineHeight: 1.44,
            display: "-webkit-box",
            WebkitLineClamp: 2,
            WebkitBoxOrient: "vertical",
            overflow: "hidden",
            wordBreak: "break-word"
          }
        },
        String(c.title || "聊天记录")
      ),
      h(
        "div",
        {
          style: {
            marginTop: "8px",
            paddingTop: "6px",
            borderTop: "1px dashed rgba(94, 103, 86, 0.24)",
            fontSize: "10.5px",
            color: "#7E7062",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center"
          }
        },
        h("span", null, "共 " + count + " 条对话 · 点击展开全貌 ›")
      )
    );
  }

  return {
    version: "1.0.0",
    resolveUserDisplayName: resolveUserDisplayName,
    buildConversationTitle: buildConversationTitle,
    normalizeSelectedMessages: normalizeSelectedMessages,
    buildMergeForwardMessage: buildMergeForwardMessage,
    sendMergeForwardToCharacter: sendMergeForwardToCharacter,
    openMergeForwardPicker: openMergeForwardPicker,
    openMergeDetailModal: openMergeDetailModal,
    ChatMergeForwardCardBubble: ChatMergeForwardCardBubble,
    formatChatMergeForwardCardForLLM: formatChatMergeForwardCardForLLM
  };
});

