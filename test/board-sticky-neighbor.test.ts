import { describe, expect, it } from 'vitest'
import type { CanvasDocument, CanvasNode } from '../shared/board-types'
import { readCanvas } from '../shared/canvas-format'
import { stickyNeighbor } from '../src/canvas/stickyNeighbor'

const note: CanvasNode = {
  id: 'a', type: 'text', shape: 'sticky', text: '原件', width: 160, height: 120, x: 20, y: 30,
  autoSize: true, signature: '原作者', fill: '#F6C8C8',
}
const board = (...nodes: CanvasNode[]): CanvasDocument => ({ spaceBoard: 1, nodes, edges: [] })

describe('相邻便签', () => {
  it.each([
    ['right', 220, 30], ['left', -180, 30], ['top', 20, -130], ['bottom', 20, 190],
  ] as const)('在 %s 侧留 40 间距，保留尺寸、外观和署名开关', (side, x, y) => {
    const doc = board(note)
    const result = stickyNeighbor(doc, note, side, '肖鸣兴')!
    expect(result).toMatchObject({ type: 'text', shape: 'sticky', text: '', x, y, width: 160,
      height: 120, autoSize: true, signature: '肖鸣兴', fill: '#F6C8C8' })
    expect(result.id).not.toBe(note.id)
    expect(doc).toEqual(board(note))
    expect(readCanvas(board(note, result), '项目/项目主页.md').nodes[1]).toEqual(result)
  })

  it('只沿用便签外观，隐藏署名和固定字号保持不变，不带原文、富文本或引用', () => {
    const style = { autoSize: false, size: 18, ink: '#222222', align: 'left', vertical: 'top',
      bold: true, italic: true, flipY: true, opacity: .6, angle: 90 } as const
    const source: CanvasNode = { ...note, ...style, signature: undefined, locked: false, group: 'group',
      runs: [{ from: 0, to: 1, href: 'https://example.org' }], linkTo: 'b' }
    const next = stickyNeighbor(board(source), source, 'bottom', '肖鸣兴')!
    expect(next).toMatchObject({ ...style, x: 180, y: 30, text: '' })
    for (const key of ['runs', 'group', 'locked', 'linkTo', 'signature']) expect(next).not.toHaveProperty(key)
    expect(readCanvas(board(next), '项目/项目主页.md').nodes[0]).toEqual(next)
  })

  it('加号固定紧邻，Tab 按空位续写，越过乱序的同排便签但忽略不同排、普通图形和分区', () => {
    const doc = board(note, { ...note, id: 'c', x: 420, locked: true }, { ...note, id: 'b', x: 220 },
      { ...note, id: 'd', x: 620, y: 190 }, { ...note, id: 'e', x: 820 },
      { ...note, id: 'f', x: 620, shape: 'rect' }, { ...note, id: 'g', width: 1000, shape: 'frame' })
    expect(stickyNeighbor(doc, note, 'right', '我')).toMatchObject({ x: 220, y: 30 })
    expect(stickyNeighbor(doc, note, 'right', '我', true)).toMatchObject({ x: 620, y: 30 })
  })

  it('按旋转后的局部轴续写，宽便签横跨多个候选位置时一次跳过', () => {
    const source = { ...note, angle: 90 }
    const wide = { ...source, id: 'b', width: 440, x: -120, y: 230 }
    expect(stickyNeighbor(board(source, wide), source, 'right', '我', true))
      .toMatchObject({ x: 20, y: 630, angle: 90 })
    expect(stickyNeighbor(board(source), source, 'left', '我', true)).toMatchObject({ x: 20, y: -170 })
  })

  it('禁止从锁定便签、旧批注和其他类型续写，达到坐标上限不生成越界节点', () => {
    const doc = board(note)
    expect(stickyNeighbor(doc, { ...note, locked: true }, 'right', '我')).toBeUndefined()
    expect(stickyNeighbor(doc, { ...note, shape: 'comment' }, 'right', '我')).toBeUndefined()
    expect(stickyNeighbor(doc, { ...note, shape: 'round' }, 'right', '我')).toBeUndefined()
    const edge = { ...note, x: 9_999_800 }
    expect(stickyNeighbor(doc, edge, 'right', '我')?.x).toBe(10_000_000)
    expect(stickyNeighbor(board(edge, { ...note, id: 'b', x: 10_000_000 }), edge, 'right', '我', true)).toBeUndefined()
    expect(stickyNeighbor(doc, { ...note, y: -10_000_000 }, 'top', '我')).toBeUndefined()
  })
})
