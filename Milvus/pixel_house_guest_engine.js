/* ============================================================================
 * 青瓷像素小屋 · 宾客串门与名士试衣管理引擎
 * 独立模块化引擎（Iframe 侧），0 修改 Milvus/app.min.js，0 Emoji
 * 导出：window.PixelHouseGuestEngine (UMD)
 * ============================================================================ */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(typeof globalThis !== "undefined" ? globalThis : root);
  } else {
    root.PixelHouseGuestEngine = factory(root);
  }
})(typeof self !== "undefined" ? self : this, function (global) {
  "use strict";

  var STYLE_ID = "milvus-pixel-house-guest-style";
  var GUEST_STORAGE_KEY = "milvus_pixel_house_guests_v1";
  var MAX_GUESTS = 6;

  function cloneJson(obj) {
    try { return JSON.parse(JSON.stringify(obj)); } catch (_) { return null; }
  }

  function loadInvitedIds() {
    try {
      var raw = global.localStorage && global.localStorage.getItem(GUEST_STORAGE_KEY);
      var arr = raw ? JSON.parse(raw) : [];
      if (!Array.isArray(arr)) return [];
      var seen = {};
      var out = [];
      for (var i = 0; i < arr.length && out.length < MAX_GUESTS; i++) {
        var id = String(arr[i] || "").trim();
        if (id && !seen[id]) {
          seen[id] = true;
          out.push(id);
        }
      }
      return out;
    } catch (_) {
      return [];
    }
  }

  function saveInvitedIds(ids) {
    try {
      if (!global.localStorage) return;
      global.localStorage.setItem(GUEST_STORAGE_KEY, JSON.stringify((ids || []).slice(0, MAX_GUESTS)));
    } catch (_) {}
  }

  function normalizeBounds(bounds) {
    var b = bounds && typeof bounds === "object" ? bounds : {};
    return {
      minX: Number.isFinite(b.minX) ? b.minX : 22,
      maxX: Number.isFinite(b.maxX) ? b.maxX : 138,
      minY: Number.isFinite(b.minY) ? b.minY : 78,
      maxY: Number.isFinite(b.maxY) ? b.maxY : 134
    };
  }

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  function createGuestEntity(charItem, bounds, idx) {
    var b = normalizeBounds(bounds);
    var spanX = Math.max(24, b.maxX - b.minX);
    var spanY = Math.max(18, b.maxY - b.minY);
    var sx = Math.round(b.minX + ((idx * 37 + 19) % Math.max(1, Math.floor(spanX))));
    var sy = Math.round(b.minY + ((idx * 23 + 11) % Math.max(1, Math.floor(spanY))));
    return {
      charId: String(charItem.charId || charItem.id || ""),
      name: String(charItem.name || "名士").trim(),
      isBound: !!charItem.isBound,
      outfit: charItem.outfit ? cloneJson(charItem.outfit) : null,
      x: sx,
      y: sy,
      tx: sx,
      ty: sy,
      dir: "down",
      walkPhase: 0,
      wait: 40 + (idx * 27) % 90,
      jump: 0,
      jumpV: 0,
      spinTicks: 0,
      pose: "",
      poseUntil: 0,
      bubbleText: "",
      bubbleThinking: false,
      bubbleUntil: 0
    };
  }

  // ===================== 1. 宾客管理器实例 =====================
  function createGuestManager() {
    var roster = [];       // [{ charId, name, isBound, outfit, avatarUrl }]
    var invitedIds = loadInvitedIds();
    var guests = [];       // live entities

    function findRosterById(charId) {
      var sid = String(charId || "");
      for (var i = 0; i < roster.length; i++) {
        if (String(roster[i].charId) === sid) return roster[i];
      }
      return null;
    }

    function rebuildGuests(bounds) {
      var b = normalizeBounds(bounds);
      var existingMap = {};
      for (var i = 0; i < guests.length; i++) {
        existingMap[String(guests[i].charId)] = guests[i];
      }
      var next = [];
      for (var j = 0; j < invitedIds.length && next.length < MAX_GUESTS; j++) {
        var cid = String(invitedIds[j]);
        var r = findRosterById(cid);
        if (!r) continue;
        var prev = existingMap[cid];
        if (prev) {
          prev.name = r.name;
          prev.isBound = !!r.isBound;
          if (r.outfit) prev.outfit = cloneJson(r.outfit);
          prev.x = clamp(prev.x, b.minX, b.maxX);
          prev.y = clamp(prev.y, b.minY, b.maxY);
          prev.tx = clamp(prev.tx, b.minX, b.maxX);
          prev.ty = clamp(prev.ty, b.minY, b.maxY);
          next.push(prev);
        } else {
          next.push(createGuestEntity(r, b, next.length));
        }
      }
      guests = next;
      return guests;
    }

    function syncRoster(list, bounds) {
      roster = Array.isArray(list) ? list.map(function (c) {
        return {
          charId: String(c.charId != null ? c.charId : (c.id != null ? c.id : "")),
          name: String(c.name || "名士").trim(),
          isBound: !!c.isBound,
          outfit: c.outfit ? cloneJson(c.outfit) : null,
          avatarUrl: c.avatarUrl || ""
        };
      }).filter(function (c) { return !!c.charId; }) : [];
      return rebuildGuests(bounds);
    }

    function updateCharOutfit(charId, outfit) {
      var sid = String(charId || "");
      for (var i = 0; i < roster.length; i++) {
        if (String(roster[i].charId) === sid) {
          roster[i].outfit = cloneJson(outfit);
          roster[i].isBound = true;
        }
      }
      for (var j = 0; j < guests.length; j++) {
        if (String(guests[j].charId) === sid) {
          guests[j].outfit = cloneJson(outfit);
          guests[j].isBound = true;
        }
      }
    }

    function isInvited(charId) {
      return invitedIds.indexOf(String(charId || "")) >= 0;
    }

    function toggleInvite(charId, bounds) {
      var sid = String(charId || "").trim();
      if (!sid) return { ok: false, reason: "invalid" };
      var idx = invitedIds.indexOf(sid);
      if (idx >= 0) {
        invitedIds.splice(idx, 1);
        saveInvitedIds(invitedIds);
        rebuildGuests(bounds);
        return { ok: true, invited: false, count: guests.length };
      }
      if (invitedIds.length >= MAX_GUESTS) {
        return { ok: false, reason: "full", max: MAX_GUESTS };
      }
      if (!findRosterById(sid)) {
        return { ok: false, reason: "not_found" };
      }
      invitedIds.push(sid);
      saveInvitedIds(invitedIds);
      rebuildGuests(bounds);
      // 刚进屋的宾客冒一句招呼气泡
      var added = guests.find(function (g) { return String(g.charId) === sid; });
      if (added) {
        added.jumpV = 2.2;
        added.bubbleThinking = false;
        added.bubbleText = "登门叨扰啦，这小屋布置得真雅致。";
        added.bubbleUntil = Date.now() + 4500;
      }
      return { ok: true, invited: true, count: guests.length, guest: added || null };
    }

    function clampToBounds(bounds) {
      var b = normalizeBounds(bounds);
      for (var i = 0; i < guests.length; i++) {
        var g = guests[i];
        g.x = clamp(g.x, b.minX, b.maxX);
        g.y = clamp(g.y, b.minY, b.maxY);
        g.tx = clamp(g.tx, b.minX, b.maxX);
        g.ty = clamp(g.ty, b.minY, b.maxY);
      }
    }

    function step(bounds, nowMs) {
      var b = normalizeBounds(bounds);
      var now = nowMs || Date.now();
      for (var i = 0; i < guests.length; i++) {
        var g = guests[i];
        if (g.poseUntil && now > g.poseUntil) {
          g.pose = "";
          g.poseUntil = 0;
        }
        if (g.bubbleUntil && now > g.bubbleUntil) {
          g.bubbleText = "";
          g.bubbleThinking = false;
          g.bubbleUntil = 0;
        }
        if (g.jump > 0 || g.jumpV !== 0) {
          g.jump += g.jumpV;
          g.jumpV -= 0.22;
          if (g.jump <= 0) { g.jump = 0; g.jumpV = 0; }
        }
        if (g.spinTicks > 0) {
          g.spinTicks--;
          var dirs = ["down", "left", "up", "right"];
          g.dir = dirs[Math.floor(g.spinTicks / 4) % 4];
        }

        if (g.pose === "sit" || g.pose === "sleep") {
          g.walkPhase = 0;
          continue;
        }

        var dx = g.tx - g.x;
        var dy = g.ty - g.y;
        var dist = Math.hypot(dx, dy);
        if (dist > 1.2) {
          var spd = 0.42;
          g.x = clamp(g.x + (dx / dist) * spd, b.minX, b.maxX);
          g.y = clamp(g.y + (dy / dist) * spd, b.minY, b.maxY);
          if (g.spinTicks <= 0) {
            g.dir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "right" : "left") : (dy > 0 ? "down" : "up");
          }
          g.walkPhase += 0.18;
        } else {
          g.walkPhase = 0;
          g.wait--;
          if (g.wait <= 0) {
            g.tx = clamp(g.x + (Math.random() - 0.5) * 68, b.minX, b.maxX);
            g.ty = clamp(g.y + (Math.random() - 0.5) * 34, b.minY, b.maxY);
            g.wait = 100 + Math.floor(Math.random() * 140);
          }
        }
      }
    }

    function findGuestAt(wx, wy) {
      for (var i = guests.length - 1; i >= 0; i--) {
        var g = guests[i];
        var hitBody = Math.hypot(wx - g.x, wy - (g.y - 10)) <= 16;
        var hitHead = Math.abs(wx - g.x) <= 18 && wy >= g.y - 40 && wy <= g.y + 4;
        if (hitBody || hitHead) return g;
      }
      return null;
    }

    function setGuestBubble(charId, text, thinking, durationMs) {
      var sid = String(charId || "");
      var g = guests.find(function (x) { return String(x.charId) === sid; });
      if (!g) return false;
      g.bubbleThinking = !!thinking;
      g.bubbleText = String(text || "");
      g.bubbleUntil = Date.now() + (durationMs || 7000);
      g.wait = Math.max(g.wait || 0, 180);
      return true;
    }

    return {
      getRoster: function () { return roster.slice(); },
      getGuests: function () { return guests; },
      getInvitedIds: function () { return invitedIds.slice(); },
      isInvited: isInvited,
      syncRoster: syncRoster,
      updateCharOutfit: updateCharOutfit,
      toggleInvite: toggleInvite,
      clampToBounds: clampToBounds,
      step: step,
      findGuestAt: findGuestAt,
      setGuestBubble: setGuestBubble
    };
  }

  // ===================== 2. 室内名士名牌与像素气泡渲染 =====================
  function drawGuestOverlay(p, ctx, guest, drawX, drawY, tick) {
    if (!p || !ctx || !guest) return;
    var label = String(guest.name || "名士").slice(0, 5);
    var w = Math.max(18, label.length * 6 + 6);
    var nx = Math.round(drawX);
    var ny = Math.round(drawY) - 34;
    p.box(nx - Math.floor(w / 2), ny - 6, w, 8, "rgba(26, 48, 45, 0.78)", guest.isBound ? "#f2c554" : "#96c4b8");
    ctx.save();
    ctx.font = "bold 5.5px monospace";
    ctx.textAlign = "center";
    ctx.fillStyle = "#f6fbf9";
    ctx.fillText(label, nx, ny);

    var now = Date.now();
    if ((guest.bubbleThinking || guest.bubbleText) && (!guest.bubbleUntil || now < guest.bubbleUntil)) {
      var bText = guest.bubbleThinking ? ("..." .slice(0, (Math.floor((tick || 0) / 14) % 3) + 1)) : String(guest.bubbleText || "");
      var shown = bText.length > 14 ? (bText.slice(0, 14) + "..") : bText;
      var bw = Math.max(24, shown.length * 5.8 + 8);
      var bx = Math.round(nx - bw / 2);
      var by = ny - 18;
      p.box(bx, by, bw, 10, "#fffaf0", "#5c3b2c");
      ctx.fillStyle = "#3b241b";
      ctx.font = "bold 5.2px monospace";
      ctx.fillText(shown, nx, by + 7);
    }
    ctx.restore();
  }

  // ===================== 3. 宾客串门与试衣面板样式与 UI =====================
  function ensureStyles() {
    if (typeof document === "undefined" || document.getElementById(STYLE_ID)) return;
    var style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = [
      ".phg-mask {",
      "  position: fixed; inset: 0; z-index: 9955; background: rgba(16, 11, 10, 0.62);",
      "  display: flex; align-items: center; justify-content: center; padding: 12px;",
      "}",
      ".phg-panel {",
      "  width: 100%; max-width: 368px; max-height: 84vh; overflow-y: auto;",
      "  -webkit-overflow-scrolling: touch;",
      "  background: #f7eedc; color: #3b241b; border: 3px solid #4a2d22;",
      "  box-shadow: inset 0 0 0 2px #d9c39f, 0 6px 0 #261611, 0 12px 28px rgba(0,0,0,0.45);",
      "  padding: 12px 13px;",
      "}",
      ".phg-hd {",
      "  display: flex; align-items: center; justify-content: space-between; gap: 8px;",
      "  padding-bottom: 8px; margin-bottom: 9px; border-bottom: 2px dashed #c8b08c;",
      "}",
      ".phg-title { font-size: 14px; font-weight: 900; color: #3b241b; }",
      ".phg-sub { font-size: 11px; color: #7a5b47; margin-top: 2px; }",
      ".phg-close {",
      "  width: 26px; height: 26px; border: 2px solid #5c3a2b; background: #efe2ca;",
      "  color: #3b241b; font-size: 13px; font-weight: 900; cursor: pointer;",
      "}",
      ".phg-list { display: flex; flex-direction: column; gap: 7px; }",
      ".phg-card {",
      "  display: flex; align-items: center; justify-content: space-between; gap: 8px;",
      "  background: #fffaf0; border: 2px solid #b09374; padding: 7px 9px;",
      "}",
      ".phg-card.invited { border-color: #547c6e; background: #edf6f2; }",
      ".phg-name { font-size: 12.5px; font-weight: 900; color: #3b241b; }",
      ".phg-tag {",
      "  display: inline-block; margin-left: 5px; padding: 1px 5px; font-size: 10px; font-weight: 800;",
      "  background: #efe2ca; color: #6e4e39; border: 1px solid #c4a987;",
      "}",
      ".phg-tag.on { background: #547c6e; color: #fffaf0; border-color: #3a5b50; }",
      ".phg-acts { display: flex; gap: 5px; flex-shrink: 0; }",
      ".phg-btn {",
      "  padding: 4px 8px; border: 2px solid #4a2d22; background: #efe2ca; color: #3b241b;",
      "  font-size: 11px; font-weight: 800; cursor: pointer;",
      "}",
      ".phg-btn.primary { background: #547c6e; color: #fffaf0; }",
      ".phg-btn.warn { background: #c9564a; color: #fffaf0; }",
      ".phg-dress-banner {",
      "  position: absolute; left: 8px; right: 8px; top: 8px; z-index: 22;",
      "  display: flex; align-items: center; justify-content: space-between; gap: 6px;",
      "  background: rgba(42, 74, 65, 0.94); color: #f6fbf9; border: 2px solid #f2c554;",
      "  padding: 5px 8px; font-size: 11px; font-weight: 800; box-shadow: 0 3px 8px rgba(0,0,0,0.3);",
      "}"
    ].join("\n");
    document.head.appendChild(style);
  }

  function openGuestAndDressModal(opts) {
    if (typeof document === "undefined") return;
    ensureStyles();
    var o = opts || {};
    var mgr = o.manager;
    if (!mgr) return;

    var mask = document.createElement("div");
    mask.className = "phg-mask";
    ["pointerdown", "touchstart", "mousedown"].forEach(function (evName) {
      mask.addEventListener(evName, function (e) { e.stopPropagation(); }, { passive: true });
    });

    var panel = document.createElement("div");
    panel.className = "phg-panel";

    var render = function () {
      var list = mgr.getRoster();
      var invitedCount = mgr.getGuests().length;
      panel.innerHTML = "";

      var hd = document.createElement("div");
      hd.className = "phg-hd";
      hd.innerHTML =
        '<div><div class="phg-title">像素小屋 · 串门与名士打扮</div>' +
        '<div class="phg-sub">屋主固定为你本人 · 已邀 ' + invitedCount + "/" + MAX_GUESTS + " 位名士来做客</div></div>";
      var closeBtn = document.createElement("button");
      closeBtn.type = "button";
      closeBtn.className = "phg-close";
      closeBtn.textContent = "X";
      closeBtn.addEventListener("click", function () { mask.remove(); });
      hd.appendChild(closeBtn);
      panel.appendChild(hd);

      if (!list.length) {
        var empty = document.createElement("div");
        empty.style.cssText = "padding:16px 8px;text-align:center;font-size:12px;color:#7a5b47;";
        empty.textContent = "暂未同步到传讯名士，请先在传讯中添加名士，或稍后重试。";
        panel.appendChild(empty);
        return;
      }

      var listWrap = document.createElement("div");
      listWrap.className = "phg-list";
      list.forEach(function (ch) {
        var inv = mgr.isInvited(ch.charId);
        var card = document.createElement("div");
        card.className = "phg-card" + (inv ? " invited" : "");

        var left = document.createElement("div");
        left.innerHTML =
          '<span class="phg-name">' + ch.name + "</span>" +
          (inv ? '<span class="phg-tag on">做客中</span>' : "") +
          (ch.isBound ? '<span class="phg-tag">已换装</span>' : "");

        var acts = document.createElement("div");
        acts.className = "phg-acts";

        var dressBtn = document.createElement("button");
        dressBtn.type = "button";
        dressBtn.className = "phg-btn";
        dressBtn.textContent = "为TA打扮";
        dressBtn.addEventListener("click", function () {
          mask.remove();
          if (typeof o.onStartDressChar === "function") o.onStartDressChar(ch);
        });

        var invBtn = document.createElement("button");
        invBtn.type = "button";
        invBtn.className = "phg-btn " + (inv ? "warn" : "primary");
        invBtn.textContent = inv ? "送客" : "邀来串门";
        invBtn.addEventListener("click", function () {
          var res = mgr.toggleInvite(ch.charId, typeof o.getBounds === "function" ? o.getBounds() : null);
          if (!res.ok && res.reason === "full") {
            if (typeof o.onToast === "function") o.onToast("小屋最多同时招待 " + MAX_GUESTS + " 位串门名士哦");
            return;
          }
          if (typeof o.onGuestsChanged === "function") o.onGuestsChanged(res, ch);
          render();
        });

        acts.appendChild(dressBtn);
        acts.appendChild(invBtn);
        card.appendChild(left);
        card.appendChild(acts);
        listWrap.appendChild(card);
      });
      panel.appendChild(listWrap);
    };

    render();
    mask.addEventListener("click", function (ev) { if (ev.target === mask) mask.remove(); });
    mask.appendChild(panel);
    document.body.appendChild(mask);
  }

  function renderDressBanner(stageBoxEl, dressTarget, onSave, onCancel) {
    if (typeof document === "undefined" || !stageBoxEl) return;
    ensureStyles();
    var old = stageBoxEl.querySelector(".phg-dress-banner");
    if (old) old.remove();
    if (!dressTarget || dressTarget.type !== "char") return;

    var bar = document.createElement("div");
    bar.className = "phg-dress-banner";
    var txt = document.createElement("span");
    txt.textContent = "试衣中：正在为「" + dressTarget.name + "」打扮（保存后恢复自己为主人）";
    var btns = document.createElement("span");
    btns.style.cssText = "display:inline-flex;gap:5px;flex-shrink:0;";

    var saveBtn = document.createElement("button");
    saveBtn.type = "button";
    saveBtn.className = "phg-btn primary";
    saveBtn.textContent = "保存装扮";
    saveBtn.addEventListener("click", function (e) {
      e.stopPropagation();
      if (typeof onSave === "function") onSave();
    });

    var cancelBtn = document.createElement("button");
    cancelBtn.type = "button";
    cancelBtn.className = "phg-btn";
    cancelBtn.textContent = "返回自己";
    cancelBtn.addEventListener("click", function (e) {
      e.stopPropagation();
      if (typeof onCancel === "function") onCancel();
    });

    btns.appendChild(saveBtn);
    btns.appendChild(cancelBtn);
    bar.appendChild(txt);
    bar.appendChild(btns);
    stageBoxEl.appendChild(bar);
  }

  return {
    MAX_GUESTS: MAX_GUESTS,
    GUEST_STORAGE_KEY: GUEST_STORAGE_KEY,
    createGuestManager: createGuestManager,
    drawGuestOverlay: drawGuestOverlay,
    openGuestAndDressModal: openGuestAndDressModal,
    renderDressBanner: renderDressBanner
  };
});

