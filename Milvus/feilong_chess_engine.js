/**
 * Milvus/feilong_chess_engine.js
 * 《飞龙棋》独立模块化引擎（3人30格螺旋竞速 + 6类生态陷阱 + 5种萨满秘宝 + 非阻塞名士心理战）
 * 规范：
 *   - 0 Emoji（全矢量 SVG 与高 DPI Canvas 绘制）
 *   - 单列防遮挡移动端 HUD（han-minigame-mobile-hud）
 *   - 单人名士过滤与头像组件复用（han-avatar-delivery）
 *   - 纯规则状态机 FeilongRules 与 UI 组件 FeilongChessPage 分离，支持 Node 全量单测
 */
(function (root, factory) {
  var api = factory(root);
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.FeilongChessEngine = api;
  }
})(typeof window !== "undefined" ? window : globalThis, function (root) {
  "use strict";

  var PURE_MODE_STORAGE_KEY = "milvus_chess_arena_pure_mode";
  var FEILONG_CHARS_STORAGE_KEY = "milvus_feilong_char_ids";
  var FEILONG_STATS_KEY = "milvus_feilong_stats_v1";

  // =========================================================================
  // 1. 30 格螺旋地图定义（6列 x 5行，顺时针向心螺旋 0 -> 29）
  // =========================================================================
  var SPIRAL_COORDS = [
    // 外圈左列下->上 (0..4)
    { r: 4, c: 0 }, { r: 3, c: 0 }, { r: 2, c: 0 }, { r: 1, c: 0 }, { r: 0, c: 0 },
    // 外圈顶行左->右 (5..9)
    { r: 0, c: 1 }, { r: 0, c: 2 }, { r: 0, c: 3 }, { r: 0, c: 4 }, { r: 0, c: 5 },
    // 外圈右列上->下 (10..13)
    { r: 1, c: 5 }, { r: 2, c: 5 }, { r: 3, c: 5 }, { r: 4, c: 5 },
    // 外圈底行右->左 (14..17)
    { r: 4, c: 4 }, { r: 4, c: 3 }, { r: 4, c: 2 }, { r: 4, c: 1 },
    // 内圈左列下->上 (18..20)
    { r: 3, c: 1 }, { r: 2, c: 1 }, { r: 1, c: 1 },
    // 内圈顶行左->右 (21..23)
    { r: 1, c: 2 }, { r: 1, c: 3 }, { r: 1, c: 4 },
    // 内圈右列上->下 (24..25)
    { r: 2, c: 4 }, { r: 3, c: 4 },
    // 内圈底行右->左 (26..27)
    { r: 3, c: 3 }, { r: 3, c: 2 },
    // 核心直抵飞龙巢穴 (28..29)
    { r: 2, c: 2 }, { r: 2, c: 3 }
  ];

  var TILE_TYPES = {
    0: "start",
    3: "vine", 11: "vine", 22: "vine",
    6: "swamp", 15: "swamp", 25: "swamp",
    9: "voodoo", 18: "voodoo", 27: "voodoo",
    13: "miasma", 20: "miasma", 26: "miasma",
    8: "safe_camp", 16: "safe_camp", 23: "safe_camp",
    5: "supply_camp", 12: "supply_camp", 19: "supply_camp", 24: "supply_camp",
    29: "nest"
  };

  var TILE_META = {
    start: { label: "封印", short: "起", bg: "#EFE5D1", stroke: "#B59A72", text: "#6E5233" },
    plain: { label: "平原", short: "", bg: "#FAF5EB", stroke: "#D8C8B2", text: "#8C7A68" },
    vine: { label: "藤蔓", short: "藤", bg: "#DCECE2", stroke: "#5B9273", text: "#2F6649" },
    swamp: { label: "沼泽", short: "沼", bg: "#D7E6EE", stroke: "#4F7F99", text: "#2D5970" },
    voodoo: { label: "巫蛊", short: "蛊", bg: "#E7DCF0", stroke: "#7C589C", text: "#543473" },
    miasma: { label: "瘴气", short: "瘴", bg: "#F2D6D8", stroke: "#A8424A", text: "#84262E" },
    safe_camp: { label: "安全营", short: "营", bg: "#F4E5D2", stroke: "#B88450", text: "#825429" },
    supply_camp: { label: "补给营", short: "补", bg: "#F7EBCD", stroke: "#C4953A", text: "#85601A" },
    nest: { label: "飞龙巢穴", short: "龙", bg: "#F7DFB0", stroke: "#C47D22", text: "#8F4E0E" }
  };

  var ITEM_CATALOG = {
    armor: {
      id: "armor",
      name: "护甲",
      short: "甲",
      color: "#52718C",
      desc: "常驻抵御。可提前装备或受击自动触发，抵消下一次陷阱/瘴气伤害至多40点（单次破碎），且免疫沼泽丢道具。"
    },
    potion: {
      id: "potion",
      name: "伤药",
      short: "药",
      color: "#4B8666",
      desc: "主动使用，立刻回复 30 HP（不超过 100 上限）。"
    },
    nuo_power: {
      id: "nuo_power",
      name: "傩之力",
      short: "傩",
      color: "#B85334",
      desc: "自身或他人身处陷阱（含眩晕）或瘴气格时消耗，强行传送至前后3步内任意安全地面，并洗去眩晕/减速状态。"
    },
    revive_pill: {
      id: "revive_pill",
      name: "复生丹药",
      short: "丹",
      color: "#3F8E88",
      desc: "使任意阵亡角色在当前格完美复活，回复 50 HP，无后遗症。"
    },
    witch_blood: {
      id: "witch_blood",
      name: "巫血",
      short: "巫",
      color: "#8A3248",
      desc: "使任意阵亡角色原地满血（100 HP）复活，但永久烙下【巫血诅咒】：此后踩陷阱/瘴气伤害飙升至1.5倍。"
    }
  };

  var ITEM_POOL = ["armor", "armor", "potion", "potion", "nuo_power", "nuo_power", "revive_pill", "witch_blood"];

  function getTileType(pos) {
    return TILE_TYPES[pos] || "plain";
  }

  function isSafeGround(pos) {
    if (pos <= 0 || pos >= 29) return false;
    var t = getTileType(pos);
    return t === "plain" || t === "safe_camp" || t === "supply_camp";
  }

  function isHazardTile(pos) {
    var t = getTileType(pos);
    return t === "vine" || t === "swamp" || t === "voodoo" || t === "miasma";
  }

  function cloneState(state) {
    return {
      players: state.players.map(function (p) {
        return Object.assign({}, p, { items: p.items.slice() });
      }),
      turnIdx: state.turnIdx,
      round: state.round,
      status: state.status, // playing | won | all_dead
      winnerIdx: state.winnerIdx,
      lastDice: state.lastDice ? state.lastDice.slice() : null,
      lastRollSummary: state.lastRollSummary || "",
      logs: state.logs ? state.logs.slice(-24) : [],
      importantEvent: state.importantEvent || ""
    };
  }

  function randomItem() {
    return ITEM_POOL[Math.floor(Math.random() * ITEM_POOL.length)];
  }

  // =========================================================================
  // 2. 纯规则状态机 FeilongRules（0 DOM 依赖，支持 Node 单元测试）
  // =========================================================================
  var FeilongRules = (function () {
    function createInitialState(playerMetaList) {
      var defaults = [
        { name: "楼主", isHuman: true, ringColor: "#C45334" },
        { name: "名士甲", isHuman: false, ringColor: "#3E7C6B" },
        { name: "名士乙", isHuman: false, ringColor: "#4A658A" }
      ];
      var players = [];
      for (var i = 0; i < 3; i++) {
        var meta = (playerMetaList && playerMetaList[i]) || defaults[i];
        players.push({
          idx: i,
          id: meta.id || "slot_" + i,
          name: meta.name || defaults[i].name,
          isHuman: i === 0,
          ringColor: defaults[i].ringColor,
          hp: 100,
          maxHp: 100,
          pos: 0,
          dead: false,
          stunTurns: 0,
          slowed: false,
          armorEquipped: false,
          cursed: false,
          items: []
        });
      }
      return {
        players: players,
        turnIdx: 0,
        round: 1,
        status: "playing",
        winnerIdx: -1,
        lastDice: null,
        lastRollSummary: "三方齐聚第0格，掷3骰见6即可破封启程。",
        logs: ["【开局】三位弈客立于封印起点，率先抵达第29格【飞龙巢穴】者夺魁。"],
        importantEvent: ""
      };
    }

    function pushLog(state, text) {
      state.logs.push(text);
      if (state.logs.length > 30) state.logs = state.logs.slice(-30);
    }

    function checkAllDead(state) {
      return state.players.every(function (p) {
        return p.dead;
      });
    }

    function advanceTurn(state) {
      if (state.status !== "playing") return state;
      if (checkAllDead(state)) {
        state.status = "all_dead";
        state.winnerIdx = -1;
        pushLog(state, "【全员败北】三名角色尽数阵亡于秘境之中。");
        state.importantEvent = "全员败北";
        return state;
      }
      var nextIdx = state.turnIdx;
      for (var step = 1; step <= 3; step++) {
        var cand = (state.turnIdx + step) % 3;
        if (cand <= state.turnIdx && step === 1) state.round += 1;
        if (!state.players[cand].dead) {
          nextIdx = cand;
          break;
        }
      }
      if (nextIdx <= state.turnIdx) state.round += 1;
      state.turnIdx = nextIdx;
      return state;
    }

    function applyTrapDamage(actor, baseDmg, isSwamp) {
      var rawDmg = actor.cursed ? Math.round(baseDmg * 1.5) : baseDmg;
      var protectedByArmor = false;
      if (actor.armorEquipped) {
        actor.armorEquipped = false;
        protectedByArmor = true;
      } else {
        var armorIdx = actor.items.indexOf("armor");
        if (armorIdx >= 0) {
          actor.items.splice(armorIdx, 1);
          protectedByArmor = true;
        }
      }
      var finalDmg = protectedByArmor ? Math.max(0, rawDmg - 40) : rawDmg;
      actor.hp = Math.max(0, actor.hp - finalDmg);
      if (actor.hp === 0) {
        actor.dead = true;
        actor.stunTurns = 0;
        actor.slowed = false;
      }
      var droppedItem = null;
      if (isSwamp && !protectedByArmor && actor.items.length > 0) {
        var dropIdx = Math.floor(Math.random() * actor.items.length);
        droppedItem = actor.items.splice(dropIdx, 1)[0];
      }
      return {
        rawDmg: rawDmg,
        finalDmg: finalDmg,
        protectedByArmor: protectedByArmor,
        droppedItem: droppedItem
      };
    }

    function resolveLanding(state, actor, forcedSupplyItem) {
      var tile = getTileType(actor.pos);
      if (actor.pos >= 29) {
        actor.pos = 29;
        state.status = "won";
        state.winnerIdx = actor.idx;
        state.importantEvent = actor.name + "登顶飞龙巢穴";
        pushLog(state, "【夺魁】" + actor.name + "率先冲入第29格【飞龙巢穴】获胜！");
        return;
      }

      if (tile === "vine") {
        var vr = applyTrapDamage(actor, 10, false);
        if (!actor.dead) actor.slowed = true;
        var vText =
          actor.name +
          "踩中【藤蔓陷阱】扣" +
          vr.finalDmg +
          "血" +
          (vr.protectedByArmor ? "（护甲抵挡）" : "") +
          (actor.dead ? "，力竭阵亡！" : "，下回合步数减半。");
        pushLog(state, vText);
        state.importantEvent = actor.dead ? "阵亡" : "藤蔓缠足";
      } else if (tile === "swamp") {
        var sr = applyTrapDamage(actor, 20, true);
        var sText =
          actor.name +
          "陷入【沼泽陷阱】扣" +
          sr.finalDmg +
          "血" +
          (sr.protectedByArmor ? "（护甲抵挡免丢道具）" : "") +
          (sr.droppedItem ? "，遗失【" + ITEM_CATALOG[sr.droppedItem].name + "】" : "") +
          (actor.dead ? "，沉没阵亡！" : "。");
        pushLog(state, sText);
        state.importantEvent = actor.dead ? "阵亡" : "沼泽陷落";
      } else if (tile === "voodoo") {
        actor.stunTurns = 5;
        pushLog(state, actor.name + "误入【巫蛊陷阱】，陷入眩晕5回合！同格队友可耗30血救援。");
        state.importantEvent = "巫蛊眩晕";
      } else if (tile === "miasma") {
        var mr = applyTrapDamage(actor, 80, false);
        var mText =
          actor.name +
          "闯入【瘴气地带】" +
          (actor.cursed ? "（巫血诅咒1.5倍！）" : "") +
          "扣" +
          mr.finalDmg +
          "血" +
          (mr.protectedByArmor ? "（护甲抵40伤）" : "") +
          (actor.dead ? "，当场毒发阵亡！" : "，侥幸生还！");
        pushLog(state, mText);
        state.importantEvent = actor.dead ? "瘴气瞬杀" : "瘴气重创";
      } else if (tile === "safe_camp") {
        var before = actor.hp;
        actor.hp = Math.min(actor.maxHp, actor.hp + 10);
        pushLog(state, actor.name + "抵达【安全营地】，休整回复" + (actor.hp - before) + "血。");
      } else if (tile === "supply_camp") {
        var gain = forcedSupplyItem || randomItem();
        if (actor.items.length < 6) {
          actor.items.push(gain);
          pushLog(state, actor.name + "在【补给营地】搜得秘宝【" + ITEM_CATALOG[gain].name + "】。");
          state.importantEvent = "获得" + ITEM_CATALOG[gain].name;
        } else {
          pushLog(state, actor.name + "在【补给营地】发现【" + ITEM_CATALOG[gain].name + "】，但背包已满。");
        }
      }
    }

    // 掷骰并执行主行动（支持测试传入 forcedDice 数组与 forcedSupplyItem）
    function performRollAndMove(state, forcedDice, forcedSupplyItem) {
      if (!state || state.status !== "playing") return state;
      var next = cloneState(state);
      next.importantEvent = "";
      var actor = next.players[next.turnIdx];
      if (!actor || actor.dead) {
        return advanceTurn(next);
      }

      // 眩晕状态：无法掷骰，减少1回合眩晕后交棒
      if (actor.stunTurns > 0) {
        actor.stunTurns -= 1;
        next.lastDice = null;
        next.lastRollSummary = actor.name + "深陷巫蛊眩晕，本回合跳过（剩余" + actor.stunTurns + "回合）。";
        pushLog(next, next.lastRollSummary);
        return advanceTurn(next);
      }

      // 起跑破封（方案 B）：第 0 格投 3 骰，见 6 进第 1 格
      if (actor.pos === 0) {
        var d3 =
          Array.isArray(forcedDice) && forcedDice.length === 3
            ? forcedDice.slice()
            : [
                Math.floor(Math.random() * 6) + 1,
                Math.floor(Math.random() * 6) + 1,
                Math.floor(Math.random() * 6) + 1
              ];
        next.lastDice = d3;
        var broke = d3.indexOf(6) >= 0;
        if (broke) {
          actor.pos = 1;
          next.lastRollSummary = actor.name + "掷出 [" + d3.join("·") + "]，见六破封，踏入第1格！";
          next.importantEvent = "破封启程";
        } else {
          next.lastRollSummary = actor.name + "掷出 [" + d3.join("·") + "]，未见六点，暂留封印起点。";
        }
        pushLog(next, next.lastRollSummary);
        return advanceTurn(next);
      }

      // 正常行进：投 1 骰
      var roll =
        Array.isArray(forcedDice) && forcedDice.length >= 1
          ? forcedDice[0]
          : Math.floor(Math.random() * 6) + 1;
      next.lastDice = [roll];
      var steps = actor.slowed ? Math.ceil(roll / 2) : roll;
      var wasSlowed = actor.slowed;
      actor.slowed = false;

      var prevPos = actor.pos;
      actor.pos = Math.min(29, actor.pos + steps);
      next.lastRollSummary =
        actor.name +
        "掷出 " +
        roll +
        " 点" +
        (wasSlowed ? "（藤蔓减半走" + steps + "步）" : "") +
        "，从第" +
        prevPos +
        "格进至第" +
        actor.pos +
        "格。";
      pushLog(next, next.lastRollSummary);

      resolveLanding(next, actor, forcedSupplyItem);
      if (next.status === "playing") {
        advanceTurn(next);
      }
      return next;
    }

    // 获取【傩之力】对指定目标的可传送安全格（前后 3 步内平原/营地）
    function getNuoSafeTargets(state, targetIdx) {
      var target = state && state.players && state.players[targetIdx];
      if (!target || target.dead) return [];
      if (!isHazardTile(target.pos) && target.stunTurns <= 0) return [];
      var list = [];
      for (var p = Math.max(1, target.pos - 3); p <= Math.min(28, target.pos + 3); p++) {
        if (p !== target.pos && isSafeGround(p)) {
          list.push(p);
        }
      }
      return list;
    }

    // 使用萨满道具（不消耗本回合掷骰权，允许先吃药/套甲/救人再掷骰）
    function useItem(state, itemId, targetIdx, destPos) {
      if (!state || state.status !== "playing") return state;
      var next = cloneState(state);
      var actor = next.players[next.turnIdx];
      if (!actor || actor.dead) return state;

      // 眩晕时仅允许使用【傩之力】自救脱困，禁止使用常规道具
      if (actor.stunTurns > 0 && itemId !== "nuo_power") return state;

      var idxInBag = actor.items.indexOf(itemId);
      if (idxInBag < 0) return state;

      if (itemId === "armor") {
        if (actor.armorEquipped) return state;
        actor.items.splice(idxInBag, 1);
        actor.armorEquipped = true;
        next.importantEvent = "披挂护甲";
        pushLog(next, actor.name + "提前披挂【护甲】，可抵御下一次至多40点陷阱/瘴气伤害。");
        return next;
      }

      if (itemId === "potion") {
        if (actor.hp >= actor.maxHp) return state;
        actor.items.splice(idxInBag, 1);
        var beforeHp = actor.hp;
        actor.hp = Math.min(actor.maxHp, actor.hp + 30);
        next.importantEvent = "服药回血";
        pushLog(next, actor.name + "服下【伤药】，回复" + (actor.hp - beforeHp) + "血（当前" + actor.hp + "HP）。");
        return next;
      }

      if (itemId === "nuo_power") {
        var tIdx = typeof targetIdx === "number" ? targetIdx : actor.idx;
        var target = next.players[tIdx];
        if (!target || target.dead) return state;
        var validTiles = getNuoSafeTargets(next, tIdx);
        if (validTiles.indexOf(destPos) < 0) return state;
        actor.items.splice(idxInBag, 1);
        target.pos = destPos;
        target.stunTurns = 0;
        target.slowed = false;
        next.importantEvent = "傩之力脱困";
        pushLog(next, actor.name + "催动【傩之力】，将" + target.name + "传送至第" + destPos + "格安全地面并洗去负面状态！");
        return next;
      }

      if (itemId === "revive_pill" || itemId === "witch_blood") {
        var rTarget = next.players[targetIdx];
        if (!rTarget || !rTarget.dead) return state;
        actor.items.splice(idxInBag, 1);
        rTarget.dead = false;
        rTarget.stunTurns = 0;
        rTarget.slowed = false;
        if (itemId === "revive_pill") {
          rTarget.hp = 50;
          next.importantEvent = "复生丹救人";
          pushLog(next, actor.name + "施用【复生丹药】，令" + rTarget.name + "于第" + rTarget.pos + "格完美复活（50 HP）！");
        } else {
          rTarget.hp = 100;
          rTarget.cursed = true;
          next.importantEvent = "巫血满血复生";
          pushLog(next, actor.name + "灌注【巫血】，令" + rTarget.name + "满血复活，但永久烙下【巫血诅咒】（陷阱伤害1.5倍）！");
        }
        return next;
      }

      return state;
    }

    // 同格队友消耗 30 HP 解除巫蛊眩晕
    function rescueStunnedTeammate(state, targetIdx) {
      if (!state || state.status !== "playing") return state;
      var next = cloneState(state);
      var actor = next.players[next.turnIdx];
      var target = next.players[targetIdx];
      if (!actor || !target || actor.dead || target.dead || actor.idx === target.idx) return state;
      if (actor.stunTurns > 0) return state;
      if (actor.pos !== target.pos || target.stunTurns <= 0) return state;
      if (actor.hp <= 30) return state; // 至少留1血防自杀

      actor.hp -= 30;
      target.stunTurns = 0;
      next.importantEvent = "舍血解蛊";
      pushLog(next, actor.name + "消耗30 HP，为同格的" + target.name + "强行解除巫蛊眩晕！");
      return next;
    }

    // AI 名士完整回合（先智能用道具/救援，再掷骰移动）
    function runAiFullTurn(state) {
      if (!state || state.status !== "playing") return state;
      var cur = cloneState(state);
      var actor = cur.players[cur.turnIdx];
      if (!actor || actor.isHuman) return cur;

      // 1. 若自己眩晕且持有傩之力，优先自救传送至最靠前的安全格
      if (actor.stunTurns > 0 && actor.items.indexOf("nuo_power") >= 0) {
        var selfSafe = getNuoSafeTargets(cur, actor.idx);
        if (selfSafe.length > 0) {
          cur = useItem(cur, "nuo_power", actor.idx, selfSafe[selfSafe.length - 1]);
          actor = cur.players[cur.turnIdx];
        }
      }

      if (actor.stunTurns === 0 && !actor.dead) {
        // 2. 血量 <= 55 且有伤药，先回血
        if (actor.hp <= 55 && actor.items.indexOf("potion") >= 0) {
          cur = useItem(cur, "potion", actor.idx);
          actor = cur.players[cur.turnIdx];
        }
        // 3. 前方 6 格有瘴气或沼泽，且未装备护甲但背包有护甲，先披甲
        if (!actor.armorEquipped && actor.items.indexOf("armor") >= 0) {
          var dangerAhead = false;
          for (var p = actor.pos + 1; p <= Math.min(28, actor.pos + 6); p++) {
            var t = getTileType(p);
            if (t === "miasma" || t === "swamp") dangerAhead = true;
          }
          if (dangerAhead) {
            cur = useItem(cur, "armor", actor.idx);
            actor = cur.players[cur.turnIdx];
          }
        }
        // 4. 若同格有眩晕队友且自己血量 >= 65，按 60% 概率仗义相救
        if (actor.hp >= 65) {
          var stunnedSame = cur.players.find(function (other) {
            return other.idx !== actor.idx && !other.dead && other.pos === actor.pos && other.stunTurns > 0;
          });
          if (stunnedSame && Math.random() < 0.6) {
            cur = rescueStunnedTeammate(cur, stunnedSame.idx);
            actor = cur.players[cur.turnIdx];
          }
        }
        // 5. 若有阵亡队友且持有巫血/复生丹，按 45% 概率施救制造戏剧性
        var deadOther = cur.players.find(function (other) {
          return other.idx !== actor.idx && other.dead;
        });
        if (deadOther && Math.random() < 0.45) {
          if (actor.items.indexOf("witch_blood") >= 0) {
            cur = useItem(cur, "witch_blood", deadOther.idx);
          } else if (actor.items.indexOf("revive_pill") >= 0) {
            cur = useItem(cur, "revive_pill", deadOther.idx);
          }
        }
      }

      // 6. 执行掷骰与移动
      return performRollAndMove(cur);
    }

    return {
      SPIRAL_COORDS: SPIRAL_COORDS,
      TILE_TYPES: TILE_TYPES,
      TILE_META: TILE_META,
      ITEM_CATALOG: ITEM_CATALOG,
      getTileType: getTileType,
      isSafeGround: isSafeGround,
      isHazardTile: isHazardTile,
      createInitialState: createInitialState,
      performRollAndMove: performRollAndMove,
      getNuoSafeTargets: getNuoSafeTargets,
      useItem: useItem,
      rescueStunnedTeammate: rescueStunnedTeammate,
      runAiFullTurn: runAiFullTurn
    };
  })();

  // =========================================================================
  // 3. 工具函数：名士过滤（han-avatar-delivery）与音效
  // =========================================================================
  function isValidSingleCharacter(c) {
    if (!c || typeof c !== "object") return false;
    var rawName = c.name || (c.profile && c.profile.name) || "";
    var n = String(rawName).trim();
    if (!n || n === "未知角色" || n === "未知" || n === "?" || n === "传讯名士") return false;
    var id = String(c.id == null ? "" : c.id).trim();
    if (!id) return false;
    if (
      c.isGroup ||
      c.type === "group" ||
      c.type === "decor" ||
      c.type === "moments" ||
      c.type === "system" ||
      id.indexOf("group") === 0 ||
      id.indexOf("style_") === 0 ||
      id === "moments_data" ||
      Array.isArray(c.members) ||
      (c.profile && Array.isArray(c.profile.members))
    ) {
      return false;
    }
    return true;
  }

  function loadXiuyiAvatarMap() {
    try {
      return JSON.parse(localStorage.getItem("绣衣楼头像") || "{}");
    } catch (_) {
      return {};
    }
  }

  function playSfx(type, muted) {
    if (muted) return;
    try {
      var AudioCtx = root.AudioContext || root.webkitAudioContext;
      if (!AudioCtx) return;
      if (!root._feilongAudioCtx) root._feilongAudioCtx = new AudioCtx();
      var ctx = root._feilongAudioCtx;
      if (ctx.state === "suspended") ctx.resume();
      var now = ctx.currentTime;
      var osc = ctx.createOscillator();
      var gain = ctx.createGain();
      if (type === "dice") {
        osc.type = "triangle";
        osc.frequency.setValueAtTime(520, now);
        osc.frequency.exponentialRampToValueAtTime(240, now + 0.09);
        gain.gain.setValueAtTime(0.16, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
      } else if (type === "trap") {
        osc.type = "sawtooth";
        osc.frequency.setValueAtTime(200, now);
        osc.frequency.exponentialRampToValueAtTime(95, now + 0.22);
        gain.gain.setValueAtTime(0.15, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      } else {
        osc.type = "sine";
        osc.frequency.setValueAtTime(660, now);
        osc.frequency.exponentialRampToValueAtTime(880, now + 0.14);
        gain.gain.setValueAtTime(0.16, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
      }
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.24);
    } catch (_) {}
  }

  // =========================================================================
  // 4. 手绘矢量 SVG 图标（0 Emoji）
  // =========================================================================
  function FlIcon(props) {
    var React = root.React;
    var size = props.size || 15;
    var color = props.color || "currentColor";
    var base = {
      width: size,
      height: size,
      viewBox: "0 0 24 24",
      fill: "none",
      stroke: color,
      strokeWidth: 1.9,
      strokeLinecap: "round",
      strokeLinejoin: "round",
      style: { flexShrink: 0, display: "block" }
    };
    switch (props.name) {
      case "back":
        return React.createElement("svg", base, React.createElement("path", { d: "M15 18l-6-6 6-6" }));
      case "book":
        return React.createElement(
          "svg",
          base,
          React.createElement("path", { d: "M4 19.5A2.5 2.5 0 0 1 6.5 17H20" }),
          React.createElement("path", { d: "M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" })
        );
      case "dice":
        return React.createElement(
          "svg",
          base,
          React.createElement("rect", { x: "4", y: "4", width: "16", height: "16", rx: "3" }),
          React.createElement("circle", { cx: "9", cy: "9", r: "1.2", fill: color }),
          React.createElement("circle", { cx: "15", cy: "15", r: "1.2", fill: color }),
          React.createElement("circle", { cx: "12", cy: "12", r: "1.2", fill: color })
        );
      case "users":
        return React.createElement(
          "svg",
          base,
          React.createElement("circle", { cx: "9", cy: "8", r: "3.2" }),
          React.createElement("path", { d: "M3 19a6 6 0 0 1 12 0" }),
          React.createElement("circle", { cx: "17", cy: "9", r: "2.5" }),
          React.createElement("path", { d: "M16 19h5a4 4 0 0 0-4-4" })
        );
      case "refresh":
        return React.createElement(
          "svg",
          base,
          React.createElement("path", { d: "M21 12a9 9 0 1 1-2.64-6.36" }),
          React.createElement("polyline", { points: "21 3 21 9 15 9" })
        );
      case "close":
        return React.createElement(
          "svg",
          base,
          React.createElement("line", { x1: "18", y1: "6", x2: "6", y2: "18" }),
          React.createElement("line", { x1: "6", y1: "6", x2: "18", y2: "18" })
        );
      case "soundOn":
        return React.createElement(
          "svg",
          base,
          React.createElement("polygon", { points: "11 5 6 9 2 9 2 15 6 15 11 19 11 5" }),
          React.createElement("path", { d: "M15.5 8.5a5 5 0 0 1 0 7" })
        );
      case "soundOff":
        return React.createElement(
          "svg",
          base,
          React.createElement("polygon", { points: "11 5 6 9 2 9 2 15 6 15 11 19 11 5" }),
          React.createElement("line", { x1: "22", y1: "9", x2: "16", y2: "15" }),
          React.createElement("line", { x1: "16", y1: "9", x2: "22", y2: "15" })
        );
      case "coin":
        return React.createElement(
          "svg",
          base,
          React.createElement("circle", { cx: "12", cy: "12", r: "9" }),
          React.createElement("rect", { x: "9", y: "9", width: "6", height: "6", rx: "0.8" })
        );
      default:
        return React.createElement("svg", base, React.createElement("circle", { cx: "12", cy: "12", r: "8" }));
    }
  }

  // =========================================================================
  // 5. 高 DPI 6x5 螺旋路径 Canvas 渲染器
  // =========================================================================
  function renderSpiralCanvas(canvas, state, nuoHighlightTiles) {
    if (!canvas || !state) return;
    var dpr = Math.min(root.devicePixelRatio || 1, 2.5);
    var cssW = canvas.clientWidth || 350;
    var cssH = canvas.clientHeight || 292;
    if (canvas.width !== Math.round(cssW * dpr) || canvas.height !== Math.round(cssH * dpr)) {
      canvas.width = Math.round(cssW * dpr);
      canvas.height = Math.round(cssH * dpr);
    }

    var ctx = canvas.getContext("2d");
    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, cssW, cssH);

    // 宣纸古卷背景
    var bg = ctx.createLinearGradient(0, 0, cssW, cssH);
    bg.addColorStop(0, "#FBF7EF");
    bg.addColorStop(1, "#F1E7D8");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, cssW, cssH);

    var pad = 8;
    var cols = 6;
    var rows = 5;
    var cellW = (cssW - pad * 2) / cols;
    var cellH = (cssH - pad * 2) / rows;
    var cell = Math.min(cellW, cellH);
    var ox = (cssW - cell * cols) / 2;
    var oy = (cssH - cell * rows) / 2;

    // 1. 绘制 30 个螺旋格子
    for (var i = 0; i < 30; i++) {
      var pt = SPIRAL_COORDS[i];
      var x = ox + pt.c * cell;
      var y = oy + pt.r * cell;
      var tType = getTileType(i);
      var meta = TILE_META[tType] || TILE_META.plain;
      var isNuoTarget = Array.isArray(nuoHighlightTiles) && nuoHighlightTiles.indexOf(i) >= 0;

      ctx.fillStyle = isNuoTarget ? "#FFF0CC" : meta.bg;
      ctx.beginPath();
      ctx.roundRect ? ctx.roundRect(x + 2, y + 2, cell - 4, cell - 4, 7) : ctx.rect(x + 2, y + 2, cell - 4, cell - 4);
      ctx.fill();

      ctx.strokeStyle = isNuoTarget ? "#D6772E" : meta.stroke;
      ctx.lineWidth = isNuoTarget ? 2.4 : i === 29 ? 2 : 1.1;
      ctx.stroke();

      // 左上角格号
      ctx.fillStyle = meta.text;
      ctx.font = "600 " + Math.max(8, Math.round(cell * 0.19)) + "px sans-serif";
      ctx.textAlign = "left";
      ctx.textBaseline = "top";
      ctx.fillText(String(i), x + 5, y + 4);

      // 右下角地形简称
      if (meta.short) {
        ctx.fillStyle = meta.text;
        ctx.font = "bold " + Math.max(10, Math.round(cell * 0.27)) + 'px "GuanKiapTsingKhai", serif';
        ctx.textAlign = "right";
        ctx.textBaseline = "bottom";
        ctx.fillText(meta.short, x + cell - 5, y + cell - 4);
      }
    }

    // 2. 螺旋方向柔和连线
    ctx.strokeStyle = "rgba(154, 122, 86, 0.28)";
    ctx.lineWidth = 1.4;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    for (var j = 0; j < 30; j++) {
      var p1 = SPIRAL_COORDS[j];
      var cx = ox + (p1.c + 0.5) * cell;
      var cy = oy + (p1.r + 0.5) * cell;
      if (j === 0) ctx.moveTo(cx, cy);
      else ctx.lineTo(cx, cy);
    }
    ctx.stroke();
    ctx.setLineDash([]);

    // 3. 绘制 3 位角色棋子（同格自动三角错位防遮挡）
    var byPos = {};
    state.players.forEach(function (pl) {
      if (!byPos[pl.pos]) byPos[pl.pos] = [];
      byPos[pl.pos].push(pl);
    });

    Object.keys(byPos).forEach(function (posKey) {
      var group = byPos[posKey];
      var coord = SPIRAL_COORDS[parseInt(posKey, 10)];
      if (!coord) return;
      var baseX = ox + (coord.c + 0.5) * cell;
      var baseY = oy + (coord.r + 0.5) * cell;
      var offsets =
        group.length === 1
          ? [[0, 0]]
          : group.length === 2
            ? [[-cell * 0.18, -cell * 0.08], [cell * 0.18, cell * 0.1]]
            : [[0, -cell * 0.18], [-cell * 0.2, cell * 0.14], [cell * 0.2, cell * 0.14]];

      var pRad = group.length === 1 ? cell * 0.26 : cell * 0.2;
      group.forEach(function (pl, idx) {
        var px = baseX + offsets[idx][0];
        var py = baseY + offsets[idx][1];
        var isCurrent = state.status === "playing" && state.turnIdx === pl.idx;

        ctx.save();
        if (pl.dead) ctx.globalAlpha = 0.45;
        ctx.shadowColor = isCurrent ? "rgba(196, 83, 52, 0.55)" : "rgba(40, 30, 20, 0.28)";
        ctx.shadowBlur = isCurrent ? 8 : 3;

        ctx.fillStyle = pl.dead ? "#7A746E" : pl.ringColor;
        ctx.beginPath();
        ctx.arc(px, py, pRad, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = isCurrent ? "#FFE08A" : "#FFFBF4";
        ctx.lineWidth = isCurrent ? 2.2 : 1.4;
        ctx.stroke();

        ctx.fillStyle = "#FFF";
        ctx.font = "bold " + Math.max(9, Math.round(pRad * 1.05)) + 'px "GuanKiapTsingKhai", serif';
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(pl.dead ? "亡" : pl.name.slice(0, 1), px, py + 0.5);

        // 眩晕或护甲微标
        if (!pl.dead && (pl.stunTurns > 0 || pl.armorEquipped || pl.cursed)) {
          ctx.fillStyle = pl.stunTurns > 0 ? "#6C4696" : pl.cursed ? "#9C263B" : "#3E6B8A";
          ctx.beginPath();
          ctx.arc(px + pRad * 0.72, py - pRad * 0.72, pRad * 0.36, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      });
    });

    ctx.restore();
  }

  // =========================================================================
  // 6. 主页面 React 组件：FeilongChessPage
  // =========================================================================
  function FeilongChessPage(props) {
    var React = root.React;
    var onBack = props.onBack;
    var useState = React.useState;
    var useEffect = React.useEffect;
    var useRef = React.useRef;
    var useMemo = React.useMemo;
    var useCallback = React.useCallback;

    var _availableChars = useState([]);
    var availableChars = _availableChars[0];
    var setAvailableChars = _availableChars[1];

    var _selectedChars = useState([]); // 2 位参战名士
    var selectedChars = _selectedChars[0];
    var setSelectedChars = _selectedChars[1];

    var _state = useState(function () {
      return FeilongRules.createInitialState();
    });
    var state = _state[0];
    var setState = _state[1];

    var _pureMode = useState(function () {
      try {
        return localStorage.getItem(PURE_MODE_STORAGE_KEY) === "1";
      } catch (_) {
        return false;
      }
    });
    var pureMode = _pureMode[0];
    var setPureMode = _pureMode[1];
    var pureModeRef = useRef(pureMode);
    pureModeRef.current = pureMode;

    var _muted = useState(false);
    var muted = _muted[0];
    var setMuted = _muted[1];

    var _banter = useState(null); // { name, text }
    var banter = _banter[0];
    var setBanter = _banter[1];

    var _earnedCoins = useState(0);
    var earnedCoins = _earnedCoins[0];
    var setEarnedCoins = _earnedCoins[1];

    // 道具交互态：选傩之力安全格 或 选复活/傩之力目标
    var _nuoMode = useState(null); // { targetIdx, validTiles: number[] }
    var nuoMode = _nuoMode[0];
    var setNuoMode = _nuoMode[1];

    var _targetModal = useState(null); // { itemId, title, candidates: player[] }
    var targetModal = _targetModal[0];
    var setTargetModal = _targetModal[1];

    var _showRules = useState(false);
    var showRules = _showRules[0];
    var setShowRules = _showRules[1];

    var _showCharPicker = useState(false);
    var showCharPicker = _showCharPicker[0];
    var setShowCharPicker = _showCharPicker[1];

    var canvasRef = useRef(null);
    var aiTimerRef = useRef(null);
    var epochRef = useRef(1);
    var awardedEpochRef = useRef(0);
    var xiuyiMap = useMemo(loadXiuyiAvatarMap, []);

    var buildNewMatch = useCallback(function (charsPair) {
      if (aiTimerRef.current) clearTimeout(aiTimerRef.current);
      epochRef.current += 1;
      var c1 = charsPair && charsPair[0];
      var c2 = charsPair && charsPair[1];
      var meta = [
        { id: "player", name: "楼主", isHuman: true },
        { id: (c1 && c1.id) || "ai_1", name: (c1 && c1.name) || "名士甲", isHuman: false },
        { id: (c2 && c2.id) || "ai_2", name: (c2 && c2.name) || "名士乙", isHuman: false }
      ];
      setNuoMode(null);
      setTargetModal(null);
      setEarnedCoins(0);
      setBanter(null);
      setState(FeilongRules.createInitialState(meta));
    }, []);

    // 1. 加载单人名士列表并初始化 2 位同场名士
    useEffect(function () {
      var alive = true;
      (async function () {
        try {
          var raw = [];
          if (root.chatCharacterStore && typeof root.chatCharacterStore.getAll === "function") {
            raw = await root.chatCharacterStore.getAll();
          } else {
            raw = JSON.parse(localStorage.getItem("t8_chat_list") || "[]");
          }
          var valid = (raw || []).filter(isValidSingleCharacter);
          if (!alive) return;
          setAvailableChars(valid);

          var picked = [];
          try {
            var savedIds = JSON.parse(localStorage.getItem(FEILONG_CHARS_STORAGE_KEY) || "[]");
            if (Array.isArray(savedIds)) {
              savedIds.forEach(function (sid) {
                var f = valid.find(function (c) {
                  return String(c.id) === String(sid);
                });
                if (f && picked.length < 2) picked.push(f);
              });
            }
          } catch (_) {}
          for (var i = 0; i < valid.length && picked.length < 2; i++) {
            if (picked.indexOf(valid[i]) < 0) picked.push(valid[i]);
          }
          setSelectedChars(picked);
          buildNewMatch(picked);
        } catch (err) {
          console.error("加载飞龙棋名士失败:", err);
        }
      })();
      return function () {
        alive = false;
        if (aiTimerRef.current) clearTimeout(aiTimerRef.current);
      };
    }, [buildNewMatch]);

    // 2. 重绘螺旋 Canvas
    useEffect(function () {
      renderSpiralCanvas(canvasRef.current, state, nuoMode && nuoMode.validTiles);
    }, [state, nuoMode]);

    useEffect(function () {
      var onResize = function () {
        renderSpiralCanvas(canvasRef.current, state, nuoMode && nuoMode.validTiles);
      };
      root.addEventListener && root.addEventListener("resize", onResize);
      return function () {
        root.removeEventListener && root.removeEventListener("resize", onResize);
      };
    }, [state, nuoMode]);

    // 3. 触发非阻塞名士心理战气泡（纯净模式完全静默）
    var triggerBanter = useCallback(
      function (speakerChar, eventSummary, epochAtCall) {
        if (pureModeRef.current || !speakerChar) return;
        var fallbacks = [
          "这萨满秘境步步惊心，瘴气地带可莫要无甲硬闯。",
          "刚过藤蔓又见巫蛊，楼主手里可留着傩之力防身？",
          "若真不幸倒在秘境里……哼，我手里这瓶巫血可是满血复活呢。"
        ];
        if (typeof root.sendToLLM !== "function") {
          setBanter({ name: speakerChar.name, text: fallbacks[Math.floor(Math.random() * fallbacks.length)] });
          return;
        }
        var profile = speakerChar.profile || {};
        var sysPrompt =
          "你正在扮演【" +
          speakerChar.name +
          "】，与楼主及另一名同伴同场玩《飞龙棋》（3人30格螺旋秘境竞速，有藤蔓/沼泽/巫蛊/瘴气和萨满秘宝）。\n" +
          "性格：" +
          (profile.personality || "机敏") +
          "，口吻：" +
          (profile.style || "古风自然") +
          "。\n当前战况：" +
          eventSummary +
          "\n请说一句20~45字契合人设的打趣或心理战台词，直接输出台词。";
        root.sendToLLM(
          [{ role: "system", content: sysPrompt }, { role: "user", content: "请发表一句当下感想：" }],
          null,
          function (reply) {
            if (epochAtCall !== epochRef.current || pureModeRef.current) return;
            var clean = (reply || "").trim();
            if (clean) setBanter({ name: speakerChar.name, text: clean });
          },
          function () {
            if (epochAtCall !== epochRef.current || pureModeRef.current) return;
            setBanter({ name: speakerChar.name, text: fallbacks[Math.floor(Math.random() * fallbacks.length)] });
          }
        );
      },
      []
    );

    // 4. 自动推进 AI 名士回合
    useEffect(function () {
      if (state.status !== "playing") return;
      var curPlayer = state.players[state.turnIdx];
      if (!curPlayer || curPlayer.isHuman) return;

      var epochNow = epochRef.current;
      aiTimerRef.current = setTimeout(function () {
        if (epochNow !== epochRef.current) return;
        var nextState = FeilongRules.runAiFullTurn(state);
        setState(nextState);
        var evt = nextState.importantEvent || "";
        if (evt.indexOf("瘴气") >= 0 || evt.indexOf("阵亡") >= 0 || evt.indexOf("巫蛊") >= 0) {
          playSfx("trap", muted);
        } else {
          playSfx("dice", muted);
        }
        if (evt && selectedChars[curPlayer.idx - 1]) {
          triggerBanter(selectedChars[curPlayer.idx - 1], nextState.lastRollSummary + " " + evt, epochNow);
        }
      }, 680);

      return function () {
        if (aiTimerRef.current) clearTimeout(aiTimerRef.current);
      };
    }, [state, muted, selectedChars, triggerBanter]);

    // 5. 终局幂等金库结算
    useEffect(function () {
      if (state.status === "playing") return;
      if (awardedEpochRef.current === epochRef.current) return;
      awardedEpochRef.current = epochRef.current;

      var coins = state.status === "won" && state.winnerIdx === 0 ? 30 : state.status === "won" ? 5 : 3;
      setEarnedCoins(coins);
      playSfx(state.status === "won" && state.winnerIdx === 0 ? "win" : "trap", muted);

      try {
        var rawCoins = localStorage.getItem("farm_coins");
        var cur = rawCoins !== null && rawCoins !== "" && !isNaN(parseInt(rawCoins, 10)) ? parseInt(rawCoins, 10) : 500;
        localStorage.setItem("farm_coins", String(cur + coins));
        if (typeof root.addTransactionRecord === "function") {
          var outcome =
            state.status === "all_dead"
              ? "全员败北"
              : state.winnerIdx === 0
                ? "登顶飞龙巢穴"
                : state.players[state.winnerIdx].name + "率先登顶";
          root.addTransactionRecord(
            "income",
            coins,
            "棋逢对手 · 飞龙棋（第" + state.round + "轮收官 · " + outcome + "）"
          );
        } else {
          root.dispatchEvent && root.dispatchEvent(new Event("walletTransactionsUpdated"));
        }
        root.dispatchEvent && root.dispatchEvent(new Event("storage"));
        var st = JSON.parse(localStorage.getItem(FEILONG_STATS_KEY) || "{}");
        st.played = (st.played || 0) + 1;
        if (state.status === "won" && state.winnerIdx === 0) st.win = (st.win || 0) + 1;
        localStorage.setItem(FEILONG_STATS_KEY, JSON.stringify(st));
      } catch (_) {}
    }, [state, muted]);

    var human = state.players[0];
    var isHumanTurn = state.status === "playing" && state.turnIdx === 0;

    // 玩家点击掷骰（或跳过眩晕）
    var handleHumanRoll = function () {
      if (!isHumanTurn) return;
      setNuoMode(null);
      var nextState = FeilongRules.performRollAndMove(state);
      setState(nextState);
      var evt = nextState.importantEvent || "";
      playSfx(evt.indexOf("瘴气") >= 0 || evt.indexOf("阵亡") >= 0 || evt.indexOf("巫蛊") >= 0 ? "trap" : "dice", muted);
    };

    // 玩家点击背包道具
    var handleClickItem = function (itemId) {
      if (!isHumanTurn) return;
      if (human.stunTurns > 0 && itemId !== "nuo_power") return;

      if (itemId === "armor" || itemId === "potion") {
        var next1 = FeilongRules.useItem(state, itemId, 0);
        if (next1 !== state) {
          setState(next1);
          playSfx("win", muted);
        }
        return;
      }

      if (itemId === "nuo_power") {
        // 找出所有处于陷阱/瘴气/眩晕中的存活角色
        var trapped = state.players.filter(function (p) {
          return !p.dead && FeilongRules.getNuoSafeTargets(state, p.idx).length > 0;
        });
        if (!trapped.length) return;
        if (trapped.length === 1) {
          setNuoMode({
            targetIdx: trapped[0].idx,
            validTiles: FeilongRules.getNuoSafeTargets(state, trapped[0].idx)
          });
        } else {
          setTargetModal({ itemId: "nuo_power", title: "选择【傩之力】解救目标", candidates: trapped });
        }
        return;
      }

      if (itemId === "revive_pill" || itemId === "witch_blood") {
        var deads = state.players.filter(function (p) {
          return p.dead;
        });
        if (!deads.length) return;
        if (deads.length === 1) {
          var nextR = FeilongRules.useItem(state, itemId, deads[0].idx);
          if (nextR !== state) {
            setState(nextR);
            playSfx("win", muted);
          }
        } else {
          setTargetModal({
            itemId: itemId,
            title: "选择【" + ITEM_CATALOG[itemId].name + "】复活目标",
            candidates: deads
          });
        }
      }
    };

    // 玩家在螺旋棋盘点击安全格完成【傩之力】传送
    var handleCanvasClick = function (e) {
      if (!nuoMode || !isHumanTurn) return;
      var canvas = canvasRef.current;
      if (!canvas) return;
      var rect = canvas.getBoundingClientRect();
      var pad = 8;
      var cell = Math.min((rect.width - pad * 2) / 6, (rect.height - pad * 2) / 5);
      var ox = (rect.width - cell * 6) / 2;
      var oy = (rect.height - cell * 5) / 2;
      var col = Math.floor((e.clientX - rect.left - ox) / cell);
      var row = Math.floor((e.clientY - rect.top - oy) / cell);
      var hitPos = SPIRAL_COORDS.findIndex(function (pt) {
        return pt.r === row && pt.c === col;
      });
      if (hitPos >= 0 && nuoMode.validTiles.indexOf(hitPos) >= 0) {
        var next = FeilongRules.useItem(state, "nuo_power", nuoMode.targetIdx, hitPos);
        setNuoMode(null);
        setState(next);
        playSfx("win", muted);
      }
    };

    // 检查同格是否有可耗 30 HP 救援的眩晕队友
    var sameTileStunned = isHumanTurn && !human.dead && human.stunTurns === 0 && human.hp > 30
      ? state.players.find(function (p) {
          return p.idx !== 0 && !p.dead && p.pos === human.pos && p.stunTurns > 0;
        })
      : null;

    var togglePure = function () {
      setPureMode(function (prev) {
        var n = !prev;
        pureModeRef.current = n;
        try {
          localStorage.setItem(PURE_MODE_STORAGE_KEY, n ? "1" : "0");
        } catch (_) {}
        if (n) setBanter(null);
        return n;
      });
    };

    var pillStyle = {
      display: "inline-flex",
      alignItems: "center",
      gap: 4,
      padding: "4px 9px",
      borderRadius: 999,
      background: "rgba(255, 252, 246, 0.94)",
      border: "1px solid #D8C2A4",
      color: "#5C4738",
      fontSize: "0.74rem",
      fontWeight: 600,
      whiteSpace: "nowrap",
      flexShrink: 0,
      cursor: "pointer"
    };

    var darkPillStyle = {
      display: "inline-flex",
      alignItems: "center",
      gap: 4,
      padding: "4px 10px",
      borderRadius: 999,
      background: "#4F5D50",
      border: "1px solid rgba(255,255,255,0.2)",
      color: "#FAF6EE",
      fontSize: "0.74rem",
      fontWeight: 600,
      whiteSpace: "nowrap",
      flexShrink: 0,
      cursor: "pointer"
    };

    var renderSmallAvatar = function (c, fallbackName, color) {
      var av = (c && c.avatar) || (c && xiuyiMap[c.name]) || "";
      if (c && typeof root.WaterMirrorAvatar === "function") {
        return React.createElement(root.WaterMirrorAvatar, { avatar: av, avatarId: c.avatarId || c.id, name: c.name, size: 22 });
      }
      return React.createElement(
        "div",
        {
          style: {
            width: 22,
            height: 22,
            borderRadius: "50%",
            background: color || "#8A5328",
            color: "#FFF",
            fontSize: "0.68rem",
            fontWeight: 700,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            flexShrink: 0
          }
        },
        (fallbackName || "弈").slice(0, 1)
      );
    };

    return React.createElement(
      "div",
      {
        style: {
          position: "absolute",
          inset: 0,
          zIndex: 270,
          background: "linear-gradient(180deg, #FBF8F1 0%, #F1E8DA 100%)",
          display: "flex",
          flexDirection: "column",
          fontFamily: '"GuanKiapTsingKhai", "Plus Jakarta Sans", sans-serif',
          userSelect: "none",
          overflow: "hidden"
        }
      },

      // ==================== 1. 顶部单列流式 HUD ====================
      React.createElement(
        "div",
        {
          style: {
            padding: "8px 10px",
            paddingTop: "max(12px, env(safe-area-inset-top))",
            background: "rgba(255, 252, 246, 0.92)",
            borderBottom: "1px solid rgba(186, 162, 134, 0.28)",
            display: "flex",
            flexDirection: "column",
            gap: 6,
            flexShrink: 0
          }
        },
        React.createElement(
          "div",
          { style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 } },
          React.createElement(
            "div",
            { style: { display: "flex", alignItems: "center", gap: 6 } },
            React.createElement(
              "button",
              { onClick: onBack, style: Object.assign({}, darkPillStyle, { background: "#4A433C" }) },
              React.createElement(FlIcon, { name: "back", size: 13, color: "#FFF" }),
              React.createElement("span", null, "弈林")
            ),
            React.createElement(
              "span",
              { style: { fontSize: "0.92rem", fontWeight: 700, color: "#4B3524", whiteSpace: "nowrap" } },
              "飞龙棋 · 萨满秘境"
            )
          ),
          React.createElement(
            "div",
            { style: { display: "flex", alignItems: "center", gap: 5 } },
            React.createElement(
              "button",
              {
                onClick: function () {
                  setShowCharPicker(true);
                },
                style: pillStyle
              },
              React.createElement(FlIcon, { name: "users", size: 13, color: "#6E4B32" }),
              React.createElement("span", null, "选同伴")
            ),
            React.createElement(
              "button",
              {
                onClick: function () {
                  setShowRules(true);
                },
                style: pillStyle
              },
              React.createElement(FlIcon, { name: "book", size: 13, color: "#6E4B32" }),
              React.createElement("span", null, "典籍")
            )
          )
        ),
        React.createElement(
          "div",
          { style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 } },
          React.createElement(
            "span",
            { style: { fontSize: "0.73rem", color: "#6E5A49", fontWeight: 600, whiteSpace: "nowrap" } },
            "第 " + state.round + " 轮 · " + (state.status === "playing" ? state.players[state.turnIdx].name + "行动" : "对局结束")
          ),
          React.createElement(
            "div",
            { style: { display: "flex", alignItems: "center", gap: 5 } },
            React.createElement(
              "button",
              {
                onClick: togglePure,
                style: Object.assign({}, pureMode ? darkPillStyle : pillStyle, { fontSize: "0.71rem" })
              },
              pureMode ? "纯净·开" : "纯净"
            ),
            React.createElement(
              "button",
              {
                onClick: function () {
                  setMuted(function (m) {
                    return !m;
                  });
                },
                style: Object.assign({}, pillStyle, { padding: "4px 6px" })
              },
              React.createElement(FlIcon, { name: muted ? "soundOff" : "soundOn", size: 13, color: "#6E4B32" })
            ),
            React.createElement(
              "button",
              {
                onClick: function () {
                  buildNewMatch(selectedChars);
                },
                style: Object.assign({}, pillStyle, { padding: "4px 7px" })
              },
              React.createElement(FlIcon, { name: "refresh", size: 13, color: "#6E4B32" })
            )
          )
        )
      ),

      // ==================== 2. 三人状态栏（HP / 格位 / 负面与增益徽标） ====================
      React.createElement(
        "div",
        {
          style: {
            display: "grid",
            gridTemplateColumns: "repeat(3, 1fr)",
            gap: 6,
            padding: "6px 10px 4px",
            flexShrink: 0
          }
        },
        state.players.map(function (pl) {
          var active = state.status === "playing" && state.turnIdx === pl.idx;
          var charObj = pl.idx > 0 ? selectedChars[pl.idx - 1] : null;
          return React.createElement(
            "div",
            {
              key: pl.idx,
              style: {
                background: active ? "#FFFBF2" : "rgba(255,255,255,0.72)",
                border: active ? "1.6px solid " + pl.ringColor : "1px solid #DFD0BC",
                borderRadius: 10,
                padding: "5px 6px",
                opacity: pl.dead ? 0.6 : 1
              }
            },
            React.createElement(
              "div",
              { style: { display: "flex", alignItems: "center", gap: 4, marginBottom: 3 } },
              renderSmallAvatar(charObj, pl.name, pl.ringColor),
              React.createElement(
                "div",
                { style: { minWidth: 0, flex: 1 } },
                React.createElement(
                  "div",
                  {
                    style: {
                      fontSize: "0.72rem",
                      fontWeight: 700,
                      color: "#433124",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap"
                    }
                  },
                  pl.name
                ),
                React.createElement(
                  "div",
                  { style: { fontSize: "0.64rem", color: "#806B58" } },
                  "第" + pl.pos + "格 · 宝" + pl.items.length
                )
              )
            ),
            // HP 进度条
            React.createElement(
              "div",
              { style: { height: 6, borderRadius: 999, background: "#E5D8C7", overflow: "hidden", marginBottom: 3 } },
              React.createElement("div", {
                style: {
                  width: Math.max(0, Math.min(100, pl.hp)) + "%",
                  height: "100%",
                  background: pl.hp > 50 ? "#4D8A67" : pl.hp > 25 ? "#D18D38" : "#B83B3B",
                  transition: "width 0.25s"
                }
              })
            ),
            React.createElement(
              "div",
              { style: { display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: "0.64rem", color: "#5C4738" } },
              React.createElement("span", { style: { fontWeight: 700 } }, pl.dead ? "阵亡" : pl.hp + " HP"),
              React.createElement(
                "span",
                { style: { color: "#9C3B32", fontWeight: 700 } },
                pl.stunTurns > 0
                  ? "晕" + pl.stunTurns
                  : pl.cursed
                    ? "诅咒1.5x"
                    : pl.armorEquipped
                      ? "护甲"
                      : pl.slowed
                        ? "减速"
                        : ""
              )
            )
          );
        })
      ),

      // ==================== 3. 播报条 / 心理战气泡 / 傩之力选格提示 ====================
      React.createElement(
        "div",
        { style: { padding: "2px 10px 4px", flexShrink: 0 } },
        nuoMode
          ? React.createElement(
              "div",
              {
                style: {
                  background: "#FFF2D6",
                  border: "1px solid #D98A36",
                  borderRadius: 10,
                  padding: "5px 10px",
                  fontSize: "0.75rem",
                  color: "#7E4514",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center"
                }
              },
              React.createElement("span", null, "请点击棋盘上金色高亮的安全格，传送【" + state.players[nuoMode.targetIdx].name + "】"),
              React.createElement(
                "button",
                {
                  onClick: function () {
                    setNuoMode(null);
                  },
                  style: Object.assign({}, pillStyle, { padding: "2px 7px", fontSize: "0.7rem" })
                },
                "取消"
              )
            )
          : !pureMode && banter
            ? React.createElement(
                "div",
                {
                  onClick: function () {
                    setBanter(null);
                  },
                  style: {
                    background: "rgba(255,253,248,0.95)",
                    border: "1px solid #D9BC96",
                    borderRadius: 10,
                    padding: "5px 10px",
                    fontSize: "0.75rem",
                    color: "#4B3A2C"
                  }
                },
                React.createElement("strong", { style: { color: "#9C4E2B", marginRight: 4 } }, banter.name + "："),
                banter.text
              )
            : React.createElement(
                "div",
                {
                  style: {
                    background: "rgba(255,255,255,0.65)",
                    border: "1px solid #E4D6C3",
                    borderRadius: 10,
                    padding: "5px 10px",
                    fontSize: "0.73rem",
                    color: "#6B5744",
                    whiteSpace: "nowrap",
                    overflow: "hidden",
                    textOverflow: "ellipsis"
                  }
                },
                state.lastRollSummary
              )
      ),

      // ==================== 4. 30 格螺旋路径主舞台 ====================
      React.createElement(
        "div",
        {
          style: {
            flex: 1,
            minHeight: 0,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "2px 10px",
            position: "relative"
          }
        },
        React.createElement(
          "div",
          {
            style: {
              position: "relative",
              width: "min(96vw, 430px)",
              maxHeight: "100%",
              aspectRatio: "6 / 5",
              borderRadius: 14,
              overflow: "hidden",
              boxShadow: "0 8px 24px rgba(84, 64, 44, 0.14), inset 0 0 0 1px rgba(176, 150, 122, 0.45)",
              background: "#F7EFE3"
            }
          },
          React.createElement("canvas", {
            ref: canvasRef,
            onClick: handleCanvasClick,
            style: { width: "100%", height: "100%", display: "block", cursor: nuoMode ? "pointer" : "default" }
          }),

          // 终局浮层
          state.status !== "playing" &&
            React.createElement(
              "div",
              {
                style: {
                  position: "absolute",
                  inset: 0,
                  background: "rgba(32, 24, 18, 0.52)",
                  backdropFilter: "blur(3px)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  padding: 16
                }
              },
              React.createElement(
                "div",
                {
                  style: {
                    width: "86%",
                    maxWidth: 300,
                    background: "#FFFBF4",
                    borderRadius: 16,
                    padding: "16px 14px",
                    border: "1.5px solid #D6BC9C",
                    textAlign: "center"
                  }
                },
                React.createElement(
                  "div",
                  { style: { fontSize: "1.08rem", fontWeight: 700, color: "#4E3626", marginBottom: 6 } },
                  state.status === "all_dead"
                    ? "秘境折戟 · 全员败北"
                    : state.winnerIdx === 0
                      ? "登顶巢穴 · 飞龙夺魁"
                      : state.players[state.winnerIdx].name + " 率先登顶"
                ),
                React.createElement(
                  "div",
                  { style: { fontSize: "0.76rem", color: "#7B6654", marginBottom: 10 } },
                  "历经 " + state.round + " 轮惊险角逐"
                ),
                React.createElement(
                  "div",
                  {
                    style: {
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 5,
                      padding: "4px 12px",
                      borderRadius: 999,
                      background: "rgba(196, 99, 62, 0.14)",
                      color: "#A84A24",
                      fontSize: "0.78rem",
                      fontWeight: 700,
                      marginBottom: 12
                    }
                  },
                  React.createElement(FlIcon, { name: "coin", size: 13, color: "#A84A24" }),
                  React.createElement("span", null, "金库入账 +" + earnedCoins + " 铢")
                ),
                React.createElement(
                  "div",
                  { style: { display: "flex", gap: 8, justifyContent: "center" } },
                  React.createElement(
                    "button",
                    {
                      onClick: function () {
                        buildNewMatch(selectedChars);
                      },
                      style: Object.assign({}, darkPillStyle, { padding: "6px 16px" })
                    },
                    "再战秘境"
                  ),
                  React.createElement(
                    "button",
                    { onClick: onBack, style: Object.assign({}, pillStyle, { padding: "6px 14px" }) },
                    "返回弈林"
                  )
                )
              )
            )
        )
      ),

      // ==================== 5. 底部：萨满秘宝背包 + 掷骰/救援主行动栏 ====================
      React.createElement(
        "div",
        {
          style: {
            padding: "6px 10px",
            paddingBottom: "max(10px, env(safe-area-inset-bottom))",
            background: "rgba(255, 252, 246, 0.94)",
            borderTop: "1px solid rgba(186, 162, 134, 0.28)",
            display: "flex",
            flexDirection: "column",
            gap: 6,
            flexShrink: 0
          }
        },
        // 楼主背包秘宝条
        React.createElement(
          "div",
          { style: { display: "flex", alignItems: "center", gap: 5, overflowX: "auto", paddingBottom: 2 } },
          React.createElement("span", { style: { fontSize: "0.7rem", color: "#8C7762", flexShrink: 0 } }, "秘宝:"),
          human.items.length === 0
            ? React.createElement("span", { style: { fontSize: "0.7rem", color: "#B09D89" } }, "暂空（踩第5/12/19/24格补给营获取）")
            : human.items.map(function (itId, idx) {
                var info = ITEM_CATALOG[itId];
                var disabled = !isHumanTurn || (human.stunTurns > 0 && itId !== "nuo_power");
                return React.createElement(
                  "button",
                  {
                    key: itId + "_" + idx,
                    onClick: function () {
                      handleClickItem(itId);
                    },
                    disabled: disabled,
                    title: info.desc,
                    style: {
                      padding: "3px 8px",
                      borderRadius: 999,
                      border: "1px solid " + info.color,
                      background: "#FFF",
                      color: info.color,
                      fontSize: "0.72rem",
                      fontWeight: 700,
                      whiteSpace: "nowrap",
                      flexShrink: 0,
                      cursor: disabled ? "default" : "pointer",
                      opacity: disabled ? 0.45 : 1
                    }
                  },
                  info.name
                );
              })
        ),
        // 主行动行
        React.createElement(
          "div",
          { style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 } },
          React.createElement(
            "div",
            { style: { display: "flex", alignItems: "center", gap: 5 } },
            state.lastDice &&
              state.lastDice.map(function (d, i) {
                return React.createElement(
                  "span",
                  {
                    key: i,
                    style: {
                      width: 24,
                      height: 24,
                      borderRadius: 6,
                      background: d === 6 ? "#C45334" : "#FFF",
                      color: d === 6 ? "#FFF" : "#4E3A2A",
                      border: "1px solid #CBB292",
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "center",
                      fontSize: "0.8rem",
                      fontWeight: 700
                    }
                  },
                  d
                );
              }),
            sameTileStunned &&
              React.createElement(
                "button",
                {
                  onClick: function () {
                    var res = FeilongRules.rescueStunnedTeammate(state, sameTileStunned.idx);
                    setState(res);
                    playSfx("win", muted);
                  },
                  style: Object.assign({}, darkPillStyle, { background: "#7C589C" })
                },
                "耗30血救" + sameTileStunned.name
              )
          ),
          React.createElement(
            "button",
            {
              onClick: handleHumanRoll,
              disabled: !isHumanTurn,
              style: Object.assign({}, darkPillStyle, {
                background: isHumanTurn ? "#C45334" : "#9E948A",
                padding: "7px 18px",
                fontSize: "0.82rem",
                opacity: isHumanTurn ? 1 : 0.65
              })
            },
            React.createElement(FlIcon, { name: "dice", size: 15, color: "#FFF" }),
            React.createElement(
              "span",
              null,
              !isHumanTurn
                ? "等待同伴行动"
                : human.stunTurns > 0
                  ? "眩晕跳过(" + human.stunTurns + ")"
                  : human.pos === 0
                    ? "掷3骰破封"
                    : "掷骰前进"
            )
          )
        )
      ),

      // ==================== 6. 目标选择弹窗（傩之力 / 复活） ====================
      targetModal &&
        React.createElement(
          "div",
          {
            onClick: function () {
              setTargetModal(null);
            },
            style: {
              position: "absolute",
              inset: 0,
              zIndex: 320,
              background: "rgba(32, 24, 18, 0.5)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              padding: 16
            }
          },
          React.createElement(
            "div",
            {
              onClick: function (e) {
                e.stopPropagation();
              },
              style: { width: "100%", maxWidth: 320, background: "#FCF8F1", borderRadius: 16, padding: 16 }
            },
            React.createElement("div", { style: { fontWeight: 700, color: "#4A3628", marginBottom: 10 } }, targetModal.title),
            React.createElement(
              "div",
              { style: { display: "flex", flexDirection: "column", gap: 8 } },
              targetModal.candidates.map(function (pl) {
                return React.createElement(
                  "button",
                  {
                    key: pl.idx,
                    onClick: function () {
                      var itemId = targetModal.itemId;
                      setTargetModal(null);
                      if (itemId === "nuo_power") {
                        setNuoMode({ targetIdx: pl.idx, validTiles: FeilongRules.getNuoSafeTargets(state, pl.idx) });
                      } else {
                        var next = FeilongRules.useItem(state, itemId, pl.idx);
                        setState(next);
                        playSfx("win", muted);
                      }
                    },
                    style: Object.assign({}, pillStyle, { justifyContent: "space-between", padding: "9px 12px" })
                  },
                  React.createElement("span", null, pl.name + "（第" + pl.pos + "格）"),
                  React.createElement("span", { style: { color: "#A84A24" } }, pl.dead ? "阵亡" : pl.hp + " HP")
                );
              })
            )
          )
        ),

      // ==================== 7. 规则典籍弹窗 ====================
      showRules &&
        React.createElement(
          "div",
          {
            onClick: function () {
              setShowRules(false);
            },
            style: {
              position: "absolute",
              inset: 0,
              zIndex: 320,
              background: "rgba(32, 24, 18, 0.52)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              padding: 14
            }
          },
          React.createElement(
            "div",
            {
              onClick: function (e) {
                e.stopPropagation();
              },
              style: {
                width: "100%",
                maxWidth: 380,
                maxHeight: "78vh",
                overflowY: "auto",
                background: "#FCF8F1",
                borderRadius: 16,
                padding: 16,
                border: "1px solid #D9C3A8",
                fontSize: "0.78rem",
                color: "#523F30",
                lineHeight: 1.55
              }
            },
            React.createElement(
              "div",
              { style: { display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 } },
              React.createElement("strong", { style: { fontSize: "0.94rem" } }, "《飞龙棋》规则典籍与数值规范"),
              React.createElement(
                "button",
                {
                  onClick: function () {
                    setShowRules(false);
                  },
                  style: Object.assign({}, pillStyle, { padding: "3px 6px" })
                },
                React.createElement(FlIcon, { name: "close", size: 14, color: "#5C4738" })
              )
            ),
            React.createElement("div", { style: { fontWeight: 700, marginBottom: 4 } }, "一、胜负与起步"),
            React.createElement("div", null, "1. 初始与上限均为 100 HP；归零阵亡跳过行动直至被复活。"),
            React.createElement("div", null, "2. 起跑破封：第0格掷3骰，含至少1个6点即进第1格；启程后掷1骰沿30格螺旋前进。"),
            React.createElement("div", { style: { marginBottom: 8 } }, "3. 率先抵达第29格【飞龙巢穴】获胜；3人全灭则全员败北。"),
            React.createElement("div", { style: { fontWeight: 700, marginBottom: 4 } }, "二、地图生态"),
            React.createElement("div", null, "• 藤蔓（3/11/22）：扣10血，下回合步数向上取整减半。"),
            React.createElement("div", null, "• 沼泽（6/15/25）：扣20血；无护甲时随机丢弃1件道具。"),
            React.createElement("div", null, "• 巫蛊（9/18/27）：眩晕5回合；同格队友可耗30血救援解除。"),
            React.createElement("div", null, "• 瘴气（13/20/26）：扣80血，仅护甲抵40；巫血诅咒下达120血。"),
            React.createElement("div", { style: { marginBottom: 8 } }, "• 安全营（8/16/23）：+10血；补给营（5/12/19/24）：随机得1件秘宝。"),
            React.createElement("div", { style: { fontWeight: 700, marginBottom: 4 } }, "三、萨满秘宝"),
            Object.keys(ITEM_CATALOG).map(function (k) {
              return React.createElement("div", { key: k }, "• " + ITEM_CATALOG[k].name + "：" + ITEM_CATALOG[k].desc);
            })
          )
        ),

      // ==================== 8. 选 2 位同伴名士弹窗 ====================
      showCharPicker &&
        React.createElement(
          "div",
          {
            onClick: function () {
              setShowCharPicker(false);
            },
            style: {
              position: "absolute",
              inset: 0,
              zIndex: 320,
              background: "rgba(32, 24, 18, 0.5)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              padding: 14
            }
          },
          React.createElement(
            "div",
            {
              onClick: function (e) {
                e.stopPropagation();
              },
              style: {
                width: "100%",
                maxWidth: 360,
                maxHeight: "74vh",
                background: "#FCF8F1",
                borderRadius: 16,
                padding: 14,
                display: "flex",
                flexDirection: "column",
                gap: 10
              }
            },
            React.createElement(
              "div",
              { style: { display: "flex", justifyContent: "space-between", alignItems: "center" } },
              React.createElement("strong", { style: { color: "#4A3628" } }, "选择 2 位同场名士（已选 " + selectedChars.length + "/2）"),
              React.createElement(
                "button",
                {
                  onClick: function () {
                    setShowCharPicker(false);
                  },
                  style: Object.assign({}, pillStyle, { padding: "3px 6px" })
                },
                React.createElement(FlIcon, { name: "close", size: 14, color: "#5C4738" })
              )
            ),
            React.createElement(
              "div",
              { style: { overflowY: "auto", display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8 } },
              availableChars.map(function (c) {
                var picked = selectedChars.some(function (sc) {
                  return String(sc.id) === String(c.id);
                });
                return React.createElement(
                  "div",
                  {
                    key: c.id,
                    onClick: function () {
                      setSelectedChars(function (prev) {
                        var exists = prev.some(function (sc) {
                          return String(sc.id) === String(c.id);
                        });
                        if (exists) {
                          return prev.filter(function (sc) {
                            return String(sc.id) !== String(c.id);
                          });
                        }
                        if (prev.length >= 2) return [prev[1], c];
                        return prev.concat([c]);
                      });
                    },
                    style: {
                      padding: "8px 6px",
                      borderRadius: 10,
                      background: picked ? "#F3E4D0" : "#FFF",
                      border: picked ? "1.5px solid #C68B50" : "1px solid #E5D9C8",
                      display: "flex",
                      flexDirection: "column",
                      alignItems: "center",
                      gap: 4,
                      cursor: "pointer"
                    }
                  },
                  renderSmallAvatar(c, c.name, "#8A5328"),
                  React.createElement(
                    "span",
                    {
                      style: {
                        fontSize: "0.72rem",
                        color: "#4A3628",
                        fontWeight: picked ? 700 : 500,
                        maxWidth: "100%",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap"
                      }
                    },
                    c.name
                  )
                );
              })
            ),
            React.createElement(
              "button",
              {
                onClick: function () {
                  try {
                    localStorage.setItem(
                      FEILONG_CHARS_STORAGE_KEY,
                      JSON.stringify(
                        selectedChars.map(function (c) {
                          return c.id;
                        })
                      )
                    );
                  } catch (_) {}
                  setShowCharPicker(false);
                  buildNewMatch(selectedChars);
                },
                disabled: selectedChars.length < 2,
                style: Object.assign({}, darkPillStyle, {
                  justifyContent: "center",
                  padding: "8px 14px",
                  opacity: selectedChars.length < 2 ? 0.45 : 1
                })
              },
              "确认同伴并重开秘境"
            )
          )
        )
    );
  }

  return {
    VERSION: "1.0.0",
    FeilongRules: FeilongRules,
    FeilongChessPage: FeilongChessPage
  };
});

