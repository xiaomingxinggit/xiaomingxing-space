import { describe, expect, it } from 'vitest'
import type { CanvasDocument, CanvasNode } from '../shared/board-types'
import { copySelection, createNode, emptyBoard, lineTo, moveSelection, nearSide, penStroke } from '../src/canvas/boardModel'
import { arrange, branch, changeTable, deleteItems, expandSelection, groupItems, lockItems, matchItems,
  nudgeLayer, quickShape, replaceText, showDocument, toggleBranch } from '../src/canvas/boardCommands'
import { axisDelta, boxSelection, dragBox, erase, rotatedBox, snapMove } from '../src/canvas/boardGeometry'

const p = (x: number, y: number) => ({ x, y })
const shape = (id: string, x: number, y: number) => ({ ...createNode('round', p(0, 0), id), id, x, y, width: 100, height: 50 })
const a = shape('a', 0, 0)
const b = shape('b', 148, 80)
const c = shape('c', 400, 140)
const doc = (...nodes: CanvasNode[]): CanvasDocument => ({ ...emptyBoard(), nodes })
const abc = doc(a, b, c)
const ids = ['a', 'b', 'c']

describe('选区的组合和保护', () => {
  it('框选分区内部只选中对象。删除分区时保留锁定项和外部元素，移除分区只解散外框', () => {
    const frame: CanvasNode = { ...a, id: 'section', shape: 'frame', x: -20, y: -20, width: 300, height: 200, squareCorners: false }
    const content = doc(frame, a, { ...b, locked: true }, c)
    expect(boxSelection(content, { x: 0, y: 0, width: 200, height: 120 }, false)).toEqual(['a'])
    expect(deleteItems(content, [frame.id]).nodes.map(n => n.id)).toEqual(['b', 'c'])
    expect(deleteItems(content, [frame.id], true).nodes.map(n => n.id)).toEqual(['a', 'b', 'c'])
    expect(deleteItems(doc({ ...frame, locked: true }, a), [frame.id]).nodes).toHaveLength(2)
  })

  it('组合内选一个即选一组，复制后独立，解组只针对当前选区', () => {
    const group = groupItems(abc, ['a', 'b'], true)
    expect(expandSelection(group, ['a'])).toEqual(['a', 'b'])
    const copy = copySelection(group, ['a', 'b'], p(20, 20))
    expect(copy.nodes[0].group).toBeTruthy()
    expect(copy.nodes[0].group).toEqual(copy.nodes[1].group)
    expect(copy.nodes[0].group).not.toBe(group.nodes[0].group)
    expect(groupItems(group, ['a', 'b'], false)).toEqual(abc)
    expect(group.nodes[2]).toBe(c)
  })
  it('锁定保护移动、组合、删除和层级，解锁后才可以改动', () => {
    const locked = lockItems(abc, ['a'], true)
    expect(moveSelection(locked, ['a'], p(8, 8))).toEqual(locked)
    expect(groupItems(locked, ['a', 'b'], true)).toBe(locked)
    expect(deleteItems(locked, ['a', 'b']).nodes.map(n => n.id)).toEqual(['a', 'c'])
    expect(nudgeLayer(locked, ['a'], 'front')).toBe(locked)
    expect(deleteItems(lockItems(locked, ['a'], false), ['a']).nodes).toEqual([b, c])
  })
  it('选区统一向前一层、置底和居中，水平等距保留首尾位置', () => {
    expect(nudgeLayer(abc, ['a', 'b'], 'up').nodes).toEqual([c, a, b])
    expect(nudgeLayer(abc, ['a', 'c'], 'back').nodes).toEqual([a, c, b])
    expect(arrange(abc, ids, 'middle').nodes.map(n => n.y)).toEqual([70, 70, 70])
    expect(arrange(abc, ids, 'spaceX').nodes.map(n => n.x)).toEqual([0, 200, 400])
    expect(arrange(abc, ids, 'right').nodes.map(n => n.x)).toEqual([400, 400, 400])
  })
  it('单独复制自由线、移动两端时保留可编辑线和弯折点，不复制未选的图形', () => {
    const d = lineTo(doc(a), p(10, 30), p(90, 70))
    d.edges[0].control = p(50, 50)
    const copy = copySelection(d, [d.edges[0].id], p(12, 16))
    expect(copy.nodes.map(n => n.shape)).toEqual(['anchor', 'anchor'])
    expect(copy.edges[0].control).toEqual(p(62, 66))
    expect(moveSelection(copy, copy.nodes.map(n => n.id), p(5, 4)).edges[0].control).toEqual(p(67, 70))
    expect(deleteItems(d, [d.edges[0].id])).toEqual(doc(a))
  })
})

it('剪切一端或两端已吸附的线时复制线本身和标注，不带走图形', () => {
  for (const end of [b, p(290, 210)]) {
    const d = lineTo(doc(a, b), a, end, 'right', 'left')
    const edge = d.edges[0]
    edge.control = p(130, 66)
    edge.label = '下一步'
    const copy = copySelection(d, [edge.id], p(12, 16))
    expect(copy.nodes.map(n => n.shape)).toEqual(['anchor', 'anchor'])
    expect(copy.edges).toHaveLength(1)
    expect(copy.edges[0]).toMatchObject({ label: '下一步', control: p(142, 82), fromSide: 'right', toSide: 'left' })
    expect(copy.nodes.map(n => n.id)).toContain(copy.edges[0].fromNode)
    expect(deleteItems(d, [edge.id])).toEqual(doc(a, b))
  }
})
it('穿透组合只处理所选元素，锁定线段不会被连带删除', () => {
  const grouped = groupItems(abc, ['a', 'b'], true)
  expect(deleteItems(grouped, ['a']).nodes.map(n => n.id)).toEqual(['b', 'c'])
  const linked = lineTo(abc, a, b)
  linked.edges[0].locked = true
  expect(deleteItems(linked, ['a', 'b', 'c', linked.edges[0].id])).toEqual({ ...linked, nodes: [a, b] })
})

describe('连线和导图', () => {
  it('四边快捷创建沿拖出方向，沿用样式并清除文字和组合，不自动复制文件', () => {
    const start = { ...a, fill: '#ACCDEF', group: 'g1' }
    const next = quickShape(doc(start), start, 'right')
    expect(next.nodes[1]).toMatchObject({ fill: start.fill, shape: 'round', text: '', y: 0 })
    expect(next.nodes[1].group).toBeUndefined()
    expect(next.nodes[1].x).toBeGreaterThan(100)
    expect(next.edges[0]).toMatchObject({ fromSide: 'right', toSide: 'left', fromNode: 'a', toNode: next.nodes[1].id })
    const dropped = quickShape(doc(start), start, 'bottom', { shape: 'diamond', point: p(400, 500) })
    expect(dropped.nodes[1]).toMatchObject({ x: 340, y: 500, width: 120, height: 120, size: 14 })
    expect(dropped.edges[0].toSide).toBe('top')
    expect(next.nodes[1].x).toBe(start.x + start.width + 120)
    expect(dropped.nodes[1].shape).toBe('diamond')
  })
  it('树状图可插入父节点，折叠不删除后代，移动与删除保留其他分支', () => {
    const root = { ...a, shape: 'mind' as const, layout: 'tree' as const }
    const next = branch(doc(root), root, 'child')
    const child = next.nodes[1]
    expect(child.y).toBeGreaterThan(root.y + root.height)
    expect(next.edges[0]).toMatchObject({ fromSide: 'bottom', toSide: 'top' })
    const parent = branch(next, child, 'parent')
    const inserted = parent.nodes.at(-1)!
    expect(parent.edges.map(e => [e.fromNode, e.toNode])).toEqual([[root.id, inserted.id], [inserted.id, child.id]])
    const folded = toggleBranch(parent, inserted)
    expect(showDocument(folded).nodes.map(n => n.id)).toEqual([root.id, inserted.id])
    expect(showDocument(folded).edges).toHaveLength(1)
    expect(showDocument(toggleBranch(folded, folded.nodes.at(-1)!)).nodes).toHaveLength(3)
    expect(expandSelection(folded, [inserted.id], true)).toContain(child.id)
    expect(deleteItems(folded, [inserted.id])).toEqual(doc(root))
  })
  it('外部文件成环也能结束遍历', () => {
    const cycle = { ...abc, edges: [{ id: 'ab', fromNode: 'a', toNode: 'b', mind: true },
      { id: 'ba', fromNode: 'b', toNode: 'a', mind: true }] }
    expect(new Set(expandSelection(cycle, ['a'], true))).toEqual(new Set(['a', 'b']))
  })
  it('保留旧批注和连线，可查找历史回复，替换仅影响正文', () => {
    const note: CanvasNode = { ...b, shape: 'comment', text: '原文', replies: ['保留文字'], resolved: true }
    const source = lineTo(doc(a, note), a, note)
    expect(showDocument(source)).toEqual(source)
    expect(matchItems(source, '保留')).toMatchObject([{ id: note.id, replaceable: false }])
    expect(matchItems(source, '原文')).toMatchObject([{ id: note.id, replaceable: true }])
    expect(replaceText(source, '文', '稿').nodes[1]).toEqual({ ...note, text: '原稿' })
    const copy = quickShape(source, note, 'right').nodes.at(-1)!
    expect(copy).toMatchObject({ shape: 'sticky', text: '' })
    expect(copy.replies).toBeUndefined()
    expect(copy.resolved).toBeUndefined()
  })
})

describe('手势几何', () => {
  it('普通框选部分相交、精准框选需完整包含，旋转图形按可见边界判断', () => {
    const box = { x: -10, y: -10, width: 190, height: 100 }
    expect(boxSelection(abc, box, false)).toEqual(['a', 'b'])
    expect(boxSelection(abc, box, true)).toEqual(['a'])
    expect(rotatedBox({ ...a, angle: 90 })).toEqual({ x: 25, y: -25, width: 50, height: 100 })
    expect(nearSide({ ...a, angle: 90 }, p(50, 200))).toBe('right')
    expect(nearSide({ ...a, flipX: true }, p(210, 25))).toBe('left')
  })
  it('移动靠近边缘时显示参考线，缩放时依据屏幕距离吸附，Shift 锁定主轴', () => {
    const snap = snapMove(abc, ['a'], p(145, 79), 1)
    expect(snap.delta).toEqual(p(148, 80))
    expect(snap.guides.length).toBeGreaterThan(0)
    expect(snapMove(abc, ['a'], p(145, 77), 4).delta).toEqual(p(145, 77))
    expect(axisDelta(p(-100, -12))).toEqual(p(-100, 0))
    expect(dragBox(p(100, 100), p(20, 134), 1)).toEqual({ x: 20, y: 100, width: 80, height: 80 })
    expect(dragBox(p(0, 0), p(160, 75), 16 / 9).height).toBe(90)
  })
  it('橡皮擦只擦碰到笔迹的线段，保留其他形状和锁定笔迹', () => {
    const stroke = penStroke([p(0, 0), p(100, 100)], '#111111', 4)
    const d = doc(a, stroke, { ...stroke, id: 'locked', locked: true })
    expect(erase(d, p(80, 10), p(90, 10), 5)).toBe(d)
    expect(erase(d, p(20, 60), p(80, 60), 5).nodes.map(n => n.id)).toEqual(['a', 'locked'])
  })
})

describe('内容操作', () => {
  it('搜索定位附件、普通文字、表格及边线标签，替换不改磁盘路径、分隔符和锁定内容', () => {
    const table = { ...createNode('table', p(0, 0)), text: '草稿\t草稿' }
    const linked = lineTo(doc({ ...a, text: '草稿' }, { ...b, text: '草稿', locked: true },
      { type: 'file', id: 'img', file: '项目/附件/草稿.png', x: 10, y: 50, width: 80, height: 80 }, table), a, b)
    linked.edges[0].label = '草稿'
    expect(matchItems(linked, '草稿')).toHaveLength(5)
    const next = replaceText(linked, '草稿', '修订$&')
    expect(next.nodes).toMatchObject([{ text: '修订$&' }, { text: '草稿' }, { file: '项目/附件/草稿.png' }, { text: '修订$&\t修订$&' }])
    expect(next.edges[0].label).toBe('修订$&')
    expect(replaceText(linked, '', '空')).toBe(linked)
  })
  it('在选中单元格前后插入行列，保留单元格内容和单元格尺寸', () => {
    const table = { ...createNode('table', p(0, 0)), text: '甲\t乙\t丙\n丁' }
    const next = changeTable(table, 'col', 1, 1)
    expect(next).toMatchObject({ cols: 4, width: 520, text: '甲\t\t乙\t丙\n丁\t\t\t\n\t\t\t' })
    expect(changeTable(next, 'row', 1, -1)).toMatchObject({ rows: 2, height: 104 })
  })
})
