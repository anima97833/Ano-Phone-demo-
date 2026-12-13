/**
 * Milvus/fishing_pond_bridge_engine.js
 * 「寻霖垂钓」三大生态桥接独立模块（0 Emoji）
 *
 * 1. 金库三成分润（30%）：同步写入 localStorage["farm_coins"] 与收支明细 wallet_transactions
 * 2. 我的背包直通：对接 window.backpackStore.addItems，将鱼获/奇珍收入「设置 → 隐私与安全 → 我的背包」
 * 3. 名士垂钓手记：结合名士完整 6 维角色配置（姓名/ID/MBTI/星座/语言风格/性格特点/个人背景）与开启的世界书条目生成专属垂钓实况手记
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(root);
  } else {
    root.FishingPondBridgeEngine = factory(root);
  }
})(typeof window !== "undefined" ? window : globalThis, function (global) {
  "use strict";

  var VAULT_KEY = "farm_coins";
  var DEFAULT_VAULT_BALANCE = 500;
  var VAULT_SHARE_RATIO = 0.3;

  function readVaultBalance() {
    try {
      if (!global.localStorage) return DEFAULT_VAULT_BALANCE;
      var raw = global.localStorage.getItem(VAULT_KEY);
      if (raw == null || raw === "") return DEFAULT_VAULT_BALANCE;
      var n = Number(raw);
      return isFinite(n) ? Math.round(n) : DEFAULT_VAULT_BALANCE;
    } catch (_) {
      return DEFAULT_VAULT_BALANCE;
    }
  }

  /**
   * 将钓鱼收益按原比例的三成（30%）同步至「我的金库」并记入收支明细
   */
  function creditVaultThirtyPercent(pondPoints, sourceDesc) {
    var rawPts = Number(pondPoints) || 0;
    if (rawPts <= 0) {
      return { credited: 0, nextBalance: readVaultBalance(), ratio: VAULT_SHARE_RATIO };
    }
    var delta = Math.max(1, Math.round(rawPts * VAULT_SHARE_RATIO));
    var current = readVaultBalance();
    var nextBalance = current + delta;
    var desc = String(sourceDesc || "寻霖垂钓 · 渔获三成分润").trim();

    try {
      if (global.localStorage) {
        global.localStorage.setItem(VAULT_KEY, String(nextBalance));
      }
    } catch (_) {}

    if (typeof global.addTransactionRecord === "function") {
      try {
        global.addTransactionRecord("income", delta, desc);
      } catch (_) {}
    } else {
      try {
        if (global.localStorage) {
          var records = JSON.parse(global.localStorage.getItem("wallet_transactions") || "[]");
          if (!Array.isArray(records)) records = [];
          records.unshift({
            id: Date.now() + Math.floor(Math.random() * 100),
            type: "income",
            amount: delta,
            source: desc,
            date: new Date().toLocaleString()
          });
          global.localStorage.setItem("wallet_transactions", JSON.stringify(records.slice(0, 300)));
        }
        if (typeof global.dispatchEvent === "function" && typeof global.Event === "function") {
          global.dispatchEvent(new global.Event("walletTransactionsUpdated"));
        }
      } catch (_) {}
    }

    return { credited: delta, nextBalance: nextBalance, ratio: VAULT_SHARE_RATIO };
  }

  /**
   * 将鱼篓中的鱼获或珍宝收入「设置 → 隐私与安全 → 我的背包」
   */
  async function depositCatchToBackpack(catchItem, spotName) {
    if (!catchItem) return { ok: false, reason: "缺少渔获数据" };
    if (!global.backpackStore || typeof global.backpackStore.addItems !== "function") {
      return { ok: false, reason: "未检测到背包存储模块" };
    }
    var displayName = catchItem.size
      ? (catchItem.name + "（" + catchItem.size + (catchItem.sizeUnit || "cm") + "）")
      : catchItem.name;
    var rawImg = String(catchItem.image || "").trim();
    var normalizedImg = rawImg && rawImg.indexOf("assets/") === 0 ? ("./" + rawImg) : rawImg;
    var payload = {
      name: displayName,
      price: Math.max(1, Number(catchItem.value) || 10),
      merchant: "寻霖垂钓 · " + (spotName || "塘畔渔获"),
      type: catchItem.kind === "item" ? "treasure" : "fishing_catch",
      image: normalizedImg,
      icon: normalizedImg,
      description: catchItem.description || ("自「寻霖垂钓」" + (spotName || "池畔") + "亲手收获的珍藏。")
    };
    try {
      await global.backpackStore.addItems([payload]);
      return { ok: true, itemName: displayName };
    } catch (err) {
      return { ok: false, reason: (err && err.message) || "写入背包失败" };
    }
  }

  /**
   * 构造「名士垂钓近况 / 手记」Prompt（完整注入 6 维角色配置 + 开启的世界书条目 + 名士真实渔获）
   */
  function buildCompanionFishingNotePrompt(ctx) {
    var charObj = ctx.charObj || {};
    var p = charObj.profile || {};
    var charName = charObj.name || p.name || "名士";
    var charId = charObj.id !== undefined ? charObj.id : "未知";
    var spotName = ctx.spotName || "月光池塘";
    var seasonName = ctx.seasonName || "春";
    var worldContext = ctx.worldContext || "";
    var catches = Array.isArray(ctx.catches) ? ctx.catches : [];

    var profileLines = [
      "【角色完整配置】",
      "- 角色姓名与ID：" + charName + "（ID: " + charId + "）"
    ];
    if (p.mbti) profileLines.push("- MBTI 性格类型：" + p.mbti);
    if (p.constellation || p.zodiac) profileLines.push("- 星座：" + (p.constellation || p.zodiac));
    if (p.style) profileLines.push("- 语言风格：" + p.style);
    if (p.personality) profileLines.push("- 性格特点：" + p.personality);
    if (p.background) profileLines.push("- 个人背景：" + p.background);

    var catchText = catches.length === 0
      ? "目前刚下竿不久，鱼篓里暂且还是空的（微微有点空军）。"
      : catches.slice(0, 8).map(function (c, idx) {
          return (idx + 1) + ". 【" + c.name + "】" + (c.size ? ("(" + c.size + (c.sizeUnit || "cm") + ")") : "（水底奇珍）") + "，估价 " + (c.value || 0) + " 点";
        }).join("\n");

    var blocks = [
      profileLines.join("\n"),
      worldContext && String(worldContext).trim()
        ? ("【已开启的世界书条目】\n" + String(worldContext).trim().slice(0, 1800))
        : "",
      "【当前垂钓实况】\n- 所在钓点：" + spotName + "（" + seasonName + "季）\n- 自己鱼篓里的渔获清单：\n" + catchText
    ].filter(Boolean);

    var sysPrompt = "你现在完全化身角色【" + charName + "】，正坐在「" + spotName + "」边悠闲垂钓。请严格依据你的 MBTI、星座、语言风格、性格特点、个人背景与开启的世界书设定，以第一人称写一段 45~100 字的「垂钓随笔 / 近况自述」：点评一下自己鱼篓里目前的收获（或吐槽空军），并顺口说说打算怎么处置这些鱼（比如卖了贴补家用、烤着下酒、或是挑一条最漂亮的送给对方）。不要带任何括号动作戏。";

    return {
      sysPrompt: sysPrompt,
      userPrompt: blocks.join("\n\n")
    };
  }

  async function generateCompanionFishingNote(ctx) {
    var worldContext = ctx.worldContext || "";
    if (!worldContext && typeof global.getWorldBookContext === "function") {
      try { worldContext = await global.getWorldBookContext(); } catch (_) {}
    }
    var built = buildCompanionFishingNotePrompt(Object.assign({}, ctx, { worldContext: worldContext }));
    return await new Promise(function (resolve, reject) {
      if (typeof global.sendToLLM !== "function") {
        reject(new Error("请先在设置中配置 API 接口"));
        return;
      }
      global.sendToLLM(
        [
          { role: "system", content: built.sysPrompt },
          { role: "user", content: built.userPrompt }
        ],
        null,
        function (reply) { resolve(String(reply || "").trim().slice(0, 220)); },
        function (err) { reject(new Error((err && err.message) || String(err || "生成名士垂钓近况失败"))); }
      );
    });
  }

  return {
    VAULT_KEY: VAULT_KEY,
    VAULT_SHARE_RATIO: VAULT_SHARE_RATIO,
    readVaultBalance: readVaultBalance,
    creditVaultThirtyPercent: creditVaultThirtyPercent,
    depositCatchToBackpack: depositCatchToBackpack,
    buildCompanionFishingNotePrompt: buildCompanionFishingNotePrompt,
    generateCompanionFishingNote: generateCompanionFishingNote
  };
});

