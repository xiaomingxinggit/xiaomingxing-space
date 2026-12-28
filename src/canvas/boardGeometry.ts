import { limitFigureTip } from './figureGeometry'
import type { CanvasDocument, CanvasNode, Point } from '../../shared/board-types'
import { carrySwimlanes, scaledNodeSize, updateSwimlane } from './swimlane'
import { boardItems, bounds, center, clamp, contains, cutSelection, localPoint, rectangle, type Box } from './boardModel'

export type Guide = { axis: 'x' | 'y'; position: number; start: number; end: number }

export function rotatedBox(node: CanvasNode): Box {
  if (!node.angle) return node
  const r = node.angle * Math.PI / 180
  const cos = Math.abs(Math.cos(r)), sin = Math.abs(Math.sin(r))
  const width = Math.round((node.width * cos + node.height * sin) * 100) / 100
  const height = Math.round((node.height * cos + node.width * sin) * 100) / 100
  return { x: node.x + (node.width - width) / 2, y: node.y + (node.height - height) / 2, width, height }
}

// 只检查与浮条水平相交的内容。按上下边界分别扫描，优先就近避开其他节点。
export function formatPosition(box: Box, obstacles: Box[], bar: Pick<Box, 'width' | 'height'>, viewport: Point): Point {
  const small = viewport.x <= 740
  const half = bar.width / 2
  const x = small ? viewport.x / 2 : clamp(center(box).x, half + 86, viewport.x - half - 12)
  const top = small ? 61 : 76
  const bottom = Math.max(top, viewport.y - 70 - bar.height)
  const above = box.y - bar.height - 29
  const below = box.y + box.height + 34
  if (small) return { x, y: top <= above || below > bottom ? top : bottom }
  const occupied = obstacles.filter(n => n.x < x + half + 8 && n.x + n.width > x - half - 8
    && n.y < viewport.y && n.y + n.height > 0)
  let up = Math.min(above, bottom)
  let down = Math.max(below, top)
  for (const n of occupied.sort((a, b) => b.y + b.height - a.y - a.height)) {
    if (n.y + n.height + 8 <= up) break
    up = Math.min(up, n.y - bar.height - 8)
  }
  for (const n of occupied.sort((a, b) => a.y - b.y)) {
    if (n.y - 8 >= down + bar.height) break
    down = Math.max(down, n.y + n.height + 8)
  }
  if (center(box).y < viewport.y / 2 && down <= bottom && down - below <= above - up + 8) return { x, y: down }
  if (up >= top && (down > bottom || above - up <= down - below + 8)) return { x, y: up }
  if (down <= bottom) return { x, y: down }
  return { x, y: above >= top ? top : below <= bottom ? bottom : top }
}

export function boxSelection(doc: CanvasDocument, box: Box, precise: boolean) {
  const picked = doc.nodes.filter(n => {
    if (n.shape === 'anchor' || n.locked) return false
    const b = rotatedBox(n)
    if (precise || n.shape === 'frame' || n.swimlane) return contains(box, b) && contains(box, { x: b.x + b.width, y: b.y + b.height })
    return b.x + b.width >= box.x && b.x <= box.x + box.width
      && b.y + b.height >= box.y && b.y <= box.y + box.height
  })
  const anchors = new Set(doc.nodes.filter(n => n.shape === 'anchor' && contains(box, center(n))).map(n => n.id))
  return [...picked.map(n => n.id), ...doc.edges.filter(e => !e.locked && anchors.has(e.fromNode) && anchors.has(e.toNode)).map(e => e.id)]
}

export function axisDelta(d: Point) {
  return Math.abs(d.x) >= Math.abs(d.y) ? { x: d.x, y: 0 } : { x: 0, y: d.y }
}

export function dragBox(start: Point, end: Point, ratio?: number) {
  let width = Math.abs(end.x - start.x), height = Math.abs(end.y - start.y)
  if (ratio) {
    width = Math.max(width, height * ratio)
    height = width / ratio
  }
  const k = Math.min(1, 10000 / Math.max(1, width, height))
  return rectangle(start, { x: start.x + (end.x < start.x ? -1 : 1) * width * k,
    y: start.y + (end.y < start.y ? -1 : 1) * height * k })
}

export function resizeBox(box: Box, corner: string, delta: Point, ratio: boolean, angle = 0): Box {
  const r = angle * Math.PI / 180
  const cos = Math.cos(r), sin = Math.sin(r)
  const dx = (delta.x * cos + delta.y * sin) * (corner.includes('w') ? -1 : 1)
  const dy = (delta.y * cos - delta.x * sin) * (corner.includes('n') ? -1 : 1)
  const horiz = /[ew]/.test(corner), vert = /[ns]/.test(corner)
  let width = horiz ? clamp(Math.round(box.width + dx), 12, 10000) : box.width
  let height = vert ? clamp(Math.round(box.height + dy), 12, 10000) : box.height
  if (ratio) {
    const scale = Math.min(10000 / Math.max(box.width, box.height),
      (horiz && (!vert || Math.abs(dx) >= Math.abs(dy))) ? width / box.width : height / box.height)
    width = Math.max(1, Math.round(box.width * scale))
    height = Math.max(1, Math.round(box.height * scale))
  }
  const mx = horiz ? (width - box.width) * (corner.includes('w') ? -0.5 : 0.5) : 0
  const my = vert ? (height - box.height) * (corner.includes('n') ? -0.5 : 0.5) : 0
  const mid = center(box)
  return { x: Math.round(mid.x + mx * cos - my * sin - width / 2),
    y: Math.round(mid.y + mx * sin + my * cos - height / 2), width, height }
}

export function scaleSelection(doc: CanvasDocument, ids: string[], box: Box, to: Box) {
  if (ids.length === 1) {
    const lane = doc.nodes.find(n => n.id === ids[0] && n.swimlane)
    if (lane) return updateSwimlane(doc, lane, { ...lane, ...to })
  }
  const kx = to.width / box.width, ky = to.height / box.height
  const move = (p: Point, width = 0, height = 0) => ({
    x: Math.round(to.x + (p.x - box.x) * kx - width / 2),
    y: Math.round(to.y + (p.y - box.y) * ky - height / 2),
  })
  const set = new Set(ids)
  if (ids.length > 1) for (const item of boardItems(doc)) {
    if (item.edge && !item.locked && set.has(item.id)) for (const n of item.nodes) set.add(n.id)
  }
  const nodes = doc.nodes.map(n => {
    if (!set.has(n.id) || n.locked) return n
    if (n.shape === 'anchor') return { ...n, ...move(n) }
    // 单选框已沿图形自身的轴旋转。多选框与画布同向，先映射中心，再减去局部半宽高。
    const angle = ids.length > 1 ? n.angle ?? 0 : 0
    const { width, height } = scaledNodeSize(n, kx, ky, angle)
    const position = angle % 180 !== 0 && kx !== ky ? move(center(n), width, height) : move(n)
    return limitFigureTip({ ...n, ...position, width, height, ...(n.autoWidth && { autoWidth: false }) })
  })
  const scaled = carrySwimlanes(doc, nodes)
  const moved = new Set<string>()
  for (const [i, n] of scaled.nodes.entries()) if (n !== doc.nodes[i]) moved.add(n.id)
  // 泳道内部的折点已按单元格映射。跨泳道的连线在两端一起缩放时按整组映射。
  const edges = scaled.edges.map((e, i) => e === doc.edges[i] && !e.locked && e.control && moved.has(e.fromNode) && moved.has(e.toNode)
    ? { ...e, control: move(e.control) } : e)
  return { ...scaled, edges }
}

export function snapMove(doc: CanvasDocument, ids: string[], raw: Point, zoom: number, constrain = false) {
  const set = new Set(ids)
  const box = bounds(doc.nodes.filter(n => set.has(n.id) && n.shape !== 'anchor').map(rotatedBox))
  const delta = constrain ? axisDelta(raw) : { ...raw }
  const guides: Guide[] = []
  if (!box) return { delta, guides }
  const targets = doc.nodes.filter(n => !set.has(n.id) && n.shape !== 'anchor').map(rotatedBox)
  for (const axis of ['x', 'y'] as const) {
    if (constrain && !delta[axis]) continue
    const cross = axis === 'x' ? 'y' : 'x'
    const size = axis === 'x' ? 'width' : 'height'
    const span = axis === 'x' ? 'height' : 'width'
    let best = 5 / zoom, match: Guide | undefined
    const min = box[axis] + delta[axis], length = box[size]
    for (const target of targets) {
      if (target[axis] - min > length + 5 / zoom || min - target[axis] > target[size] + 5 / zoom) continue
      for (const position of [target[axis], target[axis] + target[size] / 2, target[axis] + target[size]]) {
        for (const value of [min, min + length / 2, min + length]) {
          const diff = position - value
          if (Math.abs(diff) >= Math.abs(best)) continue
          best = diff
          const start = Math.min(box[cross] + delta[cross], target[cross])
          const end = Math.max(box[cross] + delta[cross] + box[span], target[cross] + target[span])
          match = { axis, position, start, end }
        }
      }
    }
    if (match) {
      guides.push(match)
      delta[axis] += best
    }
  }
  return { delta, guides }
}

const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)
function toSegment(p: Point, a: Point, b: Point) {
  const dx = b.x - a.x, dy = b.y - a.y
  const t = clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1), 0, 1)
  return dist(p, { x: a.x + t * dx, y: a.y + t * dy })
}
function side(a: Point, b: Point, c: Point) {
  return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)
}
function hitsStroke(node: CanvasNode, start: Point, end: Point, radius: number) {
  const a = localPoint(node, start), b = localPoint(node, end)
  let prev: Point | undefined
  for (const [x, y] of node.points ?? []) {
    const at = { x: (x - 0.5) * node.width, y: (y - 0.5) * node.height }
    if (toSegment(at, a, b) <= radius) return true
    if (prev && (toSegment(a, prev, at) <= radius || toSegment(b, prev, at) <= radius
      || (side(a, b, prev) * side(a, b, at) < 0 && side(prev, at, a) * side(prev, at, b) < 0))) return true
    prev = at
  }
  return false
}
export function erase(doc: CanvasDocument, start: Point, end: Point, radius: number) {
  const erased = doc.nodes.filter(n => n.shape === 'pen' && !n.locked
    && hitsStroke(n, start, end, radius + (n.stroke ?? 3) / 2))
  return erased.length ? cutSelection(doc, erased.map(n => n.id)) : doc
}
