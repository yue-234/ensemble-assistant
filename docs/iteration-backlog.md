# 《群像助手》迭代排期与改进备忘

> **文档用途**：记录基于 `v0.1.0-test.3` 源码核查与多方讨论确认的有效改进项，按 `AGENTS.md` 的版本边界（纯文档 / 不改持久态 `PATCH` / 扩持久态 `MINOR` / 面板 `MAJOR`）分阶段排期，作为后续立项与落地前的统一备忘。
> **基准版本**：`v0.1.0-test.3`（6 人共用池：1 在场 + 5 离场；`retireStaleDays: 21`；在场/离场双轨冷却）

---

## 一、迭代排期总览

| 编号 | 改进项 | 建议归属版本 | 是否改持久态 | 优先度 | 状态 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **I-1** | `README.md` 补充主模型能力门槛提示 | `v0.1.0-test.4`（可单独先落，不改 `worldbook/*` 时不升号） | 否 | 高（立即可做） | 已落地（`v0.1.0-test.4`） |
| **I-2** | 流动 / 定居离场归档宽限分化（`retireStaleDays` 拆分，保契约长宽限） | `v0.1.0-test.4` | 否 | 高（治驻留僵化） | 已落地（`v0.1.0-test.4`） |
| **I-3** | 离场回合双轨与单日封顶（含日期为 `null` 兜底） | `v0.2.0` MINOR（`stage0-spec 4.1`） | 是（新增 `上次推进轮`） | 高 | 待排期 |
| **I-4** | 低好感保底席与远方传闻门控衔接 | `v0.2.0` MINOR（`stage0-spec 4.1`） | 是（新增 `上次传闻日`） | 中 | 待排期 |
| **I-5** | 可观测性与驻留 / 换队场景压测补齐 | 短期压测入 `v0.1.0-test.4`；面板入 `v1.x`（`stage0-spec 4.3`） | 压测否 / 面板待定 | 中高 | 短期压测已落地（`v0.1.0-test.4`）/ 面板待排期 |
| **I-6** | 在场席防饿死、冷却回合保底与高频换队两层闭环 | `v0.1.0-test.4` | 否 | 高（治单日/换队死锁） | 已落地（`v0.1.0-test.4`） |
| **I-7** | 战后喘息轻锚点（脱战首轮精准余波） | `v0.1.0-test.4` | 否 | 中高（提任务期活人感） | 已落地（`v0.1.0-test.4`） |

> **打包节奏备忘**：按 `AGENTS.md` 的 SemVer 口径，**I-6** 的 7 席软溢位与满池腾挪涉及核心状态机规则调整；趁当前处于 `v0.1.0-test.3`、尚未正式定版 `v0.1.0`，直接将 **I-1 + I-2 + I-6 + I-7 + I-5（短期压测）** 打包进 `v0.1.0-test.4` 一轮进酒馆验真，避免正式定版后再为状态机规则变动纠结 `PATCH` 还是 `MINOR`。

---

## 二、逐项落地细则与源码核查备忘

### I-1：`README.md` 补充主模型能力门槛提示

- **现状与问题**：当前 `README.md`「必看设置提醒」仅禁用了「额外模型更新变量」，未说明主模型本身需具备稳定的深层中文 JSON Patch 指令遵循能力；弱模型漏写或写歪 Patch 时玩家易误判为扩展失效。
- **改法**：在 `README.md`「必看设置提醒」下补 1 条说明，明确本扩展依赖主模型直接执行较深路径的中文 JSON Patch，建议使用指令遵循较强的主流模型，避免在弱模型上开启后产生状态写入遗漏。
- **涉及文件**：`README.md`（不触碰 `worldbook/*`，按 `AGENTS.md` 无需递增 `-test.<N>`）。

### I-2：流动 / 定居离场归档宽限分化

- **现状与问题**：当前 `worldbook/00-header.ejs` 中所有离场角色共用单一 `retireStaleDays: 21`。由于 `worldbook/40-tpl-update.ejs` 的离场推进规则每次必将 `已获知` 重置为 `false`，哪怕中途重逢过，只要最终一跳（3 → 4 阶）发生在后台，流动角色（原本 6 天走完 1 → 4 阶）仍需硬等 21 天空转才能归档，长期驻留场景下 5 席远方池容易锯齿状僵化。
- **改法**：
  - 在 `worldbook/00-header.ejs` 将 `retireStaleDays` 拆分为流动与定居两档（参考值：流动 `mobileRetireStaleDays: 10~12`，定居 `settledRetireStaleDays: 21`，具体数值结合驻留模拟用例校准）。
  - 在 `worldbook/20-state-gate.js` 的 `isRetireDue` 判定中按 `type === '流动' && !rel.contracted` 分流读取短宽限，**为 `命定契约` 流动角色保留 21 天长宽限**（零额外持久态，避免玩家在异地跑两周长线任务时静默抹掉核心同伴的 4 阶重逢结局）。
  - 保持在场节拍阈值不变（层 1 每 3 轮、层 2 每 6 轮已足够，避免借机放宽导致同伴啰嗦）。
- **涉及文件**：`worldbook/00-header.ejs`、`worldbook/20-state-gate.js`、`tests/worldbook.test.mjs`。

### I-3：离场回合双轨与单日封顶（含日期为 `null` 兜底）

- **现状与问题**：`worldbook/20-state-gate.js` 冷却段已有「天数 / 回合数」双轨与双 `null` 放行，但 `_dueAdvanceList` 仍写死 `if (e.elapsed === null) return false;`，且 `isRetireDue` 在 `elapsed === null && !known` 时无法超期归档。遇到非标准历法、跨纪元或单日驻留上百回合（`elapsed === 0`）时，远方后台会静默停转，4 阶角色也会长期占槽。
- **改法**：
  - 在 `v0.2.0` 落地 `docs/stage0-spec.md 4.1` 的「远方天数 OR 玩家回合数双轨到期门控」（引入 `上次推进轮`）时，同步放开 `_dueAdvanceList` 对 `elapsed === null` 的硬拦截，允许在 `turnsElapsed` 达到回合阈值（参考：流动 12~15 轮、定居 20~24 轮）时照常触发推进。
  - **全路径同步维护 `上次推进轮`（含 `_presentSyncList`）**：`worldbook/40-tpl-update.ejs` 中新入池、离场推进与在场同步三处均维护 `上次推进日`；在场同步凡刷新 `上次推进日`（尤其是角色正式告别离队那一轮）时须同频刷新 `上次推进轮`，同时保留原有不刷新例外（纯随队同步 `地点` 且目标无新进展或仍处暂缓待办时两者均不刷新），防止同日随队多轮后离队瞬间撞穿离场回合阈值。
  - **单日升阶封顶（复用 `上次推进日`，零额外字段）**：回合轨道触发需同时满足 `elapsed === null || lastDay !== _currentDay`（日期任一为空/解析失败时显式放行，防 `_normalizeDay` 双双返回 `""` 时被 `"" !== ""` 锁死）。
    - 既有远方角色靠回合轨道推进 1 阶后 `上次推进日` 刷新为 `_currentDay`，当日自动封顶，避免一下午走完三周剧情。
    - **显式取舍备忘**：同一天刚新入池的远方角色（当天已完成 `0 → 1` 起念）在当日百轮内不再推 `1 → 2`，仅前一日及更早入池/推进的角色会在单日百轮里各自前进 1 步（单测编写 Day-1 百轮用例时以此为预期口径）。
  - **`isRetireDue` 回合归档严格限定 `elapsed === null`**：仅在日历异常/不可解析（`elapsed === null`）时启用回合超期归档兜底，并沿用 I-2 的流动非契约 / 其余两档；**日历正常时绝不按回合提前归档 4 阶角色**，严守第三节“不单日提前静默归档 4 阶角色”红线。
- **源码核查补充避坑点**：
  1. **排序公式兼容**：当前 `_dueAdvanceList.sort` 直接计算 `elapsed / threshold`；放开 `elapsed === null` 后需改为按 `Math.max(dayRatio, turnRatio)`（无天数时取回合比例）排序，避免回合到期项权重恒为 `0`。
  2. **模板文案按「回合提前触发」分流，不写死 `elapsed === 0`**：当 `lastDay !== _currentDay` 且日期可正常解析时 `elapsed` 必然 `>= 1`（不存在 `elapsed === 0` 支路）。`worldbook/40-tpl-update.ejs` 应按以下三路分流，杜绝渲染 `已过 null 天` 或 `已过 -1 天`：
     - 正常跨周期到期（`elapsed !== null && elapsed >= threshold`）：沿用现行按已过天数推进文案；
     - 高密度回合提前触发（`elapsed !== null && elapsed > 0 && elapsed < threshold`）：标注实际已过天数，注明因高密度回合提前触发、须按实际已过天数推进适度进展，严禁强跨数周或跨城瞬移；
     - 无日期或历法回退（`elapsed === null || elapsed <= 0`）：走纯回合推进文案（如“距上次推进已隔多轮，按数小时至局部尺度推进一格进展”），不输出天数。
  3. **老存档双 `null` 升级自愈策略（已定案，按阶数分流）**：EJS 无状态，不可在后台静默补写字段。从 `v0.1.x` 升级且处于非标准历法（`elapsed === null && turnsElapsed === null`）的老条目按两类分流（正常历法存档因 `elapsed !== null` 不命中此分支）：
     - `stage < 4`：首次扫描按 `maxAdvancePerTurn` 单轮限流放行一次，借正常推进 Patch 顺带补齐 `上次推进轮` 完成自愈（零额外 Token 成本）；
     - `stage === 4 && !known`：不进 `_dueAdvanceList` 无法借推进补齐，改为单轮限流（如至多 1 人）直接退池收尾，防升级后永久占槽卡死。
- **涉及文件**：`worldbook/00-header.ejs`、`worldbook/20-state-gate.js`、`worldbook/40-tpl-update.ejs`、`tests/worldbook.test.mjs`、`docs/stage0-spec.md`。

### I-4：低好感保底席与远方传闻门控衔接

- **现状与问题**：`worldbook/00-header.ejs` 在 5 席远方池中刻意保留了 2 席非高好感熟人（`absentFreshReserve: 2`、`freshMaxAffection: 50`），但 `docs/stage0-spec.md 4.1` 的「远方传闻 / 来信」当前草拟门槛为「好感度满 40（或锁定名单）」，导致好感度低于 40 的保底席位既吃不到传闻出口，又只能靠超期空转静默退池。
- **改法**（落地 4.1 传闻机制时二选一或组合处理）：
  - **方案 A（推荐，分层出口）**：保持「亲笔来信 / 确切进展（`public`）」维持高好感门槛（满 40 或锁定），同时允许同大区或同城镇的低好感 4 阶角色以极低频路人风声（`trace`）露一次尾声，并配合 I-2 缩短流动角色归档宽限。
  - **方案 B（纯加速周转）**：传闻仍只服务高好感 / 锁定角色，但对好感度低于 40 且处于 4 阶未获知的远方角色应用更短的静默归档周期，把显形资源留给核心角色、把周转速度还给池子。
  - **组合落地可能**：同大区/同城低好感 4 阶走极低频路人风声，远在他乡的低好感 4 阶直接走更短静默归档。
- **源码核查补充避坑点**：
  1. **不维护硬编码城镇邻接表**：当前原卡与读卡器无跨城拓扑数据，方案 A 的近距判定应限定为可稳定提取的**同大区前缀或同主城**（复用/扩展 `20-state-gate.js` 的 `_normalizeMainLoc` 口径），不硬编码“邻近城镇表”以免跨版本或换卡失效。
  2. **统一区域口径**：`stage0-spec.md 4.1` 原草拟条件为「不在场且不同区域」，落地方案 A 时需与「不在场但同大区/同城未碰面」口径对齐，避免自相矛盾。
  3. **低好感 4 阶 `trace` 收口动作与全局节流区分**：低好感 4 阶角色一旦通过 `trace` 路人风声露过一次尾声，直接同步置 `已获知: true`（下轮自然退池），由此省去单角色防复读标记；同时区分“单角色防复读”与“全局节流”——`上次传闻日` 仍作为全局冷却键服务 1~3 阶高好感的持续来信/传闻，低好感 4 阶 `trace` 触发时仍应受全局传闻冷却节流（或至少占用单轮至多 1 条配额），避免玩家回到大区后连续多轮被路人风声刷屏。
- **涉及文件**：`docs/stage0-spec.md`（先定口径），后续落地至 `worldbook/20-state-gate.js`、`worldbook/30-tpl-plot.ejs`、`worldbook/40-tpl-update.ejs`。

### I-5：可观测性与驻留 / 换队场景压测补齐

- **短期（`v0.1.0-test.4` 零前端阶段）**：
  - 在 `tests/worldbook.test.mjs` 补齐三组核心压测用例：
    1. 「单城连续驻留 40 天以上」模拟推进，统计 5 席远方池处于 `阶段: 4` 且 `已获知: false` 的占槽占比，量化 I-2 改动前后的周转差异，并验证 `命定契约` 流动角色保留 21 天长宽限；
    2. 「单日驻留 100 轮 + 在场离队/退池」场景，验证 I-6 的 7 席软溢位、在场冷却 `hardTurns` 保底，以及 I-7 的战后喘息、二阶段连战与思考块含战斗协议词不误锁边界；
    3. 「顺序连换 5 名面试队友、仅留第 5 人（含池内存在高好感 4 阶老队友、1 阶未获知离场角色、高好感暂离同伴，以及西幻 2 字简称低好感新队友）」与「负好感护栏 / 在池情绪烈度」场景，验证 I-6 两层闭环、三级腾挪顺位不锁死真正留队的新队友且不误杀高价值老弧光，同时确认 `-50` 离场杂兵被 `_cfg.absentMinAffection` 拦截、而在池翻脸跌至 `-50` 的前队友受 `Math.abs(affection)` 保护、不误占 `absentFreshReserve` 且重逢展露排位合理。
  - 真机调参或排障期如需快速判断当轮静默原因（主线礼让、战斗拦截、全队喘息、单人冷却或无合规候补），优先采用本地诊断脚本或默认严格关闭的调试开关，确保默认发版产物 100% 守住 `+0 Token` 红线。
- **中长期（`v1.x` 前端面板阶段）**：按 `docs/stage0-spec.md 4.3` 推进迷雾看板与一键上帝视角，从根上消除普通玩家的「装了没感觉生效」盲盒感。

### I-6：在场席防饿死、冷却回合保底与高频换队两层闭环

- **现状与问题**（`worldbook/20-state-gate.js` 三重结构卡点）：
  1. **离场溢位饿死在场席**：入池总闸写死 `_occupiedSlotCount < _cfg.maxActive`（6 席）。原本 `1 在场 + 5 离场` 满 6 席时，在场同伴一离队就变为 `0 在场 + 6 离场`，此后新队友被永久堵死在门外。
  2. **在场冷却缺回合硬阀**：`_isPresentWindowReached` 在有日期时要求 `daysElapsed >= reqDays && turnsElapsed >= reqTurns`，安全阀仅有 `hardDays`（5 天 / 14 天）而无 `hardTurns`；单日驻留上百轮时，只要退池一次全队即被 `_inPresentTeamGap` 锁死至翻天。
  3. **高频换队 / 顺序面试穿破软上限**：若仅给在场席加 7 席软上限，玩家顺序连换 5 位队友（如面试环节每人聊 3 轮、前 4 人被拒离场、只留第 5 人）时，宽松的在场过客门会让前 2 名淘汰者迅速占死 6、7 席并锁死真正留下的第 5 人。
- **改法**（全部零新增持久态字段）：
  1. **在场 1 席软溢位保护 + 硬上限（`maxSoftActive = maxActive + 1`，即 7 席）**：
     - 将 `20-state-gate.js` L325 外层选人总闸抬升至 `_occupiedSlotCount < _cfg.maxSoftActive`（7），将原本的 `_occupiedSlotCount < _cfg.maxActive`（6）下沉至 `canEnrollAbsent`；在场基础 1 席可借 7 席软上限防饿死，离场侧仍死守 6 席总闸不主动多招。
     - **注脚**：若未来调高 `maxPresentBorrowQuota` 使其大于 `maxPresentQuota`，借位分支同样须守住 `_occupiedSlotCount < _cfg.maxActive`（6 席），仅基础在场 1 席吃 7 席软上限。
  2. **在场冷却补 `hardTurns` 保底**：
     - 复用 `冷却` 节点既有 `轮` 字段，在 `00-header.ejs` 新增 `presentTeamGapHardTurns`（参考值 `24~30`）与 `presentCooldownHardTurns`（参考值 `50~60`），接入 `_isPresentWindowReached`，确保单日百轮不死机且不抢任务主线戏。
  3. **高频换队 / 面试两层闭环**：
     - **前置结构抽离**：将 `20-state-gate.js` L325 原包在总槽 `if` 块内的候补构建、防过客门与 `presentCands` 筛选抽离为独立辅助函数置于外层，供“正常入池路径”与“满 7 席腾挪路径”共同复用，避免两处条件漂移。
     - **第一层（源头减噪，拆开在场 / 离场防过客门）**：
       - 冷启动（`_occupiedSlotCount === 0 && !_hasCooldownObj`）继续免检；常规期在场候补去掉 `hasBg` 与低好感（`affection >= 5`）直通票，改为「`contracted` / 较高好感（参考 `15~20`）/ 持续多轮交互（满 4 轮）」。
       - **西幻短名与窗口适配**：现行 `20-state-gate.js` L270 中 AI 侧 `strictCount` 要求 `minCjkShortLen: 3`，会导致正文仅提 2 字简称的西幻译名（如 `艾拉·维斯特` 只提 `艾拉`）全落入 `looseAiCount`。对 `r.present === true` 的在场候补，回合桶统计允许计入 `looseAi`（人已在场误判率极低，离场侧维持原严格口径），并将 `00-header.ejs` 的 `recentMentionWindow` 从 `12` 放宽至 `16`（约 8 轮；改码时顺带核对现有单测对离场窗口回溯的断言边界）。
       - **按用户发言开桶归并**：持续交互轮次不按消息奇偶下标机械配对（防 Continue、玩家连发或开场白错位），改为按每条 `isUser === true` 开启新回合桶（首条用户消息前的开场白单算一桶），同桶内用户或 AI 任一命中即记 1 轮。
     - **第二层（满 7 席精准无痛腾挪，不写冷却）**：仅当 `curPresentInPool === 0`、`_occupiedSlotCount >= _cfg.maxSoftActive`、存在合规在场候补、`!_mainEventActive && !_inPresentTeamGap`、`_retireList.length === 0` 且 `_dueAdvanceList.length < _cfg.maxAdvancePerTurn` 时触发，单轮至多移出 1 名离场角色（仅 `remove` 出 `活跃`、**不写入 `冷却`**，防其稍后路过同场误触全队喘息；此时离场仍有 6 人，下轮不会被离场侧抢位）：
       - 严格排除 `e.muted`（礼让羁绊线）与本轮已入 `_dueAdvanceList` 的角色（防同轮推进与移除 Patch 冲突）；所有顺位均限定 `!e.present && !e.muted`；
       - **第一顺位**：`e.stage === 1 && e.known && !e.rel.contracted` 且情绪烈度 `Math.abs(e.rel.affection)` 低于保护线（复用 `freshMaxAffection` 或定为 `< 40`，防误伤刚“暂离独办”的高好感同伴或翻脸离队的强负好感宿敌），按 `Math.abs(e.rel.affection)` 升序挑选；
       - **第二顺位**（无第一顺位时）：`e.stage === 1 && !e.known && !e.rel.contracted` 且情绪烈度低于保护线（尚未跨出第 1 阶且玩家从未见过其目标，移出叙事连续性损失为零，同顺位内按低情绪烈度 / 更晚入池优先）；
       - **第三顺位**（无前两顺位时）：`e.stage >= 4 && !e.rel.contracted`，按低情绪烈度（`Math.abs(e.rel.affection)` 升序）/ 高 `elapsed` 优先（先保契约角色重逢结局，且与前两顺位口径统一）；若 7 名离场均为核心/中后期弧光则不强杀，守住硬上限。
     - **提示词对齐**：`worldbook/40-tpl-update.ejs` 退池说明括号补充“或满池腾位”，避免强模型看到 1 阶角色归入“弧光结案退池”产生理解冲突而漏删。
  4. **离场负向护栏与情绪烈度全链路口径收平**：
     - **离场自动入池负向护栏**：在 `00-header.ejs` 新增 `_cfg.absentMinAffection: -15`（避免硬编码魔法数字），在离场自动候选过滤层统一要求 `r.contracted || r.affection >= _cfg.absentMinAffection`（未来接入面板或 `v1.0` 时顺手拼接 `|| r.locked || r.inConflict`）。一条条件同时封死现行 `curAbsentInPool < 2` 免检、`hasBg`、`strictCount >= 2` / `recentBoostRank` 反超与保底席归类四个负好感杂兵后门，并保留 `-15 ~ 0` 的冷淡/别扭熟人兼容 v0 温和生活感基调；`_sortCandidate` 与在场过客门继续维持正向好感，守住“v0 不给强负好感自动开直通票”原则。
     - **在池情绪烈度收平（`Math.abs(affection)`）**：除上方满 7 腾挪三级顺位外，同步将 `20-state-gate.js` 的 `_sortRevealEntry`（含 `>= 20` 高烈度分档）与 `_isFreshCandidate`（`!r.contracted && Math.abs(r.affection) < _cfg.freshMaxAffection`）改用 `Math.abs(affection)`——既确保已入池宿敌/翻脸前队友重逢展露排位不输给普通低好感熟人，又防止已离队的 `-50` 前队友在 `curAbsentFreshCount` 中被误算成占掉 `absentFreshReserve` 的低好感保底熟人。
- **涉及文件**：`worldbook/00-header.ejs`、`worldbook/20-state-gate.js`、`worldbook/40-tpl-update.ejs`、`tests/worldbook.test.mjs`。

### I-7：战后喘息轻锚点（脱战首轮精准余波）

- **现状与问题**：紧张任务期间经常夹杂多场战斗，战斗中双条目全静默合理让路，但刚脱离战斗的下一轮若未撞上每 3 轮的机械节拍，队友表现容易回到冰冷静默，错失任务链里最具活人感的天然情绪窗口。
- **改法**（零新增持久态字段）：
  - **统一轻量去噪口径（`_stripCombatNoise`）**：在 `worldbook/10-adapter.js` 抽取共用辅助函数 `_stripCombatNoise`（仅剥离 `<think>` / `<thinking>` / `<thought>` / `<UpdateVariable>` / `<!-- -->`，**保留 `<details>`** 防止误吞被包裹的战斗日志），由 `_inCombat` 与战后喘息检测共同消费——避免推理模型在思考块里复盘 `{行动顺序}` 把 `_inCombat` 误锁为 `true` 而吞掉本该亮起的战后喘息。
  - **触发条件**：`!_inCombat && _lastUserIdx >= 0 && _presentCount > 0`，且末条玩家消息前紧邻 1 条可见 AI 回复经 `_stripCombatNoise` 去噪后包含 `{战斗结算}`。
    - 串接 `!_inCombat` 可天然兼容「同条先 `{战斗结算}` 后伏兵杀出再起 `{行动顺序}`」的二阶段连战（见 `tests/worldbook.test.mjs` L1148），不会在连战中误触喘息；要求 `_lastUserIdx >= 0` 排除纯开场白。
  - **门控接入与互斥**：
    - `20-state-gate.js` 末尾 `_hasPlotOutput` 必须并入 `_showPostCombatBreather`，否则非 3 轮节拍的脱战首轮会被门控吞成空串。
    - `30-tpl-plot.ejs` 中战后余波与常规 `群像基调` 走 `if / else if` 互斥，不同时叠加；
    - 战后喘息轮同步压制 `_showPresentGoalBeat`（`&& !_showPostCombatBreather`，顺延至下一常规节拍），绝不在刚脱战时塞入个人生活挂念。
  - **文案边界**：仅 1 句极轻战后余韵引导（按人设照应伤势、点评刚才的配合或流露劫后余波），并补全脱险与转场兜底——严守 `AGENTS.md` 零具象举例铁律，采用抽象边界表述（如“若仍未脱险、再起交锋或剧情已跨时切场则跳过不提”，不加括号具象举例）。
- **涉及文件**：`worldbook/10-adapter.js`、`worldbook/20-state-gate.js`、`worldbook/30-tpl-plot.ejs`、`tests/worldbook.test.mjs`。

---

## 三、已否决方向与防回潮备忘

- **不引入「后台空转蓄水窗口」（同地轻织网 / 传闻草稿预热 / 提前静默归档）**：
  - **区分“好静默”与“坏静默”**：在紧张任务与战斗期间，大多数轮次维持 `+0 Token` 彻底让路是保护主模型注意力与 JSON Patch 准确率的架构优势，不应为了消除“空转感”而强行唤醒更新条目；真正需要修的只是上述死锁（I-6）与停摆兜底（I-2、I-3）。
  - **同地轻织网（不涨阶定时刷 `现状`）**：单模型架构下每唤醒一次 `40-tpl-update.ejs` 均须携带完整协议头与上下文，换来的仅是玩家不可见且下次正常推进即被覆写的 30 字现状，实质为后台版“高级喝茶”（现行 `_getSameLocPeers` 已在入池与正常推进轮零额外成本搭车实现同城关联）。
  - **提前生成传闻草稿存库**：违背极简持久态红线且极易因后续推进或提前重逢变为过期脏数据；传闻应于回城/闲暇送达轮直接读取角色实时 `目标 + 现状` 现场渲染。
  - **单日提前静默归档 4 阶角色**：玩家在同日任务尚未回城重逢前即提前抹掉 4 阶角色，会直接剥夺重逢展露体验。
