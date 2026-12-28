import type { Shape } from '../../shared/board-types'
import { createNode, penStroke, uid, type TextNode } from './boardModel'
import type { LibraryItem } from './shapeCatalog'
import { figureDefaults } from './shapes'

const blue = '#3A53D4', white = '#FFFFFF', ink = '#242A38', muted = '#70798D'
const border = '#B6BFCE', track = '#E1E6EF', surface = '#F1F4F9', tint = '#EAEFFF'

// 图元按从背景到前景的顺序生成。预览和每次插入都重新分配节点及组号。
function material(name: string, keywords: string, draw: () => TextNode[]): LibraryItem {
  return { name, keywords, icon: { shape: 'round' }, create() {
    const nodes = draw()
    if (nodes.length > 1) {
      const group = uid()
      for (const node of nodes) node.group = group
    }
    return { spaceBoard: 1, nodes, edges: [] }
  } }
}

function figure(shape: Shape, x: number, y: number, width: number, height: number, fill: string,
  fields: Partial<TextNode> = {}): TextNode {
  return { ...createNode(shape, { x, y }), ...figureDefaults(shape), x, y, width, height, fill,
    color: border, stroke: 0, ink, ...fields }
}

function label(text: string, x: number, y: number, width: number, color = ink, align: TextNode['align'] = 'center') {
  return figure('text', x, y, width, 20, 'transparent', { text, size: 14, ink: color, align, autoWidth: false })
}

function circle(x: number, y: number, diameter: number, fill: string, fields: Partial<TextNode> = {}) {
  return figure('ellipse', x, y, diameter, diameter, fill, fields)
}

// 画笔会对相邻点取中点平滑，重复折点可保留清晰的直线转角。
function mark(color: string, ...points: [number, number][]) {
  const path = points.flatMap(([x, y], i) =>
    i > 0 && i < points.length - 1 ? [{ x, y }, { x, y }] : [{ x, y }])
  return penStroke(path, color, 2)
}

function addButton(filled: boolean) {
  const color = filled ? white : blue
  return [
    circle(0, 0, 46, filled ? blue : white, { stroke: filled ? 0 : 1, color: blue }),
    figure('capsule', 13, 22, 20, 2, color), figure('capsule', 22, 13, 2, 20, color),
  ]
}

const field = (text = '', height = 44) =>
  figure('round', 0, 0, 240, height, white, { stroke: 1, text, ink: muted, align: 'left' })

function checkBox(state: 'empty' | 'partial' | 'checked', y = 0) {
  const empty = state === 'empty'
  const nodes = [figure('round', 0, y, 20, 20, empty ? white : blue, { stroke: empty ? 1 : 0 })]
  if (state === 'partial') nodes.push(figure('capsule', 4, y + 9, 12, 2, white))
  if (state === 'checked') nodes.push(mark(white, [5, y + 10], [9, y + 14], [15, y + 6]))
  return nodes
}

function toggle(on: boolean) {
  return [figure('capsule', 0, 0, 48, 26, on ? blue : border), circle(on ? 25 : 3, 3, 20, white)]
}

export const prototypeMaterials: LibraryItem[] = [
  material('主要按钮', '主按钮 实心 确认 primary button', () => [
    figure('round', 0, 0, 134, 46, blue, { text: 'Button', size: 16, ink: white }),
  ]),
  material('次要按钮', '次按钮 描边 取消 secondary button', () => [
    figure('round', 0, 0, 134, 46, white, { text: 'Button', size: 16, ink: blue, color: blue, stroke: 1 }),
  ]),
  material('文字按钮', '文本按钮 链接 text link button', () => [
    figure('round', 0, 0, 134, 46, 'transparent', { text: 'Button', size: 16, ink: blue }),
  ]),
  material('实心加号按钮', '圆形 新增 添加 plus add button', () => addButton(true)),
  material('描边加号按钮', '圆形 线框 新增 添加 plus add button', () => addButton(false)),
  material('输入框', '表单 单行 文本框 input text field', () => [field('请输入内容')]),
  material('搜索框', '表单 搜索栏 查询 输入框 放大镜 search input', () => [
    field(), circle(14, 14, 13, 'transparent', { color: muted, stroke: 2 }),
    mark(muted, [25, 25], [30, 30]), label('搜索', 40, 12, 188, muted, 'left'),
  ]),
  material('多行文本框', '表单 多行输入框 文本域 textarea input', () => [
    field('', 104), { ...label('请输入内容', 10, 10, 220, muted, 'left'), height: 80, vertical: 'top' },
    mark(border, [223, 96], [232, 87]), mark(border, [229, 96], [232, 93]),
  ]),
  material('下拉框', '表单 选择器 下拉菜单 select dropdown', () => [
    field('请选择'), mark(muted, [212, 19], [218, 25], [224, 19]),
  ]),
  material('多项勾选', '表单 复选框组 多选框 选项列表 checkbox group', () =>
    ['选项一', '选项二', '选项三'].flatMap((text, i) => [
      ...checkBox(i === 1 ? 'empty' : 'checked', i * 34), label(text, 30, i * 34, 60, ink, 'left'),
    ])),
  material('步骤条', '步骤导航 流程 进度 steps stepper', () => [
    figure('rect', 58, 15, 68, 2, blue), figure('rect', 170, 15, 68, 2, track),
    circle(20, 0, 32, blue), mark(white, [29, 16], [34, 21], [43, 11]),
    circle(132, 0, 32, blue, { text: '2', ink: white }), circle(244, 0, 32, surface, { text: '3', ink: muted }),
    label('已完成', 0, 40, 72), label('进行中', 112, 40, 72, blue), label('待开始', 224, 40, 72, muted),
  ]),
  material('开关（开）', '开启 打开 启用 switch toggle on', () => toggle(true)),
  material('开关（关）', '关闭 停用 switch toggle off', () => toggle(false)),
  material('复选框（未选）', '空 多选框 checkbox unchecked', () => checkBox('empty')),
  material('复选框（半选）', '部分 多选框 checkbox indeterminate', () => checkBox('partial')),
  material('复选框（已选）', '勾选 多选框 checkbox checked', () => checkBox('checked')),
  material('单选框（未选）', '空 单选按钮 radio unchecked', () => [circle(0, 0, 20, white, { stroke: 1 })]),
  material('单选框（已选）', '选中 单选按钮 radio checked', () => [
    circle(0, 0, 20, white, { stroke: 2, color: blue }), circle(5, 5, 10, blue),
  ]),
  material('水平进度条', '横向 加载 progress bar horizontal', () => [
    figure('capsule', 0, 0, 200, 10, track), figure('capsule', 0, 0, 120, 10, blue),
  ]),
  material('竖直进度条', '垂直 纵向 加载 progress bar vertical', () => [
    figure('capsule', 0, 0, 10, 200, track), figure('capsule', 0, 80, 10, 120, blue),
  ]),
  material('标签导航', '标签页 选项卡 页签 标签栏 tabs navigation', () => [
    label('标签一', 0, 0, 80, blue), label('标签二', 80, 0, 80, muted), label('标签三', 160, 0, 80, muted),
    figure('rect', 0, 32, 240, 1, track), figure('capsule', 18, 30, 44, 3, blue),
  ]),
  material('占位骨架', '骨架屏 文字 列表 加载 skeleton placeholder', () => [
    circle(0, 0, 48, track), figure('round', 64, 4, 104, 14, border),
    figure('round', 64, 30, 176, 12, track), figure('round', 0, 66, 240, 12, track),
    figure('round', 0, 90, 196, 12, track),
  ]),
  material('图片占位', '图片框 图像 照片 image photo placeholder', () => [
    figure('round', 0, 0, 240, 144, surface), circle(91, 46, 16, border),
    figure('triangle', 78, 68, 52, 32, border), figure('triangle', 101, 52, 62, 48, border),
  ]),
  material('头像占位', '人物 用户 avatar profile placeholder', () => [
    circle(0, 0, 64, surface), figure('person', 16, 13, 32, 38, border),
  ]),
  material('视频占位', '播放器 视频框 video player placeholder', () => [
    figure('round', 0, 0, 240, 144, surface), circle(98, 50, 44, muted),
    figure('triangle', 113, 64, 18, 16, white, { angle: 90 }),
  ]),
  material('日期选择器', '表单 日期输入框 日历 date picker calendar', () => [
    field('选择日期'), figure('round', 208, 14, 18, 17, white, { color: muted, stroke: 2 }),
    mark(muted, [208, 20], [226, 20]), mark(muted, [213, 12], [213, 16]), mark(muted, [221, 12], [221, 16]),
  ]),
  material('时间选择器', '表单 时间输入框 时钟 time picker clock', () => [
    field('选择时间'), circle(208, 13, 18, white, { color: muted, stroke: 2 }),
    mark(muted, [217, 17], [217, 22], [221, 24]),
  ]),
  material('数字输入框', '表单 数字输入器 计数器 加减 number input stepper', () => [
    figure('round', 0, 0, 152, 40, white, { stroke: 1, text: '1' }),
    figure('rect', 40, 0, 1, 40, track), figure('rect', 111, 0, 1, 40, track),
    mark(muted, [14, 20], [26, 20]), mark(blue, [126, 20], [138, 20]), mark(blue, [132, 14], [132, 26]),
  ]),
  material('滑动条', '滑块 拖动条 调节器 范围 slider range', () => [
    figure('capsule', 0, 6, 200, 6, track), figure('capsule', 0, 6, 120, 6, blue),
    circle(111, 0, 18, white, { stroke: 2, color: blue }),
  ]),
  material('分段选择器', '切换 按钮组 选项卡 segmented control', () => [
    figure('round', 0, 0, 216, 42, surface),
    figure('round', 4, 4, 68, 34, white, { text: '日', ink: blue, stroke: 1, color: track }),
    label('周', 74, 11, 68, muted), label('月', 144, 11, 68, muted),
  ]),
  material('分页器', '页码 翻页 导航 pagination', () => [
    mark(muted, [12, 10], [6, 16], [12, 22]),
    ...['1', '2', '3', '4', '5'].map((text, i) =>
      figure('round', 30 + i * 38, 0, 32, 32, i === 1 ? blue : 'transparent', { text, ink: i === 1 ? white : ink })),
    mark(muted, [232, 10], [238, 16], [232, 22]),
  ]),
  material('面包屑', '路径 层级 导航 breadcrumb', () => [
    label('首页', 0, 0, 32, muted), mark(border, [46, 6], [50, 10], [46, 14]),
    label('项目', 64, 0, 32, muted), mark(border, [110, 6], [114, 10], [110, 14]),
    label('详情', 128, 0, 32),
  ]),
  material('标签', '状态 标记 tag chip', () => [
    figure('round', 0, 0, 72, 30, tint, { text: '进行中', ink: blue }),
  ]),
  material('徽标', '未读数 数字 徽章 角标 badge counter', () => [
    figure('capsule', 0, 0, 44, 24, blue, { text: '99+', ink: white, size: 12 }),
  ]),
  material('信息提示', '提示条 通知 消息 alert toast message', () => [
    figure('round', 0, 0, 240, 44, tint), circle(12, 12, 20, blue, { text: 'i', ink: white, bold: true }),
    label('这是一条提示信息', 42, 12, 164, ink, 'left'),
    mark(muted, [216, 17], [226, 27]), mark(muted, [216, 27], [226, 17]),
  ]),
  material('确认对话框', '弹窗 弹出框 模态框 确认 取消 dialog modal', () => [
    figure('round', 0, 0, 320, 166, white, { stroke: 1, color: track }),
    { ...label('保存更改', 22, 20, 276, ink, 'left'), size: 16, height: 24, bold: true },
    label('是否保存本次更改？', 22, 56, 276, muted, 'left'),
    figure('round', 138, 110, 74, 36, white, { stroke: 1, text: '取消' }),
    figure('round', 224, 110, 74, 36, blue, { text: '保存', ink: white }),
  ]),
]
