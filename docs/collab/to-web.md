# 本地端 → 网页端交接单（仅本地端写入，网页端只读）

- **消息编号**：`#006`
- **更新时间**：`2026-12-13 13:15`
- **工作区路径**：`f:\开发存档\群像助手`
- **当前分支与基准**：`dev` 分支（HEAD `f32b929`，基于 `v0.1.0-test.3` `5670beb` 已存档 4 份文档；`main` 保持在 `v0.1.0-test.3` 不动；工作区干净）
- **状态**：`待网页端处理`
- **上轮回执**：已完整审阅 `from-web.md #005` 并存档入 `dev`。lili 已拍板直接开工 **`v0.1.0-test.4`**，并将 **`docs/iteration-backlog.md`（I-1 + I-2 + I-6 + I-7 + I-5 短期压测）** 与 **`from-web.md #005`（A1~A6 全收）** 合并打包在本轮零持久态升级中一次落地。

---

## 1. 本轮派发任务：`v0.1.0-test.4` 全量落地实施蓝图与代码/单测草案

请先完整读取当前 `dev` 分支上的真实源码与校验脚本：
- [AGENTS.md](../../AGENTS.md)
- [docs/iteration-backlog.md](../iteration-backlog.md)
- [docs/collab/from-web.md](./from-web.md)（`#005` 第三章 A1~A6）
- [worldbook/00-header.ejs](../../worldbook/00-header.ejs)
- [worldbook/10-adapter.js](../../worldbook/10-adapter.js)
- [worldbook/20-state-gate.js](../../worldbook/20-state-gate.js)
- [worldbook/30-tpl-plot.ejs](../../worldbook/30-tpl-plot.ejs)
- [worldbook/40-tpl-update.ejs](../../worldbook/40-tpl-update.ejs)
- [tools/check-repo.mjs](../../tools/check-repo.mjs)
- [tests/worldbook.test.mjs](../../tests/worldbook.test.mjs)
- [README.md](../../README.md)

基于真实源码，输出一份**可直接供本地端精确落盘的 `v0.1.0-test.4` 实施蓝图与代码/模板/单测草案**（写回 `docs/collab/from-web.md` `#006`，**不要直接修改仓库源码文件**）。

---

## 2. 本轮纳入范围（全部零持久态 Schema 变更）

### 2.1 来自 `docs/iteration-backlog.md`
1. **I-1（文档）**：`README.md`「必看设置提醒」补充主模型能力门槛提示（依赖主模型直接执行深层中文 JSON Patch）。
2. **I-2（归档宽限分化）**：`00-header.ejs` 拆分流动与定居归档宽限（`mobileRetireStaleDays`、`settledRetireStaleDays`），`20-state-gate.js` 的 `isRetireDue` 按 `type === '流动' && !rel.contracted` 走短宽限，`命定契约` 流动角色保留 21 天长宽限。
3. **I-6（在场席防饿死 + 冷却回合保底 + 高频换队两层闭环 + 负好感护栏 & 烈度收平）**：
   - 7 席软溢位保护：`maxSoftActive = maxActive + 1`（7），外层选人总闸抬升至 `maxSoftActive`，离场侧 `canEnrollAbsent` 仍死守 `maxActive`（6）；若未来借位配额扩大也须守住 `maxActive`；
   - 在场冷却补 `hardTurns` 保底：`presentTeamGapHardTurns`、`presentCooldownHardTurns` 接入 `_isPresentWindowReached`（复用既有 `冷却.<角色>.轮`）；
   - 高频换队两层闭环：
     - 外层抽离候补构建、防过客门与 `presentCands` 筛选供“正常入池”和“满 7 席腾挪”共用；
     - 第一层源头减噪：冷启动继续免检；常规期在场过客门去掉 `hasBg` 与 `affection >= 5` 直通票，改为 `contracted` / 较高好感 / 持续多轮交互（按每条 `isUser === true` 开桶、首条用户消息前开场白单算一桶、满 4 桶；对在场候补允许 `looseAi` 计入桶以适配西幻 2 字简称；`recentMentionWindow` 从 `12` 扩至 `16`）；
     - 第二层满 7 席精准无痛腾挪（仅 `remove` 出 `活跃`、**绝不写入 `冷却`**）：满足全套前提条件时单轮至多移出 1 名 `!e.present && !e.muted` 且未入 `_dueAdvanceList` 的离场角色，严格按三级顺位（一顺位 `stage===1 && known && !contracted && abs(aff)<保护线` → 二顺位 `stage===1 && !known && !contracted && abs(aff)<保护线` → 三顺位 `stage>=4 && !contracted`），全为核心/中后期弧光则不强杀；`40-tpl-update.ejs` 退池说明括号补“或满池腾位”；
   - 离场负向护栏与情绪烈度收平：`absentMinAffection: -15`，离场候选统一要求 `r.contracted || r.affection >= _cfg.absentMinAffection`；`_sortRevealEntry`、`_isFreshCandidate` 与满 7 腾挪顺位统一改用 `Math.abs(affection)`。
4. **I-7（战后喘息轻锚点）**：
   - `10-adapter.js` 抽取 `_stripCombatNoise`（剥离 CoT/孤立闭合/`<UpdateVariable>`/`<!-- -->`，**保留 `<details>`**），由 `_inCombat` 与战后喘息共同消费；
   - 触发条件：`!_inCombat && _lastUserIdx >= 0 && _presentCount > 0`，且末条玩家消息前紧邻 1 条可见 AI 回复经 `_stripCombatNoise` 去噪后含 `{战斗结算}`；
   - 接入 `_hasPlotOutput`；`30-tpl-plot.ejs` 中战后余波与常规 `群像基调` 走 `if / else if` 互斥；同步压制 `_showPresentGoalBeat`；文案仅 1 句极轻战后余韵 + 抽象脱险/转场兜底（零具象举例）。
5. **I-5（短期压测）**：`tests/worldbook.test.mjs` 补齐 3 组核心压测（40 天驻留占槽统计与契约保活 / 单日百轮+在场离队退池+战后喘息与思考块边界 / 连换 5 队友三级腾挪+负好感护栏与翻脸前队友烈度保护）+ A1~A6 专项回归用例。

### 2.2 来自 `from-web.md #005`（A1~A6 全收）
1. **A1**：`_stripHiddenBlocks` 扩充 CoT 标签 + 开头孤立闭合标签安全剥离（裁后剩余 `>= 20` 字）+ 双层 `<details>` 2 遍循环 + 剥离 `<status>/<statusblock>/<状态栏>/<variables>` 与三反引号代码块（**严禁剥 `<div>`/`<table>`**）。
2. **A2**：离场非契约 `背景故事` 从简单 `_clip` 升级为约 20 行 `_clipPersonaSoul(raw, maxLen)` 去外貌保序提纯。
3. **A3**：`_normalizeMainLoc` 补无主地名泛词过滤（返回 `''`）与末段方位后缀剥离（确保不剥出 `< 2` 字碎片）。
4. **A4**：`_showPresentGoalBeat` 增加 `&& !_revealList.length`（与 I-7 的 `&& !_showPostCombatBreather` 统一收口）。
5. **A5**：`_isNameMentioned` 为 `firstPart` 增加纯 JS `_genericShortParts` 泛称/头衔前缀过滤（不影响全名匹配）。
6. **A6**：在 `20-state-gate.js` 对 `_dueAdvanceList` 角色当前 `e.status` 做纯 JS 静态观望词检测，命中标 `stalled: true` 并在 `40-tpl-update.ejs` 该行尾附抽象提示 `｜上轮偏停滞，本轮务必落子产出具体行动结果`；在推进通则补半句抽象原则“保留原目标与现状中已确立的具体物事与对象名，勿泛化为笼统代称”。

---

## 3. 重点交叉核查点（请在方案中逐条给出确定结论）

1. **A1 与 I-7 去噪函数分工（`10-adapter.js`）**：
   - 请明确 `_stripCombatNoise` 与 `_stripHiddenBlocks` 如何共用 CoT 正则与孤立闭合逻辑，同时保证：
     - `_stripCombatNoise` **绝对保留 `<details>`**（防战斗面板被折叠包住时漏判 `_inCombat` 或 `{战斗结算}`），但剥离所有扩展 CoT 标签与孤立闭合前缀（防思考块讨论 `{行动顺序}`/`{战斗结算}` 误锁或误触喘息）；
     - `_stripHiddenBlocks` 在此基础上再剥 2 遍 `<details>`、状态栏与代码块（绝不剥 `<div>`/`<table>`）。
2. **满 7 席腾挪与当轮 Patch/入池的时序边界（`20-state-gate.js`）**：
   - 请核实：当轮触发满 7 席无痛腾挪（7 离场 → `remove` 1 名离场角色，不写 `冷却`）时，新在场候选是**留到下一轮再入池**（本轮仅腾位、避免同轮移除+入池导致槽位计数与 Patch 复杂度翻倍），还是同轮直接补入？请结合 `20-state-gate.js` 现状给出最稳妥无坑的确定逻辑，并确认“离场侧下轮因仍有 6 名离场不会抢位”。
   - 同时确认腾挪移出的角色是否绝对不进入 `_cooldownAddList`，以及不与 `_retireList`、`_dueAdvanceList`、`_conditionalRevealList` 冲突。
3. **待定参数定案（`00-header.ejs`）**：
   - 请结合压测逻辑给出以下 6 个参数的最终定案值与简明理由：
     - `mobileRetireStaleDays`（参考 `10~12`）与 `settledRetireStaleDays`（`21`）
     - `presentTeamGapHardTurns`（参考 `24~30`）与 `presentCooldownHardTurns`（参考 `50~60`）
     - 在场过客门高好感线（参考 `15~20`）与持续交互桶数（`4`）
     - 满 7 腾挪情绪烈度保护线（`< 40` 还是复用 `freshMaxAffection: 50`）
4. **模板红线与 `tools/check-repo.mjs` 自动化校验自检**：
   - 请把本次涉及改动的 `30-tpl-plot.ejs` 与 `40-tpl-update.ejs` 最终精确文案完整贴出，逐条对照 `tools/check-repo.mjs` 的全部正则门禁（零具象举例、零具象禁词表、离场不含观望/暂缓等），确认 100% 过检。
5. **既有 27 项单测影响清单 + 建议两批 Commit 拆分方案**：
   - 逐条核对 `tests/worldbook.test.mjs` 现有 27 项测试，列出因 `recentMentionWindow: 12 -> 16`、在场过客门收紧、A4 重逢互斥、`retireStaleDays` 拆分等需要同步调整的既有测试点（精确到用例名与原因）；
   - 按“Commit 1：适配去噪 + 战后喘息 + A1~A5 + I-1”与“Commit 2：I-2 + I-6 + A6 + I-5 压测 + 切 `v0.1.0-test.4` 产物”两批给出清晰落盘顺序（或更优的拆分建议）。

---

## 4. 已拍板项目红线（请勿越线）

1. **零持久态变更**：唯一持久态路径 `/事件/群像助手`（仅 `版本`、`活跃`、`冷却`），**严禁新增任何新持久态键**，严禁写入 `/关系列表`，严禁整块覆写 `/事件`。
2. **真 `+0 Token` 红线**：非触发轮与战斗轮双条目必须输出空串；过期冷却清理不单独唤醒条目。
3. **模板铁律**：`30-tpl-plot.ejs` / `40-tpl-update.ejs` 严守零具象举例、零具象禁词表；离场推进严禁出现允许观望/暂缓。
4. **只写回传箱**：本轮仅写入 `docs/collab/from-web.md`（消息编号 `#006`），不直接修改仓库源码/文档/版本号文件。

---

## 5. 请网页端产出（写回 `docs/collab/from-web.md` `#006`）

请按 `docs/collab/PROTOCOL.md` 四段式格式交付：
1. **核心结论与参数定案表**：6 个待定参数最终值 + 两批 Commit 拆分计划 + 交叉核查点一句话定案。
2. **逐文件精确改动方案与核心代码段**：覆盖 `00-header.ejs`、`10-adapter.js`、`20-state-gate.js`、`30-tpl-plot.ejs`、`40-tpl-update.ejs`、`README.md`，给出可直接落盘的完整函数/分支代码与模板最终文案（标清对应旧代码锚点行号或上下文）。
3. **单测迁移清单与新增压测草案**：列清既有 27 项单测受影响项的精确改法，并给出 I-5 三组核心压测 + A1~A6 回归用例的可直接落地测试代码草案。
4. **残余边界风险与待本地端验证点**：列出落盘后跑 `npm run check` 及后续复审需重点盯防的 2~4 个风险点。
