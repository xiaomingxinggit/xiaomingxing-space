import { useEffect, useLayoutEffect, useRef } from 'react'
import type { CanvasDocument, CanvasNode, Point } from '../../shared/board-types'
import { copySelection, createNode, moveSelection, nodeText, uid, type View, worldPoint } from './boardModel'
import { updateSwimlane } from './swimlane'
import { checkPaste } from './boardPayload'
import { separateTable, copyTableSlice, nextTableCell, pasteTableSlice, pasteTable, setTableCell, tableCellNode, tableSelectionText } from './boardTable'
import { arrange, expandForMove, expandSelection, type Align, type BranchKind, type Layer } from './boardCommands'
import { boardChord, copyAppearance, formatKeys, pasteAppearance, selectGroupMember, textFormat } from './boardShortcuts'
import { mindText } from './mindWriting'
import type { ToolPreset } from './ToolPalette'

export type Command = 'save' | 'search' | 'moreShapes' | 'removeFrame' | 'undo' | 'redo' | 'duplicate' | 'delete' | 'copyImage' | 'copy' | 'paste' | 'copyStyle' | 'pasteStyle'
  | 'batch' | 'tidy' | 'group' | 'ungroup' | 'lock' | 'grid' | 'quick' | 'fold' | 'materials'
  | 'fullscreen' | 'toolbar' | 'foldAll' | 'description' | 'textLink' | 'link' | 'help' | 'fit' | 'fitSelection' | 'zoomIn' | 'zoomOut' | 'resetZoom' | Layer | BranchKind

const tools: Record<string, ToolPreset['tool']> = { v: 'select', r: 'round', s: 'rect', d: 'diamond', o: 'ellipse',
  t: 'text', n: 'sticky', l: 'arrow', a: 'arrow', f: 'frame', p: 'pen', e: 'eraser' }
const shortcuts: Record<string, Command> = {
  'mod+s': 'save', 'mod+f': 'search', 'mod+0': 'resetZoom', 'shift+1': 'fit', 'shift+2': 'fitSelection',
  '1': 'fit', '0': 'resetZoom', '-': 'zoomOut', '=': 'zoomIn', 'shift+=': 'zoomIn', 'mod+-': 'zoomOut',
  'mod+=': 'zoomIn', 'mod+shift+=': 'zoomIn', 'shift+g': 'grid', 'shift+q': 'quick',
  'mod+enter': 'fullscreen', 'mod+backslash': 'toolbar',
  'mod+shift+c': 'copyImage', '?': 'help', 'shift+/': 'help', f1: 'help',
}
const editingKeys: Record<string, Command> = {
  'mod+z': 'undo', 'mod+shift+z': 'redo', 'mod+y': 'redo', 'mod+d': 'duplicate', 'mod+g': 'group',
  'mod+alt+t': 'tidy', 'mod+shift+g': 'ungroup', 'mod+alt+l': 'lock', 'mod+k': 'link', 'mod+alt+shift+c': 'foldAll',
  'mod+]': 'front', 'mod+[': 'back', 'mod+shift+]': 'front', 'mod+shift+[': 'back',
  'mod+alt+]': 'up', 'mod+alt+[': 'down', ']': 'up', '[': 'down', 'shift+]': 'front', 'shift+[': 'back', 'alt+.': 'fold', 'mod+.': 'fold',
  delete: 'delete', backspace: 'delete', m: 'moreShapes', 'alt+m': 'materials',
}
const arrangeKeys: Record<string, Align> = {
  'alt+a': 'left', 'alt+d': 'right', 'alt+w': 'top', 'alt+s': 'bottom', 'alt+h': 'center', 'alt+v': 'middle',
  'mod+alt+shift+h': 'spaceX', 'mod+alt+shift+v': 'spaceY',
}
const batchShortcuts = new Set<Command>(['save', 'fitSelection', 'resetZoom', 'fit', 'zoomOut', 'zoomIn', 'redo', 'undo', 'batch', 'tidy', 'fullscreen'])
const clipType = 'application/x-space-board-id'
const typing = () => !!document.querySelector('dialog[open], #splash') || !!document.activeElement?.closest('input, textarea, select, [contenteditable], .wb-material-browser')
const midpoint = () => ({ x: innerWidth / 2, y: innerHeight / 2 })

type Options = {
  prepareCut: () => (() => void) | undefined
  doc: CanvasDocument; visible: CanvasDocument; selection: string[]; view: View; locked: boolean; drawing: boolean; hand: boolean; arranging: boolean
  isolated?: CanvasNode; flipMedia?: (axis: 'flipX' | 'flipY') => void
  choose: (tool: ToolPreset) => void; select: (ids: string[]) => void; setSpace: (flag: boolean) => void; cancel: () => void
  edit: (doc: CanvasDocument) => void; type: (id: string, enter?: boolean) => void; run: (command: Command) => void
  insert: (node: CanvasNode) => void; paste: (doc: CanvasDocument, at: Point) => void; upload: (files: File[], at?: Point) => void
  active: () => boolean; editing: boolean; cell?: string; selectCell: (cell?: string) => void; notify: (message: string) => void
}
export function useBoardKeys(options: Options) {
  const pointer = useRef<Point | undefined>(undefined)
  const appearance = useRef<ReturnType<typeof copyAppearance>>(null)
  const memory = useRef<{ id: string; content?: CanvasDocument; table?: CanvasNode; text: string; writing?: boolean; localOnly?: boolean }>(null)
  const latest = useRef<Options | undefined>(options)
  useLayoutEffect(() => {
    latest.current = options
    return () => { latest.current = undefined }
  })
  const { selection, doc, view, locked } = options
  function copyStyle() {
    const source = doc.nodes.find(n => selection.includes(n.id)) ?? doc.edges.find(e => selection.includes(e.id))
    if (!source) return
    appearance.current = copyAppearance('type' in source ? tableCellNode(source, options.cell) : source)
    options.notify('已复制样式')
  }
  function pasteStyle() {
    if (locked) return
    if (appearance.current) options.edit(pasteAppearance(doc, selection, appearance.current, options.cell))
    else options.notify('请先选中图形并复制样式。')
  }
  function destination() {
    const target = latest.current
    if (!options.active() || !target || target.locked) return
    if (target.drawing || target.editing || target.arranging || typing()) {
      target.notify('请完成当前编辑后再粘贴。')
      return
    }
    return target
  }
  function keep() {
    const table = options.cell && selection.length === 1 && doc.nodes.find(n => n.id === selection[0] && n.shape === 'table')
    if (table && options.cell) {
      memory.current = { id: uid(), table: copyTableSlice(table, options.cell), text: tableSelectionText(table, options.cell) }
      return memory.current
    }
    const content = options.isolated ? { ...doc, nodes: [options.isolated], edges: [] }
      : copySelection(doc, expandSelection(doc, selection, true), { x: 0, y: 0 })
    if (!content.nodes.length) return
    const text = [...content.nodes.map(n => nodeText(mindText(n))), ...content.edges.map(e => e.label)].filter(Boolean).join('\n')
    memory.current = { id: uid(), content, text }
    return memory.current
  }
  function pasteCells(text: string, at: Point, target: Options, slice?: CanvasNode) {
    const current = target.selection.length === 1 ? target.doc.nodes.find(n => n.id === target.selection[0]) : undefined
    try {
      if (slice && (!target.cell || current?.shape !== 'table')) {
        target.paste({spaceBoard:1, nodes:[separateTable(slice)], edges:[]}, at)
        return true
      }
      const table = slice && target.cell && current?.shape === 'table' ? pasteTableSlice(current, target.cell, slice)
        : pasteTable(text, at, current, target.cell) ?? (text && target.cell && current?.type === 'text'
        && current.shape === 'table' ? setTableCell(current, target.cell, text) : undefined)
      if (!table) return false
      if (table === current) return true
      if (current && table.id === current.id) {
        target.edit(checkPaste(updateSwimlane(target.doc, current, table)))
      } else target.paste({spaceBoard:1, nodes:[table], edges:[]}, at)
    } catch (error) {
      target.notify(error instanceof Error ? error.message : '无法粘贴表格。')
    }
    return true
  }
  function textNode(text: string, at: Point, target: Options) {
    const node = createNode('text', at, text)
    node.width = Math.min(480, innerWidth - 50)
    node.height = Math.min(10000, 26 * text.split('\n').reduce((sum, line) =>
      sum + Math.max(1, Math.ceil(line.length * 18 / Math.max(1, node.width - 24))), 0) + 26)
    node.x = Math.round(at.x - node.width / 2)
    node.y = Math.round(at.y - node.height / 2)
    target.paste({spaceBoard:1, nodes:[node], edges:[]}, at)
  }
  // 系统剪贴板里只放可读文字和本次选区的随机标记，完整图元只驻留当前画板。
  function marked(item: NonNullable<typeof memory.current>) {
    const span = document.createElement('span')
    span.dataset.spaceBoard = item.id
    span.textContent = item.text || '\u200b'
    return span.outerHTML
  }
  const isMarked = (html: string, id: string) => html.includes('data-space-board="' + id + '"')
  function copyMenu(cut: boolean) {
    const remove = cut ? options.prepareCut() : undefined
    if (cut && !remove) return
    const item = keep()
    if (!item) return
    item.writing = true
    const fallback = () => {
      item.localOnly = true
      item.writing = false
      if (memory.current === item) options.notify('已在画板内复制，请使用右键粘贴。')
    }
    try {
      const payload = new ClipboardItem({
        'text/plain': new Blob([item.text], { type: 'text/plain' }),
        'text/html': new Blob([marked(item)], { type: 'text/html' }),
      })
      void navigator.clipboard.write([payload]).then(() => { item.writing = false }, fallback)
    } catch { fallback() }
    remove?.()
  }
  function pasteLocal(item: NonNullable<typeof memory.current>, at: Point, target = destination()) {
    if (!target) return
    if (item.content) target.paste(item.content, at)
    else if ((item.text || item.table) && !pasteCells(item.text, at, target, item.table) && item.text) textNode(item.text, at, target)
  }
  async function pasteMenu(at: Point) {
    if (locked) return
    const local = memory.current
    if (local?.writing || local?.localOnly) return pasteLocal(local, at)
    try {
      const items = await navigator.clipboard.read()
      for (const item of items) {
        const read = async (type: string) => (await item.getType(type)).text()
        if (local && item.types.includes('text/html') && isMarked(await read('text/html'), local.id))
          return pasteLocal(local, at)
        const text = item.types.includes('text/plain') ? await read('text/plain') : undefined
        if (text && (text.includes('\t') || latest.current?.cell)) {
          const target = destination()
          if (!target || pasteCells(text, at, target)) return
        }
        if (item.types.includes('image/png')) {
          const png = await item.getType('image/png')
          return destination()?.upload([new File([png], '粘贴图片-' + Date.now() + '.png', { type: 'image/png' })], at)
        }
        if (text !== undefined) {
          const target = destination()
          if (!target) return
          if (local && text === local.text && !item.types.includes('text/html')) return pasteLocal(local, at, target)
          if (text.trim()) return textNode(text, at, target)
        }
      }
    } catch { /* 不能读取系统剪贴板时仍能粘贴画板中的选区。 */ }
    const target = destination()
    if (local && target) pasteLocal(local, at, target)
    else target?.notify('请用 Ctrl + V 粘贴剪贴板内容')
  }
  useEffect(() => {
    const o = options
    function key(e: KeyboardEvent) {
      if (e.isComposing || e.defaultPrevented || document.querySelector('dialog[open], #splash')) return
      if (e.key === 'Escape' && !document.activeElement?.matches('.wb-editing')) {
        e.preventDefault()
        o.cancel()
        return
      }
      const libraryTab = document.activeElement?.matches('.wb-shape-library [role=tab]')
      if (o.drawing || typing() && !(libraryTab && e.key.toLowerCase() === 'm')) return
      if ((e.key === 'Enter' || e.key === ' ') && document.activeElement?.closest('.wb-link-info')) return
      const { cmd, key: k, combo } = boardChord(e)
      const chosen = doc.nodes.find(n => selection.length === 1 && n.id === selection[0])
      const command = shortcuts[combo] ?? (!locked ? editingKeys[combo] : undefined)
      if (o.arranging) {
        if (command && batchShortcuts.has(command)) o.run(command)
        else if (k === ' ' && !cmd) o.setSpace(true)
        else if (k === 'tab' || k === 'enter') return
        e.preventDefault()
        return
      }
      if (command) o.run(command)
      else if (o.isolated && (combo === 'shift+h' || combo === 'shift+v')) {
        if (!locked) o.flipMedia?.(combo === 'shift+h' ? 'flipX' : 'flipY')
      }
      else if (o.isolated && !cmd && !e.altKey && k !== ' ') return
      else if (combo === 'mod+alt+c') copyStyle()
      else if (combo === 'mod+a') o.select([...o.visible.nodes.filter(n => n.shape !== 'anchor').map(n => n.id), ...o.visible.edges.map(e => e.id)])
      else if (k === ' ' && !cmd && !e.repeat && !locked && chosen?.shape === 'mind') o.type(chosen.id)
      else if (k === ' ' && !cmd) o.setSpace(true)
      else if (locked) return
      else if (combo === 'mod+alt+v') pasteStyle()
      else if (arrangeKeys[combo]) o.edit(arrange(doc, selection, arrangeKeys[combo]))
      else if (formatKeys[combo]) o.edit(textFormat(doc, selection, formatKeys[combo], o.cell))
      else if (chosen?.shape === 'table' && chosen.cols && chosen.rows && o.cell && !chosen.locked
        && (k === 'tab' || k.startsWith('arrow')) && !cmd) {
        o.selectCell(nextTableCell(chosen, o.cell, k, e.shiftKey))
      }
      else if (k === 'enter' && selectGroupMember(doc, selection, !e.shiftKey) !== selection)
        o.select(selectGroupMember(doc, selection, !e.shiftKey))
      else if (chosen?.shape === 'mind' && (k === 'tab' || k === 'enter') && !cmd)
        o.run(k === 'enter' ? e.shiftKey ? 'description' : 'sibling' : e.shiftKey ? 'parent' : 'child')
      else if ((k === 'enter' || k === 'f2') && selection.length === 1) o.type(selection[0], k === 'enter')
      else if (k.startsWith('arrow') && selection.length) {
        const d = e.shiftKey ? 10 : 1
        o.edit(moveSelection(doc, expandForMove(doc, selection), {
          x: k === 'arrowright' ? d : k === 'arrowleft' ? -d : 0,
          y: k === 'arrowdown' ? d : k === 'arrowup' ? -d : 0,
        }))
      } else if (combo === 'shift+s') o.choose({ tool: 'frame' })
      else if (combo === 'shift+p') o.choose({ tool: 'pen', node: { highlighter: true } })
      else if (combo === 'l') o.choose({ tool: 'arrow', edge: { line: 'straight', toEnd: 'none' } })
      else if (combo === 'a') o.choose({ tool: 'arrow', edge: { line: 'rounded', toEnd: 'openArrow' } })
      else if (combo === 'h') {
        if (!e.repeat) o.choose({ tool: o.hand ? 'select' : 'hand' })
      } else if (tools[combo]) o.choose({ tool: tools[combo] })
      else return
      e.preventDefault()
    }
    function copy(e: ClipboardEvent) {
      if (o.arranging || typing() || o.drawing || !selection.length || !e.clipboardData) return
      const remove = e.type === 'cut' ? o.prepareCut() : undefined
      if (e.type === 'cut' && !remove) return e.preventDefault()
      const item = keep()
      if (!item) return
      e.preventDefault()
      e.clipboardData.setData(clipType, item.id)
      e.clipboardData.setData('text/plain', item.text)
      e.clipboardData.setData('text/html', marked(item))
      remove?.()
    }
    function paste(e: ClipboardEvent) {
      if (o.arranging || e.defaultPrevented || typing() || !e.clipboardData || locked || o.drawing) return
      const data = e.clipboardData
      const text = data.getData('text/plain')
      const at = worldPoint(view, midpoint())
      if (memory.current?.writing) pasteLocal(memory.current, at, o)
      else if (memory.current && (data.getData(clipType) === memory.current.id || isMarked(data.getData('text/html'), memory.current.id)))
        pasteLocal(memory.current, at, o)
      else if (pasteCells(text, at, o)) { e.preventDefault(); return }
      else if (data.files.length) o.upload(Array.from(data.files), pointer.current && worldPoint(view, pointer.current))
      else if (text.trim()) textNode(text, at, o)
      else return
      e.preventDefault()
    }
    function release(e: KeyboardEvent) { if (e.code === 'Space') o.setSpace(false) }
    function blur() { o.setSpace(false) }
    window.addEventListener('keydown', key)
    window.addEventListener('keyup', release)
    window.addEventListener('blur', blur)
    window.addEventListener('copy', copy)
    window.addEventListener('cut', copy)
    function rememberPointer(e: PointerEvent) {
      if (e.pointerType !== 'touch')
        pointer.current = (e.target as Element)?.closest?.('.wb-viewport') ? { x: e.clientX, y: e.clientY } : undefined
    }
    window.addEventListener('pointermove', rememberPointer)
    window.addEventListener('paste', paste)
    return () => {
      window.removeEventListener('keydown', key)
      window.removeEventListener('keyup', release)
      window.removeEventListener('blur', blur)
      window.removeEventListener('copy', copy)
      window.removeEventListener('cut', copy)
      window.removeEventListener('pointermove', rememberPointer)
      window.removeEventListener('paste', paste)
    }
  })
  function pickedFiles(files: File[]) {
    if (files.length) destination()?.upload(files)
  }
  return { copyMenu, pasteMenu, pickedFiles, copyStyle, pasteStyle, hasStyle: !!appearance.current }
}
