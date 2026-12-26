# 首页任务统计实施计划

按[设计](../specs/2026-12-26-todo-summary.md)在当前工作区执行。

- [x] 先在 `test/e2e/startup.spec.ts`、`test/e2e/project-spaces.spec.ts` 验证不同状态的今日统计、零任务、只读阅读、项目跳转、过滤和写回，运行旧版观察失败。把原有写回回归用例移到 TODO 操作，保留冲突保护检查。
- [x] 在 `src/Views.tsx` 和 `src/index.css` 以真实任务数据绘制统计图，调整 `src/Projects.tsx` 和样式，仅展示进度。在 `src/Dialogs.tsx`、`src/workspace.ts`、`src/Board.tsx` 集中操作及命名，保留原入口链接。
- [x] 在 `test/e2e/startup.spec.ts`、`test/e2e/inbox-url.spec.ts` 和 `test/e2e/vault-browser.spec.ts` 先验证首页只保留统计、收件箱保留草稿和保存快捷键、本地资产库只显示真实打开过的文件。调整 `src/App.tsx`、`src/Views.tsx`、`src/VaultBrowser.tsx` 和排序，不新增独立看板。
- [x] 核对项目被移动或只读时不会误写其他文件，复查同名和多行说明。更新 README，完成 `npm run check` 和桌面、窄屏、深色检查。
