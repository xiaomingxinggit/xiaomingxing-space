import { describe, expect, it } from 'vitest'
import { readCanvas } from '../shared/canvas-format'
import { center, nodeText } from '../src/canvas/boardModel'
import { classicDiagram } from '../src/canvas/codeDiagramClassic'
import { hasDiagramStyle, parseDiagram } from '../src/canvas/codeDiagramParser'
import { edgeGeometry, edgeTips } from '../src/canvas/drawing'

describe('代码图中的线端与配色', () => {
  it.each([
    ['o--', 'hollowDiamond', 'none', 'solid'],
    ['--o', 'none', 'hollowDiamond', 'solid'],
    ['*--', 'diamond', 'none', 'solid'],
    ['--*', 'none', 'diamond', 'solid'],
    ['<|--', 'hollowArrow', 'none', 'solid'],
    ['--|>', 'none', 'hollowArrow', 'solid'],
    ['<|..', 'hollowArrow', 'none', 'dashed'],
    ['..|>', 'none', 'hollowArrow', 'dashed'],
    ['..>', 'none', 'arrow', 'dashed'],
    ['<..', 'arrow', 'none', 'dashed'],
  ])('类图 %s 区分聚合、组合、泛化与普通依赖，端点放在对应的类旁', (op, fromEnd, toEnd, dash) => {
    for (const kind of ['mermaid', 'plantuml'] as const) {
      const doc = parseDiagram(kind, (kind === 'mermaid' ? 'classDiagram\n' : 'class A\nclass B\n') + 'A ' + op + ' B')
      const [a, b] = doc.nodes, edge = doc.edges[0]
      expect(edge).toMatchObject({ fromEnd, toEnd, dash, fromNode: a.id, toNode: b.id })
      const [tip] = edgeTips(edge, edgeGeometry(edge, a, b).points)
      expect(tip.filled).toBe(!(fromEnd + toEnd).includes('hollow'))
      expect(tip.y).toBe(fromEnd === 'none' ? b.y : a.y + a.height)
      expect(readCanvas(doc, '项目/主页.md')).toEqual(doc)
    }
  })

  it.each([
    ['mermaid', 'sequenceDiagram\nactor A as 用户\nA-)B: 查询\nB--)A: 完成'],
    ['plantuml', '@startuml\nactor "用户" as A\nA ->> B : 查询\nB -->> A : 完成\n@enduml'],
  ] as const)('%s 的执行者图标和名称成组，异步消息是开口箭头，生命线从标题下方出发', (kind, source) => {
    const doc = parseDiagram(kind, source)
    const actor = doc.nodes.find(n => n.shape === 'actor')!
    const name = doc.nodes.find(n => nodeText(n) === '用户')!
    expect(actor.group).toBeTruthy()
    expect(actor.group).toBe(name.group)
    expect(name.y).toBeGreaterThanOrEqual(actor.y + actor.height)
    expect(center(name).x).toBe(center(actor).x)
    expect(doc.edges.find(e => e.fromNode === name.id)).toMatchObject({ toEnd: 'none', dash: 'dashed' })
    expect(doc.edges.filter(e => e.label)).toMatchObject([
      { label: '查询', toEnd: 'openArrow', dash: 'solid' }, { label: '完成', toEnd: 'openArrow', dash: 'dashed' },
    ])
    expect(readCanvas(doc, '项目/主页.md')).toEqual(doc)
  })

  it('保留显式颜色设置，即使与默认颜色相同，记录不写入画板文件', () => {
    const doc = parseDiagram('mermaid', 'flowchart TD\n A --> B\n style A fill:#EDF3FF,stroke:#a3d,stroke-width:0px\n style B color:#112233\n A[重命名]')
    const [a, b] = doc.nodes
    expect(a).toMatchObject({ fill: '#EDF3FF', color: '#aa33dd', stroke: 0 })
    expect(hasDiagramStyle(a, 'fill')).toBe(true)
    expect(hasDiagramStyle(a, 'color')).toBe(true)
    expect(hasDiagramStyle(a, 'stroke')).toBe(true)
    expect(hasDiagramStyle(a, 'ink')).toBe(false)
    expect(hasDiagramStyle(b, 'fill')).toBe(false)
    expect(hasDiagramStyle(b, 'ink')).toBe(true)
    const saved = readCanvas(JSON.parse(JSON.stringify(doc)), '项目/主页.md')
    expect(saved).toEqual(doc)
    expect(hasDiagramStyle(saved.nodes[0], 'fill')).toBe(false)
  })

  it('流程图样式类支持后置声明、批量分配和内联覆盖，节点改名后仍然保留', () => {
    const doc = parseDiagram('mermaid', `flowchart LR
      A[接收]:::重点 --> B{核对} --> C & D
      style C fill:#eee,stroke-width:0px
      class B, C 重点
      classDef default fill:#fff
      classDef 重点,普通 fill:#fed,stroke:#012345,stroke-width:3px,stroke-dasharray: 5 3
      classDef 重点 color:#123
      C[发布]`)
    for (const view of [doc, classicDiagram(doc, 'mermaid')]) {
      expect(view.nodes).toMatchObject([
        { fill: '#ffeedd', color: '#012345', stroke: 3, dash: 'dashed', ink: '#112233' },
        { fill: '#ffeedd', color: '#012345', shape: 'diamond' },
        { fill: '#eeeeee', color: '#012345', text: '发布', stroke: 0 },
        { fill: '#ffffff' },
      ])
      expect(readCanvas(JSON.parse(JSON.stringify(view)), '项目/主页.md')).toEqual(view)
    }
  })

  it('linkStyle 按并列连线的展开顺序编号，保留默认和局部线型及文字色', () => {
    const doc = parseDiagram('mermaid', `flowchart TD
      A -->|分发| B & C --> D
      linkStyle 0, 2 stroke:#647B9D,stroke-width:2px,stroke-dasharray:1 4
      linkStyle default stroke:#a2f,stroke-width:4px,color:#321`)
    for (const view of [doc, classicDiagram(doc, 'mermaid')]) {
      expect(view.edges).toMatchObject([
        { label: '分发', color: '#647B9D', stroke: 2, dash: 'dotted', ink: '#332211' },
        { label: '分发', color: '#aa22ff', stroke: 4, dash: 'solid' },
        { color: '#647B9D', stroke: 2, dash: 'dotted' },
        { color: '#aa22ff', stroke: 4, dash: 'solid' },
      ])
      expect(readCanvas(view, '项目/主页.md')).toEqual(view)
    }
  })

  it('流程图的新式形状声明保留引号里的标点、换行与样式类，继续复用已有节点', () => {
    const doc = parseDiagram('mermaid', `flowchart LR
      A@{ shape: doc, label: "清单, {草稿}; 修订<br/>第二行" }:::草稿 --> B
      B@{label: 确认, shape: diamond} --> C@{ shape: cyl, label: "归档" }
      B --> D@{ shape: delay }
      classDef 草稿 stroke:#678`)
    expect(doc.nodes).toMatchObject([
      { shape: 'document', color: '#667788', text: '清单, {草稿}; 修订\n第二行' },
      { shape: 'diamond', text: '确认' }, { shape: 'cylinder', text: '归档' }, { shape: 'delay', text: 'D' },
    ])
    expect(doc.edges.map(e => e.fromNode)).toEqual([doc.nodes[0].id, doc.nodes[1].id, doc.nodes[1].id])
    expect(readCanvas(doc, '项目/主页.md')).toEqual(doc)
  })

  it('流程图中双向粗线、加长箭头、圆头和叉号保留端点和虚线', () => {
    const doc = parseDiagram('mermaid', 'graph TD\n A <==> B ---->|调用| C x--x D --x E o--o F <-..-> G')
    expect(doc.edges).toMatchObject([
      { fromEnd: 'arrow', toEnd: 'arrow', stroke: 4 },
      { fromEnd: 'none', toEnd: 'arrow', label: '调用' },
      { fromEnd: 'cross', toEnd: 'cross' }, { fromEnd: 'none', toEnd: 'cross' },
      { fromEnd: 'circle', toEnd: 'circle' },
      { fromEnd: 'arrow', toEnd: 'arrow', dash: 'dashed' },
    ])
    expect(readCanvas(doc, '项目/主页.md')).toEqual(doc)
  })

  it('先引用再声明的纯文本流程节点保持透明，切换样式不会变回普通图形背景', () => {
    const doc = parseDiagram('mermaid', 'graph LR\nA-->B\nB@{ shape: text, label: 说明 }')
    expect(doc.nodes[1]).toMatchObject({ shape: 'text', text: '说明', fill: 'transparent' })
    expect(classicDiagram(doc, 'mermaid').nodes[1].fill).toBe('transparent')
  })

  it.each([
    ['A:::missing --> B', 2],
    ['A --> B\nclass C 好\nclassDef 好 fill:#fff', 3],
    ['A --> B\nclassDef 样式 fill:url(bad)', 3],
    ['A --> B\nclassDef 样式 stroke-dasharray:3 4,background:red', 3],
    ['A --> B\nlinkStyle 1 stroke:#ff0', 3],
    ['A --> B\nlinkStyle default stroke-width:0px', 3],
    ['A --> B\nlinkStyle 0 color:expression(bad)', 3],
    ['A@{ shape: file, label: "未知" }', 2],
    ['A@{ shape: doc, shape: cyl }', 2],
    ['A@{ shape: rect, img: "local.svg" }', 2],
    ['A@{ shape: rect, label: "未结束 }', 2],
  ] as const)('无效的样式引用、连线索引和非白名单属性指出原始行号 #%#', (source, no) => {
    expect(() => parseDiagram('mermaid', 'graph TD\n' + source)).toThrow('第 ' + no + ' 行')
  })

  it.each([
    'pie title 工作\n"创作" : 5',
    'gantt\n title 工作\n 创作 :2026-01-01, 2d',
  ])('透明标题和图例未强制指定文字色，能随画板主题切换 #%#', source => {
    const doc = parseDiagram('mermaid', source)
    const plain = doc.nodes.filter(n => n.shape === 'text' && n.fill === 'transparent')
    expect(plain.some(n => nodeText(n).includes('创作'))).toBe(true)
    expect(plain.every(n => n.ink === undefined)).toBe(true)
  })

  it.each([
    'flowchart LR\n subgraph 订单\n A-->B\n end',
    'stateDiagram\n state 订单 {\n state 提交 {\n A-->B\n }\n }',
    'sequenceDiagram\n alt 订单\n A->>B:完成\n end',
  ])('透明分区的标题跟随画板的明暗模式 #%#', source => {
    const doc = parseDiagram('mermaid', source)
    const frames = doc.nodes.filter(n => n.shape === 'frame')
    expect(frames.map(nodeText)).toEqual(expect.arrayContaining([expect.stringContaining('订单')]))
    for (const frame of frames) expect(frame.ink).toBeUndefined()
  })
})
