/**
 * Milvus/chat_branch_timeline_engine.js
 * 「传讯 · 平行支线增量合流 / 转正覆盖主线 & 跨应用定向转发至支线」独立模块化引擎
 *
 * 架构红线：
 * 1. 核心算法、合流可视化弹窗、时间线选择器 100% 独立封装，零膨胀 app.min.js
 * 2. 全程零 Emoji，零数据库版本升级
 * 3. 增量合流：按 ID + 内容指纹双重去重，自动剔除分叉前共享历史，仅追加新增支线对话
 * 4. 转正覆盖：强制先将原主线完整备份为「原主线归档」新支线，再提升本支线为主线，永远零数据丢失
 * 5. 跨应用转发时间线路由：名士无支线时零弹窗直发主线；有支线时弹出极简选择器定向投递
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(root);
  } else {
    root.ChatBranchTimelineEngine = factory(root);
  }
})(typeof window !== "undefined" ? window : globalThis, function (global) {
  "use strict";

  var MERGE_MODAL_ID = "milvus-branch-merge-modal";
  var TIMELINE_PICKER_ID = "milvus-branch-timeline-picker";
  var TOAST_ID = "milvus-branch-timeline-toast";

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

  function formatMdHm(ts) {
    var d = new Date(ts || Date.now());
    return String(d.getMonth() + 1).padStart(2, "0") + "/" +
      String(d.getDate()).padStart(2, "0") + " " +
      String(d.getHours()).padStart(2, "0") + ":" +
      String(d.getMinutes()).padStart(2, "0");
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
        "z-index:100180;background:rgba(44,35,28,0.95);color:#FBF5E8;padding:9px 16px;" +
        "border-radius:999px;font-size:12px;font-weight:600;letter-spacing:0.3px;" +
        "box-shadow:0 10px 28px rgba(0,0,0,0.3);border:1px solid rgba(214,162,92,0.45);" +
        "max-width:88vw;text-align:center;pointer-events:none;transition:opacity 0.3s ease;";
      global.document.body.appendChild(el);
      setTimeout(function () { el.style.opacity = "0"; }, 2600);
      setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 2950);
    } catch (_) {}
  }

  // ==================== 1. 支线列表读写 ====================

  async function getBranchesForChar(charId) {
    if (charId === undefined || charId === null || charId === "") return [];
    try {
      if (typeof global.openDB === "function" && global.STORES && global.STORES.USER_SETTINGS) {
        var db = await global.openDB();
        var rec = await new Promise(function (resolve) {
          try {
            var tx = db.transaction(global.STORES.USER_SETTINGS, "readonly");
            var req = tx.objectStore(global.STORES.USER_SETTINGS).get("chat_branches_" + charId);
            req.onsuccess = function () { resolve(req.result || null); };
            req.onerror = function () { resolve(null); };
          } catch (_) { resolve(null); }
        });
        if (rec && rec.value && Array.isArray(rec.value.branches)) {
          return rec.value.branches;
        }
      }
    } catch (_) {}
    return [];
  }

  async function saveBranchesForChar(charId, branches) {
    if (charId === undefined || charId === null || charId === "") return;
    try {
      if (typeof global.openDB === "function" && global.STORES && global.STORES.USER_SETTINGS) {
        var db = await global.openDB();
        await new Promise(function (resolve, reject) {
          var tx = db.transaction(global.STORES.USER_SETTINGS, "readwrite");
          tx.objectStore(global.STORES.USER_SETTINGS).put({
            key: "chat_branches_" + charId,
            value: { branches: Array.isArray(branches) ? branches : [] },
            updatedAt: Date.now()
          });
          tx.oncomplete = function () { resolve(); };
          tx.onerror = function (ev) { reject(ev.target.error); };
        });
      }
    } catch (_) {}
  }

  async function updateBranchPreviewAfterForward(charId, branchId, previewText, nowTs) {
    if (!branchId || branchId === "main") return;
    var list = await getBranchesForChar(charId);
    if (!list.length) return;
    var next = list.map(function (b) {
      return b && String(b.id) === String(branchId)
        ? Object.assign({}, b, { lastPreview: String(previewText || "").slice(0, 28), updatedAt: nowTs || Date.now() })
        : b;
    });
    await saveBranchesForChar(charId, next);
  }

  // ==================== 2. 双重去重增量算法 & 合流/转正核心 ====================

  function buildMsgFingerprint(m) {
    if (!m || typeof m !== "object") return "";
    var isMe = m.isMe ? "1" : "0";
    var tp = String(m.type || "text");
    var tm = String(m.time || "");
    var tx = String(m.text || "").trim().slice(0, 48);
    return isMe + "|" + tp + "|" + tm + "|" + tx;
  }

  function computeBranchDelta(mainMsgs, branchMsgs) {
    var mList = Array.isArray(mainMsgs) ? mainMsgs : [];
    var bList = Array.isArray(branchMsgs) ? branchMsgs : [];
    var mainIdSet = {};
    var mainFpCount = {};

    for (var i = 0; i < mList.length; i++) {
      var mm = mList[i];
      if (!mm) continue;
      if (mm.id !== undefined && mm.id !== null) mainIdSet[String(mm.id)] = true;
      var fp = buildMsgFingerprint(mm);
      if (fp) mainFpCount[fp] = (mainFpCount[fp] || 0) + 1;
    }

    var delta = [];
    for (var j = 0; j < bList.length; j++) {
      var bm = bList[j];
      if (!bm) continue;
      if (bm.id !== undefined && bm.id !== null && mainIdSet[String(bm.id)]) {
        continue;
      }
      var bfp = buildMsgFingerprint(bm);
      if (bfp && mainFpCount[bfp] > 0) {
        mainFpCount[bfp] -= 1;
        continue;
      }
      delta.push(bm);
    }
    return delta;
  }

  function syncMainPreviewAfterMerge(charId, finalMainMsgs) {
    try {
      var last = finalMainMsgs && finalMainMsgs.length > 0 ? finalMainMsgs[finalMainMsgs.length - 1] : null;
      var preview = last ? String(last.text || (last.type === "image" ? "[图片]" : "[消息]")).slice(0, 32) : "";
      var timeStr = (last && last.time) || nowTimeStr();
      var now = Date.now();
      var raw = global.localStorage && global.localStorage.getItem("t8_chat_list");
      if (raw) {
        var list = safeJsonParse(raw, null);
        if (Array.isArray(list)) {
          var next = list.map(function (c) {
            return c && String(c.id) === String(charId)
              ? Object.assign({}, c, { lastMessage: preview, lastTime: timeStr, time: timeStr, updatedAt: now })
              : c;
          });
          global.localStorage.setItem("t8_chat_list", JSON.stringify(next));
        }
      }
    } catch (_) {}
  }

  async function mergeBranchIntoMain(opts) {
    var o = opts || {};
    var charId = o.charId;
    var branch = o.branch;
    var mode = o.mode === "promote" ? "promote" : "append";
    var removeSource = Boolean(o.removeSourceBranch);
    if (!charId || !branch || !branch.id) throw new Error("缺少角色或支线信息");

    var chStore = global.chatHistoryStore;
    if (!chStore || typeof chStore.getMessages !== "function" || typeof chStore.saveMessages !== "function") {
      throw new Error("未检测到传讯消息存储模块");
    }

    var branchStorageKey = charId + "__branch_" + branch.id;
    var mainRes = await chStore.getMessages(charId, 1, 999999);
    var branchRes = await chStore.getMessages(branchStorageKey, 1, 999999);
    var mainMsgs = (mainRes && Array.isArray(mainRes.messages)) ? mainRes.messages : [];
    var branchMsgs = (branchRes && Array.isArray(branchRes.messages)) ? branchRes.messages : [];
    var curBranches = await getBranchesForChar(charId);
    var now = Date.now();

    var finalMainMsgs = [];
    var nextBranches = curBranches.slice();
    var backupBranch = null;
    var addedCount = 0;

    global.__MILVUS_ALLOW_MAINLINE_MERGE__ = true;
    try {
      if (mode === "append") {
        var delta = computeBranchDelta(mainMsgs, branchMsgs);
        if (delta.length === 0) {
          return { ok: false, reason: "no_delta", message: "该支线相比主线暂无新增对话，无需增量合流" };
        }
        addedCount = delta.length;
        var dividerMsg = {
          id: "branch_merge_sep_" + now,
          type: "system",
          tap: true,
          isMe: false,
          timestamp: now,
          time: nowTimeStr(now),
          text: "— 以下 " + addedCount + " 条对话自支线「" + (branch.title || "平行支线") + "」合流 —"
        };
        finalMainMsgs = mainMsgs.concat([dividerMsg]).concat(delta);
        await chStore.saveMessages(charId, finalMainMsgs);
      } else {
        // promote: 强制先自动将原主线完整备份为新支线，再将本支线提升为主线
        if (branchMsgs.length === 0) {
          return { ok: false, reason: "empty_branch", message: "当前支线为空，无法覆盖主线" };
        }
        if (mainMsgs.length > 0) {
          var bakId = "b_main_bak_" + now;
          var bakKey = charId + "__branch_" + bakId;
          var lastOld = mainMsgs[mainMsgs.length - 1];
          backupBranch = {
            id: bakId,
            title: "原主线归档 · " + formatMdHm(now),
            mode: "backup",
            scenarioPrompt: "",
            createdAt: now,
            updatedAt: now,
            lastPreview: String((lastOld && lastOld.text) || "原主线记录").slice(0, 24)
          };
          await chStore.saveMessages(bakKey, mainMsgs);
          nextBranches.unshift(backupBranch);
        }
        finalMainMsgs = branchMsgs.slice();
        addedCount = finalMainMsgs.length;
        await chStore.saveMessages(charId, finalMainMsgs);
      }

      if (removeSource) {
        nextBranches = nextBranches.filter(function (b) { return b && String(b.id) !== String(branch.id); });
      }
      await saveBranchesForChar(charId, nextBranches);
      syncMainPreviewAfterMerge(charId, finalMainMsgs);

      if (typeof global.dispatchEvent === "function" && typeof global.CustomEvent === "function") {
        global.dispatchEvent(new global.CustomEvent("reloadChats"));
        global.dispatchEvent(new global.CustomEvent("chatHistoryUpdated", { detail: { chatId: String(charId) } }));
      }
    } finally {
      global.__MILVUS_ALLOW_MAINLINE_MERGE__ = false;
    }

    return {
      ok: true,
      mode: mode,
      addedCount: addedCount,
      backupBranch: backupBranch,
      nextBranches: nextBranches,
      finalMainCount: finalMainMsgs.length
    };
  }

  // ==================== 3. 支线合流可视化弹窗 ====================

  async function openBranchMergeModal(opts) {
    if (typeof document === "undefined" || !opts || !opts.branch) return;
    var old = document.getElementById(MERGE_MODAL_ID);
    if (old && old.parentNode) old.parentNode.removeChild(old);

    var charId = opts.charId;
    var charName = String(opts.charName || "名士");
    var branch = opts.branch;
    var chStore = global.chatHistoryStore;
    var mainMsgs = [];
    var branchMsgs = [];
    try {
      if (chStore && typeof chStore.getMessages === "function") {
        var r1 = await chStore.getMessages(charId, 1, 999999);
        var r2 = await chStore.getMessages(charId + "__branch_" + branch.id, 1, 999999);
        mainMsgs = (r1 && Array.isArray(r1.messages)) ? r1.messages : [];
        branchMsgs = (r2 && Array.isArray(r2.messages)) ? r2.messages : [];
      }
    } catch (_) {}

    var deltaMsgs = computeBranchDelta(mainMsgs, branchMsgs);
    var selectedMode = deltaMsgs.length > 0 ? "append" : "promote";
    var removeSource = false;

    var mask = document.createElement("div");
    mask.id = MERGE_MODAL_ID;
    mask.style.cssText =
      "position:fixed;inset:0;z-index:100160;background:rgba(18,15,12,0.68);backdrop-filter:blur(6px);" +
      "display:flex;align-items:center;justify-content:center;padding:16px;box-sizing:border-box;" +
      "font-family:'Noto Serif SC','Songti SC',-apple-system,sans-serif;";

    function render() {
      var cardCss = function (active) {
        return "padding:11px 12px;border-radius:12px;cursor:pointer;text-align:left;width:100%;box-sizing:border-box;" +
          "border:1.5px solid " + (active ? "#5E6756" : "#E3D8C6") + ";" +
          "background:" + (active ? "#F1F5EE" : "#FFFFFF") + ";";
      };

      mask.innerHTML =
        '<div style="width:min(92vw,388px);background:#FAF6EE;border:1.5px solid #CBB99E;border-radius:18px;' +
        'box-shadow:0 22px 54px rgba(0,0,0,0.44);overflow:hidden;display:flex;flex-direction:column;">' +
          '<div style="padding:14px 16px 12px;border-bottom:1px solid #EAE0CF;display:flex;justify-content:space-between;align-items:center;">' +
            '<div>' +
              '<div style="font-size:15px;font-weight:800;color:#2D231B;">支线合流至主线</div>' +
              '<div style="font-size:11px;color:#877766;margin-top:2px;">' + escHtml(charName) + " · 支线「" + escHtml(branch.title || "平行支线") + "」</div>" +
            "</div>" +
            '<button type="button" id="bm-close" style="border:1px solid #D7CBB8;background:#FFFDF9;color:#5C4A3A;border-radius:999px;padding:4px 10px;font-size:11.5px;cursor:pointer;">取消</button>' +
          "</div>" +
          '<div style="padding:12px 14px 16px;display:grid;gap:10px;">' +
            '<div style="font-size:11.5px;color:#6E5F50;background:#F3ECE0;border-radius:10px;padding:8px 11px;line-height:1.6;">' +
              "当前主线：<strong>" + mainMsgs.length + "</strong> 条 ｜ 本支线：<strong>" + branchMsgs.length + "</strong> 条 ｜ 可增量合流新增：<strong>" + deltaMsgs.length + "</strong> 条" +
            "</div>" +
            '<button type="button" id="bm-mode-append" style="' + cardCss(selectedMode === "append") + '">' +
              '<div style="font-size:13px;font-weight:800;color:#2D3828;">方式一：增量合流到主线（推荐）</div>' +
              '<div style="font-size:11px;color:#6A7364;margin-top:4px;line-height:1.5;">保留主线全部旧对话，自动去除分叉前重复消息，仅将本支线新增的 ' + deltaMsgs.length + " 条对话接在主线末尾。</div>" +
            "</button>" +
            '<button type="button" id="bm-mode-promote" style="' + cardCss(selectedMode === "promote") + '">' +
              '<div style="font-size:13px;font-weight:800;color:#8C3427;">方式二：以本支线转正覆盖主线（自动备份）</div>' +
              '<div style="font-size:11px;color:#7A5A54;margin-top:4px;line-height:1.5;">先自动把当前原主线完整归档为一条「原主线归档」支线（绝不丢失），再将本支线提升为新的主线。</div>' +
            "</button>" +
            '<label style="display:flex;align-items:center;gap:7px;font-size:11.5px;color:#6E5F50;cursor:pointer;padding:2px 2px;">' +
              '<input type="checkbox" id="bm-remove-src" ' + (removeSource ? "checked" : "") + '/>' +
              "<span>合流完成后移除原支线副本（不勾选则保留对照）</span>" +
            "</label>" +
            '<button type="button" id="bm-confirm" style="width:100%;border:none;border-radius:11px;padding:10px 14px;background:#5E6756;color:#FAF6EE;font-size:13px;font-weight:700;cursor:pointer;">确认执行合流并切回主线</button>' +
          "</div>" +
        "</div>";

      mask.querySelector("#bm-close").onclick = function () { mask.remove(); };
      mask.querySelector("#bm-mode-append").onclick = function () { selectedMode = "append"; render(); };
      mask.querySelector("#bm-mode-promote").onclick = function () { selectedMode = "promote"; render(); };
      mask.querySelector("#bm-remove-src").onchange = function (e) { removeSource = e.target.checked; };
      var confirmBtn = mask.querySelector("#bm-confirm");
      confirmBtn.onclick = async function () {
        confirmBtn.disabled = true;
        confirmBtn.textContent = "正在安全合流中…";
        try {
          var res = await mergeBranchIntoMain({
            charId: charId,
            branch: branch,
            mode: selectedMode,
            removeSourceBranch: removeSource
          });
          if (!res.ok) {
            flashToast(res.message || "无法合流");
            confirmBtn.disabled = false;
            confirmBtn.textContent = "确认执行合流并切回主线";
            return;
          }
          mask.remove();
          flashToast(
            selectedMode === "promote"
              ? ("已转正为主线" + (res.backupBranch ? "（原主线已自动备份为归档支线）" : ""))
              : ("已将 " + res.addedCount + " 条支线新对话增量合流至主线")
          );
          if (typeof opts.onMerged === "function") opts.onMerged(res);
        } catch (err) {
          confirmBtn.disabled = false;
          confirmBtn.textContent = "确认执行合流并切回主线";
          flashToast("合流失败：" + ((err && err.message) || err));
        }
      };
    }

    document.body.appendChild(mask);
    mask.addEventListener("click", function (ev) { if (ev.target === mask) mask.remove(); });
    render();
  }

  // ==================== 4. 跨应用转发：零打扰时间线选择器 ====================

  async function pickTimelineForChar(charItem) {
    var rawId = charItem && (charItem.rawId !== undefined ? charItem.rawId : charItem.id);
    var charName = String((charItem && charItem.name) || "名士");
    var fallbackMain = { storageId: rawId, branchId: "main", isBranch: false, timelineLabel: "主线" };
    if (rawId === undefined || rawId === null || rawId === "") return fallbackMain;

    var branches = await getBranchesForChar(rawId);
    // 零打扰：无支线时直接走主线，不弹多余窗口
    if (!Array.isArray(branches) || branches.length === 0 || typeof document === "undefined") {
      return fallbackMain;
    }

    var old = document.getElementById(TIMELINE_PICKER_ID);
    if (old && old.parentNode) old.parentNode.removeChild(old);

    return await new Promise(function (resolve) {
      var done = false;
      function finish(val) { if (!done) { done = true; resolve(val); } }

      var mask = document.createElement("div");
      mask.id = TIMELINE_PICKER_ID;
      mask.style.cssText =
        "position:fixed;inset:0;z-index:100175;background:rgba(16,14,12,0.66);backdrop-filter:blur(5px);" +
        "display:flex;align-items:center;justify-content:center;padding:16px;box-sizing:border-box;" +
        "font-family:'Noto Serif SC','Songti SC',-apple-system,sans-serif;";

      var branchRows = branches.map(function (b) {
        return (
          '<button type="button" data-bid="' + escHtml(b.id) + '" style="width:100%;text-align:left;padding:10px 12px;border-radius:11px;border:1px solid #E5DAC8;background:#FFFFFF;cursor:pointer;box-sizing:border-box;">' +
            '<div style="font-size:13px;font-weight:700;color:#2E241C;">支线 · ' + escHtml(b.title || "平行支线") + "</div>" +
            '<div style="font-size:11px;color:#887868;margin-top:3px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">' + escHtml(b.lastPreview || b.scenarioPrompt || "平行时间线") + "</div>" +
          "</button>"
        );
      }).join("");

      mask.innerHTML =
        '<div style="width:min(90vw,356px);max-height:76vh;background:#FAF6EE;border:1.5px solid #CBB99E;border-radius:16px;' +
        'box-shadow:0 20px 50px rgba(0,0,0,0.44);display:flex;flex-direction:column;overflow:hidden;">' +
          '<div style="padding:13px 15px;border-bottom:1px solid #EAE0CF;display:flex;justify-content:space-between;align-items:center;">' +
            '<div>' +
              '<div style="font-size:14.5px;font-weight:800;color:#2D231B;">投递至「' + escHtml(charName) + '」的哪条时间线？</div>' +
              '<div style="font-size:11px;color:#877766;margin-top:2px;">检测到该名士有 ' + branches.length + " 条平行支线</div>" +
            "</div>" +
            '<button type="button" id="btp-cancel" style="border:1px solid #D7CBB8;background:#FFFDF9;color:#5C4A3A;border-radius:999px;padding:3px 9px;font-size:11px;cursor:pointer;">取消</button>' +
          "</div>" +
          '<div style="padding:11px 13px 15px;overflow-y:auto;display:grid;gap:8px;">' +
            '<button type="button" data-bid="main" style="width:100%;text-align:left;padding:10px 12px;border-radius:11px;border:1.5px solid #5E6756;background:#F1F5EE;cursor:pointer;box-sizing:border-box;">' +
              '<div style="font-size:13px;font-weight:800;color:#33402C;">主线对话（默认）</div>' +
              '<div style="font-size:11px;color:#687463;margin-top:2px;">投递至日常主线聊天窗口</div>' +
            "</button>" +
            branchRows +
          "</div>" +
        "</div>";

      document.body.appendChild(mask);
      mask.addEventListener("click", function (ev) { if (ev.target === mask) { mask.remove(); finish(null); } });
      mask.querySelector("#btp-cancel").onclick = function () { mask.remove(); finish(null); };
      mask.querySelectorAll("[data-bid]").forEach(function (btn) {
        btn.onclick = function () {
          var bid = btn.getAttribute("data-bid");
          mask.remove();
          if (bid === "main") {
            finish(fallbackMain);
          } else {
            var hit = branches.find(function (x) { return String(x.id) === String(bid); });
            finish({
              storageId: rawId + "__branch_" + bid,
              branchId: bid,
              isBranch: true,
              timelineLabel: "支线「" + ((hit && hit.title) || "平行支线") + "」"
            });
          }
        };
      });
    });
  }

  return {
    version: "1.0.0",
    getBranchesForChar: getBranchesForChar,
    saveBranchesForChar: saveBranchesForChar,
    updateBranchPreviewAfterForward: updateBranchPreviewAfterForward,
    computeBranchDelta: computeBranchDelta,
    mergeBranchIntoMain: mergeBranchIntoMain,
    openBranchMergeModal: openBranchMergeModal,
    pickTimelineForChar: pickTimelineForChar
  };
});

