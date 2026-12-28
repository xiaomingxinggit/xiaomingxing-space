import type { CanvasDocument, CanvasNode, Point, Side } from '../../shared/board-types'
import { center, direction, uid } from './boardModel'

// 把同排便签投影到续写方向，合并已占用的位置。宽便签只扫描一次，不逐格遍历整张画板。
function vacantStep(doc: CanvasDocument, source: CanvasNode, axis: Point, length: number, breadth: number) {
  const origin = center(source), stride = length + 40
  const occupied: [number, number][] = []
  for (const n of doc.nodes) {
    if (n.id === source.id || n.shape !== 'sticky') continue
    const p = center(n), dx = p.x - origin.x, dy = p.y - origin.y
    const along = dx * axis.x + dy * axis.y
    const across = Math.abs(dx * axis.y - dy * axis.x)
    const right = direction(n, 'right')
    const cos = Math.abs(right.x * axis.x + right.y * axis.y)
    const sin = Math.abs(right.x * axis.y - right.y * axis.x)
    if (2 * across >= breadth + n.width * sin + n.height * cos - 1e-6) continue
    const radius = (length + n.width * cos + n.height * sin) / 2
    if (along + radius > stride) occupied.push([along - radius, along + radius])
  }
  let step = 1
  for (const [start, end] of occupied.sort((a, b) => a[0] - b[0])) {
    if (start >= step * stride - 1e-6) break
    step = Math.max(step, Math.ceil((end - 1e-6) / stride))
  }
  return step
}

export function stickyNeighbor(doc: CanvasDocument, source: CanvasNode, side: Side, signature: string,
  advance = false): CanvasNode | undefined {
  if (source.locked || source.type !== 'text' || source.shape !== 'sticky') return
  const { width, height, angle, flipX, flipY, fill, color, ink, stroke, dash, opacity, fillOpacity, strokeOpacity,
    bold, italic, underline, strike, highlight, align, vertical, textAngle, autoSize, size } = source
  const horizontal = side === 'left' || side === 'right'
  const length = horizontal ? width : height
  const axis = direction(source, side)
  const step = advance ? vacantStep(doc, source, axis, length, horizontal ? height : width) : 1
  const distance = step * (length + 40)
  const x = Math.round(source.x + axis.x * distance), y = Math.round(source.y + axis.y * distance)
  if (Math.abs(x) > 10_000_000 || Math.abs(y) > 10_000_000) return
  return {
    id: uid(), type: 'text', shape: 'sticky', text: '', x, y, width, height, angle, flipX, flipY,
    fill, color, ink, stroke, dash, opacity, fillOpacity, strokeOpacity, bold, italic, underline, strike,
    highlight, align, vertical, textAngle, autoSize, size, ...(source.signature && { signature }),
  }
}
