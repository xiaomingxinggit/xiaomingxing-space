import type { CanvasNode } from '../../shared/board-types'
import { center } from './boardModel'
import { growText } from './boardText'
import type { DrawioItem } from './drawioModel'
import { drawioColor, drawioLabelOpacity, drawioNodeStyle, drawioTurn } from './drawioStyle'

export function drawioVertex({ cell, box, style, id, group }: DrawioItem): CanvasNode {
  if (cell.width === undefined || cell.height === undefined) throw new Error('Draw.io 图元缺少尺寸。')
  const appearance = drawioNodeStyle(style)
  const swap = Math.abs(drawioTurn(appearance.shape, style.direction)) === 90
  const { width, height } = box
  const w = swap ? height : width, h = swap ? width : height
  const mid = center(box)
  return {
    id, type: 'text', text: cell.text ?? '', ...appearance, group,
    x: Math.round(mid.x - w / 2), y: Math.round(mid.y - h / 2),
    width: Math.max(1, Math.round(w)), height: Math.max(1, Math.round(h)),
    ...(appearance.shape !== 'frame' && cell.runs && { runs: cell.runs }),
  }
}

// 人物、端口等图形习惯把名称标在轮廓外。独立文字与图形同组，连线仍吸附原图形。
export function outerLabel(item: DrawioItem) {
  const { style, node, cell, box } = item
  if (node?.type !== 'text' || !node.text || node.shape === 'table' || node.shape === 'frame') return
  const h = style.labelPosition, v = style.verticalLabelPosition
  if (h !== 'left' && h !== 'right' && v !== 'top' && v !== 'bottom') return
  const { text, runs, bold, italic, underline, strike, ink, align, locked, size = 12 } = node
  node.group ??= 'g' + node.id
  const label = growText({
    id: 'label' + node.id, type: 'text', shape: 'text', group: node.group,
    text, runs, bold, italic, underline, strike, ink, align, locked, size,
    x: 0, y: 0, width: Math.min(960, size * text.length), height: Math.ceil(size * 1.4),
    autoWidth: true, stroke: 0, fill: drawioColor(style.labelBackgroundColor) ?? 'transparent',
    opacity: drawioLabelOpacity(style, style),
  })
  const gap = Number(style.spacing ?? 0)
  const x = h === 'left' ? box.x - gap - label.width : h === 'right' ? box.x + box.width + gap
    : center(box).x - label.width / 2
  const y = v === 'top' ? box.y - gap - label.height : v === 'bottom' ? box.y + box.height + gap
    : center(box).y - label.height / 2
  const offset = cell.relative ? undefined : cell.offset
  label.x = Math.round(x + Number(style.spacingLeft ?? 0) - Number(style.spacingRight ?? 0) + (offset?.x ?? 0))
  label.y = Math.round(y + Number(style.spacingTop ?? 0) - Number(style.spacingBottom ?? 0) + (offset?.y ?? 0))
  node.text = ''
  delete node.runs
  return label
}
