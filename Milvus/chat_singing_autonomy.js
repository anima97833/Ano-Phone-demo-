/**
 * Milvus/chat_singing_autonomy.js (v1.0)
 * 传讯名士「备唱曲库 + 自主决定 <唱歌>」独立引擎（零 Emoji，零核心膨胀）
 * - 音频二进制 100% 存储在 ChatSingingEngine 的 IndexedDB (milvus_singing_vault_idb v2)
 * - 仅将 <2KB 的纯文本曲库/档位/已唱索引镜像到内存 + localStorage，确保提示词拼接 0ms 同步返回
 * - 3 档自主开嗓频率：off（关闭） / on_request（应邀开嗓，默认） / spontaneous（兴致自唱）
 * - 宽容解析 <唱歌>歌名</唱歌>、[唱歌:歌名] 等格式，三级模糊匹配曲库，防 AI 幻觉坏气泡
 * - 缓存优先秒发：该名士唱过的歌 0 耗时 0 GPU 额度秒发；未唱过的歌受日上限保护后台现唱
 * - 导出 window.ChatSingingAutonomyEngine
 */
(function (global) {
  "use strict";

  if (global.__MILVUS_CHAT_SINGING_AUTONOMY_LOADED__) return;
  global.__MILVUS_CHAT_SINGING_AUTONOMY_LOADED__ = true;

  const META_STORAGE_KEY = "milvus_sing_autonomy_meta_v1";
  const VALID_TIERS = ["off", "on_request", "spontaneous"];
  const TIER_META = [
    { id: "off", label: "关闭自主", desc: "仅支持你手动点歌，名士不会主动发唱条" },
    { id: "on_request", label: "应邀开嗓", desc: "默认推荐：当你点歌、撒娇想听歌或要哄睡时由名士挑歌演唱" },
    { id: "spontaneous", label: "兴致自唱", desc: "除应邀外，深夜寒暄或情绪浓烈时名士也可能主动挑歌给你唱" }
  ];

  const PRESET_MOOD_TAGS = [
    "深夜思念",
    "哄开心",
    "哄睡",
    "温柔情歌",
    "豪迈大气",
    "古风戏韵",
    "轻快日常",
    "微醺独白"
  ];

  const DEFAULT_CHAR_AUTONOMY = {
    tier: "on_request",
    dailyLimit: 3,
    cooldownMinutes: 20,
    lastAutoAt: 0,
    todayDate: "",
    todayNewCount: 0
  };

  function getEngine() {
    return global.ChatSingingEngine || null;
  }

  function emit(name, detail) {
    try {
      if (typeof global.dispatchEvent === "function" && typeof CustomEvent === "function") {
        global.dispatchEvent(new CustomEvent(name, { detail }));
      }
    } catch (_) {}
  }

  function getTodayStr() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }

  function genId(prefix) {
    return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  }

  function normalizeTitleKey(raw) {
    return String(raw || "")
      .toLowerCase()
      .replace(/[《》「」『』【】\[\]()（）"'“”‘’·•\-—_\s.,!?，。！？:：]/g, "")
      .trim();
  }

  // ==========================================
  // 1. 轻量同步元数据镜像（不含任何音频二进制）
  // ==========================================
  function createEmptySnapshot() {
    return {
      autonomyByChar: {},
      voiceReadyByChar: {},
      repertoire: [],
      cachedByCharRep: {}
    };
  }

  let _snap = null;

  function loadSnapshotSync() {
    if (_snap) return _snap;
    try {
      const raw = global.localStorage && global.localStorage.getItem(META_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object") {
          _snap = {
            autonomyByChar: parsed.autonomyByChar || {},
            voiceReadyByChar: parsed.voiceReadyByChar || {},
            repertoire: Array.isArray(parsed.repertoire) ? parsed.repertoire : [],
            cachedByCharRep: parsed.cachedByCharRep || {}
          };
          return _snap;
        }
      }
    } catch (_) {}
    _snap = createEmptySnapshot();
    return _snap;
  }

  function persistSnapshotSync() {
    if (!_snap) return;
    try {
      if (global.localStorage) {
        global.localStorage.setItem(META_STORAGE_KEY, JSON.stringify(_snap));
      }
    } catch (_) {}
    emit("milvus-singing-autonomy-changed", { snapshot: _snap });
  }

  function getAutonomyConfig(charId) {
    const snap = loadSnapshotSync();
    const k = String(charId || "");
    const raw = (k && snap.autonomyByChar[k]) || {};
    const today = getTodayStr();
    const isToday = raw.todayDate === today;
    return {
      tier: VALID_TIERS.includes(raw.tier) ? raw.tier : DEFAULT_CHAR_AUTONOMY.tier,
      dailyLimit: Math.max(1, Math.min(10, Number(raw.dailyLimit) || DEFAULT_CHAR_AUTONOMY.dailyLimit)),
      cooldownMinutes: Math.max(0, Math.min(180, raw.cooldownMinutes !== undefined ? Number(raw.cooldownMinutes) : DEFAULT_CHAR_AUTONOMY.cooldownMinutes)),
      lastAutoAt: Number(raw.lastAutoAt) || 0,
      todayDate: today,
      todayNewCount: isToday ? (Number(raw.todayNewCount) || 0) : 0
    };
  }

  function saveAutonomyConfig(charId, patch) {
    if (!charId) return DEFAULT_CHAR_AUTONOMY;
    const snap = loadSnapshotSync();
    const cur = getAutonomyConfig(charId);
    const next = {
      ...cur,
      ...(patch || {})
    };
    if (!VALID_TIERS.includes(next.tier)) next.tier = "on_request";
    next.dailyLimit = Math.max(1, Math.min(10, Number(next.dailyLimit) || 3));
    next.cooldownMinutes = Math.max(0, Math.min(180, Number(next.cooldownMinutes) || 0));
    snap.autonomyByChar[String(charId)] = next;
    persistSnapshotSync();
    return next;
  }

  function recordNewAutoSynthesis(charId) {
    const cur = getAutonomyConfig(charId);
    return saveAutonomyConfig(charId, {
      todayDate: getTodayStr(),
      todayNewCount: (cur.todayNewCount || 0) + 1,
      lastAutoAt: Date.now()
    });
  }

  async function refreshSnapshotFromDb(focusCharId) {
    const eng = getEngine();
    if (!eng) return loadSnapshotSync();
    const snap = loadSnapshotSync();

    try {
      const repItems = await eng.listRepertoireItems();
      snap.repertoire = (repItems || []).map((it) => ({
        repId: it.repId,
        scope: it.scope || "global",
        title: it.title || "未命名曲目",
        moodTags: Array.isArray(it.moodTags) ? it.moodTags.slice(0, 6) : [],
        pitchHint: Number(it.pitchHint) || 0,
        duration: Number(it.duration) || 20
      }));
    } catch (_) {}

    if (focusCharId) {
      try {
        const prof = await eng.getCharProfile(focusCharId);
        const ready = !!(prof && (prof.engine === "replicate_rvc" ? prof.rvcModelUrl : prof.refBlobKey));
        snap.voiceReadyByChar[String(focusCharId)] = ready;
      } catch (_) {}
      try {
        const songs = await eng.listSongsByChar(focusCharId);
        for (const s of songs || []) {
          if (s && s.status === "ready" && s.audioBlobKey && s.repId) {
            snap.cachedByCharRep[`${String(focusCharId)}::${String(s.repId)}`] = s.songId;
          }
        }
      } catch (_) {}
    }

    persistSnapshotSync();
    return snap;
  }

  async function hydrateCharState(charId) {
    return refreshSnapshotFromDb(charId);
  }

  // ==========================================
  // 2. 备唱曲库管理（复用 WebAudio 裁剪存 IDB）
  // ==========================================
  async function addRepertoireFromFile({
    file,
    title,
    scope = "global",
    moodTags = [],
    startSec = 0,
    endSec = 25,
    pitchHint = 0
  }) {
    const eng = getEngine();
    if (!eng) throw new Error("ChatSingingEngine 未就绪");
    if (!file) throw new Error("请选择要加入曲库的音频文件");

    const cleanTitle = String(title || file.name || "未命名曲目")
      .replace(/\.(mp3|wav|m4a|ogg|flac)$/i, "")
      .trim()
      .slice(0, 40) || "未命名曲目";

    const sliced = await eng.sliceAudioToWavBlob(file, startSec, endSec, 24000);
    const repId = genId("rep");
    const clipBlobKey = `rep_clip_${repId}`;
    await eng.saveBlob(clipBlobKey, sliced.blob, { mime: "audio/wav", protected: true });

    const cleanTags = (Array.isArray(moodTags) ? moodTags : String(moodTags || "").split(/[,，、\s]+/))
      .map((t) => String(t || "").trim())
      .filter(Boolean)
      .slice(0, 6);

    const item = {
      repId,
      scope: scope ? String(scope) : "global",
      title: cleanTitle,
      moodTags: cleanTags,
      pitchHint: Math.max(-12, Math.min(12, Math.round(Number(pitchHint) || 0))),
      duration: Math.max(1, Math.round(sliced.duration)),
      clipBlobKey,
      createdAt: Date.now()
    };

    await eng.saveRepertoireItem(item);
    await refreshSnapshotFromDb(scope && scope !== "global" ? scope : "");
    return item;
  }

  async function deleteRepertoireSong(repId) {
    const eng = getEngine();
    if (!eng || !repId) return;
    await eng.deleteRepertoireItem(repId);
    const snap = loadSnapshotSync();
    snap.repertoire = snap.repertoire.filter((r) => r.repId !== repId);
    for (const key of Object.keys(snap.cachedByCharRep)) {
      if (key.endsWith(`::${repId}`)) delete snap.cachedByCharRep[key];
    }
    persistSnapshotSync();
  }

  let _previewAudio = null;
  let _previewUrl = "";

  function stopRepertoirePreview() {
    if (_previewAudio) {
      try { _previewAudio.pause(); } catch (_) {}
      _previewAudio = null;
    }
    if (_previewUrl) {
      try { URL.revokeObjectURL(_previewUrl); } catch (_) {}
      _previewUrl = "";
    }
  }

  async function previewRepertoireItem(repId) {
    const eng = getEngine();
    if (!eng || !repId) return false;
    stopRepertoirePreview();
    eng.stopPlayback();
    const item = await eng.getRepertoireItem(repId);
    if (!item || !item.clipBlobKey) throw new Error("未找到曲库音频片段");
    const blob = await eng.getBlob(item.clipBlobKey);
    if (!blob) throw new Error("音频片段缓存缺失");
    const url = URL.createObjectURL(blob);
    const audio = new Audio(url);
    _previewAudio = audio;
    _previewUrl = url;
    audio.onended = () => stopRepertoirePreview();
    await audio.play();
    return true;
  }

  // ==========================================
  // 3. 同步提示词构建（0ms 零延迟，前置门控）
  // ==========================================
  function getAvailableRepertoireSync(charId) {
    const snap = loadSnapshotSync();
    const cid = String(charId || "");
    return (snap.repertoire || []).filter((r) => r && (r.scope === "global" || !r.scope || String(r.scope) === cid));
  }

  function buildPromptBlock(chatData) {
    const charId = chatData && chatData.id ? String(chatData.id) : "";
    if (!charId) return "";
    const cfg = getAutonomyConfig(charId);
    if (cfg.tier === "off") return "";

    const snap = loadSnapshotSync();
    if (!snap.voiceReadyByChar[charId]) return "";

    const list = getAvailableRepertoireSync(charId);
    if (!list.length) return "";

    const lines = list.slice(0, 15).map((r) => {
      const tags = r.moodTags && r.moodTags.length ? `[${r.moodTags.join("/")}]` : "";
      const sang = snap.cachedByCharRep[`${charId}::${r.repId}`] ? "（已唱过）" : "";
      return `- 《${r.title}》${tags}${sang}`;
    });

    const ruleLine = cfg.tier === "spontaneous"
      ? "除对方点歌或要哄睡外，若此刻深夜寒暄、气氛浓烈或想哄对方开心，也可偶尔主动从曲库挑 1 首应景的歌。"
      : "仅当对方明确点歌、撒娇想听你唱歌或要求哄睡时，才可从上方曲库挑 1 首最应景的歌；平时正常聊天不要主动发唱歌标签。";

    return `\n【随身唱腔与备唱曲库】\n你会唱歌，当前曲库有：\n${lines.join("\n")}\n触发规则：${ruleLine}\n输出格式：先说一句自然的话，再单独附上 <唱歌>歌名</唱歌>（歌名必须严格取自上方曲库，每轮最多 1 首，禁止编造曲库里没有的歌名）。`;
  }

  // ==========================================
  // 4. 宽容标签解析 + 三级模糊匹配 + 回复流拦截
  // ==========================================
  const SING_TAG_REGEX = /(?:<唱歌(?:\s+song=["']([^"']+)["'])?\s*>([\s\S]*?)<\/唱歌>|<唱歌\s+song=["']([^"']+)["']\s*\/?>|\[唱歌\s*[:：]\s*([^\]]+)\]|【唱歌】([^【]+)【\/唱歌】)/gi;

  function extractSingTags(text) {
    const s = String(text || "");
    const matches = [];
    SING_TAG_REGEX.lastIndex = 0;
    let m;
    while ((m = SING_TAG_REGEX.exec(s)) !== null) {
      const rawName = (m[1] || m[2] || m[3] || m[4] || m[5] || "").trim();
      matches.push({
        full: m[0],
        index: m.index,
        rawName
      });
    }
    return matches;
  }

  function matchRepertoireSong(rawName, list, allowMoodFallback) {
    const targetKey = normalizeTitleKey(rawName);
    if (!targetKey || !list.length) return null;

    // 1. 精确匹配歌名
    for (const item of list) {
      if (normalizeTitleKey(item.title) === targetKey) return item;
    }
    // 2. 子串包含匹配（至少 2 字）
    if (targetKey.length >= 2) {
      for (const item of list) {
        const k = normalizeTitleKey(item.title);
        if (k && (k.includes(targetKey) || targetKey.includes(k))) return item;
      }
    }
    // 3. 情绪标签回退匹配
    if (allowMoodFallback) {
      for (const item of list) {
        for (const tag of item.moodTags || []) {
          const tk = normalizeTitleKey(tag);
          if (tk && (tk.includes(targetKey) || targetKey.includes(tk))) return item;
        }
      }
    }
    return null;
  }

  function userExplicitlyAskedToSing(recentMessages) {
    if (!Array.isArray(recentMessages) || !recentMessages.length) return false;
    for (let i = recentMessages.length - 1; i >= Math.max(0, recentMessages.length - 4); i--) {
      const msg = recentMessages[i];
      if (msg && msg.isMe && typeof msg.text === "string") {
        return /唱|歌|哼一|哄睡|清唱|开嗓|点一首/i.test(msg.text);
      }
    }
    return false;
  }

  function triggerAutonomousSinging(charId, charName, repItem, songId) {
    const eng = getEngine();
    if (!eng || !repItem) return;
    (async () => {
      try {
        const fullItem = await eng.getRepertoireItem(repItem.repId);
        if (!fullItem || !fullItem.clipBlobKey) throw new Error("曲库音频片段缺失");
        const clipBlob = await eng.getBlob(fullItem.clipBlobKey);
        if (!clipBlob) throw new Error("未找到备唱音频缓存");
        await eng.startSingingFromBlob({
          charId,
          charName,
          audioBlob: clipBlob,
          title: fullItem.title,
          duration: fullItem.duration || 20,
          pitchShift: fullItem.pitchHint || 0,
          repId: fullItem.repId,
          songIdOverride: songId
        });
      } catch (err) {
        // 即使前置失败，也通过引擎事件通知气泡展示清晰原因
        emit("milvus-singing-updated", {
          songId,
          record: {
            songId,
            charId: String(charId),
            charName,
            title: repItem.title,
            status: "failed",
            stageText: "演唱未完成",
            error: (err && err.message) || "读取备唱曲库失败"
          }
        });
      }
    })();
  }

  function processSoloReplyMessages(newAiMsgs, ctx) {
    if (!Array.isArray(newAiMsgs) || !newAiMsgs.length) return newAiMsgs;
    const chatData = ctx && ctx.chatData;
    const charId = String((ctx && ctx.charId) || (chatData && chatData.id) || "");
    const charName = (ctx && ctx.charName) || (chatData && (chatData.name || (chatData.profile && chatData.profile.name))) || "名士";
    if (!charId) return newAiMsgs;

    const cfg = getAutonomyConfig(charId);
    const snap = loadSnapshotSync();
    const available = getAvailableRepertoireSync(charId);
    const askedByUser = userExplicitlyAskedToSing(ctx && ctx.recentMessages);
    const nowTime = (ctx && ctx.nowTime) || new Date().toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" });

    let songEmittedInTurn = false;
    const out = [];

    for (const msg of newAiMsgs) {
      if (!msg || msg.isMe || (msg.type && msg.type !== "text") || typeof msg.text !== "string") {
        out.push(msg);
        continue;
      }
      const tags = extractSingTags(msg.text);
      if (!tags.length) {
        out.push(msg);
        continue;
      }

      // 先清洗所有 <唱歌> 标签得到干净文本
      const cleanedText = msg.text.replace(SING_TAG_REGEX, "").replace(/\n{3,}/g, "\n\n").trim();
      if (cleanedText) {
        out.push({ ...msg, text: cleanedText });
      }

      // 若关闭自主、本轮已触发过 1 首、或角色未绑音色/无曲库，则仅保留干净台词
      if (songEmittedInTurn || cfg.tier === "off" || !snap.voiceReadyByChar[charId] || !available.length) {
        continue;
      }

      // 尝试匹配第一个有效曲目
      let matched = null;
      for (const t of tags) {
        matched = matchRepertoireSong(t.rawName, available, askedByUser);
        if (matched) break;
      }
      if (!matched) {
        // AI 幻觉了曲库里没有的歌名 -> 静默忽略标签，不生造坏气泡
        continue;
      }

      const cacheKey = `${charId}::${matched.repId}`;
      const cachedSongId = snap.cachedByCharRep[cacheKey];

      if (cachedSongId) {
        // 命中已唱过缓存：0 耗时 0 额度秒发
        songEmittedInTurn = true;
        out.push({
          id: genId("msg_song"),
          type: "song",
          isMe: false,
          text: `为你唱了一首《${matched.title}》`,
          songId: cachedSongId,
          songMeta: {
            songId: cachedSongId,
            repId: matched.repId,
            charId,
            charName,
            title: matched.title,
            status: "ready",
            duration: matched.duration || 20,
            stageText: "演唱完成"
          },
          time: msg.time || nowTime,
          timestamp: Date.now()
        });
        continue;
      }

      // 首次现唱：检查日上限与冷却护栏
      const withinDailyLimit = (cfg.todayNewCount || 0) < (cfg.dailyLimit || 3);
      const cooldownMs = (cfg.cooldownMinutes || 0) * 60000;
      const inCooldown = !askedByUser && cooldownMs > 0 && cfg.lastAutoAt > 0 && (Date.now() - cfg.lastAutoAt) < cooldownMs;

      if (!withinDailyLimit || inCooldown) {
        continue;
      }

      songEmittedInTurn = true;
      recordNewAutoSynthesis(charId);
      const newSongId = genId("song");
      out.push({
        id: `msg_${newSongId}`,
        type: "song",
        isMe: false,
        text: `为你唱了一首《${matched.title}》`,
        songId: newSongId,
        songMeta: {
          songId: newSongId,
          repId: matched.repId,
          charId,
          charName,
          title: matched.title,
          status: "uploading",
          duration: matched.duration || 20,
          stageText: "名士正准备开嗓演唱..."
        },
        time: msg.time || nowTime,
        timestamp: Date.now()
      });
      triggerAutonomousSinging(charId, charName, matched, newSongId);
    }

    return out;
  }

  // ==========================================
  // 5. 自动监听底层事件保持快照新鲜
  // ==========================================
  if (typeof global.addEventListener === "function") {
    global.addEventListener("milvus-singing-repertoire-changed", () => {
      refreshSnapshotFromDb("").catch(() => {});
    });
    global.addEventListener("milvus-singing-profile-changed", (e) => {
      const cid = e && e.detail && e.detail.charId;
      refreshSnapshotFromDb(cid || "").catch(() => {});
    });
    global.addEventListener("milvus-singing-updated", (e) => {
      const rec = e && e.detail && e.detail.record;
      if (rec && rec.status === "ready" && rec.repId && rec.charId) {
        const snap = loadSnapshotSync();
        snap.cachedByCharRep[`${String(rec.charId)}::${String(rec.repId)}`] = rec.songId;
        persistSnapshotSync();
      }
    });
  }

  // 启动时异步预热一次曲库快照
  setTimeout(() => {
    refreshSnapshotFromDb("").catch(() => {});
  }, 300);

  global.ChatSingingAutonomyEngine = {
    version: "1.0.0",
    TIER_META,
    PRESET_MOOD_TAGS,
    getAutonomyConfig,
    saveAutonomyConfig,
    hydrateCharState,
    refreshSnapshotFromDb,
    addRepertoireFromFile,
    deleteRepertoireSong,
    previewRepertoireItem,
    stopRepertoirePreview,
    getAvailableRepertoireSync,
    buildPromptBlock,
    extractSingTags,
    matchRepertoireSong,
    processSoloReplyMessages
  };
})(typeof window !== "undefined" ? window : globalThis);
