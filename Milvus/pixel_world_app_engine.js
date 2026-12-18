(function (global) {
  "use strict";

  var STORAGE_CHAR_KEY = "milvus_pixel_world_char_id";
  var ROOT_ID = "milvus-pixel-world-root";
  var STYLE_ID = "milvus-pixel-world-style";
  var IFRAME_VERSION = "1795720000534";

  // ===================== 1. 传讯名士过滤与头像解析 (han-avatar-delivery) =====================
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

  function isDirectImageUrl(s) {
    if (typeof s !== "string") return false;
    var v = s.trim();
    if (!v) return false;
    return (
      v.indexOf("data:image") === 0 ||
      v.indexOf("http://") === 0 ||
      v.indexOf("https://") === 0 ||
      v.indexOf("blob:") === 0 ||
      v.indexOf("/") === 0 ||
      v.indexOf("./") === 0 ||
      /\.(png|jpe?g|webp|gif|svg|avif)(\?.*)?$/i.test(v)
    );
  }

  function getXiuyiAvatarMap() {
    try {
      return JSON.parse(global.localStorage.getItem("绣衣楼头像") || "{}");
    } catch (_) {
      return {};
    }
  }

  async function resolveCharAvatar(raw, xiuyiAvatarMap) {
    var candidates = [];
    var pushCand = function (v) {
      if (v === undefined || v === null || v === "") return;
      if (typeof v === "string") {
        var trimmed = v.trim();
        if (!trimmed) return;
        if (candidates.indexOf(trimmed) < 0) candidates.push(trimmed);
        if (/^\d+$/.test(trimmed)) {
          var asNum = Number(trimmed);
          if (candidates.indexOf(asNum) < 0) candidates.push(asNum);
        }
      } else if (typeof v === "number" && isFinite(v)) {
        if (candidates.indexOf(v) < 0) candidates.push(v);
        var asStr = String(v);
        if (candidates.indexOf(asStr) < 0) candidates.push(asStr);
      }
    };

    var charName = "";
    if (raw && typeof raw === "object") {
      charName = String(raw.name || (raw.profile && raw.profile.name) || "").trim();
      pushCand(raw.avatar);
      if (raw.profile) pushCand(raw.profile.avatar);
      pushCand(raw.avatarId);
      pushCand(raw.id);
    }
    if (charName && xiuyiAvatarMap && xiuyiAvatarMap[charName]) {
      pushCand(xiuyiAvatarMap[charName]);
    }

    var store = global.avatarStore || null;
    for (var i = 0; i < candidates.length; i++) {
      var cand = candidates[i];
      if (typeof cand === "string" && isDirectImageUrl(cand)) {
        if (cand.indexOf("dicebear.com") >= 0) continue;
        return cand;
      }
      try {
        if (store && typeof store.get === "function") {
          var rec = await store.get(cand);
          var data = rec && (rec.avatarData || rec.data || rec.url);
          if (typeof data === "string" && isDirectImageUrl(data) && data.indexOf("dicebear.com") < 0) {
            return data;
          }
        }
      } catch (_) {}
      try {
        if (typeof global.resolveAvatarUrl === "function") {
          var resolved = await global.resolveAvatarUrl(cand, "");
          if (typeof resolved === "string" && isDirectImageUrl(resolved) && resolved.indexOf("dicebear.com") < 0) {
            return resolved;
          }
        }
      } catch (_) {}
    }
    return "";
  }

  async function loadSingleCharacters() {
    var list = [];
    try {
      if (global.chatCharacterStore && typeof global.chatCharacterStore.getAll === "function") {
        var all = await global.chatCharacterStore.getAll();
        if (Array.isArray(all)) {
          list = all.filter(isValidSingleCharacter);
        }
      }
    } catch (_) {}

    var xiuyiMap = getXiuyiAvatarMap();
    var out = [];
    for (var i = 0; i < list.length; i++) {
      var raw = list[i];
      var name = String(raw.name || (raw.profile && raw.profile.name) || "").trim();
      var avatarUrl = await resolveCharAvatar(raw, xiuyiMap);
      out.push({
        id: raw.id,
        idStr: String(raw.id),
        name: name,
        avatarUrl: avatarUrl,
        raw: raw
      });
    }
    return out;
  }

  // ===================== 2. 传讯游记卡片模型与 LLM 格式化 (han-chat-card-forward) =====================
  function buildForwardCardMessage(payload) {
    var p = payload && typeof payload === "object" ? payload : {};
    var zone = String(p.zone || "粉墙竹院").trim() || "粉墙竹院";
    var timeLabel = String(p.timeLabel || "晨").trim() || "晨";
    var weatherLabel = String(p.weatherLabel || "晴").trim() || "晴";
    var note = String(p.note || "").trim();
    var companionName = String(p.companionName || "").trim();
    var imageDataUrl = typeof p.imageDataUrl === "string" ? p.imageDataUrl : "";
    var now = Date.now();
    var cardId = "pw_" + now + "_" + Math.floor(Math.random() * 10000);
    var summary = "[青瓷像素游记] " + zone + "（" + timeLabel + " · " + weatherLabel + "）" + (note ? "：" + note : "");

    return {
      id: now + Math.floor(Math.random() * 1000),
      sender: "user",
      type: "pixel_world_card",
      text: summary,
      pixelWorldCard: {
        id: cardId,
        zone: zone,
        timeLabel: timeLabel,
        weatherLabel: weatherLabel,
        note: note,
        companionName: companionName,
        imageDataUrl: imageDataUrl,
        createdAt: now
      },
      timestamp: now
    };
  }

  function formatPixelWorldCardForLLM(msg) {
    if (!msg || typeof msg !== "object") return "";
    var card = msg.pixelWorldCard || msg.card || null;
    if (!card || typeof card !== "object") {
      return typeof msg.text === "string" ? msg.text : "[青瓷像素大世界游记明信片]";
    }
    var parts = [
      "[用户发来了一张青瓷像素大世界游记明信片]",
      "地点：" + (card.zone || "江南青瓷街区"),
      "天时与气象：" + (card.timeLabel || "晨") + " / " + (card.weatherLabel || "晴")
    ];
    if (card.companionName) {
      parts.push("同行名士：" + card.companionName);
    }
    if (card.note) {
      parts.push("用户附言：" + card.note);
    }
    return parts.join("｜");
  }

  function toStorageCharKey(rawCharId) {
    if (typeof rawCharId === "number" && isFinite(rawCharId)) return rawCharId;
    var s = String(rawCharId == null ? "" : rawCharId).trim();
    if (/^\d+$/.test(s)) return Number(s);
    return s;
  }

  async function readRecentChatHistory(rawCharId, limit) {
    var maxItems = limit || 30;
    try {
      if (!global.chatHistoryStore || typeof global.chatHistoryStore.get !== "function") return [];
      var key = toStorageCharKey(rawCharId);
      var rec = await global.chatHistoryStore.get(key);
      if (!rec && typeof key === "number") {
        rec = await global.chatHistoryStore.get(String(key));
      }
      var msgs = Array.isArray(rec) ? rec : (rec && Array.isArray(rec.messages) ? rec.messages : []);
      return msgs.slice(-maxItems);
    } catch (_) {
      return [];
    }
  }

  async function forwardCardToCharacter(charItem, payload) {
    if (!charItem || charItem.id == null) {
      throw new Error("未选择有效的传讯名士");
    }
    var store = global.chatHistoryStore;
    if (!store || typeof store.get !== "function" || typeof store.save !== "function") {
      throw new Error("传讯记录仓库未就绪");
    }

    var storageKey = toStorageCharKey(charItem.id);
    var timelineLabel = "主线";

    if (
      global.ChatBranchTimelineEngine &&
      typeof global.ChatBranchTimelineEngine.pickTimelineForChar === "function"
    ) {
      var picked = await global.ChatBranchTimelineEngine.pickTimelineForChar(
        charItem.id,
        charItem.name || ""
      );
      if (!picked || picked.cancelled) {
        return { cancelled: true };
      }
      if (picked.isBranch && picked.timelineKey) {
        storageKey = String(picked.timelineKey);
        timelineLabel = picked.label || "支线";
      } else {
        storageKey = toStorageCharKey(charItem.id);
        timelineLabel = picked.label || "主线";
      }
    }

    var record = await store.get(storageKey);
    if (!record && typeof storageKey === "number") {
      record = await store.get(String(storageKey));
    }
    var prevMessages = [];
    if (Array.isArray(record)) {
      prevMessages = record.slice();
    } else if (record && Array.isArray(record.messages)) {
      prevMessages = record.messages.slice();
    }

    var newMsg = buildForwardCardMessage(payload);
    var updated = prevMessages.concat([newMsg]);
    await store.save(storageKey, updated);

    try {
      global.dispatchEvent(new CustomEvent("milvusChatMessagesUpdated", {
        detail: { charId: charItem.id, storageKey: storageKey, message: newMsg }
      }));
    } catch (_) {}
    try {
      global.dispatchEvent(new CustomEvent("reloadChats"));
    } catch (_) {}
    try {
      global.dispatchEvent(new CustomEvent("t8-chat-updated", {
        detail: { charId: charItem.id, storageKey: storageKey }
      }));
    } catch (_) {}

    return {
      cancelled: false,
      charName: charItem.name || "",
      timelineLabel: timelineLabel,
      message: newMsg
    };
  }

  // ===================== 3. 同行名士实景 AI 闲谈 =====================
  function extractCharacterSixDim(raw) {
    if (!raw || typeof raw !== "object") return "";
    var p = raw.profile && typeof raw.profile === "object" ? raw.profile : {};
    var name = raw.name || p.name || "名士";
    var id = raw.id != null ? String(raw.id) : "";
    var mbti = raw.mbti || p.mbti || "";
    var zodiac = raw.zodiac || raw.constellation || p.zodiac || p.constellation || "";
    var speechStyle = raw.speechStyle || raw.languageStyle || p.speechStyle || p.languageStyle || "";
    var personality = raw.personality || raw.traits || p.personality || p.traits || "";
    var background = raw.background || raw.bio || raw.setting || p.background || p.bio || p.setting || "";

    var lines = [
      "角色姓名：" + name + (id ? "（ID：" + id + "）" : "")
    ];
    if (mbti) lines.push("MBTI 性格类型：" + mbti);
    if (zodiac) lines.push("星座：" + zodiac);
    if (speechStyle) lines.push("语言风格：" + speechStyle);
    if (personality) lines.push("性格特点：" + personality);
    if (background) lines.push("个人背景：" + String(background).slice(0, 500));
    return lines.join("\n");
  }

  async function buildWorldBookPrompt(sceneText) {
    try {
      if (typeof global.getWorldBookContext === "function") {
        var wb = await global.getWorldBookContext(sceneText || "江南青瓷街区");
        if (typeof wb === "string" && wb.trim()) return wb.trim().slice(0, 1200);
      }
    } catch (_) {}
    try {
      var rawWb = global.localStorage.getItem("worldBooks") || global.localStorage.getItem("milvus_world_books");
      if (rawWb) {
        var arr = JSON.parse(rawWb);
        if (Array.isArray(arr)) {
          var enabled = arr
            .filter(function (x) { return x && x.enabled !== false && (x.content || x.description); })
            .slice(0, 6)
            .map(function (x) { return (x.title || x.name || "世界书") + "：" + String(x.content || x.description).slice(0, 180); });
          if (enabled.length) return enabled.join("\n");
        }
      }
    } catch (_) {}
    return "";
  }

  async function generateCompanionSceneRemark(charItem, sceneState) {
    if (!charItem || !charItem.raw) {
      throw new Error("请先选择一位同行名士");
    }
    var zone = (sceneState && sceneState.zone) || "粉墙竹院";
    var timeLabel = (sceneState && sceneState.timeLabel) || "晨";
    var weatherLabel = (sceneState && sceneState.weatherLabel) || "晴";

    if (typeof global.sendToLLM !== "function") {
      return "此刻" + zone + "正好是" + timeLabel + "时" + weatherLabel + "景，倒也清净，随你再走走看看。";
    }

    var profileText = extractCharacterSixDim(charItem.raw);
    var wbText = await buildWorldBookPrompt(zone + " " + timeLabel + " " + weatherLabel);
    var recentMsgs = await readRecentChatHistory(charItem.id, 30);
    var historySnippet = recentMsgs
      .slice(-12)
      .map(function (m) {
        var who = m && m.sender === "user" ? "用户" : (charItem.name || "名士");
        var txt = (m && (m.text || m.content)) || "";
        if (m && m.type === "pixel_world_card") txt = formatPixelWorldCardForLLM(m);
        return who + "：" + String(txt).replace(/\s+/g, " ").slice(0, 80);
      })
      .filter(Boolean)
      .join("\n");

    var systemPrompt = [
      "你正在扮演传讯名士「" + charItem.name + "」，与用户一同漫步在《青瓷像素大世界》的江南古风街区中。",
      "请严格贴合你的角色设定、语言风格与过往相处记忆，针对眼前所见的地点、天时与气象说一句自然有活人感的实景闲谈。",
      "要求：仅输出 1~2 句话（24~68 字），不要带引号、不要加旁白或动作括号、不要使用任何 Emoji。",
      "",
      "【角色配置】",
      profileText,
      wbText ? ("\n【世界书设定】\n" + wbText) : "",
      historySnippet ? ("\n【近期传讯记忆】\n" + historySnippet) : ""
    ].filter(Boolean).join("\n");

    var userPrompt = "此刻我们正停留在「" + zone + "」，天时为「" + timeLabel + "」，气象为「" + weatherLabel + "」。请以你的口吻对我说一句此刻的实景感想。";

    var reply = await global.sendToLLM(
      [
        { role: "system", content: systemPrompt },
        { role: "user", content: userPrompt }
      ],
      { temperature: 0.85, max_tokens: 140 }
    );

    var text = "";
    if (typeof reply === "string") {
      text = reply;
    } else if (reply && typeof reply === "object") {
      text = reply.content || reply.text || (reply.choices && reply.choices[0] && reply.choices[0].message && reply.choices[0].message.content) || "";
    }
    text = String(text || "").replace(/^["“「『]+|["”」』]+$/g, "").trim();
    if (!text) {
      text = "这「" + zone + "」的" + timeLabel + "色与" + weatherLabel + "气颇合心意，不如再往前细看几步。";
    }
    return text.slice(0, 120);
  }

  // ===================== 4. 纯矢量 SVG 图标 (0 Emoji) =====================
  function svgBack() {
    return '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg>';
  }
  function svgUser() {
    return '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="4"/><path d="M4.5 20c1.3-3.6 4.1-5.5 7.5-5.5s6.2 1.9 7.5 5.5"/></svg>';
  }
  function svgChat() {
    return '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/></svg>';
  }
  function svgPostcard() {
    return '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="M3 15l5-4 4 3 3-2.5 6 4.5"/><circle cx="8.5" cy="9.5" r="1.2"/></svg>';
  }
  function svgClose() {
    return '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>';
  }
  function svgCheck() {
    return '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 13l4 4L19 7"/></svg>';
  }
  function svgBind() {
    return '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>';
  }
  function svgPuzzle() {
    return '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M19.4 13.5h-1.6a1.8 1.8 0 0 1 0-3.6h1.6V6.8a1.4 1.4 0 0 0-1.4-1.4h-3.1V3.8a1.8 1.8 0 0 0-3.6 0v1.6H8.2a1.4 1.4 0 0 0-1.4 1.4v3.1h1.6a1.8 1.8 0 0 1 0 3.6H6.8v3.1a1.4 1.4 0 0 0 1.4 1.4h3.1v-1.6a1.8 1.8 0 0 1 3.6 0V18h3.1a1.4 1.4 0 0 0 1.4-1.4z"/></svg>';
  }

  function escapeHtml(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  // ===================== 5. 样式注入 =====================
  function ensureStyles() {
    if (typeof document === "undefined") return;
    if (document.getElementById(STYLE_ID)) return;
    var style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = [
      "#" + ROOT_ID + " {",
      "  position: fixed; inset: 0; z-index: 9850;",
      "  display: flex; flex-direction: column;",
      "  background: #dfeee7; color: #244542;",
      "  font-family: -apple-system, BlinkMacSystemFont, 'PingFang SC', 'Microsoft YaHei', sans-serif;",
      "}",
      ".mpw-topbar {",
      "  flex: 0 0 auto;",
      "  display: flex; align-items: center; justify-content: space-between; gap: 6px;",
      "  padding: calc(env(safe-area-inset-top, 0px) + 6px) 10px 6px;",
      "  background: linear-gradient(180deg, #edf6f1 0%, #e1efe8 100%);",
      "  border-bottom: 1px solid #bfd7ce;",
      "  box-shadow: 0 2px 8px rgba(36, 69, 66, 0.08);",
      "  min-height: 46px;",
      "}",
      ".mpw-top-left, .mpw-top-right {",
      "  display: flex; align-items: center; gap: 6px; min-width: 0;",
      "}",
      ".mpw-btn {",
      "  display: inline-flex; align-items: center; justify-content: center; gap: 4px;",
      "  height: 32px; padding: 0 9px; border-radius: 999px;",
      "  border: 1px solid #b5d2c7; background: #f8fcfa; color: #244542;",
      "  font-size: 12px; font-weight: 600; white-space: nowrap; cursor: pointer;",
      "  transition: transform 0.12s ease, background 0.15s ease;",
      "}",
      ".mpw-btn:active { transform: scale(0.96); }",
      ".mpw-btn:disabled { opacity: 0.55; cursor: not-allowed; }",
      ".mpw-btn-primary { background: #3e756d; border-color: #32635c; color: #f6fbf9; }",
      ".mpw-btn-icon { width: 32px; padding: 0; }",
      ".mpw-title {",
      "  font-size: 13px; font-weight: 700; color: #20413e; letter-spacing: 0.04em;",
      "  white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 96px;",
      "}",
      ".mpw-avatar-mini {",
      "  width: 20px; height: 20px; border-radius: 50%; object-fit: cover;",
      "  border: 1px solid #96bfb1; background: #d6eae1; flex-shrink: 0;",
      "}",
      ".mpw-char-name { max-width: 58px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }",
      ".mpw-stage { flex: 1 1 auto; position: relative; min-height: 0; background: #cfe3da; }",
      ".mpw-iframe { width: 100%; height: 100%; border: 0; display: block; background: #cfe3da; }",
      ".mpw-toast {",
      "  position: absolute; left: 50%; top: 12px; transform: translateX(-50%);",
      "  padding: 6px 14px; border-radius: 999px; background: rgba(29, 58, 55, 0.92);",
      "  color: #f3faf7; font-size: 12px; font-weight: 500; z-index: 40;",
      "  pointer-events: none; white-space: nowrap; box-shadow: 0 4px 12px rgba(0,0,0,0.18);",
      "}",
      ".mpw-modal-mask {",
      "  position: fixed; inset: 0; z-index: 9920; background: rgba(20, 38, 36, 0.48);",
      "  display: flex; align-items: center; justify-content: center; padding: 16px;",
      "}",
      ".mpw-modal {",
      "  width: 100%; max-width: 360px; max-height: 82vh; overflow: hidden;",
      "  display: flex; flex-direction: column;",
      "  background: #f6fbf8; border: 1px solid #bad3c9; border-radius: 16px;",
      "  box-shadow: 0 14px 36px rgba(20, 44, 41, 0.24); color: #244542;",
      "}",
      ".mpw-modal-hd {",
      "  display: flex; align-items: center; justify-content: space-between;",
      "  padding: 12px 14px; border-bottom: 1px solid #d5e6df; background: #ebf5f0;",
      "}",
      ".mpw-modal-title { font-size: 14px; font-weight: 700; }",
      ".mpw-modal-bd { padding: 12px 14px; overflow-y: auto; flex: 1 1 auto; }",
      ".mpw-modal-ft {",
      "  display: flex; align-items: center; justify-content: flex-end; gap: 8px;",
      "  padding: 10px 14px; border-top: 1px solid #d5e6df; background: #eff7f3;",
      "}",
      ".mpw-char-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }",
      ".mpw-char-card {",
      "  display: flex; flex-direction: column; align-items: center; gap: 5px;",
      "  padding: 8px 6px; border-radius: 12px; border: 1px solid #cbe0d7;",
      "  background: #ffffff; cursor: pointer; position: relative;",
      "}",
      ".mpw-char-card.active { border-color: #3e756d; background: #e8f5ef; box-shadow: 0 0 0 1px #3e756d; }",
      ".mpw-bound-badge { position: absolute; top: 4px; right: 4px; font-size: 9px; padding: 1px 5px; border-radius: 999px; background: #3e756d; color: #f6fbf9; font-weight: 700; }",
      ".mpw-char-avatar {",
      "  width: 44px; height: 44px; border-radius: 50%; object-fit: cover;",
      "  background: #d7eae1; border: 1px solid #b5d2c7;",
      "  display: flex; align-items: center; justify-content: center; font-weight: 700; color: #2e5d56;",
      "}",
      ".mpw-char-label { font-size: 12px; font-weight: 600; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }",
      ".mpw-snap-preview {",
      "  width: 100%; border-radius: 10px; border: 1px solid #c3dad0; display: block;",
      "  background: #d9ece4; max-height: 180px; object-fit: cover;",
      "}",
      ".mpw-meta-row { display: flex; flex-wrap: wrap; gap: 6px; margin: 8px 0; }",
      ".mpw-tag { font-size: 11px; padding: 2px 8px; border-radius: 999px; background: #e2f1ea; color: #29554f; font-weight: 600; }",
      ".mpw-textarea {",
      "  width: 100%; box-sizing: border-box; min-height: 58px; resize: none;",
      "  border-radius: 10px; border: 1px solid #bdd6cc; padding: 8px 10px;",
      "  font-size: 12px; color: #244542; background: #ffffff; outline: none; margin-bottom: 10px;",
      "}",
      ".mpw-section-label { font-size: 12px; font-weight: 700; color: #315a54; margin: 8px 0 6px; }"
    ].join("\n");
    document.head.appendChild(style);
  }

  // ===================== 6. 独立外壳状态与桥接控制器 =====================
  var runtime = {
    isOpen: false,
    rootEl: null,
    iframeEl: null,
    portalCtrl: null,
    stardewCtrl: null,
    toastTimer: null,
    characters: [],
    selectedChar: null,
    sceneState: { zone: "粉墙竹院", timeLabel: "晨", weatherLabel: "晴" },
    aiBusy: false,
    npcTalkSeq: 0,
    activeWorkshopTarget: { type: "user", charId: "", name: "自己" },
    pendingReqs: {},
    messageHandler: null
  };

  function showToast(text) {
    if (!runtime.rootEl) return;
    var stage = runtime.rootEl.querySelector(".mpw-stage");
    if (!stage) return;
    var old = stage.querySelector(".mpw-toast");
    if (old) old.remove();
    var el = document.createElement("div");
    el.className = "mpw-toast";
    el.textContent = String(text || "");
    stage.appendChild(el);
    if (runtime.toastTimer) clearTimeout(runtime.toastTimer);
    runtime.toastTimer = setTimeout(function () {
      if (el.parentNode) el.parentNode.removeChild(el);
    }, 2400);
  }

  function postToIframe(msg) {
    if (runtime.portalCtrl && typeof runtime.portalCtrl.postToActive === "function") {
      return runtime.portalCtrl.postToActive(msg);
    }
    if (!runtime.iframeEl || !runtime.iframeEl.contentWindow) return false;
    try {
      runtime.iframeEl.contentWindow.postMessage(msg, "*");
      return true;
    } catch (_) {
      return false;
    }
  }

  function updateTopbarForPortalMode(info) {
    if (!runtime.rootEl) return;
    var isIndoor = !!(info && info.isIndoor);
    var house = info && info.house;
    var backSpan = runtime.rootEl.querySelector("[data-act='back'] span");
    var titleEl = runtime.rootEl.querySelector(".mpw-title");
    var bindBtn = runtime.rootEl.querySelector("[data-act='bind-outfit']");
    if (backSpan) backSpan.textContent = isIndoor ? "出门" : "返回";
    if (titleEl) titleEl.textContent = isIndoor && house && house.name ? house.name : "青瓷像素世界";
    if (bindBtn) bindBtn.style.display = isIndoor ? "inline-flex" : "none";
    if (isIndoor) {
      runtime.activeWorkshopTarget = { type: "user", charId: "", name: "自己" };
      if (runtime.stardewCtrl) runtime.stardewCtrl.close();
    } else {
      syncOutdoorWorldRoster();
    }
  }

  function syncActivePlugins() {
    if (!global.PixelWorldPluginEngine || typeof global.PixelWorldPluginEngine.getEnabledPluginsPayload !== "function") return;
    if (runtime.iframeEl && runtime.iframeEl.contentWindow) {
      try {
        runtime.iframeEl.contentWindow.postMessage({
          type: "milvus:syncPlugins",
          plugins: global.PixelWorldPluginEngine.getEnabledPluginsPayload("world")
        }, "*");
      } catch (_) {}
    }
    if (runtime.portalCtrl && runtime.portalCtrl.isIndoor()) {
      runtime.portalCtrl.postToActive({
        type: "milvus:syncPlugins",
        plugins: global.PixelWorldPluginEngine.getEnabledPluginsPayload("workshop")
      });
    }
  }

  function syncOutdoorWorldRoster() {
    if (!runtime.iframeEl || !runtime.iframeEl.contentWindow) return;
    if (!global.PixelWorldRosterEngine || typeof global.PixelWorldRosterEngine.buildWorldRosterPayload !== "function") return;
    var payload = global.PixelWorldRosterEngine.buildWorldRosterPayload(runtime.characters);
    try {
      runtime.iframeEl.contentWindow.postMessage({
        type: "milvus:syncWorldRoster",
        payload: payload
      }, "*");
    } catch (_) {}
  }

  function postNpcBubble(charId, text, thinking) {
    if (!runtime.iframeEl || !runtime.iframeEl.contentWindow) return;
    try {
      runtime.iframeEl.contentWindow.postMessage({
        type: "milvus:npcBubble",
        charId: String(charId || ""),
        text: String(text || ""),
        thinking: !!thinking,
        durationMs: thinking ? 15000 : 7500
      }, "*");
    } catch (_) {}
  }

  async function requestNpcDialogueReply(charItem, envData, userSay, sessionTurns) {
    var seq = ++runtime.npcTalkSeq;
    var cid = String((charItem && (charItem.idStr || charItem.id)) || (envData && envData.charId) || "");
    var speaker = (charItem && charItem.name) || (envData && envData.charName) || "名士";
    postNpcBubble(cid, "", true);
    try {
      var replyText = "";
      if (global.PixelWorldRosterEngine && typeof global.PixelWorldRosterEngine.generateNpcDialogue === "function") {
        replyText = await global.PixelWorldRosterEngine.generateNpcDialogue(
          charItem || { id: cid, name: speaker },
          envData || {},
          userSay || "",
          sessionTurns || []
        );
      } else {
        replyText = "此刻「" + ((envData && envData.zone) || "青瓷街区") + "」景致甚佳，恰巧与你同行一程。";
      }
      if (seq !== runtime.npcTalkSeq) return;
      postNpcBubble(cid, replyText, false);
      if (runtime.stardewCtrl) {
        runtime.stardewCtrl.showReply(replyText);
      } else if (runtime.iframeEl && runtime.iframeEl.contentWindow) {
        runtime.iframeEl.contentWindow.postMessage({
          type: "milvus:injectDialog",
          speaker: speaker,
          text: replyText
        }, "*");
      }
    } catch (_) {
      if (seq !== runtime.npcTalkSeq) return;
      var fallback = "此处清风正好，待会儿再与你细说。";
      postNpcBubble(cid, fallback, false);
      if (runtime.stardewCtrl) runtime.stardewCtrl.showReply(fallback);
    }
  }

  async function handleNpcTalkRequest(data) {
    if (!data || !data.charId) return;
    var cid = String(data.charId);
    var charItem = runtime.characters.find(function (c) { return c.idStr === cid; }) || {
      id: cid,
      idStr: cid,
      name: data.charName || "名士",
      avatarUrl: ""
    };
    if (runtime.stardewCtrl) {
      runtime.stardewCtrl.openThinking(charItem, data);
    }
    requestNpcDialogueReply(charItem, data, "", []);
  }

  function openOutfitBindModal() {
    if (!runtime.rootEl) return;
    if (!global.PixelWorldRosterEngine) {
      showToast("捏人绑定引擎尚未就绪");
      return;
    }
    var eng = global.PixelWorldRosterEngine;
    var activePersona = eng.readActiveUserPersona ? eng.readActiveUserPersona() : null;
    var userLabel = (activePersona && activePersona.name) ? ("自己·" + activePersona.name) : "自己（主角）";
    var selectedTarget = { type: "user", charId: "", name: userLabel };

    var mask = document.createElement("div");
    mask.className = "mpw-modal-mask";

    function renderBindGrid() {
      var bindings = eng.loadBindings();
      var userBound = !!(bindings && bindings.user);
      var userActive = selectedTarget.type === "user";
      var cards = [
        '<button type="button" class="mpw-char-card' + (userActive ? " active" : "") + '" data-bind-type="user" data-bind-id="">' +
          (userBound ? '<span class="mpw-bound-badge">已绑</span>' : "") +
          '<div class="mpw-char-avatar">我</div>' +
          '<span class="mpw-char-label">' + escapeHtml(userLabel) + "</span>" +
        "</button>"
      ];
      runtime.characters.forEach(function (c) {
        var isBound = !!(bindings && bindings.chars && bindings.chars[c.idStr]);
        var active = selectedTarget.type === "char" && selectedTarget.charId === c.idStr;
        var av = c.avatarUrl
          ? '<img class="mpw-char-avatar" src="' + escapeHtml(c.avatarUrl) + '" alt="">'
          : '<div class="mpw-char-avatar">' + escapeHtml(c.name.slice(0, 1)) + "</div>";
        cards.push(
          '<button type="button" class="mpw-char-card' + (active ? " active" : "") + '" data-bind-type="char" data-bind-id="' + escapeHtml(c.idStr) + '" data-bind-name="' + escapeHtml(c.name) + '">' +
            (isBound ? '<span class="mpw-bound-badge">已绑</span>' : "") +
            av +
            '<span class="mpw-char-label">' + escapeHtml(c.name) + "</span>" +
          "</button>"
        );
      });
      return cards.join("");
    }

    mask.innerHTML = [
      '<div class="mpw-modal">',
      '  <div class="mpw-modal-hd">',
      '    <span class="mpw-modal-title">工坊捏人形象绑定</span>',
      '    <button type="button" class="mpw-btn mpw-btn-icon" data-close="1">' + svgClose() + "</button>",
      "  </div>",
      '  <div class="mpw-modal-bd">',
      '    <div style="font-size:12px;color:#4a6f68;margin-bottom:8px;line-height:1.5;">选择要装扮的对象：可先载入其形象到工坊微调，或把当前工坊造型一键绑定，出门回到街区即刻生效。</div>',
      '    <div class="mpw-char-grid" data-bind-grid="1">' + renderBindGrid() + "</div>",
      "  </div>",
      '  <div class="mpw-modal-ft">',
      '    <button type="button" class="mpw-btn" data-load-look="1">载入造型</button>',
      '    <button type="button" class="mpw-btn mpw-btn-primary" data-save-look="1">' + svgCheck() + "<span>绑定当前造型</span></button>",
      "  </div>",
      "</div>"
    ].join("");

    mask.addEventListener("click", async function (ev) {
      if (ev.target === mask || ev.target.closest("[data-close]")) {
        mask.remove();
        return;
      }
      var cardBtn = ev.target.closest("[data-bind-type]");
      if (cardBtn) {
        var bType = cardBtn.getAttribute("data-bind-type");
        var bId = cardBtn.getAttribute("data-bind-id") || "";
        var bName = cardBtn.getAttribute("data-bind-name") || userLabel;
        selectedTarget = { type: bType, charId: bId, name: bName };
        var grid = mask.querySelector("[data-bind-grid]");
        if (grid) grid.innerHTML = renderBindGrid();
        return;
      }
      if (ev.target.closest("[data-load-look]")) {
        var existing = eng.getBindingFor(selectedTarget.type, selectedTarget.charId);
        var outfitToLoad = existing && existing.outfit
          ? existing.outfit
          : (selectedTarget.type === "char" ? eng.buildDefaultOutfitForChar(selectedTarget.charId, selectedTarget.name) : null);
        if (!outfitToLoad) {
          showToast("「" + selectedTarget.name + "」尚未绑定专属造型，可直接捏好后绑定");
          return;
        }
        runtime.activeWorkshopTarget = {
          type: selectedTarget.type,
          charId: selectedTarget.charId,
          name: selectedTarget.name
        };
        postToIframe({
          type: "milvus:loadOutfit",
          outfit: outfitToLoad,
          customSprites: (existing && existing.customSprites) || [],
          label: selectedTarget.name
        });
        showToast("已载入「" + selectedTarget.name + "」的像素造型");
        mask.remove();
        return;
      }
      var saveBtn = ev.target.closest("[data-save-look]");
      if (saveBtn) {
        saveBtn.disabled = true;
        var exported = await requestIframe("milvus:exportOutfit", 2200);
        if (!exported || !exported.outfit) {
          showToast("读取工坊造型失败，请稍后重试");
          saveBtn.disabled = false;
          return;
        }
        runtime.activeWorkshopTarget = {
          type: selectedTarget.type,
          charId: selectedTarget.charId,
          name: selectedTarget.name
        };
        if (selectedTarget.type === "user") {
          eng.saveUserBinding(exported.outfit, exported.customSprites || []);
        } else {
          eng.saveCharBinding(selectedTarget.charId, selectedTarget.name, exported.outfit, exported.customSprites || []);
        }
        syncOutdoorWorldRoster();
        showToast("已为「" + selectedTarget.name + "」绑定像素造型，出门可见");
        mask.remove();
      }
    });

    runtime.rootEl.appendChild(mask);
  }

  function requestIframe(type, timeoutMs) {
    return new Promise(function (resolve) {
      var reqId = "req_" + Date.now() + "_" + Math.floor(Math.random() * 100000);
      var timer = setTimeout(function () {
        delete runtime.pendingReqs[reqId];
        resolve(null);
      }, timeoutMs || 2600);

      runtime.pendingReqs[reqId] = function (data) {
        clearTimeout(timer);
        delete runtime.pendingReqs[reqId];
        resolve(data);
      };

      if (!postToIframe({ type: type, reqId: reqId })) {
        clearTimeout(timer);
        delete runtime.pendingReqs[reqId];
        resolve(null);
      }
    });
  }

  function updateCompanionButtonUI() {
    if (!runtime.rootEl) return;
    var btn = runtime.rootEl.querySelector("[data-act='pick-char']");
    if (!btn) return;
    var ch = runtime.selectedChar;
    if (ch) {
      var avatarHtml = ch.avatarUrl
        ? '<img class="mpw-avatar-mini" src="' + escapeHtml(ch.avatarUrl) + '" alt="">'
        : svgUser();
      btn.innerHTML = avatarHtml + '<span class="mpw-char-name">' + escapeHtml(ch.name) + "</span>";
    } else {
      btn.innerHTML = svgUser() + '<span class="mpw-char-name">同行名士</span>';
    }
  }

  function openCompanionPickerModal() {
    if (!runtime.rootEl) return;
    var mask = document.createElement("div");
    mask.className = "mpw-modal-mask";
    var cardsHtml = runtime.characters.length
      ? runtime.characters.map(function (c) {
          var active = runtime.selectedChar && runtime.selectedChar.idStr === c.idStr;
          var av = c.avatarUrl
            ? '<img class="mpw-char-avatar" src="' + escapeHtml(c.avatarUrl) + '" alt="">'
            : '<div class="mpw-char-avatar">' + escapeHtml(c.name.slice(0, 1)) + "</div>";
          return (
            '<button type="button" class="mpw-char-card' + (active ? " active" : "") + '" data-char-id="' + escapeHtml(c.idStr) + '">' +
              av +
              '<span class="mpw-char-label">' + escapeHtml(c.name) + "</span>" +
            "</button>"
          );
        }).join("")
      : '<div style="font-size:12px;color:#5a7b75;padding:16px 0;text-align:center;">暂无传讯名士，请先在传讯中添加角色</div>';

    mask.innerHTML = [
      '<div class="mpw-modal">',
      '  <div class="mpw-modal-hd">',
      '    <span class="mpw-modal-title">选择同行名士</span>',
      '    <button type="button" class="mpw-btn mpw-btn-icon" data-close="1">' + svgClose() + "</button>",
      "  </div>",
      '  <div class="mpw-modal-bd">',
      '    <div class="mpw-char-grid">' + cardsHtml + "</div>",
      "  </div>",
      '  <div class="mpw-modal-ft">',
      '    <button type="button" class="mpw-btn" data-clear="1">暂不同行</button>',
      '    <button type="button" class="mpw-btn mpw-btn-primary" data-close="1">完成</button>',
      "  </div>",
      "</div>"
    ].join("");

    mask.addEventListener("click", function (ev) {
      if (ev.target === mask || ev.target.closest("[data-close]")) {
        mask.remove();
        return;
      }
      if (ev.target.closest("[data-clear]")) {
        runtime.selectedChar = null;
        try { global.localStorage.removeItem(STORAGE_CHAR_KEY); } catch (_) {}
        updateCompanionButtonUI();
        showToast("已切换为独自漫游");
        mask.remove();
        return;
      }
      var cardBtn = ev.target.closest("[data-char-id]");
      if (cardBtn) {
        var cid = cardBtn.getAttribute("data-char-id");
        var found = runtime.characters.find(function (x) { return x.idStr === cid; });
        if (found) {
          runtime.selectedChar = found;
          try { global.localStorage.setItem(STORAGE_CHAR_KEY, found.idStr); } catch (_) {}
          updateCompanionButtonUI();
          postToIframe({ type: "milvus:setCompanion", name: found.name, charId: found.idStr });
          showToast("已邀请「" + found.name + "」同行");
          mask.remove();
        }
      }
    });

    runtime.rootEl.appendChild(mask);
  }

  async function handleCompanionTalk() {
    if (runtime.aiBusy) return;
    if (!runtime.selectedChar) {
      showToast("请先选择一位同行名士");
      openCompanionPickerModal();
      return;
    }
    runtime.aiBusy = true;
    var talkBtn = runtime.rootEl && runtime.rootEl.querySelector("[data-act='ai-talk']");
    if (talkBtn) talkBtn.disabled = true;
    showToast("正在聆听「" + runtime.selectedChar.name + "」的实景闲谈...");

    try {
      var stRes = await requestIframe("milvus:getSceneState", 1600);
      if (stRes && stRes.state) {
        runtime.sceneState = stRes.state;
      }
      var remark = await generateCompanionSceneRemark(runtime.selectedChar, runtime.sceneState);
      postToIframe({
        type: "milvus:injectDialog",
        speaker: runtime.selectedChar.name,
        text: remark
      });
      showToast("「" + runtime.selectedChar.name + "」已低语一句");
    } catch (err) {
      showToast("闲谈生成失败：" + (err && err.message ? err.message : "请稍后再试"));
    } finally {
      runtime.aiBusy = false;
      if (talkBtn) talkBtn.disabled = false;
    }
  }

  async function openForwardPostcardModal() {
    if (!runtime.rootEl) return;
    showToast("正在定格像素画卷...");
    var snapRes = await requestIframe("milvus:requestSnapshot", 2600);
    var zone = (snapRes && snapRes.zone) || runtime.sceneState.zone || "粉墙竹院";
    var timeLabel = (snapRes && snapRes.timeLabel) || runtime.sceneState.timeLabel || "晨";
    var weatherLabel = (snapRes && snapRes.weatherLabel) || runtime.sceneState.weatherLabel || "晴";
    var imageDataUrl = (snapRes && snapRes.dataUrl) || "";

    var targetChar = runtime.selectedChar || runtime.characters[0] || null;
    var mask = document.createElement("div");
    mask.className = "mpw-modal-mask";

    function renderTargetGrid() {
      if (!runtime.characters.length) {
        return '<div style="font-size:12px;color:#5a7b75;padding:10px 0;">暂无可转发的传讯名士</div>';
      }
      return runtime.characters.map(function (c) {
        var active = targetChar && targetChar.idStr === c.idStr;
        var av = c.avatarUrl
          ? '<img class="mpw-char-avatar" src="' + escapeHtml(c.avatarUrl) + '" alt="">'
          : '<div class="mpw-char-avatar">' + escapeHtml(c.name.slice(0, 1)) + "</div>";
        return (
          '<button type="button" class="mpw-char-card' + (active ? " active" : "") + '" data-target-id="' + escapeHtml(c.idStr) + '">' +
            av +
            '<span class="mpw-char-label">' + escapeHtml(c.name) + "</span>" +
          "</button>"
        );
      }).join("");
    }

    mask.innerHTML = [
      '<div class="mpw-modal">',
      '  <div class="mpw-modal-hd">',
      '    <span class="mpw-modal-title">转发青瓷游记至传讯</span>',
      '    <button type="button" class="mpw-btn mpw-btn-icon" data-close="1">' + svgClose() + "</button>",
      "  </div>",
      '  <div class="mpw-modal-bd">',
      imageDataUrl ? ('    <img class="mpw-snap-preview" src="' + escapeHtml(imageDataUrl) + '" alt="像素游记截图">') : "",
      '    <div class="mpw-meta-row">',
      '      <span class="mpw-tag">' + escapeHtml(zone) + "</span>",
      '      <span class="mpw-tag">' + escapeHtml(timeLabel) + " · " + escapeHtml(weatherLabel) + "</span>",
      runtime.selectedChar ? ('      <span class="mpw-tag">同行：' + escapeHtml(runtime.selectedChar.name) + "</span>") : "",
      "    </div>",
      '    <textarea class="mpw-textarea" data-note="1" placeholder="写一句游记附言（选填）..."></textarea>',
      '    <div class="mpw-section-label">选择传讯收件名士</div>',
      '    <div class="mpw-char-grid" data-target-grid="1">' + renderTargetGrid() + "</div>",
      "  </div>",
      '  <div class="mpw-modal-ft">',
      '    <button type="button" class="mpw-btn" data-close="1">取消</button>',
      '    <button type="button" class="mpw-btn mpw-btn-primary" data-send="1">' + svgCheck() + "<span>发送明信片</span></button>",
      "  </div>",
      "</div>"
    ].join("");

    mask.addEventListener("click", async function (ev) {
      if (ev.target === mask || ev.target.closest("[data-close]")) {
        mask.remove();
        return;
      }
      var tBtn = ev.target.closest("[data-target-id]");
      if (tBtn) {
        var tid = tBtn.getAttribute("data-target-id");
        var found = runtime.characters.find(function (x) { return x.idStr === tid; });
        if (found) {
          targetChar = found;
          var grid = mask.querySelector("[data-target-grid]");
          if (grid) grid.innerHTML = renderTargetGrid();
        }
        return;
      }
      var sendBtn = ev.target.closest("[data-send]");
      if (sendBtn) {
        if (!targetChar) {
          showToast("请先选择收件名士");
          return;
        }
        sendBtn.disabled = true;
        var noteEl = mask.querySelector("[data-note]");
        var note = noteEl ? noteEl.value.trim() : "";
        try {
          var res = await forwardCardToCharacter(targetChar, {
            zone: zone,
            timeLabel: timeLabel,
            weatherLabel: weatherLabel,
            note: note,
            companionName: runtime.selectedChar ? runtime.selectedChar.name : "",
            imageDataUrl: imageDataUrl
          });
          if (res && !res.cancelled) {
            showToast("已发送游记给「" + res.charName + "」（" + res.timelineLabel + "）");
            mask.remove();
          } else {
            sendBtn.disabled = false;
          }
        } catch (err) {
          showToast("发送失败：" + (err && err.message ? err.message : "请重试"));
          sendBtn.disabled = false;
        }
      }
    });

    runtime.rootEl.appendChild(mask);
  }

  async function open() {
    if (typeof document === "undefined") return;
    if (runtime.isOpen && runtime.rootEl) return;
    ensureStyles();
    runtime.isOpen = true;

    var root = document.createElement("div");
    root.id = ROOT_ID;
    root.innerHTML = [
      '<div class="mpw-topbar">',
      '  <div class="mpw-top-left">',
      '    <button type="button" class="mpw-btn" data-act="back">' + svgBack() + "<span>返回</span></button>",
      '    <span class="mpw-title">青瓷像素世界</span>',
      "  </div>",
      '  <div class="mpw-top-right">',
      '    <button type="button" class="mpw-btn" data-act="plugins">' + svgPuzzle() + "<span>模组</span></button>",
      '    <button type="button" class="mpw-btn mpw-btn-primary" data-act="bind-outfit" style="display:none;">' + svgBind() + "<span>绑定角色</span></button>",
      "  </div>",
      "</div>",
      '<div class="mpw-stage">',
      '  <iframe class="mpw-iframe" src="像素世界.html?embed=phone&v=' + IFRAME_VERSION + '" allow="fullscreen" title="青瓷像素大世界"></iframe>',
      "</div>"
    ].join("");

    runtime.rootEl = root;
    runtime.iframeEl = root.querySelector("iframe");
    var stageEl = root.querySelector(".mpw-stage");
    if (global.PixelWorldPortalEngine && typeof global.PixelWorldPortalEngine.createController === "function") {
      runtime.portalCtrl = global.PixelWorldPortalEngine.createController({
        stageEl: stageEl,
        outdoorIframe: runtime.iframeEl,
        onModeChange: function (info) {
          updateTopbarForPortalMode(info);
        }
      });
    } else {
      runtime.portalCtrl = null;
    }
    if (global.PixelWorldStardewDialog && typeof global.PixelWorldStardewDialog.createDialogController === "function") {
      runtime.stardewCtrl = global.PixelWorldStardewDialog.createDialogController(
        stageEl,
        function (charItem, envData, userSay, turns) {
          requestNpcDialogueReply(charItem, envData, userSay, turns);
        }
      );
    } else {
      runtime.stardewCtrl = null;
    }

    root.addEventListener("click", async function (ev) {
      var actBtn = ev.target.closest("[data-act]");
      if (!actBtn) return;
      var act = actBtn.getAttribute("data-act");
      if (act === "back") {
        if (runtime.portalCtrl && runtime.portalCtrl.isIndoor()) {
          // 出门前自动将工坊当前造型同步保存至正在装扮的对象（默认用户自己）
          try {
            var exported = await requestIframe("milvus:exportOutfit", 1200);
            if (exported && exported.outfit && global.PixelWorldRosterEngine) {
              var tgt = runtime.activeWorkshopTarget || { type: "user", charId: "", name: "自己" };
              if (tgt.type === "char" && tgt.charId) {
                global.PixelWorldRosterEngine.saveCharBinding(tgt.charId, tgt.name, exported.outfit, exported.customSprites || []);
              } else {
                global.PixelWorldRosterEngine.saveUserBinding(exported.outfit, exported.customSprites || []);
              }
            }
          } catch (_) {}
          runtime.portalCtrl.exitHouse();
        } else {
          close();
        }
      }
      else if (act === "bind-outfit") openOutfitBindModal();
      else if (act === "plugins") {
        if (global.PixelWorldPluginEngine && typeof global.PixelWorldPluginEngine.openPluginModal === "function") {
          global.PixelWorldPluginEngine.openPluginModal(runtime.rootEl, {
            isIndoor: Boolean(runtime.portalCtrl && runtime.portalCtrl.isIndoor()),
            onRunAction: function (action) {
              postToIframe({ type: "milvus:runPluginAction", action: action });
            },
            onPluginsChanged: function () {
              syncActivePlugins();
            },
            showToast: showToast
          });
        }
      }
    });

    runtime.messageHandler = function (ev) {
      var data = ev && ev.data;
      if (!data || typeof data !== "object" || typeof data.type !== "string") return;
      if (data.type === "milvus:enterHouse") {
        if (runtime.portalCtrl) {
          runtime.portalCtrl.enterHouse(data.houseId, {
            name: data.houseName,
            file: data.file
          });
        }
        return;
      }
      if (data.type === "milvus:npcTalkRequest") {
        handleNpcTalkRequest(data);
        return;
      }
      if (data.type === "milvus:propEncounterAIRequest") {
        (async function () {
          var reqId = data.reqId || "";
          try {
            if (global.PixelWorldPropAIEngine && typeof global.PixelWorldPropAIEngine.generateEncounterState === "function") {
              var res = await global.PixelWorldPropAIEngine.generateEncounterState(data.payload || {});
              postToIframe({
                type: "milvus:propEncounterAIResult",
                reqId: reqId,
                ok: !!(res && res.ok),
                data: res ? res.data : null
              });
              return;
            }
          } catch (_) {}
          postToIframe({ type: "milvus:propEncounterAIResult", reqId: reqId, ok: false, data: null });
        })();
        return;
      }
      if (data.type === "milvus:exportToBeadWorkshop") {
        (async function () {
          try {
            if (global.PixelBeadWorldBridge && typeof global.PixelBeadWorldBridge.importWorldPixelsToBeadDB === "function") {
              var res = await global.PixelBeadWorldBridge.importWorldPixelsToBeadDB(data.payload || {});
              if (res && res.ok) {
                showToast("已转为 MARD 221 拼豆图纸（" + res.stats.colorCount + "色/" + res.stats.totalBeads + "豆），存入拼豆工坊图纸库！");
              } else {
                showToast((res && res.error) || "转拼豆图纸失败");
              }
            }
          } catch (_) {
            showToast("转拼豆图纸失败");
          }
        })();
        return;
      }
      if (data.type === "milvus:saveCharOutfitFromHouse") {
        try {
          if (global.PixelWorldRosterEngine && data.charId && data.outfit) {
            global.PixelWorldRosterEngine.saveCharBinding(data.charId, {
              name: data.charName || "",
              outfit: data.outfit,
              customSprites: Array.isArray(data.customSprites) ? data.customSprites : []
            });
            syncOutdoorWorldRoster();
            showToast("已保存「" + (data.charName || "名士") + "」的像素装扮并同步至大世界");
          }
        } catch (_) {}
        return;
      }
      if (data.type === "milvus:pixelWorldReady" || data.type === "milvus:pixelWorkshopReady") {
        if (data.state) runtime.sceneState = data.state;
        if (data.type === "milvus:pixelWorldReady") {
          syncOutdoorWorldRoster();
        } else if (data.type === "milvus:pixelWorkshopReady") {
          try {
            if (global.PixelWorldRosterEngine && typeof global.PixelWorldRosterEngine.buildWorldRosterPayload === "function") {
              var houseRoster = global.PixelWorldRosterEngine.buildWorldRosterPayload(runtime.characters || []);
              postToIframe({ type: "milvus:syncHouseRoster", payload: houseRoster });
            }
          } catch (_) {}
        }
        syncActivePlugins();
        if (runtime.selectedChar) {
          postToIframe({
            type: "milvus:setCompanion",
            name: runtime.selectedChar.name,
            charId: runtime.selectedChar.idStr
          });
        }
        return;
      }
      if (data.reqId && runtime.pendingReqs[data.reqId]) {
        runtime.pendingReqs[data.reqId](data);
      }
    };
    global.addEventListener("message", runtime.messageHandler);

    document.body.appendChild(root);

    runtime.characters = await loadSingleCharacters();
    var savedId = "";
    try { savedId = global.localStorage.getItem(STORAGE_CHAR_KEY) || ""; } catch (_) {}
    if (savedId) {
      runtime.selectedChar = runtime.characters.find(function (c) { return c.idStr === savedId; }) || null;
    }
    updateCompanionButtonUI();
    syncOutdoorWorldRoster();
  }

  function close() {
    runtime.isOpen = false;
    if (runtime.toastTimer) {
      clearTimeout(runtime.toastTimer);
      runtime.toastTimer = null;
    }
    if (runtime.messageHandler) {
      global.removeEventListener("message", runtime.messageHandler);
      runtime.messageHandler = null;
    }
    runtime.pendingReqs = {};
    if (runtime.stardewCtrl) {
      try { runtime.stardewCtrl.close(); } catch (_) {}
      runtime.stardewCtrl = null;
    }
    if (runtime.portalCtrl) {
      try { runtime.portalCtrl.destroy(); } catch (_) {}
      runtime.portalCtrl = null;
    }
    if (runtime.iframeEl) {
      try { runtime.iframeEl.src = "about:blank"; } catch (_) {}
      runtime.iframeEl = null;
    }
    if (runtime.rootEl && runtime.rootEl.parentNode) {
      runtime.rootEl.parentNode.removeChild(runtime.rootEl);
    }
    runtime.rootEl = null;
  }

  // ===================== 7. 传讯聊天气泡与只读详情弹窗 (React) =====================
  function PixelWorldCardBubble(props) {
    var React = global.React;
    if (!React) return null;
    var msg = (props && (props.msg || props.message)) || {};
    var card = msg.pixelWorldCard || {};
    var isUser = msg.sender === "user";
    var statePair = React.useState(false);
    var showDetail = statePair[0];
    var setShowDetail = statePair[1];

    var zone = card.zone || "青瓷像素街区";
    var timeWeather = (card.timeLabel || "晨") + " · " + (card.weatherLabel || "晴");
    var note = card.note || "";
    var imgSrc = card.imageDataUrl || "";

    var cardEl = React.createElement(
      "div",
      {
        onClick: function () { setShowDetail(true); },
        style: {
          width: "228px",
          borderRadius: "14px",
          overflow: "hidden",
          cursor: "pointer",
          background: isUser ? "#eef7f3" : "#f7fbf9",
          border: "1px solid #b8d3c9",
          boxShadow: "0 3px 10px rgba(34, 68, 63, 0.10)",
          color: "#22443f"
        }
      },
      imgSrc
        ? React.createElement("img", {
            src: imgSrc,
            alt: zone,
            style: { width: "100%", height: "126px", objectFit: "cover", display: "block", background: "#d4e8df" }
          })
        : null,
      React.createElement(
        "div",
        { style: { padding: "9px 11px" } },
        React.createElement(
          "div",
          { style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: "6px", marginBottom: "4px" } },
          React.createElement("span", { style: { fontSize: "13px", fontWeight: 700, color: "#1f423d" } }, zone),
          React.createElement("span", {
            style: { fontSize: "10px", padding: "1px 7px", borderRadius: "999px", background: "#dceee6", color: "#2c5a53", fontWeight: 600 }
          }, timeWeather)
        ),
        note
          ? React.createElement("div", {
              style: { fontSize: "12px", lineHeight: 1.45, color: "#345953", marginBottom: "5px", wordBreak: "break-word" }
            }, note)
          : null,
        React.createElement(
          "div",
          { style: { fontSize: "10px", color: "#5e857e", display: "flex", justifyContent: "space-between" } },
          React.createElement("span", null, "青瓷像素游记"),
          React.createElement("span", null, "点击查看原画")
        )
      )
    );

    if (!showDetail) return cardEl;

    var modalEl = React.createElement(
      "div",
      {
        onClick: function () { setShowDetail(false); },
        style: {
          position: "fixed", inset: 0, zIndex: 9960,
          background: "rgba(18, 34, 32, 0.56)",
          display: "flex", alignItems: "center", justifyContent: "center", padding: "16px"
        }
      },
      React.createElement(
        "div",
        {
          onClick: function (e) { e.stopPropagation(); },
          style: {
            width: "100%", maxWidth: "360px", borderRadius: "16px", overflow: "hidden",
            background: "#f6fbf8", border: "1px solid #b5d2c7", color: "#21433e",
            boxShadow: "0 16px 40px rgba(0,0,0,0.28)"
          }
        },
        imgSrc
          ? React.createElement("img", {
              src: imgSrc,
              alt: zone,
              style: { width: "100%", maxHeight: "280px", objectFit: "contain", display: "block", background: "#d6eae1" }
            })
          : null,
        React.createElement(
          "div",
          { style: { padding: "12px 14px" } },
          React.createElement("div", { style: { fontSize: "15px", fontWeight: 700, marginBottom: "4px" } }, zone),
          React.createElement("div", { style: { fontSize: "12px", color: "#4d746d", marginBottom: "8px" } },
            "天时气象：" + timeWeather + (card.companionName ? (" ｜ 同行名士：" + card.companionName) : "")
          ),
          note
            ? React.createElement("div", {
                style: { fontSize: "13px", lineHeight: 1.55, color: "#274a44", padding: "8px 10px", borderRadius: "10px", background: "#eaf4ef", marginBottom: "10px" }
              }, note)
            : null,
          React.createElement(
            "div",
            { style: { display: "flex", justifyContent: "flex-end" } },
            React.createElement(
              "button",
              {
                type: "button",
                onClick: function () { setShowDetail(false); },
                style: {
                  height: "32px", padding: "0 14px", borderRadius: "999px",
                  border: "1px solid #35665f", background: "#3e756d", color: "#ffffff",
                  fontSize: "12px", fontWeight: 600, cursor: "pointer"
                }
              },
              "关闭"
            )
          )
        )
      )
    );

    return React.createElement(React.Fragment, null, cardEl, modalEl);
  }

  global.PixelWorldCardBubble = PixelWorldCardBubble;
  global.formatPixelWorldCardForLLM = formatPixelWorldCardForLLM;
  global.PixelWorldAppEngine = {
    open: open,
    close: close,
    isValidSingleCharacter: isValidSingleCharacter,
    buildForwardCardMessage: buildForwardCardMessage,
    formatPixelWorldCardForLLM: formatPixelWorldCardForLLM
  };
})(typeof window !== "undefined" ? window : globalThis);

