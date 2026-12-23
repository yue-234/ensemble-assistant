# 网页端回传 · Mode A 4 路纯红队极限排雷报告（#SP-003-R）

- **交接单编号**：`#SP-003-R`（对应 `#SP-003` / `brainstorm-split-party.md`）
- **日期**：`2026-12-23`
- **审阅基线**：世界书 `v0.3.0-test.3`（`worldbook/00-header.ejs:4`） / 前端 `v0.1.0-test.8`（`frontend/src/config.js:4`）
- **状态**：`待本地端审阅消化`
- **审计范围**：严格只读核验 `worldbook/*`、`frontend/src/*`、`tests/*`、`tools/check-repo.mjs` 与 `from-web-split-party-r2.md`；未改动任何仓库源码、配置或既有交接文档。

---

## 1. 总评与坑位严重度分级表

### 总评

`from-web-split-party-r2.md` 在核心方向（单槽 `同行` + 弱节拍分流 + 期待汇合软信号）上未破架构底线，但直接按 R2 方案落代码会触发 **11 处 P0 级硬炸点**（双槽泄漏、无状态自相矛盾、RFC 6902 数组索引错删、半路回队经历静默蒸发、前端 `commit.js` 静默抹除新配置键、`directInsertActive` 与 5 秒撤销双槽穿洞）以及 **10 处 P1 级逻辑漏洞**、**4 处 P2 级边缘与测试误报**。

此外，R2 方案中存在 **3 处无状态自相矛盾**，在仅依赖 `stat_data` + `getChatMessages`（`_turnIndex`）的无状态 EJS 模型下根本不可实现，必须直接修直或砍掉：
1. **`汇合` TTL 声称「战斗/大事件暂停不扣轮数」**：配置仅存 `{ 角色名: reqTurn }`，无历史暂停计数，不可能排除暂停轮数 -> **改为纯固定 12 轮窗口 `0 < _turnIndex - reqTurn <= 12`**，以宽窗口自然吸收战斗/大事件。
2. **挽留后动态延长分流冷却**：`/事件/群像助手` 无分流冷却键，无法感知上一轮是否触发或被挽留 -> **直接砍掉动态冷却**，改用无状态低频奇数拍位 `_beatSlot % 4 === 1`（第 `4, 16, 28, 40...` 轮，每 12 轮 1 次）。
3. **T+1 自动合并既有活跃槽（R2 场景 A）**：活跃槽仅含 8 个标准键，无状态脚本无法区分「刚从在场离队（`已获知: true`）」与「原本缺席且刚收过传闻/已获知」 -> **彻底砍掉跨轮自动合并旧槽**，`同行` 仅允许在**新入池缺席领队槽**时内联写入，既有独立槽保持独立。

### 坑位严重度分级表

| 级别 | 编号 | 落点（文件:行号） | 一句话根因 | 一句话最小定稿修补 |
| :--- | :--- | :--- | :--- | :--- |
| **P0** | RT1-1 | `worldbook/25-pool-and-gate.js:285` | `baseEligible`、`_reserveEntries`、`_lockedList` 仅排除 `!_activeMap[r.name]`，未排除 `A.同行` 成员，导致同行角色被二次入池形成双/三槽。 | 派生确定性 `_peerOwnerMap`（忽略自引用与已在 `_activeMap` 者，先到有效领队胜出，单槽上限 2 人），三处统一追加 `&& !_peerOwnerMap[r.name]`。 |
| **P0** | RT1-2 | `worldbook/00-header.ejs:15`, `25-pool-and-gate.js:356` | R2 场景 A 试图在 T+1 把既有活跃槽合并进 `同行`，无状态脚本无法识别「同轮离队」且会破坏 `maxEnrollPerTurn = 1` 节奏锁。 | 彻底砍掉旧槽自动合并，硬锁 `maxEnrollPerTurn = 1`；仅新入池缺席槽可带 `同行`，已有独立槽保持独立。 |
| **P0** | RT1-3 | `worldbook/25-pool-and-gate.js:208-213` | 分流阈值若按物理在场总数计算，会把已静默（`muted`）或屏蔽（`_blockedSet`）角色算入，且未校验可离队人数，可能逼走锁定角色或跌破 1~2 人留守下限。 | 分流门槛一律按 `_presentCount`（`_eligiblePresentList.length`）计数，且必须同时满足 `_splittableCount >= 1`（排除 `_lockedSet` 与 `_storyFrozenSet`）。 |
| **P0** | RT2-1 | `worldbook/40-tpl-update.ejs:19` | 现有规则写死「每次推进仅按子路径更新既有标准键（……严禁新增自定义字段）」，与可选键 `同行` 直接冲突。 | 明确 `同行` 为可选标准键（无同行时省略该键），仅禁止非标准自定义字段。 |
| **P0** | RT2-2 | `worldbook/40-tpl-update.ejs:22-31, 38-62` | 若在 `_buildEnrollRecTpl(c)` 中预置 `"同行": "<可选>"` 或 `"同行": []`，弱模型会照抄脏占位符或写入空数组。 | 保持 8 键固定模板不变；仅在缺席入池提示旁附 1 行条件规则：确有同离者才内联 `"同行": ["角色名"]`（1~2 非空串），否则严禁写该键（禁写 `[]`）。 |
| **P0** | RT2-3 | `worldbook/40-tpl-update.ejs:99-116` | 让 LLM 自算 RFC 6902 数组下标 `/同行/0` 在多删时必触发索引偏移错删，且与父槽 `remove /活跃/A` 同时输出会触发目标不存在报错。 | 严禁索引 Patch；JS 预计算整键 Patch（余者非空 `replace .../同行`，清空则 `remove .../同行`），单槽聚合为 1 条，父槽退役时压制子 Patch，无条件+条件清理并存时给互斥二选一分支。 |
| **P0** | RT3-1 | `worldbook/30-tpl-plot.ejs`, `40-tpl-update.ejs` | 同行角色 `B` 半路先回队时，若 `maxRevealPerTurn = 2` 已满或场景紧张被模型跳过揭晓，无条件把 `B` 移出 `A.同行` 会令其共同经历永久蒸发。 | 将 `B` 移出 `A.同行` 条件绑定到「`B` 抢到揭晓名额且正文完成揭晓」（`A.已获知` 保持 `false`）；仅 `A` 退役或 `B` 触发 `upstreamRelease`/删除/隐藏/屏蔽时走无条件剥离。 |
| **P0** | RT3-2 | `worldbook/22-imprint-unfreeze.js:32, 108` | 印记与剧情解冻检查仅看 `_activeMap[name]`（领队），忽略 `A.同行`，`B` 回队时会同时触发印记/解冻与同行揭晓双撞车。 | 改查 `_activeMemberMap`（领队 + 有效同行）压制重复解冻/印记撞车，并在 `40-tpl-update.ejs` 禁止把带未消费印记或剧情冻结的角色塞入 `同行`。 |
| **P0** | RT4-1 | `frontend/src/commit.js:26-33, 87-149` | `ALLOWED_CONFIG_KEYS` 漏掉 `'随行阈值'` 与 `'汇合'`，任意其他配置写入都会静默清空二者；`sanitizeEnsembleRoot` 未清洗 `活跃[*].同行`。 | 将两键加入 `ALLOWED_CONFIG_KEYS`；严格校验 `随行阈值` 为 `{0, 3..8}` 且 `!== 4`（严禁 `if (n)` 或 `Number(null)` 把空值变 `0`）；在 `commit.js` 增加 Layer 1 纯结构+跨槽去重清洗。 |
| **P0** | RT4-2 | `frontend/src/actions.js:234-276, 279-352` | `reserveTrack` 与 **`directInsertActive`（R2 漏查）** 仅查 `activeMap.has(name)`，玩家给同行者 `B` 自定义目标直插会瞬间造出双槽。 | 抽共用 `buildPeerOwnerMap(active)`，当 `peerOwnerMap.has(name)` 时统一拦截 `reserveTrack`、`directInsertActive`、`toggleManualAdvance`。 |
| **P0** | RT4-3 | `frontend/src/actions.js:355-436, 452-522`, `render.js:537-616` | `switchTrack`/`retireActive` 漏清/漏撤销 `cfg['汇合'][name]`；5 秒撤销恢复 `prevActive`（含 `同行: ["B"]`）未检测窗口期内 `B` 是否已新入池导致双槽；名册折叠区仍暴露同行者 `roster-custom-goal`。 | 快照并还原 `汇合`；撤销恢复 `prevActive` 前过滤掉已进入 `undoRoot['活跃']` 或其他槽 `同行` 的成员；名册折叠区对同行者禁用预约并隐藏 `<details class="ea-adv-details">`。 |
| **P1** | RT1-4 | `worldbook/20-state-core.js:285-290` | 若 `_curAbsentInPool === 5` 时 2 名在场活跃槽同轮离队，`_curAbsentInPool` 瞬时冲到 `7 > maxAbsentQuota(5)`，缺席余量算成负数。 | 缺席余量计算一律 `Math.max(0, _cfg.maxAbsentQuota - _curAbsentInPool)`，同时保留 `_occupiedNormalCount < _cfg.maxActive` 硬门，交由 `5.5` 自然淘汰回落。 |
| **P1** | RT1-5 | `worldbook/20-state-core.js:230-239`, `25-pool-and-gate.js:543-547` | `_cooldownRaw`/`_imprintRaw` 清理与 `5.5` `evictBase` 锁定保护仅检查领队 `e.name`，锁定同行者所在槽可能被误淘汰。 | 清理与 `evictBase` 保护统一识别 `_peerOwnerMap`：领队 `A` 或 `A.同行` 中任一有效成员在 `_lockedSet` 内，均保护槽 `A` 不被淘汰。 |
| **P1** | RT1-6 | `worldbook/25-pool-and-gate.js:210-213, 576-582` | `_beatSlot % 3 === 1` 在第 13 轮（`_beatSlot = 4`）会与 `_showPresentGoalBeat`（偶数拍位）正面碰撞。 | 改用奇数子集 `_beatSlot % 4 === 1`（第 `4, 16, 28...` 轮），且全量互斥 `!_mainEventActive && !_bondIs100Active && !_revealList.length && !_unfreezeList.length && !_showPostCombatBreather && !_rumorTarget && !_reunionTarget`。 |
| **P1** | RT2-4 | `worldbook/40-tpl-update.ejs:64-80, 99-116` | 未禁止 LLM 在推进时误改 `A.同行`、退役 `A` 时给同行者 `B` 顺手写 `/冷却/B` 或 `/印记/B`、或对无 `同行` 槽误用 `replace /同行`。 | 仅当本轮存在/可写 `同行` 时按需注入 1 行硬边界（否则 `+0 Token`）：禁止给 `同行` 成员单开活跃槽或写独立冷却/印记，常规推进严禁改写 `同行`。 |
| **P1** | RT2-5 | `worldbook/30-tpl-plot.ejs:5` | R2 在剧情条目（`order: 1160`）写入「将原卡对应在场设为 false」，既越层又与 `40-tpl-update.ejs:2` 严禁写 `/关系列表` 冲突。 | 改为纯叙事引导：「若角色本轮离队，正文中明确写出告别、离开当前场景与去向」，绝不提变量名或路径。 |
| **P1** | RT3-3 | `worldbook/26-rumor-mail.js:116-165`, `30-tpl-plot.ejs:31`, `40-tpl-update.ejs:95` | 低好感无契约领队 `A` 带契约同行 `B` 时，只查 `A` 会导致 `isHighFriend` 为假（永不发 `public` 传信）且漏过茶话会去重。 | 计算缺席有效群组成员 `groupMembers`，跨成员派生 `hasContractedMember` / `isHighFriend`，`mailSender` 优先契约 > 高好感（避敌对），茶话会去重同步升级为 `hasContractedMember`。 |
| **P1** | RT3-4 | `worldbook/20-state-core.js`, `25-pool-and-gate.js`, `26-rumor-mail.js` | 领队 `A` 先回队而 `B/C` 仍在场外（`stage < 4`）时，若硬做槽位过户（`remove A + insert B`）会破坏原子性与全部前端配置绑定。 | 禁止槽位过户；见 §3 Soul Check 二选一裁决：**推荐极简方案（领队回队揭晓后直接清空 `同行`）**，仅在明确接受跨 4 文件复杂度时才启用混合态外壳。 |
| **P1** | RT3-5 | `worldbook/15-upstream-yield.js:104-213`, `00-header.ejs:32` | 上游让位（`retiredSet` / `muted` / `upstreamRelease`）仅按领队判断，同行者被上游接管时不会被剥离，且 `远征` 未校验同行者好感门槛。 | 逐员过滤 `同行` 中的上游让位/退场成员（仅隐去/剥离该成员，不静默领队 `A`）；`远征` 槽对同行者同样提示不带低好感/敌对角色。 |
| **P1** | RT4-4 | `frontend/src/actions.js:539-619`, `render.js:322-327, 334, 348, 518-532` | `toggleBlock` 漏清 `汇合`；迷雾卡走 `.ea-fog-strip` 不走 `.ea-foot-line` 导致点击「期待汇合」无反馈；`highlight-peers` 滚不到无卡的同行者且挤压 360px 标题行；`range 0..8` 滑块经过非法值 `1,2` 且提交失败未回滚 DOM；`toggleReunion` 若照搬 `toggleManualAdvance` 会误禁 `stage >= 4`。 | `toggleBlock` 清理并撤销 `汇合`；`.ea-fog-strip` 同步显示汇合标记；同行徽章改为静态非点击副标签；阈值控件改 `<select class="ea-select">`（7 离散项 + 失败回滚）；`toggleReunion` 明确允许 `stage >= 4`。 |
| **P2** | RT2-6 | `worldbook/40-tpl-update.ejs:7-11`, `tests/09-schedule-config.test.mjs:64-68` | `09-schedule-config.test.mjs:64-68` 精确匹配字符串 `.replace('，且严禁修改、删除或覆写 `/事件/群像助手/配置`', '')`。 | 保留该保护句逐字不动，避免测试误红。 |
| **P2** | RT3-6 | `worldbook/10-adapter.js:347-390` | 契约领队 `A` 带无契约缺席同行 `B` 时，原卡会裁掉 `B` 的设定，`_buildHiddenBrief` 目前只为领队生成。 | 对缺席且 `!c.contracted` 的有效同行成员补 1 行紧凑简档（复用 `_buildHiddenBrief`）。 |
| **P2** | RT4-5 | `tests/09-schedule-config.test.mjs:38-42`, `tests/11-frontend-writeback.test.mjs:169-192` | 现行 6 键默认配置删除测试需扩展至 8 键（新增 `随行阈值`、`汇合`），且需覆测 `随行阈值: 0` 不被误当 falsy 删除。 | 补齐 8 键默认删键与 `随行阈值: 0` 保留断言。 |
| **P2（勘误）** | RT4-6 | `tests/01-core.test.mjs:965-1017`, `02-pool-cooldown.test.mjs:366-370, 615-619`, `04-imprint-i8.test.mjs:276-280` | **R2 报告的 4 处「在场 >= 4 测试必红」全系误报**：前三者运行于 `nonSysCount: 4`（`_turnIndex = 2`，非节拍轮），第四者运行于 `_turnIndex = 1`（`_beatSlot = 0` 偶数拍位且含 reveal+unfreeze）。 | 无需改动这 4 个既有测试，只需按 `_beatSlot % 4 === 1` + 互斥门实现即可全绿通过。 |

---

## 2. 修直后的完整无状态闭环规格（单页定稿版）

以下全部规则 **100% 仅由当前 `stat_data` 与 `_turnIndex` 计算得出**，零隐藏快照、零隐式计数器、零跨轮状态猜测。

### 2.1 入池、防双槽与 `_peerOwnerMap` 派生（`T -> T+1` 闭环）

1. **确定性读取与清洗（世界书 `20-state-core.js`）**：
   - 按 `Object.keys(_activeMap)` 既有顺序遍历活跃槽 `A`：
     - 仅当 `Array.isArray(rec.同行)` 时解析。
     - 逐项过滤：必须为非空字符串、去重、非领队自身 (`p !== A`)、**不在 `_activeMap` 中（独立活跃槽永远优先于同行挂载）**、未被前序领队占用 (`!_peerOwnerMap[p]`)、且该角色在 `_relMap` 中存在且未隐藏/未屏蔽/未触发 `upstreamRelease`。
     - 每槽最多保留 **2 名** 有效同行成员；登记 `_peerOwnerMap[p] = A`，同时构造 `_activeMemberMap`（含全部领队 + 全部有效同行）。
   - **原始脏数据（已删/隐藏/屏蔽/已独立成槽/自引用/超额/空数组）** 记录入 `_peerCleanupPlan[A]`，交由 §2.4 在更新阶段一次性整键清理；读侧始终使用清洗后的有效数组 `e.peers`。
2. **全链路防双槽（`25-pool-and-gate.js`）**：
   - `baseEligible`、`_reserveEntries`、`_lockedList` 全部追加 `&& !_peerOwnerMap[r.name]`。
   - **硬锁 `maxEnrollPerTurn = 1`**（`00-header.ejs:15`），**彻底移除「T+1 自动合并既有活跃槽」逻辑**。
   - `T` 轮多人离队后的 `T+1` 轮：
     - 若离队者均无活跃槽：按原优先级选 1 名缺席领队 `A` 新入池；更新提示允许 LLM 仅在「确有其他无槽角色与 `A` 同行离队」时于新槽对象内联 `"同行": ["B"]`（最多 2 人），且严禁为 `B` 另开 `/活跃/B`。
     - 若其中某人 `X` 本已有在场活跃槽：在场槽自然随离队转入缺席，**不与他槽合并**；若本轮缺席槽瞬时超出 `maxAbsentQuota(5)`，余量计算用 `Math.max(0, _cfg.maxAbsentQuota - _curAbsentInPool)` 防负，由 `5.5` 自然淘汰回落。
3. **跨模块成员感知**：
   - `20-state-core.js:230-239` 冷却/印记清理与 `22-imprint-unfreeze.js:32, 108` 均改查 `_activeMemberMap`，防止同行者回队撞车印记/剧情解冻。
   - `25-pool-and-gate.js:543-547` `evictBase` 锁定保护升级为：领队 `A` 或 `A.同行` 任一有效成员在 `_lockedSet` 中时，保护槽 `A` 不被淘汰。

### 2.2 多人在场分流节拍（无状态、零动态冷却）

- **配置键**：`/事件/群像助手/配置/随行阈值`
  - 合法值：`0`（关闭）或整数 `3..8`；默认值 `4`（为默认时删除该键，不持久化）。
  - 读取校验：仅 `typeof raw === 'number' && Number.isInteger(raw) && (raw === 0 || (raw >= 3 && raw <= 8))` 生效，其余回退 `4`（严禁用 `if (raw)` 或 `Number(null)`，防止 `0` 被吞或空值变 `0`）。
- **触发条件（全部同时满足才输出，否则 `+0 Token`）**：
  1. `_cfg.splitThreshold > 0`
  2. `_presentCount >= _cfg.splitThreshold`（其中 `_presentCount = _eligiblePresentList.length`，已排除 `muted` 与 `_blockedSet`）
  3. `_splittableCount >= 1`（`_eligiblePresentList` 中排除 `_lockedSet` 与 `_storyFrozenSet` 后至少有 1 名可离队角色，且离队后仍能自然维持至少 1~2 人留守）
  4. `_isBeatTurn && (_beatSlot % 4 === 1)`（即 `_turnIndex = 4, 16, 28, 40...`，每 12 轮 1 次；与 `_showPresentGoalBeat` 的偶数拍位 `1, 7, 13, 19...` 永不碰撞）
  5. **全量互斥门**：`!_mainEventActive && !_bondIs100Active && !_revealList.length && !_unfreezeList.length && !_showPostCombatBreather && !_rumorTarget && !_reunionTarget`
- **剧情提示（`30-tpl-plot.ejs`）**：仅用纯叙事软建议，**严禁出现 `/关系列表`、在场布尔值或具体情节举例词**（受 `tools/check-repo.mjs:115-123` 门禁约束）：
  - 引导 1~2 名有各自去向的角色自然提出分开行动（保留留守同伴）；若 `<user>` 挽留则顺从留下；若角色本轮离队，正文中明确写出告别、离开当前场景与去向。

### 2.3 半路回队防蒸发、领队单返与跨系统闭环

1. **同行者 `B` 先回队（`!A.present && B.present`）**：
   - `B` 进入 `_peerReturnRevealCandidates`，与正常领队回队共享 `maxRevealPerTurn = 2` 名额（领队完结/回队优先于同行回队）。
   - **仅当 `B` 抢到本轮揭晓名额时**：
     - `30-tpl-plot.ejs` 引导 `B` 仅以个人视角聊沿途见闻或近况，**不剧透领队 `A` 仍在推进的整件事结局**。
     - `40-tpl-update.ejs` 给出条件 Patch：**若正文已写 `B` 提及/聊起同行经历**，将 `B` 移出 `A.同行`（整键 `replace` 或清空 `remove`）；**若场景紧张未及展开**，暂不修改 `A.同行`（留待下轮），且 `A.已获知` 保持 `false` 不动。
   - **未抢到揭晓名额时**：本轮对 `B` 保持静默，`A.同行` 保持不变，防止经历静默蒸发。
2. **领队 `A` 先回队而 `B/C` 仍在场外（`A.present && some(!p.present)`）**：
   - **严禁做槽位过户**（绝不 `remove A + insert B`）。
   - **定稿推荐（极简闭环，见 §3 Soul Check）**：`A` 按既有规则正常揭晓/推进/退役；当 `A` 退役时整槽 `remove /活跃/A` 自然连带清空 `同行`（不给 `B/C` 写冷却或印记），后续由自然入池机制决定 `B/C` 是否独立开线。
3. **传信与茶话会去重（`26-rumor-mail.js:116-165`, `30-tpl-plot.ejs:31`, `40-tpl-update.ejs:95`）**：
   - 令 `groupAbsent = [A, ...e.peers].filter(m => !m.present && !m.upstreamRelease)`。
   - `hasContractedMember = groupAbsent.some(m => m.contracted)`；`isHighFriend = hasContractedMember || groupAbsent.some(m => m.affection >= 60)`。
   - `mailSender` 在 `groupAbsent` 中按「契约 > 非敌对最高好感」选 1 人署名，确保低好感无契约领队带契约同行时仍可发 `public` 传信；茶话会去重检查同步升级为 `hasContractedMember`。
4. **上游让位与无契约简档**：
   - `15-upstream-yield.js` 对 `同行` 逐员校验 `retiredSet`/`muted`/`upstreamRelease`：仅将该成员纳入 `uncondDropSet` 剥离，不牵连领队 `A`。
   - `10-adapter.js` 对缺席且 `!c.contracted` 的有效同行成员复用 `_buildHiddenBrief(rel)` 补 1 行紧凑简档。

### 2.4 确定性整键 JSON Patch 协议（`40-tpl-update.ejs`）

- **铁律 1（零索引 Patch）**：永远不让 LLM 写 `/事件/群像助手/活跃/<A>/同行/0`；全部数组删改由 JS 预算出整键目标值，每槽至多 1 条 Patch：
  - 目标数组非空：`{"op": "replace", "path": "/事件/群像助手/活跃/<A>/同行", "value": ["余下成员"]}`
  - 目标数组清空：`{"op": "remove", "path": "/事件/群像助手/活跃/<A>/同行"}`
- **铁律 2（父删压子）**：若领队 `A` 本轮在 `_retireList`（或发生整槽 `replace`），**严禁同时生成 `/活跃/<A>/同行` 的子路径 Patch**。
- **铁律 3（单槽单路径互斥）**：同一槽同时存在无条件清理 `uncondDropSet`（已删/隐藏/屏蔽/上游让位/脏数据）与条件清理 `condDropSet`（回队揭晓的同行者 `B`）时，JS 预算出 `baseArr = raw - uncond` 与 `afterArr = baseArr - cond`，在提示中仅给**互斥二选一单条 Patch**（正文已揭晓用 `afterArr`，未揭晓用 `baseArr`），严禁对同一 path 输出两条 Patch。
- **铁律 4（模板洁净 + 零测试回归）**：
  - `40-tpl-update.ejs:7-11` 逐字保留 `，且严禁修改、删除或覆写 \`/事件/群像助手/配置\``（守住 `tests/09-schedule-config.test.mjs:64-68`）。
  - `40-tpl-update.ejs:19` 改为允许标准可选键 `同行`（无则省略）。
  - `_buildEnrollRecTpl(c)` 维持 8 键固定模板，**绝不写入 `"同行": []` 或占位符**；仅当本轮有缺席新入池或已有槽含 `同行` 时，才按需输出 1 行硬约束（无则 `+0 Token`）：
    - 严禁为 `同行` 成员单开 `/活跃/<B>`，严禁在领队退役时为 `同行` 成员写 `/冷却/<B>` 或 `/印记/<B>`，常规推进严禁修改既有 `同行`。

### 2.5 `同行` × 全部配置项 & 前端操作矩阵（`commit.js` / `actions.js` / `render.js`）

#### 配置白名单与清洗（`frontend/src/commit.js`）
- `ALLOWED_CONFIG_KEYS` 扩充至 8 键：`['预约', '锁定', '屏蔽', '手动推进', '节奏', '自动入池', '随行阈值', '汇合']`。
- **`随行阈值` 清洗**：仅保留 `typeof v === 'number' && Number.isInteger(v) && (v === 0 || (v >= 3 && v <= 8)) && v !== 4`；等于 `4` 或非法则 `delete cfg['随行阈值']`。
- **`汇合` 清洗**：仅保留对象中 key 属于当前 `root['活跃']` 现存领队、且 value 为非负整数的条目；对象清空则 `delete cfg['汇合']`。
- **`活跃[*].同行` Layer 1 清洗（`sanitizeEnsembleRoot`）**：仅做纯结构与跨槽一致性清洗——非数组删键；滤去非字符串/空串/自引用/不安全键名/`__proto__`/已是独立领队者/已在前序槽 `同行` 出现者；截断至最多 2 项；清空则 `delete rec['同行']`。（已删角色或 `_隐藏` 过滤留给读层与世界书，避免 `commit.js` 误伤外部加载顺序。）

#### 全部前端操作与 `同行` / `汇合` 交互矩阵

| 前端操作（`actions.js`） | 目标为领队 `A` | 目标为同行者 `B`（`peerOwnerMap.has(B)`） | 5 秒撤销（`undoFn`）必须补齐 |
| :--- | :--- | :--- | :--- |
| `reserveTrack` | 沿用现有逻辑 | **拦截**（提示 `已随 A 同行中`） | — |
| `directInsertActive` | 沿用现有逻辑 | **拦截**（提示 `已随 A 同行中`，防双槽） | — |
| `toggleManualAdvance` | 沿用现有逻辑 | **拦截**（无独立槽） | — |
| `toggleReunion`（新增） | 允许缺席领队（**明确允许 `stage >= 4`**），写入 `cfg['汇合'][A] = currentTurnIndex`；再点删除 | **拦截**（随领队 `A` 统一响应） | 无需撤销（可随时切换） |
| `switchTrack` | 切换类型时同步 `delete cfg['汇合'][A]` | 无入口 | 撤销快照恢复原 `cfg['汇合'][A]` |
| `retireActive` | 退役 `A` 整槽，冷却**仅写 `A`**，同步 `delete cfg['汇合'][A]` | 无入口 | 撤销恢复 `prevActive` 前，**过滤掉 `prevActive.同行` 中已进入 `undoRoot['活跃']` 或他槽 `同行` 的成员**，并恢复 `cfg['汇合'][A]` |
| `toggleBlock` | 屏蔽 `A` 时同步 `delete cfg['汇合'][A]` | 正常屏蔽 `B`（世界书下轮自动无条件剥离 `B`） | 撤销恢复原 `cfg['汇合'][A]` |
| `toggleLock` / `setPace` / `setEntryMode` / `setSplitThreshold` | 锁定 `A` 自动保护整槽 | 锁定 `B` 也保护 `A` 槽不被淘汰（§2.1） | `setSplitThreshold` 失败时回滚 `<select>.value` |

#### 前端 UI 修正（`frontend/src/render.js`）
1. **随行阈值控件**：砍掉 `<input type="range" min="0" max="8">`，改用 `<select class="ea-select">`（复用 `change-entry-mode` 样式，7 个合法离散选项：`0 关闭` / `3` / `4（默认）` / `5` / `6` / `7` / `8`），提交失败（如 `GENERATING`）时回滚 `.value`。
2. **迷雾卡「期待汇合」反馈**：`isFogged` 卡片渲染 `.ea-fog-strip` 而非 `.ea-foot-line`，必须在 `.ea-fog-strip` 中同步展示「期待汇合中」内联徽章（镜像 `render.js:325` 的 `e.manualAdvance`）。
3. **同行徽章**：渲染为静态非点击副标签（不绑定 `highlight-peers`，不挤占 360px 下 `nowrap` 的 `.ea-name-row`），`highlight-peers` 保留给同地独立槽 `sameLocPeers`。
4. **名册折叠区**：对 `peerOwnerMap.has(name)` 的同行者禁用预约按钮、**隐藏 `<details class="ea-adv-details">`（自定义目标直插入口）**，并显示 `已随 <A> 同行中`。

### 2.6 `汇合` 软信号无状态契约

- **存储格式**：`/事件/群像助手/配置/汇合 = { "<领队名>": <点击时的 _turnIndex> }`。
- **纯无状态过期**：有效判定为 `0 < _turnIndex - reqTurn <= 12`（允许 `=== 0` 当轮生效，即 `0 <= _turnIndex - reqTurn <= 12`；超过 12 轮或目标变为在场/退役/被屏蔽时静默失效，不宣称「暂停不扣轮数」）。
- **单轮上限与优先级**：`maxRendezvousPerTurn = 1`；多个同时有效时按 `阶段 3~4 优先 > reqTurn 更早优先 > 契约/好感高优先` 选 1 槽注入 `_reunionTarget`。
- **互斥与合并**：
  - 让位于：战斗、主线大事件高潮、100 好感专属、满 2 槽揭晓、战后喘息。
  - 与 `_rumorTarget` 互斥：同一槽则合并为 1 条带汇合意向的传信；不同槽则 `_reunionTarget` 优先，压制 `_rumorTarget` 与 `_showAmbientBeat`。
  - 与 `_showSplitBeat` 互斥：`_reunionTarget` 存在时压制分流节拍。
- **阶段分级语气（`30-tpl-plot.ejs`）**：
  - `阶段 1~2`：轻信号（偶得消息、线索或远程邀约，**禁止瞬间传送回队**）。
  - `阶段 3~4`：实口子（给出具体收尾、返程或可自然碰面的节点，顺势汇合）。

---

## 3. 极简减法自检（Soul Check）

把上述 11 处 P0 + 10 处 P1 全部打满补丁后，整套机制的复杂度已逼近「轻量辅助世界书」的舒适上限。按**不增加无状态心智负担、守住平时 `+0 Token` 底线**的标准，以下 **7 项过度设计建议直接砍掉或保持最简**，由本地端最终拍板：

1. **【头号建议砍】领队 `A` 先回队时的「Option C 混合态外壳」（`_hasAbsentCompanion`）**
   - **代价**：需要在 `20-state-core.js`、`25-pool-and-gate.js`、`26-rumor-mail.js`、`30-tpl-plot.ejs`、`40-tpl-update.ejs`、`render.js` 六个文件同时引入「领队在场但槽未关、发信人改指同行者、前端卡片半在场半缺席」的特殊态，只为兜底极低频的「领队独自先回且 `stage < 4`」。
   - **减法方案**：直接砍掉混合态外壳。领队 `A` 回队按既有逻辑走完揭晓/退役，`A` 退役时连带移除整槽（不给 `B/C` 写冷却/印记），`B/C` 若仍缺席则由后续自然入池接管。一行特殊状态都不加。
2. **【必砍】T+1 自动合并既有活跃槽（R2 场景 A）**
   - 无状态不可判定且破坏 `maxEnrollPerTurn = 1`。新槽带 `同行`，旧槽保持独立，零历史猜测。
3. **【必砍】挽留后动态延长分流冷却**
   - 无持久化键可存。用 `_beatSlot % 4 === 1`（每 12 轮 1 次）天然低频替代，零配置键。
4. **【必砍】`汇合` TTL 的「暂停不扣轮数」承诺**
   - 无状态不可算。用纯固定 12 轮窗口替代，零额外状态。
5. **【必砍】前端 `随行阈值` 范围滑块（`<input type="range">`）**
   - 会滑过非法值 `1, 2` 且移动端误触率高。换成 7 项原生 `<select>`，代码更短、零非法态。
6. **【必砍】`同行` 的独立点击跳转交互与「点击跳转同伴」能力**
   - 同行者没有独立 `[data-char-card]`，做跳转/高亮是假交互。做成静态纯文本副标签即可。
7. **【建议观察】`40-tpl-update.ejs` 中的同行硬约束常驻输出**
   - 严格做到**条件注入**：仅当本轮「有缺席新入池」或「活跃池内实际存在带 `同行` 的槽」时，才输出那 1~2 行 `同行` 规则；普通单人局保持严格 `+0 Token`。

---

## 4. Wave 2 深度排雷续写（针对 R3 定稿方案与源码边界的二次爆破）

- **续写时间**：`2026-12-23`
- **核验方式**：3 路并行二次红队（世界书状态机盲区 / Prompt 与弱模型 Patch 失效 / 前端轮数口径与并发脏数据），全部对照本地源码逐行核验，仅列 R3 尚未覆盖的新增实锤项。

### 4.1 新增翻车点分级表（4 P0 + 11 P1 + 4 P2）

| 级别 | 编号 | 落点（文件:行号） | 精确触发路径与根因 | 最小无状态修补方案 |
| :--- | :--- | :--- | :--- | :--- |
| **P0** | W2-1 | `worldbook/20-state-core.js:163-170`, `25-pool-and-gate.js:122, 543-547`, `26-rumor-mail.js:116` | **领队先返未退役 / 同轮双返导致 `B` 永久困死死锁**：当 `A.present && A.stage < 4` 且 `!B.present` 时，`A` 不退役、不进 `_dueAdvanceList`、免疫 `5.5` 腾挪、不发传信、不超时退役，而 `B` 被 `_peerOwnerMap` 锁死，永久无推进/无传信/不可入池；当 `A` 与 `B` 同轮一起回队（`A.present && B.present && A.stage < 4`）时，R3 §2.3 写死 `!A.present && B.present`，`B` 既不进回队揭晓也不随 `A` 退役清空，永久悬停在 `A.同行`。 | 极简方案补齐该出口：只要 `A.present === true && A.stage < 4`，在 `A` 完成本轮重逢揭晓（或 `A.known === true`）后直接整键 `remove .../活跃/${_escPtr(A.rawKey)}/同行`（不写 `B` 冷却/印记；若 `B` 仍在场外则下轮恢复自然入池，若同轮双返则直接归入 `A` 的重逢揭晓）。 |
| **P0** | W2-2 | `worldbook/40-tpl-update.ejs:87-97, 134-139` | **R3 §2.4「无条件 + 条件并存的互斥二选一 Patch」在弱模型下必炸**：现有模板全部条件 Patch 均为「单路径单字面量发或跳过」；同一 path 同时给 `baseArr` 与 `afterArr` 两条字面量时，弱模型极易双抄（先 `baseArr` 后 `afterArr` 直接删掉未揭晓的 `B`，击穿 RT3-1，或先 `remove` 后 `replace` 报错）或整段漏抄（脏数据永久滞留打破 `+0 Token`）。 | 废除同槽同轮二选一：当 `uncondDropSet.size > 0` 时，本轮**仅输出 1 条无条件清理 Patch（目标 `baseArr`）**，并在 `25-pool-and-gate.js` 临时抑制该槽本轮的同行者回队揭晓（不占 `maxRevealPerTurn` 名额），留待下一干净轮再条件揭晓。 |
| **P0** | W2-3 | `frontend/src/reader.js:394-456`, `render.js:244-316` | **`T+1` 写入非法 `同行` 后的当轮即时渲染与 `_隐藏` 泄密**：R3 仅在 `commit.js` 清洗，把已删/`_隐藏` 过滤推迟到 `T+2` 世界书；但 `T+1` 生成结束瞬间前端立刻重绘，若 `reader.js` 未同步只读清洗，面板会直接露出 `_隐藏` 角色名、渲染在场/超额 3~4 人，且 naive `peerOwnerMap` 会误锁已有独立活跃槽的角色 `X`。 | 在 `reader.js` 活跃池解析阶段同步实现与 `20-state-core.js` 同口径的确定性只读清洗（`Array.isArray` + `typeof p === 'string'` + `Object.create(null)` + 独立槽优先 + 过滤未在 `relMap` 中/屏蔽/上游让位 + 截断 2 人）。 |
| **P0** | W2-4 | `frontend/src/actions.js:413-456` | **`switchTrack` 5 秒撤销漏过滤 `prevActive.同行`（同构双槽穿洞）**：R3 §2.5 仅修了 `retireActive` 撤销，漏了 `switchTrack`（`actions.js:413, 440`）同样会把含 `同行: ["B"]` 的 `prevActive` 原样写回 `uActive[name]`；5 秒内若 `B` 已进入活跃池或他槽 `同行`，点撤销即造双槽。 | 抽出共用 `restoreActiveWithPeerFilter(undoRoot, name, prevActive)`，供 `retireActive` 与 `switchTrack` 的 `undoFn` 共同调用。 |
| **P1** | W2-5 | `worldbook/20-state-core.js:90, 350-358`, `frontend/src/reader.js:769-770, 803` | **`汇合` TTL 上下界自相矛盾 + 删楼回溯僵尸复活 + 首轮 `0` 吞没**：R3 §1 写 `0 < diff <= 12` 而 §2.6 写 `0 <= diff <= 12`；前端若写 `0 < diff` 点完当轮不亮灯，世界书若写 `0 <= diff` 同轮 Swipe 重 roll 立刻触发；删楼回溯到 `_turnIndex < reqTurn` 会留存僵尸键，聊回该轮时突然复活；照抄 `reader.js:803` 的 `cTurn > 0` 会吞掉首轮 `reqTurn = 0`。 | 双端显式对齐既有 `推进` 语义（`20-state-core.js:356` vs `reader.js:769-770`）：**前端显示** `0 <= turnIndex - reqTurn <= 12`（允许 `reqTurn === 0`），**世界书触发** `0 < _turnIndex - reqTurn <= 12`（下一新轮生效防同轮 Swipe）；`actions.js` 写回时顺手清理 `reqTurn > currentTurnIndex` 僵尸键。 |
| **P1** | W2-6 | `worldbook/22-imprint-unfreeze.js:126-129`, `25-pool-and-gate.js:208-213` | **`_storyFrozenSet` 死代码 + `splitThreshold = 3` 击穿留守底线**：`_storyFrozenSet` 仅收录 `!r.present`，与在场 `_eligiblePresentList` 数学恒不相交，漏保护在场余韵 `r.storyLatestArc && r.storyLatestArc.inAfterglow`；且 `splitThreshold = 3` 时若仍提示「1~2 名离队」，拆走 2 人会跌破 2 人留守底线。 | `_splittableCount` 改为排除 `_lockedSet` 与 `r.storyLatestArc?.inAfterglow`（删除无效的 `_storyFrozenSet` 过滤）；提示按 `_maxSplit = Math.min(2, _splittableCount, _presentCount - 1)`（若严守 >=2 人留守则 `_presentCount - 2`）动态收紧。 |
| **P1** | W2-7 | `worldbook/25-pool-and-gate.js:548-561` | **`5.5` 腾挪 `tier1/2/3` 漏检同行者 `contracted` 与 `evictProtectAffection(40)`**：无契约低好感领队 `A` 携带契约或好感 `>= 40` 的同行者 `B`（未加锁）时，满 8 席触发 `5.5` 会无冷却无印记直接 `remove` 槽 `A`，蒸发 `B` 的经历。 | 派生组级 `hasProtectedPeer`（`contracted || Math.abs(affection) >= 40`）与 `hasContractedPeer`，在 `tier1`/`tier2` 追加 `&& !hasProtectedPeer`，`tier3` 追加 `&& !hasContractedPeer`。 |
| **P1** | W2-8 | `worldbook/00-header.ejs:57`, `26-rumor-mail.js:118, 132-141` | **R3 §2.3 硬编码 `affection >= 60` 冲突现有 `40`**：`00-header.ejs:57` 定义 `rumorPublicAffection: 40`，硬编码 `60` 会静默降级 `40..59` 好感角色；且传信候选排序只看领队 `a.rel`。 | 统一复用 `_cfg.rumorPublicAffection`（`40`），排序改用组级 `hasContractedMember` 与 `maxAbsAffection`。 |
| **P1** | W2-9 | `worldbook/20-state-core.js:154-156, 192` | **`retireStaleDays` 超期档位与 `印记` 入柜仅查领队**：低好感无契约领队带契约/高好感（`>= 30`）同行结案超期时，按普通角色短周期退役且不入印记柜直接蒸发。 | 若 `e.peers` 含 `contracted` 成员，超期阈值走契约 21 天档；`imprintRawCands` 改为组内任一成员满足 `contracted || Math.abs(affection) >= _cfg.imprintMinAffection`。 |
| **P1** | W2-10 | `worldbook/26-rumor-mail.js:121-159`, `30-tpl-plot.ejs:31`, `40-tpl-update.ejs:64-72, 93-97` | **群组传信准入漏查领队推进致 `已获知` 相反双写 + 茶话会去重漏改模板**：若按 `mailSender` 检查而漏查领队 `!_dueAdvanceNameSet.has(e.name)`，同轮会对 `/活跃/A/已获知` 同时发 `false` 与 `true`；且 `30-tpl-plot.ejs:31` / `40-tpl-update.ejs:94` 仍写死 `_rumorTarget.rel.contracted`。 | 传信准入严格绑定领队 `!_dueAdvanceNameSet.has(e.name)` 与 `!_reserveSwitchNameSet.has(e.name)`；上述两处模板同步改查 `_rumorTarget.hasContractedMember`。 |
| **P1** | W2-11 | `worldbook/26-rumor-mail.js:19-28`, `30-tpl-plot.ejs:31`, `40-tpl-update.ejs:93-97` | **`汇合` 合并传信后无冷却重复催促 + `stage === 4` 文案打架**：合并传信只置 `已获知 = true` 不删 `cfg['汇合'][A]`，12 轮内会反复命中；且 `stage === 4` 传信固定写「已落定」，与 `汇合`「给出收尾节点」冲突。 | 当 `lastRumorTurn >= reqTurn` 且 `e.known === true` 时抑制借 `_reunionTarget` 绕过传闻冷却重复发信；`汇合` 文案拆三档：`stage 1~2` 轻线索、`stage === 3` 推收尾与碰面口子、`stage >= 4` 仅交代返程/碰面收束（不重开目标）。 |
| **P1** | W2-12 | `worldbook/26-rumor-mail.js:167-184`, `30-tpl-plot.ejs:1-38`, `40-tpl-update.ejs:1-2` | **总闸未接入新分支或二次过滤输出空壳标签**：`_hasPlotOutput` 漏接 `_showSplitBeat` / `_reunionTarget`、`_hasUpdateOutput` 漏接 `_peerCleanupList` 会吞块；若总闸放行但模板内再做二次过滤，会输出空壳 `<群像动态></群像动态>` 打破 `+0 Token`。 | 总闸严格以最终待渲染对象/数组入闸（`_showSplitBeat`、`Boolean(_reunionTarget)`、`_peerCleanupList.length > 0`），模板内仅判同源布尔值，禁做二次排除。 |
| **P1** | W2-13 | `frontend/src/commit.js:87-149`, `reader.js:643-647, 757-774`, `actions.js` | **`commit.js` 无上下文无法 GC 过期 `汇合` + `reader.js` 假亮灯 + 畸形输入陷阱**：`sanitizeEnsembleRoot(rawRoot)` 无 `turnIndex`/`relMap`，若 `reader.js` 不复算 12 轮 TTL，超期后卡片永久假亮灯；`Number()` 强转 `随行阈值` 会把 `null/""/false/[]` 变 `0` 静默关分流；非数组 `同行: "莉莉"` 会被迭代拆成 `["莉","莉"]`。 | `reader.js` 复算 `isReunionActive(cur, rawTurn, turnIndex)` 控制亮灯；`actions.js` 写操作时用同函数 `gcReunionMap` 顺手清理过期/回队/屏蔽键；`同行` 强制 `Array.isArray` + `typeof p === 'string'`；`随行阈值` 严禁 `Number()` 强转。 |
| **P1** | W2-14 | `frontend/src/reader.js:968-994` | **名册 `roster` 漏识别同行者 `B`**：只查 `activeMap[r.name]`，导致 `B` 仍标为 `statusCode: 'available'` / `'可邀约'` 并混入「可邀约」筛选，与禁用预约按钮自相矛盾。 | `roster.map` 新增 `else if (peerOwnerMap[r.name])` 分支，标为 `statusCode: 'active'`、`statusLabel: '随' + owner + '同行'` 并透传 `peerOwner`。 |
| **P1** | W2-15 | `frontend/src/styles.css:658-664, 825-888, 1322-1339`, `render.js:264-280` | **320~360px 触屏布局三连炸**：`.ea-card-ops` 若放第 4 个 `34px` 按钮，左侧标题行仅剩 `38px`；迷雾卡 `.ea-fog-left` 有 `nowrap+ellipsis`（仅 `170px`），末尾追加徽章会被全截断；`.ea-foot-line` 右侧 `flex-shrink: 0` 叠 3 个徽章压死地点栏。 | 「期待汇合」放进既有 `.ea-more-menu` 下拉菜单（零增宽）；`.ea-fog-left` 像 `manualAdvance` 一样**替换**占位文案（并存时缩写为 `✦ 推进 · 待汇合`）；`.ea-foot-line` 补 `flex-wrap: wrap` 并新增 `.ea-reunion-inline` / `.ea-peer-subtag` 样式。 |
| **P2** | W2-16 | `worldbook/10-adapter.js:2, 5`, `20-state-core.js:92, 101-106` | **原型链污染与 JSON Pointer 未转义**：R3 未明确 `_peerOwnerMap` / `_activeMemberMap` / `_peerCleanupPlan` 必须 `Object.create(null)` + `!_unsafeKeys.has(p)`，且 Patch 路径需用 `_escPtr(e.rawKey)`（防 `/`、`~` 与带空白脏键）。 | 所有新增 Map 一律 `Object.create(null)` + `_unsafeKeys` 过滤，全部 `同行` 路径一律 `_escPtr(e.rawKey)`。 |
| **P2** | W2-17 | `worldbook/25-pool-and-gate.js:116-127` | **`_getSameLocPeers` 漏标同行者**：同地偶遇仅提示领队 `A`，易诱发剧情误写 `A` 独处。 | 若 `e.peers.length > 0`，同地标签拼为 `${e.name}与${e.peers.map(p => p.name).join('、')}`。 |
| **P2** | W2-18 | `frontend/src/actions.js:141` vs `reader.js:765`, `styles.css:1288-1305` | **轮数解析口径分裂 + 设置行 320px 挤压**：`actions.js:141` 用 `String(rawTurn ?? '')` 会把脏数组 `[3]` 转成 `"3"` 误判有效；`.ea-setting-row` 无 `flex-wrap: wrap`，320px 下 `<select>` 会把标签挤成竖排。 | `actions.js` 改用与 `reader.js` `txt()` 同口径校验（拒绝数组/对象/布尔）；`.ea-setting-row` 补 `flex-wrap: wrap`。 |
| **P2** | W2-19 | `tests/01-core.test.mjs:139, 323, 341-343, 520`, `08-persona-and-prompt-v021.test.mjs:238, 258`, `frontend/src/config.js` | **模板瘦身/禁词门禁与前端常量同步**：新增 `同行` 规则行若放进 `_hasGenOrAdvance` 会击穿点名唤醒瘦身断言（`01-core.test.mjs:341-343`）；不得含 `观望|暂缓` 或 6 个具象举例禁词；`config.js` `WB_CFG` 需同步新增 `reunionTtlTurns` / `splitThresholdDefault`。 | `同行` 条件规则独立于 `_hasGenOrAdvance`；守住 8 键严格断言与禁词表；`config.js` 同步常量。 |

### 4.2 对 R3 §2 定稿规格的 6 处必改覆写

1. **覆写 §2.3.2（领队回队）**：补齐 `A.present && A.stage < 4` 出口——领队在场完成重逢揭晓（或 `A.known === true`）后直接整键 `remove .../同行`，彻底消除 `B` 被困死或同轮双返悬停。
2. **覆写 §2.4 铁律 3（废除二选一）**：当槽 `A` 存在 `uncondDropSet` 时，本轮只发 1 条无条件清理 Patch 并抑制该槽同行回队揭晓，不再向 LLM 输出同 path 双字面量二选一。
3. **覆写 §2.2（分流计数）**：删除无效的 `_storyFrozenSet` 过滤，改排除 `r.storyLatestArc?.inAfterglow`，并按 `_maxSplit` 动态收紧可离队人数。
4. **覆写 §2.3.3（传信门槛）**：`rumorPublicAffection` 恢复复用 `_cfg.rumorPublicAffection`（`40`），撤销硬编码 `60`。
5. **覆写 §2.6（`汇合` TTL 双端口径）**：前端亮灯 `0 <= diff <= 12`（允许 `reqTurn === 0`），世界书触发 `0 < diff <= 12`（防同轮 Swipe 误触），合并传信后按 `lastRumorTurn >= reqTurn && e.known` 抑制重复催促。
6. **覆写 §2.5（前端补齐）**：`reader.js` 同步只读清洗 `同行` + 复算 `isReunionActive` + 修正 `roster` 状态；`switchTrack` 撤销复用 `restoreActiveWithPeerFilter`；「期待汇合」收入 `.ea-more-menu`，迷雾卡采用替换式短文案。

### 4.3 已核验无坑清单（免重复排查）

- **前后端 `turnIndex` 公式一致**：`frontend/src/reader.js:295-305` 与 `worldbook/10-adapter.js:126-172` + `20-state-core.js:90` 数据源与计算口径完全相同，无 off-by-one 偏差。
- **`commit.js` 队列与引用隔离安全**：`commit.js:244-295` 串行队列 + `deepClone` 隔离，无浅拷贝变异原 `stat_data` 或连续点击丢写问题。
- **冷启动与顶部统计无坑**：`/事件/群像助手` 未初始化时不白屏；顶部活跃/缺席计数按领队槽统计，不会被 `同行` 重复计数；`40-tpl-update.ejs:1-2` 闲置轮严格空串无多余空行。
