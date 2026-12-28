import { describe, expect, it } from 'vitest'
import type { CanvasDocument } from '../shared/board-types'
import { readCanvas } from '../shared/canvas-format'
import { findOccurrences, matchItems, nextOccurrence, replaceText } from '../src/canvas/boardFind'
import type { TextNode } from '../src/canvas/boardModel'
import { splitTable, tableDrawing } from '../src/canvas/boardTable'

const table: TextNode = {
  id: 'table', type: 'text', shape: 'table', x: 10, y: 50, width: 480, height: 180, rows: 3, cols: 3,
  tableTitle: '😃稿件', text: '甲\t😀稿\t同稿\r\n\t稿稿\t外\r\n乙\t余\t保留',
  merges: { '0,0': [2, 2] }, cellStyles: {
    '0,0': { list: 'number' }, '0,1': { list: 'quote', fill: '#dfeefa' }, '1,1': { italic: true },
  },
}
const board = (patch: Partial<TextNode> = {}): CanvasDocument => ({ spaceBoard: 1, nodes: [{ ...table, ...patch }], edges: [] })

describe('检索合并单元格与独立标题', () => {
  it('按原文顺序返回各格命中，覆盖格定位到可见锚点，显示位置包含列表、前文、表情和空格', () => {
    const hits = findOccurrences(board(), '稿')
    expect(hits.map(hit => [hit.field, hit.cell, hit.from, hit.to, hit.displayFrom])).toEqual([
      ['tableTitle', undefined, 2, 3, 2], ['text', '0,0', 4, 5, 7], ['text', '0,2', 7, 8, 1],
      ['text', '0,0', 11, 12, 9], ['text', '0,0', 12, 13, 10],
    ])
    expect(tableDrawing(table).cells[0].text).toBe('1. 甲 😀稿 稿稿')
    expect(findOccurrences(board(), '甲 😀稿')).toEqual([])
    expect(findOccurrences(board(), '1.')).toEqual([])
    expect(matchItems(board(), '稿件')).toMatchObject([{ id: 'table', replaceable: true }])
    expect(matchItems(board(), '稿件')[0].text).toContain('😃稿件')
  })

  it('合并格首格和夹在中间的格为空时不生成额外分隔空格，多个合并区域独立定位', () => {
    const doc = board({ tableTitle: undefined, text: '\t甲\t稿\r\n\t稿\t乙稿\r\n稿',
      merges: { '0,0': [2, 2], '0,2': [2, 1] } })
    expect(findOccurrences(doc, '稿').map(hit => [hit.cell, hit.displayFrom])).toEqual([
      ['0,2', 0], ['0,0', 5], ['0,2', 3], ['2,0', 0],
    ])
  })

  it('单次替换只写覆盖格的原始片段，保留回车换行与局部样式，拆分后可逐格读取', () => {
    const doc = board()
    const hit = findOccurrences(doc, '稿')[3]
    const next = replaceText(doc, '稿', '新\t\n稿', hit)
    expect(next.nodes[0]).toEqual({ ...table, text: '甲\t😀稿\t同稿\r\n\t新 稿稿\t外\r\n乙\t余\t保留' })
    const remaining = findOccurrences(next, '稿')
    expect(nextOccurrence(remaining, hit, 3, '新\t\n稿')).toBe(4)
    expect(remaining[4]).toMatchObject({ cell: '0,0', displayFrom: 12 })
    const separate = splitTable(next.nodes[0], '0,1')
    expect(tableDrawing(separate).cells[1]).toMatchObject({ text: '│ 😀稿', style: { fill: '#dfeefa' } })
    expect(tableDrawing(separate).cells[4]).toMatchObject({ text: '新 稿稿', style: { italic: true } })
    expect(readCanvas(next, '项目/主页.md')).toEqual(next)
    expect(doc.nodes[0]).toEqual(table)
  })

  it('标题与正文即使在相同位置命中也按字段替换，标题替换后按单行的实际长度前进', () => {
    const doc = board({ tableTitle: '稿稿', text: '稿\t稿' })
    const hits = findOccurrences(doc, '稿')
    const next = replaceText(doc, '稿', '初\r\n稿', hits[0])
    expect(next.nodes[0]).toEqual({ ...table, text: '稿\t稿', tableTitle: '初 稿稿' })
    expect(nextOccurrence(findOccurrences(next, '稿'), hits[0], 0, '初\r\n稿')).toBe(1)
    const erased = replaceText(doc, '稿稿', '')
    expect(erased.nodes[0].tableTitle).toBeUndefined()
    expect(erased.nodes[0]).toMatchObject({ text: '稿\t稿', merges: table.merges, cellStyles: table.cellStyles })
    expect(replaceText(board({ tableTitle: '稿 稿' }), '稿', '').nodes[0].tableTitle).toBeUndefined()
  })

  it('全部替换保留未命中的隐藏格与样式，锁定和组合锁定同时保护标题和正文', () => {
    const doc = board()
    const next = replaceText(doc, '稿', '终')
    expect(next.nodes[0]).toEqual({ ...table, tableTitle: '😃终件', text: '甲\t😀终\t同终\r\n\t终终\t外\r\n乙\t余\t保留' })
    const locked = board({ locked: true })
    expect(findOccurrences(locked, '稿').map(hit => hit.replaceable)).toEqual([false, false, false, false, false])
    expect(replaceText(locked, '稿', '终')).toBe(locked)
    const grouped = board({ group: 'same' })
    grouped.nodes.push({ ...table, id: 'other', group: 'same', locked: true })
    expect(replaceText(grouped, '稿', '终')).toBe(grouped)
  })

  it('标题超过存储上限时整次拒绝，恰好 512 个 UTF-16 单元时可保存回读', () => {
    const doc = board({ tableTitle: '文'.repeat(510) + '稿' })
    expect(() => replaceText(doc, '稿', '🙂字')).toThrow(/标题.*512/)
    expect(doc.nodes[0]).toMatchObject({ text: table.text, tableTitle: '文'.repeat(510) + '稿' })
    const next = replaceText(doc, '稿', '🙂')
    expect(next.nodes[0].tableTitle).toBe('文'.repeat(510) + '🙂')
    expect(readCanvas(next, '项目/主页.md')).toEqual(next)
  })
})
