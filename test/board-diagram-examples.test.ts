import { describe, expect, it } from 'vitest'
import { readCanvas } from '../shared/canvas-format'
import { examples } from '../src/canvas/codeDiagramExamples'
import { parseDiagram } from '../src/canvas/codeDiagramParser'
import { copySelection, nodeText, pastedSelection } from '../src/canvas/boardModel'
import { edgeGeometry, nodePath } from '../src/canvas/drawing'

describe('离线代码绘图示例', () => {
  it.each([
    ['mermaid', ['流程图', '时序图', '思维导图', '饼图', '时间线图', '类图', 'ER 图', '状态图', '甘特图']],
    ['plantuml', ['活动图', '时序图', '流程图', '类图', '思维导图', 'ER 图', '组件图', '用例图']],
  ] as const)('%s 包含所有图种并按菜单顺序提供', (kind, titles) => {
    expect(examples[kind].map(item => item.title)).toEqual(titles)
  })

  for (const kind of ['mermaid', 'plantuml'] as const) {
    it.each(examples[kind])(kind + ' $title 可回读且只使用本地可编辑图元', ({ code }) => {
      const doc = parseDiagram(kind, code)
      expect(readCanvas(JSON.parse(JSON.stringify(doc)), '项目/主页.md')).toEqual(doc)
      expect(doc.nodes.every(n => n.type === 'text' && !n.linkTo)).toBe(true)
      for (const node of doc.nodes) expect(nodePath(node)).not.toMatch(/NaN|Infinity/)
      expect(doc.edges.length).toBeGreaterThan(0)
      const copy = copySelection(doc, pastedSelection(doc), { x: -51, y: 37 })
      expect(readCanvas(copy, '项目/主页.md')).toEqual(copy)
      expect(copy.edges).toHaveLength(doc.edges.length)
      expect(copy.nodes.filter(n => n.shape !== 'anchor').map(nodeText)).toEqual(
        doc.nodes.filter(n => n.shape !== 'anchor').map(nodeText))
      for (const e of copy.edges) {
        const from = copy.nodes.find(n => n.id === e.fromNode)!, to = copy.nodes.find(n => n.id === e.toNode)!
        expect(edgeGeometry(e, from, to).path).not.toMatch(/NaN|Infinity/)
      }
    })
  }
})
