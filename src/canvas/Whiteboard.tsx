import { lazy, Suspense, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type Ref } from 'react'
import type { CanvasDocument, CanvasEdge, CanvasNode, MindMedia, Point, Shape, Side, TextRange } from '../../shared/board-types'
import type { Attachment, Snapshot } from '../../shared/vault'
import type { Project } from '../../shared/projects'
import { fileCards, isPicture, pictureSize } from './boardPictures'
import { useUnsaved, type Refresh, type Upload } from '../useVault'
import { bounds, center, clamp, copySelection, translateCopy, emptyBoard, offset, pastedSelection, placeBlock, protectedMind, screenPoint, uid,
  viewFor, worldPoint, zoomAt, type Box, type View } from './boardModel'
import { arrange, branch, deleteItems, expandSelection, groupItems, lockItems, nudgeLayer,
  quickShape, showDocument, toggleBranch, type BranchKind } from './boardCommands'
import { captionText, formatCaption } from './captionStyle'
import { formatEditing, type TextPatch } from './editingStyle'
import { reflowFormatted, treeFold, updateStyle, visibleAncestors } from './boardShortcuts'
import { cutDetail, cutItems } from './boardCut'
import { captionLink, LinkPreview, textLink, TextLinkDialog, type TextLink } from './TextLink'
import { BoardRelations } from './BoardRelations'
import { rotatedBox } from './boardGeometry'
import { stickyNeighbor } from './stickyNeighbor'
import { connect, presetNode, type QuickRequest } from './boardGesture'
import { BoardArt, position } from './BoardArt'
import { PlacementPreview } from './PlacementPreview'
import { MediaSelection } from './MindTools'
import { useBoardPicture } from './useBoardPicture'
import { independentMedia } from './mindMedia'
import { changeMind, duplicateTopics, isAutoMind, syncMindPeers, pasteMind, reflowMind, seedMind } from './mindLayout'
import { isFigure } from './shapes'
import { multiSelection, wrapSelection } from './multiSelection'
import { canTurn, turnSelection } from './rotateSelection'
import { useEditingHistory } from './useEditingHistory'
import { applyMultiAppearance } from './multiAppearance'
import { PenTray, usePens } from './PenTray'
import { updateSwimlane, type TrackMove } from './swimlane'
import { tableCellText, tableTextNode } from './boardTable'
import { tableBounds } from './tableBounds'
import { TableHandles } from './TableHandles'
import { setTableCell } from './boardTable'
import { isSection } from './frame'
import { figureBounds } from './figureBounds'
import { boardViewBoxes } from './boardViewBoxes'
import { Handles, FigureAdjust } from './Handles'
import { applyEditing, BoardEditor, edgeBox, editingFor, type Editing } from './BoardEditor'
import { BoardHelp } from './BoardHelp'
import { BoardIcon } from './BoardIcon'
import { Btn, Library, Locator, type Menu } from './BoardControls'
import type { PaintPreview } from './ShapePaint'
import { FormatBar } from './FormatBar'
import { ShapeLibrary } from './ShapeLibrary'
import type { MaterialPage } from './MaterialBrowser'
import { ToolPalette, type ToolPreset } from './ToolPalette'
import { BoardTheme } from './BoardTheme'
import { TemplateGallery } from './TemplateGallery'
import { ContextMenu, MoreMenu, QuickMenu } from './BoardMenus'
import { useBoardFile } from './useBoardFile'
import { ConfirmDialog } from '../Dialogs'
import { useBoardPreferences } from './boardPreferences'
import { useBoardKeys, type Command } from './useBoardKeys'
import { useBoardPointer, type Tool } from './useBoardPointer'
import { insertionError, useBoardTransfer } from './BoardTransfer'
import { batchNodes } from './batchLayout'
import { BatchLayout } from './BatchLayoutPanel'
import { ImageCropDialog } from './ImageCropDialog'

const CodeDiagram = lazy(() => import('./CodeDiagram').then(m => ({ default: m.CodeDiagram })))

type Props = {
  displayName: string
  project: Project; vault: Snapshot; guard: Ref<(leave: () => void) => void>; exit: () => void; refresh: Refresh
  preview: (file: Attachment) => void; locked: boolean; error: string; clearError: () => void; busy: boolean
  upload: Upload; notify: (message: string) => void
}

const viewport = () => ({ x: innerWidth, y: innerHeight })
const middle = () => ({ x: innerWidth / 2, y: innerHeight / 2 })
const toScreen = (box: Box, view: View): Box => ({
  ...screenPoint(view, box), width: box.width * view.zoom, height: box.height * view.zoom,
})
const append = (doc: CanvasDocument, part: CanvasDocument): CanvasDocument => ({
  ...doc, nodes: [...doc.nodes, ...part.nodes], edges: [...doc.edges, ...part.edges],
})

export function Whiteboard(props: Props) {
  const { project, vault, notify, busy } = props
  const signature = Array.from(props.displayName.replace(/[\r\n]+/g, ' ').trim()).slice(0, 64).join('') || '我'
  const [view, setView] = useState<View>({ x: 0, y: 0, zoom: 1 })
  const plane = useRef<HTMLDivElement>(null)
  const [picked, setPicked] = useState<string[]>([])
  const [preset, setPreset] = useState<ToolPreset>({ tool: 'select' })
  const { pens, resolvePen } = usePens()
  const tool = preset.tool
  const setTool = (tool: Tool) => setPreset({ tool })
  const [space, setSpace] = useState(false)
  const [browse, setBrowse] = useState(false)
  const [revealed, setRevealed] = useState<string[]>([])
  const ownFullscreen = useRef(false)
  const [menu, setMenu] = useState<Menu>()
  const [help, setHelp] = useState(false)
  const [library, setLibrary] = useState<boolean | MaterialPage>(false)
  const [narrow, setNarrow] = useState(() => innerWidth <= 740)
  const [contextCell, setContextCell] = useState<string>()
  const [contextAt, setContextAt] = useState<Point>(middle)
  const [paintPreview, setPaintPreview] = useState<PaintPreview>()
  const [edgePreview, setEdgePreview] = useState<CanvasEdge>()
  const [insertPreview, setInsertPreview] = useState<CanvasNode>()
  const [request, setRequest] = useState<QuickRequest>()
  const [range, setRange] = useState<TextRange>()
  const [url, setUrl] = useState<TextLink>()
  const urlDown = useRef<(TextLink & Point) | undefined>(undefined)
  const [cell, setCell] = useState<string>()
  const [mediaId, setMediaId] = useState<string>()
  const [mediaDraft, setMediaDraft] = useState<MindMedia>()
  const [batch, setBatch] = useState<'batch' | 'tidy'>()
  const [batchDraft, setBatchDraft] = useState<CanvasDocument>()
  function exitBatch() {
    setBatch(undefined)
    setBatchDraft(undefined)
    setTool('select')
  }
  // 位移只跟随刚生成的副本，选区或文档一变就失效。
  const recentCopy = useRef<{ doc: CanvasDocument; ids: string[]; delta?: Point } | undefined>(undefined)
  function select(ids: string[]) {
    const last = recentCopy.current
    if (last && (last.ids.length !== ids.length || ids.some((id, i) => id !== last.ids[i]))) recentCopy.current = undefined
    if (batch) exitBatch()
    setMediaId(undefined)
    setMediaDraft(undefined)
    setPicked(ids)
    setRange(undefined)
    setCell(undefined)
  }
  const [editing, setEditing] = useState<Editing>()
  const [dropping, setDropping] = useState(false)
  const [leaving, setLeaving] = useState(false)
  const [confirmation, setConfirmation] = useState<'clear' | { discard: () => void }>()
  const { preferences: prefs, setPreference } = useBoardPreferences()
  const available = useMemo(() => new Map(project.attachments.map(f => [f.path, f])), [project.attachments])
  // 等待放弃确认时暂停自动保存，继续编辑后重新调度。
  const file = useBoardFile(project, vault.token, props.locked || typeof confirmation === 'object', props.refresh, notify, doc => {
    setView(viewFor(boardViewBoxes(showDocument(doc)), viewport()))
    select([])
    setRevealed([])
    setEditing(undefined)
    setMenu(undefined)
    setTool('select')
  })
  useLayoutEffect(() => {
    if (recentCopy.current?.doc !== file.doc) recentCopy.current = undefined
  }, [file.doc])
  const draft = useMemo(() => editing ? applyEditing(editing, file.doc) : file.doc, [editing, file.doc])
  // 空白双击文本首次输入之前只在编辑器内存在。导图和便签的布局随输入更新。
  const doc = editing && draft === file.doc ? editing.original : draft
  const snapshot = () => draft
  // 新建的空便签也会自动保存，编辑器失焦提交之前就应允许撤销。
  const pendingCreation = editing?.created && draft !== file.doc
  const titleEditor = editing?.cell === '$title' || editing?.original.nodes.some(n => n.id === editing.id && isSection(n))
  const history = useEditingHistory(titleEditor ? undefined : editing, range, entry => {
    setEditing(entry.state)
    setRange(entry.range)
    file.preview(applyEditing(entry.state, file.doc))
  })
  const [placing, setPlacing] = useState(false)
  const locked = file.locked || browse || leaving || placing
  const visible = useMemo(() => {
    const shown = locked && revealed.length ? visibleAncestors(doc, revealed) : doc
    return showDocument(shown === doc ? doc : reflowMind(shown))
  }, [doc, locked, revealed])
  const selection = useMemo(() => {
    if (visible === doc || !picked.length) return picked
    const ids = new Set(visible.nodes.map(n => n.id))
    for (const edge of visible.edges) ids.add(edge.id)
    return picked.filter(id => ids.has(id))
  }, [visible, doc, picked])
  const tools = !browse && (!file.locked || busy || file.saving)
  const dirty = file.dirty || !!editing?.composing
  const mode = file.locked && !file.loading && !file.saving && !busy ? '只读' : browse ? '浏览' : '编辑'
  const error = file.problem || props.error
  const current = selection.length === 1 ? selection[0] : undefined
  const node = current ? visible.nodes.find(n => n.id === current) : undefined
  const edge = current ? visible.edges.find(e => e.id === current) : undefined
  const asset = node?.type === 'file' ? available.get(node.file) : undefined
  const selected = useMemo(() => {
    const ids = new Set(selection)
    return visible.nodes.filter(n => ids.has(n.id) && n.shape !== 'anchor')
  }, [visible, selection])
  const multi = useMemo(() => multiSelection(visible, selection), [visible, selection])
  const layoutNodes = useMemo(() => batch && !locked && !multi?.locked ? batchNodes(selected, multi) : [], [batch, locked, multi, selected])
  const arranging = layoutNodes.length > 0
  const batchIds = useMemo(() => layoutNodes.map(n => n.id), [layoutNodes])
  useLayoutEffect(() => { if (batch && !arranging) exitBatch() }, [batch, arranging])
  const grouped = !!multi?.grouped
  const protectedItem = !!multi?.locked || !!edge?.locked || selected.some(n => n.locked)
  const branches = node?.shape === 'mind' && doc.edges.some(e => e.mind && e.fromNode === node.id)
  const box = multi?.box ?? (edge ? edgeBox(doc, edge) : node?.shape === 'table'
    ? tableBounds(node, cell) : bounds(selected.map(rotatedBox)))
  const sourceDiagram = menu === 'editDiagram' ? node?.diagram : undefined
  const diagramKind = menu === 'mermaid' || menu === 'plantuml' ? menu : sourceDiagram?.kind
  const close = () => setMenu(undefined)
  const pickPicture = useBoardPicture({ project, doc, locked, editing: !!editing, finish, active: file.active,
    upload: props.upload, notify, apply: file.recordDraft })
  const mediaSource = !locked && node?.id === mediaId && node?.mindMedia && !node.locked && !editing ? node : undefined
  const isolated = useMemo(() => mediaSource && independentMedia(mediaSource, mediaSource.id), [mediaSource])
  const mediaPreview = useMemo(() => {
    if (!mediaSource || !mediaDraft) return
    return reflowMind({ ...doc, nodes: doc.nodes.map(n => n.id === mediaId ? { ...n, mindMedia: mediaDraft } : n) }, mediaId)
  }, [doc, mediaId, mediaSource, mediaDraft])
  const resized = mediaPreview?.nodes.find(n => n.id === mediaId)
  const mediaBox = resized ? independentMedia(resized, resized.id) : isolated
  function flipMedia(axis: 'flipX' | 'flipY') {
    if (mediaSource?.mindMedia) applyNode({ mindMedia: { ...mediaSource.mindMedia, [axis]: !mediaSource.mindMedia[axis] } })
  }
  const toggle = (value: Menu) => {
    if (arranging && value !== 'zoom') exitBatch()
    setMenu(v => v === value ? undefined : value)
  }
  const context = (at: Point, editCell?: string) => { setContextCell(editCell); setContextAt(at); setMenu('context') }
  const libraryOpen = library && !locked && prefs.toolbar
  const inset = libraryOpen && !narrow ? 260 : 0
  const [wide, setWide] = useState(() => innerWidth > 940)
  const right = help && wide ? 314 : 0
  const usableSize = () => ({ x: innerWidth - inset - right, y: innerHeight })
  const previousInset = useRef(inset)
  useLayoutEffect(() => {
    const dx = inset - previousInset.current
    previousInset.current = inset
    if (dx && !arranging) setView(v => ({ ...v, x: v.x + dx / 2 }))
  }, [inset, arranging])
  const screenCenter = () => ({ x: (innerWidth + inset - right) / 2, y: innerHeight / 2 })
  const canvasCenter = () => worldPoint(view, screenCenter())
  const allowLeave = (leave: () => void) => {
    if (busy || file.saving || leaving || confirmation) return
    if (dirty) setConfirmation({ discard: leave })
    else leave()
  }
  useImperativeHandle(props.guard, () => allowLeave)
  useUnsaved(!!editing?.composing || busy || placing)
  useEffect(() => {
    if (!menu) return
    function outside(event: PointerEvent) {
      if (!(event.target as Element).closest('[data-popup],.wb-palette,.wb-actions,.wb-footer,dialog')) close()
    }
    document.addEventListener('pointerdown', outside)
    return () => document.removeEventListener('pointerdown', outside)
  }, [menu])

  useEffect(() => {
    const release = () => {
      if (document.fullscreenElement !== document.documentElement) ownFullscreen.current = false
    }
    document.addEventListener('fullscreenchange', release)
    return () => {
      document.removeEventListener('fullscreenchange', release)
      if (ownFullscreen.current && document.fullscreenElement === document.documentElement) {
        void document.exitFullscreen().catch(() => {})
      }
    }
  }, [])

  // 连续缩放时复用合成层，停下后让浏览器按最终比例重新栅格化文字和矢量图。
  useLayoutEffect(() => {
    const el = plane.current!
    el.style.willChange = 'transform'
    const finish = window.setTimeout(() => { el.style.willChange = '' }, 140)
    return () => window.clearTimeout(finish)
  }, [view.zoom])

  useEffect(() => {
    let last = viewport()
    const resize = () => {
      const next = viewport()
      setNarrow(next.x <= 740)
      setWide(next.x > 940)
      const delta = offset(next, last)
      last = next
      setView(v => ({ ...v, x: v.x + delta.x / 2, y: v.y + delta.y / 2 }))
    }
    window.addEventListener('resize', resize)
    return () => window.removeEventListener('resize', resize)
  }, [])

  function centeredPreset(next: ToolPreset, at: Point) {
    const point = worldPoint(view, at)
    const item = presetNode(next, point)
    if (item) return { ...item, x: Math.round(point.x - item.width / 2), y: Math.round(point.y - item.height / 2) }
  }
  function choose(next: ToolPreset, at?: Point) {
    close()
    select([])
    if (at) {
      const item = centeredPreset(next, at)
      if (item) return insert(item, doc, false, next.seedMind)
    }
    setPreset(resolvePen(next))
  }
  function zoom(value: number) {
    setView(v => zoomAt(v, screenCenter(), value))
    close()
  }
  function fit(part = false) {
    const boxes = part && box && node?.shape === 'table' ? [box] : boardViewBoxes(visible, part && box ? selection : undefined)
    const next = viewFor(boxes, usableSize(), 1.5)
    setView({ ...next, x: next.x + inset })
    close()
  }
  function travel(forward: boolean) {
    if (locked) return
    setTool('select')
    if (arranging) setBatchDraft(undefined)
    else select([])
    file.travel(forward)
  }
  function type(id: string, cell?: string) {
    const target = doc.nodes.find(n => n.id === id)
    if (target?.type === 'file') {
      const item = available.get(target.file)
      return item ? props.preview(item) : notify('找不到原附件，请检查项目文件。')
    }
    if (locked || target?.locked || doc.edges.some(e => e.id === id && e.locked)
      || target?.material || target?.shape === 'pen' || target?.shape === 'anchor') return
    close()
    select([id])
    const editor = editingFor(doc, id, cell)
    setCell(editor.cell)
    setEditing(editor)
  }
  function updateEditing(next: Editing) {
    if (next.composing) { setEditing(next); return }
    const edited = applyEditing(next, file.doc)
    if (next.cell && next.cell !== '$title') {
      const table = edited.nodes.find(n => n.id === next.id)
      if (table) next = { ...next, original: edited, edit: undefined, value: tableCellText(table, next.cell) }
    }
    const source = next.original.nodes.find(n => n.id === next.id)
    const styled = next.rich || source?.runs?.length || source?.highlight || (next.cell && source?.cellStyles?.[next.cell]?.runs?.length)
      || next.original.edges.some(e => e.id === next.id && e.runs?.length)
    // 多行旧标题的换行和新建描述的分隔符不同，每次只比较本次输入。
    setEditing((styled || source?.shape === 'mind') && edited !== file.doc
      ? { ...next, original: edited, edit: undefined, rich: !!styled } : next)
    file.preview(edited)
  }
  function finish(nextCell?: string) {
    if (!editing) return file.doc
    const next = snapshot()
    file.recordDraft(next)
    setRange(undefined)
    if (nextCell || editing.cell === '$title') setCell(nextCell)
    setEditing(nextCell && !locked ? editingFor(next, editing.id, nextCell) : undefined)
    if (!next.nodes.some(n => n.id === editing.id) && !next.edges.some(e => e.id === editing.id)) select([])
    return next
  }
  function save() {
    close()
    if (!file.locked && !editing?.composing) void file.save(finish())
  }
  function reload() {
    close()
    allowLeave(() => void file.reload())
  }
  async function exit() {
    if (busy || leaving || editing?.composing) return
    const next = finish()
    if (!dirty && !file.saving) return props.exit()
    if (file.locked || file.problem) {
      allowLeave(props.exit)
      return
    }
    setLeaving(true)
    const saved = await file.save(next, true)
    if (saved) props.exit()
    else setLeaving(false)
  }
  function insert(n: CanvasNode, base = doc, drawn = false, seed = preset.seedMind) {
    if (locked) return
    if (n.shape === 'sticky') n = { ...n, signature, autoSize: true }
    const placed = { ...base, nodes: [...base.nodes, n] }
    const next = seed && isAutoMind(n) ? seedMind(placed, n) : placed
    const pen = n.shape === 'pen'
    if (!pen) setTool('select')
    select(pen ? [] : [n.id])
    if (n.shape === 'table' && !drawn) revealPart([n], false)
    if (placed !== next) revealPart(next.nodes.slice(base.nodes.length), false)
    close()
    if (n.type === 'text' && (isFigure(n.shape) || ['sticky', 'mind'].includes(n.shape ?? '') || n.shape === 'text' && !n.text)) {
      updateEditing(editingFor(next, n.id, undefined, true))
    } else file.edit(next)
  }
  function revealPart(nodes: CanvasNode[], always: boolean) {
    const boxes = nodes.map(figureBounds)
    const box = bounds(boxes)!
    const w = innerWidth - inset - right
    const p = screenPoint(view, box)
    if (!always && p.x > inset + 55 && p.x + view.zoom * box.width < innerWidth - right - 12
      && p.y >= 64 && p.y + view.zoom * box.height < innerHeight - 64) return
    const fit = viewFor(boxes, { x: w, y: innerHeight }, always ? 1 : view.zoom)
    setView({ ...fit, x: fit.x + inset })
  }

  function allowCopy(next: CanvasDocument) {
    const problem = insertionError(next, project.home.path)
    if (problem) notify(problem)
    return !problem
  }
  function insertPart(part: CanvasDocument, at?: Point, place = false, base = doc, fromLibrary = false) {
    if (locked || !part.nodes.length) return
    const delta = at ? offset(at, center(bounds(part.nodes)!)) : { x: 24, y: 24 }
    const copy = copySelection(part, part.nodes.map(n => n.id), delta)
    if (place) {
      const placed = placeBlock(copy.nodes, base.nodes)
      if (placed !== copy.nodes) {
        const dy = placed[0].y - copy.nodes[0].y
        copy.nodes = placed
        copy.edges = copy.edges.map(e => e.control ? { ...e, control: { ...e.control, y: e.control.y + dy } } : e)
      }
    }
    const next = append(base, copy)
    if (!allowCopy(next)) return
    setTool('select')
    select(place && !fromLibrary ? [] : pastedSelection(copy))
    close()
    if (place) revealPart(copy.nodes, !fromLibrary)
    if (fromLibrary && narrow) setLibrary(false)
    const title = fromLibrary && place && copy.nodes.length === 1 && copy.nodes[0].headerRow ? copy.nodes[0] : undefined
    if (title) {
      setCell('0,0')
      updateEditing(editingFor(next, title.id, '0,0', true))
    } else file.edit(next)
  }
  function paste(part: CanvasDocument, at: Point) {
    if (locked) return
    const to = node && isAutoMind(node) ? node.id : undefined
    if (selection.length && !to || !part.nodes.every(isAutoMind)) return insertPart(part, at)
    const content = pasteMind(doc, part, to, at)
    if (!content) {
      if (to) return notify('当前分支无法添加子主题，请检查锁定状态。')
      return insertPart(part, at)
    }
    const problem = insertionError(content.doc, project.home.path)
    if (problem) return notify(problem)
    select(content.added)
    setTool('select')
    close()
    file.edit(content.doc)
    const roots = new Set(content.added)
    revealPart(content.doc.nodes.filter(n => roots.has(n.id)), false)
  }
  function insertSymbol(part: CanvasDocument, at?: Point) {
    if (locked || editing?.composing) return
    insertPart(part, at ? worldPoint(view, at) : canvasCenter(), !at, finish(), true)
  }
  function mind(kind: BranchKind, side?: Side) {
    if (!node || node.shape !== 'mind' || locked || node.locked || editing?.composing) return
    const base = finish()
    const source = base.nodes.find(n => n.id === node.id)
    if (!source) return
    const next = branch(base, source, kind, side)
    if (next === base) return
    const child = next.nodes.at(-1)!
    select([child.id])
    const screen = toScreen(child, view)
    if (screen.x < 70 || screen.x + screen.width > innerWidth || screen.y + screen.height > innerHeight - 48 || screen.y < 85)
      setView(viewFor([source, child], viewport()))
    updateEditing(editingFor(next, child.id, undefined, true))
  }
  function insertFiles(paths: string[], point: Point, base: CanvasDocument,
    sizes: Awaited<ReturnType<typeof pictureSize>>[], exact: boolean, diagram?: CanvasNode['diagram']) {
    if (!paths.length || !file.active()) return
    const report = (message: string) => diagram ? message : notify(message)
    if (!file.matches(base)) return report('画板内容已更改，请从项目附件中重新选择文件。')
    const batch = fileCards(paths, point, sizes)
    if (diagram) batch[0].diagram = diagram
    const cards = exact ? batch : placeBlock(batch, base.nodes)
    const next = { ...base, nodes: [...base.nodes, ...cards] }
    const problem = insertionError(next, project.home.path)
    if (problem) return report(problem + '原件仍在附件中。')
    file.recordDraft(next)
    select(cards.map(n => n.id))
    const rect = toScreen(bounds(cards)!, view)
    if (rect.x < 56 || rect.y < 72 || rect.x + rect.width > innerWidth - 18 || rect.y + rect.height > innerHeight - 68)
      setView(viewFor(cards, viewport()))
    setTool('select')
    close()
  }
  async function renderFile(image: { file: File; width: number; height: number }, diagram: NonNullable<CanvasNode['diagram']>) {
    if (locked || sourceDiagram && node?.locked) return '画板当前不可写，请稍后重试。'
    const base = finish()
    const paths: string[] = []
    setPlacing(true)
    try {
      await props.upload([image.file], project.home, path => paths.push(path))
      if (!file.active()) return
      if (!paths.length) return '图片未写入，请重试。'
      const { width, height } = image
      if (!sourceDiagram || !node) return insertFiles(paths, canvasCenter(), base, [{ width, height }], false, diagram)
      if (!file.matches(base)) return '画板已更改，生成的图片保留在项目附件中。'
      const next = { ...base, nodes: base.nodes.map(n => n.id === node.id ? { ...n, file: paths[0], diagram,
        height: Math.min(10000, Math.max(1, Math.round(n.width * height / width))),
        crop: undefined, cropAngle: undefined, cropMode: undefined } : n) }
      const problem = insertionError(next, project.home.path)
      if (problem) return problem + '图片已保留在附件中。'
      file.recordDraft(next)
      close()
    } finally { setPlacing(false) }
  }
  async function upload(files: File[], point?: Point) {
    if (locked || files.length === 0) return
    const base = finish(), paths: string[] = []
    setPlacing(true)
    try {
      // 上传与尺寸读取并行。每次只解码一张，部分成功时按成功的顺序放入画板。
      const sizes: Awaited<ReturnType<typeof pictureSize>>[] = []
      await Promise.all([props.upload(files, project.home, path => paths.push(path)), (async () => {
        for (const file of files) sizes.push(await pictureSize(file))
      })()])
      insertFiles(paths, point ?? canvasCenter(), base, sizes, !!point)
    } finally { setPlacing(false) }
  }
  async function referenceFile(asset: Attachment) {
    if (locked) return
    const base = finish()
    setPlacing(true)
    try { insertFiles([asset.path], canvasCenter(), base, [await pictureSize(asset)], false) }
    finally { setPlacing(false) }
  }
  function pick(media: boolean) {
    close()
    const input = document.createElement('input')
    input.type = 'file'
    input.multiple = true
    if (media) input.accept = 'image/*,video/*'
    input.onchange = () => clipboard.pickedFiles(Array.from(input.files ?? []))
    input.click()
  }
  function locate(id: string, stay = false, source = doc) {
    const line = source.edges.find(e => e.id === id)
    const targets = line ? [line.fromNode, line.toNode] : [id]
    const shown = visibleAncestors(source, targets)
    const next = shown === doc ? shown : reflowMind(shown)
    const box = next.nodes.find(n => n.id === id) ?? (line && edgeBox(next, line))
    if (!box) return
    if (!locked && next !== doc) file.edit(next)
    else if (locked && next !== source) setRevealed(ids => [...new Set([...ids, ...targets])])
    const v = viewFor([box], usableSize(), 1)
    v.x += inset
    if (stay && innerWidth > 740) v.x -= 140
    setView(v)
    select([id])
    setTool('select')
    if (!stay) close()
  }
  async function copyLink() {
    close()
    try {
      await navigator.clipboard.writeText(location.href)
      notify(dirty ? '已复制本机链接，请等自动保存完成后再打开' : '已复制本机画板链接')
    } catch { notify('请从地址栏复制本机画板链接') }
  }

  function openTextLink(selected?: TextRange) {
    if (locked || editing?.composing) return
    const inCell = node?.shape === 'table' && cell && cell !== '$title' ? cell : undefined
    const link = edge?.label && !edge.locked
      ? captionLink(edge, selected ?? range)
      : node && !node.locked && textLink(inCell ? tableTextNode(node, inCell) : node, selected ?? range)
    if (!link) return
    finish()
    setUrl(inCell ? { ...link, cell: inCell } : link)
    setMenu('textLink')
  }
  function setHref(href?: string) {
    const target = doc.nodes.find(n => n.id === url?.id)
    if (!locked && url && target && !target.locked) file.edit(formatEditing(doc, target, url.range, { href }, url.cell))
    else if (!locked && url) {
      const line = doc.edges.find(e => e.id === url.id)
      if (line?.label && !line.locked) file.edit({ ...doc,
        edges: doc.edges.map(e => e === line ? formatCaption(line, { href }, url.range) : e) })
    }
    close()
  }
  function change(patch: TextPatch) {
    if (locked || editing?.composing) return
    if (editing && node && node.id === editing.id) {
      const original = formatEditing(doc, node, range, patch, cell)
      return updateEditing({ ...editing, original })
    }
    const next = multi ? applyMultiAppearance(doc, multi, patch) : updateStyle(doc, selection, patch, cell)
    file.edit(reflowFormatted(doc, next))
  }
  function changeNode(next: CanvasNode, movement?: TrackMove) {
    if (locked || selected.length !== 1 || selected[0].locked || selected[0].id !== next.id) return
    if (next.shape === 'table' && (next.cols !== node?.cols || next.rows !== node?.rows)) setCell(undefined)
    const changed = updateSwimlane(doc, selected[0], next, movement)
    const original = isAutoMind(next) ? reflowMind(changed, next.id) : changed
    if (editing?.id === next.id) updateEditing({ ...editing, original })
    else file.edit(original)
  }
  function applyNode(patch: Partial<CanvasNode>) {
    if (node) changeNode({ ...node, ...patch } as CanvasNode)
    close()
  }
  function changeEdge(patch: Partial<CanvasEdge>) {
    if (!edge || edge.locked || locked || (patch.href && !edge.label?.trim())) return
    const active = editing?.id === edge.id ? range : undefined
    const target = 'href' in patch && active ? captionLink(edge, active)?.range : active
    const original = { ...doc, edges: doc.edges.map(e => e.id === edge.id ? formatCaption(e, patch, target) : e) }
    if (editing?.id === edge.id) updateEditing({ ...editing, original })
    else file.edit(original)
  }
  function clear() {
    close()
    if (!locked) setConfirmation('clear')
  }
  function confirmClear() {
    setConfirmation(undefined)
    if (locked) return
    file.edit(emptyBoard())
    setView({ x: 0, y: 0, zoom: 1 })
    select([])
    setTool('select')
  }
  function removeSelection(next: CanvasDocument) {
    file.edit(selected.some(isAutoMind) ? reflowMind(next) : next)
    select([])
  }
  // 写剪贴板前验证整个选区，只有复制成功才提交这次剪切。
  function prepareCut() {
    if (locked) return
    if (protectedItem) {
      notify('选区中有锁定的内容，未剪切。')
      return
    }
    if ((isolated || cell) && node) {
      const next = cutDetail(doc, node, cell)
      if (!next) { notify('无法完整保留选中内容，未剪切。请检查画板容量。'); return }
      return () => { close(); if (isolated) setMediaId(undefined); file.edit(next) }
    }
    const next = cutItems(doc, selection)
    if (next) return () => { close(); removeSelection(next) }
    notify('无法完整移动所选内容，未剪切。请检查锁定项和画板容量。')
  }
  function makeFrame() {
    close()
    const next = wrapSelection(doc, multi, uid())
    if (next !== doc && !locked) {
      file.edit(next)
      select([next.nodes[0].id])
    }
  }
  function run(command: Command) {
    close()
    switch (command) {
      case 'save': return save()
      case 'search': return setMenu('search')
      case 'help': return setHelp(v => !v)
      case 'fit': return fit()
      case 'fitSelection': return fit(true)
      case 'zoomIn': return zoom(view.zoom * 1.25)
      case 'zoomOut': return zoom(view.zoom * 0.8)
      case 'resetZoom': return zoom(1)
      case 'fullscreen': {
        const entering = !document.fullscreenElement
        const action = !entering ? document.exitFullscreen() : document.documentElement.requestFullscreen?.()
        if (!action) return notify('当前浏览器暂不支持全屏。')
        if (entering) ownFullscreen.current = true
        void action.catch(() => {
          ownFullscreen.current = false
          notify('当前浏览器不允许切换全屏。')
        })
        return
      }
      case 'toolbar':
      case 'quick':
      case 'grid': return setPreference(command)
      case 'copyImage': return transfer.copyImage()
      case 'copyStyle': return clipboard.copyStyle()
      case 'copy': return clipboard.copyMenu(false)
      case 'paste': return void clipboard.pasteMenu(canvasCenter())
      case 'pasteStyle': return clipboard.pasteStyle()
    }
    if (locked) return
    switch (command) {
      case 'batch': case 'tidy':
        if (arranging) return
        if (!multi || multi.locked || !batchNodes(selected, multi).length) return notify('请选择 2 至 100 个可排版的图形。')
        setHelp(false)
        setLibrary(false)
        setTool('select')
        setBatch(command)
        return
      case 'undo': case 'redo': return travel(command === 'redo')
      case 'moreShapes': case 'materials':
        if (!prefs.toolbar) setPreference('toolbar', true)
        if (command === 'materials') setLibrary(v => typeof v === 'object' ? false : { query: '' })
        else setLibrary(v => v !== true)
        return
      case 'lock':
        if (selection.length) file.edit(lockItems(doc, selection, !protectedItem))
        return
      case 'removeFrame':
        if (node?.shape === 'frame' && !node.locked) {
          file.edit(deleteItems(doc, [node.id], true))
          select([])
        }
        return
      case 'delete': {
        if (isolated) {
          setMediaId(undefined)
          applyNode({ mindMedia: undefined })
          return
        }
        if (cell && node?.type === 'text' && node.shape === 'table') {
          const empty = setTableCell(node, cell, '')
          if (empty !== node) changeNode(empty)
          return
        }
        removeSelection(deleteItems(doc, selection))
        return
      }
      case 'duplicate': {
        if (isolated) return insert({ ...isolated, id: uid(), x: isolated.x + 20, y: isolated.y + 20 })
        const ids = expandSelection(doc, selection, true)
        const blocked = protectedMind(doc)
        if (ids.some(id => blocked.has(id))) return notify('请先解锁导图分支。')
        const copy = copySelection(doc, ids, { x: 0, y: 0 })
        if (!copy.nodes.length) return
        const delta = recentCopy.current?.delta ?? { x: 20, y: 20 }
        const topics = duplicateTopics(copy, delta)
        const part = topics?.doc ?? translateCopy(copy, delta)
        const next = append(doc, part)
        if (!allowCopy(next)) return
        const added = topics?.added ?? pastedSelection(part)
        setTool('select')
        select(added)
        recentCopy.current = { doc: next, ids: added }
        file.edit(next)
        return
      }
      case 'child': case 'sibling': case 'parent': return mind(command)
      case 'textLink': return openTextLink()
      case 'description': {
        if (node?.shape !== 'mind' || node.locked || editing?.composing) return
        const state = editingFor(doc, node.id)
        const value = state.value + (node.description === undefined ? '\n' : '')
        setRange({ from: value.length, to: value.length })
        return updateEditing({ ...state, value, rich: true })
      }
      case 'link':
        if (edge?.label || node?.shape === 'table' && cell) return openTextLink()
        if (node && !node.locked) setMenu(command)
        return
      case 'foldAll':
        if (node?.shape === 'mind') {
          const next = reflowMind(treeFold(doc, node))
          file.edit(next)
          if (!showDocument(next).nodes.some(n => n.id === node.id)) select([])
        }
        return
      case 'fold':
        if (branches && node && !editing?.composing) {
          const base = finish()
          const next = toggleBranch(base, node)
          if (base !== next) file.edit(next)
        }
        return
      case 'group': case 'ungroup':
        if (multi?.canGroup) file.edit(groupItems(doc, selection, command === 'group'))
        return
      case 'front': case 'back': case 'up': case 'down':
        file.edit(nudgeLayer(doc, selection, command))
        return
    }
  }
  function revealSticky(note: CanvasNode) {
    // 连续输入时只平移越界的方向，保留同一行的高度和当前缩放。
    const box = figureBounds(note)
    const p = screenPoint(view, box)
    const left = inset + (narrow ? 64 : 96)
    const top = 100
    const maxX = innerWidth - right - 36 - box.width * view.zoom
    const maxY = innerHeight - 84 - box.height * view.zoom
    if (maxX < left || maxY < top) return revealPart([note], false)
    const dx = clamp(p.x, left, maxX) - p.x
    const dy = clamp(p.y, top, maxY) - p.y
    if (dx || dy) setView({ ...view, x: view.x + dx, y: view.y + dy })
  }
  function placeSticky(base: CanvasDocument, source: CanvasNode, side: Side, advance = false) {
    if (locked || editing?.composing || source.locked) return
    const note = stickyNeighbor(base, source, side, signature, advance)
    if (!note) return notify('新便签超出画板范围，请调整位置。')
    const next = { ...base, nodes: [...base.nodes, note] }
    if (!allowCopy(next)) return
    // Tab 不会触发鼠标失焦。先独立提交上张的文字，确保撤销新便签时保留上一张。
    if (advance) file.recordDraft(base)
    close()
    select([note.id])
    revealSticky(note)
    updateEditing(editingFor(next, note.id, undefined, true))
  }
  function nextSticky() {
    if (node?.shape === 'sticky' && editing?.id === node.id) placeSticky(doc, node, 'right', true)
  }
  function placeLinked(next: CanvasDocument) {
    const last = next.nodes.at(-1)!
    if (last.shape === 'sticky') {
      const signed = { ...last, signature, autoSize: true }
      next = { ...next, nodes: [...next.nodes.slice(0, -1), signed] }
    }
    select([last.id])
    setTool('select')
    setCell(undefined)
    if (last.type === 'text') updateEditing(editingFor(next, last.id, undefined, true))
    else file.edit(next)
  }
  function completeQuick(shape?: Shape) {
    close()
    if (!request || locked) return
    const { point, source, side } = request
    const next = shape ? quickShape(doc, source, side, { point, shape })
      : connect(doc, { start: source, side }, point)
    if (shape) placeLinked(next)
    else {
      file.edit(next)
      select([next.edges.at(-1)!.id])
    }
    setRequest(undefined)
  }
  const pointer = useBoardPointer({ snapshot, view, setView, preset, setTool, space, locked, selection, select,
    allowCopy,
    moved: (next, delta, added) => {
      const ids = added ?? recentCopy.current?.ids
      if (ids) recentCopy.current = { doc: next, ids, delta: { x: Math.round(delta.x), y: Math.round(delta.y) } }
    },
    commit: file.edit, changeText: type, insert, placeLinked, placeSticky, closeMenu: close, prefs, context, activeCell: cell, cell: setCell, child: () => mind('child'),
    insertMenu: point => { setInsertPreview(undefined); setContextAt(point); setMenu('insert') },
    quick: value => { setRequest(value); setMenu('quick') } })
  const transfer = useBoardTransfer({ doc, visible, selection, cell, isolated, project, locked, notify, close, active: file.active,
    append: part => {
      if (editing?.composing) return notify('请先完成中文输入，再导入画板。')
      pointer.cancel()
      insertPart(part, canvasCenter(), true, finish())
    } })
  function cancel() {
    if (menu) return close()
    if (pointer.adjusting) return pointer.cancel()
    if (mediaId) { setMediaId(undefined); setMediaDraft(undefined); return }
    if (arranging) return exitBatch()
    if (help && !pointer.busy) return setHelp(false)
    if (cell && !pointer.busy) return setCell(undefined)
    if (libraryOpen && !pointer.busy && tool === 'select') return setLibrary(false)
    pointer.cancel()
    setTool('select')
    select([])
  }
  function typeFromKeyboard(id: string, enter?: boolean) {
    if (enter && asset && !protectedItem && !locked && isPicture(node)) {
      setMenu('crop')
    } else type(id, cell)
  }
  const clipboard = useBoardKeys({ prepareCut, isolated, flipMedia, doc, visible, selection, view, locked, hand: tool === 'hand', arranging, cell, selectCell: setCell, drawing: pointer.busy || !!mediaDraft, choose,
    active: file.active, editing: !!editing, select, setSpace, cancel, edit: file.edit, type: typeFromKeyboard, insert, paste, upload, run, notify })

  const transient = arranging ? batchDraft : mediaPreview ?? pointer.draft
  const display = transient ? showDocument(transient) : visible
  const art = useMemo(() => {
    if (!paintPreview) return display
    return multi ? applyMultiAppearance(display, multi, paintPreview.patch) : updateStyle(display, [paintPreview.id], paintPreview.patch, cell)
  }, [display, paintPreview, cell, multi])
  const blank = !file.loading && !doc.nodes.length
  const activeTool = space || tool === 'hand' || locked ? 'hand' : tool
  const inline = !!editing && (!!edge || !!node && (node.shape === 'table' && !!cell && cell !== '$title' || isSection(node) || isFigure(node.shape) || node.shape === 'text' || node.shape === 'mind' || node.shape === 'sticky'))
  const ready = menu !== 'crop' && !arranging && !locked && !pointer.busy && (!editing || inline) && tool === 'select'
  const showFormat = !isolated && ready && (!editing || inline && node?.shape !== 'frame' && !editing.composing) && !menu && box && box.x * view.zoom + view.x < innerWidth && (box.x + box.width) * view.zoom + view.x > 0
    && box.y * view.zoom + view.y < innerHeight && (box.y + box.height) * view.zoom + view.y > 0
  const target = pointer.target && display.nodes.find(n => n.id === pointer.target)
  const status = node && pointer.draft?.nodes.find(n => n.id === node.id)
  const grid = 20 * view.zoom * (view.zoom < 0.15 ? 10 : view.zoom < 0.5 ? 4 : 1)
  return <section className="whiteboard" aria-label="项目画板" data-arranging={arranging || undefined} data-tool={activeTool} data-help={help || undefined} data-library={libraryOpen || undefined}
    onPasteCapture={() => { if (editing) history.breakTyping() }}
    onPointerDownCapture={e => {
      // 浮条输入框接管焦点后，画布编辑器不会再收到第二次 blur。离开整个编辑区域时必须先提交草稿。
      if (!editing || editing.composing || (e.target as Element).closest('.wb-editing,.wb-format-wrap,.wb-edge-format,.wb-edge-menu')) return
      if (!document.activeElement?.closest('.wb-editing')) finish()
    }}
    onBlurCapture={e => {
      if (!editing || editing.composing || !(e.target as HTMLElement).closest('.wb-format-wrap,.wb-edge-format,.wb-edge-menu')) return
      if (e.relatedTarget && !e.relatedTarget.closest('.wb-editing,.wb-format-wrap,.wb-edge-format,.wb-edge-menu')) finish()
    }}
    onDragOver={e => { e.preventDefault(); if (!locked && !arranging && menu !== 'crop' && !diagramKind && e.dataTransfer.types.includes('Files')) setDropping(true) }}
    onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDropping(false) }}
    onDrop={e => {
      e.preventDefault()
      setDropping(false)
      if (locked || arranging || menu === 'crop' || diagramKind) return
      void upload(Array.from(e.dataTransfer.files), worldPoint(view, { x: e.clientX, y: e.clientY }))
    }}>
    <div ref={pointer.surface} className="wb-viewport" data-cropping={menu === 'crop' || undefined} tabIndex={-1} {...pointer.handlers}
      onPointerDownCapture={e => {
        urlDown.current = undefined
        if (space || tool !== 'select' || e.button === 1 || e.shiftKey || e.metaKey || e.ctrlKey || e.altKey) return
        const media = (e.target as Element).closest('[data-mind-media]')
        const ownerId = media?.closest<HTMLElement>('[data-node]')?.dataset.node
        if (ownerId && !locked && !arranging && !editing?.composing
          && doc.nodes.some(n => n.id === ownerId && !n.locked && !n.group)) {
          e.stopPropagation()
          e.preventDefault()
          finish()
          close()
          select([ownerId])
          setMediaId(ownerId)
          if (e.button === 2) context({ x: e.clientX, y: e.clientY })
          pointer.surface.current?.focus({ preventScroll: true })
          return
        }
        if (e.button) return
        if (mediaId) setMediaId(undefined)
        const caption = (e.target as Element).closest<HTMLElement>('[data-caption-href]')
        if (caption) {
          const line = doc.edges.find(e => e.id === caption.dataset.edge)
          if (line?.href && line.label) urlDown.current = { id: line.id, range: { from: 0, to: line.label.length },
            href: line.href, x: e.clientX, y: e.clientY }
          return
        }
        const label = (e.target as Element).closest<HTMLElement>('[data-href]')
        const id = label?.closest<HTMLElement>('[data-node]')?.dataset.node
        const edgeId = label?.closest<HTMLElement>('.wb-line-label')?.dataset.edge
        const line = edgeId && doc.edges.find(e => e.id === edgeId)
        const target = line ? captionText(line) : id && doc.nodes.find(n => n.id === id)
        if (!target || !label) return
        const i = Number(label.dataset.offset)
        const cell = label.closest<HTMLElement>('[data-cell]')?.dataset.cell
        const link = textLink(cell ? tableTextNode(target, cell) : target, { from: i, to: i })
        if (link?.href) urlDown.current = { ...link, cell, x: e.clientX, y: e.clientY }
      }}
      onPointerUpCapture={e => {
        const link = urlDown.current
        urlDown.current = undefined
        if (!link || Math.hypot(e.clientX - link.x, e.clientY - link.y) > 3) return
        setContextAt({ x: link.x - 24, y: link.y + 16 })
        setUrl(link)
        setMenu('urlInfo')
      }}
      data-grid={prefs.grid || undefined}
      style={prefs.grid ? { backgroundSize: grid + 'px ' + grid + 'px', backgroundPosition: view.x + 'px ' + view.y + 'px' } : undefined}>
      {blank && !error && !locked && menu !== 'insert' && tool === 'select' && <div className="wb-welcome">
        双击开始画图，或选择<Btn icon="start" name="模板" onClick={() => toggle('templates')}>模板</Btn>
      </div>}
      <div ref={plane} className="wb-plane" data-writing={inline || undefined} data-writing-cell={editing?.cell} data-writing-caption={!!editing && !!edge || undefined} data-handles={ready && !!node || undefined}
        style={{ transform: 'translate3d(' + view.x + 'px,' + view.y + 'px,0) scale(' + view.zoom + ')' }}>
        <BoardArt doc={art} assets={available} selection={arranging ? batchIds : selection} cell={cell} edgePreview={edgePreview} />
        {!arranging && <div className="wb-overlays" style={{ '--inv': 1 / view.zoom } as React.CSSProperties}>
          {display.nodes.map(n => {
            if (!n.linkTo) return null
            const box = rotatedBox(n)
            return <button key={n.id} className="wb-jump" aria-label="跳转到关联内容" title="跳转到关联内容"
              style={{ left: box.x + box.width, top: box.y }} onClick={() => locate(n.linkTo!)}
              onDoubleClick={event => event.stopPropagation()}><BoardIcon name="share" /></button>
          })}
          <PlacementPreview doc={doc} node={menu === 'insert' ? insertPreview : pointer.preview} selected={node} side={!menu && prefs.quick ? pointer.portHover : undefined}
            pending={menu === 'quick' ? request : undefined} />
          {pointer.adjusting && status && <FigureAdjust node={status} />}
          {ready && !isolated && <Handles multi={multi} selected={node} link={edge} nodes={selected} doc={doc} zoom={view.zoom}
            dimensions={prefs.dimensions} quick={prefs.quick} fold={() => run('fold')} child={side => mind('child', side)} />}
          {ready && node?.shape === 'table' && !node.locked &&
            <TableHandles node={node} cell={cell} zoom={view.zoom} changeNode={changeNode} selectCell={setCell} />}
          {target && <div className="wb-box wb-line-target" style={position(rotatedBox(target))} />}
          {pointer.mindDrop && <div className="wb-mind-drop">
            <svg width="1" height="1" aria-hidden="true">
              <path d={pointer.mindDrop.path} fill="none" stroke="currentColor" strokeDasharray="5 4"
                vectorEffect="non-scaling-stroke" strokeWidth="2" />
            </svg>
            <div style={position(pointer.mindDrop.node)} />
          </div>}
          {pointer.guides.map((g, i) => g.gap !== undefined ?
            <div key={g.axis + i} data-axis={g.axis} data-gap={g.gap} className="wb-gap-guide" aria-hidden="true"
              style={g.axis === 'x' ? { left: g.start, top: g.position, width: g.end - g.start }
                : { top: g.start, left: g.position, height: g.end - g.start }}>
              <span>{Math.round(g.gap * 10) / 10}</span>
            </div> : <div key={g.axis} data-axis={g.axis} className="wb-guide" style={g.axis === 'x' ?
            { left: g.position, top: g.start, height: g.end - g.start } : { top: g.position, left: g.start, width: g.end - g.start }} />)}
          {prefs.dimensions && status && <div className="wb-box" style={position(status)}>
            <span className="wb-dimensions">{status.width} × {status.height}{status.angle ? '  ' + status.angle + '°' : ''}</span>
          </div>}
          {pointer.marquee && <div className="wb-marquee" style={position(pointer.marquee)} />}
        </div>}
      </div>
      {arranging && <BatchLayout {...{ selection, notify }} initialTidy={batch === 'tidy'} doc={doc} nodes={layoutNodes} view={view} setView={setView}
        space={space || tool === 'hand'} preview={setBatchDraft} edit={file.edit} exit={exitBatch} />}
      {activeTool === 'eraser' && pointer.hover && <div className="wb-eraser" style={{ left: pointer.hover.x, top: pointer.hover.y }} />}
      {editing && <BoardEditor travel={history.travel} range={range} onRange={setRange} link={openTextLink} state={editing} preview={node} view={view} notify={notify} update={updateEditing} finish={finish} branch={mind} nextSticky={nextSticky}
        cancel={() => { file.preview(); setEditing(undefined); if (!isFigure(node?.shape)) select([]) }} save={save} />}
    </div>
    <nav className="wb-nav wb-float" aria-label="项目画板导航">
      <Btn icon="close" name="退出" title="退出并返回项目" onClick={exit} disabled={leaving || busy}><span>退出</span></Btn>
      <i /><div title={project.label}><BoardIcon name="board" /><span>画板</span></div>
    </nav>
    {(dirty || file.saving) && !browse && <Btn icon="save" name="保存画板" title="自动保存已开启，点击立即保存 (Ctrl + S)"
      disabled={file.locked || leaving || !!editing?.composing} className="wb-save" onClick={save}>
      <span>{file.problem ? '未保存' : file.saving ? '保存中…' : '待保存'}</span>
    </Btn>}
    <div className="wb-actions wb-float">
      <Btn icon="share" className="wb-share" name="分享" onClick={() => toggle('share')}><span>分享</span></Btn>
      <Btn name={mode} icon={mode === '编辑' ? 'edit' : 'eye'} onClick={() => toggle('mode')}>
        <span>{browse ? '阅读' : mode}</span><BoardIcon name="down" />
      </Btn>
      <i />
      <Btn icon="search" name="查找" title="查找 (Ctrl + F)" onClick={() => toggle('search')} />
      <Btn icon="more" name="更多" onClick={() => toggle('more')} />
    </div>
    {tools && !arranging && prefs.toolbar && <ToolPalette {...{ tool, choose, preset }} disabled={locked}
      templates={() => toggle('templates')} upload={pick} files={() => toggle('files')} openExtra={setMenu}
      moreShapes={libraryOpen} setMoreShapes={setLibrary} insert={insertSymbol} />}
    {tools && !locked && (tool === 'pen' || tool === 'eraser') && <PenTray {...{ pens, preset, choose }} />}
    {libraryOpen && <ShapeLibrary page={typeof library === 'object' ? library : undefined} setLibrary={setLibrary}
      close={() => setLibrary(false)} insert={insertSymbol} />}
    <div className="wb-footer">
      {tools && <div className="wb-float" onMouseDown={e => { if (editing && (history.undo || history.redo)) e.preventDefault() }}>
        <Btn icon="undo" name="撤销" title="撤销 (Ctrl + Z)" disabled={locked || editing?.composing || !(history.undo || !history.redo && (pendingCreation || file.canUndo))}
          onClick={() => { if (!history.travel(false)) travel(false) }} />
        <i /><Btn icon="redo" name="重做" title="重做 (Ctrl + Shift + Z)" disabled={locked || editing?.composing || !(history.redo || !history.undo && !pendingCreation && file.canRedo)}
          onClick={() => { if (!history.travel(true)) travel(true) }} />
      </div>}
      <div className="wb-float">
        <Btn icon="hand" name="平移" title="平移 (H)" active={activeTool === 'hand'} onClick={() => arranging ? setTool(tool === 'hand' ? 'select' : 'hand') : choose({ tool: tool === 'hand' ? 'select' : 'hand' })} />
        <i /><Btn icon="minus" name="缩小" disabled={view.zoom <= 0.05} onClick={() => zoom(view.zoom / 1.25)} />
        <Btn name="缩放比例" onClick={() => toggle('zoom')}>{view.zoom < .005 ? '<1' : Math.round(view.zoom * 100)}%</Btn>
        <Btn icon="plus" name="放大" disabled={view.zoom >= 5} onClick={() => zoom(view.zoom * 1.25)} />
      </div>
      <div className="wb-float"><Btn name="帮助" title="快捷键 (?)" icon="help" active={help} onClick={() => run('help')} /></div>
    </div>
    {menu === 'zoom' && <div className="wb-menu wb-float wb-zoom" data-popup="">
      <Btn icon="fullSize" name="缩放至 100%" onClick={() => zoom(1)}>缩放至 100%<kbd>Ctrl + 0</kbd></Btn>
      <Btn icon="fit" name="全览" onClick={() => fit()}>全览<kbd>Shift + 1</kbd></Btn>
      <Btn icon="select" name="缩放到选中" disabled={!box} onClick={() => fit(true)}>缩放到选中<kbd>Shift + 2</kbd></Btn>
    </div>}
    {menu === 'mode' && <div className="wb-menu wb-float wb-mode" data-popup="">
      <Btn name={browse ? '继续编辑' : '编辑模式'} icon="edit" active={!locked} disabled={file.locked}
        onClick={() => { if (browse) { setBrowse(false); setRevealed([]) } close() }}>
        <span>编辑<small>可编辑画板</small></span>{!locked && <BoardIcon name="check" />}
      </Btn>
      <Btn name="仅浏览" icon="eye" active={locked} onClick={() => {
        if (!locked) { setBrowse(true); setTool('select'); select([]); setRevealed([]) }
        close()
      }}>
        <span>阅读<small>仅阅读画板</small></span>{locked && <BoardIcon name="check" />}
      </Btn>
    </div>}
    {menu === 'share' && <div className="wb-menu wb-float" data-popup="">
      <Btn icon="share" name="复制本机链接" onClick={copyLink}>复制本机链接</Btn>
      <Btn icon="download" name="导出 PNG" onClick={transfer.png} disabled={transfer.busy}>导出 PNG</Btn>
      <Btn icon="copyImage" name="复制为图片" onClick={transfer.copyImage} disabled={transfer.busy}>复制为图片</Btn>
    </div>}
    {menu === 'more' && <MoreMenu {...{ prefs, locked, blank, clear, save, reload }} loading={file.loading || file.saving}
      fit={() => fit()} copyImage={transfer.copyImage} exporting={transfer.busy} files={() => setMenu('files')} exportBoard={() => setMenu('export')}
      importBoard={() => { close(); transfer.importBoard() }} set={key => { close(); setPreference(key) }} />}
    {menu === 'context' && <ContextMenu isolated={!!isolated} canGroup={!!multi?.canGroup} point={contextAt} run={run} prefs={prefs} selected={selection.length}
      {...{ node, locked, protectedItem, grouped, branches }}
      hasStyle={clipboard.hasStyle} replace={n => { changeNode(n); close() }}
      frame={multi?.frameBox ? makeFrame : undefined}
      rotateGroup={multi && canTurn(multi) ? () => { close(); file.edit(turnSelection(doc, selection, 90, multi)) } : undefined}
      copy={cut => { close(); clipboard.copyMenu(cut) }}
      paste={() => { close(); void clipboard.pasteMenu(worldPoint(view, contextAt)) }}
      edit={() => { close(); if (current) type(current, contextCell ?? cell) }} />}
    {!locked && menu === 'insert' && <QuickMenu point={{ x: contextAt.x, y: contextAt.y + 4 }}
      create={tool => choose({ tool }, contextAt)}
      preview={tool => setInsertPreview(tool ? centeredPreset({ tool }, contextAt) : undefined)} />}
    {!locked && menu === 'quick' && request && <QuickMenu point={screenPoint(view, request.point)}
      preview={shape => setRequest(current => current && { ...current, shape })}
      create={completeQuick} line={() => completeQuick()} />}
    {menu === 'export' && transfer.dialog}
    {menu === 'theme' && !locked && <BoardTheme doc={doc} selection={selection} close={close}
      apply={next => { file.edit(next); close() }} />}
    {menu === 'crop' && asset && node && <ImageCropDialog locked={locked} view={view} node={node} asset={asset} close={close} apply={applyNode} />}
    {diagramKind && <Suspense fallback={<div className="wb-status wb-float">正在打开绘图工具…</div>}>
      <CodeDiagram kind={diagramKind} locked={locked} renderFile={renderFile} initial={sourceDiagram} close={close} insert={part => insertPart(part, canvasCenter(), true)} />
    </Suspense>}
    {menu === 'textLink' && url && !locked && <TextLinkDialog href={url.href} close={close} save={setHref} />}
    {menu === 'urlInfo' && url?.href && <LinkPreview href={url.href} point={contextAt}
      edit={locked || doc.nodes.some(n => n.id === url.id && n.locked) || doc.edges.some(e => e.id === url.id && e.locked) ? undefined : () => setMenu('textLink')}
      remove={() => setHref()} />}
    {menu === 'link' && node && !locked && <BoardRelations {...{ node, doc, close }} apply={applyNode} />}
    {menu === 'search' && <Locator {...{ doc, close, locate, locked }} edit={file.edit}
      pan={(dx, dy) => setView(v => ({ ...v, x: v.x + dx, y: v.y + dy }))} />}
    {menu === 'templates' && !locked && <TemplateGallery close={close} insert={part => insertPart(part, canvasCenter(), true)} />}
    {help && <BoardHelp close={() => setHelp(false)} />}
    {menu === 'files' &&
      <Library close={close} files={project.attachments} onFile={referenceFile} />}
    {ready && mediaSource && mediaBox && !menu && <MediaSelection node={mediaBox} owner={mediaSource} view={view}
      key={mediaSource.id} preview={setMediaDraft} dragging={!!mediaDraft} apply={mindMedia => applyNode({ mindMedia })}
      run={run} picture={() => pickPicture(mediaSource)} flip={flipMedia} clear={() => setMediaId(undefined)}
      asset={mediaSource.mindMedia?.kind === 'image' ? available.get(mediaSource.mindMedia.file) : undefined} />}
    {showFormat && <FormatBar editTitle={() => node && type(node.id, '$title')} hasStyle={clipboard.hasStyle} key={current ?? 'multiple'} range={editing && range} writing={!!editing} {...{ multi, select }} frame={makeFrame}
      signature={signature} previewStyle={setPaintPreview} previewEdge={setEdgePreview} box={toScreen(box, view)} view={view} content={visible.nodes} nodes={selected} {...{ node, edge, cell, change, changeNode, changeEdge, branches }}
      changeShape={shape => { if (multi && !locked) file.edit(applyMultiAppearance(doc, multi, { shape }, signature)) }}
      context={point => { finish(); context(point) }}
      run={command => {
        if (editing && command !== 'textLink' && command !== 'save') finish()
        run(command)
      }}
      mindRoot={!node || !doc.edges.some(e => e.mind && e.toNode === node.id)}
      pickTopicPhoto={() => { if (node) pickPicture(node) }}
      syncPeers={() => {
        if (!node || locked) return
        const base = finish()
        const next = syncMindPeers(base, node.id)
        if (next !== base) file.edit(next)
      }}
      changeMindOptions={patch => {
        if (!node || node.locked || locked) return
        finish()
        file.edit(changeMind(doc, node.id, patch))
      }}
      imageAssetId={asset?.id} editDiagram={() => setMenu('editDiagram')} openCrop={() => setMenu('crop')} edit={() => { if (current) type(current, cell) }}
      arrange={align => file.edit(arrange(doc, selection, align))} />}
    {error && <div className="wb-status wb-float" role="alert">{error}
      {file.problem ? <>
        {file.canRetry && <button onClick={save}>重试保存</button>}
        <button onClick={reload} disabled={file.loading || file.saving}>重新读取</button>
      </> : props.locked ? <button onClick={() => void props.refresh(true)}>刷新资产库</button>
          : <Btn icon="close" name="关闭提示" onClick={props.clearError} />}
    </div>}
    {!error && (busy || transfer.busy || file.loading) && <div className="wb-status wb-float" role="status">
      {busy ? '正在存入项目附件…' : transfer.busy ? '正在处理画板…' : '正在读取画板…'}
    </div>}
    {dropping && <div className="wb-drop"><BoardIcon name="attach" />松开添加到画板，并存入项目附件</div>}
    {confirmation === 'clear' && <ConfirmDialog title="清空画板" action="确认清空" danger disabled={locked}
      close={() => setConfirmation(undefined)} onConfirm={confirmClear}>
      <p>清空所有画板元素？</p><small>项目附件会保留，此操作可以撤销。</small>
    </ConfirmDialog>}
    {typeof confirmation === 'object' && <ConfirmDialog title="放弃画板修改？" action="放弃修改" cancel="继续编辑" danger
      disabled={busy || file.saving || leaving} close={() => setConfirmation(undefined)}
      onConfirm={() => { setConfirmation(undefined); confirmation.discard() }}>
      <p>画板有未保存的更改，确定放弃吗？</p><small>已上传的附件会保留。</small>
    </ConfirmDialog>}
  </section>
}
