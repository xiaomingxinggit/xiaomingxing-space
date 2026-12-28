import { describe, expect, it } from 'vitest'
import type { CanvasDocument, CanvasNode } from '../shared/board-types'
import { arrange, expandForMove, expandSelection, groupItems, lockItems } from '../src/canvas/boardCommands'
import { scaleSelection } from '../src/canvas/boardGeometry'
import { moveSelection } from '../src/canvas/boardModel'
import { textFormat } from '../src/canvas/boardShortcuts'

const lane: CanvasNode = {
  id: 'lane', type: 'text', shape: 'table', text: '流程\t\n设计\t开发\n\t', swimlane: 'vertical',
  x: 50, y: 40, width: 600, height: 480, rows: 3, cols: 2, rowHeights: [50, 50, 380], merges: { '0,0': [1, 2] },
}
const rect = (id: string, x: number, y: number): CanvasNode =>
  ({ id, type: 'text', shape: 'rect', text: id, x, y, width: 100, height: 60 })
const fixed = { ...rect('fixed', 200, 300), locked: true }
const crossing = rect('crossing', 20, 200)
const board: CanvasDocument = {
  spaceBoard: 1, nodes: [lane, rect('a', 150, 160), rect('b', 450, 340), fixed, crossing, rect('outside', 950, 160)],
  edges: [{ id: 'line', fromNode: 'a', toNode: 'b', line: 'elbow', control: { x: 310, y: 260 } }],
}

describe('泳道的选区变换', () => {
  it('方向键不带走锁定泳道内的图形，仍能单独移动图形或复制含内容的泳道', () => {
    const locked = lockItems(board, ['lane'], true)
    const nudge = (ids: string[]) => moveSelection(locked, expandForMove(locked, ids), { x: 1, y: 0 })
    expect(nudge(['lane'])).toBe(locked)
    expect(nudge(['lane', 'a']).nodes.map(n => n.x)).toEqual([50, 151, 450, 200, 20, 950])
    expect(expandSelection(locked, ['lane'], true)).toEqual(expect.arrayContaining(['lane', 'a', 'b', 'fixed']))
  })

  it('水平翻转后图形留在原列，垂直翻转后留在原行，折点跟随两端', () => {
    const horizontal = textFormat(board, ['lane'], 'flipX')
    expect(horizontal.nodes).toMatchObject([{ flipX: true }, { x: 450 }, { x: 150 }, fixed, crossing, board.nodes[5]])
    expect(horizontal.edges[0].control).toEqual({ x: 390, y: 260 })
    const vertical = textFormat(board, ['lane', 'a', 'outside'], 'flipY')
    expect(vertical.nodes).toMatchObject([{ flipY: true }, { y: 340, flipY: true }, { y: 160 }, fixed, crossing, { y: 160, flipY: true }])
    expect(vertical.edges[0].control).toEqual({ x: 310, y: 300 })
  })

  it('右对齐带走内部图形，组内已选成员和折点只平移一次', () => {
    for (const doc of [board, groupItems(board, ['lane', 'a'], true)]) {
      const ids = expandSelection(doc, ['lane', 'outside'])
      const next = arrange(doc, ids, 'right')
      expect(next.nodes.map(n => n.x)).toEqual([450, 550, 850, 200, 20, 950])
      expect(next.edges[0].control).toEqual({ x: 710, y: 260 })
    }
  })

  it('对齐时已选中的另一组保持完整，即便其中一个成员位于泳道内', () => {
    const group = groupItems(board, ['a', 'outside'], true)
    const next = arrange(group, ['lane', 'a', 'outside'], 'right')
    expect(next.nodes.map(n => n.x)).toEqual([450, 150, 850, 200, 20, 950])
    expect(next.edges[0].control).toEqual({ x: 310, y: 260 })
  })

  it('泳道与外部图形整组缩放，隐式成员和显式成员只缩放一次，折点保留相对位置', () => {
    const ids = ['lane', 'a', 'outside']
    const group = groupItems({ ...board, edges: [...board.edges,
      { id: 'out', fromNode: 'b', toNode: 'outside', line: 'curve', control: { x: 725, y: 280 } },
    ] }, ids, true)
    const next = scaleSelection(group, ids, { x: 50, y: 40, width: 1000, height: 480 },
      { x: 70, y: 60, width: 2000, height: 720 })
    expect(next.nodes).toMatchObject([
      { x: 70, y: 60, width: 1200, height: 720 }, { x: 270, y: 240, width: 200, height: 90 },
      { x: 870, y: 510, width: 200, height: 90 }, fixed, crossing, { x: 1870, y: 240 },
    ])
    expect(next.edges.map(e => e.control)).toEqual([{ x: 590, y: 390 }, { x: 1420, y: 420 }])
  })
})
