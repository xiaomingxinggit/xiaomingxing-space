import { describe, expect, it } from 'vitest'
import { readCanvas } from '../shared/canvas-format'
import { tableCells, type TextNode } from '../src/canvas/boardModel'
import {
  changeTable, changeTableRange, copyTableSlice, distributeTable, formatTable, mergeTable, pasteTable, pasteTableSlice,
  reorderTable, selectTableAxis, setTableCell, splitTable, swimlaneAxis, tableCellText, tableSelection, tableSelectionText,
} from '../src/canvas/boardTable'

const title = { fill: '#EFF0F1' }
const vertical: TextNode = {
  id: 'vertical', type: 'text', shape: 'table', x: 10, y: 20, width: 600, height: 720,
  rows: 3, cols: 2, rowHeights: [60, 60, 600], colWidths: [260, 340], swimlane: 'vertical',
  text: '垂直泳道\t\n设计\t开发\n甲\t乙', merges: { '0,0': [1, 2] },
  cellStyles: { '0,0': title, '1,0': { bold: true }, '2,1': { italic: true } },
}
const horizontal: TextNode = {
  ...vertical, id: 'horizontal', width: 720, height: 600, rows: 2, cols: 3, swimlane: 'horizontal',
  colWidths: [60, 60, 600], rowHeights: [260, 340], text: '水平泳道\t设计\t甲\n\t开发\t乙',
  merges: { '0,0': [2, 1] }, cellStyles: { '0,0': title, '0,1': { bold: true }, '1,2': { italic: true } },
}

describe('泳道共用标题', () => {
  it('仅按泳道轴选中名称和正文，标题不会扩大选区或随选区被清除、格式化、复制', () => {
    const col = selectTableAxis(vertical, undefined, 'col', 1)
    expect(col).toBe('1,1:2,1')
    expect(tableSelection(vertical, col)).toMatchObject({ fullCols: [1], fullRows: [], ids: new Set(['1,1', '2,1']) })
    expect(tableSelectionText(vertical, col)).toBe('开发\n乙')
    const row = selectTableAxis(horizontal, undefined, 'row', 0)
    expect(row).toBe('0,1:0,2')
    expect(tableSelection(horizontal, row)).toMatchObject({ fullRows: [0], fullCols: [], ids: new Set(['0,1', '0,2']) })
    expect(copyTableSlice(horizontal, row)).toMatchObject({ rows: 1, cols: 2, text: '设计\t甲' })
    expect(setTableCell(horizontal, row, '').text).toBe('水平泳道\t\t\n\t开发\t乙')
    expect(formatTable(horizontal, row, { italic: true }).cellStyles?.['0,0']).toEqual(title)
    expect(selectTableAxis(horizontal, undefined, 'col', 0)).toBe('0,0:1,0')
    expect(tableSelection(vertical, '0,0')).toMatchObject({ fullRows: [0], fullCols: [] })
  })

  it('反向、Ctrl 和 Shift 选中多条泳道，等分和批量删除保留标题与中间泳道', () => {
    const three = changeTable(vertical, 'col', 2, 1)
    const last = selectTableAxis(three, undefined, 'col', 2)
    const sparse = selectTableAxis(three, last, 'col', 0, false, true)
    expect(tableSelection(three, sparse).fullCols).toEqual([0, 2])
    expect(distributeTable(three, sparse, 'col').colWidths).toEqual([300, 340, 300])
    expect(tableSelection(three, selectTableAxis(three, last, 'col', 0, true)).fullCols).toEqual([0, 1, 2])
    const one = changeTableRange(three, sparse, 'col', 'delete')
    expect(one).toMatchObject({ text: '垂直泳道\n开发\n乙', cols: 1, cellStyles: { '0,0': title, '2,0': { italic: true } } })
    expect(one.merges).toBeUndefined()
    expect(one.singleLaneTitle).toBe(true)
    expect(swimlaneAxis(one)).toBe('col')
  })

  it('拖动首列与末行原位保留标题和标题样式，名称、正文与局部样式按泳道一起移动', () => {
    const col = reorderTable(vertical, '1,0:2,0', 'col', 2)
    expect(col).toMatchObject({
      order: [1, 0], cell: '1,1:2,1', node: {
        text: '垂直泳道\t\n开发\t设计\n乙\t甲', merges: vertical.merges, colWidths: [340, 260],
      },
    })
    expect(col.node.cellStyles).toEqual({ '0,0': title, '1,1': { bold: true }, '2,0': { italic: true } })
    const row = reorderTable(horizontal, '1,1:1,2', 'row', 0)
    expect(row).toMatchObject({
      order: [1, 0], cell: '0,1:0,2', node: {
        text: '水平泳道\t开发\t乙\n\t设计\t甲', merges: horizontal.merges, rowHeights: [340, 260],
      },
    })
    expect(row.node.cellStyles).toEqual({ '0,0': title, '1,1': { bold: true }, '0,2': { italic: true } })
    expect(reorderTable(row.node, row.cell, 'row', 2).node).toEqual(horizontal)
  })

  it('泳道头尾和中间添加都保留全宽标题，第二格给出默认名称，反向删除不改原内容', () => {
    for (const at of [0, 1, 2]) {
      const col = changeTable(vertical, 'col', at, 1)
      expect(col.merges).toEqual({ '0,0': [1, 3] })
      expect(tableCells(col)[0]).toEqual(['垂直泳道', '', ''])
      expect(tableCells(col)[1][at]).toBe('泳道')
      expect(tableCells(col)[2][at]).toBe('')
      expect(col.cellStyles?.['0,0']).toEqual(title)
      expect(changeTable(col, 'col', at, -1)).toEqual(vertical)
      const row = changeTable(horizontal, 'row', at, 1)
      expect(row.merges).toEqual({ '0,0': [3, 1] })
      expect(tableCells(row).map(values => values[0])).toEqual(['水平泳道', '', ''])
      expect(tableCells(row)[at][1]).toBe('泳道')
      expect(row.cellStyles?.['0,0']).toEqual(title)
      expect(changeTable(row, 'row', at, -1)).toEqual(horizontal)
    }
  })

  it('删至单泳道后保存回读再添加，用户编辑过的标题仍居首且已重新合并', () => {
    const renamed = formatTable(setTableCell(horizontal, '0,0', '审批流程'), '0,0', { fill: '#ffaabb' })
    const one = changeTable(renamed, 'row', 0, -1)
    expect(one).toMatchObject({ rows: 1, text: '审批流程\t开发\t乙', cellStyles: { '0,0': { fill: '#ffaabb' } } })
    expect(one.merges).toBeUndefined()
    const saved = readCanvas(JSON.parse(JSON.stringify({ spaceBoard: 1, nodes: [one], edges: [] })), '项目/主页.md').nodes[0]
    const next = changeTableRange(saved, '0,1', 'row', 'before')
    expect(next).toMatchObject({ rows: 2, text: '审批流程\t泳道\t\n\t开发\t乙', merges: { '0,0': [2, 1] } })
    expect(next.singleLaneTitle).toBeUndefined()
    expect(next.cellStyles).toEqual({ '0,0': { fill: '#ffaabb' }, '1,2': { italic: true } })
  })

  it('仅剩一条时整表改色仍可扩展，删除标题行后普通名称上的粗体不会变成标题标志', () => {
    const one = changeTable(vertical, 'col', 1, -1)
    const colored = formatTable(one, undefined, { fill: '#abcdef' })
    expect(swimlaneAxis(colored)).toBe('col')
    expect(changeTable(colored, 'col', 1, 1)).toMatchObject({
      text: '垂直泳道\t\n设计\t泳道\n甲\t', merges: { '0,0': [1, 2] },
    })
    const deleted = changeTable(one, 'row', 0, -1)
    expect(swimlaneAxis(deleted)).toBeUndefined()
    expect(changeTable(deleted, 'col', 1, 1).text).toBe('设计\t\n甲\t')
    expect(deleted.swimlane).toBe('vertical')
  })

  it('单条泳道的标题标记只跟随原位标题，部分复制、重排、另做合并后不会错认普通格', () => {
    const one = changeTable(vertical, 'col', 1, -1)
    const plain = changeTable(splitTable(vertical, '0,0'), 'col', 1, -1)
    expect(plain.cellStyles).toEqual(one.cellStyles)
    expect(swimlaneAxis(plain)).toBeUndefined()
    const kept = copyTableSlice(one, '0,0:1,0')!
    expect(kept.singleLaneTitle).toBe(true)
    const moved = reorderTable(one, '0,0', 'row', 2).node
    const merged = mergeTable(one, '0,0:1,0')
    const shrunk = changeTableRange(one, '1,0:2,0', 'row', 'delete')
    for (const section of [moved, merged, shrunk, copyTableSlice(one, '0,0')!, copyTableSlice(one, '1,0:2,0')!]) {
      expect(section.singleLaneTitle).toBeUndefined()
      expect(swimlaneAxis(section)).toBeUndefined()
      expect(readCanvas({ spaceBoard: 1, nodes: [section], edges: [] }, '项目/主页.md').nodes).toHaveLength(1)
    }
    expect(swimlaneAxis(splitTable(merged, '0,0'))).toBeUndefined()
    expect(swimlaneAxis(changeTable(one, 'row', 1, 1))).toBe('col')
  })

  it('画板内粘贴结构化选区时仅原位的同向泳道标题能够覆盖并恢复单条标记', () => {
    const one = changeTable(horizontal, 'row', 1, -1)
    const plain = pasteTableSlice(one, '0,0', copyTableSlice(one, '0,1:0,2'))
    expect(plain.singleLaneTitle).toBeUndefined()
    expect(swimlaneAxis(plain)).toBeUndefined()
    const restored = pasteTableSlice(plain, '0,0', copyTableSlice(one, '0,0:0,1'))
    expect(swimlaneAxis(restored)).toBe('row')
    const body = pasteTableSlice(plain, '0,1', copyTableSlice(one, '0,0:0,1'))
    expect(swimlaneAxis(body)).toBeUndefined()
    const expanded = pasteTableSlice(one, '0,1', copyTableSlice(horizontal, '0,1:1,2'))
    expect(expanded.singleLaneTitle).toBeUndefined()
    expect(expanded.merges).toEqual(horizontal.merges)
  })

  it('粘贴一个带样式的值到标题只更新标题锚点，不产生阻碍删除的隐藏样式', () => {
    const pasted = pasteTableSlice(vertical, '0,0', copyTableSlice(vertical, '1,0'))
    expect(pasted.cellStyles?.['0,0']).toMatchObject({ bold: true })
    expect(pasted.cellStyles?.['0,1']).toBeUndefined()
    const one = changeTable(pasted, 'col', 0, -1)
    expect(one.text).toBe('设计\n开发\n乙')
    expect(swimlaneAxis(one)).toBe('col')
  })

  it('原始标题覆盖位置的独立文本和样式可拆回，空间不足时拒绝删除，不能丢弃内容', () => {
    const custom: TextNode = { ...vertical, text: '流程\t副标题\n设计\t开发\n甲\t乙',
      cellStyles: { ...vertical.cellStyles, '0,1': { ink: '#112233' } } }
    const moved = reorderTable(custom, '1,1:2,1', 'col', 0).node
    expect(moved.text).toBe('流程\t副标题\n开发\t设计\n乙\t甲')
    expect(moved.cellStyles?.['0,1']).toEqual({ ink: '#112233' })
    expect(changeTable(custom, 'col', 0, -1)).toBe(custom)
    const extra = changeTable(custom, 'col', 0, 1)
    expect(tableCellText(extra, '0,0')).toBe('流程 副标题')
    const restored = splitTable(changeTable(extra, 'col', 0, -1), '0,0')
    expect(restored.text).toBe(custom.text)
    expect(restored.cellStyles).toEqual(custom.cellStyles)
    const styled = { ...custom, text: vertical.text }
    expect(changeTable(styled, 'col', 1, -1)).toBe(styled)
    const spaced: TextNode = { ...extra, text: '流程\t\t副标题\n泳道\t设计\t开发\n\t甲\t乙',
      cellStyles: { '0,0': title, '0,2': { ink: '#112233' } } }
    const compressed = changeTable(spaced, 'col', 2, -1)
    expect(tableCells(compressed)[0]).toEqual(['流程', '副标题'])
    expect(compressed.cellStyles).toEqual({ '0,0': title, '0,1': { ink: '#112233' } })
  })

  it('正文中额外的合并仍受保护，不能把另一列插入合并中间', () => {
    const three = mergeTable(changeTable(vertical, 'col', 2, 1), '2,0:2,1')
    const selected = selectTableAxis(three, undefined, 'col', 0)
    expect(tableSelection(three, selected).fullCols).toEqual([0, 1])
    expect(reorderTable(three, '1,2:2,2', 'col', 1).node).toBe(three)
    const moved = reorderTable(three, selected, 'col', 3)
    expect(moved.node.merges).toEqual({ '0,0': [1, 3], '2,1': [1, 2] })
    expect(moved.node.text).toBe('垂直泳道\t\t\n泳道\t设计\t开发\n\t甲\t乙')
  })

  it('普通表格、局部合并和拆分或删除标题后的泳道仍按普通网格操作，归属字段保持不变', () => {
    const plain = { ...vertical, swimlane: undefined }
    expect(swimlaneAxis(plain)).toBeUndefined()
    expect(tableSelection(plain, selectTableAxis(plain, undefined, 'col', 0)).fullCols).toEqual([0, 1])
    const partial: TextNode = { ...vertical, cols: 3, colWidths: undefined }
    expect(swimlaneAxis(partial)).toBeUndefined()
    const split = splitTable(vertical, '0,0')
    const removed = changeTable(horizontal, 'col', 0, -1)
    expect(split.swimlane).toBe('vertical')
    expect(removed.swimlane).toBe('horizontal')
    expect(swimlaneAxis(split)).toBeUndefined()
    expect(swimlaneAxis(removed)).toBeUndefined()
    expect(changeTable(removed, 'row', 0, 1).text).toBe('\t\n设计\t甲\n开发\t乙')
    expect(changeTable(split, 'col', 0, 1).text).toBe('\t垂直泳道\t\n\t设计\t开发\n\t甲\t乙')
  })

  it('纯文本或画板内粘贴向外扩展，标题跟随整表变宽，已有和新写入的名称均保留', () => {
    const wider = pasteTable('改\t新\t更多', vertical, vertical, '2,1')!
    expect(wider).toMatchObject({
      cols: 4, merges: { '0,0': [1, 4] }, text: '垂直泳道\t\t\t\n设计\t开发\t泳道\t泳道\n甲\t改\t新\t更多',
    })
    const copied = copyTableSlice(horizontal, '0,1:1,2')
    const taller = pasteTableSlice(horizontal, '1,1', copied)
    expect(taller.text).toBe('水平泳道\t设计\t甲\n\t设计\t甲\n\t开发\t乙')
    expect(taller.merges).toEqual({ '0,0': [3, 1] })
    expect(taller.cellStyles?.['0,0']).toEqual(title)
    const single = changeTable(vertical, 'col', 0, -1)
    const pair = pasteTable('运维\t市场', single, single, '1,0')!
    expect(pair).toMatchObject({ merges: { '0,0': [1, 2] }, text: '垂直泳道\t\n运维\t市场\n乙\t' })
    expect(pair.singleLaneTitle).toBeUndefined()
    expect(readCanvas({ spaceBoard: 1, nodes: [wider, taller], edges: [] }, '项目/主页.md').nodes).toHaveLength(2)
  })
})
