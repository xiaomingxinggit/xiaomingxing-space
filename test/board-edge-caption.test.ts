import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { CanvasDocument, CanvasEdge, CanvasNode } from '../shared/board-types'
import { BoardArt } from '../src/canvas/BoardArt'
import { dragCaption, edgeGeometry, edgeLabelPoint, edgeStyle } from '../src/canvas/drawing'
import { captionLayout, CaptionLimitError, tabbedCaption } from '../src/canvas/edgeCaption'
import { exportLayout, pngLayout } from '../src/canvas/exportBoard'
import { multiSelection } from '../src/canvas/multiSelection'

const anchor = (id: string, x: number, y: number): CanvasNode =>
  ({ id, type: 'text', shape: 'anchor', text: '', x: x - 0.5, y: y - 0.5, width: 1, height: 1 })
const a = anchor('a', 0, 0), b = anchor('b', 200, 0)
const link: CanvasEdge = { id: 'ab', fromNode: 'a', toNode: 'b', fromSide: 'right', toSide: 'left', label: '灵感' }
const board = (edge: CanvasEdge, to = b): CanvasDocument => ({ spaceBoard: 1, nodes: [a, to], edges: [edge] })

describe('连线说明位置', () => {
  it('说明按弧长和有符号法向距离定位，移端点后随线走，折点仍在原处', () => {
    const edge = { ...link, labelAt: 0.25, labelOffset: -12 }
    expect(edgeGeometry(edge, a, b)).toMatchObject({
      label: { x: 50, y: -12 }, bend: { x: 100, y: 0 }, labelAngle: 0, path: 'M 0 0 L 200 0',
    })
    expect(edgeLabelPoint(edge, a, anchor('b', 0, 320))).toEqual({ x: 12, y: 80 })
    expect(edgeLabelPoint({ ...edge, fromEnd: 'hollowArrow' }, a, b)).toEqual({ x: 50, y: -12 })
  })

  it('拖回线中心时吸附，远离斜线时保持在文字框外约四像素，切换方向不改位置', () => {
    expect(dragCaption(link, a, b, { x: 103, y: -3 })).toEqual({ labelAt: 0.5, labelOffset: 0 })
    const from = anchor('a', 1026, 531), to = anchor('b', 1576, 406)
    const moved = { ...link, ...dragCaption(link, from, to, { x: 1448, y: 363 }) }
    const { label, labelAngle } = edgeGeometry(moved, from, to)
    expect(Math.abs(label.x - 1449)).toBeLessThan(2)
    expect(Math.abs(label.y - 413)).toBeLessThan(2)
    expect(labelAngle).toBe(0)
    const along = edgeGeometry({ ...moved, labelAlong: true }, from, to)
    expect(along.label).toEqual(label)
    expect(along.labelAngle).toBeCloseTo(-12.804, 2)
    expect(edgeGeometry({ ...link, labelAlong: true }, to, from).labelAngle).toBeCloseTo(-12.804, 2)
  })

  it('保留手动折点的旧说明位置，沿直角折线拖动只改说明', () => {
    const to = anchor('b', 200, 100)
    const edge: CanvasEdge = { ...link, line: 'elbow', control: { x: 40, y: 20 }, labelAlong: true }
    const original = edgeGeometry(edge, a, to)
    expect(original).toMatchObject({ label: edge.control, bend: edge.control, labelAngle: 90 })
    const move = dragCaption(edge, a, to, { x: 27, y: 65 })
    expect(move).toEqual({ labelAt: 0.35, labelOffset: 13 })
    expect(edgeGeometry({ ...edge, ...move }, a, to)).toMatchObject({
      path: original.path, bend: edge.control, label: { x: 27, y: 65 }, labelAngle: 90,
    })
  })

  it('圆角半径八像素时，半程点落在弧上并采用真实切线', () => {
    const corner: CanvasEdge = { ...link, toSide: 'top', line: 'rounded', labelAt: 0.5, labelAlong: true }
    const route = edgeGeometry(corner, a, anchor('b', 100, 100))
    expect(route.bend).toEqual({ x: 100, y: 0 })
    expect(route.label.x).toBeCloseTo(97.657, 2)
    expect(route.label.y).toBeCloseTo(2.343, 2)
    expect(route.labelAngle).toBeCloseTo(45, 2)
  })

  it('往圆角外拖动时用实际曲线的法线定位，方向不会随采样段跳变', () => {
    const corner: CanvasEdge = { ...link, toSide: 'top', line: 'rounded', labelAlong: true }
    const to = anchor('b', 200, 100)
    // 圆心 (192, 8)，从正上方顺时针转 30°，半径 8 + 偏移 16。
    const target = { x: 204, y: 8 - 12 * Math.sqrt(3) }
    const moved = dragCaption(corner, a, to, target)
    const { label, labelAngle } = edgeGeometry({ ...corner, ...moved }, a, to)
    expect(labelAngle).toBeCloseTo(30, 1)
    expect(label.x).toBeCloseTo(target.x, 2)
    expect(label.y).toBeCloseTo(target.y, 2)
  })

  it('中点吸附不能把线旁说明跳到直角的另一侧', () => {
    const corner: CanvasEdge = { ...link, toSide: 'top', line: 'elbow', labelAlong: true }
    const to = anchor('b', 100, 100), target = { x: 116, y: 2 }
    const moved = dragCaption(corner, a, to, target)
    expect(edgeGeometry({ ...corner, ...moved }, a, to)).toMatchObject({ label: target, labelAngle: 90 })
  })

  it('曲线采用实际弧长和切线，手动控制点附近的拖动可还原', () => {
    const curve: CanvasEdge = { ...link, line: 'curve', labelAlong: true, control: { x: 55, y: 80 } }
    const moved = dragCaption(curve, a, b, { x: 55, y: 90 })
    expect(moved.labelAt).toBeLessThan(0.46)
    const { label, labelAngle } = edgeGeometry({ ...curve, ...moved }, a, b)
    expect(label.x).toBeCloseTo(55, 0)
    expect(label.y).toBeCloseTo(90, 0)
    expect(labelAngle).toBeCloseTo(0, 0)
  })

  it('越过端点时留在端点，零长度和两端空心重叠的短线不会产生无效坐标', () => {
    expect(dragCaption(link, a, b, { x: 310, y: 0 })).toEqual({ labelAt: 1, labelOffset: 0 })
    const short: CanvasEdge = { ...link, fromEnd: 'hollowArrow', toEnd: 'hollowArrow', labelAt: 0.25 }
    expect(edgeLabelPoint(short, a, anchor('b', 8, 0))).toEqual({ x: 2, y: 0 })
    expect(dragCaption(link, a, a, { x: 40, y: 40 })).toEqual({ labelAt: 0.5, labelOffset: 0 })
    expect(edgeGeometry(short, a, a)).toMatchObject({ label: { x: 0, y: 0 }, labelAngle: 0 })
  })
})

describe('连线说明显示与导出', () => {
  it('画面和打印共用可选文字，链接只有预览数据，不生成可自行打开的链接', () => {
    const edge: CanvasEdge = { ...link, labelAt: 0.75, labelAlong: true, align: 'right',
      href: 'https://example.org/path', strike: true }
    expect(edgeStyle(edge)).toMatchObject({ align: 'right', underline: true, strike: true })
    expect(edgeStyle({ ...link, underline: true })).toMatchObject({ underline: true })
    const doc = board(edge, anchor('b', 0, 200))
    for (const printImages of [undefined, new Map()]) {
      const html = renderToStaticMarkup(createElement(BoardArt, { doc, assets: new Map(), selection: [], printImages }))
      expect(html).toContain('data-caption-href="https://example.org/path"')
      expect(html).not.toContain('<a ')
      expect(html).toContain('text-decoration:underline line-through')
      expect(html).toContain('text-align:right')
      expect(html).toContain('top:150px')
      expect(html).toContain('rotate(90deg)')
      expect(html).toContain('>灵感</span>')
    }
  })

  it('临时预览中的无效链接不生成点击目标，保留普通文字', () => {
    const doc = board({ ...link, href: 'file:///private' })
    const html = renderToStaticMarkup(createElement(BoardArt, { doc, assets: new Map(), selection: [] }))
    expect(html).not.toMatch(/data-caption-href|text-decoration:underline/)
    expect(html).toContain('>灵感</span>')
  })

  it('超出文字区自动换行时保留整框宽度，只有手工换行时按最长行收窄', () => {
    // Node 没有 Canvas2D，此处用浏览器实测的 128px 中文全角字宽。
    const metrics = { measureText: (text: string) => ({ width: text.length * 128 }) } as CanvasRenderingContext2D
    const layout = (label: string) => pngLayout(board({ ...link, label, size: 128 }), {}, metrics).edges[0].caption
    expect(layout('灵感')).toMatchObject({ lines: ['灵', '感'], box: { width: 240 } })
    expect(layout('灵\n感')).toMatchObject({ lines: ['灵', '感'], box: { width: 144 } })
  })

  it('超过一万像素的说明先排完整再缩放，PNG 和打印都留下末行与页边距', () => {
    const metrics = { measureText: (text: string) => ({ width: text.length * 128 }) } as CanvasRenderingContext2D
    const lines = ['首', ...Array<string>(62).fill('中'), '尾']
    const doc = board({ ...link, label: lines.join('\r\n'), size: 128 })
    const png = pngLayout(doc, {}, metrics)
    expect(png.edges[0].caption).toMatchObject({ lines })
    // 64 行，每行 179.2px，正文上下共 8px 内边距，画板上下各留 32px。
    expect(exportLayout(doc, metrics).height).toBeCloseTo(11540.8)
    expect(png.height).toBeLessThanOrEqual(8192)
    expect(png.height / png.scale).toBeGreaterThanOrEqual(11540.8)
    const wrapped = board({ ...link, label: lines.join(''), size: 128, labelAlong: true }, anchor('b', 0, 200))
    expect(exportLayout(wrapped, metrics).width).toBeCloseTo(11540.8)
  })

  it('按整词换行，同时保留空格、连续制表位和空行', () => {
    // 每个英文字母宽 10px，空格宽 5px，制表位每 8 个空格一个。
    const metrics = { measureText: (text: string) => ({
      width: text.replaceAll(' ', '').length * 5 + text.length * 5,
    }) } as CanvasRenderingContext2D
    const layout = (label: string) => pngLayout(board({ ...link, label, size: 20 }), {}, metrics).edges[0].caption
    expect(layout('implementation implementation implementation')).toMatchObject({
      lines: ['implementation ', 'implementation ', 'implementation'], box: { width: 240, height: 92 },
    })
    expect(layout('A\t\t\t\tB')).toMatchObject({ lines: ['A\t\t\t\tB'], box: { width: 186, height: 36 } })
    expect(tabbedCaption(metrics, 'A\t\t\t\tB')).toMatchObject({ width: 170, parts: expect.arrayContaining([{ text: 'B', x: 160 }]) })
    expect(layout('A\t\t\t\t\t\tB\n\n尾')).toMatchObject({
      lines: ['A\t\t\t\t\t', '\tB', '', '尾'], box: { width: 240, height: 120 },
    })
  })

  it('整词换行计入跟随的空格，过长单词拆行时保留字距和组合字素', () => {
    const metrics = { measureText: (text: string) => ({
      width: text.replaceAll('\u0301', '').length * 25 - (text.match(/AV/g)?.length ?? 0) * 10,
    }) } as CanvasRenderingContext2D
    const lines = (label: string) => captionLayout({ ...link, label }, a, metrics).lines
    // 一行只能容纳 8 个普通字母。首行余下 6 个位置，装不下第二个词和后面的空格。
    expect(lines('a 123456 c')).toEqual(['a ', '123456 c'])
    expect(lines('Café réglage')).toEqual(['Café ', 'réglage'])
    expect(lines('doc?abcd=1')).toEqual(['doc?', 'abcd=1'])
    expect(lines('AV'.repeat(7))).toEqual(['AVAVAVAVAV', 'AVAV'])
    expect(lines('e\u0301'.repeat(9))).toEqual(['e\u0301'.repeat(8), 'e\u0301'])
  })

  it('单词内部折行后，后续断点继续采用同一个词的字距', () => {
    // AB 两字宽 153，三个字宽 226。接下来的三个字宽 219，恰好能放入下一行。
    const metrics = { measureText: (text: string) => ({
      width: text.length * 80 - Math.max(0, text.length - 1) * 7,
    }) } as CanvasRenderingContext2D
    expect(captionLayout({ ...link, label: 'ABABA', size: 128 }, a, metrics).lines).toEqual(['AB', 'ABA'])
  })

  it('极端规模的单条说明拒绝导出，避免静默丢失后文', () => {
    for (const label of ['首' + '\n'.repeat(70_000) + '尾', '长'.repeat(300_000)]) {
      const doc = board({ ...link, label })
      expect(() => pngLayout(doc)).toThrow(CaptionLimitError)
      expect(() => exportLayout(doc)).toThrow(/连线说明过长/)
      expect(() => dragCaption(doc.edges[0], a, b, { x: 112, y: 20 })).not.toThrow()
    }
  })

  it('跨线只改变跳弧，说明保持在同一位置，PNG 采用对应字号和留白', () => {
    const doc = board({ ...link, labelAt: 0.75, labelOffset: 16, jump: true })
    doc.nodes.push(anchor('c', 50, -80), anchor('d', 50, 80))
    doc.edges.push({ id: 'cd', fromNode: 'c', toNode: 'd' })
    const [line] = pngLayout(doc).edges
    expect(line.path).toContain(' A ')
    expect(line.label).toEqual({ x: 150, y: 16 })
    expect(line.caption && line.caption.box.width).toBe(44)
    expect(line.caption && line.caption.box.height).toBeCloseTo(27.6)
    const large = pngLayout(board({ ...link, size: 20 })).edges[0].caption
    expect(large && large.box).toEqual({ x: 72, y: -18, width: 56, height: 36 })
  })

  it('旋转后的多行说明计入导出、透明图层和多选边界，保留页边距', () => {
    const edge = { ...link, label: '甲\n乙\n丙\n丁', size: 20, labelAlong: true, labelOffset: 50 }
    const doc = board(edge, anchor('b', 0, 40))
    const page = exportLayout(doc)
    expect(page.edges[0].box.x).toBeCloseTo(-110)
    expect(page.x).toBeCloseTo(-142)
    doc.edges.push({ id: 'other', fromNode: 'a', toNode: 'b' })
    expect(multiSelection(doc, ['other', link.id])!.box.x).toBeCloseTo(-110)
  })
})
