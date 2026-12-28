import type { CanvasNode } from '../../shared/board-types'

export type Axis = 'row' | 'col'
export type Region = { top: number; left: number; bottom: number; right: number }
type Range = Region & { row: number; col: number }

// 泳道归属与共用标题分开判断。旧的自定义泳道或已拆掉标题的泳道仍按普通网格操作。
export function swimlaneAxis(node: CanvasNode): Axis | undefined {
  if (node.shape !== 'table' || !node.swimlane || !node.rows || !node.cols) return
  const vertical = node.swimlane === 'vertical'
  if ((vertical ? node.rows : node.cols) < 2) return
  const lanes = vertical ? node.cols : node.rows
  const span = node.merges?.['0,0']
  // 单条泳道无法保存 1 × 1 合并，单独记录标题，不从文字或底色推测。
  if (lanes === 1) {
    if (span || !node.singleLaneTitle) return
  } else if (!span || span[0] !== (vertical ? 1 : lanes) || span[1] !== (vertical ? lanes : 1)) return
  return vertical ? 'col' : 'row'
}

export function eachCell(region: Region, apply: (row: number, col: number) => void) {
  for (let row = region.top; row <= region.bottom; row++) {
    for (let col = region.left; col <= region.right; col++) apply(row, col)
  }
}

// 合并记录和节点一样按不可变数据更新，拖选和绘制可复用同一份命中索引。
type Index = { regions: Region[]; owners: Map<string, Region> }
const cache = new WeakMap<NonNullable<CanvasNode['merges']>, Index>()
const empty: Index = { regions: [], owners: new Map() }

export function mergeIndex(node: CanvasNode): Index {
  if (!node.merges) return empty
  const known = cache.get(node.merges)
  if (known) return known
  const regions: Region[] = [], owners = new Map<string, Region>()
  for (const [id, [height, width]] of Object.entries(node.merges)) {
    const [top, left] = id.split(',').map(Number)
    const region = { top, left, bottom: top + height - 1, right: left + width - 1 }
    regions.push(region)
    eachCell(region, (r, c) => owners.set(r + ',' + c, region))
  }
  const index = { regions, owners }
  cache.set(node.merges, index)
  return index
}

export function ownerId(node: CanvasNode, id: string) {
  const region = mergeIndex(node).owners.get(id)
  return region ? region.top + ',' + region.left : id
}

function extend(range: Region, other: Region) {
  range.top = Math.min(range.top, other.top)
  range.left = Math.min(range.left, other.left)
  range.bottom = Math.max(range.bottom, other.bottom)
  range.right = Math.max(range.right, other.right)
}

// 一个矩形碰到合并格时，扩展出的部分也可能碰到另一个合并格。
function expand(range: Range, { regions, owners }: Index) {
  const anchor = owners.get(range.row + ',' + range.col)
  if (anchor) { range.row = anchor.top; range.col = anchor.left }
  if (range.top === range.bottom && range.left === range.right) {
    if (anchor) extend(range, anchor)
    return
  }
  let changed
  do {
    changed = false
    for (const region of regions) {
      if (region.bottom < range.top || region.right < range.left || region.top > range.bottom || region.left > range.right) continue
      if (region.top >= range.top && region.left >= range.left && region.bottom <= range.bottom && region.right <= range.right) continue
      extend(range, region)
      changed = true
    }
  } while (changed)
}

function ranges(node: CanvasNode, cell?: string) {
  const result: Range[] = []
  if (!cell || node.shape !== 'table' || !node.rows || !node.cols) return result
  for (const part of cell.split(';')) {
    if (!/^\d{1,2},\d{1,2}(:\d{1,2},\d{1,2})?$/.test(part)) return []
    const [row, col, r = row, c = col] = part.split(/[,:]/).map(Number)
    const bottom = Math.max(row, r), right = Math.max(col, c)
    if (bottom >= node.rows || right >= node.cols) return []
    const range = { row, col, top: Math.min(row, r), left: Math.min(col, c), bottom, right }
    if (node.merges) expand(range, mergeIndex(node))
    result.push(range)
  }
  return result
}

// 旧接口保留选区外框，最后一个选区的起点是当前活动格。写入时用 tableSelection 排除间隙。
export function tableRange(node: CanvasNode, cell?: string) {
  const parts = ranges(node, cell)
  const result = parts.pop()
  if (result) for (const part of parts) extend(result, part)
  return result
}

export function tableCell(node: CanvasNode, cell?: string) {
  const range = tableRange(node, cell)
  if (range) return [range.row, range.col] as const
}

export function tableSelection(node: CanvasNode, cell?: string) {
  const ids = new Set<string>()
  const rowCounts = Array<number>(node.rows ?? 0).fill(0), colCounts = Array<number>(node.cols ?? 0).fill(0)
  for (const part of ranges(node, cell)) {
    eachCell(part, (r, c) => {
      const id = r + ',' + c
      if (ids.has(id)) return
      ids.add(id)
      rowCounts[r]++
      colCounts[c]++
    })
  }
  const selected = (counts: number[]) => counts.flatMap((count, i) => count ? [i] : [])
  const rows = selected(rowCounts), cols = selected(colCounts)
  const extent = (a: number[]) => a.length ? a.at(-1)! - a[0] + 1 : 0
  const lane = swimlaneAxis(node)
  return {
    ids, rows, cols,
    fullRows: rows.filter(r => rowCounts[r] + (lane === 'row' && !ids.has(r + ',0') ? 1 : 0) === node.cols),
    fullCols: cols.filter(c => colCounts[c] + (lane === 'col' && !ids.has('0,' + c) ? 1 : 0) === node.rows),
    rectangular: !!ids.size && ids.size === extent(rows) * extent(cols),
  }
}

const span = (first: string, last: string) => first === last ? first : first + ':' + last
// 保留 Shift 扩选落在合并格内的实际行列，以便反向移动时沿原路收缩。
const extendedSpan = (node: CanvasNode, first: string, last: string) =>
  first === ownerId(node, last) ? first : span(first, last)

export function trackRange(node: CanvasNode, axis: Axis, start: number, end = start) {
  const first = swimlaneAxis(node) === axis ? 1 : 0
  return axis === 'row' ? span(start + ',' + first, end + ',' + (node.cols! - 1))
    : span(first + ',' + start, (node.rows! - 1) + ',' + end)
}

function toggle(node: CanvasNode, previous: string, target: string) {
  const selected = tableSelection(node, previous)
  const part = tableSelection(node, target)
  if (![...part.ids].every(id => selected.ids.has(id))) return previous + ';' + target
  for (const id of part.ids) selected.ids.delete(id)
  // 撤掉单独加选的区域时，原区域的起点及反向框选方向仍用于后续 Shift 操作。
  const kept = previous.split(';').filter(section => section !== target).join(';')
  if (kept !== previous && tableSelection(node, kept).ids.size === selected.ids.size) return kept
  // 反选可能让一个矩形出现孔洞，只保留未取消的独立格，避免重新框进被取消的区域。
  const rest = [...selected.ids].filter(id => ownerId(node, id) === id).join(';')
  if (!rest.includes(';')) return rest
  const { top, left, bottom, right } = tableRange(node, rest)!
  return selected.ids.size === (bottom - top + 1) * (right - left + 1)
    ? span(top + ',' + left, bottom + ',' + right) : rest
}

export function selectTableCell(node: CanvasNode, previous: string | undefined, target: string, shift = false, ctrl = false) {
  const hit = tableCell(node, target)
  if (!hit) return previous ?? ''
  const origin = tableCell(node, previous)
  const end = target.split(':').at(-1)!
  const selection = shift && origin ? extendedSpan(node, origin.join(','), end) : target.includes(':') ? target : hit.join(',')
  return previous && origin && ctrl ? toggle(node, previous, selection) : selection
}

export function selectTableAxis(node: CanvasNode, previous: string | undefined, axis: Axis, index: number, shift = false, ctrl = false) {
  const origin = tableRange(node, previous)
  const target = trackRange(node, axis, origin && shift ? origin[axis] : index, index)
  if (!tableRange(node, target)) return previous ?? ''
  return previous && origin && ctrl ? toggle(node, previous, target) : target
}

export function nextTableCell(node: CanvasNode, cell: string, key: string, shift = false) {
  const current = tableRange(node, cell)
  if (!current || !node.rows || !node.cols) return cell
  const end = cell.split(/[;:]/).at(-1)!
  const focus = tableRange(node, end)!
  const direction = key.toLowerCase()
  let { row, col } = focus
  if (direction === 'tab') {
    const step = shift ? -1 : 1
    for (let i = row * node.cols + col + step; i >= 0 && i < node.rows * node.cols; i += step) {
      const id = Math.floor(i / node.cols) + ',' + (i % node.cols)
      if (ownerId(node, id) === id) return id
    }
    return cell
  }
  const extend = shift && direction !== 'enter'
  if (extend) [row, col] = end.split(',').map(Number)
  if (direction === 'arrowleft') col = focus.left - 1
  else if (direction === 'arrowright') col = focus.right + 1
  else if (direction === 'arrowup' || (direction === 'enter' && shift)) row = focus.top - 1
  else if (direction === 'arrowdown' || direction === 'enter') row = focus.bottom + 1
  else return cell
  if (row < 0 || col < 0 || row >= node.rows || col >= node.cols) return cell
  const next = row + ',' + col
  return extend ? extendedSpan(node, current.row + ',' + current.col, next) : ownerId(node, next)
}
