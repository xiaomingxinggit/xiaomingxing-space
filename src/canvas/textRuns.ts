import { inlineKeys, type CanvasNode, type InlineStyle, type TextRange, type TextRun } from '../../shared/board-types'

type Runs = TextRun[] | undefined

export function allowsInline(node: CanvasNode) {
  return node.type === 'text' && !['pen', 'anchor', 'emoji', 'comment', 'table', 'frame'].includes(node.shape ?? '')
}

function properties(value: InlineStyle): InlineStyle {
  const result: InlineStyle = {}
  for (const key of inlineKeys) if (value[key] !== undefined) Object.assign(result, { [key]: value[key] })
  return result
}

export function inlineStyle(runs: Runs, index: number): InlineStyle {
  const current = runs?.find(run => run.from <= index && run.to > index)
  return current ? properties(current) : {}
}

// 区间索引与浏览器的 selectionStart / selectionEnd 一致。省略未覆盖的常规文字。
function append(out: TextRun[], from: number, to: number, style: InlineStyle) {
  if (from >= to) return
  const normalized = properties(style)
  if (!Object.keys(normalized).length) return
  const last = out.at(-1)
  if (last && from === last.to && inlineKeys.every(key => normalized[key] === last[key])) last.to = to
  else out.push({ from, to, ...normalized })
}

export function changeRuns(runs: Runs, range: TextRange, patch: InlineStyle): Runs {
  const { from, to } = range
  if (from >= to) return runs
  const out: TextRun[] = []
  let start = from
  for (const run of runs ?? []) {
    if (run.from < from) append(out, run.from, Math.min(from, run.to), run)
    if (run.to <= from) continue
    if (run.from > start) append(out, start, Math.min(to, run.from), patch)
    append(out, Math.max(from, run.from), Math.min(to, run.to), { ...run, ...patch })
    start = Math.min(to, run.to)
    if (run.to > to) append(out, Math.max(run.from, to), run.to, run)
  }
  append(out, start, to, patch)
  return out.length ? out : undefined
}

export function clearRuns(runs: Runs, keys: string[]): Runs {
  if (!runs?.length || !keys.some(k => inlineKeys.some(key => key === k))) return runs
  const out: TextRun[] = []
  for (const run of runs) {
    const style = properties(run)
    for (const k of inlineKeys) if (keys.includes(k)) delete style[k]
    append(out, run.from, run.to, style)
  }
  return out.length ? out : undefined
}

function remapEdits(runs: TextRun[], visit: (edit: (from: number, to: number, length: number) => void) => void): Runs {
  const out: TextRun[] = []
  let cursor = 0, i = 0, delta = 0
  function unchanged(until: number) {
    while (i < runs.length) {
      const run = runs[i]
      if (run.from >= until) break
      append(out, Math.max(cursor, run.from) + delta, Math.min(until, run.to) + delta, run)
      if (run.to > until) break
      i++
    }
  }
  visit((from, to, length) => {
    unchanged(from)
    const run = runs[i]
    // 在标记文字内部插入或替换时沿用该处样式，不给前置或后置的新文字着色。
    if (run && (from > run.from || (from === run.from && from < to)) && to <= run.to) {
      append(out, from + delta, from + delta + length, run)
    }
    cursor = to
    while (i < runs.length && runs[i].to <= to) i++
    delta += length - (to - from)
  })
  unchanged(Infinity)
  return out.length ? out : undefined
}

// 选区来自改动前的原文。输入法或自动更正可能实际改了别处，先核对两侧未改动的文字。
export function matchesEdit(before: string, after: string, { from, to }: TextRange) {
  const end = to + after.length - before.length
  const boundary = (text: string, index: number) => !/[\udc00-\udfff]/.test(text.charAt(index))
  return Number.isInteger(from) && Number.isInteger(to) && from >= 0 && from <= to && to <= before.length
    && from <= end && boundary(before, from) && boundary(before, to) && boundary(after, from) && boundary(after, end)
    && after.startsWith(before.slice(0, from)) && after.endsWith(before.slice(to))
}

export function remapRuns(before: string, after: string, runs: Runs, edit?: TextRange): Runs {
  if (before === after || !runs?.length) return runs
  if (edit && matchesEdit(before, after, edit)) {
    const { from, to } = edit
    return remapEdits(runs, apply => apply(from, to, to - from + after.length - before.length))
  }
  const limit = Math.min(before.length, after.length)
  let start = 0, suffix = 0
  while (start < limit && before[start] === after[start]) start++
  if (start && /[\ud800-\udbff]/.test(before.charAt(start - 1))) start--
  while (suffix < limit - start && before.at(-1 - suffix) === after.at(-1 - suffix)) suffix++
  if (suffix && /[\udc00-\udfff]/.test(before.charAt(before.length - suffix))) suffix--
  return remapEdits(runs, apply => apply(start, before.length - suffix, after.length - start - suffix))
}

// 顺序映射样式边界。只有命中跨段时才需要按字素分配新文字，避免拆开组合表情。
export function replaceRuns(text: string, edits: TextRange[] | RegExp, value: string, runs: Runs): Runs {
  if (!runs?.length) return runs
  const matches = edits instanceof RegExp
    ? Array.from(text.matchAll(edits), m => ({ from: m.index, to: m.index + m[0].length })) : edits
  if (!matches.length) return runs
  let i = 0, delta = 0
  let source: number[] | undefined, target: number[] | undefined, cursor = 0
  let clusters: Intl.Segmenter | undefined
  function boundaries(s: string) {
    clusters ??= new Intl.Segmenter('zh', { granularity: 'grapheme' })
    const positions = Array.from(clusters.segment(s), c => c.index)
    positions.push(s.length)
    return positions
  }
  function boundary(index: number) {
    while (i < matches.length && matches[i].to <= index) {
      const { from, to } = matches[i++]
      delta += value.length - (to - from)
      source = undefined
      cursor = 0
    }
    const item = matches[i]
    if (!item || index <= item.from) return index + delta
    source ??= boundaries(text.slice(item.from, item.to))
    target ??= boundaries(value)
    while (source[cursor] < index - item.from) cursor++
    const cut = Math.round(cursor * (target.length - 1) / (source.length - 1))
    return item.from + delta + target[cut]
  }
  const out: TextRun[] = []
  for (const run of runs) {
    append(out, boundary(run.from), boundary(run.to), run)
  }
  return out.length ? out : undefined
}
