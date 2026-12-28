import { useLayoutEffect, useRef, useState, type CSSProperties, type Dispatch, type PointerEvent, type SetStateAction } from 'react'
import type { CanvasDocument, CanvasNode, Point } from '../../shared/board-types'
import { axisDelta, rotatedBox } from './boardGeometry'
import { bounds, center, clamp, contains, offset, worldPoint, zoomAt, type View } from './boardModel'
import { boardChord } from './boardShortcuts'
import { batchFocus, batchGuides, batchItems, changeBatch, type BatchAction, type BatchMode, type BatchResult } from './batchLayout'
import './batchLayout.css'

type Props = {
  doc: CanvasDocument; nodes: CanvasNode[]; view: View; setView: Dispatch<SetStateAction<View>>; initialTidy?: boolean
  selection: string[]; notify: (message: string) => void
  space: boolean; preview: (document?: CanvasDocument) => void; edit: (document: CanvasDocument) => void; exit: () => void
}

type Drag =
  | { type: 'pan' }
  | { type: 'pinch'; distance: number }
  | { type: 'node'; id: string }
  | { type: 'resize'; id: string; corner: string }
  | { type: 'gap'; axis: 'x' | 'y'; index: number }
type Gesture = { start: Point; view: View; doc: CanvasDocument; drag: Drag; moved?: boolean }
type Preview = BatchResult & { snapshot: CanvasDocument; source?: string; target?: string; gap?: 'x' | 'y' }
const initialMode: BatchMode = {}
const corners = ['nw', 'ne', 'sw', 'se', 'n', 'e', 's', 'w']
const point = (e: PointerEvent) => ({ x: e.clientX, y: e.clientY })
const middle = (a: Point, b: Point) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })
const distance = (a: Point, b: Point) => Math.max(1, Math.hypot(a.x - b.x, a.y - b.y))
const hintKey = 'space.board.batchLayout.hint.v1'
function showHint() {
  try { return !localStorage.getItem(hintKey) } catch { return true }
}

const commands = [
  ['width', '等宽', 'M3 3V21M21 3V21M7 5H17V10H7ZM7 14H17V19H7Z'],
  ['height', '等高', 'M3 3H21M3 21H21M5 7H10V17H5ZM14 7H19V17H14Z'],
  ['both', '相同大小', 'M3 5H10V19H3ZM14 5H21V19H14Z'],
  ['tidy', '整理', 'M3 3H10V10H3ZM14 3H21V10H14ZM3 14H10V21H3ZM14 14H21V21H14Z'],
] as const

export function BatchLayout({ doc, nodes, selection, notify, view, setView, space, preview, edit, exit, initialTidy }: Props) {
  const panel = useRef<HTMLDivElement>(null)
  const gesture = useRef<Gesture>(undefined)
  const pointers = useRef(new Map<number, Point>())
  const blank = useRef(false)
  const [base, setBase] = useState<string>()
  const [hint, setHint] = useState(showHint)
  const [pending, setDraft] = useState<Preview | undefined>(() =>
    initialTidy ? { ...changeBatch(doc, nodes, {}, { type: 'tidy' }, selection), snapshot: doc } : undefined)
  const draft = pending?.snapshot === doc ? pending : undefined
  const entered = useRef(false)
  // 撤销和重做复用同一快照。同步开关与整理状态只跟随本次会话，不写进画板文件。
  const [history] = useState(() => new WeakMap<CanvasDocument, BatchMode>())
  const [active, setActive] = useState<BatchResult>()
  const mode = active?.doc === doc ? active.mode : history.get(doc) ?? initialMode
  const chosen = new Set(nodes.map(n => n.id))
  const items = batchItems(draft ? draft.doc.nodes.filter(n => chosen.has(n.id)) : nodes, draft?.doc ?? doc, selection)
  const shown = draft?.mode ?? mode

  function dismiss() {
    setHint(false)
    try { localStorage.setItem(hintKey, '1') } catch { /* 当前会话仍可关闭提示。 */ }
  }
  function cancel() {
    gesture.current = undefined
    pointers.current.clear()
    setDraft(undefined)
    preview()
  }
  useLayoutEffect(() => {
    const el = panel.current
    if (!el) return
    if (!entered.current) {
      entered.current = true
      if (draft) { commit(draft); setDraft(undefined) }
      setView(v => batchFocus(items, v.zoom, { x: el.clientWidth, y: el.clientHeight }))
    }
    el.focus({ preventScroll: true })
    const wheel = (e: WheelEvent) => {
      if (gesture.current) { e.stopPropagation(); e.preventDefault() }
    }
    el.addEventListener('wheel', wheel, { passive: false })
    window.addEventListener('blur', cancel)
    return () => {
      window.removeEventListener('blur', cancel)
      el.removeEventListener('wheel', wheel)
      preview()
    }
  }, [])
  useLayoutEffect(() => {
    if (gesture.current && gesture.current.doc !== doc) cancel()
    function shortcut(e: KeyboardEvent) {
      if (e.isComposing || e.defaultPrevented || boardChord(e).combo !== 'mod+alt+t'
        || document.querySelector('dialog[open]') || document.activeElement?.closest('input, textarea, [contenteditable]')) return
      e.preventDefault()
      if (!e.repeat && !gesture.current) apply({ type: 'tidy' })
    }
    window.addEventListener('keydown', shortcut, true)
    return () => window.removeEventListener('keydown', shortcut, true)
  }, [doc, nodes, mode, selection])

  function commit(result: BatchResult) {
    if (result.error) return notify(result.error)
    history.set(result.doc, result.mode)
    setActive(result)
    if (result.doc !== doc) edit(result.doc)
  }
  function apply(action: BatchAction) {
    commit(changeBatch(doc, nodes, mode, action, selection))
  }
  function start(e: PointerEvent<HTMLDivElement>) {
    e.stopPropagation()
    const target = e.target as HTMLElement
    blank.current = target === e.currentTarget
    if (e.button > 2 || target.closest('button,.wb-batch-toolbar,.wb-batch-hint')) return
    const at = point(e)
    e.currentTarget.focus({ preventScroll: true })
    e.currentTarget.setPointerCapture(e.pointerId)
    pointers.current.set(e.pointerId, at)
    const [a, b] = pointers.current.values()
    if (b) {
      setDraft(undefined)
      preview()
      gesture.current = { start: middle(a, b), view, doc, drag: { type: 'pinch', distance: distance(a, b) } }
      return
    }
    const id = target.closest<HTMLElement>('[data-batch-node]')?.dataset.batchNode
    const { resize, batchGap, index } = target.dataset
    let drag: Drag = { type: 'pan' }
    if (!space && e.button === 0) {
      if (batchGap === 'x' || batchGap === 'y') drag = { type: 'gap', axis: batchGap, index: Number(index) }
      else if (id && resize) drag = { type: 'resize', id, corner: resize }
      else if (id) drag = { type: 'node', id }
    }
    gesture.current = { start: at, view, doc, drag }
  }
  function update(e: PointerEvent<HTMLDivElement>, finish: boolean) {
    e.stopPropagation()
    const g = gesture.current
    if (!g || g.doc !== doc || !pointers.current.has(e.pointerId)) return
    const { drag, start } = g
    const current = point(e)
    pointers.current.set(e.pointerId, current)
    if (drag.type === 'pinch') {
      const [a, b] = pointers.current.values()
      const next = zoomAt(g.view, start, g.view.zoom * distance(a, b) / drag.distance)
      const d = offset(middle(a, b), start)
      setView({ ...next, x: next.x + d.x, y: next.y + d.y })
      return
    }
    if (!g.moved && distance(start, current) <= 3) {
      if (finish && drag.type === 'node') setBase(drag.id === base ? undefined : drag.id)
      if (finish && blank.current && !space && !e.button) setBase(undefined)
      return
    }
    g.moved = true
    blank.current = false
    if (drag.type === 'pan') {
      setView({ ...g.view, x: g.view.x + current.x - start.x, y: g.view.y + current.y - start.y })
      return
    }
    const at = worldPoint(g.view, current), delta = offset(at, worldPoint(g.view, start))
    const action: BatchAction = drag.type === 'gap' ? { ...drag, delta: delta[drag.axis] }
      : drag.type === 'resize' ? { ...drag, delta, proportional: e.shiftKey }
      : { type: 'move', id: drag.id, delta: e.shiftKey && !mode.grid ? axisDelta(delta) : delta }
    const source = drag.type === 'node' ? drag.id : undefined
    const target = source && mode.grid ? batchItems(nodes, doc, selection).find(n => n.id !== source && contains(rotatedBox(n), at))?.id : undefined
    if (finish) {
      if (source && mode.grid) {
        if (target) apply({ type: 'swap', id: source, target })
      } else apply(action)
      return
    }
    const next = changeBatch(doc, nodes, mode, action, selection)
    setDraft({ ...next, snapshot: doc, source, target, gap: drag.type === 'gap' ? drag.axis : undefined })
    preview(next.doc)
  }

  if (!items.length) return null
  const box = bounds((draft?.source ? nodes : items).map(rotatedBox))!
  const x = (value: number) => view.x + value * view.zoom
  const y = (value: number) => view.y + value * view.zoom
  const w = globalThis.innerWidth || Infinity, h = globalThis.innerHeight || Infinity
  const left = clamp(x(center(box).x) - 110, w <= 740 ? 8 : 84, w - 228)
  const top = clamp(y(box.y) - 74, w <= 740 ? 60 : 72, h - 110)
  const below = y(box.y + box.height) + 26
  const guides = batchGuides(items, shown.grid)
  return <div className="wb-batch" tabIndex={-1} ref={panel} data-space={space || undefined}
    onPointerDown={start} onPointerMove={e => update(e, false)}
    onPointerUp={e => { update(e, true); if (pointers.current.has(e.pointerId)) cancel() }}
    onPointerCancel={e => { e.stopPropagation(); cancel() }}
    onLostPointerCapture={e => { if (pointers.current.has(e.pointerId)) cancel() }}
    onContextMenu={e => { e.stopPropagation(); e.preventDefault() }}
    onDoubleClick={e => { e.stopPropagation(); if (blank.current && !space) exit() }}
    onKeyDown={e => {
      if ((e.key === 'Enter' || e.key === ' ') && (e.target as Element).closest('button')) e.stopPropagation()
    }}>
    {items.map((n, i) => {
      const active = base === n.id
      const tiny = Math.min(n.width, n.height) * view.zoom < 28
      return <div key={n.id} className="wb-batch-item" role="button" tabIndex={0}
        aria-label={'设为基准图形 ' + (i + 1)} aria-pressed={active} title={active ? '取消基准图形' : '设为基准图形'}
        data-batch-node={n.id} data-base={active || undefined} data-source={draft?.source === n.id || undefined}
        data-target={draft?.target === n.id || undefined} data-grid={!!shown.grid || undefined}
        style={{ left: x(n.x), top: y(n.y), width: n.width * view.zoom, height: n.height * view.zoom,
          transform: n.angle ? 'rotate(' + n.angle + 'deg)' : undefined }}
        onKeyDown={e => {
          if (e.key !== ' ' && e.key !== 'Enter') return
          e.preventDefault()
          setBase(active ? undefined : n.id)
        }}>
        {active && corners.map(c => (!tiny || c === 'se') && <span key={c} className="wb-grip" data-resize={c} />)}
        {active && draft && !draft.source && !draft.gap && <span className="wb-dimensions">{n.width} × {n.height}</span>}
      </div>
    })}
    {guides.map(({ axis, index, position, start, end }) => {
      const size = shown.grid!.gap[axis]
      const horizontal = axis === 'x'
      const cross = guides.find(g => g.axis !== axis)
      const extent = cross ? cross.position - shown.grid!.gap[cross.axis] / 2 : end
      const handle = (extent - start) * view.zoom
      const style: CSSProperties & { '--wb-gap-length': string } = {
        ...(horizontal ? { left: x(position), top: y(start), height: handle } : { top: y(position), left: x(start), width: handle }),
        '--wb-gap-length': (end - start) * view.zoom + 'px',
      }
      return <div key={axis + index} className="wb-batch-gap" data-batch-gap={axis} data-index={index}
        data-changing={draft?.gap === axis || undefined} tabIndex={0} role="slider"
        aria-valuemin={0} aria-valuenow={size} aria-orientation={horizontal ? 'horizontal' : 'vertical'}
        aria-label={horizontal ? '水平间距' : '垂直间距'} title={horizontal ? '调整水平间距' : '调整垂直间距'}
        style={style}
        onKeyDown={e => {
          if (!e.key.startsWith('Arrow')) return
          e.preventDefault()
          const sign = e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 1
          apply({ type: 'gap', axis, index, delta: sign * (e.shiftKey ? 10 : 1) * (index + .5) })
        }}>
        <span>{size}</span>
      </div>
    })}
    <div className="wb-float wb-batch-toolbar" role="toolbar" aria-label="批量排版" style={{ left, top }}
      onMouseDown={e => e.preventDefault()}>
      {commands.map(([key, label, path]) => {
        const enabled = key === 'tidy' ? !!shown.grid : shown.size === key
        return <button key={key} aria-label={label} aria-pressed={enabled} title={enabled ? '取消' + label : label}
          onClick={() => apply(key === 'tidy' ? { type: 'tidy' } : { type: 'size', size: key, base })}>
          <svg width="19" height="19" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.7" fill="none"
            strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={path} /></svg>
        </button>
      })}
      <button aria-label="退出批量排版" title="退出批量排版 (Esc)" onClick={exit}>退出</button>
    </div>
    {hint && !draft && below > top + 54 && below < h - 126 &&
      <div className="wb-float wb-batch-hint" style={{ top: below }}>
        <span>单击图形设为基准。整理后拖动图形换位，拖动粉线调整间距。</span>
        <button onClick={dismiss}>知道了</button>
      </div>}
  </div>
}
