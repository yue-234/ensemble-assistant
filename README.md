# 群像助手（Ensemble Assistant）

面向《命定之诗》的轻量群像生活生态扩展，让身边的角色与远方的角色都成为真正独立的个体——拥有自己的当下目标、爱好、顾虑、日常往来与平等话语权，而不是围着 `<user>` 运转的附属品或木偶。

## 当前状态

- **版本**：`v0.1.0-test.2`（Stage 0 最小闭环真机试探与测试迭代中；正式定版与升级规范见 [AGENTS.md](AGENTS.md)）。
- **v0 架构路线**：零前端脚本、纯双 `[mvu_plot]` EJS 世界书（寄生 `stat_data` 的 `/事件/群像助手`，天然免疫重 roll / 分支回溯错位，非触发回合真 `+0 Token`）。
- **生态兼容**：完全独立运行，对《任务助手》（`quest-assistant`）采取防御性只读礼让与世界书槽位错位对齐（`order: 1160` / `99998`）。

## 导入酒馆使用（Stage 0）

1. 在 SillyTavern「世界书」界面导入根目录当前唯一产物 `命定群像助手世界书v<版本号>.json`（当前测试版为 [命定群像助手世界书v0.1.0-test.2.json](命定群像助手世界书v0.1.0-test.2.json)）并附加到当前《命定之诗》会话；切换新测试版前请删除或取消勾选旧版本世界书，并保持主模型直出 `<UpdateVariable>`（不开启“使用额外模型更新变量”）。
2. 包含两个自动生效的 `[mvu_plot]` 条目：
   - `[mvu_plot]群像助手-剧情引导v<版本号>`（`depth: 1, order: 1160`）
   - `[mvu_plot]群像助手-变量更新v<版本号>`（`depth: 1, order: 99998`）

## 本地开发与校验

```bash
npm install
npm run check   # 依次执行构建世界书、LF/同步/铁律自检与全场景 EJS 渲染单测
```

## 目录结构

- [worldbook/](worldbook/)：按数字顺序拼装的双条目单源 EJS 源码（含读卡适配器、状态门控与双模板）。
- [build.mjs](build.mjs)：将 `worldbook/*` 导出为标准 SillyTavern 双条目世界书 JSON。
- [tools/check-repo.mjs](tools/check-repo.mjs)：LF 换行、产物同步、槽位红线与模板铁律自检。
- [tests/worldbook.test.mjs](tests/worldbook.test.mjs)：基于真实 `ejs` 渲染的全场景单测。
- [docs/stage0-spec.md](docs/stage0-spec.md)：v0 最小核心规格与后续设计灵感池。
- [AGENTS.md](AGENTS.md)：项目开发红线与协作约定。
