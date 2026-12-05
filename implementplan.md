# 传讯 · 平行支线「增量合流 / 转正覆盖主线」&「跨应用定向转发至支线」实施策划案

> **核心理念**：把「主线 / 支线」做成**零后悔成本的平行时间线系统**——在支线里聊出更好的感觉时，可随时无损合流或安全转正为主线；同时当某条支线剧情需要看到绣衣楼公告、捡手机、星屿书信/漂流瓶或另一段合并聊天记录时，转发时可精准投递到该支线时间线，不污染主线。
>
> **架构原则**：严格保持 `Milvus/app.min.js` 整洁不膨胀，采用 **「1 个独立模块化引擎（`Milvus/chat_branch_timeline_engine.js`）+ `app.min.js` 1 处 ≤10 行埋点 + 3 个独立转发引擎 3 行接入」** 架构。全程 **零 Emoji**、**零数据库版本升级**。

---

## 一、 总体架构与工作流

```
┌─────────────────────────────────────────────────────────────────────────┐
│ 场景 1：支线聊得更有感觉 → 在「支线抽屉」点该支线的「合流」按钮             │
│   ├─ 模式 A：增量合流到主线（自动剥离分叉前的重复历史，仅追加新增对话）      │
│   └─ 模式 B：转正覆盖主线（强制先自动备份旧主线为新支线，再将本支线升为主线） │
└───────────────────────────────────┬─────────────────────────────────────┘
                                    ▼
┌─────────────────────────────────────────────────────────────────────────┐
│           新建独立引擎：Milvus/chat_branch_timeline_engine.js            │
│  1. mergeBranchIntoMain({ charId, branch, mode: "append"|"promote" })   │
│  2. openBranchMergeModal(...) —— 可视化预览（新增条数 / 自动备份提示）      │
│  3. getBranchesForChar(charId) —— 读取某名士全部平行支线                   │
│  4. pickTimelineForChar(charItem) —— 零打扰智能时间线选择器                │
│     • 若该名士无支线 → 零弹窗直接走主线                                    │
│     • 若该名士有支线 → 弹出极简浮层选「主线」或任一「支线」                 │
│  5. saveMessageToTimeline(target, msgs) —— 写入对应主线/支线并刷新预览     │
└───────────────────────────────────▲─────────────────────────────────────┘
                                    │ 独立模块内各加 3 行调用（0 改 app.min.js）
┌───────────────────────────────────┴─────────────────────────────────────┐
│ 场景 2：跨应用转发需要给某条支线看（自动支线感知）                          │
│  • 绣衣楼公告 & 捡手机转发（Milvus/xiuyi_forward_engine.js）               │
│  • 传讯多选合并转发（Milvus/chat_merge_forward_engine.js）                 │
│  • 星屿信匣书信 & 星海漂流瓶转发（Milvus/star_isle_letter_forward_engine.js）│
└─────────────────────────────────────────────────────────────────────────┘
```

---

## 二、 模块一详细设计：支线合流回主线（增量合流 / 转正覆盖）

### 2.1 模式 A：增量合流到主线（Smart Delta Append）
- **适用场景**：用户新开了一条空白支线（或从主线分叉出一段甜蜜番外），聊完觉得「这段剧情太好了，想接在主线后面让主线记住」。
- **核心算法（智能去重，杜绝重复消息）**：
  1. 分别从 `chatHistoryStore.getMessages` 读取主线 `mainMsgs` 与该支线 `branchMsgs`；
  2. 构建主线已有消息集合：`mainIdSet`（按 `String(m.id)`）+ 末尾内容指纹（防止分叉克隆时被重新生成了新 `id` 的旧消息被重复追加！）；
  3. 仅提取支线中 **不属于主线已有历史的新增消息 `deltaMsgs`**；
  4. 若 `deltaMsgs.length === 0`，友好提示「该支线相比主线暂无新增对话，无需合流」；
  5. 在主线末尾插入 1 条淡灰居中时间线标记消息（`{ id, type: "system", tap: true, text: "— 以下 " + deltaMsgs.length + " 条对话自支线「" + branch.title + "」合流 —" }`），随后拼接 `deltaMsgs` 并写入主线 `chatHistoryStore.saveMessages(charId, mergedMain)`；
  6. 同步更新 `t8_chat_list` / `chatCharacterStore` 的主线最新预览，并派发 `reloadChats` + `chatHistoryUpdated`。

### 2.2 模式 B：以本支线转正覆盖主线（Promote with Mandatory Auto-Backup）
- **适用场景**：用户从主线某个节点分叉出去后，新支线走向比原主线满意得多，想直接让这条支线**取代原主线**继续往下聊。
- **零后悔安全机制（强制自动归档旧主线）**：
  1. 先把当前原主线 `mainMsgs`（若非空）完整复制保存为一条全新的归档支线：
     - `backupBranchId = "b_main_bak_" + Date.now()`
     - 存储键：`${charId}__branch_${backupBranchId}`
     - 标题：`原主线归档 · MM/DD HH:mm`
     - 追加进 `USER_SETTINGS -> chat_branches_${charId}` 列表顶部；
  2. 再将当前支线 `branchMsgs` 写入主线 `chatHistoryStore.saveMessages(charId, branchMsgs)`；
  3. 可选勾选「转正后移除原支线副本」（默认保留，方便随时对照）；
  4. 回调通知 `ChatDetail` 刷新支线列表、自动切回主线并重新加载最新主线消息！
  - **结果**：旧主线永远不会丢，随时可在支线抽屉里切回去查看或再次转正！

### 2.3 「合流主线」可视化弹窗（零 Emoji）
- 展示当前支线名、主线现有条数、本支线总条数与**精确计算出的可增量新增条数**；
- 清晰列出两张可选卡片：
  - **增量合流至主线**：保留主线全部旧对话，仅把本支线新增的 N 条对话顺延接入主线末尾；
  - **转正覆盖主线（自动备份旧主线）**：自动把当前主线归档为「原主线归档」支线，再将本支线设为新主线；
- 底部提供「确认执行」按钮，执行完成后自动刷新视图并弹出清晰 Toast。

---

## 三、 模块二详细设计：跨应用转发支持「定向投递至指定支线」

### 3.1 零打扰智能选择器 `pickTimelineForChar(charItem)`
为了既能精准转发给支线，又不给绝大多数「没开支线」的名士增加哪怕一次多余点击：
1. 在用户于转发弹窗点击某位名士「发送」时，引擎静默调用 `getBranchesForChar(charItem.rawId)` 读取 `USER_SETTINGS -> chat_branches_${charId}`；
2. **若该名士没有支线（0 条）**：**零弹窗打扰**，立即返回 `{ storageId: charItem.rawId, branchId: "main", timelineLabel: "主线" }` 直接发送；
3. **若该名士有 ≥1 条支线**：瞬间弹出极简的「选择投递时间线」小浮层：
   - 第 1 项：**`主线对话`**（默认推荐）
   - 后续项：逐条列出该名士的全部平行支线（展示支线名 + 情景摘要/最近预览）；
   - 点击任意一项立即将卡片投递到对应的 `storageId`（主线为 `charId`，支线为 `${charId}__branch_${branchId}`）：
     - 若投递到主线：照常更新 `t8_chat_list` & `chatCharacterStore` 预览；
     - 若投递到支线：**不污染主线列表预览**，改为更新 `chat_branches_${charId}` 中对应支线的 `lastPreview` 与 `updatedAt`，并派发 `chatHistoryUpdated`（如果用户此刻正好停留在那条支线里，页面立即刷新显示新卡片！）。

### 3.2 全站三大转发引擎一键接入（零改动 `app.min.js`）
- `Milvus/xiuyi_forward_engine.js`（绣衣楼公告 & 捡手机转发）
- `Milvus/chat_merge_forward_engine.js`（传讯多选合并转发）
- `Milvus/star_isle_letter_forward_engine.js`（星屿信匣书信 & 星海漂流瓶转发）
- 三个引擎在落盘前统一调用 `window.ChatBranchTimelineEngine.pickTimelineForChar(charItem)` 即可全部自动获得「有支线时选时间线、无支线时直发主线」的能力！

---

## 四、 潜在技术问题与针对性解决方案

| 潜在问题 | 针对性解决方案 |
| :--- | :--- |
| **1. 分叉支线克隆时若重新生成了消息 ID，增量合流会把主线旧消息重复写一遍** | 双重去重校验：先按 `String(m.id)` 匹配；再对时间戳+文本前 40 字+`isMe` 建立内容指纹比对，100% 剔除分叉点前的共享祖先消息，只取真正的新增支线对话。 |
| **2. 合流/转正后，如果用户当前正停留在 `ChatDetail`，界面上的 `messages` 没立刻更新** | 弹窗回调支持 `onMerged({ nextBranches, switchToMain: true })`，自动调用 `ChatDetail` 的 `setChatBranches`、重置 `loadedChatIdRef.current = null` 并切换到 `"main"` 触发重新拉取主线，所见即所得。 |
| **3. 支线合并进主线时，支线看门狗（`__MILVUS_ACTIVE_CHAT_STORAGE__`）会不会误拦截？** | 绝对注意！在 `mergeBranchIntoMain` 执行主线写入前，显式设置 `window.__MILVUS_ALLOW_MAINLINE_MERGE__ = true`（`try / finally` 立即复位），让 `BranchMainlineGuard` 精准放行合法的显式合流/转正写入，同时继续拦截意外的隐式串写！ |
| **4. 转发给某条支线时，如何让主线列表不被支线卡片预览覆盖？** | 投递目标为支线时，只更新 `chat_branches_${charId}` 中该支线的 `lastPreview` 与 `updatedAt`，不覆盖 `t8_chat_list` 主线预览，保持主线/支线彻底隔离。 |

---

## 五、 分阶段实施计划

### 阶段一：新建独立引擎 `Milvus/chat_branch_timeline_engine.js` + 看门狗协同（零改动 `app.min.js`）
1. 创建 `Milvus/chat_branch_timeline_engine.js`，实现：
   - `computeBranchDelta(mainMsgs, branchMsgs)`（双重去重增量计算）
   - `mergeBranchIntoMain({ charId, branch, mode, removeSourceBranch })`（增量合流 + 强制自动备份转正覆盖）
   - `openBranchMergeModal(opts)`（可视化合流弹窗）
   - `getBranchesForChar(charId)` & `pickTimelineForChar(charItem)` & `updateBranchPreviewAfterForward(...)`
2. 在 `Milvus/auto_moment_scheduler_engine.js` 的 `BranchMainlineGuard` 中增加 1 行 `if (global.__MILVUS_ALLOW_MAINLINE_MERGE__)` 白名单放行合法合流；
3. 在 `index.html` 引入 `Milvus/chat_branch_timeline_engine.js`，运行 `node --check` 与 Node 沙箱测试（验证分叉去重、增量合流、转正覆盖自动备份旧主线、以及无支线直发主线/有支线选支线路由）。

### 阶段二：`app.min.js` 1 处 ≤12 行埋点 + 3 大转发引擎接入 + 全链路验收
1. `Milvus/app.min.js` 支线抽屉（约 `118120` 行）：每条支线行增加 1 个「合流」按钮，调用 `window.ChatBranchTimelineEngine.openBranchMergeModal(...)`；
2. 在 `xiuyi_forward_engine.js`、`chat_merge_forward_engine.js`、`star_isle_letter_forward_engine.js` 3 个独立模块中接入 `pickTimelineForChar`（有支线时自动弹出时间线选择）；
3. 更新 `index.html` 缓存版本号，运行 `node --check` 与端到端验收。

---

> 请审阅本策划案。确认后回复 **「开始阶段一」** 我即刻构建独立引擎并完成阶段一沙箱验收。
