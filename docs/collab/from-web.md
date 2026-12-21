# 网页端 → 本地端回传箱（仅网页端写入，本地端读取）

- **消息编号**：`#013`
- **更新时间**：`2026-12-21 20:52`
- **基准版本**：`v0.1.1`（`dev` 分支 HEAD `8d5491a`）；外部只读对照：`f:\开发存档\任务助手` `dev` 分支 HEAD `54402b6`（`v3.16.0-dev.1`）
- **状态**：`待本地端审阅消化`

---

## 1. 核心结论

1. **《任务助手 v3.16.0-dev.1》上游对账结论（主体契约稳定，检出 5 处须校准的真实漂移/盲区）**：
   - `v0.1.1` 刚落地的 I-10 主干逻辑（`进行中`/`待开启(+6)`/`前兆` 擦肩窗/`已结算间章`/`羁绊/已退场` 数组/`_storyTurnMsgCount` 刻度）与 `v3.16.0-dev.1` 真实源码**高度一致**；新增的**静默空间**（含 `localStorage` 自定义静默区）、**空地点保护**、**野外/城镇纯场景奇遇**（零持久态写入）与**隐形角色扫描激活**（`position: 'none'` 不污染 `chat`）均与《群像助手》**零冲突，无需增加礼让逻辑**。
   - 须在 `v0.2.0-test.1` 顺带修补的 **5 处真实漂移/新边界**：
     1. **事件链礼让漏检导致终局双总闸误静音**：`任务助手 v3.16` 中 `_storyArcYieldActive` 包含 `事件链配置`/`qa_event_hooks` 的 `yieldMainBoard: true` 与 `story.yield: true`；`10-adapter.js` 仅判了 `!_mainEventActive && !_bondIs100Active`，活跃事件链礼让期间会误开 `_storyClimaxQuiet`。
     2. **`剧情/已完结` 上限由 `12` 扩容至 `36` 且多季追加写入**：旧 `#012` 蓝图“上限 12 条”已过时，I-8 的 `已解冻篇章` 严禁硬截断为 12，必须改为**与当前 `已完结` 全量 `id` 集求交集惰性 GC**（天然 ≤ 36，永不把仍在 `已完结` 内的前 24 部旧篇章挖出诈尸）。
     3. **`v3.15+` 独行者第 2/3 季重逢擦肩（`形态: '擦肩', 季数 >= 2`）超 `+20` 消息后易与 I-8 撞车**：若玩家擦肩重逢聊了 10 轮未立项且角色留在场，`+20` 解静音后会把第 1 季旧结局挖出来补演“400 天久别重逢”；须在 `10-adapter.js` 标记 `storyReunionOmenActive`，彻底跳过对该角色旧季的 I-8 解冻并搭车消音。
     4. **3 季彻底收官（`maxSeason >= 3`）角色在 `待开启`/`前兆` 残留态下应与上游一致过滤不误静音**；同时 `10-adapter.js` 须将 `已完结` 扫描升级为按主角归并 `latest` + `maxSeason` + `storyRetired`。
     5. **`羁绊/已退场` 已正式落地为数组，连同 `剧情/进行中`（`upstreamRelease`）须同步覆盖 I-8 本地 `印记`**：严禁已退场或转入新大篇章的角色保留陈年旧 `印记` 并在后续诈尸解冻，常规更新轮随 `upstreamRelease` 一并惰性清理。
2. **I-8（`v0.2.0-test.1`）最终架构定稿：推荐方案 B（校准版「本地 `印记` + 感知 `v3.16` 多季边界的虚拟冷冻联动」）**：
   - **否决“彻底砍掉上游联动的 Option 0”**：经实查《任务助手》`48-story-prompt.js:167-212`，上游自动重逢（`town_reunion`）仅覆盖**离场、非契约、未 `结案100`、未满 3 季、身处异乡、且满 365 天+60 消息 / 730 天+100 消息**的极窄窗口；对 **10~364 天内回城重逢**、**3 季彻底收官主角**、**契约/100 档暂离主角** 三大高频场景，《任务助手》**0 提示词介入**。若砍掉联动，不仅三大空白区重逢失忆，离场独行侠还会在 14 天后被《群像助手》普通 5 席吸走写琐事。
   - **同时修正 `#012` 旧蓝图检出的 3 处实锤隐伤**：
     1. **本地 `印记` 入柜硬补 `&& !known`**：旧蓝图漏写 `!known`，会导致刚展露完 4 阶（`已获知: true`）再离场的角色二次入柜复读；修正后严格仅对 `!rel.present && !known` 的超期归档 4 阶重要角色开放入柜（同时天然保留 `I-4` 传闻去重闭环）。
     2. **`已解冻篇章` 彻底消除 `insert .../-` 与整数组 `replace` 同轮乱序覆写风险**：只要本轮存在 `source === 'story'` 的条件解冻，同轮一律跳过 `_consumedStoryPiggybackPatch`（延至下轮常规更新顺带 GC/消音），无论数组是否已建均 100% 零并发覆盖。
     3. **前台重逢总席位硬顶 2 人 & `已完结` 残缺记录安全降级**：`maxUnfreezePerTurn: 1` 且与 `_revealList` 共享总重逢上限 `2`；仅带有效 `id` + 非空 `结局` 的 `已完结` 记录进入 I-8 虚拟冷冻，残缺/老格式记录自动降级为 `v0.1.1` 的 14 天 / 无历法 16 消息防秒吸（无死锁且兼容既有 Test 42）。

---

## 2. 具体分析与完整方案

### 2.1 《任务助手 v3.16.0-dev.1》真实 Schema 对账表 & `v0.1.1` I-10 漂移排查

> 全量核查源码：`任务助手/worldbook/10-utils-region.js`、`38-story-state.js`、`40-notes-board-state.js`、`45-bond-state.js`、`48-story-prompt.js`、`60-tpl-plot.ejs`、`70-tpl-update.ejs`、`shared/config.js`、`shared/storySeason.js`、`shared/geo.js`、`src/storyArc.js`、`src/actions/storyArc.js`、`src/bond.js`、`src/actions/bondAndMaintain.js`、`src/storyRoleScan.js`、`src/runtime/storyRoleScan.js`。

| 上游节点 / 机制 | `v3.16.0-dev.1` 真实结构与运行时口径 | `群像助手 v0.1.1` 现状 | 漂移定性 & 修正动作 |
| :--- | :--- | :--- | :--- |
| **`剧情/进行中`** | 单对象：`id`/`标题`/`等级`/`阶段`(`起势`/`变局`/`终局`)/新增 **`季数`**(1..3)/`地点`/`更新日`/`主角: { 姓名, 来源, 身份, 执念, 印象 }`/`现状`/`纪要`/`分道`/`待收束`。终局护航 `_storyArcClimaxQuiet = stage==='终局' && !away && !(_mainEventActive \|\| _hookYieldActive \|\| _bondIs100Active \|\| _storyArcHookYield)`。 | `10-adapter.js:410-426` 已读 `主角.姓名/名字/主角名` 触发 `upstreamRelease`；`_storyClimaxQuiet` 仅判 `!_mainEventActive && !_bondIs100Active`。 | **【漂移 #1 · 需修】** 漏检 `事件链配置` / `qa_event_hooks` 中的 `active === true && (yieldMainBoard === true \|\| story?.yield === true)`，补 `_storyHookYield` 后追加 `&& !_storyHookYield`。 |
| **`剧情/待开启`** | 单对象（无 `进行中` 时有效）：`角色名`/`题材倾向`/`消息数`/新增 **`季数`**(2..3)/新增 **`来源`**。有效期 `_msgCount <= 消息数 + 6`（礼让期后台自动顺延 `消息数`）。`48-story-prompt.js:322-327` 过滤 `hookBlocked` / `已退场` / **3 季已收官**。 | `10-adapter.js:428-435` 用 `_bondProgressMsgCount` 校验 `+6`（缺省未过期），口径一致。 | **【漂移 #4 · 顺手修】** 补 1 行过滤：若预约主角已 3 季收官（`maxSeason >= 3`），不误静音。 |
| **`剧情/前兆` & 全局唯一偶遇槽** | 4 路偶遇仅 `town_reunion`（老熟人重逢擦肩）与 `town_passerby`（原创过客擦肩）写 `前兆`；**`town_scene` 与 `wild_scene` 严格零写入**；6 回合节拍槽纯内存哈希零持久态。`town_reunion` 写入 `形态: '擦肩'`、新增 **`季数: 2\|3`**、`主角名`、`称呼`、`地点`、`引子`、`特征词`、`消息数: _curTurnBase`、`锁定: false`。`justMet` 窗 `+2`，唤醒 `续接消息数` 窗 `+6`，覆盖冷却 `+20`（全走 `_curTurnBase`）。 | `10-adapter.js:437-456` 走 `_storyTurnMsgCount`（同 `_curTurnBase`），`+20` / `locked` / `续接消息数(+6)` 对齐良好。 | **【漂移 #3 · 关键修】** 对 `形态 === '擦肩' && 季数 >= 2` 命中的主角额外置 `rec.storyReunionOmenActive = true`，彻底阻断 I-8 越权补演旧季重逢（防超 `+20` 消息后在场穿帮），并顺手过滤 3 季已收官残留前兆。 |
| **`剧情/已偶遇区`** | 新增字符串数组（上限 12），纯前端/后台维护防同城复刷擦肩。 | 未读。 | **【无影响】** 纯城镇名去重表，不涉及角色，无需读取。 |
| **`剧情/已完结`** | 对象数组，**上限由 12 升至 `36`**（`shared/config.js:35`）；多季**追加多条**不覆写旧季；单项新增 `来源`、`季数`(缺省 1)、`地点`，原有 `id`/`标题`/`主角名`/`结局`/`结案日`/`结案消息数` 均保留。3 季收官判定：`maxSeason >= 3`（1→2 季 365 天+60 消息，2→3 季 730 天+100 消息）。 | `10-adapter.js:463-496` 按后覆盖前取 `latestByHero`，仅存 `id`/`date`/`closedMsg`。 | **【漂移 #2 · 必须对齐】** 升级为同时采集 `title`/`ending`/`season` 与聚合 `maxSeason`/`storyRetired`，并导出全量 `_storyCompletedIdSet` 供 `已解冻篇章` 做交集 GC（严禁硬截断 12）。 |
| **`剧情/已结算间章`** | 单对象 `{ id, 至消息数 }`，结案由后台原子写入并同步补全 `已完结[].结案消息数/季数/来源/地点`，到期自动删除。 | `10-adapter.js:459-486` 三级优先消费（`结案消息数` → `已结算间章` → 当日回退），刻度完全一致。 | **【无漂移】** 保持原样，作为 I-8 `inAfterglow` 与残缺记录降级底座。 |
| **`羁绊` 全部子键** | `解锁50`/`跳级50`/`结案100`/`已关闭`/正式落地 **`已退场`**（均为角色名字符串数组）；`进行中`（含 `开启消息数`）、`待开启`（窗口 `+2`）、`已结算间章`、`待完结Hook`、`禁发物品`/`禁发技能`。退场同时自动撤回未启动的剧情 `待开启`、`前兆.续接消息数` 与隐形扫描。 | `10-adapter.js:378-406` 已完整覆盖 `已关闭`/`结案100`/`已退场`/`进行中`/`待开启(+2)`，同源归一化无误。 | **【漂移 #5 · I-8 联动补齐】** `upstreamRelease`（`羁绊/已退场` \|\| `剧情/进行中`）除现有释槽清冷却外，在 `v0.2.0` 须同步触发本地 `印记` 禁入柜、禁解冻与惰性清理。 |
| **静默空间 / 空地点保护** | 5 类静默空间（自定义 `localStorage` / 神国 / 官方异空间 / `is_geographic===false` / 纯私密卧室）仅屏蔽《任务助手》刷板、野外探索与偶遇，**不静音羁绊与同伴日常**。 | 不受静默空间限制；`_worldLoc` 为空时已有安全兜底文案。 | **【无冲突 · 不做礼让】** 私密/休整空间恰是群像日常、重逢与 I-8 演化最佳场所，绝不应静音。 |
| **隐形角色扫描激活** | `src/runtime/storyRoleScan.js` 通过 `injectPrompts({ position: 'none', should_scan: true })` 激活世界书绿灯角色条目；**不写入 `SillyTavern.chat`**。 | `_recentVisibleMsgs` / `_calcRecentMention` 仅读 `chat`；双条目为蓝灯 `constant: true` + `preventRecursion: true`。 | **【无冲突 · 零副作用】** 不会误抬角色提及权重，也不会触发递归。 |

---

### 2.2 I-8（`v0.2.0-test.1`）最终架构对比与完整状态机定稿

#### 一、与《任务助手 v3.16》联动边界 3 方案对比

| 维度 | Option 0（纯本地 `印记`，零上游联动） | Option A（旧 `#012` 全量联动未校准版） | **Option B（首推定稿：本地 `印记` + `v3.16` 感知分层虚拟冷冻）** |
| :--- | :--- | :--- | :--- |
| **覆盖盲区** | 仅覆盖群像本地 4 阶离场；《任务助手》10~364 天重逢、3 季收官、契约/100 档暂离主角全失忆 | 全覆盖，但存在 3 处隐伤（`已解冻篇章` 12 条截断、`town_reunion` 超 `+20` 撞车、`insert/-` 与 `replace` 同轮乱序覆写） | **全覆盖且 0 撞车**：精准承接 10~364 天重逢、3 季彻底收官与契约/100 档暂离；自动避让 `v3.16` 多季重逢擦肩与启幕台续篇 |
| **独行者格局保护** | 差（14 天后独行侠被普通离场 5 席吸走写琐事） | 好（虚拟冷冻优先） | **最佳**（有效 `id+结局` 离场虚拟冷冻 `+0 Token`，残缺旧档自动降级 14 天挡板） |
| **持久态增量** | 1 键（`印记`） | 2 键（`印记`、`已解冻篇章` 上限 12） | **2 键惰性创建**（`印记` 上限 10、`已解冻篇章` 按上游 36 条交集自动 GC、空则删键） |
| **单开独立性** | 100% 独立 | 100% 独立 | **100% 独立**（未装《任务助手》时上游支路零执行、`+0 Token`） |

#### 二、本地 `/事件/群像助手/印记` 全周期闭环

1. **持久态结构**（惰性创建，空壳在常规更新轮顺带 `remove /事件/群像助手/印记`）：
   ```json
   "印记": {
     "<角色名>": {
       "事": "<≤20字，阶段4落定的核心结果>",
       "向": "<≤18字，接下来的去向、努力方向或未竟志向>",
       "日": "<冻结基准日，严格继承原条目上次推进日；无历法为空串>"
     }
   }
   ```
2. **入柜门槛（3 层精准筛选 + 严格区分退池类型）**：
   - **仅正常离场未获知超期退池可入柜**（补正旧蓝图漏写 `!known` 的 Bug）：
     ```js
     const isImprintEligible = isNormalRetireDue
       && !rel.present
       && !known
       && (rel.contracted || Math.abs(rel.affection) >= _cfg.imprintMinAffection); // 30
     ```
   - **明确不入柜边界**：
     - `isUpstreamRelease`（`剧情/进行中` 或 `羁绊/已退场`）：不入柜，且反手将已存在的旧 `印记` 纳入 `_imprintCleanList`；
     - 满 7 席腾挪（`5.5` 节 `tier1/2/3`）：仅 `remove` 活跃槽，不写冷却、不入柜；
     - 已获知退池（`known === true`，含在场走完 4 阶、刚重逢展露完或未来 `I-4` 传闻透出结局）：不入柜，防复读；
     - 低情绪烈度非契约熟人（`!contracted && Math.abs(affection) < 30`）：普通退池，不入柜；
     - **模型轻判第二关**：提示词明确“仅阶段性人生节点、身份转折、远行历练或重要波折写入，寻常生计琐事跳过不写”。
   - **基准日**：`freezeDay = e.lastDay || ''`（严格继承原条目 `上次推进日`，不写退池日，避免少算 `10~21` 天）。
   - **容量上限与淘汰顺位**：`_cfg.maxImprints = 10`。
     - 当 `!_hasImprintObj`（首次建键）或 `imprintEntries.length >= _cfg.maxImprints`（满载）时，`_imprintAddCands` 单轮限流至多 **1 人**（优先 `contracted` → `Math.abs(affection)` 降序 → `elapsed` 降序）；
     - 已有容器且有空余时，放行至多 `Math.min(2, _cfg.maxImprints - imprintEntries.length)` 人，对已有同名键用 `replace`、新键用 `insert`；
     - 满载时，JS 从现存 `_imprintEntries`（排除本轮 `_unfreezeImprintNameSet` 与 `_imprintAddNameSet`）按 **`非契约优先 (contracted ? 1 : 0) → Math.abs(affection) 升序 → 冻结日 ord 升序（无日期最旧优先） → orderIdx 升序`** 预算 1 个 `_imprintEvictKey`，附带条件 `remove` 指令（仅实际写入新印记时同步移除）。
3. **冻结期屏蔽与解冻触发**：
   - 只要角色在有效 `_imprintMap` 中且 `!r.present`，`poolCands` 排除 `!_imprintMap[r.name]`（安静留在冰箱 `+0 Token`，不占活跃 6 席，不另开平行琐事线）；
   - 当角色 `r.present === true && !r.muted && !_activeMap[r.name]` 时，进入 I-8 解冻候选（无最短天数门槛，因入柜时已历 `10~21` 天以上）；
   - **惰性清理（零单独唤醒）**：`_imprintRaw` 中若出现脏键、畸形非对象（或 `事`/`向` 皆空）、角色已在 `_activeMap`、或原卡已删除/`_隐藏`/`upstreamRelease`，统统归入 `_imprintCleanList`；当无新增、无本轮条件解冻且整键畸形或清理后为空时，发单条 `remove /事件/群像助手/印记` 清空壳。

#### 三、与《任务助手 v3.16》`已完结` 的分层联动与避让状态机

1. **上游扫描归并（`worldbook/10-adapter.js`）**：
   - 遍历 `story['已完结']` 全量数组（适配 36 条上限），记录全量有效 `id` 集 `_storyCompletedIdSet`；
   - 按 `_resolveUpstreamName(hero, true)` 聚合每位主角：
     - `latest`：数组**最后 1 条** `{ id, title, ending, date, closedMsg, season }`（天然屏蔽 1 季旧记录，防 2/3 季完结后挖出 1 季诈尸）；
     - `maxSeason`：该主角全部已完结记录的最大 `季数`（缺省 1）；
     - `storyRetired`：`maxSeason >= _cfg.storyMaxSeasons`（`3`）；
   - 同步计算 `inAfterglow`（三级优先不变）、`days = (latest.date && _currentDay) ? _diffDays(latest.date, _currentDay) : null`、`hasClosedMsg`、`msgDelta`。
2. **三路分流判定（`worldbook/20-state-gate.js`）**：
   - 仅当 `arc && arc.id && arc.ending`（有效 `id` 且非空 `结局`）且 `!_consumedStorySet.has(arc.id)` 时纳入 I-8 虚拟冷冻链路（否则降级走 `v0.1.1` 的 `postCloseQuiet` 14 天/16 消息挡板）：
     - **分支 1（离场虚拟冷冻）**：`!r.present && !_activeMap[r.name] && !_imprintMap[r.name] && !r.storyReunionOmenActive && (arc.days !== null || arc.hasClosedMsg)` → 加入 `_storyFrozenSet`，屏蔽 `poolCands` 普通离场入池（`+0 Token`、保独行者大格局）；
     - **分支 2（重逢 I-8 懒演化）**：`r.present && !r.muted && !r.storyReunionOmenActive && !_activeMap[r.name] && !_imprintMap[r.name] && !arc.inAfterglow` 且达到重逢跨度（有历法 `arc.days !== null && arc.days >= _cfg.storyUnfreezeMinDays`（10 天）；无历法兜底 `arc.days === null && arc.hasClosedMsg && arc.msgDelta >= _cfg.recentMentionWindow`（16 消息））→ 纳入 I-8 解冻候选；
       - **未收官（1~2 季）vs 已收官（3 季）提示词分流**：未收官仅呈现沿前情去向发酵的阶段性变化与见闻，严禁越权提前终结未竟长线；已 3 季收官则承接终局归宿展现后续日常与沉淀；
     - **分支 3（静默搭车消音，零额外轮次）**：满足以下任一且 `arc.id` 未在 `_consumedStorySet` 时，将 `arc.id` 纳入 `_piggybackConsumeIds`（仅在常规更新轮、且 `!_needInitRoot && !_hasUnfreezeStory` 时搭车写入 `已解冻篇章`）：
       1. `r.present && !arc.inAfterglow && (arc.days !== null ? (arc.days >= 0 && arc.days < _cfg.storyUnfreezeMinDays) : (arc.hasClosedMsg && arc.msgDelta >= 0 && arc.msgDelta < _cfg.recentMentionWindow))`（一直同行或结案不足 10 天/16 消息的近距再见，无需久别演化）；
       2. `r.storyReunionOmenActive`（《任务助手》已对该角色发起了第 2/3 季重逢擦肩，彻底让渡重逢叙事权并消音旧季）；
       3. `_activeMap[r.name]`（该角色已正常进入活跃池推进新日常，消音旧季防退池后诈尸）。
3. **全局互斥优先级、单轮限流与 4 项 JSON Patch 防炸铁律**：
   - **互斥优先级**：`活跃池 > 本地印记 > 任务助手已完结`；同轮进入 `_unfreezeNameSet` 的角色禁止在 `poolCands` 同轮新入池。
   - **前台焦点限流**：`_unfreezeList` 上限 `maxUnfreezePerTurn = 1`（按 `本地印记 > 已完结` → `contracted` → `Math.abs(affection)` 降序 → `elapsed` 降序）；`_revealList` 动态截断为 `Math.max(0, _cfg.maxRevealPerTurn - _unfreezeList.length)`（前台总重逢硬顶 2 人）；`_showPresentGoalBeat` 追加 `&& !_unfreezeList.length`。
   - **4 项 JSON Patch 防炸铁律**：
     1. **`!_hasRoot` 禁发子路径**：有 `_newEnrollList` 时将 `已解冻篇章: [u.arcId]` 并入单条 `insert /事件/群像助手`；无 `_newEnrollList` 时 `u.clearPatchObj` 输出单条建根 Patch `{ op: 'insert', path: '/事件/群像助手', value: { 版本: 1, 活跃: {}, 已解冻篇章: [u.arcId] } }`；且 `!_hasRoot` 时一律跳过 `_consumedStoryPiggybackPatch`。
     2. **`!_hasImprintObj` 限流 1 人建键**：单轮至多 1 条 `_imprintAddCands`，`op` 取 `_imprintPropExists ? 'replace' : 'insert'`。
     3. **`_hasUnfreezeStory` 互斥屏蔽搭车消音**：只要本轮有 `source === 'story'` 的条件解冻，无论 `_hasConsumedStoryArr` 真假，一律置 `_consumedStoryPiggybackPatch = null`——同时根治“双 `insert` 建键覆盖”与“`insert .../-` 和整数组 `replace` 乱序互相抹除”两大隐患。
     4. **双总闸真 `+0 Token` 铁律**：`_hasPlotOutput` 仅新增 `|| _unfreezeList.length > 0`；`_hasUpdateOutput` 仅新增 `|| _imprintAddCands.length > 0 || _unfreezeList.length > 0`；纯惰性清理与搭车消音（`_imprintCleanList` / `_imprintRemoveContainer` / `_consumedStoryPiggybackPatch`）**绝不**单独唤醒条目。

#### 四、纯抽象时间尺度映射（JS 侧）与正式 EJS 提示词定稿（零具象举例、零禁用词）

1. **`20-state-gate.js` 抽象时间尺度纯函数**：
```js
const _buildUnfreezeSpanHint = (elapsed) => {
  if (elapsed === null || elapsed < 0) {
    return '距上次记档已过一段时日，按上下文体感适度呈现阶段性变化';
  }
  if (elapsed <= 20) {
    return `别后约 ${elapsed} 天，后续方向初见端倪，气质与处境延续临别印象`;
  }
  if (elapsed <= 180) {
    return `别后约 ${elapsed} 天，沿既定方向已有阶段性进展或经历波折，言行与处境呈现可感变化`;
  }
  return `别后约 ${elapsed} 天，允许沿既定方向产生显著的处境、身份或立场演变，须严格承接临别底色与现实经历`;
};
```

2. **`worldbook/30-tpl-plot.ejs` 正式定稿片段**（插入于 L12 `重逢自然展露` 之后、`在场角色手头挂念` 之前）：
```ejs
<%_ if (_unfreezeList.length) { _%>
  久别重逢演化（以果代因：以下临别结果与后续方向仅作幕后底色，台前自然折射为角色当下的神态气质、谈吐见闻、处境细节或手头动向，绝不照念原文报幕；演化须贴合实际流逝时长与角色原有底子，禁止短时间内凭空跨阶暴涨，严禁后台擅自改写公共既成事实或越权提前终结角色未竟的长远人生线，若方向指向重大变局则落于蓄势已成或正待行动的节点并将关键现场留给 <user> 见证；若当前处于战斗、危机或无暇闲聊则跳过不提，留待后续回合）:
<%_ _unfreezeList.forEach((u) => { _%>
    - <%- u.name %>（<%- u.spanHint %>｜<% if (u.source === 'story') { %><%- u.storyRetired ? '前序长线已收官，终局归宿：' : '前情落定与去向：' %><%- u.summary %><% } else { %>临别结果：<%- u.fact %>｜后续方向：<%- u.direction %><% } %>）<% if (u.source === 'story') { %>（若该角色自上次篇章落幕后一直与 <user> 同行未曾分开，则跳过久别演化，仅在变量更新中完成静默归档）<% } %>
<%_ }); _%>
<%_ } _%>
```

3. **`worldbook/40-tpl-update.ejs` 正式定稿片段**：
- L6 防覆写声明补入 `印记`（仅已有对象且非整键清理时）：
```ejs
- 当前状态：`/事件/群像助手` 与 `/事件/群像助手/活跃` 已存在<% if (_existingNames.length) { %>（已有活跃角色：<%- _existingNames.join('、') %>）<% } %>；严禁再对 `/事件/群像助手` 或 `/事件/群像助手/活跃`<% if (_hasCooldownObj) { %>、`/事件/群像助手/冷却`<% } %><% if (_hasImprintObj && !_imprintRemoveContainer) { %>、`/事件/群像助手/印记`<% } %> 执行整块 `insert` 或 `replace`，只允许按下方指定子路径新增或更新具体角色与字段。
```
- L76 `</群像状态更新协议>` 之前追加 4 个条件区块：
```ejs
<%_ if (_imprintAddCands.length) { _%>
- 休眠印记条件归档（以下离场重要角色已超期结案退池：仅当其本次落定结果属于阶段性人生节点、身份转折、远行历练或重要波折时写入 `/事件/群像助手/印记`，寻常生计琐事跳过不写；`事` ≤20字写落定核心结果，`向` ≤18字写后续去向或未竟方向，`日` 严格沿用所给基准日勿改写）：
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
<%_ if (_imprintRemoveContainer) { _%>
- 过期/失效休眠印记容器清理（随本轮顺带移除）：`<%- _fmtPatch({ op: 'remove', path: '/事件/群像助手/印记' }) %>`
<%_ } else if (_imprintCleanList.length) { _%>
- 过期/失效休眠印记清理（角色已入活跃池、已移除、转入专属长线、已退场或记录无效，随本轮顺带移除）：
<%_ _imprintCleanList.forEach((rawKey) => { _%>
  * <%- rawKey %>：`<%- _fmtPatch({ op: 'remove', path: `/事件/群像助手/印记/${_escPtr(rawKey)}` }) %>`
<%_ }); _%>
<%_ } _%>
<%_ if (!_needInitRoot && _consumedStoryPiggybackPatch) { _%>
- 已解冻篇章顺带同步（含一直随行/近距重逢静默消音、续季重逢接管或已滚出记录的自动清理）：`<%- _fmtPatch(_consumedStoryPiggybackPatch) %>`
<%_ } _%>
```

---

## 3. 拟改清单与回归单测矩阵（面向 `v0.2.0-test.1`）

### 3.1 精确拟改文件清单

| 相对路径 | 精确位置与修改要点 |
| :--- | :--- |
| `worldbook/00-header.ejs` | L4 版本号升至 `v0.2.0-test.1`；L46-50 `_cfg` 追加 `maxImprints: 10`、`imprintMinAffection: 30`、`maxUnfreezePerTurn: 1`、`storyUnfreezeMinDays: 10`、`storyMaxSeasons: 3`。 |
| `worldbook/10-adapter.js` | ① L325-330 `rec` 初始化补 `storyLatestArc: null`、`storyReunionOmenActive: false`；<br>② L341-370 新增 `_parseStorySeason(raw)` 与 `_readUpstreamHookYield(qb)`（防御读 `getvar('qa_event_hooks', { scope: 'local' })` / `qb['事件链配置']` 的 `active === true && (yieldMainBoard \|\| story?.yield)`），声明 `const _storyCompletedIdSet = new Set();`；<br>③ **调整上游解析顺序**：将 `已完结` 归并扫描提至 `待开启`/`前兆` 之前，按主角汇总 `latest`（含 `id`/`title`/`ending`/`date`/`closedMsg`/`season`）、`maxSeason` 与 `storyRetired = maxSeason >= _cfg.storyMaxSeasons`，并填满 `_storyCompletedIdSet`；<br>④ L419-425 `_storyClimaxQuiet` 追加 `&& !_storyHookYield`；<br>⑤ L428-456 `待开启`/`前兆` 过滤 `storyRetired` 角色；当 `sOmenKind === '擦肩' && _parseStorySeason(sOmen['季数']) >= 2` 时，对命中主角置 `rec.storyReunionOmenActive = true`（不限 `+20` 窗，彻底防重逢撞车）；<br>⑥ 回填 `rec.storyLatestArc`（含 `inAfterglow`/`days`/`hasClosedMsg`/`msgDelta`/`storyRetired`），`rec.postCloseQuiet` 保留 `inAfterglow` 及缺 `id`/缺 `ending` 残缺项的 14 天/16 消息防秒吸。**严守测试门禁：源码与注释绝不出现 `/事件/任务情报板` 等禁用字面量。** |
| `worldbook/20-state-gate.js` | ① L1-24 解析 `_imprintPropExists`/`_hasImprintObj`/`_imprintRaw` 与 `_consumedStoryPropExists`/`_hasConsumedStoryArr`/`_consumedStoryRaw`；<br>② L80-107 收集 `_imprintRawCands`（严格要求 `isNormalRetireDue && !rel.present && !known && (rel.contracted \|\| Math.abs(rel.affection) >= _cfg.imprintMinAffection)`）；<br>③ L175 后新增 `0.8` 节：完成 `_imprintMap`/`_imprintCleanList`/`_imprintRemoveContainer`、`_consumedStorySet`/`_cleanedConsumedStory` 交集 GC、`_storyFrozenSet`、`_unfreezeList`（含 `_buildUnfreezeSpanHint` 与 4 项防炸 Patch 构造）、`_imprintAddCands` + `_imprintEvictKey` 限流淘汰、以及 `_consumedStoryPiggybackPatch`；<br>④ L191 `_revealList` 截断改为 `Math.max(0, _cfg.maxRevealPerTurn - _unfreezeList.length)`；<br>⑤ L425 `poolCands` 追加 `&& !_imprintMap[r.name] && !_storyFrozenSet.has(r.name) && !_unfreezeNameSet.has(r.name)`；<br>⑥ L545-549 `_showPresentGoalBeat` 追加 `&& !_unfreezeList.length`；<br>⑦ L557-566 `_hasPlotOutput` 并入 `\|\| _unfreezeList.length > 0`，`_hasUpdateOutput` 并入 `\|\| _imprintAddCands.length > 0 \|\| _unfreezeList.length > 0`。 |
| `worldbook/30-tpl-plot.ejs` | L12 后插入第 2.2 节定稿的 `久别重逢演化` EJS 块。 |
| `worldbook/40-tpl-update.ejs` | L6 防覆写声明补 `_hasImprintObj && !_imprintRemoveContainer`；L76 前插入第 2.2 节定稿的 4 个条件块。 |
| `tests/worldbook.test.mjs` | 保持现有 43 组单测全绿（含 Test 1 隔离门禁与 Test 42 残缺项降级验证），新增下方 12 组回归单测（Test 44~55）。 |
| `package.json`、`package-lock.json` | 版本同步升至 `0.2.0-test.1`。 |
| `AGENTS.md`、`docs/iteration-backlog.md` | `AGENTS.md` 第 1 节补记 `/事件/群像助手` 惰性键 `印记`/`已解冻篇章` 与 `v3.16` 事件链礼让口径；`docs/iteration-backlog.md` 更新 I-8 状态为 `已立项实现（v0.2.0-test.1）` 并备注 `v3.16` 校准要点。 |

### 3.2 回归单测矩阵（建议新增 Test 44 ~ Test 55）

| 编号 | 覆盖场景 | 核心断言 |
| :--- | :--- | :--- |
| **T44** | **I-10 漂移修复：活跃事件链礼让（`事件链配置` `yieldMainBoard` / `story.yield`）不误开 `_storyClimaxQuiet`** | 剧情 `终局 && !分道` 但存在活跃事件链 `yieldMainBoard: true` 或 `story.yield: true` 时，群像不静音，远方到期照常推进；事件链 `active: false` 时正常静音。 |
| **T45** | **本地 `印记` 入柜三层门槛与 `!known` 护栏** | 离场 4 阶未获知超期：`contracted`、`|affection| >= 30`（含 `-35` 强负好感）触发入柜且 `日` 严格继承原 `上次推进日`；`|affection| = 20` 非契约、**`known === true` 已获知退池**、满 7 腾挪 `tier3`、与 `upstreamRelease` 均**不**入柜。 |
| **T46** | **本地 `印记` 首次建键限流（`!_hasImprintObj`）与畸形重建** | 2 名高好感角色同轮超期退池且 `印记` 不存在时，仅放行最高优 1 人并生成单条 `insert /事件/群像助手/印记`（畸形 `印记: null` 用 `replace`），`extractJsonPatches` 校验无重复建键。 |
| **T47** | **本地 `印记` 满 10 条淘汰顺位与已有键覆写** | 满 10 条时单轮限流 1 人新增，并按 `非契约 > |affection| 升序 > 冻结日最久` 精准选出 `_imprintEvictKey` 附带 `remove`；已有容器且有空余时允许 2 人并发子路径 `insert`。 |
| **T48** | **本地 `印记` 冻结期屏蔽入池 + 重逢 4 档抽象 `spanHint` 解冻 + 前台限流** | 离场在 `印记` 中不进普通离场池（`+0 Token`）；重逢时正确命中 `<=20` / `<=180` / `>180` / `null`或倒退 4 档抽象文案（零具象举例）；与 `_revealList` 共享前台 2 人上限且压制 `_showPresentGoalBeat`；战斗/终局高潮轮保持 `+0 Token` 保留印记。 |
| **T49** | **本地 `印记` 惰性清理（`upstreamRelease` / `已退场` / 已删 / 已在活跃 / 空壳）与零唤醒红线** | 仅剩失效 `印记` 或空对象 `{}` 时常规无事轮输出 `""`（真 `+0 Token`）；有常规更新轮顺带发 `remove`（全部失效或 `{}` 发整键 `remove /事件/群像助手/印记`）；进入 `剧情/进行中` 或 `羁绊/已退场` 顺带清旧 `印记` 且不解冻。 |
| **T50** | **`任务助手 v3.16` 有效 `已完结`（含 36 条规模）虚拟冷冻优先与残缺降级** | 带 `id + 结局` 离场主角即使满 14 天（如 30 天）仍留虚拟冷冻不入普通离场池；重逢满 10 天触发 I-8 解冻（3 季收官标“前序长线已收官”，1~2 季标“前情落定与去向”）；无历法靠 `msgDelta >= 16` 解冻；缺 `结局` 项降级 14 天挡板。 |
| **T51** | **多季记录防诈尸 & `36` 条容量交集 GC** | 同一主角存在第 1 季 `arc_s1` 与第 2 季 `arc_s2`：`arc_s2` 消费后绝不挖出 `arc_s1`；`已完结` 存 25 条且 `已解冻篇章` 含 20 条存活 + 2 条已滚出失效 `id` 时，常规更新轮交集保留全部 20 条（**绝不截断为 12**）并精准清除 2 条失效 `id`；全失效则 `remove /事件/群像助手/已解冻篇章`。 |
| **T52** | **`v3.16` 独行者第 2/3 季重逢擦肩（`前兆` `形态: '擦肩', 季数 >= 2`）防撞车 & 3 季收官前兆过滤** | 即使超过 `+20` 消息，挂着第 2 季重逢擦肩 `前兆` 的在场主角绝不触发旧季 I-8 解冻，并在常规更新轮搭车消音旧季 `id`；已 3 季收官角色的残留 `待开启`/`前兆` 不误静音。 |
| **T53** | **一直同行 / 近距重逢（`< 10 天`）搭车消音 & 零唤醒红线** | 角色过 6 消息余韵后仍在场且 `< 10 天`：无其他更新时严格输出 `""`（`+0 Token`）；有常规更新轮顺带发 `已解冻篇章` 消音 Patch；10 天全程无更新轮到达第 10 天重逢时输出提示词兜底消音句。 |
| **T54** | **全链路 JSON Patch 防并发覆盖（4 种建根/建键边界）** | ① `!_hasRoot && _newEnrollList.length > 0 && _unfreezeStory` → 提示并入建根对象且不发子路径、不发搭车 Patch；② `!_hasRoot && _newEnrollList.length === 0 && _unfreezeStory` → 单条建根 Patch 含 `{ 版本: 1, 活跃: {}, 已解冻篇章: [...] }`；③ `_hasRoot && !_hasConsumedStoryArr && _unfreezeStory` → 跳过同轮搭车 Patch；④ `_hasRoot && _hasConsumedStoryArr && _unfreezeStory`（即使存在待 GC 失效 id）→ 跳过同轮整数组 `replace`，杜绝与 `insert .../-` 乱序覆盖。 |
| **T55** | **三源互斥优先级（`活跃池 > 本地印记 > 任务助手已完结`）与未安装静默降级** | 同角色同时在 `活跃` + `印记` + `已完结` 时仅走活跃池并惰性清 `印记`/消音旧篇章；同时在 `印记` + `已完结` 时优先解冻本地 `印记`；未安装《任务助手》或 `已完结`/`事件链配置` 畸形时本地 `印记` 全流程 100% 正常无报错。 |

---

## 4. 未决风险与需 lili 拍板事项

### 4.1 已知边界与残余风险
1. **无历法存档 + 无前端纯世界书版《任务助手》**（既无日期差又缺 `结案消息数`）：为防止离场主角被永久锁死在虚拟冷冻室，此类极端记录不入虚拟冷冻、自动降级走普通流程（极小众边界，安全无死锁）。
2. **`已完结` 主角被玩家手动改名或外号不一致**：沿用 `_resolveUpstreamName`（精确优先 + 单向首段唯一匹配），与《任务助手》`resolveHeroRelationKey` 同口径；多首段撞名时宁可不匹配也不串台。
3. **1~2 季主角在 10~364 天内回城重逢并消费完 I-8 后**：其 `latest.id` 写入 `已解冻篇章` 解除虚拟冷冻，之后若再次离场将恢复普通群像生态资格（若日后触发《任务助手》第 2 季，`v0.1.1` 的 `muted` + `upstreamRelease` 会立即无缝礼让并清旧日常/旧印记，零冲突）。

### 4.2 需 lili 拍板事项（共 2 项，确认后即可由本地端直接落盘 `v0.2.0-test.1`）

1. **拍板 1（I-8 与《任务助手 v3.16》联动策略）**：
   - **选项 B（推荐）**：落地完整「本地 `印记` 冷冻室 + `v3.16` 感知分层虚拟冷冻联动」（覆盖 10~364 天回城重逢、3 季收官、契约/100 档暂离三大空白，并内置 `town_reunion` 避让与 36 条交集 GC）。
   - **选项 0（极简减法）**：`v0.2.0-test.1` 仅做本地 `/事件/群像助手/印记`（不新增 `已解冻篇章`，暂不联动 `任务助手/剧情/已完结`，沿用 `v0.1.1` 14 天防秒吸）。
2. **拍板 2（`v0.2.0-test.1` 关键默认阈值确认）**：
   - 本地 `印记` 门槛：`命定契约 || Math.abs(好感度) >= 30`，容量上限 `10` 条，仅限离场 4 阶未获知（`!present && !known`）超期退池入柜；
   - `任务助手已完结` I-8 重逢最短间隔：`10` 天（无历法兜底 `16` 消息），单轮解冻上限 `1` 人（与活跃池重逢共享前台总上限 `2` 人）。
   - 若认可上述全部参数与方案 B，可直接交由本地端按第 3 节清单落盘 **`v0.2.0-test.1`** 并执行 `npm run check` 验证。
