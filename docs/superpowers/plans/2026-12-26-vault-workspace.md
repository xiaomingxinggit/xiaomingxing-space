# 本地 Vault 工作台实施计划

> 按项目 Superpowers 流程执行，先写失败用例，再分模块实现和复测。

**目标** 将已确认的交互稿接到真实 Vault，直接从文件还原全部工作数据。

**架构** React 只访问同源本机接口。Node.js 在启动时绑定指定的库，将每次扫描结果投影成工作台视图。每次修改都回到 Markdown，不维护第二份业务数据。

**技术栈** Node.js 22.12+、TypeScript、React、Vite、Vitest、Playwright。

**设计** [文件化工作台](../specs/2026-12-26-file-first-workspace-design.md) 与 [交互稿](../../design/index.html)。

## 全局约束

仅监听回环地址，库路径仅由服务端配置。首次扫描不写库，不提交本机配置、备份、用户数据或测试产物。测试使用独立临时库。独立空库沿用编号目录和日记格式，界面不引入组件库。分支和提交遵循项目授权。

## 评审重点

- 同名任务、UTF-8 BOM、CRLF、代码围栏及 YAML 不导致误写。
- 文件被外部修改、改名或删除后拒绝旧操作，不自动重建。
- 库外路径、隐藏目录、链接与跨来源写入被拒绝。
- 空库、只读库及网络错误时提示明确，保留未保存草稿。
- 同名新建、重复打开当日日记和并行写入不覆盖原件。

### 任务 1 · 文件访问

- [x] 在 `test/storage.test.ts` 用临时库验证越界、旧版本、同名、备份与并发，先运行 `npm test -- test/storage.test.ts` 观察失败。
- [x] 在 `server/storage.ts` 提供 `VaultStorage(root, backupRoot)`，实现 scan、create、update，写入串行，复核原文、暂存、替换、复读。
- [x] 重跑上述测试，确认恢复副本在库外，扫描只读。

### 任务 2 · Markdown 与目录

- [x] 在 `test/markdown.test.ts` 验证重复任务、非正文、日记路径、重名及不安全 URL，运行 `npm test -- test/markdown.test.ts` 确认失败。
- [x] 在 `server/markdown.ts` 实现 `parseNote(file, folders)`、`toggleTask(raw, line, done)` 和 `makeNote(input, folders, today)`。类型由 `shared/vault.ts` 统一导出。
- [x] 重跑用例，断言仅目标标记变更。

### 任务 3 · 本机 API 与接入

- [x] 在 `test/api.test.ts` 验证空库、来源校验、读写、过期请求和目录映射，运行 `npm test -- test/api.test.ts` 确认失败。
- [x] 在 `server/api.ts` 组装 GET /api/vault、POST /api/vault，对接 `vite.config.ts` 的开发和预览入口。通过服务端环境文件指定目录，暴露相对文件名，禁用缓存。
- [x] 用临时目录重跑接口测试。真实 Vault 仅核对扫描数量和目录映射。

### 任务 4 · React 工作台

- [x] 改写 `test/app.test.ts` 和 `test/e2e/startup.spec.ts`，先运行单测和浏览器用例，确认旧首页无法通过。浏览器服务使用隔离库。
- [x] 将设计稿的视觉、动效和交互移植到 `src/App.tsx`、`src/index.css` 和独立组件。用 `src/useVault.ts` 管理扫描、保存、刷新和冲突。实现导航、搜索、阅读、勾选、新建、日记和随手记。
- [x] 验证桌面和移动端可见内容、写入后的磁盘内容、刷新与外部文件变化，失败时保留草稿。

### 任务 5 · 交付验证

- [x] 更新 README、项目约定与示例配置，说明启动、库外备份及恢复步骤。
- [x] 运行 `npm run check`、`npm run build` 和 `npm run preview`，检查真实开发入口及隔离库预览。审查 Git 变更，确认本机数据未纳入仓库。
