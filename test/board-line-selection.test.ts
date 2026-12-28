import { describe, expect, it } from 'vitest'
import type { CanvasDocument, CanvasEdge, CanvasNode } from '../shared/board-types'
import { boxSelection } from '../src/canvas/boardGeometry'
import { bounds } from '../src/canvas/boardModel'
import { boardViewBoxes } from '../src/canvas/boardViewBoxes'

const anchor = (id: string, x: number): CanvasNode =>
  ({ id, type: 'text', shape: 'anchor', text: '', x: x - 0.5, y: -0.5, width: 1, height: 1 })
const board = (style: Partial<CanvasEdge> = {}): CanvasDocument => ({
  spaceBoard: 1, nodes: [anchor('a', 0), anchor('b', 2200)],
  edges: [{ id: 'ab', fromNode: 'a', toNode: 'b', line: 'straight', toEnd: 'none', ...style }],
})
const middle = { x: 1070, y: -20, width: 60, height: 40 }
const both = { x: -1, y: -1, width: 2202, height: 2 }

describe('自由线框选', () => {
  it('普通框选可掠过长直线的中段，精准框选须含整条线', () => {
    const doc = board()
    expect(boxSelection(doc, middle, false)).toEqual(['ab'])
    expect(boxSelection(doc, middle, true)).toEqual([])
    expect(boxSelection(doc, both, true)).toEqual(['ab'])
  })

  it('斜线与框相切时命中，框落在外接矩形内的空白处时跳过', () => {
    const doc = board()
    doc.nodes[1].y = 2199.5
    expect(boxSelection(doc, { x: 100, y: 90, width: 10, height: 10 }, false)).toEqual(['ab'])
    expect(boxSelection(doc, { x: 100, y: 89, width: 10, height: 10 }, false)).toEqual([])
  })

  it('精准框选不能只包住曲线两端，普通框选只碰到弯曲处也能选中', () => {
    const doc = board({ line: 'curve', control: { x: 1100, y: 800 } })
    expect(boxSelection(doc, both, true)).toEqual([])
    expect(boxSelection(doc, { ...middle, y: 780 }, false)).toEqual(['ab'])
    expect(boxSelection(doc, middle, false)).toEqual([])
    expect(boxSelection(doc, { ...both, height: 802 }, true)).toEqual(['ab'])
  })

  it('曲线的控制柄在框外时按实际弧线判断，框住空白位置不会误选', () => {
    // 两控制柄位于 y=180，曲线最高点实际在 y=135。
    const doc = board({ line: 'curve', fromSide: 'bottom', toSide: 'bottom' })
    expect(boxSelection(doc, { ...both, height: 137 }, true)).toEqual(['ab'])
    expect(boxSelection(doc, { ...both, height: 135 }, true)).toEqual([])
    expect(boxSelection(doc, { ...middle, y: 131, width: 2, height: 6 }, false)).toEqual(['ab'])
    expect(boxSelection(doc, { ...middle, y: 145 }, false)).toEqual([])
  })

  it('锁定线、吸附线及其隐藏锚点不参与独立框选', () => {
    const doc = board({ locked: true })
    doc.nodes.push({ ...anchor('c', 2300), shape: 'rect' })
    doc.edges.push({ id: 'ac', fromNode: 'a', toNode: 'c', line: 'straight' })
    expect(boxSelection(doc, middle, false)).toEqual([])
    expect(boxSelection(doc, both, true)).toEqual([])
  })
})

describe('视口内的连线范围', () => {
  it('竖直短线的随线说明旋转后，视口包含说明上下两端', () => {
    const doc = board({ label: '说明文字', size: 20, labelAlong: true })
    doc.nodes[1] = { ...anchor('b', 0), y: 9.5 }
    const box = bounds(boardViewBoxes(doc, ['ab']))!
    expect(box.y).toBeLessThanOrEqual(-35)
    expect(box.y + box.height).toBeGreaterThanOrEqual(45)
  })

  it('空心标记完全遮住短线时，全览包含伸出线段的标记尾部', () => {
    const doc = board({ fromEnd: 'zeroOrMany', toEnd: 'zeroOrMany', stroke: 12 })
    doc.nodes[1] = anchor('b', 10)
    const box = bounds(boardViewBoxes(doc))!
    expect(box.x).toBeLessThanOrEqual(-47)
    expect(box.x + box.width).toBeGreaterThanOrEqual(57)
  })

  it('单选吸附线只纳入路径，选中两侧图形时自动包含绕出图形的折线', () => {
    const doc = board({ line: 'elbow', fromSide: 'bottom', toSide: 'top', control: { x: 1200, y: 820 } })
    doc.nodes = doc.nodes.map(n => ({ ...n, shape: 'rect', width: 300, height: 100 }))
    const line = bounds(boardViewBoxes(doc, ['ab']))!
    expect(line.x).toBeGreaterThan(100)
    expect(line.x + line.width).toBeLessThan(2400)
    const both = bounds(boardViewBoxes(doc, ['a', 'b']))!
    expect(both.y + both.height).toBeGreaterThanOrEqual(820)
  })
})
