import type { CanvasDocument, Point } from '../../shared/board-types'
import { bounds, center, withLineAnchors } from './boardModel'
import { rotatedBox } from './boardGeometry'
import { multiSelection, type MultiSelection } from './multiSelection'

// 吸附线和说明可伸到手柄框外。只有自由线的锚点和折点参与变换框计算。
export function handleBox({ nodes, transformBox }: Pick<MultiSelection, 'nodes' | 'transformBox'>) {
  return transformBox ?? bounds(nodes.map(rotatedBox))
}

// 只选中吸附线时没有可变换的图元。表格、分区和导图保留各自的布局。
export function canTurn({ locked, nodes, transformBox }: MultiSelection) {
  return !locked && (!!nodes.length || !!transformBox)
    && nodes.every(n => !n.locked && n.shape !== 'table' && n.shape !== 'frame' && n.shape !== 'mind')
}

export function turnSelection(doc: CanvasDocument, selection: string[], degrees: number, multi: MultiSelection | undefined = multiSelection(doc, selection)) {
  if (!degrees || !multi || !canTurn(multi)) return doc
  const ids = withLineAnchors(doc, selection)
  const origin = center(handleBox(multi)!)
  const angle = degrees * Math.PI / 180
  const cos = Math.cos(angle), sin = Math.sin(angle)
  function turn(p: Point): Point {
    const dx = p.x - origin.x, dy = p.y - origin.y
    return { x: origin.x + dx * cos - dy * sin, y: origin.y + dx * sin + dy * cos }
  }
  const nodes = doc.nodes.map(n => {
    if (!ids.has(n.id) || n.locked) return n
    const at = turn(center(n))
    const angle = ((n.angle ?? 0) + degrees) % 360
    return { ...n, x: Math.round(at.x - n.width / 2), y: Math.round(at.y - n.height / 2),
      ...(n.shape !== 'anchor' && { angle }) }
  })
  const edges = doc.edges.map(e => !e.locked && e.control && ids.has(e.fromNode) && ids.has(e.toNode)
    ? { ...e, control: turn(e.control) } : e)
  return { ...doc, nodes, edges }
}
