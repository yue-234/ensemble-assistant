# 网页端 → 本地端回传箱（仅网页端写入，本地端读取）

- **消息编号**：`#026`
- **更新时间**：`2026-12-23 17:40`
- **基准版本**：`dev` 分支 HEAD `1e8a8d9` + 本地工作区已落盘 Phase B（`v0.1.0-test.1` 前端 / `v0.3.0-test.1` 世界书）
- **状态**：`待本地端审阅消化`
- **纪律声明**：本轮严格只读，未修改任何项目源码或文档，未触碰 `docs/collab/brainstorm-split-party.md`；已按 `#026` 要求直接覆写本文件（LF 换行）。

---

## 1. 8 路终审总评与放行判定

**放行判定：修完少量真缺陷（1 高 + 7 中）即可提交；整体架构、安全边界与《任务助手》共存隔离已通过终审。**

| 维度 | 审查范围 | 结论汇总 |
| :--- | :--- | :--- |
| 1. 构建打包与 CI 安全 | `build.mjs`、`package.json`、`check-repo.mjs`、`ci.yml`、前端 JSON 产物 | 双产物版本同步、LF 与产物结构通过；发现 2 中（转入低/中按实锤重排）、3 低 |
| 2. 宿主挂载与共存隔离 | `host.js`、`entry.js`、`index.js` 对照 `任务助手` runtime | 层级有序（`9983 < 9984 < 9986 < 9988`）、零 `subtree` 观察器通过；发现 2 中、3 低 |
| 3. 双源头像与并发竞态 | `avatar.js` 对照 `任务助手/src/host.js` | 永不建库写库、`removed` 不回退、`inFlight` 混合分流与 `finally` 防误删通过；发现 2 中、2 低 |
| 4. `reader.js` 与世界书口径 | `reader.js` 对照 `00-header.ejs` ~ `26-rumor-mail.js` | 历法差、删隐、上游礼让、战斗静音、同地归一化、脱敏白名单一致；发现 2 中、3 低 |
| 5. DOM 渲染与 XSS 安全 | `render.js` 及关联 `avatar.js` / `config.js` | 高/中危 **0**；`esc()`、静态选择器、`data-peers` 序列化全过关；发现 3 低 |
| 6. UI 交互与防抖动 | `styles.css`、`render.js` | 亮名遮正文、滚轮零抖动、零彩色 Emoji 通过；发现 **1 高**、2 中、2 低 |
| 7. Phase C 写回契约前瞻 | `config.js`、`render.js`、`index.js` 对照 `任务助手/src/commit.js` | 12 个 `actions` 签名完全够用；发现 2 中（切聊未清撤回条、`runAction` 缺重入锁）、2 低 |
| 8. 单测质量与红队过滤 | `tests/10-frontend-readonly.test.mjs` | 定位 4 类弱断言/假阳性与 5 组高价值漏测点 |

---

## 2. 确凿缺陷清单（主窗口交叉核验去重，按高 / 中 / 低危）

### 高危（1 项）

#### H1. 底部 `⋯` 菜单 `.is-up` 定位基准错位（`frontend/src/styles.css:535-538`、`frontend/src/render.js:233-253`）
- **根因**：`.ea-more-menu` 渲染在 `.ea-card`（`position: relative`）而非 `.ea-card-top` 下；触发 `.is-up` 时 `bottom: 36px` 从**卡片底边**向上计算，菜单会悬浮于卡片中部遮挡地点/正文或操作按钮。
- **最小修复**：
  1. `styles.css` 为 `.ea-card-top` 增加 `position: relative;`，并将 `.ea-more-menu` 调整为相对 `.ea-card-top` 定位：
     ```css
     .ea-card-top {
       position: relative;
     }
     .ea-more-menu {
       position: absolute;
       top: calc(100% + 4px);
       right: 0;
     }
     .ea-more-menu.is-up {
       top: auto;
       bottom: calc(100% + 4px);
     }
     ```
  2. `render.js:247-252` 将 `${isMenuOpen ? ... : ''}` 块移入 `<div class="ea-card-top">...</div>` 内部末尾。

---

### 中危（7 项）

#### M1. 卸载后 12s 加载超时定时器未清理，`catch` 未复判 `stopped`（`frontend/src/entry.js:379-386, 450-467`、`frontend/src/index.js:76-85`）
- **根因**：`ensureFrame()` 的 `timer` 仅闭合在 Promise 内，`destroy()` 未 `clearTimeout`；卸载后最多 12s 仍会 reject 并触发 `index.js` 的 `bookmark.setVisible` 与错误 toast。
- **最小修复**：将 `loadTimer` 提升至 `createDrawerFrame` 作用域，在 `destroy()` 中 `clearTimeout(loadTimer); loadTimer = 0;`；在 `index.js:83` `catch (err)` 首行补 `if (stopped) return;`。

#### M2. 缺少脚本 iframe 被销毁 / `pagehide` 自卸载保护（`frontend/src/index.js:158-169`）
- **根因**：对照 `任务助手/src/runtime/mvuGuard.js:211-246`，未监听 `window.pagehide` 及 `window.frameElement` 祖先链窄 `childList` 观察器。宿主重建脚本 iframe 时若未显式调 `stop()`，顶层会残留死抽屉与幽灵监听。
- **最小修复**：在 `start()` 绑定 `win.addEventListener('pagehide', stop)` 并对 `window.frameElement` 祖先链挂无 `subtree` 的 `childList` `MutationObserver`，检测到 `!selfFrame.isConnected` 时调用 `stop()`。

#### M3. 切聊 / `hide()` 未销毁撤回胶囊，且 `runAction` 缺防连点重入锁（`frontend/src/render.js:33-53, 126-135, 560-582, 844-848`）
- **根因**：
  1. `refresh()` 切聊分支与 `hide()` 未调用 `hideCapsule()`（未清空 `pendingUndoFn` 与 `capsuleTimer`），Phase C 接入 5s 撤回条后存在跨聊误撤风险。
  2. `runAction` 无 `pending` 状态与 `try/catch/finally` 兜底，异步提交期间可重复触发。
- **最小修复**：
  - 在 `refresh()` 的 `if (chatId !== state.lastChatId)` 分支、`hide()` 与 `destroy()` 中均补 `hideCapsule();`。
  - 在 `state` 增 `pendingSince: 0`（超过 `8000` ms 视为超时解锁）；`runAction` 入口拦截 `pending` 并给 `root` 切换 `.is-busy`（CSS 仅加 `pointer-events: none;`），`finally` 解锁、`catch` 弹错误提示。

#### M4. 搜索态 180ms 防抖内操作丢焦点/丢输入，`isComposing` 可能锁死（`frontend/src/render.js:698-719, 813-832`）
- **根因**：防抖内点筛选 chip/展开/加载更多触发全量 `render()` 重建 `<input>`；`compositionend` 未清旧 `searchTimer`；切聊或退出名册未复位 `isComposing`。
- **最小修复**：点击筛选/展开/加载更多前先 `clearTimeout(state.searchTimer)` 并同步当前 `<input>.value` 到 `state.rosterQuery`（或仅局部更新 `[data-role="roster-list"]`）；在 `compositionend` 与 `refresh()` 切聊分支显式 `isComposing = false`。

#### M5. `reader.js` 与 `v0.3.0-test.1` 世界书存在 2 处口径漂移（`frontend/src/reader.js:641-644, 814-820`、`frontend/src/config.js:21-69`）
1. **候场预约漏判 `cur.retiring`**（`reader.js:816-820` vs `worldbook/20-state-core.js:337-340`）：
   ```js
   // reader.js:816 改为：
   if (cur && !cur.retiring) {
   ```
2. **缺失旧存档 `canLegacyNullRetire` 退池分支**（`reader.js:641-644` vs `worldbook/20-state-core.js:161-168`）：`config.js` 补 `legacyNullRetirePerTurn: 1`；`reader.js` 第 5 节补 `legacyNullRetireCount` 计数并将满足“缺日期且缺轮次、离场、`stage >= 4`、`!known`、`!muted`”的每轮前 1 人并入 `isNormalRetireDue`。

#### M6. IndexedDB 打开/事务无超时定时器（`frontend/src/avatar.js:83-155, 209-236`）
- **根因**：`batchReadIdbPartnerAvatars` 叠加了 `inFlight` 复用；若宿主 IDB 挂起导致 `onsuccess/onerror/onblocked` 均不触发，对应角色的 `batchPromise` 将永久卡死直到切聊 `reset()`。
- **最小修复**：在 `new Promise` 内加 `setTimeout(() => finish(emptyResult), 3000)`，并在 `finish` 中 `clearTimeout`（`onsuccess` 已有 `settled` 后立即 `db.close()` 守卫）。

#### M7. 收起态 `.ea-shell` 未禁用指针事件 + 移动端滚动穿透（`frontend/src/styles.css:73-86, 283-290`）
- **最小修复**：
  ```css
  .ea-shell { pointer-events: none; }
  .ea-shell.is-open { pointer-events: auto; }
  .ea-body { overscroll-behavior: contain; }
  ```

---

### 低危（精炼，按需随本轮或下轮顺手收口）

- **`tools/check-repo.mjs:176-177`**：`stripComments` 两段正则不识别字符串/模板字符串/正则字面量（如 `"/*"`、`//example.com`），可改用简易词法扫描器跳过字面量后再去注释。
- **`build.mjs:49-51, 168, 193-203` & `frontend/src/entry.js:366`**：`escapeInlineScript` 补转义 `<!--`、`\\u2028`、`\\u2029`；CSS 的 `</style` 命中改为直接抛错或 `\3c /style`，移除 `entry.js:366` 重复替换；`replace(/\r\n/g, '\n')` 统一改为 `replace(/\r\n?/g, '\n')`；移除 `build.mjs:26-47` 对 `../任务助手/node_modules` 的静默回退。
- **`.github/workflows/ci.yml:30-35`**：先 `npm run lint` 再 `npm run check`（已含 `build && lint && test`）导致双产物构建与校验重复执行 2 次，可简化为 `npm run lint` → `npm run build && npm test` → `git status`。
- **`frontend/src/avatar.js:12-20, 167, 189, 213` & `render.js:174`**：`isDisallowedSvgUrl` 循环 `decodeURIComponent`（防 `%252esvg` 双重编码）；`cache` 加轻量容量上限（如 FIFO/LRU）；`hydrateAvatars` 与 `getCached` 统一 `.trim()` 角色名；`await` 后改判 `ensureContext().epoch !== epoch`。
- **`frontend/src/reader.js:699, 707-711, 863`**：本轮满足退池条件的在场非远征角色同步计入 `inPresentTeamGap`（对照 `worldbook/20-state-core.js:196,206`）；`sameLocPeers`（`reader.js:708-711`）排除 `e.retiring`（对照 `worldbook/25-pool-and-gate.js:78`）；`parsedLastRumorTurn`（`reader.js:863`）补 `Number.isSafeInteger`。
- **`frontend/src/render.js:202-254, 299-303, 704, 713, 353/435/441/488/763`**：`save-imprint-limit` 校验 `Number.isFinite` 防 `NaN`，边界值改引 `WB_CFG`；角色名比较/写入前归一化 `\r\n?` → `\n`；计数/轮次插值用 `Number(...) || 0`；文案去调度黑话（`暂缓新入池`→`暂缓新同伴登场`、`便携设置与诊断`/`脱敏状态摘要`→`手记设置与记录`/`精简手记摘要`、`高级项：自定义近况目标`→`自拟近况目标`）；`styles.css:938-953` `pointer: coarse` 热区补齐 `.ea-hbtn`/`.ea-btn-link`/`.ea-more-item` 至 `min-height: 36px`。
- **`frontend/src/entry.js:18-47, 401-436` & `index.js:116-123`**：`drawer.open()` 增加 `openSeq` 防加载中 `close()` 被异步弹回；`FRAME_STYLE` 补齐 `aspect-ratio/scale/translate/rotate/contain/clip-path` 重置；`eventOn` 抛错时勿盲推 `eventRemoveListener`。

> **红队过滤说明**：未发现需要重构架构或引入外部依赖的问题；Phase B 产物抽查无 `</script`、`</style`、`<!--`、`\u2028`、`\u2029`；静态安全防线、`esc()` 与 `data-peers` 均无实际可利用 XSS。

---

## 3. Phase C 衔接微小预埋建议

1. **无需改动 12 个 `actions` 签名**：`config.js:84-118` 参数齐备；Phase C 在 `index.js` 的 `commitBridge` 内闭包绑定 `{ chatId, msgId, swipeId }` 并接入 `parentWindow.__questHelperCommitQueue`。
2. **同聊重 roll / 删楼主动销毁撤回条**：`index.js:141-148` 监听到 `MESSAGE_SWIPED`/`MESSAGE_DELETED`/`MESSAGE_RECEIVED` 时主动调 `hideCapsule()`，或让 `refresh()` 比对 `floorSig`（`${chatId}:${msgId}:${swipeId}`）。
3. **复用 `actions` 实例**：`render.js:138` 每次点击都会调 `bridge.getActions(showCapsule)`，Phase C 建议在 `start()` 单例化 `realActions` 后直接返回引用。

---

## 4. 单测补齐建议（针对 `tests/10-frontend-readonly.test.mjs`）

1. **强化 `inFlight` 并发与切聊竞态**（`:376-409`）：补测部分重叠请求 `['艾琳']` + `['艾琳','布兰']` 时 `艾琳` 仅查 1 次 DB；补测跨聊同名 `inFlight` 并存时旧 `finally` 不误删新聊 `inFlight`；补测 `hasStore: false` 返回全 `null` 且关闭 DB；补测 `sanitizeAvatarUrl` 拦截 `data:image/svg+xml` 与 `%252esvg`。
2. **补测 `reader.js` 口径对齐**：覆盖 `cur.retiring === true` 保留预约、`canLegacyNullRetire` 每轮 1 人、`sameLocPeers` 剔除 `retiring`/`muted`/`blocked`、无日期传闻冷却边界 `14` 拦截 / `15` 放行。
3. **产物全字段同步断言**（`:411-432`）：将仅校验 `id`/`content` 改为 `assert.deepEqual(diskJson, scriptJson)`，并补测静态护栏拦截隔离 ID 与动态写回 API。
4. **轻量 DOM 行为测（如引入 JSDOM 或轻量桩）**：验证特殊字符（`"`、`'`、`<script>`）角色名 `data-peers` 反转义点击匹配、`is-up` 相对 `.ea-card-top` 挂载、IME 组词防抖不丢输入与切聊 `hideCapsule()`。
