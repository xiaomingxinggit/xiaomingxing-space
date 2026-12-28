# Xiaomingxing Space 项目约定

## 工作流程

- 先读取当前目录适用的 `AGENTS.override.md` 或 `AGENTS.md`。项目约定优先于技能中的通用流程。
- 开发前加载 [using-superpowers](.agents/skills/using-superpowers/SKILL.md)。优先使用仓库内的 `.agents/skills/<名称>/SKILL.md`，无需依赖个人目录。版本、来源和许可证见 [UPSTREAM.md](.agents/skills/UPSTREAM.md)。
- 新功能或较大改动先用 [brainstorming](.agents/skills/brainstorming/SKILL.md) 明确需求，再用 [writing-plans](.agents/skills/writing-plans/SKILL.md) 拆分计划。设计与计划分别放在 `docs/superpowers/specs/` 和 `docs/superpowers/plans/`。
- 缺陷使用 [systematic-debugging](.agents/skills/systematic-debugging/SKILL.md) 定位原因。行为变更按 [test-driven-development](.agents/skills/test-driven-development/SKILL.md) 先写失败用例，再实现并复测。
- 简单改动按范围选择步骤。按需使用子代理、工作树和代码审查。创建分支、提交、推送和发布遵循任务授权，保留用户已有改动。

## 开发边界

- 本项目是单机 Web 个人工作台。浏览器界面和本地文件接口同源，只监听回环地址。无需桌面运行时或跨平台应用打包流程。
- 默认使用中文沟通和编写文档。源码用严格模式 TypeScript，遵循 `.editorconfig`，使用 npm 并同步更新 `package-lock.json`。
- `src/` 使用 React 和 Tailwind CSS，浏览器端代码使用标准 Web API。`server/` 使用 Node.js，在 Vite 开发和预览服务中挂载本地接口。`shared/` 存放接口类型。
- Markdown 文件是个人数据的唯一来源。使用 Node.js 22.13+ 内置 SQLite 维护可重建的查询索引。库、索引和备份位于代码仓库外，服务端从本机环境读取路径。禁止自动发现或回退到其他库。测试用独立临时库和独立索引，不向个人库写入测试数据。
- 不将密钥、本地环境配置、依赖目录、构建或测试产物纳入 Git。项目技能与应用源码分开维护，不随应用分发。

## TODO 的范围与归档

- 默认 TODO 只显示普通任务。普通任务的看板、列表、搜索、日期筛选、侧栏计数与工作台任务统计均排除项目目录中的任务。项目进度单独统计。即使项目已恢复或主页暂时移走，项目任务也不归入普通任务。
- 用户在 TODO 中选择某个项目，或从该项目进度进入时，只读取、操作这个项目的任务。切回「普通任务」后恢复普通任务范围。已完成、已终止的项目任务仅供回看。
- 项目画板只保存手工内容，项目任务、里程碑和历程由项目详情页管理。每个项目只使用一份 `项目画板.canvas`。项目所有上传统一存到 `附件/`，移除引用不删除附件原件。
- 普通任务写入今日日记的 `## TODO`。项目任务按计划日期写入项目内的 `TODO/YYYY-MM-DD.md` 或 `TODO/未排期.md`，改期保留任务块标识。里程碑一项一份文件，项目历程一天一份文件。所有入口共用原文，禁止双写。

## 验证

交付前加载 [verification-before-completion](.agents/skills/verification-before-completion/SKILL.md)，根据改动执行检查，报告已验证的结果和未覆盖的范围。

- 首次安装或锁文件变更后使用 `npm ci`。首次运行端到端测试前，用 `npx playwright install chromium --only-shell` 安装测试浏览器。
- 应用代码变更后运行 `npm run check`，覆盖类型检查、Vitest 单元测试和 Playwright 浏览器测试。单元测试放在 `test/`，端到端测试放在 `test/e2e/*.spec.ts`。
- 涉及交互或样式时，用 `npm run dev` 在浏览器中检查桌面和移动视口。修改构建配置或依赖后运行 `npm run build`，用 `npm run preview` 检查 `dist/` 静态资源和同源文件接口。
