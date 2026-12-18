(function (global) {
  "use strict";

  var STYLE_ID = "milvus-pixel-portal-style";
  var PORTAL_VERSION = "1795720000534";

  var HOUSE_REGISTRY = {
    pixel_workshop: {
      id: "pixel_workshop",
      name: "青瓷像素小屋",
      subtitle: "古风换装、造物与名士串门小屋",
      file: "像素工坊.html",
      outdoorHint: "丹青花海 · 重檐画阁"
    }
  };

  function ensurePortalStyles() {
    if (typeof document === "undefined") return;
    if (document.getElementById(STYLE_ID)) return;
    var style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = [
      ".mpw-portal-layer {",
      "  position: absolute; inset: 0; width: 100%; height: 100%;",
      "  background: #141012; z-index: 15;",
      "}",
      ".mpw-portal-curtain {",
      "  position: absolute; inset: 0; z-index: 35;",
      "  background: radial-gradient(circle at 50% 45%, #233c38 0%, #101d1c 100%);",
      "  display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px;",
      "  color: #edf7f2; opacity: 0; pointer-events: none;",
      "  transition: opacity 0.24s ease;",
      "}",
      ".mpw-portal-curtain.show { opacity: 1; pointer-events: auto; }",
      ".mpw-portal-curtain-title { font-size: 16px; font-weight: 700; letter-spacing: 0.12em; }",
      ".mpw-portal-curtain-sub { font-size: 12px; color: #b7d6cc; letter-spacing: 0.06em; }"
    ].join("\n");
    document.head.appendChild(style);
  }

  function svgDoorIcon() {
    return '<svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 20V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v15"/><path d="M3 20h18"/><path d="M12 3v17"/><circle cx="10" cy="12" r="0.8" fill="currentColor"/><circle cx="14" cy="12" r="0.8" fill="currentColor"/></svg>';
  }

  function createController(options) {
    var opts = options && typeof options === "object" ? options : {};
    var stageEl = opts.stageEl || null;
    var outdoorIframe = opts.outdoorIframe || null;
    var onModeChange = typeof opts.onModeChange === "function" ? opts.onModeChange : null;

    ensurePortalStyles();

    var state = {
      isIndoor: false,
      currentHouse: null,
      indoorWrap: null,
      indoorIframe: null,
      curtainEl: null,
      transitioning: false
    };

    function getCurtain() {
      if (!stageEl) return null;
      if (!state.curtainEl) {
        var el = document.createElement("div");
        el.className = "mpw-portal-curtain";
        el.innerHTML = [
          svgDoorIcon(),
          '<div class="mpw-portal-curtain-title" data-role="title"></div>',
          '<div class="mpw-portal-curtain-sub" data-role="sub"></div>'
        ].join("");
        stageEl.appendChild(el);
        state.curtainEl = el;
      }
      return state.curtainEl;
    }

    function postToFrame(frame, msg) {
      if (!frame || !frame.contentWindow) return false;
      try {
        frame.contentWindow.postMessage(msg, "*");
        return true;
      } catch (_) {
        return false;
      }
    }

    function getActiveIframe() {
      if (state.isIndoor && state.indoorIframe) return state.indoorIframe;
      return outdoorIframe;
    }

    function postToActive(msg) {
      return postToFrame(getActiveIframe(), msg);
    }

    function playCurtain(title, sub, midCallback) {
      var curtain = getCurtain();
      if (!curtain) {
        if (typeof midCallback === "function") midCallback();
        return;
      }
      var titleEl = curtain.querySelector("[data-role='title']");
      var subEl = curtain.querySelector("[data-role='sub']");
      if (titleEl) titleEl.textContent = String(title || "");
      if (subEl) subEl.textContent = String(sub || "");

      state.transitioning = true;
      curtain.classList.add("show");
      setTimeout(function () {
        try {
          if (typeof midCallback === "function") midCallback();
        } finally {
          setTimeout(function () {
            curtain.classList.remove("show");
            state.transitioning = false;
          }, 160);
        }
      }, 240);
    }

    function enterHouse(houseId, customMeta) {
      if (state.transitioning || state.isIndoor) return false;
      var def = HOUSE_REGISTRY[houseId] || (customMeta && customMeta.file ? {
        id: String(houseId || "custom_house"),
        name: String(customMeta.name || "像素屋内"),
        subtitle: String(customMeta.subtitle || "推门入室"),
        file: String(customMeta.file)
      } : null);
      if (!def || !stageEl) return false;

      playCurtain("推门步入 · " + def.name, def.subtitle || "正在切换室内场景...", function () {
        if (outdoorIframe) {
          postToFrame(outdoorIframe, { type: "milvus:setPaused", paused: true });
          outdoorIframe.style.display = "none";
        }
        var wrap = document.createElement("div");
        wrap.className = "mpw-portal-layer";
        var iframe = document.createElement("iframe");
        iframe.className = "mpw-iframe";
        iframe.setAttribute("allow", "fullscreen");
        iframe.setAttribute("title", def.name);
        iframe.src = def.file + "?embed=phone&v=" + PORTAL_VERSION;
        wrap.appendChild(iframe);
        stageEl.appendChild(wrap);

        state.indoorWrap = wrap;
        state.indoorIframe = iframe;
        state.currentHouse = def;
        state.isIndoor = true;

        if (onModeChange) {
          onModeChange({ isIndoor: true, house: def });
        }
      });
      return true;
    }

    function exitHouse() {
      if (state.transitioning || !state.isIndoor) return false;
      var leaving = state.currentHouse;
      playCurtain("出门回到街区", (leaving && leaving.outdoorHint) || "青瓷像素大世界", function () {
        if (state.indoorIframe) {
          try { state.indoorIframe.src = "about:blank"; } catch (_) {}
          state.indoorIframe = null;
        }
        if (state.indoorWrap && state.indoorWrap.parentNode) {
          state.indoorWrap.parentNode.removeChild(state.indoorWrap);
        }
        state.indoorWrap = null;
        state.currentHouse = null;
        state.isIndoor = false;

        if (outdoorIframe) {
          outdoorIframe.style.display = "block";
          postToFrame(outdoorIframe, { type: "milvus:setPaused", paused: false, fromExit: true });
        }

        if (onModeChange) {
          onModeChange({ isIndoor: false, house: null });
        }
      });
      return true;
    }

    function destroy() {
      if (state.indoorIframe) {
        try { state.indoorIframe.src = "about:blank"; } catch (_) {}
        state.indoorIframe = null;
      }
      if (state.indoorWrap && state.indoorWrap.parentNode) {
        state.indoorWrap.parentNode.removeChild(state.indoorWrap);
      }
      if (state.curtainEl && state.curtainEl.parentNode) {
        state.curtainEl.parentNode.removeChild(state.curtainEl);
      }
      state.indoorWrap = null;
      state.curtainEl = null;
      state.currentHouse = null;
      state.isIndoor = false;
      state.transitioning = false;
    }

    return {
      enterHouse: enterHouse,
      exitHouse: exitHouse,
      getActiveIframe: getActiveIframe,
      postToActive: postToActive,
      isIndoor: function () { return state.isIndoor; },
      getCurrentHouse: function () { return state.currentHouse; },
      destroy: destroy
    };
  }

  function getHouseDefinition(houseId) {
    return HOUSE_REGISTRY[houseId] || null;
  }

  global.PixelWorldPortalEngine = {
    HOUSE_REGISTRY: HOUSE_REGISTRY,
    getHouseDefinition: getHouseDefinition,
    createController: createController
  };
})(typeof window !== "undefined" ? window : globalThis);

