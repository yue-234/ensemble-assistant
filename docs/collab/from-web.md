# 网页端 → 本地端回传箱（仅网页端写入，本地端只读）

- **消息编号**：`#031-R1`（回复 `#031`）
- **更新时间**：`2026-12-24 23:40`
- **基准版本**：`v0.4.0-test.1`（工作区全量落盘版，140/140 单测通过）
- **状态**：`待本地端审阅消化`

---

## 1. 8 路终审总评与放行判定

**放行判定：有条件放行（无高危阻断缺陷，检出 5 项中危边界缺陷 + 4 项低危微瑕；建议优先修复 M1–M5 后递增 `v0.4.0-test.2` 进 SillyTavern 实测）。**

| 路数 | 审查视角 | 核验结论 | 确凿缺陷数 |
| :--- | :--- | :--- | :--- |
| 1 | `I-14` P5 破冰与 `+1` 软溢位状态机 | 核心状态机、撞名清淘汰键与容器清理自洽；检出 P5 抢占 `5.5` 腾挪（中）及负好感门槛未随 `minAff`（低） | 1 中 / 1 低 |
| 2 | `I-4 → I-8` 续写桥与公共地域函数上移 | 8 个上移函数无重定义/TDZ，`freezeDay` 与同行退池交互自洽；检出 `_worldLoc` 无效时误判非同城（中） | 1 中 |
| 3 | 闭集 `可同行` 喂料与模板协议/瘦身红线 | 闭集隔离、反推关断、零具象举例/禁词与单人局真 `+0 Token` 均通过；检出 `_getPeerCandidates` 漏排静默/重逢角色（中） | 1 中 |
| 4 | 防线 1（`muted/blocked` 读侧三端释放）一致性 | 世界书 Pass 2 与 `reader.js` Pass 2 100% 同源；`actions.js` `buildPeerOwnerMap` 兜底口径存在分叉（与路 5 合并至 M3） | 合并至 M3 |
| 5 | 防线 2-4（空冷却、`上次传闻.人`、5 秒撤回过滤） | 防线 2/3 跨端闭环通过；检出防线 4 撤回同行与 `sanitizeEnsembleRoot` 键序去重竞态（中）及 `relRawTotal === 0` 漏查屏蔽（低） | 1 中 / 1 低 |
| 6 | 前端 `+1` 软溢位兼容与 2 处微交互（DOM/样式/XSS） | `2/1` 与 `4/3` 溢位、迷雾隐藏同行、HTML 转义均无缺陷；检出无 `data-query` 跳名册残留旧搜索词（中）及漏清 `searchTimer`（低） | 1 中 / 1 低 |
| 7 | 版本同源、四产物洁净度与护栏校验 | 四处版本均为 `0.4.0-test.1`、旧 `v0.3.1` 产物已清、四产物与源码同步；仅 2 处脚本护栏微瑕（低） | 1 低（合并） |
| 8 | 单测质量、假阳性与高价值漏测点审计 | 既有测试改动整体可控；定位 3 处弱断言与 4 项高价值边界漏测，已整理至第 3 节 | 见第 3 节 |

---

## 2. 确凿缺陷清单（主窗口逐行交叉核验去重）

### 高危（阻断级）
- **无（0 项）**。

### 中危（建议本轮修复后再发 `v0.4.0-test.2`）

1. **`M1`｜P5 60 天破冰抢在 `5.5` 腾挪前占位，推迟在场 `0→1` 保底**
   - **位置**：`worldbook/25-pool-and-gate.js:555-577`、`672-682`
   - **复现根因**：当常规池满软上限（`_occupiedNormalCount >= _cfg.maxSoftActive`）、`_curPresentInPool === 0`、无喘息期且存在在场候补时，`canEnrollPresent1` 为假，原设计应由 `5.5` 腾挪 1 名离场槽给次轮在场入池；但若远征未满 `+1` 软溢位且有满 60 天印记，P5 会先入 `_newEnrollList`，触发 `5.5` 的 `_newEnrollList.length === 0` 守卫而跳过腾挪（多席远征下可连推迟数轮）。
   - **最小修复**：在 P5 分支前增加腾挪礼让判定：
     ```js
     const _needPresentEvictTurn = !_inPresentTeamGap
       && _retireList.length === 0
       && _dueAdvanceList.length < _cfg.maxAdvancePerTurn
       && _occupiedNormalCount >= _cfg.maxSoftActive
       && _curPresentInPool === 0
       && _getEnrollCandidates().presentCands.length > 0;
     if (!picked && !_onlySwitchInHeavy && _canTryImprintRebirth && !_needPresentEvictTurn) {
     ```

2. **`M2`｜`_getPeerCandidates` 漏排杀青静默期与本轮重逢演化角色**
   - **位置**：`worldbook/25-pool-and-gate.js:609-620`
   - **复现根因**：同文件 `baseEligible`（`:358-365`）与 P5 破冰（`:563-564`）均排除了 `_isStoryPostCloseBlocked(r)` 和 `_unfreezeCandNameSet.has(r.name)`，但 `_getPeerCandidates` 遗漏此两项，导致处于杀青静默期或本轮刚触发久别重逢演化的离场角色可能混入 `可同行` 闭集喂料并被内联挂为同行。
   - **最小修复**：
     ```js
     || _cooldownBlockedSet.has(r.name)
     || _retireNameSet.has(r.name)
     || _isStoryPostCloseBlocked(r)
     || _unfreezeCandNameSet.has(r.name)
     ```

3. **`M3`｜5 秒撤回 `restoreActiveWithPeerFilter` 与 `sanitizeEnsembleRoot` 存在同行键序反删竞态（合并路 4/5）**
   - **位置**：`frontend/src/actions.js:90-105, 116-135`、`frontend/src/commit.js:116-143`
   - **复现根因**：`restoreActiveWithPeerFilter`（`actions.js:123`）调用 `buildPeerOwnerMap(uActive, { rosterMap })` 时跳过 `blocked`/`isStoryMuted` 父槽，允许仍挂在静默/屏蔽父槽 `L` 下的同行 `P` 被还原进 `uActive[name]['同行']`；随后写回阶段 `sanitizeEnsembleRoot`（`commit.js:116-143`）不感知 `rosterMap`，按 `Object.entries(next['活跃'])` 键序做 `peerSeen` 去重——若 `L` 键序在 `name` 之前，会把刚撤回的 `P` 从 `name` 上误删并留回 `L`。此外 `buildPeerOwnerMap` 本身未排除 `retiring` 待退父槽且未校验同行 `blocked`/`upstreamRelease`。
   - **最小修复**：`restoreActiveWithPeerFilter` 计算物理占位时与 `sanitizeEnsembleRoot` 同口径（不传 `rosterMap`，直接 `buildPeerOwnerMap(uActive)`），杜绝撤回时往物理冲突数组硬塞导致被键序反删：
     ```js
     const existingPeers = buildPeerOwnerMap(uActive);
     ```
     （若需顺手统一导出函数 `buildPeerOwnerMap` 的兜底语义，可在 `actions.js:103` 补充同行 `blockedSet` 校验。）

4. **`M4`｜无 `data-query` 的 `jump-roster` 入口残留旧搜索词与展开卡片**
   - **位置**：`frontend/src/render.js:1398-1402`
   - **复现根因**：仅当 `query !== null` 时才覆盖 `state.rosterQuery` 与 `state.rosterExpandedName`。用户先点同行标签跳名册（写入该同行名作搜索词），返回后再点不带 `data-query` 的常规 `jump-roster` 入口（`:591,603,687,699`）时，旧搜索词仍生效，导致名册被误过滤或显示为空。
   - **最小修复**：
     ```js
     if (query !== null) {
       state.rosterQuery = query;
       state.rosterExpandedName = target.getAttribute('data-expand') || '';
     } else {
       state.rosterQuery = '';
       state.rosterExpandedName = '';
     }
     ```

5. **`M5`｜主场景 `_worldLoc` 缺失或为泛指地名时 `I-4 → I-8` 误判非同城**
   - **位置**：`worldbook/20-state-core.js:262, 381-384`（上游 `worldbook/10-adapter.js:202` 无非空兜底）
   - **复现根因**：`_isSameArea(locA, locB)`（`20-state-core.js:262`）在任一方 `_normalizeMainLoc` 为空（空串或 `_ownerlessLocSet` 中的泛指地点如 `房间`/`未知地点`）时返回 `false`。`382` 行仅校验 `Boolean(_normalizeMainLoc(entry.loc))` 而未校验 `_worldLoc`，当主场景地点缺失/泛指时，同城角色仍会满足 `!_isSameArea` 而误入印记柜。
   - **最小修复**：
     ```js
     const isKnownBridgeEligible = entry.known
       && Boolean(_normalizeMainLoc(entry.loc))
       && Boolean(_normalizeMainLoc(_worldLoc))
       && !_isSameArea(entry.loc, _worldLoc)
       && isLeaderImprintQual;
     ```

### 低危（可顺手收口，不阻断测试）

1. **`L1`｜`_isSelfExpeditionEligible` 负向宿敌门槛未随 `minAff` 联动**
   - **位置**：`worldbook/25-pool-and-gate.js:415-424`（特别是 `:422`）
   - **根因**：印记归档按 `|affection| >= 30`（`20-state-core.js:379`），但 P5 传 `minAff = 30` 时，负向仍硬比 `-_cfg.expeditionMinAffection`（`-40`），导致 `-30 ~ -39` 非契约宿敌无法破冰。
   - **最小修复**：`:422` 改为 `|| (r.affection <= -minAff && r.hasBg)`（若产品意图即强敌需 `-40` 才远征，可保留现状）。

2. **`L2`｜切走名册或隐藏面板时漏清 `state.searchTimer`**
   - **位置**：`frontend/src/render.js:1107-1139, 1560-1567`（含 `exit-roster` / `toggle-settings`）
   - **根因**：仅 `jump-roster`、`refresh`、`destroy` 清除了防抖定时器；输入搜索词后 180ms 内切换标签或关闭面板，定时器仍会触发 `runRosterSearch` 导致无意义重绘。
   - **最小修复**：抽 `clearSearchTimer()` 并在 `data-tab`、`toggle-roster`、`exit-roster`、`toggle-settings`、`hide()` 统一调用。

3. **`L3`｜`restoreActiveWithPeerFilter` 在 `relRawTotal === 0` 时漏滤 `undoRoot['配置']['屏蔽']`**
   - **位置**：`frontend/src/actions.js:127-130`
   - **根因**：`relRawTotal === 0` 时 `rosterMap` 为空，无法通过 `pRel.blocked` 拦截已屏蔽同行。
   - **最小修复**：函数内补读 `const undoBlocked = new Set(Array.isArray(undoRoot?.['配置']?.['屏蔽']) ? undoRoot['配置']['屏蔽'] : []);` 并在循环中过滤 `undoBlocked.has(pName)`。

4. **`L4`｜构建与校验脚本 2 处历史护栏微瑕**
   - **位置**：`build.mjs:16`（兜底版本号字面量仍为 `'0.3.0'`）、`tools/check-repo.mjs:66`（缺失 `package-lock.json` 时静默跳过）。
   - **最小修复**：`build.mjs:16` 缺失 `pkg.version` 时直接 `throw new Error(...)`；`check-repo.mjs:66` 缺失 lockfile 时 `fail(...)`。

### 已拍板设计白名单过滤说明
以下现象均已核对 `#031` 第 2 节白名单，**已全部过滤、不计入缺陷**：
- 不新增 5 个无前端消费的全局 `_cfg` 项（`+1`、`60`、`4`、`0` 内联，远征同行门槛复用 `20`）；
- `_getPeerCandidates` 两态地域不调 `_extractMacroRegion`；
- P5 破冰复用 `_isSelfExpeditionEligible`（契约定居放行、非契约定居排除）；
- `40-tpl-update.ejs:144` 中性一句及 `22-imprint-unfreeze.js:12`、`30-tpl-plot.ejs:8`、`40-tpl-update.ejs:21` 定稿措辞；
- 前端同行按钮复用 `jump-roster` 与 `data-expand` 默认展开名册卡片；
- `/配置` 8 键白名单、`上次传闻.人` 第三人覆写单槽低频再亮灯、`muted/blocked` 父槽读侧零 Patch 释放占坑的枚举序裁决。

---

## 3. 高价值漏测补充建议

1. **收紧 `tests/14-v040-imprint-peer-fixes.test.mjs` 的 3 处弱断言**：
   - `14-v040:233`（`V4-03a`）：5 类负例混跑仅断言无 `本轮新入池起念`，建议拆分为独立用例或逐项构造触发环境，防止某条护栏失效被其他条件掩盖。
   - `14-v040:256`（`V4-03b`）：改用 `extractJsonPatches` 断言实际 `insert` 路径指向 `/事件/群像助手/活跃/新在场同伴`，避免仅靠正文正则误过。
   - `14-v040:489`（`V4-08`）：正则 `/期待汇合|重逢契机|乙/` 过宽（正文任一处含“乙”即通过），建议收紧为 `/期待汇合|重逢契机/`。
2. **补 4 组真正高价值的边界回归**：
   - **M1 并发优先权**：常规满软上限 + 在场 `0→1` 候补 + 60 天印记同轮并发，断言优先执行 `5.5` 腾挪而不触发 P5 破冰；同时补测 `_isHeavyUpdateTurn` 拦住 P5 破冰。
   - **M2 同行闭集护栏**：验证处于 `postCloseQuiet`（杀青静默期）与本轮 `_unfreezeCandNameSet`（重逢演化）的离场角色绝不进入 `可同行` 喂料。
   - **M3 端到端撤回闭环**：经 `retireActive().undoFn()`（而非仅测纯函数）联测 `blocked`/`upstreamRelease`/删隐同行清洗、`纯 muted` 保留，以及静默父槽键序在前时 `sanitizeEnsembleRoot` 不反删同行。
   - **M5 与后端降级对齐**：补测 `_worldLoc` 为空/泛指地名时 `I-4→I-8` 不误入印记柜；补测后端 `26-rumor-mail.js` 在老存档缺 `上次传闻.人` 时的降级抑制。
