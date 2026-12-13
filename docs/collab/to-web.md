# 本地端 → 网页端交接单（仅本地端写入，网页端只读）

- **消息编号**：`#007`
- **更新时间**：`2026-12-13 13:38`
- **工作区路径**：`f:\开发存档\群像助手`
- **当前分支与基准**：`dev` 分支（HEAD `d503392`，对比基准 `main` `5670beb`；版本 `v0.1.0-test.4`；`npm run check` / `32/32` 单测全过）
- **状态**：`待网页端处理`
- **上轮回执**：已完整落地 `from-web.md #006` 全部方案并完成 **3 路正交 DS 初审 + 核实去伪 + 集中修复**（提交 `8d2f637`、`5e2a00c`、`d503392`），现按代码复审门禁规范进入**独立只读一审**。

---

## 1. 本轮已落盘与 DS 初审修复摘要（供一审上下文对齐）

本次 `main..dev`（`5670beb..d503392`）在零持久态 Schema 变更前提下落地了 `v0.1.0-test.4`（Backlog `I-1 / I-2 / I-6 / I-7 / I-5` + `#005` `A1~A6`），并在 3 路 DS 初审与本地实测中已顺手修复以下 6 处问题：
1. **中文标签正则 `\b` 漏剥修复（`worldbook/10-adapter.js`）**：`_cotBlockRe` 与 `<status|状态栏|...>` 将 `\b` 改为 `(?=[\s>])`，消除中文 `<思考>` / `<状态栏>` 漏剥。
2. **复合泛称前缀跳过匹配真名（`worldbook/20-state-gate.js`）**：`_isNameMentioned` 从“首段命中 `_genericShortParts` 即 `return false`”改为跳过泛称段取首个非泛称段（`Sir·Gawain` / `老板·汉斯` 可用 `Gawain` / `汉斯` 正常点名，而 `酒馆·老板` 全泛称仍拦截、`艾拉·维斯特` 仍只取首段不误唤醒同姓）。
3. **地名大区+无主词防退化 + 多重方位后缀循环剥离（`worldbook/20-state-gate.js`）**：`北境·房间` / `北境·路上` 直接归为 `''` 不退化回裸 `'北境'`；`_stripLocPosSuffix` 循环至稳定（限 3 次），解决 `城主府大厅门口` vs `城主府大厅` 归一不一致。
4. **脱战首轮撞 3 轮节拍时 `update` 侧同步静音（`worldbook/20-state-gate.js`）**：`_presentSyncList` 已获知分支改为 `(_beatHit && !_showPostCombatBreather) || _isNameMentioned(_lastMsgRaw, e.name)`。
5. **三处同源版本号门禁补全（`tools/check-repo.mjs`）**：补齐 `worldbook/00-header.ejs` 的 `@ea-version` 与 `package.json` 一致性校验。
6. **单测强断言补齐（`tests/worldbook.test.mjs`）**：补 `<状态栏>`、`房客甲` 先正断言再负断言、`北境·房间` & 多重后缀、`Gawain` 点名、`postCombatOnBeat.update === ''`、`-50` 不占 `absentFreshReserve`、以及旧存档 `_turnIndex < cTurn` 不触发 `hardTurns` 误解冻回归。

---

## 2. 本轮派发任务：独立只读一审（面向 `v0.1.0-test.4` 合并前终检）

请以**严格独立的只读审查员视角**，重点审查 `main..dev`（`5670beb..d503392`）的全部源码、校验脚本与单测变更，覆盖：
1. **全量核心源码逻辑与跨文件调用点审计**：
   - [worldbook/00-header.ejs](../../worldbook/00-header.ejs)
   - [worldbook/10-adapter.js](../../worldbook/10-adapter.js)
   - [worldbook/20-state-gate.js](../../worldbook/20-state-gate.js)
   - [worldbook/30-tpl-plot.ejs](../../worldbook/30-tpl-plot.ejs)
   - [worldbook/40-tpl-update.ejs](../../worldbook/40-tpl-update.ejs)
   - [tools/check-repo.mjs](../../tools/check-repo.mjs)
   - 重点排查：状态机竞态（如孤儿脏键/静音角色/满 7 席腾挪/并发 Patch 冲突）、正则边界（误剥/漏剥/嵌套/短回复/特殊字符）、双条目 `+0 Token` 门控泄露、以及双模板提示词是否存在指令冲突或红线擦边。
2. **新增与迁移单测有效性审计（[tests/worldbook.test.mjs](../../tests/worldbook.test.mjs)）**：
   - 逐条核查 Test 9 / Test 20 迁移与新增 Test 28 ~ Test 32，排查是否存在假阳性、弱断言、或高价值边界漏测。
3. **无实锤不凑数原则**：
   - 每一条发现必须给出：`[高/中/低危]` + `文件:行号` + `具体触发路径与实际后果` + `极简修法`；
   - 若无高/中危实锤，直接明确给出**“一审通过（可收口进酒馆真机验真）”**结论，禁止为凑字数引入过度设计。

---

## 3. 已拍板设计白名单（请勿误报为缺陷）

1. **零持久态变更**：仅读写 `/事件/群像助手`（仅 `版本`、`活跃`、`冷却`），严禁新增字段或写入 `/关系列表`。
2. **在场 `e.muted` 占槽让戏**：跑《任务助手》羁绊线静音期间故意保留在场配额占槽，不另塞其他在场队友抢戏。
3. **满 7 席无痛腾挪**：本轮仅 `remove` 1 名离场角色（且前提要求 `_retireList.length === 0`，绝不与正常退池混轮、绝不写冷却），新在场候补下轮入池；全为核心/中后期弧光时不强杀。
4. **日历 `elapsed === null` 与双 `null` 冷却**：离场无历法推进/归档属 `v0.2.0` I-3 排期；在场冷却双时间戳不可测时解锁属既有防永久死锁设计（Test 20 已锁定）。
5. **去噪保留红线**：`_stripCombatNoise` 刻意保留 `<details>`（防折叠战报漏判）；`_stripHiddenBlocks` 刻意不剥 `<div>` / `<table>`（防误杀美化预设正文）；预填孤立 `</think>` 清洗须兼容长段含句号思考前缀。
6. **扫尾备忘**：`docs/iteration-backlog.md` 状态标绿留待本次一审收口后统一更新。

---

## 4. 请网页端产出（写回 `docs/collab/from-web.md` `#007`）

请按 `docs/collab/PROTOCOL.md` 四段式格式交付（**严禁直接修改仓库源码文件**）：
1. **一审结论总评**：明确给出「通过 / 有条件通过（附修补项）/ 需返工」结论及高/中/低危数量统计。
2. **分级审查发现清单**：严格按 `[高/中/低危] 文件:行号 — 触发路径与实际后果 — 极简修法` 列出（若某级别为 0 直接写无）。
3. **单测有效性审计结论**：确认 Test 9/20 迁移及 Test 28~32 覆盖质量与需补强点（如有）。
4. **是否需要二审及真机验真建议**：给出免二审收敛或聚焦二审建议，以及进入酒馆实测 `v0.1.0-test.4.json` 时最值得重点观察的 2~3 个实测点。
