/**
 * Milvus/teambuilding_enhance_engine.js
 * 「团建活动」三项独立模块化增强引擎：
 * 1. 真心话 / 闲聊语音播报（直连 VoiceStudioEngine）+ 传讯卡片转发操作条（DialogueActionBar）
 * 2. 密探赠礼古风圆盘手绘图生成（renderGiftEmblemDataUrl）+ 自动幂等同步至「我的背包」（syncSpyGiftsToBackpack）
 * 3. 手机端防截断三段式分页赠礼面板（GiftPickerPanel：每页 6 格显式分页 + 顺滑滚动 + 豆腐块图标根治）
 *
 * 架构红线：
 * - 独立模块，app.min.js 仅保留极薄埋点
 * - 全程 0 Emoji（手绘古风 SVG / Canvas 图绘）
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(root);
  } else {
    root.TeamBuildingEnhanceEngine = factory(root);
  }
})(typeof window !== "undefined" ? window : globalThis, function (global) {
  "use strict";

  var SYNCED_GIFT_KEY = "milvus_tb_synced_gift_ids_v1";
  var TOAST_ID = "milvus-tb-enhance-toast";

  function safeJsonParse(raw, fallback) {
    try { return JSON.parse(raw); } catch (_) { return fallback; }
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
        "z-index:100350;background:rgba(46,38,32,0.94);color:#FBF5EA;padding:8px 16px;" +
        "border-radius:999px;font-size:12px;font-weight:600;letter-spacing:0.35px;" +
        "box-shadow:0 8px 24px rgba(0,0,0,0.26);border:1px solid rgba(214,186,144,0.55);" +
        "max-width:86vw;text-align:center;pointer-events:none;transition:opacity 0.3s ease;" +
        "font-family:'Noto Serif SC','Songti SC',serif;";
      global.document.body.appendChild(el);
      setTimeout(function () { el.style.opacity = "0"; }, 2400);
      setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 2750);
    } catch (_) {}
  }

  // ==================== 1. 物品语义分类 + 古风手绘 SVG / Canvas 物品图 ====================

  function classifyGiftTheme(name, desc) {
    var txt = String(name || "") + " " + String(desc || "");
    if (/玉|莲|压襟|佩|珏|环|翠|璧/.test(txt)) return "jade_lotus";
    if (/香|炉|薰|沉梦|安神|烛/.test(txt)) return "incense";
    if (/珠|贝|鲛|链|串|簪|钗|珥/.test(txt)) return "pearl";
    if (/袍|锦|纱|衣|披|帕|绸|带/.test(txt)) return "robe";
    if (/凫|鸭|鸟|鹤|鸢|燕|舟/.test(txt)) return "duck";
    if (/扇|折|团扇|羽/.test(txt)) return "fan";
    if (/茶|酒|酿|露|盏|杯|壶/.test(txt)) return "tea";
    if (/书|卷|简|画|墨|砚|笔|谱/.test(txt)) return "scroll";
    if (/剑|刀|弓|箭|甲|囊|印/.test(txt)) return "blade";
    if (/花|梅|桃|桂|兰|荷|枝/.test(txt)) return "flower";
    return "giftbox";
  }

  function getThemePalette(theme) {
    var map = {
      jade_lotus: { bg1: "#EDF6F0", bg2: "#C7E0D3", fg: "#5C927A", accent: "#E7A4B0", rim: "#B89A6E" },
      incense: { bg1: "#F8F0E6", bg2: "#DFC8B0", fg: "#8C583A", accent: "#E49B4E", rim: "#B8956A" },
      pearl: { bg1: "#F2F6FA", bg2: "#D2E2F0", fg: "#D4886E", accent: "#FFFDF9", rim: "#C2A582" },
      robe: { bg1: "#EEF4FB", bg2: "#C9DCF2", fg: "#4E78A8", accent: "#E6C98F", rim: "#B69B78" },
      duck: { bg1: "#EDF8F6", bg2: "#C4E4DF", fg: "#3F7D62", accent: "#E8A742", rim: "#B89D72" },
      fan: { bg1: "#FDF2F4", bg2: "#EBD0D8", fg: "#B05D72", accent: "#D9B26F", rim: "#C09A7A" },
      tea: { bg1: "#F2F7EE", bg2: "#D2E2C8", fg: "#5D8254", accent: "#E6BC6A", rim: "#B29A74" },
      scroll: { bg1: "#FAF5E8", bg2: "#E5D5B6", fg: "#7D5B3E", accent: "#C44D42", rim: "#B29064" },
      blade: { bg1: "#F0F2F5", bg2: "#CFD6DF", fg: "#526273", accent: "#C99A4E", rim: "#9E8D76" },
      flower: { bg1: "#FDF2F5", bg2: "#F0CFD8", fg: "#CC667B", accent: "#7EA86E", rim: "#C29C7E" },
      giftbox: { bg1: "#FBF3E8", bg2: "#EBD5B8", fg: "#C26044", accent: "#E6B85C", rim: "#B89468" }
    };
    return map[theme] || map.giftbox;
  }

  /**
   * 离屏 Canvas 绘制 160x160 莫兰迪青瓷圆盘古风物品图（直接存入背包 item.image）
   */
  function renderGiftEmblemDataUrl(gift) {
    try {
      if (typeof global.document === "undefined") return "";
      var gInfo = gift || {};
      var theme = classifyGiftTheme(gInfo.name, gInfo.desc);
      var pal = getThemePalette(theme);

      var cvs = global.document.createElement("canvas");
      cvs.width = 160;
      cvs.height = 160;
      var ctx = cvs.getContext("2d");
      if (!ctx) return "";

      // 暖宣底圆盘 + 鎏金细边
      var grad = ctx.createRadialGradient(72, 62, 10, 80, 80, 74);
      grad.addColorStop(0, pal.bg1);
      grad.addColorStop(1, pal.bg2);
      ctx.beginPath();
      ctx.arc(80, 80, 72, 0, Math.PI * 2);
      ctx.fillStyle = grad;
      ctx.fill();
      ctx.lineWidth = 4;
      ctx.strokeStyle = pal.rim;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(80, 80, 63, 0, Math.PI * 2);
      ctx.setLineDash([4, 4]);
      ctx.lineWidth = 1.4;
      ctx.strokeStyle = "rgba(140, 110, 74, 0.42)";
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.save();
      ctx.translate(80, 80);
      ctx.lineJoin = "round";
      ctx.lineCap = "round";

      if (theme === "jade_lotus") {
        // 暖玉莲花压襟/玉佩
        ctx.fillStyle = pal.fg;
        ctx.strokeStyle = "#35594A";
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.arc(0, 4, 28, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = pal.bg1;
        ctx.beginPath();
        ctx.arc(0, 4, 9, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        // 顶莲花瓣
        ctx.fillStyle = pal.accent;
        ctx.strokeStyle = "#7D3E4C";
        ctx.lineWidth = 2;
        [-14, 0, 14].forEach(function (dx, idx) {
          ctx.beginPath();
          ctx.ellipse(dx, -22 + Math.abs(idx - 1) * 4, 8, 13, (idx - 1) * 0.35, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        });
        // 底部红穗
        ctx.strokeStyle = "#B8473E";
        ctx.lineWidth = 2.8;
        ctx.beginPath();
        ctx.moveTo(0, 32); ctx.lineTo(0, 48);
        ctx.moveTo(-6, 36); ctx.lineTo(-9, 47);
        ctx.moveTo(6, 36); ctx.lineTo(9, 47);
        ctx.stroke();
      } else if (theme === "incense") {
        // 沉梦安神香炉
        ctx.strokeStyle = "#B89A78";
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(-8, -14); ctx.quadraticCurveTo(-14, -26, -6, -38);
        ctx.moveTo(6, -12); ctx.quadraticCurveTo(14, -24, 6, -36);
        ctx.stroke();
        ctx.fillStyle = pal.fg;
        ctx.strokeStyle = "#4A2C1D";
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(-30, -4);
        ctx.quadraticCurveTo(-28, 28, 0, 30);
        ctx.quadraticCurveTo(28, 28, 30, -4);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = pal.accent;
        ctx.beginPath();
        ctx.ellipse(0, -4, 28, 8, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else if (theme === "pearl") {
        // 珠贝手串/珠链
        ctx.strokeStyle = "#A07855";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 2, 27, 0, Math.PI * 2);
        ctx.stroke();
        for (var i = 0; i < 10; i++) {
          var a = (Math.PI * 2 * i) / 10;
          var px = Math.cos(a) * 27;
          var py = 2 + Math.sin(a) * 27;
          ctx.beginPath();
          ctx.arc(px, py, i % 5 === 0 ? 7.5 : 6, 0, Math.PI * 2);
          ctx.fillStyle = i % 5 === 0 ? pal.fg : pal.accent;
          ctx.fill();
          ctx.strokeStyle = "#6E5242";
          ctx.lineWidth = 1.6;
          ctx.stroke();
        }
      } else if (theme === "robe") {
        // 蜀锦轻纱软袍
        ctx.fillStyle = pal.fg;
        ctx.strokeStyle = "#2E4766";
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(-14, -28); ctx.lineTo(-36, -12); ctx.lineTo(-26, 4); ctx.lineTo(-18, -2);
        ctx.lineTo(-22, 34); ctx.lineTo(22, 34); ctx.lineTo(18, -2); ctx.lineTo(26, 4);
        ctx.lineTo(36, -12); ctx.lineTo(14, -28); ctx.lineTo(0, -14); ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = pal.accent;
        ctx.fillRect(-19, 4, 38, 8);
        ctx.strokeRect(-19, 4, 38, 8);
      } else if (theme === "duck") {
        // 浮水小凫
        ctx.fillStyle = "#FFFDF8";
        ctx.strokeStyle = "#364A42";
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.ellipse(2, 12, 28, 17, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = pal.fg;
        ctx.beginPath();
        ctx.arc(-16, -12, 13, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = pal.accent;
        ctx.beginPath();
        ctx.moveTo(-28, -12); ctx.lineTo(-39, -8); ctx.lineTo(-28, -4); ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else if (theme === "fan") {
        // 团扇/折扇
        ctx.fillStyle = pal.fg;
        ctx.strokeStyle = "#5C2E3C";
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.arc(0, -6, 28, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.strokeStyle = pal.accent;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(0, 22); ctx.lineTo(0, 44);
        ctx.stroke();
      } else if (theme === "tea") {
        // 青瓷茶盏/酒壶
        ctx.fillStyle = pal.fg;
        ctx.strokeStyle = "#344A2E";
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(-26, -10); ctx.quadraticCurveTo(-24, 26, 0, 28);
        ctx.quadraticCurveTo(24, 26, 26, -10); ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = pal.accent;
        ctx.beginPath();
        ctx.ellipse(0, -10, 25, 7, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else if (theme === "scroll") {
        // 书卷/画轴
        ctx.fillStyle = "#FFF9EC";
        ctx.strokeStyle = "#5A402A";
        ctx.lineWidth = 2.4;
        ctx.fillRect(-26, -24, 52, 48);
        ctx.strokeRect(-26, -24, 52, 48);
        ctx.fillStyle = pal.fg;
        ctx.fillRect(-32, -28, 64, 8);
        ctx.fillRect(-32, 20, 64, 8);
        ctx.fillStyle = pal.accent;
        ctx.fillRect(10, 4, 10, 10);
      } else {
        // 锦缎礼盒（默认）
        ctx.fillStyle = pal.fg;
        ctx.strokeStyle = "#5E2B1E";
        ctx.lineWidth = 2.5;
        ctx.fillRect(-26, -10, 52, 38);
        ctx.strokeRect(-26, -10, 52, 38);
        ctx.fillRect(-30, -22, 60, 14);
        ctx.strokeRect(-30, -22, 60, 14);
        ctx.fillStyle = pal.accent;
        ctx.fillRect(-5, -22, 10, 50);
        ctx.strokeRect(-5, -22, 10, 50);
      }

      ctx.restore();
      return cvs.toDataURL("image/png");
    } catch (_) {
      return "";
    }
  }

  /**
   * 检测字符串是否可能在某些移动端/Windows 字体上渲染成豆腐块（如 Unicode 13+/14+ 新表情 🪷 🪭）
   */
  function isRiskyOrEmptyEmoji(iconStr) {
    if (!iconStr || typeof iconStr !== "string") return true;
    var s = iconStr.trim();
    if (!s) return true;
    var cp = s.codePointAt ? s.codePointAt(0) : s.charCodeAt(0);
    // 0x1FA70+（含 🪷 0x1FAB7、🪭 0x1FAAD 等）在旧系统字体中极易裂为豆腐块
    if (cp >= 0x1FA70 || cp === 0xFFFD) return true;
    return false;
  }

  /**
   * React 物品图标渲染：优先 item.image，否则对高风险/缺失 Emoji 自动用古风手绘 SVG 兜底
   */
  function renderGiftIconNode(item) {
    var React = global.React;
    if (!React) return null;
    if (item && item.image && /^(data:image\/|https?:\/\/|blob:|\/|\.\/)/i.test(String(item.image))) {
      return React.createElement("img", {
        src: item.image,
        alt: item.name || "",
        style: { width: "100%", height: "100%", objectFit: "cover", borderRadius: "50%", display: "block" }
      });
    }
    if (!isRiskyOrEmptyEmoji(item && item.icon)) {
      return React.createElement("span", { style: { fontSize: "19px", lineHeight: 1 } }, item.icon);
    }
    // 古风手绘 SVG 兜底（彻底消灭 ☒ 豆腐块）
    var theme = classifyGiftTheme(item && item.name, item && item.desc);
    var pal = getThemePalette(theme);
    var pathEl = null;
    if (theme === "jade_lotus") {
      pathEl = [
        React.createElement("circle", { key: "r1", cx: 16, cy: 18, r: 7.5, fill: pal.fg, stroke: "#35594A", strokeWidth: 1.5 }),
        React.createElement("circle", { key: "r2", cx: 16, cy: 18, r: 2.5, fill: pal.bg1, stroke: "#35594A", strokeWidth: 1.2 }),
        React.createElement("ellipse", { key: "p1", cx: 16, cy: 8.5, rx: 3, ry: 4.5, fill: pal.accent, stroke: "#7D3E4C", strokeWidth: 1.1 }),
        React.createElement("ellipse", { key: "p2", cx: 11.5, cy: 10, rx: 2.6, ry: 3.8, fill: pal.accent, stroke: "#7D3E4C", strokeWidth: 1.1 }),
        React.createElement("ellipse", { key: "p3", cx: 20.5, cy: 10, rx: 2.6, ry: 3.8, fill: pal.accent, stroke: "#7D3E4C", strokeWidth: 1.1 }),
        React.createElement("line", { key: "t1", x1: 16, y1: 25.5, x2: 16, y2: 30, stroke: "#B8473E", strokeWidth: 1.8, strokeLinecap: "round" })
      ];
    } else if (theme === "incense") {
      pathEl = [
        React.createElement("path", { key: "s1", d: "M13 11 Q11 7 14 4 M19 11 Q21 7 18 4", fill: "none", stroke: "#B89A78", strokeWidth: 1.4, strokeLinecap: "round" }),
        React.createElement("path", { key: "b1", d: "M7 14 Q8 25 16 26 Q24 25 25 14 Z", fill: pal.fg, stroke: "#4A2C1D", strokeWidth: 1.5 }),
        React.createElement("ellipse", { key: "b2", cx: 16, cy: 14, rx: 9, ry: 2.6, fill: pal.accent, stroke: "#4A2C1D", strokeWidth: 1.3 })
      ];
    } else if (theme === "robe") {
      pathEl = [
        React.createElement("path", { key: "rb", d: "M11 7 L5 12 L8 17 L10 15 L9 26 L23 26 L22 15 L24 17 L27 12 L21 7 L16 12 Z", fill: pal.fg, stroke: "#2E4766", strokeWidth: 1.4, strokeLinejoin: "round" }),
        React.createElement("rect", { key: "bt", x: 10, y: 17, width: 12, height: 2.8, fill: pal.accent })
      ];
    } else {
      pathEl = [
        React.createElement("rect", { key: "g1", x: 7, y: 13, width: 18, height: 13, rx: 2.5, fill: pal.fg, stroke: "#5E2B1E", strokeWidth: 1.5 }),
        React.createElement("rect", { key: "g2", x: 5.5, y: 9, width: 21, height: 5, rx: 1.8, fill: pal.fg, stroke: "#5E2B1E", strokeWidth: 1.5 }),
        React.createElement("rect", { key: "g3", x: 14.5, y: 9, width: 3, height: 17, fill: pal.accent })
      ];
    }
    return React.createElement("svg", { width: 28, height: 28, viewBox: "0 0 32 32" }, pathEl);
  }

  // ==================== 2. 密探赠礼自动带图同步至「隐私与安全 -> 我的背包」 ====================

  function getSyncedGiftIdSet() {
    try {
      var arr = safeJsonParse((global.localStorage && global.localStorage.getItem(SYNCED_GIFT_KEY)) || "[]", []);
      return Array.isArray(arr) ? arr : [];
    } catch (_) {
      return [];
    }
  }

  function saveSyncedGiftIdSet(arr) {
    try {
      if (!global.localStorage) return;
      var trimmed = arr.length > 400 ? arr.slice(-400) : arr;
      global.localStorage.setItem(SYNCED_GIFT_KEY, JSON.stringify(trimmed));
    } catch (_) {}
  }

  async function syncSpyGiftsToBackpack(charObj, giftsList) {
    if (!Array.isArray(giftsList) || giftsList.length === 0) return { ok: true, syncedCount: 0 };
    var charName = String((charObj && charObj.name) || "密探").trim();
    var syncedIds = getSyncedGiftIdSet();
    var toAdd = [];

    for (var i = 0; i < giftsList.length; i++) {
      var g = giftsList[i];
      if (!g || !g.name) continue;
      var gid = String(g.id || (charName + "_" + g.name + "_" + (g.time || i)));
      if (!g.image) {
        g.image = renderGiftEmblemDataUrl(g);
      }
      if (syncedIds.indexOf(gid) !== -1) continue;
      syncedIds.push(gid);
      var descParts = [];
      if (g.desc) descParts.push(String(g.desc).trim());
      if (g.reason) descParts.push("赠言：" + String(g.reason).trim());
      toAdd.push({
        id: "bp_tbgift_" + gid,
        name: String(g.name).slice(0, 32),
        category: "团建赠礼",
        desc: descParts.join("｜").slice(0, 180) || (charName + "在团建活动中赠予的心意之物"),
        icon: classifyGiftTheme(g.name, g.desc),
        image: g.image || "",
        from: "团建活动 · " + charName + "赠礼",
        count: 1,
        createdAt: Number(g.time || Date.now())
      });
    }

    if (toAdd.length === 0) return { ok: true, syncedCount: 0 };

    if (!global.backpackStore || typeof global.backpackStore.addItems !== "function") {
      return { ok: false, error: "未检测到背包存储 backpackStore", items: toAdd };
    }

    try {
      await global.backpackStore.addItems(toAdd);
      saveSyncedGiftIdSet(syncedIds);
      flashToast("已同步 " + toAdd.length + " 件密探赠礼至「我的背包」");
      return { ok: true, syncedCount: toAdd.length, items: toAdd };
    } catch (e) {
      return { ok: false, error: (e && e.message) || "同步背包失败" };
    }
  }

  // ==================== 3. 真心话 / 闲聊 语音播报 + 转发传讯操作条 ====================

  function DialogueActionBar(props) {
    var React = global.React;
    if (!React) return null;
    var charObj = (props && props.char) || {};
    var kind = (props && props.kind) || "chat"; // "truth" | "chat"
    var question = String((props && props.question) || "").trim();
    var text = String((props && props.text) || "").trim();
    var msgKey = String((props && props.msgKey) || ("tb_" + kind + "_" + (charObj.id || "x") + "_" + text.slice(0, 12)));

    var stateHook = React.useState({ status: "idle", key: "" });
    var voiceState = stateHook[0];
    var setVoiceState = stateHook[1];

    React.useEffect(function () {
      var handler = function (ev) {
        var d = (ev && ev.detail) || {};
        setVoiceState({ status: d.status || "idle", key: d.key || "" });
      };
      if (typeof global.addEventListener === "function") {
        global.addEventListener("milvus-voice-state", handler);
      }
      return function () {
        if (typeof global.removeEventListener === "function") {
          global.removeEventListener("milvus-voice-state", handler);
        }
      };
    }, []);

    if (!text) return null;

    var isMine = voiceState.key === msgKey;
    var isLoading = isMine && voiceState.status === "loading";
    var isPlaying = isMine && voiceState.status === "playing";

    var handleVoiceClick = function (e) {
      if (e && e.stopPropagation) e.stopPropagation();
      var eng = global.VoiceStudioEngine;
      if (!eng || typeof eng.playTextForCharacter !== "function") {
        flashToast("语音引擎未就绪，请检查语音设置");
        return;
      }
      try {
        if (typeof eng.primeVoiceAudio === "function") eng.primeVoiceAudio();
        eng.playTextForCharacter(text, charObj.id, { msgKey: msgKey }).catch(function (err) {
          flashToast((err && err.message) || "请先在「隐私与安全 → 语音设置」开启并配置音色");
        });
      } catch (err) {
        flashToast((err && err.message) || "语音播报失败");
      }
    };

    var handleForwardClick = function (e) {
      if (e && e.stopPropagation) e.stopPropagation();
      var fwd = global.TeamBuildingForwardEngine;
      if (!fwd || typeof fwd.openForwardPicker !== "function") {
        flashToast("转发引擎未就绪");
        return;
      }
      fwd.openForwardPicker({
        kind: kind,
        speakerId: charObj.id,
        speakerName: charObj.name || "密探",
        question: question,
        answer: text,
        location: "团建活动",
        createdAt: Date.now()
      });
    };

    var pillStyle = {
      display: "inline-flex",
      alignItems: "center",
      gap: "4px",
      padding: "4px 10px",
      borderRadius: "999px",
      border: "1px solid rgba(196, 168, 130, 0.72)",
      background: "rgba(255, 252, 245, 0.92)",
      color: "#5D422B",
      fontSize: "11px",
      fontWeight: "700",
      cursor: "pointer",
      lineHeight: "1.2",
      whiteSpace: "nowrap"
    };

    var activeVoiceStyle = isPlaying || isLoading
      ? Object.assign({}, pillStyle, {
          background: "linear-gradient(135deg, #EAD8BD, #DFC49C)",
          borderColor: "#A67C4E",
          color: "#3F2B1A"
        })
      : pillStyle;

    return React.createElement(
      "div",
      {
        style: {
          display: "flex",
          alignItems: "center",
          justifyContent: "flex-end",
          gap: "8px",
          marginTop: "8px",
          paddingTop: "6px",
          borderTop: "1px dashed rgba(196, 172, 142, 0.48)"
        }
      },
      React.createElement(
        "button",
        { type: "button", onClick: handleVoiceClick, style: activeVoiceStyle, title: "使用已配置的名士语音播报" },
        React.createElement(
          "svg",
          { width: 13, height: 13, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round" },
          React.createElement("polygon", { points: "11 5 6 9 2 9 2 15 6 15 11 19 11 5" }),
          React.createElement("path", { d: isPlaying ? "M15.54 8.46a5 5 0 0 1 0 7.07M19.07 4.93a10 10 0 0 1 0 14.14" : "M15.54 8.46a5 5 0 0 1 0 7.07" })
        ),
        React.createElement("span", null, isLoading ? "合成中…" : (isPlaying ? "停止" : "语音"))
      ),
      React.createElement(
        "button",
        { type: "button", onClick: handleForwardClick, style: pillStyle, title: "转发此条记录卡片至传讯" },
        React.createElement(
          "svg",
          { width: 12, height: 12, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round" },
          React.createElement("line", { x1: 22, y1: 2, x2: 11, y2: 13 }),
          React.createElement("polygon", { points: "22 2 15 22 11 13 2 9 22 2" })
        ),
        React.createElement("span", null, "转发传讯")
      )
    );
  }

  // ==================== 4. 手机端防截断三段式分页赠礼面板 ====================

  var PAGE_SIZE = 6;

  function paginateItems(list, page, pageSize) {
    var arr = Array.isArray(list) ? list : [];
    var size = Math.max(1, Number(pageSize || PAGE_SIZE));
    var totalPages = Math.max(1, Math.ceil(arr.length / size));
    var safePage = Math.max(0, Math.min(totalPages - 1, Number(page || 0)));
    return {
      page: safePage,
      totalPages: totalPages,
      items: arr.slice(safePage * size, (safePage + 1) * size),
      totalCount: arr.length
    };
  }

  function GiftPickerPanel(props) {
    var React = global.React;
    if (!React) return null;
    var focusedBather = (props && props.focusedBather) || null;
    var userInventory = Array.isArray(props && props.userInventory) ? props.userInventory : [];
    var onGiftItem = (props && props.onGiftItem) || function () {};
    var onOpenShop = (props && props.onOpenShop) || function () {};
    var onClose = (props && props.onClose) || function () {};

    var pageState = React.useState(0);
    var page = pageState[0];
    var setPage = pageState[1];

    var paged = paginateItems(userInventory, page, PAGE_SIZE);
    if (paged.page !== page) {
      setPage(paged.page);
    }

    return React.createElement(
      "div",
      {
        style: {
          position: "absolute",
          left: 0,
          right: 0,
          bottom: 0,
          width: "100%",
          boxSizing: "border-box",
          height: "auto",
          maxHeight: "56%",
          overflow: "hidden",
          background: "linear-gradient(180deg, rgba(246, 250, 252, 0.94) 0%, rgba(240, 245, 250, 0.97) 22%, rgba(244, 242, 235, 0.99) 100%)",
          backdropFilter: "blur(14px)",
          WebkitBackdropFilter: "blur(14px)",
          borderTopLeftRadius: "24px",
          borderTopRightRadius: "24px",
          borderTop: "1.5px solid rgba(255, 255, 255, 0.88)",
          boxShadow: "0 -8px 28px rgba(0, 0, 0, 0.2)",
          padding: "10px 14px calc(var(--safe-bottom, 10px) + 8px) 14px",
          display: "flex",
          flexDirection: "column",
          animation: "optionSlideUp 0.26s cubic-bezier(0.16, 1, 0.3, 1) forwards",
          zIndex: 92
        }
      },
      // 1. 固定顶栏（严格 border-box，绝不向右溢出）
      React.createElement(
        "div",
        {
          style: {
            flexShrink: 0,
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: "6px",
            marginBottom: "6px",
            width: "100%",
            boxSizing: "border-box"
          }
        },
        React.createElement(
          "div",
          { style: { display: "flex", alignItems: "center", gap: "5px", minWidth: 0, flex: 1 } },
          React.createElement(
            "svg",
            { width: 15, height: 15, viewBox: "0 0 24 24", fill: "none", stroke: "#B85832", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round", style: { flexShrink: 0 } },
            React.createElement("polyline", { points: "20 12 20 22 4 22 4 12" }),
            React.createElement("rect", { x: 2, y: 7, width: 20, height: 5 }),
            React.createElement("line", { x1: 12, y1: 22, x2: 12, y2: 7 }),
            React.createElement("path", { d: "M12 7H7.5a2.5 2.5 0 0 1 0-5C11 2 12 7 12 7z" }),
            React.createElement("path", { d: "M12 7h4.5a2.5 2.5 0 0 0 0-5C13 2 12 7 12 7z" })
          ),
          React.createElement(
            "span",
            {
              style: {
                fontFamily: "'Noto Serif SC', 'Songti SC', serif",
                fontSize: "13.5px",
                fontWeight: "700",
                color: "#4a3520",
                letterSpacing: "0.6px",
                whiteSpace: "nowrap",
                overflow: "hidden",
                textOverflow: "ellipsis"
              }
            },
            "赠送给【" + (focusedBather ? focusedBather.name : "密探") + "】"
          ),
          React.createElement(
            "span",
            {
              style: {
                fontSize: "10px",
                color: "#7C6348",
                background: "rgba(216, 194, 160, 0.36)",
                padding: "1px 6px",
                borderRadius: "999px",
                fontWeight: "700",
                flexShrink: 0,
                whiteSpace: "nowrap"
              }
            },
            "共" + paged.totalCount + "件" + (paged.totalPages > 1 ? (" · " + (paged.page + 1) + "/" + paged.totalPages + "页") : "")
          )
        ),
        React.createElement(
          "button",
          {
            type: "button",
            onClick: onOpenShop,
            style: {
              display: "inline-flex",
              alignItems: "center",
              gap: "3px",
              flexShrink: 0,
              background: "linear-gradient(135deg, #fae298, #f7cd73)",
              border: "1px solid rgba(255, 255, 255, 0.9)",
              borderRadius: "12px",
              padding: "3px 8px",
              fontSize: "10px",
              color: "#54381e",
              fontWeight: "bold",
              cursor: "pointer",
              whiteSpace: "nowrap"
            }
          },
          React.createElement(
            "svg",
            { width: 11, height: 11, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round" },
            React.createElement("path", { d: "M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z" }),
            React.createElement("line", { x1: 3, y1: 6, x2: 21, y2: 6 }),
            React.createElement("path", { d: "M16 10a4 4 0 0 1-8 0" })
          ),
          React.createElement("span", null, "去商店")
        )
      ),

      // 2. 自适应可滚中区（每页 6 格，minHeight: 0 杜绝撑破屏幕）
      React.createElement(
        "div",
        {
          style: {
            flex: "1 1 auto",
            minHeight: 0,
            overflowY: "auto",
            WebkitOverflowScrolling: "touch",
            display: "grid",
            gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
            alignContent: "start",
            gap: "8px",
            padding: "2px 0 6px"
          }
        },
        paged.totalCount === 0
          ? React.createElement(
              "div",
              {
                style: {
                  gridColumn: "1 / -1",
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  justifyContent: "center",
                  color: "#8c7255",
                  fontSize: "12px",
                  padding: "22px 10px",
                  gap: "8px"
                }
              },
              React.createElement("span", null, "背包中暂无海滨商品，快去商社进货吧"),
              React.createElement(
                "button",
                {
                  type: "button",
                  onClick: onOpenShop,
                  style: {
                    background: "linear-gradient(135deg, #d6724b, #b85832)",
                    border: "none",
                    borderRadius: "14px",
                    padding: "5px 14px",
                    color: "#ffffff",
                    fontSize: "11.5px",
                    fontWeight: "bold",
                    cursor: "pointer"
                  }
                },
                "打开海滨商社"
              )
            )
          : paged.items.map(function (item, iIdx) {
              return React.createElement(
                "div",
                {
                  key: (item.id || item.name || "it") + "_" + iIdx,
                  style: {
                    background: "#ffffff",
                    border: "1px solid #ebd8a8",
                    borderRadius: "12px",
                    padding: "7px 8px",
                    display: "flex",
                    alignItems: "center",
                    gap: "8px",
                    boxShadow: "0 2px 6px rgba(0,0,0,0.03)",
                    minWidth: 0
                  }
                },
                React.createElement(
                  "div",
                  {
                    style: {
                      position: "relative",
                      width: "38px",
                      height: "38px",
                      borderRadius: "50%",
                      background: "radial-gradient(circle, #e6f4fb 0%, #b8dcf2 100%)",
                      border: "1.5px solid #d6b88d",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      flexShrink: 0
                    }
                  },
                  renderGiftIconNode(item),
                  React.createElement(
                    "span",
                    {
                      style: {
                        position: "absolute",
                        bottom: "-2px",
                        right: "-2px",
                        background: "rgba(50, 60, 70, 0.8)",
                        color: "#ffffff",
                        fontSize: "8.5px",
                        borderRadius: "8px",
                        padding: "0 4px",
                        fontWeight: "bold"
                      }
                    },
                    "x" + (item.count || 1)
                  )
                ),
                React.createElement(
                  "div",
                  { style: { flex: 1, minWidth: 0 } },
                  React.createElement(
                    "div",
                    {
                      style: {
                        fontSize: "11.5px",
                        fontWeight: "bold",
                        color: "#4a3520",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap"
                      }
                    },
                    item.name
                  ),
                  React.createElement(
                    "button",
                    {
                      type: "button",
                      onClick: function () { onGiftItem(focusedBather, item); },
                      style: {
                        marginTop: "3px",
                        background: "linear-gradient(135deg, #d6724b 0%, #b85832 100%)",
                        border: "none",
                        borderRadius: "10px",
                        padding: "2.5px 9px",
                        color: "#ffffff",
                        fontSize: "10.5px",
                        fontWeight: "bold",
                        cursor: "pointer",
                        boxShadow: "0 1.5px 4px rgba(214,114,75,0.3)"
                      }
                    },
                    "赠 送"
                  )
                )
              );
            })
      ),

      // 3. 固定底栏（显式分页条 + 永不截断的返回按钮）
      React.createElement(
        "div",
        {
          style: {
            flexShrink: 0,
            paddingTop: "8px",
            borderTop: "1px solid rgba(216, 198, 172, 0.55)",
            display: "flex",
            alignItems: "center",
            justifyContent: paged.totalPages > 1 ? "space-between" : "center",
            gap: "8px"
          }
        },
        paged.totalPages > 1
          ? React.createElement(
              "div",
              { style: { display: "flex", alignItems: "center", gap: "6px" } },
              React.createElement(
                "button",
                {
                  type: "button",
                  disabled: paged.page <= 0,
                  onClick: function () { setPage(function (p) { return Math.max(0, p - 1); }); },
                  style: {
                    padding: "4px 9px",
                    borderRadius: "999px",
                    border: "1px solid rgba(210, 188, 158, 0.85)",
                    background: paged.page <= 0 ? "rgba(0,0,0,0.03)" : "#FFFDF8",
                    color: paged.page <= 0 ? "#B2A290" : "#5D4228",
                    fontSize: "11px",
                    fontWeight: "700",
                    cursor: paged.page <= 0 ? "default" : "pointer"
                  }
                },
                "‹ 上一页"
              ),
              React.createElement(
                "span",
                { style: { fontSize: "11px", fontWeight: "700", color: "#6E5338", minWidth: "46px", textAlign: "center" } },
                (paged.page + 1) + " / " + paged.totalPages
              ),
              React.createElement(
                "button",
                {
                  type: "button",
                  disabled: paged.page >= paged.totalPages - 1,
                  onClick: function () { setPage(function (p) { return Math.min(paged.totalPages - 1, p + 1); }); },
                  style: {
                    padding: "4px 9px",
                    borderRadius: "999px",
                    border: "1px solid rgba(210, 188, 158, 0.85)",
                    background: paged.page >= paged.totalPages - 1 ? "rgba(0,0,0,0.03)" : "#FFFDF8",
                    color: paged.page >= paged.totalPages - 1 ? "#B2A290" : "#5D4228",
                    fontSize: "11px",
                    fontWeight: "700",
                    cursor: paged.page >= paged.totalPages - 1 ? "default" : "pointer"
                  }
                },
                "下一页 ›"
              )
            )
          : null,
        React.createElement(
          "button",
          {
            type: "button",
            onClick: onClose,
            style: {
              background: "rgba(0, 0, 0, 0.05)",
              border: "1px solid rgba(220, 200, 175, 0.85)",
              borderRadius: "14px",
              padding: "4px 16px",
              color: "#6b4a28",
              fontSize: "11px",
              fontWeight: "700",
              cursor: "pointer"
            }
          },
          "‹ 返回操作"
        )
      )
    );
  }

  // ==================== 5. 全上下文 AI 赠礼评价引擎（6维人设 + 身份库 + 世界书 + 物品详情 + 近30条传讯） ====================

  async function resolveFullCharProfile(charObj) {
    var base = charObj || {};
    var cid = String(base.id || "");
    var rawList = [];
    try {
      if (global.chatCharacterStore && typeof global.chatCharacterStore.getAll === "function") {
        var stored = await global.chatCharacterStore.getAll();
        if (Array.isArray(stored) && stored.length > 0) rawList = stored;
      }
    } catch (_) {}
    if (rawList.length === 0 && global.localStorage) {
      rawList = safeJsonParse(global.localStorage.getItem("t8_chat_list") || "[]", []);
    }
    var found = null;
    if (Array.isArray(rawList)) {
      found = rawList.find(function (c) {
        return c && (String(c.id) === cid || (base.name && String(c.name || c.nickname || "").trim() === String(base.name).trim()));
      });
    }
    var src = Object.assign({}, found || {}, base);
    var prof = (src.profile && typeof src.profile === "object") ? src.profile : {};
    return {
      id: String(src.id || cid),
      name: String(src.name || src.nickname || prof.name || "密探").trim(),
      mbti: String(src.mbti || prof.mbti || "").trim(),
      zodiac: String(src.zodiac || src.constellation || prof.zodiac || prof.constellation || "").trim(),
      speechStyle: String(src.speechStyle || src.languageStyle || prof.speechStyle || prof.languageStyle || src.tone || "").trim(),
      personality: String(src.personality || prof.personality || src.traits || src.description || "").trim(),
      background: String(src.background || src.backstory || prof.background || src.bio || src.persona || "").trim()
    };
  }

  function resolveActiveUserPersona() {
    try {
      if (!global.localStorage) return null;
      var list = safeJsonParse(global.localStorage.getItem("user_personas") || "[]", []);
      var aid = global.localStorage.getItem("active_persona_id");
      if (aid && Array.isArray(list)) {
        return list.find(function (p) { return p && String(p.id) === String(aid); }) || null;
      }
    } catch (_) {}
    return null;
  }

  async function resolveRecentChatMessages(charId, limit) {
    var maxN = Math.max(1, Number(limit || 30));
    var msgs = [];
    try {
      if (global.chatHistoryStore && typeof global.chatHistoryStore.getMessages === "function") {
        var keys = [charId];
        if (/^\d+$/.test(String(charId))) keys.unshift(Number(charId));
        keys.push(String(charId));
        for (var i = 0; i < keys.length; i++) {
          var res = await global.chatHistoryStore.getMessages(keys[i]);
          if (Array.isArray(res) && res.length > 0) { msgs = res; break; }
        }
      }
    } catch (_) {}
    if (msgs.length === 0 && global.localStorage) {
      var hist = safeJsonParse(global.localStorage.getItem("t8_chat_history_" + String(charId)) || "[]", []);
      if (Array.isArray(hist)) msgs = hist;
    }
    return msgs
      .filter(function (m) { return m && (m.text || (m.content && (m.content.text || m.content.title))); })
      .slice(-maxN)
      .map(function (m) {
        var who = m.isMe === false || m.sender === "ai" || m.sender === "assistant" ? "TA" : "用户";
        var txt = String(m.text || (m.content && (m.content.text || m.content.title)) || "").replace(/\s+/g, " ").trim();
        return who + "：" + txt.slice(0, 90);
      });
  }

  async function collectGiftContext(charObj, itemObj) {
    var profile = await resolveFullCharProfile(charObj);
    var userPersona = resolveActiveUserPersona();
    var worldContext = "";
    try {
      if (typeof global.getWorldBookContext === "function") {
        worldContext = String((await global.getWorldBookContext()) || "").trim();
      }
    } catch (_) {}
    var recentChats = await resolveRecentChatMessages(profile.id, 30);
    var theme = classifyGiftTheme(itemObj && itemObj.name, itemObj && itemObj.desc);
    var themeVisualMap = {
      jade_lotus: "温润青玉雕琢莲花纹样，配以朱红流苏",
      incense: "古朴铜瓷香炉，缕缕安神淡烟",
      pearl: "南海珠贝串就，莹润生辉",
      robe: "轻盈蜀锦软纱，金线滚边",
      duck: "精巧彩绘木雕/瓷绘浮水小凫",
      fan: "雅致团扇/折扇，绘有清雅纹饰",
      tea: "青瓷茶盏或佳酿酒器，茶香酒韵",
      scroll: "宣纸书卷或丹青画轴，朱印落款",
      blade: "冷峻兵刃或精致印信配饰",
      flower: "清雅折枝花木，暗香浮动",
      giftbox: "锦缎包扎的雅致礼盒"
    };
    return {
      profile: profile,
      userPersona: userPersona,
      worldContext: worldContext,
      recentChats: recentChats,
      item: {
        name: String((itemObj && itemObj.name) || "心意之物"),
        desc: String((itemObj && itemObj.desc) || "精心挑选的礼赠之物"),
        appearance: themeVisualMap[theme] || themeVisualMap.giftbox
      }
    };
  }

  function parseGiftEvalResponse(raw, charName, itemName) {
    var clean = String(raw || "").trim();
    if (clean.indexOf("```") === 0) {
      clean = clean.replace(/^```[a-zA-Z]*\n?/, "").replace(/```$/, "").trim();
    }
    var obj = null;
    try {
      obj = JSON.parse(clean);
    } catch (_) {
      var m = clean.match(/\{[\s\S]*\}/);
      if (m) {
        try { obj = JSON.parse(m[0]); } catch (__) {}
      }
    }
    if (obj && typeof obj === "object") {
      var liked = obj.liked === true || obj.liked === "true" || obj.isLiked === true;
      var replyText = String(obj.reply || obj.dialogue || "").replace(/（.*?）|\(.*?\)|【.*?】|\[.*?\]/g, "").trim();
      var reviewText = String(obj.archiveReview || obj.review || replyText).replace(/（.*?）|\(.*?\)/g, "").trim();
      var tag = String(obj.attitudeTag || (liked ? "甚合心意" : "礼貌婉收")).trim().slice(0, 8);
      if (replyText) {
        return {
          liked: liked,
          attitudeTag: tag,
          reply: replyText,
          archiveReview: reviewText.slice(0, 120)
        };
      }
    }
    var fallbackLiked = true;
    return {
      liked: fallbackLiked,
      attitudeTag: "收下心意",
      reply: "这件" + itemName + "我收下了，多谢你费心。",
      archiveReview: charName + "端详着" + itemName + "，记下了这份心意。"
    };
  }

  async function evaluateGiftReaction(charObj, itemObj) {
    var ctx = await collectGiftContext(charObj, itemObj);
    var p = ctx.profile;
    var up = ctx.userPersona;

    var charLines = [
      "- 角色姓名与ID：" + p.name + "（ID: " + p.id + "）",
      p.mbti ? ("- MBTI 性格类型：" + p.mbti) : "",
      p.zodiac ? ("- 星座：" + p.zodiac) : "",
      p.speechStyle ? ("- 语言风格：" + p.speechStyle) : "",
      p.personality ? ("- 性格特点：" + p.personality) : "",
      p.background ? ("- 个人背景：" + p.background) : ""
    ].filter(Boolean).join("\n");

    var userLines = up
      ? ("用户当前身份设定：" + String(up.name || "用户") + (up.description || up.persona || up.bio ? (" — " + String(up.description || up.persona || up.bio).slice(0, 260)) : ""))
      : "用户身份：绣衣楼楼主（默认）";

    var wbLines = ctx.worldContext ? ("已开启的世界书背景：\n" + ctx.worldContext.slice(0, 900)) : "";
    var chatLines = ctx.recentChats.length > 0
      ? ("近期传讯上下文（最多30条）：\n" + ctx.recentChats.join("\n"))
      : "近期传讯上下文：暂无近期对话";

    var sysPrompt =
      "你将严格扮演角色「" + p.name + "」，此刻正在团建活动中收到用户赠送的一件礼物。\n" +
      "请结合以下完整设定，真实判断你究竟是喜爱还是不太喜欢这件礼物（允许坦率表达不喜欢、略微嫌弃或礼貌婉收，不必一味迎合）：\n" +
      charLines + "\n" +
      userLines + "\n" +
      (wbLines ? (wbLines + "\n") : "") +
      chatLines + "\n\n" +
      "请严格输出合法 JSON（不要输出任何额外解释）：\n" +
      '{"liked": true或false, "attitudeTag": "4字以内态度标签(如甚合心意/爱不释手/礼貌婉收/不太合意)", "reply": "2到4句角色第一人称口吻回复，禁止使用括号描写动作", "archiveReview": "1到2句凝练的档案评价，写明为何喜欢或不喜欢"}';

    var userPrompt =
      "用户向你赠送了礼物：【" + ctx.item.name + "】\n" +
      "物品详情：" + ctx.item.desc + "\n" +
      "物品样子：" + ctx.item.appearance + "\n" +
      "请以你的性格与近期聊天氛围作出真实判断与回应。";

    if (typeof global.sendToLLM !== "function") {
      return parseGiftEvalResponse("", p.name, ctx.item.name);
    }

    return await new Promise(function (resolve) {
      var done = false;
      var timer = setTimeout(function () {
        if (!done) {
          done = true;
          resolve(parseGiftEvalResponse("", p.name, ctx.item.name));
        }
      }, 32000);
      try {
        global.sendToLLM(
          [
            { role: "system", content: sysPrompt },
            { role: "user", content: userPrompt }
          ],
          null,
          function (reply) {
            if (done) return;
            done = true;
            clearTimeout(timer);
            resolve(parseGiftEvalResponse(reply, p.name, ctx.item.name));
          },
          function () {
            if (done) return;
            done = true;
            clearTimeout(timer);
            resolve(parseGiftEvalResponse("", p.name, ctx.item.name));
          }
        );
      } catch (_) {
        if (!done) {
          done = true;
          clearTimeout(timer);
          resolve(parseGiftEvalResponse("", p.name, ctx.item.name));
        }
      }
    });
  }

  return {
    classifyGiftTheme: classifyGiftTheme,
    isRiskyOrEmptyEmoji: isRiskyOrEmptyEmoji,
    renderGiftEmblemDataUrl: renderGiftEmblemDataUrl,
    renderGiftIconNode: renderGiftIconNode,
    syncSpyGiftsToBackpack: syncSpyGiftsToBackpack,
    paginateItems: paginateItems,
    collectGiftContext: collectGiftContext,
    parseGiftEvalResponse: parseGiftEvalResponse,
    evaluateGiftReaction: evaluateGiftReaction,
    DialogueActionBar: DialogueActionBar,
    GiftPickerPanel: GiftPickerPanel
  };
});

