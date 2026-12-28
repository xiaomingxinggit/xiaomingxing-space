import type { CanvasNode } from '../../shared/board-types'

type Style = { size: number; italic?: boolean; bold?: boolean }
const font = '"Segoe UI", "PingFang SC", "Microsoft YaHei UI", "Microsoft YaHei", sans-serif'
const graphemes = new Intl.Segmenter('zh', { granularity: 'grapheme' })
export const fontOf = (style: Style) => (style.italic ? 'italic ' : '') + (style.bold ? '700 ' : '400 ') + style.size + 'px ' + font

// 按字素换行，避免拆开组合表情、代理对和变音符号。
export function wrapText(ctx: CanvasRenderingContext2D, text: string, width: number, limit: number) {
  const lines: string[] = []
  let line = '', used = 0
  for (const { segment } of graphemes.segment(text)) {
    const newline = segment === '\n' || segment === '\r' || segment === '\r\n'
    const advance = newline ? 0 : ctx.measureText(segment).width
    if (newline || (line && used + advance > width)) {
      lines.push(line)
      if (lines.length >= limit) return lines
      line = ''
      used = 0
    }
    if (!newline) {
      line += segment
      used += advance
    }
  }
  lines.push(line)
  return lines
}


let measure: CanvasRenderingContext2D | null | undefined
const cache = new WeakMap<CanvasNode, number>()
export const signatureHeight = (node: CanvasNode) => node.signature ? Math.min(20, node.height / 3) : 0

// 使用与导出相同的字体和换行算法。最小字号仍放不下时，调用方会让正文继续增高。
export function stickySize(node: CanvasNode, text: string) {
  if (!text) return 24
  const cached = cache.get(node)
  if (cached) return cached
  if (typeof document !== 'undefined') measure ??= document.createElement('canvas').getContext('2d')
  const width = Math.max(1, node.width - 20), height = node.height - signatureHeight(node) - 16
  for (const size of [24, 20, 18, 16, 14, 12]) {
    if (measure) measure.font = fontOf({ ...node, size })
    const limit = Math.floor(height / (size * 1.4))
    const lines = measure ? wrapText(measure, text, width, limit + 1).length :
      text.split('\n').reduce((n, line) => n + Math.max(1, Math.ceil(line.length * size / width)), 0)
    if (lines <= limit || size === 12) {
      cache.set(node, size)
      return size
    }
  }
  return 12
}

// 制表位相对行首计算。距下一个制表位不足半个空格时再前进一格。
export function nextTab(x: number, space: number) {
  const stop = 8 * space
  return stop ? (Math.floor((x + space / 2) / stop) + 1) * stop : x
}
