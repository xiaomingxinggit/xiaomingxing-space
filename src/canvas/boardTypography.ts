import type { CanvasNode } from '../../shared/board-types'

type Style = { size: number; italic?: boolean; bold?: boolean }
const font = '"Segoe UI", "PingFang SC", "Microsoft YaHei UI", "Microsoft YaHei", sans-serif'
const graphemes = new Intl.Segmenter('zh', { granularity: 'grapheme' })
export const fontOf = (style: Style) => (style.italic ? 'italic ' : '') + (style.bold ? '700 ' : '400 ') + style.size + 'px ' + font

const latin = /^[!-~\p{Script=Latin}]/u

// 普通文字、富文本和连线说明共享断词规则。首个空格跟随前文。
export function* wordChunks(text: string, limit: number) {
  let start = 0, previous = '', continued = false
  for (const { index, segment } of graphemes.segment(text)) {
    const together = latin.test(previous) && !/^[-?!]/.test(previous) && latin.test(segment)
      || segment === ' ' && previous !== ' '
      || /^[“‘《〈（「『【〔]/.test(previous) || /^[，。！？；：、”’》〉）」』】〕…]/.test(segment)
    const boundary = !together || segment === '\t' || previous === '\t'
    // 超长词分段交给排版器，达到高度上限后无需扫描余下的字素。
    if (index > start && (boundary || index - start > limit)) {
      yield { word: text.slice(start, index), continued }
      continued = !boundary
      start = index
    }
    previous = segment
  }
  yield { word: text.slice(start), continued }
}

// 保留段落和空行。一个词整行放不下时才按字素拆开，避免拆散组合表情。
export function wrapText(ctx: CanvasRenderingContext2D, text: string, width: number, limit: number) {
  const lines: string[] = []
  const cache = new Map<string, number>()
  function measure(value: string) {
    const known = cache.get(value)
    if (known !== undefined) return known
    const size = ctx.measureText(value).width
    if (cache.size < 1024) cache.set(value, size)
    return size
  }
  let line = '', used = 0
  function finish() {
    lines.push(line)
    line = ''
    used = 0
    return lines.length >= limit
  }
  for (const paragraph of text.split(/\r\n?|\n/, limit)) {
    if (paragraph.length <= 1024 && !paragraph.includes('\t') && measure(paragraph) <= width) {
      lines.push(paragraph)
      if (lines.length >= limit) break
      continue
    }
    let previous = ''
    for (const { word, continued } of wordChunks(paragraph, 1024)) {
      if (word === '\t') {
        const space = measure(' ')
        if (line && nextTab(used, space) > width && finish()) return lines
        used = nextTab(used, space)
        line += word
        continue
      }
      if (!continued) {
        const advance = word.length <= 1024 ? measure(word) : Infinity
        if (line && used + advance > width && finish()) return lines
        if (advance <= width) {
          line += word
          used += advance
          continue
        }
        previous = ''
      }
      for (const { segment } of graphemes.segment(word)) {
        const advance = measure(previous + segment) - measure(previous)
        if (line && used + advance > width && finish()) return lines
        used += advance
        line += segment
        previous = segment
      }
    }
    if (finish()) break
  }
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
