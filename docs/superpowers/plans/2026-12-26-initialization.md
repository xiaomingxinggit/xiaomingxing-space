# Xiaomingxing Space 初始化实施计划

> 使用 Superpowers 的 `executing-plans` 逐项执行。依据见[初始化设计](../specs/2026-12-26-initialization-design.md)。

**目标**　从 electron-vite-react 建立可运行的本地 Git 项目。

**架构与技术栈**　Vite 编译 React、主进程及预加载脚本，三者使用 TypeScript。预加载层用 `window.desktop.getVersion(): Promise<string>` 读取主进程的应用版本。

## 约束与检查重点

仅在本地初始化。重点检查项目技能的可移植性、非应用页面的调用、预加载缺失、开发与生产资源路径、打包内容。

## Task 1 项目基础

- [x] 建立 Git 忽略规则、复制 `.agents/skills` 和上游许可，核对 15 个技能入口。
- [x] 调整 `package.json`、Vite、TypeScript 与 electron-builder 配置，生成并验证 `package-lock.json`。

## Task 2 最小桌面应用

- [x] 在 `test/` 编写来源校验单元测试及 `test/e2e/` 启动测试，先确认未实现时失败。
- [x] 实现 `electron/main/`、`electron/preload/`、`shared/` 与 `src/`，检查页面显示实际版本，测试错误反馈和权限边界。
- [x] 编写 `AGENTS.md`、`README.md`，执行类型检查、单元测试、桌面测试和本地打包，核查 Git 文件清单。
