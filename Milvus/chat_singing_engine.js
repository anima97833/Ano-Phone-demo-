/**
 * Milvus/chat_singing_engine.js (v1.0)
 * 传讯角色唱歌系统核心引擎（独立模块化，零 Emoji，独立 IndexedDB 存储）
 * - 支持双正规云端直连轨道：
 *   1. Seed-VC 零样本歌声转换（10~30秒角色干声直接唱，对接 Plachta/Seed-VC /predict_1）
 *   2. Replicate RVC v2 整曲一条龙（自动分离人声 -> 角色换声 -> 混回伴奏）
 * - 内置纯前端 WebAudio 波形分析 + 高潮片段裁剪与 16-bit WAV 编码（零 FFmpeg）
 * - 独立 IndexedDB（milvus_singing_vault_idb），200MB LRU 缓存，保护角色干声与标星成品
 * - 全局音频互斥单播：与 VoiceStudioEngine 自动互斥，兼容 iOS Safari
 * - 导出 window.ChatSingingEngine
 */
(function (global) {
  "use strict";

  if (global.__MILVUS_CHAT_SINGING_ENGINE_LOADED__) return;
  global.__MILVUS_CHAT_SINGING_ENGINE_LOADED__ = true;

  const DB_NAME = "milvus_singing_vault_idb";
  const DB_VERSION = 2;
  const STORE_CONFIG = "config";
  const STORE_PROFILES = "char_profiles";
  const STORE_SONGS = "songs";
  const STORE_BLOBS = "audio_blobs";
  const STORE_REPERTOIRE = "repertoire";
  const CONFIG_KEY = "sing_config_v1";
  const MAX_CACHE_BYTES = 200 * 1024 * 1024; // 200MB 软上限
  const REPLICATE_RVC_VERSION = "0a9c7c558af4c0f20667c1bd1260ce32a2879944a0b9e44e1398660c077b1550";

  const DEFAULT_CONFIG = {
    workerBaseUrl: "",
    hfToken: "",
    seedVcSpaceUrl: "https://plachta-seed-vc.hf.space",
    replicateToken: "",
    defaultEngine: "seed_vc" // "seed_vc" | "replicate_rvc"
  };

  const DEFAULT_CHAR_PROFILE = {
    engine: "seed_vc", // "seed_vc" | "replicate_rvc"
    refBlobKey: "",
    refFileName: "",
    refDuration: 0,
    rvcModelUrl: "",
    pitchShift: 0,
    autoF0Adjust: true,
    diffusionSteps: 20
  };

  // ==========================================
  // 1. 事件总线与工具函数
  // ==========================================
  function emit(name, detail) {
    try {
      if (typeof global.dispatchEvent === "function" && typeof CustomEvent === "function") {
        global.dispatchEvent(new CustomEvent(name, { detail }));
      }
    } catch (_) {}
  }

  function genId(prefix) {
    return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  }

  function normalizeBaseUrl(raw) {
    return String(raw || "").trim().replace(/\/+$/, "");
  }

  function clamp(v, min, max) {
    const n = Number(v);
    if (!Number.isFinite(n)) return min;
    return Math.max(min, Math.min(max, n));
  }

  function formatDuration(sec) {
    const s = Math.max(0, Math.round(Number(sec) || 0));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return m > 0 ? `${m}:${String(r).padStart(2, "0")}` : `${r}s`;
  }

  // ==========================================
  // 2. 独立 IndexedDB 存储层
  // ==========================================
  let _dbPromise = null;

  function openDb() {
    if (_dbPromise) return _dbPromise;
    _dbPromise = new Promise((resolve, reject) => {
      if (typeof indexedDB === "undefined") {
        reject(new Error("当前环境不支持 IndexedDB"));
        return;
      }
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = (e) => {
        const db = e.target.result;
        if (!db.objectStoreNames.contains(STORE_CONFIG)) db.createObjectStore(STORE_CONFIG);
        if (!db.objectStoreNames.contains(STORE_PROFILES)) db.createObjectStore(STORE_PROFILES);
        if (!db.objectStoreNames.contains(STORE_SONGS)) db.createObjectStore(STORE_SONGS, { keyPath: "songId" });
        if (!db.objectStoreNames.contains(STORE_BLOBS)) db.createObjectStore(STORE_BLOBS, { keyPath: "key" });
        if (!db.objectStoreNames.contains(STORE_REPERTOIRE)) db.createObjectStore(STORE_REPERTOIRE, { keyPath: "repId" });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error("IndexedDB 打开失败"));
    });
    return _dbPromise;
  }

  async function idbGet(storeName, key) {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, "readonly");
      const req = tx.objectStore(storeName).get(key);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async function idbPut(storeName, value, explicitKey) {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, "readwrite");
      const store = tx.objectStore(storeName);
      const req = explicitKey !== undefined ? store.put(value, explicitKey) : store.put(value);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async function idbDelete(storeName, key) {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, "readwrite");
      const req = tx.objectStore(storeName).delete(key);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  }

  async function idbGetAll(storeName) {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, "readonly");
      const req = tx.objectStore(storeName).getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
  }

  async function saveBlob(key, blob, opts = {}) {
    const rec = {
      key: String(key),
      blob,
      mime: (blob && blob.type) || opts.mime || "audio/wav",
      size: (blob && blob.size) || 0,
      updatedAt: Date.now(),
      protected: !!opts.protected
    };
    await idbPut(STORE_BLOBS, rec);
    pruneBlobsIfNeeded().catch(() => {});
    return rec;
  }

  async function getBlob(key) {
    if (!key) return null;
    const rec = await idbGet(STORE_BLOBS, String(key));
    return rec && rec.blob ? rec.blob : null;
  }

  async function deleteBlob(key) {
    if (!key) return;
    await idbDelete(STORE_BLOBS, String(key)).catch(() => {});
  }

  async function saveRepertoireItem(item) {
    if (!item || !item.repId) throw new Error("缺少曲库条目 repId");
    const next = { ...item, updatedAt: Date.now() };
    await idbPut(STORE_REPERTOIRE, next);
    emit("milvus-singing-repertoire-changed", { repId: next.repId, item: next });
    return next;
  }

  async function getRepertoireItem(repId) {
    if (!repId) return null;
    return idbGet(STORE_REPERTOIRE, String(repId)).catch(() => null);
  }

  async function listRepertoireItems(charId) {
    const all = await idbGetAll(STORE_REPERTOIRE).catch(() => []);
    const filtered = charId
      ? all.filter((it) => it && (it.scope === "global" || !it.scope || String(it.scope) === String(charId)))
      : all;
    return filtered.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  }

  async function deleteRepertoireItem(repId) {
    if (!repId) return;
    const cur = await getRepertoireItem(repId);
    if (cur && cur.clipBlobKey) {
      await deleteBlob(cur.clipBlobKey);
    }
    await idbDelete(STORE_REPERTOIRE, String(repId));
    emit("milvus-singing-repertoire-changed", { repId: String(repId), deleted: true });
  }

  async function findCachedSongByRep(charId, repId) {
    if (!charId || !repId) return null;
    const list = await listSongsByChar(charId);
    for (const s of list) {
      if (s && s.status === "ready" && s.audioBlobKey && String(s.repId || "") === String(repId)) {
        const b = await getBlob(s.audioBlobKey);
        if (b) return s;
      }
    }
    return null;
  }

  async function pruneBlobsIfNeeded() {
    const all = await idbGetAll(STORE_BLOBS);
    let total = 0;
    for (const item of all) total += Number(item.size) || 0;
    if (total <= MAX_CACHE_BYTES) return;
    const candidates = all.filter((x) => !x.protected).sort((a, b) => (a.updatedAt || 0) - (b.updatedAt || 0));
    for (const item of candidates) {
      if (total <= MAX_CACHE_BYTES * 0.85) break;
      await idbDelete(STORE_BLOBS, item.key);
      total -= Number(item.size) || 0;
    }
  }

  // ==========================================
  // 3. 配置与名士唱歌档案读写
  // ==========================================
  let _configCache = null;

  async function getConfig() {
    if (_configCache) return { ..._configCache };
    const saved = await idbGet(STORE_CONFIG, CONFIG_KEY).catch(() => null);
    _configCache = { ...DEFAULT_CONFIG, ...(saved || {}) };
    return { ..._configCache };
  }

  async function saveConfig(patch) {
    const cur = await getConfig();
    const next = {
      ...cur,
      ...(patch || {}),
      workerBaseUrl: normalizeBaseUrl(patch && patch.workerBaseUrl !== undefined ? patch.workerBaseUrl : cur.workerBaseUrl),
      seedVcSpaceUrl: normalizeBaseUrl(patch && patch.seedVcSpaceUrl !== undefined ? patch.seedVcSpaceUrl : cur.seedVcSpaceUrl) || DEFAULT_CONFIG.seedVcSpaceUrl
    };
    _configCache = next;
    await idbPut(STORE_CONFIG, next, CONFIG_KEY);
    emit("milvus-singing-config-changed", { config: { ...next } });
    return { ...next };
  }

  async function resolveWorkerBaseUrl() {
    const cfg = await getConfig();
    if (cfg.workerBaseUrl) return cfg.workerBaseUrl;
    try {
      if (global.VoiceStudioEngine && typeof global.VoiceStudioEngine.getConfig === "function") {
        const vc = await global.VoiceStudioEngine.getConfig();
        if (vc && vc.workerBaseUrl) return normalizeBaseUrl(vc.workerBaseUrl);
      }
    } catch (_) {}
    return "";
  }

  async function getCharProfile(charId) {
    if (!charId) return { ...DEFAULT_CHAR_PROFILE };
    const saved = await idbGet(STORE_PROFILES, String(charId)).catch(() => null);
    return { ...DEFAULT_CHAR_PROFILE, ...(saved || {}) };
  }

  async function saveCharProfile(charId, patch) {
    if (!charId) throw new Error("缺少角色 ID");
    const cur = await getCharProfile(charId);
    const next = {
      ...cur,
      ...(patch || {}),
      pitchShift: Math.round(clamp(patch && patch.pitchShift !== undefined ? patch.pitchShift : cur.pitchShift, -12, 12)),
      diffusionSteps: Math.round(clamp(patch && patch.diffusionSteps !== undefined ? patch.diffusionSteps : cur.diffusionSteps, 10, 50))
    };
    await idbPut(STORE_PROFILES, next, String(charId));
    emit("milvus-singing-profile-changed", { charId: String(charId), profile: next });
    return next;
  }

  async function setCharReferenceVoice(charId, file) {
    if (!charId || !file) throw new Error("请选择角色干声音频文件");
    let dur = 0;
    try {
      const info = await analyzeAudioFile(file);
      dur = info.duration;
    } catch (_) {
      dur = 0;
    }
    const blobKey = `ref_${String(charId)}`;
    await saveBlob(blobKey, file, { mime: file.type || "audio/mpeg", protected: true });
    return saveCharProfile(charId, {
      refBlobKey: blobKey,
      refFileName: file.name || "角色干声.mp3",
      refDuration: Math.round(dur * 10) / 10
    });
  }

  async function clearCharReferenceVoice(charId) {
    if (!charId) return;
    const cur = await getCharProfile(charId);
    if (cur.refBlobKey) {
      await idbDelete(STORE_BLOBS, cur.refBlobKey).catch(() => {});
    }
    return saveCharProfile(charId, { refBlobKey: "", refFileName: "", refDuration: 0 });
  }

  // ==========================================
  // 4. 纯前端 WebAudio 波形分析 + 裁剪 + WAV 编码（零 FFmpeg）
  // ==========================================
  function getAudioContextCtor() {
    return global.AudioContext || global.webkitAudioContext || null;
  }

  async function decodeFileToAudioBuffer(fileOrBlob) {
    const Ctor = getAudioContextCtor();
    if (!Ctor) throw new Error("当前浏览器不支持 WebAudio 解码");
    const arr = await fileOrBlob.arrayBuffer();
    const ctx = new Ctor();
    try {
      const buf = await ctx.decodeAudioData(arr.slice(0));
      return buf;
    } finally {
      try { await ctx.close(); } catch (_) {}
    }
  }

  async function analyzeAudioFile(fileOrBlob, barCount = 72) {
    const buf = await decodeFileToAudioBuffer(fileOrBlob);
    const ch0 = buf.getChannelData(0);
    const total = ch0.length;
    const step = Math.max(1, Math.floor(total / barCount));
    const peaks = [];
    let maxPeak = 0.001;
    for (let i = 0; i < barCount; i++) {
      const start = i * step;
      const end = Math.min(total, start + step);
      let peak = 0;
      const stride = Math.max(1, Math.floor((end - start) / 64));
      for (let j = start; j < end; j += stride) {
        const a = Math.abs(ch0[j]);
        if (a > peak) peak = a;
      }
      peaks.push(peak);
      if (peak > maxPeak) maxPeak = peak;
    }
    return {
      duration: buf.duration,
      sampleRate: buf.sampleRate,
      channels: buf.numberOfChannels,
      peaks: peaks.map((p) => Math.max(0.08, Math.min(1, p / maxPeak)))
    };
  }

  function encodeMonoWav16(float32Samples, sampleRate) {
    const numSamples = float32Samples.length;
    const buffer = new ArrayBuffer(44 + numSamples * 2);
    const view = new DataView(buffer);
    const writeStr = (offset, s) => {
      for (let i = 0; i < s.length; i++) view.setUint8(offset + i, s.charCodeAt(i));
    };
    writeStr(0, "RIFF");
    view.setUint32(4, 36 + numSamples * 2, true);
    writeStr(8, "WAVE");
    writeStr(12, "fmt ");
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true); // PCM
    view.setUint16(22, 1, true); // mono
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * 2, true);
    view.setUint16(32, 2, true);
    view.setUint16(34, 16, true);
    writeStr(36, "data");
    view.setUint32(40, numSamples * 2, true);
    let offset = 44;
    for (let i = 0; i < numSamples; i++) {
      const s = Math.max(-1, Math.min(1, float32Samples[i]));
      view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
      offset += 2;
    }
    return new Blob([buffer], { type: "audio/wav" });
  }

  async function sliceAudioToWavBlob(fileOrBlob, startSec, endSec, targetSampleRate = 24000) {
    const buf = await decodeFileToAudioBuffer(fileOrBlob);
    const s = clamp(startSec, 0, Math.max(0, buf.duration - 0.5));
    const e = clamp(endSec, s + 0.5, buf.duration);
    const segDur = Math.max(0.5, e - s);
    const outFrames = Math.max(1, Math.ceil(segDur * targetSampleRate));

    const OfflineCtor = global.OfflineAudioContext || global.webkitOfflineAudioContext;
    if (!OfflineCtor) throw new Error("当前浏览器不支持 OfflineAudioContext 裁剪");

    const offline = new OfflineCtor(1, outFrames, targetSampleRate);
    const src = offline.createBufferSource();
    src.buffer = buf;
    src.connect(offline.destination);
    src.start(0, s, segDur);
    const rendered = await offline.startRendering();
    const mono = rendered.getChannelData(0);
    return {
      blob: encodeMonoWav16(mono, targetSampleRate),
      duration: segDur,
      startSec: s,
      endSec: e
    };
  }

  // ==========================================
  // 5. 歌曲存档读写与状态更新
  // ==========================================
  const _songMemory = new Map();

  async function getSongRecord(songId) {
    if (!songId) return null;
    if (_songMemory.has(songId)) return { ..._songMemory.get(songId) };
    const rec = await idbGet(STORE_SONGS, String(songId)).catch(() => null);
    if (rec) _songMemory.set(songId, rec);
    return rec ? { ...rec } : null;
  }

  async function saveSongRecord(rec) {
    const next = { ...rec, updatedAt: Date.now() };
    _songMemory.set(next.songId, next);
    await idbPut(STORE_SONGS, next);
    emit("milvus-singing-updated", { songId: next.songId, record: { ...next } });
    return next;
  }

  async function listSongsByChar(charId) {
    const all = await idbGetAll(STORE_SONGS);
    const filtered = charId ? all.filter((s) => String(s.charId) === String(charId)) : all;
    return filtered.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  }

  async function toggleStarSong(songId) {
    const rec = await getSongRecord(songId);
    if (!rec) return null;
    rec.starred = !rec.starred;
    await saveSongRecord(rec);
    if (rec.audioBlobKey) {
      const bRec = await idbGet(STORE_BLOBS, rec.audioBlobKey).catch(() => null);
      if (bRec) {
        bRec.protected = !!rec.starred;
        await idbPut(STORE_BLOBS, bRec);
      }
    }
    return rec;
  }

  // ==========================================
  // 6. 轨道 A2：Seed-VC 零样本歌声转换（/predict_1）
  // ==========================================
  function buildSeedVcEndpoint(path, workerBase, spaceUrl) {
    const cleanPath = path.startsWith("/") ? path : `/${path}`;
    if (workerBase) {
      return {
        url: `${workerBase}/seedvc${cleanPath}`,
        extraHeaders: { "X-SeedVC-Space": spaceUrl }
      };
    }
    return {
      url: `${spaceUrl}${cleanPath}`,
      extraHeaders: {}
    };
  }

  async function seedVcUploadFile(blob, filename, workerBase, spaceUrl, hfToken) {
    const ep = buildSeedVcEndpoint("/gradio_api/upload", workerBase, spaceUrl);
    const form = new FormData();
    form.append("files", blob, filename);
    const headers = { ...ep.extraHeaders };
    if (hfToken) headers["Authorization"] = `Bearer ${hfToken}`;
    const res = await fetch(ep.url, { method: "POST", headers, body: form });
    if (!res.ok) {
      const errTxt = await res.text().catch(() => "");
      throw new Error(`Seed-VC 上传失败 (${res.status}): ${errTxt.slice(0, 120)}`);
    }
    const paths = await res.json();
    if (!Array.isArray(paths) || !paths[0]) {
      throw new Error("Seed-VC 未返回有效上传路径");
    }
    return paths[0];
  }

  function extractAudioUrlFromGradioData(dataArr, workerBase, spaceUrl) {
    if (!Array.isArray(dataArr)) return null;
    // /predict_1 返回 [stream_audio, full_audio]，优先取后者完整音频
    for (let i = dataArr.length - 1; i >= 0; i--) {
      const item = dataArr[i];
      if (!item) continue;
      if (typeof item === "string" && /^https?:\/\//i.test(item)) return item;
      if (typeof item === "object") {
        if (item.path) {
          const ep = buildSeedVcEndpoint(`/gradio_api/file=${encodeURIComponent(item.path).replace(/%2F/g, "/")}`, workerBase, spaceUrl);
          return ep;
        }
        if (item.url) {
          if (workerBase && item.url.startsWith(spaceUrl)) {
            const sub = item.url.slice(spaceUrl.length);
            return buildSeedVcEndpoint(sub, workerBase, spaceUrl);
          }
          return { url: item.url, extraHeaders: {} };
        }
      }
    }
    return null;
  }

  async function runSeedVcSinging(songRec, sourceWavBlob, refBlob, refFileName, opts) {
    const cfg = await getConfig();
    const workerBase = await resolveWorkerBaseUrl();
    const spaceUrl = cfg.seedVcSpaceUrl || DEFAULT_CONFIG.seedVcSpaceUrl;
    const hfToken = String(cfg.hfToken || "").trim();

    await saveSongRecord({ ...songRec, status: "uploading", stageText: "正在上传歌曲片段与角色干声..." });

    const [srcPath, refPath] = await Promise.all([
      seedVcUploadFile(sourceWavBlob, "source_clip.wav", workerBase, spaceUrl, hfToken),
      seedVcUploadFile(refBlob, refFileName || "ref_voice.mp3", workerBase, spaceUrl, hfToken)
    ]);

    await saveSongRecord({ ...songRec, status: "synthesizing", stageText: "云端 Seed-VC 正在按角色声线开嗓演唱..." });

    // 严格对应 Plachta/Seed-VC /predict_1 参数表：
    // [source_audio_path, target_audio_path, diffusion_steps, length_adjust, inference_cfg_rate, f0_condition, auto_f0_adjust, pitch_shift]
    const callEp = buildSeedVcEndpoint("/gradio_api/call/predict_1", workerBase, spaceUrl);
    const callHeaders = {
      "Content-Type": "application/json",
      ...callEp.extraHeaders
    };
    if (hfToken) callHeaders["Authorization"] = `Bearer ${hfToken}`;

    const payload = {
      data: [
        { path: srcPath, meta: { _type: "gradio.FileData" } },
        { path: refPath, meta: { _type: "gradio.FileData" } },
        Math.round(clamp(opts.diffusionSteps || 20, 10, 50)),
        1.0,
        0.7,
        true,
        opts.autoF0Adjust !== false,
        Math.round(clamp(opts.pitchShift || 0, -12, 12))
      ]
    };

    const callRes = await fetch(callEp.url, {
      method: "POST",
      headers: callHeaders,
      body: JSON.stringify(payload)
    });
    if (!callRes.ok) {
      const errTxt = await callRes.text().catch(() => "");
      throw new Error(`Seed-VC 提交失败 (${callRes.status}): ${errTxt.slice(0, 140)}`);
    }
    const callJson = await callRes.json();
    const eventId = callJson && callJson.event_id;
    if (!eventId) throw new Error("Seed-VC 未返回任务 event_id");

    // 消费 SSE 流直至 complete / error
    const sseEp = buildSeedVcEndpoint(`/gradio_api/call/predict_1/${encodeURIComponent(eventId)}`, workerBase, spaceUrl);
    const sseHeaders = { Accept: "text/event-stream", ...sseEp.extraHeaders };
    if (hfToken) sseHeaders["Authorization"] = `Bearer ${hfToken}`;

    const sseRes = await fetch(sseEp.url, { method: "GET", headers: sseHeaders });
    if (!sseRes.ok) {
      const errTxt = await sseRes.text().catch(() => "");
      throw new Error(`Seed-VC 推理队列异常 (${sseRes.status}): ${errTxt.slice(0, 140)}`);
    }

    const sseText = await sseRes.text();
    const blocks = sseText.split(/\r?\n\r?\n/);
    let finalData = null;
    let lastGeneratingData = null;
    let sseError = "";

    for (const block of blocks) {
      const lines = block.split(/\r?\n/);
      let evName = "";
      const dataLines = [];
      for (const ln of lines) {
        if (ln.startsWith("event:")) evName = ln.slice(6).trim();
        else if (ln.startsWith("data:")) dataLines.push(ln.slice(5).trim());
      }
      const dataStr = dataLines.join("\n");
      if (evName === "error") {
        sseError = dataStr || "云端 GPU 推理报错（可能是免费额度耗尽或排队超时）";
      } else if (evName === "complete" && dataStr) {
        try { finalData = JSON.parse(dataStr); } catch (_) {}
      } else if (evName === "generating" && dataStr) {
        try { lastGeneratingData = JSON.parse(dataStr); } catch (_) {}
      }
    }

    if (sseError && !finalData) {
      throw new Error(`Seed-VC 失败：${sseError.slice(0, 160)}`);
    }
    const targetAudioEp = extractAudioUrlFromGradioData(finalData || lastGeneratingData, workerBase, spaceUrl);
    if (!targetAudioEp) {
      throw new Error("Seed-VC 已结束但未返回音频，可能是免费 ZeroGPU 配额已满，请稍后重试或配置 HF Token");
    }

    await saveSongRecord({ ...songRec, status: "downloading", stageText: "唱好了，正在保存成品到本地曲库..." });
    const dlHeaders = { ...(targetAudioEp.extraHeaders || {}) };
    if (hfToken) dlHeaders["Authorization"] = `Bearer ${hfToken}`;
    const audioRes = await fetch(targetAudioEp.url || targetAudioEp, { headers: dlHeaders });
    if (!audioRes.ok) {
      throw new Error(`成品下载失败 (${audioRes.status})`);
    }
    const outBlob = await audioRes.blob();
    if (!outBlob || outBlob.size < 1024) {
      throw new Error("下载的成品音频为空");
    }
    return outBlob;
  }

  // ==========================================
  // 7. 轨道 A1：Replicate RVC v2 整曲一条龙
  // ==========================================
  async function runReplicateRvcSinging(songRec, sourceBlob, rvcModelUrl, opts) {
    const cfg = await getConfig();
    const workerBase = await resolveWorkerBaseUrl();
    const token = String(cfg.replicateToken || "").trim();
    if (!workerBase) {
      throw new Error("Replicate 接口需通过 Cloudflare Worker 转发，请先在设置中填写 Worker 地址");
    }
    if (!token) {
      throw new Error("请先填写 Replicate API Token (r8_...)");
    }
    if (!rvcModelUrl || !/^https:\/\//i.test(rvcModelUrl)) {
      throw new Error("请先为该名士配置 RVC v2 模型 .zip 直链");
    }

    await saveSongRecord({ ...songRec, status: "uploading", stageText: "正在上传歌曲到 Replicate..." });
    const form = new FormData();
    form.append("content", sourceBlob, "song_input.wav");
    const upRes = await fetch(`${workerBase}/replicate/v1/files`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
      body: form
    });
    if (!upRes.ok) {
      const txt = await upRes.text().catch(() => "");
      throw new Error(`Replicate 文件上传失败 (${upRes.status}): ${txt.slice(0, 120)}`);
    }
    const upJson = await upRes.json();
    const fileUrl = upJson && upJson.urls && upJson.urls.get;
    if (!fileUrl) throw new Error("Replicate 未返回托管文件链接");

    await saveSongRecord({ ...songRec, status: "synthesizing", stageText: "云端正在唤醒 GPU（分离人声 + RVC 换声 + 混音）..." });
    const pitchInt = Math.round(clamp(opts.pitchShift || 0, -12, 12));
    const predRes = await fetch(`${workerBase}/replicate/v1/predictions`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        version: REPLICATE_RVC_VERSION,
        input: {
          song_input: fileUrl,
          rvc_model: "CUSTOM",
          custom_rvc_model_download_url: rvcModelUrl.trim(),
          pitch_change: "no-change",
          pitch_change_all: pitchInt,
          index_rate: 0.5,
          protect: 0.33,
          output_format: "mp3"
        }
      })
    });
    if (!predRes.ok) {
      const txt = await predRes.text().catch(() => "");
      throw new Error(`Replicate 任务创建失败 (${predRes.status}): ${txt.slice(0, 140)}`);
    }
    let pred = await predRes.json();
    const predictionId = pred && pred.id;
    if (!predictionId) throw new Error("Replicate 未返回 predictionId");

    await saveSongRecord({ ...songRec, predictionId, status: "synthesizing", stageText: "云端正在分离伴奏并按角色音色翻唱..." });

    const deadline = Date.now() + 240000; // 最长等 4 分钟
    while (Date.now() < deadline) {
      if (pred.status === "succeeded") break;
      if (pred.status === "failed" || pred.status === "canceled") {
        throw new Error(`Replicate 翻唱失败：${pred.error || pred.status}`);
      }
      await new Promise((r) => setTimeout(r, 3000));
      const pollRes = await fetch(`${workerBase}/replicate/v1/predictions/${encodeURIComponent(predictionId)}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (pollRes.ok) {
        pred = await pollRes.json();
        const stText = pred.status === "starting"
          ? "云端 GPU 正在冷启动热机（首次约 30 秒）..."
          : "云端正在进行人声替换与伴奏混音...";
        await saveSongRecord({ ...songRec, predictionId, status: "synthesizing", stageText: stText });
      }
    }

    if (pred.status !== "succeeded" || !pred.output) {
      throw new Error("Replicate 推理超时，稍后可重试");
    }
    const outUrl = Array.isArray(pred.output) ? pred.output[0] : String(pred.output);
    await saveSongRecord({ ...songRec, predictionId, status: "downloading", stageText: "唱好了，正在永久保存到本地曲库..." });

    const dlRes = await fetch(`${workerBase}/replicate-dl?url=${encodeURIComponent(outUrl)}`);
    if (!dlRes.ok) throw new Error(`成品音频拉取失败 (${dlRes.status})`);
    return dlRes.blob();
  }

  // ==========================================
  // 8. 统一发起演唱任务入口
  // ==========================================
  async function startSingingTask({
    charId,
    charName,
    file,
    title,
    startSec = 0,
    endSec = 25,
    fullSong = false,
    engineOverride = "",
    pitchShift = 0,
    autoF0Adjust = true,
    diffusionSteps = 20,
    onRecordCreated = null
  }) {
    if (!charId) throw new Error("缺少名士 ID");
    if (!file) throw new Error("请先选择一首歌曲音频文件");

    const profile = await getCharProfile(charId);
    const engine = engineOverride || profile.engine || "seed_vc";

    if (engine === "seed_vc" && !profile.refBlobKey) {
      throw new Error("该名士尚未上传 10~30 秒角色干声素材，请先在「音色设置」中上传");
    }
    if (engine === "replicate_rvc" && !profile.rvcModelUrl) {
      throw new Error("该名士尚未填写 RVC v2 模型 .zip 直链，请先在「音色设置」中填写");
    }

    const cleanTitle = String(title || file.name || "未命名曲目").replace(/\.(mp3|wav|m4a|ogg|flac)$/i, "").trim().slice(0, 48) || "未命名曲目";
    const songId = genId("song");
    const initRec = {
      songId,
      charId: String(charId),
      charName: charName || "名士",
      title: cleanTitle,
      engine,
      status: "slicing",
      stageText: fullSong ? "正在准备整首音频..." : "正在裁剪选中的高潮片段...",
      error: "",
      duration: Math.max(1, Math.round((endSec - startSec) || 20)),
      pitchShift: Math.round(clamp(pitchShift, -12, 12)),
      clipStart: startSec,
      clipEnd: endSec,
      fullSong: !!fullSong,
      audioBlobKey: "",
      predictionId: "",
      starred: false,
      createdAt: Date.now(),
      updatedAt: Date.now()
    };

    await saveSongRecord(initRec);
    if (typeof onRecordCreated === "function") {
      try { onRecordCreated({ ...initRec }); } catch (_) {}
    }

    // 异步执行，不阻塞调用方 UI
    (async () => {
      try {
        let uploadBlob = file;
        let finalDur = initRec.duration;

        if (!fullSong) {
          const targetSr = engine === "seed_vc" ? 24000 : 32000;
          const sliced = await sliceAudioToWavBlob(file, startSec, endSec, targetSr);
          uploadBlob = sliced.blob;
          finalDur = Math.max(1, Math.round(sliced.duration));
        } else {
          try {
            const info = await analyzeAudioFile(file, 16);
            finalDur = Math.max(1, Math.round(info.duration));
          } catch (_) {}
        }

        let outBlob;
        if (engine === "seed_vc") {
          const refBlob = await getBlob(profile.refBlobKey);
          if (!refBlob) throw new Error("未找到已保存的角色干声，请重新上传");
          outBlob = await runSeedVcSinging(initRec, uploadBlob, refBlob, profile.refFileName, {
            pitchShift,
            autoF0Adjust,
            diffusionSteps
          });
        } else {
          outBlob = await runReplicateRvcSinging(initRec, uploadBlob, profile.rvcModelUrl, {
            pitchShift
          });
        }

        let outDur = finalDur;
        try {
          const outInfo = await analyzeAudioFile(outBlob, 12);
          if (outInfo && outInfo.duration > 0.5) outDur = Math.round(outInfo.duration);
        } catch (_) {}

        const audioBlobKey = `out_${songId}`;
        await saveBlob(audioBlobKey, outBlob, { mime: outBlob.type || "audio/wav", protected: false });
        await saveSongRecord({
          ...initRec,
          status: "ready",
          stageText: "演唱完成",
          error: "",
          duration: outDur,
          audioBlobKey
        });
      } catch (err) {
        const msg = err && err.message ? err.message : String(err || "翻唱失败");
        await saveSongRecord({
          ...initRec,
          status: "failed",
          stageText: "演唱未完成",
          error: msg
        });
      }
    })();

    return initRec;
  }

  async function startSingingFromBlob({
    charId,
    charName,
    audioBlob,
    title,
    duration = 20,
    pitchShift = 0,
    repId = "",
    songIdOverride = "",
    engineOverride = "",
    onRecordCreated = null
  }) {
    if (!charId) throw new Error("缺少名士 ID");
    if (!audioBlob) throw new Error("缺少备唱音频数据");

    const profile = await getCharProfile(charId);
    const engine = engineOverride || profile.engine || "seed_vc";
    if (engine === "seed_vc" && !profile.refBlobKey) {
      throw new Error("该名士尚未上传 10~30 秒角色干声素材");
    }
    if (engine === "replicate_rvc" && !profile.rvcModelUrl) {
      throw new Error("该名士尚未填写 RVC v2 模型 .zip 直链");
    }

    const songId = songIdOverride || genId("song");
    const finalPitch = Math.round(clamp(pitchShift !== undefined && pitchShift !== null ? pitchShift : (profile.pitchShift || 0), -12, 12));
    const initRec = {
      songId,
      repId: String(repId || ""),
      charId: String(charId),
      charName: charName || "名士",
      title: String(title || "未命名曲目").trim().slice(0, 48) || "未命名曲目",
      engine,
      status: "uploading",
      stageText: "名士正准备开嗓演唱...",
      error: "",
      duration: Math.max(1, Math.round(Number(duration) || 20)),
      pitchShift: finalPitch,
      clipStart: 0,
      clipEnd: Math.max(1, Math.round(Number(duration) || 20)),
      fullSong: false,
      audioBlobKey: "",
      predictionId: "",
      starred: false,
      createdAt: Date.now(),
      updatedAt: Date.now()
    };

    await saveSongRecord(initRec);
    if (typeof onRecordCreated === "function") {
      try { onRecordCreated({ ...initRec }); } catch (_) {}
    }

    (async () => {
      try {
        let outBlob;
        if (engine === "seed_vc") {
          const refBlob = await getBlob(profile.refBlobKey);
          if (!refBlob) throw new Error("未找到已保存的角色干声，请重新上传");
          outBlob = await runSeedVcSinging(initRec, audioBlob, refBlob, profile.refFileName, {
            pitchShift: finalPitch,
            autoF0Adjust: profile.autoF0Adjust !== false,
            diffusionSteps: profile.diffusionSteps || 20
          });
        } else {
          outBlob = await runReplicateRvcSinging(initRec, audioBlob, profile.rvcModelUrl, {
            pitchShift: finalPitch
          });
        }

        let outDur = initRec.duration;
        try {
          const outInfo = await analyzeAudioFile(outBlob, 12);
          if (outInfo && outInfo.duration > 0.5) outDur = Math.round(outInfo.duration);
        } catch (_) {}

        const audioBlobKey = `out_${songId}`;
        await saveBlob(audioBlobKey, outBlob, { mime: outBlob.type || "audio/wav", protected: false });
        await saveSongRecord({
          ...initRec,
          status: "ready",
          stageText: "演唱完成",
          error: "",
          duration: outDur,
          audioBlobKey
        });
      } catch (err) {
        const msg = err && err.message ? err.message : String(err || "翻唱失败");
        await saveSongRecord({
          ...initRec,
          status: "failed",
          stageText: "演唱未完成",
          error: msg
        });
      }
    })();

    return initRec;
  }

  // ==========================================
  // 9. 全局互斥音频播放器（兼容 iOS Safari）
  // ==========================================
  let _audioEl = null;
  let _currentSongId = "";
  let _currentObjUrl = "";

  function stopPlayback() {
    if (_audioEl) {
      try {
        _audioEl.pause();
        _audioEl.currentTime = 0;
      } catch (_) {}
      _audioEl = null;
    }
    if (_currentObjUrl) {
      try { URL.revokeObjectURL(_currentObjUrl); } catch (_) {}
      _currentObjUrl = "";
    }
    const prev = _currentSongId;
    _currentSongId = "";
    if (prev) {
      emit("milvus-singing-playback", { songId: prev, playing: false, currentTime: 0, duration: 0 });
    }
  }

  function getPlaybackState() {
    return {
      songId: _currentSongId,
      playing: !!(_audioEl && !_audioEl.paused),
      currentTime: _audioEl ? _audioEl.currentTime || 0 : 0,
      duration: _audioEl && Number.isFinite(_audioEl.duration) ? _audioEl.duration : 0
    };
  }

  async function togglePlaySong(songId) {
    if (!songId) return false;
    if (_currentSongId === songId && _audioEl && !_audioEl.paused) {
      stopPlayback();
      return false;
    }
    stopPlayback();
    // 停止语音条播放，保持全局单播
    try {
      if (global.VoiceStudioEngine && typeof global.VoiceStudioEngine.stopPlayback === "function") {
        global.VoiceStudioEngine.stopPlayback();
      }
    } catch (_) {}

    const rec = await getSongRecord(songId);
    if (!rec || !rec.audioBlobKey) throw new Error("本地曲库未找到该音频");
    const blob = await getBlob(rec.audioBlobKey);
    if (!blob) throw new Error("音频缓存已过期，请重新演唱");

    const url = URL.createObjectURL(blob);
    const audio = new Audio(url);
    audio.preload = "auto";
    _audioEl = audio;
    _currentObjUrl = url;
    _currentSongId = songId;

    audio.ontimeupdate = () => {
      emit("milvus-singing-playback", {
        songId,
        playing: !audio.paused,
        currentTime: audio.currentTime || 0,
        duration: Number.isFinite(audio.duration) ? audio.duration : (rec.duration || 0)
      });
    };
    audio.onended = () => stopPlayback();
    audio.onerror = () => stopPlayback();

    emit("milvus-singing-playback", { songId, playing: true, currentTime: 0, duration: rec.duration || 0 });
    await audio.play();
    if (global.Live2DBodyBridge && typeof global.Live2DBodyBridge.attachAudioElement === "function") {
      global.Live2DBodyBridge.attachAudioElement(audio, rec.title || "");
    }
    return true;
  }

  async function downloadSong(songId) {
    const rec = await getSongRecord(songId);
    if (!rec || !rec.audioBlobKey) return;
    const blob = await getBlob(rec.audioBlobKey);
    if (!blob) return;
    const ext = /mpeg|mp3/i.test(blob.type) ? "mp3" : "wav";
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${rec.charName || "名士"}-${rec.title || "翻唱"}.${ext}`;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      try { document.body.removeChild(a); } catch (_) {}
      try { URL.revokeObjectURL(url); } catch (_) {}
    }, 500);
  }

  async function testSeedVcConnection() {
    const cfg = await getConfig();
    const workerBase = await resolveWorkerBaseUrl();
    const spaceUrl = cfg.seedVcSpaceUrl || DEFAULT_CONFIG.seedVcSpaceUrl;
    const ep = buildSeedVcEndpoint("/gradio_api/info", workerBase, spaceUrl);
    const headers = { ...ep.extraHeaders };
    if (cfg.hfToken) headers["Authorization"] = `Bearer ${cfg.hfToken.trim()}`;
    const res = await fetch(ep.url, { method: "GET", headers });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const info = await res.json();
    const hasSvc = !!(info && info.named_endpoints && info.named_endpoints["/predict_1"]);
    return { ok: true, viaWorker: !!workerBase, hasSvc };
  }

  global.ChatSingingEngine = {
    version: "1.1.0",
    getConfig,
    saveConfig,
    resolveWorkerBaseUrl,
    getCharProfile,
    saveCharProfile,
    setCharReferenceVoice,
    clearCharReferenceVoice,
    saveBlob,
    getBlob,
    deleteBlob,
    saveRepertoireItem,
    getRepertoireItem,
    listRepertoireItems,
    deleteRepertoireItem,
    findCachedSongByRep,
    analyzeAudioFile,
    sliceAudioToWavBlob,
    getSongRecord,
    listSongsByChar,
    toggleStarSong,
    startSingingTask,
    startSingingFromBlob,
    togglePlaySong,
    stopPlayback,
    getPlaybackState,
    downloadSong,
    testSeedVcConnection,
    formatDuration
  };
})(typeof window !== "undefined" ? window : globalThis);
