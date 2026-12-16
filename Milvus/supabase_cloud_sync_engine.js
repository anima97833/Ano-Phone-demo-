(function (global) {
  "use strict";

  var VERSION = "1.0.0";
  var CFG_KEY = "milvus_supabase_cloud_cfg_v1";
  var LAST_SYNC_KEY = "milvus_supabase_last_sync_v1";
  var BUCKET_NAME = "ano-books";
  var TABLE_NAME = "ano_sync_records";

  var SETUP_SQL = [
    "-- Ano-Phone 纯 Supabase 零元云书库与多端同步建表脚本（复制进 SQL Editor 点 Run 即可）",
    "create table if not exists public.ano_sync_records (",
    "  space_id text not null,",
    "  scope text not null,",
    "  record_id text not null,",
    "  payload jsonb not null,",
    "  updated_at bigint not null,",
    "  deleted boolean default false,",
    "  primary key (space_id, scope, record_id)",
    ");",
    "create index if not exists idx_ano_sync_updated",
    "  on public.ano_sync_records (space_id, scope, updated_at);",
    "",
    "-- 启用 RLS 并按专属同步空间口令头隔离访问",
    "alter table public.ano_sync_records enable row level security;",
    "drop policy if exists ano_space_rw on public.ano_sync_records;",
    "create policy ano_space_rw on public.ano_sync_records",
    "  for all to anon, authenticated",
    "  using (space_id = coalesce(current_setting('request.headers', true)::json->>'x-ano-space', ''))",
    "  with check (space_id = coalesce(current_setting('request.headers', true)::json->>'x-ano-space', ''));",
    "",
    "-- 创建 1 GB 免费大书存储桶 (ano-books)",
    "insert into storage.buckets (id, name, public)",
    "values ('ano-books', 'ano-books', false)",
    "on conflict (id) do nothing;",
    "",
    "drop policy if exists ano_books_bucket_rw on storage.objects;",
    "create policy ano_books_bucket_rw on storage.objects",
    "  for all to anon, authenticated",
    "  using (bucket_id = 'ano-books' and split_part(name, '/', 1) = coalesce(current_setting('request.headers', true)::json->>'x-ano-space', ''))",
    "  with check (bucket_id = 'ano-books' and split_part(name, '/', 1) = coalesce(current_setting('request.headers', true)::json->>'x-ano-space', ''));"
  ].join("\n");

  function safeStr(v) {
    if (v == null) return "";
    return String(v).trim();
  }

  function defaultConfig() {
    return {
      supabaseUrl: "",
      anonKey: "",
      passphrase: "",
      proxyUrl: "",
      hotCacheLimit: 3,
      autoOffload: true
    };
  }

  function readConfig() {
    var def = defaultConfig();
    try {
      if (typeof localStorage === "undefined") return def;
      var raw = localStorage.getItem(CFG_KEY);
      if (!raw) return def;
      var p = JSON.parse(raw);
      return {
        supabaseUrl: safeStr(p.supabaseUrl).replace(/\/+$/, ""),
        anonKey: safeStr(p.anonKey),
        passphrase: safeStr(p.passphrase),
        proxyUrl: safeStr(p.proxyUrl).replace(/\/+$/, ""),
        hotCacheLimit: [0, 1, 3, 5].indexOf(Number(p.hotCacheLimit)) !== -1 ? Number(p.hotCacheLimit) : 3,
        autoOffload: p.autoOffload !== false
      };
    } catch (e) {
      return def;
    }
  }

  function saveConfig(next) {
    var merged = Object.assign({}, readConfig(), next || {});
    merged.supabaseUrl = safeStr(merged.supabaseUrl).replace(/\/+$/, "");
    merged.proxyUrl = safeStr(merged.proxyUrl).replace(/\/+$/, "");
    try {
      if (typeof localStorage !== "undefined") localStorage.setItem(CFG_KEY, JSON.stringify(merged));
    } catch (e) {}
    return merged;
  }

  function getStatusSummary() {
    var c = readConfig();
    if (!c.supabaseUrl || !c.anonKey || !c.passphrase) return "未配置（纯本地）";
    var last = 0;
    try { last = Number(localStorage.getItem(LAST_SYNC_KEY) || 0); } catch (e) {}
    if (last > 0) {
      var d = new Date(last);
      return "已连接 · 上次同步 " + (d.getMonth() + 1) + "/" + d.getDate() + " " + String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
    }
    return "已配置 · 待首次同步";
  }

  // Deterministic Space ID from Passphrase (SHA-256 with FNV-1a fallback)
  function deriveSpaceId(passphrase) {
    var s = "ano_space_v1::" + safeStr(passphrase);
    if (!safeStr(passphrase)) return Promise.resolve("");
    try {
      if (typeof crypto !== "undefined" && crypto.subtle && typeof TextEncoder !== "undefined") {
        var bytes = new TextEncoder().encode(s);
        return crypto.subtle.digest("SHA-256", bytes).then(function (buf) {
          var arr = new Uint8Array(buf);
          var hex = "";
          for (var i = 0; i < 16; i++) hex += arr[i].toString(16).padStart(2, "0");
          return "sp_" + hex;
        });
      }
    } catch (e) {}
    // Fallback deterministic hash
    var h1 = 2166136261, h2 = 2166136261;
    for (var i = 0; i < s.length; i++) {
      h1 = Math.imul(h1 ^ s.charCodeAt(i), 16777619);
      h2 = Math.imul(h2 ^ s.charCodeAt(s.length - 1 - i), 16777619);
    }
    return Promise.resolve("sp_" + (h1 >>> 0).toString(16).padStart(8, "0") + (h2 >>> 0).toString(16).padStart(8, "0"));
  }

  function resolveEndpointBase(cfg) {
    if (cfg.proxyUrl) {
      return /\/supabase-proxy(\/|$)/i.test(cfg.proxyUrl) ? cfg.proxyUrl : (cfg.proxyUrl + "/supabase-proxy");
    }
    return cfg.supabaseUrl;
  }

  function buildHeaders(cfg, spaceId, extra) {
    var h = Object.assign({
      "apikey": cfg.anonKey,
      "Authorization": "Bearer " + cfg.anonKey,
      "x-ano-space": spaceId
    }, extra || {});
    if (cfg.proxyUrl && cfg.supabaseUrl) {
      h["X-Supabase-Target"] = cfg.supabaseUrl;
    }
    return h;
  }

  // ---------------------------------------------------------------------------
  // 1. Native Gzip Compression / Decompression (Zero External Dependencies)
  // ---------------------------------------------------------------------------
  function compressStringToBlob(str) {
    var raw = String(str || "");
    if (typeof CompressionStream === "function" && typeof Blob === "function") {
      try {
        var cs = new CompressionStream("gzip");
        var writer = cs.writable.getWriter();
        writer.write(new TextEncoder().encode(raw));
        writer.close();
        return new Response(cs.readable).blob().then(function (gzBlob) {
          return { blob: gzBlob, contentType: "application/gzip", ext: ".json.gz" };
        });
      } catch (e) {}
    }
    return Promise.resolve({
      blob: typeof Blob === "function" ? new Blob([raw], { type: "application/json" }) : raw,
      contentType: "application/json",
      ext: ".json"
    });
  }

  function decompressResponseToString(resp, isGzip) {
    if (isGzip && typeof DecompressionStream === "function" && resp && resp.body) {
      try {
        var ds = new DecompressionStream("gzip");
        var decompressed = resp.body.pipeThrough(ds);
        return new Response(decompressed).text();
      } catch (e) {}
    }
    return resp.text();
  }

  // ---------------------------------------------------------------------------
  // 2. Pure Cold/Hot Book Offload & LRU Cache Eviction + LWW Conflict Merge
  // ---------------------------------------------------------------------------
  function stripBookBodyForOffload(book, cloudPath, cloudSizeBytes) {
    if (!book || typeof book !== "object") return book;
    var light = Object.assign({}, book, {
      cloudPath: cloudPath || book.cloudPath || "",
      cloudSizeBytes: Number(cloudSizeBytes || book.cloudSizeBytes || 0),
      cloudOffloaded: true,
      cloudSyncedAt: Date.now()
    });
    delete light.fullText;
    delete light.content;
    delete light.pages;
    delete light.chapters;
    delete light.rawText;
    delete light.epubData;
    return light;
  }

  function hasLocalBookBody(b) {
    if (!b || b.cloudOffloaded) return false;
    return Boolean(
      (typeof b.fullText === "string" && b.fullText.length > 0) ||
      (typeof b.content === "string" && b.content.length > 0) ||
      (Array.isArray(b.pages) && b.pages.length > 0) ||
      (Array.isArray(b.chapters) && b.chapters.length > 0) ||
      (typeof b.rawText === "string" && b.rawText.length > 0)
    );
  }

  // Strictly NEVER selects books without a confirmed cloudPath!
  function selectBooksToOffload(books, hotCacheLimit) {
    var limit = Number(hotCacheLimit);
    if (!Array.isArray(books) || limit <= 0) return [];
    var hotCloudBacked = books.filter(function (b) {
      return b && Boolean(b.cloudPath) && !b.cloudOffloaded && hasLocalBookBody(b);
    });
    hotCloudBacked.sort(function (a, b) {
      var ta = Number(a.lastReadAt || a.updatedAt || a.createdAt || 0);
      var tb = Number(b.lastReadAt || b.updatedAt || b.createdAt || 0);
      return tb - ta;
    });
    return hotCloudBacked.slice(limit);
  }

  function mergeRecordsLWW(localList, remoteList) {
    var byId = {};
    (Array.isArray(localList) ? localList : []).forEach(function (item) {
      if (!item || !item.id) return;
      byId[String(item.id)] = item;
    });
    var toPush = [];
    var toApplyLocal = [];
    var remoteMap = {};

    (Array.isArray(remoteList) ? remoteList : []).forEach(function (r) {
      if (!r || !r.record_id) return;
      var id = String(r.record_id);
      remoteMap[id] = r;
      var loc = byId[id];
      var rTs = Number(r.updated_at) || 0;
      var lTs = loc ? (Number(loc.updatedAt || loc.updated_at || loc.lastReadAt || 0)) : -1;
      if (!loc || rTs > lTs) {
        if (!r.deleted && r.payload) toApplyLocal.push(r.payload);
      } else if (lTs > rTs) {
        toPush.push(loc);
      }
    });

    Object.keys(byId).forEach(function (id) {
      if (!remoteMap[id]) toPush.push(byId[id]);
    });

    return { toPush: toPush, toApplyLocal: toApplyLocal };
  }

  // ---------------------------------------------------------------------------
  // 3. Supabase REST & Storage Operations
  // ---------------------------------------------------------------------------
  function testConnection(overrideCfg) {
    var cfg = Object.assign({}, readConfig(), overrideCfg || {});
    if (!cfg.supabaseUrl || !cfg.anonKey || !cfg.passphrase) {
      return Promise.reject(new Error("请先填写 Supabase URL、Anon Key 与专属同步口令"));
    }
    return deriveSpaceId(cfg.passphrase).then(function (spaceId) {
      var base = resolveEndpointBase(cfg);
      var url = base + "/rest/v1/" + TABLE_NAME + "?select=space_id&limit=1";
      return fetch(url, {
        method: "GET",
        headers: buildHeaders(cfg, spaceId, { "Accept": "application/json" })
      }).then(function (res) {
        if (!res.ok) {
          return res.text().catch(function () { return ""; }).then(function (t) {
            throw new Error("连接失败 HTTP " + res.status + (t ? (" · " + t.slice(0, 90)) : ""));
          });
        }
        return { ok: true, spaceId: spaceId };
      });
    });
  }

  function uploadBookBodyToStorage(book, overrideCfg) {
    var cfg = Object.assign({}, readConfig(), overrideCfg || {});
    if (!cfg.supabaseUrl || !cfg.anonKey || !cfg.passphrase) {
      return Promise.reject(new Error("尚未配置 Supabase"));
    }
    if (!book || !book.id) return Promise.reject(new Error("无效书籍对象"));
    var bodyPayload = JSON.stringify({
      id: book.id,
      fullText: book.fullText || book.content || "",
      content: book.content || book.fullText || "",
      pages: book.pages || null,
      chapters: book.chapters || null,
      rawText: book.rawText || ""
    });
    return Promise.all([deriveSpaceId(cfg.passphrase), compressStringToBlob(bodyPayload)]).then(function (pair) {
      var spaceId = pair[0];
      var packed = pair[1];
      var safeBookId = String(book.id).replace(/[^a-zA-Z0-9_-]/g, "_");
      var objectPath = spaceId + "/" + safeBookId + packed.ext;
      var base = resolveEndpointBase(cfg);
      var url = base + "/storage/v1/object/" + BUCKET_NAME + "/" + objectPath;
      return fetch(url, {
        method: "POST",
        headers: buildHeaders(cfg, spaceId, {
          "Content-Type": packed.contentType,
          "x-upsert": "true"
        }),
        body: packed.blob
      }).then(function (res) {
        if (!res.ok) {
          return res.text().catch(function () { return ""; }).then(function (t) {
            throw new Error("上传书本失败 HTTP " + res.status + (t ? (" · " + t.slice(0, 80)) : ""));
          });
        }
        var byteLen = (packed.blob && packed.blob.size) || bodyPayload.length;
        return { cloudPath: objectPath, cloudSizeBytes: byteLen };
      });
    });
  }

  function downloadBookBodyFromStorage(cloudPath, overrideCfg) {
    var cfg = Object.assign({}, readConfig(), overrideCfg || {});
    if (!cloudPath) return Promise.reject(new Error("缺少云端书本路径"));
    return deriveSpaceId(cfg.passphrase).then(function (spaceId) {
      var base = resolveEndpointBase(cfg);
      var url = base + "/storage/v1/object/" + BUCKET_NAME + "/" + cloudPath;
      return fetch(url, {
        method: "GET",
        headers: buildHeaders(cfg, spaceId)
      }).then(function (res) {
        if (!res.ok) throw new Error("云端拉取书本失败 HTTP " + res.status);
        var isGz = /\.gz$/i.test(cloudPath) || (res.headers.get("Content-Type") || "").indexOf("gzip") !== -1;
        return decompressResponseToString(res, isGz);
      }).then(function (txt) {
        return JSON.parse(txt);
      });
    });
  }

  function ensureBookHydrated(book) {
    if (!book || !book.cloudOffloaded || !book.cloudPath) return Promise.resolve(book);
    return downloadBookBodyFromStorage(book.cloudPath).then(function (bodyObj) {
      var restoredText = bodyObj.fullText || bodyObj.content || "";
      var hydrated = Object.assign({}, book, {
        fullText: restoredText,
        content: restoredText,
        pages: bodyObj.pages || book.pages || undefined,
        chapters: bodyObj.chapters || book.chapters || undefined,
        rawText: bodyObj.rawText || undefined,
        cloudOffloaded: false,
        lastReadAt: Date.now()
      });
      var pContent = (global.bookStore && typeof global.bookStore.saveContent === "function" && restoredText)
        ? Promise.resolve(global.bookStore.saveContent(book.id, restoredText)).catch(function () {})
        : Promise.resolve();
      return pContent.then(function () {
        if (global.bookStore && typeof global.bookStore.save === "function") {
          var metaRec = Object.assign({}, hydrated);
          delete metaRec.fullText;
          delete metaRec.content;
          return Promise.resolve(global.bookStore.save(metaRec)).then(function () { return hydrated; });
        }
        return hydrated;
      });
    });
  }

  function offloadLargeBooksAndTrimCache(onProgress) {
    var cfg = readConfig();
    var prog = typeof onProgress === "function" ? onProgress : function () {};
    if (!global.bookStore || typeof global.bookStore.getAll !== "function") {
      return Promise.reject(new Error("未找到本地书库 bookStore"));
    }
    return Promise.resolve(global.bookStore.getAll()).then(function (books) {
      var list = Array.isArray(books) ? books : [];
      var uploadedCount = 0;
      var chain = Promise.resolve();

      // 逐本读取 bookStore.getContent（支持分表存正文），上传尚未上云的大书
      list.forEach(function (bk, idx) {
        if (!bk || bk.cloudOffloaded) return;
        chain = chain.then(function () {
          var getTextP = (typeof global.bookStore.getContent === "function")
            ? Promise.resolve(global.bookStore.getContent(bk.id)).catch(function () { return ""; })
            : Promise.resolve("");
          return getTextP.then(function (txt) {
            var full = txt || bk.fullText || bk.content || "";
            if (!full || full.length < 200) return;
            bk._hasLocalText = true;
            if (bk.cloudPath) return;
            prog("正在压缩上传第 " + (idx + 1) + "/" + list.length + " 本：《" + (bk.title || "未命名") + "》...");
            return uploadBookBodyToStorage(Object.assign({}, bk, { fullText: full, content: full }), cfg).then(function (meta) {
              bk.cloudPath = meta.cloudPath;
              bk.cloudSizeBytes = meta.cloudSizeBytes;
              bk.cloudSyncedAt = Date.now();
              uploadedCount += 1;
              if (typeof global.bookStore.save === "function") {
                var cleanMeta = Object.assign({}, bk);
                delete cleanMeta._hasLocalText;
                return global.bookStore.save(cleanMeta);
              }
            });
          });
        });
      });

      return chain.then(function () {
        var hotCandidates = list.filter(function (b) { return b && Boolean(b.cloudPath) && !b.cloudOffloaded && (b._hasLocalText || hasLocalBookBody(b)); });
        hotCandidates.sort(function (a, b) {
          return (Number(b.lastReadAt || b.updatedAt || b.createdAt) || 0) - (Number(a.lastReadAt || a.updatedAt || a.createdAt) || 0);
        });
        var toEvict = (cfg.autoOffload && cfg.hotCacheLimit > 0) ? hotCandidates.slice(cfg.hotCacheLimit) : [];
        var evictedCount = 0;
        var evictChain = Promise.resolve();
        toEvict.forEach(function (bk) {
          evictChain = evictChain.then(function () {
            var slim = stripBookBodyForOffload(bk, bk.cloudPath, bk.cloudSizeBytes);
            delete slim._hasLocalText;
            evictedCount += 1;
            var clearContentP = (typeof global.bookStore.saveContent === "function")
              ? Promise.resolve(global.bookStore.saveContent(bk.id, "")).catch(function () {})
              : Promise.resolve();
            return clearContentP.then(function () {
              if (typeof global.bookStore.save === "function") return global.bookStore.save(slim);
            });
          });
        });
        return evictChain.then(function () {
          return { uploadedCount: uploadedCount, evictedCount: evictedCount, totalBooks: list.length };
        });
      });
    });
  }

  function syncScopeTable(scope, localItems, applyRemoteFn, overrideCfg) {
    var cfg = Object.assign({}, readConfig(), overrideCfg || {});
    return deriveSpaceId(cfg.passphrase).then(function (spaceId) {
      var base = resolveEndpointBase(cfg);
      var getUrl = base + "/rest/v1/" + TABLE_NAME + "?space_id=eq." + encodeURIComponent(spaceId) + "&scope=eq." + encodeURIComponent(scope) + "&select=record_id,payload,updated_at,deleted";
      return fetch(getUrl, {
        method: "GET",
        headers: buildHeaders(cfg, spaceId, { "Accept": "application/json" })
      }).then(function (res) {
        if (!res.ok) throw new Error("拉取 " + scope + " 失败 HTTP " + res.status);
        return res.json();
      }).then(function (remoteRows) {
        var plan = mergeRecordsLWW(localItems, remoteRows);
        var pPush = plan.toPush.length > 0
          ? fetch(base + "/rest/v1/" + TABLE_NAME, {
              method: "POST",
              headers: buildHeaders(cfg, spaceId, {
                "Content-Type": "application/json",
                "Prefer": "resolution=merge-duplicates"
              }),
              body: JSON.stringify(plan.toPush.map(function (item) {
                return {
                  space_id: spaceId,
                  scope: scope,
                  record_id: String(item.id),
                  payload: item,
                  updated_at: Number(item.updatedAt || item.lastReadAt || Date.now()),
                  deleted: false
                };
              }))
            }).then(function (r) { if (!r.ok) throw new Error("推送 " + scope + " 失败 HTTP " + r.status); })
          : Promise.resolve();

        return pPush.then(function () {
          if (plan.toApplyLocal.length > 0 && typeof applyRemoteFn === "function") {
            return Promise.resolve(applyRemoteFn(plan.toApplyLocal)).then(function () {
              return { pushed: plan.toPush.length, pulled: plan.toApplyLocal.length };
            });
          }
          return { pushed: plan.toPush.length, pulled: plan.toApplyLocal.length };
        });
      });
    });
  }

  function syncAllMetadata(onProgress) {
    var prog = typeof onProgress === "function" ? onProgress : function () {};
    var summary = { pushed: 0, pulled: 0 };

    // 1. Sync Books Metadata (never sends heavy body)
    var pBooks = (global.bookStore && typeof global.bookStore.getAll === "function")
      ? Promise.resolve(global.bookStore.getAll()).then(function (books) {
          prog("正在同步书架元数据与阅读进度...");
          var lightList = (books || []).map(function (b) {
            return stripBookBodyForOffload(b, b.cloudPath, b.cloudSizeBytes);
          });
          return syncScopeTable("books_meta", lightList, function (remoteBooks) {
            var p = Promise.resolve();
            remoteBooks.forEach(function (rb) {
              p = p.then(function () {
                if (typeof global.bookStore.save === "function") return global.bookStore.save(rb);
              });
            });
            return p;
          });
        })
      : Promise.resolve({ pushed: 0, pulled: 0 });

    // 2. Sync Learning Exam Archives
    var pExams = pBooks.then(function (r1) {
      summary.pushed += r1.pushed;
      summary.pulled += r1.pulled;
      if (!global.LearningExamPracticeEngine || typeof global.LearningExamPracticeEngine.loadAllExams !== "function") {
        return { pushed: 0, pulled: 0 };
      }
      prog("正在同步实战演练答卷档案...");
      return global.LearningExamPracticeEngine.loadAllExams().then(function (exams) {
        return syncScopeTable("learning_exams", exams, function (remoteExams) {
          var p = Promise.resolve();
          remoteExams.forEach(function (re) {
            p = p.then(function () { return global.LearningExamPracticeEngine.saveExam(re); });
          });
          return p;
        });
      });
    });

    return pExams.then(function (r2) {
      summary.pushed += r2.pushed;
      summary.pulled += r2.pulled;
      if (global.XiuyiVocabCloudSyncEngine && typeof global.XiuyiVocabCloudSyncEngine.syncVocabAll === "function") {
        return global.XiuyiVocabCloudSyncEngine.syncVocabAll(prog).then(function (vr) {
          if (vr) {
            summary.pushed += (vr.uploadedBooks || 0);
            summary.pulled += (vr.downloadedBooks || 0);
          }
          try { if (typeof localStorage !== "undefined") localStorage.setItem(LAST_SYNC_KEY, String(Date.now())); } catch (e) {}
          return summary;
        }).catch(function () {
          try { if (typeof localStorage !== "undefined") localStorage.setItem(LAST_SYNC_KEY, String(Date.now())); } catch (e) {}
          return summary;
        });
      }
      try { if (typeof localStorage !== "undefined") localStorage.setItem(LAST_SYNC_KEY, String(Date.now())); } catch (e) {}
      return summary;
    });
  }

  // ---------------------------------------------------------------------------
  // 4. Minimalist Settings Modal (Storage Dashboard + Config + ? Beginner Guide)
  // ---------------------------------------------------------------------------
  var _modalRoot = null;

  function renderSettingsModal(isOpen, onClose) {
    var R = global.React;
    var RDOM = global.ReactDOM;
    if (!R || !RDOM || typeof document === "undefined") return;

    function ModalInner() {
      var cfgState = R.useState(readConfig);
      var cfg = cfgState[0];
      var setCfg = cfgState[1];
      var guideState = R.useState(false);
      var showGuide = guideState[0];
      var setShowGuide = guideState[1];
      var copiedState = R.useState(false);
      var copied = copiedState[0];
      var setCopied = copiedState[1];
      var msgState = R.useState("");
      var msg = msgState[0];
      var setMsg = msgState[1];
      var quotaState = R.useState({ usageMB: "--", quotaMB: "--", bookCount: 0, offloadedCount: 0 });
      var quota = quotaState[0];
      var setQuota = quotaState[1];

      function refreshQuota() {
        var qPromise = (typeof navigator !== "undefined" && navigator.storage && typeof navigator.storage.estimate === "function")
          ? navigator.storage.estimate().catch(function () { return {}; })
          : Promise.resolve({});
        var bPromise = (global.bookStore && typeof global.bookStore.getAll === "function")
          ? Promise.resolve(global.bookStore.getAll()).catch(function () { return []; })
          : Promise.resolve([]);
        Promise.all([qPromise, bPromise]).then(function (pair) {
          var est = pair[0] || {};
          var books = Array.isArray(pair[1]) ? pair[1] : [];
          setQuota({
            usageMB: est.usage ? (est.usage / (1024 * 1024)).toFixed(1) : "--",
            quotaMB: est.quota ? (est.quota / (1024 * 1024)).toFixed(0) : "--",
            bookCount: books.length,
            offloadedCount: books.filter(function (b) { return b && b.cloudOffloaded; }).length
          });
        });
      }

      R.useEffect(function () { refreshQuota(); }, []);

      function handleTest() {
        saveConfig(cfg);
        setMsg("正在测试 Supabase 连通性...");
        testConnection(cfg).then(function (r) {
          setMsg("连接成功！专属空间 ID：" + r.spaceId);
        }).catch(function (err) {
          setMsg(err && err.message ? err.message : "连接失败");
        });
      }

      function handleOffload() {
        saveConfig(cfg);
        setMsg("正在整理大书上传与本地空间释放...");
        offloadLargeBooksAndTrimCache(setMsg).then(function (r) {
          refreshQuota();
          setMsg("完成：新上传 " + r.uploadedCount + " 本大书，已释放 " + r.evictedCount + " 本本地正文缓存。");
        }).catch(function (err) {
          setMsg(err && err.message ? err.message : "上传失败");
        });
      }

      function handleSync() {
        saveConfig(cfg);
        setMsg("正在同步多端元数据...");
        syncAllMetadata(setMsg).then(function (r) {
          refreshQuota();
          setMsg("多端同步完成：上传 " + r.pushed + " 条，拉取 " + r.pulled + " 条。");
        }).catch(function (err) {
          setMsg(err && err.message ? err.message : "同步失败");
        });
      }

      return R.createElement(
        "div",
        {
          onClick: onClose,
          style: { position: "fixed", inset: 0, backgroundColor: "rgba(24,21,17,0.52)", zIndex: 100420, display: "flex", alignItems: "center", justifyContent: "center", padding: "16px" }
        },
        R.createElement(
          "div",
          {
            onClick: function (e) { e.stopPropagation(); },
            style: { width: "100%", maxWidth: "380px", maxHeight: "86vh", overflowY: "auto", backgroundColor: "#FDFCF8", borderRadius: "22px", border: "1.5px solid #DFD6C5", padding: "16px", display: "flex", flexDirection: "column", gap: "11px", color: "#3A3730" }
          },
          // Header
          R.createElement(
            "div",
            { style: { display: "flex", justifyContent: "space-between", alignItems: "center" } },
            R.createElement(
              "div",
              { style: { display: "inline-flex", alignItems: "center", gap: "6px", fontWeight: 800, fontSize: "14.5px" } },
              R.createElement("span", null, showGuide ? "Supabase 小白零基础建库教程" : "Supabase 云端书库与同步（0 元）"),
              R.createElement(
                "button",
                {
                  type: "button",
                  title: showGuide ? "返回配置" : "查看小白教程与一键建表 SQL",
                  onClick: function () { setShowGuide(!showGuide); },
                  style: { width: "22px", height: "22px", borderRadius: "50%", border: "1.5px solid #C8BFA9", backgroundColor: showGuide ? "#5E6756" : "#F5F1E8", color: showGuide ? "#FFF" : "#6E6555", fontSize: "12px", fontWeight: 800, cursor: "pointer", padding: 0 }
                },
                "?"
              )
            ),
            R.createElement("button", { type: "button", onClick: onClose, style: { border: "none", background: "#EFEADF", width: "26px", height: "26px", borderRadius: "50%", cursor: "pointer" } }, "×")
          ),
          showGuide
            ? R.createElement(
                R.Fragment,
                null,
                R.createElement("div", { style: { fontSize: "11.5px", color: "#5C5447", lineHeight: 1.65, backgroundColor: "#F6F3EC", borderRadius: "12px", padding: "10px 12px", display: "flex", flexDirection: "column", gap: "6px" } },
                  R.createElement("div", null, R.createElement("strong", null, "第 1 步 · 免费注册（无需绑卡）："), "打开 supabase.com 用 GitHub 登录 → 点「New project」起个名字，地区选 Singapore/Tokyo，等 1 分钟建好。"),
                  R.createElement("div", null, R.createElement("strong", null, "第 2 步 · 一键建表与建书库桶："), "左侧点「SQL Editor」→ 点下方按钮复制全部 SQL 粘贴进去 → 点右下角「Run」，看到 Success 即建好（含 500MB 库 + 1GB 书库桶 + 安全隔离）。"),
                  R.createElement("div", null, R.createElement("strong", null, "第 3 步 · 复制两项凭证："), "左侧「Project Settings → API」里复制 Project URL（https://xxx.supabase.co）和 anon public Key。"),
                  R.createElement("div", null, R.createElement("strong", null, "第 4 步 · 填好同步口令："), "返回填写上述两项 + 自己起一个专属同步口令（手机和电脑填同一个口令就能互通），点「测试连通」即可。")
                ),
                R.createElement(
                  "div",
                  { style: { display: "flex", justifyContent: "space-between", alignItems: "center" } },
                  R.createElement("span", { style: { fontSize: "11px", fontWeight: 700 } }, "一键建表与 1GB 书库桶 SQL"),
                  R.createElement(
                    "button",
                    {
                      type: "button",
                      onClick: function () {
                        try {
                          navigator.clipboard.writeText(SETUP_SQL);
                          setCopied(true);
                          setTimeout(function () { setCopied(false); }, 2000);
                        } catch (e) {}
                      },
                      style: { padding: "4px 10px", borderRadius: "999px", border: "none", backgroundColor: copied ? "#4E6856" : "#D6724B", color: "#FFF", fontSize: "11px", fontWeight: 700, cursor: "pointer" }
                    },
                    copied ? "已复制 SQL" : "一键复制 SQL"
                  )
                ),
                R.createElement("pre", { style: { margin: 0, padding: "10px", borderRadius: "10px", backgroundColor: "#262420", color: "#EDE8DC", fontSize: "10.5px", lineHeight: 1.45, maxHeight: "175px", overflow: "auto", whiteSpace: "pre" } }, SETUP_SQL),
                R.createElement("button", { type: "button", onClick: function () { setShowGuide(false); }, style: { padding: "8px", borderRadius: "10px", border: "1px solid #DFD6C5", backgroundColor: "#FFF", fontSize: "12px", fontWeight: 700, cursor: "pointer" } }, "返回配置")
              )
            : R.createElement(
                R.Fragment,
                null,
                // Storage Quota Dashboard
                R.createElement(
                  "div",
                  { style: { display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px", padding: "10px 12px", borderRadius: "12px", backgroundColor: "#F4F8F4", border: "1px solid #D9E6DA", fontSize: "11.5px" } },
                  R.createElement("div", null, R.createElement("div", { style: { color: "#6E7E70", fontSize: "10.5px" } }, "本机浏览器已用空间"), R.createElement("div", { style: { fontWeight: 800, fontSize: "14px", color: "#3A3730" } }, quota.usageMB + " MB")),
                  R.createElement("div", null, R.createElement("div", { style: { color: "#6E7E70", fontSize: "10.5px" } }, "书架总数 / 已卸载上云"), R.createElement("div", { style: { fontWeight: 800, fontSize: "14px", color: "#4E6856" } }, quota.bookCount + " 本 / " + quota.offloadedCount + " 云"))
                ),
                R.createElement("input", { type: "text", value: cfg.supabaseUrl, placeholder: "Supabase URL（如 https://xxx.supabase.co）", onChange: function (e) { setCfg(Object.assign({}, cfg, { supabaseUrl: e.target.value })); }, style: { padding: "8px 10px", borderRadius: "9px", border: "1px solid #DFD6C5", fontSize: "12px" } }),
                R.createElement("input", { type: "password", value: cfg.anonKey, placeholder: "Supabase anon public Key", onChange: function (e) { setCfg(Object.assign({}, cfg, { anonKey: e.target.value })); }, style: { padding: "8px 10px", borderRadius: "9px", border: "1px solid #DFD6C5", fontSize: "12px" } }),
                R.createElement("input", { type: "password", value: cfg.passphrase, placeholder: "自定义同步口令（手机/电脑填同一个即互通）", onChange: function (e) { setCfg(Object.assign({}, cfg, { passphrase: e.target.value })); }, style: { padding: "8px 10px", borderRadius: "9px", border: "1px solid #DFD6C5", fontSize: "12px" } }),
                R.createElement("input", { type: "text", value: cfg.proxyUrl, placeholder: "可选：CF Worker 提速中转地址（留空直连）", onChange: function (e) { setCfg(Object.assign({}, cfg, { proxyUrl: e.target.value })); }, style: { padding: "8px 10px", borderRadius: "9px", border: "1px solid #DFD6C5", fontSize: "12px" } }),
                R.createElement(
                  "div",
                  { style: { display: "flex", alignItems: "center", justifyContent: "space-between", fontSize: "11.5px" } },
                  R.createElement("span", null, "本地热缓存保留完整书本数："),
                  R.createElement(
                    "select",
                    { value: cfg.hotCacheLimit, onChange: function (e) { setCfg(saveConfig(Object.assign({}, cfg, { hotCacheLimit: Number(e.target.value) }))); }, style: { padding: "4px 8px", borderRadius: "8px", border: "1px solid #DFD6C5", fontSize: "11.5px" } },
                    R.createElement("option", { value: 1 }, "仅保留 1 本"),
                    R.createElement("option", { value: 3 }, "保留最近 3 本（推荐）"),
                    R.createElement("option", { value: 5 }, "保留最近 5 本"),
                    R.createElement("option", { value: 0 }, "不自动卸载本地")
                  )
                ),
                R.createElement(
                  "div",
                  { style: { display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px" } },
                  R.createElement("button", { type: "button", onClick: handleTest, style: { padding: "8px", borderRadius: "10px", border: "1px solid #DFD6C5", backgroundColor: "#FFF", fontSize: "12px", fontWeight: 700, cursor: "pointer" } }, "测试连通"),
                  R.createElement("button", { type: "button", onClick: handleSync, style: { padding: "8px", borderRadius: "10px", border: "none", backgroundColor: "#5E6756", color: "#FFF", fontSize: "12px", fontWeight: 700, cursor: "pointer" } }, "同步多端数据")
                ),
                R.createElement("button", { type: "button", onClick: handleOffload, style: { padding: "9px", borderRadius: "10px", border: "none", backgroundColor: "#D6724B", color: "#FFF", fontSize: "12px", fontWeight: 700, cursor: "pointer" } }, "大书压缩上云并释放手机空间"),
                msg ? R.createElement("div", { style: { fontSize: "11.5px", color: "#B8512A", backgroundColor: "#FDF4EE", padding: "7px 10px", borderRadius: "9px", lineHeight: 1.5 } }, msg) : null
              )
        )
      );
    }

    if (!isOpen) {
      if (_modalRoot && typeof RDOM.unmountComponentAtNode === "function") {
        RDOM.unmountComponentAtNode(_modalRoot);
      }
      if (_modalRoot && _modalRoot.parentNode) _modalRoot.parentNode.removeChild(_modalRoot);
      _modalRoot = null;
      return;
    }

    if (!_modalRoot) {
      _modalRoot = document.createElement("div");
      document.body.appendChild(_modalRoot);
    }
    if (typeof RDOM.createRoot === "function") {
      if (!_modalRoot._reactRoot) _modalRoot._reactRoot = RDOM.createRoot(_modalRoot);
      _modalRoot._reactRoot.render(R.createElement(ModalInner, null));
    } else if (typeof RDOM.render === "function") {
      RDOM.render(R.createElement(ModalInner, null), _modalRoot);
    }
  }

  function openSettingsModal() {
    renderSettingsModal(true, function () {
      if (_modalRoot && _modalRoot._reactRoot) {
        _modalRoot._reactRoot.unmount();
        _modalRoot._reactRoot = null;
      }
      renderSettingsModal(false);
    });
  }

  global.SupabaseCloudSyncEngine = {
    version: VERSION,
    SETUP_SQL: SETUP_SQL,
    readConfig: readConfig,
    saveConfig: saveConfig,
    getStatusSummary: getStatusSummary,
    deriveSpaceId: deriveSpaceId,
    stripBookBodyForOffload: stripBookBodyForOffload,
    hasLocalBookBody: hasLocalBookBody,
    selectBooksToOffload: selectBooksToOffload,
    mergeRecordsLWW: mergeRecordsLWW,
    testConnection: testConnection,
    uploadBookBodyToStorage: uploadBookBodyToStorage,
    downloadBookBodyFromStorage: downloadBookBodyFromStorage,
    ensureBookHydrated: ensureBookHydrated,
    offloadLargeBooksAndTrimCache: offloadLargeBooksAndTrimCache,
    syncAllMetadata: syncAllMetadata,
    openSettingsModal: openSettingsModal
  };
})(typeof window !== "undefined" ? window : globalThis);

