import type { CanvasNode } from '../../shared/board-types'
import type { Box } from './boardModel'
import { fontOf } from './boardTypography'

export const frameDefaults = {
  squareCorners: false, fill: '#F5F6F7', color: '#BBBFC4', stroke: 1, dash: 'solid',
  size: 14, bold: true, ink: '#646A73',
} as const

// 直角泳道和旧模板、代码图的背景也使用 frame。新分区显式指定圆角，改色和去描边后仍可识别。
export function isSection(node: CanvasNode) {
  if (node.shape !== 'frame' || node.type !== 'text' || node.angle || node.flipX || node.flipY) return false
  if (node.squareCorners !== undefined) return !node.squareCorners
  // 旧模板指定了字号或同时指定底色和文字色，旧的无标题容器也不补标签。
  return !!node.text.trim() && node.size === undefined && !(node.fill && node.ink)
}

export const titleStyle = {
  font: fontOf(frameDefaults), fill: '#F5F6F7', border: '#DEE0E3', padding: 4, radius: 3, height: 21, gap: 8,
}
const graphemes = new Intl.Segmenter('zh', { granularity: 'grapheme' })
let measurement: CanvasRenderingContext2D | null | undefined

// 画面和导出都用一行。较窄的分区允许标题向右伸出，过长时只省略显示，原文留给编辑器。
export function frameTitle(node: CanvasNode, value = node.type === 'text' ? node.text : '', ctx?: CanvasRenderingContext2D) {
  const { font, height, gap, padding } = titleStyle
  if (!ctx && typeof document !== 'undefined') measurement ??= document.createElement('canvas').getContext('2d')
  const metrics = ctx ?? measurement
  if (metrics) metrics.font = font
  const measure = (s: string) => metrics ? metrics.measureText(s).width : /[^\x00-\x7F]/.test(s) ? 14 : 7
  const limit = Math.max(240, node.width) - padding * 2
  let text = value.replace(/[\r\n\t]+/g, ' ').trim() || '分区'
  let width = 0, end = 0, clipped = 0
  const reserve = measure('…')
  for (const { index, segment } of graphemes.segment(text)) {
    width += measure(segment)
    if (width > limit) {
      text = text.slice(0, end) + '…'
      width = clipped + reserve
      break
    }
    if (width + reserve <= limit) {
      end = index + segment.length
      clipped = width
    }
  }
  if (metrics) width = measure(text)
  const box = { x: node.x, y: node.y - height - gap, width: Math.ceil(width) + padding * 2, height }
  return { text, box, ink: node.ink ?? frameDefaults.ink }
}

export function frameTitleBox(node: CanvasNode, value?: string): Box {
  return frameTitle(node, value).box
}

export function frameBounds(node: CanvasNode, ctx?: CanvasRenderingContext2D): Box {
  const { box } = frameTitle(node, undefined, ctx)
  return { x: box.x, y: box.y, width: Math.max(box.width, node.width), height: node.y - box.y + node.height }
}
