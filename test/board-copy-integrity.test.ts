import { describe, expect, it } from 'vitest'
import type { CanvasDocument, CanvasNode } from '../shared/board-types'
import { readCanvas } from '../shared/canvas-format'
import { cutItems } from '../src/canvas/boardCut'
import { expandSelection, deleteItems, expandForMove } from '../src/canvas/boardCommands'
import { copySelection, moveSelection, pastedSelection, translateCopy } from '../src/canvas/boardModel'
import { duplicateTopics, movableTopics } from '../src/canvas/mindLayout'

const a: CanvasNode = { type: 'text', id: 'a', text: '甲', shape: 'rect', x: 0, y: 0, width: 80, height: 40, group: 'pair' }
const b: CanvasNode = { ...a, id: 'b', text: '乙', x: 200 }
const zero = { x: 0, y: 0 }

describe('画板副本的选区和引用', () => {
  it.each([false, true])('复制后重叠的分区按层级区分各自内容，重开后剪切和删除不带走原图，泳道 %s', swimlane => {
    const frame: CanvasNode = { ...a, id: 'f', shape: 'frame', group: undefined, width: 320, height: 200,
      ...(swimlane && { shape: 'table', swimlane: 'horizontal', rows: 2, cols: 2 }) }
    const item = { ...a, x: 65, y: 65, group: undefined }
    const doc: CanvasDocument = { spaceBoard: 1, nodes: [frame, item], edges: [] }
    const part = copySelection(doc, expandSelection(doc, ['f'], true), { x: 20, y: 20 })
    const next = structuredClone({ ...doc, nodes: [...doc.nodes, ...part.nodes] })
    const selected = [part.nodes[0].id]
    expect(expandForMove(next, selected)).toEqual(part.nodes.map(n => n.id))
    expect(expandForMove(next, ['f'])).toEqual(['f', 'a'])
    // 单独移除泳道表格会保留内容，删除整个副本时使用真实的副本选区。
    expect(deleteItems(next, swimlane ? pastedSelection(part) : selected)).toEqual(doc)
    expect(cutItems(next, selected)).toEqual(doc)
    expect(copySelection(next, expandSelection(next, selected, true), zero).nodes).toHaveLength(2)
  })

  it('先画图再盖上分区，连续复制副本后原件仍只带自己的图形', () => {
    const frame: CanvasNode = { ...a, id: 'f', shape: 'frame', group: undefined, width: 300, height: 200 }
    const item = { ...a, x: 70, y: 60, group: undefined }
    const doc: CanvasDocument = { spaceBoard: 1, nodes: [item, frame], edges: [] }
    const part = copySelection(doc, expandSelection(doc, ['f'], true), { x: 20, y: 20 })
    const next = { ...doc, nodes: [...doc.nodes, ...part.nodes] }
    expect(expandForMove(next, ['f'])).toEqual(['f', 'a'])
    const copied = part.nodes.find(n => n.shape === 'frame')!
    expect(deleteItems(next, [copied.id])).toEqual(doc)
  })

  it('穿透组合复制单个导图主题，副本可直接拖入其他分支', () => {
    const doc: CanvasDocument = { spaceBoard: 1, nodes: [{ ...a, shape: 'mind', layout: 'mind-right' }, b], edges: [] }
    const part = copySelection(doc, ['a'], zero)
    const duplicate = duplicateTopics(part, { x: 24, y: 24 })!
    expect(movableTopics(duplicate.doc).has(duplicate.added[0])).toBe(true)
    expect(expandSelection(doc, ['a'])).toEqual(['a', 'b'])
  })

  it('穿透复制同组自由线时两个锚点只算一个成员，副本不带空组', () => {
    const doc: CanvasDocument = { spaceBoard: 1, nodes: [a, ...[0, 1].map(i => ({
      ...a, id: 'p' + i, shape: 'anchor' as const, text: '', x: 90 + 30 * i, width: 1, height: 1,
    }))], edges: [{ id: 'line', fromNode: 'p0', toNode: 'p1' }] }
    const copy = copySelection(doc, ['line'], zero)
    expect(copy.nodes.map(n => n.group)).toEqual([undefined, undefined])
    expect(pastedSelection(copy)).toEqual([copy.edges[0].id])
    expect(expandSelection(doc, ['a'])).toEqual(['a', 'line'])
  })

  it('粘贴时控制点与两端平移相同距离，副本内部跳转和连线都指向新图形', () => {
    const doc: CanvasDocument = { spaceBoard: 1, nodes: [{ ...a, linkTo: 'b' }, b],
      edges: [{ id: 'ab', fromNode: 'a', toNode: 'b', line: 'curve', control: { x: 130.25, y: -23.75 } }] }
    const original = structuredClone(doc)
    const part = copySelection(doc, ['a', 'b'], zero)
    const copy = copySelection(part, pastedSelection(part), { x: 11.6, y: -7.4 })
    const [from, to] = copy.nodes
    expect(from).toMatchObject({ x: 12, y: -7, linkTo: to.id })
    expect(to).toMatchObject({ x: 212, y: -7 })
    expect(copy.edges).toMatchObject([{ fromNode: from.id, toNode: to.id, control: { x: 142.25, y: -30.75 } }])
    expect(readCanvas({ ...doc, nodes: [...doc.nodes, ...copy.nodes], edges: [...doc.edges, ...copy.edges] },
      '项目/主页.md').edges).toHaveLength(2)
    expect(doc).toEqual(original)
  })

  it('拖动分区副本时锁定项和连线一起平移，放下后仍受锁保护', () => {
    const frame: CanvasNode = { ...a, id: 'f', group: undefined, shape: 'frame', x: -20, y: -20, width: 330, height: 120 }
    const doc: CanvasDocument = { spaceBoard: 1, nodes: [frame, { ...a, locked: true }, b],
      edges: [{ id: 'ab', fromNode: 'a', toNode: 'b', line: 'curve', control: { x: 130.25, y: 62 }, locked: true }] }
    const part = copySelection(doc, expandSelection(doc, ['f'], true), zero)
    const delta = { x: 50.2, y: 99.8 }
    const moved = translateCopy(part, delta)
    expect(moved.nodes).toMatchObject([{ x: 30, y: 80 }, { x: 50, y: 100, locked: true }, { x: 250, y: 100 }])
    expect(moved.edges).toMatchObject([{ locked: true, control: { x: 180.25, y: 162 } }])
    expect(pastedSelection(moved)).toEqual(pastedSelection(part))
    expect(moveSelection(moved, [moved.nodes[1].id], delta)).toBe(moved)
    expect(part.nodes[1]).toMatchObject({ x: 0, y: 0, locked: true })
    expect(doc.edges[0].control).toEqual({ x: 130.25, y: 62 })
  })
})
