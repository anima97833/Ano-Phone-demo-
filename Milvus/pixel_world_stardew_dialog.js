(function (global) {
  "use strict";

  var STYLE_ID = "milvus-pixel-stardew-style";

  function ensureStyles() {
    if (typeof document === "undefined") return;
    if (document.getElementById(STYLE_ID)) return;
    var style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = [
      ".mpw-sdv-wrap {",
      "  position: absolute; left: 10px; right: 10px; bottom: calc(env(safe-area-inset-bottom, 0px) + 12px);",
      "  z-index: 28; display: flex; justify-content: center; pointer-events: none;",
      "}",
      ".mpw-sdv-box {",
      "  pointer-events: auto; width: 100%; max-width: 420px;",
      "  background: #f8ecd2;",
      "  border: 3px solid #543120;",
      "  box-shadow: inset 0 0 0 2px #c8945e, inset 0 0 0 4px #e9d2aa, 0 8px 22px rgba(22, 14, 10, 0.36);",
      "  border-radius: 6px; padding: 10px 10px 9px; color: #3a2216;",
      "  font-family: 'PingFang SC', 'Microsoft YaHei', monospace;",
      "  animation: mpwSdvPop 0.18s ease-out;",
      "}",
      "@keyframes mpwSdvPop {",
      "  from { opacity: 0; transform: translateY(10px) scale(0.98); }",
      "  to { opacity: 1; transform: translateY(0) scale(1); }",
      "}",
      ".mpw-sdv-main { display: flex; gap: 10px; align-items: stretch; }",
      ".mpw-sdv-left { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; justify-content: space-between; }",
      ".mpw-sdv-meta {",
      "  display: flex; align-items: center; justify-content: space-between; gap: 6px; margin-bottom: 5px;",
      "}",
      ".mpw-sdv-zone {",
      "  font-size: 10px; font-weight: 700; color: #7a4f31; background: #eddab7;",
      "  border: 1px solid #c99d6b; border-radius: 3px; padding: 1px 6px;",
      "}",
      ".mpw-sdv-close {",
      "  width: 22px; height: 22px; border: 2px solid #7c4c2f; background: #f2dfc0; color: #543120;",
      "  border-radius: 4px; display: inline-flex; align-items: center; justify-content: center; cursor: pointer;",
      "}",
      ".mpw-sdv-text {",
      "  font-size: 13px; line-height: 1.55; color: #341e14; min-height: 54px; max-height: 92px;",
      "  overflow-y: auto; word-break: break-word; padding-right: 2px; cursor: pointer;",
      "}",
      ".mpw-sdv-cursor {",
      "  display: inline-block; width: 6px; height: 11px; margin-left: 3px; vertical-align: -1px;",
      "  background: #9f5a2d; animation: mpwSdvBlink 0.7s steps(2) infinite;",
      "}",
      "@keyframes mpwSdvBlink { 0%, 100% { opacity: 1; } 50% { opacity: 0; } }",
      ".mpw-sdv-portrait-col {",
      "  flex: 0 0 74px; display: flex; flex-direction: column; align-items: center; gap: 4px;",
      "}",
      ".mpw-sdv-portrait-frame {",
      "  width: 68px; height: 68px; border: 3px solid #6b3f26;",
      "  box-shadow: inset 0 0 0 2px #d9ae78; border-radius: 4px;",
      "  background: #e5cfa8; overflow: hidden; display: flex; align-items: center; justify-content: center;",
      "  font-size: 22px; font-weight: 800; color: #6b3f26;",
      "}",
      ".mpw-sdv-portrait-frame img { width: 100%; height: 100%; object-fit: cover; display: block; }",
      ".mpw-sdv-nameplate {",
      "  width: 100%; text-align: center; font-size: 11px; font-weight: 800; color: #f8eed9;",
      "  background: #6b3f26; border: 1px solid #3f2214; border-radius: 3px; padding: 2px 3px;",
      "  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;",
      "}",
      ".mpw-sdv-reply-row {",
      "  display: flex; gap: 6px; margin-top: 8px; padding-top: 7px; border-top: 2px dashed #d5b282;",
      "}",
      ".mpw-sdv-input {",
      "  flex: 1 1 auto; min-width: 0; height: 30px; padding: 0 8px;",
      "  border: 2px solid #96643e; border-radius: 4px; background: #fffaf0; color: #3a2216;",
      "  font-size: 12px; outline: none;",
      "}",
      ".mpw-sdv-input:focus { border-color: #543120; }",
      ".mpw-sdv-send {",
      "  flex: 0 0 auto; height: 30px; padding: 0 10px; border: 2px solid #543120;",
      "  border-radius: 4px; background: #7b4a2b; color: #fdf5e4; font-size: 12px; font-weight: 700;",
      "  cursor: pointer; display: inline-flex; align-items: center; gap: 4px;",
      "}",
      ".mpw-sdv-send:disabled { opacity: 0.55; cursor: not-allowed; }"
    ].join("\n");
    document.head.appendChild(style);
  }

  function svgClose() {
    return '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>';
  }
  function svgSend() {
    return '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 2L11 13"/><path d="M22 2L15 22l-4-9-9-4 20-7z"/></svg>';
  }

  function escapeHtml(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function createDialogController(stageEl, onSendReply) {
    ensureStyles();

    var wrapEl = null;
    var typeTimer = null;
    var fullText = "";
    var currentChar = null;
    var currentEnv = null;
    var sessionTurns = [];
    var isBusy = false;

    function stopTyping() {
      if (typeTimer) {
        clearInterval(typeTimer);
        typeTimer = null;
      }
    }

    function renderTextInstant(txt) {
      stopTyping();
      if (!wrapEl) return;
      var textEl = wrapEl.querySelector("[data-sdv-text]");
      if (textEl) textEl.textContent = String(txt || "");
    }

    function playTypewriter(txt) {
      stopTyping();
      fullText = String(txt || "");
      if (!wrapEl) return;
      var textEl = wrapEl.querySelector("[data-sdv-text]");
      if (!textEl) return;
      var idx = 0;
      textEl.innerHTML = '<span class="mpw-sdv-cursor"></span>';
      typeTimer = setInterval(function () {
        idx += 2;
        if (idx >= fullText.length) {
          stopTyping();
          textEl.textContent = fullText;
          return;
        }
        textEl.innerHTML = escapeHtml(fullText.slice(0, idx)) + '<span class="mpw-sdv-cursor"></span>';
      }, 28);
    }

    function setBusy(busy) {
      isBusy = !!busy;
      if (!wrapEl) return;
      var btn = wrapEl.querySelector("[data-sdv-send]");
      var inp = wrapEl.querySelector("[data-sdv-input]");
      if (btn) btn.disabled = isBusy;
      if (inp) inp.disabled = isBusy;
    }

    function openThinking(charItem, env) {
      if (!stageEl) return;
      var isSame = currentChar && charItem && String(currentChar.idStr || currentChar.id) === String(charItem.idStr || charItem.id);
      if (!isSame) sessionTurns = [];
      currentChar = charItem;
      currentEnv = env || {};

      if (wrapEl && wrapEl.parentNode) wrapEl.parentNode.removeChild(wrapEl);
      var name = (charItem && charItem.name) || (env && env.charName) || "名士";
      var zoneBadge = ((env && env.zone) || "青瓷街区") + " · " + ((env && env.timeLabel) || "昼");
      var avatarHtml = (charItem && charItem.avatarUrl)
        ? '<img src="' + escapeHtml(charItem.avatarUrl) + '" alt="">'
        : escapeHtml(name.slice(0, 1));

      wrapEl = document.createElement("div");
      wrapEl.className = "mpw-sdv-wrap";
      wrapEl.innerHTML = [
        '<div class="mpw-sdv-box">',
        '  <div class="mpw-sdv-main">',
        '    <div class="mpw-sdv-left">',
        '      <div class="mpw-sdv-meta">',
        '        <span class="mpw-sdv-zone">' + escapeHtml(zoneBadge) + "</span>",
        '        <button type="button" class="mpw-sdv-close" data-sdv-close="1" title="关闭">' + svgClose() + "</button>",
        "      </div>",
        '      <div class="mpw-sdv-text" data-sdv-text="1">正在望向你，思忖片刻...<span class="mpw-sdv-cursor"></span></div>',
        "    </div>",
        '    <div class="mpw-sdv-portrait-col">',
        '      <div class="mpw-sdv-portrait-frame">' + avatarHtml + "</div>",
        '      <div class="mpw-sdv-nameplate">' + escapeHtml(name) + "</div>",
        "    </div>",
        "  </div>",
        '  <div class="mpw-sdv-reply-row">',
        '    <input type="text" class="mpw-sdv-input" data-sdv-input="1" maxlength="80" placeholder="对' + escapeHtml(name) + '接一句话..." />',
        '    <button type="button" class="mpw-sdv-send" data-sdv-send="1">' + svgSend() + "<span>发送</span></button>",
        "  </div>",
        "</div>"
      ].join("");

      wrapEl.addEventListener("click", function (ev) {
        if (ev.target.closest("[data-sdv-close]")) {
          close();
          return;
        }
        if (ev.target.closest("[data-sdv-text]") && typeTimer) {
          renderTextInstant(fullText);
          return;
        }
        if (ev.target.closest("[data-sdv-send]")) {
          triggerSend();
        }
      });

      var inp = wrapEl.querySelector("[data-sdv-input]");
      if (inp) {
        inp.addEventListener("keydown", function (ev) {
          if (ev.key === "Enter") {
            ev.preventDefault();
            triggerSend();
          }
        });
      }

      stageEl.appendChild(wrapEl);
      setBusy(true);
    }

    function triggerSend() {
      if (isBusy || !wrapEl || !currentChar) return;
      var inp = wrapEl.querySelector("[data-sdv-input]");
      var text = inp ? inp.value.trim() : "";
      if (!text) return;
      inp.value = "";
      sessionTurns.push({ role: "user", text: text });
      setBusy(true);
      var textEl = wrapEl.querySelector("[data-sdv-text]");
      if (textEl) {
        textEl.innerHTML = '正在听你说话...<span class="mpw-sdv-cursor"></span>';
      }
      if (typeof onSendReply === "function") {
        onSendReply(currentChar, currentEnv, text, sessionTurns.slice());
      }
    }

    function showReply(text) {
      var clean = String(text || "").trim();
      if (clean) sessionTurns.push({ role: "assistant", text: clean });
      setBusy(false);
      playTypewriter(clean || "此处清风甚好，不如再走走看看。");
    }

    function close() {
      stopTyping();
      if (wrapEl && wrapEl.parentNode) {
        wrapEl.parentNode.removeChild(wrapEl);
      }
      wrapEl = null;
      currentChar = null;
      currentEnv = null;
      sessionTurns = [];
      isBusy = false;
    }

    return {
      openThinking: openThinking,
      showReply: showReply,
      close: close
    };
  }

  global.PixelWorldStardewDialog = {
    createDialogController: createDialogController
  };
})(typeof window !== "undefined" ? window : globalThis);

