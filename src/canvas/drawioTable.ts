import type { TableCellStyle } from '../../shared/board-types'
import type { DrawioItem } from './drawioModel'

function cellStyle(item: DrawioItem, inherited: TableCellStyle = {}) {
  const { style } = item, node = item.node!
  const result = { ...inherited }
  if (style.fillColor && style.fillColor !== 'none') result.fill = node.fill
  if (style.fillOpacity) result.fillOpacity = node.fillOpacity
  if (style.align) result.align = node.align
  if (style.verticalAlign) result.vertical = node.vertical
  if (node.textAngle) result.textAngle = node.textAngle
  if (node.runs) result.runs = node.runs
  if (style.fontSize) result.size = node.size
  if (style.fontColor) result.ink = node.ink
  if (style.fontStyle) {
    result.bold = node.bold
    result.italic = node.italic
    result.underline = node.underline
    result.strike = node.strike
  }
  return result
}

const near = (a: number, b: number) => Math.abs(a - b) < 0.5
const boundary = (stops: number[], value: number) => stops.findIndex(n => near(n, value))

// 以所有行的实际边界推断列，首行可能只有一格跨列标题。遇到连线端点、空洞或重叠时保留原图元。
export function mergeTable(table: DrawioItem, terminals: Set<string>) {
  const title = table.cell.text || undefined
  if (!table.node || !table.children.length || table.children.length > 24
    || title && (title.length > 512 || /[\r\n]/.test(title) || table.cell.runs?.length)) return
  const rows = table.children.toSorted((a, b) => a.box.y - b.box.y)
  const top = rows[0].box.y, bottom = table.box.y + table.box.height
  if (!near(top, table.box.y) && (!title || !near(top, table.box.y + Number(table.style.startSize)))) return
  const y = [...rows.map(row => row.box.y), bottom]
  const x = [table.box.x]
  const stops: number[] = []
  for (const [r, row] of rows.entries()) {
    if (!row.node || row.style.shape !== 'tableRow' || row.cell.text || row.cell.pageLink || terminals.has(row.cell.id)
      || !row.box.height || !near(row.box.y + row.box.height, y[r + 1]) || row.children.length > 24) return
    for (const item of row.children) {
      const { box, cell, node } = item
      if (!node || item.children.length || cell.pageLink || terminals.has(cell.id) || !near(box.y, y[r])
        || !box.width || !box.height || !['rect', 'text'].includes(node.shape!)) return
      stops.push(box.x, box.x + box.width)
    }
  }
  for (const value of stops.sort((a, b) => a - b)) if (!near(value, x.at(-1)!)) x.push(value)
  const cols = x.length - 1
  if (!cols || cols > 24 || !near(x[cols], table.box.x + table.box.width)) return
  const values = rows.map(() => Array<string>(cols).fill(''))
  const occupied = rows.map(() => Array<boolean>(cols).fill(false))
  const styles: Record<string, TableCellStyle> = {}
  const merges: Record<string, [number, number]> = {}
  for (const [r, row] of rows.entries()) {
    const inherited = cellStyle(row)
    for (const item of row.children.toSorted((a, b) => a.box.x - b.box.x)) {
      const { box, cell, style } = item
      const c = boundary(x, box.x)
      if (c < 0 || c >= cols) return
      const width = boundary(x, box.x + box.width) - c
      const height = boundary(y, box.y + box.height) - r
      const w = Number(style.colSpan ?? style.colspan ?? width)
      const h = Number(style.rowSpan ?? style.rowspan ?? height)
      if (!Number.isInteger(w) || !Number.isInteger(h) || w < 1 || h < 1 || r + h > rows.length || c + w > cols
        || width !== 1 && width !== w || height !== 1 && height !== h) return
      // 显式合并有时保留被覆盖的空占位格。非空或越界的重叠不能安全合并。
      if (occupied[r][c]) {
        if (cell.text || w !== 1 || h !== 1) return
        continue
      }
      for (let i = r; i < r + h; i++) for (let j = c; j < c + w; j++) {
        if (occupied[i][j]) return
        occupied[i][j] = true
      }
      const key = r + ',' + c
      if (w * h > 1) merges[key] = [h, w]
      const format = cellStyle(item, inherited)
      if (Object.keys(format).length) styles[key] = format
      // 单格不能包含行列分隔符，逐字符替换以保留富文本区间。
      values[r][c] = (cell.text ?? '').replace(/[\r\n\t]/g, ' ')
    }
    if (occupied[r].includes(false)) return
  }
  const { squareCorners, ...base } = table.node
  table.node = {
    ...base, type: 'text', shape: 'table', group: table.parent?.group, rows: rows.length, cols,
    y: Math.round(top), height: Math.max(1, Math.round(bottom - top)), tableTitle: title,
    text: values.map(row => row.join('\t')).join('\n'), cellStyles: styles,
    rowHeights: rows.map(row => row.box.height), colWidths: x.slice(1).map((stop, i) => stop - x[i]),
    ...(Object.keys(merges).length && { merges }),
  }
  for (const row of rows) {
    row.node = undefined
    for (const item of row.children) item.node = undefined
  }
}
