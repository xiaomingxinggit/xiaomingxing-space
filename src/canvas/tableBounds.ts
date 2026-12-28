import type { CanvasNode } from '../../shared/board-types'
import { center, direction, tableLayout, tableRange } from './boardModel'
import { rotatedBox } from './boardGeometry'

export function tableBounds(node: CanvasNode, selection?: string) {
  const range = tableRange(node, selection)
  const { x, y } = tableLayout(node)
  const l = range ? x[range.left] : 0, r = range ? x[range.right + 1] : node.width
  const t = range ? y[range.top] : node.tableTitle ? -40 : 0, b = range ? y[range.bottom + 1] : node.height
  const p = center(node), horizontal = direction(node, 'right'), vertical = direction(node, 'bottom')
  const dx = (l + r - node.width) / 2, dy = (t + b - node.height) / 2
  return rotatedBox({ ...node, width: r - l, height: b - t,
    x: p.x + dx * horizontal.x + dy * vertical.x - (r - l) / 2,
    y: p.y + dx * horizontal.y + dy * vertical.y - (b - t) / 2 })
}
