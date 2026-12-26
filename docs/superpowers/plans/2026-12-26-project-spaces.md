# 项目管理与附件库实施计划

依据[项目文件夹和附件库设计](../specs/2026-12-26-project-spaces-design.md)，按仓库约定在当前工作区逐步实现。使用 Superpowers executing-plans、测试驱动开发和交付前验证。保留已有工作，不创建分支、提交或发布。用户已明确要求移除唯一的手工测试项目，本次单独处理。程序不自动删除、迁移或覆盖旧项目。

## 目标和约束

React 与 TypeScript 从同一个本地快照推导项目归属和附件视图。Node.js 22 使用原有库路径、备份与写入队列，Markdown 继续进入 SQLite，附件只返回元数据，点击时从磁盘流式读取。测试仅使用临时 Vault，开发服务只读检查真实数据。布局适配窄屏和深浅色，保留工作台问候。

## 任务一　项目目录与任务归属

- [x] 在 `test/markdown.test.ts`、`test/api.test.ts` 与 `test/projects.test.ts` 中先断言新建路径为 `03_Projects/摄影/项目主页.md`、目录含资料与附件、同名追加序号、子文档不计项目、旧状态与换行保持、写入冲突被拒。运行对应的 Vitest 用例，观察旧逻辑失败。
- [x] 在 `shared/vault.ts`、`shared/projects.ts` 定义项目状态、归属与聚合逻辑，以及资料创建和状态变更操作。由 `server/markdown.ts`、`server/index.ts` 解析和重新索引，`server/storage.ts` 提供互斥的项目创建、子文档写入，`server/api.ts` 检查操作及版本。复测并检查热力图、单文件和备份用例。

## 任务二　附件的扫描和传输

- [x] 在 `test/api.test.ts`、`test/storage.test.ts` 检查真实二进制、公共和项目目的地、重名保留两份、范围读取、过期文件、隐藏项、链接和越界。运行用例确认初始失败。
- [x] 在 `server/storage.ts` 扩展扫描、只读文件句柄和不覆盖的附件写入，在 `server/attachments.ts` 和 `server/api.ts` 提供元数据、媒体及下载、用户选择文件后的上传。仅接受可信本机接口请求和安全路径，媒体只允许明确格式。复测并检查写入失败不会损坏原件。

## 任务三　项目面板和附件浏览

- [x] 先在 `test/e2e/startup.spec.ts` 更新新建项目的预期，另加 `test/e2e/project-spaces.spec.ts` 覆盖创建、状态、资料、看板、附件、下载和手机。用旧版本预览验证新增行为缺失。
- [x] 在 `src/App.tsx`、`src/workspace.ts`、`src/Views.tsx`、`src/Board.tsx`、`src/Dialogs.tsx`、`src/useVault.ts` 接入路由、项目目标、任务来源和刷新。用 `src/Projects.tsx`、`src/Attachments.tsx`、`src/Icon.tsx` 与专属样式完成总览、项目详情、附件库和媒体查看。复测浏览器用例。
- [x] 更新 README。检查真实开发入口、临时库的空状态、多项目、长文件名、图片和窄屏。运行 `npm run check` 和 `git diff --check`，复核项目目录、任务来源和附件边界。

## 评审重点

检查主页缺失、重名工程、版本过期、只读库、链接替换和文件流中断。首次访问页面不产生样例或空目录，附件不计入 Markdown 数量，改变筛选时不误改其他项目。
