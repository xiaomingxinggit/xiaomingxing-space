import { describe, expect, it } from 'vitest'
import { readCanvas } from '../shared/canvas-format'
import { tableCells, type TextNode } from '../src/canvas/boardModel'
import { changeTableRange, sliceTable, tableDrawing } from '../src/canvas/boardTable'
import { pngLayout } from '../src/canvas/exportBoard'

const grid: TextNode = {
  id: 'grid', type: 'text', shape: 'table', rows: 4, cols: 4, headerRow: true,
  x: 40, y: 60, width: 400, height: 200, colWidths: [60, 80, 100, 160], rowHeights: [32, 40, 52, 76],
  text: '甲\t乙\t丙\t丁\nA\t"B"\tC\tD\n1\t2\t\t4\n一\t二\t三\t四',
  cellStyles: {
    '0,1': { bold: false }, '1,1': { fill: '#defabc', italic: true },
    '2,2': { align: 'right' }, '3,3': { ink: '#abcdef' },
  },
}

describe('表格选区图片', () => {
  it('反向框选只保留范围内的文字与格式，正文不变成表头，也不丢失默认左对齐', () => {
    const source = structuredClone(grid)
    const image = sliceTable(source, '2,2:1,1')
    expect(image).toMatchObject({
      x: 100, y: 92, width: 180, height: 92, rows: 2, cols: 2,
      colWidths: [80, 100], rowHeights: [40, 52], text: '"B"\tC\n2\t',
    })
    expect(image.headerRow).toBeFalsy()
    expect(image.cellStyles).toEqual({ '0,0': { fill: '#defabc', italic: true }, '1,1': { align: 'right' } })
    const { cells } = tableDrawing(image)
    expect(cells[0].style).toMatchObject({ bold: false, align: 'left', fill: '#defabc', italic: true })
    expect(cells[3].style.align).toBe('right')
    expect(source).toEqual(grid)
  })

  it('含首行时保留表头和单格覆盖，整体缩放后按实际格宽和行高裁切', () => {
    const image = sliceTable({ ...grid, width: 800, height: 100, locked: true }, '0,1:1,2')
    expect(image).toMatchObject({ x: 160, y: 60, width: 360, height: 36, headerRow: true })
    const { cells } = tableDrawing(image)
    expect(cells[0].style).toMatchObject({ bold: false, align: 'center', fill: '#eff0f1' })
    expect(cells[1].style.bold).toBe(true)
    expect(cells[3].box).toEqual({ x: 160, y: 16, width: 200, height: 20 })
  })

  it('旋转翻转后选区仍处于原位，PNG 范围仅覆盖选中的格子及留白', () => {
    const image = sliceTable({ ...grid, angle: 90, flipX: true }, '1,1:2,2')
    expect(image).toMatchObject({ x: 172, y: 164, angle: 90, flipX: true, width: 180, height: 92 })
    expect(pngLayout({ spaceBoard: 1, nodes: [image], edges: [] }, { scale: 1 }))
      .toMatchObject({ width: 156, height: 244 })
  })

  it('单格无额外分隔符，缩至极小或在画板边缘仍有合法尺寸和位置', () => {
    const image = sliceTable({ ...grid, x: 10_000_000, y: 10_000_000, width: 1, height: 1 }, '3,0')
    expect(image).toMatchObject({ text: '一', rows: 1, cols: 1, width: 1, height: 1, y: 10_000_000 })
    expect(image.cellStyles).toBeUndefined()
    expect(readCanvas({ spaceBoard: 1, nodes: [image], edges: [] }, '项目/主页.md').nodes).toEqual([image])
  })

  it('整表、无效选区和其他图元不裁切', () => {
    expect(sliceTable(grid)).toBe(grid)
    expect(sliceTable(grid, '0,0:3,3')).toBe(grid)
    expect(sliceTable(grid, '0,0:4,4')).toBe(grid)
    const plain: TextNode = { id: 'rect', type: 'text', shape: 'rect', text: 'A', x: 0, y: 0, width: 50, height: 50 }
    expect(sliceTable(plain, '1,1')).toBe(plain)
  })
})

describe('表格选区增删行列', () => {
  it('在选区上方或下方仅插入一个空行，原有样式跟随内容', () => {
    const above = changeTableRange(grid, '2,2:1,1', 'row', 'before')
    const below = changeTableRange(grid, '1,1:2,2', 'row', 'after')
    expect(above).toMatchObject({ rows: 5, height: 232, rowHeights: [32, 32, 40, 52, 76] })
    expect(below).toMatchObject({ rows: 5, height: 252, rowHeights: [32, 40, 52, 52, 76] })
    expect(tableCells(above).map(row => row[0])).toEqual(['甲', '', 'A', '1', '一'])
    expect(tableCells(below).map(row => row[0])).toEqual(['甲', 'A', '1', '', '一'])
    expect(above.cellStyles?.['2,1']).toEqual({ fill: '#defabc', italic: true })
    expect(below.cellStyles?.['4,3']).toEqual({ ink: '#abcdef' })
  })

  it('在选区左侧或右侧仅插入一个空列，原有样式跟随内容', () => {
    const left = changeTableRange(grid, '2,2:1,1', 'col', 'before')
    const right = changeTableRange(grid, '1,1:2,2', 'col', 'after')
    expect(left).toMatchObject({ cols: 5, width: 460, colWidths: [60, 60, 80, 100, 160] })
    expect(right).toMatchObject({ cols: 5, width: 500, colWidths: [60, 80, 100, 100, 160] })
    expect(tableCells(left)[0]).toEqual(['甲', '', '乙', '丙', '丁'])
    expect(tableCells(right)[0]).toEqual(['甲', '乙', '丙', '', '丁'])
    expect(left.cellStyles?.['0,2']).toEqual({ bold: false })
    expect(right.cellStyles?.['3,4']).toEqual({ ink: '#abcdef' })
  })

  it('反向选择多行后整批删除，只取整一次以免旋转表格发生位移', () => {
    const source = { ...grid, angle: 90, height: 202, rowHeights: [32, 41, 53, 76] }
    const result = changeTableRange(source, '2,1:1,1', 'row', 'delete')
    expect(result).toMatchObject({
      rows: 2, cols: 4, x: 87, y: 107, height: 108, rowHeights: [32, 76],
      text: '甲\t乙\t丙\t丁\n一\t二\t三\t四', headerRow: true,
    })
    expect(result.cellStyles).toEqual({ '0,1': { bold: false }, '1,3': { ink: '#abcdef' } })
    expect(source.rowHeights).toEqual([32, 41, 53, 76])
  })

  it('删除多列会丢弃已删除的格子样式，末列样式重编号后可保存重开', () => {
    const result = changeTableRange(grid, '1,2:1,1', 'col', 'delete')
    expect(result).toMatchObject({
      rows: 4, cols: 2, width: 220, colWidths: [60, 160], text: '甲\t丁\nA\tD\n1\t4\n一\t四',
    })
    expect(result.cellStyles).toEqual({ '3,1': { ink: '#abcdef' } })
    expect(readCanvas({ spaceBoard: 1, nodes: [result], edges: [] }, '项目/主页.md').nodes).toEqual([result])
  })

  it('未选格时沿用首格作为操作位置，显式失效的范围不修改表格', () => {
    const next = changeTableRange(grid, undefined, 'row', 'after')
    expect(tableCells(next).map(row => row[0])).toEqual(['甲', '', 'A', '1', '一'])
    expect(changeTableRange(grid, '0,1:4,4', 'row', 'delete')).toBe(grid)
    expect(changeTableRange(grid, '', 'col', 'before')).toBe(grid)
  })

  it('阻止删除全部行或全部列，保护锁定表格和行数与尺寸上限', () => {
    expect(changeTableRange(grid, '3,2:0,1', 'row', 'delete')).toBe(grid)
    expect(changeTableRange(grid, '1,0:2,3', 'col', 'delete')).toBe(grid)
    const locked = { ...grid, locked: true }
    expect(changeTableRange(locked, '1,1:2,2', 'row', 'delete')).toBe(locked)
    expect(changeTableRange(locked, '1,1:2,2', 'col', 'before')).toBe(locked)
    const max = { ...grid, rows: 24, rowHeights: undefined, width: 10_000 }
    expect(changeTableRange(max, '23,3', 'row', 'after')).toBe(max)
    expect(changeTableRange(max, '0,0', 'col', 'before')).toBe(max)
  })
})
