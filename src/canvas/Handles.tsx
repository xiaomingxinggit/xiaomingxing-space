import type { CanvasDocument, CanvasEdge, CanvasNode, Point, Side } from '../../shared/board-types'
import type { MultiSelection } from './multiSelection'
import { canTurn, handleBox } from './rotateSelection'
import { isAutoMind, mindSides } from './mindLayout'
import { descendants } from './boardCommands'
import { connectorHandle, tinyCorner } from './figureHandles'
import { figureHandle } from './figureBounds'
import { position } from './BoardArt'
import { captionBounds, captionLayout } from './edgeCaption'
import { direction, edgeGeometry, endpoint } from './drawing'

const corners = ['nw', 'ne', 'sw', 'se', 'n', 'e', 's', 'w']
const ports: Side[] = ['left', 'top', 'right', 'bottom']
const grip = (p: Point) => ({ left: p.x, top: p.y })

const handleNames = { trapezoid: '调整斜边', cube: '调整立方体深度', roundCallout: '移动标注尖角', cloudCallout: '移动标注尖角' }
export function FigureAdjust({ node }: { node: CanvasNode }) {
  const handle = figureHandle(node)
  if (!handle || !node.shape || node.locked) return null
  return <div className="wb-adjust" data-adjust={node.shape} style={grip(handle)}
    title={handleNames[node.shape as keyof typeof handleNames]} />
}

export function Handles({ multi, selected, link, nodes, doc, zoom, quick, dimensions, fold, child }: {
  multi?: MultiSelection; selected?: CanvasNode; link?: CanvasEdge; nodes: CanvasNode[]; doc: CanvasDocument; zoom: number
  quick: boolean; dimensions: boolean; fold: () => void; child: (side?: Side) => void
}) {
  const box = selected ?? handleBox(multi ?? { nodes })
  if (box && (nodes.length || multi?.transformBox)) {
    const locked = !!multi?.locked || nodes.some(n => n.locked)
    const tiny = Math.min(box.width, box.height) * zoom < 28
    const resizeCorner = tiny ? tinyCorner(selected) : undefined
    const restricted = selected?.shape === 'table' || selected?.shape === 'frame'
    const mind = selected?.shape === 'mind'
    const automatic = mind && isAutoMind(selected)
    const sides = automatic ? mindSides(doc, selected) : []
    const children = mind ? descendants(doc, [selected.id]).size - 1 : 0
    const root = automatic && !doc.edges.some(e => e.mind && e.toNode === selected.id)
    const rotate = selected?.angle ? 'rotate(' + selected.angle + 'deg)' : undefined
    return <>
      <div className="wb-box" data-stretch={selected && !tiny && !restricted && !automatic || undefined} data-locked={locked || undefined} style={{ ...position(box), transform: rotate }}>
        {!locked && !automatic && corners.map(c => (selected?.shape !== 'table' || c.length === 2) && (!tiny || c === resizeCorner) && <div key={c} className="wb-grip" data-resize={c} />)}
        {!locked && !tiny && !automatic && !restricted && (selected || multi && canTurn(multi)) && <div data-rotate={selected?.shape === 'sticky' ? 'sticky' : ''} title="旋转，按住 Shift 每次转 15°">
          <svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M4 3v2.5A10.5 10.5 0 0 0 14.5 16H17M1.7 5 4 2.5 6.4 5M15 13.6l2.5 2.4-2.5 2.3" />
          </svg>
        </div>}
        {dimensions && <span className="wb-dimensions">{box.width} × {box.height}</span>}
      </div>
      {!locked && selected?.adjust && <FigureAdjust node={selected} />}
      {!locked && (!tiny || automatic) && !restricted && selected && <>
        {ports.filter(side => !automatic || !sides.includes(side) && (root || sides.every(s => (s === 'left' || s === 'right') !== (side === 'left' || side === 'right')))).map(side => {
          const at = connectorHandle(selected, side, zoom)
          const sticky = quick && selected.shape === 'sticky'
          return <div key={side} className="wb-port" data-port={side} style={grip(at)}
            title={sticky ? '单击添加相邻便签，拖动连线' : quick ? '单击快捷创建，拖动连线' : '拖动连线'}>
            {sticky && <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
              <path d="M8 3v10M3 8h10" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
            </svg>}
          </div>
        })}
        {automatic && sides.map((side, i) => {
          const at = endpoint(selected, side)
          const d = direction(selected, side)
          const point = (distance: number) => grip({ x: at.x + d.x * distance / zoom, y: at.y + d.y * distance / zoom })
          const collapse = i === 0 && children > 0
          return <div key={side} className="wb-branch-tools">
            {collapse && <button className="wb-mind-toggle" style={point(18)} aria-label={selected.collapsed ? '展开子节点' : '收起子节点'}
              onMouseDown={e => e.preventDefault()} onClick={fold}>
              {selected.collapsed ? children : <span style={{ transform: 'rotate(' + ({ right: 0, left: 180, bottom: 90, top: -90 })[side] + 'deg)' }}>‹</span>}
            </button>}
            {!selected.collapsed && <button data-branch={side} style={point(collapse ? 44 : 18)}
              onMouseDown={e => e.preventDefault()} onClick={() => child(side)} title="新建子节点"
              aria-label={i === 0 ? '新建子节点' : '反向新建子节点'}>＋</button>}
          </div>
        })}
        {mind && !automatic && <div className="wb-mind-actions" style={grip({ x: box.x + box.width, y: box.y + box.height + 18 / zoom })}>
          {children > 0 && <button aria-label={selected.collapsed ? '展开子节点' : '收起子节点'} onClick={fold}>
            {selected.collapsed ? children : '−'}</button>}
          <button aria-label="新建子节点" onClick={() => child()}>＋</button>
        </div>}
      </>}
    </>
  }
  if (!link || link.locked) return null
  const a = doc.nodes.find(n => n.id === link.fromNode), b = doc.nodes.find(n => n.id === link.toNode)
  if (!a || !b) return null
  const { label, labelAngle, bend: mid, points } = edgeGeometry(link, a, b)
  let bend = mid
  if (link.label) {
    const { width, height } = captionLayout(link, label).box
    const box = captionBounds(label, labelAngle, width, height)
    const coarse = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches
    const margin = (coarse ? 28 : 10) / zoom
    const dx = box.width / 2 + margin - Math.abs(mid.x - label.x)
    const dy = box.height / 2 + margin - Math.abs(mid.y - label.y)
    if (dx > 0 && dy > 0) bend = dy <= dx ? { ...mid, y: mid.y + (mid.y < label.y ? -dy : dy) }
      : { ...mid, x: mid.x + (mid.x < label.x ? -dx : dx) }
  }
  const from = points[0], to = points.at(-1)!
  const vertical = link.line === 'elbow' || link.line === 'rounded'
    ? points.some((p, i) => i > 0 && p.x === mid.x && points[i - 1].x === p.x && points[i - 1].y !== p.y
      && (mid.y - p.y) * (mid.y - points[i - 1].y) <= 0)
    : Math.abs(to.x - from.x) < Math.abs(to.y - from.y)
  return <>
    <div className="wb-port" data-end="from" style={grip(from)} />
    <div className="wb-port" data-end="to" style={grip(to)} />
    <div className="wb-port" data-bend={vertical ? 'vertical' : 'horizontal'} title="拖动调整线条弯折，双击还原"
      style={grip(bend)} />
  </>
}
