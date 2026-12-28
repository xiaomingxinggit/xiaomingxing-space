import type { CanvasDocument, CanvasEdge, CanvasNode, Point, Side } from '../../shared/board-types'
import { center, createNode, cutSelection, lineTo, localPoint, nearSide, type TextNode } from './boardModel'
import { connectorDefaults } from './edgeStyle'
import { frameDefaults } from './frame'
import { creationDefaults } from './shapes'
import { snapMove } from './boardGeometry'
import { hitCalloutTail } from './figureGeometry'
import type { ToolPreset } from './ToolPalette'

export type Link = { start: CanvasNode | Point; side?: Side; replace?: CanvasEdge; reverse?: boolean; style?: Partial<CanvasEdge> }
export type QuickRequest = { point: Point; source: CanvasNode; side: Side }

export function presetNode(preset: ToolPreset, pos: Point): TextNode | undefined {
  const { tool, ratio, node, text } = preset
  if (tool === 'hand' || tool === 'select' || tool === 'eraser' || tool === 'pen' || tool === 'arrow') return
  const title = tool === 'mind' ? '中心主题' : tool === 'frame' ? '分区' : ''
  const created = createNode(tool, pos, text ?? title)
  const n = Object.assign(created, tool === 'frame' ? frameDefaults : creationDefaults(tool), node)
  if (tool === 'table') {
    n.width = (n.cols ?? 3) * 240
    n.height = (n.rows ?? 3) * 64
  }
  if (ratio) n.height = Math.round(n.width / ratio)
  const centered = tool === 'emoji' || tool === 'frame' || tool === 'text'
  n.x = Math.round(pos.x - (centered ? n.width / 2 : 0))
  n.y = Math.round(pos.y - (centered ? n.height / 2 : 0))
  return n
}

// 预览和单击使用相同的对齐算法。按住 Ctrl 可以在参考线附近精确落点。
export function placeAt(doc: CanvasDocument, node: CanvasNode, zoom: number, free: boolean) {
  if (free || !doc.nodes.length || node.shape === 'text') return { node, guides: [] }
  const snap = snapMove({ ...doc, nodes: [...doc.nodes, node] }, [node.id], { x: 0, y: 0 }, zoom)
  return { node: { ...node, x: Math.round(node.x + snap.delta.x), y: Math.round(node.y + snap.delta.y) }, guides: snap.guides }
}

export function hit(doc: CanvasDocument, point: Point) {
  const touches = (n: CanvasNode) => {
    const p = localPoint(n, point)
    return (Math.abs(p.x) < n.width / 2 + 2 && Math.abs(p.y) < n.height / 2 + 2) || hitCalloutTail(n, p)
  }
  return doc.nodes.findLast(n => n.shape !== 'anchor' && n.shape !== 'frame' && n.shape !== 'pen' && !n.swimlane && touches(n))
    ?? doc.nodes.findLast(n => (n.shape === 'frame' || n.swimlane) && touches(n))
}

export function connect(doc: CanvasDocument, link: Link, p: Point, target?: CanvasNode) {
  const { start, side, replace, reverse, style } = link
  if (target && 'id' in start && target.id === start.id) return doc
  const endSide = target && nearSide(target, 'id' in start ? center(start) : start)
  const next = reverse ? lineTo(doc, target ?? p, start, endSide, side) : lineTo(doc, start, target ?? p, side, endSide)
  const last = next.edges.at(-1)!
  if (!replace) {
    Object.assign(last, connectorDefaults, style)
    return next
  }
  const result = cutSelection(next, [replace.id])
  // 穿透编辑后只有仍然悬空的替换端点继承组合。接到图形时，清除另一端不再适用的组号。
  if ('id' in start && start.group) {
    const previous = doc.nodes.find(n => n.id === (reverse ? replace.fromNode : replace.toNode))
    if (previous?.group === start.group && previous.shape === 'anchor') {
      if (!target) result.nodes.at(-1)!.group = start.group
      else if (start.shape === 'anchor' && !doc.edges.some(e => e.id !== replace.id &&
        (e.fromNode === start.id || e.toNode === start.id))) {
        result.nodes = result.nodes.map(n => n.id === start.id ? { ...n, group: undefined } : n)
      }
    }
  }
  const samePair = replace.fromNode === last.fromNode && replace.toNode === last.toNode
  // 交叉处跳线按层序计算。改接只替换旧线，避免把它提升到所有线之上。
  result.edges = doc.edges.map(e => e.id === replace.id ? { ...replace, ...last, id: replace.id,
    control: undefined, mind: samePair ? replace.mind : undefined } : e)
  return result
}

export function rotation(node: CanvasNode, start: Point, current: Point, snap: boolean) {
  const pivot = center(node)
  const angle = (p: Point) => Math.atan2(p.y - pivot.y, p.x - pivot.x) * 180 / Math.PI
  const value = (node.angle ?? 0) + angle(current) - angle(start)
  const step = snap ? 15 : 1
  return (Math.round(value / step) * step + 540) % 360 - 180
}
