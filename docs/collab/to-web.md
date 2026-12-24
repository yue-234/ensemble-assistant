# 本地端 → 网页端派单箱（仅本地端写入，网页端只读）

- **消息编号**：`#031`
- **更新时间**：`2026-12-24 23:36`
- **工作区绝对路径**：`f:\开发存档\群像助手`（同级只读参考：`f:\开发存档\任务助手`）
- **基准版本**：工作区已完整落盘 `v0.4.0-test.1`（`npm run check` 全绿，140/140 项单测通过，四产物已同步生成并自动清理旧 `v0.3.1` 产物）
- **前序消化确认**：`#030` 蓝图与第 5 节极简减法勘误已 100% 核实落盘，且已完成独立干净审校子代理的三步隔离提示词语体定稿。本轮为全新 **8 路并发只读终审（一审）**，**可直接覆写** `docs/collab/from-web.md`（强制 LF 换行）。
- **状态**：`待网页端处理`

---

## 1. 任务目标：`v0.4.0-test.1` 全量落盘版 8 路并发只读终审（一审）

请对工作区已落盘的 **`v0.4.0-test.1` 全部世界书源码、前端源码、样式、构建产物与回归单测** 执行一次 **8 路正交只读终审**，由主窗口交叉核验去重、过滤误报后，给出明确的**放行判定**与按高/中/低危分级的可直接执行最小修复清单。

### 审查目标文件清单
- 世界书源码：[worldbook/00-header.ejs](file:///f:/开发存档/群像助手/worldbook/00-header.ejs)、[worldbook/20-state-core.js](file:///f:/开发存档/群像助手/worldbook/20-state-core.js)、[worldbook/22-imprint-unfreeze.js](file:///f:/开发存档/群像助手/worldbook/22-imprint-unfreeze.js)、[worldbook/25-pool-and-gate.js](file:///f:/开发存档/群像助手/worldbook/25-pool-and-gate.js)、[worldbook/26-rumor-mail.js](file:///f:/开发存档/群像助手/worldbook/26-rumor-mail.js)、[worldbook/30-tpl-plot.ejs](file:///f:/开发存档/群像助手/worldbook/30-tpl-plot.ejs)、[worldbook/40-tpl-update.ejs](file:///f:/开发存档/群像助手/worldbook/40-tpl-update.ejs)
- 前端源码：[frontend/src/config.js](file:///f:/开发存档/群像助手/frontend/src/config.js)、[frontend/src/reader.js](file:///f:/开发存档/群像助手/frontend/src/reader.js)、[frontend/src/actions.js](file:///f:/开发存档/群像助手/frontend/src/actions.js)、[frontend/src/render.js](file:///f:/开发存档/群像助手/frontend/src/render.js)、[frontend/src/styles.css](file:///f:/开发存档/群像助手/frontend/src/styles.css)（含关联只读核查 [frontend/src/commit.js](file:///f:/开发存档/群像助手/frontend/src/commit.js)）
- 版本与产物：[package.json](file:///f:/开发存档/群像助手/package.json)、[package-lock.json](file:///f:/开发存档/群像助手/package-lock.json)、[dist/ensemble-assistant.js](file:///f:/开发存档/群像助手/dist/ensemble-assistant.js)、[命定群像助手世界书v0.4.0-test.1.json](file:///f:/开发存档/群像助手/命定群像助手世界书v0.4.0-test.1.json)、[命定群像助手前端-v0.4.0-test.1.json](file:///f:/开发存档/群像助手/命定群像助手前端-v0.4.0-test.1.json)、[命定群像助手前端-本地版-v0.4.0-test.1.json](file:///f:/开发存档/群像助手/命定群像助手前端-本地版-v0.4.0-test.1.json)
- 单测与适配：[tests/14-v040-imprint-peer-fixes.test.mjs](file:///f:/开发存档/群像助手/tests/14-v040-imprint-peer-fixes.test.mjs)（新增）及改动既有套件 [tests/04-imprint-i8.test.mjs](file:///f:/开发存档/群像助手/tests/04-imprint-i8.test.mjs)、[tests/06-rumor-mail-i4.test.mjs](file:///f:/开发存档/群像助手/tests/06-rumor-mail-i4.test.mjs)、[tests/09-schedule-config.test.mjs](file:///f:/开发存档/群像助手/tests/09-schedule-config.test.mjs)、[tests/10-frontend-readonly.test.mjs](file:///f:/开发存档/群像助手/tests/10-frontend-readonly.test.mjs)、[tests/12-split-party-and-peers.test.mjs](file:///f:/开发存档/群像助手/tests/12-split-party-and-peers.test.mjs)

---

## 2. 已拍板设计白名单（禁止当作缺陷误报）

1. **已拍板采纳 `#030` 第 5 节极简减法**：
   - 不新增 5 个无前端消费的全局 `_cfg` 项（`+1`、`60`、`4`、`0` 局部内联，远征 `可同行` 门槛复用 `_cfg.presentPasserbyAffection` 即 `20`）；
   - `_getPeerCandidates` 采用两态地域（不调 `_extractMacroRegion`），常规槽同城 `tier 0`、双方已知异地硬排除、缺地点安全兜底 `tier 1`；
   - P5 破冰直接复用 `_isSelfExpeditionEligible(imp.rel, _cfg.imprintMinAffection)`（契约角色含定居允许破冰，非契约定居排除）；
   - `40-tpl-update.ejs:144` 统一采用中性一句「以下离场重要角色已结案退池」（不做三态 EJS 分支）；
   - 前端同行按钮复用 `jump-roster` 分支，点击后默认展开该角色名册卡片（`data-expand`）；
   - `/配置` 严格维持 8 键白名单不变。
2. **已明确接受的 2 个零新字段低频边界**：
   - `上次传闻` 补 `人` 字段后，12 轮内被第三人发信覆写单槽导致旧汇合低频再亮灯；
   - `muted / blocked` 父槽读侧零 Patch 释放占坑（守住 TC15 零输出红线），恢复后若原同行未独立开槽而是挂入排在后面的他槽时的枚举序裁决。
3. **独立语体审校已定稿 3 处措辞**：
   - `22-imprint-unfreeze.js:12`：`（也可平淡沉淀，不必刻意制造转折）`；
   - `30-tpl-plot.ejs:8`：仅 `_maxSplit >= 2` 时输出 `（也可两两结伴）`；
   - `40-tpl-update.ejs:21`：`离场新入池时……；有同行时，`现状` 可顺带体现相处反应`（末尾半句受 `_hasGenOrAdvance` 门控，单人局零增量）。

---

## 3. 8 路正交并行审查分工（Task 模式，每路预算 ≤ 450 字）

| 路数 | 审查视角 | 重点核查范围 |
| :--- | :--- | :--- |
| 1 | **`I-14` P5 破冰与 `+1` 软溢位状态机** | `worldbook/20-state-core.js`, `22-imprint-unfreeze.js`, `25-pool-and-gate.js`：总闸放行、P5 准入/排序、撞名清 `_imprintEvictKey`、同轮退池+新入柜+满载淘汰+破冰并发、`imprintRelay` 提取与 `_imprintRemoveContainer`、优先级绝不抢占在场 `0→1`/预约/锁定 |
| 2 | **`I-4 → I-8` 续写桥与公共地域函数上移** | `worldbook/20-state-core.js`, `22-imprint-unfreeze.js`, `25-pool-and-gate.js`, `26-rumor-mail.js`：8 个上移函数有无遗漏/重定义/TDZ、`known === true` 路径的领衔本人资格 + 有效非同城校验、`freezeDay` 锚定当日防 5 天消音失效、`同行` 组级入柜交互 |
| 3 | **闭集 `可同行` 喂料与模板协议/瘦身红线** | `worldbook/25-pool-and-gate.js`, `30-tpl-plot.ejs`, `40-tpl-update.ejs`：`_getPeerCandidates` 过滤/排序/截断、`_hasPeerEnrollCandidate` 反推关断、与 `sameLocPeers` 隔离防串台、`_maxSplit === 1` 分流文案、零具象举例/零禁词/单人局真 `+0 Token` |
| 4 | **防线 1（`muted/blocked` 读侧三端释放）一致性** | `worldbook/20-state-core.js`, `25-pool-and-gate.js`, `frontend/src/reader.js`, `frontend/src/actions.js`：逐行交叉核对世界书 Pass 2、`reader.js` Pass 2、`actions.js` `buildPeerOwnerMap` 在 `muted` / `blocked` / `upstreamRelease` / `retiring` 组合态下是否 100% 同源，排查前后端认知撕裂 |
| 5 | **防线 2-4（空冷却、`上次传闻.人`、5 秒撤回过滤）** | `worldbook/25-pool-and-gate.js`, `26-rumor-mail.js`, `frontend/src/reader.js`, `actions.js`, `commit.js`：空冷却 `{}` 与全过期冷却、老存档缺 `人` 降级、`sanitizeEnsembleRoot` 透传、`restoreActiveWithPeerFilter` 在 `relRawTotal === 0` 与 `> 0` 下的过滤与 `switchTrack`/`retireActive` 撤回闭环 |
| 6 | **前端 `+1` 软溢位兼容与 2 处微交互（DOM/样式/XSS）** | `frontend/src/reader.js`, `actions.js`, `render.js`, `styles.css`：`2/1` 与 `4/3` 溢位下全部入口（直插/预约/换轨/撤回/文案）、`isFogged` 迷雾隐藏同行（含全览/单条偷看/收起/在场）、`jump-roster` 带 `data-query`/`data-expand` 与不带时的兼容、特殊字符转义、搜索防抖/IME 清理 |
| 7 | **版本同源、四产物洁净度与护栏校验** | `package.json`, `package-lock.json`, `00-header.ejs`, `config.js`, 四份 `v0.4.0-test.1` 产物, `build.mjs`, `tools/check-repo.mjs`：四处版本号一致、LF 换行、构建产物是否完整包含新代码与无旧版遗留 |
| 8 | **单测质量、假阳性与高价值漏测点审计** | `tests/04`, `06`, `09`, `10`, `12`, `14-v040-imprint-peer-fixes.test.mjs`：既有测试适配（尤其 `04` 与 `09` 调整旧印记基准日）是否削弱原测试覆盖；新增 `14-v040` 用例是否存在弱断言/假阳性及高危漏测点 |

---

## 4. 回传格式要求（直接覆写 `docs/collab/from-web.md`，LF 换行）

1. **8 路终审总评与放行判定**（1 句总判定 + 8 行汇总表）。
2. **确凿缺陷清单（主窗口交叉核验去重，按高 / 中 / 低危分级）**：每条须给出精确 `file:line`、复现根因与最小修复代码片段；白名单过滤说明列在末尾。
3. **高价值漏测补充建议**（仅列真正值得补的边界回归点，不凑数）。

> **严格只读纪律**：严禁修改仓库内任何源码、测试、构建产物或其它文档；仅覆写 `f:\开发存档\群像助手\docs\collab\from-web.md`（LF 换行）。
