import { describe, expect, it } from 'vitest'
import { readCanvas } from '../shared/canvas-format'
import { tableCells, type TextNode } from '../src/canvas/boardModel'
import {
  copyTableSlice, pasteTable, pasteTableSlice, setTableCell, splitTable, tableCellText, tableSelectionText,
} from '../src/canvas/boardTable'

const grid: TextNode = {
  id: 'target', type: 'text', shape: 'table', tableTitle: '目标表格',
  x: 10, y: 20, width: 300, height: 120, rows: 3, cols: 3,
  colWidths: [80, 100, 120], rowHeights: [30, 40, 50],
  text: '甲\t乙\t丙\nA\tB\tC\n1\t2\t3',
  cellStyles: { '0,0': { fill: '#123456' }, '0,1': { bold: true }, '2,2': { italic: true } },
}
const merged: TextNode = { ...grid, merges: { '0,0': [2, 2] } }

describe('电子表格纯文本粘贴', () => {
  it('只覆盖合并格的一部分时停止，整块粘贴则保留原格式和合并关系，拆分可见所有新值', () => {
    expect(() => pasteTable('x\ty', grid, merged, '1,1')).toThrow(/合并/)
    const next = pasteTable('x\ty\nz\tw', grid, merged, '1,0')!
    expect(next).toMatchObject({ merges: merged.merges, cellStyles: grid.cellStyles, text: 'x\ty\t丙\nz\tw\tC\n1\t2\t3' })
    expect(tableCellText(next, '0,0')).toBe('x y z w')
    expect(splitTable(next, '0,0').text).toBe('x\ty\t丙\nz\tw\tC\n1\t2\t3')
    expect(merged.text).toBe(grid.text)
  })

  it('粘贴到两条非连续列只覆盖这两列，尺寸不合时不向中间列或表外写入', () => {
    const cell = '0,0:2,0;0,2:2,2'
    const next = pasteTable('a\tb\nc\td\ne\tf', grid, grid, cell)!
    expect(next.text).toBe('a\t乙\tb\nc\tB\td\ne\t2\tf')
    expect(() => pasteTable('a\tb\tc', grid, grid, cell)).toThrow(/选区/)
    expect(pasteTable('x\ty', grid, { ...grid, locked: true }, '1,1')).toBeUndefined()
    expect(pasteTable('x\ty', grid, grid, '4,4')).toBeUndefined()
  })

  it('稀疏选区不吞掉剪贴板中的有效值，不选中的位置只有空白时允许粘贴', () => {
    const two = '0,0;2,2'
    expect(() => pasteTable('a\tb\nc\td', grid, grid, two)).toThrow(/选区/)
    expect(pasteTable('a\t\n\td', grid, grid, two)?.text).toBe('a\t乙\t丙\nA\tB\tC\n1\t2\td')
  })

  it('多个可见格按矩形复制，覆盖位置为空，首字符是双引号的合并内容也能回读', () => {
    const source = { ...merged, text: '"A"\tB\tC\n1\t2\t3\n甲\t乙\t丙' }
    const text = tableSelectionText(source, '0,0:1,2')
    expect(text).toBe('"""A"" B 1 2"\t\tC\n\t\t3')
    expect(tableCells(pasteTable(text, grid)!)).toEqual([['"A" B 1 2', '', 'C'], ['', '', '3']])
  })
})

describe('画板内的表格剪贴板', () => {
  it('失效选区不会退回整表复制，选中全部格子也不复制表格外独立的标题', () => {
    expect(copyTableSlice(grid, '0,0;9,9')).toBeUndefined()
    expect(copyTableSlice(grid, '0,0:2,2')?.tableTitle).toBeUndefined()
    expect(grid.tableTitle).toBe('目标表格')
  })

  it('大段文字批量填充前按实际重复次数拦截超过文件上限的内容，合并格只计算一次', () => {
    const large: TextNode = { ...grid, rows: 24, cols: 24, rowHeights: undefined, colWidths: undefined }
    const text = '文'.repeat(2500)
    expect(() => setTableCell(large, '0,0:23,23', text)).toThrow(/4 MB/)
    const one: TextNode = { ...large, merges: { '0,0': [24, 24] } }
    expect(tableCellText(setTableCell(one, '0,0', text), '23,23')).toBe(text)
  })

  it('剪切和扩容粘贴保留合并、原格文字与样式，未覆盖区域、表头及标题仍属于目标表', () => {
    const source = structuredClone(merged)
    const clip = copyTableSlice(source, '1,1')
    const cut = setTableCell(source, '1,1', '')
    expect(cut.text).toBe('\t\t丙\n\t\tC\n1\t2\t3')
    const target = { ...grid, headerRow: true, tableTitle: '另一张表', id: 'other' }
    const next = pasteTableSlice(target, '2,2', clip)
    expect(next).toMatchObject({
      id: 'other', x: 10, y: 20, width: 420, height: 170, rows: 4, cols: 4, headerRow: true,
      tableTitle: '另一张表', colWidths: [80, 100, 120, 120], rowHeights: [30, 40, 50, 50],
      text: '甲\t乙\t丙\t\nA\tB\tC\t\n1\t2\t甲\t乙\n\t\tA\tB',
    })
    expect(next.merges).toEqual({ '2,2': [2, 2] })
    expect(next.cellStyles).toEqual({
      '0,0': { fill: '#123456' }, '0,1': { bold: true },
      // 目标表的正文默认左对齐。粘贴来源原本居中，即使拆开也要保持。
      '2,2': { fill: '#123456', align: 'center' }, '2,3': { bold: true, align: 'center' },
      '3,2': { align: 'center' }, '3,3': { align: 'center' },
    })
    expect(tableCellText(next, '2,2')).toBe('甲 乙 A B')
    expect(readCanvas({ spaceBoard: 1, nodes: [next], edges: [] }, '项目/主页.md').nodes).toEqual([next])
    expect(source).toEqual(merged)
  })

  it('单格粘贴填充多个目标，已有合并格只写一份，未选中间隔仍保留原文及格式', () => {
    const clip = copyTableSlice(grid, '2,2')
    const next = pasteTableSlice(merged, '1,0;0,2', clip)
    expect(next.text).toBe('3\t\t3\n\t\tC\n1\t2\t3')
    expect(next.merges).toEqual(merged.merges)
    expect(next.cellStyles?.['0,0']).toEqual({ italic: true })
    expect(next.cellStyles?.['0,2']).toEqual({ italic: true })
    expect(next.cellStyles?.['2,2']).toEqual({ italic: true })
  })

  it('非连续选区的孔洞不会清空目标内容，选中的空格仍然能清空目标', () => {
    const source = { ...grid, text: '保留\t不要复制\t丙\nA\tB\tC\n1\t2\t' }
    const clip = copyTableSlice(source, '0,0;2,2')
    const next = pasteTableSlice(grid, '0,0', clip)
    expect(next.text).toBe('保留\t乙\t丙\nA\t\tC\n1\t2\t3')
    expect(next.cellStyles?.['0,1']).toEqual({ bold: true })
    expect(next.cellStyles?.['1,1']).toEqual({ italic: true })
    expect(JSON.stringify(clip)).not.toContain('不要复制')
  })

  it('完整覆盖的旧合并会按来源替换，部分覆盖或跨非连续目标的合并块会被拒绝', () => {
    const clip = copyTableSlice(grid, '1,1:2,2')
    const next = pasteTableSlice(merged, '0,0', clip)
    expect(next.merges).toBeUndefined()
    expect(next.text).toBe('B\tC\t丙\n2\t3\tC\n1\t2\t3')
    expect(() => pasteTableSlice(merged, '0,0', copyTableSlice(grid, '0,0:0,1'))).toThrow(/合并/)
    expect(() => pasteTableSlice(grid, '0,0:1,0;0,2:1,2', copyTableSlice(merged, '0,0'))).toThrow(/合并/)
    const locked = { ...grid, locked: true }
    expect(pasteTableSlice(locked, '0,0', clip)).toBe(locked)
    expect(pasteTableSlice(grid, '0,4', clip)).toBe(grid)
    expect(() => pasteTableSlice({ ...grid, cols: 24, colWidths: undefined }, '1,23', clip)).toThrow(/24/)
  })
})
