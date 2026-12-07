---
name: han-chat-card-forward
description: Standardizes forwarding records, routes, bills, letters, or items from any Ano-Phone/Milvus-Phone app, mini-game, or workshop into 传讯 (chat) as interactive custom cards. Handles single-character target picking (paired with han-avatar-delivery), mainline vs branch timeline selection (主线/支线 via ChatBranchTimelineEngine), type-safe chatHistoryStore persistence, compact clickable React chat bubbles, read-only detail modals, and LLM context formatting so AI characters can read and reply to forwarded cards. Use whenever adding a forward-to-chat feature or custom chat card bubble to any app, game, or workshop.
---

# Ano-Phone / Milvus-Phone 传讯卡片转发标准工作流（含主线 / 支线）

本 Skill 沉淀自 `Milvus/couple_bill_forward_engine.js`、`Milvus/star_isle_letter_forward_engine.js` 与 `Milvus/han_yilutong_char_inquiry_engine.js` 的成熟落地架构，用于在任意应用、小游戏或工坊中快速接入 **「转发卡片给传讯名士（支持主线/支线）」** 全链路。

---

## 一、架构红线

1. **独立模块化引擎 + 极薄埋点**：
   - 所有转发目标选择器、消息构造、主线/支线落库、气泡 React 组件、只读详情弹窗、LLM 格式化器全部写在独立模块 `Milvus/<module>_forward_engine.js`（或对应业务引擎内）；
   - `Milvus/app.min.js` **仅加 2 处 3 行路由钩子**（气泡渲染分发 + LLM 上下文格式化分发），绝不膨胀主包。
2. **配合 `han-avatar-delivery`**：
   - 转发名单抽屉中的传讯名士筛选与头像解析，必须严格按 `han-avatar-delivery` Skill 执行（剔除群聊/空名元数据，保留 `Number` + `String` 双键查 `avatarStore`）。
3. **全程零 Emoji**：转发图标、弹窗图标与卡片装饰均采用手绘极简古风 SVG。

---

## 二、标准转发 5 步实现

### Step 1：构造转发卡片消息体（`type: "<module>_card"`）

```js
function buildForwardCardMessage(record, opts) {
  var now = Date.now();
  var d = new Date(now);
  var pad2 = function (n) { return n < 10 ? "0" + n : String(n); };
  var timeStr = pad2(d.getHours()) + ":" + pad2(d.getMinutes());
  return {
    id: "fwd_" + now + "_" + Math.random().toString(36).slice(2, 6),
    type: "<module>_card",          // 唯一消息类型，如 yilutong_inquiry_card
    isMe: true,
    sender: "user",
    timestamp: now,
    time: timeStr,
    text: "[模块名] " + title,       // 会话列表预览兜底文案
    content: {
      title: title,                  // 卡片表面展示的精简标题
      inquirerName: ownerOrInquirer, // 归属人 / 咨询人
      // ...完整详情字段（点开卡片时在只读弹窗中展示）
      forwardNote: String((opts && opts.forwardNote) || "").trim().slice(0, 120)
    }
  };
}
```

### Step 2：主线 / 支线时间线选择（`ChatBranchTimelineEngine`）

用户点击转发名单中的目标名士后，**必须**先探测并拉起主线/支线选择器：

```js
var baseId = targetChar.rawId !== undefined ? targetChar.rawId : targetChar.id;
var timelineOpt = { storageId: baseId, branchId: "main", isBranch: false, timelineLabel: "主线" };

if (window.ChatBranchTimelineEngine && typeof window.ChatBranchTimelineEngine.pickTimelineForChar === "function") {
  var pickedTl = await window.ChatBranchTimelineEngine.pickTimelineForChar({
    rawId: baseId,
    id: baseId,
    name: targetChar.name
  });
  if (!pickedTl) return; // 用户取消了时间线选择
  timelineOpt = pickedTl;
}
```

### Step 3：双轨落库与传讯实时刷新（主线保留原始键类型！）

- **主线**：`targetStorageId` **严格保留 `rawBaseId` 原始类型**（`Number` 不强转 `String`），写入 `chatHistoryStore.saveMessage`，并同步 `t8_chat_history_*`、`t8_chat_list` 与 `chatCharacterStore.save(targetChar.rawObj)`；
- **支线**：`targetStorageId = String(timelineOpt.storageId)`，写入后调用 `ChatBranchTimelineEngine.updateBranchPreviewAfterForward(rawBaseId, timelineOpt.branchId, previewText, now)`；
- 若用户填写了 `forwardNote`，紧随卡片追加一条 `type: "text"` 附言消息；
- 落库完成后统一派发刷新事件：
  ```js
  window.dispatchEvent(new CustomEvent("milvusChatMessagesUpdated", { detail: { chatId: targetStorageId, isBranch: isBranch } }));
  window.dispatchEvent(new CustomEvent("reloadChats"));
  window.dispatchEvent(new CustomEvent("t8-chat-updated", { detail: { chatId: targetStorageId, isBranch: isBranch } }));
  ```

### Step 4：精简卡片气泡 + 只读详情弹窗 + LLM 格式化器

1. **气泡组件**（挂载到 `window.<Module>CardBubble`）：
   - 卡片表面保持克制雅致（如只展示**模块头标 + 标题 + 咨询人/归属人 + `详情 ›`**），避免把整屏文字塞进聊天气泡；
   - 点击卡片打开只读详情弹窗（`openDetailModal(content, null, { readOnly: true })`），**隐藏删除按钮**，防止在聊天页误删源数据。
2. **LLM 格式化器**（挂载到 `window.format<Module>CardForLLM`）：
   - 返回标准 `{ role: msg.isMe === false ? "assistant" : "user", content: "[用户从...转发了...] ..." }`，把标题、咨询人、核心详情与附言清晰拼成结构化文本，确保用户在传讯中触发 AI 回复时名士能准确读懂卡片并接话。

### Step 5：`Milvus/app.min.js` 两处极薄路由接入

1. **LLM 上下文分发处**（参考 `couple_bill_forward_card` 附近）：
   ```js
   if (m.type === "<module>_card" && window.format<Module>CardForLLM) {
     return window.format<Module>CardForLLM(m, chatData);
   }
   ```
2. **传讯消息气泡渲染处**（参考 `CoupleBillForwardCardBubble` 附近）：
   ```js
   ) : msg.type === "<module>_card" && window.<Module>CardBubble ? /* @__PURE__ */ React.createElement(
     window.<Module>CardBubble,
     { msg, chatData }
   ```
3. **缓存版本号**：每次改动独立引擎，同步递增 `index.html` 中对应 `<script src="Milvus/xxx.js?v=...">`。

---

## 三、最小验收清单

1. **双端转发入口**：卡片上转发图标位于删除按钮左侧，且 `e.stopPropagation()` 防止触发卡片自身点击事件。
2. **主线/支线校验**：
   - 发往主线时 `storageId` 保持原始类型（如 `number`）；
   - 发往支线时写入 `storageId = "<id>__branch_<branchId>"` 并触发 `updateBranchPreviewAfterForward`。
3. **气泡与详情**：传讯中卡片只显示精简标题与归属人/咨询人，点击可展开完整只读详情弹窗。
4. **AI 可读**：`format<Module>CardForLLM(cardMsg)` 输出包含全部关键字段，且 `node --check Milvus/app.min.js` 通过。

