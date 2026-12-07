---
name: han-avatar-delivery
description: Standardizes 传讯名士 character list filtering and character/user avatar resolution and delivery across Ano-Phone/Milvus-Phone apps, mini-games, standalone DOM engines, and iframe bridges. Prevents broken avatar images caused by type-sensitive IndexedDB avatarStore keys (Number vs String), missing 绣衣楼头像 fallbacks, idb persona avatar refs, and leaked group chats or unnamed metadata records. Use whenever displaying 传讯名士 lists, rendering character or user avatars, or passing avatars to new apps, games, drawers, cards, or iframes.
---

# Ano-Phone / Milvus-Phone 名士列表过滤与头像传递标准规范

本 Skill 沉淀自「谁在说谎」（`LyingRulesGhostPage` / `WaterMirrorAvatar` / `UniversalAvatarLoader`）与「东汉驿路通」（`Milvus/han_yilutong_char_inquiry_engine.js`）的实战排坑，旨在让所有新应用、小游戏、独立模块引擎与 iframe 桥接**一次性正确渲染传讯名士名单与头像**，彻底杜绝破图与群聊混入。

---

## 一、三大高频坑点（必读）

1. **巨坑 1：把 `c.avatar` 直接塞进 `<img src>` 导致全部破图**
   - `chatCharacterStore.getAll()` 返回的 `c.avatar` 往往不是图片 URL，而是 `window.avatarStore`（IndexedDB `AVATARS` 仓库）中的索引键。直接写 `<img src="${c.avatar}">` 会触发 404 破图。
2. **巨坑 2：IndexedDB `avatarStore.get(id)` 严格区分 `Number` 与 `String`**
   - `Milvus/db.js` 中 `avatarStore.get(id)` 直接调用 `store.get(id)`。
   - 若名士档案中的 `c.avatar` 或 `c.id` 是数字键（例如 `1001`），代码一旦做了 `String(v)` 再去查 `avatarStore.get("1001")`，会返回 `undefined`，导致头像全部回退成首字占位！
   - **铁律**：必须保留原始 `Number` 类型，并对纯数字字符串自动进行 `Number` + `String` 双键试探。
3. **巨坑 3：未过滤 `chatCharacterStore.getAll()` 中的群聊与系统元数据**
   - `chatCharacterStore.getAll()` 混存了群聊（如 `isGroup: true`、`id` 以 `group` 开头、带 `members` 数组）以及样式/朋友圈/空名元数据（如 `style_*`、`moments_data`、`name: ""`）。不过滤就会出现群聊卡片或一堆「传讯名士」空卡。

---

## 二、标准单人名士过滤规则

所有需要列出「传讯名士」的模块，必须先用 `isValidSingleCharacter(c)` 过滤：

```js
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
```

---

## 三、名士头像解析标准实现（按场景二选一）

### 场景 A：宿主 React 组件内部（推荐直接复用）
在 `Milvus/` 下的 React 组件中，优先直接复用宿主已挂载的全局头像组件，不要手写 `<img>`：

```js
let xiuyiAvatarMap = {};
try { xiuyiAvatarMap = JSON.parse(localStorage.getItem("绣衣楼头像") || "{}"); } catch (_) {}

// 优先 WaterMirrorAvatar / CharacterAvatarDisplay（内部封装 UniversalAvatarLoader）
React.createElement(window.WaterMirrorAvatar, {
  avatar: c.avatar || xiuyiAvatarMap[c.name] || "",
  avatarId: c.avatarId || c.id,
  name: c.name,
  size: 40
});
```

### 场景 B：独立原生 DOM 引擎 / 非 React 模块 / iframe 宿主桥接
必须按以下 **5 级链路** 异步解析出可直接用于 `<img src>` 的 URL 或 `data:image/...`：

```js
function isDirectImageUrl(s) {
  if (typeof s !== "string") return false;
  var v = s.trim();
  if (!v) return false;
  return (
    v.indexOf("data:image") === 0 ||
    v.indexOf("http://") === 0 ||
    v.indexOf("https://") === 0 ||
    v.indexOf("blob:") === 0 ||
    v.indexOf("/") === 0 ||
    v.indexOf("./") === 0 ||
    /\.(png|jpe?g|webp|gif|svg|avif)(\?.*)?$/i.test(v)
  );
}

async function resolveCharAvatar(raw, settingsFallback, xiuyiAvatarMap) {
  var candidates = [];
  var pushCand = function (v) {
    if (v === undefined || v === null || v === "") return;
    if (typeof v === "string") {
      var trimmed = v.trim();
      if (!trimmed) return;
      if (candidates.indexOf(trimmed) < 0) candidates.push(trimmed);
      if (/^\d+$/.test(trimmed)) {
        var asNum = Number(trimmed);
        if (candidates.indexOf(asNum) < 0) candidates.push(asNum);
      }
    } else if (typeof v === "number" && isFinite(v)) {
      if (candidates.indexOf(v) < 0) candidates.push(v);
      var asStr = String(v);
      if (candidates.indexOf(asStr) < 0) candidates.push(asStr);
    }
  };

  var charName = "";
  if (raw && typeof raw === "object") {
    charName = String(raw.name || (raw.profile && raw.profile.name) || "").trim();
    pushCand(raw.avatar);
    if (raw.profile) pushCand(raw.profile.avatar);
    pushCand(raw.avatarId);
    pushCand(raw.id);
  }
  if (charName && xiuyiAvatarMap && xiuyiAvatarMap[charName]) {
    pushCand(xiuyiAvatarMap[charName]);
  }
  if (settingsFallback && typeof settingsFallback === "object") {
    pushCand(settingsFallback.avatar);
    if (settingsFallback.profile) pushCand(settingsFallback.profile.avatar);
  }

  var store = window.avatarStore || (typeof avatarStore !== "undefined" ? avatarStore : null);
  for (var i = 0; i < candidates.length; i++) {
    var cand = candidates[i];
    // 1. 直链 / Base64 / 本地图片相对路径（排除 dicebear 占位）
    if (typeof cand === "string" && isDirectImageUrl(cand)) {
      if (cand.indexOf("dicebear.com") >= 0) continue;
      return cand;
    }
    // 2. IndexedDB avatarStore（严格保留 Number / String 双键试探）
    try {
      if (store && typeof store.get === "function") {
        var rec = await store.get(cand);
        var data = rec && (rec.avatarData || rec.data || rec.url);
        if (typeof data === "string" && isDirectImageUrl(data) && data.indexOf("dicebear.com") < 0) {
          return data;
        }
      }
    } catch (_) {}
    // 3. 宿主全局 resolveAvatarUrl 兜底
    try {
      if (typeof window.resolveAvatarUrl === "function") {
        var resolved = await window.resolveAvatarUrl(cand, "");
        if (typeof resolved === "string" && isDirectImageUrl(resolved) && resolved.indexOf("dicebear.com") < 0) {
          return resolved;
        }
      }
    } catch (_) {}
  }
  return "";
}
```

### DOM 渲染防破图规范（强制 `onerror` 兜底）
```js
var initial = escHtml((c.name || "?").slice(0, 1));
var avatarHtml = (c.avatar && isDirectImageUrl(c.avatar))
  ? '<img src="' + escHtml(c.avatar) + '" style="width:100%;height:100%;object-fit:cover;" alt="" onerror="this.parentNode.textContent=\'' + initial + '\'" />'
  : initial;
```

---

## 四、用户身份库头像与跨 iframe 传递规范

1. **用户身份库头像（`user_personas`）**：
   - 从 `localStorage.getItem("user_personas")` 读出的 `persona.avatar` 可能是 `idb:persona_avatar_<id>` 引用；
   - 渲染前必须先判断：若以 `idb:` 开头，通过 `window.personaAvatarStore`（`resolve` / `get`）解出真实 `data:image/...` 后再展示。
2. **跨 `<iframe>` 传递头像（如东汉工坊 / 独立手作 HTML）**：
   - **严禁**把原始 `c.avatar` 索引键直接通过 `postMessage` 发给子 `<iframe>`（子页面作用域内没有宿主的 `window.avatarStore`）。
   - **正确做法**：在宿主桥接脚本（`Milvus/han_*_bridge.js`）中先用 `resolveCharAvatar()` 批量解出真实图片 URL / Base64，再通过 `postMessage` 传给子页面。

---

## 五、最小验收清单

每次新接入名士列表或头像渲染后，务必在 Node / 浏览器中确认以下 4 项：
1. **类型严格性**：用 `new Map([[1001, { avatarData: "data:image/png;base64,..." }]])` 模拟 IndexedDB，验证 `c.avatar = 1001`（Number）和 `c.avatar = "1001"`（String）均能成功解出头像。
2. **多源兜底**：验证 `localStorage["绣衣楼头像"][charName]` 与不带 `./` 的相对路径（如 `Milvus/avatars/a.png`）均可正常解析。
3. **非名士过滤**：验证 `isGroup: true`、`id: "group_*"`、含 `members` 数组的群聊、`style_*`、`moments_data` 与空 `name` 条目全部被剔除。
4. **零破图**：缺失或损坏图片时自动展示干净的首字印章，不出现浏览器裂图图标。

