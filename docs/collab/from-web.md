# 网页端 → 本地端回传箱（仅网页端写入，本地端读取）

- **消息编号**：`#011`
- **更新时间**：`2026-12-14 17:00`
- **基准版本**：`v0.1.0`（`dev` 分支 HEAD `c1b2554`；外部核查对象：`F:\开发存档\问题反馈\Prime-1.18-can改v6.5 (1).json`）
- **状态**：`待本地端审阅消化`

---

## 1. 核心结论

1. **两项现象的因果链路已基本闭环，主因指向外挂预设写法与原卡规则叠加，而非《群像助手》代码缺陷**：
   - **现象 A（全体 10 名角色连续爆心里话）**：`Move Check / Write Set / Patch Plan / Coverage Check` 模板**确认出自本预设已启用条目 `🧩 主接口变量@cancannide`**（`85c7f45b-e3b4-430c-bbab-822498d93de2`）。其 `Coverage Check` 强制每轮逐项核对 `好感度、心里话 ... PASS/FAIL→补全`，与《命定之诗》原卡 `心里话`「每次回复都需要随实际剧情更新」且离场白名单仍暴露 `心里话` 叠加，驱动模型逐轮给全部 10 名可见角色补写日常心里话。预设中启用的 `⚙️ 内心话(非user角色)@cancannide` 仅约束正文内 `<inner_voice>`（限 1–3 条、防刷屏），并非变量表刷屏源头。
   - **现象 B（变量表与 `Write Set` 缺失 `/事件/群像助手`）**：本预设**已启用** `🧩 主接口变量@cancannide` 且**已禁用** `🧩 额外接口变量`（说明预设侧走主接口直出 `<UpdateVariable>`，修正了 `#010` 关于预设开额外接口的推测）。全预设启用条目与配套脚本中**不存在**「禁止新建未知节点 / 仅改 `<status_current_variables>` 既有路径」的硬拦截；主要诱因是**结构性读取盲区**：配套脚本 `【命定之诗】消息后处理can改` 将 `depth 0~2` 世界书条目（含《群像助手》）统一打包进 `<VOID_runtime>`，但 **`🧠 Gemini思维链@cancannide` Step 3 的 `READ=` 清单只列了 `<status_current_variables> + <current_calendar_variables> + <虚海规则>.输出生成模块 + 本轮上下文`，遗漏了 `<VOID_runtime>` 与 `OTHER SPECIFIC REQUIREMENTS`**；叠加 `Write Set` 强列举正文/新闻/月历/占卜，`随机灾厄调度器` 的“陨石快讯”命中了明文列出的 `新闻` 路径，而尚未创建的隐藏节点 `/事件/群像助手` 容易被直接略过（同时仍需在提示词预览排查 13 MB 世界书预算截断及 MVU 额外模型开关）。
2. **CoT XML 标签核查发现 1 个通用漏网标签**：Prime 1.18+ 新版在 Gemini 与 Claude 通道统一使用 **`<recorder_thinking>...</recorder_thinking>`** 作为公开思维链标签，当前 `worldbook/10-adapter.js` L150 的 `_cotTagGroup` **尚未覆盖 `recorder_thinking`**（本玩家因开启配套脚本 `【命定之诗】思维链美化` 会在收尾阶段把该标签从 `message.mes` 抽离，但未开该脚本的 Prime 1.18+ 用户会把 `<recorder_thinking>` 留在 `chat[i].mes` 中，影响战斗/人名去噪）。
3. **处理建议**：针对现象 A 与现象 B **维持 Option 0（不改 `40-tpl-update.ejs` 与核心逻辑）**，直接给出精确到本预设条目名的 2 处玩家调整指引；针对 `_cotTagGroup` 漏掉 `recorder_thinking`，因其属于 Prime 1.18+ 通用标签，建议记入下次常规小版本（`v0.1.1` / `v0.2.0`）做 1 行无副作用补齐（或由 lili 拍板是否顺手提前合入）。

---

## 2. 具体分析（带证据摘录）

### 2.1 预设文件概况

- **文件**：`F:\开发存档\问题反馈\Prime-1.18-can改v6.5 (1).json`（约 `3.65 MB`）
- **条目规模**：`prompts` 共 `126` 条；`prompt_order`（`character_id: 100001`）共 `122` 条，其中**已启用 `68` 条**、已禁用 `54` 条。
- **内置扩展**：
  - `extensions.regex_scripts`：`21` 条（`19` 启用 / `2` 禁用）；
  - `extensions.tavern_helper.scripts`：`10` 条全部 `enabled: true`（共约 `1.86 MB`），核心相关脚本为 `【命定之诗】消息后处理can改`、`【命定之诗】思维链美化`、`工作流助手v0.0.58`（当前 `activePresetName` 为 `世界后台引擎v6.5命定版`，5 个子任务中仅 `世界时局与经济简报` 启用，其余 4 个含 `后台角色` 均 `enabled: false`）、`can改-变量修改监测`（`monitorRules` 含 `'事件.**'`，仅做面板记录与坏 JSONPatch 自动修复，无拦截逻辑）。

### 2.2 核查项 1：`Move Check / Write Set / Patch Plan` 与 `心里话` 命中清单

| 条目名称 | `identifier` | `prompt_order` 状态 | 关键原文摘录与定性 |
| :--- | :--- | :---: | :--- |
| `🧩 主接口变量@cancannide` | `85c7f45b-e3b4-430c-bbab-822498d93de2` | **已启用**（idx `98`） | **直接源头**。设置 `变量规划` 注入 Step 3：<br>`- Move Check: [是否有可使用move指令而无需新建的事项]`<br>`- Write Set: [从Changes及本轮正文/面板/卡片计划提取全部需持久化事项→目标路径；新闻不存在或所有子项为空时包含全部新闻子项，否则按规则选2~3条；持续好几天的跨日安排/约定在未来某一天才发生的安排需包含月历事件；{{getvar::占卜叙事指导1}}无则NONE]`<br>`- Patch Plan: [为Write Set逐项指定insert/replace/delta/remove/move；排除只读或脚本维护字段]`<br>`- Coverage Check: [Write Set与Patch Plan逐项对应；复核时间/地点、任务、金钱、在场、着装、好感度、心里话，以及本轮新建或改动的角色、物品、装备、技能、资产、状态效果、事件：PASS/FAIL→补全]` |
| `🧩 额外接口变量` | `9103b46e-5810-4ed9-b06e-4365070fca35` | **已禁用**（idx `99`） | `1_Mode: 额外API` / `3_UpdateVariable Output: 禁止`。**当前未启用**，说明玩家预设侧使用主接口变量模式。 |
| `⚙️ 内心话(非user角色)@cancannide` | `prompt_1793598404994_92jrwcs` | **已启用**（idx `81`） | 仅控制正文 `<inner_voice>` 标签，明文写 `数量：只在关键处插入，总计 1-3 条，全文最多 5 行，不要刷屏`。非变量表 10 人刷屏诱因。 |
| `⚙️ 内心话(全体角色)@cancannide` | `prompt_1793598408979_sdlfqvp` | **已禁用**（idx `80`） | 已关闭，非实机诱因。 |
| `🧩 战斗指挥@Fiona` | `prompt_1794296015449_9rw556t` | **已启用**（idx `96`） | L52 仅限战斗中发生救命/替挡重伤/背叛等重大行为后更新好感度与 `心里话`，非日常全员刷屏诱因。 |
| `工作流助手v0.0.58` → 任务 `后台角色` | `example-replica-family`（`tavern_helper.scripts[5]`） | **已禁用**（`enabled: false`） | 虽包含离场角色 `心里话` 与 `<UpdateVariable>` 规则，但 `世界后台引擎v6.5命定版` 默认关闭该任务，非当前实机诱因。 |

**因果定性**：原卡 `[mvu_update]变量更新规则.yaml` 规定 `/关系列表/${角色名}/心里话`「每次回复都需要随实际剧情更新」且未限在场；原卡 `公共函数.ejs` 的离场裁剪白名单又保留了 `心里话` 字段。在本预设 **`🧩 主接口变量@cancannide`** 的 `Coverage Check` 强制逐项复核 `心里话`（`PASS/FAIL→补全`）的压力下，模型将可见的 10 名角色全部纳入每轮更新。

### 2.3 核查项 2：`/事件/群像助手` 拦截排查与 `prompt_order` 结构链路

1. **硬拦截排查结果（阴性）**：
   - 遍历全部 68 条已启用条目，**未发现**「仅允许更新 `<status_current_variables>` 中已存在路径」「禁止新建未知节点」或否定 `OTHER SPECIFIC REQUIREMENTS` 的硬约束。
   - `🃏 叙事指导@AOO＆cancannide`（`prompt_1793629460854_e3q7ml4`，已启用，idx `31`）自身仅通过 `setMessageVar('stat_data.事件.卜卦叙事指导', ...)` 写入子节点，不整块覆写 `/事件`。
   - `can改-变量修改监测`（`tavern_helper.scripts[6]`）的 `monitorRules` 包含 `'事件.**'`，仅监听展示并自动修复坏 JSONPatch，不拦截 `/事件/群像助手`。
2. **`prompt_order` 与消息后处理重排链路（核心发现）**：
   - 关键相对位置：`18 worldInfoBefore` → `25 worldInfoAfter` → `27 📚 世界结束`（`<|命定_历史开始|>`）→ `29 chatHistory` → `30 📚 深度二`（`pos=1, d=2, o=0`，`<|命定_深度2分界|>`）→ `32 📚 深度九百`（`pos=1, d=900, o=-1`，`<|命定_深度900分界|>`）→ `33 📚 历史结束`（`<|命定_历史结束|>`）→ **`62 📚 文风结束/深度0~2位置`**（`<VOID_runtime><|命定_运行规则区|></VOID_runtime>`）→ `63~97` 规则/正文协议 → **`98 🧩 主接口变量@cancannide`** → **`107 🧠 Gemini思维链@cancannide`** → `111 📚 最终输出格式@cancannide`。
   - 运行时，`【命定之诗】消息后处理can改`（`processDestinedMessages`）会抓取 `depth 0~2` 区间（`<|命定_深度2分界|>` 至 `<|命定_历史结束|>`）内的全部 `role === 'system'` 世界书条目，将其搬运并填充进 `62` 号条目的 **`<VOID_runtime>...</VOID_runtime>`** 中。《群像助手》双条目（`pos=4, depth=1, role=0`）只要未在前端被世界书预算截断，最终均落位于 `<VOID_runtime>`。
3. **导致 `/事件/群像助手` 首次创建容易落空的两处结构性漏读**：
   - **`🧠 Gemini思维链@cancannide`**（`7ecc16c0-7a77-468f-92e2-8154e508cf2c`，已启用，idx `107`）L148：
     ```text
     Step 3: 状态变动与变量
     READ=<status_current_variables> + <current_calendar_variables> + <虚海规则>.输出生成模块 + 本轮上下文 | MODE=STATE_AND_VARIABLES
     ```
     **未将 `<VOID_runtime>` 列入 Step 3 的 `READ=` 来源**（反观 `🧩 事件链兼容` 虽读 `<VOID_runtime>`，但也只限定读取 `<event>`）。
   - **`🧩 主接口变量@cancannide`**（`85c7f45b-e3b4-430c-bbab-822498d93de2`，已启用，idx `98`）L14：
     ```text
     每轮依据<虚海规则>的输出生成模块及 Recorder 审计中的 Variable Plan，输出一个完整的<UpdateVariable>变量更新块。
     ```
     叠加 `Write Set` 明确列举 `Changes` + 正文/面板/卡片 + **新闻** + 月历事件 + 占卜叙事指导，模型在审视 `Write Set` 时会优先扫视 `<status_current_variables>` 既有键与 `<虚海规则>.输出生成模块` 提及项（如 `/新闻/阿斯塔利亚快讯/灾害预警` 的陨石快讯），而首次初始化的 `/事件/群像助手` 既不在 `<status_current_variables>` 中，也不在正文面板或 `<虚海规则>.输出生成模块` 里，极易在 Step 3 规划阶段被整体跳过。

### 2.4 核查项 3：CoT XML 标签与 `worldbook/10-adapter.js` `_cotTagGroup` 对照

| 预设条目 | `identifier` | 启用态 | 使用的 CoT 标签 | `10-adapter.js` `_cotTagGroup` 覆盖情况 |
| :--- | :--- | :---: | :--- | :---: |
| `🔌 Gemini头部` / `🧠 Gemini思维链@cancannide` / `📚 输出协议` / `🔌 Gemini工具一次调用` | `ecc2c6ea-...` / `7ecc16c0-...` / `dafd56fc-...` / `22349298-...` | **已启用** | **`<recorder_thinking>...</recorder_thinking>`**（外层 `<recorder_output>`） | **未覆盖（漏网）** |
| `🔌 Claude头部` / `🧠 Claude思维链` / `🔌 Gemini预填充` / `🔌 Gemini非预填充` / `🔌 Gemini工具两次调用` | `043ce90e-...` / `288f30b6-...` 等 | 已禁用 | **`<recorder_thinking>...</recorder_thinking>`**（预填充尾另含 `<think>`） | **`recorder_thinking` 未覆盖**；`think` 已覆盖 |
| `🧠 Glm思维链` / `🧠 DeepSeek思维链` | `18f79c2d-...` / `4417cb2c-...` | 已禁用 | `<think>...</think>`（及原生 reasoning） | 已覆盖 |
| 正则 `🧠 03｜ [多余内容]隐藏且不发送` | `extensions.regex_scripts[2]` | **已启用** | `(?:recorder_thinking\|thinking\|think)` | 证实 `recorder_thinking` 为 Prime 1.18+ 一等公开 CoT 标签 |

- **当前实机影响边界**：本预设内启用的脚本 `【命定之诗】思维链美化`（`scripts[1]` L2052/L2302）会在流式与收尾阶段提取 `<recorder_thinking>` 到 `message.extra.reasoning` 并以清洗后正文覆写 `message.mes`，因此**在脚本正常生效时** `ctx.chat[i].mes` 中通常不会残留 `<recorder_thinking>`。但对**未安装或关闭该脚本的 Prime 1.18+ 用户**（仅靠 `🧠 03` 正则隐藏，正则不改 `ctx.chat[i].mes`），`<recorder_thinking>` 内的 `认知边界总审`（批量角色名）与 `Step 2`（战前/战中面板术语）会直接漏入 `_stripCombatNoise` 与 `_stripHiddenBlocks`。

---

## 3. 拟改清单与玩家精准调整指引

### 3.1 拟改清单

- **当前决策建议：维持 Option 0（本轮无代码改动）**，不改动 `worldbook/40-tpl-update.ejs` 与核心架构。
- **可选极简兼容项（待 lili 拍板，建议排入下一版本 `v0.1.1` / `v0.2.0` 顺手合入）**：
  - `worldbook/10-adapter.js`（L150）：在 `_cotTagGroup` 字符串末尾追加 `|recorder_thinking`（+18 字符，兼容未开美化脚本的 Prime 1.18+ Gemini/Claude 用户，无正文 Token 增量）。
  - `tests/worldbook.test.mjs`：补充 1 条 `<recorder_thinking>` 含战斗词条与离场人名时的剥离回归测试。

### 3.2 可直接发给玩家的精确调整指引（精确到预设条目名）

> 拆完你的 `Prime-1.18-can改v6.5 (1).json` 了，两件事都找到确切位置了，**不用换预设，只要改预设里 2 个条目里的 3 句话**就能直接解决：
>
> **第 0 步：先一秒验真《群像助手》有没有被 13 MB 世界书预算挤掉**
> - 你预设里已开 `🧩 主接口变量@cancannide`（关了额外接口），只要你 MVU 插件设置里也没开「使用额外模型更新变量」，就走的是主接口直出。
> - 发一轮日常消息后打开酒馆**「提示词预览」**，直接 `Ctrl+F` 搜 **`群像状态更新协议`**：
>   - **搜不到**：优先去世界书把《群像助手》两条目勾上**「忽略预算（Ignore Budget）」**或调大酒馆世界书上下文预算（你的 `工坊dlc.json` 有 168 条常驻，很容易被预算挤掉），同时确认当前原卡 `/事件/开启` 不是 `true`。
>   - **搜得到（位于 `<VOID_runtime>` 里）**：照下面两步改预设即可生效。
>
> **第 1 步：放行 `<VOID_runtime>` 扩展协议（解决 `/事件/群像助手` 首次创建被漏掉）**
> 1. 打开预设条目 **`🧠 Gemini思维链@cancannide`**，找到 `Step 3: 状态变动与变量` 第一行：
>    - 原文：`READ=<status_current_variables> + <current_calendar_variables> + <虚海规则>.输出生成模块 + 本轮上下文 | MODE=STATE_AND_VARIABLES`
>    - 改为：`READ=<status_current_variables> + <current_calendar_variables> + <虚海规则>.输出生成模块 + <VOID_runtime>中的扩展变量更新协议(OTHER SPECIFIC REQUIREMENTS) + 本轮上下文 | MODE=STATE_AND_VARIABLES`
> 2. 打开预设条目 **`🧩 主接口变量@cancannide`**，做两处小补全：
>    - 在 `Write Set:` 末尾的 `无则NONE]` 前补一句：`若<VOID_runtime>含扩展变量更新协议（如<群像状态更新协议>等OTHER SPECIFIC REQUIREMENTS），即使目标路径尚未出现在<status_current_variables>中也须一并纳入Write Set；`
>    - 在最下方 `<VOID_output_module id="RECORDER_VARIABLE_UPDATE">` 第一句 `每轮依据<虚海规则>的输出生成模块` 后补：`及<VOID_runtime>中已授权的扩展变量更新协议（OTHER SPECIFIC REQUIREMENTS）`。
>
> **第 2 步：停掉 10 名离场角色每轮全员爆日常心里话**
> - 就在刚才打开的 **`🧩 主接口变量@cancannide`** 里，找到 `Coverage Check:` 这一行：
>   - 把其中的 `好感度、心里话` 改为：**`好感度、仅本轮在场或实际互动角色的心里话（离场且本轮无直接互动角色的心里话保持不变，禁止全员每轮脑补刷新）`**。
> - （注：预设里另一条 `⚙️ 内心话(非user角色)@cancannide` 只管正文里的心理独白块且限 1–3 条，不是变量表 10 人刷屏的元凶，可以保留。）
>
> **顺手提醒（2 项）**：
> 1. 建议把 `工坊dlc.json` 里的旧版《群像助手》`v0.1.0-test.3` 升级到正式版 `v0.1.0`（记得关闭或删掉旧版两条目，存档直连兼容）。
> 2. 你预设里内置的 `工作流助手v0.0.58` 目前在 `世界后台引擎v6.5命定版` 下默认关闭了 `后台角色` 任务，和《群像助手》不冲突；如果以后切换成 `通用版` 开启了 `后台角色`，它俩功能重叠，建议二选一开启。

---

## 4. 未决风险与需 lili 拍板事项

1. **未决外部变量**：
   - 预设侧已确认走主接口变量模式，但 MVU 插件自身开关（「使用额外模型更新变量」）及 13 MB `工坊dlc.json` 是否在玩家当前上下文预算下发生截断，仍需玩家通过「提示词预览」搜索 `群像状态更新协议` 做最终一步验真。
2. **需 lili 拍板事项**：
   - **拍板 1（Option 0 确认）**：确认针对现象 A / B 维持 **Option 0**（不修改 `worldbook/40-tpl-update.ejs`），仅向玩家输出上述精确预设调整指引。
   - **拍板 2（`recorder_thinking` 兼容排期）**：`worldbook/10-adapter.js` L150 的 `_cotTagGroup` 追加 `|recorder_thinking`（覆盖 Prime 1.18+ Gemini/Claude 通用公开思维链标签）——请选择：
     - **选项 A（推荐）**：记入 Backlog，随下一次常规迭代（`v0.1.1` / `v0.2.0`）顺手合入并补单测，本次不单独发版；
     - **选项 B**：现在即立项做 1 行极简修补并发布 `v0.1.1`（需同步递增三处版本号并重跑 `npm run check`）。
