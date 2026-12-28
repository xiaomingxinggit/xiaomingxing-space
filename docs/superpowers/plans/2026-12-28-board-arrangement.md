# 项目画板排布实现计划

参见[交互设计](../specs/2026-12-28-board-arrangement-design.md)。

- [x] 在 test/e2e/board-arrangement.spec.ts 验证默认复制、拖动后复制、菜单和快捷键、等距吸附在旧构建中的差异。
- [x] 在 boardModel、boardCommands、boardGeometry 用单元测试覆盖组合和连线复制、重复排布精度、等距候选和锁定边界。
- [x] 在 Whiteboard、useBoardPointer 接通位移和辅助线，在 MultiFormat、BoardHelp、useBoardKeys 同步菜单与命令。
- [x] 在独立临时库用 Playwright 复测，开发服务检查桌面和窄屏，执行 npm run check，记录范围与限制。

## 验证

- 开发服务和预览服务都使用独立临时项目。桌面 1310 × 804、1280 × 800，窄屏 360 × 800，横屏 844 × 390。窄屏与横屏使用浏览器模拟。
- 最终 npm run check 通过，含类型检查、105 个文件共 1,237 项单元测试、生产构建、503 项浏览器测试。逐条核对 51 个视口条件跳过项，均在另一视口通过。
- 对齐计算单独测试 200 个分区，每区一个图形，连续三次检查位置均正确。测量只包含排布计算时间。
