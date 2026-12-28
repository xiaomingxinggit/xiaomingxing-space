import type { CanvasDocument, CanvasEdge, CanvasNode, Point } from '../../shared/board-types'
import { center, clamp } from './boardModel'
import { growText } from './boardText'
import { edgeGeometry } from './drawing'
import { captionLayout } from './edgeCaption'
import { edgeSections, measure, strokePoint } from './edgeStroke'
import type { DrawioCell, DrawioItem } from './drawioModel'
import { drawioEdgeStyle, drawioLabelOpacity, drawioNodeStyle } from './drawioStyle'
import { drawioVertex } from './drawioVertex'

type Leg = { edge: CanvasEdge; from: CanvasNode; to: CanvasNode }

function measureLeg({ edge, from, to }: Leg) {
  // 箭头会裁掉描边起止部分，标签须按未裁切的全长来定位。
  const { points } = edgeGeometry(edge, from, to)
  return { edge, route: measure(edgeSections(edge, points), 0.05), start: points[0] }
}

function locate(legs: ReturnType<typeof measureLeg>[], cell: DrawioCell) {
  const length = legs.reduce((sum, leg) => sum + leg.route.length, 0)
  // mxGeometry 的 x 从 -1 到 1，y 为朝行进方向左侧的法向距离。
  const fraction = cell.relative ? ((cell.x ?? 0) + 1) / 2 : 0.5
  let distance = fraction * length
  let leg = legs[0]
  for (const candidate of legs) {
    leg = candidate
    if (distance <= leg.route.length || leg === legs.at(-1)) break
    distance -= leg.route.length
  }
  const { route, start, edge } = leg
  const at = clamp(distance, 0, route.length)
  const { point, tangent } = route.length ? strokePoint(route, at) : { point: start, tangent: { x: 1, y: 0 } }
  const { x, y } = cell.offset ?? { x: 0, y: 0 }
  const normal = cell.relative ? -(cell.y ?? 0) : 0
  const along = distance - at
  const target = {
    x: point.x + x - normal * tangent.y + along * tangent.x,
    y: point.y + y + normal * tangent.x + along * tangent.y,
  }
  const labelAt = route.length ? (distance + x * tangent.x + y * tangent.y) / route.length : 0.5
  const labelOffset = normal - x * tangent.y + y * tangent.x
  // 途经转角的偏移可能落在另一段上，只有能精确还原时才把标签附在线上。
  if (labelAt >= 0 && labelAt <= 1 && Math.abs(labelOffset) <= 200) {
    const pos = route.length ? strokePoint(route, labelAt * route.length) : { point, tangent }
    if (Math.hypot(pos.point.x - pos.tangent.y * labelOffset - target.x,
      pos.point.y + pos.tangent.x * labelOffset - target.y) < 0.5) {
      return { target, edge, position: { labelAt, labelOffset } }
    }
  }
  return { target, edge }
}

function edgeLabels(doc: CanvasDocument, item: DrawioItem, legs: Leg[]) {
  let measured: ReturnType<typeof measureLeg>[] | undefined
  const bottoms = new Map<string, number>()
  for (const part of [item, ...item.children]) {
    const { cell, style } = part
    const text = cell.text
    if (part.hidden || part === item && !text?.trim()) continue
    measured ??= legs.map(measureLeg)
    // 无显式位置的自连说明仍放在出发段，避免文字正好盖住转折点。
    const loop = legs[0].from === legs.at(-1)!.to && !cell.relative && !cell.offset
    const { edge, target, position } = locate(loop ? [measured[0]] : measured, cell)
    if (part !== item && style.shape !== 'edgeLabel' && style.shape !== 'text'
      && (style.shape || cell.width && cell.height)) {
      // 连线的子图元也可能是无文字的汇合点，其他连线还能以它为端点。
      const { width = 0, height = 0 } = cell
      if (width < 0 || height < 0) throw new Error('Draw.io 图元尺寸超出范围。')
      part.box = { ...target, width, height }
      part.node = drawioVertex(part)
      doc.nodes.push(part.node)
      continue
    }
    const opacity = drawioLabelOpacity(style, item.style)
    if (opacity === 0 || !text?.trim()) continue
    const { size, bold, italic, underline, strike, ink, align } = drawioNodeStyle({ ...item.style, ...style })
    const font = { size, bold, italic, underline, strike, ink, align, runs: cell.runs }
    const key = target.x + ',' + target.y
    // 每段可挂一个说明，其他说明以及透明度不同的文字保留为独立可编辑节点。
    if (!edge.label && position && Math.abs(opacity - (edge.opacity ?? 1)) < 1e-8) {
      Object.assign(edge, font, position, { label: text })
      if (item.children.length) bottoms.set(key, target.y + captionLayout(edge, target).box.height / 2)
      continue
    }
    const node = growText({
      id: 'label' + part.id, type: 'text', shape: 'text', text, ...font, group: item.group,
      x: 0, y: 0, width: Math.min(960, size * text.length), height: Math.ceil(size * 1.4),
      autoWidth: true, opacity, locked: edge.locked, stroke: 0, fill: edge.fill ?? 'transparent',
    })
    const mid = center(node)
    const y = Math.round(bottoms.get(key) ?? target.y - mid.y)
    doc.nodes.push({ ...node, x: Math.round(target.x - mid.x), y })
    bottoms.set(key, y + node.height)
  }
}

export function drawioConnection(doc: CanvasDocument, item: DrawioItem, from: CanvasNode, to: CanvasNode,
  anchor: (point: Point, group?: string) => CanvasNode) {
  const { id, cell, style, box, group } = item
  const points = cell.points ?? []
  if (points.length > 500) throw new Error('Draw.io 连线超过 500 条，请拆分后导入。')
  const appearance = drawioEdgeStyle(style)
  const legs: Leg[] = []
  const absolute = (p: Point) => ({ x: box.x + p.x, y: box.y + p.y })
  if (from === to && points.length <= 1) {
    // 自连线拆成两段，两个端点仍吸附在原图形上。
    const bend = anchor(points.length ? absolute(points[0]) : { x: from.x + from.width + 36, y: from.y - 36 }, group)
    const loop = { ...appearance, line: appearance.line === 'curve' ? 'curve' : 'elbow' } as const
    legs.push(
      { from, to: bend, edge: { ...loop, id, fromNode: from.id, toNode: bend.id,
        fromSide: appearance.fromSide ?? 'right', toSide: 'bottom', toEnd: 'none' } },
      { from: bend, to, edge: { ...loop, id: id + 'b', fromNode: bend.id, toNode: to.id,
        fromSide: 'left', toSide: appearance.toSide ?? 'top', fromEnd: 'none' } },
    )
  } else if (points.length === 1 && appearance.line !== 'straight') {
    legs.push({ from, to, edge: { ...appearance, id, fromNode: from.id, toNode: to.id, control: absolute(points[0]) } })
  } else {
    // 原生连接线只有一个控制点。多折点在相邻线段间共用可移动的锚点，箭头只出现在整条线的两端。
    let previous = from
    for (let i = 0; i <= points.length; i++) {
      const last = i === points.length
      const next = last ? to : anchor(absolute(points[i]), group)
      const edge: CanvasEdge = {
        ...appearance, id: i ? id + 's' + i : id, fromNode: previous.id, toNode: next.id,
        fromSide: i ? undefined : appearance.fromSide, fromEnd: i ? 'none' : appearance.fromEnd,
        toSide: last ? appearance.toSide : undefined, toEnd: last ? appearance.toEnd : 'none',
      }
      legs.push({ edge, from: previous, to: next })
      previous = next
    }
  }
  for (const leg of legs) doc.edges.push(leg.edge)
  edgeLabels(doc, item, legs)
}
