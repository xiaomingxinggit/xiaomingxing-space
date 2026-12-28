import { describe, expect, it } from 'vitest'
import type { CanvasDocument, CanvasNode, Point } from '../shared/board-types'
import {
  addMind, bounds, copySelection, createNode, cutSelection, emptyBoard, frameContents, lineTo, moveSelection,
  penStroke, placeBlock, tableCells, viewFor, worldPoint, zoomAt,
} from '../src/canvas/boardModel'

const p = (x: number, y: number) => ({ x, y })
const idea = (at: Point, name: string) => ({ ...createNode('sticky', at), text: name })
const a = idea(p(100, 210), '看海')
const b = idea(p(650, 210), '散步')
const doc: CanvasDocument = { ...emptyBoard(), nodes: [a, b] }

describe('画板自由创作', () => {
  it('新文档无内容，独立图形之间不自动连线，移动到负坐标也能定位', () => {
    expect(emptyBoard()).toEqual({ spaceBoard: 1, nodes: [], edges: [] })
    expect(doc.edges).toEqual([])
    const next = moveSelection(doc, [a.id], p(-500.3, -610.2))
    expect(next.nodes[0].x).toBe(a.x - 500)
    expect(next.nodes[1]).toBe(b)
    expect(next.edges).toHaveLength(0)
    const fit = viewFor(next.nodes, p(340, 700))
    const box = bounds(next.nodes)!
    expect(box.width * fit.zoom).toBeLessThan(340)
    expect(box.x * fit.zoom + fit.x).toBeGreaterThan(0)
    const mouse = p(180, 340)
    const zoomed = zoomAt(fit, mouse, 2.5)
    expect(worldPoint(zoomed, mouse).x).toBeCloseTo(worldPoint(fit, mouse).x)
    expect(worldPoint(zoomed, mouse).y).toBeCloseTo(worldPoint(fit, mouse).y)
  })
  it('框选复制只复制框内端点，删除线条不会影响图形，孤立的自由端点会回收', () => {
    const linked = lineTo(doc, a, b, 'right', 'left')
    const copied = copySelection(linked, [a.id, b.id], p(15, 30))
    expect(copied.nodes).toHaveLength(2)
    expect(copied.nodes[0].x).toBe(a.x + 15)
    expect(copied.edges[0]).toMatchObject({ fromNode: copied.nodes[0].id, toNode: copied.nodes[1].id })
    expect(copied.edges[0].id).not.toBe(linked.edges[0].id)
    expect(copySelection(linked, [a.id], p(0, 0)).edges).toHaveLength(0)
    expect(cutSelection(linked, [linked.edges[0].id])).toEqual(doc)
    const free = lineTo(linked, a, p(290, 10))
    expect(free.nodes).toHaveLength(3)
    expect(cutSelection(free, [a.id])).toEqual({ ...doc, nodes: [b] })
    expect(lineTo(doc, a, a)).toBe(doc)
  })
  it('分区移动只含边界内元素，思维导图由用户主动添加子主题或同级主题', () => {
    const frame = { ...createNode('frame', p(100, 210)), width: 500, height: 500, x: -150, y: -40 }
    expect(frameContents([frame, a, b], [frame.id])).toEqual([frame.id, a.id])
    const root = createNode('mind', p(300, 300))
    const withOne = addMind({ ...doc, nodes: [root] }, root, false)
    const child = withOne.nodes[1]
    const withTwo = addMind(withOne, child, true)
    expect(withTwo.edges).toHaveLength(2)
    expect(withTwo.edges.every(edge => edge.fromNode === root.id && edge.mind)).toBe(true)
    expect(withTwo.nodes[2].y).toBeGreaterThanOrEqual(child.y + child.height)
    expect(withTwo.nodes[2].x).toBe(child.x)
  })
  it('画笔与表格在调整大小后仍能还原内容', () => {
    const stroke = penStroke([p(-30, 22), p(60, 22), p(80, 22)], '#235BCD', 3)
    expect(stroke.height).toBeGreaterThan(0)
    expect(stroke.points!.flat().every(n => n >= 0 && n <= 1)).toBe(true)
    const table: CanvasNode = { ...createNode('table', p(0, 0)), type: 'text', text: '一\t二\n三', rows: 2, cols: 3 }
    expect(tableCells(table)).toEqual([['一', '二', ''], ['三', '', '']])
  })
  it('连续插入时为整批内容找空位，不重排老元素、不挤散同一批文件', () => {
    const placed = placeBlock([a, b], [a, b])
    expect(placed[0].y).toBeGreaterThanOrEqual(a.y + a.height + 18)
    expect(placed[1].y - placed[0].y).toEqual(b.y - a.y)
    expect(placed[1].x - placed[0].x).toEqual(b.x - a.x)
    const next = placeBlock([a], [a, ...placed])
    expect(next[0].y + a.height).toBeLessThanOrEqual(a.y - 18)
    const free = [a]
    expect(placeBlock(free, [b])).toBe(free)
  })
  it('左侧分支新增主题时保持原有方向', () => {
    const orig = { ...doc, edges: [{ id: 'left', mind: true, fromNode: b.id, toNode: a.id,
      fromSide: 'left' as const, toSide: 'right' as const }] }
    const child = addMind(orig, a, false)
    expect(child.nodes[2].x + child.nodes[2].width).toBeLessThan(a.x)
    expect(child.edges[1]).toMatchObject({ fromNode: a.id, fromSide: 'left', toSide: 'right' })
    const sibling = addMind(orig, a, true)
    expect(sibling.nodes[2].x).toBe(a.x)
  })
})
