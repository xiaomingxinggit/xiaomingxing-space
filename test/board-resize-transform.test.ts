import { describe, expect, it } from 'vitest'
import type { CanvasDocument, CanvasNode } from '../shared/board-types'
import { readCanvas } from '../shared/canvas-format'
import { transformBounds } from '../src/canvas/boardCommands'
import { resizeBox, scaleSelection } from '../src/canvas/boardGeometry'
import { boardItems } from '../src/canvas/boardModel'
import { figureHandle } from '../src/canvas/figureBounds'

const home = '项目/项目主页.md'
const callout: CanvasNode = {
  id: 'a', type: 'text', shape: 'roundCallout', text: '', x: 0, y: 0, width: 100, height: 40,
  angle: 90, adjust: { x: 1.5, y: 0.5 },
}
const rect: CanvasNode = { id: 'b', type: 'text', shape: 'rect', text: '', x: 200, y: 0, width: 100, height: 100 }
const lane: CanvasNode = {
  id: 'lane', type: 'text', shape: 'table', text: '', swimlane: 'vertical', rows: 3, cols: 2,
  x: 0, y: 0, width: 2400, height: 600,
}
const child: CanvasNode = {
  id: 'child', type: 'text', shape: 'cloudCallout', text: '', x: 100, y: 450, width: 1000, height: 80,
  adjust: { x: 10_000, y: 0.5 },
}

describe('缩放时的图形坐标', () => {
  it.each([
    { angle: 90, flipX: false, tipY: 120 },
    { angle: -90, flipX: false, tipY: -80 },
    { angle: 270, flipX: true, tipY: 120 },
  ])('多选横向拉宽时，$angle° 标注的尖角仅横向移动', ({ angle, flipX, tipY }) => {
    const doc: CanvasDocument = { spaceBoard: 1, nodes: [{ ...callout, angle, flipX }, rect], edges: [] }
    const box = transformBounds(boardItems(doc))!
    const next = scaleSelection(doc, ['a', 'b'], box, { ...box, width: box.width * 2 })
    const tip = figureHandle(readCanvas(next, home).nodes[0])!
    expect(tip.x).toBeCloseTo(70)
    expect(tip.y).toBeCloseTo(tipY)
    expect(next.nodes[0]).toMatchObject({ x: 20, y: -20, width: 100, height: 80, angle, flipX })
    expect(next.nodes[1]).toMatchObject({ x: 370, y: 0, width: 200, height: 100 })
  })

  it('多选斜向图形时保留角度，按拉伸后两条边的长度和中心定位', () => {
    const node = { ...rect, id: 'a', x: 100, y: 100, height: 40, angle: 45 }
    const frame = { ...rect, x: 0, width: 300, height: 300 }
    const doc: CanvasDocument = { spaceBoard: 1, nodes: [node, frame], edges: [] }
    const next = scaleSelection(doc, ['a', 'b'], frame, { ...frame, width: 600 })
    expect(next.nodes[0]).toMatchObject({ x: 221, y: 89, width: 158, height: 63, angle: 45 })
  })

  it('单选时沿局部轴拖动右手柄，只改变旋转前的宽度', () => {
    const doc: CanvasDocument = { spaceBoard: 1, nodes: [callout], edges: [] }
    const box = resizeBox(callout, 'e', { x: 0, y: 100 }, false, callout.angle)
    const next = scaleSelection(doc, ['a'], callout, box)
    expect(next.nodes[0]).toMatchObject({ x: -50, y: 50, width: 200, height: 40, angle: 90 })
    expect(figureHandle(next.nodes[0])!.y).toBeCloseTo(270)
  })

  it('多选纵向拉伸时，锁定图形不动，自由线仅移动锚点和折点', () => {
    const fixed = { ...rect, locked: true }
    const start: CanvasNode = { ...rect, id: 'start', shape: 'anchor', x: 80, y: 30, width: 1, height: 1 }
    const end = { ...start, id: 'end', x: 180, y: 50 }
    const doc: CanvasDocument = {
      spaceBoard: 1, nodes: [callout, fixed, start, end],
      edges: [{ id: 'line', fromNode: 'start', toNode: 'end', line: 'elbow', control: { x: 130, y: 10 } }],
    }
    const box = transformBounds(boardItems(doc))!
    const next = scaleSelection(doc, ['a', 'b', 'line'], box, { ...box, height: box.height * 2 })
    expect(readCanvas(next, home).nodes).toMatchObject([
      { x: -50, y: 50, width: 200, height: 40 }, fixed, { ...start, y: 90 }, { ...end, y: 130 },
    ])
    expect(next.edges[0].control).toEqual({ x: 130, y: 50 })
  })

  it('单独放大泳道后，内部标注的尖角按最终宽度限幅，画板仍可重新打开', () => {
    const doc = readCanvas({ spaceBoard: 1, nodes: [lane, child], edges: [] }, home)
    const next = scaleSelection(doc, ['lane'], lane, { x: 0, y: 0, width: 2600, height: 600 })
    expect(next.nodes[1].width).toBe(1083)
    const scaled = readCanvas(next, home).nodes[1]
    expect(scaled.adjust!.x * scaled.width).toBeCloseTo(10_000_000)
    expect(scaled.adjust!.y).toBe(0.5)
  })

  it('泳道和子图形同时选中时，尖角不因中途取整多缩短一次', () => {
    const doc = readCanvas({ spaceBoard: 1, nodes: [lane, child, { ...rect, x: 3100 }], edges: [] }, home)
    const box = transformBounds(boardItems(doc))!
    // 单独缩放成员得到 1021，泳道取整为 2449 后重新映射得到 1020。
    const next = scaleSelection(doc, ['lane', 'child', 'b'], box, { ...box, width: 3266 })
    const scaled = readCanvas(next, home).nodes[1]
    expect(scaled.width).toBe(1020)
    expect(scaled.adjust!.x * scaled.width).toBeCloseTo(10_000_000)
  })
})
