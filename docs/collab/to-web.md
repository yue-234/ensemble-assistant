# 本地端 → 网页端交接单（仅本地端写入，网页端只读）

- **消息编号**：`#025`
- **更新时间**：`2026-12-23 17:20`
- **工作区路径**：`f:\开发存档\群像助手`（同级只读参考目录：`f:\开发存档\任务助手`、`f:\开发存档\酒馆助手参考文档`）
- **当前分支与基准**：`dev` 分支 HEAD `5e95f49`（`v0.3.0-test.1`；`docs/collab/from-web.md` 存有待审阅的 `#024` Phase B 完整前端模板，共 4,733 行，尚未落盘）
- **状态**：`待网页端处理`
- **上轮回执**：已收到 `from-web.md #024`（Phase B 4,733 行完整前端模板），暂未落盘；按 lili 指示，**先做一轮落盘前多视角深度代码预审与排雷**，修平所有真实缺陷后再由本地端一次性落盘。
- **本轮定位**：**`#024` Phase B 前端代码模板落盘前 4 路正交只读预审（严禁修改任何源码，严禁覆盖 `docs/collab/from-web.md`）**。

---

## 1. 请并发开启 4 个正交只读子代理深度预审 `docs/collab/from-web.md`

请在本轮会话中**主动并发开启 4 个独立的内部只读子代理**，各自精读 `docs/collab/from-web.md` 对应区段，并**实地对照**本仓 `worldbook/*`、`build.mjs`、`tools/check-repo.mjs` 及同级 `任务助手/` 源码（严禁修改任何文件；每路只报确凿有行号依据的真实 Bug、兼容坑、安全漏洞或过度设计，不凑数）：

1. **子代理 1｜构建打包、宿主挂载与跨仓共存安全派**
   - 精读 `from-web.md` 模块 2（`package.json`、`build.mjs`、`tools/check-repo.mjs`）及模块 3 中的 `config.js`、`host.js`、`entry.js`、`index.js`。
   - 对照 `f:\开发存档\任务助手\build.mjs`、`src/host.js`、`src/wand.js`、`src/runtime/frameShell.js`、`src/frameLayout.js`、`src/runtime/hostBridge.js` 与本仓 `build.mjs`、`tools/check-repo.mjs`：
     - 核查酒馆助手离线脚本 JSON 字段是否 100% 合法可导、`esbuild` 打包与 `</script>` 注入转义有无漏洞、是否兼容 Windows/CI（注意 `.github/workflows/ci.yml`）；
     - 核查 `__eaSandboxHelper` 桥接、重挂载清理（`stop()` / 重复注入监听泄漏）、魔杖 `#extensionsMenu` 窄祖先观察器（是否误监听了宽子树导致流式输出卡顿）、贴边小书签位置是否会和《任务助手》FAB/托盘碰撞、`z-index: 9986` 与 `visualViewport` 防折叠在桌面/手机端是否存在死锁或穿帮；
     - 核查 `tools/check-repo.mjs` 改造后是否会破坏现有 98 项世界书单测或 `npm run lint`。

2. **子代理 2｜`reader.js` 逻辑口径对齐与百人档头像性能派**
   - 精读 `from-web.md` 中的 `reader.js`（L1200-2223）与 `avatar.js`（L936-1199）。
   - 逐项对照本仓已落盘的 `v0.3.0-test.1` 世界书源码（`worldbook/00-header.ejs`、`10-adapter.js`、`15-upstream-yield.js`、`20-state-core.js`、`22-imprint-unfreeze.js`、`25-pool-and-gate.js`、`26-rumor-mail.js`）以及 `任务助手/src/host.js:641-730`：
     - 核查 `reader.js` 在 **历法计算、删隐过滤、配置 6 键解析（含有效 `预约`/`推进` 截断与 `reqTurn >= _turnIndex` 防连推）、上游礼让（含长周期消息口径）、战斗静音、全队喘息、据点隔绝与传闻冷却、同地归一化** 上有没有任何一处与 `worldbook/*` 最新 `v0.3.0-test.1` 实现存在口径漂移或遗漏；
     - 核查 `avatar.js` 的 IndexedDB 单次事务批量只读在 `onupgradeneeded`、`db` 不存在、`avatars` 表不存在、切聊 `chatEpoch` 竞争、URL 协议防 XSS（`javascript:` / 恶意 `data:`）以及 `status.externalAvatars.partners` 兼容上有没有隐藏坑；
     - 核查脱敏诊断快照是否存在隐私/剧情正文泄露风险。

3. **子代理 3｜UI 渲染、XSS 安全、交互体验与百人档性能派**
   - 精读 `from-web.md` 中的 `styles.css`（L2224-3113）与 `render.js`（L3114-3841）。
   - 重点核查：
     - **XSS 与特殊字符安全**：原卡角色名/目标/现状/地点/身份含 `<script>`、`"`、`'`、`&`、反斜杠或空格时，所有 `innerHTML` 模板插值、`data-*` 属性与事件委托是否 100% 转义防注入、且点击定位不失效；
     - **已拍板 UI 细则落实度**：是否严格做到**零塑料彩色 Emoji（全单色细线 SVG）**、**日式西幻语境无残留古风/程序黑话**、**常驻主顶栏与主 Tab**、**悬浮微胶囊零推挤**、**`scrollbar-gutter: stable` 零抖动且无套娃滚轮**、**亮名遮正文单卡掀角不误触**、**30 条分批加载与搜索防抖不丢输入焦点**、**卡片右上角清爽 3 钮且推进态零换行**、**大档休整/屏蔽/印记截断摘要**；
     - **iframe 内交互隐患**：更多菜单 `⋯` 展开在抽屉最底部卡片时是否会被裁切溢出、手机端触控热区是否够大、切聊后 `peekSet` / `godMode` 是否自动重置回迷雾。

4. **子代理 4｜Phase C 写回契约前瞻与单测质量审校派**
   - 精读 `from-web.md` 模块 1.4（`actions` 契约）、模块 4（`tests/10-frontend-readonly.test.mjs`，L4472-4722）与模块 5（L4723-4733）。
   - 重点核查：
     - **Phase C `actions` 接口完整性**：对比已拍板全部写回动作——`toggleLock`、`toggleManualAdvance`、`reserveTrack`（纯预约）vs `directInsertActive`（手填目标直塞活跃池，两者语义不同是否应拆分）、`switchTrack`（一键换轨：移出免冷却 + 预约目标轨，不同于普通暂别写冷却！）、`retireActive`（普通暂别：移出并写冷却 + 支持 5 秒撤回）、`clearCooldown`（旅途见闻里点「结束休整」）、`toggleBlock`、`setExpeditionQuota`、`setImprintLimit`、`removeImprint`——核查当前 `actions` 契约有没有缺漏或混杂，避免 Phase C 被迫大改 `render.js`；
     - **单测质量与可运行性**：核查 `tests/10-frontend-readonly.test.mjs` 是否存在语法错误、导入路径错误、假阳性弱断言、或者漏测高危边界（如删隐跳过、XSS/特殊字符、脱敏白名单防正文泄露、无效 `推进` 不挤占上限、构建产物验证）。

---

## 2. 交付格式要求（严禁覆盖 `from-web.md`！）

> **写入纪律（极重要）**：`docs/collab/from-web.md` 存着尚未落盘的 `#024` 完整代码模板，**严禁覆盖或清空 `docs/collab/from-web.md`！**
> 请将本轮 `#025` 预审报告写入**同目录新文件 `f:\开发存档\群像助手\docs\collab\from-web-025.md`**（LF 换行）。

请按以下 4 段紧凑交付：
1. **预审总结与分级判定**：直接说明 `#024` 模板整体质量如何、是否“修完以下清单即可一次性安全落盘”，统计高/中/低危问题数。
2. **确凿缺陷清单（高 / 中 / 低危）**：每条注明 `from-web.md:行号`（及对应模块文件名）、问题根因、实查源码依据、以及**可直接套用的精确修订代码片段**。
3. **Phase C `actions` 接口契约补齐建议**：给出最干净的统一签名清单（避免 Phase C 返工 `render.js`）。
4. **单测补强清单**：列出 `tests/10-frontend-readonly.test.mjs` 需要修正或补齐的强断言。
