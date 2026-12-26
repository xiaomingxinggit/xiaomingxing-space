# 本地资产库双栏浏览实施计划

按[双栏浏览设计](../specs/2026-12-26-vault-explorer.md)，在现有 React 视图中使用 TypeScript 处理目录、搜索和排序。读取已有快照，不增加写操作。按项目约定在当前工作区执行，保留之前的改动。

## 实施与验证

- [x] 在 `test/vault-explorer.test.ts` 先验证同名前缀目录、目录计数、日期与自然排序、外部移动和全文筛选。运行 `npm test -- test/vault-explorer.test.ts` 确认失败后实现 `src/vault-explorer.ts`，复测。
- [x] 在 `test/e2e/vault-browser.spec.ts` 先验证树形选择、折叠、键盘、路径返回、目录内搜索和排序、阅读后恢复状态、手机操作。通过旧版页面确认用例能捕获交互差异。
- [x] 在 `src/App.tsx` 和 `src/Views.tsx` 拆出本地资产库页面，让 `src/VaultBrowser.tsx` 管理浏览状态，复用既有阅读抽屉与 Obsidian 入口。用 `src/vault-browser.css` 和 `src/Icon.tsx` 完成双栏、窄屏和深浅主题。移除 `src/index.css` 中旧横幅样式。
- [x] 用临时库对照 1 篇 Markdown、空目录、相同文件名、深层长路径和拥挤列表，检查桌面和移动视口，更新 README。运行 `npm run check` 和 `git diff --check`。

## 复核重点

核对目录折叠后的键盘焦点、目录删除后的回退、搜索无结果与空文件夹的区别、中文输入法回车、修改时间相同时的稳定排序。
