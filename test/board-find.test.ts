import { describe, expect, it } from 'vitest'
import type { CanvasDocument, CanvasNode } from '../shared/board-types'
import { readCanvas } from '../shared/canvas-format'
import { createNode } from '../src/canvas/boardModel'
import { findOccurrences, matchItems, replaceText } from '../src/canvas/boardCommands'

const at = { x: 80, y: 40 }
const board = (...nodes: CanvasNode[]): CanvasDocument => ({ spaceBoard: 1, nodes, edges: [] })

describe('画板逐处查找与替换', () => {
  it('旧导图中的换行不影响搜索高亮，也不改变替换位置', () => {
    const doc = board({ ...createNode('mind', at, '甲\r\n乙丙'), description: '丁\r\n乙己' })
    const hits = findOccurrences(doc, '乙')
    expect(hits.map(hit => [hit.field, hit.from, hit.displayFrom])).toEqual([['text', 3, 2], ['description', 3, 2]])
    expect(replaceText(doc, '乙', '新', hits[1]).nodes[0]).toMatchObject({ text: '甲\r\n乙丙', description: '丁\r\n新己' })
  })

  it('同一元素逐处计数，按原文的 UTF-16 位置定位，正文与描述分开匹配', () => {
    const doc = board({ ...createNode('mind', at, '🙂A.a.a.a'), description: 'a.A' })
    expect(findOccurrences(doc, 'a.a').map(m => [m.field, m.from, m.to])).toEqual([
      ['text', 2, 5], ['text', 6, 9], ['description', 0, 3],
    ])
    expect(findOccurrences(doc, '  ')).toEqual([])
    expect(findOccurrences(doc, 'a · a')).toEqual([])
    expect(matchItems(doc, 'a.a')).toHaveLength(1)
    const hits = findOccurrences(doc, 'a.a')
    expect(replaceText(doc, 'a.a', '$&', hits[1]).nodes[0]).toMatchObject({ text: '🙂A.a.$&', description: 'a.A' })
    expect(replaceText(doc, 'a.a', '$1', hits[2]).nodes[0]).toMatchObject({ text: '🙂A.a.a.a', description: '$1' })
  })

  it('替换跨越样式分段时保留每段、链接与两侧内容，表情不会被分开', () => {
    const node = { ...createNode('text', at, '甲乙甲乙尾'), runs: [
      { from: 0, to: 1, bold: true }, { from: 1, to: 2, italic: true },
      { from: 2, to: 3, ink: '#3370FF' }, { from: 3, to: 5, href: 'https://example.com' },
    ] }
    const doc = board(node)
    const next = replaceText(doc, '甲乙', '🙂好')
    expect(next.nodes[0]).toMatchObject({ text: '🙂好🙂好尾', runs: [
      { from: 0, to: 2, bold: true }, { from: 2, to: 3, italic: true },
      { from: 3, to: 5, ink: '#3370FF' }, { from: 5, to: 7, href: 'https://example.com' },
    ] })
    expect(readCanvas(next, '项目/示例/项目主页.md')).toEqual(next)
    const single = replaceText(doc, '甲乙', '', findOccurrences(doc, '甲乙')[0])
    expect(single.nodes[0]).toMatchObject({ text: '甲乙尾', runs: [
      { from: 0, to: 1, ink: '#3370FF' }, { from: 1, to: 3, href: 'https://example.com' },
    ] })
    expect(node.text).toBe('甲乙甲乙尾')
  })

  it('跨单元格无匹配，单格替换不改变分隔符、样式与其余内容', () => {
    const table = { ...createNode('table', at, '甲甲\t甲\r\n\t甲'), cellStyles: { '1,1': { bold: true } } }
    const doc = board(table)
    const hits = findOccurrences(doc, '甲')
    expect(hits.map(m => [m.cell, m.from])).toEqual([['0,0', 0], ['0,0', 1], ['0,1', 3], ['1,1', 7]])
    expect(findOccurrences(doc, '甲\t甲')).toEqual([])
    expect(replaceText(doc, '甲\t甲', '乙')).toBe(doc)
    expect(replaceText(doc, '甲', '乙\t\n丙', hits[3]).nodes[0]).toEqual({ ...table, text: '甲甲\t甲\r\n\t乙 丙' })
  })

  it('删除两个相同样式间的内容后合并相邻分段', () => {
    const doc = board({ ...createNode('text', at, '甲中乙'), runs: [
      { from: 0, to: 1, bold: true }, { from: 2, to: 3, bold: true },
    ] })
    expect(replaceText(doc, '中', '').nodes[0].runs).toEqual([{ from: 0, to: 2, bold: true }])
  })

  it('可查找附件名和旧回复，忽略目录和锚点，只替换可编辑的分区、组合成员与连线', () => {
    const section = { ...createNode('frame', at, '草稿草稿'), id: 'frame', squareCorners: false }
    const text = { ...createNode('rect', at, '草稿'), id: 'text', group: 'group' }
    const file: CanvasNode = { id: 'file', type: 'file', file: '项目/草稿/附件/草稿.png', ...at, width: 30, height: 40 }
    const doc = board(section, text, file, { ...createNode('comment', at, '草稿'), id: 'note', replies: ['草稿'] },
      { ...text, id: 'locked', group: undefined, locked: true }, { ...createNode('anchor', at, '草稿'), id: 'anchor' })
    doc.edges = [
      { id: 'line', fromNode: 'frame', toNode: 'text', label: '草稿或草稿' },
      { id: 'fixed', fromNode: 'frame', toNode: 'text', label: '草稿', locked: true },
    ]
    const hits = findOccurrences(doc, '草稿')
    expect(hits.map(m => [m.id, m.replaceable])).toEqual([
      ['frame', true], ['frame', true], ['text', true], ['file', false], ['note', true], ['note', false],
      ['locked', false], ['line', true], ['line', true], ['fixed', false],
    ])
    expect(replaceText(doc, '草稿', '定稿', hits[8]).edges[0].label).toBe('草稿或定稿')
    expect(replaceText(doc, '草稿', '定稿', hits[5])).toBe(doc)
    const next = replaceText(doc, '草稿', '定稿')
    expect(next.nodes).toMatchObject([{ text: '定稿定稿' }, { text: '定稿', group: 'group' }, file,
      { text: '定稿', replies: ['草稿'] }, { text: '草稿' }, { text: '草稿' }])
    expect(next.edges.map(e => e.label)).toEqual(['定稿或定稿', '草稿'])
  })

  it('无变化或锁定后重试不会生成撤销记录', () => {
    const node = createNode('text', at, '旧旧')
    const doc = board(node)
    expect(replaceText(doc, '旧', '旧')).toBe(doc)
    expect(replaceText(doc, '无', '新')).toBe(doc)
    const locked = board({ ...node, locked: true })
    expect(replaceText(locked, '旧', '新', findOccurrences(doc, '旧')[1])).toBe(locked)
  })

  it('组合内有锁定成员或线的自由端被锁定时仍能检索，但不会绕过锁定', () => {
    const item = { ...createNode('rect', at, '草稿'), group: 'pair' }
    const doc = board(item, { ...item, id: 'peer', locked: true },
      { ...createNode('anchor', at), id: 'a', locked: true }, { ...createNode('anchor', at), id: 'b' })
    doc.edges = [{ id: 'ab', fromNode: 'a', toNode: 'b', label: '草稿' }]
    expect(replaceText(doc, '草稿', '定稿')).toEqual(doc)
    expect(findOccurrences(doc, '草稿').map(m => m.replaceable)).toEqual([false, false, false])
  })

  it('批量替换造成 UTF-8 文件超限时整次拒绝，保留原文', () => {
    const doc = board(createNode('rect', at, 'x'.repeat(256)))
    expect(() => replaceText(doc, 'x', '好'.repeat(5500))).toThrow(/4 MB/)
    expect(doc.nodes[0]).toMatchObject({ text: 'x'.repeat(256) })
  })

  it('长查找词按普通文字处理，大小写转换不会挪动原文位置', () => {
    const doc = board(createNode('rect', at, 'İ' + 'a'.repeat(12000)))
    expect(findOccurrences(doc, 'A'.repeat(12000))).toMatchObject([{ from: 1, to: 12001 }])
    expect(replaceText(doc, 'A'.repeat(12000), '终')).toMatchObject({ nodes: [{ text: 'İ终' }] })
  })

  it('无效字符不能写入待保存的画板，查找也不会命中半个表情', () => {
    const doc = board(createNode('rect', at, '🙂好'))
    expect(findOccurrences(doc, '\ud83d')).toEqual([])
    expect(() => replaceText(doc, '好', '\ud800')).toThrow(/无效字符/)
    expect(() => replaceText(doc, '好', '\0')).toThrow(/无效字符/)
  })

  it('组合表情和汉字各占一个显示字符，替换成两字时分别保留两段格式', () => {
    const word = '👨‍👩‍👧‍👦好'
    const doc = board({ ...createNode('text', at, word), runs: [
      { from: 0, to: 11, bold: true }, { from: 11, to: 12, italic: true },
    ] })
    expect(replaceText(doc, word, '全家').nodes[0].runs).toEqual([
      { from: 0, to: 1, bold: true }, { from: 1, to: 2, italic: true },
    ])
  })
})
