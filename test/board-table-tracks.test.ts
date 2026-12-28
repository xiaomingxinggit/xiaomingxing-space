import { describe, expect, it } from 'vitest'
import { readCanvas } from '../shared/canvas-format'
import { tableLayout, type TextNode } from '../src/canvas/boardModel'
import {
  changeTable, changeTableRange, distributeTable, reorderTable, selectTableAxis, sliceTable, tableDrawing, tableSelection,
} from '../src/canvas/boardTable'

const grid: TextNode = {
  id: 'lanes', type: 'text', shape: 'table', tableTitle: '发布计划', swimlane: 'vertical',
  x: 15, y: 25, width: 500, height: 200, rows: 4, cols: 4,
  colWidths: [80, 100, 140, 180], rowHeights: [30, 40, 50, 80],
  text: '甲\t乙\t丙\t丁\nA\tB\tC\tD\n1\t2\t3\t4\n东\t南\t西\t北',
  cellStyles: { '1,1': { fill: '#ffeebb' }, '2,2': { bold: true }, '3,3': { italic: true } },
}
const merged: TextNode = { ...grid, merges: { '1,1': [2, 2], '0,3': [2, 1] } }

describe('表格和泳道行列重排', () => {
  it('移动跨列合并块，尺寸、原文、样式、合并关系和选区跟着移动，可反向移回', () => {
    const source = structuredClone(merged)
    const chosen = selectTableAxis(source, undefined, 'col', 2)
    const { node, cell, order } = reorderTable(source, chosen, 'col', 4)
    expect(order).toEqual([0, 3, 1, 2])
    expect(node).toMatchObject({
      text: '甲\t丁\t乙\t丙\nA\tD\tB\tC\n1\t4\t2\t3\n东\t北\t南\t西',
      colWidths: [80, 180, 100, 140], rowHeights: grid.rowHeights, width: 500, height: 200,
      swimlane: 'vertical', tableTitle: '发布计划',
    })
    expect(node.merges).toEqual({ '1,2': [2, 2], '0,1': [2, 1] })
    expect(node.cellStyles).toEqual({ '1,2': { fill: '#ffeebb' }, '2,3': { bold: true }, '3,1': { italic: true } })
    expect(tableSelection(node, cell).fullCols).toEqual([2, 3])
    expect(reorderTable(node, cell, 'col', 1).node).toEqual(merged)
    expect(source).toEqual(merged)
  })

  it('非连续行按原先的相对次序移到目标缝，移动普通格不能从中间拆开已有的合并区', () => {
    const { node, order, cell } = reorderTable(grid, '3,0:3,3;1,0:1,3', 'row', 0)
    expect(order).toEqual([1, 3, 0, 2])
    expect(node.rowHeights).toEqual([40, 80, 30, 50])
    expect(node.text).toBe('A\tB\tC\tD\n东\t南\t西\t北\n甲\t乙\t丙\t丁\n1\t2\t3\t4')
    expect(tableSelection(node, cell).fullRows).toEqual([0, 1])
    const rejected = reorderTable(merged, '0,0:3,0', 'col', 2)
    expect(rejected.node).toBe(merged)
    expect(rejected.cell).toBe('0,0:3,0')
    expect(rejected.order).toEqual([0, 1, 2, 3])
    expect(reorderTable(merged, '0,1', 'col', 4).node).toBe(merged)
  })

  it('等分只修改选中行列的实际尺寸，整张表缩放后位置和未选中的格宽不变', () => {
    const scaled = { ...grid, width: 750, height: 100, angle: 90, flipY: true }
    const next = distributeTable(scaled, '0,0:3,0;0,3:3,3', 'col')
    expect(tableLayout(next).x).toEqual([0, 195, 345, 555, 750])
    expect(next).toMatchObject({ x: 15, y: 25, width: 750, height: 100, angle: 90, flipY: true, text: grid.text })
    const rows = distributeTable(next, '0,1;2,2;3,0', 'row')
    expect(tableLayout(rows).y[1]).toBeCloseTo(80 / 3)
    expect(tableLayout(rows).y[2]).toBeCloseTo(80 / 3 + 20)
    expect(tableLayout(rows).y[4]).toBe(100)
    expect(distributeTable(next, '0,0;0,3', 'col')).toBe(next)
    expect(distributeTable(grid, '0,0:3,3', 'row').rowHeights).toBeUndefined()
    expect(grid.colWidths).toEqual([80, 100, 140, 180])
  })

  it('无效位置、原地拖放、锁定和空选区不产生变更', () => {
    const locked = { ...grid, locked: true }
    expect(distributeTable(locked, '0,0:3,0', 'row')).toBe(locked)
    expect(distributeTable(grid, '0,0', 'row')).toBe(grid)
    expect(distributeTable(grid, undefined, 'row')).toBe(grid)
    expect(reorderTable(locked, '0,0:3,0', 'col', 4).node).toBe(locked)
    for (const at of [-1, 0, 1, 2.5, 5, NaN]) expect(reorderTable(grid, '0,0:3,0', 'col', at).node).toBe(grid)
    expect(reorderTable(grid, '0,0;4,3', 'row', 3).node).toBe(grid)
  })
})

describe('合并表格的行列增删和选区裁切', () => {
  it('插在合并区中间时扩展跨度，插在边缘只平移，同一位置删除可无损还原', () => {
    const extraCol = changeTable(merged, 'col', 2, 1)
    expect(extraCol.merges).toEqual({ '1,1': [2, 3], '0,4': [2, 1] })
    expect(extraCol.colWidths).toEqual([80, 100, 100, 140, 180])
    expect(tableDrawing(extraCol).cells.find(c => c.id === '1,1')?.text).toBe('B C 2 3')
    const extraRow = changeTable(extraCol, 'row', 1, 1)
    expect(extraRow.merges).toEqual({ '2,1': [2, 3], '0,4': [3, 1] })
    expect(changeTable(changeTable(extraRow, 'row', 1, -1), 'col', 2, -1)).toEqual(merged)
  })

  it('直接删去合并区的一条边时保留剩余内容，跨度缩为一格则移除合并记录', () => {
    const next = changeTable(merged, 'col', 1, -1)
    expect(next.merges).toEqual({ '1,1': [2, 1], '0,2': [2, 1] })
    expect(next.text).toBe('甲\t丙\t丁\nA\tC\tD\n1\t3\t4\n东\t西\t北')
    const one = changeTable(next, 'row', 1, -1)
    expect(one.merges).toBeUndefined()
    expect(one.cellStyles).toEqual({ '1,1': { bold: true }, '2,2': { italic: true } })
    expect(one.text).toBe('甲\t丙\t丁\n1\t3\t4\n东\t西\t北')
  })

  it('非连续删除只移除目标列，同批重排剩余索引，保留泳道属性及标题', () => {
    const next = changeTableRange(merged, '0,0:3,0;0,3:3,3', 'col', 'delete')
    expect(next).toMatchObject({
      x: 15, y: 25, width: 240, colWidths: [100, 140], cols: 2, rows: 4, swimlane: 'vertical',
      tableTitle: '发布计划', text: '乙\t丙\nB\tC\n2\t3\n南\t西',
    })
    expect(next.merges).toEqual({ '1,0': [2, 2] })
    expect(next.cellStyles).toEqual({ '1,0': { fill: '#ffeebb' }, '2,1': { bold: true } })
    expect(readCanvas({ spaceBoard: 1, nodes: [next], edges: [] }, '项目/主页.md').nodes).toEqual([next])
  })

  it('裁切覆盖格保留整个合并区的原文与样式，重新编号并移除表格外的标题', () => {
    const slice = sliceTable(merged, '2,2')
    expect(slice).toMatchObject({
      x: 95, y: 55, width: 240, height: 90, rows: 2, cols: 2, text: 'B\tC\n2\t3',
      rowHeights: [40, 50], colWidths: [100, 140],
    })
    expect(slice.tableTitle).toBeUndefined()
    expect(slice.merges).toEqual({ '0,0': [2, 2] })
    expect(slice.cellStyles).toEqual({ '0,0': { fill: '#ffeebb' }, '1,1': { bold: true } })
    expect(readCanvas({ spaceBoard: 1, nodes: [slice], edges: [] }, '项目/主页.md').nodes).toEqual([slice])
  })

  it('非连续行列裁切按实际尺寸压缩间隙，不复制空洞中的内容、样式或相邻合并信息', () => {
    const sparse = sliceTable(merged, '0,0;3,3')
    expect(sparse).toMatchObject({
      width: 260, height: 110, rows: 2, cols: 2, colWidths: [80, 180], rowHeights: [30, 80], text: '甲\t\n\t北',
    })
    expect(sparse.cellStyles).toEqual({ '1,1': { italic: true } })
    expect(sparse.merges).toBeUndefined()
    const col = sliceTable(merged, '0,0:3,0;0,3:3,3')
    expect(col).toMatchObject({ width: 260, text: '甲\t丁\nA\tD\n1\t4\n东\t北', merges: { '0,1': [2, 1] } })
  })
})
