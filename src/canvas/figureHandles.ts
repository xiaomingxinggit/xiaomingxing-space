import type { CanvasNode, Point, Side } from '../../shared/board-types'
import { direction, endpoint } from './boardModel'
import { figureHandle } from './figureBounds'

// 用屏幕距离避让。旋转或缩放后仍保留一枚完整的触控目标。
export function connectorHandle(node: CanvasNode, side: Side, zoom: number) {
  const p = endpoint(node, side), d = direction(node, side)
  const tip = figureHandle(node)
  let gap = 19
  if (tip) {
    const dx = (tip.x - p.x) * zoom, dy = (tip.y - p.y) * zoom
    const axial = d.x * dx + d.y * dy, cross = Math.abs(d.x * dy - d.y * dx)
    if (cross < 24 && Math.abs(axial - gap) < 24) gap = axial + 24
  }
  return { x: p.x + d.x * gap / zoom, y: p.y + d.y * gap / zoom }
}

export function tinyCorner(node?: CanvasNode) {
  if (!node?.adjust) return 'se'
  const { x, y } = node.adjust
  return ((node.flipY ? 1 - y : y) > .5 ? 'n' : 's') + ((node.flipX ? 1 - x : x) > .5 ? 'w' : 'e')
}

export function snapAdjust(node: CanvasNode, local: Point, zoom: number) {
  if (node.shape !== 'roundCallout' && node.shape !== 'cloudCallout') return local
  const x = node.width / 2, y = node.height / 2
  return { x: Math.abs(local.x - x) * zoom < 4 ? x : local.x, y: Math.abs(local.y - y) * zoom < 4 ? y : local.y }
}
