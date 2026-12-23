# 本地端 → 网页端派单箱（仅本地端写入，网页端只读）

- **消息编号**：`#028`
- **更新时间**：`2026-12-23 19:55`
- **工作区绝对路径**：`f:\开发存档\群像助手`（同级只读参考：`f:\开发存档\任务助手`）
- **基准版本**：工作区已完整落盘 Phase C（世界书 `v0.3.0-test.2` / 前端 `v0.1.0-test.6`，`npm run check` 全绿，112/112 项单测通过）
- **前序消化确认**：`#027` 已 100% 核实、落盘（并顺手补强了冷启动默认值短路跳过与 `11-frontend-writeback.test.mjs` 异步进入门控）。本轮为全新终审任务，**可直接覆写** `docs/collab/from-web.md`（LF 换行）。
- **状态**：`待网页端处理`

---

## 1. 任务目标：Phase C 落盘版 8 路并发只读终审

请对工作区已落盘的 **Phase C 真实写回版全量前端源码、护栏、构建产物与单测** 执行一次 **8 路正交只读终审**，由主窗口交叉核验去重、过滤误报后，给出明确的**放行判定**与按高/中/低危分级的可直接执行最小修复清单。

### 审查目标文件清单
- 新增源码：[frontend/src/commit.js](file:///f:/开发存档/群像助手/frontend/src/commit.js)、[frontend/src/actions.js](file:///f:/开发存档/群像助手/frontend/src/actions.js)、[tests/11-frontend-writeback.test.mjs](file:///f:/开发存档/群像助手/tests/11-frontend-writeback.test.mjs)
- 改动源码：[frontend/src/host.js](file:///f:/开发存档/群像助手/frontend/src/host.js)、[frontend/src/index.js](file:///f:/开发存档/群像助手/frontend/src/index.js)、[frontend/src/config.js](file:///f:/开发存档/群像助手/frontend/src/config.js)、[frontend/src/reader.js](file:///f:/开发存档/群像助手/frontend/src/reader.js)、[frontend/src/render.js](file:///f:/开发存档/群像助手/frontend/src/render.js)、[frontend/src/entry.js](file:///f:/开发存档/群像助手/frontend/src/entry.js)、[frontend/src/styles.css](file:///f:/开发存档/群像助手/frontend/src/styles.css)
- 世界书与校验：[worldbook/26-rumor-mail.js](file:///f:/开发存档/群像助手/worldbook/26-rumor-mail.js)、[tools/check-repo.mjs](file:///f:/开发存档/群像助手/tools/check-repo.mjs)、[tests/10-frontend-readonly.test.mjs](file:///f:/开发存档/群像助手/tests/10-frontend-readonly.test.mjs)、[tests/06-rumor-mail-i4.test.mjs](file:///f:/开发存档/群像助手/tests/06-rumor-mail-i4.test.mjs)
- 落盘产物：[命定群像助手前端v0.1.0-test.6.json](file:///f:/开发存档/群像助手/命定群像助手前端v0.1.0-test.6.json)、[命定群像助手世界书v0.3.0-test.2.json](file:///f:/开发存档/群像助手/命定群像助手世界书v0.3.0-test.2.json)
- 跨仓只读参照：`f:\开发存档\任务助手\src\commit.js`、`src\host.js`、`src\runtime\mvuGuard.js`、`shared\geo.js`

---

## 2. 已拍板设计白名单（禁止当作缺陷误报）

1. **视觉与交互已拍板定型**：居中圆角弹窗、默认开启可拖动吸边悬浮书签（可选切魔杖菜单/双开）、精简地名（悬停看完整全称）、客观日期印记（统一 `12月4日更新` / 跨年带年份 / 无历法 `第 X 回合更新`）、无相对“昨日/X天前”换算。
2. **业务互斥已拍板**：
   - `toggleLock(true)` 自动移出 `屏蔽`；`reserveTrack` 对被屏蔽角色拦住提示先恢复登场；
   - `toggleBlock(true)` 清理 `锁定`/`预约`/`推进`，**不强删**已在 `活跃` 的卡；
   - `setImprintLimit` 调低时仅存配置，不销毁已有印记；
   - `directInsertActive` 写入 `已获知: isPresent`（离场 `false`、在场 `true`）；
   - `createReadOnlyActions` 保留在 `config.js` 以兼容既有单测。
3. **忽略无关文件**：`docs/collab/brainstorm-split-party.md` 与 `from-web-split-party.md` 为用户另开分支草稿，切勿触碰或报告。

---

## 3. 8 路正交并行审查分工（Task 模式，每路预算 ≤ 450 字）

| 路数 | 审查视角 | 重点核查范围 |
| :--- | :--- | :--- |
| 1 | **MVU 写回协议与跨插件写锁** | `commit.js`、`host.js` 对照 `任务助手/src/commit.js`：`Mvu.getMvuData`/`replaceMvuData`、`__questHelperCommitQueue` 互通、独立 settle key、`saveChat` 容错、绝无 `'主角' in` 硬编码 |
| 2 | **TOCTOU 竞态与 AI 生成态防线** | `commit.js`、`host.js`、`index.js`、`render.js`：`isHostGenerating` 4 层判定、`waitForReplySettle`、`{ chatId, msgId, swipeId, chatCount }` 三重核验、8s 重入锁、是否存死锁或竞态漏网 |
| 3 | **12 动作业务契约与世界书对齐** | `actions.js`、`reader.js` 对照 `worldbook/20-state-core.js` & `25-pool-and-gate.js`：同轮 `turnIndex < reqTurn`、冷启动短路、删隐 GC、满席/轨道校验、脏键处理 |
| 4 | **5 秒撤回与连续操作状态回滚** | `actions.js`、`render.js`、`index.js`：4 个 `undoFn`（连续操作、撤回期间上限被占、跨楼/跨 Swipe/跨聊失效、`onAfterCommit` 刷新与撤回胶囊是否互冲） |
| 5 | **真 `+0 Token` 裁剪与 Schema 红线** | `commit.js`、`actions.js`、`tools/check-repo.mjs`：`sanitizeEnsembleRoot`、全默认删 `配置`、空 `冷却`/`印记`/`已解冻篇章` 删除、原型污染防护、结构级只读 `ctx.statData` 隔离 |
| 6 | **事件监听、热重载与悬浮入口** | `index.js`、`entry.js`：`VARIABLE_UPDATE_ENDED` 与多事件解绑、`pagehide` + `frameElement` 自卸载、悬浮书签 `pointer` 拖动/吸边/缩放防越界、入口三态切换 |
| 7 | **UI 反馈闭环与地理口径同步** | `render.js`、`styles.css`、`reader.js`、`worldbook/26-rumor-mail.js`：写回成功/失败提示、`save-imprint-limit` 失败回滚、自拟目标直入后界面刷新、地理与静默判定双端零漂移 |
| 8 | **静态护栏、构建产物与单测质量** | `tools/check-repo.mjs`、`build.mjs`、`命定群像助手前端v0.1.0-test.6.json`、`tests/10-*.test.mjs`、`tests/11-*.test.mjs`：护栏绕过点、产物安全扫描、弱断言/假阳性与高价值漏测点 |

---

## 4. 回传格式要求（直接覆写 `docs/collab/from-web.md`）

1. **8 路终审总评与放行判定**（1 句总判定 + 8 行汇总表）。
2. **确凿缺陷清单（主窗口交叉核验去重，按高 / 中 / 低危分级）**：每条须给出精确 `file:line`、复现根因与最小修复代码片段；红队过滤说明列在末尾。
3. **单测补齐建议**（仅列高价值漏测点，不凑数）。

> **严格只读纪律**：严禁修改仓库内任何源码、测试、产物或草稿文件；仅覆写 `f:\开发存档\群像助手\docs\collab\from-web.md`（LF 换行）。
