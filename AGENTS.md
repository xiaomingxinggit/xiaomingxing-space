# Xiaomingxing Space 项目约定

## 工作流程

- 先读取当前目录适用的 `AGENTS.override.md` 或 `AGENTS.md`。项目约定优先于技能中的通用流程。
- 开发前加载 [using-superpowers](.agents/skills/using-superpowers/SKILL.md)。优先使用仓库内的 `.agents/skills/<名称>/SKILL.md`，无需依赖个人目录。版本、来源和许可证见 [UPSTREAM.md](.agents/skills/UPSTREAM.md)。
- 新功能或较大改动先用 [brainstorming](.agents/skills/brainstorming/SKILL.md) 明确需求，再用 [writing-plans](.agents/skills/writing-plans/SKILL.md) 拆分计划。设计与计划分别放在 `docs/superpowers/specs/` 和 `docs/superpowers/plans/`。
- 缺陷使用 [systematic-debugging](.agents/skills/systematic-debugging/SKILL.md) 定位原因。行为变更按 [test-driven-development](.agents/skills/test-driven-development/SKILL.md) 先写失败用例，再实现并复测。
- 简单改动按范围选择步骤。按需使用子代理、工作树和代码审查。创建分支、提交、推送和发布遵循任务授权，保留用户已有改动。

## 开发边界

- 本项目是个人工作台，当前以 Web 开发为主，默认只构建浏览器可用的静态站点。无需引入桌面运行时、本地特权接口或跨平台应用打包流程。
- 默认使用中文沟通和编写文档。源码用严格模式 TypeScript，遵循 `.editorconfig`，使用 npm 并同步更新 `package-lock.json`。
- `src/` 使用 React 和 Tailwind CSS，浏览器端代码使用标准 Web API。Vite 从 `package.json` 注入版本号，当前无需后端服务。
- 不将密钥、本地环境配置、依赖目录、构建或测试产物纳入 Git。项目技能与应用源码分开维护，不随应用分发。

## 验证

交付前加载 [verification-before-completion](.agents/skills/verification-before-completion/SKILL.md)，根据改动执行检查，报告已验证的结果和未覆盖的范围。

- 首次安装或锁文件变更后使用 `npm ci`。首次运行端到端测试前，用 `npx playwright install chromium --only-shell` 安装测试浏览器。
- 应用代码变更后运行 `npm run check`，覆盖类型检查、Vitest 单元测试和 Playwright 浏览器测试。单元测试放在 `test/`，端到端测试放在 `test/e2e/*.spec.ts`。
- 涉及交互或样式时，用 `npm run dev` 在浏览器中检查桌面和移动视口。修改构建配置或依赖后运行 `npm run build`，用 `npm run preview` 检查 `dist/` 中的静态站点。
