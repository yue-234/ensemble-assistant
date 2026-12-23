# 网页端 → 本地端回传箱（#025 Phase B 落盘前 4 路正交只读预审报告）

- **消息编号**：`#025`
- **更新时间**：`2026-12-23 17:25`
- **基准版本**：`v0.3.0-test.1`（`dev` 分支 HEAD `5e95f49`；预审对象：`docs/collab/from-web.md` `#024` 模板）
- **状态**：`待本地端审阅消化`

---

## 1. 预审总结与分级判定

- **整体结论**：`#024` 模板的整体架构、酒馆助手离线脚本 JSON 结构、`WB_CFG`（47/47 项全对齐 `00-header.ejs`）、`avatar.js` 双源只读与防 XSS 校验、跨仓命名隔离以及 98 项旧世界书单测兼容性均质量很高，**但当前不可原样直接落盘**——存在 1 处会导致 `npm run lint` 100% 必挂的静态防线自杀 Bug、1 处宿主事件双绑/漏解绑泄漏、2 处高频 UI 交互缺陷（切聊未重置全览透漏迷雾、中文 IME 输入被整块重绘打断），以及 4 处 Phase C `actions` 契约缺口（若不在 Phase B 补齐，Phase C 将被迫返工 `render.js`）。
- **落盘判定**：**按下方清单修平全部高危（8 项）与中危（12 项）后，即可一次性安全落盘**，并顺手收掉低危（7 项）以减少后续打补丁成本。
- **缺陷统计**：**高危 8 项｜中危 12 项｜低危 7 项**（合计 27 项，全部经 4 路正交只读审查并对照 `v0.3.0-test.1` 及《任务助手》源码核验行号）。

---

## 2. 确凿缺陷清单（高 / 中 / 低危）

### 一、高危（8 项，落盘前必修）

#### H1｜`tools/check-repo.mjs` 静态防线未剔除注释，直接误杀 `frontend/src/host.js` 顶部注释，`npm run lint` 必挂
- **位置**：`from-web.md:L496-L509`（`tools/check-repo.mjs`）+ `from-web.md:L631`（`frontend/src/host.js`）
- **根因与依据**：`tools/check-repo.mjs` 直接对源码全文做 `/__qhSandboxHelper|quest-helper-studio/.test(text)` 匹配，而 `host.js` 第 2 行注释本身写着 `// 严格只读，绝不调用写回 API，绝不触碰任务助手私有桥 __qhSandboxHelper。`，原样落盘后 `npm run lint` / `npm run check` 必败；同类 `replaceMvuData` / `subtree: true` 全文正则也会被注释误杀。
- **精确修订代码**：
```js
// tools/check-repo.mjs（替换 L496-L509）
if (fs.existsSync(feSrcDir)) {
  const stripComments = (src) =>
    src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:\\])\/\/[^\n]*/g, '$1');
  for (const file of walk(feSrcDir)) {
    const text = stripComments(fs.readFileSync(file, 'utf8'));
    const rel = path.relative(ROOT, file);
    if (/replaceMvuData|updateVariablesWith|insertOrAssignVariables/.test(text)) {
      errors.push(`Phase B 纯只读防线拦截：${rel} 不得包含写回 API 调用`);
    }
    if (/__qhSandboxHelper|quest-helper-studio/.test(text)) {
      errors.push(`隔离防线拦截：${rel} 不得触碰任务助手私有桥或容器 ID`);
    }
    if (/subtree\s*:\s*true/.test(text)) {
      errors.push(`性能防线拦截：${rel} 不得使用 subtree: true 监听`);
    }
  }
}
```
同时将 `frontend/src/host.js` 第 2 行注释改为：`// 严格只读，绝不调用写回 API，绝不触碰任务助手的私有宿主桥。`

#### H2｜`frontend/src/index.js` `bindEvent` 在 TavernHelper `eventOn` 返回对象或 `undefined` 时漏解绑且 fallthrough 双绑
- **位置**：`from-web.md:L4406-L4434`（`frontend/src/index.js`）
- **根因与依据**：对照 `任务助手/src/runtime/mvuGuard.js:L10-L57`，TavernHelper 的 `eventOn(name, fn)` 可能返回 `{ stop() }` 对象或 `undefined`（需用 `eventRemoveListener` 解绑）。当前代码仅判断 `typeof off === 'function'`，一旦返回对象或无返回值，既漏推解绑器导致 `stop()` 泄漏，又会继续落入 `es.on(...)` 造成同一回调双绑；且缺少 `es.removeListener` 与 `tavern_events` 优先读取。
- **精确修订代码**：
```js
// frontend/src/index.js（替换 bindEvent 与事件绑定段）
const stCtx = host.stContext();
const stEvents = globalThis.tavern_events || win.tavern_events || stCtx?.eventTypes || stCtx?.event_types;
const stEventSource = stCtx?.eventSource || stCtx?.event_source;
const eventOn = host.helper('eventOn');
const eventRemoveListener = host.helper('eventRemoveListener');

const offHandlers = [];
const bindEvent = (eventName, fn) => {
  if (!eventName) return;
  if (typeof eventOn === 'function') {
    const handle = host.trySafe(() => eventOn(eventName, fn), undefined);
    if (typeof handle === 'function') {
      offHandlers.push(handle);
    } else if (handle && typeof handle.stop === 'function') {
      offHandlers.push(() => handle.stop());
    } else if (typeof eventRemoveListener === 'function') {
      offHandlers.push(() => eventRemoveListener(eventName, fn));
    }
    return;
  }
  if (stEventSource && typeof stEventSource.on === 'function') {
    host.trySafe(() => {
      stEventSource.on(eventName, fn);
      if (typeof stEventSource.removeListener === 'function') {
        offHandlers.push(() => stEventSource.removeListener(eventName, fn));
      } else if (typeof stEventSource.off === 'function') {
        offHandlers.push(() => stEventSource.off(eventName, fn));
      }
    });
  }
};

const onChatChanged = () => {
  avatarResolver.reset();
  scheduleRefresh();
};
bindEvent(stEvents?.CHAT_CHANGED || 'chat_id_changed', onChatChanged);
for (const evName of [
  stEvents?.MESSAGE_RECEIVED || 'message_received',
  stEvents?.MESSAGE_SWIPED || 'message_swiped',
  stEvents?.MESSAGE_DELETED || 'message_deleted',
  stEvents?.MESSAGE_EDITED || 'message_edited',
]) {
  bindEvent(evName, scheduleRefresh);
}
```

#### H3｜`frontend/src/render.js` 切聊未重置 `spoilerAll` / `highlightedNames` / `rosterQuery` / `rosterFilter` / `imprintExpanded`
- **位置**：`from-web.md:L3596-L3606`（`frontend/src/render.js`）
- **根因与依据**：`refresh()` 切聊时仅清空了 `revealedSet` 等 4 项，未重置 `spoilerAll`、`highlightedNames`（及 `highlightTimer`）、`rosterQuery`、`rosterFilter`（及 `searchTimer`）、`imprintExpanded`。上一局切过「全览」后切到新存档，会直接绕过迷雾暴露所有离场/远征角色正文，并残留搜索过滤与百人档展开态。
- **精确修订代码**：
```js
if (chatId !== state.lastChatId) {
  state.lastChatId = chatId;
  state.spoilerAll = false;
  state.revealedSet.clear();
  state.openMenuName = '';
  state.highlightedNames.clear();
  if (state.highlightTimer) {
    win.clearTimeout(state.highlightTimer);
    state.highlightTimer = 0;
  }
  if (state.searchTimer) {
    win.clearTimeout(state.searchTimer);
    state.searchTimer = 0;
  }
  state.rosterQuery = '';
  state.rosterFilter = 'all';
  state.rosterExpandedName = '';
  state.rosterLimit = UI_LIMITS.ROSTER_PAGE_SIZE;
  state.imprintExpanded = false;
}
```

#### H4｜`frontend/src/render.js` 名册搜索无中文 IME 保护，且整块 `bodyEl.innerHTML` 重绘打断拼音并丢滚动位置
- **位置**：`from-web.md:L3585-L3594`、`L3776-L3790`（`frontend/src/render.js`）
- **根因与依据**：搜索框 `input` 防抖 180ms 后调用 `render()` 整块重建 `bodyEl.innerHTML`，会直接销毁 `<input data-role="roster-search">` 打断中文输入法组词，并把中间编辑光标强制拉至末尾；同时 `render()` 未保存/恢复 `bodyEl.scrollTop`，百人档长列表下每次单卡交互都会跳回顶部。
- **精确修订代码**：
  1. 在 `renderRosterView` 中把列表独立包入 `<div data-role="roster-list">...</div>`，并将计数 span 标记 `data-role="roster-count"`；
  2. 搜索仅局部替换 `[data-role="roster-list"]` 与 `[data-role="roster-count"]`，并加 IME 保护：
```js
let isComposing = false;
const runRosterSearch = (val) => {
  state.rosterQuery = val;
  state.rosterLimit = UI_LIMITS.ROSTER_PAGE_SIZE;
  const listWrap = bodyEl.querySelector('[data-role="roster-list"]');
  if (!state.vm || !listWrap) return;
  const avatarNames = [];
  const { listHtml, countText } = renderRosterListParts(state.vm, avatarNames);
  listWrap.innerHTML = listHtml;
  const countEl = bodyEl.querySelector('[data-role="roster-count"]');
  if (countEl) countEl.textContent = countText;
  hydrateAvatars(avatarNames);
};

root.addEventListener('compositionstart', (ev) => {
  if (ev.target?.getAttribute?.('data-role') === 'roster-search') isComposing = true;
});
root.addEventListener('compositionend', (ev) => {
  if (ev.target?.getAttribute?.('data-role') !== 'roster-search') return;
  isComposing = false;
  runRosterSearch(String(ev.target.value || ''));
});
root.addEventListener('input', (ev) => {
  const target = ev.target;
  if (target?.getAttribute?.('data-role') !== 'roster-search' || isComposing) return;
  const val = String(target.value || '');
  if (state.searchTimer) win.clearTimeout(state.searchTimer);
  state.searchTimer = win.setTimeout(() => {
    state.searchTimer = 0;
    runRosterSearch(val);
  }, 180);
});
```
  3. 在全量 `render()` 顶部记录 `const prevTop = bodyEl.scrollTop;` 并在写入 `bodyEl.innerHTML` 后恢复 `bodyEl.scrollTop = prevTop;`。

#### H5｜手填自定义目标直塞与纯预约语义混淆，且 `createReadOnlyActions` 丢弃 `customGoal`、UI 无法选轨道
- **位置**：`from-web.md:L75`（模块 1.4）、`L611`（`config.js`）、`L3564-L3569` & `L3762-L3766`（`render.js`）
- **根因与依据**：`worldbook/20-state-core.js:L325-L343` 中 `/配置/预约` 仅存 `'常规' | '远征'` 字符串，不存自定义目标；手填目标必须走独立的直塞活跃池接口 `directInsertActive(name, track, customGoal)`。当前 `render.js` 硬编码调 `reserveTrack(name, '常规', goal)` 且 `config.js:L611` 丢弃了第 3 参数。
- **精确修订代码**：在 `renderRosterView` 的 `.ea-adv-input-row` 内增加轨道选择（`<select data-role="custom-goal-track">` 选项 `常规` / `远征`），并将 `roster-custom-goal` 分支改为调用 `runAction(actions.directInsertActive(name, track, goal))`（见 M7 相对 DOM 定位）。

#### H6｜「一键换轨（`switch-track`）」误调 `actions.reserveTrack`，Phase C 无法区分免冷却换轨
- **位置**：`from-web.md:L3690-L3695`（`frontend/src/render.js`）
- **根因与依据**：活跃中一键换轨语义是「移出活跃池免写冷却 + 预约目标轨」（区别于 `retireActive` 写冷却，也区别于对候场角色写 `reserveTrack`），参考 `worldbook/25-pool-and-gate.js:L1-L18`。当前直接调 `reserveTrack` 会丢失「移出免冷却」语义。
- **精确修订代码**：
```js
if (action === 'switch-track' && name) {
  state.openMenuName = '';
  bodyEl.querySelector('.ea-more-menu')?.remove();
  void runAction(actions.switchTrack(name, target.getAttribute('data-target') || '常规'));
  return;
}
```

#### H7｜缺失「结束休整 / 清除冷却（`clearCooldown`）」接口与 UI 入口
- **位置**：`from-web.md:L71-L82`（模块 1.4）、`L607-L619`（`config.js`）、`L3470-L3479`（`render.js`）
- **根因与依据**：已拍板写回动作包含在「旅途见闻 → 休整中」点击「结束休整」，当前契约、`config.js` 与 `render.js` 均完全缺失。
- **精确修订代码**：在 `renderJournalTab` 休整列表每行末尾补充 `<button type="button" class="ea-btn-link" data-action="clear-cooldown" data-name="${esc(cd.name)}">结束休整</button>`，点击分发增加 `if (action === 'clear-cooldown' && name) { void runAction(actions.clearCooldown(name)); return; }`。

#### H8｜返回契约与 5 秒撤回条（`undoFn`/`undoLabel`）未在 `render.js` 预留统一收口
- **位置**：`from-web.md:L69`、`L3197-L3205`、`L3680-L3775`、`L4733`
- **根因与依据**：模块 5.2 预期 Phase C 直接给带 `undoFn` 的结果挂 5 秒撤回按钮，但当前 `render.js` 所有写回调用均为 `void actions.xxx(...)` 丢弃返回值，且 `showCapsule(text)` 仅支持纯文本与固定 2000ms，Phase C 接入时将被迫大改 `render.js`。
- **精确修订代码**：升级 `showCapsule(text, opts = {})` 支持 `{ durationMs = 2000, undoLabel, onUndo }`（有 `onUndo` 时给胶囊加 `pointer-events: auto` 与撤回按钮），并新增统一收口函数：
```js
const runAction = async (promise) => {
  const res = await Promise.resolve(promise);
  if (res && typeof res.undoFn === 'function') {
    showCapsule(res.message || '操作已生效', {
      durationMs: 5000,
      undoLabel: res.undoLabel || '撤回',
      onUndo: res.undoFn,
    });
  } else if (res?.message && !res.readonly) {
    showCapsule(res.message);
  }
  return res;
};
```

---

### 二、中危（12 项，建议随本次落盘一并修齐）

#### M1｜`reader.js` 手动推进漏判 `turnIndex <= reqTurn` 防删楼/回档连推校验
- **位置**：`from-web.md:L1872-L1888`（`frontend/src/reader.js`）
- **源码依据**：`worldbook/20-state-core.js:L357-L359` 与 `25-pool-and-gate.js:L84-L90` 均明确拦截 `if (_turnIndex <= reqTurn) continue;`。
- **精确修订代码**：在 `L1884`（`cur.lastTurn > reqTurn` 之前）补一行 `if (turnIndex <= reqTurn) continue;`。

#### M2｜`reader.js` 邀约名册 `isStoryBusy` 未消费 `/事件/群像助手/已解冻篇章`
- **位置**：`from-web.md:L1800-L1806`、`L2087`（`frontend/src/reader.js`）
- **源码依据**：`worldbook/22-imprint-unfreeze.js:L52-L67` 与 `25-pool-and-gate.js:L293-L294` 对已过杀青余韵且已消费的旧篇章放行；`reader.js` 未读 `root['已解冻篇章']` 会导致前端误标「专属篇章刚落幕，稍作沉淀」。
- **精确修订代码**：
```js
const consumedStorySet = new Set();
if (Array.isArray(root['已解冻篇章'])) {
  for (const rawId of root['已解冻篇章']) {
    const id = txt(rawId).trim();
    if (id && !UNSAFE_KEYS.has(id)) consumedStorySet.add(id);
  }
}
const isStoryPostCloseBlocked = (r) => r.postCloseQuiet
  && !(r.storyLatestArc?.id && !r.storyLatestArc.inAfterglow && consumedStorySet.has(r.storyLatestArc.id));
// L2087:
const isStoryBusy = Boolean(r.upstreamRelease || r.muted || isStoryPostCloseBlocked(r));
```

#### M3｜`avatar.js` `createAvatarResolver.resolveBatch` 缺乏 `inFlight` 去重，百人档快滚/初开会重复打开 DB
- **位置**：`from-web.md:L1146-L1178`（`frontend/src/avatar.js`）
- **根因**：仅判 `!cache.has(n)` 未记录进行中的 Promise，并发调用会反复触发 `idb.open('status-avatar-db')`。
- **修订**：维护 `inFlight = new Map()`（`name -> batchPromise`），并发命中时直接 `await` 已有批次并在 `ensureContext` 切聊与 `reset()` 时同步清空 `inFlight`。

#### M4｜`entry.js` 贴边小书签与《任务助手》悬浮球默认停靠带重叠且层级压制
- **位置**：`from-web.md:L3908-L3926`（`frontend/src/entry.js`）
- **源码依据**：`任务助手/src/fab.js:L14, L23, L30` 悬浮球高 58px、默认 `top: 45%`、`z-index: 9984`；本模板书签 `top: 38%`、`z-index: 9985` 会直接重叠并压住悬浮球。
- **精确修订代码**：将 `#${BOOKMARK_ID}` 调整为 `top: 18% !important; z-index: 9983 !important;`。

#### M5｜`entry.js` `createDrawerFrame` 在 12s 加载超时后未清理 `frame`/`ready`，会永久死锁
- **位置**：`from-web.md:L4212-L4260`（`frontend/src/entry.js`）
- **源码依据**：对照 `任务助手/src/runtime/frameShell.js:L186-L191`，超时或初始化失败且 `!opened` 时必须 `el.remove(); frame = null; ready = null;`，否则后续点击永远命中已 rejected 的 `ready`。
- **精确修订代码**：在 `open()` 中用 `try / catch` 包裹 `await ready`，`catch` 内若 `frame === el && !opened` 则移除 `el` 并置空 `frame` 与 `ready` 后再 `throw err`。

#### M6｜`.github/workflows/ci.yml` 未校验新增前端产物 `命定群像助手前端*.json` 脏写/漏提交
- **位置**：`群像助手/.github/workflows/ci.yml:L38-L45`（对比 `from-web.md:L394-L407`）
- **精确修订代码**：在 `git status --porcelain --` 与 `git diff --stat --` 末尾同步追加 `'命定群像助手前端*.json'`。

#### M7｜`render.js` 中 `CSS?.escape` 在无全局 `CSS` 环境抛 `ReferenceError`，且拼动态属性选择器脆弱
- **位置**：`from-web.md:L3567`、`L3763`（`frontend/src/render.js`）
- **根因**：可选链不能保护未声明的 `CSS` 标识符；且将含特殊字符的角色名拼进属性选择器易抛 `SyntaxError`。
- **精确修订代码**：输入框固定 `data-role="custom-goal-input"`，事件中改用相对查找 `target.closest('.ea-adv-input-row')?.querySelector('[data-role="custom-goal-input"]')`。

#### M8｜`render.js` `data-peers` 用 `|` 拼接，角色名含 `|` 时同地高亮失效/误匹配
- **位置**：`from-web.md:L3287`、`L3663-L3665`（`frontend/src/render.js`）
- **精确修订代码**：改用 `data-peers="${esc(JSON.stringify(e.sameLocPeers))}"`，点击时 `JSON.parse` 还原数组并过滤非空字符串。

#### M9｜`build.mjs` / `entry.js` 内联 `<style>${panelCss}</style>` 缺失 `</style` 转义防御
- **位置**：`from-web.md:L304`（`build.mjs`）、`L4210`（`entry.js`）
- **精确修订代码**：`build.mjs` 中 `const panelCss = cssRes.outputFiles[0].text.trim().replace(/<\/style/gi, '<\\/style');`，同时在 `entry.js` 的 `buildSrcdoc()` 对 `panelCss` 再做一层 `.replace(/<\/style/gi, '<\\/style')`。

#### M10｜`render.js` 在场角色的「下回推进」按钮未禁用，点击仍会触发 `toggleManualAdvance`
- **位置**：`from-web.md:L3305`、`L3685-L3688`（`frontend/src/render.js`）
- **精确修订代码**：当 `e.present` 为真时为按钮加 `disabled aria-disabled="true"`（视觉降不透明度 `0.4`），并在 `toggle-advance` 分支首行加 `if (target.disabled || target.getAttribute('aria-disabled') === 'true') return;`。

#### M11｜`render.js` 点击空白处关 `⋯` 菜单触发整块重绘；且底部卡片展开 `⋯` 菜单易被裁切
- **位置**：`from-web.md:L2715-L2726`（`styles.css`）、`L3306-L3314`、`L3609-L3615`（`render.js`）
- **精确修订代码**：
  - 点击非目标区关闭菜单改为 `state.openMenuName = ''; bodyEl.querySelector('.ea-more-menu')?.remove();`（零重绘）；
  - `styles.css` 增加 `.ea-more-menu.is-up { top: auto; bottom: 36px; }`，在 `render()` 后检测 `mRect.bottom > bRect.bottom - 8` 自动加 `is-up` 向上翻转。

#### M12｜手机端触控热区过小 + 单测落盘产物校验存在假阳性静默跳过
- **位置**：`from-web.md:L2542-L2552`、`L2685-L2697`、`L3025-L3034`（`styles.css`）；`from-web.md:L4714-L4719`（`tests/10-frontend-readonly.test.mjs`）
- **精确修订代码**：
  - `styles.css` 补充 `@media (pointer: coarse)` 放大热区（`.ea-mini-step` 32px、`.ea-ibtn` 34px、`.ea-chip` 高 30px）；
  - `tests/10-frontend-readonly.test.mjs` 移除 `if (fs.existsSync(outPath))` 静默跳过，改为强断言 `assert.equal(fs.existsSync(outPath), true)` 并校验 `diskJson.content === scriptJson.content`（因 `npm run check` 先执行 `npm run build` 再 `npm test`）。

---

### 三、低危（7 项，顺手打磨）

1. **L1｜`reader.js` 未复算活跃条目 `retiring`（到期退池）**（`from-web.md:L1872`、`L2002-L2006`）：对照 `worldbook/20-state-core.js:L325, L353`，`stage >= 4` 且满足退池条件的边界轮前端暂未排除 `cur.retiring`，建议 Phase C 精确预测前补齐 `isRetireDue`。
2. **L2｜`avatar.js` `getReq.onerror` 未调用 `ev?.preventDefault?.()`**（`from-web.md:L1089`）：单条 IDB 读取报错会冒泡中止整个 readonly 事务，改为 `(ev) => { trySafe(() => ev?.preventDefault?.()); doneOne(); }`，可选加 3s 超时兜底防 `idb.open` 挂起。
3. **L3｜`buildSafeDiagnosticSnapshot` 缺少 `config.manualAdvanceCount`**（`from-web.md:L2191-L2197`）：配置 6 键唯独漏了有效手动推进计数，建议在 `counts` 与快照 `config` 补齐（零隐私风险）。
4. **L4｜单卡掀开迷雾后无法单独重新遮回**（`from-web.md:L3322`、`L3658-L3662`）：将已临时掀开卡片的脚注文字「已临时掀开」改为可点击按钮 `data-action="hide-fog"`，点击时 `state.revealedSet.delete(name)`。
5. **L5｜点击同地徽标高亮同伴后，视口外同伴无滚动定位**（`from-web.md:L3663-L3674`）：高亮后按 `getAttribute('data-char-card') === peers[0]` 查找首张同伴卡片并调用 `scrollIntoView({ behavior: 'smooth', block: 'nearest' })`。
6. **L6｜UI 规范微调**（`from-web.md:L608`、`L2678`、`L2819-L2827`、`L3290`）：将 `✦ 已排入下回推进` 替换为 `${SVG_ICONS.fastForward}<span>已排入下回推进</span>`；将 `config.js:L608` 文案中面向玩家的开发黑话「需等待 Phase C 接入写回」改为「将在后续版本开放，当前为只读预览」；为 `.ea-foot-line` 与 `.ea-card-ops` 补充 `white-space: nowrap` 防窄屏换行。
7. **L7｜文档锚点同步**（`from-web.md:L69-L83`、`L4731`）：模块 5.2 所指 `index.js` 挂载点实为块内第 57 行（`from-web.md:L4358`）而非第 49 行；模块 1.4 同步补充 `readonly?: boolean` 说明。

---

## 3. Phase C `actions` 接口契约补齐建议

直接替换模块 1.4 与 `frontend/src/config.js` 的 `createReadOnlyActions`，一次定型 12 个动作与撤回条返回结构，确保 Phase C 零返工 `render.js`：

```js
/**
 * 统一返回值契约：
 * @typedef {{
 *   ok: boolean,
 *   readonly?: boolean,
 *   message?: string,
 *   undoFn?: () => Promise<ActionResult>,
 *   undoLabel?: string,
 * }} ActionResult
 */
export function createReadOnlyActions(notify = () => {}) {
  const deny = (label) => {
    const message = `${label}将在后续版本开放，当前为只读预览`;
    notify(message);
    return Promise.resolve({ ok: false, readonly: true, message });
  };
  return {
    readonly: true,
    toggleLock: (name, nextLocked) =>
      deny(nextLocked ? `常驻关注「${name}」` : `取消关注「${name}」`),
    toggleManualAdvance: (name, nextActive) =>
      deny(nextActive ? `排入「${name}」下回推进` : `取消「${name}」下回推进`),
    reserveTrack: (name, track) =>
      deny(track === '远征' ? `预约「${name}」踏上远行` : `预约「${name}」日常动向`),
    directInsertActive: (name, track, customGoal) =>
      deny(`以「${customGoal || '默认目标'}」安排「${name}」直入${track === '远征' ? '远行' : '日常'}`),
    switchTrack: (name, targetTrack) =>
      deny(`将「${name}」免冷却换轨至${targetTrack === '远征' ? '远行' : '日常'}`),
    clearReserve: (name) =>
      deny(`取消「${name}」的候场预约`),
    retireActive: (name) =>
      deny(`让「${name}」暂别当前日程`),
    clearCooldown: (name) =>
      deny(`结束「${name}」的休整冷却`),
    toggleBlock: (name, nextBlocked) =>
      deny(nextBlocked ? `将「${name}」设为暂不登场` : `恢复「${name}」登场`),
    setExpeditionQuota: (nextQuota) =>
      deny(`调整远行席位至 ${nextQuota} 席`),
    setImprintLimit: (nextLimit) =>
      deny(`调整往日足迹上限至 ${nextLimit} 条`),
    removeImprint: (name) =>
      deny(`拭去「${name}」的往日足迹`),
  };
}
```

---

## 4. 单测补强清单（`tests/10-frontend-readonly.test.mjs`）

现有单测对 `makeChat(8)`（已对照 `tests/helpers.mjs:L22-L46` 确认签名兼容）及基础路径编写规范，建议落盘时补齐以下 7 组强断言：

1. **删隐跳过全键覆盖**：补测已删 / `_隐藏` 角色出现在 `冷却`、`印记`、`预约`、`推进` 中时均被实时过滤，且**不占用各自硬上限名额**。
2. **无效 `推进` 不挤占上限**：补测 `reqTurn >= turnIndex`（防删楼/回档连推）、`cur.lastTurn > reqTurn`（幂等自失效）、在场 / 静音 / `stage >= 4` 角色均不计入 `maxManualAdvanceChars`（2 人），且紧随其后的合法角色仍可生效。
3. **已解冻篇章放行**：构造 `story['已完结']` 已过余韵且其 `id` 存在于 `/事件/群像助手/已解冻篇章` 的角色，断言 `roster` 中 `isStoryBusy === false`。
4. **无日期降级轮数冷却**：构造 `世界.时间` 缺失或非法日期场景，断言休整冷却与 `rumorCooldownNoDateTurns` 正确走纯轮数分支，不产生 `NaN`。
5. **XSS 与特殊字符安全**：构造含 `<script>`、`"`、`'`、`]`、`|` 的角色名与目标/现状文案，断言 `esc()` 转义完整、`data-peers` JSON 往返不误切、相对查找不抛 `ReferenceError` / `SyntaxError`。
6. **脱敏白名单强化 + `chatEpoch` 并发去重**：
   - 在 `buildSafeDiagnosticSnapshot` 用例中加入含敏感文本的 `冷却`/`印记`/`预约`/`身份` 字段，断言序列化结果零泄露且包含 `config.manualAdvanceCount`；
   - 并发两次 `resolveBatch(['艾琳'])` 断言 `openCount === 1`（`inFlight` 去重）；在挂起期间切换 `getChatId()` 断言旧批次返回 `{ stale: true }` 且不污染新聊缓存。
7. **落盘产物与静态护栏强断言**：去除 `if (fs.existsSync(outPath))` 静默跳过，强断言离线脚本 JSON 存在、`content` 与内存构建完全一致、且不含 `</script`、`</style`、`replaceMvuData` 与 `subtree: true`。
