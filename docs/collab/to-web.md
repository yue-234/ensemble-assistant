# 本地端 → 网页端交接单（仅本地端写入，网页端只读）

- **消息编号**：`#026`
- **更新时间**：`2026-12-23 17:36`
- **工作区路径**：`f:\开发存档\群像助手`（同级只读参考目录：`f:\开发存档\任务助手`、`f:\开发存档\酒馆助手参考文档`）
- **当前分支与基准**：`dev` 分支 HEAD `1e8a8d9` + 本地工作区已完整落盘 **Phase B 独立离线只读前端（`v0.1.0-test.1`）** 并全部通过 `npm run check`（105 / 105 单测全绿）
- **状态**：`待网页端处理`
- **上轮回执**：已完整消化 `#024` 与 `#025`，全部 8 高 / 12 中 / 7 低危修订及 7 组单测补强均已落盘，并修正了实跑暴露的 `esbuild.buildSync` 不支持 `plugins`（已改用更干净的 `define` 注入）与 `buildSrcdoc` 唯一 `</style></head>` 断言。
- **本轮定位**：**Phase B 实际落盘源码 8 路并发全景只读终审（严禁修改任何项目源码或文档；严禁触碰无关文件 `docs/collab/brainstorm-split-party.md`）**。

---

## 1. 请并发开启 8 个正交只读子代理全景审查已落盘 Phase B

请在本轮会话中**主动并发开启 8 个互不重叠的内部只读子代理**，各自直接读取**当前工作区已真实落盘的文件**（每路精炼输出 ≤ 400 字，只报确凿有 `文件:行号` 依据的真实缺陷，零水词、零过度设计，由主窗口交叉去重后按高/中/低危汇总）：

1. **子代理 1｜构建打包、双产物与 CI 安全派**
   - 核查 `build.mjs`、`package.json`、`tools/check-repo.mjs`、`.github/workflows/ci.yml` 及根目录已生成产物 `命定群像助手前端v0.1.0-test.1.json`。
   - 重点查：`esbuild.buildSync` + `define` 注入 `PANEL_CSS` / `PANEL_JS` 在压缩、转义（`</script`/`</style`）、源码地图与 Windows/Linux CI 下有无隐患；静态只读防线去注释正则是否会被字符串字面量/正则字面量绕过或误伤；双产物清理与同步校验是否严密。
2. **子代理 2｜宿主挂载、事件生命周期与《任务助手》共存隔离派**
   - 核查 `frontend/src/host.js`、`entry.js`、`index.js`，对照 `任务助手/src/runtime/frameShell.js`、`frameLayout.js`、`wand.js`、`mvuGuard.js`、`fab.js`。
   - 重点查：重复加载卸载 `stop()` 是否残留监听/DOM/定时器；`eventOn` 与 `eventSource` 解绑链路；`#extensionsMenu` 窄观察器是否绝对无宽 `subtree` 性能拖累；贴边小书签（`top: 18%, z-index: 9983`）与任务助手 FAB/托盘共存表现；iframe `z-index: 9986`、`visualViewport` 防折叠与 12s 超时恢复。
3. **子代理 3｜原卡双源头像与百人档异步并发派**
   - 核查 `frontend/src/avatar.js`，对照 `任务助手/src/host.js:641-730`。
   - 重点查：`status-avatar-db` 永不建库不写库、单次事务批量读、`inFlight` 并发去重（注意当并发请求包含部分已缓存 + 部分进行中 + 部分新请求，以及切聊期间旧 `finally` 清理 `inFlight` 时有无竞态）、`chatEpoch` 切聊作废、URL 协议防 XSS、`source_type === 'removed'` 不回退、以及 DB 挂起超时边界。
4. **子代理 4｜`reader.js` 与 `v0.3.0-test.1` 世界书口径逐项核对派**
   - 将 `frontend/src/reader.js` 逐节对照已落盘的 `worldbook/00-header.ejs` ~ `26-rumor-mail.js`。
   - 重点查：历法差、删隐过滤、配置 6 键与有效截断、`reqTurn >= turnIndex`、`retiring` 判定、上游礼让与长周期消息口径、`已解冻篇章` 放行、战斗静音、全队喘息、据点隔绝与传闻冷却、同地归一化、脱敏白名单快照是否还有任何一处细微口径漂移。
5. **子代理 5｜DOM 渲染、XSS 防护与特殊字符安全派**
   - 核查 `frontend/src/render.js`。
   - 重点查：原卡角色名/身份/地点/目标/现状/印记含 `<script>`、`"`、`'`、`&`、`\`、`|`、`]` 时，全部 `innerHTML` 模板插值、`data-*` 属性、`data-peers` JSON 解析、头像回填匹配、同地高亮查找及相对 DOM 寻址是否 100% 免疫 XSS 且点击行为不失效。
6. **子代理 6｜UI 交互、日式西幻语境与移动/桌面防抖动派**
   - 核查 `frontend/src/styles.css` 与 `frontend/src/render.js`。
   - 重点查：亮名遮正文（单卡掀开/重新遮回 + 切聊重置全览）、中文 IME 局部搜索（搜索态点开展开/点加载更多是否与局部刷新打架）、保留 `scrollTop`、`scrollbar-gutter: stable` 零抖动、底部 `⋯` 菜单 `is-up` 翻转（菜单在卡片内相对定位 `bottom: 36px` 是否位置精准不遮挡操作钮）、手机端 `pointer: coarse` 热区与 Bottom Sheet 体验、零塑料彩色 Emoji 与零开发黑话。
7. **子代理 7｜Phase C 写回契约前瞻与无缝衔接派**
   - 核查 `frontend/src/config.js`、`render.js`、`index.js`，对照 `任务助手/src/commit.js`。
   - 重点查：12 个 `actions` 签名和参数在 Phase C 接入 `__questHelperCommitQueue` + `Mvu.replaceMvuData` + 5 秒撤回条（`undoFn` 绑定 `{ chatId, msgId, swipeId }`）时是否完全够用；切聊/重 roll 时未结束的 5 秒撤回胶囊是否会被 `refresh()` 立即销毁防误撤；提交中防连点/重入锁（如 8s UI 锁）在 `render.js` 里是否预留到位。
8. **子代理 8｜单测质量与红队过滤派（必带）**
   - 核查 `tests/10-frontend-readonly.test.mjs` 与整体测试覆盖。
   - 专抓假阳性/弱断言、高危漏测路径，并对前 7 路发现做严格把关，剔除“为了挑刺而挑刺的过度设计”，只留真正值得现在修的实锤问题。

---

## 2. 交付格式要求

> **写入纪律**：上轮 `#024` / `#025` 均已消化并已提交至 Git `1e8a8d9`，本轮请**直接覆写** `f:\开发存档\群像助手\docs\collab\from-web.md`（仅保留本轮 `#026` 8 路终审报告，保持 LF 换行；严禁触碰 `brainstorm-split-party.md`）。

请按以下 4 段紧凑交付：
1. **8 路终审总评与放行判定**：列出 8 路子代理核查范围与结果汇总，明确给出「可直接提交 / 修完少量真缺陷即可提交」判定。
2. **确凿缺陷清单（高 / 中 / 低危）**：仅列有真实 `文件:行号` 依据且值得修的问题，每条给出根因与可直接落盘的精确替换代码。
3. **Phase C 衔接微小预埋建议**（若有）：避免 Phase C 返工 `render.js` 的极轻改动。
4. **单测补齐建议**（若有）：精确到断言点。
