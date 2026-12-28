import { useEffect, useLayoutEffect, useMemo, useRef, type CSSProperties, type KeyboardEvent, type FocusEvent } from 'react'
import type { CanvasDocument, CanvasEdge, CanvasNode, TextRange } from '../../shared/board-types'
import { center, clamp, screenPoint, tableCell, tableEditorBox, type Box, type View } from './boardModel'
import { remapRuns, replaceRuns } from './textRuns'
import { updateSwimlane } from './swimlane'
import { checkPaste } from './boardPayload'
import { growText } from './boardText'
import { inlineEditorGeometry } from './editorGeometry'
import { tableTextNode, nextTableCell, pasteTable, tableCellText, tableCellNode, setTableCell } from './boardTable'
import { boardChord, formatKeys, textFormat } from './boardShortcuts'
import { captionText, changeCaption, formatCaption } from './captionStyle'
import { captionBounds, captionLayout, captionPadding } from './edgeCaption'
import { edgeGeometry, edgeStyle, nodeStyle } from './drawing'
import { RichEditor, editorRange } from './RichEditor'
import { formatEditing, rangeFormat } from './editingStyle'
import { mindText, writeMindText } from './mindWriting'
import { isAutoMind, reflowMind } from './mindLayout'
import { TableTitleEditor } from './TableTitleEditor'
import { FrameTitleEditor } from './FrameTitle'
import { isSection, frameTitleBox } from './frame'
import { isFigure } from './shapes'

export type Editing = {
  original: CanvasDocument; id: string; value: string; cell?: string; edit?: TextRange; pastedGrid?: boolean; created?: boolean; composing?: boolean; rich?: boolean
}

export function edgeBox(doc: CanvasDocument, edge: CanvasEdge): Box {
  const { label, labelAngle } = edgeGeometry(edge, doc.nodes.find(n => n.id === edge.fromNode)!, doc.nodes.find(n => n.id === edge.toNode)!)
  const { width, height } = captionLayout(edge.label ? edge : { ...edge, label: '输入文本' }, label).box
  return captionBounds(label, labelAngle, width, height)
}

export function nodeBox(n: CanvasNode, cell?: string): Box {
  if (isSection(n)) return frameTitleBox(n)
  const position = tableCell(n, cell)
  return position ? tableEditorBox(n, ...position) : n
}

export function editingFor(doc: CanvasDocument, id: string, cell?: string, created = false): Editing {
  const edge = doc.edges.find(e => e.id === id)
  const n = doc.nodes.find(n => n.id === id)
  let value = n?.type === 'text' ? mindText(n).text : edge?.label ?? ''
  if (n?.shape === 'table') {
    if (cell === '$title') return { original: doc, id, cell, value: n.tableTitle ?? '', created }
    const [r, c] = tableCell(n, cell) ?? [0, 0]
    cell = r + ',' + c
    value = tableCellText(n, cell)
  } else cell = undefined
  // textarea 和可编辑 DOM 都以 LF 计数。先映射旧文件的区间，避免选中半个表情。
  if (!cell && value.includes('\r')) {
    const normalized = value.replace(/\r\n?/g, '\n')
    const runs = replaceRuns(value, /\r\n?/g, '\n', edge?.runs ?? n?.runs)
    if (edge) doc = { ...doc, edges: doc.edges.map(e => e === edge ? { ...e, label: normalized, runs } : e) }
    else if (n?.type === 'text') doc = { ...doc, nodes: doc.nodes.map(item => item === n ? { ...n, text: normalized, runs } : item) }
    value = normalized
  }
  return { original: doc, id, value, cell, created }
}

export function applyEditing(state: Editing, old: CanvasDocument) {
  const { original, id, value, cell, created } = state
  const node = original.nodes.find(n => n.id === id)
  if (!node) {
    const label = value.trim() ? value : ''
    if (label === (original.edges.find(e => e.id === id)?.label ?? '')) return original
    return { ...original, edges: original.edges.map(edge => edge.id === id ? changeCaption(edge, label, state.edit) : edge) }
  }
  if (node.type !== 'text') return original
  if (!value.trim() && created && node.shape === 'text') return old
  const text = isSection(node) ? value.trim() || '分区' : value
  if (node.shape === 'table') {
    if (!cell) return original
    if (cell === '$title') {
      const tableTitle = value.trim() || undefined
      return tableTitle === node.tableTitle ? original
        : { ...original, nodes: original.nodes.map(n => n === node ? { ...n, tableTitle } : n) }
    }
    const table = setTableCell(node, cell, value, undefined, state.edit)
    return table === node ? original : { ...original, nodes: original.nodes.map(n => n === node ? table : n) }
  }
  if (node.shape === 'mind') {
    const topic = writeMindText(node, text, state.edit)
    const updated = topic === node ? original : { ...original, nodes: original.nodes.map(n =>
      n !== node ? n : isAutoMind(topic) ? topic : growText(topic)) }
    return isAutoMind(node) ? reflowMind(updated, id) : updated
  }
  if (node.text === text) return original
  const next = growText({ ...node, text, ...(node.runs && { runs: remapRuns(node.text, text, node.runs, state.edit) }) })
  return { ...original, nodes: original.nodes.map(n => n.id === id ? next : n) }
}

export function BoardEditor({ state, preview, view, update, finish, cancel, save, notify, branch, nextSticky, range, onRange, link, travel }: {
  travel: (forward: boolean) => boolean
  range?: TextRange; onRange: (range?: TextRange) => void; link: (selection?: TextRange) => void
  state: Editing; preview?: CanvasNode; view: View; update: (editor: Editing) => void; finish: (nextCell?: string) => void
  cancel: () => void; save: () => void; notify: (message: string) => void
  branch: (kind: 'parent' | 'child') => void
  nextSticky: () => void
}) {
  const ref = useRef<HTMLTextAreaElement>(null)
  const { original, id, cell, value } = state
  const node = preview?.id === id ? preview : original.nodes.find(n => n.id === id)
  const line = !node ? original.edges.find(e => e.id === id) : undefined
  const edge = useMemo(() => line && changeCaption(line, value), [line, value])
  const captionNode = useMemo(() => edge && captionText({ ...edge, label: value }), [edge, value])
  const gridText = useMemo(() => node?.shape === 'table' && cell && cell !== '$title'
    ? tableTextNode(node, cell) : undefined, [node, cell])
  const inline = !!node && (!!gridText || isFigure(node.shape) || node.shape === 'text' || node.shape === 'mind' || node.shape === 'sticky')
  const caption = edge && edgeGeometry(edge, original.nodes.find(n => n.id === edge.fromNode)!, original.nodes.find(n => n.id === edge.toNode)!)
  const box = node ? nodeBox(node, cell) : captionLayout({ ...edge!, label: value || '输入文本' }, caption!.label).box
  const style = node ? nodeStyle(tableCellNode(node, cell)) : edgeStyle(edge!)
  const formatted = gridText ?? node ?? captionNode
  const rich = inline && !!(state.rich || formatted?.runs?.length || formatted?.highlight || formatted?.description !== undefined) || !!edge && !!(state.rich || edge.runs?.length)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    el.focus({ preventScroll: true })
    el.select()
    function selected() {
      if (el && document.activeElement === el) onRange(editorRange(el))
    }
    document.addEventListener('selectionchange', selected)
    return () => document.removeEventListener('selectionchange', selected)
  }, [id, cell, rich, onRange])
  useLayoutEffect(() => {
    const input = ref.current
    if (input && range && !state.composing && (input.selectionStart !== range.from || input.selectionEnd !== range.to)) {
      input.setSelectionRange(range.from, range.to)
    }
  }, [range, value, state.composing])
  if (node?.shape === 'table' && cell === '$title')
    return <TableTitleEditor {...{ node, view, state, update, finish, cancel, save }} />
  if (node && isSection(node)) return <FrameTitleEditor {...{ node, view, state, update, finish, cancel, save }} />
  const css: CSSProperties = {
    // 新图形能立即输入，同时把首次拖动或双击交给图形本身。
    pointerEvents: inline && state.created && (isFigure(node.shape) || node.shape === 'mind') && !value ? 'none' : undefined,
    background: inline ? 'transparent' : style.fill && style.fill !== 'transparent' ? style.fill : 'white',
    color: inline && style.fill === 'transparent' && !node.ink ? 'var(--wb-ink)' : style.ink,
    fontWeight: style.bold ? 700 : 400, fontStyle: style.italic ? 'italic' : undefined,
    textDecoration: rich ? undefined : [style.underline && 'underline', style.strike && 'line-through'].filter(Boolean).join(' '),
    textAlign: style.align ?? 'center',
  }
  if (inline) {
    Object.assign(css, inlineEditorGeometry(node, box, view, style.size, gridText))
  } else if (edge && caption) {
    const point = screenPoint(view, center(box))
    Object.assign(css, {
      left: point.x, top: point.y, width: box.width, height: Math.max(box.height, style.size * 1.4 + captionPadding.y * 2),
      fontSize: style.size, paddingBlock: captionPadding.y, paddingInline: captionPadding.x,
      transform: 'translate(-50%, -50%) scale(' + view.zoom + ') rotate(' + caption.labelAngle + 'deg)',
      background: style.fill, boxShadow: 'none', border: 0,
    })
  } else {
    const point = screenPoint(view, center(box))
    const width = clamp(box.width * view.zoom, 136, innerWidth - 32)
    const height = clamp(box.height * view.zoom, 50, Math.min(innerHeight - 154, 380))
    Object.assign(css, {
      width, height, fontSize: clamp(style.size * view.zoom, 16, 40),
      left: clamp(point.x - width / 2, 12, innerWidth - width - 12),
      top: clamp(point.y - height / 2, 64, innerHeight - height - 66),
    })
  }
  function blur(e: FocusEvent) {
    if (!e.relatedTarget?.closest('.wb-format-wrap,.wb-edge-format,.wb-edge-menu')) finish()
  }
  function onKeyDown(e: KeyboardEvent<HTMLDivElement | HTMLTextAreaElement>) {
    if (e.nativeEvent.isComposing || state.composing) return
    const { cmd, combo } = boardChord(e.nativeEvent)
    if (combo === 'mod+z' || combo === 'mod+shift+z' || combo === 'mod+y') {
      if (travel(combo !== 'mod+z') || value || !state.created || node?.shape === 'text') {
        e.preventDefault()
        return
      }
    }
    const format = formatKeys[combo]
    // Shift + H/V 在输入框中是普通的大写字母。格式和文字一起预览、保存或取消。
    // 空图形刚落笔时，复制、撤销等作用于图形。文字输入后交还给原生输入框。
    if (inline && node.shape !== 'text' && state.created && !value && (['mod+z', 'mod+shift+z', 'mod+y', 'mod+d', 'mod+c', 'mod+x', 'mod+a', 'mod+g',
      'mod+shift+g', 'mod+alt+c', 'mod+alt+v', 'delete', 'backspace'].includes(combo))) {
      e.currentTarget.blur()
      return
    }
    if (combo === 'mod+k' && (inline || edge) && value) {
      e.preventDefault()
      link(editorRange(e.currentTarget))
      return
    }
    if (format && format !== 'flipX' && format !== 'flipY') {
      e.preventDefault()
      const sel = editorRange(e.currentTarget)
      const patch = formatted && rangeFormat(formatted, sel, format)
      if (patch && formatted) {
        onRange(sel)
        const draft = applyEditing(state, original)
        const updated = node ? formatEditing(draft, node, sel, patch, cell)
          : { ...draft, edges: draft.edges.map(e => e.id === id ? formatCaption(e, patch, sel) : e) }
        update({ ...state, original: updated })
      } else update({ ...state, original: textFormat(original, [id], format, cell) })
    } else if (e.key === 'Escape') {
      e.preventDefault()
      const root = node?.shape === 'mind' && !original.edges.some(edge => edge.mind && edge.toNode === node.id)
      if (state.pastedGrid) cancel()
      else if (gridText || edge || node?.shape === 'mind' && !state.created || inline && state.created && (root || isFigure(node.shape) || node.shape !== 'text' && !!value)) finish()
      else cancel()
    }
    else if (cmd && e.key.toLowerCase() === 's') { e.preventDefault(); save() }
    else if (e.key === 'Enter' && cmd) { e.preventDefault(); finish() }
    else if (node?.shape === 'mind' && e.key === 'Enter' && e.shiftKey && !rich) {
      e.preventDefault()
      const sel = editorRange(e.currentTarget) ?? { from: value.length, to: value.length }
      const caret = sel.from + 1
      onRange({ from: caret, to: caret })
      update({ ...state, value: value.slice(0, sel.from) + '\n' + value.slice(sel.to), edit: sel, rich: true })
    }
    else if (e.key === 'Tab' && node?.shape === 'sticky' && !cmd && !e.altKey && !e.shiftKey) {
      e.preventDefault()
      if (!e.repeat) nextSticky()
    }
    else if (e.key === 'Tab' && node?.shape === 'mind' && !cmd && !e.altKey) {
      e.preventDefault()
      branch(e.shiftKey ? 'parent' : 'child')
    } else if (cell && node?.cols && node.rows && (e.key === 'Tab' || e.key === 'Enter')) {
      e.preventDefault()
      const next = nextTableCell(node, cell, e.key, e.shiftKey)
      finish(next === cell ? undefined : next)
    } else if (e.key === 'Enter' && !e.shiftKey && (!node || isFigure(node.shape) || ['mind', 'text', 'frame'].includes(node.shape ?? ''))) {
      e.preventDefault()
      finish()
    }
  }
  function paste(text: string, sel: TextRange) {
    try {
      const table = cell && node ? pasteTable(text, node, node, cell) : undefined
      if (!table || !node) {
        // 单格或普通文字保留光标。按整份画板校验，计入其他图形和 JSON 转义。
        const next = value.slice(0, sel.from) + text + value.slice(sel.to)
        checkPaste(applyEditing({ ...state, value: next, edit: sel }, original))
        return false
      }
      const next = checkPaste(updateSwimlane(applyEditing(state, original), node, table))
      // 整块粘贴可能扩展多行多列，退出该次预览时允许 Esc 整体取消。
      update({ ...editingFor(next, id, cell), pastedGrid: true })
    } catch (error) {
      notify(error instanceof Error ? error.message : '无法粘贴。')
    }
    return true
  }
  if (rich && formatted) return <RichEditor key={cell} node={formatted} caption={!!edge} style={css} {...{ range, onRange, onKeyDown, paste }} composing={state.composing}
    onBlur={blur} onText={(value, composing, edit) => update({ ...state, rich: true, value, composing, edit })} />
  return <textarea aria-label="编辑内容" className="wb-editing" ref={ref} value={value}
    data-sticky={node?.shape === 'sticky' || undefined} data-inline={inline || undefined} data-caption={!!edge || undefined} placeholder={inline || edge ? '输入文本' : undefined} rows={1}
    onSelect={e => onRange(editorRange(e.currentTarget))}
    onChange={e => {
      onRange(editorRange(e.currentTarget))
      update({ ...state, value: e.target.value, composing: (e.nativeEvent as InputEvent).isComposing })
    }}
    onCompositionStart={() => update({ ...state, composing: true })}
    onCompositionEnd={e => update({ ...state, value: e.currentTarget.value, composing: false })}
    onPaste={event => {
      const range = editorRange(event.currentTarget)
      if (range && !state.composing && paste(event.clipboardData.getData('text/plain').replace(/\r\n?/g, '\n'), range))
        event.preventDefault()
    }}
    onBlur={blur}
    style={css} onKeyDown={onKeyDown} />
}
