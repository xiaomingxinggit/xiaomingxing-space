import { describe, expect, it } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import type { CanvasDocument, CanvasNode, Shape } from '../shared/board-types'
import { readCanvas } from '../shared/canvas-format'
import { frameContents } from '../src/canvas/boardModel'
import { arrange } from '../src/canvas/boardCommands'
import { multiMenuPosition, multiSelection, wrapSelection } from '../src/canvas/multiSelection'
import { applyMultiAppearance } from '../src/canvas/multiAppearance'
import { MultiFormat, MultiStyles } from '../src/canvas/MultiFormat'

const node = (id: string, shape: Shape, x: number, y = 0): Extract<CanvasNode, { type: 'text' }> =>
  ({ type: 'text', shape, text: '', id, x, y, width: 100, height: 60 })
const a = node('a', 'round', 0)
const b = node('b', 'round', 180)
const c = node('c', 'diamond', 370)
const pair: CanvasDocument = {
  spaceBoard: 1, nodes: [a, b, c], edges: [
    { id: 'ab', fromNode: 'a', toNode: 'b', line: 'straight' },
    { id: 'bc', fromNode: 'b', toNode: 'c', line: 'straight' },
  ],
}

describe('多选筛选', () => {
  it('两图形内的连线可单独选中，外连线和重复选中的连接不增加计数', () => {
    for (const ids of [['a', 'b'], ['a', 'ab', 'b', 'b']]) {
      const multi = multiSelection(pair, ids)!
      expect(multi.filters).toMatchObject([
        { name: '所有图形', count: 2, ids: ['a', 'b'] },
        { name: '圆角矩形', count: 2, ids: ['a', 'b'] },
        { name: '连线', count: 1, ids: ['ab'] },
      ])
      expect(multi.box).toEqual({ x: 0, y: 0, width: 280, height: 60 })
    }
  })

  it('混选图形和显式选中的线只纳入线段，不把线另一端的图形带进来', () => {
    const multi = multiSelection(pair, ['a', 'bc'])!
    expect(multi.filters).toMatchObject([
      { name: '所有图形', count: 1, ids: ['a'] },
      { name: '圆角矩形', count: 1, ids: ['a'] },
      { name: '连线', count: 1, ids: ['bc'] },
    ])
    expect(multi.box).toEqual({ x: 0, y: 0, width: 370, height: 60 })
  })

  it('隐藏的定位锚点、过期标识和重复标识不触发多选', () => {
    const doc = { ...pair, nodes: [...pair.nodes, node('p', 'anchor', 500)] }
    for (const ids of [[], ['a'], ['ab'], ['b', 'b'], ['a', 'p', 'old']]) {
      expect(multiSelection(doc, ids)).toBeUndefined()
    }
  })

  it('完整组合按组计数，筛选保留全部成员，穿透选择不带入同组的其他图形', () => {
    const doc = { ...pair, nodes: [{ ...a, group: 'g' }, { ...b, group: 'g' }, c] }
    const multi = multiSelection(doc, ['a', 'b', 'c'])!
    expect(multi.grouped).toBe(false)
    expect(multi.units).toBe(2)
    expect(multi.filters).toMatchObject([
      { name: '所有图形', count: 2, ids: ['a', 'b', 'c'] },
      { name: '组合', count: 1, ids: ['a', 'b'] },
      { name: '菱形', count: 1, ids: ['c'] },
      { name: '连线', count: 2, ids: ['ab', 'bc'] },
    ])
    expect(multiSelection(doc, multi.filters[1].ids)).toMatchObject({ grouped: true, units: 1 })
    const inside = multiSelection(doc, ['a', 'c'])!
    expect(inside.filters).toMatchObject([
      { name: '所有图形', count: 2, ids: ['a', 'c'] },
      { name: '圆角矩形', count: 1, ids: ['a'] },
      { name: '菱形', count: 1, ids: ['c'] },
    ])
    const orphan = { ...doc, nodes: [doc.nodes[0], c], edges: [] }
    expect(multiSelection(orphan, ['a', 'c'])!.filters).toEqual(inside.filters)
  })

  it('穿透同一组合选中两项时可单独对齐，其余成员的坐标和组号保持不变', () => {
    const doc = { ...pair, nodes: pair.nodes.map(n => ({ ...n, group: 'g' })), edges: [] }
    const ids = ['a', 'b']
    expect(multiSelection(doc, ids)).toMatchObject({ grouped: false, units: 2 })
    const aligned = arrange(doc, ids, 'right')
    expect(aligned.nodes.map(n => [n.x, n.group])).toEqual([[180, 'g'], [180, 'g'], [370, 'g']])
    expect(aligned.nodes[2]).toBe(doc.nodes[2])
    expect(arrange(doc, ['a', 'b', 'c'], 'right')).toBe(doc)
  })

  it('完整组号与另一个图形标识相同，按两个单位对齐并保留组内距离', () => {
    const doc = { ...pair, nodes: [{ ...a, group: 'c' }, { ...b, group: 'c' }, c], edges: [] }
    const ids = ['a', 'b', 'c']
    expect(multiSelection(doc, ids)).toMatchObject({ grouped: false, units: 2 })
    expect(arrange(doc, ids, 'left').nodes.map(n => n.x)).toEqual([0, 180, 0])
  })

  it('文字、旧便签、笔迹、表格和本地媒体依画板中的实际类型归类', () => {
    const file = (id: string): CanvasNode => ({ type: 'file', id, x: 0, y: 0, width: 90, height: 60, file: id })
    const nodes: CanvasNode[] = [{ ...a, shape: undefined }, node('b', 'text', 50), node('c', 'comment', 100),
      node('d', 'sticky', 150), node('e', 'pen', 200), { ...node('f', 'pen', 250), highlighter: true },
      node('g', 'table', 300), file('图.PNG'), file('音频.mp3'), file('视频.webm'), file('资料.pdf')]
    const multi = multiSelection({ ...pair, nodes, edges: [] }, nodes.map(n => n.id))!
    expect(multi.filters.map(f => [f.name, f.count])).toEqual([
      ['所有图形', 11], ['文字', 2], ['便签', 2], ['画笔', 1], ['荧光笔', 1], ['表格', 1],
      ['图片', 1], ['音频', 1], ['视频', 1], ['附件', 1],
    ])
    expect(multi.filters[2].ids).toEqual(['c', 'd'])
  })

  it('仅选多条自由线时定位覆盖弯折点，不能因隐藏锚点出现图形操作', () => {
    const nodes = [0, 80, 160].map(x => ({ ...node('p' + x, 'anchor', x), width: 1, height: 1 }))
    const doc: CanvasDocument = { spaceBoard: 1, nodes, edges: [
      { id: 'first', fromNode: 'p0', toNode: 'p80', line: 'elbow', control: { x: 40, y: -55 }, fromSide: 'top', toSide: 'top' },
      { id: 'last', fromNode: 'p80', toNode: 'p160', line: 'straight' },
    ] }
    const multi = multiSelection(doc, ['first', 'last'])!
    expect(multi).toMatchObject({ nodes: [], locked: false, grouped: false, units: 0,
      filters: [{ name: '连线', count: 2, ids: ['first', 'last'] }] })
    expect(multi.box).toEqual({ x: 0.5, y: -55, width: 160, height: 55.5 })
  })
})

describe('把选区放入新分区', () => {
  it('仅在底层新增一个分区，包含原始和旋转后的边界，保留组合、外连线和原文档', () => {
    const doc = { ...pair, nodes: [
      { ...a, x: -80, y: 100, width: 260, height: 20, angle: 90, group: 'g' }, { ...b, group: 'g' }, c,
    ] }
    const original = structuredClone(doc)
    const multi = multiSelection(doc, ['a', 'b'])!
    const next = wrapSelection(doc, multi, 'zone')
    const frame = next.nodes[0]
    expect(frame).toMatchObject({ id: 'zone', type: 'text', shape: 'frame', text: '分区' })
    expect(frame.x).toBeLessThan(-80)
    expect(frame.y).toBeLessThan(-20 - 24)
    expect(frame.y + frame.height).toBeGreaterThan(240)
    expect(frameContents(next.nodes, ['zone'])).toEqual(['zone', 'a', 'b'])
    expect(next.nodes.slice(1)).toEqual(original.nodes)
    expect(next.edges).toEqual(original.edges)
    expect(doc).toEqual(original)
    expect(readCanvas(next, '项目/主页.md')).toEqual(next)
  })

  it('选中自由线和图形时保留锚点，控制点放在分区内，整数坐标可存档', () => {
    const anchor = (id: string, x: number) => ({ ...node(id, 'anchor', x), width: 1, height: 1 })
    const doc: CanvasDocument = { spaceBoard: 1, nodes: [a, anchor('p', 150), anchor('q', 305)],
      edges: [{ id: 'pq', fromNode: 'p', toNode: 'q', line: 'elbow', control: { x: 220.1, y: 311.8 },
        fromSide: 'bottom', toSide: 'bottom' }] }
    const next = wrapSelection(doc, multiSelection(doc, ['a', 'pq']), 'zone')
    const frame = next.nodes[0]
    expect(frame.y + frame.height).toBeGreaterThan(312)
    expect(frameContents(next.nodes, ['zone'])).toEqual(['zone', 'a', 'p', 'q'])
    expect(readCanvas(next, '项目/主页.md')).toEqual(next)
  })

  it('短线上的粗端点、换行说明都留在选区范围内', () => {
    const nodes = [0, 6].map(y => ({ ...node('p' + y, 'anchor', 0, y), width: 1, height: 1 }))
    const doc: CanvasDocument = { spaceBoard: 1, nodes, edges: [
      { id: 'top', fromNode: 'p0', toNode: 'p6', stroke: 16, toEnd: 'zeroOrMany' },
      { id: 'label', fromNode: 'p0', toNode: 'p6', label: '这是较长的连线文字说明\n第二行', size: 18 },
    ] }
    const { box } = multiSelection(doc, ['top', 'label'])!
    expect(box.width).toBeGreaterThanOrEqual(180)
    expect(box.y).toBeLessThan(-60)
    expect(box.y + box.height).toBeGreaterThan(28)
  })

  it('显式选区内有锁定的图形或线、选区无效、超限和标识冲突时不产生新快照', () => {
    for (const doc of [
      { ...pair, nodes: [{ ...a, locked: true }, b, c] },
      { ...pair, edges: [{ ...pair.edges[0], locked: true }] },
    ]) {
      const multi = multiSelection(doc, ['a', 'b', 'ab'])!
      expect(multi.locked).toBe(true)
      expect(wrapSelection(doc, multi, 'zone')).toBe(doc)
    }
    expect(wrapSelection(pair, undefined, 'zone')).toBe(pair)
    const multi = multiSelection(pair, ['a', 'b'])
    expect(wrapSelection(pair, multi, 'ab')).toBe(pair)
    expect(wrapSelection(pair, multi, 'a')).toBe(pair)
    const huge = { ...pair, nodes: [a, { ...b, x: 10_010 }, c] }
    const wide = multiSelection(huge, ['a', 'b'])!
    expect(wide.frameBox).toBeUndefined()
    expect(wrapSelection(huge, wide, 'zone')).toBe(huge)
  })
})

describe('批量外观', () => {
  const doc: CanvasDocument = { ...pair, nodes: [
    { ...a, text: '甲', fill: '#E1EAFF', stroke: 4, autoBorder: true, color: '#4E83FD' },
    { ...b, text: '乙', fill: '#FDE2E2', stroke: 1, color: '#123456' }, c,
    { type: 'file', file: '图.png', id: 'asset', x: 80, y: 300, width: 240, height: 120 },
  ] }
  const multi = multiSelection(doc, ['a', 'b', 'asset'])!

  it('只转换可变形的选中节点，保留每项的身份、文字、位置及连接', () => {
    const next = applyMultiAppearance(doc, multi, { shape: 'sticky' }, '小陈')
    expect(next.nodes).toMatchObject([
      { id: 'a', text: '甲', shape: 'sticky', x: 0, signature: '小陈' },
      { id: 'b', text: '乙', shape: 'sticky', x: 180, signature: '小陈' },
      c, doc.nodes[3],
    ])
    expect(next.nodes[2]).toBe(doc.nodes[2])
    expect(next.nodes[3]).toBe(doc.nodes[3])
    expect(next.edges).toBe(doc.edges)
    expect(doc.nodes[0].shape).toBe('round')
    expect(applyMultiAppearance(doc, multi, { shape: 'table' })).toBe(doc)
    expect(applyMultiAppearance(doc, { ...multi, locked: true }, { shape: 'diamond' })).toBe(doc)
  })

  it('改填充只更新自动边框，改线型保留各图形粗细，跟随填充色按各自底色计算', () => {
    const filled = applyMultiAppearance(doc, multi, { fill: '#FFFFCC', color: '#FFF258' })
    expect(filled.nodes.slice(0, 2)).toMatchObject([
      { fill: '#FFFFCC', color: '#FFF258' }, { fill: '#FFFFCC', color: '#123456' },
    ])
    expect(filled.nodes[2]).toBe(doc.nodes[2])
    expect(filled.nodes[3]).toBe(doc.nodes[3])
    const dashed = applyMultiAppearance(doc, multi, { dash: 'dashed', stroke: 4 })
    expect(dashed.nodes.slice(0, 2)).toMatchObject([{ dash: 'dashed', stroke: 4 }, { dash: 'dashed', stroke: 1 }])
    const auto = applyMultiAppearance(doc, multi, { color: '#4E83FD', autoBorder: true, stroke: 4 })
    expect(auto.nodes.slice(0, 2)).toMatchObject([
      { color: '#4E83FD', autoBorder: true, stroke: 4 }, { color: '#F76964', autoBorder: true, stroke: 1 },
    ])
    expect(applyMultiAppearance(doc, { ...multi, locked: true }, { stroke: 1 })).toBe(doc)
  })

  it('批量改文字不污染图片和未选中图形，保留富文本里无关的格式', () => {
    const rich = { ...doc, nodes: [{ ...doc.nodes[0], runs: [{ from: 0, to: 1, size: 20, italic: true }] }, ...doc.nodes.slice(1)] }
    const next = applyMultiAppearance(rich, multi, { size: 24 })
    expect(next.nodes[0].runs).toEqual([{ from: 0, to: 1, italic: true }])
    expect(next.nodes[0].size).toBe(24)
    expect(next.nodes[1].size).toBe(24)
    expect(next.nodes[2]).toBe(doc.nodes[2])
    expect(next.nodes[3]).toBe(doc.nodes[3])
  })
})

describe('多选浮条', () => {
  function toolbar(doc: CanvasDocument, ids: string[]) {
    const noop = () => {}
    const html = renderToStaticMarkup(createElement(MultiFormat, {
      multi: multiSelection(doc, ids)!, bar: { current: null }, run: noop, arrange: noop, change: noop,
      select: noop, frame: noop, context: noop, changeShape: noop, Colors: () => null,
    }))
    return [...html.matchAll(/<button[^>]*aria-label="([^"]+)"/g)].map(m => m[1])
  }

  it('同类图形在浮条直接展示外观，有文字时增加文字颜色、字号和段落', () => {
    const doc = { ...pair, edges: [] }
    const paint = ['更换形状', '填充颜色', '边框样式']
    const fonts = ['文字颜色', '字号', '段落与文字样式']
    const layout = ['对齐与分布', '组合', '批量排版', '更多操作']
    expect(toolbar(doc, ['a', 'b'])).toEqual([...paint, ...layout])
    expect(toolbar({ ...doc, nodes: [a, { ...b, text: '有内容' }] }, ['a', 'b']))
      .toEqual([...paint, ...fonts, ...layout])
    for (const shape of ['text', 'sticky'] as const) {
      const nodes = [node('a', shape, 0), node('b', shape, 100)]
      expect(toolbar({ ...doc, nodes }, ['a', 'b']))
        .toEqual(['更换形状', ...(shape === 'sticky' ? ['填充颜色'] : []), ...fonts, ...layout])
    }
  })

  it('混选、含连线和完整组合保留筛选与分区，锁定后只能筛选和解锁', () => {
    expect(toolbar(pair, ['a', 'b'])).toEqual(['筛选', '对齐与分布', '组合', '批量排版', '创建分区', '更多操作'])
    expect(toolbar(pair, ['a', 'c'])).toEqual(['筛选', '对齐与分布', '组合', '批量排版', '创建分区', '更多操作'])
    const grouped = { ...pair, nodes: [{ ...a, group: 'g' }, { ...b, group: 'g' }, c] }
    expect(toolbar(grouped, ['a', 'b'])).toEqual(['筛选', '取消组合', '创建分区', '更多操作'])
    expect(toolbar(pair, ['ab', 'bc'])).toEqual(['筛选', '创建分区', '更多操作'])
    const locked = { ...pair, nodes: [{ ...a, locked: true }, b, c] }
    expect(toolbar(locked, ['a', 'b'])).toEqual(['筛选', '解锁'])
  })

  it('批量样式按选区可编辑的内容显示，附件在前也保留文字和边框入口', () => {
    const image: CanvasNode = { type: 'file', id: 'image', x: 0, y: 0, width: 80, height: 50, file: '图.png' }
    const doc = { ...pair, nodes: [image, ...pair.nodes, node('pen', 'pen', 200)] }
    const styles = (...ids: string[]) => renderToStaticMarkup(createElement(MultiStyles, {
      multi: multiSelection(doc, ids)!, change: () => {}, Colors: () => null,
    }))
    const mixed = styles('image', 'a')
    for (const name of ['填充颜色', '边框颜色', '边框样式', '文字颜色', '字号', '加粗', '倾斜', '段落与文字样式']) {
      expect(mixed).toContain('aria-label="' + name + '"')
    }
    expect(styles('image', 'pen')).toContain('aria-label="线条颜色"')
    expect(styles('image', 'ab')).toContain('aria-label="不透明度"')
    expect(styles('ab', 'bc')).toBe('')
  })

  it('窄屏弹层在操作点下方展开，底部空间不足时翻到上方，长菜单限制高度', () => {
    const button = { x: 252, y: 65, width: 40, height: 32 }
    const size = { width: 182, height: 140 }, viewport = { x: 320, y: 480 }
    const down = multiMenuPosition(button, size, viewport)
    expect(down.x + size.width).toBeLessThan(viewport.x)
    expect(down.y).toBeGreaterThan(97)
    const up = multiMenuPosition({ ...button, x: -10, y: 370 }, size, viewport)
    expect(up.x).toBeGreaterThan(0)
    expect(up.y + size.height).toBeLessThan(370)
    const long = multiMenuPosition({ ...button, y: 214 }, { ...size, height: 980 }, viewport)
    expect(long.y).toBeGreaterThan(246)
    expect(long.maxHeight).toBeGreaterThan(120)
    expect(long.y + long.maxHeight).toBeLessThan(viewport.y)
  })
})
