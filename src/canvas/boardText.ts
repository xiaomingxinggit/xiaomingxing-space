import type { CanvasNode } from '../../shared/board-types'
import { displayShape, nodeText } from './boardModel'
import { displayText, nodeStyle, textArea } from './drawing'
import { descriptionNode, noteGap, noteIndent } from './mindGeometry'

import { measureRichText } from './richLayout'
import { fontOf, signatureHeight, wrapText } from './boardTypography'
export { fontOf, wrapText } from './boardTypography'

let measurement: CanvasRenderingContext2D | null | undefined

// 只扩展文字类元素，不收缩用户手动留出的空间，也不改变几何图形或表格的尺寸。
export function growText<T extends CanvasNode>(node: T): T {
  if (node.type !== 'text' || (!node.text && node.description === undefined && !node.replies?.length)
    || !['mind', 'sticky', 'text'].includes(displayShape(node) ?? '')) return node
  if (typeof document === 'undefined') return node
  measurement ??= document.createElement('canvas').getContext('2d')
  if (!measurement) return node
  if (node.shape === 'mind') {
    const area = textArea(node)
    const title = measureRichText(measurement, node, area.width)
    const extra = node.description !== undefined
      ? noteGap + measureRichText(measurement, descriptionNode(node), Math.max(1, area.width - noteIndent)).height : 0
    const height = Math.min(10000, Math.max(node.height, Math.ceil(node.height - area.height + title.height + extra + 8)))
    return height === node.height ? node : { ...node, height }
  }
  const swap = node.shape === 'text' && (node.textAngle === 90 || node.textAngle === 270)
  if (node.runs?.length || swap) {
    const free = node.shape === 'text' && node.autoWidth !== undefined
    const auto = free && node.autoWidth
    const limit = swap ? node.height : textArea(node).width
    const layout = measureRichText(measurement, node, auto ? 960 : limit)
    const lineWidth = auto ? Math.min(960, Math.max(8, Math.ceil(layout.width) + 1)) : swap ? node.height : node.width
    const extra = signatureHeight(node)
    const blockHeight = Math.min(10000, free ? Math.ceil(layout.height)
      : Math.max(swap ? node.width : node.height, extra * 2, Math.ceil(layout.height + extra + 16)))
    const width = swap ? blockHeight : lineWidth, height = swap ? lineWidth : blockHeight
    return height === node.height && width === node.width ? node : { ...node, width, height }
  }
  const style = nodeStyle(node)
  measurement.font = fontOf(style)
  const step = style.size * 1.4
  const text = displayText(nodeText(node), node.list)
  if (node.shape === 'text' && node.autoWidth !== undefined) {
    // 保持左上角不动。拖拽定宽之后只在高度方向适配内容。
    let width = node.width
    if (node.autoWidth) {
      let longest = 0
      for (const line of text.split(/\r\n?|\n/)) longest = Math.max(longest, measurement.measureText(line).width)
      width = Math.min(960, Math.max(8, Math.ceil(longest) + 1))
    }
    const rows = wrapText(measurement, text, width, Math.ceil(10000 / step)).length
    const height = Math.min(10000, Math.ceil(Math.max(1, rows) * step))
    return node.height === height && node.width === width ? node : { ...node, width, height }
  }
  const lines = wrapText(measurement, text, textArea(node).width, Math.ceil(10000 / step))
  const extra = signatureHeight(node)
  const height = Math.min(10000, Math.max(node.height, extra * 2, Math.ceil(lines.length * step + extra + 16)))
  return height === node.height ? node : { ...node, height }
}
