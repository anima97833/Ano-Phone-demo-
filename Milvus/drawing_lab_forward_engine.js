/**
 * Milvus/drawing_lab_forward_engine.js
 * 「张飞画室 · 传讯卡片转发（含主线/支线）、宣纸气泡、只读详情弹窗与 LLM 上下文格式化」独立引擎
 *
 * 严格遵循：
 * - .agents/skills/han-chat-card-forward/SKILL.md（5步标准转发流）
 * - .agents/skills/han-avatar-delivery/SKILL.md（单人名士过滤 + Number/String 双键头像解析）
 * - 全程 0 Emoji（手绘极简矢量 SVG）
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(root);
  } else {
    var api = factory(root);
    root.DrawingLabForwardEngine = api;
    root.DrawingLabCardBubble = api.DrawingLabCardBubble;
    root.formatDrawingLabCardForLLM = api.formatDrawingLabCardForLLM;
  }
})(typeof window !== "undefined" ? window : globalThis, function (global) {
  "use strict";

  var PICKER_MODAL_ID = "milvus-drawing-lab-forward-picker-modal";
  var DETAIL_MODAL_ID = "milvus-drawing-lab-forward-detail-modal";
  var TOAST_ID = "milvus-drawing-lab-forward-toast";

  var SVG_CLOSE = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>';
  var SVG_BRUSH = '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M18.5 3.5a2.1 2.1 0 0 1 3 3L9 19l-5 1.5L5.5 15.5z"/></svg>';

  function safeJsonParse(raw, fallback) {
    try { return JSON.parse(raw); } catch (_) { return fallback; }
  }

  function escHtml(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function pad2(n) {
    return n < 10 ? "0" + n : String(n);
  }

  function nowTimeStr(ts) {
    var d = new Date(ts || Date.now());
    return pad2(d.getHours()) + ":" + pad2(d.getMinutes());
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
        "z-index:100360;background:rgba(44,40,36,0.95);color:#F6F1E6;padding:9px 16px;" +
        "border-radius:999px;font-size:12px;font-weight:600;letter-spacing:0.4px;" +
        "box-shadow:0 10px 28px rgba(0,0,0,0.28);border:1px solid rgba(203,191,169,0.55);" +
        "max-width:88vw;text-align:center;pointer-events:none;transition:opacity 0.28s ease;" +
        "font-family:'Noto Serif SC','Songti SC',serif;";
      global.document.body.appendChild(el);
      setTimeout(function () { el.style.opacity = "0"; }, 2400);
      setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 2750);
    } catch (_) {}
  }

  // ==================== 1. han-avatar-delivery 单人名士筛选与头像解析 ====================

  function isValidSingleCharacter(c) {
    if (!c || typeof c !== "object") return false;
    var rawName = c.name || c.nickname || (c.profile && c.profile.name) || "";
    var n = String(rawName).trim();
    if (!n || n === "未知角色" || n === "未知" || n === "?" || n === "传讯名士") return false;
    var id = String(c.id == null ? "" : c.id).trim();
    if (!id) return false;
    if (
      c.isGroup || c.type === "group" || c.type === "decor" || c.type === "moments" || c.type === "system" ||
      id.indexOf("group") === 0 || id.indexOf("style_") === 0 || id === "moments_data" ||
      Array.isArray(c.members) || (c.profile && Array.isArray(c.profile.members))
    ) {
      return false;
    }
    return true;
  }

  function isUsableAvatarUrl(v) {
    if (!v || typeof v !== "string") return false;
    var s = v.trim();
    if (!s || s === "idb" || s.indexOf("idb:") === 0) return false;
    return /^(data:image\/|https?:\/\/|blob:|\/|\.\/|assets\/|Milvus\/|image\/)/i.test(s);
  }

  async function resolveCharAvatar(rawObj) {
    if (!rawObj) return "";
    var name = String(rawObj.name || rawObj.nickname || "").trim();
    var xiuyiMap = {};
    try {
      if (global.localStorage) {
        xiuyiMap = safeJsonParse(global.localStorage.getItem("绣衣楼头像") || "{}", {});
      }
    } catch (_) {}

    if (global.avatarStore && typeof global.avatarStore.get === "function") {
      var keys = [];
      if (rawObj.id !== undefined && rawObj.id !== null) {
        keys.push(rawObj.id);
        var strId = String(rawObj.id);
        if (keys.indexOf(strId) === -1) keys.push(strId);
        if (/^\d+$/.test(strId)) {
          var numId = Number(strId);
          if (keys.indexOf(numId) === -1) keys.push(numId);
        }
      }
      if (rawObj.avatarId && keys.indexOf(rawObj.avatarId) === -1) keys.push(rawObj.avatarId);
      for (var i = 0; i < keys.length; i++) {
        try {
          var val = await global.avatarStore.get(keys[i]);
          if (isUsableAvatarUrl(val)) return val;
        } catch (_) {}
      }
    }

    if (isUsableAvatarUrl(rawObj.avatar)) return rawObj.avatar;
    if (name && isUsableAvatarUrl(xiuyiMap[name])) return xiuyiMap[name];
    return "";
  }

  async function loadTargetCharacters() {
    var rawList = [];
    try {
      if (global.chatCharacterStore && typeof global.chatCharacterStore.getAll === "function") {
        var stored = await global.chatCharacterStore.getAll();
        if (Array.isArray(stored) && stored.length > 0) rawList = stored;
      }
    } catch (_) {}
    if (rawList.length === 0 && Array.isArray(global.__T8_LIVE_CHATS)) {
      rawList = global.__T8_LIVE_CHATS;
    }
    if (rawList.length === 0 && global.localStorage) {
      rawList = safeJsonParse(global.localStorage.getItem("t8_chat_list") || "[]", []);
    }

    var singles = rawList.filter(isValidSingleCharacter);
    var out = [];
    for (var i = 0; i < singles.length; i++) {
      var c = singles[i];
      var avatarUrl = await resolveCharAvatar(c);
      out.push({
        rawId: c.id,
        id: c.id,
        idStr: String(c.id),
        name: String(c.name || c.nickname || (c.profile && c.profile.name)).trim(),
        avatar: avatarUrl,
        rawObj: c,
      });
    }
    return out;
  }

  // ==================== 2. Step 1：构造标准转发卡片消息体 ====================

  function buildForwardCardMessage(doc, imageDataUrl, opts) {
    var now = Date.now();
    var timeStr = nowTimeStr(now);
    var title = String((doc && doc.title) || "墨宝").trim();
    var author = String((doc && doc.author) || "张飞").trim();
    var price = Math.max(200, Number(doc && doc.price) || 260);
    var subjectName = String((doc && doc.subjectName) || "").trim();
    var inscription = String((doc && doc.inscription) || "").trim();
    var strokeCount = Array.isArray(doc && doc.operations) ? doc.operations.length : (Number(doc && doc.strokeCount) || 0);
    var dialogue = Array.isArray(doc && doc.dialogue)
      ? doc.dialogue.slice(0, 8).map(function (d) {
          return {
            speaker: String((d && d.speaker) || "").trim(),
            text: String((d && d.text) || "").trim(),
          };
        }).filter(function (d) { return d.speaker && d.text; })
      : [];
    var forwardNote = String((opts && opts.forwardNote) || "").trim().slice(0, 120);

    return {
      id: "fwd_draw_" + now + "_" + Math.random().toString(36).slice(2, 6),
      type: "drawing_lab_card",
      isMe: true,
      sender: "user",
      timestamp: now,
      time: timeStr,
      text: "[张飞画室] 《" + title + "》(" + price + "金)",
      content: {
        title: title,
        author: author,
        subjectName: subjectName,
        price: price,
        strokeCount: strokeCount,
        inscription: inscription,
        dialogue: dialogue,
        image: imageDataUrl || "",
        forwardNote: forwardNote,
      },
    };
  }

  // ==================== 3. Step 2 & 3：主线 / 支线落库与传讯实时刷新 ====================

  async function persistForwardToTarget(charItem, cardMsg, timelineOpt) {
    var chStore = global.chatHistoryStore;
    if (!chStore || (typeof chStore.saveMessage !== "function" && typeof chStore.saveMessages !== "function")) {
      throw new Error("当前传讯存储模块未就绪，请先打开一次传讯后再试");
    }

    var rawBaseId = charItem.rawId !== undefined ? charItem.rawId : charItem.id;
    var isBranch = !!(timelineOpt && timelineOpt.isBranch && timelineOpt.branchId && timelineOpt.branchId !== "main");
    var targetStorageId = isBranch ? String(timelineOpt.storageId) : rawBaseId;

    var now = cardMsg.timestamp || Date.now();
    var timeStr = cardMsg.time || nowTimeStr(now);
    var msgsToSave = [cardMsg];
    var note = String((cardMsg.content && cardMsg.content.forwardNote) || "").trim();
    if (note) {
      msgsToSave.push({
        id: "fwd_draw_note_" + (now + 1) + "_" + Math.random().toString(36).slice(2, 5),
        type: "text",
        isMe: true,
        sender: "user",
        timestamp: now + 1,
        time: timeStr,
        text: note,
      });
    }

    if (typeof chStore.saveMessage === "function") {
      for (var i = 0; i < msgsToSave.length; i++) {
        await chStore.saveMessage(targetStorageId, msgsToSave[i]);
      }
    } else {
      var prevRes = typeof chStore.getMessages === "function" ? await chStore.getMessages(targetStorageId, 1, 500) : null;
      var prevList = Array.isArray(prevRes)
        ? prevRes
        : ((prevRes && Array.isArray(prevRes.messages)) ? prevRes.messages : []);
      await chStore.saveMessages(targetStorageId, prevList.concat(msgsToSave));
    }

    var previewText = note || cardMsg.text || "[张飞画室]";
    if (isBranch) {
      if (global.ChatBranchTimelineEngine && typeof global.ChatBranchTimelineEngine.updateBranchPreviewAfterForward === "function") {
        await global.ChatBranchTimelineEngine.updateBranchPreviewAfterForward(rawBaseId, timelineOpt.branchId, previewText, now);
      }
    } else {
      try {
        var lsHistKey = "t8_chat_history_" + targetStorageId;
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
              return c && String(c.id) === String(rawBaseId)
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

    try {
      if (typeof global.dispatchEvent === "function" && typeof global.CustomEvent === "function") {
        global.dispatchEvent(new global.CustomEvent("milvusChatMessagesUpdated", {
          detail: { chatId: targetStorageId, isBranch: isBranch },
        }));
        global.dispatchEvent(new global.CustomEvent("reloadChats"));
        global.dispatchEvent(new global.CustomEvent("t8-chat-updated", {
          detail: { chatId: targetStorageId, isBranch: isBranch },
        }));
      }
    } catch (_) {}

    return {
      ok: true,
      storageId: targetStorageId,
      isBranch: isBranch,
      timelineLabel: (timelineOpt && timelineOpt.timelineLabel) || "主线",
    };
  }

  // ==================== 4. Step 4B：LLM 上下文格式化器 ====================

  function formatDrawingLabCardForLLM(msg) {
    var role = (msg && msg.isMe === false) ? "assistant" : "user";
    var c = (msg && msg.content && typeof msg.content === "object") ? msg.content : {};
    var title = c.title || "墨宝";
    var author = c.author || "张飞";
    var price = c.price || 200;
    var lines = [
      "[用户从「张飞画室」转发了一幅画作卡片]",
      "画作名：《" + title + "》",
      "绘者：" + author + "（润格：" + price + " 金" + (c.strokeCount ? ("，共 " + c.strokeCount + " 笔") : "") + "）",
    ];
    if (c.subjectName) lines.push("画中主角/请画对象：" + c.subjectName);
    if (Array.isArray(c.dialogue) && c.dialogue.length) {
      lines.push("【画室现场对话】");
      for (var i = 0; i < c.dialogue.length; i++) {
        lines.push("- " + c.dialogue[i].speaker + "：「" + c.dialogue[i].text + "」");
      }
    } else if (c.inscription) {
      lines.push("张飞结语：「" + c.inscription + "」");
    }
    if (c.forwardNote) lines.push("用户附言：" + c.forwardNote);
    return { role: role, content: lines.join("\n") };
  }

  // ==================== 5. Step 4A：只读详情弹窗 & 传讯气泡 React 组件 ====================

  function openDetailModal(content) {
    if (!global.document || !global.document.body) return;
    var old = global.document.getElementById(DETAIL_MODAL_ID);
    if (old && old.parentNode) old.parentNode.removeChild(old);

    var c = content || {};
    var bg = global.document.createElement("div");
    bg.id = DETAIL_MODAL_ID;
    bg.style.cssText =
      "position:fixed;inset:0;z-index:100340;background:rgba(28,24,20,0.62);backdrop-filter:blur(4px);" +
      "display:flex;align-items:center;justify-content:center;padding:14px;font-family:'Noto Serif SC','Songti SC',serif;";

    var dlgHtml = Array.isArray(c.dialogue) && c.dialogue.length
      ? '<div style="display:flex;flex-direction:column;gap:6px;margin-top:8px;">' +
          c.dialogue.map(function (d) {
            var isZf = String(d.speaker || "").indexOf("张飞") !== -1;
            return '<div style="font-size:12px;line-height:1.5;color:#3D352D;display:flex;align-items:baseline;gap:6px;">' +
              '<span style="font-size:11px;font-weight:700;padding:1px 6px;border-radius:5px;flex-shrink:0;' +
                (isZf ? 'background:#2C2824;color:#F6F1E6;' : 'background:#E8DFCE;color:#3A3229;') + '">' +
                escHtml(d.speaker) + '</span>' +
              '<span>' + escHtml(d.text) + '</span>' +
            '</div>';
          }).join("") +
        '</div>'
      : (c.inscription ? '<div style="font-size:12px;color:#5D5346;margin-top:6px;">' + escHtml(c.inscription) + '</div>' : "");

    bg.innerHTML =
      '<div style="background:#FAF6ED;color:#2C2824;border:1px solid rgba(138,125,107,0.38);border-radius:16px;width:100%;max-width:440px;max-height:86vh;display:flex;flex-direction:column;overflow:hidden;box-shadow:0 18px 48px rgba(0,0,0,0.32);">' +
        '<div style="display:flex;align-items:center;justify-content:space-between;padding:11px 14px;border-bottom:1px solid rgba(138,125,107,0.22);">' +
          '<div style="font-size:14px;font-weight:700;">《' + escHtml(c.title || "墨宝") + '》 · ' + escHtml(c.author || "张飞") + '</div>' +
          '<button data-act="close" style="border:1px solid rgba(138,125,107,0.3);background:#F3ECE0;color:#2C2824;width:28px;height:28px;border-radius:8px;display:inline-flex;align-items:center;justify-content:center;cursor:pointer;">' + SVG_CLOSE + '</button>' +
        '</div>' +
        '<div style="padding:12px 14px;overflow-y:auto;">' +
          (c.image
            ? '<img src="' + escHtml(c.image) + '" style="width:100%;border-radius:10px;border:1px solid rgba(138,125,107,0.28);display:block;margin-bottom:10px;" />'
            : '') +
          '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;font-size:11px;color:#6E6254;">' +
            '<span style="padding:2px 8px;border-radius:999px;background:rgba(166,58,50,0.12);border:1px solid rgba(166,58,50,0.36);color:#9B2F27;font-weight:700;">润格 ' + escHtml(c.price || 200) + ' 金</span>' +
            (c.subjectName ? '<span>请画：' + escHtml(c.subjectName) + '</span>' : '') +
            (c.strokeCount ? '<span>共 ' + escHtml(c.strokeCount) + ' 笔</span>' : '') +
          '</div>' +
          dlgHtml +
          (c.forwardNote ? '<div style="margin-top:10px;padding:7px 9px;border-radius:8px;background:#F2EBD9;font-size:12px;color:#5A4F42;">附言：' + escHtml(c.forwardNote) + '</div>' : '') +
        '</div>' +
      '</div>';

    bg.addEventListener("click", function (ev) {
      if (ev.target === bg || ev.target.closest('[data-act="close"]')) bg.remove();
    });
    global.document.body.appendChild(bg);
  }

  function DrawingLabCardBubble(props) {
    var R = global.React;
    if (!R || typeof R.createElement !== "function") return null;
    var msg = (props && props.msg) || {};
    var c = (msg.content && typeof msg.content === "object") ? msg.content : {};
    var title = c.title || "墨宝";
    var author = c.author || "张飞";
    var price = c.price || 200;

    return R.createElement(
      "div",
      {
        onClick: function () { openDetailModal(c); },
        style: {
          width: "228px",
          maxWidth: "72vw",
          background: "#FAF6ED",
          border: "1px solid rgba(154,135,108,0.42)",
          borderRadius: "13px",
          overflow: "hidden",
          cursor: "pointer",
          color: "#2C2824",
          fontFamily: "'Noto Serif SC','Songti SC',serif",
          boxShadow: "0 4px 14px rgba(44,40,36,0.09)",
        },
      },
      c.image
        ? R.createElement("img", {
            src: c.image,
            alt: title,
            style: {
              width: "100%",
              height: "136px",
              objectFit: "cover",
              display: "block",
              borderBottom: "1px solid rgba(154,135,108,0.22)",
              background: "#EAE2D2",
            },
          })
        : null,
      R.createElement(
        "div",
        { style: { padding: "8px 10px" } },
        R.createElement(
          "div",
          {
            style: {
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              fontSize: "10px",
              color: "#8C7D6A",
              marginBottom: "3px",
            },
          },
          R.createElement("span", null, "张飞画室 · 墨宝"),
          R.createElement(
            "span",
            { style: { color: "#9B2F27", fontWeight: 700 } },
            price + " 金"
          )
        ),
        R.createElement(
          "div",
          {
            style: {
              fontSize: "13px",
              fontWeight: 700,
              color: "#2C2824",
              whiteSpace: "nowrap",
              overflow: "hidden",
              textOverflow: "ellipsis",
            },
          },
          "《" + title + "》"
        ),
        R.createElement(
          "div",
          {
            style: {
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              fontSize: "11px",
              color: "#6E6254",
              marginTop: "4px",
            },
          },
          R.createElement("span", null, author + "绘" + (c.subjectName ? (" · " + c.subjectName) : "")),
          R.createElement("span", { style: { color: "#9B2F27" } }, "详情 ›")
        )
      )
    );
  }

  // ==================== 6. 转发目标选择弹窗（含主线/支线） ====================

  async function openForwardPicker(doc, imageDataUrl) {
    if (!global.document || !global.document.body) return;
    var old = global.document.getElementById(PICKER_MODAL_ID);
    if (old && old.parentNode) old.parentNode.removeChild(old);

    var chars = await loadTargetCharacters();
    if (!chars.length) {
      flashToast("暂无可转发的传讯名士");
      return;
    }

    var bg = global.document.createElement("div");
    bg.id = PICKER_MODAL_ID;
    bg.style.cssText =
      "position:fixed;inset:0;z-index:100330;background:rgba(28,24,20,0.58);backdrop-filter:blur(4px);" +
      "display:flex;align-items:center;justify-content:center;padding:14px;font-family:'Noto Serif SC','Songti SC',serif;";

    var title = (doc && doc.title) || "墨宝";
    var price = Math.max(200, Number(doc && doc.price) || 260);

    bg.innerHTML =
      '<div style="background:#FAF6ED;color:#2C2824;border:1px solid rgba(138,125,107,0.36);border-radius:16px;width:100%;max-width:420px;max-height:84vh;display:flex;flex-direction:column;overflow:hidden;box-shadow:0 18px 48px rgba(0,0,0,0.28);">' +
        '<div style="display:flex;align-items:center;justify-content:space-between;padding:12px 14px;border-bottom:1px solid rgba(138,125,107,0.22);font-weight:700;font-size:14px;">' +
          '<span style="display:inline-flex;align-items:center;gap:6px;">' + SVG_BRUSH + '<span>转发画作至传讯</span></span>' +
          '<button data-act="close" style="border:1px solid rgba(138,125,107,0.3);background:#F3ECE0;color:#2C2824;width:28px;height:28px;border-radius:8px;display:inline-flex;align-items:center;justify-content:center;cursor:pointer;">' + SVG_CLOSE + '</button>' +
        '</div>' +
        '<div style="padding:11px 14px;overflow-y:auto;display:flex;flex-direction:column;gap:9px;">' +
          '<div style="font-size:12px;color:#6E6254;">《' + escHtml(title) + '》· 润格 ' + escHtml(price) + ' 金（支持选择主线或支线）</div>' +
          '<input id="dl-fwd-note-input" type="text" placeholder="附言（可选，会随画作卡片一同发出）" style="width:100%;box-sizing:border-box;border:1px solid rgba(138,125,107,0.35);background:#FFFDF9;color:#2C2824;border-radius:9px;padding:8px 10px;font-size:12px;font-family:inherit;outline:none;" />' +
          '<div style="display:flex;flex-direction:column;gap:7px;">' +
            chars.map(function (c, idx) {
              return '<div data-cidx="' + idx + '" style="display:flex;align-items:center;gap:10px;padding:8px 10px;border-radius:11px;border:1px solid rgba(138,125,107,0.25);background:#FFFDF9;cursor:pointer;">' +
                '<div style="width:36px;height:36px;border-radius:50%;overflow:hidden;background:#D7CBB6;display:flex;align-items:center;justify-content:center;font-size:13px;font-weight:700;color:#4E4438;flex-shrink:0;">' +
                  (c.avatar ? '<img src="' + escHtml(c.avatar) + '" style="width:100%;height:100%;object-fit:cover;" />' : escHtml(c.name.slice(0, 1))) +
                '</div>' +
                '<div style="flex:1;min-width:0;">' +
                  '<div style="font-size:13px;font-weight:700;">' + escHtml(c.name) + '</div>' +
                  '<div style="font-size:11px;color:#7D7162;">点击选择时间线并发送</div>' +
                '</div>' +
              '</div>';
            }).join("") +
          '</div>' +
        '</div>' +
      '</div>';

    bg.addEventListener("click", async function (ev) {
      if (ev.target === bg || ev.target.closest('[data-act="close"]')) {
        bg.remove();
        return;
      }
      var card = ev.target.closest("[data-cidx]");
      if (!card) return;
      var idx = Number(card.getAttribute("data-cidx"));
      var targetChar = chars[idx];
      if (!targetChar) return;
      var noteEl = bg.querySelector("#dl-fwd-note-input");
      var forwardNote = noteEl ? noteEl.value.trim() : "";

      var baseId = targetChar.rawId !== undefined ? targetChar.rawId : targetChar.id;
      var timelineOpt = { storageId: baseId, branchId: "main", isBranch: false, timelineLabel: "主线" };

      if (global.ChatBranchTimelineEngine && typeof global.ChatBranchTimelineEngine.pickTimelineForChar === "function") {
        try {
          var pickedTl = await global.ChatBranchTimelineEngine.pickTimelineForChar({
            rawId: baseId,
            id: baseId,
            name: targetChar.name,
          });
          if (!pickedTl) return;
          timelineOpt = pickedTl;
        } catch (_) {}
      }

      try {
        var cardMsg = buildForwardCardMessage(doc, imageDataUrl, { forwardNote: forwardNote });
        var res = await persistForwardToTarget(targetChar, cardMsg, timelineOpt);
        bg.remove();
        flashToast("已将《" + title + "》送至「" + targetChar.name + "」(" + res.timelineLabel + ")");
      } catch (err) {
        flashToast((err && err.message) || "转发失败");
      }
    });

    global.document.body.appendChild(bg);
  }

  return {
    openForwardPicker: openForwardPicker,
    openDetailModal: openDetailModal,
    buildForwardCardMessage: buildForwardCardMessage,
    persistForwardToTarget: persistForwardToTarget,
    DrawingLabCardBubble: DrawingLabCardBubble,
    formatDrawingLabCardForLLM: formatDrawingLabCardForLLM,
  };
});
