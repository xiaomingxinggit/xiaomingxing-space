import { useEffect, useRef, useState, type Dispatch, type SetStateAction, type PointerEvent as ReactPointer } from 'react'
import type { CanvasDocument, CanvasEdge, CanvasNode, Point, Shape, Side } from '../../shared/board-types'
import { boardItems, center, clamp, copySelection, translateCopy, moveSelection, offset, pastedSelection, penStrokes, protectedMind, rectangle, localPoint, tableLayout,
  worldPoint, zoomAt, type Box, type View } from './boardModel'
import { duplicateTopics, isAutoMind } from './mindLayout'
import { multiSelection, type MultiSelection } from './multiSelection'
import { canTurn, handleBox, turnSelection } from './rotateSelection'
import { moveMind, planMindDrag, type MindDock } from './mindMovement'
import { snapAdjust } from './figureHandles'
import { adjustFigure } from './figureGeometry'
import { updateSwimlane } from './swimlane'
import { dragCaption, edgeGeometry } from './drawing'
import { selectTableCell, tableSelection } from './boardTable'
import { isSection } from './frame'
import { togglePicked } from './boardShortcuts'
import { expandForMove, expandSelection, pickGroups, quickShape, showDocument as visible, transformBounds } from './boardCommands'
import { axisDelta, boxSelection, dragBox, erase, resizeBox, scaleSelection, snapMove, type Guide } from './boardGeometry'
import { connect, hit, placeAt, pointerSide, presetNode, rotation, type Link, type QuickRequest } from './boardGesture'
import type { Preferences } from './boardPreferences'
import type { ToolPreset } from './ToolPalette'

export type Tool = Shape | 'select' | 'hand' | 'arrow' | 'eraser'
type Config = {
  snapshot: () => CanvasDocument; view: View; setView: Dispatch<SetStateAction<View>>
  preset: ToolPreset; setTool: (tool: Tool) => void; locked: boolean; space: boolean
  selection: string[]; select: (ids: string[]) => void; closeMenu: () => void
  commit: (doc: CanvasDocument) => void; insert: (node: CanvasNode, base?: CanvasDocument, drawn?: boolean) => void
  allowCopy: (next: CanvasDocument) => boolean
  moved: (next: CanvasDocument, delta: Point, added?: string[]) => void
  placeLinked: (doc: CanvasDocument) => void
  placeSticky: (doc: CanvasDocument, source: CanvasNode, side: Side) => void
  changeText: (id: string, cell?: string) => void; prefs: Preferences
  insertMenu: (point: Point) => void; context: (point: Point, editCell?: string) => void; quick: (request: QuickRequest) => void
  activeCell?: string; cell: (cell?: string) => void; child: () => void
}
type Action =
  | { kind: 'pan'; right?: boolean; ids?: string[]; cell?: string; editCell?: string }
  | { kind: 'select'; keep: string[]; precise: boolean }
  | { kind: 'resize'; corner: string; box: Box; ids: string[]; node?: CanvasNode }
  | { kind: 'rotate' | 'adjust'; node: CanvasNode }
  | { kind: 'rotateMany'; multi: MultiSelection & { transformBox: Box }; ids: string[] }
  | { kind: 'bend'; edge: CanvasEdge }
  | { kind: 'caption'; edge: CanvasEdge; from: CanvasNode; to: CanvasNode; center: Point }
  | { kind: 'cells'; node: CanvasNode; origin: string; previous?: string; extend: boolean; add: boolean; repeat: boolean }
  | { kind: 'move'; ids: string[]; duplicate?: CanvasDocument; roots?: string[] }
  | { kind: 'topic'; id: string; ids: string[]; repeat: boolean; plan: NonNullable<ReturnType<typeof planMindDrag>>
      previous?: MindDock; result?: CanvasDocument; guide?: { path: string; node: CanvasNode } }
  | { kind: 'line'; link: Link }
  | { kind: 'ink'; points: Point[] }
  | { kind: 'erase'; prev: Point; stroke: CanvasDocument }
  | { kind: 'draw'; node: CanvasNode }
type Gesture = { id: number; screen: Point; at: Point; view: View; doc: CanvasDocument; action: Action }
type Pinch = { view: View; point: Point; distance: number }

const at = (e: { clientX: number; clientY: number }) => ({ x: e.clientX, y: e.clientY })
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)
const middle = (a: Point, b: Point) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })
const itemId = (el: Element | null) => el?.closest<HTMLElement>('[data-node]')?.dataset.node
  ?? el?.closest<HTMLElement>('[data-table-grip]')?.dataset.tableGrip
  ?? el?.closest<HTMLElement>('[data-edge]')?.dataset.edge

export function useBoardPointer(config: Config) {
  const { view, setView, preset, setTool, locked, space, selection, select, closeMenu, commit, insert, changeText, prefs } = config
  const tool = preset.tool
  const surface = useRef<HTMLDivElement>(null)
  const gesture = useRef<Gesture | null>(null)
  const pointers = useRef(new Map<number, Point>())
  const pinch = useRef<Pinch | null>(null)
  const [draft, setDraft] = useState<CanvasDocument>()
  const [marquee, setMarquee] = useState<Box>()
  const [guides, setGuides] = useState<Guide[]>([])
  const [busy, setBusy] = useState(false)
  const [adjusting, setAdjusting] = useState(false)
  const [target, setTarget] = useState<string>()
  const [mindDrop, setMindDrop] = useState<{ path: string; node: CanvasNode }>()
  const [hover, setHover] = useState<Point>()
  const [preview, setPreview] = useState<{ preset: ToolPreset; node: CanvasNode; guides: Guide[] }>()
  const [portHover, setPortHover] = useState<{ id: string; side: Side }>()
  const clearPreview = () => { setPreview(undefined); setPortHover(undefined); setHover(undefined) }

  function cancel() {
    gesture.current = null
    pinch.current = null
    pointers.current.clear()
    setDraft(undefined)
    setMarquee(undefined)
    setGuides([])
    setTarget(undefined)
    setMindDrop(undefined)
    setBusy(false)
    setAdjusting(false)
    clearPreview()
  }
  useEffect(() => {
    const el = surface.current!
    function wheel(e: WheelEvent) {
      if ((e.target as HTMLElement).closest('textarea, input, [contenteditable]')) return
      e.preventDefault()
      if (gesture.current || pinch.current) return
      if (e.shiftKey || (Math.abs(e.deltaX) > 0 && !e.ctrlKey)) {
        setView(v => ({ ...v, x: v.x - (e.deltaX || e.deltaY), y: v.y - (e.shiftKey ? 0 : e.deltaY) }))
      } else {
        const k = Math.exp(-clamp(e.deltaY * (e.ctrlKey ? 0.01 : 0.0018), -0.4, 0.4))
        setView(v => zoomAt(v, at(e), v.zoom * k))
      }
    }
    el.addEventListener('wheel', wheel, { passive: false })
    window.addEventListener('blur', cancel)
    return () => { el.removeEventListener('wheel', wheel); window.removeEventListener('blur', cancel) }
  }, [setView])

  function start(e: ReactPointer<HTMLDivElement>) {
    // 触屏会将小目标吸附到附近手柄。手指落在说明文字内时按原始落点处理。
    const touched = e.pointerType === 'touch' && document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('.wb-line-label')
    const target = e.target as HTMLElement
    // 组合底边的缩放手柄有时正好盖在说明中央。Ctrl 单击应穿透到下面的说明。
    const underGrip = (e.ctrlKey || e.metaKey) && selection.length > 1 && target.dataset.resize
      && document.elementsFromPoint(e.clientX, e.clientY).find(el => el.matches('.wb-line-label'))
    const el = (underGrip || touched || target) as HTMLElement
    if (e.button > 2 || el.closest('button,textarea,input,[contenteditable],video,audio')) return
    // 切换焦点会提交文字，本次手势从包括最新输入的文档开始。
    clearPreview()
    const doc = config.snapshot()
    closeMenu()
    e.currentTarget.focus({ preventScroll: true })
    const screen = at(e), pos = worldPoint(view, screen)
    e.currentTarget.setPointerCapture(e.pointerId)
    pointers.current.set(e.pointerId, screen)
    const [one, two] = pointers.current.values()
    if (two) {
      pinch.current = { view, point: middle(one, two), distance: Math.max(1, distance(one, two)) }
      gesture.current = null
      setAdjusting(false)
      setDraft(undefined)
      setMarquee(undefined)
      setGuides([])
      return
    }
    const set = (action: Action) => {
      gesture.current = { id: e.pointerId, screen, at: pos, view, doc, action }
    }
    const id = itemId(el)
    const node = doc.nodes.find(n => n.id === id)
    const selected = selection.length === 1 ? doc.nodes.find(n => n.id === selection[0]) : undefined
    const edge = selection.length === 1 ? doc.edges.find(n => n.id === selection[0]) : undefined
    const { resize: corner, port, end, rotate, bend } = el.dataset
    const cell = el.closest<HTMLElement>('[data-cell]')?.dataset.cell
    if (e.button === 2) {
      const ids = id ? selection.includes(id) ? selection : pickGroups(visible(doc), [id]) : []
      const keep = cell && node && node === selected && config.activeCell && tableSelection(node, config.activeCell).ids.has(cell)
      // 对整表或多选右击时仍操作原选区，只有“编辑文字”以指针落下的格子为准。
      const whole = ids.length !== 1 || (!!id && selection.includes(id) && !config.activeCell)
      return set({ kind: 'pan', right: true, ids, cell: whole ? undefined : keep ? config.activeCell : cell, editCell: cell })
    }
    if (space || e.button === 1 || tool === 'hand' || locked || (e.pointerType === 'touch' && !id && tool === 'select'
      && !el.matches('[data-adjust],[data-port],[data-resize],[data-rotate],[data-bend],[data-end]'))) {
      if (!id && tool === 'select') select([])
      return set({ kind: 'pan' })
    }
    if (el.dataset.adjust && selected?.adjust && !selected.locked) return set({ kind: 'adjust', node: selected })
    if (corner) {
      const ids = new Set(selection)
      const box = selected ?? transformBounds(boardItems(doc).filter(item => ids.has(item.id)))
      if (box) return set({ kind: 'resize', box, node: selected, ids: selection, corner })
    }
    if (rotate !== undefined && selected) return set({ kind: 'rotate', node: selected })
    if (rotate !== undefined) {
      const multi = multiSelection(doc, selection)
      if (multi && canTurn(multi)) {
        const transformBox = handleBox(multi)!
        return set({ kind: 'rotateMany', multi: { ...multi, transformBox }, ids: selection })
      }
      return
    }
    if (bend !== undefined && edge) return set({ kind: 'bend', edge })
    if (port && selected) {
      // 续写时新便签的反向加号恰好在触点下，阻止触屏合成的鼠标按下再次移走焦点。
      if (e.pointerType === 'touch' && selected.shape === 'sticky' && prefs.quick) e.preventDefault()
      return set({ kind: 'line', link: { start: selected, side: port as Side } })
    }
    if (end && edge) {
      const reverse = end === 'from'
      const fixed = doc.nodes.find(n => n.id === (reverse ? edge.toNode : edge.fromNode))!
      return set({ kind: 'line', link: { start: fixed, side: reverse ? edge.toSide : edge.fromSide, replace: edge, reverse } })
    }
    if (tool === 'arrow') {
      const source = hit(visible(doc), pos, view.zoom)
      return set({ kind: 'line', link: { start: source ?? pos, side: source && pointerSide(source, pos), style: preset.edge } })
    }
    if (tool === 'pen') return set({ kind: 'ink', points: [pos] })
    if (tool === 'eraser') return set({ kind: 'erase', prev: pos, stroke: doc })
    if (tool !== 'select') {
      if (e.pointerType === 'touch') e.preventDefault()
      const next = presetNode(preset, pos)
      if (next) return set({ kind: 'draw', node: placeAt(visible(doc), next, view.zoom, e.ctrlKey || e.metaKey).node })
      return
    }
    const ctrl = e.ctrlKey || e.metaKey
    if (!id) {
      if (!e.shiftKey) select([])
      return set({ kind: 'select', keep: e.shiftKey ? selection : [], precise: ctrl || prefs.precise })
    }
    // 初次拖动搬移整表。再次点入单元格后，拖动或按 Shift 扩展选区，左上角手柄仍可搬移整表。
    if (cell && node?.shape === 'table' && !node.locked && !e.altKey && (selected === node || ctrl)) {
      const previous = node === selected ? config.activeCell : undefined
      const count = node.merges?.[cell]
      const matches = previous && count ? tableSelection(node, previous) : undefined
      const repeat = !ctrl && !e.shiftKey && (previous === cell || !!(matches?.ids.has(cell)
        && count && matches.ids.size === count[0] * count[1]))
      select([id])
      config.cell(selectTableCell(node, previous, cell, e.shiftKey, ctrl) || undefined)
      return set({ kind: 'cells', node, origin: cell, previous, extend: e.shiftKey, add: ctrl, repeat })
    }
    const group = pickGroups(visible(doc), [id])
    if (!ctrl && !e.shiftKey && !e.altKey && (group.length === 1 || edge?.id === id) && el.closest('.wb-line-label')) {
      const caption = doc.edges.find(n => n.id === id)
      if (caption?.label && !caption.locked) {
        const from = doc.nodes.find(n => n.id === caption.fromNode)!
        const to = doc.nodes.find(n => n.id === caption.toNode)!
        select([id])
        return set({ kind: 'caption', edge: caption, from, to, center: edgeGeometry(caption, from, to).label })
      }
    }
    const ids = ctrl && group.length > 1 ? (e.shiftKey ? togglePicked(selection, [id]) : [id])
      : e.shiftKey || ctrl ? togglePicked(selection, group)
      : selection.includes(id) ? selection : group
    select(ids)
    if (!ids.includes(id)) return
    if (node?.locked || doc.edges.some(n => n.id === id && n.locked)) return
    const items = e.altKey ? expandSelection(doc, ids, true) : expandForMove(doc, ids)
    if (e.altKey) {
      const blocked = protectedMind(doc)
      if (items.some(id => blocked.has(id))) return
      const copy = copySelection(doc, items, { x: 0, y: 0 })
      const topics = duplicateTopics(copy)
      const duplicate = topics?.doc ?? copy
      return set({ kind: 'move', duplicate, roots: topics?.added, ids: duplicate.nodes.map(n => n.id) })
    }
    if (node && isAutoMind(node) && !node.group && ids.length === 1) {
      const plan = planMindDrag(doc, id)
      if (plan) set({ kind: 'topic', id, ids: items, plan, repeat: !e.shiftKey && !ctrl && selected?.id === id })
      return
    }
    set({ kind: 'move', ids: items })
  }

  function update(e: ReactPointer<HTMLDivElement>, finish: boolean) {
    const current = at(e)
    if (tool === 'eraser') setHover(current)
    if (!pointers.current.has(e.pointerId)) {
      if (e.pointerType === 'touch' || locked || space || finish) return
      const side = (e.target as HTMLElement).closest<HTMLElement>('[data-port]')?.dataset.port as Side | undefined
      if (side && prefs.quick && selection.length === 1) {
        if (portHover?.side !== side || portHover.id !== selection[0]) setPortHover({ side, id: selection[0] })
      } else if (portHover) setPortHover(undefined)
      if (tool === 'select' || tool === 'text' || tool === 'hand' || tool === 'arrow' || tool === 'eraser' || tool === 'pen') return
      const n = presetNode(preset, worldPoint(view, current))
      if (n) setPreview({ preset, ...placeAt(visible(config.snapshot()), n, view.zoom, e.ctrlKey || e.metaKey) })
      return
    }
    pointers.current.set(e.pointerId, current)
    const [one, two] = pointers.current.values()
    const pin = pinch.current
    if (pin && two) {
      const zoom = zoomAt(pin.view, pin.point, pin.view.zoom * distance(one, two) / pin.distance)
      const delta = offset(middle(one, two), pin.point)
      setView({ ...zoom, x: zoom.x + delta.x, y: zoom.y + delta.y })
      return
    }
    const g = gesture.current
    if (!g || g.id !== e.pointerId) return
    const action = g.action, original = g.doc
    const p = worldPoint(g.view, current), delta = offset(p, g.at)
    const dragged = distance(g.screen, current) > 3
    if (!dragged && !finish && action.kind !== 'erase') return
    if (action.kind === 'pan') {
      if (action.right && finish && !dragged) {
        select(action.ids ?? [])
        config.cell(action.cell)
        config.context(current, action.editCell)
      } else if (dragged) {
        setBusy(true)
        setView({ ...g.view, x: g.view.x + current.x - g.screen.x, y: g.view.y + current.y - g.screen.y })
      }
      return
    }
    if (locked) return
    if (action.kind === 'cells') {
      const { node, origin, previous, extend, add } = action
      if (!dragged) {
        if (finish && action.repeat) changeText(node.id, origin)
        return
      }
      const pos = localPoint(node, p)
      const { x, y } = tableLayout(node)
      const index = (stops: number[], value: number) => clamp(stops.findLastIndex(v => v <= value), 0, stops.length - 2)
      const cell = index(y, pos.y + node.height / 2) + ',' + index(x, pos.x + node.width / 2)
      setBusy(!finish)
      config.cell(selectTableCell(node, previous, cell === origin ? cell : origin + ':' + cell, extend, add) || undefined)
      return
    }
    if (action.kind === 'select') {
      if (!dragged) return
      const box = rectangle(g.at, p)
      setBusy(true)
      setMarquee(box)
      const shown = visible(original)
      const picked = boxSelection(shown, box, action.precise)
      select(togglePicked(action.keep, pickGroups(shown, picked)))
      return
    }
    if (!finish) setBusy(true)
    let next = original
    if (action.kind === 'topic' && !dragged && finish && action.repeat) {
      changeText(action.id)
      return
    }
    if (action.kind === 'topic' && dragged) {
      const shift = e.shiftKey ? axisDelta(delta) : delta
      const node = original.nodes.find(n => n.id === action.id)!
      const point = center(node)
      const slot = action.plan({ x: point.x + shift.x, y: point.y + shift.y })
      const last = action.previous
      if (slot && (!last || slot.parent !== last.parent || slot.side !== last.side || slot.before !== last.before)) {
        // 只在候选层级或顺序发生变化时排版。鼠标每帧仅更新整枝的平移。
        const next = moveMind(original, action.id, shift, slot)
        action.result = next
        const from = next.nodes.find(n => n.id === slot.parent)
        const to = next.nodes.find(n => n.id === action.id)
        const edge = next.edges.find(e => e.toNode === action.id && e.mind)
        action.guide = from && to && edge ? { node: to, path: edgeGeometry(edge, from, to).path } : undefined
      }
      action.previous = slot
      if (finish) {
        const result = slot ? action.result : moveMind(original, action.id, shift)
        if (result && result !== original) {
          if (!slot && !original.edges.some(e => e.mind && e.toNode === action.id)) config.moved(result, shift)
          commit(result)
        }
      } else {
        setMindDrop(slot ? action.guide : undefined)
        const moved = moveSelection(original, action.ids, shift)
        setDraft({ ...moved, edges: moved.edges.filter(e => !e.mind || e.toNode !== action.id) })
      }
      return
    }
    if (action.kind === 'move' && dragged) {
      const part = action.duplicate
      const base = part ? { ...original, nodes: [...original.nodes, ...part.nodes], edges: [...original.edges, ...part.edges] } : original
      const snap = e.ctrlKey || e.metaKey ? { guides: [], delta: e.shiftKey ? axisDelta(delta) : delta }
        : snapMove(visible(base), action.ids, delta, view.zoom, e.shiftKey)
      setGuides(snap.guides)
      if (part) {
        const copy = translateCopy(part, snap.delta)
        if (finish && copy === part) return
        next = { ...original, nodes: [...original.nodes, ...copy.nodes], edges: [...original.edges, ...copy.edges] }
        if (finish && !config.allowCopy(next)) return
      } else next = moveSelection(original, action.ids, snap.delta)
      if (finish && next !== original) {
        const added = part && (action.roots ?? pastedSelection(part))
        if (added) select(added)
        config.moved(next, snap.delta, added)
      }
    }
    if (action.kind === 'resize' && dragged) {
      const box = resizeBox(action.box, action.corner, delta, e.shiftKey || action.node?.type === 'file', action.node?.angle)
      next = scaleSelection(original, action.ids, action.box, box)
    }
    if (action.kind === 'adjust' && dragged && action.node.adjust) {
      const { node } = action, { adjust } = action.node
      // 用局部位移，抓住手柄边缘时不会跳到鼠标中心。旋转和翻转也沿形状本身的轴移动。
      const shift = offset(localPoint(node, p), localPoint(node, g.at))
      const local = { x: adjust.x * node.width + shift.x, y: adjust.y * node.height + shift.y }
      const changed = adjustFigure(node, e.ctrlKey || e.metaKey ? local : snapAdjust(node, local, g.view.zoom))
      if (changed !== node) next = { ...original, nodes: original.nodes.map(n => n === node ? changed : n) }
      if (!finish) setAdjusting(true)
    }
    if (action.kind === 'rotate' && dragged) {
      const angle = rotation(action.node, g.at, p, e.shiftKey)
      next = updateSwimlane(original, action.node, { ...action.node, angle })
    }
    if (action.kind === 'rotateMany' && dragged) {
      const { multi, ids } = action
      next = turnSelection(original, ids, rotation(multi.transformBox, g.at, p, e.shiftKey), multi)
    }
    if (action.kind === 'caption' && dragged) {
      const { edge, from, to, center } = action
      const patch = dragCaption(edge, from, to, { x: center.x + delta.x, y: center.y + delta.y })
      next = { ...original, edges: original.edges.map(e => e.id === edge.id ? { ...e, ...patch } : e) }
    }
    if (action.kind === 'bend' && dragged) {
      next = { ...original, edges: original.edges.map(edge => edge.id === action.edge.id
        ? { ...edge, control: p, line: edge.line === 'elbow' || edge.line === 'rounded' ? edge.line : 'curve' } : edge) }
    }
    if (action.kind === 'line') {
      const { start, replace, side } = action.link
      const point = e.shiftKey ? { x: g.at.x + axisDelta(delta).x, y: g.at.y + axisDelta(delta).y } : p
      const target = hit(visible(original), point, g.view.zoom)
      if (!finish) setTarget(target?.id)
      if (finish && tool === 'select' && prefs.quick && !replace && side && 'id' in start && (!dragged || !target)) {
        if (dragged) return config.quick({ point, source: start, side })
        if (start.shape === 'mind') return config.child()
        if (start.shape === 'sticky') return config.placeSticky(original, start, side)
        const created = quickShape(original, start, side)
        if (created !== original) {
          config.placeLinked(created)
        }
        return
      }
      if (dragged) next = connect(original, action.link, point, target)
      if (finish && next !== original) {
        setTool('select')
        select([replace?.id ?? next.edges.at(-1)!.id])
      }
    }
    if (action.kind === 'ink') {
      if (distance(action.points.at(-1)!, p) > 1 / view.zoom && action.points.length < 9999) action.points.push(p)
      const points = e.shiftKey ? [g.at, p] : action.points
      next = { ...original, nodes: [...original.nodes, ...penStrokes(points, preset.node)] }
    }
    if (action.kind === 'erase') {
      next = action.stroke = erase(action.stroke, action.prev, p, 9 / view.zoom)
      action.prev = p
    }
    if (action.kind === 'draw') {
      const n = action.node
      const rect = dragBox(g.at, p, e.shiftKey ? 1 : preset.ratio)
      const node = dragged && rect.width > 18 && rect.height > 15 ? { ...n, ...rect, ...(n.autoWidth && { autoWidth: false }) } : n
      if (finish) return insert(node, original, dragged)
      next = { ...original, nodes: [...original.nodes, node] }
    }
    if (finish) {
      if (next !== original) commit(next)
    } else setDraft(next)
  }

  function finish(e: ReactPointer<HTMLDivElement>) {
    update(e, true)
    pointers.current.delete(e.pointerId)
    if (pinch.current && pointers.current.size) return
    cancel()
  }

  const ghost = !busy && !space && !locked && preset === preview?.preset ? preview : undefined
  return { surface, draft, mindDrop, marquee, busy, adjusting, cancel, guides: ghost?.guides ?? guides, target, hover,
    preview: ghost?.node, portHover: !busy && !space && !locked && tool === 'select' && portHover?.id === selection[0] ? portHover?.side : undefined,
    handlers: {
    onPointerDown: start, onPointerMove: (e: ReactPointer<HTMLDivElement>) => update(e, false),
    onPointerUp: finish, onPointerCancel: cancel, onPointerLeave: clearPreview,
    onContextMenu(e: React.MouseEvent<HTMLDivElement>) {
      if ((e.target as HTMLElement).closest('textarea,input,[contenteditable],video')) return
      e.preventDefault()
      if (!e.clientX && !e.clientY) config.context({ x: innerWidth / 2, y: innerHeight / 2 })
    },
    onDoubleClick(e: React.MouseEvent<HTMLDivElement>) {
      if (space || tool !== 'select') return
      const el = document.elementFromPoint(e.clientX, e.clientY)
      if (el?.closest('button,textarea,input,[contenteditable],video,[data-adjust],[data-resize],[data-rotate],[data-port],[data-end]')) return
      if (el?.closest('[data-bend]')) {
        const doc = config.snapshot()
        const edge = doc.edges.find(item => item.id === selection[0])
        if (edge?.control) commit({ ...doc, edges: doc.edges.map(item => item === edge ? { ...item, control: undefined } : item) })
        else if (edge) changeText(edge.id)
        return
      }
      const id = itemId(el)
      const node = id && config.snapshot().nodes.find(n => n.id === id)
      if (node && isSection(node) && !el?.closest('[data-frame-title]')) return
      if (id) changeText(id, el?.closest('[data-table-title]') ? '$title' : el?.closest<HTMLElement>('[data-cell]')?.dataset.cell)
      else if (!locked) config.insertMenu(at(e))
    },
  } }
}
