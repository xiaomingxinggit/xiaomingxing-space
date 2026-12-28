import { useLayoutEffect, useRef } from 'react'
import type { CanvasNode } from '../../shared/board-types'
import type { Editing } from './BoardEditor'
import { screenPoint, type View } from './boardModel'
import { frameTitle, titleStyle } from './frame'
import './frame.css'

function labelStyle({ box, ink }: ReturnType<typeof frameTitle>) {
  return {
    width: box.width, height: box.height, color: ink, font: titleStyle.font, lineHeight: box.height + 'px',
    paddingInline: titleStyle.padding, background: titleStyle.fill, borderRadius: titleStyle.radius,
  }
}

export function FrameTitle({ node }: { node: CanvasNode }) {
  const label = frameTitle(node)
  return <span className="wb-frame-title" data-frame-title=""
    title={node.type === 'text' && node.text !== label.text ? node.text : undefined}
    style={{ ...labelStyle(label), left: 0, top: label.box.y - node.y, boxShadow: 'inset 0 0 0 1px ' + titleStyle.border }}>
    {label.text}
  </span>
}

export function FrameTitleEditor({ node, view, state, update, finish, cancel, save }: {
  node: CanvasNode; view: View; state: Editing; update: (next: Editing) => void
  finish: () => void; cancel: () => void; save: () => void
}) {
  const ref = useRef<HTMLInputElement>(null)
  const label = frameTitle(node, state.value)
  const point = screenPoint(view, label.box)
  useLayoutEffect(() => {
    ref.current?.focus({ preventScroll: true })
    ref.current?.select()
  }, [state.id])
  return <input className="wb-editing wb-frame-title" aria-label="重命名标题" ref={ref} autoComplete="off"
    style={{ ...labelStyle(label), left: point.x, top: point.y, transform: 'scale(' + view.zoom + ')' }}
    value={state.value} onBlur={() => finish()}
    onCompositionStart={() => update({ ...state, composing: true })}
    onCompositionEnd={e => update({ ...state, value: e.currentTarget.value, composing: false })}
    onChange={e => update({ ...state, value: e.currentTarget.value, composing: (e.nativeEvent as InputEvent).isComposing })}
    onKeyDown={e => {
      if (e.nativeEvent.isComposing || state.composing) return
      if (e.key === 'Enter') { e.preventDefault(); finish() }
      else if (e.key === 'Escape') { e.preventDefault(); cancel() }
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); save() }
    }} />
}
