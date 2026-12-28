import { inlineKeys, type CanvasNode, type InlineStyle, type TextRange, type TextRun } from '../../shared/board-types'
import { validBoardLink } from '../../shared/canvas-format'
import type { TextNode } from './boardModel'
import { changeRuns, matchesEdit, remapRuns, replaceRuns } from './textRuns'

// 编辑区以 LF 计数。旧文件的两组区间各自相对原字段，在拼接前分别转换。
export function normalizeMind(node: TextNode): TextNode {
  const { text, description, runs, descriptionRuns } = node
  if (!text.includes('\r') && !description?.includes('\r')) return node
  const next = { ...node }
  if (text.includes('\r')) {
    next.text = text.replace(/\r\n?/g, '\n')
    if (runs) next.runs = replaceRuns(text, /\r\n?/g, '\n', runs)
  }
  if (description?.includes('\r')) {
    next.description = description.replace(/\r\n?/g, '\n')
    if (descriptionRuns) next.descriptionRuns = replaceRuns(description, /\r\n?/g, '\n', descriptionRuns)
  }
  return next
}

// 临时合并两段文字供显示和编辑。删掉独立的描述字段，防止二次拼接。
function combined(source: TextNode): TextNode {
  if (source.description === undefined) return source
  const { description, descriptionRuns, ...view } = source
  const start = view.text.length + 1
  view.text += '\n' + description
  if (descriptionRuns?.length) view.runs = [...(view.runs ?? []),
    ...descriptionRuns.map(run => ({ ...run, from: run.from + start, to: run.to + start }))]
  return view
}

export function mindText(node: TextNode): TextNode
export function mindText(node: CanvasNode): CanvasNode
export function mindText(node: CanvasNode): CanvasNode {
  return node.shape === 'mind' && node.type === 'text' ? combined(normalizeMind(node)) : node
}

// 保留旧标题中位于编辑范围两侧的换行。只有本次插入的换行或原有的描述分隔符才拆开标题。
function separator(title: string, before: string, after: string, edit?: TextRange) {
  if (!title.includes('\n')) return after.indexOf('\n')
  const delta = after.length - before.length
  let from = 0, to = before.length
  if (edit && matchesEdit(before, after, edit)) {
    from = edit.from
    to = edit.to
  } else {
    while (from < before.length && before[from] === after[from]) from++
    while (to > from && to + delta > from && before[to - 1] === after[to + delta - 1]) to--
  }
  if (from > title.length) return title.length
  const first = after.indexOf('\n', from)
  if (first < 0 || to > title.length || first < to + delta) return first
  return title.length < before.length ? title.length + delta : -1
}

function splitView(view: TextNode, at: number): TextNode {
  if (at < 0) return view
  const { text, runs, ...base } = view
  const head: TextRun[] = [], tail: TextRun[] = []
  const start = at + 1
  for (const run of runs ?? []) {
    if (run.from < at) head.push({ ...run, to: Math.min(run.to, at) })
    if (run.to > start) tail.push({ ...run, from: Math.max(0, run.from - start), to: run.to - start })
  }
  return { ...base, text: text.slice(0, at), description: text.slice(start),
    ...(head.length && { runs: head }), ...(tail.length && { descriptionRuns: tail }) }
}

export function writeMindText(node: TextNode, value: string, edit?: TextRange): TextNode {
  if (node.locked || node.shape !== 'mind') return node
  const source = normalizeMind(node), view = combined(source)
  const text = value.replace(/\r\n?/g, '\n')
  if (text === view.text) return source
  const at = separator(source.text, view.text, text, edit)
  const runs = remapRuns(view.text, text, view.runs, edit)
  return splitView({ ...view, text, runs }, at)
}

export function styleMindText(node: TextNode, range: TextRange, patch: InlineStyle): TextNode {
  if (node.locked || node.shape !== 'mind' || range.from >= range.to || !inlineKeys.some(key => key in patch)
    || (patch.href !== undefined && !validBoardLink(patch.href))) return node
  const source = normalizeMind(node), view = combined(source)
  const at = source.description === undefined ? -1 : source.text.length
  // 与文本替换共用区间和表情边界校验。标题与描述之间的换行本身不保存格式。
  if ((range.from === at && range.to === at + 1) || !matchesEdit(view.text, view.text, range)) return node
  return splitView({ ...view, runs: changeRuns(view.runs, range, patch) }, at)
}
