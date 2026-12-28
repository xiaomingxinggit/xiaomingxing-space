import { describe, expect, it } from 'vitest'
import type { CanvasNode } from '../shared/board-types'
import { snapMove } from '../src/canvas/boardGeometry'
import { emptyBoard } from '../src/canvas/boardModel'

const shape = (id: string, x: number, y: number, width = 80, height = 40): CanvasNode =>
  ({ id, type: 'text', text: '', shape: 'round', x, y, width, height })
const anchor = (id: string, x: number, y = 20): CanvasNode =>
  ({ ...shape(id, x, y, 1, 1), shape: 'anchor', group: 'g' })
const doc = (...nodes: CanvasNode[]) => ({ ...emptyBoard(), nodes })
const moving = shape('m', 0, 0)
const row = [shape('a', 0, 0), shape('b', 120, 0, 60)]

describe('移动图形等距吸附', () => {
  it('延续不同宽度图形的水平净间距，同时保留垂直对齐线', () => {
    const snap = snapMove(doc(moving, ...row), ['m'], { x: 217, y: 2 }, 1)
    expect(snap.delta).toEqual({ x: 220, y: 0 })
    expect(snap.guides.filter(g => g.gap !== undefined)).toEqual([
      { axis: 'x', position: 20, start: 80, end: 120, gap: 40 },
      { axis: 'x', position: 20, start: 180, end: 220, gap: 40 },
    ])
    expect(snap.guides).toContainEqual({ axis: 'y', position: 0, start: 0, end: 300 })
  })

  it('分区不会挡住内部图形的等距提示', () => {
    const board = doc({ ...shape('f', -25, -20, 440, 130), shape: 'frame' }, moving, ...row)
    const snap = snapMove(board, ['m'], { x: 217, y: 2 }, 1)
    expect(snap.delta).toEqual({ x: 220, y: 0 })
    expect(snap.guides.filter(g => g.gap !== undefined)).toHaveLength(2)
  })

  it('移动分区按相邻分区的外沿延续间距，不把里面的卡片当作第二个分区', () => {
    const frame = (id: string, x: number) => ({ ...shape(id, x, 0, 200, 120), shape: 'frame' as const })
    const board = doc(frame('first', 0), shape('a', 30, 20), frame('second', 250), shape('b', 280, 20),
      frame('third', 0), shape('c', 30, 20))
    const snap = snapMove(board, ['third', 'c'], { x: 498, y: 1 }, 1)
    expect(snap.delta).toEqual({ x: 500, y: 0 })
    expect(snap.guides.filter(g => g.gap !== undefined)).toEqual([
      { axis: 'x', position: 60, start: 200, end: 250, gap: 50 },
      { axis: 'x', position: 60, start: 450, end: 500, gap: 50 },
    ])
  })

  it('移动图形与自由线组合时，按最远端点计算间距，线段压到相邻图形时不提示等距', () => {
    const board = doc({ ...moving, group: 'g' }, anchor('p', 20), anchor('q', 179), row[0], shape('b', 320, 0))
    board.edges = [{ id: 'line', fromNode: 'p', toNode: 'q', line: 'straight' }]
    for (const ids of [['m', 'line'], ['m', 'line', 'p', 'q'], ['m', 'p', 'q']]) {
      const snap = snapMove(board, ids, { x: 112, y: 0 }, 1)
      expect(snap.delta.x).toBe(110)
      expect(snap.guides.filter(g => g.gap !== undefined)).toEqual([
        { axis: 'x', position: 20, start: 80, end: 110, gap: 30 },
        { axis: 'x', position: 20, start: 290, end: 320, gap: 30 },
      ])
      expect(snapMove(board, ids, { x: 160, y: 0 }, 1).guides.every(g => g.gap === undefined)).toBe(true)
    }
  })

  it('自由线控制点在组外时按变换框等距，穿透只选图形时仍按图形外框', () => {
    const board = doc({ ...moving, group: 'g' }, anchor('p', 20), anchor('q', 60), row[0], shape('b', 320, 0))
    board.edges = [{ id: 'line', fromNode: 'p', toNode: 'q', line: 'curve', control: { x: 180, y: 20 } }]
    expect(snapMove(board, ['m', 'p', 'q'], { x: 112, y: 0 }, 1).delta.x).toBe(110)
    expect(snapMove(board, ['m'], { x: 162, y: 0 }, 1).delta.x).toBe(160)
  })

  it('时序图的标题与生命线同组时，按末端锚点计算垂直间距', () => {
    const board = doc({ ...moving, group: 'g' }, anchor('end', 40, 119), row[0], shape('b', 0, 240))
    board.edges = [{ id: 'line', fromNode: 'm', toNode: 'end', line: 'straight' }]
    const snap = snapMove(board, ['m', 'line', 'end'], { x: 0, y: 78 }, 1)
    expect(snap.delta.y).toBe(80)
    expect(snap.guides.filter(g => g.gap !== undefined).map(g => g.gap)).toEqual([40, 40])
  })

  it('从列首向上延伸，按旋转外框计算间距并服从 Shift 主轴', () => {
    const board = doc(moving, shape('b', 0, 190), { ...shape('a', 0, 100), angle: 90 })
    expect(snapMove(board, ['m'], { x: 3, y: 14 }, 1, true)).toEqual({
      delta: { x: 0, y: 10 },
      guides: [
        { axis: 'y', position: 40, start: 50, end: 80, gap: 30 },
        { axis: 'y', position: 40, start: 160, end: 190, gap: 30 },
      ],
    })
  })

  it('多选插入两项之间时，按整个选区外沿平分剩余空间', () => {
    const board = doc(moving, shape('n', 90, 0, 30), shape('b', 300, 0), row[0])
    const snap = snapMove(board, ['m', 'n'], { x: 132, y: 0 }, 1)
    expect(snap.delta.x).toBe(130)
    expect(snap.guides.filter(g => g.axis === 'x')).toEqual([
      { axis: 'x', position: 20, start: 80, end: 130, gap: 50 },
      { axis: 'x', position: 20, start: 250, end: 300, gap: 50 },
    ])
  })

  it('以屏幕像素判断距离，Shift 锁住的方向不触发等距', () => {
    const board = doc(moving, ...row)
    expect(snapMove(board, ['m'], { x: 212, y: 0 }, .5).delta.x).toBe(220)
    expect(snapMove(board, ['m'], { x: 217, y: 0 }, 2).delta.x).toBe(217)
    const shifted = doc({ ...moving, x: 217, y: -100 }, ...row)
    expect(snapMove(shifted, ['m'], { x: 2, y: 100 }, 1, true).delta).toEqual({ x: 0, y: 100 })
  })

  it('同轴边缘对齐优先，即使等距的修正更小', () => {
    const snap = snapMove(doc(moving, ...row, shape('c', 216, 100)), ['m'], { x: 219, y: 0 }, 1)
    expect(snap.delta.x).toBe(216)
    expect(snap.guides.every(g => g.gap === undefined)).toBe(true)
  })

  it('不跨行、跳过遮挡或穿过重叠图形吸附', () => {
    for (const targets of [
      [shape('a', 0, -30), shape('b', 120, 30, 60)],
      [...row, shape('block', 90, 0, 20)],
      [...row, shape('overlap', 190, 0, 40)],
    ]) {
      const snap = snapMove(doc(moving, ...targets), ['m'], { x: 217, y: 0 }, 1)
      expect(snap.delta.x).toBe(217)
      expect(snap.guides.every(g => g.gap === undefined)).toBe(true)
    }
  })
})
