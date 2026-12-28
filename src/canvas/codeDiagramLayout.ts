import type { CanvasDocument, CanvasEdge, CanvasNode, Shape, Side } from '../../shared/board-types'
import { bounds, center, emptyBoard, type Box, type TextNode } from './boardModel'

export type SourceLine = { no: number; text: string; indent: number }
export type Direction = 'TD' | 'TB' | 'LR' | 'BT' | 'RL'

export function fail(line: number, reason: string): never {
  throw new Error('第 ' + line + ' 行，' + reason)
}

export function caption(text: string) {
  return text.trim().replace(/^"(.*)"$/, '$1').replace(/<br\s*\/?>|\\n/gi, '\n')
}

// 按全角和半角估计行宽，离线解析不依赖 DOM 或安装的字体。
export function textWidth(text: string) {
  let width = 0
  for (const c of text) width += c.charCodeAt(0) < 128 ? 10 : 17
  return width
}

function sizeNode(node: TextNode, line: number) {
  const { shape, text } = node
  const lengths = text.split('\n').map(textWidth)
  const width = Math.max(90, Math.min(320, Math.max(...lengths)))
  const lines = lengths.reduce((sum, w) => sum + Math.max(1, Math.ceil(w / width)), 0)
  const factor = shape === 'diamond' ? 2 : shape === 'component' ? 1.7 : (['ellipse', 'capsule', 'parallelogram', 'hexagon',
    'process', 'trapezoid'].includes(shape ?? '') ? 1.55 : 1)
  node.width = Math.ceil((width * factor + 36) / 2) * 2
  node.height = lines * 26 + (shape === 'diamond' ? 72 : shape === 'cylinder' ? 56 : 34)
  if (shape === 'actor') node.height += 30
  if (node.height > 10_000) fail(line, '节点文字过长，请拆分到多个节点。')
  if (shape === 'ellipse' && width <= 90 && lines === 1) node.width = node.height = 96
}

function palette(shape: Shape) {
  if (shape === 'diamond' || shape === 'hexagon') return { fill: '#FFF5D9', color: '#E9AD42' }
  if (shape === 'capsule' || shape === 'ellipse') return { fill: '#E6F8F1', color: '#41B58B' }
  if (shape === 'process' || shape === 'cylinder') return { fill: '#F3EFFE', color: '#9F82EB' }
  return { fill: '#EDF3FF', color: '#729AEE' }
}

type Group = { text: string; no: number; start: number; end: number; children: Group[]; direction?: Direction }
type LayerLink = { fromNode: string; toNode: string; edge: CanvasEdge }
type Note = { no: number; key: string; side: 'left' | 'right'; text: string }

type Content = Pick<CanvasDocument, 'nodes' | 'edges'>
export type Region = { frame: TextNode; doc: Content; box: Box; line: number }

// 先独立排版内部内容，再将整个分区作为外层的一个节点参与排版。
// 分区边界也包含回边折点、文字和标题，不会把相邻的图元包含进来。
export function region(frame: TextNode, doc: Content, line: number): Region {
  const labels = doc.edges.flatMap(({ control, label }) => {
    if (!control) return []
    const width = Math.min(240, textWidth(label ?? '') + 12)
    return [{ x: control.x - width / 2, y: control.y - 12, width, height: 24 }]
  })
  const box = bounds([...doc.nodes, ...labels])!
  frame.width = Math.max(frame.width, Math.ceil(box.width) + 48)
  frame.height += Math.ceil(box.height) + 12
  if (frame.width > 10_000 || frame.height > 10_000) fail(line, '分区过大，请拆为多个分区。')
  Object.assign(frame, { shape: 'frame', fill: 'transparent', stroke: 1, bold: true, color: '#91A8CA' })
  delete frame.ink
  return { frame, doc, box, line }
}

export function placeRegion({ frame, doc, box }: Region) {
  const dx = Math.round(frame.x + (frame.width - box.width) / 2 - box.x)
  const dy = Math.round(frame.y + frame.height - box.height - 24 - box.y)
  for (const node of doc.nodes) {
    node.x += dx
    node.y += dy
  }
  for (const edge of doc.edges) {
    if (edge.control) edge.control = { x: edge.control.x + dx, y: edge.control.y + dy }
  }
}

// 用户提供的名称只在本次解析中查表。文档内标识独立生成，允许重名、中文和标点。
export class Diagram {
  readonly doc = emptyBoard()
  readonly names = new Map<string, TextNode>()
  private readonly groups: Group[] = []
  private readonly open: Group[] = []
  private readonly notes: Note[] = []
  line = 1

  readNote(lines: SourceLine[], index: number) {
    const { text, no } = lines[index]
    const note = text.match(/^note\s+(left|right)\s+of\s+("[^"]+"|[\p{L}\p{N}_.-]+)(?:\s*:\s*(.+))?$/iu)
    if (!note) return
    const body: string[] = []
    if (note[3]) body.push(caption(note[3]))
    else {
      while (++index < lines.length && !/^end\s*note$/i.test(lines[index].text)) body.push(caption(lines[index].text))
      if (index === lines.length) fail(no, '多行注释缺少 end note。')
    }
    if (!body.length) fail(no, '请填写注释内容。')
    this.notes.push({ no, key: caption(note[2]), side: note[1].toLowerCase() === 'left' ? 'left' : 'right', text: body.join('\n') })
    return index
  }

  // 把注释的占位计入目标的外框。分区、层次与回边排好后恢复原尺寸，再放置真实的注释和连线。
  private reserveNotes() {
    const groups = new Map<TextNode, { width: number; height: number; left: TextNode[]; right: TextNode[] }>()
    for (const { key, text, no, side } of this.notes) {
      this.line = no
      const target = this.names.get(key)
      if (!target) fail(no, '找不到注释目标 ' + key + '。')
      const node = this.create(text, 'rect')
      Object.assign(node, { fill: '#FFF5D9', color: '#E9AD42', stroke: 1 })
      if (!groups.has(target)) groups.set(target, { width: target.width, height: target.height, left: [], right: [] })
      groups.get(target)![side].push(node)
      this.connect(target, node, { fromSide: side, toSide: side === 'left' ? 'right' : 'left',
        dash: 'dashed', line: 'straight', toEnd: 'none' })
    }
    const widthOf = (notes: TextNode[]) => Math.max(0, ...notes.map(note => note.width + 40))
    const heightOf = (notes: TextNode[]) => notes.reduce((total, note) => total + note.height + 12, -12)
    for (const [target, { left, right }] of groups) {
      target.width += widthOf(left) + widthOf(right)
      target.height = Math.max(target.height, heightOf(left), heightOf(right))
    }
    return () => {
      for (const [target, { width, height, left, right }] of groups) {
        const middle = center(target).y
        Object.assign(target, { width, height, x: target.x + widthOf(left), y: Math.round(middle - height / 2) })
        for (const notes of [left, right]) {
          let y = Math.round(middle - heightOf(notes) / 2)
          for (const note of notes) {
            note.x = notes === left ? target.x - 40 - note.width : target.x + width + 40
            note.y = y
            y += note.height + 12
          }
        }
      }
    }
  }

  openGroup(text: string) {
    if (this.open.length >= 16) fail(this.line, '分组最多嵌套 16 层。')
    const group = { text, no: this.line, start: this.doc.nodes.length, end: 0, children: [] }
    const siblings = this.open.at(-1)?.children ?? this.groups
    siblings.push(group)
    this.open.push(group)
  }

  groupDirection(direction: Direction) {
    const group = this.open.at(-1)
    if (!group) fail(this.line, '请在子图中设置 direction。')
    group.direction = direction
  }

  closeGroup() {
    const group = this.open.pop()
    if (!group) fail(this.line, '没有需要结束的分组。')
    group.end = this.doc.nodes.length
    if (group.start === group.end) fail(group.no, '分组中需要至少一个新节点。')
  }

  create(text: string, shape: Shape = 'round'): TextNode {
    if (this.doc.nodes.length >= 500) fail(this.line, '图元过多，请拆成较小的图。')
    const node: TextNode = { type: 'text', id: 'n' + this.doc.nodes.length, shape, text,
      x: 0, y: 0, width: 1, height: 1 }
    if (shape !== 'anchor' && shape !== 'pen') {
      node.size = 16
      if (shape === 'text' || shape === 'frame') node.fill = 'transparent'
      else Object.assign(node, { ink: '#20324E', ...palette(shape) })
      sizeNode(node, this.line)
    }
    this.doc.nodes.push(node)
    return node
  }

  label(text: string) {
    const node = this.create(text, 'text')
    node.height -= 24
    return node
  }

  rule(x1: number, y1: number, x2: number, y2: number, style: Partial<CanvasEdge>) {
    const anchor = (x: number, y: number) => Object.assign(this.create('', 'anchor'), {
      x: Math.round(x), y: Math.round(y),
    })
    this.connect(anchor(x1, y1), anchor(x2, y2), { line: 'straight', toEnd: 'none', ...style })
  }

  named(key: string, text?: string, shape: Shape = 'round') {
    let node = this.names.get(key)
    if (!node) {
      node = this.create(text ?? key, shape)
      this.names.set(key, node)
    } else if (text !== undefined) {
      if (node.rows) fail(this.line, '此类已有成员，请在原有声明中补充内容。')
      Object.assign(node, { text, shape, ...palette(shape) })
      if (shape === 'text') {
        node.fill = 'transparent'
        delete node.color
        delete node.ink
      }
      sizeNode(node, this.line)
    }
    return node
  }

  connect(from: TextNode, to: TextNode, style: Partial<CanvasEdge> = {}) {
    const { edges } = this.doc
    if (edges.length >= 500) fail(this.line, '连线过多，请拆成较小的图。')
    if (from === to) fail(this.line, '暂不支持连到自身，请增加一个中间节点。')
    edges.push({ id: 'e' + edges.length, fromNode: from.id, toNode: to.id, color: '#647B9D', ...style })
  }

  // 与图形库的执行者生命线一致。先预留图标和名字的整体位置，再把二者拆成一组原生图元。
  finish() {
    const actors = this.doc.nodes.filter(n => n.shape === 'actor')
    for (const node of actors) {
      if (node.type !== 'text') continue
      const group = 'actor-' + node.id
      const label = this.label(node.text)
      Object.assign(label, { group, align: 'center', x: node.x, y: node.y + 54 })
      Object.assign(node, { group, x: node.x + node.width / 2 - 16, width: 32, height: 54, text: '' })
      for (const edge of this.doc.edges) {
        if (edge.fromNode === node.id && edge.fromSide === 'bottom') edge.fromNode = label.id
        if (edge.toNode === node.id && edge.toSide === 'bottom') edge.toNode = label.id
      }
    }
    return this.doc
  }

  layout(direction: Direction): CanvasDocument {
    const unclosed = this.open.at(-1)
    if (unclosed) fail(unclosed.no, '分组未结束，请补上 end 或 }。')
    if (!this.doc.nodes.length) fail(this.line, '请至少添加一个节点。')
    const end = this.doc.nodes.length
    const placeNotes = this.reserveNotes()
    this.layoutContents(0, end, this.groups, direction)
    placeNotes()
    return this.finish()
  }

  // 每个子图先自行排版，在父层仅占一个分区的位置。跨区连线只在计算层次时借用分区的
  // 标识，保存的起点和终点始终是原始图元。分区移动时只平移内部连线的折点。
  private layoutContents(start: number, end: number, groups: Group[], direction: Direction): Content {
    const items: CanvasNode[] = []
    const regions: Region[] = []
    for (const group of groups) {
      items.push(...this.doc.nodes.slice(start, group.start))
      this.line = group.no
      const frame = this.create(group.text, 'frame')
      const inner = this.layoutContents(group.start, group.end, group.children, group.direction ?? direction)
      regions.push(region(frame, inner, group.no))
      Object.assign(frame, { color: '#AAB9D0', dash: 'dashed' })
      items.push(frame)
      start = group.end
    }
    items.push(...this.doc.nodes.slice(start, end))
    const owners = new Map(items.map(n => [n.id, n.id]))
    for (const { frame, doc } of regions) for (const n of doc.nodes) owners.set(n.id, frame.id)
    const links: LayerLink[] = []
    for (const edge of this.doc.edges) {
      const fromNode = owners.get(edge.fromNode), toNode = owners.get(edge.toNode)
      if (fromNode && toNode && fromNode !== toNode) links.push({ fromNode, toNode, edge })
    }
    layoutLayer(items, links, direction)
    for (const child of regions) placeRegion(child)
    return { nodes: [...items, ...regions.flatMap(r => r.doc.nodes)],
      edges: [...links.map(l => l.edge), ...regions.flatMap(r => r.doc.edges)] }
  }
}

function layoutLayer(nodes: CanvasNode[], links: LayerLink[], direction: Direction) {
  const ranks = rankNodes(nodes, links)
  const layers = new Map<number, typeof nodes>()
  for (const node of nodes) {
    const rank = ranks.get(node.id)!
    if (!layers.has(rank)) layers.set(rank, [])
    layers.get(rank)!.push(node)
  }
  const horizontal = direction === 'LR' || direction === 'RL'
  const reverse = direction === 'RL' || direction === 'BT'
  const main = horizontal ? 'width' : 'height', cross = horizontal ? 'height' : 'width'
  const gap = horizontal ? Math.max(84, ...links.map(({ edge }) => Math.min(260, textWidth(edge.label ?? '') + 40))) : 76
  let advance = 0
  for (let i = 0; i < layers.size; i++) {
    const layer = layers.get(reverse ? layers.size - i - 1 : i)!
    const depth = Math.max(...layer.map(n => n[main]))
    let start = -(layer.reduce((sum, n) => sum + n[cross], 0) + (layer.length - 1) * 56) / 2
    for (const node of layer) {
      node[horizontal ? 'x' : 'y'] = advance + Math.round((depth - node[main]) / 2)
      node[horizontal ? 'y' : 'x'] = Math.round(start)
      start += node[cross] + 56
    }
    advance += depth + gap
  }
  const ports: Side[] = horizontal ? ['right', 'left'] : ['bottom', 'top']
  if (reverse) ports.reverse()
  const box = bounds(nodes)!
  const byId = new Map(nodes.map(n => [n.id, n]))
  let bypass = 0
  for (const { fromNode, toNode, edge } of links) {
    const diff = ranks.get(toNode)! - ranks.get(fromNode)!
    if (diff === 1) {
      edge.fromSide = ports[0]
      edge.toSide = ports[1]
      edge.line ??= 'curve'
    } else {
      // 回边和跨层连线绕到外侧，避免穿过居中的节点。
      const from = center(byId.get(fromNode)!), to = center(byId.get(toNode)!)
      const distance = 54 + bypass++ * 28
      edge.line = 'elbow'
      edge.fromSide = edge.toSide = horizontal ? 'bottom' : 'right'
      edge.control = horizontal ? { x: (from.x + to.x) / 2, y: box.y + box.height + distance }
        : { x: box.x + box.width + distance, y: (from.y + to.y) / 2 }
    }
  }
}

// 从没有入边的起点开始，深度优先识别回边。按拓扑序取最长路径，汇合点排在所有分支之后。
function rankNodes(nodes: CanvasNode[], edges: LayerLink[]) {
  const next = new Map(nodes.map(n => [n.id, [] as string[]]))
  const targets = new Set(edges.map(e => e.toNode))
  for (const edge of edges) next.get(edge.fromNode)!.push(edge.toNode)
  const seen = new Set<string>(), order: string[] = []
  function visit(id: string) {
    if (seen.has(id)) return
    seen.add(id)
    next.get(id)!.forEach(visit)
    order.push(id)
  }
  for (const n of nodes) if (!targets.has(n.id)) visit(n.id)
  for (const n of nodes) visit(n.id)
  const rank = new Map(nodes.map(n => [n.id, 0]))
  for (const id of order.reverse()) {
    seen.delete(id)
    for (const target of next.get(id)!) {
      if (seen.has(target)) rank.set(target, Math.max(rank.get(target)!, rank.get(id)! + 1))
    }
  }
  return rank
}
