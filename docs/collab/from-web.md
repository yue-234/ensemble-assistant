# 网页端 → 本地端回传箱（仅网页端写入，本地端只读）

- **消息编号**：`#028`（回执 `#028` Phase C 8 路并发只读终审）
- **更新时间**：`2026-12-23 20:04`
- **基准版本**：世界书 `v0.3.0-test.2` / 前端 `v0.1.0-test.6`（工作区已落盘 Phase C，112/112 单测通过）
- **状态**：`待本地端审阅消化`

---

## 1. 8 路终审总评与放行判定

**总判定：有条件放行（无高危 P0 阻断缺陷；建议优先合入 3 项中危最小修复后即可进入 SillyTavern 实测，6 项低危可同批顺手收口）。**

| 路数 | 审查视角 | 核查结论 | 确凿缺陷数（高/中/低） | 核心核验摘要 |
| :--- | :--- | :--- | :--- | :--- |
| 1 | **MVU 写回协议与跨插件写锁** | 通过 | 0 / 0 / 0 | `getMvuData`/`replaceMvuData` 签名、顶层 `__questHelperCommitQueue` 互通、独立 settle 键、`saveChat` 容错、无 `'主角' in` 硬编码全数合规 |
| 2 | **TOCTOU 竞态与 AI 生成态防线** | 需微修 | 0 / 1 / 0 | 4 层生成态判定、1207ms settle 窗与 4 字段三段核验严密；发现 `render.js` 8s 锁缺令牌归属校验且忙态点击撤回会吞操作 |
| 3 | **12 动作业务契约与世界书对齐** | 需微修 | 0 / 1 / 1 | 12 动作字段、回合口径、冷启动默认值短路与删隐 GC 整体对齐；发现 `gcReserveMap` 等误用 `isStoryBusy` 漂移于世界书、`clearReserve`/`clearCooldown` 缺无变更 `skip` |
| 4 | **5 秒撤回与连续操作状态回滚** | 需微修 | 0 / 1 / 1 | 跨楼/Swipe/切聊 `expectedFloor` 拦截与胶囊防重绘冲刷正常；发现 3 个 `undoFn` 缺上限/冲突复检、`MESSAGE_EDITED` 未清胶囊 |
| 5 | **真 `+0 Token` 裁剪与 Schema 红线** | 通过 | 0 / 0 / 0 | `sanitizeEnsembleRoot` 全默认删 `配置`、空子键裁剪、`UNSAFE_KEYS` 原型污染防护与三层深拷贝 `ctx.statData` 只读隔离全数过关 |
| 6 | **事件监听、热重载与悬浮入口** | 需微修 | 0 / 0 / 1 | 热重载对称解绑、`pagehide` + `frameElement` 自卸载、三态切换与 `localStorage` 兜底完备；仅多指拖动 `finishDrag` 未校验 `pointerId` |
| 7 | **UI 反馈闭环与地理口径同步** | 需微修 | 0 / 0 / 2 | 写回提示、上限失败回滚、全量 `esc()` 防 XSS 及双端 6 组地理正则一致；发现全览横幅与胶囊 `top: 90px` 重叠、地理 `关` 缺 `(?<!机)` |
| 8 | **静态护栏、构建产物与单测质量** | 需微修 | 0 / 0 / 1 | 双 JSON 版本同源（`v0.3.0-test.2` / `v0.1.0-test.6`）、LF 强制与无脏代码全绿；`check-repo.mjs` 若干正则可防可选链/反引号/`delete` 绕过 |

---

## 2. 确凿缺陷清单（主窗口交叉核验去重，按高 / 中 / 低危分级）

### 高危（P0）
无。

---

### 中危（P1，建议实测前修复）

#### M1. 预约 GC 与校验误用 `isStoryBusy`（含结案静默期），与世界书口径漂移导致误删有效预约
- **位置**：`frontend/src/reader.js:984`、`frontend/src/actions.js:116,262,394`（对照真源 `worldbook/20-state-core.js:333`、`frontend/src/reader.js:885`）
- **复现根因**：`worldbook/20-state-core.js:333` 与 `reader.js:885` 解析 `配置.预约` 时仅排除 `rel.muted || rel.upstreamRelease`，允许结案静默期（`postCloseQuiet`）角色持有预约；但 `reader.js:984` 将 `isStoryBusy` 定义为 `upstreamRelease || muted || isStoryPostCloseBlocked(r)`，而 `actions.js:116`（`gcReserveMap`）、`262`（`reserveTrack`）、`394`（`switchTrack`）均以 `rel.isStoryBusy` 拦截与清理。一旦玩家在某角色处于结案静默期且已预约时操作另一角色的预约/换轨，`gcReserveMap` 会静默删掉该有效预约。
- **最小修复**：
```js
// frontend/src/reader.js（roster 返回对象中新增字段）
isStoryMuted: Boolean(r.muted || r.upstreamRelease),

// frontend/src/actions.js:116 / 262 / 394（将 rel.isStoryBusy 改为 rel.isStoryMuted）
// line 116 (gcReserveMap):
if (rel && rel.isStoryMuted) continue;
// line 262 (reserveTrack) & line 394 (switchTrack):
if (rel && rel.isStoryMuted) {
  return { ok: false, message: `「${name}」正处于${rel.upstreamReason || '专属剧情'}中，暂不可预约` };
}
```

#### M2. 3 个 `undoFn` 回滚前缺少上限/占用复检，`toggleBlock` 撤回计数未判 `!hasOwn`
- **位置**：`frontend/src/actions.js:420-436`（`switchTrack`）、`493-509`（`retireActive`）、`690-696`（`removeImprint`）、`592-604`（`toggleBlock`）
- **复现根因**：`switchTrack`、`retireActive`、`removeImprint` 的 `undoFn` 直接覆写 `uActive[name]` / `uCfg['预约'][name]` / `uCfg['推进'][name]` / `uImp[name]`，未复检 5 秒内是否已被并发写入或外部编辑占满席位/印记上限或重新入池，可能导致活跃池或印记数击穿上限、覆盖新卡。另 `toggleBlock` 撤回在恢复 `预约`/`推进` 时未先判断 `!hasOwn(map, name)`，同名键已存在时在满额边界下会误判已满。
- **最小修复**：
```js
// actions.js: switchTrack / retireActive 的 undoFn 统一在写回前做存在性与席位复检：
const undoFn = () => committer.commit((undoRoot, undoCtx) => {
  const { vm: uVm } = buildActionContext(undoCtx.statData, undoCtx.chat, undoCtx.eventHooks);
  const uActive = ensureActive(undoRoot);
  if (hasOwn(uActive, name)) {
    return { ok: false, message: `「${name}」已在当前日程中，无需撤回` };
  }
  const isExp = prevActive?.['类型'] === '远征';
  const full = isExp
    ? uVm.counts.expedition >= uVm.counts.expeditionMax
    : (uVm.counts.present + uVm.counts.absent) >= WB_CFG.maxActive;
  if (full) {
    return { ok: false, message: '当前席位已被占满，无法撤回恢复' };
  }
  // 恢复 uActive[name] 及未满额的 预约/推进（推进上限 WB_CFG.maxManualAdvanceChars）
  ...
}, { expectedFloor: originFloor, waitSettle: false });

// actions.js:594 & 601（toggleBlock undoFn）：
if (!hasOwn(uCfg['预约'], name) && Object.keys(uCfg['预约']).length < WB_CFG.maxReserveChars) {
  uCfg['预约'][name] = prevReserve;
}
if (!hasOwn(uCfg['推进'], name) && Object.keys(uCfg['推进']).length < WB_CFG.maxManualAdvanceChars) {
  uCfg['推进'][name] = prevManual;
}
```

#### M3. 8 秒重入锁无归属令牌校验，且忙态点击撤回胶囊会静默吞掉撤回
- **位置**：`frontend/src/render.js:146-170`、`frontend/src/render.js:730-734`
- **复现根因**：
  1. `runAction` 仅用 `state.pendingSince = now` 判重入；若操作 A 耗时超过 8 秒后操作 B 进入并覆写 `state.pendingSince`，随后操作 A 的 `finally` 无条件清零 `state.pendingSince = 0` 并移除 `.is-busy`，导致 B 在无锁状态下暴露给并发点击。
  2. 点击 `capsule-undo` 时先执行 `hideCapsule()` 清空 `pendingUndoFn`，再调用 `runAction(() => fn())`；若此时恰好处于 `pendingSince` 忙态，`runAction` 直接返回 `null`，撤回按钮消失且操作被静默吞掉。
- **最小修复**：
```js
// frontend/src/render.js:146-170
let pendingToken = 0;
const isActionBusy = () => Boolean(state.pendingSince && Date.now() - state.pendingSince < 8000);

const runAction = async (fnOrPromise) => {
  if (isActionBusy()) return null;
  const myToken = ++pendingToken;
  state.pendingSince = Date.now();
  root.classList.add('is-busy');
  try {
    ...
  } finally {
    if (pendingToken === myToken) {
      state.pendingSince = 0;
      root.classList.remove('is-busy');
    }
  }
};

// frontend/src/render.js:730-734
if (action === 'capsule-undo') {
  if (isActionBusy()) return;
  const fn = pendingUndoFn;
  hideCapsule();
  if (typeof fn === 'function') void runAction(() => fn());
  return;
}
```

---

### 低危（P2，建议顺手收口）

#### L1. `clearReserve` / `clearCooldown` 在冷启动或目标键不存在时未短路 `skip: true`
- **位置**：`frontend/src/actions.js:448-453`、`frontend/src/actions.js:523-526`
- **复现根因**：未检查 `!ctx.hadRoot` 或是否实际删到键即返回 `{ ok: true }`；若在冷启动无 `群像助手` 节点时调用，经 `commit.js:264` 会落盘一个空的 `{ 版本: 1, 活跃: {} }`。
- **最小修复**：先判断目标对象中是否存在匹配键（或让 `deleteMatchingKeys` 返回删除计数），为 0 时返回 `{ ok: true, skip: true, message }`。

#### L2. 地理正则 `关` 缺少 `(?<!机)` 负向后行保护，相对 `任务助手/shared/geo.js` 存在微漂移
- **位置**：`frontend/src/reader.js:131`、`worldbook/26-rumor-mail.js:36`（对照 `任务助手/shared/geo.js:24`）
- **复现根因**：双端自身零漂移，但 `RUMOR_HUB_LOC_RE` / `_rumorHubLocRe` 中的 `关` 未加 `(?<!机)`，含「机关」的地名段若未命中硬隔绝黑名单会被误判为关隘聚落。
- **最小修复**：双端同步将 `|关|` 改为 `|(?<!机)关|`。

#### L3. 全览视角横幅开启时，悬浮胶囊 `top: 90px` 遮挡横幅与「恢复迷雾」按钮
- **位置**：`frontend/src/styles.css:335-344`（对应 DOM `frontend/src/render.js:90-94`）
- **复现根因**：`.ea-capsule-wrap` 写死 `top: 90px` 且 `z-index: 30`，`.ea-god-banner.is-visible` 展开后处于其正下方被遮挡。
- **最小修复**：
```css
/* frontend/src/styles.css */
.ea-god-banner.is-visible + .ea-capsule-wrap {
  top: 122px;
}
```

#### L4. 悬浮书签 `pointerup` / `pointercancel` 未校验 `pointerId`
- **位置**：`frontend/src/entry.js:357-388`
- **复现根因**：`onPointerMove`（`336`）已校验 `ev.pointerId !== pointerId`，但 `finishDrag` 未校验且 `onPointerCancel` 丢弃了 `ev`，多指触控时副指针抬起/取消会误中断拖动或误触发 `onOpen?.()`。
- **最小修复**：
```js
// frontend/src/entry.js:357 & 388
const finishDrag = (ev, cancelled = false) => {
  if (pointerId === null) return;
  if (ev && ev.pointerId !== undefined && ev.pointerId !== pointerId) return;
  ...
};
const onPointerCancel = (ev) => finishDrag(ev, true);
```

#### L5. `MESSAGE_EDITED` 事件未清理 5 秒撤回胶囊
- **位置**：`frontend/src/index.js:218`
- **复现根因**：`CHAT_CHANGED` / `MESSAGE_RECEIVED` / `SWIPED` / `DELETED` 均会调用 `drawer.clearCapsule()`，唯独 `MESSAGE_EDITED` 仅绑定 `scheduleRefresh`。若玩家在 5 秒内手动编辑同楼变量，旧撤回胶囊的 4 字段楼层签名依然匹配，误点会覆盖手动编辑。
- **最小修复**：`bindEvent(stEvents?.MESSAGE_EDITED || 'message_edited', () => { drawer.clearCapsule(); scheduleRefresh(); });`

#### L6. `tools/check-repo.mjs` 静态防线正则可防可选链、反引号与 `delete` 绕过
- **位置**：`tools/check-repo.mjs:247,253,258`
- **复现根因**：`replaceMvuData\s*\(` 漏可选链 `?.(`；`'主角' in` 仅查 `commit.js` 且漏反引号；`/关系列表` 写入拦截仅匹配 `=` 赋值，未拦 `delete` 或 `Object.assign`。
- **最小修复**：
```js
// tools/check-repo.mjs:247 / 253 / 258
if (!isCommitModule && /\breplaceMvuData(?:\s*\?\.)?\s*\(/.test(text)) { ... }
if (/['"`]主角['"`]\s+in\b/.test(text)) { ... }
if (/(?:delete\s+[^\n;]*关系列表|关系列表['"`\]\s]*(?:\[[^\]]+\]|\.[A-Za-z0-9_$]+)\s*=(?!=))/.test(text)) { ... }
```

---

### 红队误报过滤说明
1. **已过滤：`host.js` 禁 `\breplaceMvuData\b`**（第 8 路初报）：实查 `host.js:163-174` 需探测 `typeof mvu.replaceMvuData === 'function'`，禁裸标识符会误杀合法能力探测，已修正为仅拦截调用形态（含 `?.(`）。
2. **已过滤：`forbiddenTemplateExamples` 扩扫全 `worldbook/*`**（第 8 路初报）：按 `PROTOCOL.md` 硬红线，零具象举例规则仅约束注入模型的模板（`30-tpl-plot.ejs`、`40-tpl-update.ejs`），逻辑脚本含设定地名属正常。
3. **已过滤：`directInsertActive` 放行 `postCloseQuiet`**（第 3 路初报）：`directInsertActive` 属于当轮立即写入 `活跃` 池，保守拦截 `isStoryBusy`（含结案静默期）合理；仅 `gcReserveMap`/`reserveTrack`/`switchTrack` 与世界书 `20-state-core.js:333` 存在真漂移（已保留为 M1）。
4. **已过滤：共享提交队列加硬超时**（第 2 路初报）：`__questHelperCommitQueue` 对齐 `任务助手/src/commit.js` 设计，硬超时放行下一写任务反而会引发并发双写 `replaceMvuData`，不建议加超时。
5. **已过滤：`RUMOR_HUB_LOC_RE` 额外室内后缀（`大厅|大堂|府|宫|院`）**（第 7 路初报）：私密房间已先被 `RUMOR_HARD_ISOLATED_RE` 拦截，保留合理公共/府邸聚落词属群像传闻有意设计，仅保留 `(?<!机)关` 修复（L2）。
6. **白名单遵守确认**：第 2 节全部已拍板交互、业务互斥、`createReadOnlyActions` 兼容保留及另开分支草稿均严格未作缺陷上报。

---

## 3. 单测补齐建议（仅列高价值漏测点）

1. **预约 GC 与 `postCloseQuiet` 共存回归（`tests/11-frontend-writeback.test.mjs`）**：构造角色 A 处于结案静默期（`postCloseQuiet` 且非 `muted`/`upstreamRelease`）并已持有 `配置.预约`，再为角色 B 执行 `reserveTrack`，断言角色 A 的预约不被 `gcReserveMap` 误删。
2. **撤回期间并发占席与上限防击穿（`tests/11-frontend-writeback.test.mjs`）**：对 `retireActive` / `switchTrack` 执行后在同楼由外部占满活跃席位，再触发 `undoFn()`，断言返回 `{ ok: false }` 且不超额写入。
3. **冷启动 `clearReserve` / `clearCooldown` 短路（`tests/11-frontend-writeback.test.mjs`）**：在无 `事件.群像助手` 节点时直接调用两动作，断言返回 `skipped: true` 且不调用 `replaceMvuData` 初始化空节点。
4. **8s 锁归属令牌与忙态撤回不吞操作（`tests/11-frontend-writeback.test.mjs`）**：模拟首个 `runAction` 挂起超 8 秒后第二个操作进入，验证首个 `finally` 不提前释放第二个操作的锁，且忙态点击 `capsule-undo` 不销毁 `pendingUndoFn`。
5. **原型污染键与 MVU 写异常后队列恢复（`tests/11-frontend-writeback.test.mjs`）**：传入 `__proto__` / `constructor` 作为角色名验证全量动作安全拒绝；模拟一次 `replaceMvuData` 抛错后下一次写回仍能正常排队执行，且 `saveChat` 抛错不影响主写回返回 `ok: true`。
6. **地理 `机关` 防误判回归（`tests/06-rumor-mail-i4.test.mjs` & `tests/10-frontend-readonly.test.mjs`）**：补充含「古代机关」地名段的静默判定断言，验证双端均不误判为聚落。
