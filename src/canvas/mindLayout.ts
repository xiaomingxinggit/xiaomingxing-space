import { mindLayouts, type CanvasDocument, type CanvasEdge, type CanvasNode, type MindLayout,
  type MindLine, type MindShape, type Point, type Side } from '../../shared/board-types'
import type { BranchKind } from './boardCommands'
import { bounds, center, copySelection, moveSelection, offset, uid, type TextNode } from './boardModel'
import { measureRichText } from './richLayout'
import { descriptionNode, noteGap, noteIndent, textLeading, topicInset } from './mindGeometry'
import { displayText, nodeStyle } from './drawing'
import type { ToolPreset } from './ToolPalette'

const blue = '#5281ee'
const gap = 24
const distance = 60
const opposite: Record<Side, Side> = { left: 'right', right: 'left', top: 'bottom', bottom: 'top' }
export type MindChange = { layout?: MindLayout; mindLine?: MindLine }

export function isAutoMind(node: CanvasNode): node is TextNode & { layout: MindLayout } {
  return node.shape === 'mind' && node.type === 'text' && mindLayouts.some(layout => layout === node.layout)
}

function appearance(root: boolean) {
  return root
    ? { width: 104, height: 48, fill: blue, color: blue, ink: '#ffffff', size: 16, bold: true, stroke: 0 }
    : { width: 72, height: 28, fill: 'transparent', color: blue, size: 14, bold: false, stroke: 0 }
}

export function mindPreset(layout: MindLayout = 'mind-right'): ToolPreset {
  return { tool: 'mind', text: '', node: { ...appearance(true), layout, mindLine: 'rounded', align: 'center' } }
}

export function mindSides(doc: CanvasDocument, node: CanvasNode): Side[] {
  if (node.shape !== 'mind' || node.locked) return []
  const incoming = doc.edges.find(e => e.mind && e.toNode === node.id)
  switch (node.layout) {
    case 'mind-right': case 'mind-left': case 'mind-both':
      if (incoming) return [incoming.fromSide === 'left' ? 'left' : 'right']
      return node.layout === 'mind-left' ? ['left', 'right'] : ['right', 'left']
    case 'mind-down': case 'tree-right': case 'tree-left': case 'tree-both': case 'tree': return ['bottom']
    case 'timeline-horizontal': case 'timeline-vertical':
      return [incoming?.toSide ? opposite[incoming.toSide] : node.layout === 'timeline-horizontal' ? 'right' : 'bottom']
    default: return [incoming?.fromSide === 'left' ? 'left' : 'right']
  }
}

let measurement: CanvasRenderingContext2D | null | undefined
const textLimit = 360

// 浏览器使用与 PNG 一致的字素度量。无 Canvas 的环境保留全角与半角估算。
function measureTopic(node: TextNode, limit: number) {
  if (measurement) return measureRichText(measurement, node, limit)
  const size = nodeStyle(node).size
  let width = 0, lines = 0
  for (const value of displayText(node.text, node.list).split(/\r\n?|\n/)) {
    let used = 0
    lines++
    for (const [word] of value.matchAll(/\S+\s*|\s+/gu)) {
      let length = 0
      for (const c of word) length += size * (c.charCodeAt(0) < 128 ? .55 : 1)
      if (used && used + length > limit) { width = limit; used = 0; lines++ }
      used += length
      width = Math.max(width, Math.min(limit, used))
      if (used > limit) { lines += Math.ceil(used / limit) - 1; used = used % limit || limit }
    }
    if (lines > 1000) break
  }
  return { width, height: lines * size * textLeading(node) }
}

export const topicShape = (n: CanvasNode) => n.mindShape
  ?? (!n.stroke && n.fill === 'transparent' ? 'text' : 'round')

export function mindShapePatch(node: CanvasNode, mindShape: MindShape): Partial<CanvasNode> {
  if (mindShape === 'text') return { mindShape, stroke: 0, fill: 'transparent',
    ink: node.ink?.toLowerCase() === '#ffffff' ? undefined : node.ink }
  return { mindShape, ...(topicShape(node) === 'text' && { stroke: node.stroke || 2, color: node.color ?? blue }) }
}

function sizeTopic(node: TextNode, root: boolean) {
  if (typeof document !== 'undefined') measurement ??= document.createElement('canvas').getContext('2d')
  const media = node.mindMedia
  const left = media?.kind === 'icon' && media.position === 'left' ? media.size : 0
  const beneath = media?.kind === 'image' ? media.height : media && !left ? media.size : 0
  const title = measureTopic(node, textLimit)
  const note = node.description !== undefined ? measureTopic(descriptionNode(node), textLimit - noteIndent) : undefined
  const minimum = !node.text && !note ? nodeStyle(node).size * 4 : root ? 10 : 8
  const textWidth = Math.max(minimum, title.width, note ? note.width + noteIndent : 0)
  const textHeight = title.height + (note ? note.height + noteGap : 0)
  const vertical = node.textAngle === 90 || node.textAngle === 270
  const contentWidth = Math.ceil(vertical ? textHeight : textWidth)
  const contentHeight = vertical ? textWidth : textHeight
  const width = Math.min(10000, Math.max(topicInset(node) * 2 + contentWidth + (left ? left + 4 : 0),
    (media?.kind === 'image' ? media.width : beneath) + 16))
  const body = Math.max(root ? 48 : 28, Math.max(contentHeight, left) + (root ? 24 : 8)) + (beneath ? beneath + 8 : 0)
  const height = Math.min(10000, Math.ceil(body / 2) * 2)
  return width === node.width && height === node.height ? node : { ...node, width, height }
}

export type Topic = {
  node: TextNode; parent?: Topic; edge?: CanvasEdge; children: Topic[]
  blocked: boolean; span: number; side: Side
}

// 只在当前命令内保留树索引。保持边的顺序，避免图层升降重排兄弟节点。
function indexMind(doc: CanvasDocument) {
  const topics = new Map<string, Topic>()
  const locked = new Set(doc.nodes.filter(n => n.locked && n.group).map(n => n.group))
  for (const node of doc.nodes) {
    if (node.type !== 'text' || node.shape !== 'mind') continue
    topics.set(node.id, { node, children: [], blocked: !!node.locked || locked.has(node.group), span: 0, side: 'right' })
  }
  for (const edge of doc.edges) {
    if (!edge.mind && !edge.locked) continue
    const parent = topics.get(edge.fromNode), child = topics.get(edge.toNode)
    if (!parent || !child || edge.locked || (edge.mind && child.parent)) {
      if (parent) parent.blocked = true
      if (child) child.blocked = true
    }
    if (!edge.mind || !parent || !child || child.parent) continue
    child.parent = parent
    child.edge = edge
    parent.children.push(child)
  }
  return topics
}

function members(root: Topic) {
  const all = [root]
  for (const topic of all) {
    if (topic.blocked) return
    for (const child of topic.children) all.push(child)
  }
  return all
}

// 拖动只索引可编辑树，避免锁定项、折叠后代和成环数据成为落点。
export function movableTopics(doc: CanvasDocument) {
  const result = new Map<string, Topic>()
  for (const root of indexMind(doc).values()) {
    if (root.parent || !isAutoMind(root.node)) continue
    const all = members(root)
    if (!all || all.some(t => t.node.group || !isAutoMind(t.node))) continue
    for (const topic of all) {
      if (topic.parent && (topic.parent.node.collapsed || !result.has(topic.parent.node.id))) continue
      result.set(topic.node.id, topic)
    }
  }
  return result
}

// 每个主题只认一个父节点，遇到成环、多父节点或受保护的分支，整次修改都放弃。
function editable(topics: Map<string, Topic>, id: string) {
  const selected = topics.get(id)
  if (!selected) return
  let root = selected
  const seen = new Set<Topic>()
  while (root.parent) {
    if (seen.has(root) || root.parent.node.collapsed) return
    seen.add(root)
    root = root.parent
  }
  const all = members(root)
  if (all) return { root, selected, all }
}

function spread(items: Topic[]) {
  return items.reduce((span, t) => span + t.span, 0) + Math.max(0, items.length - 1) * gap
}

function place(topic: Topic, x: number, y: number, fromSide: Side, toSide = opposite[fromSide]) {
  const { node, edge } = topic
  x = Math.round(x)
  y = Math.round(y)
  if (node.x !== x || node.y !== y) topic.node = { ...node, x, y }
  if (edge && (edge.fromSide !== fromSide || edge.toSide !== toSide)) topic.edge = { ...edge, fromSide, toSide }
}

function fan(parent: Topic, children: Topic[], side: Side) {
  const node = parent.node
  const vertical = side === 'bottom' || side === 'top'
  let cursor = center(node)[vertical ? 'x' : 'y'] - spread(children) / 2
  for (const child of children) {
    const { width, height } = child.node
    const x = vertical ? cursor + (child.span - width) / 2
      : side === 'right' ? node.x + node.width + distance : node.x - distance - width
    const y = !vertical ? cursor + (child.span - height) / 2
      : side === 'bottom' ? node.y + node.height + distance : node.y - distance - height
    place(child, x, y, side)
    child.side = side
    cursor += child.span + gap
  }
}

function trunk(parent: Topic, layout: MindLayout) {
  const { node, children } = parent
  let y = node.y + node.height + gap
  for (const [index, child] of children.entries()) {
    const left = parent.parent ? parent.side === 'left' : layout === 'tree-left' || (layout === 'tree-both' && index % 2 === 1)
    child.side = left ? 'left' : 'right'
    const x = center(node).x + (left ? -distance - child.node.width : distance)
    place(child, x, y, 'bottom', opposite[child.side])
    y += child.span + gap
  }
}

function timeline(root: Topic, horizontal: boolean) {
  const { node, children } = root
  const start = center(node)
  let cursor = (horizontal ? node.x + node.width : node.y + node.height) + distance
  for (const [index, child] of children.entries()) {
    const { width, height } = child.node
    const middle = cursor + child.span / 2
    const first = index % 2 === 0
    child.side = horizontal ? first ? 'top' : 'bottom' : first ? 'right' : 'left'
    const x = horizontal ? middle - width / 2 : start.x + (first ? distance : -distance - width)
    const y = horizontal ? start.y + (first ? -distance - height : distance) : middle - height / 2
    place(child, x, y, horizontal ? 'right' : 'bottom', opposite[child.side])
    cursor += child.span + gap
  }
}

function arrangeTree(root: Topic, layout: MindLayout) {
  const vertical = layout === 'mind-down' || layout === 'timeline-horizontal'
  const tree = layout.startsWith('tree-')
  const visible = [root]
  for (const parent of visible) {
    if (!parent.node.collapsed) for (const child of parent.children) visible.push(child)
  }
  // 先从叶子向上计算各子树占用的空间，再从根向下分配位置。深链也不依赖调用栈。
  for (let i = visible.length - 1; i >= 0; i--) {
    const t = visible[i]
    t.node = sizeTopic(t.node, t === root)
    const size = vertical ? t.node.width : t.node.height
    const space = spread(t.children)
    t.span = t.node.collapsed || !space ? size : tree ? size + gap + space : Math.max(size, space)
  }
  root.side = vertical ? 'bottom' : layout === 'mind-left' ? 'left' : 'right'
  for (const parent of visible) {
    if (parent.node.collapsed || !parent.children.length) continue
    if (tree) trunk(parent, layout)
    else if (parent === root && layout.startsWith('timeline-')) timeline(root, vertical)
    else if (parent === root && !vertical) {
      fan(parent, parent.children.filter(c => c.edge?.fromSide === 'left'), 'left')
      fan(parent, parent.children.filter(c => c.edge?.fromSide !== 'left'), 'right')
    } else fan(parent, parent.children, parent.side)
  }
}

function write(doc: CanvasDocument, topics: Map<string, Topic>) {
  const nodes = doc.nodes.map(n => topics.get(n.id)?.node ?? n)
  const edges = doc.edges.map(e => {
    const edge = topics.get(e.toNode)?.edge
    return edge?.id === e.id ? edge : e
  })
  if (nodes.every((n, i) => n === doc.nodes[i]) && edges.every((e, i) => e === doc.edges[i])) return doc
  return { ...doc, nodes, edges }
}

export function reflowMind(doc: CanvasDocument, target?: string | ReadonlySet<string>) {
  const topics = indexMind(doc)
  if (typeof target === 'string') {
    const tree = editable(topics, target)
    if (!tree || !isAutoMind(tree.root.node)) return doc
    arrangeTree(tree.root, tree.root.node.layout)
  } else {
    for (const root of topics.values()) {
      if (root.parent || !isAutoMind(root.node)) continue
      const all = members(root)
      if (all && (!target || all.some(topic => target.has(topic.node.id)))) arrangeTree(root, root.node.layout)
    }
  }
  return write(doc, topics)
}

// “同级”以同一张导图、相同深度为准，不复制文本、描述、附件或折叠状态。
export function syncMindPeers(doc: CanvasDocument, id: string) {
  const topics = indexMind(doc)
  const tree = editable(topics, id)
  if (!tree || tree.selected === tree.root) return doc
  const { root, selected } = tree
  let peers = [root]
  for (let at = selected; at.parent; at = at.parent) peers = peers.flatMap(t => t.children)
  if (peers.length < 2) return doc
  const { mindShape, stroke, color, dash, fill, fillOpacity, strokeOpacity, autoBorder, ink, size, bold, italic,
    underline, strike, align, vertical, highlight } = selected.node
  for (const topic of peers) if (topic !== selected) topic.node = { ...topic.node, mindShape, stroke, color, dash,
    fill, fillOpacity, strokeOpacity, autoBorder, ink, size, bold, italic, underline, strike, align, vertical, highlight }
  if (isAutoMind(root.node)) arrangeTree(root, root.node.layout)
  return write(doc, topics)
}

export function changeMind(doc: CanvasDocument, id: string, patch: MindChange) {
  const topics = indexMind(doc)
  const tree = editable(topics, id)
  if (!tree) return doc
  const { root, all } = tree
  const layout = patch.layout !== root.node.layout ? patch.layout : undefined
  const mindLine = patch.mindLine ?? root.node.mindLine ?? 'rounded'
  if (!layout && (!patch.mindLine || root.node.mindLine === patch.mindLine)) return doc
  for (const topic of all) {
    topic.node = { ...topic.node, mindLine, ...(layout && { layout }) }
    const { edge } = topic
    if (edge) topic.edge = { ...edge, line: mindLine, control: undefined }
  }
  // 切换横向布局时重新指定第一层的方向。后续按实际点击的左右端点生长。
  if (layout === 'mind-both' || layout === 'mind-left' || layout === 'mind-right') {
    root.children.forEach((child, i) => {
      const left = layout === 'mind-left' || (layout === 'mind-both' && i % 2)
      child.edge = { ...child.edge!, fromSide: left ? 'left' : 'right' }
    })
  }
  if (layout) arrangeTree(root, layout)
  return write(doc, topics)
}

export function foldTree(doc: CanvasDocument, id: string) {
  const tree = editable(indexMind(doc), id)
  if (!tree || !tree.root.children.length) return doc
  const collapsed = !tree.root.node.collapsed
  const ids = new Set(tree.all.filter(t => t.children.length).map(t => t.node.id))
  return { ...doc, nodes: doc.nodes.map(n => ids.has(n.id) ? { ...n, collapsed } : n) }
}

export function foldMind(doc: CanvasDocument, id: string) {
  const topics = indexMind(doc)
  const tree = editable(topics, id)
  if (!tree || !tree.selected.children.length) return doc
  const { selected, root } = tree
  selected.node = { ...selected.node, collapsed: !selected.node.collapsed }
  if (isAutoMind(root.node)) arrangeTree(root, root.node.layout)
  return write(doc, topics)
}

// 旧图仍由原来的自由排版命令处理，不因编辑而改变已有内容的位置。
export function insertMind(doc: CanvasDocument, id: string, kind: BranchKind, side?: Side) {
  const tree = editable(indexMind(doc), id)
  if (!tree) return doc
  const { selected, root } = tree
  if (!isAutoMind(root.node)) return
  const { node, edge: incoming } = selected
  const layout = root.node.layout, mindLine = root.node.mindLine ?? 'rounded'
  const parent = kind === 'parent', sibling = kind === 'sibling' && !!incoming
  const source = sibling ? selected.parent! : selected
  const child: TextNode = { ...appearance(parent && !incoming), id: uid(), shape: 'mind', align: 'center',
    layout, mindLine, text: '', type: 'text', x: node.x, y: node.y, group: source.node.group }
  const nodes = doc.nodes.map(n => n === source.node && !parent && n.collapsed ? { ...n, collapsed: false } : n)
  nodes.push(child)
  const edges = doc.edges.map(e => parent && e === incoming ? { ...e, toNode: child.id } : e)
  const left = layout === 'mind-left' || (layout === 'mind-both' && source.children.length % 2)
  const fromSide = side ?? (sibling ? incoming.fromSide : undefined) ?? (left ? 'left' : 'right')
  const edge: CanvasEdge = { id: uid(), mind: true, fromNode: parent ? child.id : source.node.id,
    toNode: parent ? node.id : child.id, fromSide, line: mindLine, stroke: 2, color: blue, toEnd: 'none' }
  edges.splice(sibling ? edges.indexOf(incoming) + 1 : edges.length, 0, edge)
  return reflowMind({ ...doc, nodes, edges }, child.id)
}

// 图标直接插入单主题。展开后选图例才一次插入图例上的起始分支。
export function seedMind(doc: CanvasDocument, root: CanvasNode): CanvasDocument {
  if (!isAutoMind(root) || root.locked || !doc.nodes.some(n => n.id === root.id)
    || doc.edges.some(e => e.mind && (e.fromNode === root.id || e.toNode === root.id))) return doc
  const layout = root.layout
  const count = layout === 'mind-both' || layout === 'tree-both' ? 6 : 3
  const nodes = [...doc.nodes], edges = [...doc.edges]
  const mindLine = root.mindLine ?? 'rounded'
  for (let i = 0; i < count; i++) {
    const id = uid()
    nodes.push({ ...appearance(false), type: 'text', shape: 'mind', id, text: '', align: 'center',
      layout, mindLine, x: root.x, y: root.y })
    edges.push({ id: uid(), fromNode: root.id, toNode: id, mind: true, stroke: 2, color: blue, line: mindLine,
      fromSide: layout === 'mind-left' || (layout === 'mind-both' && i % 2) ? 'left' : 'right', toEnd: 'none' })
  }
  return reflowMind({ ...doc, nodes, edges }, root.id)
}

export function rootStyle<T extends CanvasNode>(n: T, asRoot: boolean): T {
  if (n.mindShape) return n
  if (asRoot && n.fill === 'transparent' && !n.ink) return { ...n, fill: blue, ink: '#ffffff' }
  if (!asRoot && n.fill === blue && n.ink === '#ffffff') return { ...n, fill: 'transparent', ink: undefined }
  return n
}

// 拖动副本和快捷键复制沿用空白粘贴的根样式。锁住的分支不做局部复制。
export function duplicateTopics(part: CanvasDocument, delta?: Point) {
  if (!part.nodes.length || !part.nodes.every(isAutoMind)) return
  const copy = pasteMind({ spaceBoard: 1, nodes: [], edges: [] }, part)
  if (delta && copy) copy.doc = moveSelection(copy.doc, copy.doc.nodes.map(n => n.id), delta)
  return copy
}

// 粘贴只接入独立的主题树。卡片、多种元素混选和手工导图沿用普通图元粘贴。
export function pasteMind(doc: CanvasDocument, part: CanvasDocument, target?: string, at?: Point) {
  if (!part.nodes.length || !part.nodes.every(isAutoMind)) return
  const tree = target ? editable(indexMind(doc), target) : undefined
  if (target && (!tree || !isAutoMind(tree.root.node))) return
  const copy = copySelection(part, part.nodes.map(n => n.id), { x: 0, y: 0 })
  const topics = indexMind(copy)
  const roots = [...topics.values()].filter(t => !t.parent)
  const seen = new Set<string>()
  for (const root of roots) {
    const membersOfRoot = members(root)
    if (!membersOfRoot) return
    for (const topic of membersOfRoot) seen.add(topic.node.id)
  }
  if (seen.size !== part.nodes.length) return
  const added = roots.map(r => r.node.id)
  if (tree && isAutoMind(tree.root.node)) {
    const layout = tree.root.node.layout, line = tree.root.node.mindLine ?? 'rounded'
    const { selected } = tree
    const copiedRoots = new Set(added)
    copy.nodes = copy.nodes.map(n => ({ ...(copiedRoots.has(n.id) ? rootStyle(n, false) : n), layout,
      mindLine: line, group: selected.node.group }))
    copy.edges = copy.edges.map(e => e.mind ? { ...e, line, control: undefined } : e)
    const sides = mindSides(doc, selected.node)
    for (const [i, root] of roots.entries()) {
      const alternate = layout === 'mind-both' && tree.root === selected && (selected.children.length + i) % 2 === 1
      copy.edges.push({ id: uid(), fromNode: selected.node.id, toNode: root.node.id, mind: true,
        fromSide: sides[alternate ? 1 : 0], color: blue, line, toEnd: 'none', stroke: 2 })
    }
    const nodes = doc.nodes.map(n => n.id === target && n.collapsed ? { ...n, collapsed: false } : n)
    const next = { ...doc, nodes: [...nodes, ...copy.nodes], edges: [...doc.edges, ...copy.edges] }
    return { added, doc: reflowMind(next, target) }
  }
  // 独立分支成为新的中心主题，保留手工设置的样式和原有折叠状态。
  const rootIds = new Set(added)
  copy.nodes = copy.nodes.map(n => rootIds.has(n.id) ? rootStyle(n, true) : n)
  let rendered = reflowMind(copy)
  if (at) {
    const visible = [...roots]
    for (const t of visible) if (!t.node.collapsed) visible.push(...t.children)
    const visibleIds = new Set(visible.map(t => t.node.id))
    const box = bounds(rendered.nodes.filter(n => visibleIds.has(n.id)))!
    rendered = moveSelection(rendered, rendered.nodes.map(n => n.id), offset(at, center(box)))
  }
  return { added, doc: { ...doc, nodes: [...doc.nodes, ...rendered.nodes], edges: [...doc.edges, ...rendered.edges] } }
}
