import { inlineKeys, type CanvasDocument, type CanvasNode, type InlineStyle, type TextRange } from '../../shared/board-types'
import { formatTableText } from './boardTable'
import { growText } from './boardText'
import { clamp } from './boardModel'
import { updateStyle, type StylePatch, type TextFormat } from './boardShortcuts'
import { allowsInline, changeRuns, inlineStyle } from './textRuns'
import { mindText, styleMindText } from './mindWriting'
import { nodeStyle } from './drawing'

export type TextPatch = StylePatch & Pick<InlineStyle, 'href'>

export function selectedTextStyle(node: CanvasNode, range?: TextRange) {
  if (!range || !allowsInline(node)) return node
  const view = mindText(node)
  if (!view.runs?.length) return node
  const pos = range.from === range.to ? Math.max(0, range.from - 1) : range.from
  const style = inlineStyle(view.runs, pos)
  return { ...node, ...style, ...(style.size && node.autoSize && { autoSize: false }) }
}

export function rangeFormat(node: CanvasNode, range: TextRange | undefined, action: TextFormat): TextPatch | undefined {
  if (!range || range.from === range.to || !allowsInline(node)) return
  const style = nodeStyle(selectedTextStyle(node, range))
  if (action === 'bold' || action === 'italic' || action === 'underline' || action === 'strike')
    return { [action]: !style[action] }
  if (action === 'larger' || action === 'smaller')
    return { size: clamp(style.size + (action === 'larger' ? 2 : -2), 8, 128) }
}

export function formatEditing(doc: CanvasDocument, node: CanvasNode, range: TextRange | undefined, patch: TextPatch, cell?: string) {
  if (node.locked || node.type !== 'text') return doc
  if (node.shape === 'table') {
    const next = formatTableText(node, cell, range, patch)
    return next === node ? doc : { ...doc, nodes: doc.nodes.map(n => n.id === node.id ? next : n) }
  }
  const length = mindText(node).text.length
  // 自动字号是便签属性。只清除选中文字的固定字号，保留其他片段的字号和链接。
  const auto = node.shape === 'sticky' && patch.autoSize
  if (!allowsInline(node) || !range || range.from === range.to || range.to > length || range.from < 0
    || (range.from === 0 && range.to === length && !('href' in patch))
    || (!auto && !inlineKeys.some(key => key in patch))) return updateStyle(doc, [node.id], patch, cell)
  const element = growText(node.shape === 'mind' ? styleMindText(node, range, patch)
    : { ...node, ...(auto && { autoSize: true }), runs: changeRuns(node.runs, range, auto ? { ...patch, size: undefined } : patch) })
  return { ...doc, nodes: doc.nodes.map(n => n.id === node.id ? element : n) }
}

export function alignment(node: CanvasNode) {
  return node.vertical === 'top' ? 'flex-start' : node.vertical === 'bottom' ? 'flex-end' : 'center'
}
