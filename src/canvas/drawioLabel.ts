import type { InlineStyle, TextRun } from '../../shared/board-types'
import { clamp } from './boardModel'
import { drawioColor } from './drawioStyle'

const entities: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', hellip: '…', bull: '•',
}

function decode(value: string) {
  return value.replace(/&(#[0-9]{1,7}|#x[0-9a-f]{1,6}|[a-z]{2,8});/gi, (raw, code: string) => {
    if (!code.startsWith('#')) return Object.hasOwn(entities, code) ? entities[code] : raw
    const n = /^#x/i.test(code) ? parseInt(code.slice(2), 16) : Number(code.slice(1))
    return n <= 0x10ffff ? String.fromCodePoint(n) : raw
  })
}

function inline(tag: string, attrs: string, parent?: InlineStyle): InlineStyle {
  const style = { ...parent }
  if (tag === 'b' || tag === 'strong' || /font-weight:\s*(bold|[6-9]00)/i.test(attrs)) style.bold = true
  if (tag === 'i' || tag === 'em' || /font-style:\s*italic/i.test(attrs)) style.italic = true
  const decoration = /text-decoration(?:-line)?\s*:\s*([^;"']+)/i.exec(attrs)?.[1] ?? ''
  if (tag === 'u' || /\bunderline\b/i.test(decoration)) style.underline = true
  if (['s', 'strike', 'del'].includes(tag) || /\bline-through\b/i.test(decoration)) style.strike = true
  const color = drawioColor(/(?:^|[\s;"'])color\s*[:=]\s*["']?([a-z-]+\([^);"']*\)|[^\s;"']+)/i.exec(attrs)?.[1])
  const background = drawioColor(/(?:^|[\s;"'])background-color\s*:\s*([^;"']+)/i.exec(attrs)?.[1])
  const size = /font-size:\s*(\d+)px/i.exec(attrs)
  if (color) style.ink = color
  if (background) style.highlight = background
  if (size) style.size = clamp(Number(size[1]), 8, 128)
  return style
}

// 不把标签交给 HTML 解析器。只提取文字和有限的格式，链接、事件及其他属性不会进入文档。
export function drawioLabel(value: string): { text: string; runs?: TextRun[] } {
  const stack: InlineStyle[] = [], runs: TextRun[] = []
  let text = '', offset = 0, newline = false
  function append(part: string) {
    if (!part) return
    if (newline && text && !text.endsWith('\n')) text += '\n'
    newline = false
    const from = text.length
    text += decode(part)
    const style = stack.at(-1)
    if (style && Object.keys(style).length) runs.push({ ...style, from, to: text.length })
  }
  for (const match of value.matchAll(/<(\/?)([a-z][a-z0-9]*)\b([^<>]*)>/gi)) {
    append(value.slice(offset, match.index))
    offset = match.index + match[0].length
    const tag = match[2].toLowerCase(), attrs = match[3]
    if (/^(img|script|link|iframe|object|embed|svg|video|audio|style|source)$/.test(tag)
      || /url\s*\(|javascript:|\son\w+\s*=/i.test(attrs)) throw new Error('Draw.io 标签中含有脚本或外部资源。')
    if (tag === 'br') { text += '\n'; newline = false; continue }
    if (/^(div|p|li|h[1-6]|tr|hr|blockquote)$/.test(tag)) newline = true
    if (tag === 'hr' || attrs.endsWith('/')) continue
    if (match[1]) stack.pop()
    else stack.push(inline(tag, attrs, stack.at(-1)))
  }
  append(value.slice(offset))
  return { text, runs: runs.length ? runs : undefined }
}
