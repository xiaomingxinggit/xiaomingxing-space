# 画板交互核对计划

依据[本轮实测](../specs/2026-12-28-board-interactions-design.md)。保留现有 React 编辑器与单机文件协议。

- [x] 验证 boardGesture、boardCommands 的端点、旋转和落点，统一悬停预览与创建结果，检查分区内拖线。
- [x] 为 boardGeometry、Whiteboard 的框选与全览增加直线、弯折线和曲线测试。
- [x] 在 boardTypography、boardText、useBoardKeys 复测中英文换行、导图排版与复制。
- [x] 在 BoardMenus、NodeActions 复现右键差异。复用层级、旋转、创建分区操作，核对桌面与窄屏。
- [x] 在 BoardEditor 复现富文本编辑撤销失效，加入编辑内历史和选区恢复。测试格式、重做、输入法、保存重开。
- [x] 对照 718 和 774 像素高的桌面，检查工具收纳、手动排序、图形和素材快捷键及搜索焦点。
- [x] 临时库实际使用开发版并运行 npm run check，核对应用与个人库边界。
