# 项目画板 Implementation Plan

> **For agentic workers:** Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal** 每个项目只有一个自由创作的画板，所有上传均进入项目附件目录。

**Architecture** React 全屏画板用 HTML 与 SVG 绘制，保存到独立的本地文件。沿用应用的权限与项目附件接口。

**Tech Stack** TypeScript、React、Web API、Node、Vitest、Playwright。

**Spec** [项目画板](../specs/2026-12-27-project-whiteboard-design.md)

## 约束

只使用本地回环服务。用临时库验证，保留磁盘原件。沿用现有变更，不提交或推送。

## 实施顺序

- [x] 在 `test/canvas-api.test.ts` 先验证空白文档、同名文件保护、越界和并发。更新 `shared/canvas-format.ts`、`shared/projects.ts`、`server/storage.ts` 与接口，运行相关 Vitest 测试。
- [x] 在 `test/e2e/project-spaces.spec.ts` 验证新建项目不再建立资料目录，移除项目资料相关界面与接口，统一使用项目附件。
- [x] 用 `test/board-templates.test.ts` 检验每个模板的位置、独立标识与可保存性。在 `src/canvas` 实现模板、线条几何和 PNG 绘制，验证可独立导出。
- [x] 在 `test/e2e/whiteboard.spec.ts` 和画板模型测试先验证新入口与初始空白、绘图、保存与附件上传。替换 `src/canvas/ProjectCanvas.tsx` 与画板状态，在 `src/App.tsx` 和 `src/Projects.tsx` 接入单一画板入口。删除被取代的代码、依赖、测试和文档。
- [x] 完成工具栏、真实触控与键鼠编辑、项目图片、模板、搜索、权限和离开保护。用桌面和手机浏览器检查参考图比例、编辑后往返与冲突。
- [x] 同步 README，执行 npm ci、npm run check、npm run build。用隔离配置执行开发和预览服务检查，核对文件差异。
