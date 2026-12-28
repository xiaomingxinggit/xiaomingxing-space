import type { CanvasNode } from '../../shared/board-types'
import type { Box } from './boardModel'

// 在本格中心旋转文字。输入、浏览与导出都采用旋转后的行宽。
export function cellTextBox(node: CanvasNode, box: Pick<Box, 'width' | 'height'>): Box {
  const swap = node.textAngle === 90 || node.textAngle === 270
  const w = swap ? box.height : box.width, h = swap ? box.width : box.height
  const width = w - 2 * Math.min(8, w / 4)
  const verticalPadding = node.vertical && node.vertical !== 'middle' ? Math.min(8, h / 4) : 0
  const height = h - 2 * verticalPadding
  return { x: (box.width - width) / 2, y: (box.height - height) / 2, width, height }
}

const glyphs = new Intl.Segmenter('zh', { granularity: 'grapheme' })

export function condensedTitle(title: string, width: number, measure: (s: string) => number) {
  if (measure(title) <= width) return title
  if (measure('…') > width) return ''
  const cuts = Array.from(glyphs.segment(title), item => item.index)
  let lo = 0, hi = cuts.length
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1
    if (measure(title.slice(0, cuts[mid]) + '…') <= width) lo = mid
    else hi = mid
  }
  return title.slice(0, cuts[lo]) + '…'
}
