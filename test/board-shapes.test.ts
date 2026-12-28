import { describe, expect, it } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import type { CanvasDocument, CanvasEdge, CanvasNode } from '../shared/board-types'
import { readCanvas } from '../shared/canvas-format'
import { BoardArt } from '../src/canvas/BoardArt'
import { edgeGeometry, endpoint, nodeStyle } from '../src/canvas/drawing'
import { pngLayout } from '../src/canvas/exportBoard'
import { basicShapes, moreShapes, shapePath } from '../src/canvas/shapes'

const home = '项目/示例/项目主页.md'
const box = { x: 0, y: 0, width: 160, height: 80 }
const a: CanvasNode = { id: 'a', type: 'text', text: '准备\n出发', shape: 'round', ...box }
const b: CanvasNode = { ...a, id: 'b', x: 320, y: 100 }
const link: CanvasEdge = { id: 'ab', fromNode: 'a', toNode: 'b' }
const picture: CanvasNode = { id: 'p', type: 'file', file: '项目/示例/附件/图.png', ...box }
const crop = { x: 0.25, y: 0, width: 0.5, height: 1 }
const board: CanvasDocument = { spaceBoard: 1, nodes: [a, b], edges: [link] }
const art = (doc: CanvasDocument) => renderToStaticMarkup(createElement(BoardArt, {
  doc, assets: new Map(), selection: [],
}))

describe('画板样式与内容校验', () => {
  it('旧文件不补字段，扩展样式、图形、导图、回复与图片裁剪可往返', () => {
    expect(readCanvas(structuredClone(board), home)).toStrictEqual(board)
    const doc: CanvasDocument = { spaceBoard: 1, nodes: [
      { ...a, shape: 'star', italic: true, underline: true, strike: false, locked: false, list: 'number',
        group: 'g-1', angle: -42.5, flipX: false, flipY: true, dash: 'dashed', opacity: 0 },
      { ...b, shape: 'mind', collapsed: true, layout: 'tree' },
      { ...a, id: 'c', shape: 'comment', resolved: false, replies: ['新回复', '🌻'] },
      { ...a, id: 'd', shape: 'pen', points: [[0, 0], [1, 1]], stroke: 64, highlighter: true, opacity: 0.3 },
      { ...picture, crop },
    ], edges: [{ ...link, label: '出发', line: 'curve', stroke: 4, dash: 'dotted', locked: true,
      control: { x: 1.5, y: -80 }, opacity: 0.5, fromEnd: 'circle', toEnd: 'diamond',
      bold: true, italic: true, size: 20, ink: '#aa8833', fill: 'transparent' }] }
    expect(readCanvas(JSON.parse(JSON.stringify(doc)), home)).toStrictEqual(doc)
  })

  it('拒绝非法形状、越界样式、控制点、回复及跨类型字段', () => {
    for (const change of [
      { shape: 'constructor' }, { shape: 'external' }, { opacity: 1.1 }, { opacity: -0.1 }, { opacity: NaN },
      { group: '../g' }, { group: '' }, { angle: 361 }, { angle: Infinity }, { list: 'link' }, { dash: 'dot' },
      { locked: 0 }, { italic: 'yes' }, { underline: [] }, { strike: 1 }, { flipX: 'no' }, { flipY: null },
      { crop }, { highlighter: true }, { shape: 'pen', highlighter: 1, points: [[0, 0]] },
      { shape: 'pen', stroke: 65, points: [[0, 0]] }, { layout: 'tree' }, { collapsed: false },
      { shape: 'mind', layout: 'org' }, { shape: 'mind', collapsed: 1 }, { replies: [] }, { resolved: true },
      { shape: 'comment', replies: ['\0'] }, { shape: 'comment', replies: [null] }, { shape: 'comment', resolved: 1 },
    ]) {
      expect.soft(() => readCanvas({ ...board, nodes: [{ ...a, ...change }, b] }, home), JSON.stringify(change)).toThrow()
    }
    for (const change of [
      { stroke: 0 }, { stroke: 17 }, { dash: 'dot' }, { opacity: null }, { locked: 'yes' }, { fromEnd: 'square' },
      { control: null }, { control: { x: 0 } }, { control: { x: 1, y: -10_000_001 } },
      { control: { x: 1, y: NaN } }, { control: { x: 1, y: 2, z: 0 } },
      { size: 129 }, { bold: 1 }, { italic: 0 }, { fill: 'url(#x)' }, { ink: '#abc' },
    ]) {
      expect.soft(() => readCanvas({ ...board, edges: [{ ...link, ...change }] }, home), JSON.stringify(change)).toThrow()
    }
  })

  it('仅支持裁剪本项目内可预览的图片，裁剪框须完全落在原图上', () => {
    for (const change of [
      { crop: null }, { crop: { ...crop, width: 0 } }, { crop: { ...crop, y: -0.1 } },
      { crop: { ...crop, height: 2 } }, { crop: { ...crop, x: 0.51 } }, { crop: { ...crop, width: '1' } },
      { crop: { ...crop, url: 'https://example.com' } }, { crop, file: '项目/示例/附件/视频.mp4' },
      { crop, file: '项目/示例/附件/外链.svg' }, { file: 'https://example.com/a.png' },
      { file: '项目/示例/../../a.png' }, { file: '项目/其他/附件/图.png' },
    ]) {
      const doc = { ...board, edges: [], nodes: [{ ...picture, ...change }] }
      expect.soft(() => readCanvas(doc, home), JSON.stringify(change)).toThrow()
    }
  })
})

describe('画面与图片的几何', () => {
  it('工具栏的每种轮廓都能落盘、缩放并在画布实际使用，无重复方框占位', () => {
    const catalog = [...basicShapes, ...moreShapes]
    expect(basicShapes).toHaveLength(25)
    expect(moreShapes.map(item => item.name)).toEqual(expect.arrayContaining(['文档', '预定义流程', '手动输入']))
    const paths = new Set<string>()
    for (const { shape } of catalog) {
      const path = shapePath(shape, 160, 80)
      expect(path).not.toMatch(/NaN|Infinity|undefined/)
      expect(path).not.toBe(shapePath(shape, 80, 40))
      expect(paths.has(path), shape).toBe(false)
      paths.add(path)
      const doc = readCanvas({ ...board, edges: [], nodes: [{ ...a, shape }] }, home)
      expect(art(doc), shape).toContain('d="' + path + '"')
    }
  })

  it('旧批注和回复按普通便签文字显示，保留原始文件内容', () => {
    const original = { ...board, edges: [], nodes: [{ ...a, shape: 'comment', replies: ['一', '二'], resolved: true }] }
    const doc = readCanvas(structuredClone(original), home)
    const markup = art(doc)
    expect(markup).toContain('>准备\n出发\n一\n二<')
    expect(markup).not.toMatch(/条回复|已解决/)
    expect(nodeStyle(doc.nodes[0])).toEqual(nodeStyle({ ...a, shape: 'sticky' }))
    expect(doc).toStrictEqual(original)
  })

  it('五角星有五个凸角和五个凹角，编号、装饰、虚线与变换进入实际画面', () => {
    const markup = art({ ...board, edges: [], nodes: [{ ...a, shape: 'star', angle: 30, flipY: true, list: 'number',
      italic: true, strike: true, underline: true, dash: 'dashed', opacity: 0.65 }] })
    const outline = markup.match(/<path[^>]* d="([^"]+)"/)?.[1]
    expect(outline?.match(/-?[\d.]+/g)).toHaveLength(20)
    expect(markup).toContain('1. 准备\n2. 出发')
    expect(markup).toContain('font-style:italic')
    expect(markup).toContain('underline line-through')
    expect(markup).toContain('stroke-dasharray=')
    expect(markup).toContain('opacity:0.65')
    expect(markup).toContain('rotate(30deg)')
    expect(markup).toContain('scale(1, -1)')
  })

  it('加粗荧光笔默认半透明，用户指定的不透明度优先', () => {
    const pen = { ...a, shape: 'pen', points: [[0, 0], [1, 1]], highlighter: true } satisfies CanvasNode
    expect(nodeStyle(pen).opacity).toBeGreaterThan(0)
    expect(nodeStyle(pen).opacity).toBeLessThan(0.6)
    expect(nodeStyle({ ...pen, opacity: 0 }).opacity).toBe(0)
    expect(nodeStyle(pen).stroke).toBeGreaterThan(nodeStyle({ ...pen, highlighter: false }).stroke)
  })

  it('旋转和翻转绕中心生效，导出按旋转后的边界留白并遵循指定倍率', () => {
    const turned = { ...a, angle: 90, flipX: true }
    const top = endpoint(turned, 'right')
    expect(top.x).toBeCloseTo(80)
    expect(top.y).toBeCloseTo(-40)
    const doc = { ...board, nodes: [turned], edges: [] }
    expect(pngLayout(doc, { scale: 1 })).toMatchObject({ x: 8, y: -72, width: 144, height: 224, scale: 1 })
    expect(pngLayout(doc, { scale: 3 })).toMatchObject({ width: 432, height: 672, scale: 3 })
  })

  it('直角三角形斜边的两个端口可分别拖动，大括号的两端贴合笔画', () => {
    const triangle = { ...a, shape: 'rightTriangle' } as const
    const top = endpoint(triangle, 'top'), right = endpoint(triangle, 'right')
    expect(top.x).toBeLessThan(right.x)
    expect(top.x).toBe(top.y * 2)
    expect(right.x).toBe(right.y * 2)
    expect(endpoint({ ...a, shape: 'leftBrace' }, 'top')).toEqual({ x: 160, y: 0 })
    expect(endpoint({ ...a, shape: 'rightBrace' }, 'bottom')).toEqual({ x: 0, y: 80 })
  })

  it('弯折控制点落在线上，折线保持正交，曲线穿过拖动点，端点样式和线宽生效', () => {
    const control = { x: 210, y: -40 }
    const edge = { ...link, control, line: 'elbow', fromEnd: 'circle', toEnd: 'diamond', stroke: 5,
      label: '下一步', dash: 'dotted', ink: '#A02020', italic: true, size: 22 } satisfies CanvasEdge
    const elbow = edgeGeometry(edge, a, b)
    expect(elbow.label).toEqual(control)
    expect(elbow.points).toContainEqual(control)
    for (const [i, p] of elbow.points.slice(1).entries()) {
      expect(p.x === elbow.points[i].x || p.y === elbow.points[i].y).toBe(true)
    }
    const curve = edgeGeometry({ ...edge, line: 'curve' }, a, b)
    expect(curve.label).toEqual(control)
    const markup = art({ ...board, edges: [edge] })
    expect(markup).toContain('stroke-width="5"')
    expect(markup).toContain('stroke-dasharray=')
    expect(markup).toContain('font-size:22px')
    expect(markup).toContain('color:#A02020')
    expect(markup).toContain('font-style:italic')
  })
})
