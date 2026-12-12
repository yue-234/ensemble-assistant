# 网页端 → 本地端回传箱（仅网页端写入，本地端读取）

- **消息编号**：`#004`
- **更新时间**：`2026-12-12 22:59`（已完成二审校准）
- **基准版本**：`v0.1.0-test.3`（本地未提交工作区，27/27 单测通过基线）
- **状态**：`待本地端审阅消化`

---

## 1. 核心结论

1. **总体判定：无 `[高危]` 阻断性事故，核心红线全部守住；但检出 `5` 项实锤 `[中危]`（`3` 处状态机逻辑漏洞 + `2` 处单测假阳性），建议先在当前未提交工作区顺手修掉这 `5` 项（总改动约 25 行代码 + 测试修正，零 Schema 变更，保持 `v0.1.0-test.3` 跑过 `npm run check`）再导包进 SillyTavern 真机验真。**
2. **三大靶心核查总览**：
   - **靶心 1（前后提示词协议与红线）**：**零具象举例、零具象禁词表、离场零污染（不含观望/暂缓）均已核通过**；仅 `40-tpl-update.ejs` L35–L36 存在 `2` 处 `[低危]` 表述微瑕（总句与例外句关于 `上次推进日` 的措辞顺滑度、以及 L36 久滞置 `4` 建议补充“若正文明确表态”防后台抢跑），可顺手微调。
   - **靶心 2（状态机门控、正则与边界）**：冷却拆轨、14 天安全阀、新对话重置、时钟倒流、空 `{}` 冷却对象防回退冷启动等均**已核通过**；检出 `3` 处 `[中危]` 实锤代码缺陷——① **节拍轮/点名时被重逢限流顺延的第 3 人仍会泄露进 `_presentSyncList`**；② **`absentFreshReserve: 2` 因写死 `curAbsentFreshCount === 0` 实际最多只保底 1 个非头部席位**；③ **AI 首提全名 + 后文 2 字简称的常规小说写法会丢失最新提及距离 `looseAiRank`**。
   - **靶心 3（长局体验与单测抽检）**：`maxPresentQuota: 1` + 羁绊占槽 + 3/6 轮节拍 + 全队喘息整体无死锁、**已核通过**；但抽检单测发现 `2` 处实锤 `[中危]` 假阳性——① **Test 25 子场景 1 因“路人出现 2 次 + 落在全队喘息期内”构成双重合谋假阳性，并未测到 `_requirePresentPasserbyGate`**；② **Test 27 子场景 1 中 `银月州` 两人均未到期推进，`doesNotMatch` 断言恒真**。

---

## 2. 分视角审查发现（按 `[高/中/低危]` 排序）

> 核查确认：本轮**无 `[高危]` 缺陷**；所有硬红线（`/事件/群像助手` 唯一持久态、绝不写 `/关系列表`、双槽 `1160/99998`、战斗/空轮真 `+0 Token`、三处版本号同源一致、模板零具象举例/禁词表、离场零污染）均已逐行复核通过。

### 2.1 `[中危]` 实锤缺陷（建议导包前修复）

1. **`[中危]` `worldbook/20-state-gate.js:284-287` — 节拍轮或玩家点名时，被重逢限流顺延的第 3+ 名未获知角色仍会泄露进 `_presentSyncList`**
   - **触发路径与实际后果**：
     - 当前 L286 为 `return _beatHit || _revealNameSet.has(e.name) || _isNameMentioned(_lastMsgRaw, e.name);`。
     - 当玩家回城同时遇到 `>= 3` 名 `present && !known` 角色时，`_revealList` 按 `maxRevealPerTurn: 2` 截断，第 3 人不出现在 `1160` 也不出现在 `已获知` 条件同步块；但只要本轮恰好是节拍轮（`_beatHit === true`，概率 1/3）或玩家消息提及第 3 人，`_beatHit || _isNameMentioned(...)` 仍会为真，把这位**尚未重逢展露**的第 3 人直接放进 `99998` 的 `_presentSyncList`（露出其未获知的后台 `目标`/`现状` 且没有对应 `已获知: true` 同步指令），可能提前剧透或触发后台误更新。
     - 单测 22 因设置了 `nonSysCount: 4`（非节拍轮），恰好漏过了节拍轮泄露路径。
   - **极简可控修法**：未获知角色在未进入本轮 `_revealNameSet` 前一律不进入 `_presentSyncList`，将 L286 改为：
     ```js
     if (!e.known) return _revealNameSet.has(e.name);
     return _beatHit || _isNameMentioned(_lastMsgRaw, e.name);
     ```

2. **`[中危]` `worldbook/20-state-gate.js:361-368`（关联 `worldbook/00-header.ejs:32`）— `absentFreshReserve: 2` 因写死 `curAbsentFreshCount === 0`，实际最多只保底 1 个非头部席位**
   - **触发路径与实际后果**：
     - `_cfg` 已将配额调整为 `maxAbsentQuota: 5`、`absentFreshReserve: 2`，但 L362–363 写的是：
       `const needFreshReserve = curAbsentInPool >= (_cfg.maxAbsentQuota - _cfg.absentFreshReserve) && curAbsentFreshCount === 0;`
     - 当池中已有 3 名头部离场角色（`curAbsentInPool = 3, curAbsentFreshCount = 0`）时，第 4 席触发保底选入 1 名非头部；但补第 5 席时 `curAbsentFreshCount` 已为 `1`，`curAbsentFreshCount === 0` 恒假，第 5 席又回落选头部。结果 5 席离场池无论如何只保底 1 个非头部席位，与 `absentFreshReserve: 2` 的设计预期不符。
   - **极简可控修法**：按“剩余可补席位 `<=` 尚缺非头部保底数”判定（同时向下兼容 `absentFreshReserve: 1`）：
     ```js
     const missingFresh = _cfg.absentFreshReserve - curAbsentFreshCount;
     const remainingAbsentSlots = _cfg.maxAbsentQuota - curAbsentInPool;
     const needFreshReserve = missingFresh > 0 && remainingAbsentSlots <= missingFresh;
     ```

3. **`[中危]` `worldbook/20-state-gate.js:290-314` 与 `L339-341` — AI 正文“首提全名、后文 2 字简称”的常规小说写法在双轨统计中丢失最新提及距离 `looseAiRank`**
   - **触发路径与实际后果**：
     - `_calcRecentMention` 中 AI 消息用 `else if` 将严格命中（全名 / 3+ 字简称）与宽松命中（2 字简称）互斥计数。
     - 若熟人 `艾琳·温德姆` 5 轮前在 AI 正文首提全名（`strictRank = 5, strictCount = 1`），上一轮 AI 正文按自然行文用简称“艾琳”（`looseAiRank = 1, looseAiCount = 1`），L340 判断 `m.looseAiCount >= 2` 为假，导致最新距离 `1` 被丢弃、近期权重退回 `5`（甚至不如从未叫过全名、只叫两次简称的角色）。
   - **极简可控修法**：将 L340 的 `m.looseAiCount >= 2` 改为 `(m.strictCount + m.looseAiCount) >= 2`：
     - 窗口内已出现过全名或玩家点名（`strictCount >= 1`）时，AI 后续 1 次 2 字简称即可采信最新距离 `looseAiRank`；
     - 因前置仍有 `passesPasserbyGate`（0 好感无背景路人依旧只认 `m.strictCount >= 2`），不会放过任何 AI 环境泛词过客。

4. **`[中危]` `tests/worldbook.test.mjs:1691-1715` — Test 25 子场景 1 存在双重合谋假阳性，未实际测到 `_requirePresentPasserbyGate`**
   - **触发路径与实际后果**：
     - `barChatOnce` 中 4 字全名 `酒馆路人` 同时出现在第 1 条用户消息（L1707）与第 2 条 AI 消息（L1708），使 `m.strictCount === 2`，**该路人实际已通过 `passesPasserbyGate`**；
     - 同时 `固定队友` 冷却为 `{ 日: '4月16日', 轮: 1 }`，而 `barChatOnce` 仅有 2 条用户消息（`_turnIndex = 2, turnsElapsed = 1 < 6, daysElapsed = 4 < 5`），恰好落在全队喘息期 `_inPresentTeamGap === true` 内！
     - 该断言绿灯完全是被全队喘息期拦死，即使删掉 `_requirePresentPasserbyGate` 也能通过，属于实锤假阳性。
   - **极简可控修法**：构造已越过全队喘息期但仍在个人冷却内的状态（例如 `固定队友` 冷却 `{ 日: '4月15日', 轮: 1 }` 使 `daysElapsed = 5 >= 5` 跨过喘息安全阀、或补足 `turnsElapsed >= 6`），让 `酒馆路人` 仅在 1 条消息中出现（`strictCount = 1`），并补一条正对照（同一状态换成 `affection: 20` 的在场熟人能正常入池，证明确实未被 `_inPresentTeamGap` 拦截）。

5. **`[中危]` `tests/worldbook.test.mjs:1828-1844` — Test 27 子场景 1 对 `银月州`（`州` 字大区归一化）的断言为假阳性**
   - **触发路径与实际后果**：
     - `青石学者`（定居）与 `红枫猎人`（流动）的 `上次推进日` 均为 `4月19日`（`elapsed = 1` 天），均未到期推进，且 `雪原行者`/`码头水手` 已占满 `maxAdvancePerTurn: 2`；
     - `regionRes.update` 中压根不存在 `* 青石学者（` 这一行，导致 L1844 `assert.doesNotMatch(regionRes.update, /青石学者（[^）]*同地活跃/)` 恒真，未真正测试到 `州` 字后缀（也未覆盖 `领`/`郡`）。
   - **极简可控修法**：拆出独立一次 `renderBoth` 让 `红枫猎人`（满 2 天到期）进入 `_dueAdvanceList`，先正向断言 `assert.match(..., /\* 红枫猎人（/)` 再断言其行内不含 `同地活跃`（可顺带覆盖 `领`/`郡`）。

---

### 2.2 `[低危]` 边角瑕疵与优化点（可选顺手修）

1. **`[低危]` `worldbook/20-state-gate.js:264` — 无分隔符纯拉丁短全名绕过词边界**
   - **触发路径与实际后果**：`if (text.includes(fullName)) return true;` 未对纯拉丁短全名（如角色全名就是 `Al`、`Art`、`Max`）做词边界校验，英文文本中的 `"All"`、`"Start"` 会直接误命中。
   - **极简可控修法**：在 `_isNameMentioned` 入口对 `/^[A-Za-z0-9]+$/` 的 `fullName` 调用 `_matchShortSegment(text, fullName, 1, 1)`，保持**区分大小写**；**切勿**在 `_matchShortSegment` 拉丁分支统一 `.toLowerCase()`，否则西幻常见名（如 `Will`、`May`、`Rose`、`Mark`、`Art` 等）会被英文正文/OOC 里的普通小写词大面积误唤醒。

2. **`[低危]` `worldbook/40-tpl-update.ejs:35-36` — 在场同步 `上次推进日` 刷新条件与暂缓置 `4` 的正文前提措辞可更无歧义**
   - **触发路径与实际后果**：
     - L35 开头写 `用 replace 更新 阶段/现状/地点 与 上次推进日: "..."`，后半句才补“仅因随队移动同步 `地点` 且无新进展或仍处暂缓待办时保留原 `上次推进日` 勿刷新”，且“首次达成暂缓约定”是否应刷新 `上次推进日` 略微模糊（若不刷新，第 6 天刚约暂缓，第 7 天即触发 `stalePresent`）；
     - L36 “若该暂缓目标已搁置多日、因跨城远行或时机已过而决定先放下或改期另办”在后台无条件常驻，未显式强调“**若正文明确表态**”，弱模型存在极低概率在正文仅提暂缓时自行抢跑置 `4`。
   - **极简可控修法**：
     - L35 开头微调为：`按需用 replace 更新 阶段/现状/地点，仅在目标有实质进展、首次约定暂缓或即将暂离、或本轮正式告别离队时同步刷新 上次推进日: "<%- _currentDay || '当前世界日期' %>"`（缺失键用 `insert`）；`仅因随队移动同步 地点 且目标尚无新进展或仍处暂缓待办时保留原 上次推进日 勿刷新`；
     - L36 补 6 字前提：`若正文明确表态该暂缓目标因搁置多日、跨城远行或时机已过而先放下或改期另办，则视为作罢直接置 阶段: 4 结案释槽`；
     - **单测联动提醒**：同步修改 `L35-L36` 文案会触及 `tests/worldbook.test.mjs` 的 4 条精确正则断言（Test 18 `L953`、`L955` 与 Test 24 `L1630`、`L1643`），落盘时需一并更新对应正则。

3. **`[低危]` `worldbook/20-state-gate.js:204-213` — `_normalizeMainLoc` 仅展开 1 层大区前缀，3 级大区地名仍可能误合**
   - **触发路径与实际后果**：若地点写成两层连续大区前缀（如 `王国·北境·雪原` 与 `王国·北境·港城`），当前只拼接 `parts[0]·parts[1]`（均为 `王国·北境`），仍会误判同地；此外分隔符缺少全角横线 `－` 与短破折号 `–`。
   - **极简可控修法**：用 2 行循环沿连续命中 `_regionSuffixRe` 的前缀再下钻一层（最多到第 3 段，且过滤 `未知地点`），分隔符补入 `–－`。

4. **`[低危]` 3 处极窄边角与次要单测覆写盲区**
   - **`worldbook/10-adapter.js:109-111`**：`_lastMsgRaw` 未套用 `_stripHiddenBlocks`（若玩家消息夹带 OOC HTML 注释 `<!-- ... -->` 会被扫名），且在全对话零玩家消息 + 多条 AI Continue 时未同步采用 `_nonSysMsgs.length === 1` 守卫（与 `_recentVisibleMsgs` / `_inCombat` 口径略不齐）。
   - **`worldbook/20-state-gate.js:347`**：`_requirePresentPasserbyGate = _curActiveCount > 0 || _hasCooldownObj` 在极罕见“活跃池仅剩 1 个孤儿/脏键且从未建过冷却”态下会回退冷启动，改为 `_occupiedSlotCount > 0 || _hasCooldownObj` 更严密。
   - **`tests/worldbook.test.mjs:1257-1291`、`L1723-1742` & `L1862-1872`**：Test 20 全队喘息期尚未覆盖“满 2 天但不足 6 轮仍拦截”与“5 天安全阀强制解除”；Test 25 子场景 2（`L1723-1742`）因 `curPresentInPool === 0 < curAbsentInPool === 2` 按平衡填充规则本就会先选 `在场熟人`，无法单独验证“不被无效离场候补挡路”（真正验到拒绝 `离场过客` 的是下方 `noPresentEither`），建议顺手校准注释口径；Test 27 子场景 3 因 `maxPresentQuota: 1` 且退池者仍计入 `curPresentInPool === 1`，已先被配额上限拦截（`_cooldownAddList.some((e) => e.present)` 属防御性冗余，在 `maxPresentQuota >= 2` 时才独立生效，建议注释注明即可）。

---

### 2.3 已核通过项（无实锤缺陷）

- **靶心 1 · 零具象举例 / 零具象禁词表 / 离场零污染（`30-tpl-plot.ejs`、`40-tpl-update.ejs`）**：已核通过。两份模板全篇均为抽象机制原则，离场推进块严格未混入“观望/暂缓”；`30-tpl-plot.ejs` 仅在 `_hasStalePresent` 为真时条件渲染搁置出口句，零白熊污染。
- **靶心 2 · 冷却拆轨、14 天安全阀、全队喘息期、新对话重置、时钟倒流、在场↔离场切态（`20-state-gate.js:99-166`）**：已核通过。双失测/倒流自动解冻防死锁，新对话 `_turnIndex < cTurn` 时 `turnsElapsed = null` 自动回落按 `daysElapsed >= 7`（喘息 `>= 2`）解冻，硬删楼层卡死 `turnsElapsed = 0` 时由 `14 天`/`5 天` 安全阀兜底。
- **靶心 2 · 空 `{}` 冷却对象防回退冷启动（`20-state-gate.js:21-25, 347`）**：已核通过。全部冷却过期清理后残留 `冷却: {}` 时 `_hasCooldownObj` 仍为 `true`，不会错误退回冷启动。
- **靶心 2 · `_stripHiddenBlocks` 补全 `<thought>` 与 `<!-- -->`（`10-adapter.js:122-128`）**：常规闭合场景已核通过（未闭合截断标签或嵌套 `<details>` 仅影响近期提及权重、无状态机破坏，不建议过度复杂化正则）。
- **靶心 3 · 长局衔接体验（`maxPresentQuota: 1` + 羁绊占槽 + 3/6 轮降频 + 全队喘息）**：整体已核通过。玩家点名或每 3 轮节拍均能正常触发后台 `_presentSyncList` 收尾，不存在长期晾死；羁绊静音期间占槽让戏、解静音后若跨 `>= 7` 天刚好借助 `stalePresent` 自然收口。仅存在一个可接受的轻微节奏现象：当 `stalePresent` 刚满 7 天且恰逢偶节拍轮（第 4/10/16 轮）时，`update` 会亮出 `已搁置X天` 而 `plot` 需多等 3 轮到奇节拍轮才亮出口句（不死锁，无需推翻 6 轮降频白名单）。
- **靶心 3 · 其余改动/新增单测（Test 4、18、20、24、26 及 Test 22/25/27 的其余子场景）**：已核通过。

---

## 3. 拟改清单（交由本地端核实后落盘）

> 全部修改均为零 Schema 变更的小步修复，可直接合入当前未提交工作区 `v0.1.0-test.3`（无需另递增版本），合入后执行 `npm run check` 验证通过即可导包。

| 优先级 | 文件路径 | 修改位置与意图 |
| :--- | :--- | :--- |
| **必修（中危）** | `worldbook/20-state-gate.js` | **L286**：`_presentSyncList` 改为 `if (!e.known) return _revealNameSet.has(e.name); return _beatHit \|\| _isNameMentioned(_lastMsgRaw, e.name);`，封死节拍轮/点名时被限流顺延第 3 人的泄露。 |
| **必修（中危）** | `worldbook/20-state-gate.js` | **L361-363**：`needFreshReserve` 改为剩槽缺口判定（`missingFresh > 0 && remainingAbsentSlots <= missingFresh`），使 `absentFreshReserve: 2` 真正保底 2 个非头部离场席位。 |
| **必修（中危）** | `worldbook/20-state-gate.js` | **L340**：`m.looseAiCount >= 2` 改为 `(m.strictCount + m.looseAiCount) >= 2`，修复 AI 首提全名 + 后文 2 字简称丢失最新距离 `looseAiRank` 的问题。 |
| **必修（中危）** | `tests/worldbook.test.mjs` | **Test 25（L1691-1715）**：修正 `cooledBarStat` 与 `barChatOnce`（原 L1707-1708 命中两次），越过全队喘息期且让路人仅出现 1 次，并补合格熟人正对照，消除假阳性；顺手校准子场景 2（L1723-1742）注释口径。<br>**Test 27（L1828-1844）**：拆分独立断言让 `银月州` 角色真实进入 `_dueAdvanceList`，消除恒真假阳性。<br>**回归补充**：为上述 3 处中危补断言——① Test 22 增加**节拍轮（`nonSysCount: 2`）**与点名第 3 人不泄露进 `_presentSyncList`；② Test 21 补测 5 离场席保底第 2 个非头部席位；③ Test 26 补测 AI 首提全名 + 后文 2 字简称命中最新距离。 |
| **建议顺手修（低危）** | `worldbook/40-tpl-update.ejs`、`tests/worldbook.test.mjs` | **L35-36**：理顺开头 `上次推进日` 按需刷新句式（把首次约定暂缓纳入刷新、随队仅换地点维持不刷新）；L36 久滞置 `4` 前补“若正文明确表态”，防后台抢跑。<br>**单测联动**：同步更新 Test 18（`L953`、`L955`）与 Test 24（`L1630`、`L1643`）的精确正则断言。 |
| **可选（低危）** | `worldbook/20-state-gate.js`、`worldbook/10-adapter.js` | ① `20-state-gate.js:264` 纯拉丁全名套**区分大小写**词边界（勿改全量大小写不敏感，防英文常用词误唤醒）；② `20-state-gate.js:206-211` 支持连续 2 层大区前缀归一化（至多 3 段）并补 `–－` 分隔符；③ `20-state-gate.js:347` 用 `_occupiedSlotCount > 0 \|\| _hasCooldownObj`；④ `10-adapter.js:109-111` `_lastMsgRaw` 套 `_stripHiddenBlocks` 并对齐 `_nonSysMsgs.length === 1` 守卫。 |

---

## 4. 真机验真建议与注意事项

修完上述中危并执行 `npm run check` 导出 `命定群像助手世界书v0.1.0-test.3.json` 后，建议 lili 在 SillyTavern 进行三段式真机验真时重点盯住以下 **3 个体感细节**：

1. **日常跟队压测（重点观察 6 轮挂念节奏与 `上次推进日` 行为）**：
   - 随行队友入池后，观察在 `3` 轮基调 + `6` 轮挂念降频下，队友是否会“存在感过淡、自己想帮她推进时太久不提”，还是“刚好舒爽不催人”；同时看小队换地图但未推进个人目标时，模型是否真的遵守了**只改 `地点`、保留原 `上次推进日`**（决定 7 天搁置出口能否准时生效）。
   - 若遇到“约定暂缓”后切去跑别的事，观察原卡模型是否会因为 `40-tpl-update.ejs` L36 而提前误把暂缓置 `4`，或是否能在搁置满 7 天后自然顺着出口句收尾/放下。
2. **跳天重逢与暂离切态压测（重点观察档位 2/3 原卡协同）**：
   - 触发队友暂离或事前告别时，检查两件事：① 正文是否按 `30-tpl-plot.ejs` 写出了离开当前视野的去向，且原卡次轮能否稳定将其切为 `在场: false`；② 告别当轮后台是否同步刷新了 `上次推进日`（若未刷新，次轮切离场后立刻会出现跨天瞬移跳阶）。
   - 离场远游跳天回城一次撞见 3+ 名未获知角色时，观察连续 2 轮是否平滑分批展露（每轮至多 2 人、绝不提前在后台泄露第 3 人）。
3. **与《任务助手》双开压测（重点观察 `maxPresentQuota: 1` 下的静音占槽手感）**：
   - 当唯一在场活跃队友开启《任务助手》羁绊线被静音占槽时，观察期间是否完全静默礼让不抢戏、后台离场 5 席是否照常静默推进；以及羁绊线收尾解除静音后，该队友恢复在场同步（尤其是跨越多天触发 `已搁置X天` 时）能否自然续接或干脆结案退池，且退池后全队喘息期（`2 天 && 6 轮`）是否有效挡住下一名队友秒接力。
