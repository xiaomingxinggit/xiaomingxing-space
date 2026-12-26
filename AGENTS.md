# Xiaomingxing Space 项目约定

## 工作流程

- 先读取当前目录适用的 `AGENTS.override.md` 或 `AGENTS.md`。项目约定优先于技能中的通用流程。
- 开发前加载 [using-superpowers](.agents/skills/using-superpowers/SKILL.md)。优先使用仓库内的 `.agents/skills/<名称>/SKILL.md`，无需依赖个人目录。版本、来源和许可证见 [UPSTREAM.md](.agents/skills/UPSTREAM.md)。
- 新功能或较大改动先用 [brainstorming](.agents/skills/brainstorming/SKILL.md) 明确需求，再用 [writing-plans](.agents/skills/writing-plans/SKILL.md) 拆分计划。设计与计划分别放在 `docs/superpowers/specs/` 和 `docs/superpowers/plans/`。
- 缺陷使用 [systematic-debugging](.agents/skills/systematic-debugging/SKILL.md) 定位原因。行为变更按 [test-driven-development](.agents/skills/test-driven-development/SKILL.md) 先写失败用例，再实现并复测。
- 简单改动按范围选择步骤。按需使用子代理、工作树和代码审查。创建分支、提交、推送和发布遵循任务授权，保留用户已有改动。

## 开发边界

- 默认使用中文沟通和编写文档。源码用严格模式 TypeScript，遵循 `.editorconfig`，使用 npm 并同步更新 `package-lock.json`。
- `src/` 使用 React 和 Tailwind CSS。界面只通过 `window.desktop` 调用本地能力，禁止在渲染进程直接使用 Node.js 或 Electron 特权接口。
- `electron/main/` 管理桌面窗口和本地服务。`electron/preload/` 只暴露具名方法。IPC 通道和类型统一放入 `shared/`，主进程校验来源和输入。保持上下文隔离和沙箱，关闭 Node 集成。
- 不将密钥、本地环境配置、依赖目录、构建或测试产物纳入 Git。项目技能与应用源码分开维护，不随应用分发。

## 验证

交付前加载 [verification-before-completion](.agents/skills/verification-before-completion/SKILL.md)，根据改动执行检查，报告已验证的结果和未覆盖的范围。

- 首次安装或锁文件变更后使用 `npm ci`。应用代码变更运行 `npm run check`，覆盖类型检查、Vitest 和真实 Electron 窗口测试。
- 单元测试用 `test/**/*.test.ts`，桌面测试放在 `test/e2e/*.spec.ts`。涉及交互或样式时，用 `npm run dev` 检查实际窗口。
- 修改构建、依赖或打包配置后运行 `npm run dist`，检查目标平台产物。开发服务、测试构建和打包依次运行，避免覆盖彼此的输出。
