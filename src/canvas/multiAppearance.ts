import type { CanvasDocument, Shape } from '../../shared/board-types'
import { updateStyle, type StylePatch } from './boardShortcuts'
import { nodeStyle } from './drawing'
import { borderColor, convertFigure } from './figurePaint'
import type { MultiSelection } from './multiSelection'

export function multiStyleTargets({ nodes }: MultiSelection) {
  const text = nodes.filter(n => n.type === 'text' && !n.material && n.shape !== 'pen')
  const pens = nodes.filter(n => n.shape === 'pen')
  const icons = nodes.filter(n => n.material?.startsWith('iconpark:'))
  const subjects = text.length ? text : pens
  return { text, icons, subjects, first: subjects[0] ?? icons[0] ?? nodes[0] }
}

export function applyMultiAppearance(doc: CanvasDocument, multi: MultiSelection, patch: StylePatch | { shape: Shape }, signature?: string) {
  if (multi.locked || !multi.nodes.length) return doc
  if ('shape' in patch) {
    const ids = new Set(multi.nodes.map(n => n.id))
    const nodes = doc.nodes.map(n => ids.has(n.id) ? convertFigure(n, patch.shape, signature) : n)
    return nodes.some((n, i) => n !== doc.nodes[i]) ? { ...doc, nodes } : doc
  }

  const { subjects, icons } = multiStyleTargets(multi)
  const targets = 'opacity' in patch ? multi.nodes : patch.color && !patch.fill ? [...subjects, ...icons] : subjects
  if (!targets.length) return doc
  const { color, ...rest } = patch
  const next = updateStyle(doc, targets.map(n => n.id), patch.fill ? rest : patch)
  if (next === doc || !patch.fill && !patch.color && !patch.dash) return next
  // 单选色板会附带当前图形的描边和粗细。多选时按每个图形自己的属性计算。
  const nodes = next.nodes.map((n, i) => {
    const before = doc.nodes[i]
    if (before === n || n.material) return n
    if (patch.fill) return before.autoBorder ? { ...n, color: borderColor(patch.fill) } : n
    const style = nodeStyle(before)
    return { ...n, stroke: style.stroke || 2,
      ...(color && { autoBorder: !!patch.autoBorder, color: patch.autoBorder ? borderColor(style.fill) : color }) }
  })
  return { ...next, nodes }
}
