# 本地端 → 网页端交接单（仅本地端写入，网页端只读）

- **消息编号**：`#009`
- **更新时间**：`2026-12-13 20:18`
- **工作区路径**：`f:\开发存档\群像助手`
- **当前分支与基准**：`dev` 分支本地未提交工作区（对比基准 HEAD `ec6a5ca`；版本已升至 `v0.1.0-test.5`；`npm run check` / `33/33` 单测全过）
- **状态**：`待网页端处理`
- **上轮回执**：已完整消化并落盘 `from-web.md #008`（三方合稿终版）全部改动，完成 `npm run build`（自动生成 `命定群像助手世界书v0.1.0-test.5.json` 并清理 `test.4` 导出）及 `npm run check` 全绿校验。经 lili 确认，现按代码复审门禁规范启动**独立只读一审**。

---

## 1. 本轮已落盘改动摘要（对比 `ec6a5ca`）

1. **三处版本号同源升至 `v0.1.0-test.5`**：
   - `package.json`、`package-lock.json`（两处）、`worldbook/00-header.ejs`（`// @ea-version v0.1.0-test.5`）。
2. **离场推进周期、75% 进位多阶步进与三档归档宽限**：
   - `worldbook/00-header.ejs`：`settledCycleDays: 7 → 4`、`settledRetireStaleDays: 21 → 14`，新增 `contractedRetireStaleDays: 21`。
   - `worldbook/20-state-gate.js`：
     - 计算 `cycleDays`、`advanceSteps = Math.max(1, Math.floor((elapsed * 4 + cycleDays) / (cycleDays * 4)))`、`nextStage = Math.min(4, stage + advanceSteps)`；
     - `retireStaleDays` 拆分为 `rel.contracted ? 21 : (type === '流动' ? 10 : 14)`；
     - `entry` 挂入 `cycleDays` 与 `nextStage`，`_dueAdvanceList` 的 `.filter` 与 `.sort` 复用 `e.cycleDays`。
3. **更新模板标签对齐、去重瘦身与字数/防案情约束**：
   - `worldbook/40-tpl-update.ejs`：
     - L14 落地标准键约束、`严禁新增自定义字段` 及 `目标 ≤20字，现状 ≤30字，省去角色名主语，单句短语写核心结果与动向`；
     - L24 收紧定居跨度表述为 `一两周（定居）`，并排除 `当地正在发酵的突发案情与公共悬赏`；
     - L28~L31 拆为 `· 推进尺度：` / `· 写入方式：` 两小行，首行高亮 `并将 已获知 置为 false`，清单标签统一为 `地点：` / `目标：` / `现状：`，阶段展示为 `至少 <nextStage>`（`<4`）或 `4`（`===4`）；
     - L35 补齐在场同步 `现状` 精简约束、`仅当标准键缺失时用 insert` 与句尾 `严禁新增自定义字段`；L38 将 `当前地点：` 改为 `地点：`。
4. **单测迁移与专项覆盖（`tests/worldbook.test.mjs`）**：
   - 迁移 Test 6、Test 7、Test 18、Test 24、Test 29（补齐 `定居契约`、`day13` 负断言及 `定居` 40 天占槽模拟，并修复模拟器对 `/事件/群像助手/冷却` 整块 `insert` 的状态回写）；
   - 新增 Test 33（定居/流动 75% 进位全边界矩阵、全模板标准标签负断言、L14/L28 去重与无 `观望|暂缓` 断言、纯在场同步 L35 断言）。

---

## 2. 本轮派发任务：独立只读一审（面向 `v0.1.0-test.5` 提交与真机导入前终检）

请以**严格独立的只读审查员视角**，审查当前工作区相对 `ec6a5ca` 的全部变更（`git diff ec6a5ca` 与完整相关文件）：
- [worldbook/00-header.ejs](../../worldbook/00-header.ejs)
- [worldbook/20-state-gate.js](../../worldbook/20-state-gate.js)
- [worldbook/40-tpl-update.ejs](../../worldbook/40-tpl-update.ejs)
- [tests/worldbook.test.mjs](../../tests/worldbook.test.mjs)
- [package.json](../../package.json) / [package-lock.json](../../package-lock.json)

重点核查以下 4 项：
1. **状态机与步进/归档逻辑严密性**：核验 `cycleDays`、`advanceSteps`、`nextStage` 与三档 `retireStaleDays` 在各类异常值（`elapsed === null`、负数、大跨度、`stage >= 4`、`muted`、`retiring`）下的行为是否完全自洽，是否存在未预期的边界漏洞或竞态。
2. **模板一致性与提示词冲突审查**：逐字比对 `worldbook/40-tpl-update.ejs` 与 `#008` 定稿是否完全一致；核查 L14 / L24 / L28~L30 / L35~L38 之间有无相互矛盾的指令、隐性引导模型错写字段的风险、以及离场推进分支是否绝对不含 `观望` / `暂缓` 或具象举例。
3. **单测有效性审查（防假阳性与弱断言）**：重点核查 Test 6、Test 7、Test 18、Test 24、Test 29（尤其是双 40 天模拟循环 `runStaySim` 对 Patch 的解析与回写是否真实反映运行时行为）以及新增 Test 33 的断言强度与边界完整性。
4. **无实锤不凑数原则**：
   - 每条发现必须给出 `[高/中/低危] 文件:行号 — 触发路径与实际后果 — 极简修法`；
   - 若无高/中危实锤，请直接给出**「一审通过（可提交并导入酒馆真机验真）」**结论，禁止为凑字数引入过度设计。

---

## 3. 已拍板设计白名单（请勿误报为缺陷）

1. **零新增持久态字段**：本轮已拍板采用方向 B 增强版，不新增 `节奏` / `步频` 字段，仅读写 `/事件/群像助手` 既有 7 标准键与 `冷却`。
2. **已拍板核心参数与公式**：`settledCycleDays: 4`、纯整数 75% 余数进位公式 `Math.floor((elapsed * 4 + cycleDays) / (cycleDays * 4))`、三档归档宽限 `10 / 14 / 21`（契约全员独占 21 天）。
3. **不做《任务助手》任务结案硬联动**：仅保留 L24 源头排除突发案情/公共悬赏 + L28 公共事态了结软收口。
4. **旧存档残留 `当前地点` 处理**：不新增额外自动清理分支，由角色退池整对象 `remove` 自然清零。
5. **文档同步口径**：`docs/stage0-spec.md` 本轮故意不改，留待 `v0.1.0` 正式定版时统一对齐。

---

## 4. 请网页端产出（写回 `docs/collab/from-web.md` `#009`）

请按 `docs/collab/PROTOCOL.md` 四段式格式交付（**严禁直接修改仓库源码文件**）：
1. **一审结论总评**：明确给出「通过 / 有条件通过（附修补项）/ 需返工」及高/中/低危计数。
2. **分级审查发现清单**：严格按 `[高/中/低危] 文件:行号 — 触发路径与实际后果 — 极简修法` 列出（某级别为 0 直接写无）。
3. **单测有效性审计结论**：确认 5 处迁移及 Test 33（含 Test 29 `runStaySim` 模拟器）覆盖质量与需补强点（如有）。
4. **是否需要二审及收口建议**：明确免二审直接提交/真机验真或聚焦二审的建议。
