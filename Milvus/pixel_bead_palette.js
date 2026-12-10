/**
 * Milvus/pixel_bead_palette.js
 * 「像素拼豆工坊」MARD 221 官方拼豆色卡 + Oklab 感知色差匹配 + 照片/头像控色量化引擎
 *
 * 致谢 / Attribution:
 * MARD 221 palette table and Oklab perceptual matching adapted from HHpetra/PixelDraw
 * (MIT License, Copyright (c) 2026 HHpetra).
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(root);
  } else {
    root.PixelBeadPalette = factory(root);
  }
})(typeof window !== "undefined" ? window : globalThis, function () {
  "use strict";

  // [code, name_zh, hex] — 221 official MARD fuse-bead colors
  var RAW_MARD_221 = [["A1","淡鹅黄","#FAF4C8"],["A2","奶黄","#FFFFD5"],["A3","柠檬黄","#FEFF8B"],["A4","明黄","#FBED56"],["A5","金黄","#F4D738"],["A6","橘黄","#FEAC4C"],["A7","橙黄","#FE8B4C"],["A8","向日葵黄","#FFDA45"],["A9","杏橙","#FF995B"],["A10","橘橙","#F77C31"],["A11","浅杏","#FFDD99"],["A12","珊瑚橙","#FE9F72"],["A13","琥珀橙","#FFC365"],["A14","朱红","#FD543D"],["A15","鹅黄","#FFF365"],["A16","浅黄","#FFFF9F"],["A17","芥末黄","#FFE36E"],["A18","麦黄","#FEBE7D"],["A19","鲑鱼粉","#FD7C72"],["A20","蜜橙","#FFD568"],["A21","淡橙","#FFE395"],["A22","黄绿","#F4F57D"],["A23","奶驼色","#E6C9B7"],["A24","青柠黄","#F7F8A2"],["A25","芒果黄","#FFD67D"],["A26","向日葵","#FFC830"],["B1","荧光黄绿","#E6EE31"],["B2","亮绿","#63F347"],["B3","薄荷绿","#9EF780"],["B4","翠绿","#5DE035"],["B5","碧绿","#35E352"],["B6","青碧","#65E2A6"],["B7","松石绿","#3DAF80"],["B8","森林绿","#1C9C4F"],["B9","墨绿","#27523A"],["B10","水绿","#95D3C2"],["B11","橄榄绿","#5D722A"],["B12","翡翠绿","#166F41"],["B13","嫩绿","#CAEB7B"],["B14","草绿","#ADE946"],["B15","深橄榄","#2E5132"],["B16","苹果绿","#C5ED9C"],["B17","苔绿","#9BB13A"],["B18","荧光绿","#E6EE49"],["B19","孔雀绿","#24B88C"],["B20","冰绿","#C2F0CC"],["B21","深青","#156A6B"],["B22","暗青","#0B3C43"],["B23","暗橄榄","#303A21"],["B24","浅黄绿","#EEFCA5"],["B25","灰绿","#4E846D"],["B26","暗黄绿","#8D7A35"],["B27","豆绿","#CCE1AF"],["B28","春绿","#9EE5B9"],["B29","葱绿","#C5E254"],["B30","芽绿","#E2FCB1"],["B31","叶绿","#B0E792"],["B32","橄榄","#9CAB5A"],["C1","薄荷青","#E8FFE7"],["C2","冰蓝","#A9F9FC"],["C3","天蓝","#A0E2FB"],["C4","湖蓝","#41CCFF"],["C5","亮蓝","#01ACEB"],["C6","钴蓝","#50AAF0"],["C7","宝蓝","#3677D2"],["C8","深蓝","#0F54C0"],["C9","藏蓝","#324BCA"],["C10","青蓝","#3EBCE2"],["C11","青色","#28DDDE"],["C12","海军蓝","#1C334D"],["C13","雾蓝","#CDE8FF"],["C14","冰青","#D5FDFF"],["C15","湖青","#22C4C6"],["C16","湛蓝","#1557A8"],["C17","水蓝","#04D1F6"],["C18","暗蓝","#1D3344"],["C19","深青蓝","#1887A2"],["C20","海蓝","#176DAF"],["C21","浅蓝","#BEDDFF"],["C22","灰蓝","#67B4BE"],["C23","淡蓝","#C8E2FF"],["C24","晴蓝","#7CC4FF"],["C25","水鸭蓝","#A9E5E5"],["C26","碧蓝","#3CAED8"],["C27","薰衣草蓝","#D3DFFA"],["C28","雾灰蓝","#BBCFED"],["C29","靛蓝","#34488E"],["D1","淡紫","#AEB4F2"],["D2","蓝紫","#858EDD"],["D3","深蓝紫","#2F54AF"],["D4","暗靛","#182A84"],["D5","洋紫","#B843C5"],["D6","浅紫","#AC7BDE"],["D7","暗紫","#8854B3"],["D8","薰衣草","#E2D3FF"],["D9","丁香紫","#D5B9F8"],["D10","暗紫罗兰","#361851"],["D11","灰紫","#B9BAE1"],["D12","粉紫","#DE9AD4"],["D13","品红","#B90095"],["D14","紫罗兰","#8B279B"],["D15","深紫蓝","#2F1F90"],["D16","淡灰紫","#E3E1EE"],["D17","蓝紫灰","#C4D4F6"],["D18","葡萄紫","#A45EC7"],["D19","藕紫","#D8C3D7"],["D20","深紫","#9C32B2"],["D21","紫红","#9A009B"],["D22","暗蓝紫","#333A95"],["D23","浅丁香","#EBDAFC"],["D24","鸢尾蓝","#7786E5"],["D25","群青紫","#494FC7"],["D26","兰花紫","#DFC2F8"],["E1","浅粉","#FDD3CC"],["E2","粉红","#FEC0DF"],["E3","桃粉","#FFB7E7"],["E4","玫瑰粉","#E8649E"],["E5","洋红","#F551A2"],["E6","玫红","#F13D74"],["E7","酒红","#C63478"],["E8","淡粉","#FFDBE9"],["E9","紫粉","#E970CC"],["E10","深紫红","#D33793"],["E11","肉粉","#FCDDD2"],["E12","樱花粉","#F78FC3"],["E13","暗紫红","#B5006D"],["E14","蜜桃粉","#FFD1BA"],["E15","粉棕","#F8C7C9"],["E16","米粉","#FFF3EB"],["E17","浅桃","#FFE2EA"],["E18","芙蓉粉","#FFC7DB"],["E19","胭脂粉","#FEBAD5"],["E20","灰粉","#D8C7D1"],["E21","玫瑰灰","#BD9DA1"],["E22","紫灰","#B785A1"],["E23","暗紫灰","#937A8D"],["E24","紫藤","#E1BCE8"],["F1","珊瑚红","#FD957B"],["F2","正红","#FC3D46"],["F3","火红","#F74941"],["F4","大红","#FC283C"],["F5","中国红","#E7002F"],["F6","栗棕","#943630"],["F7","暗酒红","#971937"],["F8","深红","#BC0028"],["F9","玫瑰红","#E2677A"],["F10","棕褐","#8A4526"],["F11","深棕","#5A2121"],["F12","桃红","#FD4E6A"],["F13","橘红","#F35744"],["F14","浅红","#FFA9AD"],["F15","暗红","#D30022"],["F16","浅棕","#FEC2A6"],["F17","赤褐","#E69C79"],["F18","焦糖","#D37C46"],["F19","砖红","#C1444A"],["F20","灰粉棕","#CD9391"],["F21","浅玫红","#F7B4C6"],["F22","浅桃红","#FDC0D0"],["F23","橙红","#F67E66"],["F24","藕粉","#E698AA"],["F25","朱砂红","#E54B4F"],["G1","浅肤色","#FFE2CE"],["G2","肤色","#FFC4AA"],["G3","自然肤","#F4C3A5"],["G4","小麦色","#E1B383"],["G5","琥珀","#EDB045"],["G6","深琥珀","#E99C17"],["G7","巧克力","#9D5B3E"],["G8","暗棕","#753832"],["G9","驼色","#E6B483"],["G10","焦橙","#D98C39"],["G11","沙色","#E0C593"],["G12","蜜桃橙","#FFC890"],["G13","赤棕","#B7714A"],["G14","灰棕","#8D614C"],["G15","米黄","#FCF9E0"],["G16","杏色","#F2D9BA"],["G17","咖啡","#78524B"],["G18","淡肤色","#FFE4CC"],["G19","橙棕","#E07935"],["G20","铁锈红","#A94023"],["G21","黄棕","#B88558"],["H1","纯白","#FDFBFF"],["H2","雪白","#FEFFFF"],["H3","浅灰","#B6B1BA"],["H4","中灰","#89858C"],["H5","深灰","#48464E"],["H6","炭灰","#2F2B2F"],["H7","纯黑","#000000"],["H8","藕灰","#E7D6DB"],["H9","银灰","#EDEDED"],["H10","暖灰","#EEE9EA"],["H11","蓝灰","#CECDD5"],["H12","象牙白","#FFF5ED"],["H13","米白","#F5ECD2"],["H14","青灰","#CFD7D3"],["H15","雾灰","#98A6A8"],["H16","墨黑","#1D1414"],["H17","冷灰","#F1EDED"],["H18","乳白","#FFFDF0"],["H19","暖白","#F6EFE2"],["H20","钢灰","#949FA3"],["H21","奶油白","#FFFBE1"],["H22","淡紫灰","#CACAD4"],["H23","橄榄灰","#9A9D94"],["M1","莫兰迪绿","#BCC6B8"],["M2","莫兰迪灰绿","#8AA386"],["M3","灰青","#697D80"],["M4","莫兰迪米","#E3D2BC"],["M5","灰米","#D0CCAA"],["M6","灰卡其","#B0A782"],["M7","灰驼","#B4A497"],["M8","灰玫","#B38281"],["M9","莫兰迪灰棕","#A58767"],["M10","莫兰迪灰紫","#C5B2BC"],["M11","灰紫红","#9F7594"],["M12","深灰紫","#644749"],["M13","灰橙","#D19066"],["M14","灰红","#C77362"],["M15","莫兰迪中灰","#757D78"]];

  var SERIES_LABELS = {
    A: "黄橙系",
    B: "绿色系",
    C: "蓝青系",
    D: "紫色系",
    E: "粉红系",
    F: "红色系",
    G: "棕肤系",
    H: "黑白灰",
    M: "莫兰迪",
  };

  function hexToRgb(hex) {
    var s = String(hex || "").trim().replace(/^#/, "");
    if (s.length === 3) s = s[0] + s[0] + s[1] + s[1] + s[2] + s[2];
    if (!/^[0-9a-fA-F]{6}$/.test(s)) return null;
    var n = parseInt(s, 16);
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
  }

  function srgbToLinear(c) {
    var v = c / 255;
    return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  }

  // Björn Ottosson's Oklab perceptual color space
  function rgbToOklab(r, g, b) {
    var lr = srgbToLinear(r);
    var lg = srgbToLinear(g);
    var lb = srgbToLinear(b);
    var l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
    var m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
    var s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
    return {
      L: 0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s,
      a: 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
      b: 0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s,
    };
  }

  function oklabDistSq(c1, c2) {
    var dL = c1.L - c2.L;
    var da = c1.a - c2.a;
    var db = c1.b - c2.b;
    return dL * dL + da * da + db * db;
  }

  var COLORS = [];
  var BY_CODE = {};
  var BY_NAME = {};
  var BY_SERIES = {};

  for (var i = 0; i < RAW_MARD_221.length; i++) {
    var row = RAW_MARD_221[i];
    var rgb = hexToRgb(row[2]);
    var lab = rgbToOklab(rgb.r, rgb.g, rgb.b);
    var series = row[0].charAt(0);
    var lum = (0.299 * rgb.r + 0.587 * rgb.g + 0.114 * rgb.b) / 255;
    var entry = {
      idx: i + 1,
      code: row[0],
      name: row[1],
      hex: row[2],
      series: series,
      r: rgb.r,
      g: rgb.g,
      b: rgb.b,
      lab: lab,
      textColor: lum > 0.56 ? "#1E1B18" : "#FAF7F2",
    };
    COLORS.push(entry);
    BY_CODE[entry.code.toUpperCase()] = entry;
    BY_NAME[entry.name] = entry;
    if (!BY_SERIES[series]) BY_SERIES[series] = [];
    BY_SERIES[series].push(entry);
  }

  function matchNearestRgb(r, g, b, allowedCodes) {
    var target = rgbToOklab(r, g, b);
    var best = COLORS[0];
    var bestD = Infinity;
    if (allowedCodes && allowedCodes.length) {
      for (var i = 0; i < allowedCodes.length; i++) {
        var c = BY_CODE[String(allowedCodes[i]).toUpperCase()];
        if (!c) continue;
        var d = oklabDistSq(target, c.lab);
        if (d < bestD) { bestD = d; best = c; }
      }
      return { color: best, delta: Math.sqrt(bestD) };
    }
    for (var j = 0; j < COLORS.length; j++) {
      var col = COLORS[j];
      var dist = oklabDistSq(target, col.lab);
      if (dist < bestD) { bestD = dist; best = col; }
    }
    return { color: best, delta: Math.sqrt(bestD) };
  }

  /**
   * Resolves any MARD code ("A14"), Chinese name ("朱红"), or hex ("#FD543D") into a canonical MARD entry.
   * Returns null for empty markers ("-", ".", "empty", "none", "transparent").
   */
  function resolveColor(input) {
    if (input == null) return null;
    var s = String(input).trim();
    if (!s || s === "-" || s === "." || s === "empty" || s === "none" || s === "transparent") {
      return null;
    }
    var up = s.toUpperCase();
    if (BY_CODE[up]) return BY_CODE[up];
    if (BY_NAME[s]) return BY_NAME[s];
    var rgb = hexToRgb(s);
    if (rgb) return matchNearestRgb(rgb.r, rgb.g, rgb.b).color;
    return null;
  }

  /**
   * Quantizes an RGBA ImageData pixel buffer (w x h) into a MARD 221 code grid.
   * Supports optional maxColors (e.g. 12 / 16 / 24) by keeping the most salient/frequent MARD colors
   * and remapping minority colors via Oklab distance.
   */
  function quantizeRgbaToMardGrid(rgba, width, height, options) {
    var opts = options || {};
    var maxColors = Number(opts.maxColors) || 0;
    var alphaThreshold = opts.alphaThreshold != null ? Number(opts.alphaThreshold) : 96;
    var total = width * height;
    var rawCodes = new Array(total);
    var freq = {};

    for (var i = 0; i < total; i++) {
      var off = i * 4;
      var a = rgba[off + 3];
      if (a < alphaThreshold) {
        rawCodes[i] = null;
        continue;
      }
      var matched = matchNearestRgb(rgba[off], rgba[off + 1], rgba[off + 2]).color;
      rawCodes[i] = matched.code;
      freq[matched.code] = (freq[matched.code] || 0) + 1;
    }

    var distinct = Object.keys(freq);
    if (maxColors > 0 && distinct.length > maxColors) {
      // Greedily pick top frequent colors while encouraging perceptual diversity
      distinct.sort(function (a, b) { return freq[b] - freq[a]; });
      var kept = [];
      for (var k = 0; k < distinct.length && kept.length < maxColors; k++) {
        var cand = BY_CODE[distinct[k]];
        if (!cand) continue;
        var tooClose = false;
        if (kept.length >= Math.floor(maxColors * 0.6)) {
          for (var m = 0; m < kept.length; m++) {
            if (oklabDistSq(cand.lab, BY_CODE[kept[m]].lab) < 0.0022) {
              tooClose = true;
              break;
            }
          }
        }
        if (!tooClose) kept.push(cand.code);
      }
      for (var f = 0; f < distinct.length && kept.length < maxColors; f++) {
        if (kept.indexOf(distinct[f]) === -1) kept.push(distinct[f]);
      }
      var remapCache = {};
      for (var p = 0; p < total; p++) {
        var code = rawCodes[p];
        if (!code || kept.indexOf(code) !== -1) continue;
        if (!remapCache[code]) {
          var srcCol = BY_CODE[code];
          remapCache[code] = matchNearestRgb(srcCol.r, srcCol.g, srcCol.b, kept).color.code;
        }
        rawCodes[p] = remapCache[code];
      }
    }

    return rawCodes;
  }

  return {
    COLORS: COLORS,
    BY_CODE: BY_CODE,
    BY_NAME: BY_NAME,
    BY_SERIES: BY_SERIES,
    SERIES_LABELS: SERIES_LABELS,
    hexToRgb: hexToRgb,
    rgbToOklab: rgbToOklab,
    matchNearestRgb: matchNearestRgb,
    resolveColor: resolveColor,
    quantizeRgbaToMardGrid: quantizeRgbaToMardGrid,
  };
});
