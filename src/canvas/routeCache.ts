import type { CanvasEdge, CanvasNode } from '../../shared/board-types'
import { edgeGeometry } from './drawing'
import { crossingPaths, type CrossingCache } from './edgeStroke'

function samePath(a: CanvasEdge, b: CanvasEdge) {
  return a === b || a.id === b.id && a.fromNode === b.fromNode && a.toNode === b.toNode
    && a.fromSide === b.fromSide && a.toSide === b.toSide && a.fromEnd === b.fromEnd && a.toEnd === b.toEnd
    && a.line === b.line && a.mind === b.mind && a.gap === b.gap && a.stroke === b.stroke
    && a.jump === b.jump && (a.opacity === 0) === (b.opacity === 0)
    && a.control?.x === b.control?.x && a.control?.y === b.control?.y
}

function sameEndpoint(a?: CanvasNode, b?: CanvasNode) {
  return a === b || !!a && !!b && a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height
    && a.adjust?.x === b.adjust?.x && a.adjust?.y === b.adjust?.y
    && a.figureVersion === b.figureVersion && a.shape === b.shape && a.angle === b.angle && a.flipX === b.flipX && a.flipY === b.flipY
}

// 每个画板只缓存上一帧。输入说明、悬停预览颜色和移动文字均不改变跨线关系。
export function routeCache() {
  type Routes = Map<string, ReturnType<typeof edgeGeometry>>
  let previous: { nodes: Map<string, CanvasNode>; edges: CanvasEdge[]; routes: Routes; lines: CrossingCache } | undefined
  return (edges: CanvasEdge[], nodes: Map<string, CanvasNode>) => {
    if (edges.length < 2 || !edges.some(edge => edge.jump && edge.opacity !== 0)) {
      previous = undefined
      return
    }
    const last = previous?.edges.length === edges.length ? previous : undefined
    const lines = last?.lines ?? []
    let routes: Routes = new Map()
    let reroute = false, relabel = false
    edges.forEach((edge, i) => {
      const from = nodes.get(edge.fromNode), to = nodes.get(edge.toNode)
      const old = last?.edges[i]
      if (!last || !old || !samePath(edge, old) || !sameEndpoint(from, last.nodes.get(edge.fromNode))
        || !sameEndpoint(to, last.nodes.get(edge.toNode))) {
        reroute = true
        if (from && to) routes.set(edge.id, edgeGeometry(edge, from, to))
        return
      }
      const path = last.routes.get(edge.id)
      if (!path || !from || !to) return
      if (edge.labelAt === old.labelAt && edge.labelOffset === old.labelOffset && edge.labelAlong === old.labelAlong) {
        routes.set(edge.id, path)
      } else {
        relabel = true
        const { label, labelAngle } = edgeGeometry(edge, from, to)
        routes.set(edge.id, { ...path, label, labelAngle })
      }
    })
    if (last && !reroute && !relabel) routes = last.routes
    if (reroute) crossingPaths(edges, routes, lines)
    previous = { nodes, edges, routes, lines }
    return routes
  }
}
