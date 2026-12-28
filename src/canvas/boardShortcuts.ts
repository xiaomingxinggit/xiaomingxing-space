import { isFigure } from './shapes'
import { formatCaption } from './captionStyle'
import type { CanvasDocument, CanvasEdge, CanvasNode } from '../../shared/board-types'
import { foldTree, isAutoMind, reflowMind } from './mindLayout'
import { clamp } from './boardModel'
import { allowsInline, clearRuns } from './textRuns'
import { formatTable, tableCellNode } from './boardTable'
import { growText } from './boardText'
import { pickGroups } from './boardCommands'
import { carrySwimlanes } from './swimlane'
import { edgeStyle, nodeStyle } from './drawing'
import { connectorStyle } from './edgeStyle'

export function togglePicked(current: string[], inside: string[]) {
  const picked = new Set(current)
  for (const id of inside) {
    if (picked.has(id)) picked.delete(id)
    else picked.add(id)
  }
  return [...picked]
}

export function selectGroupMember(doc: CanvasDocument, ids: string[], enter: boolean) {
  if (!ids.length) return ids
  const group = pickGroups(doc, [ids[0]])
  if (group.length < 2) return ids
  if (!enter) return ids.length === 1 ? group : ids
  return ids.length === group.length && ids.every(id => group.includes(id)) ? [ids[0]] : ids
}

export function visibleAncestors(doc: CanvasDocument, ids: string[]) {
  const parents = new Map(doc.edges.filter(e => e.mind).map(e => [e.toNode, e.fromNode]))
  const path = new Set<string>()
  for (const id of ids) {
    let parent = parents.get(id)
    while (parent && !path.has(parent)) {
      path.add(parent)
      parent = parents.get(parent)
    }
  }
  if (!doc.nodes.some(n => n.collapsed && path.has(n.id))) return doc
  return { ...doc, nodes: doc.nodes.map(n => n.collapsed && path.has(n.id) ? { ...n, collapsed: false } : n) }
}

export function treeFold(doc: CanvasDocument, node: CanvasNode) {
  return foldTree(doc, node.id)
}

const styleKeys = ['color', 'fill', 'autoBorder', 'fillOpacity', 'strokeOpacity', 'ink', 'size', 'stroke', 'bold', 'italic', 'dash', 'opacity',
  'align', 'strike', 'underline', 'list', 'autoSize', 'highlight', 'vertical', 'textAngle'] as const
export type StylePatch = Pick<CanvasNode, typeof styleKeys[number]>

function clearTextOverrides(node: CanvasNode, keys: string[]) {
  return {
    ...(node.runs && { runs: clearRuns(node.runs, keys) }),
    ...(node.descriptionRuns && { descriptionRuns: clearRuns(node.descriptionRuns, keys) }),
  }
}

export function updateStyle(doc: CanvasDocument, selection: string[], patch: StylePatch, cell?: string): CanvasDocument {
  const keys = styleKeys.filter(key => key in patch)
  if (!keys.length) return doc
  const style = Object.fromEntries(keys.map(key => [key, patch[key]]))
  const ids = new Set(selection)
  const nodes = doc.nodes.map(n => {
    if (n.locked || !ids.has(n.id) || n.shape === 'anchor') return n
    if (n.material) {
      const next: CanvasNode = { ...n }
      if ('opacity' in patch) next.opacity = patch.opacity
      if (n.material.startsWith('iconpark:') && patch.color) next.color = patch.color
      return next.color === n.color && next.opacity === n.opacity ? n : next
    }
    if (n.shape === 'table') return formatTable(n, ids.size === 1 ? cell : undefined, style)
    const reset = n.shape === 'sticky' && patch.autoSize ? [...keys, 'size'] : keys
    const next = { ...n, ...style, ...clearTextOverrides(n, reset) }
    if (isFigure(n.shape)) {
      if (patch.fill) next.customFill = true
      if (patch.color && !patch.fill && patch.autoBorder === undefined) next.autoBorder = false
    }
    if (!allowsInline(n)) {
      delete next.highlight
      delete next.vertical
      delete next.textAngle
    }
    if (n.shape !== 'sticky') delete next.autoSize
    else if (patch.size !== undefined && patch.autoSize === undefined) next.autoSize = false
    if (patch.stroke !== undefined) next.stroke = clamp(patch.stroke, n.shape === 'pen' ? 1 : 0, n.shape === 'pen' ? 64 : 16)
    return next.runs !== n.runs || next.descriptionRuns !== n.descriptionRuns || next.autoSize !== n.autoSize
      || next.size !== n.size || next.bold !== n.bold || next.italic !== n.italic || next.list !== n.list
      ? growText(next) : next
  })
  return nodes.some((n, i) => doc.nodes[i] !== n) ? { ...doc, nodes } : doc
}

// 样式刷只传递外观。文字、位置、文件、锁定、组合和跳转均保留在原图元上。
export function copyAppearance(item: CanvasNode | CanvasEdge) {
  const { color, fill, ink, size, stroke, bold, italic, dash, opacity, align, strike, underline } =
    'type' in item ? nodeStyle(item) : edgeStyle(item)
  return { color, fill, ink, size, stroke, bold, italic, dash, opacity, align, strike, underline,
    autoBorder: 'type' in item ? item.autoBorder : undefined, fillOpacity: 'type' in item ? item.fillOpacity : undefined,
    strokeOpacity: 'type' in item ? item.strokeOpacity : undefined,
    highlight: 'type' in item ? item.highlight : undefined, vertical: 'type' in item ? item.vertical : undefined,
    textAngle: 'type' in item ? item.textAngle : undefined,
    autoSize: 'type' in item ? item.autoSize : undefined, list: 'type' in item ? item.list : undefined, connector: 'type' in item ? undefined : { ...connectorStyle(item), labelAlong: item.labelAlong } }
}

// 直接对选区操作不会经过文字编辑器的提交步骤，需要同步更新主题大小和分支位置。
export function reflowFormatted(doc: CanvasDocument, next: CanvasDocument) {
  if (doc.nodes === next.nodes) return next
  const topics = new Set<string>()
  next.nodes.forEach((node, i) => {
    if (doc.nodes[i] !== node && isAutoMind(node)) topics.add(node.id)
  })
  return topics.size ? reflowMind(next, topics) : next
}

export function pasteAppearance(doc: CanvasDocument, selection: string[], patch: ReturnType<typeof copyAppearance>, cell?: string) {
  const next = reflowFormatted(doc, updateStyle(doc, selection, patch, cell))
  const { color, fill, ink, size, stroke, bold, italic, dash, opacity, align, strike, underline } = patch
  const selected = new Set(selection)
  const edges = next.edges.map(e => !e.locked && selected.has(e.id)
    ? formatCaption(e, { ...patch.connector, color, fill, ink, size, align, strike, underline, stroke: clamp(stroke, 1, 16), bold, italic, dash, opacity }) : e)
  return edges.some((e, i) => e !== next.edges[i]) ? { ...next, edges } : next
}

const physicalKeys: Record<string, string> = {
  Digit1: '1', Digit2: '2', Digit7: '7', Digit8: '8', Equal: '=', BracketLeft: '[', BracketRight: ']',
  Slash: '/', Backslash: 'backslash', Period: '.', Comma: ',',
}

export function boardChord(event: KeyboardEvent) {
  const key = physicalKeys[event.code] ?? event.key.toLowerCase()
  const cmd = event.ctrlKey || event.metaKey
  const combo = (cmd ? 'mod+' : '') + (event.altKey ? 'alt+' : '') + (event.shiftKey ? 'shift+' : '') + key
  return { key, cmd, combo }
}

export const formatKeys: Record<string, TextFormat> = {
  'mod+b': 'bold', 'mod+i': 'italic', 'mod+u': 'underline',
  'shift+h': 'flipX', 'shift+v': 'flipY', 'mod+shift+7': 'number', 'mod+shift+8': 'bullet', 'mod+shift+.': 'quote',
  'mod+shift+x': 'strike', 'mod+shift+l': 'left', 'mod+shift+e': 'center', 'mod+shift+r': 'right',
  'alt+shift+.': 'larger', 'alt+shift+,': 'smaller',
}

export type TextFormat = 'bold' | 'italic' | 'underline' | 'left' | 'right' | 'center' | 'bullet' | 'number' | 'quote' | 'strike' | 'larger' | 'smaller'
  | 'flipX' | 'flipY'
export function textFormat(doc: CanvasDocument, selection: string[], action: TextFormat, cell?: string) {
  const ids = new Set(selection)
  if (action === 'flipX' || action === 'flipY') {
    const nodes = doc.nodes.map(n => !ids.has(n.id) || n.locked || n.shape === 'anchor' || n.shape === 'frame'
      ? n : { ...n, [action]: !n[action] })
    return nodes.some((n, i) => n !== doc.nodes[i]) ? carrySwimlanes(doc, nodes) : doc
  }
  if (action === 'bold' || action === 'italic' || action === 'underline') {
    const first = doc.nodes.find(n => ids.has(n.id) && !n.locked && !n.material && n.type === 'text' && n.shape !== 'anchor' && n.shape !== 'pen')
    if (first) {
      const patch = { [action]: !nodeStyle(tableCellNode(first, cell))[action] }
      return reflowFormatted(doc, updateStyle(doc, selection, patch, cell))
    }
    const edge = doc.edges.find(e => ids.has(e.id) && !e.locked)
    if (!edge) return doc
    const enabled = !edgeStyle(edge)[action]
    return { ...doc, edges: doc.edges.map(e => !e.locked && ids.has(e.id) ? formatCaption(e, { [action]: enabled }) : e) }
  }
  const active = doc.edges.find(e => ids.has(e.id) && !e.locked)
  if (active && !doc.nodes.some(n => ids.has(n.id) && n.shape !== 'anchor')) {
    const edges = doc.edges.map(e => {
      if (e.locked || !ids.has(e.id)) return e
      switch (action) {
        case 'left': case 'right': case 'center': return { ...e, align: action }
        case 'strike': return formatCaption(e, { strike: !active.strike })
        case 'larger': case 'smaller': return formatCaption(e, { size: clamp(edgeStyle(e).size + (action === 'larger' ? 2 : -2), 8, 128) })
        default: return e
      }
    })
    return edges.some((e, i) => e !== doc.edges[i]) ? { ...doc, edges } : doc
  }
  const nodes = doc.nodes.map(n => {
    if (!ids.has(n.id) || n.locked || n.shape === 'anchor') return n
    if (n.type !== 'text' || n.material || n.shape === 'pen') return n
    const effective = tableCellNode(n, ids.size === 1 ? cell : undefined)
    const apply = (patch: StylePatch) => n.shape === 'table' ? formatTable(n, ids.size === 1 ? cell : undefined, patch)
      : growText({ ...n, ...patch, ...clearTextOverrides(n, Object.keys(patch)) })
    switch (action) {
      case 'left': case 'right': case 'center': return apply({ align: action })
      case 'bullet': case 'number': case 'quote': return apply({ list: effective.list === action ? undefined : action })
      case 'strike': return apply({ strike: !effective.strike })
      case 'larger': case 'smaller': return apply({ ...(n.shape === 'sticky' && { autoSize: false }), size: clamp(nodeStyle(effective).size + (action === 'larger' ? 2 : -2), 8, 128) })
    }
  })
  return nodes.some((n, i) => doc.nodes[i] !== n) ? reflowFormatted(doc, { ...doc, nodes }) : doc
}
