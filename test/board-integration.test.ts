import { describe, expect, it } from 'vitest'
import { readCanvas, type CanvasDocument, type CanvasNode } from '../shared/canvas-format'
import { applyEditing, editingFor, nodeBox } from '../src/canvas/BoardEditor'
import { branch, changeTable, deleteItems, showDocument, toggleBranch } from '../src/canvas/boardCommands'
import { connect } from '../src/canvas/boardGesture'
import { createNode, emptyBoard, penStrokes, worldPoint } from '../src/canvas/boardModel'
import { updateStyle } from '../src/canvas/boardShortcuts'

const home = '03_Projects/灵感/项目主页.md'
const at = { x: 100, y: 200 }
const board = (...nodes: CanvasNode[]): CanvasDocument => ({ ...emptyBoard(), nodes })

describe('低缩放长笔迹', () => {
  const style = { color: '#FFD51A', highlighter: true, stroke: 20, opacity: 0.4 }
  const view = { x: 180, y: 300, zoom: 0.05 }

  it('5% 下跨 601 像素的直线保持连续、保留荧光笔样式并可保存', () => {
    const points = [worldPoint(view, { x: 180, y: 300 }), worldPoint(view, { x: 781, y: 360 })]
    const strokes = penStrokes(points, style)
    expect(readCanvas(board(...strokes), home).nodes).toHaveLength(2)
    const [first, last] = strokes
    expect(first).toMatchObject({ ...style, x: 0, y: 0, points: [[0, 0], [1, 1]] })
    expect(last).toMatchObject({ ...style, x: first.width, y: first.height, points: [[0, 0], [1, 1]] })
    expect(last.x + last.width).toBe(12020)
    expect(last.y + last.height).toBe(1200)
  })

  it('反向折线多次越过边界也保留每个拐点，恰好达到尺寸上限时不拆分', () => {
    const points = [{ x: 40, y: 30 }, { x: 40, y: -9970 }, { x: -3960, y: -12970 }, { x: -13960, y: -9970 }]
    const strokes = penStrokes(points)
    expect(readCanvas(board(...strokes), home).nodes).toHaveLength(3)
    expect(strokes.map(n => n.points!.map(([x, y]) => ({ x: n.x + x * n.width, y: n.y + y * n.height }))))
      .toEqual([[points[0], points[1]], [points[1], points[2]], [points[2], points[3]]])
  })

  it('分段按落盘坐标取整，浮点误差不把一万单位的笔迹写成超限图元', () => {
    const strokes = penStrokes([{ x: -0.5000000000001, y: 0 }, { x: 9999.5, y: 0 }])
    expect(readCanvas(board(...strokes), home).nodes).toHaveLength(2)
  })
})

describe('重接导图线', () => {
  const root = createNode('mind', at, '根')
  const figure = createNode('rect', { x: 800, y: 200 }, '独立图形')
  const doc = branch(board(root, figure), root, 'child')
  const child = doc.nodes.at(-1)!
  const [edge] = doc.edges

  it('改接终点只保留线条外观，折叠和删除根主题不再影响新终点', () => {
    const next = connect(doc, { start: root, replace: edge }, at, figure)
    expect(next.edges[0]).toMatchObject({ id: edge.id, fromNode: root.id, toNode: figure.id, line: 'curve' })
    expect(showDocument(toggleBranch(next, root)).nodes).toContain(figure)
    expect(deleteItems(next, [root.id]).nodes).toEqual([figure, child])
  })

  it('起点改接到后代不会构成导图循环，原主题仍能独立删除', () => {
    const tree = branch(doc, child, 'child')
    const leaf = tree.nodes.at(-1)!
    const next = connect(tree, { start: child, replace: edge, reverse: true }, at, leaf)
    expect(next.edges[0]).toMatchObject({ id: edge.id, fromNode: leaf.id, toNode: child.id })
    expect(deleteItems(next, [leaf.id]).nodes).toEqual([root, figure, child])
  })

  it('仍连到同一对主题时保留父子关系', () => {
    const next = connect(doc, { start: root, replace: edge }, at, child)
    expect(deleteItems(next, [root.id]).nodes).toEqual([figure])
  })
})

describe('表格编辑边界', () => {
  const table = { ...createNode('table', at, '甲\t乙\n丙\t丁'), group: 'pair', rows: 2, cols: 2 }
  const note = { ...createNode('comment', at, '保留批注'), group: 'pair', replies: ['回复'] }
  const doc = board(table, note)

  it('批量样式即使收到整个表格也不会替换其他图元的标识、结构和内容', () => {
    const patch = { ...changeTable(table, 'row', 1, 1), fill: '#ABCDEF' }
    const next = updateStyle(doc, [table.id, note.id], patch)
    expect(next.nodes[1]).toEqual({ ...note, fill: '#ABCDEF', size: 15 })
    expect(readCanvas(next, home)).toBe(next)
  })

  it('切换到普通图形后原样保留换行，不沿用上次点击的单元格', () => {
    const shape = createNode('rect', at, '图形')
    const source = board(table, shape)
    const state = editingFor(source, shape.id, '1,1')
    const edited = applyEditing({ ...state, value: '首行\n次行' }, source)
    expect(edited.nodes[1]).toEqual({ ...shape, text: '首行\n次行' })
    expect(state.cell).toBeUndefined()
  })

  it.each(['2,1', '0,2', '-1,1', '1.5,0', '1,', '0,1,1'])('无效单元格 %s 不越界读写', cell => {
    const state = editingFor(doc, table.id, cell)
    expect(state).toMatchObject({ value: '甲', cell: '0,0' })
    expect(nodeBox(table, cell)).toEqual(table)
    expect(applyEditing({ ...state, cell, value: '越界' }, doc)).toBe(doc)
  })

  it('合法单元格只改目标位置，输入的制表符和换行不拆分表格', () => {
    const state = editingFor(doc, table.id, '1,0')
    expect(state.value).toBe('丙')
    const next = applyEditing({ ...state, value: '好\t好\n看' }, doc)
    expect(next.nodes[0]).toEqual({ ...table, text: '甲\t乙\n好 好 看\t丁' })
    expect(readCanvas(next, home)).toBe(next)
  })
})
