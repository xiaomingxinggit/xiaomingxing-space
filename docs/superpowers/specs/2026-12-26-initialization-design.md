# Xiaomingxing Space 初始化设计

目标是给当前空目录建立能安装、启动、验证、打包的 Electron 桌面项目，供后续开发。此次只展示项目名和真实的主进程连接状态，不引入业务模块、数据库、远程更新或发布流程。

## 技术选择

采用指定的 [electron-vite-react](https://github.com/electron-vite/electron-vite-react/tree/18d31d5dcfe6637aa1dd6699babcab1849c83f98) 脚手架。React 负责渲染界面，主进程和界面共用 TypeScript 类型。独立 HTTP 服务需要额外的端口和进程管理，当前只需要访问本机能力，因此先通过 Electron IPC 获取应用版本。

## 验收

- 使用 npm 锁文件重装依赖，启动桌面窗口，看到应用版本。连接失败时界面给出提示。
- 主进程只接受应用页面的调用。渲染进程拿不到通用 IPC、Node.js 或文件系统权限。
- 在本机验证开发、生产构建和打包。独立 Git 仓库收录项目级 Superpowers、中文开发说明、上游许可，忽略依赖和产物。
