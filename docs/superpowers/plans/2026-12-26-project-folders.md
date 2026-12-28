# Project folders implementation plan

> 使用项目级 superpowers:executing-plans 在当前工作区执行，不创建分支、不提交，不覆盖已有未提交工作。

**目标** 让每个项目在 Obsidian 和 Web 中共享按计划日期拆分的 TODO、独立里程碑和按天归档的历程。详见[设计](../specs/2026-12-26-project-folders-design.md)。

## Global Constraints

- Markdown 为事实来源。按服务端本地日历日归档，保留原目录和原文。非项目任务仍写入今日日记。
- 验证写入仅使用隔离临时库。

## Review Focus

- 日期文件的筛选、手写日期、同名与重复项、改期冲突、未排期、跨项目和断电中断保护。
- 里程碑的稳定引用、同名、外部更新和多文件版本校验。项目状态变化与进展正确汇总，既有记录不丢失。
- 原文编辑与只读边界、桌面和窄屏操作一致。

### Task 1: 目录和 Markdown 模型

- [x] 先在 test/project-folders.test.ts 验证文件名日期、项目汇总、独立里程碑、历程、旧版兼容，运行 Vitest 确认缺口。
- [x] 更新 shared/projects.ts、shared/project-markdown.ts、server/markdown.ts 和 server/index.ts。执行模型单测。

### Task 2: 文件写入

- [x] 在 test/api.test.ts、test/storage.test.ts 增加隔离库失败用例，覆盖初始化、同日追加、跨日移动、冲突与多文件保护。
- [x] 修改 server/storage.ts、server/api.ts、shared/vault.ts 并拆出项目操作，支持同队列的多文件写入、备份和直接返回变更内容。运行 API、存储与全部单元测试。

### Task 3: 网页和验收

- [x] 在 test/e2e 下按新规则更新项目交互，覆盖任务改期、里程碑、原文、项目详情和普通日记分流。先观察浏览器测试失败。
- [x] 更新 src/useVault.ts、src/App.tsx、src/Board.tsx、src/Dialogs.tsx、src/ProjectProgress.tsx，支持多文件更新。
- [x] 更新 README，运行 npm run check 和 git diff --check。核对桌面和手机，完成范围复核。

### 补充要求：TODO 范围

- [x] 将普通与项目任务完全分开。更新 AGENTS.md、shared/projects.ts、src/App.tsx、src/Board.tsx 与测试，覆盖普通任务、项目间切换、移走主页、项目恢复和删除。
- [x] 规范项目 TODO 的单行任务编辑，保证按日期筛选时改期后仍可见。验证从侧栏返回普通任务时清空筛选并保留列表或看板。
- [x] 复核多文件写入期间的外部改写、同名手写块、引用与真实块定义、改名后的里程碑关联。
