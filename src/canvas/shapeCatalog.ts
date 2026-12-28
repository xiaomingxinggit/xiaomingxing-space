import type { CanvasDocument, CanvasEdge, Dash, LineEnd, Shape } from '../../shared/board-types'
import { createNode, uid, type TextNode } from './boardModel'
import { connectorDefaults } from './edgeStyle'
import { basicShapes, figureDefaults, moreShapes } from './shapes'

export type LibraryTab = '图形' | '素材'
export type LibraryIcon =
  | { shape: Shape; width?: number; height?: number; filled?: boolean; lifeline?: boolean }
  | { path: string }
  | { fromEnd: LineEnd; toEnd: LineEnd; dash: Dash }
  | { symbol: string }
export type LibraryItem = { name: string; icon: LibraryIcon; keywords: string; create: () => CanvasDocument }
type Group = { name: string; items: LibraryItem[]; keywords?: string }

const names = new Map([...basicShapes, ...moreShapes].map(s => [s.shape, s.name]))
const neutral = { fill: '#FFFFFF', color: '#646A73', stroke: 1, size: 14 }
const solid = { fill: '#1F2329', color: '#1F2329', stroke: 0 }
const grid = 'M1 2H21V20H1Z'
const origin = { x: 0, y: 0 }

function node(shape: Shape, fields: Partial<TextNode> = {}): TextNode {
  const n = Object.assign(createNode(shape, origin), origin, figureDefaults(shape), fields)
  if (shape === 'frame') n.squareCorners = true
  return n
}

function part(nodes: TextNode[], edges: CanvasEdge[] = []): CanvasDocument {
  if (nodes.length > 1 && nodes.some(n => n.shape !== 'anchor')) {
    const group = uid()
    for (const n of nodes) n.group = group
  }
  return { spaceBoard: 1, nodes, edges }
}

function figure(shape: Shape, fields: Partial<TextNode> = {}, name = names.get(shape)!, keywords = ''): LibraryItem {
  const icon = { shape, width: fields.width, height: fields.height, filled: fields.fill === solid.fill }
  return { name, icon, keywords: shape + ' ' + keywords, create: () => part([node(shape, fields)]) }
}

function line(name: string, toEnd: LineEnd, fromEnd: LineEnd = 'none', dash: Dash = 'solid', keywords = ''): LibraryItem {
  const style = { fromEnd, toEnd, dash }
  return { name, keywords, icon: style, create() {
    const a = node('anchor'), b = node('anchor', { x: 160 })
    return part([a, b], [{ id: uid(), fromNode: a.id, toNode: b.id, fromSide: 'right', toSide: 'left',
      ...connectorDefaults, line: 'straight', ...style }])
  } }
}

function table(name: string, contents: string[], path: string, widths = [180]): LibraryItem {
  const text = contents.join('\n')
  const width = widths.reduce((sum, w) => sum + w, 0)
  return { name, keywords: contents[0], icon: { path: grid + path }, create() {
    return part([node('table', { ...neutral, headerRow: true, align: 'left', text, width, height: contents.length * 32,
      rows: contents.length, cols: widths.length, ...(widths.length > 1 && { colWidths: [...widths] }) })])
  } }
}

// 总标题、泳道名称、内容区域在同一张网格中。只有内部手绘图形保持独立。
function lanes(name: string, vertical: boolean): LibraryItem {
  const icon = { path: grid + (vertical ? 'M1 6H21M11 6V20' : 'M5 2V20M5 11H21') }
  return { name, keywords: 'swimlane', icon, create() {
    const lane = node('table', { fill: '#FFFFFF', color: '#DEE0E3', stroke: 1, size: 18, align: 'center',
      cellStyles: { '0,0': { fill:'#EFF0F1' } },
      ...(vertical ? { swimlane: 'vertical', width: 690, height: 782, rows: 3, cols: 2,
        rowHeights: [64,64,654], text: '垂直泳道\t\n泳道\t泳道\n\t', merges: { '0,0': [1,2] } }
        : { swimlane: 'horizontal', width: 782, height: 690, rows: 2, cols: 3,
          colWidths: [64,64,654], text: '水平泳道\t泳道\t\n\t泳道\t', merges: { '0,0': [2,1] } }) })
    return part([lane])
  } }
}

// 标签和下端锚点同组，复制或移动时保留虚线的关联。节点宽度为奇数，中心与 1px 锚点对齐。
function lifeline(name: string, text: string, shape: Shape, width = 44, height = 44): LibraryItem {
  return { name: name + '生命线', keywords: text + ' lifeline', icon: { shape, lifeline: true, width, height }, create() {
    const nodes: TextNode[] = []
    const participant = shape === 'rect'
    if (!participant) nodes.push(node(shape, { ...neutral, x: -width / 2, width, height }))
    const label = node(participant ? 'rect' : 'text', { ...neutral, x: -60, y: participant ? 0 : height,
      width: 121, height: participant ? 44 : 28, align: 'center', text,
      ...(!participant && { fill: 'transparent', stroke: 0 }) })
    const end = node('anchor', { y: label.y + label.height + 220 })
    return part([...nodes, label, end], [{ id: uid(), fromNode: label.id, toNode: end.id, fromSide: 'bottom',
      toSide: 'top', line: 'straight', toEnd: 'none', dash: 'dashed', color: neutral.color, stroke: 1 }])
  } }
}

function fragment(name: string, text: string): LibraryItem {
  const separator = text === 'alt' || text === 'par'
  return { name, keywords: text + ' 交互框 组合片段', icon: { path: grid + 'M9 2V5L7 7H1'
    + (separator ? 'M1 12H5M9 12H13M17 12H21' : '') }, create() {
    const nodes = [node('frame', { width: 336, height: 200 }),
      node('interactionTab', { ...neutral, text, width: 76, height: 32 })]
    if (separator) nodes.push(node('frame', { y: 100, width: 336, height: 100, dash: 'dashed' }))
    return part(nodes)
  } }
}

const aliases: Partial<Record<Shape, string>> = {
  round: '圆角方形 rounded rectangle', rect: '长方形 正方形 rectangle square', ellipse: '圆形 circle oval',
  diamond: '判断 决策 decision', capsule: '开始 结束 胶囊体', cylinder: '数据库 database',
  arc: '空心弧形 圆弧 圆环', pie: '饼图 扇形', cube: '正方体 方块', spark: '闪光 星芒 sparkle',
  burst: '爆炸星形', person: '人形 用户 user', star: '星星', heart: '爱心', plus: '加法',
}
const square = { width: 96, height: 96 }
const standard = (shape: Shape) => figure(shape,
  ['arc', 'pie', 'cube', 'spark', 'sixStar', 'burst'].includes(shape) ? square : {}, names.get(shape), aliases[shape])

const shapes: Group[] = [
  { name: '基础', items: [...basicShapes.map(s => standard(s.shape)), standard('arc'), standard('pie'), standard('cube')] },
  { name: '直线', keywords: '线段 line', items: [
    line('实线', 'none'), line('虚线', 'none', 'none', 'dashed'),
    line('直箭头', 'openArrow'), line('双向直箭头', 'openArrow', 'openArrow'),
  ] },
  { name: '泳道', items: [lanes('垂直泳道', true), lanes('水平泳道', false), {
    name: '表格', keywords: 'table', icon: { path: grid + 'M1 8H21M1 14H21M8 2V20M15 2V20' },
    create: () => part([node('table', { width: 720, height: 192 })]),
  }] },
  { name: '流程图', keywords: 'flowchart', items: [
    figure('rect', {}, '流程', '处理过程'), figure('capsule', {}, '开始 / 结束', '终止符'),
    figure('diamond', {}, '判断', '判定 决策'), figure('parallelogram', {}, '数据', '输入 输出'),
    standard('document'), standard('multiDocument'), standard('process'), standard('manualInput'),
    standard('manualOperation'), standard('delay'), standard('display'), standard('offPage'),
    standard('preparation'), figure('cylinder', {}, '数据库', 'database'),
  ] },
  { name: '类图', keywords: 'UML class diagram', items: [
    table('类', ['Class', '+ field: type', '+ method(type): type'], 'M1 8H21M1 14H21'),
    table('接口', ['«interface»', 'Interface', '+ method(type): type'], 'M1 12H21M7 6H15M9 9H13'),
    figure('round', { ...neutral, text: 'Class', width: 180, height: 64 }, '圆角类'),
    table('分栏类', ['Class', '+ field: type'], 'M1 9H21'),
    figure('foldedNote', { ...neutral, fill: '#FFF6D8' }, '注释', '注解 note'),
    line('泛化', 'hollowArrow', 'none', 'solid', '继承 generalization'),
    line('实现', 'hollowArrow', 'none', 'dashed', 'realization'),
    line('依赖', 'openArrow', 'none', 'dashed', 'dependency'),
    line('聚合', 'none', 'hollowDiamond', 'solid', 'aggregation'),
    line('组合', 'none', 'diamond', 'solid', 'composition'),
  ] },
  { name: '时序图', keywords: 'UML 顺序图 序列图 sequence', items: [
    lifeline('执行者', 'Actor', 'actor', 32, 54), lifeline('参与者', 'Participant', 'rect', 90, 42),
    lifeline('实体', 'Entity', 'entity'), lifeline('边界', 'Boundary', 'boundary', 62),
    lifeline('控制', 'Control', 'control', 44, 50), lifeline('接口', 'Interface', 'providedInterface', 60, 34),
    lifeline('数据库', 'Database', 'cylinder', 40, 48),
    figure('rect', { ...neutral, width: 14, height: 128 }, '激活框', '激活条 执行规格 activation'),
    line('同步消息', 'arrow'), line('异步消息', 'openArrow'), line('返回消息', 'openArrow', 'none', 'dashed'),
    fragment('循环框', 'loop'), fragment('条件框', 'alt'), fragment('可选框', 'opt'), fragment('并行框', 'par'),
  ] },
  { name: '数据流图', keywords: 'DFD data flow', items: [
    figure('rect', neutral, '外部实体'), figure('ellipse', { ...neutral, ...square }, '处理过程'),
    figure('flowStore', { ...neutral, fill: 'transparent', height: 48 }), line('数据流', 'openArrow'),
    figure('processBox', neutral), figure('openStore', { ...neutral, fill: 'transparent', height: 48 }),
    figure('dataStorage', neutral),
  ] },
  { name: '实体关系图', keywords: 'ERD 实体表 entity', items: [
    table('实体', ['实体', 'id', '名称'], 'M1 8H21M4 11H12M4 15H10'),
    table('含主键的实体', ['键\t实体', 'PK\tid', '\t名称'], 'M1 8H21M7 2V20M1 14H21', [48, 144]),
    table('含类型的实体', ['实体\t类型', 'id\tint', '名称\tstring'], 'M1 8H21M13 2V20M1 14H21', [128, 88]),
    table('含主键和类型的实体', ['键\t实体\t类型', 'PK\tid\tint', '\t名称\tstring'], 'M1 8H21M6 2V20M15 2V20M1 14H21', [48, 124, 80]),
  ] },
  { name: '组件图', keywords: 'UML component', items: [
    figure('component', { ...neutral, text: 'Component', width: 184, height: 96 }),
    figure('package', { ...neutral, text: 'Package', width: 160, height: 96 }),
    figure('providedInterface', { ...neutral, width: 72, height: 40 }),
    figure('requiredInterface', { ...neutral, fill: 'transparent', width: 58, height: 48 }),
    figure('cube', { ...neutral, text: 'Node', width: 120, height: 96 }, '部署节点'),
  ] },
  { name: '状态图', keywords: 'UML state', items: [
    figure('ellipse', { ...solid, width: 24, height: 24 }, '初始状态', '起点 开始'),
    figure('finalState', { ...solid, width: 32, height: 32 }, '终止状态', '结束 终点'),
    figure('rect', { ...solid, width: 128, height: 8 }, '同步条', '分叉 合并 汇合'),
  ] },
  { name: '其他', items: [standard('spark'), standard('sixStar'), standard('burst'), standard('person')] },
  { name: '扩展图形', items: [
    standard('internalStorage'), standard('paperTape'), standard('upArrow'), standard('downArrow'), standard('upDownArrow'),
    standard('heart'), standard('lightning'), standard('cross'), standard('chevron'), standard('speech'),
  ] },
]

// 仅用本机字形，插入的是已有 emoji 类型的可编辑文字。
function symbols(name: string, items: string[]): Group {
  return { name, items: items.map(entry => {
    const [symbol, title] = entry.split(' ')
    return { name: title, icon: { symbol }, keywords: symbol, create: () => part([node('emoji', { text: symbol })]) }
  }) }
}
const materials = [
  symbols('标记', ['📌 图钉', '📍 定位', '🚩 旗帜', '✅ 完成', '⚠️ 注意', '💡 灵感', '🎯 目标', '⭐ 星星', '🔥 热门', '🔎 查找']),
  symbols('工作', ['🚀 火箭', '💻 电脑', '🗓️ 日历', '📁 文件夹', '📊 统计图', '📝 笔记', '💬 对话', '🤝 合作', '🏆 奖杯', '🧩 拼图']),
  symbols('生活', ['🏠 房子', '🌳 树木', '🌻 向日葵', '🌈 彩虹', '☀️ 太阳', '🌙 月亮', '🌍 地球', '🌊 海浪', '⛰️ 山峰', '☕ 咖啡']),
]

export function findShapeGroups(query: string, tab: LibraryTab = '图形'): Group[] {
  const groups = tab === '素材' ? materials : shapes
  const terms = query.trim().normalize('NFKC').toLowerCase().split(/\s+/)
  if (!terms[0]) return groups
  return groups.flatMap(group => {
    const items = group.items.filter(item => {
      const words = [group.name, group.keywords, item.name, item.keywords].join(' ').toLowerCase()
      return terms.every(term => words.includes(term))
    })
    return items.length ? [{ ...group, items }] : []
  })
}
