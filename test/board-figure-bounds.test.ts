import { describe, expect, it } from 'vitest'
import type { CanvasDocument, CanvasNode } from '../shared/board-types'
import { selectionContent } from '../src/canvas/boardModel'
import { exportLayout, pngLayout } from '../src/canvas/exportBoard'
import { figureBounds, figureHandle } from '../src/canvas/figureBounds'

const callout: CanvasNode = {
  id: 'a', type: 'text', text: '', shape: 'roundCallout', x: 20, y: 40, width: 200, height: 100,
  adjust: { x: 1.5, y: -1 }, stroke: 12, opacity: 0.5,
}
const board: CanvasDocument = {
  spaceBoard: 1, edges: [], nodes: [
    callout,
    { id: 'b', type: 'text', text: '', shape: 'rect', x: -180, y: 70, width: 100, height: 100 },
  ],
}

describe('图形手柄与可见边界', () => {
  it('梯形手柄落在左边界时，描边不会把选框额外撑宽', () => {
    const node: CanvasNode = { ...callout, shape: 'trapezoid', adjust: { x: 0, y: 0.25 } }
    expect(figureHandle(node)).toEqual({ x: 20, y: 65 })
    expect(figureBounds(node)).toMatchObject({ x: 20, y: 40, width: 200, height: 100 })
  })

  it('立方体的手柄随翻转和任意角度旋转投影到画板坐标', () => {
    const handle = figureHandle({ ...callout, shape: 'cube', angle: -30, flipX: true, adjust: { x: 0.75, y: 0.25 } })
    expect(handle?.x).toBeCloseTo(64.19873)
    expect(handle?.y).toBeCloseTo(93.34936)
  })

  it('无控制点的旧标注保留原旋转边界', () => {
    const node = { ...callout, adjust: undefined, angle: 90 }
    expect(figureHandle(node)).toBeUndefined()
    expect(figureBounds(node)).toEqual({ x: 70, y: -10, width: 100, height: 200 })
  })

  it('打印和整图 PNG 都保留选框外的尖角、描边及其他节点', () => {
    // 尖角 (320, -60) 外扩 6，另一节点把内容左下边界扩至 (-180, 170)。
    expect(exportLayout(board)).toMatchObject({ x: -212, y: -98, width: 570, height: 300 })
    expect(pngLayout(board)).toMatchObject({ x: -212, y: -98, width: 1140, height: 600, scale: 2 })
  })

  it('单独导出标注时，选区 PNG 和打印保留尖角且排除未选中的节点', () => {
    const selection = selectionContent(board, ['a'])
    expect(exportLayout(selection)).toMatchObject({ x: -12, y: -98, width: 370, height: 270 })
    expect(pngLayout(selection, { scale: 1, transparent: true })).toMatchObject({
      x: -12, y: -98, width: 370, height: 270, scale: 1,
    })
  })

  it.each([
    { flipX: false, flipY: false, x: 38, y: -42 },
    { flipX: true, flipY: false, x: 38, y: -148 },
    { flipX: false, flipY: true, x: -68, y: -42 },
    { flipX: true, flipY: true, x: -68, y: -148 },
  ])('云形标注绕中心翻转后旋转 90°，保留正确侧的尖角 ($flipX, $flipY)', ({ flipX, flipY, x, y }) => {
    const node: CanvasNode = { ...callout, shape: 'cloudCallout', angle: 90, flipX, flipY }
    const box = exportLayout({ ...board, nodes: [node] })
    expect(box.x).toBeCloseTo(x)
    expect(box.y).toBeCloseTo(y)
    expect(box.width).toBeCloseTo(270)
    expect(box.height).toBeCloseTo(370)
  })
})
