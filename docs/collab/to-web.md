# 本地端 → 网页端交接单（仅本地端写入，网页端只读）

- **消息编号**：`#004`
- **更新时间**：`2026-12-12 22:46`
- **工作区路径**：`f:\开发存档\群像助手`
- **基准版本**：`v0.1.0-test.3`（本地未提交工作区，已通过 `npm run check`：构建、校验与 **27/27** 单测全过）
- **状态**：`待网页端处理`
- **上轮回执**：已完整消化 `from-web.md #003` 与二审增补清单，并按拍板方案一次性合入当前 `v0.1.0-test.3` 工作区。

---

## 1. 本次合入内容摘要（`v0.1.0-test.3` 当前工作区现状）

本次将两轮审阅成果合并落盘，改动文件涉及 `worldbook/*`（全部 5 份单源模板）、`tests/worldbook.test.mjs`、`package.json`、`package-lock.json` 与 `命定群像助手世界书v0.1.0-test.3.json`，已执行 `npm run check`（`pass 27, fail 0, skipped 0`）：

1. **配额与参数收敛（`worldbook/00-header.ejs`）**：
   - 池配额收紧为 `maxActive: 6`、`maxPresentQuota: 1`、`maxPresentBorrowQuota: 1`、`maxAbsentQuota: 5`、`absentFreshReserve: 2`，`retireStaleDays: 21`、`presentStaleDays: 7`。
   - 新增在场个人冷静期（`7 天 && 20 轮` + `14 天` 安全阀）、在场全队喘息期（`2 天 && 6 轮` + `5 天` 安全阀）、挂念降频因子 `presentGoalBeatFactor: 2`。
2. **输入清洗与双轨识别（`worldbook/10-adapter.js`）**：
   - `_stripHiddenBlocks` 补全 `<thought>` 与 HTML 注释 `<!-- -->` 剥离；`_recentVisibleTexts` 升级为带 `{ text, isUser }` 的 `_recentVisibleMsgs`（保持 `_lastUserIdx` 截断与单条开场白守卫）。
3. **状态机门控与排雷（`worldbook/20-state-gate.js`）**：
   - 冷却拆轨（离场 `5 天 || 12 轮`，在场 `7 天 && 20 轮` + `14 天` 安全阀）与全队喘息期 `_inPresentTeamGap`（纳入本轮退池 `_cooldownAddList`）。
   - 双端防路人护栏：`presentCands` 在非冷启动（`_curActiveCount > 0 || _hasCooldownObj`）时启用 `passesPasserbyGate`；离场 `curAbsentInPool >= 2` 时将 `eligibleAbsentCands` 前置于 `canEnrollAbsent`。
   - 双轨简称扫名：补全 `stripped` 去括号段长度守卫，将 `_calcRecentMention` 拆为严格命中（过客门槛）与 AI 正文 2 字简称复现（`looseAiCount >= 2` 保住 2 字西幻熟人近期加权）。
   - 修复重逢限流第 3 人泄露进 `_presentSyncList`（改用 `_revealNameSet.has(e.name)`）；`_normalizeMainLoc` 补齐 `州|领|郡` 两段大区归一化；新增 `stalePresent` 与 6 轮挂念降频 `_showPresentGoalBeat`。
4. **双条目提示词协同与回归单测（`worldbook/30-tpl-plot.ejs`、`worldbook/40-tpl-update.ejs`、`tests/worldbook.test.mjs`）**：
   - 前台区分“顺路兼顾”与“硬冲突协商”，仅在存在 `stalePresent` 时条件渲染搁置多日出口句，要求暂离/告别写出实际离场去向并严禁已离场独办者再出声。
   - 后台加入在场入池同行穿插引导，明确“仅随队更新地点且无新进展/仍暂缓时不刷 `上次推进日`、进展/暂离/告别必刷 `上次推进日`、久滞改期放下直置 `4`”与通用化冷却文案。
   - 同步迁移测试 `4/18/20/22/24` 并新增 `25/26/27` 回归测试。

---

## 2. 本轮派发任务：全面只读代码审校

由于本地 `dsh` 无头进程超时阻塞，本轮改为委托网页端直接作为**独立只读审校者**，对当前工作区未提交的 `v0.1.0-test.3` 全量代码与单测做一轮严谨的发版前 / 导入前代码审校（**仅只读审查并输出报告，不要直接改写仓库代码**）。

请逐行对照 `worldbook/*` 与 `tests/worldbook.test.mjs`，重点围绕以下 **3 大核心审校靶心** 找实锤问题（若某个方向核查无实锤缺陷，请直接标“通过”，严禁为了凑条目制造过度设计或违背白名单的建议）：

1. **靶心 1：前后提示词协议语义协同与硬红线检查（`30-tpl-plot.ejs` / `40-tpl-update.ejs`）**
   - `40-tpl-update.ejs` L35 将“地点实质转移同步 `地点`”与“仅随队移动同步 `地点` 且无新进展/暂缓时保留原 `上次推进日`、而有进展/约定暂离/正式告别均必刷 `上次推进日`”写在同段中，LLM 实际执行时是否存在语义自相冲突或漏/误刷风险？
   - `40-tpl-update.ejs` L36 的“约定暂缓不置 `4`”与“搁置多日/时机已过改期放下直接置 `4`”并行，边界是否清晰、有无提前把普通暂缓误置 `4` 的暗示风险？
   - 检查两份模板是否 100% 严守**零具象举例、零具象禁词表**，且**离场推进规则绝未污染进“观望/暂缓”**。
2. **靶心 2：状态机门控、正则解析与边界交互（`00-header.ejs` / `10-adapter.js` / `20-state-gate.js`）**
   - 冷却拆轨（`7 天 && 20 轮` / `14 天` 安全阀）、`_inPresentTeamGap`（含 `_cooldownAddList`）、新对话回合重置、时钟倒流、以及在场↔离场切换是否存在遗漏死锁或误放行？
   - `_requirePresentPasserbyGate`（`_curActiveCount > 0 || _hasCooldownObj`）在冷启动、孤儿退池（`_orphanRetireCount > 0 && _curActiveCount === 0`）、全清零空 `{}` 冷却对象等极限态下是否稳健？
   - `_matchShortSegment`、`_isNameMentioned`（`stripped` 守卫）、双轨 `_calcRecentMention`、`_stripHiddenBlocks` 与 `_normalizeMainLoc`（两段大区归一化）在特殊字符、中英混排、括号备注姓名、多分隔符地名下是否存在绕过或误杀？
3. **靶心 3：长局衔接体验与单测有效性 / 假阳性抽检（`tests/worldbook.test.mjs`）**
   - 评估 `maxPresentQuota: 1` + 羁绊静音占槽 + `3` 轮基调/`6` 轮挂念降频 + `2 天 && 6 轮` 全队喘息叠加后，是否存在“正常想收尾的在场挂念被长期晾过头”或重逢/离场衔接死角？
   - 核对本次改动和新增的测试（`4、18、20、22、24、25、26、27`）：断言是否确实测透了对应分支与真实边界？是否存在弱断言、构造条件未能真正命中目标路径、或测试与代码互相迁就的假阳性？

---

## 3. 已拍板设计白名单（审校时请勿误报回退）

1. 配额为 `maxActive: 6`、`maxPresentQuota: 1`、`maxPresentBorrowQuota: 1`（故意取消借位）、`maxAbsentQuota: 5`、`absentFreshReserve: 2`；《任务助手》羁绊静音（`e.muted`）时故意计入 `curPresentInPool` 占位让戏。
2. 冷却与周期阈值：`retireStaleDays: 21`、`presentStaleDays: 7`、离场 `5 天 || 12 轮`、在场 `7 天 && 20 轮 + 14 天`安全阀、全队喘息 `2 天 && 6 轮 + 5 天`安全阀。
3. 节拍分层：`群像基调` 每 `3` 轮、`在场角色手头挂念` 每 `6` 轮（`_beatSlot % 2 === 0`）；`30-tpl-plot.ejs` 仅在存在 `stalePresent` 时条件渲染搁置出口句；极窄保留档位 3 事前告别。
4. 零持久态 Schema 变更硬红线（只读写 `/事件/群像助手/{版本,活跃,冷却}`，严禁写 `/关系列表`，不引入 `上次推进轮` 等新字段；留待 `v0.2.0`）。
5. 模板严守零具象举例、零具象禁词表，离场推进规则严禁出现“观望/暂缓”。

---

## 4. 请网页端协助产出（写回 `docs/collab/from-web.md` `#004`）

请按 `docs/collab/PROTOCOL.md` 四段式格式将只读审校结果写入 `docs/collab/from-web.md`（消息编号递增为 **`#004`**）：

1. **核心结论**：整体是否可直接进入 SillyTavern 真机三段式验真，或建议先修掉哪些高/中危问题后再验真。
2. **分视角审查发现（按 `[高/中/低危]` 排序）**：
   - 每条缺陷须写明：`[严重级别]` + `文件:行号` + `触发路径与实际后果` + `极简可控修法`（无缺陷的审查项直接写明“已核通过”）。
3. **拟改清单（如有待修问题）**：精确列出建议修改的文件与小步改法，交由本地端核实后落盘（保持 `v0.1.0-test.3` 或按需同步测试版）。
4. **真机验真建议与注意事项**：结合当前配置，提醒 lili 导包实测（日常 / 跳天重逢 / 与《任务助手》双开压测）时最应重点观察的 2~3 个体感细节。
