import { useEffect, useRef, useState, type KeyboardEvent as ReactKey, type PointerEvent as ReactPointer } from 'react'
import type { CanvasNode } from '../../shared/board-types'
import { direction, tableLayout } from './boardModel'
import { canInsertTable, changeTable, reorderTable, resizeTable, selectTableAxis, tableSelection } from './boardTable'
import { trackRange } from './tableSelection'
import { equalTrack, insertionStop, trackSegments } from './tableGesture'
import { position, TableArt } from './BoardArt'
import { nodeTransform } from './drawing'

type Axis = 'row' | 'col'
type Drag = {
  axis: Axis; index: number; pointer: number; x: number; y: number; source: CanvasNode; zoom: number
  track?: { selected: string; click: string; at: number; stops: number[] }
}
type Props = {
  node: CanvasNode; cell?: string; zoom: number
  changeNode: (node: CanvasNode, movement?: { axis: Axis; order: number[] }) => void; selectCell?: (cell?: string) => void
}

export function TableHandles({ node, cell, zoom, changeNode, selectCell }: Props) {
  const drag = useRef<Drag | undefined>(undefined)
  const [preview, setPreview] = useState<CanvasNode>()
  const [drop, setDrop] = useState<{ axis: Axis; at: number }>()
  const [equal, setEqual] = useState<{ axis: Axis; peer: number }>()
  function cancel() {
    setDrop(undefined)
    setEqual(undefined)
    drag.current = undefined
    setPreview(undefined)
  }
  useEffect(() => {
    if (drag.current) cancel()
  }, [node, zoom])
  useEffect(() => {
    function escape(e: KeyboardEvent) {
      if (drag.current && e.key === 'Escape') {
        e.preventDefault()
        cancel()
      }
    }
    window.addEventListener('keydown', escape, true)
    window.addEventListener('blur', cancel)
    return () => {
      window.removeEventListener('keydown', escape, true)
      window.removeEventListener('blur', cancel)
    }
  }, [])
  if (node.locked || node.type !== 'text' || node.shape !== 'table' || !node.rows || !node.cols) return null

  function start(e: ReactPointer, axis: Axis, index: number) {
    if (e.button || drag.current || !e.isPrimary) return
    e.preventDefault()
    e.stopPropagation()
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = { axis, index, pointer: e.pointerId, x: e.clientX, y: e.clientY, source: node, zoom }
  }
  const chosen = tableSelection(node, cell)
  function selectTrack(e: ReactPointer, axis: Axis, i: number, stops: number[]) {
    if (e.button || drag.current || !e.isPrimary) return
    start(e, axis, i)
    const d = drag.current as Drag | undefined
    if (!d) return
    const ctrl = e.ctrlKey || e.metaKey
    const click = selectTableAxis(node, cell, axis, i, e.shiftKey, ctrl)
    const full = axis === 'col' ? chosen.fullCols : chosen.fullRows
    const selected = cell && full.includes(i) && !e.shiftKey && !ctrl
      ? full.map(index => trackRange(node,axis,index)).join(';') : click
    const rect = e.currentTarget.getBoundingClientRect()
    d.x = rect.x + rect.width / 2
    d.y = rect.y + rect.height / 2
    d.track = { selected, click, at: (stops[i] + stops[i + 1]) / 2, stops }
    selectCell?.(selected || undefined)
  }
  function move(e: ReactPointer, finish: boolean) {
    const d = drag.current
    if (!d || d.pointer !== e.pointerId) return
    e.stopPropagation()
    if (d.source !== node || d.zoom !== zoom) return cancel()
    const unit = direction(node, d.axis === 'col' ? 'right' : 'bottom')
    const delta = ((e.clientX - d.x) * unit.x + (e.clientY - d.y) * unit.y) / zoom
    if (d.track) {
      const { stops, selected, at, click } = d.track
      const before = insertionStop(stops, at + delta)
      const outside = before !== d.index && before !== d.index + 1
      if (!finish) {
        setDrop(outside && selected ? { axis: d.axis, at: stops[before] } : undefined)
        return
      }
      const reordered = outside && selected ? reorderTable(node, selected, d.axis, before) : undefined
      cancel()
      if (reordered && reordered.node !== node) changeNode(reordered.node, { axis: d.axis, order: reordered.order })
      selectCell?.((reordered ? reordered.cell : click) || undefined)
      return
    }
    const snap = e.altKey ? undefined : equalTrack(node, d.axis, d.index, delta, zoom)
    if (!finish) setEqual(snap && { axis: d.axis, peer: snap.peer })
    const next = resizeTable(node, d.axis, d.index, snap?.delta ?? delta)
    if (!finish) return setPreview(next === node ? undefined : next)
    cancel()
    if (next !== node) changeNode(next)
  }
  function adjust(e: ReactKey, axis: Axis, index: number) {
    const [back, forward] = axis === 'col' ? ['ArrowLeft', 'ArrowRight'] : ['ArrowUp', 'ArrowDown']
    if (e.key !== back && e.key !== forward) return
    e.stopPropagation()
    e.preventDefault()
    const next = resizeTable(node, axis, index, (e.key === back ? -1 : 1) * (e.shiftKey ? 10 : 1))
    if (next !== node) changeNode(next)
  }

  const table = preview ?? node
  const { x, y } = tableLayout(table)
  function axisHandles(axis: Axis, stops: number[]) {
    const col = axis === 'col', label = col ? '列' : '行'
    const count = stops.length - 1
    const full = col ? chosen.fullCols : chosen.fullRows
    return <div key={axis} className="wb-table-axis" data-axis={axis}>
      {stops.slice(1).map((end, i) => {
        const length = end - stops[i]
        const active = !drag.current?.track && drag.current?.axis === axis && drag.current.index === i + 1
        const segments = trackSegments(table, axis, i + 1)
        return <div className="wb-table-segment" key={i}>
          <button type="button" data-table-track={axis} data-index={i} aria-label={'选中第 ' + (i + 1) + ' ' + label}
            style={col ? { left: stops[i], width: length } : { top: stops[i], height: length }}
            aria-pressed={full.includes(i)} disabled={!selectCell}
            onPointerDown={e => selectTrack(e, axis, i, stops)} onPointerMove={e => move(e, false)}
            onPointerUp={e => move(e, true)} onLostPointerCapture={cancel} onPointerCancel={cancel}
            onClick={e => {
              if (!e.detail) selectCell?.(selectTableAxis(node, cell, axis, i, e.shiftKey, e.ctrlKey || e.metaKey) || undefined)
            }} />
          {equal?.axis === axis && equal.peer === i && <div data-equal-guide={axis}
            style={col ? { left: stops[i], width: length } : { top: stops[i], height: length }} />}
          {(active || length * zoom >= 14) && segments.map(([first,last], part) => <div key={part}
            role="separator" tabIndex={part === 0 ? 0 : -1} aria-label={'调整第 ' + (i + 1) + ' ' + (col ? '列宽' : '行高')}
            aria-orientation={col ? 'vertical' : 'horizontal'} aria-valuenow={Math.round(length)} aria-valuemax={10000}
            data-table-resize={axis} data-index={i + 1} data-dragging={active || undefined}
            style={col ? { left: end, top: first, height: last - first } : { top: end, left: first, width: last - first }}
            onPointerDown={e => start(e, axis, i + 1)} onPointerMove={e => move(e, false)}
            onPointerUp={e => move(e, true)} onLostPointerCapture={cancel} onPointerCancel={cancel}
            onKeyDown={e => adjust(e, axis, i + 1)} onDoubleClick={e => e.stopPropagation()}>
            {active && part === 0 && <span>{Math.round(length)} px</span>}
          </div>)}
        </div>
      })}
      {canInsertTable(node, axis) && stops.map((at, i) => {
        if (i > 0 && i < count && Math.min(at - stops[i - 1], stops[i + 1] - at) * zoom < 16) return null
        const title = i === count ? '在末尾插入' + label : '在第 ' + (i + 1) + ' ' + label + '前插入' + label
        return <button type="button" key={i} data-table-insert={axis} data-index={i}
          title={title} aria-label={title} style={col ? { left: at } : { top: at }}
          onMouseDown={e => e.preventDefault()}
          onClick={() => {
            if (node.type !== 'text') return
            const next = changeTable(node, axis, i, 1)
            if (next !== node) {
              const order = Array.from({ length: count + 1 }, (_, at) => at < i ? at : at === i ? -1 : at - 1)
              changeNode(next, { axis, order })
              selectCell?.()
            }
          }}><span aria-hidden="true" /></button>
      })}
    </div>
  }
  return <div className="wb-table-tools" data-titled={!!node.tableTitle || undefined} style={{ ...position(table), transform: nodeTransform(table) }}
    onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') e.stopPropagation() }}>
    {preview && <div className="wb-node wb-table-preview" aria-hidden="true" style={{ opacity: table.opacity }}>
      <TableArt node={node} preview={preview} />
    </div>}
    {axisHandles('col', x)}
    {axisHandles('row', y)}
    {drop && <div data-table-drop={drop.axis} style={drop.axis === 'col' ? { left: drop.at } : { top: drop.at }} />}
    <div data-table-grip={node.id} title="拖动表格" onDoubleClick={e => e.stopPropagation()}>
      <svg width="14" height="10" viewBox="0 0 14 10" fill="currentColor" aria-hidden="true">
        {[2, 7, 12].map(x => <g key={x}><circle cx={x} cy="2.5" r="1.3" /><circle cx={x} cy="7.5" r="1.3" /></g>)}
      </svg>
    </div>
  </div>
}
