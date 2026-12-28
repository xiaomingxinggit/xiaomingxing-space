import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test } from 'vitest'
import type { CanvasDocument, CanvasEdge, CanvasNode } from '../shared/board-types'
import { BoardArt } from '../src/canvas/BoardArt'
import { edgeGeometry, edgeTips } from '../src/canvas/drawing'
import { measure, strokePoint } from '../src/canvas/edgeStroke'
import { pngLayout } from '../src/canvas/exportBoard'
import { routeCache } from '../src/canvas/routeCache'

const anchor = (id: string, x: number, y: number): CanvasNode =>
  ({ id, type: 'text', shape: 'anchor', text: '', x: x - 0.5, y: y - 0.5, width: 1, height: 1 })
const a = anchor('a', 0, 0), b = anchor('b', 100, 7)
const link: CanvasEdge = { id: 'ab', fromNode: 'a', toNode: 'b', fromSide: 'right', toSide: 'top',
  line: 'rounded', stroke: 2, toEnd: 'zeroOrMany' }

test.each(['rounded', 'elbow'] as const)('%s 末段短于复合符号时，从背面正交接入空心圆环', line => {
  const edge = { ...link, line }
  const route = edgeGeometry(edge, a, b)
  const [mark] = edgeTips(edge, route.points)
  expect(mark).toMatchObject({ x: 100, y: 7, angle: Math.PI / 2, inset: 19 })
  const last = route.sections.at(-1)!
  expect(last.b).toEqual({ x: 100, y: -12 })
  expect((last.q ?? last.a).x).toBe(100)
  expect((last.q ?? last.a).y).toBeLessThan(-12)
  for (const { a, b, p } of route.sections) if (!p) expect(a.x === b.x || a.y === b.y).toBe(true)
  if (line === 'rounded') expect(route.path).toContain(' C ')
})

test('交换端点时，短首段也从空心符号背面出发', () => {
  const edge: CanvasEdge = { ...link, fromNode: 'b', toNode: 'a', fromSide: 'top', toSide: 'right',
    fromEnd: 'zeroOrMany', toEnd: 'none' }
  const first = edgeGeometry(edge, b, a).sections[0]
  expect(first.a).toEqual({ x: 100, y: -12 })
  expect((first.p ?? first.b).x).toBe(100)
  expect((first.p ?? first.b).y).toBeLessThan(-12)
})

test('急弯曲线的粗空心端点沿两端切线连接，仍穿过手动控制点', () => {
  const control = { x: 45, y: 84 }
  const edge: CanvasEdge = { ...link, line: 'curve', fromEnd: 'hollowDiamond', stroke: 8, control }
  const [first, last] = edgeGeometry(edge, a, b).sections
  // 线宽 8 时放大 2.2 倍，菱形深 22，圆环背面离尖端 41.8。
  expect(first.a).toEqual({ x: 22, y: 0 })
  expect(first.p!.x).toBeGreaterThan(22)
  expect(first.p!.y).toBe(0)
  expect(first.b).toEqual(control)
  expect(last.a).toEqual(control)
  expect(last.b.x).toBe(100)
  expect(last.b.y).toBeCloseTo(-34.8)
  expect(last.q!.x).toBe(100)
  expect(last.q!.y).toBeLessThan(-34.8)
})

test('手动急弯从圆环前方绕到背面时，主线不横穿圆心', () => {
  const edge: CanvasEdge = { ...link, line: 'curve', stroke: 8, control: { x: 45, y: 84 } }
  const { sections } = edgeGeometry(edge, a, b)
  // 零或多个的空心圆半径为 4 × 2.2，圆心沿切线退回 15 × 2.2。
  const { spans } = measure(sections, 0.01)
  const nearest = Math.min(...spans.map(({ b }) => Math.hypot(b.x - 100, b.y + 26)))
  expect(nearest).toBeCloseTo(8.8)
})

test('两端空心标记已覆盖整段共线曲线时，不倒画穿过标记的线', () => {
  const edge: CanvasEdge = { ...link, line: 'curve', toSide: 'left', fromEnd: 'hollowCircle', toEnd: 'hollowDiamond' }
  expect(edgeGeometry(edge, a, anchor('b', 16, 0)).sections).toEqual([])
})

test('共线曲线只剩一像素可见时，主线不会回折到空心标记内', () => {
  const edge: CanvasEdge = { ...link, line: 'curve', toSide: 'left', fromEnd: 'hollowCircle', toEnd: 'hollowDiamond' }
  const route = edgeGeometry(edge, a, anchor('b', 21, 0))
  expect(route.sections[0].a).toEqual({ x: 10, y: 0 })
  expect(route.sections.at(-1)!.b).toEqual({ x: 11, y: 0 })
  expect(measure(route.sections, 0.01).length).toBeCloseTo(1)
})

test('同向粗端点的弯曲描边留在 PNG 范围内', () => {
  const edge: CanvasEdge = { ...link, line: 'curve', stroke: 16, fromSide: 'top', fromEnd: 'zeroOrMany' }
  const image = pngLayout({ spaceBoard: 1, nodes: [a, anchor('b', 180, 0)], edges: [edge] })
  const route = measure(image.edges[0].sections)
  // 两个竖直控制柄等长，拱顶在弧长中点，边界还要包含半个线宽。
  const top = strokePoint(route, route.length / 2).point
  expect(top.y - 8).toBeGreaterThanOrEqual(image.y)
})

test('跨线、端点移动后复用的缓存、画面和导出都连到同一圆环背面', () => {
  const edges: CanvasEdge[] = [{ ...link, jump: true }, { id: 'cd', fromNode: 'c', toNode: 'd' }]
  const paths = routeCache()
  for (const y of [7, 12, 7]) {
    const nodes = [a, anchor('b', 100, y), anchor('c', 40, -60), anchor('d', 40, 60)]
    const doc: CanvasDocument = { spaceBoard: 1, nodes, edges }
    const cached = paths(edges, new Map(nodes.map(n => [n.id, n])))!.get('ab')!
    expect(cached.path.match(/ A /g)).toHaveLength(1)
    expect(cached.path.endsWith(' 100 ' + (y - 19))).toBe(true)
    expect(pngLayout(doc).edges[0].path).toBe(cached.path)
    const html = renderToStaticMarkup(createElement(BoardArt, { doc, assets: new Map(), selection: [] }))
    expect(html).toContain('d="' + cached.path + '"')
  }
})
