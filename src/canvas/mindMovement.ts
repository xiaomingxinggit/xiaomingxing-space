import type { CanvasDocument, CanvasEdge, Point, Side } from '../../shared/board-types'
import { center, clamp, moveSelection, uid } from './boardModel'
import { descendants } from './boardCommands'
import { isAutoMind, movableTopics, reflowMind, rootStyle, type Topic } from './mindLayout'

export type MindDock = { parent: string; before?: string; side: Side }
const vertical = (side: Side) => side === 'bottom' || side === 'top'

// 用“同排调整顺序”和“在末端接子主题”两个区域判断落点。
// 所有参考框在按下时计算，移动过程中不反复做文字测量、建树或查 DOM。
export function planMindDrag(doc: CanvasDocument, id: string) {
  const topics = movableTopics(doc)
  const source = topics.get(id)
  if (!source) return
  const moving = descendants(doc, [id])
  const zones: { x: number; y: number; w: number; h: number; target: Topic; side: Side; peer?: Topic }[] = []
  for (const t of topics.values()) {
    const n = t.node
    if (moving.has(n.id) && t !== source) continue
    const p = center(n)
    const incoming = t.edge?.fromSide ?? 'right'
    const row = n.layout === 'mind-down' || n.layout === 'timeline-horizontal'
    if (t.parent) {
      // 第一层左右两侧可分别排序。拖动一个节点也要能落回自己的原位。
      zones.push({ ...p, w: n.width / 2 + (row ? 58 : 25), h: n.height / 2 + (row ? 25 : 58),
        target: t.parent, side: incoming, peer: t })
    }
    if (t === source) continue
    const sides: Side[] = !t.parent && ['mind-left', 'mind-right', 'mind-both'].includes(n.layout ?? '')
      ? ['left', 'right'] : [n.layout === 'mind-down' || n.layout?.startsWith('tree-') ? 'bottom'
        : n.layout === 'timeline-horizontal' && !t.parent ? 'right'
        : n.layout === 'timeline-vertical' && !t.parent ? 'bottom'
        : t.edge?.toSide === 'right' ? 'left' : t.edge?.toSide === 'bottom' ? 'top'
        : t.edge?.toSide === 'top' ? 'bottom' : 'right']
    for (const side of sides) {
      const direction = side === 'top' || side === 'left' ? -1 : 1
      const v = vertical(side)
      zones.push({ x: p.x + (v ? 0 : (n.width / 2 + 79) * direction),
        y: p.y + (v ? (n.height / 2 + 63) * direction : 0),
        w: v ? 100 : 94, h: v ? 83 : 70, side, target: t })
    }
  }
  return (p: Point): MindDock | undefined => {
    let best: typeof zones[number] | undefined, score = Infinity
    for (const z of zones) {
      const dx = Math.abs(p.x - z.x), dy = Math.abs(p.y - z.y)
      if (dx > z.w || dy > z.h) continue
      const d = Math.hypot(dx, dy) + (z.peer ? 0 : 37)
      if (d < score) { score = d; best = z }
    }
    if (!best) return
    const { target, side, peer } = best
    const layout = target.node.layout
    const axis = layout === 'mind-down' || layout === 'timeline-horizontal' ? 'x' : 'y'
    const before = peer ? target.children.find(t => t !== source && t.edge?.fromSide === side
      && center(t.node)[axis] > p[axis])?.node.id : undefined
    return { parent: target.node.id, side, before }
  }
}

export function moveMind(doc: CanvasDocument, id: string, delta: Point, slot?: MindDock) {
  const topics = movableTopics(doc)
  const source = topics.get(id)
  if (!source) return doc
  const moving = descendants(doc, [id])
  const incoming = source.edge
  let oldRoot = source
  while (oldRoot.parent) oldRoot = oldRoot.parent
  if (!slot) {
    const displaced = moveSelection(doc, [...moving], delta)
    if (!incoming) return displaced
    const nodes = displaced.nodes.map(n => n.id === id ? rootStyle(n, true) : n)
    const detached = { ...displaced, nodes, edges: displaced.edges.filter(e => e.id !== incoming.id) }
    return reflowMind(reflowMind(detached, oldRoot.node.id), id)
  }
  const parent = topics.get(slot.parent)
  if (!parent || moving.has(slot.parent) || !isAutoMind(parent.node)) return doc
  if (slot.before && !parent.children.some(c => c !== source && c.node.id === slot.before)) return doc
  if (source.parent === parent && incoming?.fromSide === slot.side) {
    const peers = parent.children.filter(c => c.edge?.fromSide === slot.side)
    if (peers[peers.indexOf(source) + 1]?.node.id === slot.before) return doc
  }
  let newRoot = parent
  while (newRoot.parent) newRoot = newRoot.parent
  const same = oldRoot === newRoot
  const { layout, mindLine = 'rounded' } = parent.node
  const nodes = doc.nodes.map(n => {
    if (n.id === slot.parent) return n.collapsed ? { ...n, collapsed: false } : n
    if (!moving.has(n.id)) return n
    const moved = n.id === id && !incoming ? rootStyle(n, false) : n
    return { ...moved, layout, mindLine }
  })
  const edges = doc.edges.filter(e => e !== incoming).map(e =>
    !same && e.mind && moving.has(e.toNode) ? { ...e, line: mindLine, control: undefined } : e)
  const link: CanvasEdge = { ...(incoming ?? { id: uid(), stroke: 2, color: '#5281ee', toEnd: 'none' }),
    mind: true, fromNode: slot.parent, toNode: id, fromSide: slot.side, line: same ? incoming?.line ?? mindLine : mindLine,
    control: same ? incoming?.control : undefined }
  const index = slot.before ? edges.findIndex(e => e.mind && e.toNode === slot.before) : edges.length
  edges.splice(clamp(index, 0, edges.length), 0, link)
  let result: CanvasDocument = { ...doc, nodes, edges }
  if (oldRoot !== source && oldRoot !== newRoot) result = reflowMind(result, oldRoot.node.id)
  result = reflowMind(result, slot.parent)
  if (!same || !result.edges.some(e => e.mind && e.control)) return result
  const changed = new Map(result.nodes.map(n => [n.id, n]))
  return { ...result, edges: result.edges.map(e => {
    if (!e.mind || !e.control) return e
    const before = topics.get(e.toNode)?.node, after = changed.get(e.toNode)
    if (!before || !after || before === after) return e
    return { ...e, control: { x: e.control.x + after.x - before.x, y: e.control.y + after.y - before.y } }
  }) }
}
