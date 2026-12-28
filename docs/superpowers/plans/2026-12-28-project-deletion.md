# 删除项目实施计划

依据[删除项目设计](../specs/2026-12-28-project-deletion-design.md)执行。所有删除测试使用独立临时库。

- [x] 在 `test/storage.test.ts` 验证范围、冲突和安全移动，再实现 `server/storage.ts` 的回收操作。
- [x] 在 `test/api.test.ts` 验证项目类型、权限和查询结果，在 `shared/vault.ts`、`server/api.ts`、`server/catalog.ts` 实现接口和索引刷新。
- [x] 在 `test/e2e/project-delete.spec.ts` 复现入口缺失。在项目卡片及详情页增加删除按钮，通过确认框和 `useVault` 完成回收、提示和重新读取。
- [x] 更新 README，检查桌面和移动端，执行 `npm run check` 和 `git diff --check`。

## 验证记录

- `npm run check` 通过。1,297 项单元测试通过，浏览器测试通过 537 项，按视口跳过的 53 项均已在另一视口通过。
- 在独立临时库用桌面和手机布局检查删除按钮与弹窗。测试覆盖取消、确认、外部修改冲突、同名重建、公共附件隔离和旧版单文件项目。手动移回文件夹并刷新后，原项目重新显示。
