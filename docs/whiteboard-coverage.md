# 项目画板功能核对表

2026-12-28 · 单机 Web 版

本页记录已试用的操作和已知差异。实际试用以飞书网页画板为参照。测试使用独立临时项目和生成的图片。功能测试通过只说明下表列出的路径可用，未逐像素比对全部页面。

## 已实现的操作与兼容范围

| 范围 | 本地实现与边界 |
| --- | --- |
| 外观和手势 | 对照过工具栏、浮条、默认图形、选框、拖动和常用快捷键，检查了桌面、窄屏和手机横屏视口。未逐一比对全部缩放比例、字体、输入法、悬停延迟和动画曲线，尚未在真机上验证。 |
| 图片 | 在取景框内可单击手柄转 90°、拖动调平、按住 Shift 按 15° 调整，方向键微调 1°。可分别旋转原图与外框。撤销、取消、重置和替换均保留附件原件。初始显示长边最多 4096 像素。静态 SVG 预览限 2 MiB，含脚本、外部资源或不支持样式的 SVG 保留为附件。 |
| 素材与模板 | 内置 16 类素材和 27 个可编辑模板，支持中英文检索、预览、拖入与替换。图标采用 [IconPark](https://github.com/bytedance/IconPark) 1.4.2，共 2,658 个，另有 36 个原型组件、32 款头像和 39 个项目标记。素材内容与飞书专有图集有差异。[许可与改动说明](../public/licenses/IconPark.txt) |
| 代码绘图 | Mermaid 和 PlantUML 可选择两种编辑方式。常用语法转为可逐个修改的图形和连线，调整后的布局不回写代码。「原生渲染」在本机预览，将 PNG 存入项目附件并在画板中保留源码，可再次修改和渲染。限 48,000 字符、512 行、每行 2,048 字符，禁用脚本、宏和远程包含。 |
| Draw.io 导入 | 支持 XML、压缩页、混合多页、页间跳转、组合、表格合并、折点和带偏移的标签。部分复杂曲线会简化，内嵌自定义图元会提示无法导入。转换结果最多 500 个图元、500 条连线、4 MB。 |
| 导出与打印 | 支持画板副本、PNG、复制为图片、选区输出和浏览器打印。视频与一般文件在图片和打印中显示为卡片。PDF 由浏览器打印生成。 |

按单机用途排除评论、在线表情包、云端分享与多人协作。「分享」可以复制本机地址或导出。画板不生成管理节点。任务、里程碑与项目历程留在项目详情。

## 可以怎样复验

| 操作 | 观察结果 | 回归入口 |
| --- | --- | --- |
| 双击空白，插入图形，拖蓝点连接，双击连线并拖动说明 | 选中时出现就近编辑工具，连接点随图形移动，可修改样式、说明和端点 | [图形](../test/e2e/board-adjust.spec.ts) · [连线](../test/e2e/board-connectors.spec.ts) |
| 用便签记录想法，手绘、擦除、分区、多选、批量整理 | 能连续绘制、撤销，移除分区可保留内容，整理时可调整大小、顺序和间距 | [画笔](../test/e2e/board-pen-tray.spec.ts) · [编辑](../test/e2e/board-editing.spec.ts) |
| 插入导图，按 Tab、Enter、Shift + Enter，给主题加入图片或图标 | 分别建立子级、同级和描述。可对部分文字设置格式，复制子树，保存重开 | [文字](../test/e2e/board-mind-inline.spec.ts) · [插图](../test/e2e/board-mind-media.spec.ts) |
| 建表和泳道，选择多个单元格，合并、拆分、重排，复制或导出选区 | 选区、标题与单元格格式可独立编辑。导出选区排除未选内容 | [表格与泳道](../test/e2e/board-table-grid.spec.ts) · [打印](../test/e2e/board-print.spec.ts) |
| 搜索模板，预览插入，固定素材库，拖入图标，原位替换 | 可继续编辑，撤销、保存和重开后保留本地素材引用 | [模板](../test/e2e/board-template-gallery.spec.ts) · [素材](../test/e2e/board-materials.spec.ts) |
| 粘贴图片，按 Enter，改为圆形，调整取景、原图角度和边框后导出 | 画面、PNG 与打印都显示裁剪结果。下载取回原件，替换和撤销均不删除附件 | [图片](../test/e2e/board-images.spec.ts) |
| 选择代码图表，修改示例，原生渲染后再编辑代码 | 预览与生成均在本机完成。重新打开可编辑源码，上传失败时保留输入并允许重试 | [本机绘图](../test/e2e/board-engines.spec.ts) |
| 导入多页 Draw.io 文档，跟随跨页链接 | 导入内容可编辑，可从页内元素跳转。无法转换的自定义图元会提示原因 | [导入](../test/e2e/board-local-import.spec.ts) |
| 断开外网，插入模板、添加表情、上传附件，等待自动保存后刷新 | 只访问本机服务。项目根目录恰有一份 `项目画板.canvas`，附件原件在 `附件/`，内容与上传前一致 | [自动保存](../test/e2e/board-autosave.spec.ts) · [本地导入](../test/e2e/board-local-import.spec.ts) |

测试方法见[项目约定](../AGENTS.md)。大画板抽测使用本机 Chromium 和临时库。640 个节点、620 条连线下连续平移和缩放，帧间隔中位数约 17 毫秒。160 条相交曲线的两次拖动各产生 84 次指针移动和 84 次位置更新。结果只对应本机测试场景。

## 本轮验证结果

- `npm.cmd run check` 通过类型检查、98 个文件中的 1,176 项单元测试和 456 项浏览器测试。桌面视口通过 251 项，移动视口通过 205 项。另有 48 项按视口条件跳过，逐条确认均在另一视口通过。浏览器测试运行在本机预览服务上。最后单独执行 `npm.cmd run build`，构建成功。
- 在独立目录使用锁文件运行 `npm.cmd ci`，安装后检查直接依赖。在隔离的开发服务中，拦截外网请求并逐个预览 17 个 Mermaid、PlantUML 示例，均成功，外网请求数为零。
- 独立审查了图片变换和附件处理。补测反复旋转、保存重开、替换和上传失败后重试。将双色测试图圆形裁剪后旋转 15°，保存并刷新，复制为图片与下载 PNG 均为 728 × 728，六处取样颜色相同。
- 另用浏览器打印生成单页 A4 PDF，检查圆形裁剪、虚线边框和可见图像。测试项目与个人资产库隔离。

## 参考

- 本地绘图使用 [Mermaid](https://github.com/mermaid-js/mermaid)、[PlantUML](https://github.com/plantuml/plantuml)、[Viz.js](https://github.com/mdaines/viz-js) 和 [xmldom](https://github.com/xmldom/xmldom)，详见[组件许可与声明](../public/licenses/)。

- [实际操作记录与设计细节](superpowers/specs/2026-12-27-offline-board-design.md) · [实施计划](superpowers/plans/2026-12-27-offline-board.md)
- 飞书帮助中心的[图形](https://www.feishu.cn/hc/zh-CN/articles/696582613898)、[图片](https://www.feishu.cn/hc/zh-CN/articles/326570213852)、[素材](https://www.feishu.cn/hc/zh-CN/articles/547991845172)、[导入](https://www.feishu.cn/hc/zh-CN/articles/018852745122)与[导出](https://www.feishu.cn/hc/zh-CN/articles/553971997356)。
- GitHub 检索到的 [LarkSuite 官方画板工具](https://github.com/larksuite/cli/tree/main/skills/lark-whiteboard)用于操作在线画板。此次检索未找到官方开放的完整画板编辑器源码。本项目沿用本地编辑器。
