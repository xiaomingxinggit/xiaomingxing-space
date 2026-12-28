import { describe, expect, it } from 'vitest'
import type { CanvasDocument, CanvasNode } from '../shared/board-types'
import { multiSelection } from '../src/canvas/multiSelection'
import { rotation } from '../src/canvas/boardGesture'
import { canTurn, handleBox, turnSelection } from '../src/canvas/rotateSelection'

const rect = (id: string, x: number): CanvasNode =>
  ({ id, x, y: 0, width: 100, height: 60, type: 'text', shape: 'rect', text: '' })
const doc: CanvasDocument = {
  spaceBoard: 1,
  nodes: [rect('a', 0), rect('b', 200), rect('c', 400)],
  edges: [
    { id: 'ab', fromNode: 'a', toNode: 'b', line: 'curve', control: { x: 150, y: 350 }, label: '偏离图形的说明' },
    { id: 'bc', fromNode: 'b', toNode: 'c' },
  ],
}

describe('多选旋转中心与可旋转范围', () => {
  it('绕手柄框中心旋转，向外伸出的折点和说明随图形移动', () => {
    const next = turnSelection(doc, ['a', 'b'], 90)
    // 手柄框为 (0,0) 至 (300,60)，圆心 (150,30)。
    expect(next.nodes).toMatchObject([{ x: 100, y: -100, angle: 90 }, { x: 100, y: 100, angle: 90 }, doc.nodes[2]])
    expect(next.edges[0].control?.x).toBeCloseTo(-170)
    expect(next.edges[0].control?.y).toBeCloseTo(30)
  })

  it('只选中吸附线时没有可旋转的图元，不产生空历史记录', () => {
    expect(canTurn(multiSelection(doc, ['ab', 'bc'])!)).toBe(false)
    expect(turnSelection(doc, ['ab', 'bc'], 90)).toBe(doc)
  })

  it('手柄从正上方拖向正右方时，角度按节点选框中心计算', () => {
    const multi = multiSelection(doc, ['a', 'b'])!
    expect(rotation(handleBox(multi)!, { x: 150, y: -40 }, { x: 220, y: 30 }, true)).toBe(90)
  })

  it('只选中自由线仍能整体旋转，保留锚点和折点的相对位置', () => {
    const lines: CanvasDocument = {
      ...doc, nodes: doc.nodes.map(n => ({ ...n, shape: 'anchor', width: 1, height: 1 })),
    }
    const ids = ['ab', 'bc']
    const multi = multiSelection(lines, ids)!
    expect(canTurn(multi)).toBe(true)
    const next = turnSelection(lines, ids, 180, multi)
    expect(next.nodes).toMatchObject([{ x: 400, y: 349 }, { x: 200, y: 349 }, { x: 0, y: 349 }])
    expect(next.edges[0].control?.x).toBeCloseTo(251)
    expect(next.edges[0].control?.y).toBeCloseTo(0)
  })

  it.each(['table', 'frame', 'mind'] as const)('含 %s 的组合保持原布局', shape => {
    const fixed = { ...doc, nodes: [{ ...doc.nodes[0], shape }, ...doc.nodes.slice(1)] }
    expect(turnSelection(fixed, ['a', 'b'], 90)).toBe(fixed)
  })

  it('选区含锁定连线时同时禁用手柄和菜单的旋转操作', () => {
    const fixed = { ...doc, edges: [{ ...doc.edges[0], locked: true }] }
    const ids = ['a', 'b', 'ab']
    expect(canTurn(multiSelection(fixed, ids)!)).toBe(false)
    expect(turnSelection(fixed, ids, 90)).toBe(fixed)
  })
})
