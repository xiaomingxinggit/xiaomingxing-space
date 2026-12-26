# 接入 Space 应用

应用跟随工作台源码编译和发布。工具入口位于 `/#apps`，空注册表显示「暂无应用」。工具可以在未连接个人库时打开。它与库的交集只有用户选择保存的输出文件。

## 注册一个工具

1. 在 `src/apps/<工具名>/` 编写 React 组件，接收 [ToolProps](../src/apps/registry.ts)。业务逻辑、依赖与样式都跟随代码仓库管理。
2. 在 [registry.ts](../src/apps/registry.ts) 显式导入组件，把条目加入 `tools`。每项有唯一的稳定 `id`、显示名 `name`、一句话说明 `description` 和组件 `Component`。
3. 工具只处理用户主动提供的输入，输出用浏览器的 `File` 表示。调用 `save` 时只传文件，不传本机路径或目标目录。宿主页负责选择保存位置、显示结果和刷新附件索引。

下面是接口用法示意，仓库未注册这个示例。

```tsx
import type { ToolProps } from '../registry'

export function TextExport({ canSave, save }: ToolProps) {
  async function exportText() {
    const result = new File(['导出内容'], '结果.txt', { type: 'text/plain' })
    const saved = await save([result])
    if (!saved) return
    // 仅全部保存成功后清空工具内的输入
  }
  return <button disabled={!canSave} onClick={exportText}>保存结果</button>
}
```

在注册表中导入组件后，添加以下条目即可。

```ts
{ id: 'text-export', name: '导出文本', description: '将处理结果存入附件库', Component: TextExport }
```

## 保存约定

| 情形 | 宿主行为 |
| --- | --- |
| 默认位置 | 写入 `_Attachments/` |
| 选择有文件夹的可用项目 | 写入 `03_Projects/<项目名>/附件/` |
| 未连接、库只读或正在写入 | `canSave` 为 `false`，工具仍可显示 |
| 项目主页变化、移走或项目结束 | 停止向该目标写入，请重新选择有效位置 |
| 同名文件 | 自动追加序号，原件保留 |
| 空列表或 Markdown 文件 | 拒绝保存，接口返回 `false` |

`save(files: File[]): Promise<boolean>` 在全部保存成功后返回 `true`。多文件逐个保存，返回 `false` 时先查看宿主提示及已保存的文件，避免整批重复提交。工具应在保存失败时保留输入，允许用户决定是否重试。

## 边界和验证

- 宿主只传 `canSave` 和 `save`。注册组件与网页同源运行，没有独立安全沙箱。仅接入可信、经过审核的本地代码。
- 不从 Vault 搜索、导入或执行脚本，不将应用代码、依赖、临时目录、运行状态或密钥放进 Vault。不得由工具自行构造磁盘路径或绕开现有附件接口。
- 通过 `npm run check` 验证类型、单元和浏览器测试。工具启用时同步更新空注册表用例，使用隔离库检查公共输出、项目输出、同名文件、目标失效及离线状态。
