# Xiaomingxing Space

基于 [electron-vite-react](https://github.com/electron-vite/electron-vite-react/tree/18d31d5dcfe6637aa1dd6699babcab1849c83f98) 的桌面应用骨架，使用 Electron、Vite、React、TypeScript 和 Tailwind CSS。

## 快速开始

安装 Git、Node.js 22.12 及以上版本和 npm。在项目根目录运行以下命令。

```sh
npm ci
npm run dev
```

首次启动会按需下载 Electron。开发命令会启动 Vite 并自动打开桌面窗口。在窗口中看到“主进程已连接”和应用版本号，说明 React 页面、预加载脚本和主进程已连通。可编辑 [src/App.tsx](src/App.tsx) 查看热更新。

如果只在普通浏览器打开 Vite 地址，页面无法调用 Electron 的本地接口。请在桌面窗口内验证。

## 常用命令

| 命令 | 用途 |
| --- | --- |
| `npm run dev` | 启动桌面开发环境 |
| `npm run typecheck` | 分别检查渲染进程、Electron 代码和测试的类型 |
| `npm test` | 运行 Vitest 单元测试 |
| `npm run test:e2e` | 编译并用 Playwright 启动真实 Electron 窗口，验证界面、资源、接口隔离与断线重试 |
| `npm run check` | 依次执行类型检查、单元测试和桌面端到端测试 |
| `npm run build` | 检查类型并编译到 `dist/` 和 `dist-electron/` |
| `npm start` | 运行上一次构建的本地应用，请先运行 `npm run build` |
| `npm run dist` | 重新构建并在 `release/<版本>/` 生成当前平台的应用包，不发布 |

执行构建或端到端测试前，先退出正在运行的开发服务，避免同时写入同一输出目录。Linux 无桌面的环境可用 `xvfb-run -a npm run check`。Windows 打包目标是 x64 NSIS，安装包默认未签名。

## 开发入口

界面和本地后端统一使用 TypeScript。React 负责界面，Electron 主进程负责窗口和本地能力，当前无需另起 HTTP 后端。

| 路径 | 职责 |
| --- | --- |
| [src/](src/) | React 组件和样式，`@/` 指向该目录 |
| [shared/desktop.ts](shared/desktop.ts) | 共享接口类型及 IPC 通道名 |
| [electron/preload/index.ts](electron/preload/index.ts) | 用 `contextBridge` 向界面暴露 `window.desktop.getVersion()` |
| [electron/main/](electron/main/) | 窗口生命周期、调用来源校验和 IPC 处理 |
| [test/](test/) | 单元测试和桌面端到端测试 |
| [electron-builder.json](electron-builder.json) | 应用标识、打包目标和输出目录 |

新增本地能力时，先在共享接口中定义方法，再实现主进程处理和预加载桥接，最后从 React 调用。可沿着 `getVersion()` 查看一个完整示例。

## 项目约定与来源

- 开发流程见 [AGENTS.md](AGENTS.md)。已将 [Superpowers v7.0.2](.agents/skills/UPSTREAM.md) 的 15 个技能及其资源纳入仓库，入口是 [using-superpowers](.agents/skills/using-superpowers/SKILL.md)。
- 脚手架保留了[上游 MIT 许可](licenses/electron-vite-react.txt)。当前版本未接入自动更新、远程仓库或发布服务。
- 依赖以 `package-lock.json` 为准。`package.json` 中的 `overrides` 只作用于 electron-builder 的依赖树。升级打包工具时请检查这些覆盖是否仍有必要，并重新验证打包。
