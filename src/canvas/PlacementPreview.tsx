import { memo, useMemo } from 'react'
import type { CanvasDocument, CanvasEdge, CanvasNode, Side } from '../../shared/board-types'
import { stickyNeighbor } from './stickyNeighbor'
import { quickShape } from './boardCommands'
import { connect, type QuickRequest } from './boardGesture'
import { FigurePath, position } from './BoardArt'
import { dashPattern, edgeGeometry, edgeStyle, edgeTips, nodeStyle, nodeTransform, tablePath } from './drawing'

function GuideLine({ edge, from, to }: { edge: CanvasEdge; from: CanvasNode; to: CanvasNode }) {
  const { path, points } = edgeGeometry(edge, from, to)
  const { color, stroke } = edgeStyle(edge)
  return <svg className="wb-pending-line" aria-hidden="true" width={1} height={1} fill="none" stroke={color}
    strokeWidth={stroke} strokeLinejoin="round" strokeLinecap="round">
    <path d={path} />
    {edgeTips(edge, points).map(({ x, y, path: tip, angle, scale, width, filled }, i) =>
      <path key={i} d={tip} fill={filled ? color : 'none'} strokeWidth={width}
        transform={'translate(' + x + ' ' + y + ') rotate(' + angle * 180 / Math.PI + ') scale(' + scale + ')'} />)}
  </svg>
}

export const PlacementPreview = memo(function PlacementPreview({ doc, node, selected, side, pending }: {
  doc: CanvasDocument; node?: CanvasNode; selected?: CanvasNode; side?: Side; pending?: QuickRequest
}) {
  const copy = useMemo(() => {
    if (pending?.shape) return quickShape(doc, pending.source, pending.side, { point: pending.point, shape: pending.shape })
    if (pending) return connect(doc, { start: pending.source, side: pending.side }, pending.point)
    if (!side || !selected || selected.locked || selected.shape === 'mind') return
    if (selected.shape === 'sticky') {
      const note = stickyNeighbor(doc, selected, side, '')
      return note && { nodes: [note], edges: [] }
    }
    return quickShape(doc, selected, side)
  }, [doc, selected, side, pending])
  const target = copy?.nodes.at(-1)
  const edge = copy?.edges.at(-1)
  const from = pending?.source ?? selected
  const n = node ?? target
  if (!n) return null
  const style = nodeStyle(n)
  return <>
    {edge && from && target && <GuideLine edge={edge} from={from} to={target} />}
    {n.shape !== 'anchor' && <div className="wb-ghost" aria-hidden="true" style={{ ...position(n), transform: nodeTransform(n) }}>
      <svg width={n.width} height={n.height} fill={style.fill} fillOpacity={n.fillOpacity} stroke={style.color}
        strokeOpacity={n.strokeOpacity} strokeWidth={style.stroke} strokeDasharray={dashPattern(style).join(' ') || undefined}
        strokeLinejoin="round" strokeLinecap="round">
        <FigurePath node={n} fill={style.fill} />
        {n.shape === 'table' && <path d={tablePath(n)} fill="none" />}
      </svg>
      {n.shape === 'text' && <span style={{ fontSize: style.size, whiteSpace: 'nowrap' }}>输入文本</span>}
      {n.shape === 'emoji' && n.type === 'text' && <span style={{ fontSize: style.size }}>{n.text}</span>}
    </div>}
  </>
})
