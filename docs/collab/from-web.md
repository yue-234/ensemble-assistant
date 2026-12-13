# 网页端 → 本地端回传箱（仅网页端写入，本地端读取）

- **消息编号**：`#005`
- **更新时间**：`2026-12-13 00:05`
- **基准版本**：`v0.1.0-test.3`（Git HEAD `5670beb`，对比对象：`muzi9277/st-npc-life` `v4.5.1`）
- **状态**：`待本地端审阅消化`

---

## 1. 核心结论

1. **总体判定：`st-npc-life` 对《群像助手》有显著的“机制与文本工程借鉴价值”，但二者处于完全不同的架构赛道——绝不能照搬其整体框架，而应按“立即可偷的纯文本/门控微技巧 → v0.2.0 轻量调度与暗骰思想 → 远期方案 B 工程样板”三层拆解吸收。**
   - 《群像助手》走的是**寄生《命定之诗》`stat_data` 的零前端、零副 API、极轻状态（6 人共用池 + 单节点 7 字段）路线**，天然免疫重 roll/删楼且非触发轮真 `+0 Token`；
   - `st-npc-life` 是**通用无卡依赖的原生前端重型扩展**（副 API 异步驱动 + 独立聊天元数据存储 + 10 楼层快照回滚 + 19 字段 NPC 卡 + 9 大 `world` 子系统），它用近 280 KB 引擎代码解决的许多问题（自动建档、防删楼回滚、独立副 API 并发与缓存）在我们零前端架构里**本来就不存在**，但在**“如何让后台推演不空转、如何让 Depth 1 不稀释指令、如何从长文本提纯人设与清洗思维链”**这些共性痛点上，对方踩坑极深、代码实战经验很值钱。
2. **最值得偷师的 Top 5 招**：
   1. **人设去外貌提纯（`src/text.js:extractPersonaSoul`）**：替换当前 `10-adapter.js` 对离场非契约角色 `背景故事` 生切前 60 字的做法，按性格/执念/目标/关系打分保序提纯，零 Schema 改动、零额外 Token 直接提升首轮入池起念质量。
   2. **思维链预填孤立闭合清洗 + 无主地名/方位后缀归一化（`src/text.js:cleanReplyText`、`normalizeLocationCore`、`OWNERLESS_LOCATIONS`）**：直接补齐当前 `10-adapter.js` 漏剥预填 `</think>` 与常见 CoT 标签、以及 `20-state-gate.js` `_normalizeMainLoc` 未过滤“房间/室内/街道”等无主泛词和“门口/二楼”等方位后缀的实锤盲区。
   3. **Depth 1 焦点互斥让路 + 单角色唯一指挥权（`src/livingWorld.js:buildStagePromptInjectionDetailed`、`planDirectorDirectives`）**：重逢展露轮让常规手头挂念让路防指令堆叠；中长期新增机制时严格保证同一角色单轮只吃一条最高优先级指令。
   4. **Swipe 稳定的确定性权重暗骰（`src/livingWorld.js:rollArcOutcomeTone` + `src/text.js:fastHash`）**：`v0.2.0` 离场推进到阶段 3/4 时用纯哈希确定性抽取“顺风/小代价/波折转向/受挫”基调，零新增字段、首 roll 与 Swipe 100% 一致，专治大模型后台推进千篇一律“顺风顺水办妥”的平庸感。
   5. **三档重要度轮换 + 远期方案 B 的“0 正文物理隔离与分工防双写”（`src/livingWorld.js:selectNpcsForUpdateTurn`、`runBackstageArbiter`、`src/engine.js:willAutoArbiter`）**：前者无缝对接 `stage0-spec.md 4.1` 的百人分级调度，后者直接为远期方案 B 提供“主更新与幕后推演按在场/离场切权不打架”的成熟蓝本。
3. **绝对不能抄的四大禁区**：
   - **世界命运钟 / 幕后自动判死（`src/clocks.js`）**：与《群像助手》“温和生活感、禁无故发刀”基调及原卡 `/事件`、《任务助手》定位正面冲突，绝不能背着玩家把原卡角色判死；
   - **19 字段重卡片 + 9 子系统状态树（`src/constants.js`、`src/storage.js`）**：照搬进主模型 `<UpdateVariable>` JSON Patch 会立刻导致 Token 爆炸与 Patch 大面积漏写；
   - **重正则驱动的“高亲密思念寻人 / 夜访修罗场 / Boss 警戒派兵”强偶遇引擎（`src/livingWorld.js:selectBestEncounterCandidate`）**：表面标榜去中心化，实则把大量离场角色重新绑回围绕 `<user>` 转的偶遇戏码，与《群像助手》“去中心化 + 主权极硬 + 温和克制”哲学背道而驰；
   - **提示词内具象举例与禁词表、以及一刀切剥离 `<div>`/`<table>`**：前者直接撞穿 `AGENTS.md` 与 `tools/check-repo.mjs` 模板红线，后者会误杀用 `<div>` 包裹正文的美化预设。

---

## 2. 详细对比分析

### 2.1 架构路线的根本差异与绝对禁区

| 对比维度 | 《群像助手》（`v0.1.0-test.3`） | `st-npc-life`（`v4.5.1`） | 路线分歧结论 |
| :--- | :--- | :--- | :--- |
| **宿主与存储载体** | 寄生《命定之诗》`stat_data` 的 `/事件/群像助手`（零前端、纯双 `[mvu_plot]` EJS） | 独立 SillyTavern 原生前端扩展 + `chat_metadata` + 每楼层 10 层滚动快照（`src/storage.js:saveFloorSnapshot`） | **路线根本分歧**：我们天然借 MVU 实现重 roll/删楼 100% 同步，省掉 500+ 行快照、防抖、事件竞态代码。 |
| **驱动模型与成本** | 主模型随正文同轮输出 `<UpdateVariable>`，非触发/战斗轮真 `+0 Token` | 强依赖独立副 API（每次 AI 回复后发 1 次主更新 + 可选 `arbiter` 群像请求 + 可选 `isolated` 最多 10 路请求） | **v0.x~v1.x 绝对禁区**：绝不要求玩家配置副 API；仅远期方案 B 可参考其异步分工模式。 |
| **角色真源与建档** | 严格只读《命定之诗》`/关系列表`，绝不自建 NPC 或回写 `/关系列表` | 副 API 从自由正文自动识别建档并维护 `aliases`、`playerAliases` | **天然优势差异**：我们无需自建 NPC 与主角化名隔离表，仅在扫名防误唤醒上做轻量参考。 |
| **状态体量** | 单角色 7 个短字段（活跃上限 6 人）+ 轻量 `冷却` 字典 | 单角色 19 个字段 + `world` 下 9 大数组/字典（`ledger.knows`、`rumors`、`queue`、`trends`、`interactions`、`relations`、`arcs`、`clocks`、`deceased`） | **绝对禁区**：单次主模型 `<UpdateVariable>` 承载不了重状态树，必须死守极简持久态。 |
| **世界观调性** | 温和生活感、主权极硬、无他向暧昧、绝不无故发刀 | 偏向强戏剧/强冲突/强偶遇（死亡钟、夜访修罗场、敌对盯梢、Boss 派兵、反派视角） | **调性分歧**：只吸取其“防空转、防洗白、防 OOC”的机制骨架，剥离其戏剧化/催偶遇外壳。 |

---

### 2.2 维度一：对当前 `v0.1.x`（零前端、零 Schema 变更）的立即可用微启发

#### 1. Depth 1「3 槽聚光灯」与指令防稀释（对比 `worldbook/30-tpl-plot.ejs`）
- **对方源码机制（`src/livingWorld.js:buildStagePromptInjectionDetailed`）**：
  - 将原先最多 11 块 Depth 1 提示词强行收拢为 3 槽：**Slot 1（极简底线 + 最多 2 条点名立场锁）→ Slot 2（在场焦点聚光灯：合并支线交棒 `100`/重逢 `90`/心绪 `82`/暗打算 `76`/关系暗流 `72`/提及第三方 `70`/余波 `66`/`60`，硬限最多 2 条且优先分给 2 名不同角色）→ Slot 3（场外唯一入口：偶遇 > 临近世界钟 > 后台风声，严格三选一互斥）**。
  - 同时通过 `detectExplicitOoc(latestUserText)`（`src/text.js`）实现 OOC 最高让路。
- **对比《群像助手》现状与可落点**：
  - 我们的 `30-tpl-plot.ejs` 本身已很克制（最多 3 短块，远轻于对方），但存在一个真实重叠点：**当回城重逢轮（`_revealList.length > 0`）恰好撞上每 6 轮的 `_showPresentGoalBeat` 时**，同一轮会同时亮出 `群像基调` + `重逢自然展露（至多 2 人）` + `在场角色手头挂念（1 人）`，主模型在同一楼层要兼顾 3 组角色动态，注意力容易稀释。
  - **零 Schema 极简借鉴**：在 `20-state-gate.js` 中给 `_showPresentGoalBeat` 增加 `!_revealList.length` 互斥条件（重逢展露轮直接把当轮聚光灯留给重逢角色，在场常规挂念顺延），一行业务代码即可落实现场焦点互斥。
  - **关于 `detectExplicitOoc` 的审慎评估**：`st-npc-life` 的正则 `/(\(\s*ooc\b|（\s*ooc\b|\[\s*ooc\b|【\s*ooc\b|(?:^|\n)\s*ooc\s*[:：])/i` 只要玩家消息任何位置带了 `(OOC: ...)` 就会拦截偶遇。对《群像助手》而言，玩家经常发“正常正文 + 末尾一句 `(OOC: 保持轻松节奏)`”，若一刀切静音 `plot`/`update` 反而漏推进；仅在**整条玩家消息去除 OOC 括号/前缀后剩余正文极短（纯 OOC 指令轮）**时静音 `plot` 才稳妥，且绝不改动 `update` 的退池/重逢逻辑。

#### 2. 隐蔽标签 / 思维链深度清洗（对比 `worldbook/10-adapter.js:_stripHiddenBlocks`）
- **对方源码机制（`src/text.js:cleanReplyText`、`extractNarrativeForPresence`）**：
  - `COT_TAG_GROUP` 覆盖了酒馆生态大量真实预设标签：`think_nya|think|thinking|thought|thoughts|thought_process|cot|chain_of_thought|reasoning|analysis|reflection|scratchpad|inner_thought|inner_monologue|planning|plan|director_think|director_note|思考|思考过程|思维链|推理|推理过程|构思|剧情规划|导演思考`；
  - **`COT_ORPHAN_CLOSE_RE` 处理预填孤立闭合前缀**：很多酒馆预设把 `<think>` 写在 Assistant Prefill 里，导致保存进 `chat[].mes` 的文本**没有开标签、只有前半段思维链 + `</think>` + 后半段正文**；对方检测开头到首个闭合 CoT 标签，仅当剩余正文 `>= 20` 字时安全裁去前缀；
  - `extractNarrativeForPresence` 还做了 2 遍循环剥离一层嵌套 `<details>`，以及剥离 `<status>` / `<状态栏>` / `<variables>` / `_.set(...)` 等。
- **对比《群像助手》现状与可落点**：
  - 当前 `10-adapter.js:122-128` 仅做 1 遍剥离 `<UpdateVariable>`、`<think>`、`<thinking>`、`<thought>`、`<details>`、`<!-- -->`。如果玩家使用的预设带 `<cot>` / `<thinking>` 预填孤立闭合或 `<思考>` 标签，思维链中反复权衡的配角名会直接污染 `_recentVisibleMsgs` 与 `_lastMsgRaw`，造成“正文没写、脑补里提了两次”的假点名与假近期权重！
  - **立即可抄（注意避坑）**：
    1. 扩充 `_stripHiddenBlocks` 的 CoT 标签集合 + 补上 `COT_ORPHAN_CLOSE_RE`（要求裁后剩余 `>= 20` 字防误伤）；
    2. 对 `<details>` 跑 2 遍循环覆盖常见双层折叠；
    3. 补充剥离 `<status>` / `<statusblock>` / `<状态栏>` / `<variables>` 与 Markdown 三反引号代码块（仅影响 `_stripHiddenBlocks`，绝不影响 `_inCombat` 读取原始战中面板）；
    4. **严禁盲抄对方剥离 `<div>` / `<table>`**：部分酒馆美化正则/预设会将整段正文放进 `<div>` 容器，盲剥会把正文直接洗空。

#### 3. 离场远端渗入、同场景推进、人设去外貌提纯与地名去泛化
- **人设去外貌提纯（`src/text.js:extractPersonaSoul`）→ 立即可抄**：
  - 当前 `10-adapter.js:230` 用 `_clip(rawVal['背景故事'], _cfg.bgClipLen)` 生硬截取前 60 字；若角色背景前两句是外貌/发色/出身套话，最关键的性格底线、执念或人际线索会被直接截断。
  - 借鉴 `extractPersonaSoul` 的句级打分思路，在 `10-adapter.js` 写一个约 20 行的轻量 `_clipPersonaSoul(raw, maxLen)`：按句末标点/换行切句，命中 `性格|脾气|原则|底线|禁忌|执念|目标|动机|经历|关系|秘密|弱点|习惯|喜好|厌恶|势力|立场|擅长` 加分，仅命中 `身高|体重|三围|发色|瞳色|肌肤|长发|短发|身穿|穿搭` 且无灵魂词减分，按分数挑选后再**按原句序拼装**至上限。零 Schema 改动、零额外 Token，直接提升离场非契约角色首次入池起念的立目标质量。
- **无主地名过滤 + 方位后缀剥离（`src/text.js:OWNERLESS_LOCATIONS`、`normalizeLocationCore`）→ 立即可抄**：
  - 当前 `20-state-gate.js:205-215` 的 `_normalizeMainLoc` 仅过滤了 `未知地点`。若两名分处不同城镇的离场角色在原卡/旧态下被写成 `地点: "房间"` / `"屋内"` / `"街道"` / `"路上"`，`_normalizeMainLoc` 会返回相同的 `"房间"`，导致 `_getSameLocPeers` 误报 `同地活跃`！同时若写成 `黑沼镇·酒馆门口` 与 `黑沼镇·酒馆大厅`，末段因带方位后缀无法归一。
  - 在 `20-state-gate.js` 补入极简无主泛词黑名单（`房间/屋内/室内/室外/屋外/路上/路边/走廊/门口/附近/这里/那里/原处/某处/外面/里面/街上/街道`）并对末段剥离方位后缀（`门口/门外/门前/里面/内部/附近/大厅/大堂/一楼/二楼/室内/室外`），零 Schema 改动且完全放在纯 JS 中（不触碰模板红线）。
- **离场远端渗入（`selectAmbientProseHint`）与同场景时间推进（`estimateStoryTimeGapMinutes`）→ 暂不塞入 `v0.1.x`**：
  - `v0.1.x` 坚持离场静默、零传闻/消息队列字段，且离场本来就按历法 `2 天 / 7 天` 推进（不会出现 5 分钟后台乱跳），因此这两项在 `v0.1.x` 无需强塞；其中“定居/高位角色靠渠道交涉而非硬出门”的思想，当前 `40-tpl-update.ejs` 已通过抽象句“按其身份门路转入后续交涉、借助渠道处置”覆盖。
- **单轮静态防观望提醒 + 具体实体名防泛化（零具象红线自检通过）**：
  - `st-npc-life` 揭示了模型后台更新的两大通病：① 写“观望/等待时机/按兵不动”原地空转（`PASSIVE_STALL_RE`）；② 把旧态里具体的物品/地点/人名泛化成“东西/某处”（`COMPACT_SYSTEM_PROMPT` 铁律 4）。
  - 在《群像助手》中，无需任何历史数组：可在 `20-state-gate.js` 中对 `_dueAdvanceList` 角色的当前 `e.status` 做一次纯 JS 静态检测（命中观望空转正则且未命中实质动作结果时标 `stalled: true`），在 `40-tpl-update.ejs` 该行仅追加抽象提示 `｜上轮偏停滞，本轮务必落子产出具体行动结果`；并在推进通则补半句抽象原则“保留原目标与现状中已确立的具体物事与对象名，勿泛化为笼统代称”。**红线自检**：正则全留在 JS 代码中，模板**零具象举例、零具象禁词表**，且绝对没有把“允许观望/暂缓”混入离场推进（恰恰相反，是强制打破观望）。

#### 4. 主角化名 / 泛称头衔防误唤醒（对比 `worldbook/20-state-gate.js:_isNameMentioned`）
- **对方源码机制（`src/constants.js:GENERIC_TITLES`、`src/text.js:normalizeAliases`、`src/engine.js:playerAliases`）**：
  - 对方因自由正文建档，需要用 `playerAliases` 拦截主角马甲、用 `GENERIC_TITLES` 过滤泛称别名。
- **对比《群像助手》现状与可落点**：
  - 我们只读 `/关系列表`，天然不会把主角或主角化名误建成 NPC；且在 `_calcRecentMention` 中玩家“提起/打听”离场熟人本就是合理的入池加权信号，**不需要**照抄 `MEMORY_OR_DISTANT_MENTION_RE`。
  - 但 `20-state-gate.js:273` 的简称切分 `stripped.split(/[·•・‧･.\s/\\-]+/).find(Boolean)` 有一个真实隐患：若 `/关系列表` 存在 `酒馆·老板`、`商队·护卫`、`神秘·老人`、`Sir·Gawain`、`Lady·Sarah` 这类带泛称/头衔前缀的角色名，`firstPart` 会被提取为 `酒馆` / `商队` / `神秘` / `Sir` / `Lady` 并直接拿去匹配正文，极易误唤醒或误判玩家点名！
  - **立即可抄**：借鉴 `GENERIC_TITLES` 思路，在 `20-state-gate.js` 纯 JS 侧为 `firstPart` 增加轻量 `_genericShortParts` 黑名单（屏蔽中英文常见泛称与头衔作为简称命中，**不影响全名匹配**），且绝不写入提示词模板。

---

### 2.3 维度二：对后续版本（`v0.2.0` / `stage0-spec.md` v0.5~v1.0 及远期方案 B）的中长期机制借鉴

#### 1. 角色重要度分级（核心 / 常驻 / 边缘）与轮换保活
- **对方源码（`src/livingWorld.js:resolveNpcTier`、`selectNpcsForUpdateTurn`）**：
  - `core`（高羁绊/Boss/手动锁定，每轮必更）> `normal`（隔 4 楼即 2 轮轮换）> `minor`（离场每 10 楼休眠，出场立刻唤醒），单轮硬顶 `maxNpcsPerUpdate: 6`，桶内按 `lastUpdatedFloor` 升序（最久未更优先）公平轮换。
- **适配《群像助手》的评估与方案（`v0.2.0` 高度推荐）**：
  - 与 `stage0-spec.md 4.1` 的「百人级群像三层分级调度」高度同构，且我们甚至可以**零新增角色配置字段**直接从原卡 `/关系列表` 派生三档：`命定契约 || 好感度 >= 50` 为核心；`好感度 >= 10 || 有背景故事` 为常驻；其余为边缘（边缘不主动占离场 5 席，仅在在场连续互动后破门）。
  - 搭配 `stage0-spec.md 4.1` 规划的极简 `休眠印记`（`{ 角色名: 上次结案日 }`，替代或复用扩展后的 `冷却` 时间戳），即可用**“离场退池最久优先”**替代当前纯靠 `orderIdx` 滚动偏移的选人平手规则，大幅改善大存档的轮换体感。

#### 2. 信息差（知情账本）与单向暗中行动防全知
- **对方源码（`src/livingWorld.js:recordKnows`、`upsertNpcInteraction`、`runBackstageArbiter`、`runIsolatedNpcUpdates`）**：
  - `ledger.knows` 维护 60 条活跃 + 25 条终态事实；`upsertNpcInteraction` 用 `"单向": true` + `ONEWAY_STEALTH_RE && !MUTUAL_EXPOSED_RE` 双保险隔离暗中偷听/盯梢的 `awareNpcs` 与 `rel.secretTo`；真正的物理防全知靠独立副 API 请求 `runBackstageArbiter`（0 主角正文）与 `runIsolatedNpcUpdates`（单角色隔离包）。
- **适配《群像助手》的评估**：
  - **`v0.x~v1.x` 明确不引入 `ledger.knows`**：主模型本身能看见完整聊天正文，靠在 `stat_data` 维护几十条账本再回喂主模型属于典型的重状态膨胀与无效消耗；我们现有 `已获知: boolean` + `公共事实一致性` 是零副 API 架构下的最优解。
  - **远期方案 B 极高价值**：`src/engine.js:willAutoArbiter` + `src/livingWorld.js:runBackstageArbiter` 演示了一套非常干净的**“主更新与幕后推演分权防双写协议”**——当幕后独立模型触发轮到来时，主更新显式跳过离场角色只管在场与正文新事，幕后引擎只吃离场精简卡 + 精简人设 + 各自知情切片（0 主角正文），推完直接写回并同步刷新停滞/轮换计数。这套接口切分值得直接写入方案 B 架构参考。

#### 3. 多拍半随机支线暗骰（顺风/代价/转向/吃瘪）与“场内交棒 / 一次性余波”
- **对方源码（`src/livingWorld.js:rollArcOutcomeTone`、`planDirectorDirectives`、`applyArcUpdatesAndEffects`、`buildStagePromptInjectionDetailed`）**：
  - `rollArcOutcomeTone` 用 `fastHash(arcId|step|npcName|friction)` 在 4 档基调（`顺风得手 / 带代价惨胜 / 意外转向 / 受挫吃瘪`）中做**确定性加权暗骰**，且会读角色 `伤势/体力` 自动把部分顺风权重挪给代价/吃瘪；
  - 支线中途若主角遇见角色或踏入支线地点触发 `[支线交棒]`，完结后保留 `completedFloor` 窗口与 `surfaceCount`（最多提示 3 次或正文提及即销号）。
- **适配《群像助手》的评估（`v0.2.0` 强推荐轻量化移植）**：
  - **完全不需要建 `arcs` 新表！** 我们的活跃池本身就是单向 4 阶段（`1 起念 → 2 着手 → 3 波折/转折 → 4 落定/收尾`），只需在 `20-state-gate.js` 中对进入 `阶段 3` 或 `阶段 4` 的离场推进节点，用 `fastHash(name + '|' + goal + '|' + lastDay)` 确定性抽出本轮结果倾向（温和默认档以“顺利推进 / 小有代价 / 意外转向”为主、极低概率“暂遇受挫”，绝不发刀；未来接入 `stage0-spec.md 4.2` 离场演进烈度开关后联动调权重，甚至可读原卡角色 `状态效果` 中的虚弱/受伤态微调权重！）。
  - **优点**：**0 新增持久态字段、首 roll 与 Swipe 100% 稳定、约 +15 Token/到期角色**，就能彻底解决离场 4 阶段永远是直线平推的审美疲劳！
  - **单角色唯一指挥权**：`v0.2.0` 以后若同时拥有“远方传闻/来信”、“双轨推进”、“分歧锁定”等模块，应严格借鉴其 `seekingPrioritySet / handledArcNpcs` 互斥设计，确保单个角色单轮只命中 1 条主导指令。

#### 4. 轻量人物关系网 / 传闻扩散 / 世界命运钟（冲突排查）
- **世界命运钟（`src/clocks.js`）→ 明确舍弃**：
  - 虽做了主线不限 + 动态单槽、以及世界钟免疫“照顾/安抚”词误重置等精细防呆，但其核心产物（限时死亡/背叛/全城危机倒计时 + 后台自动判死 + 严禁诈尸铁律）与《群像助手》“温和生活感”以及《命定之诗》原卡 `/事件`、《任务助手》存在**严重职责重叠与越权风险**（私自改写原卡角色生死）。
- **传闻扩散（`src/livingWorld.js:diffuseRumorsLocal`、`selectAmbientProseHint`）→ `v0.2.0` 轻量借鉴**：
  - 与《任务助手》无冲突，与原卡 `午后茶会.千里远望`（仅播报契约角色）互补。不需要照搬 `rumors` 20 条数组与 `hops/heardBy` 账本，只需借鉴其**区域锚点匹配 + 单轮至多 1 条 + 冷却节流 + 非契约优先（防撞车原卡新闻）**，直接服务于 `stage0-spec.md 4.1` 的「远方来信 / 传闻浮现」。
- **轻量人物关系网（`src/livingWorld.js:upsertNpcRelation`、`syncInitialRelationsFromCards`）→ `v1.0` 小圈子阶段借鉴**：
  - 对方用极简二元组 `{ npcs, tag, note }`（最多 30 对）+ 仅从文本显式线索初始化（严禁凭好感度脑补情敌），在同场/提及第三方时产出 `[关系暗流]`。到我们 `v1.0` 做「结构化小圈子」时，可极简裁剪为最多 6~10 对非恋爱日常关系（同僚/师徒/街坊/旧怨/搭档），避开任何他向暧昧标签。

#### 5. 代码级立场防洗白迟滞锁 / 惰性空转打破（单次 `<UpdateVariable>` 模式可行性评估）
- **代码级立场防洗白迟滞锁（`src/engine.js:360-387`）**：
  - **机制评估**：对方之所以能做到“恶化秒生效、软化单轮最多挪 1 档、敌对需 `stanceSoftenStreak >= 2`”，是因为副 API 吐出的 JSON 会先经过扩展 JS 的 `mergeUpdateResponse` 拦截加工再落库。
  - **主模型单次 `<UpdateVariable>` 模式下可行性**：**无法实现真正的“写前代码拦截”**（EJS 只在生成前只读计算，无写后拦截钩子，且好感度归属原卡 `/关系列表` 严禁本插件写回）。
  - **可行的降级替代**：在 `v1.0` 引入 `分歧阶梯` 时，采用**“读侧点名锁定（借鉴 `stanceLockLines`，仅对当前处于分歧/抵触态的在场角色注入 1 行防滑跪硬约束，平时 0 Token）+ `40-tpl-update.ejs` 给出仅允许降 1 阶的明确 Patch 约束”**；真正的代码级拦截留给方案 B（带前端提交队列）。
- **惰性空转打破机制（`src/livingWorld.js:recordNpcActivityProgress`）**：
  - 跨轮 bigram 相似度对比因缺少历史 `recent` 数组在纯 EJS 下不可行；但前文 2.2 提出的**“基于当前已存 `现状` 的单轮静态观望词检测”**在主模型模式下 **100% 可行且零 Schema 改动**。

---

### 2.4 去滤镜客观评价：对方工程的亮点与隐性反模式

1. **真实工程亮点**：
   - **对酒馆真实环境的防踩坑意识极强**：预填孤立闭合 CoT 剥离、EJS 标签防误编译（`stripEjsTemplates`）、`lastProcessedFloor + Swipe + Hash` 幂等防切预设/刷正则误触发、10 楼层滚动快照防 `.jsonl` 膨胀、把隔离侧写从 `handleBeforeGeneration` 移出消除输入阻塞与重 roll 重复计费，都是长期真机打磨出来的实打实经验。
   - **Depth 1 演进方向证明了“克制胜过堆砌”**：它从 11 块退回到「3 槽聚光灯」，反向印证了我们《群像助手》从 Day 1 就死守窄焦点、低频节拍与 `+0 Token` 门控的先见之明。
2. **隐性反模式与我们必须引以为戒的坑**：
   - **“口头去中心、代码仍围着主角转”的内在张力**：虽然系统提示词高喊“主角去中心化”，但 `livingWorld.js` 里体积最大的逻辑之一却是 `formatHighBondOffstageHints` + `selectBestEncounterCandidate`（按粘人/温和/傲娇算离场几轮忍耐耗尽冲过来找主角、夜访修罗场、主角风头一盛 Boss 攒满警戒派兵找麻烦）。这类强脚本偶遇一旦跑长局，本质上又把 NPC 拉回了“围着玩家打转的偶遇机器”。
   - **重正则启发式脆弱性**：全库堆砌了数十条超长中文关键词正则（如 `PROTAGONIST_RISE_RE`、`INTIMATE_INTERACT_RE`、`BOSS_ARCHETYPE_RE`、`DOMAIN_KEYWORDS` 等），跨题材（西幻/轻小说/日常）极易漏匹配或误触发；而《群像助手》依托《命定之诗》结构化 `stat_data`（`在场`、`好感度`、`命定契约`、`世界.时间`、`世界.地点`），能用确定性字段就绝不靠猜正文正则，这是我们必须守住的核心架构优势。
   - **提示词含大量具象示例与禁词**：直接导致模型表演路径趋同，违背我们“零具象举例、零具象禁词表”红线。

---

## 3. 按优先级分档的借鉴落地方案清单

> 以下清单仅作选型与改造草案，**未修改仓库任何源码**；标注 `[立即可抄]` 者均为零 Schema 变更、极低改动量（合计约 40~60 行 JS + 1~2 行抽象模板微调）。

### 3.1 `[立即可抄（零 Schema 改动）]`

| 编号 | 借鉴项 | 对方源码出处 | 移植到《群像助手》的极简思路 | 潜在 Token / 体验副作用 |
| :--- | :--- | :--- | :--- | :--- |
| **A1** | **思维链预填孤立闭合 + 扩展 CoT/状态栏清洗** | `src/text.js`: `COT_TAG_GROUP`、`COT_ORPHAN_CLOSE_RE`、`cleanReplyText`、`extractNarrativeForPresence` | 在 `worldbook/10-adapter.js:_stripHiddenBlocks` 扩充常见 CoT 标签（`cot/reasoning/analysis/scratchpad/thought_process/思考/思维链/推理`），增加开头孤立闭合标签安全剥离（剩余 `>= 20` 字生效），`<details>` 跑 2 遍，并剥离 `<status>/<状态栏>/<variables>` 与三反引号代码块（**绝不剥 `<div>`/`<table>`**）。 | **+0 Token**；显著减少预填思维链与状态栏导致的假点名与假近期权重；需补单测防误伤短回复。 |
| **A2** | **离场非契约角色人设去外貌提纯** | `src/text.js`: `extractPersonaSoul`、`SOUL_KW_RE`、`APPEAR_SENT_RE` | 在 `worldbook/10-adapter.js` 将 `bgClip` 从简单 `_clip(..., 60)` 升级为约 20 行 `_clipPersonaSoul(..., 60)`：按句切分，优先保序保留性格/原则/执念/目标/关系句，压低纯身高/发色/衣着句。 | **+0 Token**（上限不变，甚至信息密度更高）；仅在离场非契约首次入池轮生效，无负面体验。 |
| **A3** | **无主地名过滤 + 方位后缀归一化** | `src/text.js`: `OWNERLESS_LOCATIONS`、`LOC_SUFFIX_RE`、`normalizeLocationCore` | 在 `worldbook/20-state-gate.js:_normalizeMainLoc` 增加无主泛词过滤（`房间/屋内/室内/街道/路上/这里/某处` 等返回 `''`）及末段方位后缀剥离（`门口/门外/里面/大厅/一楼/二楼/附近` 等），精准化 `_getSameLocPeers` 同地匹配。 | **+0 Token**；消除不同城市角色同写“房间/街道”误报同地活跃的隐性 Bug；需注意不剥短于 2 字的地名核心。 |
| **A4** | **Depth 1 重逢展露与常规在场挂念互斥让路** | `src/livingWorld.js`: `buildStagePromptInjectionDetailed`（3 槽聚光灯限流思想） | 在 `worldbook/20-state-gate.js` 将 `_showPresentGoalBeat` 改为增加 `&& !_revealList.length`（有重逢展露时当轮把 `plot` 焦点全让给重逢角色，常规在场挂念顺延）。 | **净减 Token**；降低回城重逢轮指令密度，不丢失任何状态同步（`update` 的 `_presentSyncList` 不受影响）。 |
| **A5** | **简称切分过滤常见泛称/头衔前缀** | `src/constants.js`: `GENERIC_TITLES`、`src/text.js`: `normalizeAliases` | 在 `worldbook/20-state-gate.js:_isNameMentioned` 为 `firstPart` 增加纯 JS `_genericShortParts` 过滤（如 `老板/店员/守卫/护卫/路人/神秘/酒馆/商队/Sir/Lady` 等不作为简称命中，全名照常命中）。 | **+0 Token**；避免前缀为头衔或职业的角色在正文中被泛词误点名；严守绝不写入模板。 |
| **A6** | **单轮静态防观望标记 + 具体实体名防泛化** | `src/livingWorld.js`: `PASSIVE_STALL_RE`、`CONCRETE_ACT_RE`、`src/engine.js`: 铁律 4 | 在 `worldbook/20-state-gate.js` 对 `_dueAdvanceList` 角色当前 `e.status` 做静态观望词检测，命中则在 `40-tpl-update.ejs` 该行尾附抽象标记 `｜上轮偏停滞，本轮务必落子产出具体行动结果`；在推进通则补半句抽象原则“保留已有具体物事与对象名，勿退化为笼统代称”。 | 仅在命中停滞时 **+15 Token**；100% 遵守模板零具象举例、零具象禁词表、离场不含允许观望红线。 |

---

### 3.2 `[v0.2.0 候选（需轻量化适配）]`

| 编号 | 借鉴项 | 对方源码出处 | 移植到《群像助手》的极简思路 | 潜在 Token / 体验副作用 |
| :--- | :--- | :--- | :--- | :--- |
| **B1** | **Swipe 稳定确定性权重暗骰（打破离场平庸顺风）** | `src/livingWorld.js`: `rollArcOutcomeTone`、`OUTCOME_WEIGHTS_BY_FRICTION`、`src/text.js`: `fastHash` | 在 `20-state-gate.js` 引入 8 行 `fastHash`，当离场角色进入阶段 `3/4` 推进时，按 `(name\|goal\|lastDay)` 确定性抽取结果基调（温和默认档偏顺利/小有波折/意外转向，极低概率暂遇受挫，绝不发刀），写入 `40-tpl-update.ejs` 该行作为单次抽象走向提示；未来对接 4 维开关的“离场演进烈度”。 | **0 Schema 新增**，每到期节点约 **+10~15 Token**；需注意用抽象基调词防引导模型强行发刀。 |
| **B2** | **三档重要度派生 + 按最久未更新轮换保活** | `src/livingWorld.js`: `resolveNpcTier`、`selectNpcsForUpdateTurn` | 结合 `stage0-spec.md 4.1` 的 `休眠印记`：从原卡 `命定契约/好感度/背景故事` 零字段派生核心/常驻/边缘三档，边缘不主动占离场 5 席；同档内优先按“退池/上次活跃最久”轮换而非纯靠 `orderIdx`。 | 需配合极简 `休眠印记` 字段；可彻底打破大存档头部角色霸屏与尾部永久冷宫。 |
| **B3** | **远方传闻 / 来信的区域锚点与单轮唯一出口** | `src/livingWorld.js`: `selectAmbientProseHint`（Channel 4B/3）、`diffuseRumorsLocal` | 落地 `stage0-spec.md 4.1` 远方浮现时，只保留单轮至多 1 条、与重逢/在场挂念互斥、利用 `_normalizeMainLoc` 区域锚点筛选，并避让原卡已契约新闻栏，**不建 `rumors` 20 条数组或 `heardBy` 账本**。 | 需新增极简冷却键（如 `上次传闻日`）；控制在每 5+ 天至多 1 句，防刷屏剧透。 |
| **B4** | **同日回合双轨推进时的“同场景局部动作”约束** | `src/livingWorld.js`: `planDirectorDirectives`（`timeGapMin < 30` 分支） | 落地 `stage0-spec.md 4.1`「天数 OR 回合数双轨」时，凡由回合数触发且 `elapsed === 0` 天，在 `40-tpl-update.ejs` 注明仅推进当前场景/同日局部进展，严禁跨城跨日瞬移。 | 约 **+15 Token**（仅同日回合触发轮）；有效防止同日百轮场景下的时空错乱。 |
| **B5** | **v1.0 硬核主权期的点名防滑跪锁 + 极简小圈子关系表** | `src/livingWorld.js`: `stanceLockLines`、`upsertNpcRelation`、`syncInitialRelationsFromCards` | 仅在 `v1.0` 启用显式分歧/小圈子时按需挂载：对存在未化解分歧的在场角色下发 1 行点名防滑跪锁（风平浪静 0 Token）；关系表精简至 6~10 对日常非暧昧标签（同僚/师徒/街坊/搭档/旧怨）。 | 若过早引入易诱导戏精化，严格留待 v0 真机跑稳后按 `stage0-spec.md 4.2` 评估启用。 |

---

### 3.3 `[远期参考（方案 B · 后台异步独立小模型再议）]`

| 编号 | 借鉴项 | 对方源码出处 | 对方案 B 的参考价值 | 潜在副作用 / 前提 |
| :--- | :--- | :--- | :--- | :--- |
| **C1** | **主更新 vs 幕后群像引擎分权防双写** | `src/engine.js:willAutoArbiter`、`src/livingWorld.js:shouldAutoRunBackstageArbiter`、`runBackstageArbiter` | 方案 B 引入异步小模型跑离场群像时，触发轮让主链路完全跳过离场只管在场，后台模型吃 **0 主角正文 + 离场精简卡 + 单向知情切片** 实现物理防全知，推完重置停滞/更新计数。 | 需配套前端插件与副 API，仅属于远期方案 B。 |
| **C2** | **代码级写前拦截（立场迟滞锁 / 字段防清空护栏）** | `src/engine.js:mergeUpdateResponse`（`stanceSoftenStreak`、`clearSentinelRe`） | 若未来方案 B 由前端 JS 接管写库，可在合并层做确定性数值/阶梯迟滞校验，彻底根治大模型一轮秒洗白或误覆写。 | 依赖前端写库控制权，纯 EJS 世界书阶段不可行。 |
| **C3** | **楼层 + Swipe + 哈希幂等门控与滚动快照** | `src/engine.js:runUpdateTurn`（`lastProcessedFloor/Swipe/Hash`）、`src/storage.js:saveFloorSnapshot` | 防止酒馆切预设、刷正则或切后台重绘触发重复副 API 扣费，并保证异步任务不阻塞输入键、切局安全丢弃结果。 | 仅在使用独立扩展存储与异步请求时需要。 |

---

### 3.4 `[明确舍弃（路线冲突或违背项目红线）]`

| 编号 | 舍弃项 | 对方源码出处 | 明确舍弃原因 |
| :--- | :--- | :--- | :--- |
| **D1** | **世界命运钟 & 幕后自动判死/防诈尸** | `src/clocks.js` 全文件 | 违背“温和生活感、禁无故发刀/永久退场”默认定位；与原卡 `/事件` 及《任务助手》严重重叠；私自判死原卡 `/关系列表` 角色越权风险极高。 |
| **D2** | **高亲密思念寻人 / 夜访修罗场 / Boss 警戒派兵引擎** | `src/livingWorld.js`: `formatHighBondOffstageHints`、`selectBestEncounterCandidate`（3.5~3.7） | 属于强脚本驱动的“围着 `<user>` 转强偶遇/强修罗场”机制，与《群像助手》去中心化、温和自然、主权极硬的设计哲学背道而驰。 |
| **D3** | **19 字段重卡片 + 60 条 `ledger.knows` + 自由正文自动建档** | `src/constants.js`、`src/storage.js`、`src/engine.js` | 在主模型单次 `<UpdateVariable>` 模式下必然引发 Token 膨胀与 Patch 漏写；且我们严格只读原卡 `/关系列表`，绝不自建 NPC 或回写 `/关系列表`。 |
| **D4** | **剥离 `<div>`/`<table>` 正则 & 模板内具象举例/禁词表** | `src/text.js:extractNarrativeForPresence`、`src/engine.js:COMPACT_SYSTEM_PROMPT` / `FULL_SYSTEM_PROMPT` | 剥离 `<div>`/`<table>` 会误杀美化预设正文；具象举例与禁词表直接违反 `AGENTS.md` 与 `tools/check-repo.mjs` 模板铁律。 |

---

## 4. 读取边界、原创礼仪提醒与待 lili 拍板事项

### 4.1 外部仓库实际读取范围清单（100% 如实标注）

| 文件路径（`F:\开发存档\杂物堆\st-npc-life\`） | 体积 | 读取状态 | 说明 |
| :--- | :--- | :--- | :--- |
| `README.md` | 34 KB | **已全量精读** | 完整核对 v4.0~v4.5.1 演进脉络与设计意图 |
| `src/engine.js` | 86 KB | **已全量精读** | 完整核对提示词、主更新循环、`willAutoArbiter` 分权、立场迟滞锁、幂等门控 |
| `src/livingWorld.js` | 191 KB | **已全量精读** | 完整核对 3 槽聚光灯、三档重要度、暗骰、防空转、单向交集、传闻、关系网、幕后群像引擎与偶遇系统 |
| `src/text.js` | 28 KB | **已全量精读** | 完整核对 CoT 清洗、人设提纯、地名归一、时间差解析、bigram 相似度与哈希 |
| `src/clocks.js` | 25 KB | **已全量精读** | 完整核对世界钟/单人危机钟、死亡归档与防诈尸指令 |
| `src/worldbook.js` | 10 KB | **已全量精读** | 完整核对世界书相关性排序裁切与人设检索 |
| `src/storage.js` | 31 KB | **已全量精读** | 完整核对数据结构规范化与 10 楼层快照回滚 |
| `src/constants.js` | 9 KB | **已全量精读** | 完整核对所有配置默认值、状态 Schema 与 `GENERIC_TITLES` |
| `src/api.js`、`src/host.js`、`src/ui.js`、`style.css`、`index.js`、`manifest.json` | 202 KB | **按交接单跳过** | 属独立前端 UI/宿主胶水与副 API HTTP 封装，与本轮评估无关；文中未对这些文件做任何猜测 |

> **原创交流礼仪提醒**：在精读 `src/engine.js` 与 `src/livingWorld.js` 头部注释时，看到原作者木子（`muzi9277`）留有一段很可爱的留言——表示欢迎交流讨论，如果参考借鉴了设计记得和原作者打声招呼。提醒 lili：后续若拍板采纳其中部分机制思路（我们坚持只借鉴思路、全部按自身架构独立实现，绝不搬运任何源码），不妨找机会去 GitHub 或社区和木子打个招呼交流一下~

### 4.2 待 lili 拍板的 3 个关键方向

1. **决策一：是否先把 `3.1 [立即可抄]`（A1~A6）打包进下一版，还是先拿干净的 `v0.1.0-test.3` 跑完三段式真机验真？**
   - **推荐选项**：建议**先拿当前 `v0.1.0-test.3` 跑完 SillyTavern 真机验真**，把实测反馈和这 6 项零 Schema 微优化（尤其是 **A1 预填 CoT 清洗、A2 人设去外貌提纯、A3 无主地名过滤、A4 重逢/在场挂念互斥**）合并到一轮 `v0.1.0-test.4`（或正式 `v0.1.0` 收口）一次性落地，避免在没做真机验真前反复导包；如果 lili 希望发测前就把这几个低风险小补丁先打上，A1~A5 纯 JS 改动几乎零副作用，也可直接合入。
2. **决策二：`v0.2.0` 的首波核心增强，优先押注哪 2 项？**
   - **推荐组合**：优先落地 **B1（确定性权重暗骰：解决离场 4 阶段千篇一律顺风平推）+ B2（三档重要度派生 & 休眠印记轮换保活：解决大存档轮换公平性）**；随后再视真机反馈决定是否叠加 **B3（远方传闻/来信）** 与 **B4（天数/回合双轨）**。
3. **决策三：是否正式确立“永不引入被动强偶遇/修罗场引擎与后台自动判死命运钟”的长期边界？**
   - 确认此边界后，未来 `v0.2.0~v1.0` 的全部增量设计都会牢牢锚定在《群像助手》“**日常温和、主权极硬、真去中心化、不越权改原卡生死**”的独特定位上，不与 `st-npc-life` 同质化，也不与《任务助手》打架。
