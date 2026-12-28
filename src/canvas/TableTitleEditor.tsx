import { useLayoutEffect, useRef } from 'react'
import type { CanvasNode } from '../../shared/board-types'
import type { Editing } from './BoardEditor'
import { center, screenPoint, type View } from './boardModel'
import { nodeTransform } from './drawing'

export function TableTitleEditor({ node, view, state, update, finish, cancel, save }: {
  node: CanvasNode; view: View; state: Editing; update: (next: Editing) => void
  finish: () => void; cancel: () => void; save: () => void
}) {
  const ref = useRef<HTMLInputElement>(null)
  const point = screenPoint(view, center(node))
  useLayoutEffect(() => {
    ref.current?.focus({ preventScroll: true })
    ref.current?.select()
  }, [state.id])
  return <div className="wb-table-title-layer" style={{
    left: point.x - node.width / 2, top: point.y - node.height / 2, width: node.width, height: node.height,
    transform: 'scale(' + view.zoom + ') ' + (nodeTransform(node) ?? ''),
  }}>
    <input className="wb-editing wb-table-title-input" ref={ref} autoComplete="off" aria-label="表格标题"
      value={state.value} maxLength={512} onBlur={() => finish()}
      onChange={e => update({ ...state, value: e.target.value, composing: (e.nativeEvent as InputEvent).isComposing })}
      onCompositionStart={() => update({ ...state, composing: true })}
      onCompositionEnd={e => update({ ...state, value: e.currentTarget.value, composing: false })}
      onKeyDown={e => {
        if (e.nativeEvent.isComposing || state.composing) return
        if (e.key === 'Enter') { e.preventDefault(); finish() }
        else if (e.key === 'Escape') { e.preventDefault(); cancel() }
        else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); save() }
      }} />
  </div>
}
