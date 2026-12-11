# 群像助手（Ensemble Assistant）

面向《命定之诗》的轻量群像生活生态扩展，让身边的角色与远方的角色都成为真正独立的个体——拥有自己的当下目标、爱好、顾虑、日常往来与平等话语权，而不是围着 `<user>` 运转的附属品或木偶。

## 当前状态

- **阶段**：仓库初始化完成，Stage 0 调研规格已定稿（详见 [docs/stage0-spec.md](docs/stage0-spec.md)）。
- **v0 架构路线**：零前端脚本、纯双 `[mvu_plot]` EJS 世界书（寄生 `stat_data` 的 `/事件/群像助手`，天然免疫重 roll / 分支回溯错位，非触发回合真 `+0 Token`）。
- **生态兼容**：完全独立运行，对《任务助手》（`quest-assistant`）采取防御性只读礼让与世界书槽位错位对齐（`order: 1160` / `99998`）。

## 文档索引

- [docs/stage0-spec.md](docs/stage0-spec.md)：v0 最小核心规格、上游底座核查结论与分阶段设计灵感池。
- [AGENTS.md](AGENTS.md)：项目开发红线与协作约定。
