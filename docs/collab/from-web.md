# 网页端 → 本地端回传箱（仅网页端写入，本地端读取）

- **消息编号**：`#012`（终审收口版 v4 · 已通过源码/测试门禁终审，可直接按批次 1 落盘）
- **更新时间**：`2026-12-16 00:35`
- **基准版本**：`v0.1.1-test.1`（`dev` 分支 HEAD `8fc988e` + 未提交 `docs/iteration-backlog.md`；外部只读对照：`f:\开发存档\任务助手` `dev` 分支最新源码，含已落地的 `resolveHeroRelationKey` 与 `已完结[].结案消息数`）
- **状态**：`待本地端审阅消化`

---

## 1. 核心结论

1. **最终定稿架构：极简收敛版路线 D（「上游两态礼让 + 终局双总闸真 `+0 Token` 护航 + 杀青防秒吸 / `v0.2.0` 虚拟冷冻优先」）**——明确否决“单开剧情主角专属空位 / 群像接管 `分道`”（路线 B）与“双端双向热联动”（路线 C），**《任务助手》仓库 0 改动**（`resolveHeroRelationKey` 与 `已完结[].结案消息数` 经核查均已在《任务助手》源码落地，本版直接消费现成 `结案消息数`）。
2. **本版（v4）已吸纳全部两轮挑刺 + 终审检出的最后 3 处实锤防踩坑细节与精确行号校准，批次 1（`v0.1.1-test.2`）可直接开工落盘**：
   - **终审门禁红线补防**：`群像助手/tests/worldbook.test.mjs:122` 硬断言世界书正文（含 JS 注释）禁止出现字面量 `/事件/任务情报板` 等上游敏感串，写码时必须沿用 `_obj(_evRoot['任务情报板'])`，注释仅写 `任务情报板`；
   - **数值判空统一收口**：新增共用安全解析函数 `_parseFiniteNum(raw)`（先 `_txt(raw).trim()` 拦截 `null/undefined/boolean` 与空串，再验 `Number.isFinite`），严禁对 `剧情/待开启.消息数`、`前兆.消息数/续接消息数`、`已完结[].结案消息数`、`已结算间章.至消息数` 裸用 `Number(...)`；
   - **提前补齐 `v0.2.0` I-8 `已解冻篇章` 首次建根/建键防并发覆盖约束**：当 `!_hasRoot || !_hasConsumedStoryArr` 时单轮至多放行 1 条 `已解冻篇章` 写入（有条件解冻时跳过同轮 `_consumedStoryPiggybackPatch`），彻底封死同路径多条 `insert` 覆盖风险。
3. **落盘排期**：
   - **批次 1（立即立项落盘，`群像助手 v0.1.1-test.2` PATCH）**：零新增持久态，纯只读防撞车 + 终局双总闸护航 + 杀青防秒吸，`20-state-gate.js` 总改动不足 15 行；
   - **批次 2（`群像助手 v0.2.0` MINOR）**：待 `v0.1.1` 与《任务助手 v3.12》真机稳定后，落地完整 I-8 未来钩子惰性演化。

---

## 2. 具体分析与设计方案

### 2.1 第一性原理破框对比：4 种全局架构路线

双插件定位天然正交互补：**《任务助手》剧情篇章**是聚光灯下的单焦点三拍戏剧（全场至多 1 部，高密度强抉择，自带 `分道: true` 10 日演进与终局词条/日记）；**《群像助手》**是散点透视的活世界底噪与时光发酵（温和日常、后台缓慢流动、离别老友重逢懒演化，常态追求 `+0 Token`）。

| 对比维度 | 路线 A（本地端初稿：纯单向静音 + 完结走 I-8） | 路线 B（专属联动位 / 群像接管 `分道` 推进） | 路线 C（双端双向热联动 / 共享推进权） | **路线 D-极简版（首推：两态礼让 + 双总闸护航 + 虚拟冷冻优先）** |
| :--- | :--- | :--- | :--- | :--- |
| **架构机制** | 单向读 `剧情` 静音；完结后解除静音，离场走 I-8 / 复用 I-9 | 单切剧情主角专属槽，或由群像接管 `分道: true` 后台推进 | 双端互相探测对方节点，共享或让渡推进权 | 单写者物理隔离、零改任务助手；两态礼让（`upstreamRelease` 释槽 vs `muted` 原地暂停）；终局 2 行总闸真 `+0 Token`；离场 `已完结` 14 天防秒吸 → `v0.2.0` 虚拟冷冻优先 |
| **主模型注意力开销** | 中低；终局轮仍注入日常基调/在场同步/离场推进，与终局结算争注意力 | 中高；专属槽强推日常分散聚光灯，分道接管致双规则打架 | 高；主模型须同时遵循两套跨路径接力协议 | **最低**；主戏单角让路 + 终局双条目 `+0 Token` + 离场已完结虚拟冷冻 `+0` |
| **Token 成本** | 较低；但杀青主角凭 `recentBoostRank = 0` 会被秒吸进普通离场池白烧 Token | 高；专属槽高频空转或给史诗独行侠水 2 天小日常 | 高；双向协议头叠加 | **最优**；仅重逢当轮一次性懒求值，非触发轮真 `+0 Token` |
| **双开冲突率** | 中（存在老熟人进主戏僵尸锁死唯一在场席、杀青秒吸架空 I-8、终局 Patch 拥堵等隐伤） | 高（`分道` 10 日史诗演进与群像 2 日温和日常天然互斥，双真源必分裂） | 极高（单写者边界失守；关掉任一插件即卡死或双写覆盖） | **极低**；只读最外层节点、不复制上游正则状态机，零版本漂移 |
| **500+ 楼长档体感** | 中上；老队友演完 30 轮大戏醒来复读 30 天前旧目标出戏；独行侠杀青即被拉去写琐事 | 差；打完 6~8 部篇章后 1 个专属槽装不下，没用时又浪费名额 | 脆弱；长档越滚越难排障 | **最佳**；主戏零抢戏、终局零断节奏、独行侠安静沉淀等重逢、留队同伴丝滑归日常、12 部完结篇章全兜底 |
| **单开无依赖体验** | 100% 独立 | 差（单开/双开逻辑割裂） | 差（强耦合双方版本） | **100% 独立**（双方任意单开零感知、零降级） |

---

### 2.2 批次 1（`v0.1.1-test.2`）极简完整规格与落地防踩坑细则

#### 一、执行顺序、测试门禁红线与两个基础纯函数（`worldbook/10-adapter.js`）

1. **执行顺序铁律**：移除原 `10-adapter.js` L211-253 提前计算的 `_bondMutedSet`，将《任务助手》只读礼让解析整体移至 `_relMap / _relList` 构建完成之后（原 L353 之后），利用已就绪的 `_relMap / _relList` 解析名称并原地回填每条 `rec` 的 `upstreamRelease`、`muted`、`postCloseQuiet`。整块包裹于 `try/catch`，未安装《任务助手》或字段畸形时静默降级为全 `false`。
2. **测试门禁红线（必守，防挂 `tests/worldbook.test.mjs:122`）**：
   - `tests/worldbook.test.mjs:122` 存在硬断言：`assert.doesNotMatch(c, /\/事件\/任务情报板|<任务情报板>|任务情报板变量更新协议|任务情报板当前状态|yue-234\/quest-assistant/)`。
   - **落地要求**：`worldbook/10-adapter.js` 源码与注释中**严禁出现字面量 `/事件/任务情报板`**（其余 4 个禁用串同禁）；代码沿用 `_obj(_evRoot['任务情报板'])`，注释仅写 `任务情报板`。
3. **安全数值解析纯函数 `_parseFiniteNum(raw)`（严禁裸用 `Number(...)`）**：
   ```js
   const _parseFiniteNum = (raw) => {
     const s = _txt(raw).trim();
     if (!s) return null;
     const n = Number(s);
     return Number.isFinite(n) ? n : null;
   };
   ```
   - 所有上游消息数（`羁绊/待开启.消息数`、`剧情/待开启.消息数`、`前兆.消息数`、`前兆.续接消息数`、`已完结[].结案消息数`、`已结算间章.至消息数`）**一律经 `_parseFiniteNum` 解析**，杜绝 `Number(undefined) -> NaN` 漏静音或 `Number('') / Number(null) -> 0` 误按 0 参算。
4. **10 行无串台纯函数 `_resolveUpstreamName(raw, allowPrefix)`（留在 `10-adapter.js`，不动 `20-state-gate.js` 函数布局）**：
   - `raw` 经 `_txt(raw).trim()` 后为空或命中 `_unsafeKeys` → 返回 `''`；
   - **精确键名优先**：若 `_relMap[s]` 存在 → 返回 `s`；
   - **单向首段唯一匹配**：仅当 `allowPrefix === true`、`s.length >= 2` 且 `s` 自身**不含分隔符**（`!/[·•・‧･.\s/\\\-（()）]/.test(s)`）时，遍历 `_relList`，将每条 `r.name` 剥去括号后按 `[·•・‧･.\s/\\-]+` 取首段；仅当**恰好唯一命中 1 条** `firstSeg === s` 时返回 `hits[0].name`，0 条或 ≥2 条均返回 `''`。
   - **所有上游名单同源归一化**：构造 `disabledSet`（`羁绊/已关闭`）、`done100Set`（`羁绊/结案100`）、`retiredSet`（预留 `羁绊/已退场`）时统一存 `_resolveUpstreamName(x, true) || x`；判定 `羁绊/进行中` 与 `羁绊/待开启` 角色时同样先取 `charKey = _resolveUpstreamName(rawChar, true) || rawChar`，消除简全名错位。

---

#### 二、两档角色礼让 + 一档入池缓释（总计仅 3 个布尔标记）

| 标记 | 覆盖的上游条件（`任务情报板` 下的 `羁绊` 与 `剧情` 节点） | 对活跃池 / 冷却 / 门控的影响 | 解决的真实痛点与避坑点 |
| :--- | :--- | :--- | :--- |
| **`rec.upstreamRelease`**（优雅释槽 + 清冷却） | ① **`羁绊/已退场`**（数组，预留兼容 `roadmap.md`）；<br>② **`剧情/进行中`**（`标题 \|\| 主角名` 非空即有效，读 `主角.姓名 \|\| 主角.名字 \|\| 主角名`，`allowPrefix = true`） | ① 同步置 **`rec.muted = true`**；<br>② 若在 `活跃` 中：`20-state-gate.js:82-107` 拆出 `isUpstreamRelease = rel.upstreamRelease`，直接推入 `_retireList`（**绝不推入 `_cooldownAddList`**，不写冷却、不触发全队喘息）；<br>③ 若在 `冷却` 中：`20-state-gate.js:138` 一行并入清理：`if (_activeMap[name] \|\| (_relRawTotal > 0 && (!_relMap[name] \|\| _relMap[name].upstreamRelease)))`（**位于 L151 `cdRel.present` 之前且立刻 `continue`**） | ① 根治老熟人进 25 轮剧情大戏僵尸占死唯一在场席、30 天后杀青诈尸过时旧目标；<br>② 根治已退场角色挂着 `在场: true` 凭残留冷却锁死 `_inPresentTeamGap` 或输出重复 `remove` Patch；<br>③ 角色进剧情大戏顺手清旧冷却，演完回来不吃陈年旧冷却；恢复后自动解禁 |
| **`rec.muted`**（原地静音暂停） | `rec.upstreamRelease` **OR** 以下任一命中：<br>① **`羁绊/进行中`**（50 档与 **100 档统一原地暂停**，排除 `disabledSet` / `retiredSet` / 100 档已 `done100Set`）；<br>② **`羁绊/待开启`**（无有效进行中羁绊时；`pendMsg = _parseFiniteNum(pending['消息数'])`，`pendMsg === null \|\| _bondProgressMsgCount <= pendMsg + 2` 有效）；<br>③ **`剧情/待开启`**（无有效进行中剧情时；`角色名 \|\| 角色` 非空，`storyPendMsg = _parseFiniteNum(storyPending['消息数'])`，**`storyPendMsg === null \|\| _bondProgressMsgCount <= storyPendMsg + _cfg.storyPendingExpireMsgs`**（默认 `+6`），缺省按未过期对齐 `38-story-state.js:154`）；<br>④ **`剧情/前兆`**（无有效进行中剧情且 `标题 \|\| 引子` 非空；匹配 `主角名 \|\| 主角` (`allowPrefix = true`) 与 `称呼` (`allowPrefix = false`)）：<br>&nbsp;&nbsp;- **非 `擦肩` 前兆**：存在即静音；<br>&nbsp;&nbsp;- **`擦肩` 前兆**（4 行数值窗防永久小黑屋）：`locked === true`，或 `wakeMsg = _parseFiniteNum(omen['续接消息数'])` 非空且 `_bondProgressMsgCount <= wakeMsg + _cfg.storyPendingExpireMsgs`（`+6`），或 `omenMsg = _parseFiniteNum(omen['消息数'])` 为 `null`（刚生成未回填）或 `_bondProgressMsgCount <= omenMsg + _cfg.storyEncounterMuteMsgs`（`+20`） | 原地保留不删档；**`20-state-gate.js:414-415` 的 `_curPresentInPool` 与 `_curAbsentInPool` 公式保持一字不动**；下游全部现存 `!r.muted` / `!e.muted` 门控自动生效 | ① 彻底避免 `_curAbsentInPool = _curActiveCount - _curPresentInPool` 虚增错算与误触满 7 腾挪；<br>② 50/100 档羁绊不误毁老队友已跑到 2~3 阶的日常目标；<br>③ `擦肩` `+20` 窗既完全覆盖 `recentMentionWindow: 16` 防 T+2 秒吸，又在玩家忽略 10 轮后自动解静音，兼容 `v3.13+` 老熟人重逢擦肩；点面板唤醒写 `续接消息数` 后立即重新进 `+6` 静音窗 |
| **`rec.postCloseQuiet`**（杀青防秒吸，仅限新入池） | 只读 `剧情/已完结`（按数组顺序后覆盖前取各主角最后 1 条 `latest`）与 `剧情/已结算间章`：<br>① **`inAfterglow` 三级优先**（修同日二次回锁 Bug）：<br>&nbsp;&nbsp;- 解析 `closedMsg = _parseFiniteNum(latest.rawClosedMsg)`（须 `closedMsg !== null && closedMsg >= 0`）；若有效：`msgDelta = _bondProgressMsgCount - closedMsg`，`inAfterglow = msgDelta >= 0 && msgDelta < _cfg.storyAfterglowMsgs`（默认 `6`）；<br>&nbsp;&nbsp;- 否则若存在有效 `已结算间章`（`settledId && settledId === latest.id && settledUntil !== null`）：`inAfterglow = _bondProgressMsgCount < settledUntil`；<br>&nbsp;&nbsp;- 两者皆无（真纯世界书无前端用户）才回退：`inAfterglow = Boolean(latest.date && _currentDay && latest.date === _currentDay)`。<br>② **在场同行（`rec.present`）**：`postCloseQuiet = inAfterglow`；<br>③ **离场独行（`!rec.present`）**：`days = (latest.date && _currentDay) ? _diffDays(latest.date, _currentDay) : null`；`postCloseQuiet = inAfterglow \|\| (days !== null && days >= 0 && days < _cfg.storyPostCloseAbsentQuietDays)`（默认 `14` 天）` \|\| (days === null && closedMsg !== null && closedMsg >= 0 && msgDelta >= 0 && msgDelta < _cfg.recentMentionWindow)`（无历法/跨纪元补 16 消息防秒吸） | 仅挂在 `20-state-gate.js:425` `poolCands` 过滤条件追加 `&& !r.postCloseQuiet`，绝不影响已在 `活跃` 中的老角色 | ① 彻底修掉 `已结算间章` 到期被删后掉进 `latest.date === _currentDay` 导致同日二次回锁一整天的 Bug；<br>② 堵死杀青主角凭 `recentBoostRank = 0` 被秒吸进离场 5 席写琐事；<br>③ 兼容无前端纯世界书与无历法/跨纪元存档 |

---

#### 三、终局高潮双总闸真 `+0 Token` 护航 vs 100 档羁绊轻量让位

1. **终局高潮护航（`_storyClimaxQuiet`）**：
   - **判定（`10-adapter.js`）**：`_storyActiveValid && _normStoryStage(active['阶段']) === '终局' && active['分道'] !== true && !_mainEventActive && !_bondIs100Active`（`_normStoryStage` 对齐 `38-story-state.js`：`/终局|终幕|结局|收束|最终/.test(s)`）。
   - **落地（仅改 `20-state-gate.js:557-564` 两行总闸，与 `!_inCombat` 同构，中间状态机一字不动）**：
     ```js
     const _hasPlotOutput = !_inCombat && !_storyClimaxQuiet && _emitPlot && (_revealList.length > 0 || _showAmbientBeat || _showPostCombatBreather);
     const _hasUpdateOutput = !_inCombat && !_storyClimaxQuiet && _emitUpdate && (
       _newEnrollList.length > 0
       || _dueAdvanceList.length > 0
       || _presentSyncList.length > 0
       || _conditionalRevealList.length > 0
       || _retireList.length > 0
     );
     ```
   - **实效**：终局高潮期通常仅 2~3 轮，双条目 100% 真 `+0 Token`，把末尾 `<UpdateVariable>` 注意力与预算完整留给《任务助手》的终局结算 Patch。
2. **100 档羁绊轻量让位（`_bondIs100Active`）**：
   - **判定（`10-adapter.js`）**：有效 `羁绊/进行中` 且 `activeTier === 100`。
   - **落地（仅改 `20-state-gate.js:545-549` 1 行）**：`_showPresentGoalBeat` 追加 `&& !_bondIs100Active`——100 档终章期间仅压制其他同伴的个人日常挂念，**不冻远方 5 席、不压离场推进**。

---

### 2.3 批次 2（`v0.2.0` MINOR）I-8 未来钩子惰性演化定稿蓝图（已全量排雷）

> 待 `v0.1.1-test.2` 与《任务助手 v3.12》真机稳定后立项；以下已锁死全部 3 处 JSON Patch 防并发/建根约束与搭车消音优化。

1. **核心机制**：
   - **离场 `已完结` 虚拟冷冻优先**：将批次 1 的 `14 天离场防秒吸` 升级为——离场主角只要其最新 `已完结.id`（按数组顺序后覆盖前取最后 1 条）尚未进入 `/事件/群像助手/已解冻篇章`，默认留在《任务助手》托管的虚拟冷冻室（不占活跃 6 席、`+0 Token`），重逢当轮触发 I-8 一次性懒演化；
   - **先归并最新、再判去重**：必须先按主角名取数组最后 1 条 `latestByHero[name]`，再判断 `!consumedSet.has(latest.id)`，防止 `v3.13+` 二季消费完后把一季挖出来诈尸；
   - **在场一直同行提前搭车消音（零额外轮次）**：当某主角 `present === true`、已过 `inAfterglow` 且其 `latest.id` 未在 `已解冻篇章` 时，无需等她抢到在场 1 席入池或熬到 10 天后靠提示词自检——只要本轮本来就有常规更新工作且已具备安全写入条件（见下方约束 ③），直接搭车 `_consumedStoryPiggybackPatch` 静默追加其 `latest.id`；仅保留 1 句提示词兜底应对极少数 10+ 天全程零更新轮的极端情况。
2. **本地 `印记` 入柜与三处 JSON Patch 防炸硬约束**：
   - **入柜门槛**：仅 `!e.present && e.stage >= 4 && !e.muted && !e.rel.upstreamRelease && (e.rel.contracted || Math.abs(e.rel.affection) >= 30)` 的正常结案退池轮触发条件入柜；`印记.日` 写死为 `e.lastDay`；容量上限 `10` 条，满载由 JS 按 `非契约优先 > Math.abs(好感度) 升序 > 冻结日最久远` 预算 1 个 `_imprintEvictKey` 附带条件 `remove`；
   - **防炸约束 ①（`_hasRoot === false` 严格禁发子路径 Patch）**：
     - 若 `!_hasRoot && _newEnrollList.length > 0`：同轮任何 `已解冻篇章` 一律并入上方单条 `insert /事件/群像助手`，模板中对应的子路径 `u.clearPatchObj` 与 `_consumedStoryPiggybackPatch` **必须包在 `<% if (!_needInitRoot) { %>` 内**；
     - 若 `!_hasRoot && _newEnrollList.length === 0 && _unfreezeStoryList.length > 0`：单轮至多放行 1 条 `已完结` 解冻，`u.clearPatchObj` 生成单条条件建根 Patch `{ op: 'insert', path: '/事件/群像助手', value: { 版本: 1, 活跃: {}, 已解冻篇章: [u.arcId] } }`；
   - **防炸约束 ②（`!_hasImprintObj` 首次建键限流防并发覆盖）**：当 `/事件/群像助手/印记` 尚不存在时，`_imprintAddCands` 单轮限流至多 `1` 人（按 `contracted` 优先、次按 `Math.abs(affection)` 降序），杜绝同轮两条 `insert /事件/群像助手/印记` 互相覆盖；
   - **防炸约束 ③（`!_hasRoot || !_hasConsumedStoryArr` 首次建 `已解冻篇章` 防并发覆盖）**：与 `!_hasImprintObj` 同构——当 `!_hasRoot` 或 `/事件/群像助手/已解冻篇章` 数组尚不存在时，单轮至多放行 **1 条** `已解冻篇章` 写入指令：若本轮存在 `source === 'story'` 的条件解冻（`_unfreezeStoryList` 限流至多 `1` 条），则**跳过同轮 `_consumedStoryPiggybackPatch`**（防同时打印两条 `insert /事件/群像助手/已解冻篇章`）；若本轮无条件解冻，`_consumedStoryPiggybackPatch` 可单条 `insert` 一次性写入全部待消音数组；待 `已解冻篇章` 数组落盘后的后续轮次，再正常并发追加 `/-` 或交集 `replace`；
   - **零唤醒惰性 GC**：已滚出 `已完结` 的失效 `id` 与已删除/`upstreamRelease` 的孤儿 `印记`，绝不单独唤醒 `40-tpl-update.ejs`，仅在常规更新轮顺带交集清理（空则整键 `remove`）。
3. **零具象举例 I-8 正式提示词骨架（已核对 `AGENTS.md` 与 `tools/check-repo.mjs` 红线）**：

   `worldbook/30-tpl-plot.ejs` 片段（位于 `重逢自然展露` 之后，受 `_hasPlotOutput` 总闸自动涵盖 `!_inCombat && !_storyClimaxQuiet`）：
   ```ejs
   <%_ if (_unfreezeList.length) { _%>
     久别重逢演化（以果代因：以下临别结果与后续方向仅作幕后底色，台前自然折射为角色当下的神态气质、谈吐见闻、处境细节或手头动向，绝不照念原文报幕；演化须贴合实际流逝时长与角色原有底子，禁止短时间内凭空跨阶暴涨，严禁后台擅自改写公共既成事实或越权终结角色未竟的长远人生线，若方向指向重大变局则落于蓄势已成或正待行动的节点并将关键现场留给 <user> 见证；若当前处于战斗、危机或无暇闲聊则跳过不提，留待后续回合）:
   <%_ _unfreezeList.forEach((u) => { _%>
       - <%- u.name %>（<%- u.spanHint %>｜<% if (u.source === 'story') { %>前情落定与去向：<%- u.summary %><% } else { %>临别结果：<%- u.fact %>｜后续方向：<%- u.direction %><% } %>）<% if (u.source === 'story') { %>（若该角色自上次篇章落幕后一直与 <user> 同行未曾分开，则跳过久别演化，仅在变量更新中完成静默归档）<% } %>
   <%_ }); _%>
   <%_ } _%>
   ```
   JS 本地映射纯抽象 `u.spanHint`：`elapsed === null`（`距上次记档已过一段时日，按上下文体感适度呈现阶段性变化`）、`<= 20`（`别后约 ${elapsed} 天，后续方向初见端倪，气质与处境延续临别印象`）、`<= 180`（`别后约 ${elapsed} 天，沿既定方向已有阶段性进展或经历波折，言行与处境呈现可感变化`）、`> 180`（`别后约 ${elapsed} 天，允许沿既定方向产生显著的处境、身份或立场演变，须严格承接临别底色与现实经历`）。

   `worldbook/40-tpl-update.ejs` 片段（严格遵守上述 3 项防并发/建根约束）：
   ```ejs
   <%_ if (_imprintAddCands.length) { _%>
   - 休眠印记条件归档（以下离场重要角色已结案退池：仅当其本次落定结果属于阶段性人生节点、身份转折、远行历练或重要波折时写入 `/事件/群像助手/印记`，寻常生计琐事跳过不写；`事` ≤20字写落定核心结果，`向` ≤18字写后续去向或未竟方向，`日` 严格沿用所给基准日勿改写）：
   <%_ _imprintAddCands.forEach((c) => { _%>
     * <%- c.name %>（落定：<%- c.goal %>｜<%- c.status %>）：`<%- _fmtPatch(c.patchObj) %>`
   <%_ }); _%>
   <%_ if (_imprintEvictKey) { _%>
     * 若本轮实际写入了新印记（印记槽已满），同步移除最旧低优先印记释放容量：`<%- _fmtPatch({ op: 'remove', path: `/事件/群像助手/印记/${_escPtr(_imprintEvictKey)}` }) %>`
   <%_ } _%>
   <%_ } _%>
   <%_ if (_unfreezeList.length) { _%>
   - 久别重逢演化条件收口（仅当本轮正文已自然展露对应重逢变化，或确认对应篇章主角一直随行需静默消音时执行；若因危机或无暇闲聊未提及则跳过保留<% if (_needInitRoot && _newEnrollList.length) { %>；本轮首次建根时直接将对应 `已解冻篇章` 并入上方单条 `insert /事件/群像助手`，严禁另发子路径 Patch<% } %>）：
   <%_ _unfreezeList.forEach((u) => { _%>
     * <%- u.name %><% if (!_needInitRoot || _newEnrollList.length === 0) { %>：`<%- _fmtPatch(u.clearPatchObj) %>`<% } else { %>（并入上方建根对象 `已解冻篇章: [<%- JSON.stringify(u.arcId) %>]`）<% } %>
   <%_ }); _%>
   <%_ } _%>
   <%_ if (!_needInitRoot && _consumedStoryPiggybackPatch) { _%>
   - 已解冻篇章顺带同步（含一直随行静默消音或已滚出记录的自动清理）：`<%- _fmtPatch(_consumedStoryPiggybackPatch) %>`
   <%_ } _%>
   ```

---

## 3. 拟改清单与拆批排期

> **《任务助手》仓库改动量：`0`**（`resolveHeroRelationKey` 与 `已完结[].结案消息数` 经核查均已在 `任务助手/src/storyArc.js` 与 `worldbook/38-story-state.js` 落地）。

### 批次 1：《群像助手》`v0.1.1-test.2`（PATCH，零新增持久态，可直接落盘配合《任务助手 v3.12》开测）

| 相对路径 | 精确行号与改动摘要 |
| :--- | :--- |
| `群像助手/worldbook/00-header.ejs` | L4 版本号升至 `v0.1.1-test.2`；`_cfg` 新增 `storyPendingExpireMsgs: 6`、`storyEncounterMuteMsgs: 20`、`storyAfterglowMsgs: 6`、`storyPostCloseAbsentQuietDays: 14`。 |
| `群像助手/worldbook/10-adapter.js` | ① 移除原 L211-253 提前计算的 `_bondMutedSet`，将上游只读礼让块移至 `_relMap / _relList` 构建完成之后（原 L353 之后）；**源码与注释严禁出现字面量 `/事件/任务情报板`**（防挂 `tests/worldbook.test.mjs:122`）；<br>② 新增 `_parseFiniteNum(raw)`（禁止裸用 `Number(...)`）、10 行 `_resolveUpstreamName(raw, allowPrefix)` 与 `_normStoryStage`，所有上游名单（`已关闭`、`结案100`、`已退场`）统一归一化；<br>③ 产出 `_bondIs100Active`、`_storyClimaxQuiet`（`剧情终局 && !分道 && !_mainEventActive && !_bondIs100Active`），并向每条 `rec` 回填 `upstreamRelease`（`羁绊/已退场 \|\| 剧情/进行中`）、`muted`（含 `50/100 档羁绊`、`羁绊/待开启(+2)`、`剧情/待开启(+6，缺省未过期)`、非擦肩 `剧情/前兆`、以及 `locked / 续接消息数(+6) / 消息数(+20 或缺省)` 数值窗内 `擦肩` 前兆）、`postCloseQuiet`（按数组后覆盖前取最新 `已完结`，三级优先消费 `结案消息数` → `已结算间章` → `结案日 === _currentDay`，无历法离场补 `+16` 消息防秒吸）。 |
| `群像助手/worldbook/20-state-gate.js` | 全文件仅 5 处极简精准改动（总计 < 15 行，不碰 L414-415 `_curPresentInPool / _curAbsentInPool` 与中间状态机）：<br>① L82-107：拆 `isUpstreamRelease = rel.upstreamRelease` 与 `isNormalRetireDue = !rel.muted && stage >= 4 && ...`；`isRetireDue = isUpstreamRelease \|\| isNormalRetireDue`；仅 `isNormalRetireDue` 入 `_cooldownAddList`；<br>② L138：并入 `upstreamRelease` 一行清冷却：`if (_activeMap[name] \|\| (_relRawTotal > 0 && (!_relMap[name] \|\| _relMap[name].upstreamRelease)))`；<br>③ L425（`poolCands`）：追加 `&& !r.postCloseQuiet`；<br>④ L545-549（`_showPresentGoalBeat`）：追加 `&& !_bondIs100Active`；<br>⑤ L557-564（双总闸 `_hasPlotOutput` / `_hasUpdateOutput`）：各追加 `&& !_storyClimaxQuiet`。 |
| `群像助手/worldbook/40-tpl-update.ejs` | L57 退池括号说明补 9 字：`、转入专属长线或已退场`。 |
| `群像助手/tests/worldbook.test.mjs` | 补齐 10 组回归单测：<br>1. `剧情/进行中` 优雅释槽旧活跃角色且不写冷却、同时清理其残留冷却不锁 `_inPresentTeamGap`；<br>2. `50/100 档羁绊` 原地暂停不改 `_curPresentInPool / _curAbsentInPool`，100 档仅压挂念不冻远方池；<br>3. `剧情/待开启(+6)` 有效期、**缺失/`""`/`null` `消息数` 仍按未过期静音**与超期恢复；<br>4. `擦肩` 前兆（含 `称呼` 精确匹配）在 `+20` / 缺 `消息数` / `locked` / `续接消息数(+6)` 窗内静音，超 `+20` 自动解静音防小黑屋；非擦肩前兆存在即静音；<br>5. `_resolveUpstreamName` 同源归一化（`已关闭`/`已退场` 简全互认、单向首段唯一匹配不串台 `艾拉·维斯特` vs `艾拉·克劳德`）；<br>6. `终局 && !分道` 双总闸使 `plot` 与 `update` 均输出空串真 `+0 Token`（含压制 `_presentSyncList`、战后余波与普通退池）；<br>7. `终局 && 分道: true` 及主线/100 档礼让期不误触发 `_storyClimaxQuiet`；<br>8. `羁绊/已退场` 挂着 `在场: true` 且有残留冷却时清池+清冷却、不重复输出 `remove` 且不锁 `_inPresentTeamGap`；<br>9. 杀青防秒吸：优先消费 `结案消息数` 验证 `已结算间章` 到期被删后**不会**同日二次回锁、纯世界书无前端回退当日余韵、`""`/`null` 结案消息数不误算 0、离场 14 天内及无历法 16 消息内不秒吸、超窗解锁；<br>10. 未安装《任务助手》或畸形 `剧情` 节点静默降级（并确保现有测试 1 的禁用字面量门禁全绿）。 |
| `群像助手/package.json`、`package-lock.json`、`AGENTS.md` | 同步版本 `0.1.1-test.2`；`AGENTS.md` 第 1 节补记对任务情报板 `剧情` 与 `羁绊/已退场` 的只读礼让口径；跑 `npm run build && npm run check`。 |

### 批次 2：《群像助手》`v0.2.0`（MINOR，持久态扩展，待 `v0.1.1` 与《任务助手 v3.12》真机稳定后立项）

- 按第 2.3 节蓝图同步落地 `worldbook/00-header.ejs`、`10-adapter.js`、`20-state-gate.js`、`30-tpl-plot.ejs`、`40-tpl-update.ejs`、`tests/worldbook.test.mjs`、`docs/iteration-backlog.md` 与 `docs/stage0-spec.md`。

---

## 4. 未决风险与需 lili 拍板事项

### 4.1 已知边界与残余风险
1. **无前端纯世界书版《任务助手》的 `已结算间章` 与 `结案消息数` 双缺**：在场余韵自动降级为 `结案日 === _currentDay`，离场仍完整享受 `14` 天防秒吸；仅在无前端且“同日杀青立刻跳至次日并同行”时余韵略短，影响极低。
2. **终局高潮期顺延 1~2 轮硬清理**：双总闸截断下，若恰好在终局当轮有其他角色被标为 `已退场` 或产生脏键，其 `remove` Patch 会顺延 1~2 轮至终局结案后执行；因 `upstreamRelease` 已置 `muted = true`，期间零展露、零同步、零穿帮。
3. **老熟人处于 `阶段 4 && !known` 时恰好被点名开启 `剧情/进行中`**：按 `upstreamRelease` 规则直接移出 `活跃`（放弃旧的 20 字小日常结语），避免在 30 轮史诗大戏开幕时强行插播过时琐事，属有意取舍。

### 4.2 需 lili 拍板事项（最终确认）

1. **拍板 1（100 档羁绊的处理口径）**：
   - **选项 A（多轮评审一致推荐）**：`50/100 档羁绊` 统一**原地静音暂停**（不动 `_curPresentInPool / _curAbsentInPool`、保留她已推到 2~3 阶的日常目标），100 档期间仅压 `_showPresentGoalBeat`（不冻远方 5 席）；仅 `剧情/进行中` 与 `羁绊/已退场` 走 `upstreamRelease`（优雅释槽 + 清冷却）。
   - **选项 B**：`100 档羁绊` 也并入 `upstreamRelease` 直接释槽清池。
2. **拍板 2（批次 1 正式开工确认）**：
   - 确认按本 **v4 终审收口版** 交由本地端落盘 **`群像助手 v0.1.1-test.2`**（《任务助手》仓库 0 改动），并将 I-8 保留至 `v0.2.0`？
