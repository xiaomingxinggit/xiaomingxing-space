# Xiaomingxing Space Web 初始化实施计划

> 按 [Web 初始化设计](../specs/2026-12-26-initialization-design.md) 执行。以浏览器作为开发和验收入口。

## Task 1 改用浏览器运行

- [x] 在 `test/` 用 Vitest 验证 React 在没有桌面环境时仍显示版本号，用 Playwright 校验桌面和手机宽度。先在原页面复现失败。
- [x] 修改 `src/App.tsx` 直接读取项目版本，保留现有视觉样式。清理桌面专用代码、依赖、配置和生成物。
- [x] 整理 `package.json` 与 Vite 配置，运行 `npm ci` 验证锁文件。

## Task 2 核对开发与交付流程

- [x] 更新 `AGENTS.md` 与 `README.md`，保留 15 个项目级技能与脚手架许可。
- [x] 运行 `npm run dev`、`npm run check`、`npm run build` 和预览，确认浏览器页面可用，产物只有 Web 资源。
