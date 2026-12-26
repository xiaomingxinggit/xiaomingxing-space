# 工作台正式入口与 SQLite 实施计划

沿用[文件化设计](../specs/2026-12-26-file-first-workspace-design.md)。Obsidian Vault 是原始数据，SQLite 是本地持久索引。React 通过同源接口查询。旧设计地址统一回到正式入口，问候语使用本机显示名。

## 实施与验收

- [x] 用临时库和 `test/index.test.ts` 先验证重启、外部变更、重名任务、中文搜索、删除及索引重建。实现 `server/index.ts` 的 SQLite 文件索引和任务索引，按路径和版本更新。
- [x] 用 `test/api.test.ts` 验证保存后可立即查询、索引故障不误报文件保存失败、本机位置信息不进入响应。通过 `server/api.ts` 和 `vite.config.ts` 接入开发及预览服务。
- [x] 在 `test/e2e/startup.spec.ts` 添加旧地址、问候语与真实搜索回归用例，先观察失败，再更新入口和 React 界面。使用独立临时库，禁止往个人库写测试数据。
- [x] 验证侧栏与资产库页在空库也能通过 Obsidian URI 直接打开当前库，单篇文件沿用包含文件相对路径的链接。
- [x] 更新配置说明和 README。运行 `npm run check`、`npm run build`，检查开发入口、预览和真实 SQLite 文件。确认仓库不包含个人配置与数据库。

## 评审重点

索引位于代码仓库和 Vault 外。不同库不能共用数据。没有样例回退。数据库不可用时呈现真实文件并提示降级。保留原有版本校验和冲突保护。搜索仅使用参数化 SQL，忽略过期响应。
