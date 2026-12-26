# 项目首页实施计划

按[已确认的设计](../specs/2026-12-26-project-hub-design.md)在当前工作区执行。使用项目既有 React、TypeScript、Node 与 SQLite，复用文件版本和备份。各任务先写失败用例，观察旧行为，完成后复测。无额外分支、发布或向个人库写入测试数据。

## 1. 生命周期与统计

- [x] 在 `test/projects.test.ts` 和 `test/api.test.ts` 覆盖类型、项目目标、独立目录、结束原因、恢复、保留任务及额外属性，验证失败。再覆盖结束项目的任务与无关文件、手写文件和同名工程。
- [x] 在 `shared/vault.ts`、`shared/projects.ts`、`shared/project-markdown.ts`、`server/markdown.ts`、`server/storage.ts`、`server/api.ts` 集中定义 mode、状态、历程、分节编辑和项目归属。保留状态变更的版本校验。通过 Vitest。
- [x] 在 `test/e2e/project-spaces.spec.ts` 增加新建、修改、完结和重启场景，确认旧版失败。在 `src/App.tsx`、`src/Views.tsx`、`src/Dialogs.tsx`、`src/Projects.tsx`、`src/Board.tsx` 接入项目统计和只读筛选。验证桌面和手机。

## 2. 项目推进

用户将难点、关联和复盘延期。撤下相关页面、接口与目录创建，保持本地文件原状。

- [x] 在 `test/projects.test.ts` 和 `test/e2e/project-spaces.spec.ts` 验证里程碑、进展记录、保留自定义段落、移动端和结束状态。观察旧行为。
- [x] 在 `shared/project-markdown.ts` 和 `shared/projects.ts` 定义聚合与写入，`src/ProjectProgress.tsx` 实现推进记录与阶段操作，`src/Projects.tsx` 展示工作面板与统计。复用文件版本和备份。复测。

- [x] 更新 README 和预览。实际开发入口用隔离库检查桌面、手机、深浅色与长标题。运行 `npm run check`、`git diff --check`，复核写入逻辑和无误后交付。

## 项目和 Obsidian 的互操作

- [x] 通过 `test/api.test.ts`、`test/projects.test.ts` 和 `test/e2e/project-spaces.spec.ts` 复现手写标题、注释、代码块和自定义段落受影响的情况。让 `shared/project-markdown.ts` 按章节操作，任务写在项目任务区，概览仅改动用户编辑的字段。
- [x] 项目列表优先显示进行中的工作，提供按下一里程碑日期和更新时间排序。检查过期、今日和没有目标日期的里程碑在桌面与手机上的呈现。

## 交付前复核

- [x] 通过项目创建、编辑、搜索与进展测试，确认表单只保留名称、类型与目标。简化项目模板和写入接口，旧版的其他手写章节作为原文保留。
- [x] 用独立库复现项目结束后另一窗口修改资料任务、修改类型时改动无关属性、外部移走主页后对话框草稿丢失。增加项目归属检查、按字段保存和草稿保留，复测恢复项目、重复打开与失效版本。
- [x] 通过带缩进续行的 YAML、代码块、注释、混合换行、超长标题与日期目录测试。更新里程碑或进展改用专用接口，保留原始任务区。
