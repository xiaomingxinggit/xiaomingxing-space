import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { CanvasDocument, CanvasNode } from '../shared/board-types'
import { readCanvas } from '../shared/canvas-format'
import { quickShape } from '../src/canvas/boardCommands'
import { connect, hit } from '../src/canvas/boardGesture'
import { edgeGeometry, endpoint } from '../src/canvas/drawing'
import { PlacementPreview } from '../src/canvas/PlacementPreview'

const a: CanvasNode = { id: 'a', type: 'text', shape: 'round', text: '起点', x: 0, y: 0, width: 120, height: 80 }
const b: CanvasNode = { ...a, id: 'b', x: 300 }
const doc = (...nodes: CanvasNode[]): CanvasDocument => ({ spaceBoard: 1, nodes, edges: [] })
const reopen = (board: CanvasDocument) => readCanvas(JSON.parse(JSON.stringify(board)), '项目/主页.md')

describe('快捷创建按可见端口放置', () => {
  it('旋转 90° 后从左侧点击，副本保留角度，视觉间距 120，箭头朝左', () => {
    const source = { ...a, angle: 90 }
    const next = reopen(quickShape(doc(source), source, 'bottom'))
    expect(next.nodes[1]).toMatchObject({ x: -200, y: 0, width: 120, height: 80, angle: 90, text: '' })
    const route = edgeGeometry(next.edges[0], source, next.nodes[1])
    expect(route.points[0].x).toBeCloseTo(16)
    expect(route.points.at(-1)!.x).toBeCloseTo(-96)
    for (const point of route.points) expect(point.y).toBeCloseTo(40)
  })

  it('镜像后形状和半透明预览都在画面左边，不重复正文', () => {
    const source = { ...a, shape: 'rightArrow', flipX: true } as const
    const next = quickShape(doc(source), source, 'right')
    const preview = renderToStaticMarkup(createElement(PlacementPreview, { doc: doc(source), selected: source, side: 'right' }))
    expect(preview).toContain('left:-240px')
    expect(preview).toContain('scale(-1, 1)')
    expect(next.nodes[1]).toMatchObject({ x: -240, y: 0, flipX: true, text: '' })
  })

  it('细长矩形旋转后可向下创建，原始宽度不会被当成重叠区', () => {
    const source = { ...a, width: 480, height: 40, angle: 90 }
    const next = quickShape(doc(source), source, 'right')
    expect(next.nodes[1]).toMatchObject({ x: 0, y: 600 })
    const across = quickShape(doc(source), source, 'bottom')
    expect(across.nodes[1]).toMatchObject({ x: -160, y: 0 })
  })

  it('在泳道内单击快捷创建时，泳道背景不会把新图形推走', () => {
    const lane = { ...a, id: 'lane', shape: 'table', swimlane: 'vertical', x: -50, y: -100, width: 800, height: 600 } as const
    const next = quickShape(doc(lane, a), a, 'right')
    expect(next.nodes[2]).toMatchObject({ x: 240, y: 0 })
  })

  it.each([
    ['right', 'triangle'], ['right', 'swallowArrow'], ['bottom', 'leftBrace'], ['bottom', 'rightTriangle'],
  ] as const)('从 %s 向空白拖出 %s 时松手点对应轮廓端口', (side, shape) => {
    const point = { x: 520, y: 420 }
    const next = reopen(quickShape(doc(a), a, side, { point, shape }))
    expect(endpoint(next.nodes[1], next.edges[0].toSide!)).toEqual(point)
  })

  it('旋转后向空白拖线，更换形状时保留水平朝向，悬停时线和新图形一同预览', () => {
    const source = { ...a, angle: 90 }
    const pending = { point: { x: -240, y: 40 }, source, side: 'bottom', shape: 'triangle' } as const
    const next = quickShape(doc(source), source, pending.side, pending)
    const preview = renderToStaticMarkup(createElement(PlacementPreview, { doc: doc(source), pending }))
    expect(preview).toContain('left:-321px')
    expect(preview).toContain('wb-pending-line')
    expect(next.edges[0].toSide).toBe('right')
    expect(next.nodes[1]).toMatchObject({ x: -321, y: 2 })
  })
})

describe('指针选择连线端口', () => {
  it.each([
    { ...a, id: 'frame', shape: 'frame', width: 600, height: 320 },
    { ...a, id: 'lane', shape: 'table', swimlane: 'vertical', width: 600, height: 320 },
  ] as const)('$id 内部允许创建自由端点，靠近边缘可接线，同位置优先命中内部图形', container => {
    const board = doc(a, container)
    expect(hit(board, { x: 350, y: 130 })).toBeUndefined()
    expect(hit(board, { x: 300, y: 10 }, 1)).toBeUndefined()
    expect(hit(board, { x: 300, y: 10 }, 0.5)).toBe(container)
    expect(hit(board, { x: 300, y: -4 })).toBe(container)
    expect(hit(board, { x: 60, y: 2 })).toBe(a)
    const turned = { ...container, angle: 90 }
    expect(hit(doc(turned), { x: 300, y: 160 })).toBeUndefined()
    expect(hit(doc(turned), { x: 141, y: 160 })).toBe(turned)
  })

  it('连线预留间距内松手仍能吸附到图形，缩放后按屏幕距离判断', () => {
    expect(hit(doc(b), { x: 360, y: -4 })).toBe(b)
    expect(hit(doc(b), { x: 360, y: -4 }, 2)).toBeUndefined()
  })

  it('从顶部连到顶部时折线从上方绕过，拖入内部仍自动选择近侧', () => {
    const link = { start: a, side: 'top' } as const
    const next = connect(doc(a, b), link, { x: 358, y: 3 }, b)
    expect(next.edges[0]).toMatchObject({ fromSide: 'top', toSide: 'top' })
    expect(edgeGeometry(next.edges[0], a, b).points).toEqual([
      { x: 60, y: -4 }, { x: 60, y: -28 }, { x: 360, y: -28 }, { x: 360, y: -4 },
    ])
    expect(connect(doc(a, b), link, { x: 365, y: 40 }, b).edges[0].toSide).toBe('left')
  })

  it('旋转、翻转目标按屏幕落点选择，非居中端口可单独吸附', () => {
    const target = { ...b, angle: 90, flipX: true }
    expect(connect(doc(a, target), { start: a }, { x: 360, y: -19 }, target).edges[0].toSide).toBe('right')
    const triangle = { ...b, shape: 'rightTriangle' } as const
    expect(connect(doc(a, triangle), { start: a }, { x: 330, y: 20 }, triangle).edges[0].toSide).toBe('top')
  })

  it('重新连接起点和终点时保留手动折点、原有说明和位置，原位松手无需撤销', () => {
    const original = connect(doc(a, b), { start: a, side: 'right' }, { x: 300, y: 40 }, b)
    const edge = original.edges[0]
    const control = { x: 220, y: -80 }
    Object.assign(edge, { control, label: '继续', labelAt: 0.3 })
    const moved = connect(original, { start: a, side: 'right', replace: edge }, { x: 360, y: 80 }, b)
    expect(reopen(moved).edges[0]).toMatchObject({ id: edge.id, control, label: '继续', labelAt: 0.3, toSide: 'bottom' })
    const reverse = { start: b, side: 'left', replace: edge, reverse: true } as const
    expect(reopen(connect(original, reverse, { x: 60, y: 0 }, a)).edges[0]).toMatchObject({ control, fromSide: 'top', toSide: 'left' })
    expect(connect(original, reverse, { x: 120, y: 40 }, a)).toBe(original)
  })
})
