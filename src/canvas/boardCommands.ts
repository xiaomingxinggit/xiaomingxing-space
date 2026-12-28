import type { CanvasDocument, CanvasEdge, CanvasNode, Point, Shape, Side } from '../../shared/board-types'
import { addMind, boardItems, bounds, center, createNode, cutSelection, direction, displayShape, endpoint, frameContents, frameMembership, lineTo, moveSelection,
  placeBlock, protectedMind, uid, withLineAnchors, type BoardItem, type TextNode } from './boardModel'
import { isSection } from './frame'
import { rotatedBox } from './boardGeometry'
import { creationDefaults } from './shapes'
import { connectorDefaults } from './edgeStyle'
import { foldMind, insertMind } from './mindLayout'

export type Align = 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom' | 'spaceX' | 'spaceY'
export type Layer = 'front' | 'back' | 'up' | 'down'
export type BranchKind = 'child' | 'sibling' | 'parent'

export function descendants(doc: CanvasDocument, roots: string[]) {
  const children = new Map<string, string[]>()
  for (const edge of doc.edges) {
    if (!edge.mind) continue
    const list = children.get(edge.fromNode) ?? []
    list.push(edge.toNode)
    children.set(edge.fromNode, list)
  }
  const result = new Set(roots)
  for (const id of result) for (const child of children.get(id) ?? []) result.add(child)
  return result
}

export function showDocument(doc: CanvasDocument) {
  const folded = doc.nodes.filter(n => n.collapsed).map(n => n.id)
  const hidden = new Set<string>()
  if (folded.length) {
    const roots = new Set(folded)
    const children = doc.edges.filter(e => e.mind && roots.has(e.fromNode)).map(e => e.toNode)
    for (const id of descendants(doc, children)) hidden.add(id)
  }
  if (!hidden.size) return doc
  const edges = doc.edges.filter(e => !hidden.has(e.fromNode) && !hidden.has(e.toNode))
  const used = new Set(edges.flatMap(e => [e.fromNode, e.toNode]))
  const nodes = doc.nodes.filter(n => !hidden.has(n.id) && (n.shape !== 'anchor' || used.has(n.id)))
  return { ...doc, nodes, edges }
}

export function pickGroups(doc: CanvasDocument, selected: string[], includeLinkedAnchors = false) {
  const ids = new Set(selected)
  const items = boardItems(doc)
  const groups = new Set(items.filter(n => ids.has(n.id) && n.group).map(n => n.group))
  if (groups.size) for (const item of items) {
    if (!item.group || !groups.has(item.group)) continue
    ids.add(item.id)
    if (includeLinkedAnchors && item.edge && item.nodes.length === 1) ids.add(item.nodes[0].id)
  }
  return [...ids]
}

export function expandSelection(doc: CanvasDocument, selected: string[], withChildren = false) {
  if (!withChildren) return pickGroups(doc, selected, true)
  // 先按可见范围选容器内容，再补上确实被选中的主题后代。
  return [...descendants(doc, frameContents(showDocument(doc).nodes, selected))]
}

// 复制可以携带锁定容器中的内容。移动时只去掉锁定容器，单独选中的内部图形仍可移动。
export function expandForMove(doc: CanvasDocument, selected: string[]) {
  const ids = withLineAnchors(doc, selected)
  for (const n of doc.nodes) if (n.locked && (n.swimlane || n.shape === 'frame')) ids.delete(n.id)
  return expandSelection(doc, [...ids], true)
}

export function groupSelection(doc: CanvasDocument, selected: Set<string>) {
  const items = boardItems(doc)
  const picked = items.filter(item => selected.has(item.id))
  const groups = new Map<string, string[]>()
  for (const { id, group } of items) {
    if (!group) continue
    const members = groups.get(group) ?? []
    members.push(id)
    groups.set(group, members)
  }
  for (const [group, members] of groups) {
    if (members.length < 2 || members.some(id => !selected.has(id))) groups.delete(group)
  }
  const first = picked[0]?.group
  const grouped = !!first && groups.get(first)?.length === picked.length
  const locked = picked.some(item => item.locked) || doc.edges.some(e => e.locked && selected.has(e.id))
  // 同一锚点也可能出现在另一条线中。单独给它写入组号会改变未选中线的归属。
  const lines = picked.filter(item => item.edge)
  const anchors = new Set(lines.flatMap(item => item.nodes.map(n => n.id)))
  const edges = new Set(lines.map(item => item.id))
  const shared = anchors.size > 0 && doc.edges.some(e => !edges.has(e.id) && (anchors.has(e.fromNode) || anchors.has(e.toNode)))
  return { picked, groups, grouped, locked, canGroup: !locked && picked.length > 1 && (grouped || !shared) }
}

export function groupItems(doc: CanvasDocument, ids: string[], group: boolean) {
  const { picked, canGroup, grouped } = groupSelection(doc, new Set(ids))
  if (!canGroup || (group ? grouped : !picked.some(item => item.group))) return doc
  const members = new Set(picked.flatMap(n => n.nodes))
  const id = group ? uid() : undefined
  return { ...doc, nodes: doc.nodes.map(n => members.has(n) ? { ...n, group: id } : n) }
}

export function lockItems(doc: CanvasDocument, ids: string[], locked: boolean) {
  const set = new Set(ids)
  for (const item of boardItems(doc)) {
    if (item.edge && set.has(item.id)) for (const n of item.nodes) set.add(n.id)
  }
  return { ...doc, nodes: doc.nodes.map(n => set.has(n.id) ? { ...n, locked } : n),
    edges: doc.edges.map(e => set.has(e.id) ? { ...e, locked } : e) }
}

// 被锁定图形引用的目标也必须留下。导图删除会连带整棵子树，所以同时保护各级祖先。
export function lockedTargets(doc: CanvasDocument) {
  const targets = new Set(doc.nodes.flatMap(n => n.locked && n.linkTo ? [n.linkTo] : []))
  if (!targets.size) return targets
  const parents = new Map(doc.edges.filter(e => e.mind).map(e => [e.toNode, e]))
  for (const id of targets) {
    const parent = parents.get(id)
    if (parent) { targets.add(parent.fromNode); targets.add(parent.id) }
  }
  return targets
}

export function deleteItems(doc: CanvasDocument, ids: string[], keepContents = false) {
  const unlocked = new Set([...doc.nodes, ...doc.edges].filter(n => !n.locked).map(n => n.id))
  // 锁定的线段需要两个端点同时保留。
  for (const edge of doc.edges) if (edge.locked) {
    unlocked.delete(edge.fromNode)
    unlocked.delete(edge.toNode)
  }
  for (const id of protectedMind(doc)) unlocked.delete(id)
  for (const id of lockedTargets(doc)) unlocked.delete(id)
  const selected = ids.filter(id => unlocked.has(id))
  if (!keepContents) {
    const frames = doc.nodes.filter(n => isSection(n) && selected.includes(n.id))
    if (frames.length) {
      const inside = frameContents(showDocument(doc).nodes, frames.map(n => n.id))
      for (const id of inside) if (unlocked.has(id) && !selected.includes(id)) selected.push(id)
    }
  }
  const deleted = [...descendants(doc, selected)].filter(id => unlocked.has(id))
  return deleted.length ? cutSelection(doc, deleted) : doc
}

export function nudgeLayer(doc: CanvasDocument, ids: string[], action: Layer) {
  const active = new Set(ids)
  const chosen = (n: CanvasNode | CanvasEdge) => active.has(n.id) && !n.locked && !('mind' in n && n.mind)
  function reorder<T extends CanvasNode | CanvasEdge>(layer: T[]) {
    if (!layer.some(chosen)) return layer
    if (action === 'front' || action === 'back') {
      const rest = layer.filter(n => !chosen(n)), items = layer.filter(chosen)
      return action === 'front' ? [...rest, ...items] : [...items, ...rest]
    }
    const result = layer.slice()
    const step = action === 'up' ? 1 : -1
    for (let i = step > 0 ? result.length - 2 : 1; i >= 0 && i < result.length; i -= step) {
      if (chosen(result[i]) && !chosen(result[i + step])) {
        const n = result[i]
        result[i] = result[i + step]
        result[i + step] = n
      }
    }
    return result
  }
  const nodes = reorder(doc.nodes), edges = reorder(doc.edges)
  return nodes === doc.nodes && edges === doc.edges ? doc : { ...doc, nodes, edges }
}

// 锚点的 1px 宽高也保留在变换框内，纯水平或竖直的线组缩放时不会除零。
export function transformBounds(items: BoardItem[]) {
  const parts = items.flatMap(item => item.nodes.map(rotatedBox))
  for (const { edge } of items) {
    if (edge?.control && edge.line !== 'straight') parts.push({ ...edge.control, width: 0, height: 0 })
  }
  return bounds(parts)
}

export function arrange(doc: CanvasDocument, ids: string[], align: Align) {
  const { picked, groups: complete, locked } = groupSelection(doc, new Set(ids))
  // 快捷键与多选浮条一致，避免只移动完整组合中未锁定的部分。
  if (locked) return doc
  const groups = new Map<string, BoardItem[]>()
  const assigned = new Set<string>()
  for (const item of picked) {
    const grouped = item.group && complete.has(item.group)
    if (item.edge && !grouped) continue
    const key = grouped ? 'group:' + item.group : item.id
    const group = groups.get(key) ?? []
    group.push(item)
    groups.set(key, group)
    for (const n of item.nodes) assigned.add(n.id)
  }
  const space = align === 'spaceX' || align === 'spaceY'
  if (groups.size < (space ? 3 : 2)) return doc
  // 显式选择的图形按各自的组对齐。其余成员按原位置归入分区或泳道，不参与对齐边界计算。
  let contents: ReturnType<typeof frameMembership> | undefined
  const items = [...groups.values()].map(group => {
    const nodes = group.flatMap(item => item.nodes)
    const ids = nodes.map(n => n.id)
    const containers = nodes.filter(n => n.swimlane || isSection(n)).map(n => n.id)
    if (containers.length) {
      contents ??= frameMembership(showDocument(doc).nodes)
      for (const id of descendants(doc, contents(containers))) {
        if (assigned.has(id)) continue
        assigned.add(id)
        ids.push(id)
      }
    }
    return { ids, box: transformBounds(group)! }
  })
  const vertical = ['top', 'bottom', 'middle', 'spaceY'].includes(align)
  const axis = vertical ? 'y' : 'x', size = vertical ? 'height' : 'width'
  const rect = bounds(items.map(n => n.box))!
  const factor = align === 'middle' || align === 'center' ? 0.5 : align === 'right' || align === 'bottom' ? 1 : 0
  if (!space) {
    // 旋转后各边可能落在同一参考线的两侧。若已在离该线最近的整数位置，就不要重新选边。
    const guides = items.map(({ box }) => box[axis] + factor * box[size])
    const min = guides.reduce((a, b) => Math.min(a, b)), max = guides.reduce((a, b) => Math.max(a, b))
    if (guides.some(g => g - min <= 0.5 && max - g <= 0.5)) return doc
  }
  const gap = (rect[size] - items.reduce((sum, n) => sum + n.box[size], 0)) / (items.length - 1)
  let start = rect[axis]
  if (space) items.sort((a, b) => a.box[axis] - b.box[axis])
  const shifts = new Map<string, number>()
  for (const item of items) {
    const value = space ? start : rect[axis] + factor * (rect[size] - item.box[size])
    // 节点只能保存整数坐标。刚好半像素时向选区内取整，避免右边或下边逐次外移。
    const delta = value - item.box[axis]
    const shift = factor === 1 ? -Math.round(-delta) : Math.round(delta)
    if (shift) for (const id of item.ids) shifts.set(id, shift)
    start += item.box[size] + gap
  }
  if (!shifts.size) return doc
  const protectedIds = protectedMind(doc)
  for (const n of doc.nodes) {
    if (n.locked || protectedIds.has(n.id)) shifts.delete(n.id)
    const shift = shifts.get(n.id)
    if (shift && Math.abs(n[axis] + shift) > 10_000_000) return doc
  }
  if (!shifts.size) return doc
  // 一次处理整批位移。即使两端分属不同的排版单位，同步平移时也要带上控制点。
  const nodes = doc.nodes.map(n => {
    const shift = shifts.get(n.id)
    return shift ? { ...n, [axis]: n[axis] + shift } : n
  })
  const edges = doc.edges.map(e => {
    const shift = shifts.get(e.fromNode)
    if (!e.control || e.locked || !shift || shift !== shifts.get(e.toNode)) return e
    return { ...e, control: { ...e.control, [axis]: e.control[axis] + shift } }
  })
  if (edges.some(e => e.control && Math.abs(e.control[axis]) > 10_000_000)) return doc
  return { ...doc, nodes, edges }
}

export const opposite: Record<Side, Side> = { left: 'right', right: 'left', bottom: 'top', top: 'bottom' }
export function quickShape(doc: CanvasDocument, source: CanvasNode, side: Side, dropped?: { shape: Shape; point: Point }) {
  if (source.locked) return doc
  const originalShape = displayShape(source)
  const shape = dropped?.shape ?? (source.type !== 'text' || ['pen', 'emoji', 'frame', 'table'].includes(originalShape ?? '')
    ? 'round' : originalShape ?? 'round')
  const at = dropped?.point ?? center(source)
  const node = Object.assign(createNode(shape, at), creationDefaults(shape))
  if (originalShape === shape) {
    const { fill, color, ink, stroke, bold, size, dash, align, width, height, italic, underline, strike, adjust,
      figureVersion, customFill, autoBorder, fillOpacity, strokeOpacity, opacity, vertical, textAngle, angle, flipX, flipY } = source
    Object.assign(node, { fill, color, ink, stroke, bold, size, dash, align, width, height, italic, underline, strike, adjust,
      figureVersion, customFill, autoBorder, fillOpacity, strokeOpacity, opacity, vertical, textAngle, angle, flipX, flipY })
  }
  const d = direction(source, side)
  // 同形副本沿用局部坐标。换成未旋转的新图形时，以拖出方向决定朝向源图的端口。
  const toSide = originalShape === shape ? opposite[side]
    : Math.abs(d.x) > Math.abs(d.y) ? d.x > 0 ? 'left' : 'right' : d.y > 0 ? 'top' : 'bottom'
  if (dropped) {
    // 三角形斜边、大括号等的端口与外接框的边中点并不重合。
    const port = endpoint(node, toSide)
    node.x = Math.round(node.x + at.x - port.x)
    node.y = Math.round(node.y + at.y - port.y)
  } else {
    const span = (n: CanvasNode, s: Side) => s === 'left' || s === 'right' ? n.width : n.height
    const distance = span(source, side) / 2 + 120 + span(node, toSide) / 2
    node.x = Math.round(at.x + d.x * distance - node.width / 2)
    node.y = Math.round(at.y + d.y * distance - node.height / 2)
    // 旋转后按可见范围避开其他图形。源图与副本已沿自身轴分开，不让它的外接框推走副本。
    const obstacle = (n: CanvasNode) => n.angle ? { ...n, ...rotatedBox(n) } : n
    const box = obstacle(node)
    const [placed] = placeBlock([box], doc.nodes.filter(n => n.id !== source.id && !n.swimlane).map(obstacle))
    node.y += Math.round(placed.y - box.y)
  }
  const result = lineTo({ ...doc, nodes: [...doc.nodes, node] }, source, node, side, toSide)
  Object.assign(result.edges.at(-1)!, connectorDefaults)
  return result
}

export function toggleBranch(doc: CanvasDocument, node: CanvasNode) {
  return foldMind(doc, node.id)
}

export function branch(doc: CanvasDocument, node: CanvasNode, kind: BranchKind, direction?: Side) {
  if (node.locked) return doc
  const next = insertMind(doc, node.id, kind, direction)
  if (next) return next
  const before = node.collapsed && kind === 'child' ? toggleBranch(doc, node) : doc
  const incoming = doc.edges.find(e => e.mind && e.toNode === node.id)
  const parent = incoming && doc.nodes.find(n => n.id === incoming.fromNode)
  const layout = node.layout ?? parent?.layout ?? 'mind'
  const mindLine = node.mindLine ?? parent?.mindLine
  if (kind !== 'parent' && layout === 'mind') {
    const added = addMind(before, node, kind === 'sibling')
    if (mindLine) {
      added.nodes.at(-1)!.mindLine = mindLine
      added.edges.at(-1)!.line = mindLine
    }
    return added
  }
  const vertical = layout === 'tree'
  const side = vertical ? 'bottom' : incoming?.fromSide === 'left' ? 'left' : 'right'
  const source = kind === 'sibling' && parent ? parent : node
  const child = { ...createNode('mind', center(node), kind === 'parent' ? '父主题' : '子主题'),
    layout, mindLine, fill: '#ECF2FF', ink: '#245BDB', bold: false }
  const width = node.width + 86, height = node.height + 74
  const edge: CanvasEdge = { id: uid(), mind: true, line: mindLine ?? (vertical ? 'elbow' : 'straight'),
    fromNode: source.id, toNode: child.id, fromSide: side, toSide: opposite[side], toEnd: 'none' }
  if (kind === 'parent') {
    const delta = { x: vertical ? 0 : (side === 'left' ? -1 : 1) * (child.width + 86), y: vertical ? child.height + 74 : 0 }
    const shifted = moveSelection(before, [...descendants(doc, [node.id])], delta)
    const edges = shifted.edges.map(e => e === incoming ? { ...e, toNode: child.id } : e)
    if (!parent) Object.assign(child, { fill: '#3370FF', ink: '#FFFFFF', bold: true })
    return { ...shifted, nodes: [...shifted.nodes, child], edges: [...edges, { ...edge, fromNode: child.id, toNode: node.id }] }
  }
  const sibling = kind === 'sibling' && !!parent
  if (sibling === vertical) child.x += width
  else child.y += height
  if (vertical) {
    while (before.nodes.some(n => n.x < child.x + child.width + 20 && n.x + n.width + 20 > child.x
      && n.y < child.y + child.height && n.y + n.height > child.y)) child.x += child.width + 32
  }
  const placed = vertical ? child : placeBlock([child], before.nodes)[0]
  return { ...before, nodes: [...before.nodes, placed], edges: [...before.edges, edge] }
}

export { changeTable } from './boardTable'
export { findOccurrences, matchItems, replaceText } from './boardFind'
