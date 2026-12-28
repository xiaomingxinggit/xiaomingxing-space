import type { CanvasNode, Shape } from '../../shared/board-types'
import { figureDefaults, isFigure } from './shapes'
import { paints } from './figureColors'
export { paints } from './figureColors'

export const stickies = [
  ['浅黄', '#FEF1CE'], ['浅橙', '#F5D1A7'], ['薄荷绿', '#DFF5E5'],
  ['浅绿', '#CDF7CC'], ['浅蓝', '#C9E8EF'], ['蓝紫', '#D6DCF3'],
  ['浅紫', '#D3CCEE'], ['粉紫', '#F1C5E7'], ['粉红', '#F6C8C8'],
] as const

export const borders = [
  ['跟随填充色', 'auto'], ['黑色', '#000000'], ['深灰色', '#646A73'], ['灰色', '#DEE0E3'],
  ['浅灰色', '#EFF0F1'], ['白色', '#FFFFFF'], ...paints.slice(12),
] as const

export function borderColor(fill: string) {
  const i = paints.findIndex(([, color]) => color === fill.toUpperCase())
  if (i >= 3 && i <= 8) return paints[i + 9][1]
  return i >= 12 ? paints[i][1] : '#646A73'
}

// 切换展示形式时保留原元素的身份、连接、坐标与文字格式。
export function convertFigure(node: CanvasNode, shape: Shape, signature?: string): CanvasNode {
  if (node.type !== 'text' || node.locked || node.shape === shape
    || ![undefined, 'text', 'sticky'].includes(node.shape) && !isFigure(node.shape)
    || shape !== 'text' && shape !== 'sticky' && !isFigure(shape)) return node
  const { autoSize, autoWidth, signature: oldSignature, squareCorners, adjust, customFill, figureVersion, ...base } = node
  if (shape === 'sticky' || shape === 'text') {
    const { fillOpacity, strokeOpacity, autoBorder, ...rest } = base
    if (shape === 'sticky') return {
      ...rest, shape, fill: stickies[0][1], stroke: 0, autoSize: true, signature,
      align: node.align ?? 'center', textAngle: undefined,
    }
    return { ...rest, shape, fill: 'transparent', stroke: 0, autoWidth: false, textAngle: undefined }
  }
  const defaults = figureDefaults(shape)!
  if (isFigure(node.shape)) {
    // 默认色随图形变换。手工调整过的两个通道分别保留。
    const previous = figureDefaults(node.shape)!
    const manualFill = customFill || node.fill && node.fill.toUpperCase() !== previous.fill.toUpperCase()
    const manualStroke = node.autoBorder === false || !node.autoBorder && node.color && node.color.toUpperCase() !== previous.color
    // 括号隐藏填充，切换回来时仍保留用户明确指定的颜色。
    const fill = manualFill && node.fill ? node.fill : defaults.fill
    const color = manualStroke ? node.color : node.autoBorder && manualFill ? borderColor(fill) : defaults.color
    return { ...base, shape, fill, color, figureVersion: defaults.figureVersion, adjust: defaults.adjust,
      ...(manualFill && { customFill: true }), ...(manualStroke && { autoBorder: false }) }
  }
  return { ...base, shape, figureVersion: defaults.figureVersion, adjust: defaults.adjust,
    color: defaults.color, fill: defaults.fill, stroke: defaults.stroke, autoBorder: true }
}
