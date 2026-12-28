import { describe, expect, it } from 'vitest'
import { type CanvasDocument, type MindLayout, mindLayouts } from '../shared/board-types'
import { readCanvas } from '../shared/canvas-format'
import { treeFold } from '../src/canvas/boardShortcuts'
import { bounds, center, copySelection, moveSelection } from '../src/canvas/boardModel'
import { presetNode } from '../src/canvas/boardGesture'
import { deleteItems, nudgeLayer, descendants, expandSelection, showDocument } from '../src/canvas/boardCommands'
import { moveMind, planMindDrag } from '../src/canvas/mindMovement'
import { foldMind, reflowMind, insertMind, mindPreset, pasteMind, seedMind } from '../src/canvas/mindLayout'

const blank: CanvasDocument = { spaceBoard: 1, nodes: [], edges: [] }
const home = '03_Projects/新想法/项目主页.md'
const root = (layout: MindLayout = 'mind-right') => presetNode(mindPreset(layout), { x: 135, y: 243 })!
function branch() {
  const a = root()
  let doc = seedMind({ ...blank, nodes: [a] }, a)
  const first = doc.nodes[1]
  doc = insertMind(doc, first.id, 'child')!
  if (first.type !== 'text' || doc.nodes[4].type !== 'text') throw new Error('导图应为文字节点')
  doc.nodes[1] = { ...first, text: '引用', description: '思路', bold: true }
  doc.nodes[4] = { ...doc.nodes[4], text: '草案' }
  return { doc, first, part: copySelection(doc, expandSelection(doc, [first.id], true), { x: 10, y: 20 }) }
}

describe('导图布局入口和粘贴层级', () => {
  it.each(mindLayouts)('图例 %s 一次插入空分支，中心位置不变，旧导图保持不动', layout => {
    const a = root(layout)
    const before = root()
    const next = seedMind({ ...blank, nodes: [before, a] }, a)
    expect(next.nodes[0]).toBe(before)
    expect(next.nodes[1]).toMatchObject({ x: 135, y: 243 })
    expect(next.edges).toHaveLength(layout === 'mind-both' || layout === 'tree-both' ? 6 : 3)
    expect(next.nodes.slice(2).every(n => n.type === 'text' && !n.text && n.shape === 'mind')).toBe(true)
    expect(next.edges.every(e => e.fromNode === a.id && e.mind)).toBe(true)
    expect(readCanvas(JSON.parse(JSON.stringify(next)), home)).toEqual(next)
    expect(seedMind(next, a)).toBe(next)
    if (layout === 'mind-both') expect(next.edges.filter(e => e.fromSide === 'right')).toHaveLength(3)
  })
  it('跨布局粘贴成子树，重连所有内部后代，不破坏原有描述或外观，保留层级并去掉来源关联', () => {
    const { part } = branch()
    const target = root('mind-left')
    const doc = { ...blank, nodes: [target] }
    const result = pasteMind(doc, part, target.id)!
    expect(result.added).toHaveLength(1)
    expect(result.doc.nodes).toHaveLength(3)
    expect(result.doc.nodes[1]).toMatchObject({ text: '引用', description: '思路', bold: true, layout: 'mind-left' })
    expect(result.doc.nodes[2]).toMatchObject({ text: '草案', layout: 'mind-left' })
    expect(result.doc.edges.every(e => e.fromSide === 'left' && e.toSide === 'right')).toBe(true)
    expect([...descendants(result.doc, [target.id])]).toEqual(result.doc.nodes.map(n => n.id))
    expect(result.added[0]).not.toBe(part.nodes[0].id)
    expect(readCanvas(JSON.parse(JSON.stringify(result.doc)), home)).toEqual(result.doc)
    expect(part.nodes.every(n => n.layout === 'mind-right')).toBe(true)
  })
  it('粘贴展开已折叠的目标，不展开被复制子树下的隐藏节点', () => {
    const { doc, first, part } = branch()
    const closed = foldMind(doc, first.id)
    const hidden = foldMind(part, part.nodes[0].id)
    const next = pasteMind(closed, hidden, first.id)!
    expect(showDocument(next.doc).nodes).toHaveLength(6)
    expect(next.doc.nodes[1].collapsed).toBe(false)
    expect(next.doc.nodes.at(-2)?.collapsed).toBe(true)
    expect(next.doc.nodes).toHaveLength(7)
  })
  it('空白粘贴成独立根，保留分支及相对顺序，普通图形走原粘贴入口', () => {
    const { doc, part } = branch()
    const result = pasteMind(doc, part, undefined, { x: 800, y: 560 })!
    const added = result.doc.nodes[doc.nodes.length]
    expect(added).toMatchObject({ id: result.added[0], text: '引用', layout: 'mind-right' })
    expect(result.doc.edges.some(e => e.toNode === added.id)).toBe(false)
    expect(added.height).toBeGreaterThanOrEqual(48)
    expect(result.doc.nodes.at(-1)!.x).toBeGreaterThan(added.x + added.width)
    expect(pasteMind(doc, { ...part, nodes: [{ ...part.nodes[0], shape: 'rect' }] }, doc.nodes[0].id)).toBeUndefined()
  })
  it('禁止对受保护的目标追加或把畸形图粘成循环', () => {
    const { doc, first, part } = branch()
    const a = part.nodes[0], b = part.nodes[1]
    const cyclic = { ...part, edges: [...part.edges, { id: 'loop', fromNode: b.id, toNode: a.id, mind: true }] }
    expect(pasteMind(doc, cyclic, first.id)).toBeUndefined()
    const locked = { ...doc, nodes: doc.nodes.map(n => n.id === first.id ? { ...n, locked: true } : n) }
    expect(pasteMind(locked, part, first.id)).toBeUndefined()
    expect(pasteMind(doc, part, 'gone')).toBeUndefined()
  })
})

describe('拖动导图节点', () => {
  it('拖至相邻列成为子节点，保留原有描述、后代、边 id 和外部连线，能回到同级', () => {
    const { doc, first } = branch()
    const [root, , next, third, leaf] = doc.nodes
    const link = { id: 'extra', fromNode: next.id, toNode: leaf.id, label: '备注' }
    doc.edges.push(link)
    const child = { parent: next.id, side: 'right' as const }
    const moved = moveMind(doc, first.id, { x: 0, y: 0 }, child)
    expect(moved.edges.find(e => e.toNode === first.id)).toMatchObject({ fromNode: next.id, id: doc.edges[0].id })
    expect(moved.edges.find(e => e.id === 'extra')).toBe(link)
    expect(moved.nodes[1]).toMatchObject({ text: '引用', description: '思路' })
    expect(moved.nodes[4].x).toBeGreaterThan(moved.nodes[1].x)
    const returned = moveMind(moved, first.id, { x: 0, y: 0 }, { parent: root.id, side: 'right', before: third.id })
    expect(returned.edges.filter(e => e.fromNode === root.id && e.mind).map(e => e.toNode)).toEqual([next.id, first.id, third.id])
    expect(doc.edges[0].fromNode).toBe(root.id)
    expect(readCanvas(JSON.parse(JSON.stringify(returned)), home)).toEqual(returned)
  })
  it('拖远时独立成中心主题，原树回收空间，原节点重新接入时恢复透明主题样式', () => {
    const { doc, first } = branch()
    const start = doc.nodes[1]
    const detached = moveMind(doc, first.id, { x: 614, y: 270 })
    expect(detached.edges.some(e => e.toNode === first.id)).toBe(false)
    expect(detached.nodes[1]).toMatchObject({ x: start.x + 614, y: start.y + 270, ink: '#ffffff', fill: '#5281ee' })
    expect(detached.nodes[2].y).not.toBe(doc.nodes[2].y)
    expect(detached.nodes[4].x).toBeGreaterThan(detached.nodes[1].x)
    const returned = moveMind(detached, first.id, { x: 0, y: 0 }, { parent: doc.nodes[3].id, side: 'right' })
    expect(returned.nodes[1].fill).toBe('transparent')
    expect(returned.nodes[1].ink).toBeUndefined()
    expect(returned.edges.filter(e => e.toNode === first.id)).toHaveLength(1)
  })
  it('不能把父主题挂到自己的后代下，不移动锁定子树', () => {
    const { doc, first } = branch()
    const blocked = { ...doc, nodes: doc.nodes.map((n, i) => i === 4 ? { ...n, locked: true } : n) }
    const delta = { x: 451, y: 29 }
    expect(moveMind(doc, first.id, delta, { parent: doc.nodes[4].id, side: 'left' })).toBe(doc)
    expect(moveMind(doc, first.id, delta, { parent: first.id, side: 'right' })).toBe(doc)
    expect(moveMind(blocked, first.id, delta)).toBe(blocked)
    expect(moveMind(blocked, doc.nodes[0].id, delta)).toBe(blocked)
  })
  it('在不同导图间转移，展开折叠的接收者，继承它的布局和线型', () => {
    const { doc, first } = branch()
    const b = root('mind-down')
    const target = { ...b, id: 'newtarget', x: 760, y: 377, mindLine: 'curve' as const, collapsed: true }
    const together = { ...doc, nodes: [...doc.nodes, target] }
    const moved = moveMind(together, first.id, { x: 44, y: 17 }, { parent: target.id, side: 'bottom' })
    expect(moved.nodes.at(-1)?.collapsed).toBe(false)
    expect(moved.nodes[1]).toMatchObject({ layout: 'mind-down', mindLine: 'curve' })
    expect(moved.nodes[4]).toMatchObject({ layout: 'mind-down', mindLine: 'curve' })
    expect(moved.nodes[4].y).toBeGreaterThan(moved.nodes[1].y)
    expect(moved.edges.filter(e => [first.id, doc.nodes[4].id].includes(e.toNode)).every(e => e.line === 'curve')).toBe(true)
  })
  it('判断同列排序、拖到末端和脱离范围，避免悬停自己或后代触发成环', () => {
    const a = root()
    const doc = seedMind({ ...blank, nodes: [a] }, a)
    const [,first,second,third] = doc.nodes
    const target = planMindDrag(doc, first.id)!
    expect(target({ x: second.x + second.width + 91, y: center(second).y })).toMatchObject({ parent: second.id, side: 'right' })
    expect(target({ x: center(third).x, y: third.y - 8 })).toMatchObject({ parent: a.id, before: third.id })
    expect(target({ x: center(third).x, y: third.y + 34 })).toMatchObject({ parent: a.id, before: undefined })
    expect(target({ x: 1038, y: 859 })).toBeUndefined()
    expect(target({ x: a.x - 96, y: center(a).y })).toMatchObject({ parent: a.id, side: 'left' })
    const plan = planMindDrag(doc, a.id)!
    expect(plan(center(second))).toBeUndefined()
  })
})

describe('操作整棵导图时的边界', () => {
  it('不会折叠、移动、剪掉被锁定分支的父级或末端，其他普通图形照常操作', () => {
    const { doc, first } = branch()
    const next = insertMind(doc, doc.nodes[4].id, 'child')!
    next.nodes[4].locked = true
    const selected = expandSelection(next, [next.nodes[0].id, first.id], true)
    expect(treeFold(next, first)).toBe(next)
    expect(deleteItems(next, [first.id])).toBe(next)
    expect(moveSelection(next, selected, { x: 308, y: -100 })).toBe(next)
    const normal = { ...root(), id: 'normal', shape: 'rect' as const, layout: undefined, mindLine: undefined }
    const plus = { ...next, nodes: [...next.nodes, normal] }
    expect(deleteItems(plus, [...selected, normal.id]).nodes).toEqual(next.nodes)
  })
  it('横向时间线的后代在同排按横轴重新排序', () => {
    const r = root('timeline-horizontal')
    let d = insertMind({ ...blank, nodes: [r] }, r.id, 'child')!
    const id = d.nodes[1].id
    for (let k = 0; k < 3; k++) d = insertMind(d, id, 'child')!
    const [, , b, c, last] = d.nodes
    const p = { x: (center(b).x + center(c).x) / 2, y: center(b).y }
    expect(planMindDrag(d, last.id)!(p)).toMatchObject({ parent: id, before: c.id })
  })
  it('按重排后的可见内容居中粘贴，不使用折叠区域的旧坐标', () => {
    const { part } = branch()
    part.nodes[0].collapsed = true
    part.nodes[1].x = -8203
    const p = { x: 526, y: 307 }
    const result = pasteMind(blank, part, undefined, p)!
    const visible = showDocument(result.doc)
    expect(visible.nodes.length).toBe(1)
    const at = center(bounds(visible.nodes)!)
    expect(Math.abs(at.x - p.x)).toBeLessThanOrEqual(.5)
    expect(Math.abs(at.y - p.y)).toBeLessThanOrEqual(.5)
  })
})

it('改变连线图层不能打乱兄弟顺序，拖动同图分支保留折线与控制点', () => {
  const { doc: draft, first } = branch()
  const doc = reflowMind(draft)
  const depth = doc.edges.find(e => e.fromNode === first.id)!
  const start = doc.edges[0]
  depth.control = { x: 721, y: 181 }
  depth.line = 'curve'
  start.line = 'elbow'
  expect(nudgeLayer(doc, [start.id], 'front')).toBe(doc)
  const next = moveMind(doc, first.id, { x: 0, y: 200 }, { parent: doc.nodes[0].id, side: 'right' })
  const dy = next.nodes[1].y - doc.nodes[1].y, dx = next.nodes[1].x - doc.nodes[1].x
  expect(dy).toBeGreaterThan(0)
  expect(next.edges.find(e => e.id === depth.id)).toMatchObject({ line: 'curve', control: { x: 721 + dx, y: 181 + dy } })
  expect(next.edges.find(e => e.id === start.id)).toMatchObject({ line: 'elbow' })
})
it('多选复制兄弟节点时以重排后的顺序粘贴', () => {
  const { doc } = branch()
  const [parent, a, b, c] = doc.nodes
  if (c.type !== 'text') throw new Error()
  c.text = '新顺序'
  const sorted = moveMind(doc, c.id, { x: 0, y: -218 }, { parent: parent.id, side: 'right', before: a.id })
  const part = copySelection(sorted, expandSelection(sorted, [a.id, c.id], true), { x: 0, y: 0 })
  const next = pasteMind(sorted, part, b.id)!
  expect(next.doc.nodes.find(n => n.id === next.added[0])).toMatchObject({ text: '新顺序' })
})
