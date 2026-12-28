import type { CanvasNode } from '../../shared/board-types'
import { center, direction, screenPoint, type Box, type View } from './boardModel'
import { cellTextBox } from './cellTextBox'
import { nodeTransform } from './drawing'
import { textRegion } from './richLayout'

export function inlineEditorGeometry(node: CanvasNode, box: Box, view: View, fontSize: number, cell?: CanvasNode) {
  const text = cell ?? node
  const area = cell ? cellTextBox(cell, box) : textRegion(node)
  // tableEditorBox 已变换单元格中心。这里只变换文字区中心相对图形或单元格中心的偏移。
  const mid = center(box), local = center(area)
  const dx = local.x - box.width / 2, dy = local.y - box.height / 2
  const right = direction(node, 'right'), down = direction(node, 'bottom')
  const point = screenPoint(view, {
    x: mid.x + dx * right.x + dy * down.x,
    y: mid.y + dx * right.y + dy * down.y,
  })
  const offset = text.vertical === 'top' ? 0 : text.vertical === 'bottom' ? 1 : .5
  // 保持原行宽和字号。文字先绕自身中心旋转，再跟随图形翻转、旋转和画布缩放。
  return {
    left: point.x, top: point.y, width: area.width, height: 'auto', maxHeight: Math.max(fontSize * 1.4, area.height),
    fontSize, transformOrigin: '0 0',
    transform: [
      `scale(${view.zoom})`, nodeTransform(node), `rotate(${text.textAngle ?? 0}deg)`,
      `translate(-50%,${(offset - .5) * area.height}px) translateY(${-offset * 100}%)`,
    ].filter(Boolean).join(' '),
  }
}
