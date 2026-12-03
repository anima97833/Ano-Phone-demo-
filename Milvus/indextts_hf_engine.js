/**
 * Milvus/indextts_hf_engine.js (v1.0)
 * 传讯「IndexTTS-2 免费情感语音克隆」独立模块化引擎（零 Emoji）
 * - 对接 Hugging Face 官方 Space: https://indexteam-indextts-2-demo.hf.space (/gen_single)
 * - 复用已部署 cf_worker.js 的 /seedvc/* 白名单代理（无需重新部署 Worker）
 * - 零重复配置：自动继承 ChatSingingEngine 已填的 hfToken、Worker 地址与角色 10~30 秒干声
 * - 同时支持在语音设置中独立存储每个角色的参考干声（独立 IDB: milvus_indextts_vault_idb）
 * - 内置传讯演出标签 -> 8 维情感向量映射（Happy/Angry/Sad/Afraid/Disgusted/Melancholic/Surprised/Calm）
 * - 参考干声 15 分钟会话上传缓存 + 超 20 秒干声自动裁剪为 15 秒 WAV，大幅提速
 * - 导出 window.IndexTtsHfEngine
 */
(function (global) {
  "use strict";

  if (global.__MILVUS_INDEXTTS_HF_ENGINE_LOADED__) return;
  global.__MILVUS_INDEXTTS_HF_ENGINE_LOADED__ = true;

  const DEFAULT_SPACE_URL = "https://indexteam-indextts-2-demo.hf.space";
  const DB_NAME = "milvus_indextts_vault_idb";
  const DB_VERSION = 1;
  const STORE_REFS = "char_refs";
  const META_KEY = "milvus_indextts_meta_v1";
  const UPLOAD_CACHE_TTL_MS = 15 * 60 * 1000;
  const MAX_TEXT_CHARS = 240;

  // ==========================================
  // 1. 轻量同步元数据（用于同步判断 hasVoiceSync 与读取独立设置）
  // ==========================================
  let _meta = null;

  function loadMetaSync() {
    if (_meta) return _meta;
    try {
      const raw = global.localStorage && global.localStorage.getItem(META_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object") {
          _meta = {
            hfToken: String(parsed.hfToken || ""),
            spaceUrl: String(parsed.spaceUrl || DEFAULT_SPACE_URL).replace(/\/+$/, "") || DEFAULT_SPACE_URL,
            enableEmotionVec: parsed.enableEmotionVec !== false,
            emoWeight: Number.isFinite(Number(parsed.emoWeight)) ? Number(parsed.emoWeight) : 0.65,
            ownRefMeta: parsed.ownRefMeta || {}
          };
          return _meta;
        }
      }
    } catch (_) {}
    _meta = {
      hfToken: "",
      spaceUrl: DEFAULT_SPACE_URL,
      enableEmotionVec: true,
      emoWeight: 0.65,
      ownRefMeta: {}
    };
    return _meta;
  }

  function saveMetaSync(patch) {
    const cur = loadMetaSync();
    const next = {
      ...cur,
      ...(patch || {}),
      spaceUrl: String((patch && patch.spaceUrl !== undefined ? patch.spaceUrl : cur.spaceUrl) || DEFAULT_SPACE_URL).trim().replace(/\/+$/, "") || DEFAULT_SPACE_URL
    };
    _meta = next;
    try {
      if (global.localStorage) global.localStorage.setItem(META_KEY, JSON.stringify(next));
    } catch (_) {}
    emit("milvus-indextts-changed", { meta: { ...next } });
    emit("milvus-voice-char-changed", {});
    return next;
  }

  function emit(name, detail) {
    try {
      if (typeof global.dispatchEvent === "function" && typeof CustomEvent === "function") {
        global.dispatchEvent(new CustomEvent(name, { detail }));
      }
    } catch (_) {}
  }

  // ==========================================
  // 2. 独立 IDB 存储（存放本引擎单独上传的角色干声 Blob）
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
        if (!db.objectStoreNames.contains(STORE_REFS)) {
          db.createObjectStore(STORE_REFS, { keyPath: "charId" });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error("IndexTTS IDB 打开失败"));
    });
    return _dbPromise;
  }

  async function saveOwnCharRef(charId, file) {
    if (!charId || !file) throw new Error("请选择角色干声音频文件");
    let dur = 0;
    try {
      if (global.ChatSingingEngine && typeof global.ChatSingingEngine.analyzeAudioFile === "function") {
        const info = await global.ChatSingingEngine.analyzeAudioFile(file, 12);
        dur = Math.round((info.duration || 0) * 10) / 10;
      }
    } catch (_) {}
    const db = await openDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_REFS, "readwrite");
      tx.objectStore(STORE_REFS).put({
        charId: String(charId),
        blob: file,
        fileName: file.name || "角色干声.mp3",
        duration: dur,
        updatedAt: Date.now()
      });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    const meta = loadMetaSync();
    meta.ownRefMeta[String(charId)] = {
      fileName: file.name || "角色干声.mp3",
      duration: dur,
      updatedAt: Date.now()
    };
    saveMetaSync({ ownRefMeta: { ...meta.ownRefMeta } });
    invalidateUploadCache(charId);
    return meta.ownRefMeta[String(charId)];
  }

  async function clearOwnCharRef(charId) {
    if (!charId) return;
    try {
      const db = await openDb();
      await new Promise((resolve) => {
        const tx = db.transaction(STORE_REFS, "readwrite");
        tx.objectStore(STORE_REFS).delete(String(charId));
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      });
    } catch (_) {}
    const meta = loadMetaSync();
    delete meta.ownRefMeta[String(charId)];
    saveMetaSync({ ownRefMeta: { ...meta.ownRefMeta } });
    invalidateUploadCache(charId);
  }

  async function getOwnCharRefRecord(charId) {
    if (!charId) return null;
    try {
      const db = await openDb();
      return await new Promise((resolve) => {
        const tx = db.transaction(STORE_REFS, "readonly");
        const req = tx.objectStore(STORE_REFS).get(String(charId));
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => resolve(null);
      });
    } catch (_) {
      return null;
    }
  }

  // ==========================================
  // 3. 跨引擎自动继承（干声 / HF Token / Worker 地址）
  // ==========================================
  function hasVoiceSync(charId) {
    const cid = String(charId || "");
    if (!cid) return false;
    const meta = loadMetaSync();
    if (meta.ownRefMeta && meta.ownRefMeta[cid]) return true;
    // 自动检查 ChatSingingAutonomyEngine 同步快照中该角色是否已有干声
    try {
      const raw = global.localStorage && global.localStorage.getItem("milvus_sing_autonomy_meta_v1");
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.voiceReadyByChar && parsed.voiceReadyByChar[cid]) return true;
      }
    } catch (_) {}
    // 即使快照尚未预热，只要已加载唱歌引擎且全局启用 IndexTTS-2，也允许点击尝试加载
    return Boolean(global.ChatSingingEngine);
  }

  async function resolveCharReferenceAudio(charId) {
    const cid = String(charId || "");
    if (!cid) return null;
    // 1. 优先读取本引擎单独上传的干声
    const own = await getOwnCharRefRecord(cid);
    if (own && own.blob) {
      return {
        source: "own",
        blob: own.blob,
        fileName: own.fileName || "ref_voice.mp3",
        duration: own.duration || 0,
        cacheTag: `own_${own.updatedAt || 0}`
      };
    }
    // 2. 自动借用唱歌系统已绑定的角色干声（如 张飞-语音（13s）.mp3）
    if (global.ChatSingingEngine && typeof global.ChatSingingEngine.getCharProfile === "function") {
      try {
        const prof = await global.ChatSingingEngine.getCharProfile(cid);
        if (prof && prof.refBlobKey && typeof global.ChatSingingEngine.getBlob === "function") {
          const blob = await global.ChatSingingEngine.getBlob(prof.refBlobKey);
          if (blob) {
            return {
              source: "singing",
              blob,
              fileName: prof.refFileName || "sing_ref.mp3",
              duration: prof.refDuration || 0,
              cacheTag: `sing_${prof.refBlobKey}_${prof.refFileName || ""}`
            };
          }
        }
      } catch (_) {}
    }
    return null;
  }

  async function resolveHfToken() {
    const meta = loadMetaSync();
    if (meta.hfToken && meta.hfToken.trim()) return meta.hfToken.trim();
    if (global.ChatSingingEngine && typeof global.ChatSingingEngine.getConfig === "function") {
      try {
        const sc = await global.ChatSingingEngine.getConfig();
        if (sc && sc.hfToken && sc.hfToken.trim()) return sc.hfToken.trim();
      } catch (_) {}
    }
    return "";
  }

  async function resolveWorkerBaseUrl(voiceCfg) {
    if (voiceCfg && voiceCfg.workerBaseUrl && voiceCfg.workerBaseUrl.trim()) {
      return voiceCfg.workerBaseUrl.trim().replace(/\/+$/, "");
    }
    if (global.ChatSingingEngine && typeof global.ChatSingingEngine.resolveWorkerBaseUrl === "function") {
      try {
        const wb = await global.ChatSingingEngine.resolveWorkerBaseUrl();
        if (wb) return wb.replace(/\/+$/, "");
      } catch (_) {}
    }
    return "";
  }

  // ==========================================
  // 4. 演出括号清洗 -> 8 维情感向量映射（纯函数）
  // vec1:Happy, vec2:Angry, vec3:Sad, vec4:Afraid, vec5:Disgusted, vec6:Melancholic, vec7:Surprised, vec8:Calm
  // ==========================================
  const EMOTION_RULES = [
    { idx: 0, val: 0.72, re: /笑|轻笑|低笑|大笑|开心|高兴|得意|愉悦|调侃|戏谑|laugh|chuckl|happy|excited/i },
    { idx: 1, val: 0.75, re: /怒|生气|冷笑|咬牙|喝斥|暴躁|烦躁|质问|angry|mad|furious/i },
    { idx: 2, val: 0.72, re: /哭|委屈|哽咽|难过|伤心|落泪|泣|sad|sobb|cry/i },
    { idx: 3, val: 0.65, re: /怕|害怕|紧张|颤抖|惊恐|慌张|afraid|fear|nervous/i },
    { idx: 4, val: 0.62, re: /嫌弃|厌恶|冷哼|不屑|啧|disgust|scorn/i },
    { idx: 5, val: 0.68, re: /叹|叹气|无奈|失落|低落|惆怅|苦笑|叹息|sigh|melanchol/i },
    { idx: 6, val: 0.70, re: /惊|惊讶|愣|震惊|错愕|吸气|gasp|surpris/i },
    { idx: 7, val: 0.65, re: /温柔|轻声|平静|耳语|呢喃|缓声|淡然|whisper|soft|calm|gentle/i }
  ];

  function extractEmotionVectorAndCleanText(rawText) {
    let s = String(rawText || "");
    // 剥离 <语音> 外壳标签，保留内部对白
    s = s.replace(/<\/?\s*[语語]音[^>]*>/gi, " ");
    const vec = [0, 0, 0, 0, 0, 0, 0, 0];
    let hit = false;

    const cueRegex = /[\(\（\[【]([^\)\）\]】]{1,24})[\)\）\]】]/g;
    s = s.replace(cueRegex, (full, inner) => {
      const content = String(inner || "").trim();
      let matchedCue = false;
      for (const rule of EMOTION_RULES) {
        if (rule.re.test(content)) {
          vec[rule.idx] = Math.max(vec[rule.idx], rule.val);
          hit = true;
          matchedCue = true;
        }
      }
      // 演出动作括号统一清洗不念出
      if (matchedCue || /^(停顿|顿了顿|清嗓|喘气|呼吸|笑声|咳嗽|pause|breath|clear[- ]?throat)/i.test(content)) {
        return " ";
      }
      return " ";
    });

    const cleanText = s
      .replace(/\*[^*]{1,30}\*/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, MAX_TEXT_CHARS);

    return {
      cleanText,
      hasEmotion: hit,
      vector: vec
    };
  }

  // ==========================================
  // 5. Gradio 5 上传路径会话缓存 + /gen_single 调用
  // ==========================================
  const _uploadPathCache = new Map(); // key -> { path, expiresAt }

  function invalidateUploadCache(charId) {
    const prefix = `${String(charId || "")}::`;
    for (const k of _uploadPathCache.keys()) {
      if (k.startsWith(prefix)) _uploadPathCache.delete(k);
    }
  }

  function buildEndpoint(path, workerBase, spaceUrl) {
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

  async function prepareRefBlobForUpload(refObj) {
    // 若干声超过 20 秒，自动截取前 15 秒干净 WAV，大幅加快推理速度
    if (refObj.duration > 20 && global.ChatSingingEngine && typeof global.ChatSingingEngine.sliceAudioToWavBlob === "function") {
      try {
        const sliced = await global.ChatSingingEngine.sliceAudioToWavBlob(refObj.blob, 0, 15, 24000);
        return { blob: sliced.blob, fileName: "ref_15s.wav" };
      } catch (_) {}
    }
    return { blob: refObj.blob, fileName: refObj.fileName || "ref_voice.mp3" };
  }

  async function ensureUploadedRefPath(charId, refObj, workerBase, spaceUrl, hfToken, forceFresh = false) {
    const cacheKey = `${String(charId)}::${refObj.cacheTag}::${spaceUrl}`;
    if (!forceFresh) {
      const cached = _uploadPathCache.get(cacheKey);
      if (cached && cached.expiresAt > Date.now() && cached.path) {
        return cached.path;
      }
    }
    const prepared = await prepareRefBlobForUpload(refObj);
    const ep = buildEndpoint("/gradio_api/upload", workerBase, spaceUrl);
    const form = new FormData();
    form.append("files", prepared.blob, prepared.fileName);
    const headers = { ...ep.extraHeaders };
    if (hfToken) headers["Authorization"] = `Bearer ${hfToken}`;
    const res = await fetch(ep.url, { method: "POST", headers, body: form });
    if (!res.ok) {
      const txt = await res.text().catch(() => "");
      throw new Error(`IndexTTS-2 上传参考干声失败 (HTTP ${res.status}): ${txt.slice(0, 120)}`);
    }
    const arr = await res.json();
    if (!Array.isArray(arr) || !arr[0]) {
      throw new Error("IndexTTS-2 未返回有效上传路径");
    }
    _uploadPathCache.set(cacheKey, { path: arr[0], expiresAt: Date.now() + UPLOAD_CACHE_TTL_MS });
    return arr[0];
  }

  function extractAudioFromSseData(dataArr, workerBase, spaceUrl) {
    if (!Array.isArray(dataArr)) return null;
    for (let i = 0; i < dataArr.length; i++) {
      const item = dataArr[i];
      if (!item) continue;
      if (typeof item === "object") {
        const target = item.value && typeof item.value === "object" ? item.value : item;
        if (target.path) {
          return buildEndpoint(`/gradio_api/file=${encodeURIComponent(target.path).replace(/%2F/g, "/")}`, workerBase, spaceUrl);
        }
        if (target.url) {
          if (workerBase && target.url.startsWith(spaceUrl)) {
            return buildEndpoint(target.url.slice(spaceUrl.length), workerBase, spaceUrl);
          }
          return { url: target.url, extraHeaders: {} };
        }
      }
    }
    return null;
  }

  async function callGenSingleOnce(refPath, cleanText, emoInfo, meta, workerBase, spaceUrl, hfToken) {
    const useEmoVec = Boolean(meta.enableEmotionVec && emoInfo.hasEmotion);
    const method = useEmoVec ? "Use emotion vectors" : "Same as the voice reference";
    const emoWeight = Math.max(0.2, Math.min(1.0, Number(meta.emoWeight) || 0.65));
    const v = useEmoVec ? emoInfo.vector : [0, 0, 0, 0, 0, 0, 0, 0];

    // 严格对应实测 https://indexteam-indextts-2-demo.hf.space/gradio_api/info 的 /gen_single 24 参
    const payload = {
      data: [
        method,
        { path: refPath, meta: { _type: "gradio.FileData" } },
        cleanText,
        null,
        emoWeight,
        v[0], v[1], v[2], v[3], v[4], v[5], v[6], v[7],
        "",
        false,
        120,
        true,
        0.8,
        30,
        0.8,
        0.0,
        3,
        10.0,
        1500
      ]
    };

    const callEp = buildEndpoint("/gradio_api/call/gen_single", workerBase, spaceUrl);
    const callHeaders = { "Content-Type": "application/json", ...callEp.extraHeaders };
    if (hfToken) callHeaders["Authorization"] = `Bearer ${hfToken}`;

    const callRes = await fetch(callEp.url, {
      method: "POST",
      headers: callHeaders,
      body: JSON.stringify(payload)
    });
    if (!callRes.ok) {
      const txt = await callRes.text().catch(() => "");
      throw new Error(`IndexTTS-2 提交失败 (HTTP ${callRes.status}): ${txt.slice(0, 140)}`);
    }
    const callJson = await callRes.json();
    const eventId = callJson && callJson.event_id;
    if (!eventId) throw new Error("IndexTTS-2 未返回 event_id");

    const sseEp = buildEndpoint(`/gradio_api/call/gen_single/${encodeURIComponent(eventId)}`, workerBase, spaceUrl);
    const sseHeaders = { Accept: "text/event-stream", ...sseEp.extraHeaders };
    if (hfToken) sseHeaders["Authorization"] = `Bearer ${hfToken}`;

    const sseRes = await fetch(sseEp.url, { method: "GET", headers: sseHeaders });
    if (!sseRes.ok) {
      const txt = await sseRes.text().catch(() => "");
      throw new Error(`IndexTTS-2 队列读取异常 (HTTP ${sseRes.status}): ${txt.slice(0, 140)}`);
    }
    const sseText = await sseRes.text();
    const blocks = sseText.split(/\r?\n\r?\n/);
    let finalData = null;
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
        sseError = dataStr || "免费 ZeroGPU 额度已满或推理失败";
      } else if (evName === "complete" && dataStr) {
        try { finalData = JSON.parse(dataStr); } catch (_) {}
      }
    }

    if (sseError && !finalData) {
      throw new Error(`IndexTTS-2 合成失败：${sseError.slice(0, 160)}`);
    }
    const audioEp = extractAudioFromSseData(finalData, workerBase, spaceUrl);
    if (!audioEp) {
      throw new Error("IndexTTS-2 未返回音频，可能是免费配额已满或参考音频失效");
    }

    const dlHeaders = { ...(audioEp.extraHeaders || {}) };
    if (hfToken) dlHeaders["Authorization"] = `Bearer ${hfToken}`;
    const audioRes = await fetch(audioEp.url, { headers: dlHeaders });
    if (!audioRes.ok) throw new Error(`IndexTTS-2 音频拉取失败 (HTTP ${audioRes.status})`);
    const blob = await audioRes.blob();
    if (!blob || blob.size < 512) throw new Error("IndexTTS-2 返回空音频");
    return blob;
  }

  async function synthesize(rawText, charId, voiceCfg) {
    const meta = loadMetaSync();
    const emoInfo = extractEmotionVectorAndCleanText(rawText);
    if (!emoInfo.cleanText) throw new Error("可朗读文本为空");

    const refObj = await resolveCharReferenceAudio(charId);
    if (!refObj || !refObj.blob) {
      throw new Error("请先在「聊天设置 → 语音」或「唱歌设置」中为该名士上传 10~30 秒参考干声");
    }

    const workerBase = await resolveWorkerBaseUrl(voiceCfg);
    const spaceUrl = meta.spaceUrl || DEFAULT_SPACE_URL;
    const hfToken = await resolveHfToken();

    let refPath = await ensureUploadedRefPath(charId, refObj, workerBase, spaceUrl, hfToken, false);
    try {
      const blob = await callGenSingleOnce(refPath, emoInfo.cleanText, emoInfo, meta, workerBase, spaceUrl, hfToken);
      return { blob, cleanText: emoInfo.cleanText, refTag: refObj.cacheTag };
    } catch (firstErr) {
      // 若缓存的临时路径在服务端被清理，自动重传干声重试一次
      if (/not found|no such file|invalid|path|file/i.test(String(firstErr && firstErr.message))) {
        refPath = await ensureUploadedRefPath(charId, refObj, workerBase, spaceUrl, hfToken, true);
        const blob = await callGenSingleOnce(refPath, emoInfo.cleanText, emoInfo, meta, workerBase, spaceUrl, hfToken);
        return { blob, cleanText: emoInfo.cleanText, refTag: refObj.cacheTag };
      }
      throw firstErr;
    }
  }

  async function testConnection(voiceCfg) {
    const meta = loadMetaSync();
    const workerBase = await resolveWorkerBaseUrl(voiceCfg);
    const spaceUrl = meta.spaceUrl || DEFAULT_SPACE_URL;
    const hfToken = await resolveHfToken();
    const ep = buildEndpoint("/gradio_api/info", workerBase, spaceUrl);
    const headers = { ...ep.extraHeaders };
    if (hfToken) headers["Authorization"] = `Bearer ${hfToken}`;
    const res = await fetch(ep.url, { method: "GET", headers });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const info = await res.json();
    const ok = Boolean(info && info.named_endpoints && info.named_endpoints["/gen_single"]);
    return { ok, viaWorker: Boolean(workerBase), hasToken: Boolean(hfToken) };
  }

  // ==========================================
  // 6. 极简 UI 子面板（供 VoiceStudioEngine 挂载，零 Emoji）
  // ==========================================
  function SettingsPanel({ voiceCfg, inputStyle, pillBtn }) {
    const React = global.React;
    if (!React) return null;
    const [meta, setMeta] = React.useState(() => ({ ...loadMetaSync() }));
    const [inheritedToken, setInheritedToken] = React.useState(false);
    const [status, setStatus] = React.useState("");
    const [testing, setTesting] = React.useState(false);

    React.useEffect(() => {
      resolveHfToken().then((tk) => {
        setInheritedToken(Boolean(tk && !loadMetaSync().hfToken));
      }).catch(() => {});
    }, []);

    const update = (patch) => {
      const next = saveMetaSync(patch);
      setMeta({ ...next });
    };

    const handleTest = async () => {
      setTesting(true);
      setStatus("正在探测 IndexTTS-2 官方云端接口...");
      try {
        const r = await testConnection(voiceCfg);
        setStatus(`连接成功（${r.viaWorker ? "Worker 代理" : "直连模式"}，${r.hasToken ? "已带 HF 钥匙" : "匿名模式"}，/gen_single 在线）`);
      } catch (err) {
        setStatus(`连接失败：${err.message || err}`);
      } finally {
        setTesting(false);
      }
    };

    return React.createElement(
      "div",
      { style: { display: "grid", gap: "6px", marginBottom: "10px", padding: "8px 10px", borderRadius: "10px", background: "#FAF7F0", border: "1px solid #E5DFD3" } },
      React.createElement(
        "div",
        { style: { fontSize: "11px", color: "#5E5648", lineHeight: 1.45 } },
        "免费情感语音克隆（B 站开源 IndexTTS-2）：自动复用角色 10~30 秒干声，无需 Fish/MiniMax 充值，重听走本地缓存 0 额度。"
      ),
      React.createElement("input", {
        type: "password",
        value: meta.hfToken || "",
        placeholder: inheritedToken ? "已自动继承唱歌系统的 HF Token（留空即可，或在此覆盖）" : "Hugging Face Token（hf_...，推荐填写）",
        onChange: (e) => update({ hfToken: e.target.value }),
        style: inputStyle
      }),
      React.createElement("input", {
        type: "text",
        value: meta.spaceUrl || DEFAULT_SPACE_URL,
        placeholder: DEFAULT_SPACE_URL,
        onChange: (e) => update({ spaceUrl: e.target.value }),
        style: inputStyle
      }),
      React.createElement(
        "div",
        { style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px", flexWrap: "wrap", fontSize: "11px" } },
        React.createElement(
          "label",
          { style: { display: "flex", alignItems: "center", gap: "5px", cursor: "pointer" } },
          React.createElement("input", {
            type: "checkbox",
            checked: !!meta.enableEmotionVec,
            onChange: (e) => update({ enableEmotionVec: e.target.checked })
          }),
          "演出括号自动驱动 8 维情感起伏"
        ),
        React.createElement(
          "button",
          { type: "button", disabled: testing, onClick: handleTest, style: pillBtn(false) },
          testing ? "探测中..." : "测试连接"
        )
      ),
      status && React.createElement("div", { style: { fontSize: "11px", color: "#7B4A38" } }, status)
    );
  }

  function CharacterPanel({ charId }) {
    const React = global.React;
    if (!React) return null;
    const [refInfo, setRefInfo] = React.useState(null);
    const [notice, setNotice] = React.useState("");

    const reload = () => {
      resolveCharReferenceAudio(charId).then(setRefInfo).catch(() => setRefInfo(null));
    };

    React.useEffect(() => {
      reload();
      const onChg = () => reload();
      global.addEventListener && global.addEventListener("milvus-singing-profile-changed", onChg);
      global.addEventListener && global.addEventListener("milvus-indextts-changed", onChg);
      return () => {
        global.removeEventListener && global.removeEventListener("milvus-singing-profile-changed", onChg);
        global.removeEventListener && global.removeEventListener("milvus-indextts-changed", onChg);
      };
    }, [charId]);

    const handleUpload = async (e) => {
      const f = e.target.files && e.target.files[0];
      e.target.value = "";
      if (!f) return;
      setNotice("正在保存干声...");
      try {
        const res = await saveOwnCharRef(charId, f);
        setNotice(`已绑定说话干声：${res.fileName}`);
        reload();
      } catch (err) {
        setNotice(`保存失败：${err.message || err}`);
      }
    };

    return React.createElement(
      "div",
      { style: { padding: "8px 10px", borderRadius: "10px", background: "#FAF7F0", border: "1px solid #E5DFD3", fontSize: "11px" } },
      React.createElement(
        "div",
        { style: { color: "#4D4538", marginBottom: "6px", lineHeight: 1.45 } },
        refInfo
          ? (refInfo.source === "singing"
              ? `已自动复用唱歌干声：${refInfo.fileName}${refInfo.duration ? `（${refInfo.duration}秒）` : ""}`
              : `已绑定专属说话干声：${refInfo.fileName}${refInfo.duration ? `（${refInfo.duration}秒）` : ""}`)
          : "尚未绑定参考干声，请上传 10~30 秒无伴奏清晰语音（或在唱歌设置中上传干声自动复用）。"
      ),
      React.createElement(
        "div",
        { style: { display: "flex", gap: "8px", alignItems: "center", flexWrap: "wrap" } },
        React.createElement(
          "label",
          {
            style: {
              padding: "4px 10px",
              borderRadius: "999px",
              border: "1px solid #5E6756",
              background: "#5E6756",
              color: "#FFF",
              cursor: "pointer",
              fontSize: "11px"
            }
          },
          refInfo && refInfo.source === "own" ? "更换干声" : "上传独立干声",
          React.createElement("input", { type: "file", accept: "audio/*", style: { display: "none" }, onChange: handleUpload })
        ),
        refInfo && refInfo.source === "own" && React.createElement(
          "button",
          {
            type: "button",
            onClick: async () => {
              await clearOwnCharRef(charId);
              setNotice("已清除独立干声（若唱歌有干声将自动回退复用）");
              reload();
            },
            style: {
              padding: "4px 10px",
              borderRadius: "999px",
              border: "1px solid #C9BFA9",
              background: "#FFF",
              color: "#5E5648",
              cursor: "pointer",
              fontSize: "11px"
            }
          },
          "清除独立干声"
        )
      ),
      notice && React.createElement("div", { style: { marginTop: "5px", color: "#7B4A38" } }, notice)
    );
  }

  global.IndexTtsHfEngine = {
    version: "1.0.0",
    DEFAULT_SPACE_URL,
    loadMetaSync,
    saveMetaSync,
    hasVoiceSync,
    saveOwnCharRef,
    clearOwnCharRef,
    resolveCharReferenceAudio,
    extractEmotionVectorAndCleanText,
    synthesize,
    testConnection,
    SettingsPanel,
    CharacterPanel
  };
})(typeof window !== "undefined" ? window : globalThis);

