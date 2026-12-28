import type { CanvasNode, TextRange } from '../../shared/board-types'
import { tableCell, tableCells, type TextNode } from './boardModel'
import { eachCell, mergeIndex, ownerId, swimlaneAxis, tableSelection, type Region } from './tableSelection'
import { cellParts, pastedStyle, projectedRuns, setCellRuns, visibleText, withCellStyles, type CellPart } from './tableText'
import { matchesEdit, remapRuns } from './textRuns'
import { boardByteLimit } from './boardPayload'

export { visibleText } from './tableText'

export type Merges = NonNullable<CanvasNode['merges']>

export function canMergeTable(node: CanvasNode, cell?: string) {
  if (node.locked || node.type !== 'text') return false
  const { rectangular, ids, rows, cols } = tableSelection(node, cell)
  if (!rectangular || ids.size < 2) return false
  const size = node.merges?.[rows[0] + ',' + cols[0]]
  return !size || size[0] !== rows.length || size[1] !== cols.length
}

export function canSplitTable(node: CanvasNode, cell?: string) {
  if (node.locked || node.type !== 'text' || !node.merges) return false
  const { ids } = tableSelection(node, cell)
  return Object.keys(node.merges).some(id => ids.has(id))
}

export function withMerges<T extends CanvasNode>(node: T, merges: Merges): T {
  const result = { ...node }
  if (Object.keys(merges).length) result.merges = merges
  else delete result.merges
  if (result.singleLaneTitle && (merges['0,0'] || !swimlaneAxis(result))) delete result.singleLaneTitle
  return result
}

export function mergeTable<T extends CanvasNode>(node: T, cell?: string): T {
  if (!canMergeTable(node, cell)) return node
  const { ids, rows, cols } = tableSelection(node, cell)
  const merges = { ...node.merges }
  for (const id of ids) delete merges[id]
  merges[rows[0] + ',' + cols[0]] = [rows.length, cols.length]
  return withMerges(node, merges)
}

export function splitTable<T extends CanvasNode>(node: T, cell?: string): T {
  if (!canSplitTable(node, cell)) return node
  const merges = { ...node.merges }
  for (const id of tableSelection(node, cell).ids) delete merges[id]
  return withMerges(node, merges)
}

// 纯文本保留目标格式，画板内复制带来源合并。两种都不写入合并格的一部分。
export function pastedMerges(target: CanvasNode, written: Set<string>, rows: number[], cols: number[], source?: CanvasNode) {
  const invalid = () => new RangeError('粘贴范围会拆开合并单元格，请重新选择位置或先拆分。')
  function covered(region: Region, remap: boolean) {
    let count = 0
    eachCell(region, (r, c) => {
      const id = remap ? rows[r] + ',' + cols[c] : r + ',' + c
      if (written.has(id)) count++
    })
    const size = (region.bottom - region.top + 1) * (region.right - region.left + 1)
    if (count && count < size) throw invalid()
    return count > 0
  }
  const merges = { ...target.merges }
  for (const region of mergeIndex(target).regions) {
    if (covered(region, false) && source) delete merges[region.top + ',' + region.left]
  }
  if (source) for (const region of mergeIndex(source).regions) {
    if (!covered(region, true)) continue
    const { top, bottom, left, right } = region
    if (rows[bottom] - rows[top] !== bottom - top || cols[right] - cols[left] !== right - left) throw invalid()
    merges[rows[top] + ',' + cols[left]] = [bottom - top + 1, right - left + 1]
  }
  return merges
}

export function tableCellText(node: CanvasNode, cell: string) {
  const position = tableCell(node, cell)
  return position ? visibleText(node, tableCells(node), ...position) : ''
}

export const writeRows = (cells: string[][]) => cells.map(row => row.join('\t')).join('\n')

// 替换选区连带了格间空格时，只要新文字仍以同一分隔符开头或结尾，就保留相邻原格。
function cellEdit(parts: CellPart[], before: string, next: string, edit?: TextRange): TextRange | undefined {
  if (!edit || !matchesEdit(before, next, edit)) return
  let { from, to } = edit
  const delta = next.length - before.length
  if (from < to && from < to + delta && next[from] === ' ' && parts.some(p => p.to === from)) from++
  if (from < to && from < to + delta && next[to + delta - 1] === ' ' && parts.some(p => p.from === to)) to--
  return { from, to }
}

// 先排除首尾保持原样的格。只有删掉分隔空格或跨格改写的片段才需要合为一格。
function editParts(node: TextNode, cells: string[][], styles: NonNullable<CanvasNode['cellStyles']>,
  parts: CellPart[], next: string, edit?: TextRange) {
  let first = 0, last = parts.length - 1
  const delta = next.length - parts[last].to
  if (edit) {
    while (first < last && parts[first].to < edit.from) first++
    while (last > first && parts[last].from > edit.to) last--
  } else {
    // 允许剩余片段为空。删完一格的文字后，显示时补的分隔符随该格一起消失。
    while (first < last && parts[first].to + 1 <= next.length
      && next.startsWith(parts[first].text + ' ', parts[first].from)) first++
    while (last > first && parts[last].from + delta - 1 >= parts[first].from
      && next.endsWith(' ' + parts[last].text, parts[last].to + delta)) last--
  }
  const start = parts[first].from
  const value = next.slice(start, parts[last].to + delta)
  const affected = parts.slice(first, last + 1)
  // 删除了整个格及其分隔符时，把仍在的文字留在它自己的原格。
  const kept = affected.find(part => part.text === value && (!edit || part.to <= edit.from || part.from >= edit.to))
  // 从首格开头一直删到末格内部时，只剩末格后半段。它的字形仍相对末格计算。
  const suffixOnly = edit && edit.from === start && edit.to + delta === start && edit.to < parts[last].to
  const target = kept ?? (suffixOnly ? parts[last] : parts[first])
  for (const part of affected) {
    if (part === target) continue
    cells[part.row][part.col] = ''
    if (styles[part.id]?.runs) setCellRuns(styles, part.id, undefined)
  }
  if (kept) return
  const single = first === last || suffixOnly
  const before = single ? target.text : affected.map(p => p.text).join(' ')
  const runs = single ? styles[target.id]?.runs : projectedRuns(node,
    affected.map(p => ({ ...p, from: p.from - start, to: p.to - start })), target.id)
  cells[target.row][target.col] = value
  const local = edit && { from: Math.max(0, edit.from - target.from), to: edit.to - target.from }
  if (runs) setCellRuns(styles, target.id, remapRuns(before, value, runs, local))
}

export function setTableCell(node: TextNode, cell: string, value: string, source?: TextNode, edit?: TextRange): TextNode {
  if (node.locked) return node
  const { ids } = tableSelection(node, cell)
  if (!ids.size) return node
  const cells = tableCells(node)
  const next = value.replace(/[\r\n\t]+/g, ' ')
  const targets = [...ids].filter(id => ownerId(node, id) === id)
  // 粘贴单个长值可能在 24 × 24 格中重复，拼接字符串前先按 UTF-8 字节拦截。
  if (targets.length > 1 && new Blob([JSON.stringify([next, source?.cellStyles?.['0,0']])]).size * targets.length > boardByteLimit)
    throw new RangeError('批量填充后将超出画板的 4 MB 上限，未更改内容。')
  const styles = { ...node.cellStyles }
  let changed = false
  for (const id of targets) {
    const [r, c] = id.split(',').map(Number)
    const parts = cellParts(node, cells, r, c)
    if (source) {
      // 带格式的单格粘贴始终整段覆盖，即使文字碰巧与合并后的显示值相同。
      for (const part of parts) {
        cells[part.row][part.col] = ''
        if (styles[part.id]?.runs) setCellRuns(styles, part.id, undefined)
      }
      cells[r][c] = next
      const style = pastedStyle(source, '0,0', node, id)
      if (id === '0,0' && swimlaneAxis(node)) setCellRuns(styles, id, style?.runs, { ...styles[id], ...style })
      else if (style) styles[id] = style
      else delete styles[id]
    } else {
      const before = parts.map(p => p.text).join(' ')
      if (before === next) continue
      if (parts.length) editParts(node, cells, styles, parts, next, cellEdit(parts, before, next, edit))
      else cells[r][c] = next
    }
    changed = true
  }
  return changed ? withCellStyles({ ...node, text: writeRows(cells) }, styles) : node
}
