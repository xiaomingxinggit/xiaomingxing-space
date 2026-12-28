import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { CanvasDocument, CanvasEdge, CanvasNode, LineEnd } from '../shared/board-types'
import { readCanvas } from '../shared/canvas-format'
import { nudgeLayer, quickShape } from '../src/canvas/boardCommands'
import { copyAppearance, pasteAppearance } from '../src/canvas/boardShortcuts'
import { BoardArt } from '../src/canvas/BoardArt'
import { FormatBar } from '../src/canvas/FormatBar'
import { Handles } from '../src/canvas/Handles'
import { copySelection, selectionContent } from '../src/canvas/boardModel'
import { edgeGeometry, edgeStyle, edgeTips } from '../src/canvas/drawing'
import { pngLayout } from '../src/canvas/exportBoard'

const a: CanvasNode = { id: 'a', type: 'text', shape: 'rect', text: '', x: -40, y: -20, width: 40, height: 40 }
const b: CanvasNode = { ...a, id: 'b', x: 120, y: 60 }
const ab: CanvasEdge = { id: 'ab', fromNode: 'a', toNode: 'b', fromSide: 'right', toSide: 'left' }
const doc: CanvasDocument = { spaceBoard: 1, nodes: [a, b], edges: [ab] }
const read = (patch: object) => readCanvas({ ...doc, edges: [{ ...ab, ...patch }] }, '项目/主页.md').edges[0]
const render = (doc: CanvasDocument, edgePreview?: CanvasEdge) => renderToStaticMarkup(createElement(BoardArt, {
  doc, edgePreview, selection: [], assets: new Map(),
}))

describe('画板连线格式与默认值', () => {
  it('快捷创建使用圆角折线，旧文档原有的默认样式和导图无箭头规则仍然生效', () => {
    const next = quickShape({ spaceBoard: 1, nodes: [a], edges: [] }, a, 'right')
    expect(next.edges[0]).toMatchObject({ line: 'rounded', color: '#BBBFC4', stroke: 1, gap: 4, toEnd: 'openArrow' })
    expect(read({})).toEqual(ab)
    expect(edgeStyle(ab)).toMatchObject({ color: '#646A73', stroke: 2, fromEnd: 'none', toEnd: 'arrow' })
    expect(edgeStyle({ ...ab, mind: true })).toMatchObject({ toEnd: 'none' })
  })

  it('圆角折线、跨线和每种始末端均能原样保存', () => {
    for (const type of ['none', 'openArrow', 'arrow', 'hollowArrow', 'diamond', 'hollowDiamond', 'circle', 'cross',
      'hollowCircle', 'bar', 'many', 'oneOrMany', 'one', 'zeroOrMany', 'zeroOrOne']) {
      const patch = { line: 'rounded', jump: true, gap: 4, fromEnd: type, toEnd: type }
      expect(read(patch)).toEqual({ ...ab, ...patch })
    }
  })

  it('拒绝非法路径、端点、跨线开关和间距，避免覆盖未知内容', () => {
    for (const patch of [{ line: 'round' }, { toEnd: 'triangle' }, { fromEnd: [] }, { jump: 1 }, { jump: null },
      { jump: 'yes' }, { gap: NaN }, { gap: -1 }, { gap: 1.5 }, { gap: 17 }, { gap: '4' }]) {
      expect(() => read(patch)).toThrow()
    }
  })

  it('复制连线样式携带线型、端点和跨线，粘贴到图形不引入非法字段', () => {
    const source = { ...ab, line: 'rounded', jump: true, gap: 4, stroke: 1, toEnd: 'openArrow', label: '原文' } as const
    const other = { ...ab, label: '目标', line: 'straight', fromEnd: 'bar' } as const
    const result = pasteAppearance({ ...doc, edges: [other] }, ['ab', 'a'], copyAppearance(source))
    expect(result.edges[0]).toMatchObject({ line: 'rounded', jump: true, gap: 4, fromEnd: 'none', toEnd: 'openArrow', label: '目标' })
    expect(readCanvas(result, '项目/主页.md')).toEqual(result)
    const again = pasteAppearance(result, ['ab'], copyAppearance(a))
    expect(again.edges[0]).toMatchObject({ line: 'rounded', toEnd: 'openArrow', jump: true })
    expect(pasteAppearance(result, ['ab'], copyAppearance(ab)).edges[0].jump).toBeFalsy()
  })

  it('置顶、置底和逐层调整连线时保持图形顺序和锁定线的位置约束', () => {
    const other = { ...ab, id: 'other' }, locked = { ...ab, id: 'locked', locked: true }
    const board = { ...doc, edges: [ab, other, locked] }
    const front = nudgeLayer(board, ['ab'], 'front')
    expect(front.edges).toEqual([other, locked, ab])
    expect(front.nodes).toEqual(doc.nodes)
    expect(nudgeLayer(front, ['ab'], 'back')).toEqual(board)
    const up = nudgeLayer(board, ['ab'], 'up')
    expect(up.edges).toEqual([other, ab, locked])
    expect(nudgeLayer(up, ['ab'], 'down')).toEqual(board)
    expect(nudgeLayer(board, ['locked'], 'back')).toBe(board)
  })
})

describe('圆角、端点与预览', () => {
  const rounded: CanvasEdge = { ...ab, line: 'rounded', gap: 4, stroke: 1, toEnd: 'openArrow' }
  it('两侧与形状各留 4 像素，折角半径为 8，标签和手柄放在中间线段', () => {
    const { points, label, path } = edgeGeometry(rounded, a, b)
    expect(points).toEqual([{ x: 4, y: 0 }, { x: 60, y: 0 }, { x: 60, y: 80 }, { x: 116, y: 80 }])
    expect(label).toEqual({ x: 60, y: 40 })
    expect(path).toMatch(/^M 4 0 L 52 0 [CQA].*60 8 L 60 72 [CQA].*68 80 L 116 80$/)
    expect(render({ ...doc, edges: [rounded] })).toContain('d="' + path + '"')
    expect(pngLayout({ ...doc, edges: [rounded] }).edges[0].path).toBe(path)
  })

  it('手动移动中段后不引入额外拐角或斜线，短边缩小圆角，直线退化时没有零长度转弯', () => {
    const control = { x: 30, y: 45 }
    const route = edgeGeometry({ ...rounded, control }, a, b)
    expect(route.label).toEqual(control)
    expect(route.path).toMatch(/30 8 L 30 72/)
    const short = edgeGeometry(rounded, a, { ...b, y: -14 })
    expect(short.path).toMatch(/L 57 0 [CQA]/)
    expect(edgeGeometry(rounded, a, { ...b, y: -20 }).path).toBe('M 4 0 L 116 0')
  })

  it('自由端点不留间距，切换到直角或直线后仍保留形状一端的间距', () => {
    const anchor: CanvasNode = { ...b, shape: 'anchor', x: 120, y: 0, width: 1, height: 1 }
    for (const line of ['rounded', 'curve', 'straight', 'elbow'] as const) {
      const geometry = edgeGeometry({ ...rounded, line }, a, anchor)
      expect(geometry.points[0]).toEqual({ x: 4, y: 0 })
      expect(geometry.points.at(-1)).toEqual({ x: 120.5, y: 0.5 })
    }
  })

  it('15 类端点在画面上可区分，空心端点中的连线收短且保留透明底色', () => {
    const types: LineEnd[] = ['none', 'openArrow', 'arrow', 'hollowArrow', 'diamond', 'hollowDiamond', 'circle',
      'cross', 'hollowCircle', 'bar', 'many', 'oneOrMany', 'one', 'zeroOrMany', 'zeroOrOne']
    const images = types.map(toEnd => render({ ...doc, edges: [{ ...ab, toEnd }] }))
    expect(new Set(images).size).toBe(15)
    const hollow = { ...ab, toEnd: 'hollowCircle', fromEnd: 'hollowArrow', stroke: 2 } as const
    const route = edgeGeometry(hollow, a, { ...b, y: -20 })
    expect(route.path).toBe('M 10 0 L 110 0')
    const tips = edgeTips(hollow, route.points)
    expect(tips.map(t => [t.x, t.y])).toEqual([[0, 0], [120, 0]])
    expect(tips[0].angle).toBeCloseTo(Math.PI)
    expect(tips[1].angle).toBeCloseTo(0)
    expect(render({ ...doc, edges: [hollow] }).split('</svg>')[0]).not.toContain('fill="#FFFFFF"')
  })

  it('悬停临时展示端点和线色，原文档与导出均不被改写', () => {
    const preview = { ...rounded, color: '#1299DE' }
    const previous = render(doc)
    const html = render(doc, preview)
    expect(html).toContain('stroke="#1299DE"')
    expect(html).toContain('d="' + edgeGeometry(rounded, a, b).path + '"')
    expect(render(doc)).toBe(previous)
    expect(pngLayout(doc).edges[0].path).toBe('M 0 0 L 120 80')
  })

  it('所选连线的浮条只显示端点、交换、颜色、样式、说明与更多操作，锁定时只能解锁', () => {
    const noop = () => {}
    const toolbar = (edge: CanvasEdge) => {
      const html = renderToStaticMarkup(createElement(FormatBar, {
        box: a, view: { x: 0, y: 0, zoom: 1 }, content: doc.nodes, nodes: [], edge, run: noop,
        select: noop, frame: noop, change: noop, changeNode: noop, changeEdge: noop, arrange: noop, openCrop: noop, edit: noop,
        context: noop, branches: false,
      }))
      return Array.from(html.matchAll(/<button[^>]*aria-label="([^"]+)"/g), match => match[1])
    }
    expect(toolbar(rounded)).toEqual(['起点样式', '交换端点', '终点样式', '线条颜色', '连线样式', '添加文字', '更多操作'])
    expect(toolbar({ ...rounded, label: '关键词' })).toContain('沿线文字方向')
    expect(toolbar({ ...rounded, locked: true })).toEqual(['解锁'])
  })

  it('选择状态保留线芯颜色，蓝色操作点落在实际端点，中间拖动条随折线方向变化', () => {
    const link = { ...rounded, color: '#FF4400' }
    const selected = renderToStaticMarkup(createElement(BoardArt, {
      doc: { ...doc, edges: [link] }, selection: ['ab'], assets: new Map(),
    }))
    expect(selected).toContain('stroke="#FF4400"')
    expect(selected).toContain('stroke="#3370FF"')
    const grips = (link: CanvasEdge) => renderToStaticMarkup(createElement(Handles, {
      doc, link, nodes: [], zoom: 1, quick: true, dimensions: false, fold: () => {}, child: () => {},
    }))
    expect(grips(link)).toContain('left:4px;top:0')
    expect(grips(link)).toContain('left:116px;top:80px')
    expect(grips(link)).toContain('data-bend="vertical"')
    expect(grips({ ...link, fromSide: 'bottom', toSide: 'top' })).toContain('data-bend="horizontal"')
  })

  it('仅复制或导出连线保留原来留白，拆下导图连线不增加实心箭头', () => {
    const board = { ...doc, edges: [rounded] }
    const onlyLine = selectionContent(board, ['ab'])
    expect(pngLayout(onlyLine).edges[0].path).toBe(pngLayout(board).edges[0].path)
    const clone = copySelection(board, ['ab'], { x: 0, y: 0 })
    expect(readCanvas(clone, '项目/主页.md')).toEqual(clone)
    const branch = selectionContent({ ...doc, edges: [{ ...ab, mind: true }] }, ['ab'])
    expect(edgeStyle(branch.edges[0]).toEnd).toBe('none')
    expect(pngLayout(branch).edges[0].path).toContain(' C ')
  })

  it('短线段配粗线和复合端点时，PNG 边界仍包住方向相反的两个标记', () => {
    const edge = { ...ab, stroke: 16, fromEnd: 'zeroOrMany', toEnd: 'zeroOrMany' } as const
    const from = { ...a, x: 0, y: 0, shape: 'anchor', width: 1, height: 1 } as const
    const to = { ...from, id: 'b', x: 16 }
    const image = pngLayout({ ...doc, nodes: [from, to], edges: [edge] })
    // 线宽为 16 时标记长 19 × 3.8，圆环边框还需留半个描边的空间。
    expect(image.x).toBeLessThanOrEqual(-60)
    expect(image.x + image.width / image.scale).toBeGreaterThanOrEqual(77)
  })
})

describe('跨线', () => {
  const anchor = (id: string, x: number, y: number): CanvasNode =>
    ({ id, x, y, type: 'text', shape: 'anchor', text: '', width: 1, height: 1 })
  const nodes = [anchor('a', 0, 0), anchor('b', 120, 0), anchor('c', 60, -80), anchor('d', 60, 80)]
  const horizontal: CanvasEdge = { ...ab, stroke: 1, jump: true, toEnd: 'none' }
  const vertical: CanvasEdge = { id: 'cd', fromNode: 'c', toNode: 'd', fromSide: 'bottom', toSide: 'top' }
  const crossing = { ...doc, nodes, edges: [horizontal, vertical] }
  const paths = (doc: CanvasDocument) => pngLayout(doc).edges.map(edge => edge.path)

  it('相交处的直线替换为半圆并且两侧连续，画面与 PNG 路径一致', () => {
    const [over, under] = paths(crossing)
    expect(over).toBe('M 0.5 0.5 L 54.5 0.5 A 6 6 0 0 1 66.5 0.5 L 120.5 0.5')
    expect(under).toBe('M 60.5 -79.5 L 60.5 80.5')
    expect(render(crossing)).toContain('d="' + over + '"')
  })

  it('两线同时启用时仅上层连线跳过交点，改变层级后随之变化', () => {
    const both = { ...crossing, edges: [horizontal, { ...vertical, jump: true }] }
    expect(paths(both).map(d => d.includes(' A '))).toEqual([false, true])
    const reversed = nudgeLayer(both, ['ab'], 'front')
    expect(paths(reversed)[1]).toContain(' A 6 6 0 0 1 66.5 0.5')
  })

  it('曲线在交点前后仍是三次贝塞尔，两处相交各自生成弧线', () => {
    const both = { ...crossing, nodes: [...nodes, anchor('e', 30, -80), anchor('f', 30, 80)],
      edges: [{ ...horizontal, line: 'curve', control: { x: 60.5, y: 30.5 } }, vertical,
        { ...vertical, id: 'ef', fromNode: 'e', toNode: 'f' }] } satisfies CanvasDocument
    const [path] = paths(both)
    expect(path.match(/ A /g)).toHaveLength(2)
    expect(path).toMatch(/^M .* C .* A .* A .* C .*120\.5 0\.5$/)
    expect(render(both)).toContain('d="' + path + '"')
  })

  it('关闭跨线、隐藏、重叠、近端以及共享端点时不产生多余弧线', () => {
    const plain = 'M 0.5 0.5 L 120.5 0.5'
    expect(paths({ ...crossing, edges: [{ ...horizontal, jump: false }, vertical] })[0]).toBe(plain)
    for (const line of [{ ...vertical, opacity: 0 }, { ...ab, id: 'cd' }, { ...vertical, toNode: 'b' }]) {
      expect(paths({ ...crossing, edges: [horizontal, line] })[0]).toBe(plain)
    }
    expect(paths({ ...crossing, nodes: [...nodes.slice(0, 2), anchor('c', 2, -80), anchor('d', 2, 80)] })[0]).toBe(plain)
  })
})
