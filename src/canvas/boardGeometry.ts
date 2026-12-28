import { limitFigureTip } from './figureGeometry'
import type { CanvasDocument, CanvasNode, Point } from '../../shared/board-types'
import { carrySwimlanes, scaledNodeSize, updateSwimlane } from './swimlane'
import { boardItems, bounds, center, clamp, contains, cutSelection, localPoint, rectangle, type Box } from './boardModel'
import { edgeGeometry } from './drawing'
import { measure, type Section } from './edgeStroke'

// 对齐线的 axis 是对齐坐标轴。间距线则沿 axis 绘制，position 位于另一轴。
export type Guide = { axis: 'x' | 'y'; position: number; start: number; end: number; gap?: number }

export function rotatedBox(node: CanvasNode): Box {
  if (!node.angle) return node
  const r = node.angle * Math.PI / 180
  const cos = Math.abs(Math.cos(r)), sin = Math.abs(Math.sin(r))
  const width = Math.round((node.width * cos + node.height * sin) * 100) / 100
  const height = Math.round((node.height * cos + node.width * sin) * 100) / 100
  return { x: node.x + (node.width - width) / 2, y: node.y + (node.height - height) / 2, width, height }
}

// 只检查与浮条水平相交的内容。按上下边界分别扫描，优先就近避开其他节点。
export function formatPosition(box: Box, obstacles: Box[], bar: Pick<Box, 'width' | 'height'> & { multi?: boolean }, viewport: Point): Point {
  const small = viewport.x <= 740
  const half = bar.width / 2
  const x = small ? viewport.x / 2 : clamp(center(box).x, half + 86, viewport.x - half - 12)
  const top = small ? 61 : 76
  const bottom = Math.max(top, viewport.y - 70 - bar.height)
  const above = box.y - bar.height - (bar.multi && !small ? 17 : 29)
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
  if (!bar.multi && center(box).y < viewport.y / 2 && down <= bottom && down - below <= above - up + 8) return { x, y: down }
  if (up >= top && (down > bottom || above - up <= down - below + 8)) return { x, y: up }
  if (down <= bottom) return { x, y: down }
  return { x, y: above >= top ? top : below <= bottom ? bottom : top }
}

export function lineSegments(sections: Section[]) {
  return sections.some(s => s.p) ? measure(sections, 0.05).spans : sections
}

function crossesBox(box: Box, a: Point, b: Point) {
  if (Math.max(a.x, b.x) < box.x || Math.min(a.x, b.x) > box.x + box.width
    || Math.max(a.y, b.y) < box.y || Math.min(a.y, b.y) > box.y + box.height) return false
  // 横纵投影均重叠后，还需检查线段法向，排除斜线包围盒内的空白。
  return Math.abs(side(a, b, center(box))) * 2 <= Math.abs(b.y - a.y) * box.width + Math.abs(b.x - a.x) * box.height
}

export function boxSelection(doc: CanvasDocument, box: Box, precise: boolean) {
  const picked = doc.nodes.filter(n => {
    if (n.shape === 'anchor' || n.locked) return false
    const b = rotatedBox(n)
    if (precise || n.shape === 'frame' || n.swimlane) return contains(box, b) && contains(box, { x: b.x + b.width, y: b.y + b.height })
    return b.x + b.width >= box.x && b.x <= box.x + box.width
      && b.y + b.height >= box.y && b.y <= box.y + box.height
  })
  const anchors = new Map(doc.nodes.filter(n => n.shape === 'anchor' && !n.locked).map(n => [n.id, n]))
  const lines = doc.edges.filter(e => {
    const from = anchors.get(e.fromNode), to = anchors.get(e.toNode)
    if (!from || !to || e.locked || e.mind) return false
    const start = contains(box, center(from)), end = contains(box, center(to))
    if (precise && (!start || !end)) return false
    if (!precise && (start || end)) return true
    const segments = lineSegments(edgeGeometry(e, from, to).sections)
    return precise ? segments.every(({ a, b }) => contains(box, a) && contains(box, b))
      : segments.some(({ a, b }) => crossesBox(box, a, b))
  })
  return [...picked.map(n => n.id), ...lines.map(e => e.id)]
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

function snapGap(box: Box, targets: Box[], axis: Guide['axis'], threshold: number) {
  const cross = axis === 'x' ? 'y' : 'x'
  const size = axis === 'x' ? 'width' : 'height'
  const span = axis === 'x' ? 'height' : 'width'
  const end = (b: Box) => b[axis] + b[size]
  const crossEnd = (b: Box) => b[cross] + b[span]
  // 每侧只保留离选区最近的两个外沿，避免跳过中间图形或两两比较。
  let before: Box | undefined, previous: Box | undefined
  let after: Box | undefined, next: Box | undefined
  for (const b of targets) {
    if (crossEnd(b) <= box[cross] || b[cross] >= crossEnd(box)) continue
    if (end(b) <= box[axis]) {
      if (!before || end(b) > end(before)) { previous = before; before = b }
      else if (!previous || end(b) > end(previous)) previous = b
    } else if (b[axis] >= end(box)) {
      if (!after || b[axis] < after[axis]) { next = after; after = b }
      else if (!next || b[axis] < next[axis]) next = b
    } else return
  }

  let best: { diff: number; guides: Guide[] } | undefined
  function consider(a: Box, b: Box, c: Box) {
    const left = b[axis] - end(a), right = c[axis] - end(b)
    if (left <= 0 || right <= 0) return
    // 插入中间时两段间距同时变化，延伸首尾时只有一段变化。
    const diff = b === box ? (right - left) / 2 : left - right
    if (Math.abs(diff) >= threshold) return
    const low = Math.max(a[cross], b[cross], c[cross])
    const high = Math.min(crossEnd(a), crossEnd(b), crossEnd(c))
    if (low >= high) return
    const position = (low + high) / 2
    const gap = b === box ? (left + right) / 2 : a === box ? right : left
    const guides = [a, b].map(item => {
      const start = end(item) + (item === box ? diff : 0)
      return { axis, position, start, end: start + gap, gap }
    })
    best = { diff, guides }
    threshold = Math.abs(diff)
  }
  if (before && after) consider(before, box, after)
  if (previous && before) consider(previous, before, box)
  if (after && next) consider(box, after, next)
  return best
}

export function snapMove(doc: CanvasDocument, ids: string[], raw: Point, zoom: number, constrain = false) {
  const set = new Set(ids)
  const moving = doc.nodes.filter(n => set.has(n.id) && n.shape !== 'anchor')
  const parts = moving.map(rotatedBox)
  // 普通图形无需遍历连线。整组拖动会携带线标识，Alt 拖出的副本只传入节点标识。
  if (moving.length && moving.length < set.size && doc.edges.length) {
    const edges = doc.edges.filter(e => !e.mind && (set.has(e.id) || set.has(e.fromNode) && set.has(e.toNode)))
    const ends = new Set(edges.flatMap(e => [e.fromNode, e.toNode]))
    const nodes = doc.nodes.filter(n => ends.has(n.id) && (n.shape === 'anchor' || set.has(n.id)))
    // 只识别这些端点组成的自由线和生命线，按组合变换框纳入锚点与控制点。
    for (const item of boardItems({ ...doc, nodes, edges })) {
      const { edge } = item
      if (!edge) continue
      for (const n of item.nodes) parts.push(rotatedBox(n))
      if (edge.control && edge.line !== 'straight') parts.push({ ...edge.control, width: 0, height: 0 })
    }
  }
  const box = bounds(parts)
  const delta = constrain ? axisDelta(raw) : { ...raw }
  const guides: Guide[] = []
  if (!box) return { delta, guides }
  const targets: Box[] = [], gapTargets: Box[] = []
  const container = (n: CanvasNode) => n.shape === 'frame' || !!n.swimlane
  const movingContainer = moving.some(container)
  for (const n of doc.nodes) {
    if (set.has(n.id) || n.shape === 'anchor') continue
    const target = rotatedBox(n)
    targets.push(target)
    // 普通对齐仍看全部外沿。分区和泳道只与容器比间距，内部卡片也不会被容器挡住。
    if (container(n) === movingContainer) gapTargets.push(target)
  }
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
          match = { axis, position, start: target[cross], end: target[cross] + target[span] }
        }
      }
    }
    if (match) {
      guides.push(match)
      delta[axis] += best
    }
  }
  if (gapTargets.length >= 2) for (const axis of ['x', 'y'] as const) {
    if ((constrain && !delta[axis]) || guides.some(g => g.axis === axis)) continue
    const match = snapGap({ ...box, x: box.x + delta.x, y: box.y + delta.y }, gapTargets, axis, 5 / zoom)
    if (match) {
      delta[axis] += match.diff
      guides.push(...match.guides)
    }
  }
  // 等距吸附会改变另一轴对齐线的端点，等两轴都确定后再延伸到选区外沿。
  for (const guide of guides) {
    if (guide.gap !== undefined) continue
    const cross = guide.axis === 'x' ? 'y' : 'x'
    const start = box[cross] + delta[cross]
    guide.start = Math.min(guide.start, start)
    guide.end = Math.max(guide.end, start + (cross === 'x' ? box.width : box.height))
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
