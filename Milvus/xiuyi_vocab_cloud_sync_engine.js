(function (global, factory) {
  var api = factory(global);
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }
  if (global) {
    global.XiuyiVocabCloudSyncEngine = api;
  }
})(typeof window !== "undefined" ? window : globalThis, function (global) {
  "use strict";

  var BUCKET_NAME = "ano-books";
  var TABLE_NAME = "ano_sync_records";
  var CLOUD_STATE_KEY = "xiuyi_vocab_cloud_state_v1";
  var WRITING_HISTORY_KEY = "xiuyi_vocab_writing_history_v1";

  function readCloudState() {
    try {
      var raw = global.localStorage && global.localStorage.getItem(CLOUD_STATE_KEY);
      if (!raw) return { lastSyncAt: 0, uploadedVersions: {} };
      var obj = JSON.parse(raw);
      return {
        lastSyncAt: Number(obj && obj.lastSyncAt) || 0,
        uploadedVersions: (obj && obj.uploadedVersions && typeof obj.uploadedVersions === "object") ? obj.uploadedVersions : {}
      };
    } catch (_) {
      return { lastSyncAt: 0, uploadedVersions: {} };
    }
  }

  function saveCloudState(st) {
    try {
      if (global.localStorage) {
        global.localStorage.setItem(CLOUD_STATE_KEY, JSON.stringify(st));
      }
    } catch (_) {}
  }

  function getSupabaseConfig() {
    if (global.SupabaseCloudSyncEngine && typeof global.SupabaseCloudSyncEngine.readConfig === "function") {
      return global.SupabaseCloudSyncEngine.readConfig();
    }
    return { enabled: false, url: "", anonKey: "", passphrase: "" };
  }

  function isCloudConfigured(cfg) {
    var c = cfg || getSupabaseConfig();
    return Boolean(c && c.url && c.anonKey && c.passphrase);
  }

  function getVocabSyncSummary() {
    var cfg = getSupabaseConfig();
    var st = readCloudState();
    return {
      configured: isCloudConfigured(cfg),
      lastSyncAt: st.lastSyncAt || 0,
      syncedBooksCount: Object.keys(st.uploadedVersions || {}).length
    };
  }

  function resolveBaseUrl(cfg) {
    return String((cfg && cfg.url) || "").trim().replace(/\/+$/, "");
  }

  function buildHeaders(cfg, spaceId, extra) {
    var h = {
      apikey: cfg.anonKey,
      Authorization: "Bearer " + cfg.anonKey,
      "x-ano-space": spaceId
    };
    if (extra) {
      Object.keys(extra).forEach(function (k) { h[k] = extra[k]; });
    }
    return h;
  }

  async function compressJsonToBlob(obj) {
    var str = JSON.stringify(obj);
    if (typeof CompressionStream === "function" && typeof Blob === "function") {
      var cs = new CompressionStream("gzip");
      var writer = cs.writable.getWriter();
      writer.write(new TextEncoder().encode(str));
      writer.close();
      var gzBlob = await new Response(cs.readable).blob();
      return { blob: gzBlob, contentType: "application/gzip", ext: ".json.gz" };
    }
    return { blob: new Blob([str], { type: "application/json" }), contentType: "application/json", ext: ".json" };
  }

  async function decompressResponseToJson(res, isGzip) {
    var text = "";
    if (isGzip && typeof DecompressionStream === "function" && res && res.body) {
      var ds = new DecompressionStream("gzip");
      var stream = res.body.pipeThrough(ds);
      text = await new Response(stream).text();
    } else {
      text = await res.text();
    }
    return JSON.parse(text);
  }

  // ===================== 纯函数：LWW 合并逻辑（便于单测） =====================
  function mergeProgressListsLWW(localList, remoteList) {
    var map = {};
    var takeBetter = function (item) {
      if (!item || !item.wordId) return;
      var k = String(item.wordId);
      var prev = map[k];
      if (!prev) {
        map[k] = Object.assign({}, item);
        return;
      }
      var tNew = Number(item.lastReviewed) || 0;
      var tOld = Number(prev.lastReviewed) || 0;
      if (tNew > tOld) {
        map[k] = Object.assign({}, item);
      } else if (tNew === tOld) {
        if ((Number(item.mastery) || 0) > (Number(prev.mastery) || 0) || (Number(item.reps) || 0) > (Number(prev.reps) || 0)) {
          map[k] = Object.assign({}, item);
        }
      }
    };
    (localList || []).forEach(takeBetter);
    (remoteList || []).forEach(takeBetter);
    return Object.keys(map).map(function (k) { return map[k]; });
  }

  function mergeMetaLWW(localMeta, remoteMeta) {
    var l = localMeta && typeof localMeta === "object" ? localMeta : {};
    var r = remoteMeta && typeof remoteMeta === "object" ? remoteMeta : {};
    var lDate = String(l.lastStudyDate || "");
    var rDate = String(r.lastStudyDate || "");
    var merged = Object.assign({}, r, l);
    merged.streakDays = Math.max(Number(l.streakDays) || 0, Number(r.streakDays) || 0) || 1;
    if (rDate > lDate) {
      merged.lastStudyDate = rDate;
      merged.todayStudied = Number(r.todayStudied) || 0;
    } else if (rDate === lDate) {
      merged.todayStudied = Math.max(Number(l.todayStudied) || 0, Number(r.todayStudied) || 0);
    }
    merged.dailyGoal = Number(l.dailyGoal) || Number(r.dailyGoal) || 20;
    return merged;
  }

  function mergeItemsById(localArr, remoteArr, maxCount) {
    var map = {};
    var put = function (it) {
      if (!it || !it.id) return;
      var k = String(it.id);
      var prev = map[k];
      if (!prev || (Number(it.createdAt) || 0) >= (Number(prev.createdAt) || 0)) {
        map[k] = it;
      }
    };
    (localArr || []).forEach(put);
    (remoteArr || []).forEach(put);
    var out = Object.keys(map).map(function (k) { return map[k]; });
    out.sort(function (a, b) { return (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0); });
    return maxCount ? out.slice(0, maxCount) : out;
  }

  // ===================== Supabase REST & Storage 原子操作 =====================
  async function fetchScopeRows(scope, cfg, spaceId) {
    var base = resolveBaseUrl(cfg);
    var url = base + "/rest/v1/" + TABLE_NAME + "?space_id=eq." + encodeURIComponent(spaceId) + "&scope=eq." + encodeURIComponent(scope) + "&select=item_id,updated_at,payload";
    var res = await fetch(url, { method: "GET", headers: buildHeaders(cfg, spaceId) });
    if (!res.ok) throw new Error("拉取 " + scope + " 失败（HTTP " + res.status + "）");
    var rows = await res.json();
    return Array.isArray(rows) ? rows : [];
  }

  async function upsertScopeRows(scope, items, cfg, spaceId) {
    if (!Array.isArray(items) || !items.length) return true;
    var base = resolveBaseUrl(cfg);
    var payloadRows = items.map(function (it) {
      return {
        space_id: spaceId,
        scope: scope,
        item_id: String(it.id),
        updated_at: Number(it.updatedAt) || Date.now(),
        payload: it
      };
    });
    var res = await fetch(base + "/rest/v1/" + TABLE_NAME, {
      method: "POST",
      headers: buildHeaders(cfg, spaceId, {
        "Content-Type": "application/json",
        Prefer: "resolution=merge-duplicates,return=minimal"
      }),
      body: JSON.stringify(payloadRows)
    });
    if (!res.ok) throw new Error("写入 " + scope + " 失败（HTTP " + res.status + "）");
    return true;
  }

  async function uploadVocabBookBlob(bookMeta, words, cfg, spaceId) {
    var base = resolveBaseUrl(cfg);
    var packed = await compressJsonToBlob({ book: bookMeta, words: words });
    var safeId = String(bookMeta.id).replace(/[^a-zA-Z0-9_-]/g, "_");
    var objectPath = spaceId + "/vocab/" + safeId + packed.ext;
    var url = base + "/storage/v1/object/" + BUCKET_NAME + "/" + objectPath;
    var res = await fetch(url, {
      method: "POST",
      headers: buildHeaders(cfg, spaceId, {
        "Content-Type": packed.contentType,
        "x-upsert": "true"
      }),
      body: packed.blob
    });
    if (!res.ok) throw new Error("上传词书《" + bookMeta.name + "》失败（HTTP " + res.status + "）");
    return { cloudPath: objectPath, sizeBytes: packed.blob.size };
  }

  async function downloadVocabBookBlob(cloudPath, cfg, spaceId) {
    var base = resolveBaseUrl(cfg);
    var url = base + "/storage/v1/object/" + BUCKET_NAME + "/" + cloudPath;
    var res = await fetch(url, { method: "GET", headers: buildHeaders(cfg, spaceId) });
    if (!res.ok) throw new Error("下载词书包失败（HTTP " + res.status + "）");
    var isGz = /\.gz$/i.test(cloudPath) || (res.headers.get("Content-Type") || "").indexOf("gzip") >= 0;
    return decompressResponseToJson(res, isGz);
  }

  // ===================== 主入口：一键双向全量同步 =====================
  async function syncVocabAll(onProgress) {
    var progress = typeof onProgress === "function" ? onProgress : function () {};
    var Store = global.XiuyiVocabStoreEngine;
    var Supa = global.SupabaseCloudSyncEngine;
    if (!Store || !Supa) throw new Error("词场或云同步引擎尚未就绪");

    var cfg = getSupabaseConfig();
    if (!isCloudConfigured(cfg)) {
      throw new Error("请先在「设置 → 隐私与安全 → Supabase 云同步」填写 URL、Anon Key 与口令");
    }

    progress("正在连接 Supabase 空间...");
    var spaceId = await Supa.deriveSpaceId(cfg.passphrase);
    var cloudState = readCloudState();
    var uploadedVersions = Object.assign({}, cloudState.uploadedVersions);

    var uploadedBooks = 0;
    var downloadedBooks = 0;
    var deletedBooks = 0;

    // ---------- Step 1: 同步自定义词书目录（含软删除墓碑）与词书本体 Gzip ----------
    progress("正在比对云端词书目录...");
    var localBooks = await Store.listBooks();
    var localCustomBooks = localBooks.filter(function (b) { return b && !b.isBuiltin; });
    var localTombstones = typeof Store.getDeletedBooksMap === "function" ? Store.getDeletedBooksMap() : {};

    var localBookItems = localCustomBooks.map(function (b) {
      return {
        id: String(b.id),
        name: b.name || "自定义词书",
        desc: b.desc || "",
        lang: b.lang || "en",
        wordCount: Number(b.wordCount) || 0,
        createdAt: Number(b.createdAt) || Date.now(),
        updatedAt: Number(b.updatedAt || b.createdAt) || Date.now(),
        cloudPath: b.cloudPath || "",
        deleted: false
      };
    });
    Object.keys(localTombstones).forEach(function (bid) {
      if (!localBookItems.some(function (x) { return x.id === bid; })) {
        localBookItems.push({ id: bid, deleted: true, updatedAt: Number(localTombstones[bid]) || Date.now() });
      }
    });

    var remoteBookRows = await fetchScopeRows("vocab_books_meta", cfg, spaceId);
    var remoteBookMap = {};
    remoteBookRows.forEach(function (r) {
      if (r && r.payload && r.payload.id) remoteBookMap[String(r.payload.id)] = r.payload;
    });

    var localBookMap = {};
    localBookItems.forEach(function (b) { localBookMap[b.id] = b; });

    var allBookIds = Object.keys(Object.assign({}, localBookMap, remoteBookMap));
    var toUpsertMeta = [];

    for (var i = 0; i < allBookIds.length; i++) {
      var bid = allBookIds[i];
      var lb = localBookMap[bid] || null;
      var rb = remoteBookMap[bid] || null;
      var lTs = lb ? (Number(lb.updatedAt) || 0) : 0;
      var rTs = rb ? (Number(rb.updatedAt) || 0) : 0;

      // 情况 A：云端较新（或本地没有）
      if (rb && (!lb || rTs > lTs)) {
        if (rb.deleted) {
          if (lb && !lb.deleted) {
            await Store.deleteBook(bid, { skipTombstone: true });
            if (typeof Store.markBookDeletedTombstone === "function") Store.markBookDeletedTombstone(bid, rTs);
            deletedBooks++;
          }
          continue;
        }
        if (rb.cloudPath) {
          progress("正在下载词书《" + (rb.name || bid) + "》...");
          var pack = await downloadVocabBookBlob(rb.cloudPath, cfg, spaceId);
          var dlWords = (pack && Array.isArray(pack.words)) ? pack.words : [];
          var dlMeta = Object.assign({}, rb, { isBuiltin: false });
          await Store.saveBookWithWords(dlMeta, dlWords, function (done, total) {
            progress("写入《" + (rb.name || bid) + "》 " + done + "/" + total);
          });
          if (typeof Store.clearBookDeletedTombstone === "function") Store.clearBookDeletedTombstone(bid);
          uploadedVersions[bid] = rTs;
          downloadedBooks++;
        }
        continue;
      }

      // 情况 B：本地较新（或云端没有）
      if (lb && (!rb || lTs >= rTs)) {
        if (lb.deleted) {
          if (!rb || !rb.deleted || lTs > rTs) {
            toUpsertMeta.push(lb);
          }
          continue;
        }
        var lastUp = Number(uploadedVersions[bid]) || 0;
        var needUploadBlob = !rb || !rb.cloudPath || lTs > lastUp;
        var cloudPath = (rb && rb.cloudPath) || lb.cloudPath || "";
        if (needUploadBlob) {
          progress("正在压缩上传词书《" + lb.name + "》...");
          var wList = await Store.getBookWords(bid);
          var upRes = await uploadVocabBookBlob(lb, wList, cfg, spaceId);
          cloudPath = upRes.cloudPath;
          uploadedVersions[bid] = lTs;
          uploadedBooks++;
        }
        toUpsertMeta.push(Object.assign({}, lb, { cloudPath: cloudPath }));
      }
    }

    if (toUpsertMeta.length > 0) {
      await upsertScopeRows("vocab_books_meta", toUpsertMeta, cfg, spaceId);
    }

    // ---------- Step 2: 同步背词进度（按词书分组 + 词条级 LWW 无损合并） ----------
    progress("正在合并各词书背诵进度...");
    var localProgList = typeof Store.getAllProgressList === "function" ? await Store.getAllProgressList() : [];
    var localProgByBook = {};
    localProgList.forEach(function (p) {
      if (!p || !p.bookId) return;
      var k = String(p.bookId);
      if (!localProgByBook[k]) localProgByBook[k] = [];
      localProgByBook[k].push(p);
    });

    var remoteProgRows = await fetchScopeRows("vocab_progress", cfg, spaceId);
    var remoteProgByBook = {};
    remoteProgRows.forEach(function (r) {
      if (r && r.payload && r.payload.id && Array.isArray(r.payload.items)) {
        remoteProgByBook[String(r.payload.id)] = r.payload.items;
      }
    });

    var allProgBookIds = Object.keys(Object.assign({}, localProgByBook, remoteProgByBook));
    var mergedToWriteLocal = [];
    var progRowsToUpsert = [];

    for (var j = 0; j < allProgBookIds.length; j++) {
      var pBid = allProgBookIds[j];
      var mergedList = mergeProgressListsLWW(localProgByBook[pBid] || [], remoteProgByBook[pBid] || []);
      if (mergedList.length > 0) {
        mergedToWriteLocal = mergedToWriteLocal.concat(mergedList);
        progRowsToUpsert.push({
          id: pBid,
          updatedAt: Date.now(),
          items: mergedList
        });
      }
    }

    if (mergedToWriteLocal.length > 0 && typeof Store.batchSaveProgress === "function") {
      await Store.batchSaveProgress(mergedToWriteLocal);
    }
    if (progRowsToUpsert.length > 0) {
      await upsertScopeRows("vocab_progress", progRowsToUpsert, cfg, spaceId);
    }

    // ---------- Step 3: 同步元信息、打卡天数、单词笔记与作文批改卷宗 ----------
    progress("正在同步笔记、打卡与作文卷宗...");
    var localMeta = Store.loadMeta();
    var localNotes = typeof Store.getAllNotesList === "function" ? await Store.getAllNotesList() : [];
    var localWriting = [];
    try {
      localWriting = JSON.parse((global.localStorage && global.localStorage.getItem(WRITING_HISTORY_KEY)) || "[]");
      if (!Array.isArray(localWriting)) localWriting = [];
    } catch (_) { localWriting = []; }

    var remoteMetaRows = await fetchScopeRows("vocab_meta_notes", cfg, spaceId);
    var remoteSingleton = (remoteMetaRows[0] && remoteMetaRows[0].payload) || null;

    var finalMeta = mergeMetaLWW(localMeta, remoteSingleton && remoteSingleton.meta);
    var finalNotes = mergeItemsById(localNotes, (remoteSingleton && remoteSingleton.notes) || [], 500);
    var finalWriting = mergeItemsById(localWriting, (remoteSingleton && remoteSingleton.writingHistory) || [], 30);

    Store.saveMeta(finalMeta);
    if (finalNotes.length > 0 && typeof Store.batchSaveNotes === "function") {
      await Store.batchSaveNotes(finalNotes);
    }
    try {
      if (global.localStorage) {
        global.localStorage.setItem(WRITING_HISTORY_KEY, JSON.stringify(finalWriting));
      }
    } catch (_) {}

    await upsertScopeRows("vocab_meta_notes", [{
      id: "singleton",
      updatedAt: Date.now(),
      meta: finalMeta,
      notes: finalNotes,
      writingHistory: finalWriting
    }], cfg, spaceId);

    var now = Date.now();
    saveCloudState({ lastSyncAt: now, uploadedVersions: uploadedVersions });
    progress("云同步完成");

    return {
      uploadedBooks: uploadedBooks,
      downloadedBooks: downloadedBooks,
      deletedBooks: deletedBooks,
      syncedProgressCount: mergedToWriteLocal.length,
      syncedNotesCount: finalNotes.length,
      lastSyncAt: now
    };
  }

  return {
    getVocabSyncSummary: getVocabSyncSummary,
    isCloudConfigured: isCloudConfigured,
    mergeProgressListsLWW: mergeProgressListsLWW,
    mergeMetaLWW: mergeMetaLWW,
    mergeItemsById: mergeItemsById,
    syncVocabAll: syncVocabAll
  };
});

