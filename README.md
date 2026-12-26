# Xiaomingxing Space

单机 Web 工作台，直接读写本地 Obsidian Vault。任务、日记、随手记、项目和收藏都在 Markdown 文件中，关掉工作台后仍能用 Obsidian 或文本编辑器打开。本机 SQLite 保存可重建的笔记和任务索引，用于工作台查询和搜索。

## 快速开始

需要 Node.js 22.13 及以上版本和 npm。首次安装先运行 `npm ci`。在仓库外准备独立的 Vault，把 [.env.example](.env.example) 复制为 `.env.local`，填写现有库的绝对路径。已有本机配置时无需重复复制。

```dotenv
SPACE_VAULT="D:/Xiaomingxing Space"
SPACE_DISPLAY_NAME="你的姓名"
```

运行 `npm run dev`，在浏览器打开终端显示的本地地址。React 页面和 Node.js 接口由同一个本机服务提供，单独打开 `dist/index.html` 无法访问文件。更换库后重启服务。工作台只读配置指向的目录，初次扫描不生成笔记，也不搜索其他 Vault。

## 文件和操作

| 功能 | 文件约定 |
| --- | --- |
| 随手记与独立任务 | `00_Inbox/`，同名自动追加序号 |
| 日记 | `01_Daily/YYYY/MM/YYYY-MM-DD.md`，重复打开保留原文 |
| 笔记 | `02_Knowledge/`，其他目录中的 Markdown 也可搜索 |
| 项目 | `03_Projects/`，从文件中的勾选框计算进度 |
| 收藏 | `04_Resources/Articles/`，地址放在 YAML 的 `url` 属性 |
| 附件、归档和模板 | `_Attachments/`、`98_Archive/`、`99_System/Templates/`，保持原文件 |

用 Ctrl + K 搜索路径、标题和正文。打开文件后切换到 Markdown 编辑，Ctrl + S 保存。随手记用 Ctrl + Enter 保存。侧栏底部和本地资产库页都有「用 Obsidian 打开」入口。空库可以直接打开，文件详情中也可跳转到单篇笔记。请先在 Obsidian 登记同名库，浏览器首次调用时可能提示确认。参考 [Obsidian URI](https://obsidian.md/help/uri)。

旧地址 `/docs/design/` 会转到正式工作台。设计稿保留在磁盘供查看，不导入示例记录。

任务使用 `- [ ] 整理照片 📅 2026-12-26`，行尾日期决定是否进入「今日任务」。没有日期的任务也会显示在「我的任务」。可在项目或日记里追加任务。工作台识别常用的顶层 YAML 标量属性，`type` 可为 `note`、`daily`、`project`、`bookmark`，`pinned: true` 可将该文件置顶。首页显示无状态或 `status: active` 的项目。最近打开优先展示本次会话访问的文件，其他文件按修改时间排列。

## 变更与恢复

- 页面启动、获得焦点、手动刷新和前台每 15 秒重新扫描。读取 UTF-8 Markdown，忽略点开头目录、回收站和链接。阅读视图提供基础排版，复杂语法请查看 Markdown 原文或用 Obsidian 打开。
- SQLite 默认存放在用户主目录下的 `.xiaomingxing-space/indexes/`，每个库对应一个独立的 `.sqlite` 文件。可以用 `SPACE_INDEX_DIR` 指定库和仓库外的绝对路径。索引包含笔记正文，隐私保护要求与原库相同。若需重建，停止服务后将对应索引移出目录并重启。无法使用索引时，工作台会提示并直接从文件读取。Node.js 22 可能显示内置 SQLite 的实验性提示。
- 保存前核对文件版本。若其他编辑器改动过原文，请先下载草稿再比对磁盘版本。避免两个程序同时保存同一文件，外部编辑器不共享工作台的写锁。
- 修改原件前保存上一版到用户主目录的 `.xiaomingxing-space/backups/<时间与操作编号>/<相对路径>`，可通过 `SPACE_BACKUP` 指定库外、代码仓库外的绝对路径。这些副本只覆盖工作台修改过的文件。整个库与附件仍需单独备份。
- 若写入中断，服务会在发现 `write.pending` 或 `.xiaomingxing-*.tmp` 后暂停写入。先停止服务，另存原件、临时文件和对应备份。根据记录中的 `path` 与 `backup` 核对内容，保留正确版本，将残留标记和临时文件移至库及备份目录之外，再重启服务。
- 代码仓库只存程序和开发资料。`.env.local` 由 Git 忽略，路径配置仅在服务端使用。请勿将本机服务转发到公网。

## 常用命令

首次运行 `npm run test:e2e` 或 `npm run check` 前，先安装 Playwright 使用的无头 Chromium。

```sh
npx playwright install chromium --only-shell
```

| 命令 | 用途 |
| --- | --- |
| `npm run dev` 或 `npm start` | 启动 Vite 开发服务 |
| `npm run build` | 检查类型，再用 Vite 将静态文件构建到 `dist/` |
| `npm run preview` | 在本地预览上一次构建的站点，连接同一个本地库 |
| `npm run typecheck` | 检查 TypeScript 类型 |
| `npm test` | 用 Vitest 测试组件、Markdown、文件存储和本地接口 |
| `npm run test:e2e` | 构建并启动使用独立临时库的预览服务，在 Chromium 中测试桌面和移动视口 |
| `npm run check` | 依次运行类型检查、单元测试和端到端测试 |

## 项目约定与来源

- 开发流程见 [AGENTS.md](AGENTS.md)。已将 [Superpowers v7.0.2](.agents/skills/UPSTREAM.md) 的 15 个技能及其资源纳入仓库，入口是 [using-superpowers](.agents/skills/using-superpowers/SKILL.md)。
- 项目最初基于 [electron-vite-react](https://github.com/electron-vite/electron-vite-react/tree/18d31d5dcfe6637aa1dd6699babcab1849c83f98) 脚手架，保留了[上游 MIT 许可证](licenses/electron-vite-react.txt)。
