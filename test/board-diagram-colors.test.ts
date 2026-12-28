import { describe, expect, it } from 'vitest'
import { readCanvas } from '../shared/canvas-format'
import { classicDiagram } from '../src/canvas/codeDiagramClassic'
import { examples } from '../src/canvas/codeDiagramExamples'
import { parseDiagram } from '../src/canvas/codeDiagramParser'

describe('图表经典样式', () => {
  it('饼图扇区与图例颜色始终一一对应，预览不会修改默认样式', () => {
    const doc = parseDiagram('mermaid', 'pie showData title 工作量\n "甲" : 8\n "乙" : 5\n "丙" : 3')
    const before = JSON.stringify(doc)
    const recolored = classicDiagram(doc, 'mermaid')
    const palette = recolored.nodes.filter(n => n.shape === 'pen').map(n => n.color)
    expect(palette).toHaveLength(3)
    expect(new Set(palette).size).toBe(3)
    expect(palette).toEqual(recolored.edges.map(e => e.color))
    expect(palette).not.toEqual(doc.edges.map(e => e.color))
    expect(JSON.stringify(doc)).toBe(before)
  })

  it('按属性保留用户指定的样式，包括和默认填色相同的颜色', () => {
    const doc = parseDiagram('mermaid', 'flowchart TD\n A-->B\n style A fill:#EDF3FF,stroke:#f00,stroke-width:4px\n style B color:#FF5577')
    const [a,b] = classicDiagram(doc, 'mermaid').nodes
    expect(a.fill).toBe(doc.nodes[0].fill)
    expect(a.color).toBe(doc.nodes[0].color)
    expect(a.stroke).toBe(4)
    expect(b.ink).toBe(doc.nodes[1].ink)
    expect(b.fill).not.toBe(doc.nodes[1].fill)
  })

  for (const kind of ['mermaid', 'plantuml'] as const) for (const { code, title } of examples[kind]) {
    it(kind + ' ' + title + ' 能切换配色、回读，保留所有节点和状态', () => {
      const doc = parseDiagram(kind, code)
      const classic = classicDiagram(doc, kind)
      expect(classic).not.toEqual(doc)
      expect(classic.nodes.map(n => n.id)).toEqual(doc.nodes.map(n => n.id))
      expect(classic.edges.map(e => e.id)).toEqual(doc.edges.map(e => e.id))
      if (title === '甘特图') {
        const tasks = doc.nodes.filter(n => n.group && n.fill && n.fill !== 'transparent')
        expect(tasks.length).toBeGreaterThan(1)
        expect(classic.nodes).toEqual(expect.arrayContaining(tasks))
      }
      expect(readCanvas(JSON.parse(JSON.stringify(classic)), '测试/项目主页.md')).toEqual(classic)
    })
  }
})
