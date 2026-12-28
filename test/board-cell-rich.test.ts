import { describe, expect, it } from 'vitest'
import { readCanvas } from '../shared/canvas-format'
import { findOccurrences, replaceText } from '../src/canvas/boardFind'
import { tableCells, type TextNode } from '../src/canvas/boardModel'
import {
  changeTable, copyTableSlice, formatTable, formatTableText, mergeTable, pasteTable, pasteTableSlice,
  reorderTable, setTableCell, splitTable, tableCellNode, tableDrawing, tableTextNode,
} from '../src/canvas/boardTable'

const grid: TextNode = {
  id: 'grid', type: 'text', shape: 'table', x: 10, y: 20, width: 720, height: 192, rows: 3, cols: 3,
  text: 'qwer\t🙂甲\t\r\n\t乙丙\t保留\r\n尾',
}
const href = 'https://example.com/文档'
const saved = (node: object) => readCanvas(JSON.parse(JSON.stringify({
  spaceBoard: 1, nodes: [node], edges: [],
})), '项目/主页.md').nodes[0]

describe('原格文字与排版的存储', () => {
  const merged: TextNode = { ...grid, merges: { '0,0': [2, 2] } }

  it('独立保存整表默认排版与合并区域内各原格的样式，允许不补齐末行空格', () => {
    const node: TextNode = { ...merged, vertical: 'top', textAngle: 270, highlight: '#CCCCFF', cellStyles: {
      '0,1': { vertical: 'bottom', textAngle: 0, highlight: 'transparent', runs: [
        { from: 0, to: 2, size: 18, ink: '#123456' }, { from: 2, to: 3, bold: false, href },
      ] },
      '1,1': { runs: [{ from: 1, to: 2, highlight: '#FFEEDD' }] },
      '2,2': { textAngle: 90, vertical: 'middle' },
    } }
    expect(saved(node)).toEqual(node)
    expect(saved(grid)).toEqual(grid)
  })

  it('按原格 UTF-16 长度校验，不能跨格、跨代理对或把局部区间直接写到整张表', () => {
    const run = { from: 0, to: 2, italic: true }
    for (const patch of [{ runs: [run] }, { runs: [] }, { textAngle: 45 }, { vertical: 'center' }, { highlight: 'red' }]) {
      expect(() => saved({ ...merged, ...patch })).toThrow()
    }
    for (const style of [{ textAngle: -90 }, { vertical: 'center' }, { highlight: '#123' }, { href },
      { runs: null }, { runs: [run, run] }, { runs: [{ ...run, from: 1 }] }, { runs: [{ ...run, to: 4 }] },
      { runs: [{ ...run, href: 'javascript:alert(1)' }] }, { runs: [{ ...run, size: 0 }] }]) {
      expect(() => saved({ ...merged, cellStyles: { '0,1': style } })).toThrow()
    }
    for (const id of ['0,2', '1,0', '2,0', '2,2']) {
      expect(() => saved({ ...merged, cellStyles: { [id]: { runs: [run] } } })).toThrow()
    }
  })
})

describe('按选区排版', () => {
  const rich: TextNode = { ...grid, bold: true, align: 'left', size: 14, vertical: 'top', cellStyles: {
    '0,0': { runs: [{ from: 2, to: 4, bold: false, href }] },
    '0,1': { runs: [{ from: 2, to: 3, italic: true }] },
    '1,1': { ink: '#112233', runs: [{ from: 1, to: 2, size: 30 }] },
  } }

  it('整格和整表修改只覆盖同一项的局部属性，链接与其他字符样式独立', () => {
    const cell = formatTable(rich, '0,0', { bold: true, vertical: 'bottom', textAngle: 270 })
    expect(cell.cellStyles?.['0,0']).toEqual({
      bold: true, vertical: 'bottom', textAngle: 270, runs: [{ from: 2, to: 4, href }],
    })
    const table = formatTable(cell, undefined, { textAngle: 180, vertical: 'middle', highlight: '#ABCDEF', italic: false })
    expect(table).toMatchObject({ textAngle: 180, vertical: 'middle', highlight: '#ABCDEF' })
    expect(table.cellStyles).toEqual({
      '0,0': { bold: true, runs: [{ from: 2, to: 4, href }] }, '1,1': rich.cellStyles!['1,1'],
    })
    expect(saved(table)).toEqual(table)
  })

  it('在选区中叠加字形和高亮，段落与旋转仍属整个格，投影不携带表格数据', () => {
    const next = formatTableText(rich, '0,0', { from: 1, to: 3 }, {
      underline: true, highlight: '#FFCC00', size: 18, align: 'right', textAngle: 90, list: 'number',
    })
    const style = { underline: true, highlight: '#FFCC00', size: 18 }
    const runs = [
      { from: 1, to: 2, ...style }, { from: 2, to: 3, ...style, bold: false, href },
      { from: 3, to: 4, bold: false, href },
    ]
    expect(next.cellStyles?.['0,0']).toEqual({ runs, align: 'right', textAngle: 90, list: 'number' })
    expect(tableCellNode(next, '0,0').shape).toBe('table')
    expect(tableCellNode(next, '0,0').runs).toBeUndefined()
    const projected = tableTextNode(next, '0,0')
    expect(projected).toMatchObject({
      id: grid.id, type: 'text', shape: 'text', autoWidth: false, text: 'qwer', list: 'number', runs,
      align: 'right', vertical: 'top', size: 14, textAngle: 90, bold: true,
    })
    expect(projected.cellStyles).toBeUndefined()
    expect(tableDrawing(next).cells[0]).toMatchObject({ text: '1. qwer', textNode: projected })
    expect(saved(next)).toEqual(next)
    expect(rich.cellStyles?.['0,0']).toEqual({ runs: [{ from: 2, to: 4, bold: false, href }] })
  })

  it('整段字形落在格上，整段链接写入区间，取消链接不影响局部颜色', () => {
    const all = { from: 0, to: 4 }
    const colored = formatTableText(rich, '0,0', { from: 2, to: 4 }, { ink: '#FF2211' })
    const linked = formatTableText(colored, '0,0', all, { bold: true, href })
    expect(linked.cellStyles?.['0,0']).toEqual({
      bold: true, runs: [{ from: 0, to: 2, href }, { from: 2, to: 4, ink: '#FF2211', href }],
    })
    const cleared = formatTableText(linked, '0,0', all, { href: undefined })
    expect(cleared.cellStyles?.['0,0']).toEqual({ bold: true, runs: [{ from: 2, to: 4, ink: '#FF2211' }] })
    expect(formatTableText(cleared, '0,0', undefined, { ink: '#112233' }).cellStyles?.['0,0'])
      .toEqual({ bold: true, ink: '#112233' })
  })

  it('合并后显示原格字色和区间，跨格选区按原文拆开，不格式化显示时补的分隔空格', () => {
    const merged = mergeTable(rich, '0,0:1,1')
    const text = tableTextNode(merged, '1,1')
    expect(text.text).toBe('qwer 🙂甲 乙丙')
    expect(text.runs).toEqual([
      { from: 2, to: 4, bold: false, href }, { from: 7, to: 8, italic: true },
      { from: 9, to: 10, ink: '#112233' }, { from: 10, to: 11, ink: '#112233', size: 30 },
    ])
    expect(tableDrawing(merged).cells[0].textNode).toEqual(text)
    expect(splitTable(merged, '1,1')).toEqual(rich)
    const edited = formatTableText(merged, '1,1', { from: 3, to: 10 }, { strike: true })
    expect(edited.text).toBe(grid.text)
    expect(edited.cellStyles).toEqual({
      '0,0': { runs: [{ from: 2, to: 3, bold: false, href }, { from: 3, to: 4, bold: false, href, strike: true }] },
      '0,1': { runs: [{ from: 0, to: 2, strike: true }, { from: 2, to: 3, italic: true, strike: true }] },
      '1,1': { ink: '#112233', runs: [{ from: 0, to: 1, strike: true }, { from: 1, to: 2, size: 30 }] },
    })
    const split = splitTable(saved(edited), '0,0')
    expect(split.cellStyles).toEqual(edited.cellStyles)
    expect(tableDrawing(split).cells[1].textNode).toMatchObject({ text: '🙂甲', runs: edited.cellStyles!['0,1'].runs })
  })

  it('锁定、过期的选区或截断代理对的选区不产生格式写入', () => {
    const locked = { ...rich, locked: true }
    expect(formatTableText(locked, '0,0', { from: 1, to: 2 }, { bold: false })).toBe(locked)
    for (const range of [{ from: 1, to: 2 }, { from: 0, to: 4 }, { from: -1, to: 2 }, { from: 2, to: 0 }]) {
      expect(formatTableText(rich, '0,1', range, { italic: false })).toBe(rich)
    }
    expect(formatTableText(rich, '9,9', { from: 0, to: 1 }, { bold: true })).toBe(rich)
    expect(formatTableText(rich, '0,0', { from: 0, to: 1 }, { href: 'javascript:alert(1)' })).toBe(rich)
  })

  it('泳道合并标题的整格格式覆盖已有副标题，不占用空白标题格', () => {
    const lane: TextNode = { ...grid, swimlane: 'vertical', merges: { '0,0': [1, 3] } }
    const styled = formatTable(lane, '0,0', { bold: true, size: 24 })
    expect(tableTextNode(styled, '0,1').runs).toBeUndefined()
    expect(styled.cellStyles?.['0,1']).toEqual({ bold: true, size: 24 })
    expect(styled.cellStyles?.['0,2']).toBeUndefined()
    const shrunk = changeTable(styled, 'col', 2, -1)
    expect(shrunk.cols).toBe(2)
    expect(tableTextNode(shrunk, '0,0')).toMatchObject({ bold: true, size: 24, text: 'qwer 🙂甲' })
    expect(saved(shrunk)).toEqual(shrunk)
  })
})

describe('编辑、移动和粘贴格式区间', () => {
  const rich: TextNode = { ...grid, cellStyles: {
    '0,0': { runs: [{ from: 2, to: 4, bold: true }] },
    '0,1': { fill: '#EEEEEE', runs: [{ from: 2, to: 3, href }] },
    '1,1': { runs: [{ from: 0, to: 1, italic: true }] },
  } }
  const merged = mergeTable(rich, '0,0:1,1')

  it('单格插入、覆盖和清空后只移动该格区间，清空保留格底色', () => {
    const added = setTableCell(rich, '0,0', 'qwe新r')
    expect(added.cellStyles?.['0,0'].runs).toEqual([{ from: 2, to: 5, bold: true }])
    const replaced = setTableCell(added, '0,1', '🙂新值')
    expect(replaced.cellStyles?.['0,1'].runs).toEqual([{ from: 2, to: 4, href }])
    const cleared = setTableCell(replaced, '0,0;0,1', '')
    expect(cleared.cellStyles).toEqual({ '0,1': { fill: '#EEEEEE' }, '1,1': rich.cellStyles!['1,1'] })
    expect(saved(cleared)).toEqual(cleared)
  })

  it('编辑合并格中的一个原格不折叠其他原格，分隔空格消失时保留两侧样式', () => {
    const inserted = setTableCell(merged, '1,1', 'qwer 🙂新甲 乙丙')
    const split = splitTable(inserted, '0,0')
    expect(tableCells(split)).toEqual([['qwer', '🙂新甲', ''], ['', '乙丙', '保留'], ['尾', '', '']])
    expect(split.cellStyles).toEqual({ ...rich.cellStyles, '0,1': { fill: '#EEEEEE', runs: [{ from: 3, to: 4, href }] } })
    const joined = setTableCell(inserted, '0,0', 'qwer🙂新甲 乙丙')
    expect(tableCells(joined)).toEqual([['qwer🙂新甲', '', ''], ['', '乙丙', '保留'], ['尾', '', '']])
    expect(joined.cellStyles).toEqual({
      '0,0': { runs: [{ from: 2, to: 4, bold: true }, { from: 7, to: 8, href }] },
      '0,1': { fill: '#EEEEEE' }, '1,1': rich.cellStyles!['1,1'],
    })
    expect(saved(joined)).toEqual(joined)
    expect(splitTable(merged, '0,0')).toEqual(rich)
  })

  it('删除整个中段不搬动其他原格，清空合并内容时所有已失效的区间都被移除', () => {
    const deleted = setTableCell(merged, '0,0', 'qwer 乙丙')
    expect(tableCells(deleted)[0]).toEqual(['qwer', '', ''])
    expect(tableCells(deleted)[1]).toEqual(['', '乙丙', '保留'])
    expect(deleted.cellStyles).toEqual({ ...rich.cellStyles, '0,1': { fill: '#EEEEEE' } })
    const empty = setTableCell(merged, '0,0', '')
    expect(empty.cellStyles).toEqual({ '0,1': { fill: '#EEEEEE' } })
    expect(saved(empty)).toEqual(empty)
  })

  it('插删、移行、复制和粘贴同步映射隐藏格及其文字区间', () => {
    const moved = reorderTable(merged, '0,0', 'row', 3).node
    expect(moved.cellStyles?.['1,1']).toEqual(rich.cellStyles!['0,1'])
    const expanded = changeTable(moved, 'col', 1, 1)
    expect(expanded.cellStyles?.['1,2']).toEqual(rich.cellStyles!['0,1'])
    const shrunk = changeTable(expanded, 'col', 1, -1)
    expect(shrunk.cellStyles).toEqual(moved.cellStyles)
    const pasted = pasteTableSlice(grid, '1,1', copyTableSlice(shrunk, '1,0'))
    expect(tableCells(pasted)[1]).toEqual(['', 'qwer', '🙂甲'])
    expect(pasted.cellStyles?.['1,2']).toEqual(rich.cellStyles!['0,1'])
    expect(tableTextNode(pasted, '2,2').runs).toEqual([
      { from: 2, to: 4, bold: true }, { from: 7, to: 8, href }, { from: 9, to: 10, italic: true },
    ])
    expect(saved(pasted)).toEqual(pasted)
  })

  it('纯文本粘贴按实际原格移动样式，带格式单格填充多个合并目标不向隐藏空格复制区间', () => {
    const plain = pasteTable('wer\t\n\t乙丙', grid, merged, '0,0')!
    expect(plain.cellStyles).toEqual({
      '0,0': { runs: [{ from: 1, to: 3, bold: true }] }, '0,1': { fill: '#EEEEEE' }, '1,1': rich.cellStyles!['1,1'],
    })
    expect(saved(plain)).toEqual(plain)
    const pasted = pasteTableSlice(merged, '0,0;2,1', copyTableSlice(rich, '0,1'))
    expect(tableCells(pasted)).toEqual([['🙂甲', '', ''], ['', '', '保留'], ['尾', '🙂甲', '']])
    for (const id of ['0,0', '2,1']) expect(pasted.cellStyles?.[id]).toEqual(rich.cellStyles!['0,1'])
    for (const id of ['0,1', '1,0', '1,1']) expect(pasted.cellStyles?.[id]?.runs).toBeUndefined()
    expect(saved(pasted)).toEqual(pasted)
  })

  it('新粘贴的单格恰好等于合并展示值也可替换全部样式，重复填充前拦截过大的样式', () => {
    const source: TextNode = { ...grid, rows: 1, cols: 1, text: 'qwer 🙂甲 乙丙',
      cellStyles: { '0,0': { runs: [{ from: 5, to: 11, underline: true }] } } }
    const pasted = pasteTableSlice(merged, '0,0', source)
    expect(tableTextNode(pasted, '1,1').runs).toEqual([{ from: 5, to: 11, underline: true }])
    expect(saved(pasted)).toEqual(pasted)
    const long = { ...source, cellStyles: { '0,0': { runs: [0, 1, 2].map(from => ({
      from, to: from + 1, href: 'https://example.com/' + 'a'.repeat(3000),
    })) } } }
    expect(() => pasteTableSlice({ ...grid, rows: 24, cols: 24 }, '0,0:23,23', long)).toThrow(/4 MB/)
  })

  it('跨表粘贴保留来源的默认字形和段落，目标表同名属性不覆盖局部字形差异', () => {
    const from: TextNode = { ...rich, vertical: 'bottom', textAngle: 270, align: 'right', size: 20, ink: '#AABBCC' }
    const target: TextNode = { ...grid, bold: true, highlight: '#FFCC00', list: 'bullet', vertical: 'top', size: 14 }
    for (const selected of ['0,0', '0,0:0,1']) {
      const pasted = pasteTableSlice(target, '1,1', copyTableSlice(from, selected))
      const cell = tableTextNode(pasted, '1,1')
      expect(cell).toMatchObject({
        text: 'qwer', bold: false, size: 20, ink: '#AABBCC', align: 'right', vertical: 'bottom', textAngle: 270,
        highlight: 'transparent', runs: [{ from: 2, to: 4, bold: true }],
      })
      expect(cell.list).toBeUndefined()
      expect(tableTextNode(pasted, '0,0')).toMatchObject({ bold: true, list: 'bullet', size: 14, highlight: '#FFCC00' })
      expect(saved(pasted)).toEqual(pasted)
    }
  })
})

describe('表格富文本查找替换', () => {
  const table: TextNode = {
    ...grid, text: '稿甲稿\t🙂稿\t外\r\n\t稿稿\t不动\r\n尾', tableTitle: '稿',
    merges: { '0,0': [2, 2] }, cellStyles: {
      '0,0': { list: 'bullet', runs: [{ from: 1, to: 2, bold: true }] },
      '0,1': { runs: [{ from: 2, to: 3, href }] },
      '1,1': { runs: [{ from: 1, to: 2, size: 23 }] },
    },
  }
  const board = { spaceBoard: 1 as const, nodes: [table], edges: [] }

  it('仅替换合并区的某次命中，按原格偏移更新格式，标题和其他格不变', () => {
    const hits = findOccurrences(board, '稿')
    expect(hits.map(hit => hit.displayFrom)).toEqual([0, 2, 4, 8, 10, 11])
    const next = replaceText(board, '稿', '前\t后', hits[4]).nodes[0]
    expect(next).toMatchObject({ text: '稿甲稿\t🙂稿\t外\r\n\t前 后稿\t不动\r\n尾', tableTitle: '稿' })
    expect(next.cellStyles).toEqual({ ...table.cellStyles, '1,1': { runs: [{ from: 3, to: 4, size: 23 }] } })
    expect(saved(next)).toEqual(next)
  })

  it('全部替换按每次命中更新样式，删除命中后清除失效区间，不改变换行编码', () => {
    const next = replaceText(board, '稿', '🙂稿').nodes[0]
    expect(next.cellStyles).toEqual({
      '0,0': { list: 'bullet', runs: [{ from: 3, to: 4, bold: true }] },
      '0,1': { runs: [{ from: 2, to: 5, href }] },
      '1,1': { runs: [{ from: 3, to: 6, size: 23 }] },
    })
    expect(saved(next)).toEqual(next)
    const removed = replaceText(board, '稿', '').nodes[0]
    expect(removed).toMatchObject({ text: '甲\t🙂\t外\r\n\t\t不动\r\n尾' })
    expect(removed.cellStyles).toEqual({ '0,0': { list: 'bullet', runs: [{ from: 0, to: 1, bold: true }] } })
    expect(saved(removed)).toEqual(removed)
    expect(table.cellStyles?.['1,1'].runs).toEqual([{ from: 1, to: 2, size: 23 }])
  })
})
