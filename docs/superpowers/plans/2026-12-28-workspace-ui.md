# 工作台界面修正实施计划

依据[界面修正设计](../specs/2026-12-28-workspace-ui-design.md)执行。所有浏览器用例使用独立临时库、备份和索引。

- [x] 在 `test/e2e/project-spaces.spec.ts` 复现原生确认、草稿丢失和文件变化问题。在 `src/Dialogs.tsx` 提取共享确认框，接入新建、原文、项目概览、进度与任务树。验证继续编辑、放弃、焦点恢复和过期版本保护。
- [x] 在 `test/e2e/board-autosave.spec.ts` 和 `whiteboard.spec.ts` 覆盖冲突、重新读取、清空和同页跳转。调整 `App.tsx`、`ProjectCanvas.tsx` 与 `Whiteboard.tsx`，在确认结果明确后继续相应操作。
- [x] 在 `modules.spec.ts` 与 `startup.spec.ts` 覆盖菜单、状态、删除和键盘操作。在 `Board.tsx` 与 `board.css` 统一两个视图的菜单，在 `module-stats.css` 修正数字缩进并比较实际文字位置。
- [x] 量取工作台图表和下方卡片的边界。在 `heatmap.css` 和 `index.css` 统一图表高度，验证四个时间范围和窄屏滚动。
- [x] 用 `npm run dev` 检查桌面与手机布局，执行 `npm run check` 和 `git diff --check`。

## 统计、附件库与日记补充调整

- [x] 在 `test/e2e/modules.spec.ts` 测量工作台及模块统计文字中心，检查附件提示与标题、统计区的位置。在 `index.css`、`module-stats.css` 统一文字居中，并在 `Attachments.tsx` 和 `attachments.css` 移动提示。
- [x] 用少量日记和多页同日日记覆盖等高、页数边界、翻页与筛选重置。在 `Daily.tsx` 对筛选后的结果分页，用 `daily.css` 保持等高并处理窄屏。
- [x] 对比宽屏下附件库和系统设置的位置，去除 `settings.css` 的二次限宽。
- [x] 在 `test/api.test.ts` 和 `test/e2e/modules.spec.ts` 覆盖单篇回收、取消、版本变化和删除后页码。为 `shared/vault.ts` 增加日记回收请求，在 `server/api.ts`、`server/storage.ts` 复用安全回收逻辑。通过 `useVault.ts`、`App.tsx`、`Dialogs.tsx`、`Daily.tsx` 接入列表与确认框。
- [x] 复测桌面、手机与深色主题，执行 `npm run check` 和 `git diff --check`。

## 项目详情与并排卡片

- [x] 在 `project-spaces.spec.ts`、`modules.spec.ts` 检查桌面卡片边界与手机间距。调整 `Projects.tsx` 及项目、设置样式，检查空白、少量任务和跨屏长列表。
- [x] 通过 `shared/projects.ts` 统一项目类型用词，更新创建、编辑、详情、项目列表和工作台的验证。用 `ProjectTree.tsx` 已有的末级任务数量展示持续型进度，检查 0%、50%、100% 和项目状态。
- [x] 限制项目双栏高度，验证长任务树内部滚动、首尾菜单与进度位置。三张摘要卡各显示最近两条，检查倒序时间轴、编辑原文、附件搜索筛选与抽屉返回。
- [x] 三个详情入口复用文件详情的 `Modal sheet`，删除独立的左侧定位及动画。检查抽屉右边缘、手机全宽、减少动效、关闭与焦点恢复。
- [x] 精简三个摘要标题，移除标题后的数字、图表及箭头。验证直接点标题及键盘打开右侧抽屉，保留独立的新增操作。核对目标型与持续型项目的新建、编辑与详情页都显示「项目简介」，切换类型时保留内容，原文仍可读取。
- [x] 用外部插入任务、外部修改里程碑的用例验证旧菜单关闭和抽屉内冲突提示。开发服务中检查 320 到 1600 像素视口、45 条任务、每种 30 条长记录和已完成项目只读行为。
- [x] 用 `npm run check` 复测所有改动并运行 `git diff --check`。

## 最终验证记录

- `npm run check` 通过，1,311 项单元测试和 585 项浏览器测试通过。逐条比对用例名称，按视口跳过的 53 项均在另一视口通过。
- 在项目总览、卡片、详情和工作台核对类型标签。目标型使用蓝色靶心，持续型使用紫色无限符号。在深浅主题和最窄 320 像素的手机视口中，长简介与状态均未遮挡标签。
- 画板批量上传后，项目附件摘要显示最近两条。在抽屉中核对全部上传文件，并核对移除画板元素后附件原件的内容。

## 首轮验证记录

- Chromium 桌面与手机视口下，放弃确认、继续编辑、操作菜单和数字对齐均通过。四种预设时间范围之间切换时，图表和下方卡片均保持原位。
- `npm run check` 通过。1,307 项单元测试通过，561 项浏览器测试通过，按视口跳过的 53 项均已在另一视口通过。`git diff --check` 通过。
