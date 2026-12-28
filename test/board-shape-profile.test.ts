import { describe, expect, it } from 'vitest'
import { basicShapeIds, type CanvasNode, type Shape } from '../shared/board-types'
import { readCanvas } from '../shared/canvas-format'
import { quickShape } from '../src/canvas/boardCommands'
import { presetNode } from '../src/canvas/boardGesture'
import { updateStyle } from '../src/canvas/boardShortcuts'
import { convertFigure } from '../src/canvas/figurePaint'
import { nodePath, nodeStyle, textArea, endpoint } from '../src/canvas/drawing'
import { shapePath } from '../src/canvas/shapes'

const create = (shape: Shape) => presetNode({ tool: shape }, { x: 80, y: 130 })!
const doc = (node: CanvasNode) => ({ spaceBoard: 1 as const, nodes: [node], edges: [] })
const read = (node: CanvasNode) => readCanvas(JSON.parse(JSON.stringify(doc(node))), '项目/项目主页.md').nodes[0]

describe('新建图形比例与样式', () => {
  it('25 个常用形状按各自的比例在鼠标右下方展开，快捷拖出采用相同预设', () => {
    const sizes = [
      [120,80], [120,80], [120,120], [120,120], [80,80],
      [80,100], [160,80], [160,80], [120,80], [120,80],
      [120,80], [120,72], [120,80], [108,76], [104,100],
      [98,88], [88,86], [120,120], [168,96], [168,96],
      [208,96], [120,100], [164,120], [164,120], [120,120],
    ]
    const source = create('text')
    for (const [i, shape] of basicShapeIds.entries()) {
      const node = create(shape)
      const [width, height] = sizes[i]
      expect(node, shape).toMatchObject({ x: 80, y: 130, width, height })
      const other = quickShape(doc(source), source, 'right', { point: { x: 520, y: 510 }, shape }).nodes[1]
      expect(other, shape).toMatchObject({ width, height })
      expect(nodePath(read(node))).toBe(nodePath(node))
    }
  })

  it('旧轮廓仍能回读，旧图形的同类副本保留原轮廓', () => {
    for (const shape of ['cloud', 'star', 'leftArrow', 'rightArrow', 'doubleArrow', 'plus', 'leftBrace', 'rightBrace'] as const) {
      const standard = create(shape)
      const legacy = { ...standard, figureVersion: undefined }
      expect(nodePath(read(legacy)), shape).toBe(shapePath(shape, legacy.width, legacy.height))
      expect(nodePath(standard), shape).not.toBe(nodePath(legacy))
      expect(nodePath(quickShape(doc(legacy), legacy, 'right').nodes[1])).toBe(nodePath(legacy))
    }
    expect(() => readCanvas(doc({ ...create('rect'), figureVersion: 2 } as unknown as CanvasNode), '')).toThrow()
    expect(() => readCanvas(doc({ ...create('table'), figureVersion: 1 }), '')).toThrow()
  })

  it('括号在框的一边，正文留在另一边，端口对应括号顶点', () => {
    for (const shape of ['leftBrace', 'rightBrace'] as const) {
      const n = create(shape), text = textArea(n)
      expect(text.width).toBeGreaterThan(108)
      if (shape === 'leftBrace') {
        expect(text.x + text.width).toBeLessThanOrEqual(138)
        expect(endpoint(n, 'top').x).toBe(n.x + n.width)
      } else {
        expect(text.x).toBeGreaterThanOrEqual(26)
        expect(endpoint(n, 'top').x).toBe(n.x)
      }
    }
  })

  it('手工选择同色值后连续转换和重开不丢色，括号可临时隐藏填充', () => {
    const rect = create('rect')
    const custom = updateStyle(doc(rect), [rect.id], { color: '#935AF6', fill: '#ECE2FE', autoBorder: false }).nodes[0]
    const star = read(convertFigure(custom, 'star'))
    const triangle = read(convertFigure(star, 'triangle'))
    expect(nodeStyle(triangle)).toMatchObject({ fill: '#ECE2FE', color: '#935AF6' })
    const brace = read(convertFigure(triangle, 'leftBrace'))
    expect(nodeStyle(brace).fill).toBe('transparent')
    expect(nodeStyle(read(convertFigure(brace, 'rect')))).toMatchObject({ fill: '#ECE2FE', color: '#935AF6' })
    const same = updateStyle(doc(rect), [rect.id], { fill: rect.fill }).nodes[0]
    expect(read(convertFigure(same, 'triangle'))).toMatchObject({ fill: rect.fill, color: '#F76964' })
  })

  it('图形与便签来回切换保持尺寸和中心', () => {
    const star = create('star')
    const sticky = read(convertFigure(star, 'sticky'))
    const rect = read(convertFigure(sticky, 'rect'))
    expect(rect).toMatchObject({ x: star.x, y: star.y, width: star.width, height: star.height })
    expect(nodeStyle(rect)).toMatchObject({ fill: '#E1EAFF', color: '#4E83FD' })
  })
})
