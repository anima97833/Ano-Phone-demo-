(function (global, factory) {
  var api = factory(global);
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }
  if (global) {
    global.PixelCharRigEngine = api;
  }
})(typeof window !== "undefined" ? window : globalThis, function () {
  "use strict";

  var LINE = "#3c2a26";
  var CUFF_WHITE = "#f8f3e6";

  function clampByte(n) {
    return Math.max(0, Math.min(255, Math.round(n)));
  }

  function shadeHex(hex, delta) {
    if (typeof hex !== "string" || hex[0] !== "#") return hex || "#8ebbb0";
    var h = hex.slice(1);
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    if (h.length !== 6) return hex;
    var r = clampByte(parseInt(h.slice(0, 2), 16) + delta);
    var g = clampByte(parseInt(h.slice(2, 4), 16) + delta);
    var b = clampByte(parseInt(h.slice(4, 6), 16) + delta);
    return "#" + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1);
  }

  function getCustomPx(id, customMap, tick) {
    var it = id && customMap && customMap[id];
    if (!it) return null;
    if (Array.isArray(it.frames) && it.frames.length > 0) {
      var idx = Math.floor((tick || 0) / 14) % it.frames.length;
      if (Array.isArray(it.frames[idx])) return it.frames[idx];
    }
    if (Array.isArray(it.pixels)) return it.pixels;
    return null;
  }

  // 绘制单侧可动广袖手臂（含袖口白边与深色像素描边，对齐图 2 灵动广袖）
  function drawWideSleeve(p, anchorX, anchorY, side, mode, robeCol, robeDark) {
    // side: -1 左臂, +1 右臂; mode: "down" | "swingUp" | "raise" | "clasp" | "tea"
    if (mode === "clasp") {
      // 古风作揖：双袖在胸前合拢抱拳
      var cx = anchorX + (side < 0 ? 3 : -6);
      p.box(cx, anchorY + 1, 5, 4, robeCol, LINE);
      p.rect(cx + (side < 0 ? 2 : 1), anchorY + 2, 2, 2, CUFF_WHITE);
      return { handX: cx + 2, handY: anchorY + 2 };
    }
    if (mode === "raise") {
      // 高举挥袖（起舞 / 欢跳）
      var rx = anchorX + (side < 0 ? -4 : 0);
      var ry = anchorY - 4;
      p.box(rx, ry, 5, 5, robeCol, LINE);
      p.rect(rx + 1, ry + 1, 3, 2, CUFF_WHITE);
      return { handX: rx + (side < 0 ? 1 : 3), handY: ry };
    }
    if (mode === "tea") {
      // 右手抬起捧青瓷茶盏
      var tx = anchorX - 2;
      var ty = anchorY - 2;
      p.box(tx, ty, 5, 4, robeCol, LINE);
      p.px(tx + 1, ty + 1, CUFF_WHITE);
      // 迷你青瓷茶杯
      p.box(tx - 1, ty - 2, 4, 3, "#7ea898", LINE);
      p.hline(tx, ty - 2, 2, "#ffffff");
      return { handX: tx, handY: ty - 1 };
    }
    if (mode === "swingUp") {
      var ux = anchorX + (side < 0 ? -4 : 0);
      var uy = anchorY - 1;
      p.box(ux, uy, 5, 5, robeCol, LINE);
      p.rect(ux + (side < 0 ? 1 : 2), uy + 2, 2, 2, CUFF_WHITE);
      return { handX: ux + (side < 0 ? 1 : 3), handY: uy + 3 };
    }
    // 默认自然垂袖（略微外张，对齐图 2 轮廓）
    var dx = anchorX + (side < 0 ? -4 : 0);
    var dy = anchorY;
    p.box(dx, dy, 5, 6, robeCol, LINE);
    p.rect(dx + 1, dy + 1, 3, 2, robeDark);
    p.rect(dx + (side < 0 ? 1 : 2), dy + 3, 2, 2, CUFF_WHITE);
    return { handX: dx + (side < 0 ? 1 : 3), handY: dy + 4 };
  }

  /**
   * 2.2 头身古风分体关节像素小人绘制
   * @param {Object} p PixelPainter 实例
   * @param {number} cx 脚底中心 X
   * @param {number} cy 脚底中心 Y
   * @param {Object} outfit 装扮对象
   * @param {Object} customMap 自定义 16x16 贴图映射
   * @param {Object} anim { walkPhase, dir, jumpOffset, pose, tick }
   */
  function drawCharacter(p, cx, cy, outfit, customMap, anim) {
    if (!p || !outfit) return;
    var a = anim || {};
    var walkPhase = Number(a.walkPhase) || 0;
    var dir = a.dir || "down";
    var jumpOffset = Math.round(Number(a.jumpOffset) || 0);
    var pose = a.pose || "";
    var tick = Number(a.tick) || 0;

    var isSit = pose === "sit" || pose === "sleep";
    var isDance = pose === "dance";
    var isBow = pose === "bow";
    var isSleep = pose === "sleep";
    var isJumping = jumpOffset > 1;

    // 待机自然呼吸与动作律动
    var danceWave = isDance ? Math.sin(walkPhase * 2.4) : 0;
    var danceShift = isDance ? Math.round(danceWave * 2.2) : 0;
    var sitDrop = isSit ? 4 : 0;
    var breathBob = isSleep
      ? (Math.sin(tick * 0.06) > 0.3 ? 1 : 0)
      : (!isSit && !isJumping && Math.abs(Math.sin(walkPhase)) < 0.05 && Math.sin(tick * 0.08) > 0.65 ? -1 : 0);
    var walkBob = (!isSit && !isDance && Math.abs(Math.sin(walkPhase)) > 0.5) ? -1 : 0;
    var danceBob = isDance ? (Math.abs(danceWave) > 0.55 ? -2 : 0) : 0;

    var x = Math.round(cx) + danceShift;
    var y = Math.round(cy) - jumpOffset + sitDrop;
    var bodyBob = walkBob + danceBob + breathBob;
    var headDip = isBow ? 2 : (isSleep ? 1 : 0);

    var hairCol = outfit.hairColor || "#3c2b26";
    var hairLight = shadeHex(hairCol, 28);
    var hairDark = shadeHex(hairCol, -18);
    var robeCol = outfit.robeColor || "#b59b7c";
    var robeDark = shadeHex(robeCol, -20);
    var trimCol = outfit.trimColor || "#9b4638";
    var skinCol = outfit.skinColor || "#fde5cd";

    var customHairPx = getCustomPx(outfit.hairStyle, customMap, tick);
    var customRobePx = getCustomPx(outfit.robeStyle, customMap, tick);
    var customFacePx = getCustomPx(outfit.face, customMap, tick);
    var customHatPx = getCustomPx(outfit.hat, customMap, tick);
    var customPropPx = getCustomPx(outfit.prop, customMap, tick);

    // 0. 地面投影（随跳跃缩放、坐姿变宽；兼容像素工坊无 ellipse 的 PixelPainter）
    var shadowRx = isJumping ? 4 : (isSit ? 7 : 6);
    if (typeof p.ellipse === "function") {
      p.ellipse(Math.round(cx), Math.round(cy), shadowRx, 2, "rgba(54, 72, 46, 0.30)");
    } else {
      p.rect(Math.round(cx) - shadowRx, Math.round(cy) - 1, shadowRx * 2, 3, "rgba(62, 42, 40, 0.24)");
    }

    // 1. 后背长发层
    if (!customHairPx) {
      if (outfit.hairStyle === "long") {
        p.box(x - 7, y - 19 + bodyBob, 14, isSit ? 12 : 15, hairCol, LINE);
        p.vline(x - 5, y - 16 + bodyBob, isSit ? 8 : 11, hairDark);
        p.vline(x + 4, y - 16 + bodyBob, isSit ? 8 : 11, hairDark);
      } else if (outfit.hairStyle === "ponytail") {
        p.box(x + 4, y - 22 + bodyBob, 4, 11, hairCol, LINE);
        p.px(x + 5, y - 21 + bodyBob, trimCol);
      }
    }

    // 2. 独立左/右布鞋双足（坐姿收腿，跳跃缩脚，行走交替）
    if (!isSit) {
      var stepL = isJumping ? -2 : (isDance ? (danceWave > 0.2 ? -2 : 0) : (Math.sin(walkPhase) > 0.35 ? -2 : 0));
      var stepR = isJumping ? -2 : (isDance ? (danceWave < -0.2 ? -2 : 0) : (Math.sin(walkPhase) < -0.35 ? -2 : 0));
      p.box(x - 4, y - 3 + stepL, 3, 3, "#4a322a", LINE);
      p.box(x + 1, y - 3 + stepR, 3, 3, "#4a322a", LINE);
    }

    // 3. 古风汉服躯干与裙摆（对齐图 2 交领/收腰/微扩长裙摆）
    var torsoTop = y - 13 + bodyBob;
    if (customRobePx) {
      p.drawSprite16(customRobePx, x - 8, torsoTop - 1, 1);
    } else {
      var skirtH = isSit ? 9 : 11;
      var skirtW = isSit ? 14 : 12;
      var skirtX = x - Math.floor(skirtW / 2);
      // 上身与裙摆主体
      p.box(skirtX, torsoTop, skirtW, skirtH, robeCol, LINE);
      // 底部素白中衣裙边（对齐图 2 下摆白边）
      p.hline(skirtX + 1, torsoTop + skirtH - 2, skirtW - 2, CUFF_WHITE);

      if (outfit.robeStyle === "ruqun") {
        // 齐胸襦裙：高腰系带 + 竖向褶皱
        p.hline(skirtX + 1, torsoTop + 3, skirtW - 2, trimCol);
        p.rect(x - 1, torsoTop + 3, 2, skirtH - 5, trimCol);
        p.vline(x - 3, torsoTop + 4, skirtH - 6, "rgba(255,255,255,0.26)");
        p.vline(x + 2, torsoTop + 4, skirtH - 6, "rgba(255,255,255,0.26)");
      } else if (outfit.robeStyle === "knight") {
        // 侠客劲装：护肩 + 暗色束腰 + 金扣
        p.rect(skirtX + 1, torsoTop + 1, 3, 2, trimCol);
        p.rect(skirtX + skirtW - 4, torsoTop + 1, 3, 2, trimCol);
        p.hline(skirtX + 1, torsoTop + 5, skirtW - 2, "#3e2a28");
        p.rect(x - 1, torsoTop + 5, 2, 2, "#eab954");
      } else if (outfit.robeStyle === "noble") {
        // 织锦华服：鎏金领口 + 暗纹中幅
        p.hline(skirtX + 1, torsoTop + 1, skirtW - 2, "#eab954");
        p.rect(x - 2, torsoTop + 2, 4, skirtH - 4, trimCol);
        p.px(x, torsoTop + 4, "#eab954");
      } else {
        // 交领儒衫（默认对齐图 2 经典斜襟交领 + 腰带玉佩）
        p.rect(x - 2, torsoTop + 1, 4, 2, CUFF_WHITE);
        p.px(x - 2, torsoTop + 1, trimCol);
        p.px(x - 1, torsoTop + 2, trimCol);
        p.px(x, torsoTop + 3, trimCol);
        p.px(x + 1, torsoTop + 2, trimCol);
        p.hline(skirtX + 1, torsoTop + 5, skirtW - 2, trimCol);
        p.rect(x - 1, torsoTop + 6, 2, 3, CUFF_WHITE);
      }
    }

    // 4. 独立左/右广袖手臂关节（按动作姿态真实联动！）
    var leftArmMode = "down";
    var rightArmMode = "down";
    if (isBow) {
      leftArmMode = "clasp";
      rightArmMode = "clasp";
    } else if (isJumping) {
      leftArmMode = "raise";
      rightArmMode = "raise";
    } else if (isDance) {
      leftArmMode = danceWave >= 0 ? "raise" : "swingUp";
      rightArmMode = danceWave < 0 ? "raise" : "swingUp";
    } else if (pose === "sit") {
      leftArmMode = "down";
      rightArmMode = "tea";
    } else if (isSleep) {
      leftArmMode = "clasp";
      rightArmMode = "clasp";
    } else {
      var sw = Math.sin(walkPhase);
      if (sw > 0.45) leftArmMode = "swingUp";
      else if (sw < -0.45) rightArmMode = "swingUp";
    }

    drawWideSleeve(p, x - 5, torsoTop + 1, -1, leftArmMode, robeCol, robeDark);
    var rHand = drawWideSleeve(p, x + 5, torsoTop + 1, 1, rightArmMode, robeCol, robeDark);

    // 5. 圆润像素头部 + 像素小耳 + 动态五官（对齐图 2 圆润脸型）
    var headTop = torsoTop - 11 + headDip;
    // 左右像素小耳
    p.box(x - 7, headTop + 5, 2, 3, skinCol, LINE);
    p.box(x + 5, headTop + 5, 2, 3, skinCol, LINE);
    // 圆角脸庞主体
    p.box(x - 6, headTop, 12, 11, skinCol, LINE);
    // 削去下巴尖角使脸颊更圆润柔和
    p.px(x - 6, headTop + 10, "rgba(0,0,0,0)");

    // 五官与表情状态机
    if (dir !== "up") {
      if (customFacePx) {
        p.drawSprite16(customFacePx, x - 8, headTop - 2, 1);
      } else {
        var ox = dir === "left" ? -1 : (dir === "right" ? 1 : 0);
        var isBlink = !isSleep && !isDance && !isBow && ((tick % 170) > 164);
        if (isSleep || isBlink || isBow) {
          // 闭眼 / 眨眼 / 俯首 (- -)
          p.hline(x - 4 + ox, headTop + 6, 3, LINE);
          p.hline(x + 1 + ox, headTop + 6, 3, LINE);
        } else if (isDance || isJumping) {
          // 开心笑眼 (^ ^)
          p.px(x - 4 + ox, headTop + 6, LINE);
          p.px(x - 3 + ox, headTop + 5, LINE);
          p.px(x - 2 + ox, headTop + 6, LINE);
          p.px(x + 1 + ox, headTop + 6, LINE);
          p.px(x + 2 + ox, headTop + 5, LINE);
          p.px(x + 3 + ox, headTop + 6, LINE);
        } else {
          // 灵动黑豆眼
          p.rect(x - 4 + ox, headTop + 5, 2, 2, LINE);
          p.rect(x + 2 + ox, headTop + 5, 2, 2, LINE);
        }
        // 柔和双颊腮红（对齐图 2 粉嫩腮红）
        p.rect(x - 5 + ox, headTop + 7, 2, 2, "rgba(242, 159, 162, 0.72)");
        p.rect(x + 3 + ox, headTop + 7, 2, 2, "rgba(242, 159, 162, 0.72)");
      }
    }

    // 6. 分层刘海、发髻与高光（对齐图 2 蓬松圆润斜刘海）
    if (customHairPx) {
      p.drawSprite16(customHairPx, x - 8, headTop - 5, 1);
    } else {
      // 蓬松发顶轮廓
      p.box(x - 7, headTop - 2, 14, 5, hairCol, LINE);
      p.hline(x - 5, headTop - 3, 10, LINE);
      p.hline(x - 5, headTop - 2, 10, hairCol);
      // 斜分刘海缺口与两侧鬓发
      p.rect(x - 7, headTop + 2, 2, 7, hairCol);
      p.rect(x + 5, headTop + 2, 2, 7, hairCol);
      p.vline(x - 8, headTop + 1, 5, LINE);
      p.vline(x + 7, headTop + 1, 5, LINE);
      // 柔和发丝高光（图 2 点睛细节）
      p.hline(x - 4, headTop - 1, 3, hairLight);
      p.px(x + 2, headTop - 1, hairLight);

      if (outfit.hairStyle === "doubleBun") {
        p.box(x - 8, headTop - 5, 4, 4, hairCol, LINE);
        p.box(x + 4, headTop - 5, 4, 4, hairCol, LINE);
        p.px(x - 7, headTop - 2, trimCol);
        p.px(x + 6, headTop - 2, trimCol);
      } else if (outfit.hairStyle === "highBun") {
        p.box(x - 3, headTop - 6, 6, 4, hairCol, LINE);
        p.hline(x - 2, headTop - 5, 4, trimCol);
      }
    }

    // 7. 头饰（内置或用户自绘）
    if (outfit.hat && outfit.hat !== "none") {
      if (customHatPx) {
        p.drawSprite16(customHatPx, x - 8, headTop - 12, 1);
      } else if (outfit.hat === "peach") {
        p.hline(x - 3, headTop - 3, 7, "#eab954");
        p.rect(x - 2, headTop - 5, 3, 3, "#f49cb0");
      } else if (outfit.hat === "scholar") {
        p.box(x - 4, headTop - 6, 8, 4, "#3d515e", LINE);
      } else if (outfit.hat === "bamboo") {
        p.hline(x - 9, headTop - 1, 18, LINE);
        p.hline(x - 8, headTop - 2, 16, "#e2be78");
        p.hline(x - 4, headTop - 3, 8, "#cfa45a");
      } else if (outfit.hat === "crown") {
        p.box(x - 3, headTop - 6, 6, 4, "#eab954", LINE);
        p.px(x, headTop - 4, "#d85a50");
      } else if (outfit.hat === "catEar") {
        p.box(x - 6, headTop - 5, 3, 3, hairCol, LINE);
        p.box(x + 3, headTop - 5, 3, 3, hairCol, LINE);
      }
    }

    // 8. 手持物件（绑定右手腕关节坐标，随挥袖/起舞/蹦跳联动！）
    if (outfit.prop && outfit.prop !== "none" && pose !== "sit") {
      var px = rHand.handX;
      var py = rHand.handY;
      if (customPropPx) {
        p.drawSprite16(customPropPx, px - 5, py - 9, 1);
      } else if (outfit.prop === "tanghulu") {
        p.vline(px + 1, py - 8, 10, "#8c5a38");
        p.rect(px, py - 8, 3, 6, "#e25a52");
      } else if (outfit.prop === "fan") {
        p.rect(px - 1, py - 5, 5, 4, "#fff8ec");
        p.hline(px - 1, py - 6, 5, "#7ea898");
      } else if (outfit.prop === "lantern") {
        p.box(px, py - 2, 4, 5, "#e05c52", LINE);
        p.rect(px + 1, py - 1, 2, 3, "#f8d274");
      } else if (outfit.prop === "sword") {
        p.vline(px + 1, py - 9, 11, "#c8d6df");
        p.hline(px, py, 3, "#eab954");
      } else if (outfit.prop === "brush") {
        p.vline(px + 1, py - 7, 9, "#7c533c");
        p.rect(px + 1, py - 9, 2, 2, "#2d2424");
      }
    }
  }

  return {
    VERSION: "1.0.0",
    drawCharacter: drawCharacter,
    shadeHex: shadeHex
  };
});

