import { inlineKeys, tableStyleKeys, type CanvasNode, type InlineStyle, type TableCellStyle, type TextRange, type TextRun } from '../../shared/board-types'
import { tableCell, tableCells, type TextNode } from './boardModel'
import { nodeStyle } from './drawing'
import { eachCell, mergeIndex } from './tableSelection'

type Styles = NonNullable<CanvasNode['cellStyles']>

// 修改一格时只复制它的样式对象，避免清空后留下空样式占用泳道标题的空位。
export function setCellRuns(styles: Styles, id: string, runs: TextRun[] | undefined, style: TableCellStyle = styles[id]) {
  const next = { ...style }
  if (runs?.length) next.runs = runs
  else delete next.runs
  if (Object.keys(next).length) styles[id] = next
  else delete styles[id]
}

export function withCellStyles<T extends CanvasNode>(node: T, styles: Styles): T {
  const next = { ...node }
  if (Object.keys(styles).length) next.cellStyles = styles
  else delete next.cellStyles
  return next
}

export type CellPart = TextRange & { id: string; row: number; col: number; text: string }

// 合并只改变显示。编辑、检索、复制和绘制共享这组不含列表前缀与分隔空格的原文位置。
export function cellParts(node: CanvasNode, cells: string[][], row: number, col: number) {
  const region = mergeIndex(node).owners.get(row + ',' + col)
  const parts: CellPart[] = []
  let from = 0
  function add(r: number, c: number) {
    const text = cells[r][c]
    if (!text) return
    parts.push({ id: r + ',' + c, row: r, col: c, text, from, to: from + text.length })
    from += text.length + 1
  }
  if (!region) add(row, col)
  else if (region.top === row && region.left === col) eachCell(region, add)
  return parts
}

export function visibleText(node: CanvasNode, cells: string[][], row: number, col: number) {
  return node.merges ? cellParts(node, cells, row, col).map(p => p.text).join(' ') : cells[row][col]
}

// 读取原格外观时套用表头默认值。区间仅对本格文字有效，不能投到整张表的原文上。
function cellBase<T extends CanvasNode>(node: T, row: number): T {
  return node.headerRow && row === 0 ? { ...node, fill: '#eff0f1', bold: true, align: 'center' as const }
    : node.headerRow && !node.align ? { ...node, align: 'left' as const } : node
}

function cellAppearance<T extends CanvasNode>(node: T, row: number, col: number): T {
  const base = cellBase(node, row)
  const style = node.cellStyles?.[row + ',' + col]
  if (!style) return base
  const { runs, list, ...appearance } = style
  return { ...base, ...appearance, list: list === 'none' ? undefined : list ?? node.list }
}

export function tableCellNode<T extends CanvasNode>(node: T, cell?: string): T {
  const pos = tableCell(node, cell)
  return pos ? cellAppearance(node, ...pos) : node
}

// 在两张表间复制时补齐不同的默认值。例如目标表全表粗体时，仍保留来源中只有末两个字加粗的效果。
function tableDefaults(node: CanvasNode, id: string): TableCellStyle {
  const style = nodeStyle(cellBase(node, Number.parseInt(id, 10)))
  return {
    ...style, fillOpacity: node.fillOpacity ?? 1, vertical: node.vertical ?? 'middle', textAngle: node.textAngle ?? 0,
    highlight: node.highlight ?? 'transparent', list: node.list ?? 'none',
  }
}

export function pastedStyle(source: CanvasNode, from: string, target: CanvasNode, id: string) {
  const original = tableDefaults(source, from), destination = tableDefaults(target, id)
  const result = { ...source.cellStyles?.[from] }
  for (const key of tableStyleKeys) {
    if (result[key] !== undefined || original[key] === destination[key]) continue
    Object.assign(result, { [key]: original[key] })
  }
  return Object.keys(result).length ? result : undefined
}

// 合并后段落取锚点的设置。其余原格的字形差异仅在显示时补为区间，原有的局部格式优先。
function inlineBase(item: CanvasNode): InlineStyle {
  return { ...nodeStyle(item), highlight: item.highlight ?? 'transparent' }
}

export function projectedRuns(node: CanvasNode, parts: CellPart[], anchor: string,
  base: InlineStyle = inlineBase(cellAppearance(node, parts[0].row, parts[0].col))) {
  const runs: TextRun[] = []
  for (const { id, row, col, from, to } of parts) {
    const defaults: InlineStyle = {}
    if (id !== anchor) {
      const style = inlineBase(cellAppearance(node, row, col))
      for (const key of inlineKeys) {
        if (style[key] !== base[key]) Object.assign(defaults, { [key]: style[key] })
      }
    }
    const differs = Object.keys(defaults).length > 0
    let cursor = from
    for (const run of node.cellStyles?.[id]?.runs ?? []) {
      if (differs && cursor < from + run.from) runs.push({ ...defaults, from: cursor, to: from + run.from })
      runs.push({ ...defaults, ...run, from: from + run.from, to: from + run.to })
      cursor = from + run.to
    }
    if (differs && cursor < to) runs.push({ ...defaults, from: cursor, to })
  }
  return runs.length ? runs : undefined
}

export function cellDrawing(node: CanvasNode, cells: string[][], row: number, col: number, common?: ReturnType<typeof nodeStyle>) {
  const id = row + ',' + col
  const item = cellAppearance(node, row, col)
  const style = item === node && common ? common : nodeStyle(item)
  const { ink, size, bold, italic, underline, strike, align } = style
  const { list, vertical, textAngle, highlight, fillOpacity } = item
  const parts = node.merges?.[id] && cellParts(node, cells, row, col)
  const text = parts ? parts.map(p => p.text).join(' ') : cells[row]?.[col] ?? ''
  const runs = parts ? projectedRuns(node, parts, id, { ...style, highlight: highlight ?? 'transparent' })
    : node.cellStyles?.[id]?.runs
  const textNode: TextNode = {
    id: node.id, type: 'text', shape: 'text', autoWidth: false, text, x: 0, y: 0, width: 1, height: 1,
    ink, size, bold, italic, underline, strike, align, list, vertical, textAngle, highlight, runs,
  }
  return { style, fillOpacity, textNode }
}

export function tableTextNode(node: CanvasNode, cell: string, cells = tableCells(node)): TextNode {
  const [row, col] = tableCell(node, cell) ?? [-1, -1]
  return cellDrawing(node, cells, row, col).textNode
}
