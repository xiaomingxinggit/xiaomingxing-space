import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import type { CanvasDocument, CanvasNode } from '../shared/board-types'
import { readCanvas } from '../shared/canvas-format'
import { createBoardFile } from '../src/canvas/boardAutosave'
import { arrange, deleteItems, expandSelection, groupItems, lockItems } from '../src/canvas/boardCommands'
import { boxSelection, scaleSelection } from '../src/canvas/boardGeometry'
import { connect } from '../src/canvas/boardGesture'
import { copySelection, moveSelection, pastedSelection } from '../src/canvas/boardModel'
import { selectGroupMember, togglePicked } from '../src/canvas/boardShortcuts'
import { drawioDocument } from '../src/canvas/drawioModel'
import { MultiFormat } from '../src/canvas/MultiFormat'
import { multiSelection } from '../src/canvas/multiSelection'

const rect: CanvasNode = { id: 'rect', type: 'text', shape: 'rect', text: '标题', x: 0, y: 0, width: 100, height: 60 }
const anchor = (id: string, x: number, y: number): CanvasNode =>
  ({ id, x, y, type: 'text', text: '', shape: 'anchor', width: 1, height: 1 })
const outside = { ...rect, id: 'outside', x: 360 }
const board: CanvasDocument = {
  spaceBoard: 1, nodes: [rect, anchor('p', 30, 90), anchor('q', 180, 90), outside],
  edges: [{ id: 'line', fromNode: 'p', toNode: 'q', line: 'curve', control: { x: 120, y: 150 } }],
}
const pair = ['rect', 'line']
const reopen = (doc: CanvasDocument) => readCanvas(JSON.parse(JSON.stringify(doc)), '项目/主页.md')

describe('自由线与图形组合', () => {
  it('从 Draw.io 导入一个矩形与分隔线，点任一成员或只框中线时都选中同一组可见元素', () => {
    const doc = reopen(drawioDocument([{ cells: [
      { kind: 'vertex', id: 'g', style: 'group;', width: 200, height: 120 },
      { kind: 'vertex', id: 'r', parent: 'g', text: '标题', width: 100, height: 60 },
      { kind: 'vertex', id: 'l', parent: 'g', style: 'shape=line;', x: 20, y: 80, width: 160, height: 20 },
    ] }]))
    const shape = doc.nodes[0].id, edge = doc.edges[0].id
    const picked = boxSelection(doc, { x: 10, y: 80, width: 180, height: 20 }, true)
    expect(picked).toEqual([edge])
    expect(expandSelection(doc, [shape])).toEqual([shape, edge])
    expect(expandSelection(doc, picked)).toEqual([edge, shape])
    expect(multiSelection(doc, [shape, edge])).toMatchObject({ grouped: true, canGroup: true, units: 1 })
  })

  it('组合、取消组合和锁定只改选中项，保存重开后组合仍可从线或图形取消', () => {
    const grouped = reopen(groupItems(board, pair, true))
    const group = grouped.nodes[0].group
    expect(group).toBeTruthy()
    expect(grouped.nodes.map(n => n.group)).toEqual([group, group, group, undefined])
    expect(grouped.edges).toEqual(board.edges)
    expect(groupItems(grouped, pair, true)).toBe(grouped)
    for (const id of pair) {
      const ids = expandSelection(grouped, [id])
      expect(groupItems(grouped, ids, false)).toEqual(board)
      const locked = lockItems(grouped, ids, true)
      expect(multiSelection(locked, ids)).toMatchObject({ locked: true, canGroup: false })
      expect(groupItems(locked, ids, false)).toBe(locked)
      expect(deleteItems(locked, ids)).toBe(locked)
    }
    expect(board.nodes.every(n => !n.group)).toBe(true)
  })

  it('锁定与解锁自由线同步作用于隐藏锚点，不能通过分区或锚点选区移动锁定线', () => {
    const grouped = groupItems(board, pair, true)
    const locked = lockItems(grouped, pair, true)
    expect(moveSelection(locked, ['rect', 'p', 'q'], { x: 25, y: 45 })).toBe(locked)
    const unlocked = lockItems(locked, pair, false)
    expect(moveSelection(unlocked, ['rect', 'p', 'q'], { x: 25, y: 45 }).edges[0].control).toEqual({ x: 145, y: 195 })
  })

  it('筛选组合中的多条线可重新单独组合，不带走未选中的图形', () => {
    const doc: CanvasDocument = {
      ...board, nodes: [...board.nodes, anchor('a', 40, 100), anchor('b', 200, 100)],
      edges: [...board.edges, { id: 'other', fromNode: 'a', toNode: 'b' }],
    }
    const grouped = groupItems(doc, [...pair, 'other'], true)
    const lines = multiSelection(grouped, [...pair, 'other'])!.filters.find(f => f.kind === 'line')!.ids
    expect(multiSelection(grouped, lines)).toMatchObject({ grouped: false, canGroup: true })
    const regrouped = groupItems(grouped, lines, true)
    expect(expandSelection(regrouped, ['line'])).toEqual(['line', 'other'])
    expect(expandSelection(regrouped, ['rect'])).toEqual(['rect'])
  })

  it('共享锚点的线不能把未选线和其他图形误编入新组，完整选中自由折线时可以组合', () => {
    const doc: CanvasDocument = {
      ...board, nodes: [...board.nodes, anchor('a', 210, 150)],
      edges: [...board.edges, { id: 'next', fromNode: 'q', toNode: 'a' }],
    }
    expect(multiSelection(doc, pair)!.canGroup).toBe(false)
    expect(groupItems(doc, pair, true)).toBe(doc)
    const grouped = groupItems(doc, [...pair, 'next'], true)
    expect(expandSelection(grouped, ['rect'])).toEqual(['rect', 'line', 'next'])
    const attached = { ...doc, edges: [...doc.edges, { id: 'attached', fromNode: 'p', toNode: 'rect' }] }
    expect(groupItems(attached, [...pair, 'next', 'attached'], true)).toBe(attached)
  })

  it('多选浮条允许组合图形和自由线，筛选组合保留线，穿透筛选线只选中线本身', () => {
    function toolbar(doc: CanvasDocument) {
      const noop = () => {}
      return renderToStaticMarkup(createElement(MultiFormat, {
        multi: multiSelection(doc, pair)!, bar: { current: null }, run: noop, arrange: noop, change: noop,
        select: noop, frame: noop, context: noop, Colors: () => null,
      }))
    }
    const grouped = groupItems(board, pair, true)
    expect(toolbar(board)).toContain('aria-label="组合"')
    expect(toolbar(grouped)).toContain('aria-label="取消组合"')
    const multi = multiSelection(grouped, [...pair, 'outside'])!
    expect(multi).toMatchObject({ grouped: false, units: 2 })
    expect(multi.filters).toMatchObject([
      { kind: 'all', count: 2, ids: ['rect', 'outside', 'line'] },
      { kind: 'group', count: 1, ids: ['rect', 'line'] },
      { kind: 'rect', count: 1, ids: ['outside'] },
      { kind: 'line', count: 1, ids: ['line'] },
    ])
    expect(multiSelection(grouped, ['rect', 'outside'])!.filters.map(f => f.kind)).toEqual(['all', 'rect'])
  })

  it('Enter 穿透命中线，Shift Enter 返回组合，Shift 点选按整组切换', () => {
    const grouped = groupItems(board, pair, true)
    expect(selectGroupMember(grouped, ['line', 'rect'], true)).toEqual(['line'])
    expect(selectGroupMember(grouped, ['line'], false)).toEqual(['line', 'rect'])
    expect(selectGroupMember(grouped, ['rect'], false)).toEqual(pair)
    expect(togglePicked([...pair, 'outside'], expandSelection(grouped, ['line']))).toEqual(['outside'])
    const lone = deleteItems(grouped, ['line'])
    expect(lone.nodes).toHaveLength(2)
    const ids = ['rect']
    expect(selectGroupMember(lone, ids, true)).toBe(ids)
  })

  it('整组移动携带曲线控制点，穿透只移动所选项，整组删除不残留锚点', () => {
    const grouped = groupItems(board, pair, true)
    const ids = expandSelection(grouped, ['line'])
    const move = (picked: string[]) => moveSelection(grouped, expandSelection(grouped, picked, true), { x: 20, y: -10 })
    expect(move(ids).nodes.map(n => [n.x, n.y])).toEqual([[20, -10], [50, 80], [200, 80], [360, 0]])
    expect(move(ids).edges[0].control).toEqual({ x: 140, y: 140 })
    expect(move(['line']).nodes[0]).toBe(grouped.nodes[0])
    expect(move(['rect']).edges[0].control).toEqual({ x: 120, y: 150 })
    expect(deleteItems(grouped, ids)).toEqual({ ...board, nodes: [outside], edges: [] })
  })

  it('移动刚粘贴的可见选区时同样移动线段，无需把锚点加入界面选区', () => {
    const grouped = groupItems(board, pair, true)
    const part = copySelection(grouped, pair, { x: 0, y: 0 })
    const shifted = moveSelection(part, pastedSelection(part), { x: 5, y: 15 })
    expect(shifted.nodes.map(n => [n.x, n.y])).toEqual([[5, 15], [35, 105], [185, 105]])
    expect(shifted.edges[0].control).toEqual({ x: 125, y: 165 })
  })

  it('兼容原有标题与末端同组的生命线，粘贴后可用 Enter 进入，取消组合不解除连线', () => {
    const legacy: CanvasDocument = {
      spaceBoard: 1, nodes: [{ ...rect, group: 'actor' }, { ...anchor('end', 50, 210), group: 'actor' }],
      edges: [{ id: 'life', fromNode: 'rect', toNode: 'end', dash: 'dashed' }],
    }
    const visible = pastedSelection(legacy)
    expect(selectGroupMember(legacy, visible, true)).toEqual(['rect'])
    expect(selectGroupMember(legacy, ['life'], false)).toEqual(['life', 'rect'])
    const ungrouped = groupItems(legacy, visible, false)
    expect(ungrouped.nodes.map(n => n.group)).toEqual([undefined, undefined])
    expect(ungrouped.edges).toEqual(legacy.edges)
  })

  it('组合缩放框包括两个端点与曲线控制点，缩放时两端与图形保持相对位置', () => {
    const grouped = groupItems(board, pair, true)
    const box = multiSelection(grouped, pair)!.transformBox!
    expect(box).toEqual({ x: 0, y: 0, width: 181, height: 150 })
    const scaled = reopen(scaleSelection(grouped, pair, box, { x: 10, y: 20, width: 362, height: 300 }))
    expect(scaled.nodes).toMatchObject([
      { x: 10, y: 20, width: 200, height: 120 }, { x: 70, y: 200, width: 1, height: 1 },
      { x: 370, y: 200, width: 1, height: 1 }, outside,
    ])
    expect(scaled.edges[0].control).toEqual({ x: 250, y: 320 })
    expect(expandSelection(scaled, ['rect'])).toEqual(pair)
  })

  it('对齐时以整组最远的线端为边界，不把线留在原位', () => {
    const grouped = groupItems(board, pair, true)
    const aligned = arrange(grouped, [...pair, 'outside'], 'right')
    expect(aligned.nodes.map(n => n.x)).toEqual([279, 309, 459, 360])
    expect(aligned.edges[0].control).toEqual({ x: 399, y: 150 })
    expect(arrange(grouped, pair, 'left')).toBe(grouped)
  })

  it.each([false, true])('穿透拖动自由线端点保持组合，吸附到其他图形后独立（起点 %s）', reverse => {
    const grouped = groupItems(board, pair, true)
    const start = grouped.nodes[reverse ? 2 : 1]
    const link = { start, reverse, replace: grouped.edges[0] }
    const edited = reopen(connect(grouped, link, { x: 250, y: 160 }))
    expect(expandSelection(edited, ['rect'])).toEqual(pair)
    expect(edited.nodes.find(n => n.x === 250)?.group).toBe(start.group)
    const attached = reopen(connect(grouped, link, outside, outside))
    expect(expandSelection(attached, ['rect'])).toEqual(['rect'])
    expect(attached.nodes.find(n => n.id === start.id)?.group).toBeUndefined()
    expect(attached.nodes.find(n => n.id === 'outside')).toEqual(outside)
    expect(grouped.nodes.map(n => n.group)).toEqual([start.group, start.group, start.group, undefined])
  })

  it('复制与粘贴的组号相互隔离，选区不暴露锚点，也不带入未选图形', () => {
    const grouped = groupItems(board, pair, true)
    for (const ids of [pair, expandSelection(grouped, pair, true)]) {
      const clone = reopen(copySelection(grouped, ids, { x: 10, y: 20 }))
      const [node, from, to] = clone.nodes, [line] = clone.edges
      expect(node.group).toBeTruthy()
      expect(node.group).not.toBe(grouped.nodes[0].group)
      expect(clone.nodes.map(n => n.group)).toEqual([node.group, node.group, node.group])
      expect(line).toMatchObject({ fromNode: from.id, toNode: to.id, control: { x: 130, y: 170 } })
      expect(pastedSelection(clone)).toEqual([node.id, line.id])
      const combined = { ...grouped, nodes: [...grouped.nodes, ...clone.nodes], edges: [...grouped.edges, ...clone.edges] }
      expect(expandSelection(combined, [line.id])).toEqual([line.id, node.id])
      expect(expandSelection(combined, ['rect'])).toEqual(pair)
    }
  })

  it('两条独立自由线可组成一组，单端或双端吸附在图形上的线不借用其他图形的组号', () => {
    const doc: CanvasDocument = {
      ...board, nodes: [...board.nodes, anchor('a', 40, 100), anchor('b', 200, 100), anchor('c', 240, 120)],
      edges: [...board.edges, { id: 'other', fromNode: 'a', toNode: 'b' },
        { id: 'half', fromNode: 'outside', toNode: 'c' }, { id: 'attached', fromNode: 'outside', toNode: 'rect' }],
    }
    const lines = ['line', 'other']
    const together = groupItems(doc, lines, true)
    expect(expandSelection(together, ['line'])).toEqual(lines)
    expect(multiSelection(together, lines)).toMatchObject({ grouped: true, canGroup: true, units: 1 })
    expect(groupItems(together, lines, false)).toEqual(doc)
    for (const id of ['half', 'attached']) {
      expect(multiSelection(doc, ['rect', id])!.canGroup).toBe(false)
      expect(groupItems(doc, ['rect', id], true)).toBe(doc)
      const mixed = groupItems(doc, [...pair, id], true)
      expect(expandSelection(mixed, ['rect'])).toEqual(pair)
      expect(expandSelection(mixed, [id])).toEqual([id])
      expect(mixed.nodes.slice(3)).toEqual(doc.nodes.slice(3))
    }
  })

  it('撤销与重做各只需一步即可恢复原有或成组的选择行为', async () => {
    const noop = () => {}
    vi.stubGlobal('fetch', async () => Response.json({ document: board, version: null, readOnly: false }))
    const session = createBoardFile('项目/主页.md', {
      disabled: false, token: '', homeVersion: 'v1', refresh: noop, onLoad: noop, notify: noop,
    }, noop)
    try {
      await session.load()
      session.snapshot().edit(groupItems(session.snapshot().doc, pair, true))
      session.snapshot().travel(false)
      expect(session.snapshot()).toMatchObject({ doc: board, dirty: false, canUndo: false })
      session.snapshot().travel(true)
      expect(expandSelection(session.snapshot().doc, ['rect'])).toEqual(pair)
    } finally {
      session.close()
      vi.unstubAllGlobals()
    }
  })
})
