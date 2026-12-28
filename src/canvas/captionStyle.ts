import { inlineKeys, type CanvasEdge, type CanvasNode, type TextRange } from '../../shared/board-types'
import { changeRuns, clearRuns, inlineStyle, remapRuns } from './textRuns'

// 文字仍在连线上。借用文字框的选区、链接和行布局，不往画板中增加额外图形。
export function captionText(edge: CanvasEdge, width = 1, height = 1): CanvasNode {
  const { id, label, ink, bold, italic, underline, strike, runs } = edge
  return { id, type: 'text', shape: 'text', text: label ?? '', x: 0, y: 0, width, height, autoWidth: false,
    size: edge.size ?? 14, align: edge.align ?? 'center', ink, bold, italic, underline: !!edge.href || underline, strike, runs }
}

export function changeCaption(edge: CanvasEdge, value: string, edit?: TextRange) {
  const label = value.trim() ? value : ''
  if (label === (edge.label ?? '')) return edge
  return { ...edge, label, ...(edge.runs && { runs: label ? remapRuns(edge.label ?? '', label, edge.runs, edit) : undefined }),
    ...(!label && { href: undefined }) }
}

export function captionSelection(edge: CanvasEdge, range?: TextRange) {
  if (!range || !edge.runs?.length) return edge
  const style = inlineStyle(edge.runs, range.from === range.to ? Math.max(0,range.from - 1) : range.from)
  return { ...edge, ...style, fill: style.highlight ?? edge.fill }
}

export function partialCaption(edge: CanvasEdge, range?: TextRange): range is TextRange {
  const length = edge.label?.length ?? 0
  return !!range && range.from >= 0 && range.to <= length && range.to > range.from && range.to - range.from < length
}

export function formatCaption(edge: CanvasEdge, patch: Partial<CanvasEdge>, range?: TextRange): CanvasEdge {
  if (edge.locked) return edge
  if (partialCaption(edge, range) && ('fill' in patch || inlineKeys.some(k => k in patch))) {
    let { href, runs } = edge
    if ('href' in patch && href) {
      // 旧链接覆盖整条说明。首次单独改动其中一段时才拆分，左右两段继续指向原地址。
      runs = changeRuns(runs, {from:0,to:edge.label!.length}, { href })
      href = undefined
    }
    const style = 'fill' in patch ? { highlight: patch.fill } : patch
    return { ...edge, href, runs: changeRuns(runs, range, style) }
  }
  const keys = Object.keys(patch)
  if ('fill' in patch) keys.push('highlight')
  const runs = clearRuns(edge.runs, keys)
  return { ...edge, ...patch, ...(edge.runs && { runs }) }
}
