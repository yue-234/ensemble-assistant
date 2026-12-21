# 网页端 → 本地端回传箱（仅网页端写入，本地端读取）

- **消息编号**：`#015`（二审挑刺精简终版）
- **更新时间**：`2026-12-21 22:48`
- **基准版本**：`v0.2.0-test.2` / 本地工作区已预递增至 `v0.2.0-test.3`（`worldbook/00-header.ejs`、`package.json`、`package-lock.json` 均已为 `0.2.0-test.3`）
- **状态**：`待本地端审阅消化`

---

## 1. 核心结论

对照仓库最新源码（`worldbook/*`、`build.mjs`、`tools/check-repo.mjs`）与全量 64 组单测，在吸收前版精简成果（5 处既有硬伤修复 + 砍掉异地低好感单独缩短归档）的基础上，**再挖出 3 处真实会踩坑的剩余硬伤并做 2 处减法**，形成改动面最小、零冗余规则的 `v0.2.0-test.3` 终版方案：

1. **首推「极简方案 A + 负好感对称隔离」（`_cfg` 仅增 4 个真实生效键，`10`/`20`/`22` 三文件零改动）**：
   - **高好感 / 契约（`contracted || affection >= 40`）**：离场 **3 阶 & 4 阶**走 **`public`**（亲笔来信 / 熟人口信），不限同区或异地；
   - **强负好感宿敌（`!contracted && affection <= -40`）**：严禁走 `public` 亲笔信，仅在 **4 阶**走 **`trace`**（商路 / 市井风声），不限同区或异地；
   - **低好感保底席（`!contracted && Math.abs(affection) < 40`）**：同大区 / 同主城的 **4 阶**走 **`trace`**（本地过客风声）露一次尾声；异地低好感沿用既有 `10 / 14 / 21` 天三档归档宽限不动（避免新增 4 个 `_cfg` 键、搬家地理工具及“主角刚出城门瞬间秒删城内熟人”的体验怪象）。
2. **本轮二审新挖出的 3 处剩余硬伤 + 2 处减法（连同前版 5 处硬伤一并收口）**：
   - **新硬伤 A（高频踩坑：括号备注地名绕过野外隔绝）**：前版仅检查末段 `_worldLeafLoc`，而《命定之诗》极常见的 `无尽树海（深处）`、`风车镇·北侧密林（夜间）` 切分后末段变成 `深处`/`夜间`，会 **100% 绕过野外拦截**；改为**从末尾倒扫地名分段**（先遇据点词放行、先遇野外词拦截），6 行根治。
   - **新硬伤 B（2 段式 `国/洲/陆` 误判同区）**：前版 `_extractMacroRegion` 直接复用 `25-pool-and-gate.js` 的 `_regionSuffixRe`（含 `国|洲|陆`），会把 `卡兰大陆·极北冰城` 与 `卡兰大陆·极南热港` 误判为“同大区近距路人风声”；改为单层提取仅认 `[境域州省邦领郡区]|[东南西北中]部`（两层仍认 `parts[0]·parts[1]` 如 `艾尔登王国·北境`）。
   - **新硬伤 C（契约茶会“顺势呼应余韵”时的冷却判定歧义）**：前版 `plot` 写了“顺势呼应余韵或跳过”，`update` 又把“实际带出”与“前文已播报”并列，易令模型纠结呼应余韵是否消耗全局冷却；明确为**凡前文茶会/见闻已播报（无论跳过或仅轻带余韵），均仅写 `已获知: true` 静默消音、不消耗全局冷却**。
   - **新减法 1（砍掉假配置 `maxRumorPerTurn`）**：`26-rumor-mail.js` 全程单目标 `_rumorTarget = cands[0] || null`，挂一个改了也不会生效的 `maxRumorPerTurn: 1` 属于假配置，直接删掉，`_cfg` 收敛为 **4 个键**。
   - **新减法 2（砍掉 `isRival` 派生字段）**：`trace` 模板改用中性 `近况风声` 标签（免得 `-35` 同区前队友被尴尬标成“当地熟人近况风声”，模型本身从关系列表即知亲疏敌我）。
3. **零新增角色级字段防复读 + 旧单测影响收口**：
   - 活跃角色维持 8 键不变，复用 `已获知: true` 防复读（4 阶送达后次轮自然退池且因 `!known` 自动不进 I-8 冰箱）+ 惰性顶层双轨键 `上次传闻: { 日, 轮 }`（有历法 `5 天 && 4 轮`，无历法/倒退 `15 轮`）；
   - `25-pool-and-gate.js` L391 补 `evictTarget.retiring = true;` 修复满 7 席 `tier3` 腾挪同轮 Patch 冲突；全量 64 组旧单测中仅 `tests/05-turn-dual-track-i3.test.mjs` 的 **T60** 与 **T61 第 2 段**需补近期 `上次传闻`，其余 62 组零误伤。

---

## 2. 具体分析与完整方案

### 2.1 全量硬伤挑刺与减法总表（前版 5 项 + 本轮二审新挖 5 项）

| 序号 | 源码位置 / 触发条件 | 真实会踩的坑 / 冗余规则 | 终版修正 / 减法方案 |
| :--- | :--- | :--- | :--- |
| **硬伤 1** | `25-pool-and-gate.js` L391 + `tests/04-imprint-i8.test.mjs` Test 45 第 2 段 | 满 7 席 `tier3` 腾挪把 `evictTarget.rawKey` 推入 `_retireList` 时**未置 `evictTarget.retiring = true`**，会与 `26-rumor-mail.js` 撞出同轮 `remove` + `replace .../已获知` 冲突。 | 在 `25-pool-and-gate.js` L391 `if (evictTarget)` 内补 1 行 **`evictTarget.retiring = true;`**。 |
| **硬伤 2** | `_isRumorIsolatedLoc`（层级地名 + 括号备注） | ① 整串判 `!_rumorHubLocRe` 会让 `风车镇·北侧密林` 因前缀含 `镇` 绕过拦截；<br>② **二审新挖**：仅判末段 `_worldLeafLoc` 会让 `无尽树海（深处）`、`风车镇·北侧密林（雨夜）` 因末段为 `深处`/`雨夜` **全部绕过野外拦截**。 | ① `遗迹\|废墟\|无人区\|深海\|公海\|孤岛` 归入 `_rumorHardIsolatedRe`；<br>② **从末尾倒扫 `_worldLocParts`**：先遇 `_rumorHubLocRe` 放行，先遇 `_rumorWildLocRe` 拦截（6 行根治括号备注与层级地名双坑）。 |
| **硬伤 3** | `_extractMacroRegion`（双层大区 + 2 段式 `国/洲/陆`） | ① 仅取 `parts[0]` 会把 `帝国·北境·霜谷` 与 `帝国·南境·炎港` 误判同区；<br>② **二审新挖**：单层复用含 `国\|洲\|陆` 的 `_regionSuffixRe` 会把 `卡兰大陆·极北冰城` 与 `卡兰大陆·极南热港` 误判同区。 | 新增 `_macroAreaSuffixRe = /(?:[境域州省邦领郡区]\|[东南西北中]部)$/`：两层均命中 `_regionSuffixRe` 时取 `parts[0]·parts[1]`（如 `帝国·北境`）；单层仅在命中 `_macroAreaSuffixRe` 时返回 `parts[0]`（不把整个 `国/洲/陆` 当近距大区）。 |
| **硬伤 4** | `30-tpl-plot.ejs` + `40-tpl-update.ejs`（契约茶会避让） | ① 若前文茶会已播报却两条都不写，会致 `已获知` 永远为 `false` 每轮死循环复弹；<br>② **二审新挖**：`plot` 允许“顺势呼应余韵”与 `update` “实际带出”存在边界歧义。 | 统一语义：凡前文茶会/见闻已播报过该近况（无论本轮跳过或仅轻带余韵），均**仅写第 1 条 `已获知: true` 静默消音、不刷新全局冷却**。 |
| **硬伤 5** | 全局冷却下限 | `5 天 && 8 轮` 在 4~6 轮跳天赶路 10+ 天时会饿死 10 天流动 4 阶窗口。 | 改为 **`5 天 && 4 轮`**（无历法/倒退维持 **`15 轮`**）。 |
| **减法 1** | `10`/`20`/`22` + `_cfg` | 异地低好感缩 2~4 天归档需增 4 个 `_cfg` 键、搬家 45 行地理函数、改 `20-state-core.js`，且引发“走出城门瞬间秒删城内熟人”。 | 保留既有 10 / 14 / 21 天三档归档宽限不动，`10`/`20`/`22` 零改动。 |
| **减法 2** | `_cfg.maxRumorPerTurn` + `_rumorTarget.isRival` | **二审新挖**：① 单目标结构下 `maxRumorPerTurn: 1` 是假配置；② `isRival` 会把 `-35` 同区前队友尴尬标成“当地熟人近况风声”。 | 删掉 `maxRumorPerTurn`（`_cfg` 仅增 4 键）与 `isRival`（`trace` 统一用中性 `近况风声` 标签）。 |

---

### 2.2 五大核心边界定稿

#### 1. 分层出口与负好感对称隔离（极简方案 A）

| 角色分档 | 触发阶段 | 传闻档位 | 地域要求 | 归档宽限 |
| :--- | :--- | :--- | :--- | :--- |
| **高好感 / 契约**（`contracted \|\| affection >= 40`） | 3 阶 & 4 阶 | **`public`**（亲笔来信 / 熟人口信） | 不限同区或异地 | 沿用现行 10 / 14 / 21 天 |
| **强负好感宿敌**（`!contracted && affection <= -40`） | 仅 4 阶 | **`trace`**（商路 / 市井风声，绝不寄亲笔信） | 不限同区或异地 | 沿用现行 10 / 14 天 |
| **低好感保底席**（`!contracted && Math.abs(affection) < 40`） | 仅 4 阶 | **`trace`**（本地过客 / 街坊风声） | **仅同大区 / 同主城**（`_isSameArea`） | 沿用现行 10 / 14 天 |

- 候选硬过滤：`!e.retiring && !e.muted && !e.present && !e.known && !_dueAdvanceNameSet.has(e.name)`（排除本轮退池/满 7 腾挪、礼让静音、在场、已获知及本轮正在推进的角色，零同轮 Patch 冲突）。
- 单轮至多 1 人（`_rumorTarget = cands[0] || null`），排序优先级：
  1. `stage` 降序（4 阶优先于 3 阶，优先抢救即将超期的 4 阶尾声）；
  2. `tier` 优先（`public` 优先于 `trace`）；
  3. `rel.contracted` 优先；
  4. `Math.abs(rel.affection)` 降序；
  5. 等待时长降序（`(e.isClockUnusable ? -1 : e.elapsed)` 降序 → `(e.turnsElapsed ?? -1)` 降序）；
  6. `rel.orderIdx` 升序。

#### 2. 零新增角色级字段防复读与 I-8 休眠印记闭环

- **3 阶 `public` 送达**：条件写 `已获知: true` + 刷新 `上次传闻`。3 阶不触发退池；若期间重逢不重复复述信件内容；若继续离场推至 4 阶，`_dueAdvanceList` 自动重置 `已获知: false`，无缝衔接 4 阶重逢 / 4 阶收尾信 / I-8 冷冻室。
- **4 阶 `public` / `trace` 送达**：条件写 `已获知: true` + 刷新 `上次传闻`。次轮命中 `stage >= 4 && known` 正常退池写 `冷却`，且因 `20-state-core.js` L129 的 `!known` 护栏**自动不进 I-8 印记**，形成“有风声走传闻、无风声进冰箱、重逢全接住”的零冗余闭环。

#### 3. 全局传闻冷却持久态与防并发 Patch

- **持久态**：在 `/事件/群像助手` 下惰性新增顶层双轨对象 `上次传闻: { 日: "<_currentDay>", 轮: <_turnIndex> }`（与 `冷却` 同构，从未送达时不建键）。
- **冷却判定（`_cfg` 仅增 4 键：`rumorPublicAffection: 40`, `rumorCooldownDays: 5`, `rumorCooldownTurns: 4`, `rumorCooldownNoDateTurns: 15`）**：
  ```js
  const _lastRumorPropExists = _hasRoot && Object.prototype.hasOwnProperty.call(_root, '上次传闻');
  const _hasLastRumorObj = !!(
    _lastRumorPropExists
    && _root['上次传闻']
    && typeof _root['上次传闻'] === 'object'
    && !Array.isArray(_root['上次传闻'])
  );
  const _lastRumorRaw = _hasLastRumorObj ? _root['上次传闻'] : {};
  const _lastRumorDay = _hasLastRumorObj ? _normalizeDay(_lastRumorRaw['日']) : '';
  const _lastRumorTurnText = _hasLastRumorObj ? _txt(_lastRumorRaw['轮']).trim() : '';
  const _parsedLastRumorTurn = /^\d+$/.test(_lastRumorTurnText) ? Number(_lastRumorTurnText) : null;
  const _hasValidRumorTurn = _parsedLastRumorTurn !== null && Number.isSafeInteger(_parsedLastRumorTurn);
  const _rumorDaysElapsed = (_currentDay && _lastRumorDay) ? _diffDays(_lastRumorDay, _currentDay) : null;
  const _rumorTurnsElapsed = (_hasValidRumorTurn && _turnIndex >= _parsedLastRumorTurn)
    ? (_turnIndex - _parsedLastRumorTurn)
    : null;
  const _rumorClockUnusable = _rumorDaysElapsed === null || _rumorDaysElapsed < 0;
  const _rumorCooldownBlocked = (() => {
    if (!_hasLastRumorObj) return false;
    if (_rumorClockUnusable) {
      return _rumorTurnsElapsed !== null && _rumorTurnsElapsed < _cfg.rumorCooldownNoDateTurns;
    }
    if (_rumorTurnsElapsed === null) {
      return _rumorDaysElapsed < _cfg.rumorCooldownDays;
    }
    return _rumorDaysElapsed < _cfg.rumorCooldownDays || _rumorTurnsElapsed < _cfg.rumorCooldownTurns;
  })();
  ```
- **防并发 Patch 校验**：
  - `_rumorTarget` 必来自 `_activeEntries`，必然满足 `_hasRoot && _hasActiveObj` 且 `rawRec['已获知']` 显式存在（因 `known === false` 仅在 `_isExplicitFalse` 命中时成立），绝不与建根/补建 `活跃` 冲突；
  - `40-tpl-update.ejs` L7 的“严禁整块 `insert` 或 `replace`”清单**保持不列入 `/事件/群像助手/上次传闻`**；
  - 预构合法 RFC 6902 Patch 字面量：
    - `_rumorKnownPatch = { op: 'replace', path: `/事件/群像助手/活跃/${_escPtr(t.rawKey)}/已获知`, value: true }`
    - `_rumorCooldownPatch = { op: _lastRumorPropExists ? 'replace' : 'insert', path: '/事件/群像助手/上次传闻', value: { 日: _currentDay || '', 轮: _turnIndex } }`

#### 4. 环境隔绝、地域统一与前台焦点互斥

1. **零耦合信息隔绝判定（倒扫分段，根治括号备注与层级地名绕过）**：
   ```js
   const _rumorHardIsolatedRe = /(?:卧室|主卧|次卧|客房|套房|房间|浴室|书房|寝室|私室|闺房|地牢|地下城|地城|密室|牢房|监狱|暗牢|监牢|囚室|墓穴|陵寝|地宫|古墓|深渊|禁地|洞窟|洞穴|山洞|矿洞|矿坑|密道|暗道|下水道|地下水渠|地下室|地窖|绝壁|秘境|虚空|异界|神国|梦境|梦界|心象|位面之外|世界之外|遗迹|废墟|无人区|深海|公海|孤岛|(?:意识|精神|私人|专属|随身|折叠|梦境|次元|异|亚)空间)/;
   const _rumorHubLocRe = /(?:城|镇|村|港|堡|关|渡|京|都|营地|驿站|前哨站|哨站|哨所|据点|酒馆|旅馆|旅店|客栈|大厅|大堂|集市|市场|广场|公会|行会|商会|学院|修道院|教堂|神殿|码头|街|坊|店|铺)/;
   const _rumorWildLocRe = /(?:荒野|荒原|荒漠|沙漠|大漠|戈壁|森林|深林|密林|丛林|树海|林海|雪原|冰原|冰脊|沼泽|峡谷|山谷|山脉|深山|群山|海域|裂隙)/;
   const _worldLocParts = _worldLoc ? _worldLoc.split(/[·•・/\-–－—\s(（)）]+/).filter(Boolean) : [];
   const _isWildLeafBlocked = (() => {
     for (let i = _worldLocParts.length - 1; i >= 0; i -= 1) {
       const seg = _worldLocParts[i];
       if (_rumorHubLocRe.test(seg)) return false;
       if (_rumorWildLocRe.test(seg)) return true;
     }
     return false;
   })();
   const _isRumorIsolatedLoc = !_worldLoc
     || _ownerlessLocSet.has(_worldLoc)
     || _rumorHardIsolatedRe.test(_worldLoc)
     || _isWildLeafBlocked;
   ```
2. **地域统一口径（双层大区 + 单层剔除 `国/洲/陆`，复用 `25-pool-and-gate.js` 既有 `_regionSuffixRe` / `_ownerlessLocSet` / `_normalizeMainLoc`）**：
   ```js
   const _macroAreaSuffixRe = /(?:[境域州省邦领郡区]|[东南西北中]部)$/;
   const _extractMacroRegion = (rawLoc) => {
     const s = _txt(rawLoc).trim();
     if (!s || _ownerlessLocSet.has(s)) return '';
     const parts = s.split(/[·•・/\-–－—\s(（)）]+/).filter(Boolean);
     if (!parts.length || _ownerlessLocSet.has(parts[0])) return '';
     if (
       parts.length >= 2
       && _regionSuffixRe.test(parts[0])
       && !_ownerlessLocSet.has(parts[1])
       && _macroAreaSuffixRe.test(parts[1])
     ) {
       return `${parts[0]}·${parts[1]}`;
     }
     return _macroAreaSuffixRe.test(parts[0]) ? parts[0] : '';
   };
   const _isSameArea = (locA, locB) => {
     const mainA = _normalizeMainLoc(locA);
     const mainB = _normalizeMainLoc(locB);
     if (!mainA || !mainB) return false;
     if (mainA === mainB) return true;
     const regA = _extractMacroRegion(locA);
     const regB = _extractMacroRegion(locB);
     return Boolean(regA && regB && regA === regB);
   };
   ```
3. **前台焦点互斥与双总闸**：
   ```js
   const _canTriggerRumor = !_inCombat
     && !_storyClimaxQuiet
     && !_mainEventActive
     && !_bondIs100Active
     && !_isRumorIsolatedLoc
     && !_rumorCooldownBlocked
     && _revealList.length === 0
     && _unfreezeList.length === 0
     && !_showPostCombatBreather
     && !_showPresentGoalBeat
     && !_isHeavyUpdateTurn;
   ```
   - 与 `_showAmbientBeat`（轻基调）可自然共存，与重逢、I-8 解冻、战后余波、在场挂念、主线、100 档羁绊、战斗、终局高潮、重载更新轮严格互斥；
   - 双总闸 `_hasPlotOutput` 与 `_hasUpdateOutput` 移至 `26-rumor-mail.js` 末尾统一收口并并入 `Boolean(_rumorTarget)`，纯传闻轮 `_hasGenOrAdvance === false` 自动走瘦身协议。

#### 5. 模块落位（单向依赖、零搬家、零改 `build.mjs`）

- `build.mjs` 按 `/^\d{2}-.+\.(?:ejs|js)$/i` 自动字典序拼装 `worldbook/`，无需改动构建脚本；
- `10-adapter.js`、`15-upstream-yield.js`、`20-state-core.js`、`22-imprint-unfreeze.js` **全部零改动**；
- 地理工具留在 `25-pool-and-gate.js` 原位；新增 **`worldbook/26-rumor-mail.js`**（约 90 行）置于 `25` 之后，闭合双总闸与 `_%>`。

---

### 2.3 正式 EJS 提示词定稿（零具象举例、零白熊词、零歧义）

> 已逐字对照 `tools/check-repo.mjs`（禁用词：`东门`/`进面粉`/`失火`/`封城`/`公开暴动`/`喝茶`）与 `tests/01-core.test.mjs` Test 1 核验：零具象举例、零禁用字面量、零后行断言正则。

#### 1. `worldbook/30-tpl-plot.ejs`（插入于 `</群像动态>` 之前）

```ejs
<%_ if (_rumorTarget) { _%>
<%_ if (_rumorTarget.tier === 'public') { _%>
  远方来信 / 口信（以果代因：可借当前场景中合理的书信、熟人转述或驿路带话自然送达以下近况，仅将目标与现状作为消息内容底色，依发信人语气与双方亲疏转译为自然口吻，绝不照念状态原文报幕；<% if (_rumorTarget.rel.contracted) { %>若前文近期已由其他见闻或茶会消息播报过该近况，则不重复播报，至多轻带一句余韵或直接跳过；<% } %>若当前处于危急、私密或缺乏合理送达契机的场景，则跳过不提，留待后续回合）:
    - <%- _rumorTarget.name %>（所在：<%- _rumorTarget.loc %>｜<%- _rumorTarget.stage >= 4 ? '已落定' : '进展至关键节点' %>｜目标：<%- _rumorTarget.goal %>）：<%- _rumorTarget.status %>
<%_ } else { _%>
  远方风声 / 零散传闻（仅作轻描淡写的环境背景音：可借当前场景中过客闲谈、市井议论或行旅见闻顺口带出一两句模糊风声，点出大致动静或结果轮廓即可，严禁以全知视角交代完整内情或让无关旁人转述对方私密心思；若当前场景不合宜或无闲谈契机则跳过不提，留待后续回合）:
    - <%- _rumorTarget.name %>（所在：<%- _rumorTarget.loc %>｜近况风声｜目标：<%- _rumorTarget.goal %>）：<%- _rumorTarget.status %>
<%_ } _%>
<%_ } _%>
```

#### 2. `worldbook/40-tpl-update.ejs`（插入于 `_conditionalRevealList` 之后）

```ejs
<%_ if (_rumorTarget) { _%>
- 远方传闻 / 来信条件收口（仅当本轮正文实际新送达或带出对应来信、口信或风声时成对执行下方两条 Patch；<% if (_rumorTarget.rel.contracted) { %>凡前文近期已由其他见闻或茶会消息播报过该近况者，无论本轮跳过或仅轻带余韵，均仅执行第 1 条标记已获知以静默消音、不必刷新全局冷却；<% } %>若因场景不便跳过未提，两条均跳过不写）：
  * <%- _rumorTarget.name %> 标记已获知：`<%- _fmtPatch(_rumorKnownPatch) %>`
  * 刷新全局传闻冷却：`<%- _fmtPatch(_rumorCooldownPatch) %>`
<%_ } _%>
```

---

## 3. 拟改清单与回归单测矩阵（面向 `v0.2.0-test.3`）

### 3.1 精确拟改清单（极简改动面，共 7 个文件，其中核心逻辑仅 5 处）

| 相对路径 | 精确位置与修改要点 |
| :--- | :--- |
| `worldbook/00-header.ejs` | `_cfg` 末尾新增 **4 个键**：`rumorPublicAffection: 40`、`rumorCooldownDays: 5`、`rumorCooldownTurns: 4`、`rumorCooldownNoDateTurns: 15`。（三处版本号当前已同步为 `v0.2.0-test.3`。） |
| `worldbook/25-pool-and-gate.js` | ① L391 `if (evictTarget)` 内补 1 行 **`evictTarget.retiring = true;`**；<br>② 删除末尾 L456-472 的 `_hasPlotOutput` / `_hasUpdateOutput` 与闭合 `_%>`（移交 `26-rumor-mail.js` 统一收口）。 |
| `worldbook/26-rumor-mail.js` | **新增文件（约 90 行）**：实现 `上次传闻` 双轨冷却解析、倒扫式 `_isRumorIsolatedLoc`、双层大区 + 剔除单层 `国/洲/陆` 的 `_extractMacroRegion` / `_isSameArea`、`_canTriggerRumor`、候选筛选排序（单目标 `_rumorTarget`）、`_rumorKnownPatch` / `_rumorCooldownPatch` 预构，并以 `_hasPlotOutput` / `_hasUpdateOutput` 及 `_%>` 闭合。 |
| `worldbook/30-tpl-plot.ejs` | 在 `</群像动态>` 前追加 2.3 节 `远方来信 / 口信` 与 `远方风声 / 零散传闻` 模板。 |
| `worldbook/40-tpl-update.ejs` | 在 `_conditionalRevealList` 后追加 2.3 节 `远方传闻 / 来信条件收口` 模板（L7 防覆写清单保持不列 `/事件/群像助手/上次传闻`）。 |
| `tests/05-turn-dual-track-i3.test.mjs` | 仅适配 **T60**（L291-306）与 **T61 第 2 段**（L332-347），各补近期 `上次传闻` 对象保持其“I-3 静默不退池红线”单一职责。 |
| `tests/06-rumor-mail-i4.test.mjs` | **新增测试文件**：落地 T65 ~ T74 共 10 组回归单测。 |
| `docs/iteration-backlog.md` | 更新 I-4 状态为 `已落地待测（v0.2.0-test.3）` 并补记极简方案 A 与负好感对称隔离口径。 |

> **零改动文件确认**：`worldbook/10-adapter.js`、`worldbook/15-upstream-yield.js`、`worldbook/20-state-core.js`、`worldbook/22-imprint-unfreeze.js`、`build.mjs`、`tools/check-repo.mjs` 全部零修改。

### 3.2 现有 64 组单测影响全量核查

| 测试文件与编号 | 精确位置 | 影响判定与具体动作 |
| :--- | :--- | :--- |
| `tests/01-core.test.mjs` **Test 2 / 9 / 12** | L62-84 / L420-455 / L530-590 | **无影响**（Test 2 均 `已获知: true`；Test 9 `未超期完结` 为异地低好感 `0` 分不发传闻；Test 12 均为 1 阶）。 |
| `tests/02-pool-cooldown.test.mjs` **Test 29** | L1063-1168 | **全绿无漂移**（保留既有 10 / 14 / 21 天归档宽限；注：`settledSim` 40 天模拟中同城低好感 4 阶会输出 `trace` Patch，因模拟器只消费 `活跃`/`冷却` Patch，原有占槽率断言完全不受影响）。 |
| `tests/03-upstream-yield.test.mjs` **Test 39** | L355-395 | **无影响**（`_storyClimaxQuiet === true`）。 |
| `tests/04-imprint-i8.test.mjs` **Test 45~55** | 全文件（重点 L99-125） | **修复硬伤 1 后无影响**（补齐 `evictTarget.retiring = true` 后，Test 45 第 2 段满 7 席 `tier3` 腾挪的 `离场角7` 绝不再被误选为传闻目标）。 |
| `tests/05-turn-dual-track-i3.test.mjs` **T59 / T62** | L241-288 / L376-415 | **无影响**（T59 有在场 `_revealList` 互斥拦截；T62 仅断言 `activeRemoves`/`低阶置前`/`cdPatch`/`impPatch`）。 |
| `tests/05-turn-dual-track-i3.test.mjs` **T60** | L291-306 | **必改（业务合理命中）**：用例为“风车镇闲暇轮 + 契约高好感离场 4 阶未获知 + 无冷却”，原断言 `plot === '' && update === ''`。补 `上次传闻: { 日: '复兴纪元488年-4月-17日', 轮: 100 }` 保持测试单一职责。 |
| `tests/05-turn-dual-track-i3.test.mjs` **T61 第 2 段** | L332-347 | **必改（业务合理命中）**：`noKick` 中 `倒流四阶` 为“风车镇 + 好感 60 + 离场 4 阶未获知 + 无冷却”，原断言 `assert.equal(noKick.update, '')`。补 `上次传闻: { 日: '复兴纪元488年-4月-10日', 轮: 10 }` 保持验证历法回退不秒踢职责。 |

### 3.3 新增回归单测矩阵（`tests/06-rumor-mail-i4.test.mjs`，T65 ~ T74）

| 编号 | 覆盖场景 | 核心断言 |
| :--- | :--- | :--- |
| **T65** | **高好感 / 契约 3 & 4 阶 `public` 来信 + 契约茶会静默消音 + 零字段防复读与瘦身** | ① 离场 3 阶好感 40 触发 `public`，输出 `replace /活跃/<名>/已获知 = true` 与 `insert /上次传闻 = { 日, 轮 }`，纯传闻轮不含 `演进风格`；② 契约角色在 `plot` 附带茶会轻避让、在 `update` 附带“凡前文已播报无论跳过或轻带余韵均仅标记已获知、不刷新冷却”，非契约不附带；③ 置 `已获知: true` 后次轮 3 阶不退池不复弹，4 阶走常规退池且绝不进 I-8 印记。 |
| **T66** | **负好感宿敌（`<= -40`）对称隔离** | ① 好感 `-45` 离场 3 阶不触发传闻；② 好感 `-45` 离场 4 阶触发 `trace`（中性 `近况风声` 标签），绝不触发 `public`，不限同区异地；③ `-35` 异地 4 阶不触发（留给 I-8 冰箱），同区 `-35` 4 阶触发近距 `trace`。 |
| **T67** | **I-4 低好感保底席同区 `trace` + 双层大区 & 单层 `国/洲/陆` 隔离 + 未知地点防误判** | ① 同主城（`风车镇` vs `风车镇·铁匠铺`）与同大区（`北境·霜谷` vs `北境·冻港`、`帝国·北境·霜谷` vs `帝国·北境·冻港`）低好感（`15`）4 阶触发 `trace`；② 低好感 3 阶不触发；③ 双层跨子区（`帝国·北境·霜谷` vs `帝国·南境·炎港`）与 2 段式同大陆/王国（`卡兰大陆·极北冰城` vs `卡兰大陆·极南热港`、`艾尔登王国·王都` vs `艾尔登王国·边城`）**均不误判同区**；④ 任一方为 `未知地点`/空串时不误判同区。 |
| **T68** | **排序优先级与单轮 1 人硬上限** | 同轮存在 4 阶 `public`、4 阶 `trace`、3 阶 `public`、4 阶宿敌 `trace` 时，精准仅选出 1 人，按 `4 阶 > 3 阶` → `public > trace` → `契约 > 高烈度 > 等待久` 稳定排序。 |
| **T69** | **全局双轨冷却（`5 天 && 4 轮` / 无历法 `15 轮` / 回退 / 双 `null` / 畸形自愈）** | ① 满 5 天但仅 3 轮仍拦；满 6 轮但仅 4 天仍拦；双达标（5 天且 4 轮）放行且 `op: 'replace'` 覆盖 `/事件/群像助手/上次传闻`；② 无历法或历法回退时 14 轮拦、15 轮放行；③ 双 `null` 不死锁放行；④ `上次传闻: "broken"` 畸形值不报错放行并用 `replace` 自愈。 |
| **T70** | **环境隔绝判定全矩阵（含括号备注、层级地名与硬拦截废墟）** | ① `王都·旅店卧室`、`风车镇·地下密室`、`风车镇·北侧密林`、`风车镇·北侧密林（雨夜）`、`无尽树海（深处）`、`王都·郊外废墟`、`古城遗迹`、`神国`、`""`、`未知地点` 全部严格拦截（`plot === '' && update === ''`）；② `王都`、`风车镇·酒馆`、`银松镇·旅店大厅`、`无尽树海·前哨站`、`无尽树海（临时营地）`、`裂隙营地` 正常放行。 |
| **T71** | **前台焦点互斥与总闸礼让全矩阵** | 战斗态、终局高潮态、原卡主线、100 档羁绊、存在 `_revealList`、存在 `_unfreezeList`、存在 `_showPostCombatBreather`、存在 `_showPresentGoalBeat`、重载更新轮下均严格压制传闻；普通 `_showAmbientBeat`（无挂念轮）可与传闻自然共存。 |
| **T72** | **防同轮推进 & 满 7 席 `tier3` 腾挪 Patch 冲突** | ① 离场 3 阶未获知高好感本轮已入 `_dueAdvanceList`（推 `3 → 4`）时，严格排除出传闻候选；② 满 7 席 `tier3` 腾挪移除未超期 4 阶未获知角色时（`evictTarget.retiring = true`），同轮绝不同时生成该角色的传闻 `replace .../已获知` Patch。 |
| **T73** | **特殊字符角色名 RFC 6901 转义 & 合法 JSON Patch 校验** | 含 `/`、`~`、`"`、`\` 的角色名触发传闻时，提取出的两条 Patch 均可 `JSON.parse` 且路径精准转义（`~1` / `~0`）。 |
| **T74** | **模板红线与命名空间隔离守护** | 传闻触发输出的 `plot` 与 `update` 均不含具象白熊词与禁用字面量，且通过 `check-repo.mjs` 全部校验。 |

---

## 4. 未决风险与需 lili 拍板事项

### 4.1 残余风险（极低）
1. **主模型条件收口漏写**：若正文实际送达来信但弱模型漏写 `已获知: true` 或 `上次传闻`，次轮会重提一次同一角色；因《群像助手》面向强指令遵循主模型且两条 Patch 均已给出现成 JSON 字面量，实测风险极低。
2. **纯音译奇幻野外地名**：若自建野外地名既不含野外词也不含据点词，`_isRumorIsolatedLoc` 默认放行，由 `30-tpl-plot.ejs` 的“当前处于危急、私密或缺乏合理送达契机的场景则跳过不提”语义兜底。

### 4.2 需 lili 拍板事项（共 3 项，拍板即可直接落地）
1. **拍板 1（方案简化取舍）**：确认采用**极简方案 A**（砍掉异地低好感 4 阶额外缩短 2~4 天归档的 4 个 `_cfg` 键，换取 `10`/`20`/`22` 零改动 + 杜绝“走出城门秒删城内熟人”边界）；如仍希望强加速异地低好感周转，可按需加回组合方案。
2. **拍板 2（全局冷却下限）**：确认有历法全局冷却用 **`5 天 && 4 轮`**（适配跳天赶路、不饿死 10 天 4 阶窗口；无历法/回退仍守 **`15 轮`**）。
3. **拍板 3（高好感 3 阶是否发信）**：默认保留高好感/契约 **3 阶 & 4 阶**均走 `public`（按 `stage0-spec 4.1` 原设且零状态机副作用）；若希望传闻更克制、只做收尾出口，1 字符即可改为仅 4 阶（`>= 3` → `>= 4`）。
