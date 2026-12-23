- **消息编号**：`#SP-002-R`
- **更新时间**：`2026-12-23 21:59`
- **基准版本**：`v0.3.0-test.3` / 前端 `v0.1.0-test.8`（只读工作区）
- **状态**：`待本地端审阅消化`
- **回传对应**：`docs/collab/brainstorm-split-party.md`（`#SP-002`）

---

## 1. 核心结论与风险评级

- **综合评级**：**中低风险（可进入 `v0.4.0` 实施）**。已拍板的「温和分流 + 单槽小队 `同行` + `随行阈值` + `汇合` 软信号」方向与现有调度内核、配置白名单和前端写回栈高度兼容，无架构级硬冲突。
- **实施前必补的 3 个关键设计修补**：
  1. **`同行` 幽灵残留与门槛穿透**：`15-upstream-yield.js:104-106,174-175` 只把角色放进 `upstreamReleaseSet`，若 B 仅挂在 A 的 `同行` 中且无独立槽，不会自动剔除；同时 `expeditionMinAffection: 40`（`00-header.ejs:32`）只校验槽主 A。必须每轮读取时过滤 `!_relMap[n] || muted || _blockedSet || upstreamRelease`，并在 `远征` 槽强制复用同行者的好感/契约校验。
  2. **分流提醒反复刷屏与挽留后机械复读**：`_beatHit` 每 3 轮触发一次（`25-pool-and-gate.js:210`）。若 AI 漏改原卡 `在场: false` 或 `<user>` 已挽留，无节制提示会连环刷屏。须新增 `_showSplitBeat`（达阈值 + 非战/非主线/非终局 + 过冷却），并在挽留或未变时拉长冷却。
  3. **写回白名单吞键与四重静音总闸**：前端 `commit.js:26-33,120-141` 会静默丢弃未收录在 `ALLOWED_CONFIG_KEYS` 的新键；同时 `随行阈值 = 4` 默认值必须并入四重静音总闸（`_mainEventActive` / `_inCombat` / `_bondIs100Active` / `_storyClimaxQuiet`），且注意旧单测夹具中存在 4 处 `>= 4` 人在场用例。

---

## 2. 6 大难题逐项定稿结论与精准 Schema / 规则矩阵

### 难题 1：T 轮离队 → T+1 轮自然合槽与防双开槽

- **现状基线**：`25-pool-and-gate.js:282,343` 仅扫描 `!_activeMap` 的离场候补且单轮默认推 1 人；第 T 轮可能仅命中 `30-tpl-plot.ejs` 群像基调，而 `40-tpl-update.ejs` 因无活跃槽可写而空输出（`26-rumor-mail.js:172`）。
- **场景 A（离开者原在场活跃池）**：第 T 轮 `40` 若空输出，第 T+1 轮调度器识别「同地且刚由 `present` 转为离场」的活跃槽 A/B/C，保留 1 个领衔槽 A，将 B、C 并入 `A.同行` 并 `remove` 多余槽（**免写冷却**）。
- **场景 B（离开者原全不在活跃池）**：维持单轮默认仅选 A 入 `_newEnrollList`（天然不双开）；若未来放宽 `maxNewEnrollPerTurn >= 2`，则维护 `_enrolledPeerSet` 排除与本轮已选槽主同组/同批离场的 B、C，从源头杜绝双开槽。
- **`40-tpl-update.ejs` 新入池起念最低 Token 引导**：挂在 `40-tpl-update.ejs:48` 新入池分支内，仅 1 句——`同行` 仅收纳本次随领衔人结伴离场者（最多 2 人，无则省略该键），严禁将 `sameLocPeers`（`25-pool-and-gate.js:71`）中无关的同地熟人硬凑入组。
- **`同行` 全生命周期状态机不变量**：
  - **不变量**：1 领衔 + 最多 2 同行 = 3 人，仅占 1 活跃槽（`20-state-core.js:285`）；同行成员严禁另开独立活跃槽。
  - **在池推进**：同行成员随领衔槽统一走表推进（`25-pool-and-gate.js:126`）。
  - **成员提前回场 / 被上游接管 / 屏蔽**：仅将其从 `A.同行` 剔除，免写冷却，不拆散 A 槽。
  - **领衔人回场**：剥离仍处于离场态的同行成员（不强写冷却，待下轮自然调度或独立接续）。
  - **整槽结案（`阶段 >= 4`，`20-state-core.js:164`）**：整槽移除；仅领衔 A 写冷却/印记（锁定豁免的成员按难题 3 规则次轮续演）。

### 难题 2：防强拆 / 防挽留复读 & 原卡 `在场: false` 落点

- **门控节拍**：在 `_beatHit`（`25-pool-and-gate.js:210`）上叠加独立布尔门控 `_showSplitBeat`：仅当 `随行阈值 > 0`、` _presentCount >= 随行阈值`、非战斗/非战后余波/非主线/非终局、且未处于分流提示冷却内时放行。
- **零具象提示词表述**（放 `30-tpl-plot.ejs:5` `群像基调` 条件块内）：在场人数较多且无紧要共事时，允许部分角色依自身事务自然提出先行分流，硬性保留至少 1~2 人随行；若 `<user>` 挽留，或正值团聚、共事、危急节点，则全员留场且短期内不再重提。
- **原卡 `在场: false` 提醒落点评估**：
  - 单放 `40-tpl-update.ejs`：会漏掉该轮 `update` 空输出场景（`26-rumor-mail.js:172`），导致模型只写剧情离开却漏改原卡 `在场`。
  - **推荐双侧分工**：`30-tpl-plot.ejs:5` 仅在 `_showSplitBeat` 命中时轻提醒「若角色在正文中明确告别离开，同步写出其去向并将原卡对应 `在场` 设为 `false`」；`40-tpl-update.ejs:82` 做结构化兜底。

### 难题 3：`同行`（A 槽含 B、C）× 现有 6 键 `/配置` 与前端写回交互矩阵

| 动作 / 配置键 | 确定性规则 | 源码依据 |
|---|---|---|
| **屏蔽 B（`暂不登场`）** | **调度侧过滤 + 延迟清理**（对齐不强删活跃卡原则）：写回仅清 B 的锁定/预约/推进并写入屏蔽，不删 A 槽；调度侧渲染/推进/展露过滤 B，下轮 Patch 顺带从 `A.同行` 移除 B。 | `actions.js:559-610`、`20-state-core.js:52-61`、`25-pool-and-gate.js:37,127,202` |
| **锁定 B（`常驻关注`）** | **整组保护 + 退池接续**：A 槽受 `_lockedSet` 保护免于满池腾挪（`evictBase`）；A 正常结案退池时，B 免写退池冷却与印记，次轮由优先级 `0.5` 自动续演（独立领衔或再同行）。 | `25-pool-and-gate.js:416-447,562`、`20-state-core.js:201` |
| **预约 B（`下回登场/即将远行`）** | **拦截提示（不抽离单飞）**：前端检测 B 在 `A.同行` 中，名册标示「与 A 同行」并禁用/拦截预约按钮（加 `title` 提示）；调度侧同理跳过已同行目标，防同轮双写冲突。 | `actions.js:256-263`、`20-state-core.js:306-310`、`25-pool-and-gate.js:401` |
| **A 点 `推进`** | `推进` 绑定领衔 A，触发时整槽（A+B+C）同步推进 1 格并刷新 A 的 `上次推进轮`；B/C 不单占 `推进` 名额。 | `actions.js:211-225`、`20-state-core.js:317-332` |
| **A 改派远行/日常** | `switchTrack` 仅支持离场槽；整槽移出活跃、免写冷却、A 写目标轨 `预约`；B/C 随槽解散且不写冷却，撤回时恢复原 `同行`。 | `actions.js:365-425` |
| **A 暂别（`retireActive`）** | 移除 A 槽并清 A `推进`；非锁定/非屏蔽/非在场远征时，**推荐仅 A 写冷却**（与自然结案不变量一致；如需防 B/C 瞬回，可配置全员写冷却但须豁免锁定/屏蔽者，详见第 4 节拍板项 #2）。 | `actions.js:495-507`、`20-state-core.js:201-206` |
| **B 进入 A `同行`** | **清理旧冷却与旧印记**（与预约/锁定直入对齐）；若 B 原有印记，仅提取作单轮前情接力后移除，防 `22-imprint-unfreeze.js` 重复解冻。 | `25-pool-and-gate.js:500-519`、`actions.js:340-341`、`22-imprint-unfreeze.js:32-34` |

### 难题 4：新增两个配置键（`随行阈值` + `汇合`）精准 Schema 与自失效机制

- **`随行阈值`**（对照 `config.js:24-67`、`20-state-core.js:76-90`、`actions.js:644-695`）：
  - **路径**：`/事件/群像助手/配置/随行阈值`
  - **合法值域**：`0`（彻底关闭）或整数 `3~8`，默认 `4`。
  - **兼容与归一化**：缺失或等于默认 `4` 时**不落盘**（保证旧存档零变化）；正则 `/^-?\d+(?:\.\d+)?$/` + `Math.trunc`，非法文本回退 `4`，`<0` 归 `0`，`1~2` 向上夹取 `3`，`>8` 夹取 `8`。
- **`汇合` 软信号**（对照 `推进`：`20-state-core.js:317-332`、`actions.js:127-143`、`30-tpl-plot.ejs:9,27`）：
  - **数据结构**：`{ [领衔角色名]: reqTurn }`（`reqTurn` 为点击时的 `_turnIndex` 整数），**同轮上限 2**（对齐 `maxManualAdvanceChars`）。
  - **Zero-Model-Clear 自失效条件**：满足以下任一即静默忽略（并由前端下一次写回时 GC）：
    1. `_turnIndex <= reqTurn`（防删楼/回档误触发）；
    2. 领衔角色已回场（`present === true`）；
    3. 角色不在活跃池或已退池；
    4. 角色被屏蔽或处于上游礼让期；
    5. **TTL 过期**：`_turnIndex - reqTurn > 6`（如选 `8` 同理，详见第 4 节拍板项 #3）。
  - **门控与台前表现**：战斗/危机/主线/终局（`_mainEventActive` / `_inCombat` / `_bondIs100Active` / `_storyClimaxQuiet`）暂停递契机且**不消耗 TTL**；`40-tpl-update.ejs:8,10` 严禁模型改写 `/配置`；**仅在 `30-tpl-plot.ejs` 递 1 句自然汇合契机**，不强制加速后台推进（避免与 `推进` 职责重叠）；单人与小队槽统一绑定领衔名、整槽共享。

### 难题 5：最新 `frontend/src/*` UI 落点与写回/撤回衔接

- **现有结构核实**：
  - 顶栏与 Tab：`.ea-header` / `.ea-tabs`（`render.js:76-94`）；悬浮撤回条 `.ea-capsule`（`render.js:114-142`、`styles.css:340-405`）。
  - Tab 2 设置区：`手记设置与记录` `.ea-setting-row`（`render.js:518-532`）；数值保存控件 `save-imprint-limit`（`render.js:480-484`）。
  - 活跃卡 3 钮上限：`.ea-card-ops` 固定 `toggle-lock` + 离场专属 `toggle-advance` + `toggle-more`（`render.js:354-363`、`styles.css:675-727`），溢出菜单 `.ea-more-menu` 含换轨与暂别（`render.js:359-362`）。
  - 邀约名册：chips 筛选、`.ea-pill` 徽标、`ea-roster-btns` 4 钮（`render.js:537-616`）。
  - 写回与撤回：共享串行锁 `__questHelperCommitQueue`（`commit.js:11,347-349`）、`ALLOWED_CONFIG_KEYS` 白名单裁剪（`commit.js:26-33,120-141`）、前端 `isActionBusy` 8s 锁（`render.js:108,165`）与单槽 `pendingUndoFn`（`render.js:107,172`）。
- **3 项新增 UI 精准落点（零撑高）**：
  1. **`随行阈值` 滑块**：置入 Tab 2 `.ea-setting-row`（`render.js:518-532`），`<input type="range">` **仅绑 `change` 事件**（`render.js:972`）而非 `input`，避免拖动时连续触发 `isActionBusy` 丢帧或队列拥堵；文案对齐「随行阈值（0=关闭 / 3~8）」，默认 `4`。
  2. **`同行` 关系展示**：活跃卡放 `.ea-name-row` 复用 `.ea-peer-badge`（`render.js:346-352`、`styles.css:768-783`，`nowrap` 单行不撑高），显示 `随 A 同行` / `同行2人` 并复用 `highlight-peers`；邀约名册复用 `.ea-pill`（`render.js:569`）标「与 A 同行」，并在 `render.js:574-575` 禁用 `排入日常 / 安排远行` 且加 `title` 提示。
  3. **「期待汇合」按钮**：遵守 3 钮上限（`render.js:354-363`），仅限离场槽，置入 `.ea-more-menu`（`render.js:359-362`）`switch-track` 之上，与 `toggle-advance`（下回推进）明确区隔；生效态在 `.ea-foot-line`（`render.js:334`）追加行内短签提示。
- **写回与撤回衔接防坑**：
  - `commit.js:26-33,120-141` 必须同步加入 `'随行阈值'` 与 `'汇合'` 并设归默认删键（阈值 `=== 4`、汇合空对象），否则会被 `sanitizeEnsembleRoot` 静默吞掉；
  - 「期待汇合」属幂等自失效开关，点击即切换即可，**不抢占 5s 单槽 `pendingUndoFn`**（`render.js:107`）；
  - 同步更新 `config.js:22-72,88-120`（`WB_CFG` 与只读桩）及 `reader.js:659-673,742-763,914-974,1084`（规范化读取、名册禁约与安全诊断快照）。

### 难题 6：提示词合规、Token 红线与《任务助手》双开极限漏洞

- **提示词与静态检查红线**：
  - `tools/check-repo.mjs:115-123`：严禁具象词（如东门、进面粉、失火、封城、公开暴动、喝茶）。
  - `tests/01-core.test.mjs:51`：严禁后行断言正则 `(?<![=!])`；`:56,1021`：无触发/战斗态必须双条目严格空串（`+0 Token`）。
  - `tests/08-persona-and-prompt-v021.test.mjs:313,341`：禁“观望/暂缓”，须保持现代书面语；新增片段仅挂在 `30-tpl-plot.ejs` / `40-tpl-update.ejs` 的对应触发分支内。
- **《任务助手》双开极限边界**：
  - **B 触发剧情/羁绊/退场/已故**：`15-upstream-yield.js:104-106,174-175` 仅入 `upstreamReleaseSet`，必须在读取层主动过滤 `A.同行` 中的已故/隐藏/上游占用者。
  - **远征好感门槛穿透**：`00-header.ejs:32`（`expeditionMinAffection: 40`）仅卡槽主 A；须禁止低好感未达标者挂入 `远征` 槽 `同行`。
  - **终局/危机/事件链**：分流与 `汇合` 软信号统一受 `10-adapter.js:194`（`_mainEventActive`）、`:398`（`_inCombat`）及 `15-upstream-yield.js:150,176-183`（`_bondIs100Active`、`_storyClimaxQuiet`）四重静音总闸压制。

---

## 3. 对现有 `worldbook/*`、`frontend/src/*` 与 `tests/01~11` 的精确影响清单

- **受 `随行阈值 = 4` 默认值直接撞穿的旧单测夹具（4 处）**：
  - `tests/01-core.test.mjs:965-974`（8 人在场，`:1016-1017` 断言双空）
  - `tests/02-pool-cooldown.test.mjs:366-370`（4 人在场）
  - `tests/02-pool-cooldown.test.mjs:615-619`（4 人在场）
  - `tests/04-imprint-i8.test.mjs:276-280`（4 人在场）
- **受新增 `/配置` 键影响的单测（2 处）**：
  - `tests/11-frontend-writeback.test.mjs:169-192`（硬断言配置 6 键归默认即删整节点 → 须同步扩为 8 键归默认删整节点）
  - `tests/09-schedule-config.test.mjs:38-42`（全默认闲置轮双空）与 `:64-68`（对 `/配置` 保护短语做精确 `replace` 比对）
- **拟修改核心文件清单（供本地端排期实施）**：
  - `worldbook/`：`00-header.ejs`、`20-state-core.js`、`25-pool-and-gate.js`、`30-tpl-plot.ejs`、`40-tpl-update.ejs`（版本递增至 `v0.4.0-test.1`）
  - `frontend/src/`：`config.js`、`commit.js`、`reader.js`、`actions.js`、`render.js`、`styles.css`
  - `tests/`：调整上述受影响夹具，并补齐 `同行` 合槽/退池、`随行阈值` 归一化、`汇合` TTL 自失效与四重静音压制单测。

---

## 4. 残留的极少数待 lili 最终拍板项（≤ 3 项）

1. **`随行阈值` 默认与旧单测夹具策略**：按方案默认 `4` 并把 4 处旧单测夹具显式设 `随行阈值: 0`（或随新预期更新断言）？**建议**：更新夹具并新增专项用例验证默认 `4` 与 `0` 关闭。
2. **手动 `retireActive` 暂别小队时的冷却归属**：仅领衔 A 写冷却（推荐，与自然结案不变量统一），还是整组 A+B+C 全写冷却（防止 B/C 下一轮瞬回，锁定/屏蔽者豁免）？
3. **`汇合` 软信号 TTL 默认轮数**：`6` 轮（节奏紧凑，推荐）还是 `8~10` 轮（更宽松）？
