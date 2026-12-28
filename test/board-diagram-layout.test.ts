import { describe, expect, it } from 'vitest'
import { readCanvas } from '../shared/canvas-format'
import { center, copySelection, frameContents, moveSelection, nodeText } from '../src/canvas/boardModel'
import { parseDiagram } from '../src/canvas/codeDiagramParser'
import { insertMind, isAutoMind } from '../src/canvas/mindLayout'

describe('独立分区布局', () => {
  it('拖动或复制子图时不会误带同层的图外节点', () => {
    const doc = parseDiagram('mermaid', 'graph TD\nsubgraph a\na1-->a2\nend\nB\nC\nD\nE')
    const frame = doc.nodes.find(n => n.shape === 'frame')!
    const inside = frameContents(doc.nodes, [frame.id])
    const copy = copySelection(doc, inside, { x: 10, y: 36 })
    expect(copy.nodes.map(nodeText).sort()).toEqual(['a', 'a1', 'a2'])
    expect(copy.edges).toHaveLength(1)
    const moved = moveSelection(doc, inside, { x: 100, y: 50 })
    expect(moved.nodes.filter(n => /^[B-E]$/.test(nodeText(n)))).toEqual(doc.nodes.filter(n => /^[B-E]$/.test(nodeText(n))))
    expect(readCanvas(copy, '项目/主页.md')).toEqual(copy)
  })

  it.each([
    ['mermaid', 'graph TD\nsubgraph 外层\nsubgraph 内层\nA-->B\nB-.->A\nend\nend\nC'],
    ['plantuml', 'package 外层 {\nrectangle 内层 {\n[A] --> [B]\n[B] ..> [A]\n}\n}\n[C]'],
  ] as const)('%s 嵌套分区内只有同一批节点时仍为两层标题和回边分别留出空间', (kind, code) => {
    const doc = parseDiagram(kind, code)
    const find = (text: string) => doc.nodes.find(n => nodeText(n) === text)!
    const outer = find('外层'), inner = find('内层'), control = doc.edges[1].control!
    expect(inner.x).toBeGreaterThan(outer.x)
    expect(inner.y).toBeGreaterThan(outer.y + 32)
    expect(inner.y + inner.height).toBeLessThan(outer.y + outer.height)
    expect(inner.x + inner.width).toBeLessThan(outer.x + outer.width)
    expect(control.x).toBeLessThan(inner.x + inner.width)
    expect(frameContents(doc.nodes, [inner.id]).sort()).toEqual([inner.id, find('A').id, find('B').id].sort())
    expect(frameContents(doc.nodes, [outer.id])).not.toContain(find('C').id)
    expect(readCanvas(doc, '项目/主页.md')).toEqual(doc)
  })

  it('子图独立定向，跨区连线仍然关联真实节点，回读后归属不变', () => {
    const doc = parseDiagram('mermaid', `flowchart TD
      subgraph 输入
        direction LR
        A-->B
      end
      subgraph 输出
        direction RL
        C-->D
      end
      B -->|传递| C`)
    const [a, b, c, d] = doc.nodes
    const [first, second] = doc.nodes.filter(n => n.shape === 'frame')
    expect(first.y + first.height).toBeLessThan(second.y)
    expect(a.x + a.width).toBeLessThan(b.x)
    expect(d.x + d.width).toBeLessThan(c.x)
    expect(doc.edges[2]).toMatchObject({ fromNode: b.id, toNode: c.id, fromSide: 'bottom', toSide: 'top', label: '传递' })
    expect(frameContents(doc.nodes, [first.id]).sort()).toEqual([first.id, a.id, b.id].sort())
    expect(readCanvas(doc, '项目/主页.md')).toEqual(doc)
  })
})

describe('代码导图继续编辑', () => {
  it.each([
    ['mermaid', 'mindmap\n  root((课程))\n    实践\n      实验一\n      实验二\n      实验三\n    总结'],
    ['plantuml', '@startmindmap\n* 课程\n** 实践\n*** 实验一\n*** 实验二\n*** 实验三\n** 总结\n@endmindmap'],
  ] as const)('%s 使用画板本身的子树排版，插入同级后仍可继续自动调整', (kind, code) => {
    const doc = parseDiagram(kind, code)
    const [, practice, , middle, last, summary] = doc.nodes
    expect(doc.nodes.every(isAutoMind)).toBe(true)
    expect(center(practice).y).toBe(center(middle).y)
    expect(summary.y).toBeGreaterThan(last.y + last.height)
    const edit = insertMind(doc, last.id, 'sibling')!
    const sibling = edit.nodes.at(-1)!
    expect(sibling.y).toBeLessThan(edit.nodes.find(n => n.id === summary.id)!.y)
    expect(readCanvas(edit, '项目/主页.md')).toEqual(edit)
  })

  it.each([
    ['+ 地图\n++ 山地\n-- 水域\n---_ 湖泊'],
    ['* 地图\n** 山地\nleft side\n** 水域\n***_ 湖泊'],
  ])('PlantUML 的双向导图保留左右布局、标题和无框节点 #%#', body => {
    const doc = parseDiagram('plantuml', '@startmindmap\ntitle 地理\n' + body + '\n@endmindmap')
    const [root, right, left, water, title] = doc.nodes
    expect(doc.nodes.map(nodeText)).toEqual(['地图', '山地', '水域', '湖泊', '地理'])
    expect(left.x + left.width).toBeLessThan(root.x)
    expect(right.x).toBeGreaterThan(root.x + root.width)
    expect(water.x + water.width).toBeLessThan(left.x)
    expect(water).toMatchObject({ fill: 'transparent', stroke: 0 })
    expect(title.shape).toBe('text')
    expect(readCanvas(doc, '项目/主页.md')).toEqual(doc)
  })
})

describe('Mermaid 状态和标题', () => {
  it('PlantUML 简短的状态箭头仍能连接初始与结束状态', () => {
    const doc = parseDiagram('plantuml', '[*] -> Ready\nReady -> [*] : 完成')
    expect(doc.nodes.map(nodeText)).toEqual(['开始', 'Ready', '结束'])
    expect(doc.edges.map(e => e.label)).toEqual([undefined, '完成'])
    expect(readCanvas(doc, '项目/主页.md')).toEqual(doc)
  })

  it('PlantUML 的复合状态复用别名和嵌套状态布局，保留内外转移与文字说明', () => {
    const doc = parseDiagram('plantuml', `@startuml
      left to right direction
      [*] --> Active
      state "办理中" as Active {
        [*] --> Review
        Review : 核对资料
        Review --> [*] : 确认
      }
      Active --> [*] : 结束
      @enduml`)
    const frame = doc.nodes.find(n => n.shape === 'frame')!
    expect(nodeText(frame)).toBe('办理中')
    const inside = frameContents(doc.nodes, [frame.id])
    const inner = doc.nodes.filter(n => inside.includes(n.id) && n !== frame)
    expect(inner.map(nodeText)).toEqual(['开始', 'Review\n核对资料', '结束'])
    expect(inner[0].x).toBeLessThan(inner[1].x)
    expect(doc.nodes[0].x).toBeLessThan(frame.x)
    expect(doc.edges.find(e => e.label === '结束')?.fromNode).toBe(frame.id)
    expect(doc.edges.find(e => e.label === '确认')?.fromNode).toBe(inner[1].id)
    expect(readCanvas(doc, '项目/主页.md')).toEqual(doc)
  })

  it.each([
    ['mermaid', 'stateDiagram-v2\n'],
    ['plantuml', ''],
  ] as const)('%s 的侧边注释与目标保持可编辑连接，保留多行内容且不盖住相邻状态', (kind, header) => {
    const doc = parseDiagram(kind, header + `[*] --> Ready
      Ready --> Done
      Ready --> Back
      note left of Ready : 待确认
      note right of Done
        已通过
        待归档
      end note`)
    const find = (text: string) => doc.nodes.find(n => nodeText(n) === text)!
    const left = find('待确认'), right = find('已通过\n待归档'), done = find('Done')
    expect(left.x + left.width).toBeLessThan(find('Ready').x)
    expect(right.x).toBeGreaterThan(done.x + done.width)
    expect(right.x + right.width).toBeLessThan(find('Back').x)
    expect(doc.edges.find(e => e.toNode === right.id)).toMatchObject({
      fromNode: done.id, fromSide: 'right', toSide: 'left', dash: 'dashed', toEnd: 'none',
    })
    expect(readCanvas(doc, '项目/主页.md')).toEqual(doc)
  })

  it.each([
    ['state A {\n [*] --> B', 1],
    ['[*] --> A\nnote right of A\n没写完', 2],
    ['[*] --> A\nnote right of Missing : 不存在', 2],
  ] as const)('PlantUML 状态和注释出错时标明所在行 #%#', (source, no) => {
    expect(() => parseDiagram('plantuml', source)).toThrow('第 ' + no + ' 行')
  })

  it('单独状态、冒号说明和选择节点都是可改名的原生形状', () => {
    const doc = parseDiagram('mermaid', `stateDiagram-v2
      direction LR
      [*] --> Pending
      Pending : 待确认
      state decision <<choice>>
      Pending --> decision
      decision --> Published : 通过
      decision --> Pending : 拒绝
      Published --> [*]
      Canceled`)
    expect(doc.nodes.map(nodeText)).toEqual(['开始', '待确认', 'decision', 'Published', '结束', 'Canceled'])
    expect(doc.nodes[1].shape).toBe('round')
    expect(doc.nodes[2].shape).toBe('diamond')
    expect(doc.nodes[2].x).toBeGreaterThan(doc.nodes[1].x)
    expect(doc.edges[3]).toMatchObject({ toNode: doc.nodes[1].id, label: '拒绝', line: 'elbow' })
    expect(readCanvas(doc, '项目/主页.md')).toEqual(doc)
  })

  it('复合状态保留内部状态和流转，外部连线吸附到包含它们的分区', () => {
    const doc = parseDiagram('mermaid', `stateDiagram-v2
      [*] --> Active
      Active: 工作中
      state Active {
        direction LR
        [*] --> 编辑
        编辑 --> 审核 : 提交
        审核 --> 编辑 : 修改
        审核 --> [*]
      }
      Active --> [*]`)
    const frame = doc.nodes.find(n => n.shape === 'frame')!
    expect(nodeText(frame)).toBe('工作中')
    for (const node of doc.nodes.filter(n => ['编辑', '审核'].includes(nodeText(n)))) {
      expect(node.x).toBeGreaterThan(frame.x)
      expect(node.y).toBeGreaterThan(frame.y)
      expect(node.x + node.width).toBeLessThan(frame.x + frame.width)
      expect(node.y + node.height).toBeLessThan(frame.y + frame.height)
    }
    expect(doc.edges.some(e => e.label === '提交')).toBe(true)
    expect(doc.edges.find(e => e.label === '修改')!.control!.y).toBeLessThan(frame.y + frame.height)
    expect(doc.edges.filter(e => [e.fromNode, e.toNode].includes(frame.id))).toHaveLength(2)
    expect(readCanvas(doc, '项目/主页.md')).toEqual(doc)
  })

  it('支持纯文本 front matter 标题，其他配置与未闭合状态按原始行号定位', () => {
    const doc = parseDiagram('mermaid', '---\ntitle: 组件状态\n---\nstateDiagram\n [*] --> 运行')
    expect(doc.nodes.map(nodeText)).toContain('组件状态')
    expect(() => parseDiagram('mermaid', '---\ntitle: 测试\nconfig: dark\n---\ngraph TD\nA-->B')).toThrow('第 3 行')
    expect(() => parseDiagram('mermaid', 'stateDiagram\n state A {\n   [*] --> B')).toThrow('第 2 行')
  })
})
