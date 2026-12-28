import type { CanvasNode, Point } from '../../shared/board-types'
import { rotatedBox } from './boardGeometry'
import { bounds, center, direction, type Box } from './boardModel'
import { nodeStyle } from './drawing'

export function figureHandle(node: CanvasNode): Point | undefined {
  const { adjust } = node
  if (!adjust) return
  const p = center(node), horizontal = direction(node, 'right'), vertical = direction(node, 'bottom')
  const dx = (adjust.x - 0.5) * node.width, dy = (adjust.y - 0.5) * node.height
  return { x: p.x + dx * horizontal.x + dy * vertical.x, y: p.y + dx * horizontal.y + dy * vertical.y }
}

// 尖角只影响全览、打印与导出，拖动和缩放仍以原选框为准。
export function figureBounds(node: CanvasNode): Box {
  const box = rotatedBox(node)
  if (node.shape !== 'roundCallout' && node.shape !== 'cloudCallout') return box
  const tip = figureHandle(node)
  if (!tip) return box
  const { x, y } = tip
  const { stroke } = nodeStyle(node)
  return bounds([box, { x: x - stroke / 2, y: y - stroke / 2, width: stroke, height: stroke }])!
}
