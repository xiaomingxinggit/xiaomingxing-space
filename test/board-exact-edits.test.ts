import { describe, expect, it } from 'vitest'
import { readCanvas } from '../shared/canvas-format'
import type { TextNode } from '../src/canvas/boardModel'
import { changeTable, setTableCell, splitTable, tableCellText } from '../src/canvas/boardTable'
import { remapRuns } from '../src/canvas/textRuns'

const href = 'https://example.com/'

describe('按原文中的实际编辑范围移动字形与链接', () => {
  it('两个相同的字，删前一个保留后一个的链接，删后一个移除链接', () => {
    const runs = [{ from: 1, to: 2, href }]
    expect(remapRuns('好好', '好', runs, { from: 0, to: 1 })).toEqual([{ from: 0, to: 1, href }])
    expect(remapRuns('好好', '好', runs, { from: 1, to: 2 })).toBeUndefined()
  })

  it('按 UTF-16 位置删除中间的表情，保留两侧区间', () => {
    const runs = [{ from: 0, to: 2, italic: true }, { from: 2, to: 4, bold: true }, { from: 4, to: 6, href }]
    expect(remapRuns('🙂🙂🙂', '🙂🙂', runs, { from: 2, to: 4 })).toEqual([
      { from: 0, to: 2, italic: true }, { from: 2, to: 4, href },
    ])
  })

  it('内部插入和区间内替换沿用字形，首尾新增的同字不继承字形', () => {
    const runs = [{ from: 0, to: 2, bold: true }]
    expect(remapRuns('好好', '好好好', runs, { from: 0, to: 0 })).toEqual([{ from: 1, to: 3, bold: true }])
    expect(remapRuns('好好', '好好好', runs, { from: 2, to: 2 })).toEqual(runs)
    for (const edit of [{ from: 1, to: 1 }, { from: 0, to: 2 }]) {
      expect(remapRuns('好好', '好好好', runs, edit)).toEqual([{ from: 0, to: 3, bold: true }])
    }
  })

  it('前后文不符、边界非法或新旧长度不相容时按文本差异推断', () => {
    const runs = [{ from: 0, to: 1, bold: true }, { from: 1, to: 2, href }, { from: 2, to: 3, italic: true }]
    for (const edit of [{ from: 0, to: 1 }, { from: 2, to: 3 }, { from: -1, to: 2 }, { from: 1, to: 4 },
      { from: 2, to: 1 }, { from: 1.5, to: 2 }]) {
      expect(remapRuns('甲好乙', '甲乙', runs, edit)).toEqual([
        { from: 0, to: 1, bold: true }, { from: 1, to: 2, italic: true },
      ])
    }
    expect(remapRuns('好好好', '好', runs, { from: 1, to: 2 })).toEqual([{ from: 0, to: 1, bold: true }])
    expect(remapRuns('好好好', '好好', runs, { from: 0.5, to: 1.5 })).toEqual([
      { from: 0, to: 1, bold: true }, { from: 1, to: 2, href },
    ])
    const emoji = [{ from: 2, to: 4, href }]
    expect(remapRuns('🙂🙂', '🙂', emoji, { from: 1, to: 3 })).toBeUndefined()
  })
})

describe('合并单元格中的实际编辑范围', () => {
  const grid: TextNode = {
    id: 'grid', type: 'text', shape: 'table', x: 0, y: 0, width: 360, height: 64, rows: 1, cols: 3,
    text: '好\t好\t好', merges: { '0,0': [1, 3] }, cellStyles: {
      '0,0': { fill: '#EEEEEE', runs: [{ from: 0, to: 1, bold: true }] },
      '0,1': { runs: [{ from: 0, to: 1, italic: true }] },
      '0,2': { runs: [{ from: 0, to: 1, href }] },
    },
  }

  it('单格和合并格都用原格的局部位置映射链接', () => {
    const node = { ...grid, text: '好\t好\t好好', cellStyles: { '0,2': { runs: [{ from: 1, to: 2, href }] } } }
    const merged = setTableCell(node, '0,2', '好 好 好', undefined, { from: 4, to: 5 })
    const single = setTableCell(splitTable(node, '0,0'), '0,2', '好', undefined, { from: 0, to: 1 })
    for (const result of [merged, single]) {
      expect(result.text).toBe('好\t好\t好')
      expect(result.cellStyles).toEqual({ '0,2': { runs: [{ from: 0, to: 1, href }] } })
    }
  })

  it('删除同文的首格或中间格及其分隔符，未删除的字保留在原格', () => {
    const first = setTableCell(grid, '0,0', '好 好', undefined, { from: 0, to: 2 })
    expect(first.text).toBe('\t好\t好')
    expect(first.cellStyles).toEqual({ ...grid.cellStyles, '0,0': { fill: '#EEEEEE' } })
    const middle = setTableCell(grid, '0,0', '好 好', undefined, { from: 2, to: 4 })
    expect(middle.text).toBe('好\t\t好')
    expect(middle.cellStyles).toEqual({ '0,0': grid.cellStyles!['0,0'], '0,2': grid.cellStyles!['0,2'] })
  })

  it('只删除中间格的文字，拆分后再删掉中间列也能保留右格文字和链接', () => {
    const node = { ...grid, text: 'A\tB\tC', cellStyles: { '0,2': { runs: [{ from: 0, to: 1, bold: true, href }] } } }
    for (const edit of [undefined, { from: 2, to: 3 }]) {
      const next = setTableCell(node, '0,0', 'A  C', undefined, edit)
      expect(tableCellText(next, '0,0')).toBe('A C')
      const split = splitTable(next, '0,0')
      expect(split.text).toBe('A\t\tC')
      expect(split.cellStyles).toEqual(node.cellStyles)
      const table = changeTable(split, 'col', 1, -1)
      const saved = JSON.stringify({ spaceBoard: 1, nodes: [table], edges: [] })
      expect(readCanvas(JSON.parse(saved), '项目/主页.md').nodes[0]).toMatchObject({
        text: 'A\tC', cols: 2, cellStyles: { '0,1': { runs: [{ from: 0, to: 1, bold: true, href }] } },
      })
    }
  })

  it('只删除首格或末格文字，去掉不再需要的显示分隔符', () => {
    const first = setTableCell(grid, '0,0', ' 好 好', undefined, { from: 0, to: 1 })
    expect(first.text).toBe('\t好\t好')
    expect(first.cellStyles).toEqual({ ...grid.cellStyles, '0,0': { fill: '#EEEEEE' } })
    const last = setTableCell(grid, '0,0', '好 好 ', undefined, { from: 4, to: 5 })
    expect(last.text).toBe('好\t好\t')
    expect(last.cellStyles).toEqual({ '0,0': grid.cellStyles!['0,0'], '0,1': grid.cellStyles!['0,1'] })
  })

  it('删掉整格和右格的前半段，剩下的同字及其样式仍归右格', () => {
    const node = { ...grid, text: '好\t好\t好好', cellStyles: {
      '0,1': { runs: [{ from: 0, to: 1, italic: true }] },
      '0,2': { bold: true, runs: [{ from: 1, to: 2, href }] },
    } }
    const next = setTableCell(node, '0,0', '好 好', undefined, { from: 2, to: 5 })
    expect(next.text).toBe('好\t\t好')
    expect(next.cellStyles).toEqual({ '0,2': { bold: true, runs: [{ from: 0, to: 1, href }] } })
  })

  it('选中间格连同两侧分隔符，替换内容保留分隔符时不折叠相邻原格', () => {
    const next = setTableCell(grid, '0,0', '好 新 好', undefined, { from: 1, to: 4 })
    expect(next.text).toBe('好\t新\t好')
    expect(next.cellStyles).toEqual(grid.cellStyles)
    const removed = setTableCell(grid, '0,0', '好 好', undefined, { from: 1, to: 4 })
    expect(removed.text).toBe('好\t\t好')
    expect(removed.cellStyles).toEqual({ '0,0': grid.cellStyles!['0,0'], '0,2': grid.cellStyles!['0,2'] })
  })

  it('分隔符前后各插入一个空格时，按光标位置区分原格', () => {
    const left = setTableCell(grid, '0,0', '好  好 好', undefined, { from: 1, to: 1 })
    expect(left.text).toBe('好 \t好\t好')
    expect(left.cellStyles).toEqual(grid.cellStyles)
    const right = setTableCell(grid, '0,0', '好  好 好', undefined, { from: 2, to: 2 })
    expect(right.text).toBe('好\t 好\t好')
    expect(right.cellStyles?.['0,1'].runs).toEqual([{ from: 1, to: 2, italic: true }])
  })

  it('跨格删除后即使结果等于原格内容，也只保留未删除文字的字形和链接', () => {
    const node = { ...grid, text: '好\t好好\t好好', cellStyles: {
      '0,1': { runs: [{ from: 0, to: 1, bold: true }] }, '0,2': { runs: [{ from: 1, to: 2, href }] },
    } }
    const next = setTableCell(node, '0,0', '好 好好', undefined, { from: 3, to: 6 })
    expect(next.text).toBe('好\t好好\t')
    expect(next.cellStyles).toEqual({ '0,1': { runs: [{ from: 0, to: 1, bold: true }, { from: 1, to: 2, href }] } })
  })

  it('过期的编辑范围不改变合并格原有的分组', () => {
    const next = setTableCell(grid, '0,0', '好 好 新', undefined, { from: 0, to: 2 })
    expect(next.text).toBe('好\t好\t新')
    expect(next.cellStyles).toEqual(grid.cellStyles)
  })
})
