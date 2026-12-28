import type { CanvasDocument, CanvasNode, Point, Shape } from '../../shared/board-types'
import { frameDefaults } from './frame'
import { previewType } from '../../shared/attachments'
import { rotatedBox } from './boardGeometry'
import { groupSelection, transformBounds } from './boardCommands'
import { bounds, clamp, displayShape, type Box } from './boardModel'
import { edgeGeometry, edgeTips } from './drawing'
import { captionBounds, captionLayout } from './edgeCaption'
import { basicShapes, moreShapes } from './shapes'

type Kind = Shape | 'material' | 'all' | 'line' | 'group' | 'file' | 'image' | 'video' | 'audio' | 'highlighter'
type Choice = { kind: Kind; name: string; count: number; ids: string[] }
export type MultiSelection = {
  box: Box; frameBox?: Box; transformBox?: Box; filters: Choice[]; nodes: CanvasNode[]
  locked: boolean; grouped: boolean; canGroup: boolean; units: number
}

const names = new Map<Kind, string>([
  ['group', '组合'], ['text', '文字'], ['sticky', '便签'], ['frame', '分区'], ['table', '表格'], ['mind', '思维导图'],
  ['pen', '画笔'], ['highlighter', '荧光笔'], ['emoji', '表情'], ['material', '素材'], ['file', '附件'], ['image', '图片'], ['video', '视频'], ['audio', '音频'],
])
for (const { shape, name } of [...basicShapes, ...moreShapes]) names.set(shape, name)

function category(n: CanvasNode): Kind {
  if (n.type === 'file') {
    const media = previewType(n.file)?.split('/')[0]
    return media === 'image' || media === 'video' || media === 'audio' ? media : 'file'
  }
  if (n.material) return 'material'
  return n.highlighter ? 'highlighter' : displayShape(n) ?? 'text'
}

// frameContents 按未旋转的原始矩形判断归属。分区需同时容纳它和画面，顶部留出标题位置。
function enclosingFrame(box: Box, nodes: CanvasNode[]): Box | undefined {
  const content = bounds([box, ...nodes])!
  const x = Math.floor(content.x) - 32, y = Math.floor(content.y) - 48
  const width = Math.ceil(content.x + content.width) + 32 - x
  const height = Math.ceil(content.y + content.height) + 32 - y
  if (width > 10_000 || height > 10_000 || Math.abs(x) > 10_000_000 || Math.abs(y) > 10_000_000) return
  return { x, y, width, height }
}

export function multiSelection(doc: CanvasDocument, selection: string[]): MultiSelection | undefined {
  if (selection.length < 2) return
  const ids = new Set(selection)
  const nodes = doc.nodes.filter(n => ids.has(n.id) && n.shape !== 'anchor')
  const selected = new Set(nodes.map(n => n.id))
  const byId = new Map(doc.nodes.map(n => [n.id, n]))
  const parts = nodes.map(rotatedBox)
  const lines: string[] = []
  for (const e of doc.edges) {
    if (!ids.has(e.id) && !(selected.has(e.fromNode) && selected.has(e.toNode))) continue
    const a = byId.get(e.fromNode), b = byId.get(e.toNode)
    if (!a || !b) continue
    lines.push(e.id)
    const { points, label, labelAngle } = edgeGeometry(e, a, b)
    for (const p of points) parts.push({ ...p, width: 0, height: 0 })
    for (const { x, y, angle, depth } of edgeTips(e, points)) {
      parts.push({ x: x - depth * Math.cos(angle), y: y - depth * Math.sin(angle), width: 0, height: 0 })
    }
    if (e.label) {
      const { width, height } = captionLayout(e, label).box
      parts.push(captionBounds(label, labelAngle, width, height))
    }
  }
  if (nodes.length + lines.length < 2) return

  // 完整选中的组合是一个排版单位。穿透选择时，只保留用户实际点选的成员。
  const { picked, groups, grouped, canGroup, locked } = groupSelection(doc, ids)
  const choices = new Map<Kind, Choice>()
  for (const item of picked) {
    const complete = item.group && groups.has(item.group)
    if (item.edge && !complete) continue
    const kind = complete ? 'group' : category(item.nodes[0])
    selected.add(item.id)
    const choice = choices.get(kind) ?? { kind, name: names.get(kind) ?? '文字', count: 0, ids: [] }
    choice.ids.push(item.id)
    choice.count = kind === 'group' ? groups.size : choice.ids.length
    choices.set(kind, choice)
  }
  const filters = [...choices.values()]
  const units = filters.reduce((sum, f) => sum + f.count, 0)
  if (units) filters.unshift({ kind: 'all', name: '所有图形', count: units, ids: [...selected] })
  if (lines.length) filters.push({ kind: 'line', name: '连线', count: lines.length, ids: lines })
  const box = bounds(parts)!
  const transformBox = picked.some(item => item.edge) ? transformBounds(picked) : undefined
  return { box, transformBox, frameBox: locked ? undefined : enclosingFrame(box, nodes), filters, nodes, locked, grouped, canGroup, units }
}

export function wrapSelection(doc: CanvasDocument, multi: MultiSelection | undefined, id: string): CanvasDocument {
  if (!multi?.frameBox || multi.locked || !/^[\w-]{1,160}$/.test(id)
    || doc.nodes.some(n => n.id === id) || doc.edges.some(e => e.id === id)) return doc
  const frame: CanvasNode = { id, type: 'text', shape: 'frame', text: '分区', ...frameDefaults, ...multi.frameBox }
  return { ...doc, nodes: [frame, ...doc.nodes] }
}

export function multiMenuPosition(button: Box, size: Pick<Box, 'width' | 'height'>, viewport: Point) {
  const bottom = button.y + button.height
  const below = viewport.y - bottom - 17, above = button.y - 17
  const maxHeight = Math.max(32, Math.min(410, Math.max(above, below)))
  const height = Math.min(size.height, maxHeight)
  const x = clamp(button.x, 8, viewport.x - size.width - 8)
  const y = below < height && above > below ? button.y - height - 9 : bottom + 9
  return { x, y: clamp(y, 8, viewport.y - height - 8), maxHeight }
}
