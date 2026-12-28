import type { CanvasDocument, CanvasEdge, CanvasNode, Point, Shape } from '../../shared/board-types'
import { bounds, center } from './boardModel'

interface Template {
  id: string
  title: string
  description: string
  create: (center: Point) => CanvasDocument
}

type Style = Pick<CanvasNode, 'color' | 'fill' | 'ink' | 'bold' | 'size' | 'stroke' | 'align' | 'rows' | 'cols' | 'points'>
type Add = (shape: Shape, text: string, x: number, y: number, width: number, height: number, style?: Style) => CanvasNode

// 每次插入都构建新元素，连线只引用这一次创建的节点。
function template(id: string, title: string, description: string, draw: (add: Add, edges: CanvasEdge[]) => void): Template {
  function create(at: Point): CanvasDocument {
    const nodes: CanvasNode[] = []
    const edges: CanvasEdge[] = []
    draw((shape, text, x, y, width, height, style) => {
      const node: CanvasNode = { id: crypto.randomUUID(), type: 'text', shape, text, x, y, width, height, ...style }
      nodes.push(node)
      return node
    }, edges)
    const middle = center(bounds(nodes)!)
    const dx = Math.round(at.x - middle.x)
    const dy = Math.round(at.y - middle.y)
    for (const node of nodes) {
      node.x += dx
      node.y += dy
    }
    return { spaceBoard: 1, nodes, edges }
  }
  return { id, title, description, create }
}

const mint = { color: '#52B69C', fill: '#DBF6E9', ink: '#116851' }
const blue = { color: '#779CF5', fill: '#E4EFFF', ink: '#2954AB' }
const amber = { color: '#E7A952', fill: '#FFF0C8', ink: '#8E560D' }
const lilac = { color: '#A08AE4', fill: '#EEE7FF', ink: '#6545A3' }
const heading = { bold: true, size: 28, align: 'left' } as const

export const templates: Template[] = [
  template('mind', '思维导图', '从一个主题展开四个分支', (add, edges) => {
    const root = add('mind', '中心主题', -68, -32, 136, 64, {
      fill: '#4766D8', ink: '#FFFFFF', stroke: 0, bold: true, size: 22,
    })
    const branches = [
      { topic: '为什么', items: ['最初的动机', '希望的改变'], tone: blue },
      { topic: '为谁', items: ['有哪些人', '真实的需要'], tone: lilac },
      { topic: '怎么做', items: ['可以先试什么', '还需哪些帮助'], tone: mint },
      { topic: '何时', items: ['从今天开始', '下次再回看'], tone: amber },
    ]
    branches.forEach(({ topic, items, tone }, i) => {
      const side = i % 2 === 0 ? -1 : 1
      const y = i < 2 ? -93 : 93
      function branch(parent: CanvasNode, node: CanvasNode) {
        edges.push({ id: crypto.randomUUID(), fromNode: parent.id, toNode: node.id,
          fromSide: side < 0 ? 'left' : 'right', toSide: side < 0 ? 'right' : 'left',
          line: 'curve', color: tone.color, mind: true, toEnd: 'none' })
      }
      const main = add('mind', topic, side * 186 - 60, y - 27, 120, 54, { ...tone, bold: true, stroke: 0 })
      branch(root, main)
      items.forEach((item, j) => {
        const leaf = add('mind', item, side * 356 - 78, y - 56 + j * 64, 156, 48,
          { ...tone, size: 16, fill: '#FFFFFF', stroke: 1 })
        branch(main, leaf)
      })
    })
  }),

  template('brainstorm', '头脑风暴', '把点子写在便签上，再自由归类', add => {
    add('text', '空闲的一小时，可以做什么？', 0, 0, 704, 60, heading)
    const ideas = ['画一张\n窗外的速写', '找一条没走过的\n小路散步', '给老朋友\n打个电话', '试一道\n新菜谱',
      '把最近爱听的歌\n做成歌单', '整理一个\n抽屉', '翻开一本\n搁置的书', '什么也不安排\n晒晒太阳']
    const colors = ['#FFED98', '#C8F0DF', '#DFD4FF', '#FFDCC4']
    ideas.forEach((idea, i) => {
      const row = Math.floor(i / 4)
      add('sticky', idea, (i % 4) * 182, 86 + row * 178, 158, 154,
        { fill: colors[(i + row) % 4], align: 'center', stroke: 0, size: 17 })
    })
  }),

  template('retro', '回顾与复盘', '记下要保留、放下和尝试的事', add => {
    add('text', '这一周，我学到了什么？', 0, 0, 768, 60, heading)
    const columns = [
      { title: '保持', tone: mint, notes: ['早上先做\n最重要的一件事', '午饭后出去走走'] },
      { title: '放下', tone: amber, notes: ['同时打开\n太多页面', '睡前看消息'] },
      { title: '尝试', tone: lilac, notes: ['每天留出\n十分钟写日记', '周末去一个新地方'] },
    ]
    columns.forEach(({ title, tone, notes }, i) => {
      const x = i * 264
      add('frame', title, x, 80, 240, 334, { ...tone, stroke: 0, bold: true, size: 20 })
      notes.forEach((note, j) => {
        add('sticky', note, x + 20, 144 + j * 134, 200, 116, { fill: '#FFFFFF', stroke: 0, align: 'center' })
      })
    })
  }),

  template('swot', 'SWOT 分析', '从内外两个角度看优势与风险', add => {
    const quadrants = [
      { title: 'S   优势', tone: mint, prompt: '我最擅长什么？' },
      { title: 'W   劣势', tone: amber, prompt: '还缺少哪些能力？' },
      { title: 'O   机会', tone: blue, prompt: '有哪些新的可能？' },
      { title: 'T   威胁', tone: lilac, prompt: '哪些变化会带来风险？' },
    ]
    quadrants.forEach(({ title, tone, prompt }, i) => {
      const x = (i % 2) * 346
      const y = Math.floor(i / 2) * 202
      add('frame', title, x, y, 328, 184, { ...tone, size: 22, stroke: 0, bold: true })
      add('round', prompt, x + 18, y + 64, 292, 102, { fill: '#FFFFFF', ink: tone.ink, stroke: 0 })
    })
  }),

  template('story', '故事板', '用三幅画讲一个小故事', add => {
    add('text', '一颗种子的旅行', 0, 0, 756, 60, heading)
    const scenes = [
      { title: '01    落地', caption: '风把种子送进泥土。', icon: '🌰', tone: amber },
      { title: '02    发芽', caption: '一场春雨唤醒了它。', icon: '🌱', tone: mint },
      { title: '03    开花', caption: '它终于见到了太阳。', icon: '🌻', tone: blue },
    ]
    scenes.forEach(({ title, caption, icon, tone }, i) => {
      const x = i * 258
      add('round', '', x, 82, 240, 188, { ...tone, stroke: 0 })
      add('emoji', icon, x + 50, 94, 140, 126, { align: 'center', size: 82 })
      add('pen', '', x + 48, 222, 144, 8, { color: tone.color, stroke: 4,
        points: [[0, 1], [0.3, 0], [0.7, 0.9], [1, 0.5]] })
      add('text', title, x, 288, 240, 50, { ...heading, size: 20, ink: tone.ink })
      add('text', caption, x, 334, 240, 46, { align: 'left', size: 16 })
    })
  }),

  template('travel', '旅行计划', '在表格中安排每日行程', add => {
    add('text', '海边的三天两夜', 0, 0, 450, 60, heading)
    add('round', '慢旅行', 602, 8, 116, 44, { ...mint, stroke: 0, bold: true })
    const rows = [
      ['日程', '上午', '下午', '夜晚'],
      ['第一天', '抵达小镇', '在海滩散步', '逛夜市'],
      ['第二天', '灯塔看日出', '坐船去小岛', '看星星'],
      ['第三天', '沿海骑行', '寄出明信片', '回家'],
    ]
    add('table', rows.map(row => row.join('\t')).join('\n'), 0, 88, 720, 288,
      { rows: 4, cols: 4, align: 'center', fill: '#F6FAFF', color: '#A9BFDE', size: 17, stroke: 1 })
    add('text', '行李提醒　　防晒霜、薄外套、相机和充电器', 0, 396, 720, 52, { align: 'left', ink: blue.ink, size: 16 })
  }),
]
