# Xiaomingxing Space Web 初始化设计

项目当前面向浏览器。沿用 [electron-vite-react](https://github.com/electron-vite/electron-vite-react/tree/18d31d5dcfe6637aa1dd6699babcab1849c83f98) 中的 Vite、React、TypeScript 与 Tailwind CSS 配置，保留 Git、项目级 Superpowers 和上游许可。

## 技术选择

保留桌面外壳会增加开发依赖和平台验证成本。当前只需要 Web 页面，直接用 Vite 提供开发服务并生成静态资源。首页显示项目名和构建时读取的版本号，无需调用本地接口。待有实际数据需求时再设计服务端接口。

## 验收

- 安装依赖和运行开发服务时无需下载或启动 Electron。
- 桌面和移动浏览器宽度下均能加载首页、图标与版本，无横向溢出。
- 生产构建只输出 `dist/` 下的 Web 文件，无桌面打包、更新或发布步骤。
