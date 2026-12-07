---
name: han-minigame-mobile-hud
description: Standardizes mobile-first, non-overlapping top HUD layouts and minimalist hand-drawn vector SVG UI for Ano-Phone/Milvus-Phone mini-games (especially 修武扬文 training games like 木桩、蹴鞠、射箭、敏捷、划船、音律、二零四八、记忆、东汉尼拔、五子棋、消消乐、黄金矿工). Eliminates colliding hardcoded absolute top bars, broken Emoji tofu boxes, and wrapped pill buttons on narrow mobile viewports (320px-414px). Use whenever redesigning or fixing mini-game HUD layouts, overlapping controls, or broken Emoji icons.
---

# 修武扬文 / 小游戏移动端防遮挡流式 HUD 与手绘矢量 UI 规范

本 Skill 沉淀自「修武扬文 · 木桩训练（`JumpGamePage`）」的 UI 重构实践，用于批量将旧版多行写死 `position: absolute; top: ...`、含破损 Emoji 且在手机窄屏下互相盖死的小游戏 HUD，统一改写为**清爽、永不重叠、全手绘极简古风 SVG** 的移动端流式布局。

---

## 一、三大反模式（改造时必须彻底清除）

1. **禁止多行写死绝对 `top` 坐标**：
   - 严禁把第 1 行写死 `top: 12px`、第 2 行 `top: 48px`、第 3 行 `top: 84px`。手机窄屏下一旦任意按钮换行，上行高度撑大就会直接压死下行按钮。
2. **禁止在 HUD 和入口图标中使用 Emoji**：
   - 如 `🪵`（Unicode 13.0 在部分设备直接裂成豆腐块 `[X]`）、`💰`、`🚩`、`🎨`、`💬`、`❤️`、`🤖`、`👆` 等全部替换为内联手绘极简 `<svg>`（`strokeWidth: 1.8~2.2`, `strokeLinecap: "round"`, `strokeLinejoin: "round"`）。
3. **禁止长文案挤爆 320px~375px 窄屏**：
   - 所有胶囊按钮必须强制 `whiteSpace: "nowrap"` 与 `flexShrink: 0`；
   - 紧凑文案映射：`自己玩 / 看Ta操作` → **`自玩 | TA玩`**，`金库收益: +N 铢` → **`[铜钱SVG] +N铢`**，`换外观` → **`[星菱SVG] 外观`**，`局内小窗` → **`[气泡SVG] 小窗`**。

---

## 二、标准单一纵向流式 HUD 骨架（永不遮挡）

使用**唯一一个**顶部定位容器，内部用 `flexDirection: "column"` + `gap: "6px"` 自然堆叠，无论屏幕多窄或安全区多高都**绝对不会互相重叠**；外层 `pointerEvents: "none"` 保证不吞掉游戏画布触控，仅在含交互按钮的行上开启 `pointerEvents: "auto"`：

```js
// 外层唯一容器
React.createElement("div", {
  style: {
    position: "absolute",
    top: "max(10px, env(safe-area-inset-top))",
    left: 10,
    right: 10,
    display: "flex",
    flexDirection: "column",
    gap: "6px",
    pointerEvents: "none",
    zIndex: 100
  }
},
  // Row 1（核心控制行，pointerEvents: "auto"）：左 [退出 + 自玩|TA玩] | 右 [铜钱 +N铢 / 得分]
  React.createElement("div", { style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: "6px", pointerEvents: "auto" } }, ...),

  // Row 2（关卡与工具行，pointerEvents: "auto"）：左 [关卡名 + TA代打密探名牌] | 右 [外观 / 小窗 / 重开]
  React.createElement("div", { style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: "6px", pointerEvents: "auto" } }, ...),

  // Row 3（纯状态提示行，pointerEvents: "none"）：左 [剩余次数 / 倒计时] | 右 [步骤进度点]
  React.createElement("div", { style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px", pointerEvents: "none" } }, ...)
)
```

> 若某小游戏信息更少（只有 2 行），直接省略 Row 3 即可；所有按钮点击事件务必保留 `e.stopPropagation()`，避免误触底层画布的 `onPointerDown` / 跳跃 / 发射逻辑。

---

## 三、统一配色与质感规范（宣纸朱墨 × 磨砂玻璃）

| 控件类型 | 推荐视觉 Token |
| :--- | :--- |
| **深色墨绿磨砂胶囊**（退出、关卡、状态、底部提示） | `background: "rgba(44, 48, 42, 0.72)"`, `backdropFilter: "blur(6px)"`, `color: "#FAF6EE"`, `border: "1px solid rgba(255,255,255,0.2)"`, `borderRadius: 999` |
| **浅色宣纸工具胶囊**（模式切换、外观、小窗、密探名牌） | `background: "rgba(255, 252, 246, 0.92)"`, `backdropFilter: "blur(6px)"`, `color: "#5C4738"`, `border: "1px solid #D4B88A"`, `borderRadius: 999` |
| **朱砂高亮胶囊**（金库收益、TA玩激活态、未读徽标） | `background: "rgba(196, 99, 62, 0.92)"`, `color: "#FFF9F0"`（金额高亮 `#FFE58F`） |
| **黛绿激活态**（自玩激活态） | `background: "#4F5D50"`, `color: "#FFF"` |
| **修武扬文列表入口图标框** | `width: 40, height: 40, borderRadius: "10px", background: "linear-gradient(135deg, #f3e8d8 0%, #e6d4bc 100%)", border: "1px solid #d8c2a4", color: "#6E4B32"` + 22px 手绘主题 SVG |

---

## 四、常用手绘极简矢量 SVG 速查表（`viewBox="0 0 24 24"`）

- **退出返回箭头**：`<path d="M15 18l-6-6 6-6" />`
- **铜钱 / 金库收益**：`<circle cx="12" cy="12" r="9" /><rect x="9" y="9" width="6" height="6" rx="0.8" />`
- **关卡小旗**：`<path d="M5 21V4" /><path d="M5 5h12l-2.5 4L17 13H5" />`
- **密探人物轮廓**：`<circle cx="12" cy="8" r="4" /><path d="M5 20a7 7 0 0 1 14 0" />`
- **换外观（星菱）**：`<path d="M12 3l3 4 4 1-2 4 1 5-6 3-6-3 1-5-2-4 4-1 3-4z" />`
- **局内小窗气泡**：`<path d="M21 12a8 8 0 0 1-8 8H5l-2 2V12a8 8 0 0 1 8-8h2a8 8 0 0 1 8 8z" />`
- **生命/剩余次数（朱心）**：`<path d="M12 21s-7.5-4.7-9.5-9A5.4 5.4 0 0 1 12 6.2 5.4 5.4 0 0 1 21.5 12c-2 4.3-9.5 9-9.5 9z" />`
- **完成勾号**：`<polyline points="20 6 9 17 4 12" />`
- **重开 / 刷新**：`<path d="M21 12a9 9 0 1 1-2.64-6.36" /><polyline points="21 3 21 9 15 9" />`
- **暂停**：`<rect x="6" y="5" width="4" height="14" rx="1" /><rect x="14" y="5" width="4" height="14" rx="1" />`

---

## 五、最小验收清单

每次重构一个小游戏页面后，务必核验：
1. `node --check Milvus/app.min.js`（或对应模块文件）语法无误；
2. 该小游戏顶部 HUD 区块内 **0 个 Emoji**（正则 `/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u` 匹配为空）；
3. 顶部 HUD 仅存在 **1 个** 绝对定位容器，内部完全由 Flex 纵向流排布，无硬编码 `top: 48px / 84px` 等互压行；
4. 所有胶囊按钮均设置 `whiteSpace: "nowrap"` 且保留 `e.stopPropagation()`，不阻断画布交互、不丢失原有结算/换外观/小窗/代打功能。

