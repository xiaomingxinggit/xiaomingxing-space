import type { CanvasDocument, CanvasNode, Point, TextRun } from '../../shared/board-types'
import { readCanvas } from '../../shared/canvas-format'
import { rotatedBox } from './boardGeometry'
import { bounds, center, emptyBoard, type Box } from './boardModel'
import { drawioConnection } from './drawioEdge'
import { drawioStyle } from './drawioStyle'
import { drawioVertex, outerLabel } from './drawioVertex'
import { mergeTable } from './drawioTable'
import { edgeGeometry } from './drawing'
import { captionLayout } from './edgeCaption'
import { tableBounds } from './tableBounds'

export type DrawioCell = Partial<Box> & {
  id: string; kind: 'layer' | 'vertex' | 'edge'; parent?: string; text?: string; style?: string
  hidden?: boolean; relative?: boolean; offset?: Point; runs?: TextRun[]; pageLink?: string
  source?: string; target?: string; sourcePoint?: Point; targetPoint?: Point; points?: Point[]
}

export type DrawioItem = {
  id: string; cell: DrawioCell; style: ReturnType<typeof drawioStyle>
  parent?: DrawioItem; children: DrawioItem[]; hidden?: boolean; group?: string; box: Box; node?: CanvasNode
}

const origin: Box = { x: 0, y: 0, width: 0, height: 0 }
const translate = (a: Point, b: Point) => ({ x: a.x + b.x, y: a.y + b.y })

function position(cell: DrawioCell, parent: Box, rotation?: string): Box {
  const { x = 0, y = 0, width = 0, height = 0, offset = origin } = cell
  if (width < 0 || height < 0 || width > 10000 || height > 10000) throw new Error('Draw.io 图元尺寸超出范围。')
  const box = {
    x: parent.x + (cell.relative ? x * parent.width + offset.x : x),
    y: parent.y + (cell.relative ? y * parent.height + offset.y : y),
    width, height,
  }
  if (cell.relative && rotation) {
    const pivot = center(parent), child = center(box)
    const angle = Number(rotation) * Math.PI / 180
    const dx = child.x - pivot.x, dy = child.y - pivot.y
    box.x = pivot.x + dx * Math.cos(angle) - dy * Math.sin(angle) - width / 2
    box.y = pivot.y + dx * Math.sin(angle) + dy * Math.cos(angle) - height / 2
  }
  return box
}

// draw.io 也用线形顶点表示分隔线，起止点在包围框两侧的中点。
function separator({ cell, box, style }: DrawioItem): DrawioCell {
  const vertical = style.direction === 'south' || style.direction === 'north'
  const reverse = style.direction === 'west' || style.direction === 'north'
  const flip = (vertical ? style.flipV : style.flipH) === '1'
  const angle = (Number(style.rotation ?? 0) + (vertical ? 90 : 0)) * Math.PI / 180
  const radius = (vertical ? box.height : box.width) * (reverse !== flip ? -0.5 : 0.5)
  if (!radius) throw new Error('Draw.io 分隔线缺少长度。')
  const end = (sign: number) => ({
    x: box.width / 2 + sign * radius * Math.cos(angle),
    y: box.height / 2 + sign * radius * Math.sin(angle),
  })
  return { ...cell, kind: 'edge', relative: false, offset: undefined, sourcePoint: end(-1), targetPoint: end(1) }
}

function convertPage(cells: DrawioCell[], prefix: string, frames: Map<string, string>) {
  const doc = emptyBoard()
  const byId = new Map<string, DrawioItem>()
  const terminals = new Set<string>()
  for (const cell of cells) {
    if (!cell.id || byId.has(cell.id)) throw new Error('Draw.io 图元 ID 缺失或重复。')
    if (cell.source) terminals.add(cell.source)
    if (cell.target) terminals.add(cell.target)
    byId.set(cell.id, { id: prefix + byId.size, cell, style: drawioStyle(cell.style), children: [], box: origin })
  }
  function lookup(id: string) {
    const item = byId.get(id)
    if (!item) throw new Error('Draw.io 引用了不存在的图元。')
    return item
  }
  // XML 按绘制顺序存储。先按父子关系计算绝对位置，再按原顺序绘制，避免递归或循环引用。
  const queue: DrawioItem[] = []
  for (const item of byId.values()) {
    if (!item.cell.parent) queue.push(item)
    else {
      item.parent = lookup(item.cell.parent)
      item.parent.children.push(item)
    }
  }
  for (const item of queue) {
    const { cell, style, parent, children, id } = item
    for (const child of children) queue.push(child)
    item.hidden = cell.hidden || parent?.hidden
    if (item.hidden) continue
    const base = parent?.box ?? origin
    item.box = base
    item.group = parent?.group
    if (parent?.cell.kind === 'edge') {
      if (cell.kind !== 'vertex' || children.length) throw new Error('Draw.io 连线标记内嵌套了暂不支持的图元。')
      continue
    }
    if (cell.kind === 'edge' && !cell.source && !cell.target && cell.points?.length) item.group ??= 'g' + id
    if (cell.kind !== 'vertex') continue
    item.box = position(cell, base, parent?.style.rotation)
    // 画板只有一层组合。最外层组合保留全部成员，空的组合容器本身无需再画一个矩形。
    if (style.shape === 'group' || children.length) item.group ??= 'g' + id
    if (style.shape === 'group' && !cell.text && !terminals.has(cell.id) && !cell.pageLink) continue
    if ((style.shape === 'line' || style.shape === 'tableLine') && !terminals.has(cell.id) && !cell.pageLink) {
      item.cell = separator(item)
      style.endArrow ??= 'none'
      continue
    }
    item.node = drawioVertex(item)
  }
  if (queue.length !== byId.size) throw new Error('Draw.io 包含循环嵌套的分组。')
  for (const item of byId.values()) if (item.style.shape === 'table') mergeTable(item, terminals)
  for (const item of byId.values()) {
    const { node, cell, hidden } = item
    if (cell.pageLink && !hidden) {
      const frame = frames.get(cell.pageLink)
      if (!frame || !node) throw new Error('Draw.io 跳转目标页面缺失或来源图元不支持关联。')
      node.linkTo = frame
    }
    if (node) {
      doc.nodes.push(node)
      const caption = outerLabel(item)
      if (caption) doc.nodes.push(caption)
    }
  }

  function anchor(point: Point, group?: string) {
    const node: CanvasNode = {
      id: 'a' + prefix + doc.nodes.length, shape: 'anchor', type: 'text', text: '', group,
      x: Math.round(point.x), y: Math.round(point.y), width: 1, height: 1,
    }
    doc.nodes.push(node)
    return node
  }
  // 标记由其所在的连线定位。分支可能先于主线出现在 XML 中，等依赖就绪后再计算分支。
  const ready = [...byId.values()].filter(item => item.cell.kind === 'edge' && !item.hidden)
  const pending = new Map<DrawioItem, DrawioItem[]>(), done = new Set<DrawioItem>()
  for (const item of ready) {
    const { cell, box, group } = item
    const source = cell.source ? lookup(cell.source) : undefined
    const target = cell.target ? lookup(cell.target) : undefined
    const dependency = [source?.parent, target?.parent].find(p => p && p.cell.kind === 'edge' && !p.hidden && !done.has(p))
    if (dependency) {
      const waiting = pending.get(dependency) ?? []
      waiting.push(item)
      pending.set(dependency, waiting)
      continue
    }
    done.add(item)
    for (const branch of pending.get(item) ?? []) ready.push(branch)
    pending.delete(item)
    if (source?.hidden || target?.hidden) {
      for (const child of item.children) child.hidden = true
      continue
    }
    const from = source?.node ?? (cell.sourcePoint && anchor(translate(box, cell.sourcePoint), group))
    const to = target?.node ?? (cell.targetPoint && anchor(translate(box, cell.targetPoint), group))
    if (!from || !to) throw new Error('Draw.io 连线缺少端点或引用了不支持的对象。')
    drawioConnection(doc, item, from, to, anchor)
    if (doc.edges.length > 500) throw new Error('Draw.io 连线超过 500 条，请拆分后导入。')
  }
  if (pending.size) throw new Error('Draw.io 连线标记存在循环引用。')
  return doc
}

function visible(node: CanvasNode) {
  if (node.shape === 'anchor' || node.opacity === 0) return false
  return (node.type === 'text' && node.text.trim()) || (node.stroke && node.strokeOpacity !== 0)
    || (node.fill !== 'transparent' && node.fillOpacity !== 0)
}

function pageBounds(doc: CanvasDocument) {
  const nodes = new Map(doc.nodes.map(n => [n.id, n]))
  const boxes = doc.nodes.map(n => n.tableTitle ? tableBounds(n) : rotatedBox(n))
  for (const edge of doc.edges) {
    const { points, label } = edgeGeometry(edge, nodes.get(edge.fromNode)!, nodes.get(edge.toNode)!)
    for (const p of points) boxes.push({ ...origin, ...p })
    if (edge.label) boxes.push(captionLayout(edge, label).box)
  }
  return bounds(boxes)!
}

export function drawioDocument(pages: { id?: string; name?: string; cells: DrawioCell[] }[]): CanvasDocument {
  const doc = emptyBoard()
  const frames = new Map<string, string>()
  for (const [index, { id }] of pages.entries()) {
    if (!id) continue
    if (frames.has(id)) throw new Error('Draw.io 页面 ID 重复。')
    frames.set(id, 'page' + index)
  }
  let left = 0
  for (const [index, { name, cells }] of pages.entries()) {
    const part = convertPage(cells, 'p' + index + '_', frames)
    if (!part.nodes.some(visible) && !part.edges.some(edge => edge.opacity !== 0)) continue
    if (pages.length > 1 || part.nodes.some(n => n.linkTo)) {
      const box = pageBounds(part)
      const delta = { x: left + 24 - Math.floor(box.x), y: 48 - Math.floor(box.y) }
      for (const node of part.nodes) Object.assign(node, translate(node, delta))
      for (const edge of part.edges) if (edge.control) edge.control = translate(edge.control, delta)
      const width = Math.max(160, Math.ceil(box.width) + 48), height = Math.ceil(box.height) + 72
      doc.nodes.push({ id: 'page' + index, type: 'text', shape: 'frame', text: name || '第 ' + (index + 1) + ' 页',
        x: left, y: 0, width, height, size: 16, fill: 'transparent', color: '#BBBFC4', squareCorners: true })
      left += width + 80
    }
    if (doc.nodes.length + part.nodes.length > 500) throw new Error('Draw.io 图元超过 500 个，请拆分后导入。')
    if (doc.edges.length + part.edges.length > 500) throw new Error('Draw.io 连线超过 500 条，请拆分后导入。')
    doc.nodes.push(...part.nodes)
    doc.edges.push(...part.edges)
  }
  if (!doc.nodes.length) throw new Error('Draw.io 文件没有可导入的可见内容。')
  const present = new Set(doc.nodes.map(n => n.id))
  if (doc.nodes.some(n => n.linkTo && !present.has(n.linkTo))) throw new Error('Draw.io 跳转的目标页面没有可见内容。')
  if (new Blob([JSON.stringify(doc), '\n']).size > 4 * 1024 * 1024) throw new Error('Draw.io 转换后超过 4 MB，请拆分后导入。')
  try {
    return readCanvas(doc, '')
  } catch {
    throw new Error('Draw.io 图元位置、尺寸或样式超出画板支持范围。')
  }
}
