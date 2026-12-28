import { expect, test } from 'vitest'
import type { CanvasEdge, CanvasNode } from '../shared/board-types'
import { routeCache } from '../src/canvas/routeCache'

function scene() {
  const nodes = new Map<string, CanvasNode>()
  const edges: CanvasEdge[] = []
  function add(id: string, x1: number, y1: number, x2: number, y2: number, style: Partial<CanvasEdge> = {}) {
    const fromNode = id + '1', toNode = id + '2'
    function anchor(id: string, x: number, y: number) {
      nodes.set(id, { id, type: 'text', shape: 'anchor', text: '', x: x - .5, y: y - .5, width: 1, height: 1 })
    }
    anchor(fromNode, x1, y1)
    anchor(toNode, x2, y2)
    edges.push({ id, fromNode, toNode, ...style })
  }
  return { nodes, edges, add }
}

test('拖动一个端点只更新关联路径，最后一个交点移走时还原直线并保留旧帧', () => {
  const { nodes, edges, add } = scene()
  add('rail', 0, 0, 128, 0, { jump: true })
  add('moving', 48, -64, 48, 64)
  add('far', 0, 160, 128, 160, { jump: true })
  add('fixed', 88, 128, 88, 192)
  const paths = routeCache()
  const first = paths(edges, nodes)!
  const moved = new Map(nodes).set('moving1', { ...nodes.get('moving1')!, y: 20 })
  const next = paths(edges, moved)!
  expect(next.get('rail')!.path).toBe('M 0 0 L 128 0')
  expect(first.get('rail')!.path).toBe('M 0 0 L 42 0 A 6 6 0 0 1 54 0 L 128 0')
  expect(next.get('far')).toBe(first.get('far'))
  expect(next.get('fixed')).toBe(first.get('fixed'))
  expect(paths(edges, nodes)).toEqual(first)
})

test('同点多线的跳弧沿用最先遇到的线宽，拖开再移回不改变优先级', () => {
  const { nodes, edges, add } = scene()
  add('rail', 0, 0, 128, 0, { jump: true })
  add('thin', 48, -64, 48, 64, { stroke: 1 })
  add('thick', 48, -64, 48, 64, { stroke: 12 })
  const paths = routeCache()
  const original = 'M 0 0 L 42 0 A 6 6 0 0 1 54 0 L 128 0'
  expect(paths(edges, nodes)!.get('rail')!.path).toBe(original)
  const moved = new Map(nodes).set('thin1', { ...nodes.get('thin1')!, x: 111.5 })
  expect(paths(edges, moved)!.get('rail')!.path).toBe('M 0 0 L 38 0 A 10 10 0 0 1 58 0 L 74 0 A 6 6 0 0 1 86 0 L 128 0')
  expect(paths(edges, nodes)!.get('rail')!.path).toBe(original)
  expect(paths(edges.toReversed(), nodes)!.get('rail')!.path).toBe('M 0 0 L 38 0 A 10 10 0 0 1 58 0 L 128 0')
})

test('短线扣除两端空心箭头后才判断交点，前一跳消失后恢复相邻跳弧', () => {
  const { nodes, edges, add } = scene()
  add('rail', 0, 0, 128, 0, { jump: true })
  add('short', 32, -12, 32, 14, { fromEnd: 'hollowCircle', toEnd: 'hollowDiamond' })
  add('near', 40, -20, 40, 20)
  add('far', 96, -20, 96, 20)
  const paths = routeCache()
  const first = paths(edges, nodes)!
  expect(first.get('rail')!.path).toBe('M 0 0 L 26 0 A 6 6 0 0 1 38 0 L 90 0 A 6 6 0 0 1 102 0 L 128 0')
  for (const y of [11, 8]) {
    const next = paths(edges, new Map(nodes).set('short2', { ...nodes.get('short2')!, y: y - .5 }))!
    expect(next.get('rail')!.path).toBe('M 0 0 L 34 0 A 6 6 0 0 1 46 0 L 90 0 A 6 6 0 0 1 102 0 L 128 0')
    if (y === 8) expect(next.get('short')!.sections).toEqual([])
  }
  expect(paths(edges, nodes)).toEqual(first)
})

test('曲线中点落在采样段边界上只跳一次，共用端点处不跳', () => {
  const { nodes, edges, add } = scene()
  add('arch', 0, 0, 128, 0, { jump: true, line: 'curve', fromSide: 'bottom', toSide: 'bottom' })
  add('cross', 64, -120, 64, 140)
  edges.push({ id: 'shared', fromNode: 'arch1', toNode: 'arch2' })
  const paths = routeCache()
  const path = paths(edges, nodes)!.get('arch')!.path
  expect(path.match(/ A /g)).toHaveLength(1)
  expect(path.match(/ C /g)).toHaveLength(2)
  const [before, after] = path.split(' A ')
  const [x1, y1] = before.split(' ').slice(-2).map(Number)
  const arc = after.split(' C ')[0].split(' ').map(Number)
  const [x2, y2] = arc.slice(-2)
  expect(x1 + x2).toBeCloseTo(128, 10)
  expect(x2 - x1).toBeCloseTo(arc[0] * 2, 10)
  expect(y1).toBe(y2)
  const hidden = edges.with(1, { ...edges[1], opacity: 0 })
  expect(paths(hidden, nodes)!.get('arch')!.path).toBe('M 0 0 C 0 51.2 128 51.2 128 0')
  expect(paths(edges, nodes)!.get('arch')!.path).toBe(path)
})

test('导入大量重叠线超过缓存容量，隐藏首条粗线后所有跳弧仍使用下一条线宽', () => {
  const { nodes, edges, add } = scene()
  for (let i = 0; i < 260; i++) add('under' + i, 64, -64, 64, 64, { stroke: i ? 2 : 12 })
  for (let i = 0; i < 260; i++) add('over' + i, 0, 0, 128, 0, { jump: true })
  const paths = routeCache()
  const first = paths(edges, nodes)!
  const hidden = paths(edges.with(0, { ...edges[0], opacity: 0 }), nodes)!
  for (let i = 0; i < 260; i++) {
    expect(first.get('over' + i)!.path).toBe('M 0 0 L 54 0 A 10 10 0 0 1 74 0 L 128 0')
    expect(hidden.get('over' + i)!.path).toBe('M 0 0 L 58 0 A 6 6 0 0 1 70 0 L 128 0')
  }
})
