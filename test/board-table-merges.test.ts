import { describe, expect, it } from 'vitest'
import { tableCell, tableCells, tableEditorBox, tableRange, type TextNode } from '../src/canvas/boardModel'
import {
  canMergeTable, canSplitTable, formatTable, mergeTable, nextTableCell, selectTableAxis, selectTableCell,
  setTableCell, splitTable, tableCellNode, tableCellText, tableDrawing, tableSelection, tableSelectionText,
} from '../src/canvas/boardTable'

const grid: TextNode = {
  id: 'grid', type: 'text', shape: 'table', x: 15, y: 25, width: 500, height: 200,
  rows: 4, cols: 4, colWidths: [80, 100, 140, 180], rowHeights: [30, 40, 50, 80],
  text: '甲\t乙\t丙\t丁\nA\tB\tC\tD\n1\t2\t3\t4\n东\t南\t西\t北',
  cellStyles: { '1,1': { fill: '#ffeebb' }, '2,2': { bold: true } },
}
const merged: TextNode = { ...grid, merges: { '1,1': [2, 2] } }

describe('单元格合并和拆分', () => {
  it('反向选择后仅保存跨度。多个非空格在编辑和复制时都可见，未编辑就拆分可恢复每格', () => {
    const source = structuredClone(grid)
    const next = mergeTable(source, '2,2:1,1')
    expect(next).toEqual(merged)
    expect(tableCellText(next, '2,2')).toBe('B C 2 3')
    expect(tableSelectionText(next, '1,1')).toBe('B C 2 3')
    expect(setTableCell(next, '1,1', 'B C 2 3')).toBe(next)
    expect(canSplitTable(next, '2,1')).toBe(true)
    expect(canMergeTable(next, '1,1:2,2')).toBe(false)
    expect(splitTable(next, '2,1')).toEqual(grid)
    expect(source).toEqual(grid)
  })

  it('只绘制合并格左上角，按各行列实际宽高定位，旋转翻转后覆盖格仍命中同一个编辑框', () => {
    const { cells } = tableDrawing(merged)
    expect(cells).toHaveLength(13)
    expect(cells.find(cell => cell.id === '1,1')).toMatchObject({
      rowSpan: 2, colSpan: 2, text: 'B C 2 3', box: { x: 80, y: 30, width: 240, height: 90 },
      style: { fill: '#ffeebb' },
    })
    expect(cells[0]).toMatchObject({ rowSpan: 1, colSpan: 1 })
    expect(cells.some(cell => ['1,2', '2,1', '2,2'].includes(cell.id))).toBe(false)
    expect(tableCell(merged, '2,2')).toEqual([1, 1])
    expect(tableCellNode(merged, '2,2').fill).toBe('#ffeebb')
    expect(tableEditorBox(merged, 2, 2)).toEqual({ x: 95, y: 55, width: 240, height: 90 })
    const turned = { ...merged, angle: 90, flipX: true }
    expect(tableEditorBox(turned, 2, 1)).toEqual({ x: 170, y: 130, width: 240, height: 90 })
  })

  it('框选沿合并区域递归扩展，合并所有相交项，保留远处的已合并区域', () => {
    const source: TextNode = { ...grid, merges: { '0,1': [1, 2], '1,0': [1, 2], '3,2': [1, 2] } }
    // 先触及第二行的横向合并，再把第一行的横向合并纳入。
    expect(tableRange(source, '0,0:1,0')).toMatchObject({ top: 0, bottom: 1, left: 0, right: 2 })
    const next = mergeTable(source, '0,0:1,0')
    expect(next.merges).toEqual({ '0,0': [2, 3], '3,2': [1, 2] })
    expect(splitTable(next, '0,2').merges).toEqual({ '3,2': [1, 2] })
    expect(splitTable(next, '1,2;3,3').merges).toBeUndefined()
  })

  it('显式替换合并内容只写一个值，批量清空时删除覆盖格原文，保留样式和未选中的文字', () => {
    const edited = setTableCell(merged, '1,2', '  新\t值  ')
    expect(tableCells(edited)[1]).toEqual(['A', '  新 值  ', '', 'D'])
    expect(tableCells(edited)[2]).toEqual(['1', '', '', '4'])
    expect(tableCellText(edited, '2,1')).toBe('  新 值  ')
    const empty = setTableCell(merged, '0,0;2,2', '')
    expect(empty.text).toBe('\t乙\t丙\t丁\nA\t\t\tD\n1\t\t\t4\n东\t南\t西\t北')
    expect(empty.cellStyles).toEqual(grid.cellStyles)
    expect(empty.merges).toEqual(merged.merges)
  })

  it('不合并单格、非连续区域或无效选择，锁定后无法合并拆分', () => {
    for (const cell of ['0,0', '0,1;0,3', '1,1;2,2', '0,0:1,1;9,9', '1,1:3,3;', '']) {
      expect(canMergeTable(grid, cell)).toBe(false)
      expect(mergeTable(grid, cell)).toBe(grid)
    }
    const locked = { ...merged, locked: true }
    expect(mergeTable(locked, '0,0:0,3')).toBe(locked)
    expect(canSplitTable(locked, '1,2')).toBe(false)
    expect(splitTable(locked, '1,2')).toBe(locked)
    expect(splitTable(merged, '0,0')).toBe(merged)
    expect(splitTable(merged, '2,2;4,0')).toBe(merged)
  })
})

describe('多区域选取与移动', () => {
  it('Ctrl 加选与取消单个合并区，Shift 从活动格向任意方向扩展', () => {
    const first = selectTableCell(merged, undefined, '0,3')
    const more = selectTableCell(merged, first, '2,1', false, true)
    expect(tableSelection(merged, more).ids).toEqual(new Set(['0,3', '1,1', '1,2', '2,1', '2,2']))
    expect(selectTableCell(merged, more, '1,2', false, true)).toBe('0,3')
    expect(selectTableCell(merged, first, '0,3', false, true)).toBe('')
    const range = selectTableCell(grid, '3,2', '1,0', true)
    expect(range).toBe('3,2:1,0')
    expect(tableSelection(grid, range)).toMatchObject({ rows: [1, 2, 3], cols: [0, 1, 2], rectangular: true })
    expect(selectTableCell(grid, '3,2', '0,0:1,1', false, true)).toBe('3,2;0,0:1,1')
  })

  it('非连续选区的边框使用外接矩形，样式、清空和纯文本只操作真正选中的格子', () => {
    const cell = '0,0;1,1:1,2'
    expect(tableRange(grid, cell)).toMatchObject({ top: 0, left: 0, bottom: 1, right: 2 })
    expect(tableSelection(grid, cell)).toMatchObject({
      ids: new Set(['0,0', '1,1', '1,2']), rows: [0, 1], cols: [0, 1, 2],
      fullRows: [], fullCols: [], rectangular: false,
    })
    expect(tableSelectionText(grid, cell)).toBe('甲\t\t\n\tB\tC')
    expect(setTableCell(grid, cell, 'x').text).toBe('x\t乙\t丙\t丁\nA\tx\tx\tD\n1\t2\t3\t4\n东\t南\t西\t北')
    const next = formatTable(merged, '0,0;2,2', { italic: true })
    expect(next.cellStyles).toEqual({
      '0,0': { italic: true }, '1,1': { fill: '#ffeebb', italic: true }, '1,2': { italic: true },
      '2,1': { italic: true }, '2,2': { bold: true, italic: true },
    })
    expect(formatTable(merged, '0,1;0,4', { italic: true })).toBe(merged)
  })

  it('Ctrl 点行列可反选，Shift 延伸整列，连续选中的多个区域允许合并', () => {
    const first = selectTableAxis(grid, undefined, 'col', 3)
    const added = selectTableAxis(grid, first, 'col', 0, false, true)
    expect(tableSelection(grid, added)).toMatchObject({ fullCols: [0, 3], fullRows: [], rectangular: false })
    expect(tableSelectionText(grid, added)).toBe('甲\t丁\nA\tD\n1\t4\n东\t北')
    expect(tableSelection(grid, selectTableAxis(grid, added, 'col', 3, false, true)).fullCols).toEqual([0])
    const range = selectTableAxis(grid, first, 'col', 1, true)
    expect(tableSelection(grid, range).fullCols).toEqual([1, 2, 3])
    expect(tableSelection(grid, selectTableAxis(grid, range, 'col', 2, false, true)).fullCols).toEqual([1, 3])
    const adjacent = selectTableAxis(grid, first, 'col', 2, false, true)
    expect(mergeTable(grid, adjacent).merges).toEqual({ '0,2': [4, 2] })
    expect(tableSelection(merged, selectTableAxis(merged, undefined, 'row', 2)).fullRows).toEqual([1, 2])
  })

  it('Ctrl 取消加选后保留原区域的起点和方向，扣掉矩形边缘也仍可按连续区域操作', () => {
    const column = selectTableAxis(grid, undefined, 'col', 2)
    const two = selectTableAxis(grid, column, 'col', 0, false, true)
    expect(selectTableAxis(grid, two, 'col', 0, false, true)).toBe(column)
    const reverse = selectTableCell(grid, '2,2:1,1', '0,0', false, true)
    const original = selectTableCell(grid, reverse, '0,0', false, true)
    expect(tableCell(grid, original)).toEqual([2, 2])
    expect(nextTableCell(grid, original, 'ArrowUp', true)).toBe('2,2:0,1')
    expect(selectTableAxis(grid, '0,0:3,2', 'col', 2, false, true)).toBe('0,0:3,1')
  })

  it('方向键、Tab、Enter 越过被覆盖的格子，Shift 可扩大和缩小到原点', () => {
    expect(nextTableCell(merged, '1,1', 'ArrowRight')).toBe('1,3')
    expect(nextTableCell(merged, '2,3', 'arrowleft')).toBe('1,1')
    expect(nextTableCell(merged, '1,1', 'ArrowDown')).toBe('3,1')
    expect(nextTableCell(merged, '1,1', 'Enter')).toBe('3,1')
    expect(nextTableCell(merged, '3,2', 'Enter', true)).toBe('1,1')
    expect(nextTableCell(merged, '2,0', 'Tab')).toBe('2,3')
    expect(nextTableCell(merged, '2,3', 'tab', true)).toBe('2,0')
    expect(nextTableCell(merged, '0,0', 'Tab', true)).toBe('0,0')
    expect(nextTableCell(merged, '1,1', 'ArrowRight', true)).toBe('1,1:1,3')
    expect(nextTableCell(merged, '1,1:1,3', 'ArrowLeft', true)).toBe('1,1')
    expect(nextTableCell(merged, '0,3;1,1', 'ArrowRight')).toBe('1,3')
  })

  it('从合并格右下方横向或纵向扩选，再反向收缩时回到原来的行或列', () => {
    const left = nextTableCell(merged, '2,3', 'ArrowLeft', true)
    expect(tableSelection(merged, left).ids.size).toBe(6)
    expect(nextTableCell(merged, left, 'ArrowRight', true)).toBe('2,3')
    const up = nextTableCell(merged, '3,2', 'ArrowUp', true)
    expect(nextTableCell(merged, up, 'ArrowDown', true)).toBe('3,2')
    const dragged = selectTableCell(merged, '2,3', '2,2', true)
    expect(nextTableCell(merged, dragged, 'ArrowRight', true)).toBe('2,3')
  })
})
