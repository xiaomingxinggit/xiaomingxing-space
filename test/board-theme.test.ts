import { describe, expect, it } from 'vitest'
import type { CanvasDocument, CanvasNode } from '../shared/board-types'
import { readCanvas } from '../shared/canvas-format'
import { applyTheme, themes } from '../src/canvas/BoardTheme'
import { templates } from '../src/canvas/templateCatalog'

const note: CanvasNode = { id: 'note', type: 'text', shape: 'sticky', text: '交付清单',
  x: -60, y: 127, width: 180, height: 170, fill: '#FFCC99', ink: '#332211', angle: 15, group: 'group' }
const board: CanvasDocument = {
  spaceBoard: 1,
  nodes: [
    note,
    { ...note, id: 'locked', locked: true },
    { id: 'asset', type: 'file', file: '项目/附件/封面.png', x: 360, y: 0, width: 100, height: 80 },
    { ...note, id: 'label', shape: 'text', fill: 'transparent', bold: true },
    { ...note, id: 'marker', shape: 'pen', highlighter: true, opacity: .4, stroke: 24, points: [[0, 0], [1, 1]] },
  ],
  edges: [
    { id: 'link', fromNode: 'note', toNode: 'label', label: '连接说明', line: 'elbow', dash: 'dotted' },
    { id: 'fixed', fromNode: 'locked', toNode: 'note', color: '#331100', locked: true },
  ],
}

describe('离线画板主题', () => {
  it('仅所选限定到明确给出的元素或连线，不隐含关联元素，空选区不会扩展至全图', () => {
    const updated = applyTheme(board, themes[0], ['note', 'locked', 'asset'])
    expect(updated.nodes[0].fill).not.toBe('#FFCC99')
    expect(updated.nodes[0]).toMatchObject({ text: '交付清单', group: 'group', angle: 15, x: -60, y: 127 })
    expect(updated.nodes.slice(1)).toEqual(board.nodes.slice(1))
    expect(updated.edges).toEqual(board.edges)
    const edgeOnly = applyTheme(board, themes[1], ['link'])
    expect(edgeOnly.nodes).toEqual(board.nodes)
    expect(edgeOnly.edges[0].color).toMatch(/^#[\da-f]{6}$/i)
    expect(applyTheme(board, themes[1], [])).toBe(board)
    expect(applyTheme(board, themes[1], ['asset', 'locked', 'fixed'])).toBe(board)
  })

  it('全图换色不修改原件、锁定项或附件，并保留文字、几何、透明背景、笔迹和关联', () => {
    const initial = structuredClone(board)
    const result = applyTheme(board, themes[0])
    expect(board).toEqual(initial)
    expect(result.nodes[1]).toBe(board.nodes[1])
    expect(result.nodes[2]).toBe(board.nodes[2])
    expect(result.edges[1]).toBe(board.edges[1])
    expect(result.nodes[3]).toMatchObject({ fill: 'transparent', bold: true, text: '交付清单' })
    expect(result.nodes[3].ink).not.toBe('#332211')
    expect(result.nodes[4]).toMatchObject({ highlighter: true, opacity: .4, stroke: 24, points: [[0, 0], [1, 1]] })
    expect(result.edges[0]).toMatchObject(board.edges[0])
    expect(readCanvas(JSON.parse(JSON.stringify(result)), '项目/项目主页.md')).toEqual(result)
  })

  it('本地模板应用各套主题后都能往返，同一主题重复应用不产生额外编辑', () => {
    const variants = new Set(themes.map(theme => applyTheme(board, theme).nodes[0].fill))
    expect(variants.size).toBeGreaterThan(2)
    for (const { create } of templates) {
      const source = create({ x: 0, y: 0 })
      for (const theme of themes) {
        const result = applyTheme(source, theme)
        expect(readCanvas(JSON.parse(JSON.stringify(result)), '示例/项目主页.md')).toEqual(result)
        expect(applyTheme(result, theme)).toBe(result)
      }
    }
  })
})
