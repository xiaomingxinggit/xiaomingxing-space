import { describe, expect, it } from 'vitest'
import { readCanvas } from '../shared/canvas-format'
import { center, copySelection, createNode, emptyBoard, lineTo } from '../src/canvas/boardModel'
import { pasteAppearance, copyAppearance, updateStyle, treeFold, selectGroupMember, togglePicked, textFormat,
  visibleAncestors } from '../src/canvas/boardShortcuts'
import { deleteItems, matchItems, replaceText } from '../src/canvas/boardCommands'
import { displayText } from '../src/canvas/drawing'

const home = '03_Projects/灵感/项目主页.md'
const a = { ...createNode('round', { x: 0, y: 0 }, 'A'), id: 'a' }
const b = { ...createNode('round', { x: 210, y: 0 }, 'B'), id: 'b' }
const base = { ...emptyBoard(), nodes: [a, b] }

describe('离线画板快捷操作', () => {
  it('复制样式不带坐标和正文，粘贴忽略锁定项，宽荧光笔样式适应图形边界', () => {
    const changed = { ...a, fill: '#112233', bold: true, opacity: 0.5 }
    const doc = { ...base, nodes: [{ ...a, locked: true }, b] }
    const pasted = pasteAppearance(doc, ['a', 'b'], copyAppearance(changed))
    expect(pasted.nodes[0]).toBe(doc.nodes[0])
    expect(pasted.nodes[1]).toMatchObject({ id: 'b', text: 'B', fill: changed.fill, bold: true, opacity: 0.5 })
    expect(center(pasted.nodes[1])).toEqual(center(b))
    const mixed = updateStyle({ ...base, nodes: [{ ...a, shape: 'pen', points: [[0, 0], [1, 1]] }, b] }, ['a', 'b'], { stroke: 32 })
    expect(mixed.nodes.map(n => n.stroke)).toEqual([32, 16])
    expect(readCanvas(mixed, home)).toBe(mixed)
  })
  it('局部应用样式只传递兼容字段，列表、标注、链接和内容不会混淆', () => {
    const link = { ...a, linkTo: 'b' }
    const doc = { ...base, nodes: [link, b] }
    expect(readCanvas(doc, home)).toBe(doc)
    const copy = copySelection(doc, ['a', 'b'], { x: 10, y: 15 })
    expect(copy.nodes[0].linkTo).toBe(copy.nodes[1].id)
    expect(deleteItems(doc, ['b']).nodes[0].linkTo).toBeUndefined()
    expect(() => readCanvas({ ...base, nodes: [{ ...a, linkTo: 'https://example.com' }] }, home)).toThrow()
    const quote = textFormat(doc, ['b'], 'quote')
    expect(quote.nodes[1].list).toBe('quote')
    expect(displayText('灵感', 'quote')).toContain('│')
    expect(readCanvas(quote, home)).toBe(quote)
  })
  it('整棵导图收起只影响有后代的主题，定位可展开祖先，并保留描述', () => {
    const root = { ...a, shape: 'mind' as const, description: '把握整体' }
    const leaf = { ...b, shape: 'mind' as const }
    const doc = lineTo({ ...base, nodes: [root, leaf] }, root, leaf)
    doc.edges[0].mind = true
    expect(readCanvas(doc, home)).toBe(doc)
    const folded = treeFold(doc, leaf)
    expect(folded.nodes[0].collapsed).toBe(true)
    expect(folded.nodes[1].collapsed).toBeUndefined()
    expect(visibleAncestors(folded, ['b']).nodes[0].collapsed).toBe(false)
    expect(treeFold(folded, root).nodes[0].collapsed).toBe(false)
    expect(() => readCanvas({ ...base, nodes: [{ ...a, description: '不允许' }] }, home)).toThrow()
  })
  it('反框选执行对称差，组合可选中内部元素再返回上层', () => {
    expect(togglePicked(['a', 'c'], ['a', 'b'])).toEqual(['c', 'b'])
    const doc = { ...base, nodes: base.nodes.map(n => ({ ...n, group: 'one' })) }
    expect(selectGroupMember(doc, ['a', 'b'], true)).toEqual(['a'])
    expect(selectGroupMember(doc, ['a'], false)).toEqual(['a', 'b'])
  })
})

it('查找替换覆盖导图描述，保留标题与被锁定内容', () => {
  const root = { ...a, shape: 'mind' as const, description: '讨论背景' }
  const doc = { ...base, nodes: [root, { ...root, id: 'b', locked: true }] }
  expect(matchItems(doc, '背景').map(n => [n.id, n.replaceable])).toEqual([['a', true], ['b', false]])
  const replaced = replaceText(doc, '讨论', '设计')
  expect(replaced.nodes[0]).toMatchObject({ text: 'A', description: '设计背景' })
  expect(replaced.nodes[1].description).toBe('讨论背景')
})
