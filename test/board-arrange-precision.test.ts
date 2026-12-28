import { describe, expect, it } from 'vitest'
import type { CanvasDocument, CanvasNode } from '../shared/board-types'
import { arrange } from '../src/canvas/boardCommands'

const rect = (id: string, x: number, y = 0): CanvasNode =>
  ({ type: 'text', shape: 'rect', text: id, id, x, y, width: 100, height: 60 })
const board = (...nodes: CanvasNode[]): CanvasDocument => ({ spaceBoard: 1, nodes, edges: [] })

describe('选区对齐和等距', () => {
  it.each(['right', 'bottom'] as const)('旋转后边界有半像素差，重复 %s 不再逐次漂移', align => {
    const doc = board(rect('a', 0), { ...rect('b', 300, 300), angle: 90, width: 101 })
    const next = arrange(doc, ['a', 'b'], align)
    expect(next.nodes[0]).toMatchObject(align === 'right' ? { x: 280 } : { y: 320 })
    expect(next.nodes[1]).toBe(doc.nodes[1])
    expect(arrange(next, ['a', 'b'], align)).toBe(next)
  })

  it('多种角度混排时保留各自最靠近同一参考线的整数位置', () => {
    const doc = board(rect('a', 0), { ...rect('b', 200), angle: 30 }, { ...rect('c', 400), angle: 45 })
    const next = arrange(doc, ['a', 'b', 'c'], 'right')
    expect(next.nodes.map(n => n.x)).toEqual([407, 398, 400])
    expect(arrange(next, ['a', 'b', 'c'], 'right')).toBe(next)
  })

  it('快捷键不能把锁定成员留在原位并单独移走同组选项', () => {
    const doc = board({ ...rect('a', 0), group: 'g', locked: true }, { ...rect('b', 120), group: 'g' },
      rect('c', 450), rect('d', 900))
    const ids = ['a', 'b', 'c', 'd']
    expect(arrange(doc, ids, 'right')).toBe(doc)
    expect(arrange(doc, ids, 'spaceX')).toBe(doc)
  })

  it('分区等距时携带内部图形和自由线，锁定内容保留，首尾不动', () => {
    const doc = board(rect('a', 0), { ...rect('frame', 150), shape: 'frame', squareCorners: false, width: 300, height: 240 },
      rect('child', 170, 35), { ...rect('locked', 300, 35), locked: true }, rect('b', 800),
      ...[190, 330].map(x => ({ ...rect('p' + x, x, 165), shape: 'anchor' as const, width: 1, height: 1 })))
    doc.edges = [{ id: 'line', fromNode: 'p190', toNode: 'p330', line: 'curve', control: { x: 260, y: 180 } }]
    const next = arrange(doc, ['b', 'frame', 'a'], 'spaceX')
    expect(next.nodes.map(n => n.x)).toEqual([0, 300, 320, 300, 800, 340, 480])
    expect(next.edges[0].control).toEqual({ x: 410, y: 180 })
  })

  it('不同图形移动相同距离时，连接它们的控制点也只平移一次', () => {
    const doc = board(rect('a', 0), rect('b', 200), rect('c', 400, 180))
    doc.edges = [{ id: 'line', fromNode: 'a', toNode: 'b', line: 'elbow', control: { x: 160, y: 100 } }]
    const next = arrange(doc, ['a', 'b', 'c'], 'bottom')
    expect(next.nodes.map(n => n.y)).toEqual([180, 180, 180])
    expect(next.edges[0].control).toEqual({ x: 160, y: 280 })
  })

  it('对齐后若会超出画板存储范围，整次操作取消', () => {
    const doc = board(rect('a', 0), rect('b', 300), { ...rect('c', 10_000_000), width: 200 })
    expect(arrange(doc, ['a', 'b', 'c'], 'right')).toBe(doc)
  })
})
