import { describe, expect, it } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { readCanvas } from '../shared/canvas-format'
import { parseDiagram } from '../src/canvas/codeDiagramParser'
import { nodeText } from '../src/canvas/boardModel'
import { showDocument } from '../src/canvas/boardCommands'

describe('本机文本绘图', () => {
  it.each(['mermaid', 'plantuml'] as const)('%s 对话框首屏提供本机示例和真实图元预览', async kind => {
    const { CodeDiagram, examples } = await import('../src/canvas/CodeDiagram')
    const html = renderToStaticMarkup(createElement(CodeDiagram, { kind, close: () => {}, insert: () => {} }))
    expect(html).toContain(kind === 'mermaid' ? 'Mermaid 绘图' : 'PlantUML 绘图')
    expect(html).toContain('<textarea')
    expect(html).toContain('data-node=')
    expect(html).toContain('插入画板')
    for (const example of examples[kind]) {
      expect(html).toContain(example.title)
      const doc = parseDiagram(kind, example.code)
      expect(readCanvas(JSON.parse(JSON.stringify(doc)), '项目/主页.md')).toEqual(doc)
      expect(doc.nodes.some(n => n.shape !== 'anchor')).toBe(true)
      expect(doc.edges.length).toBeGreaterThan(0)
    }
  })

  it('为中文节点分配可保存的标识，复用已定义节点并保留分支文字', () => {
    const doc = parseDiagram('mermaid', `flowchart TD
      起点([开始]) --> 审核{通过？}
      审核 -->|是| 完成[(归档)]
      审核 -- 否 --> 修改[补充资料] -.-> 审核`)
    expect(readCanvas(JSON.parse(JSON.stringify(doc)), '项目/示例/项目主页.md')).toEqual(doc)
    expect(doc.nodes).toMatchObject([
      { shape: 'capsule', text: '开始' }, { shape: 'diamond', text: '通过？' },
      { shape: 'cylinder', text: '归档' }, { shape: 'rect', text: '补充资料' },
    ])
    expect(doc.edges).toMatchObject([
      { fromSide: 'bottom', toSide: 'top' },
      { fromNode: doc.nodes[1].id, label: '是' }, { fromNode: doc.nodes[1].id, label: '否' },
      { toNode: doc.nodes[1].id, dash: 'dashed' },
    ])
    expect(doc.nodes[1].y).toBeGreaterThan(doc.nodes[0].y + doc.nodes[0].height)
    expect(doc.nodes[2].x + doc.nodes[2].width).toBeLessThan(doc.nodes[3].x)
  })

  it.each([
    ['mermaid', 'mindmap\n  root((旅行))\n    行前\n      交通\n      住宿\n    途中'],
    ['plantuml', '@startmindmap\n* 旅行\n** 行前\n*** 交通\n*** 住宿\n** 途中\n@endmindmap'],
  ] as const)('将 %s 导图转成可折叠的原生分支', (kind, code) => {
    const doc = parseDiagram(kind, code)
    expect(doc.nodes.map(nodeText)).toEqual(['旅行', '行前', '交通', '住宿', '途中'])
    expect(doc.nodes.every(n => n.shape === 'mind')).toBe(true)
    expect(doc.edges).toHaveLength(4)
    doc.nodes[1].collapsed = true
    expect(showDocument(doc).nodes.map(nodeText)).toEqual(['旅行', '行前', '途中'])
    expect(readCanvas(doc, '项目/主页.md')).toEqual(doc)
  })

  it('活动图在条件分支后汇合，循环回到判断节点，保留出口文字', () => {
    const doc = parseDiagram('plantuml', `@startuml
      start
      :领取任务;
      if (需要审批？) then (是)
        :申请审批;
      else (否)
        :自查;
      endif
      while (有问题？) is (有)
        :修改;
      endwhile (通过)
      stop
      @enduml`)
    expect(readCanvas(doc, '项目/主页.md')).toEqual(doc)
    expect(doc.nodes.filter(n => n.shape === 'diamond').map(nodeText)).toEqual(['需要审批？', '有问题？'])
    const name = (id: string) => nodeText(doc.nodes.find(n => n.id === id)!)
    expect(doc.edges.map(e => [name(e.fromNode), name(e.toNode), e.label])).toEqual([
      ['开始', '领取任务', undefined], ['领取任务', '需要审批？', undefined],
      ['需要审批？', '申请审批', '是'], ['需要审批？', '自查', '否'],
      ['申请审批', '有问题？', undefined], ['自查', '有问题？', undefined],
      ['有问题？', '修改', '有'], ['修改', '有问题？', undefined], ['有问题？', '结束', '通过'],
    ])
  })

  it('不把提前结束的分支连回后续步骤，支持省略 else 和嵌套判断', () => {
    const doc = parseDiagram('plantuml', 'start\nif (A) then (是)\nif (B) then (是)\nstop\nendif\nendif\n:继续;\nstop')
    const task = doc.nodes.find(n => nodeText(n) === '继续')!
    expect(doc.edges.filter(e => e.toNode === task.id).map(e => e.label)).toEqual(['否', '否'])
    expect(doc.nodes.filter(n => nodeText(n) === '结束')).toHaveLength(2)
  })

  it.each([
    ['LR', 'x', 1], ['RL', 'x', -1], ['BT', 'y', -1], ['TB', 'y', 1],
  ] as const)('支持 graph %s 方向、并列、分号、注释和不同箭头', (direction, axis, sign) => {
    const doc = parseDiagram('mermaid', 'graph ' + direction + '; A["a;b"] & B((乙)) ==> C; C --- D %% 注释')
    expect(doc.nodes).toMatchObject([{ text: 'a;b' }, { shape: 'ellipse' }, { text: 'C' }, { text: 'D' }])
    expect((doc.nodes[2][axis] - doc.nodes[0][axis]) * sign).toBeGreaterThan(0)
    expect(doc.edges).toMatchObject([{ stroke: 4 }, { stroke: 4 }, { toEnd: 'none' }])
  })

  it.each([
    ['mermaid', `sequenceDiagram
      actor A as 小林
      participant S as 服务
      autonumber
      A->>+S: 查询
      Note over A,S: 正在处理
      S->>S: 查索引
      S-->>-A: 结果`],
    ['plantuml', `@startuml
      actor "小林" as A
      participant "服务" as S
      autonumber
      A -> S : 查询
      activate S
      note over A, S : 正在处理
      S -> S : 查索引
      S --> A : 结果
      deactivate S
      @enduml`],
  ] as const)('按时间顺序放置 %s 时序消息、返回、自调用与注释', (kind, code) => {
    const doc = parseDiagram(kind, code)
    expect(readCanvas(doc, '项目/主页.md')).toEqual(doc)
    expect(doc.nodes.map(nodeText)).toEqual(expect.arrayContaining(['小林', '服务', '正在处理']))
    const messages = doc.edges.filter(e => e.label)
    expect(messages).toMatchObject([
      { label: '1. 查询' }, { label: '2. 查索引', line: 'elbow' }, { label: '3. 结果', dash: 'dashed' },
    ])
    const starts = messages.map(e => doc.nodes.find(n => n.id === e.fromNode)!)
    expect(starts[0].x).toBeLessThan(starts[2].x)
    expect(starts[0].y).toBeLessThan(starts[1].y)
    expect(starts[1].y).toBeLessThan(starts[2].y)
  })

  it('时序图隐式建立参与者和可编辑的条件分组', () => {
    const doc = parseDiagram('mermaid', `sequenceDiagram
      客户->>客服: 有货吗？
      alt 有货
        客服-->>客户: 直接购买
      else 缺货
        客服-->>客户: 等到货通知
      end`)
    expect(doc.nodes.filter(n => n.shape === 'frame').map(nodeText)).toEqual(['alt 有货', 'else 缺货'])
    expect(doc.edges.filter(e => e.label).map(e => e.label)).toEqual(['有货吗？', '直接购买', '等到货通知'])
  })

  it.each([
    ['plantuml', `@startuml
      class Order {
        + id: int
        + pay()
      }
      class Line
      Order "1" *-- "*" Line : 包含
      Entity <|-- Order
      @enduml`],
    ['mermaid', `classDiagram
      class Order {
        + id: int
        + pay()
      }
      class Line
      Order "1" *-- "*" Line : 包含
      Entity <|-- Order`],
  ] as const)('保留 %s 类成员、关系基数与继承方向', (kind, code) => {
    const doc = parseDiagram(kind, code)
    expect(readCanvas(doc, '项目/主页.md')).toEqual(doc)
    expect(doc.nodes).toMatchObject([
      { shape: 'table', text: 'Order\n+ id: int\n+ pay()', rows: 3, cols: 1 },
      { text: 'Line' }, { text: 'Entity' },
    ])
    expect(doc.edges).toMatchObject([
      { fromEnd: 'diamond', toEnd: 'none', label: '1 · 包含 · *' },
      { fromEnd: 'hollowArrow', toEnd: 'none', fromNode: doc.nodes[2].id, toNode: doc.nodes[0].id },
    ])
  })

  it('PlantUML 用例支持别名、系统边界、匿名用例和依赖虚线', () => {
    const doc = parseDiagram('plantuml', `@startuml
      left to right direction
      actor "新用户" as U
      rectangle "会员系统" {
        usecase "注册" as SignUp
        usecase "验证手机" as Verify
      }
      U --> SignUp
      SignUp ..> Verify : <<include>>
      :管理员: --> (查询账户)
      @enduml`)
    expect(readCanvas(doc, '项目/主页.md')).toEqual(doc)
    expect(doc.nodes.filter(n => n.shape === 'ellipse').map(nodeText)).toEqual(['注册', '验证手机', '查询账户'])
    expect(doc.nodes.find(n => n.shape === 'frame')).toMatchObject({ text: '会员系统' })
    expect(doc.nodes[0].x).toBeLessThan(doc.nodes[1].x)
    expect(doc.edges[1]).toMatchObject({ dash: 'dashed', label: '<<include>>' })
  })

  it('Mermaid 子图保留标题，图外的节点不加入分区', () => {
    const doc = parseDiagram('mermaid', 'graph LR\n A\n subgraph web [前端]\n B-->C\n end\n A-->B')
    const frame = doc.nodes.find(n => n.shape === 'frame')!
    expect(frame).toMatchObject({ text: '前端' })
    expect(frame.x).toBeGreaterThan(doc.nodes[0].x + doc.nodes[0].width)
    expect(frame.x).toBeLessThan(doc.nodes[1].x)
    expect(frame.x + frame.width).toBeGreaterThan(doc.nodes[2].x + doc.nodes[2].width)
  })

  it('状态图为起点与终点分别生成节点并保留状态别名', () => {
    const doc = parseDiagram('mermaid', 'stateDiagram-v2\n state "等待" as Idle\n [*] --> Idle\n Idle --> Done : 完成\n Done --> [*]')
    expect(doc.nodes.map(nodeText)).toEqual(['等待', '开始', 'Done', '结束'])
    expect(doc.edges[1].label).toBe('完成')
    expect(doc.nodes[1].y).toBeLessThan(doc.nodes[3].y)
  })

  it.each([
    ['mermaid', '\x60\x60\x60mermaid\nsequenceDiagram\n title 查询订单\nU->>S: 查询\n\x60\x60\x60'],
    ['plantuml', "@startuml 订单图\ntitle 查询订单\nactor U\nU -> S : 查询\n@enduml"],
  ] as const)('%s 图标题独立可编辑并置于图形上方', (kind, source) => {
    const doc = parseDiagram(kind, source)
    const title = doc.nodes.find(n => n.shape === 'text' && !n.group)!
    expect(nodeText(title)).toBe('查询订单')
    expect(doc.nodes.filter(n => n !== title).every(n => title.y + title.height < n.y)).toBe(true)
    expect(readCanvas(doc, '项目/主页.md')).toEqual(doc)
  })

  it('支持 PlantUML 简写参与者连接匿名用例、类继承和接口实现', () => {
    const use = parseDiagram('plantuml', ':客户: -> (下单)')
    expect(use.nodes).toMatchObject([{ shape: 'actor' }, { shape: 'ellipse', text: '下单' }, { shape: 'text', text: '客户' }])
    expect(use.nodes[0].group).toBe(use.nodes[2].group)
    const doc = parseDiagram('plantuml', 'interface Buyer\nclass Customer extends Person implements Buyer {\n  +buy()\n}')
    expect(doc.nodes).toMatchObject([{ text: '«interface» Buyer' }, { text: 'Customer\n+buy()' }, { text: 'Person' }])
    expect(doc.edges).toMatchObject([
      { fromNode: doc.nodes[2].id, toNode: doc.nodes[1].id, fromEnd: 'hollowArrow', toEnd: 'none', dash: 'solid' },
      { fromNode: doc.nodes[0].id, toNode: doc.nodes[1].id, fromEnd: 'hollowArrow', toEnd: 'none', dash: 'dashed' },
    ])
  })

  it('常用流程图形与内联填色只写入经过解析的画板颜色', () => {
    const doc = parseDiagram('mermaid', 'flowchart LR\nA[/手动输入\\] --> B[[统计]] --> C((完成))\nstyle B fill:#fff,stroke:#4285FA,color:#112233,stroke-width:3px')
    expect(doc.nodes).toMatchObject([
      { shape: 'trapezoid' },
      { shape: 'process', fill: '#ffffff', color: '#4285FA', ink: '#112233', stroke: 3 },
      { shape: 'ellipse' },
    ])
    expect(readCanvas(doc, '项目/主页.md')).toEqual(doc)
  })

  it.each([
    ['plantuml', 'class Event {\n  + data: String\n}'],
    ['mermaid', 'classDiagram\nclass Event {\n  + data: String\n}'],
  ] as const)('%s 的普通字段名不作为外部资源处理', (kind, code) => {
    expect(nodeText(parseDiagram(kind, code).nodes[0])).toBe('Event\n+ data: String')
  })

  it.each([
    ['mermaid', '', 1],
    ['plantuml', 'class "甲\t乙" as Foo {\n +field\n}', 1],
    ['mermaid', 'graph TD\nA[外部]\nstyle A fill:url(x)', 3],
    ['mermaid', 'graph TD\nA[javascript:alert(1)]', 2],
    ['plantuml', '@startuml\nclass A { !include secret }\n@enduml', 2],
    ['mermaid', 'graph TD\nA[长标签' + '\\n'.repeat(450) + ']', 2],
    ['plantuml', 'class User {\n  + name\n}\nclass User', 4],
    ['mermaid', 'sequenceDiagram\n' + Array.from({ length: 50 }, (_, i) => 'participant P' + i).join('\n')
      + '\nalt 分组\n P1->>P2: 发送\nend', 52],
    ['mermaid', 'classDiagram\nclass Order {\n+ id: int', 2],
    ['mermaid', 'graph TD\nsubgraph 前端\nA-->B', 2],
    ['plantuml', '@startuml\nclass Foo\nskinparam classBackgroundColor blue\n@enduml', 3],
    ['mermaid', 'sequenceDiagram\nA->>B: 你好\nunknown message', 3],
    ['mermaid', 'sequenceDiagram\nloop 等待\nA->>B: 结果', 2],
    ['plantuml', 'A -> B : 问候\ndeactivate B', 2],
    ['mermaid', 'mindmap\n root((主题))\n 新主题', 3],
    ['mermaid', 'mindmap\n root((主题))\n    计划\n  甲', 4],
    ['plantuml', '@startmindmap\n* 主题\n*** 跳级\n@endmindmap', 3],
    ['plantuml', 'start\nif (审核) then (是)\n:处理;\nstop', 2],
    ['plantuml', 'start\nelse (是)', 2],
    ['plantuml', 'start\n:忘记分号\nstop', 2],
    ['mermaid', 'graph TD\n\n  %% 注释\n A -->', 4],
    ['mermaid', 'flowchart TD\n A[未闭合', 2],
    ['mermaid', 'graph LR\n A --> B\n click A callback', 3],
    ['mermaid', 'flowchart LR; A --> B; style A fill:red', 1],
    ['mermaid', '%%{init: {"theme": "dark"}}%%\ngraph TD\nA-->B', 1],
    ['mermaid', 'graph TD\n A[<script>alert(1)</script>]', 2],
    ['mermaid', 'graph TD\n A[<img src="https://example.org"/>]', 2],
    ['mermaid', 'graph TD\n' + 'x'.repeat(3000), 2],
    ['mermaid', 'graph TD\n' + Array.from({ length: 50 }, (_, i) => 'n' + i).join(' & ') + ' --> '
      + Array.from({ length: 50 }, (_, i) => 'm' + i).join(' & '), 2],
    ['plantuml', '@startuml\n!includeurl https://example.org/a\n@enduml', 2],
    ['plantuml', '@startuml\nclass A {\n!define X 1\n}\n@enduml', 3],
    ['plantuml', "@startuml\n' 注释\n !include local.puml\n@enduml", 3],
    ['plantuml', '@startuml\n Alice -> Bob : %getenv("HOME")\n@enduml', 2],
    ['plantuml', '@startuml\n Alice -> Bob : hi', 1],
    ['plantuml', '@startuml\n class A\n@enduml\n bb', 4],
  ] as const)('拒绝不完整、不支持、外部或超限内容并保留行号 #%#', (kind, code, line) => {
    expect(() => parseDiagram(kind, code)).toThrow('第 ' + line + ' 行')
  })
})
