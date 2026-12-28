import { describe, expect, it } from 'vitest'
import type { CanvasNode, Point } from '../shared/board-types'
import { figureBounds, figureHandle } from '../src/canvas/figureBounds'
import { screenPoint, viewFor, zoomAt } from '../src/canvas/boardModel'
import { connectorHandle, tinyCorner, snapAdjust } from '../src/canvas/figureHandles'

const tip = (x: number, y: number): CanvasNode => ({
  id: 'a', type: 'text', text: '', shape: 'roundCallout', x: 0, y: 0, width: 100, height: 80, adjust: { x, y },
})
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)

describe('形状操作点避让', () => {
  it('尖角正好落在快捷端口时仍可拖出，端口优先沿法向向外让位', () => {
    for (const zoom of [.5, 1, 2, 4]) {
      const n = tip(.5, 1 + 19 / (80 * zoom))
      for (const angle of [0, -90, 27]) for (const flipY of [true, false]) {
        const node = { ...n, angle, flipY }
        expect(distance(connectorHandle(node, 'bottom', zoom), figureHandle(node)!) * zoom).toBeGreaterThanOrEqual(23.99)
      }
    }
    expect(connectorHandle(tip(2, .5), 'top', 1)).toEqual({ x: 50, y: -19 })
  })
  it('极小图形只显示离橙点最远的缩放手柄', () => {
    const node = { ...tip(1, 1), width: 22, height: 22, shape: 'cube' as const }
    expect(tinyCorner(node)).toBe('nw')
    expect(tinyCorner({ ...node, flipX: true, angle: 90 })).toBe('ne')
    expect(tinyCorner({ ...node, flipX: true, flipY: true })).toBe('se')
    expect(tinyCorner({ ...node, adjust: undefined })).toBe('se')
  })
  it('标注尖角在形状中心轴附近吸附，偏离后立即解除，缩放和平移不改变阈值', () => {
    const n = tip(2, .3)
    expect(snapAdjust(n, { x: 53, y: 180 }, 1)).toEqual({ x: 50, y: 180 })
    expect(snapAdjust(n, { x: 53, y: 180 }, 2)).toEqual({ x: 53, y: 180 })
    expect(snapAdjust({ ...n, shape: 'trapezoid' }, { x: 12, y: 23 }, 1)).toEqual({ x: 12, y: 23 })
  })
  it('全览容纳细长的标注，放大时不会从低于 5% 的视口突跳', () => {
    const n = tip(100, .5)
    const fit = viewFor([figureBounds(n)], { x: 390, y: 844 })
    expect(screenPoint(fit, n).x).toBeGreaterThan(60)
    expect(screenPoint(fit, figureHandle(n)!).x).toBeLessThan(330)
    const next = zoomAt(fit, { x: 160, y: 300 }, fit.zoom * 1.25)
    expect(next.zoom).toBeCloseTo(fit.zoom * 1.25, 5)
  })
})
