# 今日日记与侧栏统计实施计划

1. 在 `test/markdown.test.ts`、`test/api.test.ts` 先覆盖任务分区、首次建档、并发追加、日期和版本冲突。在 `test/e2e` 验证创建表单、项目分流、单行删除和侧栏数字。
2. 在 `server/markdown.ts`、`shared/project-markdown.ts` 复用 Markdown 结构解析，分离任务行与日记模板。在 `server/storage.ts` 的同一写队列中处理创建或更新，`server/api.ts` 负责当天定位与项目写入限制。
3. 调整 `src/Dialogs.tsx`、`src/Board.tsx` 的创建和删除入口，`src/App.tsx` 复用模块数据计算导航数字。同步 README。
4. 在独立临时库上运行目标测试、完整 `npm run check`，检查开发服务桌面和手机端布局、实际 Markdown 内容和 Git 差异。
