# 日记月历实施计划

依据[日记月历](../specs/2026-12-26-daily-calendar-design.md)按已有约定执行。

- [x] 先写 `test/daily.test.ts`、`test/api.test.ts` 和浏览器用例，验证闰年、跨年、同日多篇、空日期不写入、选定日期创建和重复点击复用原文。观察旧行为失败。
- [x] 在 `shared/daily.ts` 集中日期计算和路径生成，扩展 `shared/vault.ts`、`server/api.ts`、`server/markdown.ts` 的日记日期校验。复测。
- [x] 在 `src/Daily.tsx` 和专属样式实现月历与日记浏览，复用已有阅读、保存和冲突保护。复测桌面和手机，更新 README，运行全量检查。

## 日记直接参与全局 TODO

- [x] 在 `test/markdown.test.ts`、`test/index.test.ts` 覆盖日期推断、显式日期、旧索引与移动状态后原文不变。观察失败后修改 `server/markdown.ts` 及 `server/index.ts`，仅在生成读取结果时填充日记默认日期。
- [x] 在 `test/e2e/modules.spec.ts` 覆盖导航顺序、今天和昨天、多篇已存在日记、跨天安排、任务写回、文件计数与工作台统计。调整 `src/workspace.ts`、`src/App.tsx` 及日历，实现旧日记复用，复测两种视口。

- [x] 用接口和浏览器测试检查 TODO 按具体日期跨文件筛选与写入，不接受无效日期。在 `src/Board.tsx`、`src/Dialogs.tsx` 复用任务创建和筛选，`server/api.ts` 与 `server/markdown.ts` 校验具体计划日期并保持默认行为。
