import type { CanvasDocument } from '../../shared/board-types'
import { lineSegments } from './boardGeometry'
import type { Box } from './boardModel'
import { edgeGeometry, edgeTips } from './drawing'
import { captionBounds, captionLayout } from './edgeCaption'
import { figureBounds } from './figureBounds'

// 保留真实端点所在的图形用于计算路径，单选一条线时不把两端的图形一起缩进视口。
export function boardViewBoxes(doc: CanvasDocument, selection?: string[]): Box[] {
  const ids = selection && new Set(selection)
  const nodes = new Map(doc.nodes.map(n => [n.id, n]))
  const boxes = doc.nodes.filter(n => n.shape !== 'anchor' && (!ids || ids.has(n.id))).map(figureBounds)
  for (const edge of doc.edges) {
    if (ids && !ids.has(edge.id) && !(ids.has(edge.fromNode) && ids.has(edge.toNode))) continue
    const from = nodes.get(edge.fromNode), to = nodes.get(edge.toNode)
    if (!from || !to) continue
    const { points, sections, label, labelAngle } = edgeGeometry(edge, from, to)
    // 空心端点会裁短描边，线段本身可能完全消失。
    const start = points[0], end = points.at(-1)!
    let left = Math.min(start.x, end.x), right = Math.max(start.x, end.x)
    let top = Math.min(start.y, end.y), bottom = Math.max(start.y, end.y)
    for (const { a, b } of lineSegments(sections)) {
      left = Math.min(left, a.x, b.x)
      right = Math.max(right, a.x, b.x)
      top = Math.min(top, a.y, b.y)
      bottom = Math.max(bottom, a.y, b.y)
    }
    const stroke = edge.stroke ?? 2
    boxes.push({ x: left - stroke / 2, y: top - stroke / 2, width: right - left + stroke, height: bottom - top + stroke })
    // edgeStyle 中最宽的端点在局部坐标里从 -6 延伸到 6。
    for (const { x, y, angle, depth, scale } of edgeTips(edge, points)) {
      const mid = { x: x - Math.cos(angle) * depth / 2, y: y - Math.sin(angle) * depth / 2 }
      boxes.push(captionBounds(mid, angle * 180 / Math.PI, depth + stroke, 12 * scale + stroke))
    }
    if (edge.label) {
      const { width, height } = captionLayout(edge, label).box
      boxes.push(captionBounds(label, labelAngle, width, height))
    }
  }
  return boxes
}
