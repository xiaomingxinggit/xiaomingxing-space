import type { CanvasDocument, CanvasNode, Point } from '../../shared/board-types'
import { center, clamp, direction, insideLane, localPoint, protectedMind, tableLayout } from './boardModel'
import { limitFigureTip } from './figureGeometry'
import type { Axis } from './tableSelection'

export type TrackMove = { axis: Axis; order: number[] }
export type TableChange = (next: CanvasNode, movement?: TrackMove) => void

// order 记录新行列对应的旧下标。若移除了一个有内容的行列，里面的图形留在泳道外面，仍能找回。
function remap(stops: number[], next: number[], order?: number[]) {
  const targets = stops.slice(1).map((end, i) => {
    const index = order ? order.indexOf(i) : i
    if (index >= 0 && index + 1 < next.length)
      return { at: next[index], scale: (next[index + 1] - next[index]) / (end - stops[i]) }
    const removedBefore = stops.slice(1, i + 1).reduce((s, end, j) =>
      order?.includes(j) ? s : s + end - stops[j], 0)
    return { at: next.at(-1)! + 24 + removedBefore, scale: 1 }
  })
  return (p: number) => {
    const i = clamp(stops.findLastIndex(v => v <= p), 0, targets.length - 1)
    const { at, scale } = targets[i]
    return { at: at + (p - stops[i]) * scale, scale }
  }
}

function mapping(source: CanvasNode, target: CanvasNode, movement?: TrackMove) {
  const from = tableLayout(source), to = tableLayout(target)
  const x = remap(from.x, to.x, movement?.axis === 'col' ? movement.order : undefined)
  const y = remap(from.y, to.y, movement?.axis === 'row' ? movement.order : undefined)
  const mid = center(target)
  const u = direction(target, 'right'), v = direction(target, 'bottom')
  return (p: Point) => {
    const local = localPoint(source, p)
    const px = x(local.x + source.width / 2), py = y(local.y + source.height / 2)
    const dx = px.at - target.width / 2, dy = py.at - target.height / 2
    return { x: mid.x + dx * u.x + dy * v.x, y: mid.y + dx * u.y + dy * v.y, kx: px.scale, ky: py.scale }
  }
}

const coordinate = (p: number) => clamp(Math.round(p), -10_000_000, 10_000_000)
const size = (p: number) => clamp(Math.round(p), 1, 10_000)

// 角度相对于缩放框。保留图形方向，按变换后的两条局部轴长计算宽高。
export function scaledNodeSize(node: CanvasNode, kx: number, ky: number, angle: number) {
  if (node.shape === 'anchor') return { width: node.width, height: node.height }
  if (angle % 180 === 0 || kx === ky) return { width: size(node.width * kx), height: size(node.height * ky) }
  const radians = angle * Math.PI / 180
  const cos = Math.cos(radians), sin = Math.sin(radians)
  return {
    width: size(node.width * Math.hypot(kx * cos, ky * sin)),
    height: size(node.height * Math.hypot(ky * cos, kx * sin)),
  }
}

export function updateSwimlane(doc: CanvasDocument, source: CanvasNode, next: CanvasNode, movement?: TrackMove): CanvasDocument {
  if (source.locked || source === next) return doc
  const nodes = doc.nodes.map(n => n.id === source.id ? next : n)
  return source.swimlane ? carrySwimlanes(doc, nodes, movement) : { ...doc, nodes }
}

// 几何操作不改变图层顺序。始终按变换前的位置确定归属和映射坐标，避免重复缩放已选成员。
export function carrySwimlanes(doc: CanvasDocument, targets: CanvasNode[], movement?: TrackMove): CanvasDocument {
  const lanes: { source: CanvasNode; angle: number; map: ReturnType<typeof mapping> }[] = []
  for (const [i, source] of doc.nodes.entries()) {
    const next = targets[i]
    if (!source.swimlane || source.locked || source === next || !next.swimlane) continue
    const angle = (next.angle ?? 0) - (source.angle ?? 0)
    if (!movement && !angle && next.x === source.x && next.y === source.y && next.width === source.width && next.height === source.height
      && next.flipX === source.flipX && next.flipY === source.flipY && next.rows === source.rows && next.cols === source.cols
      && next.rowHeights === source.rowHeights && next.colWidths === source.colWidths) continue
    lanes.push({ source, angle, map: mapping(source, next, movement) })
  }
  if (!lanes.length) return { ...doc, nodes: targets }
  const moved = new Map<string, ReturnType<typeof mapping>>()
  const blocked = protectedMind(doc)
  for (const edge of doc.edges) if (edge.locked) {
    blocked.add(edge.fromNode)
    blocked.add(edge.toNode)
  }
  const nodes = doc.nodes.map((n, i) => {
    const next = targets[i]
    if (n.locked || blocked.has(n.id) || n.swimlane && next !== n) return next
    const lane = lanes.find(({ source }) => insideLane(source, n))
    if (!lane) return next
    const { source, map, angle } = lane
    const { x, y, kx, ky } = map(center(n))
    const { width, height } = scaledNodeSize(n, kx, ky, (n.angle ?? 0) - (source.angle ?? 0))
    moved.set(n.id, map)
    // 已选成员的中间尺寸可能不同，从原始控制点按最终尺寸限幅。
    return limitFigureTip({ ...next, x: coordinate(x - width / 2), y: coordinate(y - height / 2), width, height,
      ...(n.adjust && { adjust: n.adjust }),
      ...(n.shape !== 'anchor' && angle ? { angle: ((n.angle ?? 0) + angle + 720) % 360 } : {}),
      ...(n.autoWidth && width !== n.width && { autoWidth: false }) })
  })
  const edges = doc.edges.map(edge => {
    const map = moved.get(edge.fromNode)
    if (edge.locked || !edge.control || !map || map !== moved.get(edge.toNode)) return edge
    const p = map(edge.control)
    return { ...edge, control: { x: coordinate(p.x), y: coordinate(p.y) } }
  })
  return { ...doc, nodes, edges }
}
