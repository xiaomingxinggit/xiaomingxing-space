import type { CanvasNode, InlineStyle, TextRun } from '../../shared/board-types'
import { validBoardLink } from '../../shared/canvas-format'
import { nodeText } from './boardModel'
import { listPrefix, nodeStyle, textArea } from './drawing'
import { descriptionArea, descriptionNode, noteGap, noteIndent, textLeading } from './mindGeometry'
import { fontOf, nextTab } from './boardTypography'

const graphemes = new Intl.Segmenter('zh', { granularity: 'grapheme' })
const latin = /^[!-~\p{Script=Latin}]/u
const measureLimit = 1024

export function textRegion(node: CanvasNode) {
  const box = textArea(node)
  if (node.textAngle !== 90 && node.textAngle !== 270) return box
  const shift = (box.width - box.height) / 2
  return { x: box.x + shift, y: box.y - shift, width: box.height, height: box.width }
}

function partStyle(node: CanvasNode, run?: TextRun): InlineStyle {
  const href = validBoardLink(run?.href) ? run.href : undefined
  return {
    href, ink: href ? '#3370FF' : run?.ink,
    size: run?.size, bold: run?.bold, italic: run?.italic,
    underline: !!href || (run?.underline ?? node.underline),
    strike: run?.strike ?? node.strike, highlight: run?.highlight ?? node.highlight,
  }
}

// 先按原文切分，再插入列表标记。只有手动换行和列表编号需要逐行处理。
export function* richParts(node: CanvasNode, mode: 'read' | 'edit' | 'layout') {
  const text = nodeText(node), runs = node.runs ?? []
  const plain = partStyle(node)
  const clusters = runs.length ? graphemes.segment(text) : undefined
  const list = mode === 'edit' ? undefined : node.list
  const breaks = list || mode === 'layout' ? text.matchAll(/\r\n?|\n|$/g) : [{ index: text.length, 0: '' }]
  let offset = 0, line = 0, index = 0
  for (const match of breaks) {
    const end = match.index
    if (text && list) yield { text: listPrefix(list, line++), style: plain, offset }
    while (offset < end) {
      while (runs[index]?.to <= offset) index++
      const run = runs[index]
      const active = run && run.from <= offset
      let to = run ? Math.min(end, active ? run.to : run.from) : end
      // 光标落在组合表情中间时，整组沿用首字样式。
      if (to < end) {
        const cluster = clusters?.containing(to)
        if (cluster && cluster.index < to) to = cluster.index + cluster.segment.length
      }
      yield { text: text.slice(offset, to), style: active ? partStyle(node, run) : plain, offset }
      offset = to
    }
    if (match[0]) yield { text: '\n', style: plain, offset: end }
    offset = end + match[0].length
  }
}

type Context = CanvasRenderingContext2D
type Span = { text: string; font: string; size: number; style: InlineStyle }
type Part = Span & { width: number }
type Row = { size: number; width: number; font: string; parts: Part[] }

// 普通和富文本说明共享断点。break-spaces 允许在每个空格之后换行，首个空格跟随前文。
function* wordChunks(text: string, limit: number) {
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

export function* captionWords(text: string) {
  for (const { word } of wordChunks(text, Infinity)) yield word
}

function* paragraphs(node: CanvasNode, base: ReturnType<typeof nodeStyle>) {
  let spans: Span[] = []
  for (const { text, style } of richParts(node, 'layout')) {
    if (text === '\n') {
      yield spans
      spans = []
      continue
    }
    const size = style.size ?? base.size
    const font = fontOf({ size, bold: style.bold ?? base.bold, italic: style.italic ?? base.italic })
    spans.push({ text, size, font, style })
  }
  yield spans
}

// 按整段原文分词，再将每个词切回对应的格式区间。两个游标只向前移动。
function* styledWords(text: string, spans: Span[]) {
  let index = 0, offset = 0
  for (const { word, continued } of wordChunks(text, measureLimit)) {
    const pieces: Span[] = []
    let remaining = word.length
    while (remaining > 0) {
      const span = spans[index]
      const length = Math.min(remaining, span.text.length - offset)
      pieces.push({ ...span, text: span.text.slice(offset, offset + length) })
      remaining -= length
      offset += length
      if (offset === span.text.length) { index++; offset = 0 }
    }
    yield { word, pieces, continued }
  }
}

// 阅读区沿用 CSS 的行高，字号比正文小的片段不会消除所在行的默认高度。
function layout(ctx: Context, node: CanvasNode, maxWidth: number, maxHeight: number, painting = false, maxRows = Infinity) {
  const base = nodeStyle(node), baseFont = fontOf(base)
  const rows: Row[] = []
  const empty = (): Row => ({ size: base.size, font: baseFont, width: 0, parts: [] })
  let row = empty(), width = 0, height = 0, count = 0
  const finish = () => {
    height += row.size * textLeading(node)
    if (painting) rows.push(row)
    row = empty()
    return ++count >= maxRows || height >= maxHeight
  }
  const wrap = (advance: number) => {
    if (!row.width || row.width + advance <= maxWidth) return false
    width = maxWidth
    return finish()
  }
  const cache = new Map<string, number>()
  let current = ''
  const measure = (font: string, value: string) => {
    const key = font + value
    const known = cache.get(key)
    if (known !== undefined) return known
    if (font !== current) ctx.font = current = font
    const advance = ctx.measureText(value).width
    if (cache.size < 2048) cache.set(key, advance)
    return advance
  }
  const total = (spans: Span[]) => spans.reduce((sum, s) => sum + measure(s.font, s.text), 0)
  const append = (span: Span, text = span.text, advance = measure(span.font, text)) => {
    if (span.size > row.size) { row.size = span.size; row.font = span.font }
    row.width += advance
    width = Math.max(width, row.width)
    if (!painting) return
    const last = row.parts.at(-1)
    if (last?.style === span.style && last.text && text) {
      last.text += text
      last.width += advance
    } else {
      row.parts.push({ ...span, text, width: advance })
    }
  }
  outer: for (const spans of paragraphs(node, base)) {
    const text = spans.map(s => s.text).join('')
    // 短段落整段测量，保留字距。只有放不下时才分词、拆字素。
    if (text.length <= measureLimit && !text.includes('\t') && total(spans) <= maxWidth) {
      for (const span of spans) append(span)
      if (finish()) break
      continue
    }
    let previous = '', previousFont = ''
    for (const { word, pieces, continued } of styledWords(text, spans)) {
      if (word === '\t') {
        const space = measure(baseFont, ' ')
        if (wrap(nextTab(row.width, space) - row.width)) break outer
        append(pieces[0], '', nextTab(row.width, space) - row.width)
        continue
      }
      if (!continued) {
        const needed = word.length <= measureLimit ? total(pieces) : Infinity
        if (wrap(needed)) break outer
        if (needed <= maxWidth) {
          for (const piece of pieces) append(piece)
          continue
        }
        previous = ''
      }
      // 同一字体的相邻字素保持字距，即使跨行、改色或分段读取。
      for (const piece of pieces) {
        if (previousFont !== piece.font) previous = ''
        previousFont = piece.font
        for (const { segment } of graphemes.segment(piece.text)) {
          const advance = measure(piece.font, previous + segment) - measure(piece.font, previous)
          if (wrap(advance)) break outer
          append(piece, segment, advance)
          previous = segment
        }
      }
    }
    if (finish()) break
  }
  return { rows, width: Math.min(width, maxWidth), height: Math.min(height, maxHeight), base, count }
}

export function measureRichText(ctx: Context, node: CanvasNode, maxWidth: number) {
  const { width, height } = measureRichRows(ctx, node, maxWidth, Infinity)
  return { width, height }
}

export function measureRichRows(ctx: Context, node: CanvasNode, maxWidth: number, maxRows: number) {
  ctx.save()
  const { width, height, count } = layout(ctx, node, maxWidth, maxRows === Infinity ? 10_000 : Infinity, false, maxRows + 1)
  ctx.restore()
  return { width, height, count }
}

export function paintRichText(ctx: Context, node: CanvasNode) {
  const { x, y, width, height } = textRegion(node)
  ctx.save()
  if (node.textAngle) {
    ctx.translate(x + width / 2, y + height / 2)
    ctx.rotate(node.textAngle * Math.PI / 180)
    ctx.translate(-x - width / 2, -y - height / 2)
  }
  ctx.beginPath()
  ctx.rect(x, y, width, height)
  ctx.clip()
  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'
  if (node.shape === 'mind' && node.description !== undefined) {
    const title = measureRichText(ctx, node, width)
    const note = descriptionNode(node)
    const detail = measureRichText(ctx, note, Math.max(1, width - noteIndent))
    const area = descriptionArea(node, { title: title.height, note: detail.height }, { x, y, width, height })
    paintRows(ctx, node, x, area.y - noteGap - title.height, width, title.height)
    ctx.fillStyle = '#8F959E'
    ctx.fillRect(x, area.y, 2, area.height)
    ctx.globalAlpha *= .55
    paintRows(ctx, note, area.x, area.y, area.width, area.height)
  } else paintRows(ctx, node, x, y, width, height)
  ctx.restore()
}

function paintRows(ctx: Context, node: CanvasNode, x: number, y: number, width: number, height: number) {
  const lines = layout(ctx, node, width, height, true)
  const leading = textLeading(node)
  let top = y + (height - lines.height) * (node.vertical === 'top' ? 0 : node.vertical === 'bottom' ? 1 : .5)
  const metrics = new Map<string, { up: number; down: number }>()
  const bounds = ({ font, size }: Row | Part) => {
    ctx.font = font
    const known = metrics.get(font)
    if (known) return known
    const m = ctx.measureText('M')
    const box = { up: m.fontBoundingBoxAscent ?? size * .8, down: m.fontBoundingBoxDescent ?? size * .2 }
    metrics.set(font, box)
    return box
  }
  for (const row of lines.rows) {
    let left = x + (width - row.width) * (lines.base.align === 'left' ? 0 : lines.base.align === 'right' ? 1 : .5)
    const { up, down } = bounds(row)
    const baseline = top + row.size * leading / 2 + (up - down) / 2
    for (const part of row.parts) {
      const { size, style, text, width } = part
      const box = bounds(part)
      if (style.highlight && style.highlight !== 'transparent') {
        ctx.fillStyle = style.highlight
        ctx.fillRect(left, baseline - box.up, width, box.up + box.down)
      }
      ctx.fillStyle = style.ink ?? lines.base.ink
      ctx.fillText(text, left, baseline)
      const thickness = Math.max(1, size / 16)
      if (style.underline) ctx.fillRect(left, baseline + size * .1, width, thickness)
      if (style.strike) ctx.fillRect(left, baseline - size * .28, width, thickness)
      left += width
    }
    top += row.size * leading
  }
}
