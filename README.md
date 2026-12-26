# Xiaomingxing Space

Xiaomingxing Space 是一个基于浏览器的个人工作台。当前只包含基础首页和开发环境，具体功能待确定。

项目使用 Vite、React、TypeScript 和 Tailwind CSS。默认只构建静态站点，无需后端服务或桌面安装包。

## 快速开始

安装 Node.js 22.12 及以上版本和 npm，在项目根目录运行以下命令。

```sh
npm ci
npm run dev
```

在浏览器中打开终端显示的本地地址。首页显示应用名称和版本号，版本号由 Vite 从 [package.json](package.json) 注入。编辑 [src/App.tsx](src/App.tsx) 即可查看热更新。

## 常用命令

首次运行 `npm run test:e2e` 或 `npm run check` 前，先安装 Playwright 使用的无头 Chromium。

```sh
npx playwright install chromium --only-shell
```

| 命令 | 用途 |
| --- | --- |
| `npm run dev` 或 `npm start` | 启动 Vite 开发服务 |
| `npm run build` | 检查类型，再用 Vite 将静态文件构建到 `dist/` |
| `npm run preview` | 在本地预览上一次构建的站点 |
| `npm run typecheck` | 检查 TypeScript 类型 |
| `npm test` | 用 Vitest 测试 React 组件 |
| `npm run test:e2e` | 用 Vite 构建站点并自动启动预览，再用 Playwright 在 Chromium 中测试桌面和移动视口 |
| `npm run check` | 依次运行类型检查、单元测试和端到端测试 |

## 项目约定与来源

- 开发流程见 [AGENTS.md](AGENTS.md)。已将 [Superpowers v7.0.2](.agents/skills/UPSTREAM.md) 的 15 个技能及其资源纳入仓库，入口是 [using-superpowers](.agents/skills/using-superpowers/SKILL.md)。
- 项目最初基于 [electron-vite-react](https://github.com/electron-vite/electron-vite-react/tree/18d31d5dcfe6637aa1dd6699babcab1849c83f98) 脚手架，保留了[上游 MIT 许可证](licenses/electron-vite-react.txt)。
