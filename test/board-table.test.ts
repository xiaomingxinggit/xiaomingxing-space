import { describe, expect, it } from 'vitest'
import { readCanvas } from '../shared/canvas-format'
import { center, createNode, emptyBoard, tableCells } from '../src/canvas/boardModel'
import { pasteTable } from '../src/canvas/boardTable'

const at = { x: 150, y: 120 }
const table = createNode('table', at, '旧数据\t保留\t\n\t\t\n\t\t')
const sample = '城市\t预算\r\n"杭州\n西湖"\t1000\r\n"上海""浦东"\t=2+3\r\n'

describe('粘贴电子表格', () => {
  it('读取标准制表符、双引号、末尾换行和空格，不执行公式', () => {
    const result = pasteTable(sample, at)!
    expect(result).toMatchObject({ shape: 'table', rows: 3, cols: 2 })
    expect(center(result)).toEqual(at)
    expect(tableCells(result)).toEqual([['城市', '预算'], ['杭州 西湖', '1000'], ['上海"浦东', '=2+3']])
    expect(tableCells(pasteTable(' A\t\tC \nB\t\t', at)!)).toEqual([[' A', '', 'C '], ['B', '', '']])
  })

  it('从选中的位置扩容，保留区域之外的内容、原点、单元格大小和原对象', () => {
    const result = pasteTable(sample, at, table, '1,2')!
    expect(result).toMatchObject({ id: table.id, x: table.x, y: table.y, width: 520, height: 208, rows: 4, cols: 4 })
    expect(tableCells(result)[0]).toEqual(['旧数据', '保留', '', ''])
    expect(tableCells(result)[3]).toEqual(['', '', '上海"浦东', '=2+3'])
    expect(readCanvas({ ...emptyBoard(), nodes: [result] }, '项目/项目主页.md').nodes).toEqual([result])
    expect(table.rows).toBe(3)
    expect(table.cols).toBe(3)
  })

  it('普通段落、缩进代码和单个值不误转表格，编辑单元格时可粘贴整列', () => {
    expect(pasteTable(' 早安\n明天\n', at)).toBeUndefined()
    expect(pasteTable('function run() {\n\treturn\n}', at)).toBeUndefined()
    expect(pasteTable('hello', at, table, '1,1')).toBeUndefined()
    expect(tableCells(pasteTable('甲\n乙\n', at, table, '1,0')!).map(row => row[0])).toEqual(['旧数据', '甲', '乙'])
  })

  it('粘贴超过 24 行或列会报错，不截断也不改动已有内容', () => {
    expect(() => pasteTable('甲\t乙\n'.repeat(25), at)).toThrow('24')
    expect(() => pasteTable('值\t'.repeat(23), at, table, '0,1')).toThrow('24')
    expect(table.text).toContain('保留')
  })
})
