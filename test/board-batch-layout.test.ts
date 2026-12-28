import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import type { CanvasDocument, CanvasNode } from '../shared/board-types'
import { readCanvas } from '../shared/canvas-format'
import { batchFocus, batchGuides, batchItems, batchNodes, changeBatch } from '../src/canvas/batchLayout'
import { BatchLayout } from '../src/canvas/BatchLayoutPanel'
import { createBoardFile } from '../src/canvas/boardAutosave'
import { bounds, type TextNode } from '../src/canvas/boardModel'
import { rotatedBox } from '../src/canvas/boardGeometry'
import { multiSelection } from '../src/canvas/multiSelection'

const rect = (id: string, x: number, y: number, width = 100, height = 60): TextNode =>
  ({ id, type: 'text', shape: 'rect', text: id, x, y, width, height })
const board = (nodes: CanvasNode[]): CanvasDocument => ({ spaceBoard: 1, nodes, edges: [] })
const geometry = (doc: CanvasDocument) => doc.nodes.map(n => [n.x, n.y, n.width, n.height])
const reopen = (doc: CanvasDocument) => readCanvas(JSON.parse(JSON.stringify(doc)), '项目/主页.md')
const a = rect('a', -50, 10, 90, 80)
const b = rect('b', 120, 50, 140, 48)
const pair = board([a, b])

describe('组合外框与尺寸约束', () => {
  it.each([90, -90, 270])('组内图形旋转 %i 度时围绕实际中心等宽，保留组合左上角和可见高度', angle => {
    const doc = board([{ ...rect('a', 0, 0, 100, 40), angle, group: 'g' },
      { ...rect('b', 120, 0, 100, 40), angle, group: 'g' }, rect('c', 400, 0, 320, 100)])
    const { doc: result } = changeBatch(doc, doc.nodes, {}, { type: 'size', size: 'width', base: 'c' })
    const group = reopen(result).nodes.slice(0, 2)
    expect(bounds(group.map(rotatedBox))).toEqual({ x: 30, y: -30, width: 320, height: 100 })
    expect(geometry(result).slice(0, 2)).toEqual([[20, -20, 100, 80], [260, -20, 100, 80]])
    expect(group.map(n => n.angle)).toEqual([angle, angle])
  })

  it('含斜向成员的组合允许 Shift 等比缩放，保留原角度和成员相对位置', () => {
    const doc = board([{ ...rect('a', 0, 0, 60, 40), angle: 30, group: 'g' },
      { ...rect('b', 120, 0, 60, 40), angle: 30, group: 'g' }, rect('c', 500, 0)])
    const result = changeBatch(doc, doc.nodes, {},
      { type: 'resize', id: 'a', corner: 'se', proportional: true, delta: { x: 192, y: 65 } })
    expect(result.error).toBeUndefined()
    expect(geometry(reopen(result.doc))).toEqual([[6, 12, 120, 80], [246, 12, 120, 80], [500, 0, 100, 60]])
    expect(result.doc.nodes[1].angle).toBe(30)
  })

  it('斜向组合的单轴伸缩无法保持直角，拒绝整个操作并解释，先处理的普通图形也恢复原状', () => {
    const doc = board([rect('first', -200, 10), { ...a, group: 'g', angle: 45 }, { ...b, group: 'g' },
      rect('base', 500, 0, 600, 80)])
    const mode = { size: 'height' } as const
    const result = changeBatch(doc, doc.nodes, mode, { type: 'size', size: 'width', base: 'base' })
    expect(result.doc).toBe(doc)
    expect(result.mode).toBe(mode)
    expect(result.error).toMatch(/等比缩放/)
    const moved = changeBatch(doc, doc.nodes, {}, { type: 'move', id: 'a', delta: { x: 15, y: 20 } })
    expect(geometry(moved.doc).slice(1, 3)).toEqual([[-35, 30, 90, 80], [135, 70, 140, 48]])
  })

  it('组合的可见宽度超过单体上限时拒绝整批等宽，不能截成不同宽度并启用同步', () => {
    const doc = board([{ ...rect('a', 0, 0), group: 'g' }, { ...rect('b', 12100, 0), group: 'g' }, rect('c', 13000, 0)])
    const result = changeBatch(doc, doc.nodes, {}, { type: 'size', size: 'width' })
    expect(result.doc).toBe(doc)
    expect(result.mode.size).toBeUndefined()
    expect(result.error).toMatch(/10000/)
    const moved = changeBatch(doc, doc.nodes, {}, { type: 'move', id: 'a', delta: { x: 30, y: 50 } })
    expect(geometry(moved.doc).slice(0, 2)).toEqual([[30, 50, 100, 60], [12130, 50, 100, 60]])
  })

  it.each([11000, -90])('拖拽单个基准 %i 像素导致尺寸越界时保留旧快照', delta => {
    const result = changeBatch(pair, pair.nodes, {},
      { type: 'resize', id: 'a', corner: 'e', delta: { x: delta, y: 0 } })
    expect(result.doc).toBe(pair)
    expect(result.error).toMatch(/10000/)
  })

  it('整组缩小会使成员不足一个像素时，不能强行给成员钳到单像素', () => {
    const doc = board([{ ...rect('a', 0, 0, 1), group: 'g' }, { ...rect('b', 100, 0), group: 'g' }, rect('base', 300, 0, 10)])
    const result = changeBatch(doc, doc.nodes, {}, { type: 'size', size: 'width', base: 'base' })
    expect(result.doc).toBe(doc)
    expect(result.error).toMatch(/1 至 10000/)
  })
})

describe('批量排版范围与尺寸', () => {
  it('只计算可编辑图形，排除锚点、泳道及同组标题、锁定项和重复项，边界为 2 至 100', () => {
    const ignored: CanvasNode[] = [
      { ...rect('p', 80, 0), shape: 'anchor' }, { ...rect('frame', 0, 0), shape: 'frame', group: 'lane' },
      { ...rect('label', 0, -60), group: 'lane' }, { ...rect('lock', 40, 70), locked: true },
    ]
    expect(batchNodes([a, a, ...ignored])).toEqual([])
    expect(batchNodes([...ignored, a, b])).toEqual([a, b])
    const hundred = Array.from({ length: 100 }, (_, i) => rect('n' + i, i * 130, 0))
    expect(batchNodes([...hundred, ...ignored])).toHaveLength(100)
    expect(batchNodes([...hundred, b])).toEqual([])
  })

  it('没有指定基准时分别取最大宽高，保留左上角、层级、未选图形及吸附连线', () => {
    const outside = rect('c', 400, 10, 300, 300)
    const doc: CanvasDocument = { ...board([a, outside, b]), edges: [{ id: 'line', fromNode: 'a', toNode: 'b' }] }
    const next = changeBatch(doc, [a, b], {}, { type: 'size', size: 'both' })
    expect(geometry(next.doc)).toEqual([[-50, 10, 140, 80], [400, 10, 300, 300], [120, 50, 140, 80]])
    expect(next.doc.nodes[1]).toBe(outside)
    expect(next.doc.edges).toBe(doc.edges)
    expect(next.mode.size).toBe('both')
    expect(reopen(next.doc)).toEqual(next.doc)
    expect(geometry(doc)).toEqual([[-50, 10, 90, 80], [400, 10, 300, 300], [120, 50, 140, 48]])
  })

  it.each([
    ['width', [[-50, 10, 90, 80], [120, 50, 90, 48]]],
    ['height', [[-50, 10, 90, 80], [120, 50, 140, 80]]],
    ['both', [[-50, 10, 90, 80], [120, 50, 90, 80]]],
  ] as const)('指定小图形为基准进行 %s 同步，重复点击仅解除同步', (size, result) => {
    const action = { type: 'size', size, base: 'a' } as const
    const on = changeBatch(pair, pair.nodes, {}, action)
    expect(geometry(on.doc)).toEqual(result)
    const off = changeBatch(on.doc, on.doc.nodes, on.mode, action)
    expect(off.doc).toBe(on.doc)
    expect(off.mode.size).toBeUndefined()
    const resize = changeBatch(off.doc, off.doc.nodes, off.mode,
      { type: 'resize', id: 'a', corner: 'se', delta: { x: 20, y: 5 } })
    expect(geometry(resize.doc)).toEqual([[-50, 10, 110, 85], result[1]])
  })

  it('拖拽基准的左上角缩放，等宽时只同步宽度，其余图形保持原始坐标', () => {
    const next = changeBatch(pair, pair.nodes, { size: 'width' },
      { type: 'resize', id: 'a', corner: 'nw', delta: { x: -25, y: 10 } })
    expect(geometry(next.doc)).toEqual([[-75, 20, 115, 70], [120, 50, 115, 48]])
    const same = changeBatch(next.doc, next.doc.nodes, next.mode, { type: 'size', size: 'both', base: 'a' })
    expect(geometry(same.doc)).toEqual([[-75, 20, 115, 70], [120, 50, 115, 70]])
    expect(changeBatch(same.doc, same.doc.nodes, same.mode,
      { type: 'resize', id: 'a', corner: 'se', delta: { x: 0, y: 0 } }).doc).toBe(same.doc)
  })

  it('完整组合按一项缩放，保留成员在组内的相对位置及组号，不把超限选区截成一部分', () => {
    const group = [rect('u', 0, 0, 40, 20), rect('v', 60, 20, 40, 20)].map(n => ({ ...n, group: 'g' }))
    expect(batchNodes(group)).toEqual([])
    const doc = board([...group, rect('other', 300, 30, 200, 80)])
    const next = changeBatch(doc, doc.nodes, {}, { type: 'size', size: 'both', base: 'other' })
    expect(geometry(reopen(next.doc))).toEqual([[0, 0, 80, 40], [120, 40, 80, 40], [300, 30, 200, 80]])
    expect(next.doc.nodes.map(n => n.group)).toEqual(['g', 'g', undefined])
    expect(changeBatch(pair, [b], {}, { type: 'size', size: 'both' }).doc).toBe(pair)
  })

  it('整组移动和缩放时携带组内自由线的锚点与控制点，未成组的自由线不受影响', () => {
    const anchor = (id: string, x: number, group?: string): CanvasNode =>
      ({ ...rect(id, x, 30, 1, 1), shape: 'anchor', group, text: '' })
    const nodes = [{ ...rect('r', 0, 0), group: 'g' }, rect('target', 280, 10, 200, 120)]
    const doc: CanvasDocument = { spaceBoard: 1, nodes: [...nodes, anchor('a', 10, 'g'), anchor('b', 90, 'g'),
      anchor('c', 140), anchor('d', 200)], edges: [
      { id: 'inside', fromNode: 'a', toNode: 'b', line: 'curve', control: { x: 50, y: 50 } },
      { id: 'outside', fromNode: 'c', toNode: 'd', line: 'curve', control: { x: 160, y: 70 } },
    ] }
    const selection = ['r', 'inside', 'target']
    const moved = changeBatch(doc, nodes, {}, { type: 'move', id: 'r', delta: { x: -20, y: 12 } }, selection)
    expect(moved.doc.nodes.slice(2, 4)).toMatchObject([{ x: -10, y: 42 }, { x: 70, y: 42 }])
    expect(moved.doc.edges[0].control).toEqual({ x: 30, y: 62 })
    const scaled = changeBatch(doc, nodes, {}, { type: 'size', size: 'both', base: 'target' }, selection)
    expect(geometry(reopen(scaled.doc)).slice(2)).toEqual([[20, 60, 1, 1], [180, 60, 1, 1], [140, 30, 1, 1], [200, 30, 1, 1]])
    expect(scaled.doc.edges[0].control).toEqual({ x: 100, y: 100 })
    expect(scaled.doc.edges[1]).toBe(doc.edges[1])
    const partial = { ...doc, nodes: [...doc.nodes, { ...rect('other', 60, 0), group: 'g' }] }
    expect(changeBatch(partial, nodes, {}, { type: 'move', id: 'r', delta: { x: 10, y: 5 } }, selection).doc.nodes[2]).toBe(doc.nodes[2])
  })

  it('穿透只选组内图形与外部图形，移动、等宽和整理都不能带走未选中的自由线', () => {
    const members = [{ ...rect('r', 0, 0), group: 'g' }, rect('other', 300, 20, 160)]
    const anchor = (id: string, x: number): TextNode => ({ ...rect(id, x, 80, 1, 1), shape: 'anchor', group: 'g', text: '' })
    const doc: CanvasDocument = { spaceBoard: 1, nodes: [...members, anchor('p', 0), anchor('q', 220)], edges: [
      { id: 'line', fromNode: 'p', toNode: 'q', line: 'curve', control: { x: 120, y: 145 } },
    ] }
    const selection = ['r', 'other']
    expect(batchItems(members, doc, selection)[0].width).toBe(100)
    expect(batchItems(members, doc, [...selection, 'line'])[0].width).toBe(221)
    for (const action of [
      { type: 'move', id: 'r', delta: { x: 14, y: 20 } },
      { type: 'size', size: 'width', base: 'other' },
      { type: 'tidy' },
    ] as const) {
      const result = changeBatch(doc, members, {}, action, selection)
      expect(result.doc).not.toBe(doc)
      expect(result.doc.nodes[2]).toBe(doc.nodes[2])
      expect(result.doc.nodes[3]).toBe(doc.nodes[3])
      expect(result.doc.edges).toBe(doc.edges)
    }
  })

  it('未选完整的组按独立成员排版，入口、可见操作框和批量修改的范围一致', () => {
    const nodes = [rect('p', 0, 0), rect('q', 130, 0, 120), rect('r', 300, 0)].map(n => ({ ...n, group: 'g' }))
    const doc = board(nodes)
    const selection = ['p', 'q']
    const multi = multiSelection(doc, selection)!
    expect(batchNodes(multi.nodes, multi)).toEqual(nodes.slice(0, 2))
    expect(batchItems(multi.nodes, doc, selection).map(n => n.id)).toEqual(selection)
    const moved = changeBatch(doc, multi.nodes, {}, { type: 'move', id: 'q', delta: { x: 20, y: 30 } }, selection)
    expect(geometry(moved.doc)).toEqual([[0, 0, 100, 60], [150, 30, 120, 60], [300, 0, 100, 60]])
    expect(moved.doc.nodes[2]).toBe(nodes[2])
    const all = multiSelection(doc, ['p', 'q', 'r'])!
    expect(batchNodes(all.nodes, all)).toHaveLength(0)
    const hundred = board(Array.from({ length: 102 }, (_, i) => ({ ...rect('n' + i, i * 130, 0), group: 'g' })))
    const tooMany = multiSelection(hundred, hundred.nodes.slice(0, 101).map(n => n.id))!
    expect(batchNodes(tooMany.nodes, tooMany)).toHaveLength(0)
  })
})

const scattered = board([rect('d', 145, 105), rect('a', 0, 0), rect('c', 5, 100), rect('b', 140, 5)])
const tidy = (doc: CanvasDocument) => changeBatch(doc, doc.nodes, {}, { type: 'tidy' })
const positions = (doc: CanvasDocument) => doc.nodes.map(n => [n.id, n.x, n.y])

describe('整理与间距', () => {
  it('按画面从上到下、从左到右整理两行，保留原间距，第二次点击只停止自动排版', () => {
    const next = tidy(scattered)
    expect(positions(next.doc)).toEqual([['d', 140, 100], ['a', 0, 0], ['c', 0, 100], ['b', 140, 0]])
    expect(next.mode.grid).toMatchObject({ order: ['a', 'b', 'c', 'd'], columns: 2, gap: { x: 40, y: 40 } })
    const off = changeBatch(next.doc, next.doc.nodes, next.mode, { type: 'tidy' })
    expect(off.doc).toBe(next.doc)
    expect(off.mode.grid).toBeUndefined()
    expect(tidy(next.doc).doc).toBe(next.doc)
  })

  it('单列或单行均分空白，重叠的图形散开成网格', () => {
    const vertical = tidy(board([rect('a', -10, 0), rect('b', -5, 90), rect('c', -12, 220)]))
    expect(positions(vertical.doc)).toEqual([['a', -12, 0], ['b', -12, 110], ['c', -12, 220]])
    const horizontal = tidy(board([rect('a', 10, -5), rect('b', 150, 0), rect('c', 330, 3)]))
    expect(positions(horizontal.doc)).toEqual([['a', 10, -5], ['b', 170, -5], ['c', 330, -5]])
    const overlap = tidy(board(['a', 'b', 'c', 'd'].map(id => rect(id, 0, 0))))
    expect(positions(overlap.doc)).toEqual([['a', 0, 0], ['b', 124, 0], ['c', 0, 84], ['d', 124, 84]])
  })

  it('拖粉色间距线时以初始间距为基准，跟随指针，最小可到零，换行不累加误差', () => {
    const { doc, mode } = tidy(scattered)
    const next = changeBatch(doc, doc.nodes, mode, { type: 'gap', axis: 'x', index: 0, delta: 10 })
    expect(next.mode.grid?.gap).toEqual({ x: 60, y: 40 })
    expect(positions(next.doc)).toEqual([['d', 160, 100], ['a', 0, 0], ['c', 0, 100], ['b', 160, 0]])
    const close = changeBatch(next.doc, next.doc.nodes, next.mode, { type: 'gap', axis: 'y', index: 0, delta: -50 })
    expect(positions(close.doc)).toEqual([['d', 160, 60], ['a', 0, 0], ['c', 0, 60], ['b', 160, 0]])
    expect(mode.grid?.gap).toEqual({ x: 40, y: 40 })
    expect(reopen(close.doc)).toEqual(close.doc)
  })

  it('换位只交换布局里的位置，不改层级；向原位或无效位置释放不写入历史', () => {
    const { doc, mode } = tidy(scattered)
    const next = changeBatch(doc, doc.nodes, mode, { type: 'swap', id: 'a', target: 'd' })
    expect(positions(next.doc)).toEqual([['d', 0, 0], ['a', 140, 100], ['c', 0, 100], ['b', 140, 0]])
    for (const target of ['a', 'missing']) {
      expect(changeBatch(doc, doc.nodes, mode, { type: 'swap', id: 'a', target }).doc).toBe(doc)
    }
    expect(mode.grid?.order).toEqual(['a', 'b', 'c', 'd'])
  })

  it('不同列宽和行高按可见外框对齐，拖拽同步缩放后仍保持间距', () => {
    const doc = board([rect('a', 0, 0, 100, 40), rect('b', 140, 0, 60, 60),
      rect('c', 0, 95, 120, 70), rect('d', 140, 95, 80, 60)])
    const arranged = tidy(doc)
    expect(arranged.mode.grid?.gap).toEqual({ x: 20, y: 35 })
    expect(arranged.doc).toBe(doc)
    const next = changeBatch(doc, doc.nodes, arranged.mode, { type: 'size', size: 'both', base: 'a' })
    expect(geometry(next.doc)).toEqual([[0, 0, 100, 40], [120, 0, 100, 40], [0, 75, 100, 40], [120, 75, 100, 40]])
    const resized = changeBatch(next.doc, next.doc.nodes, next.mode,
      { type: 'resize', id: 'a', corner: 'se', delta: { x: 8, y: -4 } })
    expect(geometry(resized.doc)).toEqual([[0, 0, 108, 36], [128, 0, 108, 36], [0, 71, 108, 36], [128, 71, 108, 36]])
  })

  it('旋转图形按实际外框排版，未整理时可自由移动，坐标超出文件边界则整次拒绝', () => {
    const doc = board([{ ...rect('a', 0, 0, 100, 40), angle: 90 }, rect('b', 120, -28, 90, 100)])
    expect(positions(tidy(doc).doc)).toEqual([['a', 0, 0], ['b', 120, -30]])
    const moved = changeBatch(doc, doc.nodes, {}, { type: 'move', id: 'a', delta: { x: 24.6, y: -50 } })
    expect(positions(moved.doc)).toEqual([['a', 25, -50], ['b', 120, -28]])
    expect(changeBatch(doc, doc.nodes, {}, { type: 'move', id: 'a', delta: { x: 11_000_000, y: 0 } }).doc).toBe(doc)
  })
})

describe('批量排版交互', () => {
  it('进入模式时只平移，浮条位于选区上方 34px，初值没有基准和间距手柄', () => {
    const view = batchFocus(pair.nodes, 1.5, { x: 1200, y: 800 })
    expect(view).toEqual({ x: 442.5, y: 319, zoom: 1.5 })
    const noop = () => {}
    const html = renderToStaticMarkup(createElement(BatchLayout, {
      doc: pair, nodes: pair.nodes, selection: ['a', 'b'], notify: noop, edit: noop, preview: noop, exit: noop, view, space: false, setView: noop,
    }))
    expect(html).toContain('role="toolbar" aria-label="批量排版"')
    for (const label of ['等宽', '等高', '相同大小', '整理', '退出批量排版']) {
      expect(html).toContain('aria-label="' + label + '"')
    }
    expect(html).toContain('top:260px')
    expect(html.match(/data-batch-node=/g)).toHaveLength(2)
    expect(html).not.toMatch(/data-base=|data-batch-gap=/)
  })

  it('快捷键入口首次直接整理，横纵粉线的手柄分居首行和首列以便独立点按', () => {
    const noop = () => {}
    const html = renderToStaticMarkup(createElement(BatchLayout, {
      doc: scattered, nodes: scattered.nodes, selection: ['a', 'b', 'c', 'd'], notify: noop, edit: noop, preview: noop, exit: noop, initialTidy: true,
      view: { x: 0, y: 0, zoom: 1 }, space: false, setView: noop,
    }))
    expect(html).toContain('aria-label="整理" aria-pressed="true"')
    expect(html).toMatch(/data-batch-gap="x"[^>]*left:120px;top:0;height:60px/)
    expect(html).toMatch(/data-batch-gap="y"[^>]*top:80px;left:0;width:100px/)
    expect(positions(scattered)).toEqual([['d', 145, 105], ['a', 0, 0], ['c', 5, 100], ['b', 140, 5]])
  })

  it('粉线位于间距正中，拖第二条线 15px 后手柄跟着移动 15px，缩放非首项基准不会漂移', () => {
    const doc = board([rect('a', 0, 0), rect('b', 140, 0), rect('c', 280, 0)])
    const { mode } = tidy(doc)
    expect(batchGuides(batchItems(doc.nodes), mode.grid)).toEqual([
      { axis: 'x', index: 0, position: 120, start: 0, end: 60 },
      { axis: 'x', index: 1, position: 260, start: 0, end: 60 },
    ])
    const dragged = changeBatch(doc, doc.nodes, mode, { type: 'gap', axis: 'x', index: 1, delta: 15 })
    expect(batchGuides(batchItems(dragged.doc.nodes), dragged.mode.grid)[1].position).toBe(275)
    const resized = changeBatch(doc, doc.nodes, { ...mode, size: 'width' },
      { type: 'resize', id: 'c', corner: 'se', delta: { x: 15, y: 10 } })
    expect(geometry(resized.doc)).toEqual([[-30, 0, 115, 60], [125, 0, 115, 60], [280, 0, 115, 70]])
  })

  it('拖动中撤销导致选区变少时丢弃旧网格，迟到的指针事件不能写回旧布局', () => {
    const { mode } = tidy(scattered)
    const reduced = board(scattered.nodes.slice(1))
    expect(batchGuides(batchItems(reduced.nodes), mode.grid)).toEqual([])
    const late = changeBatch(reduced, reduced.nodes, mode, { type: 'gap', axis: 'y', index: 0, delta: 10 })
    expect(late.doc).toBe(reduced)
    expect(late.mode.grid).toBeUndefined()
  })

  it('拖动预览不改保存快照，放开后一次撤销恢复整批，重做保留前次间距', async () => {
    const noop = () => {}
    vi.stubGlobal('fetch', async () => Response.json({ document: scattered, version: null, readOnly: false }))
    const file = createBoardFile('项目/主页.md', {
      token: '', homeVersion: 'v1', disabled: false, refresh: noop, onLoad: noop, notify: noop,
    }, noop)
    try {
      await file.load()
      const sorted = tidy(file.snapshot().doc)
      file.snapshot().edit(sorted.doc)
      const gap = (delta: number) => changeBatch(sorted.doc, sorted.doc.nodes, sorted.mode,
        { type: 'gap', axis: 'x', index: 0, delta })
      const first = gap(5), last = gap(10)
      expect(first.doc.nodes[0].x).toBe(150)
      expect(file.snapshot().doc.nodes[0].x).toBe(140)
      file.snapshot().edit(last.doc)
      file.snapshot().travel(false)
      expect(file.snapshot().doc).toBe(sorted.doc)
      file.snapshot().travel(false)
      expect(file.snapshot()).toMatchObject({ doc: scattered, dirty: false, canUndo: false })
      file.snapshot().travel(true)
      file.snapshot().travel(true)
      expect(file.snapshot().doc.nodes[0].x).toBe(160)
    } finally {
      file.close()
      vi.unstubAllGlobals()
    }
  })
})
