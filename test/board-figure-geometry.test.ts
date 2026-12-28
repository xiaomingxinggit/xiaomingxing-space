import { describe, expect, it } from 'vitest'
import type { CanvasNode, Shape } from '../shared/board-types'
import { hit } from '../src/canvas/boardGesture'
import { adjustFigure, defaultAdjust, figureContour } from '../src/canvas/figureGeometry'

function figure(shape: Shape): CanvasNode {
  return { id: 'box', type: 'text', text: '图形', x: -30, y: 210, width: 200, height: 100,
    angle: 30, flipX: true, shape, adjust: defaultAdjust(shape) }
}

function numbers(path: string) {
  return path.match(/-?[\d.]+(?:e[-+]?\d+)?/gi)!.map(Number)
}

describe('图形控制点', () => {
  it('四种新图形的手柄随选框宽高定位，其他图形不增加控制点', () => {
    expect(defaultAdjust('trapezoid')).toEqual({ x: 0.125, y: 0.25 })
    expect(defaultAdjust('cube')).toEqual({ x: 0.74, y: 0.26 })
    expect(defaultAdjust('cloudCallout')).toEqual({ x: 0.05, y: 0.96 })
    expect(defaultAdjust('roundCallout')).toEqual({ x: 0.76, y: 1.2 })
    expect(defaultAdjust('ellipse')).toBeUndefined()
    expect(defaultAdjust()).toBeUndefined()
  })

  it('旧文件、不可调图形和无效输入不改变几何，锁定保护手柄但仍绘制', () => {
    const cube = figure('cube')
    const locked = { ...cube, locked: true }
    expect(adjustFigure(locked, { x: 10, y: 50 })).toBe(locked)
    expect(figureContour(locked)?.facets).toHaveLength(2)
    expect(figureContour(locked)).toEqual(figureContour(cube))
    for (const node of [
      { ...cube, adjust: undefined }, { ...cube, shape: 'rect' as const },
      { ...cube, width: 0 }, { ...cube, height: Infinity }, { ...cube, adjust: { x: NaN, y: 0 } },
    ]) {
      expect(figureContour(node)).toBeUndefined()
      expect(adjustFigure(node, { x: 10, y: 50 })).toBe(node)
    }
    expect(adjustFigure(cube, { x: Infinity, y: 10 })).toBe(cube)
    expect(adjustFigure(cube, { x: 5, y: NaN })).toBe(cube)
  })

  it('梯形手柄保持在斜边四分之一高处，两端分别能调到矩形和三角形', () => {
    const node = figure('trapezoid')
    const moved = adjustFigure(node, { x: 30, y: 190 })
    expect(moved).toEqual({ ...node, adjust: { x: 0.15, y: 0.25 } })
    expect(node.adjust).toEqual({ x: 0.125, y: 0.25 })
    expect(numbers(figureContour(moved)!.path)).toEqual([40, 0, 160, 0, 200, 100, 0, 100])
    const rect = adjustFigure(moved, { x: -30, y: -10 })
    const triangle = adjustFigure(moved, { x: 1000, y: 0 })
    expect(rect.adjust).toEqual({ x: 0, y: 0.25 })
    expect(triangle.adjust).toEqual({ x: 0.375, y: 0.25 })
    expect(numbers(figureContour(rect)!.path).slice(0, 4)).toEqual([0, 0, 200, 0])
    expect(numbers(figureContour(triangle)!.path).slice(0, 4)).toEqual([100, 0, 100, 0])
  })

  it('梯形顶部收窄后文字区域下移，避免长行盖过斜边', () => {
    const node = figure('trapezoid')
    const area = (x: number) => figureContour(adjustFigure(node, { x, y: 25 }))?.textBox
    expect(area(0)).toEqual({ x: 10, y: 0, width: 180, height: 100 })
    expect(area(30)).toEqual({ x: 40, y: 0, width: 120, height: 100 })
    expect(area(75)).toEqual({ x: 50, y: 50, width: 100, height: 50 })
  })

  it('立方体顶面和右面共用正面顶点，缩放保持比例，文字留在正面', () => {
    const node = adjustFigure(figure('cube'), { x: 120, y: 25 })
    expect(node.adjust).toEqual({ x: 0.6, y: 0.25 })
    const { path, textBox, facets } = figureContour(node)!
    expect(numbers(path).slice(0, 12)).toEqual([0, 25, 80, 0, 200, 0, 200, 75, 120, 100, 0, 100])
    expect(facets?.map(face => face.opacity)).toEqual([0.04, 0.08])
    expect(numbers(facets![0].path)).toEqual([0, 25, 80, 0, 200, 0, 120, 25])
    expect(numbers(facets![1].path)).toEqual([120, 25, 200, 0, 200, 75, 120, 100])
    expect(textBox).toEqual({ x: 10, y: 25, width: 100, height: 75 })
    expect(figureContour({ ...node, width: 100, height: 200 })?.textBox)
      .toEqual({ x: 10, y: 50, width: 40, height: 150 })
  })

  it('立方体两轴可独立调至端点，正面收至零仍有可用的文本区域', () => {
    const node = figure('cube')
    const thin = adjustFigure(node, { x: -50, y: 200 })
    expect(thin.adjust).toEqual({ x: 0, y: 1 })
    expect(figureContour(thin)?.textBox).toEqual({ x: 0, y: 99, width: 1, height: 1 })
    expect(adjustFigure(node, { x: 400, y: -20 }).adjust).toEqual({ x: 1, y: 0 })
    expect(adjustFigure(node, { x: -30, y: 30 }).adjust).toEqual({ x: 0, y: 0.3 })
  })
})

describe('标注尖角', () => {
  function triangle(path: string, x: number, y: number) {
    const coords = numbers(path)
    const i = coords.findIndex((n, i) => Math.abs(n - x) < 1e-8 && Math.abs(coords[i + 1] - y) < 1e-8)
    return coords.slice(i - 2, i + 4)
  }

  it('默认矩形标注保留四个 6px 圆角，尖角位于 76% 处，向下伸出约 14px', () => {
    const node = { ...figure('roundCallout'), width: 120, height: 72 }
    const path = figureContour(node)!.path
    expect(path.match(/A[^A-Z]+/g)?.map(numbers)).toEqual([
      [6, 6, 0, 0, 1, 120, 6], [6, 6, 0, 0, 1, 114, 72],
      [6, 6, 0, 0, 1, 0, 66], [6, 6, 0, 0, 1, 6, 0],
    ])
    const [ax, ay, , , bx, by] = triangle(path, 91.2, 86.4)
    expect([ay, by]).toEqual([72, 72])
    expect((ax + bx) / 2).toBeCloseTo(91.2)
    expect(ax - bx).toBeCloseTo(16)
  })

  it.each([
    { x: 100, y: -10, before: [92, 0], after: [108, 0] },
    { x: 250, y: 50, before: [200, 42], after: [200, 58] },
    { x: 100, y: 150, before: [108, 100], after: [92, 100] },
    { x: -50, y: 50, before: [0, 58], after: [0, 42] },
  ])('方形基座跟随尖角换边，宽 16px，尖角 ($x, $y)', ({ x, y, before, after }) => {
    const node = adjustFigure(figure('roundCallout'), { x, y })
    expect(node.adjust).toEqual({ x: x / 200, y: y / 100 })
    expect(triangle(figureContour(node)!.path, x, y)).toEqual([...before, x, y, ...after])
  })

  it('斜向拖出时方形基座与角点留有间隔，缩放后尖角随选框移动', () => {
    const node = adjustFigure(figure('roundCallout'), { x: 250, y: -24 })
    expect(triangle(figureContour(node)!.path, 250, -24)).toEqual([200, 8, 250, -24, 200, 24])
    const scaled = { ...node, width: 400, height: 50 }
    expect(triangle(figureContour(scaled)!.path, 500, -12)).toEqual([400, 8, 500, -12, 400, 24])
    expect(figureContour(scaled)?.textBox).toEqual({ x: 10, y: 0, width: 380, height: 50 })
    const tiny = { ...node, width: 24, height: 12 }
    const path = figureContour(tiny)!.path
    const [first, , last] = path.match(/A[^A-Z]+/g)!.map(numbers)
    const [, ay, , , , by] = triangle(path, 30, -2.88)
    expect(ay).toBeGreaterThanOrEqual(first[6])
    expect(by).toBeLessThanOrEqual(last[6])
  })

  it('椭圆基座随方向旋转，任意长宽比下保留约 16px 的弦长', () => {
    for (const [x, y] of [[100, -50], [250, 50], [100, 200], [-100, 50], [-20, 130]]) {
      const node = adjustFigure(figure('cloudCallout'), { x, y })
      const contour = figureContour(node)!
      const [ax, ay, rx, ry, , large, sweep, bx, by, tx, ty] = numbers(contour.path)
      expect([rx, ry, large, sweep]).toEqual([100, 50, 1, 1])
      expect(tx).toBeCloseTo(x)
      expect(ty).toBeCloseTo(y)
      expect(Math.hypot(ax - bx, ay - by)).toBeCloseTo(16)
      for (const [px, py] of [[ax, ay], [bx, by]]) {
        expect(Math.hypot((px - 100) / 100, (py - 50) / 50)).toBeCloseTo(1)
      }
      const dx = (ax + bx) / 2 - 100, dy = (ay + by) / 2 - 50
      expect(dx * (y - 50) - dy * (x - 100)).toBeCloseTo(0)
      expect(dx * (x - 100) + dy * (y - 50)).toBeGreaterThan(0)
    }
  })

  it('椭圆尖角很短时收窄基座，两条边都位于基座切线的外侧', () => {
    const node = adjustFigure(figure('cloudCallout'), { x: 200.01, y: 50 })
    const [ax, ay, , , , , , bx, by] = numbers(figureContour(node)!.path)
    expect(Math.hypot(ax - bx, ay - by)).toBeLessThan(16)
    for (const x of [ax, bx]) expect((x - 100) * 100.01).toBeGreaterThanOrEqual(10000 - 1e-8)
  })

  it.each(['cloudCallout', 'roundCallout'] as const)('%s 拖回内部时只显示主体，尖角停在边界', shape => {
    const node = adjustFigure(figure(shape), { x: 150, y: 50 })
    expect(node.adjust).toEqual({ x: 1, y: 0.5 })
    expect(adjustFigure(node, { x: 100, y: 50 }).adjust).toEqual(node.adjust)
    const diagonal = adjustFigure(node, { x: 130, y: 70 })
    expect(diagonal.adjust?.x).toBeCloseTo(shape === 'cloudCallout' ? 0.8 : 0.875)
    expect(diagonal.adjust?.y).toBeCloseTo(shape === 'cloudCallout' ? 0.9 : 1)
    const path = figureContour(diagonal)!.path
    if (shape === 'cloudCallout') expect(path.match(/A/g)).toHaveLength(2)
    else {
      expect(path.match(/A/g)).toHaveLength(4)
      expect(path).toBe(figureContour(node)!.path)
    }
  })

  it.each(['cloudCallout', 'roundCallout'] as const)('%s 极端拖动同时限制比例和像素且输出有限数', shape => {
    for (const width of [1, 1083, 10_000]) {
      const node = adjustFigure({ ...figure(shape), width, height: 1 }, { x: Number.MAX_VALUE, y: -1e20 })
      expect(node.adjust!.x).toBeLessThanOrEqual(10_000)
      expect(node.adjust!.x * width).toBeLessThanOrEqual(10_000_000)
      expect(node.adjust!.x * width).toBeCloseTo(width === 1 ? 10_000 : 10_000_000)
      expect(node.adjust!.y).toBe(-10_000)
      expect(figureContour(node)?.path).not.toMatch(/NaN|Infinity|undefined/)
    }
  })
})

describe.each(['roundCallout', 'cloudCallout'] as const)('%s 标注连线命中', shape => {
  const upright = { ...figure(shape), angle: 0, flipX: false, adjust: { x: 0.5, y: 2 } }
  const at = (node: CanvasNode, x: number, y: number) => hit({ spaceBoard: 1, nodes: [node], edges: [] }, { x, y })

  it('尖角从 (70,310) 延至 (70,410)，连线可落在内部和顶点，斜边外的空白不截获连线', () => {
    expect(at(upright, 73, 360)).toBe(upright)
    expect(at(upright, 70, 410)).toBe(upright)
    expect(at(upright, 77, 360)).toBeUndefined()
    expect(at(upright, 70, 416)).toBeUndefined()
    const behind = { ...figure('rect'), id: 'behind', y: 310, angle: 0 }
    const doc = { spaceBoard: 1 as const, nodes: [behind, upright], edges: [] }
    expect(hit(doc, { x: 70, y: 360 })).toBe(upright)
    expect(hit(doc, { x: 77, y: 360 })).toBe(behind)
  })

  it('粗描边也能接线，尖角末端仅覆盖实际圆形线帽', () => {
    const node = { ...upright, stroke: 12 }
    expect(at(node, 79, 360)).toBe(node)
    expect(at(node, 70, 415)).toBe(node)
    expect(at(node, 75, 415)).toBeUndefined()
  })

  it('两轴翻转再旋转 90° 后，斜向尖角的命中范围随轮廓移动', () => {
    const node = { ...figure(shape), angle: 90, flipY: true, adjust: { x: 1.1, y: 2 } }
    // 矩形基座投影到边上并在右圆角前收住，椭圆沿中心射线求切点。
    expect(at(node, 170, shape === 'roundCallout' ? 158 : 180)).toBe(node)
    expect(at(node, 220, 140)).toBe(node)
    expect(at(node, 170, 145)).toBeUndefined()
    expect(at(node, 150, 360)).toBeUndefined()
  })

  it('单轴翻转和非直角旋转按显示顺序计算', () => {
    const node = { ...figure(shape), adjust: { x: 1.1, y: 2 } }
    // 标注基座中点与尖角的中点先水平翻转，后绕 (70, 260) 旋转 30°。
    const dx = shape === 'roundCallout' ? 102 : 80
    const x = 70 - dx * Math.cos(Math.PI / 6) - 50
    const y = 260 - .5 * dx + 100 * Math.sin(Math.PI / 3)
    expect(at(node, x, y)).toBe(node)
    expect(at(node, x + 20, y)).toBeUndefined()
  })

  it('极细长尖角只在文件坐标范围内命中，不延伸到顶点之外', () => {
    const node = { ...upright, x: 0, y: 0, width: 1000, height: 1, adjust: { x: 1e20, y: 0.5 } }
    expect(at(node, 5_000_000, 0.5)).toBe(node)
    expect(at(node, 10_000_000, 0.5)).toBe(node)
    expect(at(node, 10_000_010, 0.5)).toBeUndefined()
    expect(at(node, 5_000_000, 10)).toBeUndefined()
  })

  it('拖回边界、退化到中心或缺少有效控制点都不产生选框外的命中区域', () => {
    for (const adjust of [undefined, { x: 0.5, y: 1 }, { x: 0.5, y: 0.5 }, { x: NaN, y: 2 }]) {
      const node = { ...upright, adjust }
      expect(at(node, 70, 260)).toBe(node)
      expect(at(node, 70, 320)).toBeUndefined()
    }
  })
})
