import { validDiagram } from './diagram-source.ts'
import { basicShapeIds, moreShapeIds, lineEnds, lineTypes, mindLayouts, mindLines, shapeIds, cropModes, tableStyleKeys, inlineKeys,
  type CanvasDocument, type CanvasEdge, type CanvasNode, type ImageCrop } from './board-types.ts'
import { symbols, isProjectSymbol } from './board-symbols.ts'
import { isMaterial } from './board-materials.ts'
import { extension, previewType } from './attachments.ts'

export type {
  CanvasDocument, CanvasEdge, CanvasNode, CanvasState, Dash, ImageCrop, LineEnd, Point, Shape, Side,
} from './board-types.ts'

export { canvasFile } from './project-files.ts'

const shapes = new Set(shapeIds)
const common = ['id', 'color', 'fill', 'ink', 'size', 'bold', 'italic', 'stroke', 'dash', 'opacity', 'locked']
const nodeFields = new Set([...common, 'type', 'x', 'y', 'width', 'height', 'shape', 'text', 'file', 'align',
  'points', 'rows', 'cols', 'headerRow', 'merges', 'swimlane', 'singleLaneTitle', 'tableTitle', 'rowHeights', 'colWidths', 'cellStyles',
  'fillOpacity', 'strokeOpacity', 'autoBorder', 'underline', 'strike', 'highlight', 'runs', 'vertical', 'textAngle', 'group', 'angle', 'flipX', 'flipY', 'crop', 'cropMode', 'cropAngle', 'diagram', 'svgPreview', 'layout', 'mindLine', 'mindShape', 'mindMedia',
  'material', 'figureVersion', 'customFill', 'adjust', 'collapsed', 'replies', 'resolved', 'list', 'highlighter', 'linkTo',
  'description', 'descriptionRuns', 'squareCorners', 'signature', 'autoSize', 'autoWidth'])
const edgeFields = new Set([...common, 'fromNode', 'toNode', 'label', 'fromSide', 'toSide', 'fromEnd', 'toEnd',
  'line', 'mind', 'control', 'jump', 'gap', 'labelAt', 'labelOffset', 'labelAlong', 'underline', 'strike', 'align', 'href', 'runs'])

const integer = (n: number | undefined, min: number, max: number): n is number =>
  n !== undefined && Number.isInteger(n) && n >= min && n <= max
const coordinate = (n: number) => Number.isFinite(n) && Math.abs(n) <= 10_000_000
const fraction = (n: number) => Number.isFinite(n) && n >= 0 && n <= 1
const flag = (value: unknown) => value === undefined || typeof value === 'boolean'
const identifier = (value: unknown) => typeof value === 'string' && /^[\w-]{1,160}$/.test(value)
const text = (s: unknown) => typeof s === 'string' && !/[\0\ud800-\udfff]/u.test(s)
const color = (s: unknown) => s === undefined || (typeof s === 'string' && /^#[a-f0-9]{6}$/i.test(s))
const pathPart = (s: string) => !!s && !/^[.]|[. ]$|[<>:"/\\|?*\x00-\x1f\ud800-\udfff]/u.test(s)

function validCrop(crop: ImageCrop) {
  if (!crop || Object.keys(crop).length !== 4) return false
  const { x, y, width, height } = crop
  return [x, y, width, height].every(fraction) && width > 0 && height > 0 && x + width <= 1 && y + height <= 1
}

const cellFields = new Set<string>([...tableStyleKeys, 'runs'])
function validMerges(merges: CanvasNode['merges'], rows: number, cols: number) {
  if (merges === undefined) return true
  if (!merges || typeof merges !== 'object' || Array.isArray(merges)) return false
  const occupied = new Set<number>()
  for (const [anchor, span] of Object.entries(merges)) {
    if (!/^(0|[1-9]\d?),(0|[1-9]\d?)$/.test(anchor) || !Array.isArray(span) || span.length !== 2) return false
    const [row, col] = anchor.split(',').map(Number)
    const [height, width] = span
    if (!integer(height, 1, rows - row) || !integer(width, 1, cols - col) || height * width < 2) return false
    for (let r = row; r < row + height; r++) for (let c = col; c < col + width; c++) {
      const i = r * cols + c
      if (occupied.has(i)) return false
      occupied.add(i)
    }
  }
  return true
}

function validTracks(tracks: number[] | undefined, length: number) {
  if (tracks === undefined) return true
  if (!Array.isArray(tracks) || tracks.length !== length) return false
  for (const value of tracks) {
    if (!Number.isFinite(value) || value <= 0 || value > 10_000) return false
  }
  // 极端比例会让相邻的两个边界舍入到同一位置，导致后续编辑产生零宽的格子。
  const total = tracks.reduce((sum, value) => sum + value, 0)
  return tracks.every(value => value / total > Number.EPSILON * 2)
}

function validTableStyles(styles: CanvasNode['cellStyles'], rows: number, cols: number, cells: string[][]) {
  if (styles === undefined) return true
  if (!styles || typeof styles !== 'object' || Array.isArray(styles)) return false
  return Object.entries(styles).every(([key, style]) => {
    if (!/^(0|[1-9]\d?),(0|[1-9]\d?)$/.test(key)) return false
    const [r, c] = key.split(',').map(Number)
    if (r >= rows || c >= cols || !style || typeof style !== 'object' || Array.isArray(style)
      || Object.keys(style).some(name => !cellFields.has(name))) return false
    return (style.fillOpacity === undefined || fraction(style.fillOpacity))
      && (style.fill === 'transparent' || color(style.fill)) && color(style.ink)
      && (style.size === undefined || integer(style.size, 8, 128))
      && [style.bold, style.italic, style.underline, style.strike].every(flag)
      && (style.align === undefined || ['left', 'center', 'right'].includes(style.align))
      && (style.list === undefined || ['number', 'bullet', 'quote', 'none'].includes(style.list))
      && validTextLayout(style) && validRuns(cells[r]?.[c] ?? '', style.runs)
  })
}

const runFields = new Set<string>(['from', 'to', ...inlineKeys])

export function validBoardLink(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > 4096 || !/^https?:\/\//i.test(value)
    || /[\u0000-\u0020\u007f\\]/.test(value)) return false
  try {
    const link = new URL(value)
    return !!link.hostname && !link.username && !link.password
  } catch { return false }
}

function validTextLayout({ vertical, textAngle, highlight }: Pick<CanvasNode, 'vertical' | 'textAngle' | 'highlight'>) {
  return (vertical === undefined || ['top', 'middle', 'bottom'].includes(vertical))
    && (textAngle === undefined || [0, 90, 180, 270].includes(textAngle))
    && (highlight === 'transparent' || color(highlight))
}

function validRichText(node: CanvasNode) {
  const { runs, vertical, textAngle, highlight } = node
  if (runs === undefined && vertical === undefined && textAngle === undefined && highlight === undefined) return true
  if (node.type !== 'text' || ['pen', 'anchor', 'emoji', 'comment', 'frame'].includes(node.shape ?? '')
    || !validTextLayout(node)) return false
  return node.shape === 'table' ? runs === undefined : validRuns(node.text, runs)
}

function validRuns(value: string | undefined, runs: CanvasNode['runs']) {
  if (runs === undefined) return true
  if (!Array.isArray(runs) || typeof value !== 'string' || !text(value)) return false
  const boundary = (i: number) => !/[\udc00-\udfff]/.test(value.charAt(i))
  let end = 0
  for (const run of runs) {
    if (!run || typeof run !== 'object' || Object.keys(run).some(name => !runFields.has(name))
      || !integer(run.from, end, value.length - 1) || !integer(run.to, run.from + 1, value.length)
      || !boundary(run.from) || !boundary(run.to)
      || (run.size !== undefined && !integer(run.size, 8, 128))
      || (run.highlight !== 'transparent' && !color(run.highlight)) || !color(run.ink)
      || ![run.bold, run.italic, run.underline, run.strike].every(flag)
      || (run.href !== undefined && !validBoardLink(run.href))) return false
    end = run.to
  }
  return true
}

const localIcons = new Set(Object.values(symbols).flat())
function validMedia(media: CanvasNode['mindMedia'], dir: string, validName: (part: string) => boolean) {
  if (!media || typeof media !== 'object' || !flag(media.flipX) || !flag(media.flipY)) return false
  const keys = Object.keys(media).filter(key => key !== 'flipX' && key !== 'flipY')
  if (media.kind === 'icon') {
    const { color: ink, symbol, size, position } = media
    if (typeof symbol !== 'string' || keys.some(key => !['kind', 'symbol', 'size', 'position', 'color'].includes(key))
      || !integer(size, 16, 144) || position !== 'left' && position !== 'bottom') return false
    if (symbol.startsWith('iconpark:')) return isMaterial(symbol) && color(ink)
    return ink === undefined && (localIcons.has(symbol) || isProjectSymbol(symbol) || symbol.startsWith('avatar:') && isMaterial(symbol))
  }
  return keys.length === 4 && media.kind === 'image' && typeof media.file === 'string' && media.file.startsWith(dir + '附件/')
    && media.file.split('/').every(validName) && previewType(media.file)?.startsWith('image/')
    && integer(media.width, 16, 512) && integer(media.height, 16, 512)
}

const figures = new Set<string>([...basicShapeIds, ...moreShapeIds])
function validAdjust({ adjust, shape, type, width, height }: CanvasNode) {
  if (adjust === undefined) return true
  if (type !== 'text' || !adjust || typeof adjust !== 'object' || Object.keys(adjust).length !== 2) return false
  const { x, y } = adjust
  if (shape === 'cube') return fraction(x) && fraction(y)
  if (shape === 'trapezoid') return fraction(x) && x <= .375 && y === .25
  return (shape === 'roundCallout' || shape === 'cloudCallout') && Number.isFinite(x) && Number.isFinite(y)
    && Math.abs(x) <= 10_000 && Math.abs(y) <= 10_000 && coordinate(x * width) && coordinate(y * height)
}

function validNode(node: CanvasNode, dir: string, validName: (part: string) => boolean) {
  const { x, y, width, height, shape, align, stroke, points, rows, cols, angle, group, list, crop, layout, replies } = node
  if (!integer(x, -10_000_000, 10_000_000) || !integer(y, -10_000_000, 10_000_000)
    || !integer(width, 1, 10_000) || !integer(height, 1, 10_000)
    || (stroke !== undefined && !integer(stroke, 0, shape === 'pen' ? 64 : 16))
    || (align !== undefined && !['left', 'center', 'right'].includes(align))
    || (angle !== undefined && (!Number.isFinite(angle) || Math.abs(angle) > 360))
    || (group !== undefined && !identifier(group)) || (list !== undefined && !['number', 'bullet', 'quote'].includes(list))
    || ![node.underline, node.strike, node.flipX, node.flipY, node.highlighter, node.collapsed, node.resolved].every(flag)) return false

  if (!validRichText(node) || !validAdjust(node)) return false
  if (node.material !== undefined && (node.type !== 'text' || shape !== 'emoji' || !isMaterial(node.material))) return false
  if (node.figureVersion !== undefined || node.customFill !== undefined) {
    if (node.type !== 'text' || !shape || !figures.has(shape) || node.figureVersion !== undefined && node.figureVersion !== 1
      || node.customFill !== undefined && node.customFill !== true) return false
  }
  if (shape === 'pen') {
    if (!Array.isArray(points) || !points.length || !points.every(p => Array.isArray(p) && p.length === 2
      && p.every(fraction))) return false
  } else if (points !== undefined || node.highlighter !== undefined) return false
  if (shape === 'mind') {
    if (node.mindShape !== undefined && !['round', 'capsule', 'text'].includes(node.mindShape)) return false
    if (node.mindMedia !== undefined && !validMedia(node.mindMedia, dir, validName)) return false
    if ((node.description !== undefined && !text(node.description)) || !validRuns(node.description, node.descriptionRuns)) return false
    if (layout !== undefined && !['mind', 'tree', 'timeline', ...mindLayouts].includes(layout)) return false
    if (node.mindLine !== undefined && !mindLines.includes(node.mindLine)) return false
  } else if ([layout, node.mindLine, node.collapsed, node.description, node.descriptionRuns, node.mindShape, node.mindMedia]
    .some(value => value !== undefined)) return false
  if ((node.fillOpacity !== undefined && !fraction(node.fillOpacity))
    || (node.strokeOpacity !== undefined && !fraction(node.strokeOpacity)) || !flag(node.autoBorder)) return false
  if (node.autoWidth !== undefined && (shape !== 'text' || !flag(node.autoWidth))) return false
  if (shape === 'sticky') {
    const { signature } = node
    if (!flag(node.autoSize) || (signature !== undefined && (!text(signature) || !signature.trim()
      || signature.length > 128 || /[\r\n]/.test(signature)))) return false
  } else if (node.signature !== undefined || node.autoSize !== undefined) return false
  if (shape === 'comment') {
    if (replies !== undefined && (!Array.isArray(replies) || !replies.every(text))) return false
  } else if (replies !== undefined || node.resolved !== undefined) return false
  if (shape !== 'table' && [rows, cols, node.headerRow, node.merges, node.swimlane, node.singleLaneTitle, node.tableTitle, node.rowHeights, node.colWidths, node.cellStyles]
    .some(value => value !== undefined)) return false
  if (node.squareCorners !== undefined && (shape !== 'frame' || !flag(node.squareCorners))) return false
  if (node.type === 'file') {
    return shape === undefined && !('text' in node) && typeof node.file === 'string'
      && node.file.startsWith(dir) && node.file.split('/').every(validName)
      && (node.svgPreview === undefined || (node.svgPreview === true && extension(node.file) === 'svg'))
      && (node.diagram === undefined || (extension(node.file) === 'png' && validDiagram(node.diagram)))
      && (node.cropAngle === undefined || (crop !== undefined && integer(node.cropAngle, -180, 180)))
      && (node.cropMode === undefined || (crop !== undefined && cropModes.includes(node.cropMode)))
      && (crop === undefined || ((node.svgPreview || !!previewType(node.file)?.startsWith('image/')) && validCrop(crop)))
  }
  if (node.type !== 'text' || 'file' in node || crop !== undefined || node.cropMode !== undefined || node.cropAngle !== undefined
    || node.diagram !== undefined || node.svgPreview !== undefined || !text(node.text)) return false
  if (shape === 'anchor') return width === 1 && height === 1
  if (shape === 'table') {
    if (!integer(rows, 1, 24) || !integer(cols, 1, 24) || !flag(node.headerRow)
      || (node.tableTitle !== undefined && (!text(node.tableTitle) || /[\r\n]/.test(node.tableTitle) || node.tableTitle.length > 512))
      || (node.swimlane !== undefined && !['horizontal', 'vertical'].includes(node.swimlane))
      || (node.singleLaneTitle !== undefined && (node.singleLaneTitle !== true
        || !!node.merges?.['0,0'] || !(node.swimlane === 'horizontal' && rows === 1 && cols >= 2 || node.swimlane === 'vertical' && cols === 1 && rows >= 2)))
      || !validMerges(node.merges, rows, cols)
      || !validTracks(node.rowHeights, rows) || !validTracks(node.colWidths, cols)) return false
    const cells = node.text.split(/\r\n?|\n/, rows + 1).map(row => row.split('\t', cols + 1))
    return cells.length <= rows && cells.every(row => row.length <= cols)
      && validTableStyles(node.cellStyles, rows, cols, cells)
  }
  return shape === undefined || shapes.has(shape)
}

// 只读写带版本标记的画板。拒绝未支持的字段，避免下一次保存覆盖其他工具的内容。
// 服务端传入库的文件名校验规则，额外排除设备名、回收站等保留路径。
export function readCanvas(value: unknown, home: string, validName = pathPart): CanvasDocument {
  const doc = value as CanvasDocument
  const invalid = new Error('同名画板不属于当前项目或包含暂不支持的内容，已保留原件。')
  if (doc?.spaceBoard !== 1 || !Array.isArray(doc.nodes) || !Array.isArray(doc.edges)
    || Object.keys(doc).length !== 3) throw invalid

  const ids = new Set<string>()
  const dir = home.slice(0, home.lastIndexOf('/') + 1)
  const check = (item: CanvasNode | CanvasEdge, fields: Set<string>) => {
    if (!identifier(item?.id) || ids.has(item.id) || Object.keys(item).some(key => !fields.has(key))
      || !color(item.color) || !color(item.ink) || (item.fill !== 'transparent' && !color(item.fill))
      || ![item.locked, item.bold, item.italic].every(flag)
      || (item.dash !== undefined && !['solid', 'dashed', 'dotted'].includes(item.dash))
      || (item.opacity !== undefined && !fraction(item.opacity))
      || (item.size !== undefined && !integer(item.size, 8, 128))) throw invalid
    ids.add(item.id)
  }
  for (const node of doc.nodes) {
    check(node, nodeFields)
    if (!validNode(node, dir, validName)) throw invalid
  }
  const nodes = new Set(ids)
  for (const { linkTo, id } of doc.nodes) {
    if (linkTo !== undefined && (linkTo === id || !nodes.has(linkTo))) throw invalid
  }
  for (const edge of doc.edges) {
    check(edge, edgeFields)
    const { stroke, control } = edge
    if (!nodes.has(edge.fromNode) || !nodes.has(edge.toNode) || edge.fromNode === edge.toNode
      || (edge.label !== undefined && !text(edge.label)) || !validRuns(edge.label, edge.runs)
      || (edge.labelAt !== undefined && !fraction(edge.labelAt))
      || (edge.labelOffset !== undefined && (!Number.isFinite(edge.labelOffset) || Math.abs(edge.labelOffset) > 200))
      || (edge.align !== undefined && !['left', 'center', 'right'].includes(edge.align))
      || ![edge.labelAlong, edge.underline, edge.strike].every(flag)
      || (edge.href !== undefined && !validBoardLink(edge.href))
      || (edge.line !== undefined && !lineTypes.includes(edge.line))
      || !flag(edge.jump) || (edge.gap !== undefined && !integer(edge.gap, 0, 16))
      || !flag(edge.mind) || (stroke !== undefined && !integer(stroke, 1, 16))
      || (control !== undefined && (!control || Object.keys(control).length !== 2
        || !coordinate(control.x) || !coordinate(control.y)))
      || [edge.fromSide, edge.toSide].some(s => s !== undefined && !['top', 'right', 'bottom', 'left'].includes(s))
      || [edge.fromEnd, edge.toEnd].some(e => e !== undefined && !lineEnds.includes(e))) throw invalid
  }
  return doc
}
