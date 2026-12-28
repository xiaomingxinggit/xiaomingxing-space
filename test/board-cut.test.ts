import { describe, expect, it } from 'vitest'
import type { CanvasDocument, CanvasEdge, CanvasNode } from '../shared/board-types'
import { readCanvas } from '../shared/canvas-format'
import { deleteItems, expandSelection } from '../src/canvas/boardCommands'
import { cutItems, cutDetail } from '../src/canvas/boardCut'
import { copySelection } from '../src/canvas/boardModel'

const lane: CanvasNode = { id: 'lane', type: 'text', shape: 'table', swimlane: 'vertical', text: '',
  x: 0, y: 0, width: 400, height: 240, rows: 2, cols: 2 }
const frame: CanvasNode = { id: 'frame', type: 'text', shape: 'frame', squareCorners: false, text: '分区',
  x: 0, y: 0, width: 400, height: 240 }
const inside: CanvasNode = { id: 'inside', type: 'text', shape: 'rect', text: '起点',
  x: 100, y: 100, width: 100, height: 60 }
const outside = { ...inside, id: 'outside', text: '终点', x: 540 }
const anchor = (id: string, x: number): CanvasNode =>
  ({ id, type: 'text', shape: 'anchor', text: '', x, y: 190, width: 1, height: 1 })
const a = anchor('a', 100), b = anchor('b', 300), c = anchor('c', 600)
const line: CanvasEdge = { id: 'line', fromNode: 'a', toNode: 'b', label: '下一步' }
const crossing = { ...line, id: 'crossing', toNode: 'c', label: '跨界说明' }
const board = (nodes: CanvasNode[], edges: CanvasEdge[] = []): CanvasDocument => ({ spaceBoard: 1, nodes, edges })
const copy = (doc: CanvasDocument, ids: string[]) => copySelection(doc, expandSelection(doc, ids, true), { x: 0, y: 0 })

describe('整项剪切', () => {
  it('只圈住自由线一端时，原线及说明留在画板，剪贴板不含孤立锚点', () => {
    const doc = board([lane, a, c], [crossing])
    expect(copy(doc, ['lane'])).toMatchObject({ nodes: [{ shape: 'table' }], edges: [] })
    expect(cutItems(doc, ['lane'])).toEqual(board([a, c], [crossing]))
  })

  it.each([lane, frame])('剪切 $id 同时带走内部图形和自由线，保留跨界线共用的端点', container => {
    const doc = board([container, inside, outside, a, b, c], [line, crossing])
    const rest = cutItems(doc, [container.id])!
    expect(rest).toEqual(board([outside, a, c], [crossing]))
    const part = copy(doc, [container.id])
    expect(part.nodes.map(n => n.shape)).toEqual([container.shape, 'rect', 'anchor', 'anchor'])
    expect(part.edges).toMatchObject([{ label: '下一步' }])
    const pasted = board([...rest.nodes, ...part.nodes], [...rest.edges, ...part.edges])
    expect(readCanvas(pasted, '项目/主页.md').nodes.filter(n => n.type === 'text' && n.text === '起点')).toHaveLength(1)
  })

  it.each([crossing, { ...crossing, toNode: 'b' }])('两条自由线共用端点时只剪走选中线，另一端为 $toNode', other => {
    const doc = board(other.toNode === 'b' ? [a, b] : [a, b, c], [line, other])
    expect(copy(doc, ['line']).edges).toMatchObject([{ label: '下一步' }])
    expect(cutItems(doc, ['line'])).toEqual(board(other.toNode === 'b' ? [a, b] : [a, c], [other]))
  })

  it('跨界吸附线保留另一端、文字和控制点，游离端点落在原图形边缘的留白处', () => {
    const attached: CanvasEdge = { ...crossing, fromNode: 'inside', toNode: 'outside', gap: 4,
      line: 'curve', control: { x: 340, y: 50 }, runs: [{ from: 0, to: 2, bold: true }] }
    const doc = board([lane, inside, outside], [attached])
    const next = readCanvas(cutItems(doc, ['lane']), '项目/主页.md')
    expect(next.nodes).toMatchObject([outside, { shape: 'anchor', x: 204, y: 130 }])
    expect(next.edges).toMatchObject([{ ...attached, fromNode: next.nodes[1].id, fromSide: 'right', toSide: 'left' }])
    expect(doc.edges[0].fromNode).toBe('inside')
    expect(copy(doc, ['lane']).edges).toEqual([])
  })

  it('单独剪切吸附线时只取连线和两个游离端点', () => {
    const doc = board([inside, outside], [{ ...line, fromNode: 'inside', toNode: 'outside' }])
    expect(cutItems(doc, ['line'])).toEqual(board([inside, outside]))
    expect(copy(doc, ['line'])).toMatchObject({ nodes: [{ shape: 'anchor' }, { shape: 'anchor' }], edges: [{ label: '下一步' }] })
  })

  it('普通空表只剪切表格，普通删除泳道也保留底下的内容', () => {
    const table = { ...lane, swimlane: undefined }
    const doc = board([table, inside])
    expect(copy(doc, ['lane']).nodes).toMatchObject([{ text: '', rows: 2, cols: 2 }])
    expect(cutItems(doc, ['lane'])).toEqual(board([inside]))
    expect(deleteItems(board([lane, inside]), ['lane'])).toEqual(board([inside]))
  })

  it('剪切折叠分支带走全部后代，仅断开原父分支', () => {
    const root = { ...inside, shape: 'mind' as const, id: 'root' }
    const child = { ...root, id: 'child', collapsed: true }
    const leaf = { ...root, id: 'leaf' }
    const doc = board([root, child, leaf], [{ id: 'r', fromNode: 'root', toNode: 'child', mind: true },
      { id: 's', fromNode: 'child', toNode: 'leaf', mind: true }])
    expect(cutItems(doc, ['child'])).toEqual(board([root]))
    expect(copy(doc, ['child'])).toMatchObject({ nodes: [{ collapsed: true }, { shape: 'mind' }], edges: [{ mind: true }] })
    expect(cutItems(board([{ ...root, locked: true }, child, leaf], doc.edges), ['child'])).toBeUndefined()
  })
})

it('锁定项指向的目标不会因剪切、删除或移除外层分区而断开',()=>{
  const source = { ...outside, locked:true, linkTo:inside.id }
  const doc = board([frame, inside, source])
  expect(cutItems(doc, [inside.id])).toBeUndefined()
  expect(cutItems(doc, [frame.id])).toBeUndefined()
  expect(deleteItems(doc, [inside.id])).toEqual(doc)
  expect(deleteItems(doc, [frame.id]).nodes).toEqual([inside, source])
})

it.each([frame,lane])('未展开导图在 $id 内的隐藏后代不随外层选区剪切，显式选根仍包含后代',container=>{
  const parent = { ...outside, shape:'mind' as const, collapsed:true }
  const child = { ...inside, shape:'mind' as const }
  const doc = board([container, child, parent],[{id:'bc',fromNode:parent.id,toNode:child.id,mind:true}])
  expect(copy(doc, [container.id]).nodes).toHaveLength(1)
  expect(cutItems(doc, [container.id])).toEqual({...doc,nodes:[child,parent]})
  expect(deleteItems(doc, [container.id]).nodes).toEqual([child,parent])
  expect(copy(doc, [parent.id]).nodes).toHaveLength(2)
})

it('外部锁定项指向导图内的子项时不能只删掉父级',()=>{
  const parent = { ...outside, shape:'mind' as const, collapsed:true }
  const child = { ...inside, shape:'mind' as const }
  const doc = board([{...frame,locked:true,linkTo:child.id}, child, parent],[{id:'bc',fromNode:parent.id,toNode:child.id,mind:true}])
  expect(cutItems(doc,[parent.id])).toBeUndefined()
  expect(deleteItems(doc,[parent.id])).toEqual(doc)
  expect(deleteItems(doc,[parent.id,child.id,frame.id,'bc'])).toEqual(doc)
})

describe('整项剪切的保护', () => {
  it('全选或仅选泳道时，有锁定子图均拒绝整次剪切', () => {
    const doc = board([lane, { ...inside, locked: true }])
    expect(cutItems(doc, ['lane', 'inside'])).toBeUndefined()
    expect(cutItems(doc, ['lane'])).toBeUndefined()
    expect(cutItems(board([{ ...lane, locked: true }, inside]), ['lane', 'inside'])).toBeUndefined()
  })

  it('锁定内部线、已选自由端或跨界吸附线均不能绕过保护', () => {
    expect(cutItems(board([lane, a, b], [{ ...line, locked: true }]), ['lane'])).toBeUndefined()
    expect(cutItems(board([lane, a, { ...b, locked: true }], [line]), ['line'])).toBeUndefined()
    const linked = { ...line, fromNode: 'inside', toNode: 'outside', locked: true }
    expect(cutItems(board([lane, inside, outside], [linked]), ['lane', 'inside'])).toBeUndefined()
  })

  it('跨界线只圈入一个锁定锚点时，剪切泳道不会触碰该线', () => {
    const doc = board([lane, { ...a, locked: true }, c], [{ ...crossing, locked: true }])
    expect(cutItems(doc, ['lane'])).toEqual(board(doc.nodes.slice(1), doc.edges))
  })

  it('脱离原图形后的自由端超出可保存范围时不剪切', () => {
    const far = { ...inside, x: 10_000_000 }
    const edge: CanvasEdge = { ...line, fromNode: 'outside', toNode: 'inside', toSide: 'right' }
    const doc = board([far, outside], [edge])
    expect(cutItems(doc, ['inside'])).toBeUndefined()
  })

  it('新增的游离端点会导致选区无法粘回原画板时拒绝剪切', () => {
    const edge = { ...line, fromNode: 'inside', toNode: 'outside' }
    const doc = board([inside, outside], [edge])
    const version = '0'.repeat(64)
    const size = new TextEncoder().encode(JSON.stringify({ homeVersion: version, version, document: doc })).byteLength
    const text = outside.text + 'a'.repeat(4 * 1024 * 1024 - size - 100)
    expect(cutItems(board([inside, { ...outside, text }], [edge]), ['inside'])?.nodes.length).toBeUndefined()
  })

  it('空选区或已失效的混合选区不能触发局部剪切', () => {
    const doc = board([inside, outside])
    expect(cutItems(doc, [])).toBeUndefined()
    expect(cutItems(doc, ['inside', 'missing'])).toBeUndefined()
  })
})

it('切走表格切片或导图插图前先给独立粘贴留足容量', () => {
  const grid = { ...lane, swimlane: undefined, rows: 24, cols: 24, text: 'A' }
  const topic = { ...inside, shape: 'mind' as const, mindMedia: { kind:'image' as const, file:'项目/附件/示例.png',width:40,height:48 } }
  const locked = { ...topic, locked: true }
  expect(cutDetail(board([locked]), locked)).toBeUndefined()
  expect(cutDetail(board([topic]), topic)?.nodes[0].mindMedia).toBeUndefined()
  expect(cutDetail(board([grid]), grid, '0,0')?.nodes[0]).toMatchObject({ text: expect.not.stringContaining('A') })
  for (const node of [grid, topic]) {
    const doc = board([node, { ...outside, text: '' }])
    const version = '0'.repeat(64)
    const size = new TextEncoder().encode(JSON.stringify({homeVersion:version,version,document:doc})).byteLength
    const full = board([node, { ...outside, text: 'x'.repeat(4 * 1024 * 1024 - size - 12) }])
    expect(cutDetail(full,node,node === grid ? '0,0' : undefined)).toBeUndefined()
  }
})
