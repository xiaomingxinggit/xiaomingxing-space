import type { CanvasDocument, CanvasEdge, CanvasNode, Point, Shape, Side } from '../../shared/board-types'

import { portOffset } from './shapes'
import { tableRange } from './tableSelection'

export type View = Point & { zoom: number }
export type Box = Point & { width: number; height: number }
export type TextNode = Extract<CanvasNode, { type: 'text' }>
type Endpoint = CanvasNode | Point

export const uid = () => crypto.randomUUID().replaceAll('-', '').slice(0, 16)
export const emptyBoard = (): CanvasDocument => ({ spaceBoard: 1, nodes: [], edges: [] })
export const clamp = (n: number, a: number, b: number) => Math.min(b, Math.max(a, n))
export const center = (b: Box) => ({ x: b.x + b.width / 2, y: b.y + b.height / 2 })
export const offset = (a: Point, b: Point) => ({ x: a.x - b.x, y: a.y - b.y })
export const contains = (b: Box, p: Point) => p.x >= b.x && p.x <= b.x + b.width && p.y >= b.y && p.y <= b.y + b.height
export const rectangle = (a: Point, b: Point): Box => ({
  x: Math.round(Math.min(a.x, b.x)), y: Math.round(Math.min(a.y, b.y)),
  width: Math.max(1, Math.round(Math.abs(a.x - b.x))), height: Math.max(1, Math.round(Math.abs(a.y - b.y))),
})
export const worldPoint = (v: View, p: Point) => ({ x: (p.x - v.x) / v.zoom, y: (p.y - v.y) / v.zoom })
export const screenPoint = (v: View, p: Point) => ({ x: p.x * v.zoom + v.x, y: p.y * v.zoom + v.y })

export function zoomAt(view: View, focus: Point, scale: number): View {
  const p = worldPoint(view, focus)
  const zoom = clamp(scale, Math.min(view.zoom, 0.05), 5)
  return { x: focus.x - p.x * zoom, y: focus.y - p.y * zoom, zoom }
}

export function bounds(nodes: Box[]): Box | undefined {
  if (!nodes.length) return
  let x = Infinity, y = Infinity, right = -Infinity, bottom = -Infinity
  for (const n of nodes) {
    x = Math.min(x, n.x)
    y = Math.min(y, n.y)
    right = Math.max(right, n.x + n.width)
    bottom = Math.max(bottom, n.y + n.height)
  }
  return { x, y, width: right - x, height: bottom - y }
}

export function viewFor(nodes: Box[], viewport: Point, max = 1): View {
  const box = bounds(nodes)
  if (!box) return { x: 0, y: 0, zoom: 1 }
  const mid = center(box)
  // 保持内容居中，并在左侧工具栏与最外侧端点之间留出可点击的空间。
  const margin = viewport.x > 740 ? 106 : nodes.some(n => 'shape' in n && n.shape === 'table') ? 80 : 66
  // 全览允许临时低于手动缩放的 5% 下限，确保相距很远的对象和伸出边框的标注仍在视口内。
  const zoom = Math.min(Math.max(1, viewport.x - 2 * margin) / box.width, Math.max(1, viewport.y - 185) / box.height, max)
  return { x: viewport.x / 2 - mid.x * zoom, y: viewport.y / 2 - mid.y * zoom, zoom }
}

const sizes: Partial<Record<Shape, [number, number]>> = {
  text: [220, 52], sticky: [180, 170], mind: [176, 60], frame: [490, 320],
  table: [390, 156], emoji: [82, 82], diamond: [168, 142],
  triangle: [166, 136], anchor: [1, 1],
}

export function createNode(shape: Shape, at: Point, text = ''): TextNode {
  const [width, height] = sizes[shape] ?? [164, 96]
  const base: TextNode = { id: uid(), type: 'text', shape, text, width, height,
    x: Math.round(at.x - width / 2), y: Math.round(at.y - height / 2) }
  if (shape === 'table') return { ...base, rows: 3, cols: 3, size: 15 }
  if (shape === 'emoji') return { ...base, size: 50, align: 'center' }
  if (shape === 'mind') return { ...base, fill: '#3370FF', ink: '#FFFFFF', color: '#3370FF', bold: true }
  return base
}

// 旧批注只在显示、检索和导出时按便签读取，原文件中的正文和回复保持分开。
export const displayShape = (n: CanvasNode) => n.shape === 'comment' ? 'sticky' : n.shape
export function nodeText(n: CanvasNode) {
  if (n.type === 'file') return n.file.split('/').at(-1) ?? ''
  return n.replies?.length ? [n.text, ...n.replies].join('\n') : n.text
}

export { tableCell, tableRange } from './tableSelection'

export function tableCells(n: CanvasNode) {
  const lines = nodeText(n).split(/\r\n?|\n/)
  return Array.from({ length: n.rows ?? 3 }, (_, i) => {
    const cells = lines[i]?.split('\t')
    return Array.from({ length: n.cols ?? 3 }, (_, j) => cells?.[j] ?? '')
  })
}

// 行高和列宽保存上次调整时的相对比例。整框缩放仍只需修改节点宽高，旧表格缺省均分。
function tableStops(size: number, count: number, tracks?: number[]) {
  const total = tracks?.reduce((sum, value) => sum + value, 0) ?? count
  let offset = 0
  const stops = [0]
  for (let i = 0; i < count - 1; i++) {
    offset += tracks?.[i] ?? 1
    stops.push(size * offset / total)
  }
  return [...stops, size]
}

export function tableLayout(node: CanvasNode) {
  return { x: tableStops(node.width, node.cols ?? 3, node.colWidths), y: tableStops(node.height, node.rows ?? 3, node.rowHeights) }
}

export function tableBox({ x, y }: ReturnType<typeof tableLayout>, row: number, col: number, rowSpan = 1, colSpan = 1): Box {
  return { x: x[col], y: y[row], width: x[col + colSpan] - x[col], height: y[row + rowSpan] - y[row] }
}

export function tableEditorBox(node: CanvasNode, row: number, col: number): Box {
  const range = tableRange(node, row + ',' + col)
  if (!range) return node
  const { top, bottom, left, right } = range
  const box = tableBox(tableLayout(node), top, left, bottom - top + 1, right - left + 1)
  const mid = center(node)
  const delta = transformVector(node, offset(center(box), { x: node.width / 2, y: node.height / 2 }))
  return { ...box, x: mid.x + delta.x - box.width / 2, y: mid.y + delta.y - box.height / 2 }
}

export function penStroke(points: Point[], color: string, stroke: number): TextNode {
  const rect = bounds(points.map(p => ({ x: Math.round(p.x), y: Math.round(p.y), width: 0, height: 0 })))!
  const width = Math.max(1, rect.width), height = Math.max(1, rect.height)
  const relative = (v: number, start: number, range: number) =>
    clamp(Math.round((v - start) * 10000 / range) / 10000, 0, 1)
  return { ...createNode('pen', points[0]), ...rect, width, height, color, stroke,
    points: points.map(p => [relative(p.x, rect.x, width), relative(p.y, rect.y, height)]) }
}

export function penStrokes(points: Point[], style: Pick<CanvasNode, 'color' | 'stroke' | 'highlighter' | 'opacity'> = {}) {
  const { color = '#1F2329', stroke = 3, highlighter, opacity } = style
  const strokes: TextNode[] = []
  if (!points.length) return strokes
  const limit = 10_000
  let part = [points[0]]
  let left = Math.round(points[0].x), right = left, top = Math.round(points[0].y), bottom = top
  const draw = () => strokes.push({ ...penStroke(part, color, stroke), highlighter, opacity })
  // 文件限制每个图元的宽高。相邻段共用端点，两次采样就已超限时沿直线补点。
  for (let i = 1; i < points.length; i++) {
    const ax = Math.round(points[i - 1].x), ay = Math.round(points[i - 1].y)
    const dx = Math.round(points[i].x) - ax, dy = Math.round(points[i].y) - ay
    const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / limit))
    for (let j = 1; j <= steps; j++) {
      const p = j === steps ? points[i] : { x: Math.round(ax + dx * j / steps), y: Math.round(ay + dy * j / steps) }
      const x = Math.round(p.x), y = Math.round(p.y)
      if (x - left > limit || right - x > limit || y - top > limit || bottom - y > limit) {
        draw()
        const joint = part.at(-1)!
        part = [joint]
        left = right = Math.round(joint.x)
        top = bottom = Math.round(joint.y)
      }
      part.push(p)
      left = Math.min(left, x)
      right = Math.max(right, x)
      top = Math.min(top, y)
      bottom = Math.max(bottom, y)
    }
  }
  draw()
  return strokes
}

// 泳道可旋转或翻转。只包含完全落在内部的对象，避免移动泳道时连带移动旁边的图形。
export function insideLane(lane: CanvasNode, item: CanvasNode) {
  if (lane.id === item.id) return false
  const radians = ((item.angle ?? 0) - (lane.angle ?? 0)) * Math.PI / 180
  const cos = Math.abs(Math.cos(radians)), sin = Math.abs(Math.sin(radians))
  const offset = localPoint(lane, center(item))
  return 2 * Math.abs(offset.x) + item.width * cos + item.height * sin <= lane.width + 1e-5
    && 2 * Math.abs(offset.y) + item.height * cos + item.width * sin <= lane.height + 1e-5
}

const isContainer = (n: CanvasNode) => n.shape === 'frame' || !!n.swimlane

export function frameContents(nodes: CanvasNode[], selected: string[]) {
  const ids = new Set(selected)
  if (!nodes.some(n => ids.has(n.id) && isContainer(n))) return [...ids]
  return frameMembership(nodes)(selected)
}

// 批量对齐时所有分区共用同一份归属，避免每个分区重新扫描整张画板。
export function frameMembership(nodes: CanvasNode[]) {
  const frames = nodes.filter(isContainer)
  const layer = new Map(nodes.map((n, i) => [n, i]))
  const inside = (f: CanvasNode, n: CanvasNode) => f.swimlane ? insideLane(f, n)
    : contains(f, n) && contains(f, { x: n.x + n.width, y: n.y + n.height })
  // 分区与副本可能重叠。先归入内层分区，同级重叠时选图层中紧邻图形下方的容器。
  // 直接从文件顺序推断，重开后复制、剪切、移动和删除沿用同一归属。
  const children = new Map<string, string[]>()
  for (const n of nodes) {
    let owner: CanvasNode | undefined
    for (const f of frames) {
      if (f === n || !inside(f, n) || (isContainer(n) && inside(n, f))) continue
      if (owner && inside(owner, f) !== inside(f, owner)) {
        if (inside(owner, f)) owner = f
      } else if (!owner || layer.get(f)! < layer.get(n)!) owner = f
    }
    if (!owner) continue
    const list = children.get(owner.id) ?? []
    list.push(n.id)
    children.set(owner.id, list)
  }
  return (selected: string[]) => {
    const ids = new Set(selected)
    for (const id of ids) for (const child of children.get(id) ?? []) ids.add(child)
    return [...ids]
  }
}

export type BoardItem = {
  id: string; group?: string; locked?: boolean; nodes: CanvasNode[]; edge?: CanvasEdge
}

// 组合只存于节点。自由线的两个锚点共用组号，在选区、筛选和命令中只计一项。
export function boardItems(doc: CanvasDocument) {
  const items: BoardItem[] = []
  const byId = new Map(doc.nodes.map(n => [n.id, n]))
  for (const n of doc.nodes) {
    if (n.shape !== 'anchor') items.push({ id: n.id, group: n.group, locked: n.locked, nodes: [n] })
  }
  for (const edge of doc.edges) {
    const a = byId.get(edge.fromNode), b = byId.get(edge.toNode)
    if (!a || !b || edge.mind) continue
    const group = a.group === b.group ? a.group : undefined
    const nodes = [a, b].filter(n => n.shape === 'anchor')
    // 时序图生命线已有一个和标题同组的端点。保留它，但不让普通吸附线参与新组合。
    if (nodes.length === 2 || (nodes.length === 1 && group)) {
      items.push({ id: edge.id, group, edge, nodes, locked: edge.locked || nodes.some(n => n.locked) })
    }
  }
  return items
}

// 移动和复制都需要选中线的锚点，不应把线所吸附的图形纳入选区。
export function withLineAnchors(doc: CanvasDocument, selected: string[], includeLocked = false) {
  const ids = new Set(selected)
  const ends = new Set<string>()
  for (const edge of doc.edges) {
    if (!ids.has(edge.id) || (!includeLocked && edge.locked)) continue
    if (!ids.has(edge.fromNode)) ends.add(edge.fromNode)
    if (!ids.has(edge.toNode)) ends.add(edge.toNode)
  }
  if (ends.size) for (const n of doc.nodes) if (n.shape === 'anchor' && ends.has(n.id)) ids.add(n.id)
  return ids
}

// 一条锁定的分支不能在批量移动、剪切或删除时被绕过。普通连线不传播这种结构锁。
export function protectedMind(doc: CanvasDocument) {
  const protectedIds = new Set<string>()
  const groups = new Set(doc.nodes.filter(n => n.locked && n.group).map(n => n.group))
  const locked = new Set<string>()
  for (const n of doc.nodes) if (n.shape === 'mind' && (n.locked || groups.has(n.group))) locked.add(n.id)
  for (const e of doc.edges) if (e.locked) { locked.add(e.fromNode); locked.add(e.toNode) }
  if (!locked.size) return protectedIds
  const graph = new Map<string, string[]>()
  function pair(from: string, to: string) {
    const list = graph.get(from) ?? []
    list.push(to)
    graph.set(from, list)
  }
  for (const e of doc.edges) if (e.mind) {
    pair(e.fromNode, e.toNode)
    pair(e.toNode, e.fromNode)
  }
  for (const id of locked) if (graph.has(id)) protectedIds.add(id)
  for (const id of protectedIds) for (const neighbor of graph.get(id) ?? []) protectedIds.add(neighbor)
  for (const e of doc.edges) if (e.mind && protectedIds.has(e.fromNode)) protectedIds.add(e.id)
  return protectedIds
}

export function moveSelection(doc: CanvasDocument, selected: string[], delta: Point): CanvasDocument {
  const dx = Math.round(delta.x), dy = Math.round(delta.y)
  if (!dx && !dy) return doc
  const ids = withLineAnchors(doc, selected)
  if (doc.edges.some(e => e.mind)) for (const id of protectedMind(doc)) ids.delete(id)
  const moved = new Set<string>()
  const nodes = doc.nodes.map(n => {
    if (n.locked || !ids.has(n.id)) return n
    moved.add(n.id)
    return { ...n, x: n.x + dx, y: n.y + dy }
  })
  if (!moved.size) return doc
  const edges = doc.edges.map(e => e.control && moved.has(e.fromNode) && moved.has(e.toNode)
    ? { ...e, control: { x: e.control.x + dx, y: e.control.y + dy } } : e)
  return { ...doc, nodes, edges }
}

// 从当前视口中心向两侧查找最近的纵向空位，整批插入时保持文件之间的相对位置。
export function placeBlock(nodes: CanvasNode[], existing: CanvasNode[]): CanvasNode[] {
  const box = bounds(nodes)
  if (!box) return nodes
  const gap = 24
  const rows = existing.filter(n => n.shape !== 'anchor' && n.shape !== 'frame'
    && n.x < box.x + box.width + gap && n.x + n.width + gap > box.x).sort((a, b) => a.y - b.y)
  let below = box.y
  for (const n of rows) {
    if (n.y >= below + box.height + gap) break
    below = Math.max(below, n.y + n.height + gap)
  }
  if (below === box.y) return nodes
  let above = box.y
  for (const n of rows.sort((a, b) => b.y + b.height - a.y - a.height)) {
    if (n.y + n.height + gap <= above) break
    above = Math.min(above, n.y - gap - box.height)
  }
  const dy = below - box.y <= box.y - above ? below - box.y : above - box.y
  return nodes.map(n => ({ ...n, y: n.y + dy }))
}

const normal: Record<Side, Point> = {
  top: { x: 0, y: -1 }, right: { x: 1, y: 0 }, bottom: { x: 0, y: 1 }, left: { x: -1, y: 0 },
}

function transformVector(node: CanvasNode, vector: Point): Point {
  const x = node.flipX ? -vector.x : vector.x, y = node.flipY ? -vector.y : vector.y
  if (!node.angle) return { x, y }
  const radians = node.angle * Math.PI / 180
  const cos = Math.cos(radians), sin = Math.sin(radians)
  return { x: x * cos - y * sin, y: x * sin + y * cos }
}

export function direction(node: CanvasNode, side: Side) {
  return transformVector(node, normal[side])
}

export function endpoint(node: CanvasNode, side: Side, gap = 0): Point {
  const p = center(node)
  if (node.shape === 'anchor') return p
  const offset = portOffset(node.shape, side, node.adjust, node.figureVersion)
  const delta = transformVector(node, {
    x: offset.x * node.width + normal[side].x * gap, y: offset.y * node.height + normal[side].y * gap,
  })
  return { x: p.x + delta.x, y: p.y + delta.y }
}

export function cutSelection(doc: CanvasDocument, selected: string[]): CanvasDocument {
  const ids = new Set(selected)
  const edges = doc.edges.filter(e => !ids.has(e.id) && !ids.has(e.fromNode) && !ids.has(e.toNode))
  const used = new Set(edges.flatMap(e => [e.fromNode, e.toNode]))
  const kept = doc.nodes.filter(n => !ids.has(n.id) && (n.shape !== 'anchor' || used.has(n.id)))
  const remaining = new Set(kept.map(n => n.id))
  return { ...doc, edges, nodes: kept.map(n => n.linkTo && !remaining.has(n.linkTo) ? { ...n, linkTo: undefined } : n) }
}

// 复制和导出共用选区边界。单独选线时只带走端点，不带走未选中的图形和附件。
export function selectionContent(doc: CanvasDocument, selected: string[]): CanvasDocument {
  const picked = new Set(selected)
  const ids = withLineAnchors(doc, selected, true)
  const byId = new Map(doc.nodes.map(n => [n.id, n]))
  const nodes = doc.nodes.filter(n => ids.has(n.id))
  function connect(node: CanvasNode, side: Side, gap?: number) {
    if (ids.has(node.id)) return node.id
    const { x, y } = endpoint(node, side, gap)
    const id = uid()
    nodes.push({ id, type: 'text', shape: 'anchor', text: '', x: x - 0.5, y: y - 0.5, width: 1, height: 1,
      angle: node.angle, flipX: node.flipX, flipY: node.flipY })
    return id
  }
  const edges = doc.edges.flatMap(edge => {
    // 选中线补入的辅助端点不能把共用锚点的其他线带进来。
    if (!picked.has(edge.id) && !(picked.has(edge.fromNode) && picked.has(edge.toNode))) return []
    if (ids.has(edge.fromNode) && ids.has(edge.toNode)) return [edge]
    const a = byId.get(edge.fromNode), b = byId.get(edge.toNode)
    if (!a || !b) return []
    const fromSide = edge.fromSide ?? nearSide(a, center(b))
    const toSide = edge.toSide ?? nearSide(b, center(a))
    return [{ ...edge, fromSide, toSide, fromNode: connect(a, fromSide, edge.gap), toNode: connect(b, toSide, edge.gap),
      ...(edge.mind && { line: edge.line ?? 'curve', toEnd: edge.toEnd ?? 'none' }), mind: undefined }]
  })
  // 容器可能只框住自由线的一端。只复制有线使用的锚点。
  const used = new Set(edges.flatMap(e => [e.fromNode, e.toNode]))
  return { spaceBoard: 1, nodes: nodes.filter(n => n.shape !== 'anchor' || used.has(n.id)), edges }
}

// 拷贝独立连线时，锚点只负责定位，选中线本身才可继续拖动或编辑端点。
export function pastedSelection(part: CanvasDocument) {
  const anchors = new Set(part.nodes.filter(n => n.shape === 'anchor').map(n => n.id))
  const items = part.nodes.filter(n => !anchors.has(n.id)).map(n => n.id)
  for (const edge of part.edges) {
    if (anchors.has(edge.fromNode) || anchors.has(edge.toNode)) items.push(edge.id)
  }
  return items
}

// 放置整份副本时连同锁定内容平移。后续编辑仍由 moveSelection 检查锁定状态。
export function translateCopy(part: CanvasDocument, delta: Point): CanvasDocument {
  const dx = Math.round(delta.x), dy = Math.round(delta.y)
  if (!dx && !dy) return part
  const nodes = part.nodes.map(n => ({ ...n, x: n.x + dx, y: n.y + dy }))
  const edges = part.edges.map(e => e.control
    ? { ...e, control: { x: e.control.x + dx, y: e.control.y + dy } } : e)
  return { ...part, nodes, edges }
}

export function copySelection(doc: CanvasDocument, selected: string[], delta: Point): CanvasDocument {
  const part = selectionContent(doc, selected)
  if (part.nodes.length > 1 && part.nodes.every(n => n.shape === 'mind')) {
    // 同级的先后由导图连线决定。复制后外部入边被移除，在此之前保存分支次序。
    const together = new Set(part.nodes.map(n => n.id))
    const order = new Map(doc.edges.filter(e => e.mind && !together.has(e.fromNode) && together.has(e.toNode))
      .map((edge, i) => [edge.toNode, i]))
    const roots = part.nodes.filter(n => order.has(n.id)).sort((a,b) => order.get(a.id)! - order.get(b.id)!)
    let index = 0
    part.nodes = part.nodes.map(n => order.has(n.id) ? roots[index++] : n)
  }
  // 直接选中后加的分区时，副本先放外框再放其内容。整图复制仍保留原图层顺序。
  const frame = part.nodes.findIndex(n => n.id === selected[0] && isContainer(n))
  if (frame > 0) part.nodes.unshift(...part.nodes.splice(frame, 1))
  const ids = new Map(part.nodes.map(n => [n.id, uid()]))
  // 穿透复制单个成员后不保留空组，否则独立的导图主题仍无法拖入其他分支。
  // 按可选对象统计，一条自由线的两个锚点只算一个成员。
  const groups = new Map<string, string>()
  const seen = new Set<string>()
  if (part.nodes.some(n => n.group)) for (const { group } of boardItems(part)) {
    if (!group || groups.has(group)) continue
    if (seen.has(group)) groups.set(group, uid())
    else seen.add(group)
  }
  // 从图形上拆下的临时锚点须落在整数坐标，控制点则允许小数。
  const nodes = part.nodes.map(n => ({ ...n, id: ids.get(n.id)!, x: Math.round(n.x), y: Math.round(n.y),
    ...(n.group && { group: groups.get(n.group) }), ...(n.linkTo && { linkTo: ids.get(n.linkTo) }) }))
  const edges = part.edges.map(e => ({ ...e, id: uid(), fromNode: ids.get(e.fromNode)!, toNode: ids.get(e.toNode)!,
    ...(e.control && { control: { ...e.control } }) }))
  return translateCopy({ spaceBoard: 1, nodes, edges }, delta)
}

export function localPoint(n: CanvasNode, p: Point): Point {
  const { x, y } = offset(p, center(n))
  const angle = -(n.angle ?? 0) * Math.PI / 180
  return { x: (x * Math.cos(angle) - y * Math.sin(angle)) * (n.flipX ? -1 : 1),
    y: (x * Math.sin(angle) + y * Math.cos(angle)) * (n.flipY ? -1 : 1) }
}

export function nearSide(n: CanvasNode, p: Point): Side {
  const d = localPoint(n, p)
  if (Math.abs(d.x / n.width) >= Math.abs(d.y / n.height)) return d.x > 0 ? 'right' : 'left'
  return d.y > 0 ? 'bottom' : 'top'
}

export function lineTo(doc: CanvasDocument, from: Endpoint, to: Endpoint, start?: Side, end?: Side): CanvasDocument {
  const a = 'id' in from ? from : createNode('anchor', from)
  const b = 'id' in to ? to : createNode('anchor', to)
  if (a.id === b.id) return doc
  const nodes = [...doc.nodes]
  if (!('id' in from)) nodes.push(a)
  if (!('id' in to)) nodes.push(b)
  return { ...doc, nodes, edges: [...doc.edges, { id: uid(), fromNode: a.id, toNode: b.id,
    fromSide: start ?? nearSide(a, center(b)), toSide: end ?? nearSide(b, center(a)) }] }
}

export function addMind(doc: CanvasDocument, node: CanvasNode, sibling: boolean): CanvasDocument {
  const incoming = doc.edges.find(e => e.mind && e.toNode === node.id)
  const parent = (sibling && incoming && doc.nodes.find(n => n.id === incoming.fromNode)) || node
  const left = incoming?.fromSide === 'left'
  const child = { ...createNode('mind', center(node), '子主题'), fill: '#ECF2FF', ink: '#245BDB', bold: false }
  if (parent !== node) {
    child.x = node.x
    child.y = node.y + node.height + 24
    child.width = node.width
  } else {
    child.x = left ? parent.x - 72 - child.width : parent.x + parent.width + 72
  }
  return { ...doc, nodes: [...doc.nodes, ...placeBlock([child], doc.nodes)], edges: [...doc.edges,
    { id: uid(), fromNode: parent.id, toNode: child.id, fromSide: left ? 'left' : 'right', toSide: left ? 'right' : 'left',
      mind: true, line: 'curve', toEnd: 'none' }] }
}
