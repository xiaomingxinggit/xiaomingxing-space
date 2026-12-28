import { inlineKeys, tableStyleKeys, type CanvasNode, type InlineStyle, type Point, type TableCellStyle, type TextRange } from '../../shared/board-types'
import { validBoardLink } from '../../shared/canvas-format'
import { clamp, createNode, direction, tableBox, tableCell, tableCells, tableLayout, type TextNode } from './boardModel'
import type { StylePatch } from './boardShortcuts'
import { displayText, nodeStyle } from './drawing'
import { mergeIndex, ownerId, swimlaneAxis, tableSelection, trackRange, type Axis } from './tableSelection'
import { pastedMerges, setTableCell, withMerges, writeRows, type Merges } from './tableMerges'
import { cellDrawing, cellParts, pastedStyle, setCellRuns, visibleText, withCellStyles } from './tableText'
import { changeRuns, clearRuns, remapRuns } from './textRuns'

export { nextTableCell, selectTableAxis, selectTableCell, swimlaneAxis, tableSelection } from './tableSelection'
export { canMergeTable, canSplitTable, mergeTable, setTableCell, splitTable, tableCellText } from './tableMerges'
export { tableCellNode, tableTextNode } from './tableText'

const limit = 24
const tooLarge = () => new RangeError('画板表格最多支持 24 行、24 列，请分块粘贴。')

export function tableSelectionText(node: CanvasNode, cell: string) {
  const { ids, rows, cols } = tableSelection(node, cell)
  if (!ids.size) return ''
  const raw = tableCells(node)
  const cells = rows.map(r => cols.map(c => ids.has(r + ',' + c) ? visibleText(node, raw, r, c) : ''))
  const [height, width] = node.merges?.[rows[0] + ',' + cols[0]] ?? [1, 1]
  if (ids.size === height * width && ids.has(rows[0] + ',' + cols[0])) return cells[0][0]
  // 单列末尾的空值需要显式写成 ""，否则剪贴板会把最后的换行识别为行结束符。
  const quote = (v: string) => v.startsWith('"') || (!v && cols.length === 1) ? '"' + v.replaceAll('"', '""') + '"' : v
  return writeRows(cells.map(row => row.map(quote)))
}

export function tableDrawing(node: CanvasNode) {
  const style = nodeStyle(node)
  const layout = tableLayout(node)
  const raw = tableCells(node)
  const cells = raw.flatMap((row, r) => row.flatMap((_, c) => {
    const id = r + ',' + c
    if (ownerId(node, id) !== id) return []
    const [rowSpan, colSpan] = node.merges?.[id] ?? [1, 1]
    const item = cellDrawing(node, raw, r, c, style)
    return { id, r, c, rowSpan, colSpan, text: displayText(item.textNode.text, item.textNode.list),
      box: tableBox(layout, r, c, rowSpan, colSpan), ...item }
  }))
  return { layout, cells, style }
}

export function formatTable(node: TextNode, cell: string | undefined, patch: StylePatch): TextNode
export function formatTable(node: CanvasNode, cell: string | undefined, patch: StylePatch): CanvasNode
export function formatTable(node: CanvasNode, cell: string | undefined, patch: StylePatch): CanvasNode {
  if (node.shape !== 'table' || node.locked) return node
  const selected = cell !== undefined ? tableSelection(node, cell).ids : undefined
  if (selected && !selected.size) return node
  const keys = tableStyleKeys.filter(key => key in patch)
  const common = (['color', 'stroke', 'dash', 'opacity', 'strokeOpacity', 'autoBorder'] as const).filter(key => key in patch)
  if (!keys.length && !common.length) return node
  const next = { ...node }
  for (const key of common) Object.assign(next, { [key]: patch[key] })
  if (patch.stroke !== undefined) next.stroke = clamp(patch.stroke, 0, 16)
  if (!keys.length) return next
  const styles = { ...node.cellStyles }
  if (selected) {
    const title = swimlaneAxis(node) && selected.has('0,0')
      ? new Set(cellParts(node, tableCells(node), 0, 0).map(p => p.id)) : undefined
    for (const id of selected) {
      if (title && id !== '0,0' && ownerId(node, id) === '0,0' && !title.has(id)) continue
      const style: TableCellStyle = { ...styles[id] }
      for (const key of keys) {
        if (patch[key] !== undefined) Object.assign(style, { [key]: patch[key] })
        else if (key === 'list' && node.list) style.list = 'none'
        else delete style[key]
      }
      setCellRuns(styles, id, clearRuns(style.runs, keys), style)
    }
  } else {
    // 整表设置某项时清除对应的局部覆盖，不改其他单格属性。
    for (const key of keys) Object.assign(next, { [key]: patch[key] })
    for (const id in styles) {
      const style = { ...styles[id] }
      for (const key of keys) delete style[key]
      setCellRuns(styles, id, clearRuns(style.runs, keys), style)
    }
  }
  return withCellStyles(next, styles)
}

type TextPatch = StylePatch & Pick<InlineStyle, 'href'>

export function formatTableText(node: TextNode, cell: string | undefined, range: TextRange | undefined, patch: TextPatch): TextNode
export function formatTableText(node: CanvasNode, cell: string | undefined, range: TextRange | undefined, patch: TextPatch): CanvasNode
export function formatTableText(node: CanvasNode, cell: string | undefined, range: TextRange | undefined, patch: TextPatch): CanvasNode {
  if (node.locked || node.shape !== 'table' || node.type !== 'text') return node
  if (patch.href !== undefined && !validBoardLink(patch.href)) return node
  if (!cell || (!range && !('href' in patch)) || !inlineKeys.some(key => key in patch)) return formatTable(node, cell, patch)
  const pos = tableCell(node, cell)
  if (!pos) return node
  const parts = cellParts(node, tableCells(node), ...pos)
  const text = parts.map(p => p.text).join(' ')
  const boundary = (i: number) => Number.isInteger(i) && i >= 0 && i <= text.length && !/[\udc00-\udfff]/.test(text.charAt(i))
  if (range && (!boundary(range.from) || !boundary(range.to) || range.from > range.to)) return node
  const selected = range && range.from !== range.to ? range : { from: 0, to: text.length }
  const partial = selected.from > 0 || selected.to < text.length
  const whole = { ...patch }, local: InlineStyle = {}
  // 整段字形可由格样式表达。链接即使覆盖整段也只写入文字区间。
  for (const key of inlineKeys) {
    if (key in patch && (partial || key === 'href')) {
      Object.assign(local, { [key]: patch[key] })
      delete whole[key]
    }
  }
  const next = formatTable(node, cell, whole)
  if (!Object.keys(local).length) return next
  const styles = { ...next.cellStyles }
  let changed = false
  for (const part of parts) {
    const from = Math.max(0, selected.from - part.from)
    const to = Math.min(part.text.length, selected.to - part.from)
    if (from >= to) continue
    setCellRuns(styles, part.id, changeRuns(styles[part.id]?.runs, { from, to }, local))
    changed = true
  }
  return changed ? withCellStyles(next, styles) : next
}

function tracks(node: CanvasNode, axis: Axis) {
  const stops = tableLayout(node)[axis === 'col' ? 'x' : 'y']
  // 整表缩小后再次扩容，仍保留可表示的正数比例。
  return stops.slice(1).map((value, i) => Math.max(1e-8, value - stops[i]))
}

const pixelSize = (value: number) => clamp(Math.round(value), 1, 10_000)

function dimensions(axis: Axis, lengths: number[]) {
  const size = pixelSize(lengths.reduce((sum, value) => sum + value, 0))
  const values = lengths.every(value => Math.abs(value - lengths[0]) < 1e-8) ? undefined : lengths
  return axis === 'col' ? { width: size, colWidths: values } : { height: size, rowHeights: values }
}

// 让新表的局部原点落在原表的指定位置，旋转、翻转后也保持对齐。
function anchored<T extends CanvasNode>(node: CanvasNode, next: T, left = 0, top = 0): T {
  const dw = (next.width - node.width) / 2, dh = (next.height - node.height) / 2
  const right = direction(node, 'right'), bottom = direction(node, 'bottom')
  const x = Math.round(node.x - dw + right.x * (dw + left) + bottom.x * (dh + top))
  const y = Math.round(node.y - dh + right.y * (dw + left) + bottom.y * (dh + top))
  return { ...next, x: clamp(x, -10_000_000, 10_000_000), y: clamp(y, -10_000_000, 10_000_000) }
}

const indices = (count: number) => Array.from({ length: count }, (_, i) => i)

// 共用标题独立于泳道顺序。缩减前只压缩标题下没有内容和样式的空位，装不下就保留原表。
function titleSlots(node: CanvasNode, cells: string[][], lane: Axis, count: number) {
  const old = lane === 'col' ? node.cols! : node.rows!
  const slots = indices(old)
  if (count >= old) return slots
  const occupied = slots.filter(i => {
    const [r, c] = lane === 'col' ? [0, i] : [i, 0]
    return !i || cells[r][c] || node.cellStyles?.[r + ',' + c]
  })
  if (occupied.length > count) return
  return occupied.at(-1)! < count ? slots : occupied
}

function titleSpan(lane: Axis, count: number): [number, number] {
  return lane === 'col' ? [1, count] : [count, 1]
}

// 每条新行列都记录其旧索引，-1 表示插入的空行列。文字、局部格式和合并跨度使用同一映射。
function projectTable<T extends CanvasNode>(node: T, rows: number[], cols: number[], selected?: Set<string>, lane?: Axis): T {
  const cells = tableCells(node), styles: Record<string, TableCellStyle> = {}, merges: Merges = {}
  const count = lane === 'row' ? rows.length : cols.length
  const slots = lane && titleSlots(node, cells, lane, count)
  if (lane && !slots) return node
  const text = writeRows(rows.map((row, y) => cols.map((col, x) => {
    const r = lane === 'row' && x === 0 ? slots![y] ?? -1 : row
    const c = lane === 'col' && y === 0 ? slots![x] ?? -1 : col
    if (r < 0 || c < 0) return (lane === 'row' && x === 1) || (lane === 'col' && y === 1) ? '泳道' : ''
    const id = r + ',' + c
    if (selected && !selected.has(id)) return ''
    const style = node.cellStyles?.[id]
    if (style) styles[y + ',' + x] = style
    return cells[r][c]
  })))
  for (const { top, left, bottom, right } of mergeIndex(node).regions) {
    if (lane && top === 0 && left === 0) continue
    if (selected && !selected.has(top + ',' + left)) continue
    const inRows = (r: number) => r >= top && r <= bottom
    const inCols = (c: number) => c >= left && c <= right
    const y = rows.findIndex(inRows), x = cols.findIndex(inCols)
    if (x < 0 || y < 0) continue
    const h = rows.findLastIndex(inRows) - y + 1, w = cols.findLastIndex(inCols) - x + 1
    if (h * w > 1) merges[y + ',' + x] = [h, w]
  }
  if (lane && count > 1) merges['0,0'] = titleSpan(lane, count)
  const next = { ...node, rows: rows.length, cols: cols.length, text }
  if (lane && count === 1) next.singleLaneTitle = true
  else if (rows[0] !== 0 || cols[0] !== 0 || (selected && !selected.has('0,0'))) delete next.singleLaneTitle
  if (Object.keys(styles).length) next.cellStyles = styles
  else delete next.cellStyles
  return withMerges(next, merges)
}

function projectAxis<T extends CanvasNode>(node: T, axis: Axis, order: number[]) {
  const lane = swimlaneAxis(node) === axis ? axis : undefined
  const rows = axis === 'row' ? order : indices(node.rows!)
  const cols = axis === 'col' ? order : indices(node.cols!)
  return projectTable(node, rows, cols, undefined, lane)
}

// 图片和画板内的复制保留原始格值，非连续选区移除空行列，选区的孔洞不泄露未选中的内容。
export function sliceTable(node: CanvasNode, cell?: string): CanvasNode {
  const { ids, rows, cols } = tableSelection(node, cell)
  if (!ids.size || node.type !== 'text') return node
  if (ids.size === node.rows! * node.cols!) {
    if (!node.tableTitle) return node
    const next = { ...node }
    delete next.tableTitle
    return next
  }
  const top = rows[0], left = cols[0]
  const { x, y } = tableLayout(node)
  const total = (tracks: number[], stops: number[]) => pixelSize(tracks.reduce((sum, i) => sum + (stops[i + 1] - stops[i]), 0))
  const next = projectTable(node, rows, cols, ids)
  next.width = total(cols, x)
  next.height = total(rows, y)
  if (node.colWidths) next.colWidths = cols.map(i => node.colWidths![i])
  if (node.rowHeights) next.rowHeights = rows.map(i => node.rowHeights![i])
  delete next.tableTitle
  if (node.headerRow && top > 0) {
    next.headerRow = false
    // 有表头时正文默认左对齐，丢掉表头后需显式保留这个默认值。
    next.align ??= 'left'
  }
  return anchored(node, next, x[left], y[top])
}

// 仅驻留在画板内剪贴板。用符号区分未选中的孔洞与用户选中的空格，不把掩码写入文件。
const holes = Symbol('table-selection-holes')
type TableSlice = CanvasNode & { [holes]?: Set<string> }

export function copyTableSlice(node: CanvasNode, cell: string): TableSlice | undefined {
  const { ids, rows, cols } = tableSelection(node, cell)
  if (!ids.size) return
  const part = sliceTable(node, cell)
  if (ids.size === rows.length * cols.length) return part
  const skip = new Set<string>()
  rows.forEach((r, y) => cols.forEach((c, x) => {
    if (!ids.has(r + ',' + c)) skip.add(y + ',' + x)
  }))
  return { ...part, [holes]: skip }
}

// 复制的单元格单独粘到画板时就是一张新表，与原组合、泳道和引用无关。
export function separateTable(slice: TableSlice): CanvasNode {
  const node = { ...slice }
  delete node[holes]
  delete node.group
  delete node.linkTo
  delete node.locked
  delete node.swimlane
  delete node.singleLaneTitle
  delete node.tableTitle
  return node
}

export function canInsertTable(node: CanvasNode, axis: Axis) {
  const length = axis === 'row' ? node.rows : node.cols
  const size = axis === 'row' ? node.height : node.width
  return node.shape === 'table' && !node.locked && !!length && length < limit && size < 10_000
}

// 拖动内边界只改变相邻两格。最末边界允许单独放大或缩小末行/列。
export function resizeTable<T extends CanvasNode>(node: T, axis: Axis, index: number, delta: number): T {
  if (node.shape !== 'table' || node.locked || !Number.isFinite(delta)) return node
  const sizes = tracks(node, axis)
  if (!Number.isInteger(index) || index < 1 || index > sizes.length) return node
  const min = axis === 'col' ? 32 : 20
  const left = Math.min(0, min - sizes[index - 1])
  const right = index === sizes.length ? 10_000 - (axis === 'col' ? node.width : node.height) : Math.max(0, sizes[index] - min)
  const amount = clamp(Math.round(delta), Math.ceil(left), Math.floor(right))
  if (!amount) return node
  sizes[index - 1] += amount
  if (index < sizes.length) sizes[index] -= amount
  return anchored(node, { ...node, ...dimensions(axis, sizes) })
}

export function changeTable(node: TextNode, axis: Axis, index: number, difference: 1 | -1): TextNode {
  return spliceTable(node, axis, index, difference === 1 ? [] : [index])
}

export function changeTableRange(node: CanvasNode, cell: string | undefined, axis: Axis,
  action: 'before' | 'after' | 'delete'): CanvasNode {
  const selection = tableSelection(node, cell ?? '0,0')
  const selected = axis === 'row' ? selection.rows : selection.cols
  if (!selected.length || node.type !== 'text') return node
  const index = action === 'after' ? selected.at(-1)! + 1 : selected[0]
  return spliceTable(node, axis, index, action === 'delete' ? selected : [])
}

// 批量删除只重排、定位一次，避免逐行取整造成偏移。
function spliceTable(node: TextNode, axis: Axis, index: number, remove: number[]): TextNode {
  if (node.shape !== 'table' || node.locked || !node.rows || !node.cols) return node
  const length = axis === 'row' ? node.rows : node.cols
  if (!Number.isInteger(index) || index < 0 || index > length) return node
  if (remove.length ? remove.length >= length || index >= length : !canInsertTable(node, axis)) return node
  const sizes = tracks(node, axis)
  const space = 10_000 - (axis === 'row' ? node.height : node.width)
  const order = indices(length).filter(i => !remove.includes(i))
  if (!remove.length) order.splice(index, 0, -1)
  const added = Math.min(space, sizes[Math.max(0, index - 1)])
  const dimensionsAfter = dimensions(axis, order.map(i => i === -1 ? added : sizes[i]))
  const next = projectAxis(node, axis, order)
  return next === node ? node : anchored(node, { ...next, ...dimensionsAfter })
}

export function distributeTable<T extends CanvasNode>(node: T, cell: string | undefined, axis: Axis): T {
  const key = axis === 'row' ? 'rowHeights' : 'colWidths'
  const sizes = node[key]?.slice()
  if (!sizes || node.locked || node.shape !== 'table') return node
  const selection = tableSelection(node, cell)
  const selected = axis === 'row' ? selection.rows : selection.cols
  if (selected.length < 2 || selected.every(i => sizes[i] === sizes[selected[0]])) return node
  const average = selected.reduce((sum, i) => sum + sizes[i], 0) / selected.length
  for (const i of selected) sizes[i] = average
  return { ...node, [key]: sizes.every(size => size === average) ? undefined : sizes }
}

// before 是原表上的分隔线索引，order 把新位置映射回原来的行列。
export function reorderTable<T extends CanvasNode>(node: T, cell: string | undefined, axis: Axis, before: number) {
  const row = axis === 'row'
  const all = indices((row ? node.rows : node.cols) ?? 0)
  const unchanged = { node, cell: cell ?? '', order: all }
  if (node.locked || node.type !== 'text' || !Number.isInteger(before) || before < 0 || before > all.length) return unchanged
  const selection = tableSelection(node, cell)
  const selected = row ? selection.rows : selection.cols
  if (!selected.length) return unchanged
  const order = all.filter(i => !selected.includes(i))
  const start = order.filter(i => i < before).length
  order.splice(start, 0, ...selected)
  if (order.every((value, i) => value === i)) return unchanged
  const lane = swimlaneAxis(node)
  // 合并块内部的行列必须仍相邻且原序，包含把别的行列插到它中间的情况。
  for (const region of mergeIndex(node).regions) {
    if (lane === axis && region.top === 0 && region.left === 0) continue
    const first = row ? region.top : region.left, last = row ? region.bottom : region.right
    const at = order.indexOf(first)
    for (let i = first + 1; i <= last; i++) if (order[at + i - first] !== i) return unchanged
  }
  const next = projectAxis(node, axis, order)
  const key = row ? 'rowHeights' : 'colWidths'
  const sizes = node[key]
  if (sizes) next[key] = order.map(i => sizes[i])
  return { node: next, cell: trackRange(next, axis, start, start + selected.length - 1), order }
}

// 只读剪贴板纯文本。识别表格软件的双引号及换行，不解析 HTML 或执行公式。
function readRows(text: string) {
  const rows: string[][] = [[]]
  const raw = text.replace(/\r\n?/g, '\n').replace(/\n$/, '')
  let field = '', quoted = false
  for (let i = 0; i <= raw.length; i++) {
    const c = raw[i]
    if (quoted && c === '"') {
      if (raw[i + 1] === '"') { field += '"'; i++ }
      else quoted = false
    } else if (quoted) {
      if (c === undefined) return
      field += c === '\t' || c === '\n' ? ' ' : c
    } else if (c === '"' && !field) quoted = true
    else if (c === '\t' || c === '\n' || c === undefined) {
      const row = rows[rows.length - 1]
      row.push(field)
      if (row.length > limit) throw tooLarge()
      field = ''
      if (c === '\n') {
        if (rows.length >= limit) throw tooLarge()
        rows.push([])
      }
    } else field += c
  }
  if (rows.some(row => row.length !== rows[0].length)) return
  return rows
}

function pasteGrid(base: TextNode, input: string[][], selection?: ReturnType<typeof tableSelection>, source?: TableSlice): TextNode {
  const sparse = selection && !selection.rectangular
  if (sparse && (selection.rows.length !== input.length || selection.cols.length !== input[0].length))
    throw new RangeError('粘贴内容的行列数与非连续选区不符，请选择一个起点或相同行列数的区域。')
  const rowMap = sparse ? selection.rows : indices(input.length).map(i => i + (selection?.rows[0] ?? 0))
  const colMap = sparse ? selection.cols : indices(input[0].length).map(i => i + (selection?.cols[0] ?? 0))
  const rows = Math.max(selection ? base.rows! : 0, rowMap.at(-1)! + 1)
  const cols = Math.max(selection ? base.cols! : 0, colMap.at(-1)! + 1)
  if (rows > limit || cols > limit) throw tooLarge()
  const expand = (axis: Axis, count: number) => {
    const lengths = tracks(base, axis)
    if (count === lengths.length) return {}
    const space = 10_000 - (axis === 'col' ? base.width : base.height)
    if (count > lengths.length && !space) throw new RangeError('表格尺寸已达上限，请缩小表格后再粘贴。')
    const added = Math.min(lengths.at(-1)!, space / Math.max(1, count - lengths.length))
    while (lengths.length < count) lengths.push(added)
    return dimensions(axis, lengths.slice(0, count))
  }
  const next = { ...base, ...expand('col', cols), ...expand('row', rows) }
  const cells = tableCells({ ...base, rows, cols })
  const lane = swimlaneAxis(base)
  const old = lane === 'row' ? base.rows! : base.cols!, count = lane === 'row' ? rows : cols
  if (lane) for (let i = old; i < count; i++) {
    if (lane === 'row') cells[i][1] = '泳道'
    else cells[1][i] = '泳道'
  }
  const written = new Set<string>(), styles = { ...base.cellStyles }
  input.forEach((row, y) => row.forEach((value, x) => {
    const r = rowMap[y], c = colMap[x], from = y + ',' + x, id = r + ',' + c
    if (source?.[holes]?.has(from)) return
    if (sparse && !selection.ids.has(id)) {
      if (value || source?.cellStyles?.[from]) throw new RangeError('非连续选区无法放入全部粘贴内容，请选择一个起点。')
      return
    }
    written.add(id)
    if (source) {
      const style = !value && ownerId(source, from) !== from ? source.cellStyles?.[from] : pastedStyle(source, from, base, id)
      if (style) styles[id] = style
      else delete styles[id]
    } else if (styles[id]?.runs) setCellRuns(styles, id, remapRuns(cells[r][c], value, styles[id].runs))
    cells[r][c] = value
  }))
  const merges = pastedMerges(base, written, rowMap, colMap, source)
  if (source && written.has('0,0')) {
    if (source.singleLaneTitle && source.swimlane === base.swimlane) next.singleLaneTitle = true
    else delete next.singleLaneTitle
  }
  if (lane && count > old && (!source || !written.has('0,0'))) {
    if (source && [...written].some(id => lane === 'row' ? id.endsWith(',0') : id.startsWith('0,')))
      throw new RangeError('粘贴范围会拆开泳道的合并标题，请重新选择位置。')
    merges['0,0'] = titleSpan(lane, count)
  }
  const table = withMerges({ ...next, rows, cols, text: writeRows(cells) }, merges)
  if (Object.keys(styles).length) table.cellStyles = styles
  else delete table.cellStyles
  return selection ? anchored(base, table) : table
}

export function pasteTableSlice(target: TextNode, cell: string, source: TableSlice | undefined): TextNode
export function pasteTableSlice(target: CanvasNode, cell: string, source: TableSlice | undefined): CanvasNode
export function pasteTableSlice(target: CanvasNode, cell: string, source: TableSlice | undefined): CanvasNode {
  if (target.locked || target.type !== 'text' || source?.type !== 'text' || source.shape !== 'table' || !source.rows || !source.cols) return target
  const selection = tableSelection(target, cell)
  if (!selection.ids.size) return target
  if (source.rows > limit || source.cols > limit) throw tooLarge()
  if (source.rows > 1 || source.cols > 1) return pasteGrid(target, tableCells(source), selection, source)
  return setTableCell(target, cell, source.text, source)
}

export function pasteTable(text: string, at: Point, target?: CanvasNode, cell?: string): TextNode | undefined {
  const current = target?.type === 'text' && target.shape === 'table' && !target.locked ? target : undefined
  const selection = current && cell ? tableSelection(current, cell) : undefined
  if (target?.shape === 'table' && cell !== undefined && !selection?.ids.size) return
  if (!text.includes('\t') && !(selection && /[\n\r]/.test(text))) return
  const input = readRows(text)
  if (!input || (input[0].length === 1 && (!selection || input.length === 1))) return
  if (current && selection) return pasteGrid(current, input, selection)
  const table = pasteGrid(createNode('table', at), input)
  return { ...table, x: Math.round(at.x - table.width / 2), y: Math.round(at.y - table.height / 2) }
}
