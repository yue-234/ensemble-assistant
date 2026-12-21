# 网页端 → 本地端回传箱（仅网页端写入，本地端读取）

- **消息编号**：`#014`
- **更新时间**：`2026-12-21 21:38`
- **基准版本**：`v0.2.0-test.1`（`dev` 分支 HEAD `e9e25d1`，已完成拆文件重构，`55/55` 单测全绿）
- **状态**：`待本地端审阅消化`

---

## 1. 核心结论

1. **架构比选定案：首推「方案 A（每活跃角色新增第 8 键 `上次推进轮`，复用 `_turnIndex` + `lastDay !== _currentDay` 单日封顶）」，明确否决 Option 0（零新字段）与 Option B（仅无历法/高密度时按需写第 8 键）**。
   - **否决 Option 0**：无角色级起点轮次时，全局标量会被 5 名离场角色互相覆盖饿死，纯 `_turnIndex % N` 节拍则会误推刚入池 1 轮的新角色且无法为无历法 4 阶归档精准计时。
   - **否决 Option B（按需写第 8 键）**：角色入池时无法预知后续是否会出现“次日高密度百轮”或“跨纪元/非标准历法”，缺起点则双轨失效；且让主模型在 7 键与 8 键之间做条件切换，反而显著抬高 `<UpdateVariable>` 漏写率。
   - **方案 A 胜出**：与现行 `冷却`（`{ 日, 轮 }`）完全同构，单角色仅增 ~13 字符（6 席合计 ~50 Token），新入池直接内联进 JSON Patch 模板几乎零心智负担，且偶发漏写时天然无痛降级（有历法照常走天数，无历法/回退落入双 `null` 限流自愈）。
2. **顺手采纳的 3 个高价值工程加固 / 巧思（零新增额外字段、零额外唤醒）**：
   - **加固 1（严格非负整数解析 + 兼容开场白 `0` 轮）**：不使用 `冷却` 段的 `_num(...)` + `> 0`（会误把非法字符串 `'abc'` 转为 `0`，也会把开场白/`noST` 写入的合法 `0` 轮判为无效），改用 `/^\d+$/.test(lastTurnText)` 严格解析，同时兼容开场白与防脏值。
   - **加固 2（无历法/双 `null` 4 阶退池补 `!rel.present` 护栏）**：仅对离场 4 阶未获知角色启用回合归档与双 `null` 退池，若角色已回到在场（`rel.present === true && !known`）则交由 `_revealList` 优先展露结局，绝不剥夺重逢体验。
   - **加固 3（历法回退入 I-8 `印记` 清零脏未来日期）**：当 `elapsed < 0` 触发 4 阶按回合归档入柜时，将 `印记.日` 置为 `""` 而非继承倒退前的未来脏日期，防止该条目在满 10 条淘汰排序（`freezeOrd`）中伪装成“最新印记”永不被淘汰。

---

## 2. 具体分析与完整方案

### 2.1 架构三方案四维对比

| 维度 | Option 0（零新字段：全局标量 / 节拍） | Option B（仅无历法时按需写第 8 键） | **方案 A（首推定稿：统一 8 键 `上次推进轮`）** |
| :--- | :--- | :--- | :--- |
| **主模型漏写率** | 最低 | 最高（需条件判断写 7 键还是 8 键） | **低且无痛降级**（固定 8 键内联模板；漏写时有历法走天数、无历法自动自愈） |
| **Token 增幅** | 0 | 变动不定 | **极低且固定**（6 席合计 ~50 Token，远小于 1 次无效唤醒） |
| **Swipe / 隐藏楼层一致性** | 依赖 `_turnIndex` | 依赖 `_turnIndex` | **100% 一致**（复用 `20-state-core.js:42` 全量玩家消息数 `_turnIndex`） |
| **慢节奏 / 无历法真实体感** | 差（易误推新入池、4 阶无法精准归档） | 残缺（正常历法切慢节奏时无起点轮次） | **最佳**（跨日高密度稳推 +1 格且当日封顶，无历法全周期闭环） |

### 2.2 五处未决细节逐一拍实

#### 1. 字段方案、解析防呆与主模型降压
- 在 `活跃/<角色名>` 新增第 8 键 `上次推进轮`（非负整数，取 `_turnIndex`）。
- **解析与防呆（`worldbook/20-state-core.js`）**：
  ```js
  const lastTurnRaw = rawRec['上次推进轮'];
  const lastTurnText = _txt(lastTurnRaw).trim();
  const hasValidLastTurn = /^\d+$/.test(lastTurnText);
  const lastTurn = hasValidLastTurn ? Number(lastTurnText) : null;
  const turnsElapsed = (hasValidLastTurn && _turnIndex >= lastTurn)
    ? (_turnIndex - lastTurn)
    : null;
  ```
  - 兼容开场白/`noST`（`_turnIndex === 0, lastTurn === 0` → `turnsElapsed = 0`）；
  - 拦截 `undefined` / `null` / `""` / `"-5"` / `"abc"`（`hasValidLastTurn = false` → `turnsElapsed = null`，规避 `_num('abc') === 0` 陷阱）；
  - 玩家新开对话或删楼导致 `_turnIndex < lastTurn` 时安全置 `null`，绝不产生负数误触发。
- **压低主模型维护负担**：
  - 新入池：直接写入内联 JSON Patch 模板（`"上次推进轮": <具体数字>`）；
  - 离场推进：提示词直接渲染具体数值 `上次推进轮`（填 `<%- _turnIndex %>`），不让模型自己数楼层；
  - 在场同步：与 `上次推进日` 绑定为同一条判断（“成对刷新 / 成对保留”），不新增第二套触发条件；
  - 偶发漏写：有正常历法时完全无感；无历法/回退时自动落入双 `null` 限流自愈补齐。

#### 2. 核心阈值校准（写入 `worldbook/00-header.ejs` `_cfg`）
结合现行周期（流动 `2 天` / 定居 `4 天`）与三档归档宽限（流动非契约 `10 天` / 定居非契约 `14 天` / 契约 `21 天`），建议采用以下数值：
- **离场推进回合阈值**：
  - `mobileCycleTurns: 12`（对齐 `retireCooldownTurns: 12` 与 `mobileCycleDays: 2`，约 6 轮/天）
  - `settledCycleTurns: 20`（对齐 `presentCooldownTurns: 20` 与 `settledCycleDays: 4`，约 5 轮/天）
- **无历法 / 历法回退时的 4 阶归档回合阈值**：
  - `mobileRetireStaleTurns: 36`（对应流动非契约 10 天 ≈ 3 × 12 轮）
  - `settledRetireStaleTurns: 50`（对应定居非契约 14 天 ≈ 2.5 × 20 轮）
  - `contractedRetireStaleTurns: 75`（对应契约 21 天 ≈ 3.75 × 20 轮，给足重逢窗口）
- **双 `null` 老存档 4 阶退池单轮限流**：
  - `legacyNullRetirePerTurn: 1`

#### 3. 「单日升阶封顶」边界评估（单日大副本 80 轮场景）
- **结论：坚持 `isClockUnusable || lastDay !== _currentDay`（复用 `上次推进日`，零额外字段），不额外放开同日高阈值二次安全阀**。
- **原因与取舍分析**：
  1. **防击穿封顶**：若不增新字段（如 `当日推次`）而单纯加一条“同日满 40 轮也推”，玩家在同一天大副本连聊 120 轮时会在第 40、80、120 轮连跳 3 阶（1→4 阶），彻底破坏时间常识；而为极罕见单日副本再加第 9 个持久态字段属于过度设计。
  2. **真实体感依然鲜活**：Day 1 新入池角色当天已完成 `0 → 1` 起念（刚立下目标，次日再展开符合生活节奏）；而池中既有离场角色翻至 Day 2 后，只要高密度对话满 12/20 轮即可依次借回合推 `+1` 格，刷新 `上次推进日` 为 Day 2 后当日封顶——整个 5 人远方池每天都能各自稳步前进 1 格，既不僵死也不瞬移。

#### 4. 多阶步进、排序、历法回退与 I-8 / 老存档衔接
- **多阶步进锁死 `+1` 格**：
  - 仅正常跨周期到期（`elapsed !== null && elapsed >= cycleDays`）走 75% 进位多阶步进；
  - 凡高密度回合提前触发、无历法纯回合、历法回退或双 `null` 自愈，一律锁死 `advanceSteps = 1`（`nextStage = Math.min(4, stage + 1)`）。
- **`_dueAdvanceList` 排序与 `advanceMode` 四态收口（`worldbook/25-pool-and-gate.js`）**：
  - 为每个命中的推进项标注 `advanceMode`（将分支逻辑收口在 JS，保持 EJS 模板简洁）：
    - `'day'`：`elapsed !== null && elapsed >= cycleDays`
    - `'turn_early'`：`elapsed !== null && elapsed > 0 && elapsed < cycleDays && turnsElapsed !== null && turnsElapsed >= cycleTurns`（此时必然 `lastDay !== _currentDay`）
    - `'turn_only'`：`isClockUnusable && turnsElapsed !== null && turnsElapsed >= cycleTurns`
    - `'legacy_null'`：`isClockUnusable && turnsElapsed === null`
  - **排序公式**：
    ```js
    const dayRatio = (e.elapsed !== null && e.elapsed > 0) ? (e.elapsed / e.cycleDays) : 0;
    const turnRatio = e.turnsElapsed !== null ? (e.turnsElapsed / e.cycleTurns) : 0;
    const sortRatio = Math.max(dayRatio, turnRatio);
    ```
    比较顺位：`b.sortRatio - a.sortRatio` → `(b.elapsed ?? -1) - (a.elapsed ?? -1)` → `(b.turnsElapsed ?? -1) - (a.turnsElapsed ?? -1)` → `a.rel.orderIdx - b.rel.orderIdx`。
    - `legacy_null` 项的 `sortRatio = 0`，天然垫底，绝不抢占真正到期角色的 2 席推进配额。
- **`elapsed < 0`（历法回退 / 跨档回滚）统一口径**：
  - 统一归入 `const isClockUnusable = elapsed === null || elapsed < 0;`；
  - 推进：走回合轨道（`turn_only`）或双 `null` 自愈（`legacy_null`），锁死 `+1` 格，文案走纯回合分支（绝不输出 `已过 -1 天`），推进后 `上次推进日` 覆写为当前 `_currentDay` 自动修复坏日期；
  - 归档：不因倒流秒踢，仅在 `!rel.present && turnsElapsed >= retireStaleTurns` 时按回合归档（或双 `null` 限流 `1 人/轮` 退池）。
- **老存档升级与 I-8 印记 / `冷却` 交互边界**：
  - **正常历法老存档（`v0.1.x` / `v0.2.0-test.1`）**：`elapsed >= 0` → `isClockUnusable === false`，**完全不命中双 `null` 自愈**，静默沿天数轨道运转并在常规推进/同步时自然补齐 `上次推进轮`，零 Patch 爆发。
  - **无历法/回退老存档双 `null` 分流**：
    - `stage < 4`（离场）：借 `_dueAdvanceList`（`maxAdvancePerTurn: 2` 限流，垫底排序）推进并补齐 `上次推进轮`；
    - `stage >= 4 && !known && !rel.present`：通过 `legacyNullRetireCount < _cfg.legacyNullRetirePerTurn`（`1 人/轮`）限流走 `isNormalRetireDue` 退池，避免升级首轮同时触发多条 `冷却` 与 `印记` Patch；
  - **与 I-8 印记衔接**：
    - 无历法 4 阶按回合超期归档或双 `null` 限流退池，均属 `isNormalRetireDue`，满足 `!rel.present && !known && (rel.contracted || Math.abs(rel.affection) >= _cfg.imprintMinAffection)` 时正常进入 `_imprintRawCands`；
    - **脏日期防护**：`22-imprint-unfreeze.js` 构造 `freezeDay` 时取 `(c.elapsed !== null && c.elapsed < 0) ? '' : (c.lastDay || '')`，避免把倒退的未来错日期写进 `印记.日` 污染淘汰顺位。
  - **严格守住日历正常红线**：当 `!isClockUnusable`（日历正常）时，`isNormalRetireDue` **绝不**读取 `turnsElapsed`，即使同日/隔日聊满 100 轮也绝不提前静默归档 4 阶未获知角色。

#### 5. 在场同步刷新 `上次推进轮` 的精确规则
- **必刷（日、轮成对刷新）**：目标出现实质进展、首次约定暂缓或即将暂离、或本轮正式告别离队时，同步刷新 `上次推进日: "<currentDay>"` 与 `上次推进轮: <_turnIndex>`。
- **保留不刷（日、轮成对保留）**：仅因随队移动同步 `地点` 且目标尚无新进展或仍处暂缓待办时，两者均保留勿刷新（保证 `stalePresent` 7 天搁置提醒仍准确计时）。
- **离队防误撞闭环**：角色在队内同行 30 轮后正式告别离队时，因当轮同频刷新了 `上次推进轮: <_turnIndex>`，次日转入离场后回合计数从 `0` 起算，彻底杜绝“刚离队一翻天就立刻误撞 12/20 轮阈值”。

---

### 2.3 正式 `worldbook/40-tpl-update.ejs` 提示词定稿

> 已按 `AGENTS.md` 与 `tools/check-repo.mjs` 逐字核查：零具象剧情举例、零具象禁词表，离场推进块严格不含“观望/暂缓”。

#### 片段 1：标准键通则（L14）
```ejs
- 每次推进仅更新既有标准键（按子路径更新 `现状`、`阶段`、`地点`、`目标`（仅限离场沿原同一事务脉络深化时）、`上次推进日`（填 `<%- _currentDay || '当前世界日期' %>`）与 `上次推进轮`（填 `<%- _turnIndex %>`），严禁新增自定义字段），覆写原值而不追加长篇历史（`目标` ≤20字，`现状` ≤30字，省去角色名主语，单句短语写核心结果与动向）；保留原目标与现状中已确立的具体物事与对象名，勿泛化为笼统代称；禁止原地复读日常动作或仅写纯心情变化。
```

#### 片段 2：新入池起念（L21-24，8 键契约 + 内联 Patch 模板）
```ejs
- 本轮新入池起念（<% if (_needInitRoot) { %>直接并入上方单条 `insert /事件/群像助手` 的 `活跃` 内，不另写子路径 Patch<% } else if (_needInitActive) { %>直接并入上方单条 `insert /事件/群像助手/活跃` 内，不另写子路径 Patch<% } else { %>按下方各角色对应的子路径 `insert` 模板单独写入，严禁改为整块写入 `/事件/群像助手`<% } %>；对象键固定为 `类型`（仅填 `"定居"` 或 `"流动"`：在当地拥有固定居所、店铺、工坊或任职机构者填 `"定居"`；外地来客、暂住旅店、随队同行或当前居无定所者均填 `"流动"`）、`地点`、`阶段`（固定 `1`）、`目标`、`现状`、`上次推进日`（固定 `"<%- _currentDay || '当前世界日期' %>"`）、`上次推进轮`（固定 `<%- _turnIndex %>`）、`已获知`）：
```
内联 Patch 模板对象：
```js
{ op: 'insert', path: `/事件/群像助手/活跃/${_escPtr(c.name)}`, value: { 类型: '<定居或流动>', 地点: c.suggestLoc || '<当前真实地点>', 阶段: 1, 目标: '<≤20字小目标>', 现状: '<≤30字现状>', 上次推进日: _currentDay || '当前世界日期', 上次推进轮: _turnIndex, 已获知: c.present } }
```

#### 片段 3：离场到期推进（L26-33，三路分流 + 旧档自愈）
> 说明：把回合提前/无日期约束附在原句末尾，同时保持既有 `推进尺度` 核心措辞完整，并将 `advanceMode` 判定放在 `25-pool-and-gate.js` 中，EJS 仅消费 `c.spanText`。

`25-pool-and-gate.js` 生成 `spanText`：
```js
const _formatAdvanceSpan = (e, mode) => {
  if (mode === 'day') return `已过 ${e.elapsed} 天`;
  if (mode === 'turn_early') return `已过 ${e.elapsed} 天｜高密度回合提前触发（距上次推进 ${e.turnsElapsed} 轮），须按实际已过天数推进适度进展，勿强跨数周`;
  if (mode === 'turn_only') return `无可用日期｜距上次推进 ${e.turnsElapsed} 轮，按数小时至局部尺度推进一格`;
  return '旧档缺日期与轮次，按局部尺度推进一格并补齐轮次';
};
```
`worldbook/40-tpl-update.ejs`：
```ejs
<%_ if (_dueAdvanceList.length) { _%>
- 本轮离场到期推进（以下离场角色已满周期，即使正文未描写也静默推进，并将 `已获知` 置为 `false`）：
  · 推进尺度：至少推进至所标阶段，须符合已过时长与角色身份人脉；仅当已过天数明显超出该事务合理耗时、或核心依赖的公共事态已在正文了结时，方可多进 1 格或直置 `4` 结案，否则按所标阶段稳步推进；原属短期即应见分晓的事务不可跨越数日仍停在最初动作，应按其身份门路转入后续交涉、借助渠道处置、结果落定，或沿原目标同一事务脉络转入深化与波折转折，禁止跳往毫不相干的新事务，已脱离原主线时直置 `4` 结案；若为高密度回合提前触发，严格按实际已过天数推进适度进展，严禁强跨数周或跨城瞬移；若无可用日期，按数小时至局部尺度推进一格进展。
  · 写入方式：仅对已有标准键按子路径用 `replace`、标准键缺失时用 `insert` 更新 `阶段`/`目标`（仅限同一脉络顺延微调，≤20字）/`现状`（跨日阶段结果，≤30字）/`地点`/`上次推进日`/`上次推进轮`（填 `<%- _turnIndex %>`） 与 `已获知: false`。
<%_ _dueAdvanceList.forEach((c) => { _%>
  * <%- c.name %>（<%- c.type %>｜地点：<%- c.loc %>｜阶段 <%- c.stage %> → <% if (c.nextStage < 4) { %>至少 <%- c.nextStage %><% } else { %>4<% } %>｜目标：<%- c.goal %>｜现状：<%- c.status %>｜<%- c.spanText %><% if (c.sameLocPeers && c.sameLocPeers.length) { %>｜同地活跃：<%- c.sameLocPeers.join('、') %><% } %><% if (c.stalled) { %>｜上轮偏停滞，本轮务必落子产出具体行动结果<% } %>）
<%_ }); _%>
<%_ } _%>
```

#### 片段 4：在场目标按需同步（L36）
```ejs
  · 更新方式：按需对变化字段按 `/事件/群像助手/活跃/<角色名>/<字段>` 子路径用 `replace` 更新 `阶段`/`现状`（覆写原值 ≤30字，省去角色名主语，单句短语写核心结果与动向，不追加历史）/`地点`（仅当标准键缺失时用 `insert`），仅在目标出现实质进展、首次约定暂缓或即将暂离、或本轮正式告别离队时同步刷新 `上次推进日: "<%- _currentDay || '当前世界日期' %>"` 与 `上次推进轮: <%- _turnIndex %>`；地点实质转移时同步更新 `地点`，仅因随队移动同步 `地点` 且目标尚无新进展或仍处暂缓待办时保留原 `上次推进日` 与 `上次推进轮` 勿刷新；严禁整块覆写角色对象，严禁半途改写已定的 `目标` 或连带改动未提及的 `类型`、`已获知` 等原字段，严禁新增自定义字段。
```

---

### 2.4 现有 55 组单测影响全量核查

| 测试文件与编号 | 精确行号 | 影响判定与具体动作 |
| :--- | :--- | :--- |
| `tests/01-core.test.mjs` **Test 3** | L113 | **必改**：原正则校验 7 键文案（`上次推进日` 后直跟 `已获知`），须同步更新为含 `上次推进轮`（固定 \`1\`）的 8 键契约。 |
| `tests/01-core.test.mjs` **Test 6** | L284-322 | **继续全绿，建议补注**：`跨纪元D` 与 `倒退E` 虽会以 `legacy_null`（`sortRatio = 0`）垫底，但 2 席被 `流动超久C` 与 `定居到期B` 占满，现有全部断言仍通过；可按需微调标题说明。 |
| `tests/01-core.test.mjs` **Test 7** | L350 | **无影响**（未匹配到 `上次推进日` 之后片段）。 |
| `tests/01-core.test.mjs` **Test 14** | L653 | **无影响**（`noST: true` 时 `_turnIndex = 0`，合法渲染不报错）。 |
| `tests/01-core.test.mjs` **Test 15** | L709-713 | **必改**：`Object.keys(patches[0].value)` 从 7 键改为 8 键（插入 `'上次推进轮'`），并补断言 `assert.equal(patches[0].value['上次推进轮'], 2)`。 |
| `tests/01-core.test.mjs` **Test 18** | L905, L918 | **必改**：L905 `保留原 \`上次推进日\` 勿刷新` → 改为 `保留原 \`上次推进日\` 与 \`上次推进轮\` 勿刷新`；L918 `\/\`上次推进日\` 与 \`已获知: false\`` → 补入 `上次推进轮`（L917 因高密度回合句置尾而继续匹配）。 |
| `tests/02-pool-cooldown.test.mjs` **Test 24** | L502 | **继续全绿**（前缀正则仍匹配，可顺手在断言中补验 `与 \`上次推进轮:`）。 |
| `tests/02-pool-cooldown.test.mjs` **Test 29** | L1063-1168 | **继续全绿**（40 天模拟每步仅 +2 轮，远低于 12/20 轮阈值；建议在 `runStaySim` 推进循环顺手补 `active[k].上次推进轮 = d * 2;` 保持仿真一致）。 |
| `tests/02-pool-cooldown.test.mjs` **Test 30** | L1171-1226 | **继续全绿**（6 名离场角色均为当天 `lastDay === _currentDay`，受单日封顶保护不误推进）。 |
| `tests/02-pool-cooldown.test.mjs` **Test 33** | L1486-1495 | **继续全绿**（`推进尺度`/`写入方式`/`跨日阶段结果` 子句均完整保留，且离场块严守零“观望/暂缓”）。 |

---

## 3. 拟改清单与回归单测矩阵（面向 `v0.2.0-test.2`）

### 3.1 精确拟改清单

| 相对路径 | 精确位置与修改要点 |
| :--- | :--- |
| `worldbook/00-header.ejs` | L4 版本号升至 `v0.2.0-test.2`；`_cfg`（L22 附近）新增 `mobileCycleTurns: 12`、`settledCycleTurns: 20`、`mobileRetireStaleTurns: 36`、`settledRetireStaleTurns: 50`、`contractedRetireStaleTurns: 75`、`legacyNullRetirePerTurn: 1`。 |
| `worldbook/20-state-core.js` | ① 循环前声明 `let _legacyNullRetireCount = 0;`；<br>② L84 后按 `/^\d+$/.test(lastTurnText)` 严格解析 `lastTurn`、`turnsElapsed`，计算 `cycleTurns` 与 `isClockUnusable = elapsed === null || elapsed < 0`；<br>③ L88 `advanceSteps` 保持仅在 `elapsed !== null && elapsed >= cycleDays` 时走 75% 进位，其余锁死 `1`；<br>④ L97-103 新增 `retireStaleTurns`（契约 75 / 流动 36 / 定居 50）与 `isTurnRetireDue = isClockUnusable && !rel.present && ((turnsElapsed !== null && turnsElapsed >= retireStaleTurns) || (turnsElapsed === null && _legacyNullRetireCount < _cfg.legacyNullRetirePerTurn))`；命中双 `null` 时递增 `_legacyNullRetireCount`；`isNormalRetireDue = !rel.muted && stage >= 4 && (known || (!isClockUnusable && elapsed >= retireStaleDays) || isTurnRetireDue)`；<br>⑤ `entry` 追加导出 `cycleTurns`、`lastTurn`、`turnsElapsed`、`isClockUnusable`。 |
| `worldbook/22-imprint-unfreeze.js` | L183/L196 构造 `freezeDay` 时改为 `(c.elapsed !== null && c.elapsed < 0) ? '' : (c.lastDay || '')`，防止历法回退脏未来日期污染 `印记.日` 与淘汰排序。 |
| `worldbook/25-pool-and-gate.js` | L82-100 重构 `_dueAdvanceList`：<br>① 过滤条件覆盖 `'day'` / `'turn_early'`（需 `lastDay !== _currentDay`）/ `'turn_only'` / `'legacy_null'` 四态；<br>② 按 `Math.max(dayRatio, turnRatio)` → `elapsed` 降序 → `turnsElapsed` 降序 → `orderIdx` 升序排序；<br>③ 映射追加 `advanceMode` 与 `spanText`（由 `_formatAdvanceSpan` 生成）。 |
| `worldbook/40-tpl-update.ejs` | 按第 2.3 节更新 L14 通则、L21-24 8 键入池契约与内联 Patch、L26-33 离场三路分流、L36 在场同步同频刷新/保留 `上次推进轮`。 |
| `tests/01-core.test.mjs` | 更新 Test 3（L113）、Test 15（L709-713）、Test 18（L905, L918）。 |
| `tests/02-pool-cooldown.test.mjs` | Test 29 `runStaySim` 推进循环顺手补写 `上次推进轮`（可选，保持仿真真实）。 |
| `tests/05-turn-dual-track-i3.test.mjs` | 新增独立专项测试文件，落地 T56 ~ T64 共 9 组回归单测。 |
| `package.json`、`package-lock.json` | 版本号同步升至 `0.2.0-test.2`。 |
| `docs/iteration-backlog.md` | 更新 I-3 状态为 `已落地待测（v0.2.0-test.2）` 并补记本轮加固要点。 |

### 3.2 新增回归单测矩阵（`tests/05-turn-dual-track-i3.test.mjs`，T56 ~ T64）

| 编号 | 覆盖场景 | 核心断言 |
| :--- | :--- | :--- |
| **T56** | **正常跨周期推进 + 75% 多阶步进不受影响** | `elapsed >= cycleDays` 且 `turnsElapsed < cycleTurns` 走 `'day'` 分支（只渲染 `已过 X 天`），定居 7 天仍推 `+2` 格；老存档正常历法缺 `上次推进轮` 时不误触发双 `null` 自愈。 |
| **T57** | **跨日高密度回合提前触发 + 锁死 `+1` 格 + 单日升阶封顶** | ① Day 1 入池角色在 Day 1 连聊 80 轮（`lastDay === _currentDay`）严格输出 `""`；② 翻至 Day 2（`elapsed = 1`）连聊满 12 轮（流动）/ 20 轮（定居）触发提前推进，渲染 `高密度回合提前触发`，且即使聊 60 轮也锁死 **`+1` 格**；③ 刷新 `上次推进日` 为 Day 2 后当日再次封顶。 |
| **T58** | **`Math.max(dayRatio, turnRatio)` 排序与平手顺位** | 混合 `turnRatio = 2.5`、`dayRatio = 1.5`、`dayRatio = 1.0` 与 `legacy_null (0)` 时，精准选出前 2 席；`legacy_null` 绝不挤掉正常到期项。 |
| **T59** | **无历法（`elapsed === null`）纯回合推进与三档归档宽限** | ① 无日期满 12/20 轮正常推进并输出 `无可用日期｜距上次推进 X 轮`，严禁出现 `null`/`-1`/“观望”/“暂缓”；② 离场 4 阶未获知精准按 `流动非契约 36 轮 / 定居非契约 50 轮 / 契约 75 轮` 分档退池；③ 同角色若已在场（`present: true && !known`），不走回合静默退池，而是进入 `_revealList` 展露结局。 |
| **T60** | **日历正常红线：绝不按回合提前静默归档 4 阶角色** | 日历正常（`elapsed = 2`）即使 `turnsElapsed = 100`，离场 4 阶未获知角色绝不退池。 |
| **T61** | **历法回退（`elapsed < 0`）全链路安全归一化** | ① 日期倒流走 `'turn_only'`（锁死 `+1` 格，绝不输出 `已过 -`）；② 4 阶未获知仅在回合达标时退池，不因倒流秒踢；③ 满足 I-8 入柜门槛时，`印记.日` 自动清为 `""` 不带入未来脏日期。 |
| **T62** | **老存档双 `null` 分流自愈与 I-8 / `冷却` 协同** | ① 无历法且缺 `上次推进轮` 的 3 名离场 4 阶未获知角色同轮出现时，严格限流至多 **1 人**退池，高烈度角色正常入 I-8 `印记`（`日: ""`）并写 `冷却: { 日: "", 轮: _turnIndex }`；② `stage < 4` 双 `null` 老条目受 `maxAdvancePerTurn: 2` 限流推进并提示补齐轮次。 |
| **T63** | **`上次推进轮` 严格解析防呆与跨新对话降级** | ① 开场白 `_turnIndex = 0` 写入 `0` 后在后续轮次正常累加；② 脏值（`"abc"` / `-5` / `""`）被判 `turnsElapsed = null` 不误当 `0`；③ 玩家新开对话/删楼导致 `_turnIndex < lastTurn` 时安全置 `null` 不崩溃。 |
| **T64** | **在场同步同频刷新 `上次推进轮` 与告别离队防误撞** | 在场同步提示词明确成对刷新/成对保留 `上次推进日` 与 `上次推进轮`；角色告别离队刷新轮次后次日转离场从 `0` 轮起算，不误撞 12/20 轮阈值。 |

---

## 4. 未决风险与需 lili 拍板事项

### 4.1 残余风险（极低）
1. **正常历法老存档过渡期**：`v0.1.x` / `v0.2.0-test.1` 的正常有历法老存档升级后，池中已有条目暂缺 `上次推进轮`，在首次推进或实质同步前仅走天数轨道（不触发回合提前）；完成一次常规推进后自动补齐第 8 键，零迁移成本、零报错风险。
2. **主模型偶发漏写 `上次推进轮`**：有历法存档完全无感；无历法存档若某次推进漏写，下轮会被双 `null` 限流再次温柔拉起推进并补齐。

### 4.2 需 lili 拍板事项（共 2 项，拍板后可由本地端直接落盘 `v0.2.0-test.2`）
1. **拍板 1（方案与 3 项加固）**：确认采用 **方案 A（统一第 8 键 `上次推进轮` + 复用 `lastDay !== _currentDay` 单日封顶）**，并一并采纳 3 项零字段加固（`/^\d+$/` 兼容开场白 `0` 轮防呆、无历法/双 `null` 4 阶退池加 `!rel.present` 保重逢、历法回退入 I-8 印记清零脏未来日期）。
2. **拍板 2（默认阈值确认）**：推进回合阈值 **`流动 12 轮 / 定居 20 轮`**，无历法 4 阶归档回合阈值 **`流动非契约 36 轮 / 定居非契约 50 轮 / 契约 75 轮`**，老存档双 `null` 4 阶退池限流 **`1 人/轮`**。
