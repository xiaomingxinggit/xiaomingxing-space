import { describe, expect, it } from 'vitest'
import { readCanvas } from '../shared/canvas-format'
import { nodeText, tableCells } from '../src/canvas/boardModel'
import { classicDiagram } from '../src/canvas/codeDiagramClassic'
import { parseDiagram } from '../src/canvas/codeDiagramParser'

describe('离线 ER 关系', () => {
  it('关系行可以同时设置两端别名，后续按编号补充属性不覆盖显示名称', () => {
    const doc = parseDiagram('mermaid', 'erDiagram\n u["团队成员"] ||--o{ job[任务] : 负责\n u { int id PK }\n job { int uid FK }')
    expect(doc.nodes.map(nodeText)).toEqual(['团队成员\nint id PK', '任务\nint uid FK'])
    expect(doc.edges[0]).toMatchObject({ fromEnd: 'one', toEnd: 'zeroOrMany', label: '负责' })
    expect(readCanvas(doc, '项目/主页.md')).toEqual(doc)
  })

  it('Mermaid 的关系先于实体声明时沿用原节点，别名、字段、键和注释保留在可编辑表中', () => {
    const doc = parseDiagram('mermaid', `erDiagram
      direction LR
      u ||--o{ jobs : "分派给"
      u["团队成员"] {
        int id PK
        string name UK "显示名称"
      }
      jobs[工作] {
        uuid id PK
        int memberId PK, FK
        string[] tags
      }`)
    expect(doc.nodes).toHaveLength(2)
    expect(tableCells(doc.nodes[0])).toEqual([['团队成员'], ['int id PK'], ['string name UK "显示名称"']])
    expect(tableCells(doc.nodes[1])).toEqual([['工作'], ['uuid id PK'], ['int memberId PK, FK'], ['string[] tags']])
    expect(doc.edges[0]).toMatchObject({ fromNode: doc.nodes[0].id, toNode: doc.nodes[1].id,
      fromEnd: 'one', toEnd: 'zeroOrMany', label: '分派给', dash: 'solid' })
    expect(doc.nodes[1].x).toBeGreaterThan(doc.nodes[0].x + doc.nodes[0].width)
    expect(readCanvas(doc, '项目/主页.md')).toEqual(doc)
  })

  it('PlantUML 的实体约束、分隔符与中文名称不产生多余节点', () => {
    const doc = parseDiagram('plantuml', `@startuml
      entity "房间" as Room {
        * id : int <<PK>>
        --
        * floor : int
      }
      entity Rental {
        * id : int
        room : int <<FK>>
      }
      Rental }o..|| Room
      @enduml`)
    expect(doc.nodes).toHaveLength(2)
    expect(tableCells(doc.nodes[0])).toEqual([['房间'], ['* id : int <<PK>>'], ['* floor : int']])
    expect(doc.edges[0]).toMatchObject({ fromNode: doc.nodes[1].id, toNode: doc.nodes[0].id,
      fromEnd: 'zeroOrMany', toEnd: 'one', dash: 'dashed' })
    expect(readCanvas(doc, '项目/主页.md')).toEqual(doc)
  })

  it.each([
    ['|o--|{', 'zeroOrOne', 'oneOrMany', 'solid'],
    ['}|..o|', 'oneOrMany', 'zeroOrOne', 'dashed'],
    ['}o..||', 'zeroOrMany', 'one', 'dashed'],
    ['1 to zero or many', 'one', 'zeroOrMany', 'solid'],
    ['0+ optionally to 1+', 'zeroOrMany', 'oneOrMany', 'dashed'],
  ])('%s 保留两端关系标记与线型', (rel, fromEnd, toEnd, dash) => {
    const doc = parseDiagram('mermaid', 'erDiagram\n "活动 A" ' + rel + ' 活动B : 前置')
    expect(doc.edges[0]).toMatchObject({ fromEnd, toEnd, dash, label: '前置' })
  })

  it.each([
    ['erDiagram\n A ||--o{ B', 2],
    ['erDiagram\n A |-- B : 依赖', 2],
    ['erDiagram\n A {\n name\n }', 3],
    ['erDiagram\n A {\n string name\n', 2],
    ['erDiagram\n A {\n' + ' int id\n'.repeat(24) + '}', 26],
    ['erDiagram\n A {\n string name "https://example.org"\n }', 3],
  ] as const)('拒绝非法关系、属性、外部地址与越界表格 #%#', (source, no) => {
    expect(() => parseDiagram('mermaid', source)).toThrow('第 ' + no + ' 行')
  })
})

describe('可编辑的类与组件声明', () => {
  it('类成员与其他图种的关键字同名时保留字段和方法', () => {
    const doc = parseDiagram('plantuml', 'class Job {\n state : String\n activate()\n participant : User\n}')
    expect(tableCells(doc.nodes[0])).toEqual([['Job'], ['state : String'], ['activate()'], ['participant : User']])
  })

  it('组件注释随目标保留在分区内，可继续单独编辑', () => {
    const doc = parseDiagram('plantuml', `package 服务 {
      component "索引" as Search
      note right of Search
        本地存储
        可重建
      end note
    }`)
    const [component, note] = doc.nodes
    const frame = doc.nodes.find(n => n.shape === 'frame')!
    expect(nodeText(note)).toBe('本地存储\n可重建')
    expect(note.x).toBeGreaterThan(component.x + component.width)
    expect(note.x + note.width).toBeLessThan(frame.x + frame.width)
    expect(doc.edges[0]).toMatchObject({ fromNode: component.id, toNode: note.id, toEnd: 'none' })
    expect(readCanvas(doc, '项目/主页.md')).toEqual(doc)
  })

  it('PlantUML 泛型实现关系复用声明，成员修饰符映射到表格样式，注解和填色保留', () => {
    const doc = parseDiagram('plantuml', `@startuml
      interface Store<K, V> {
        {abstract} + get(key: K): V
      }
      class Memory implements Store<String, User> {
        {static} + count: int
        --
        + get(key: String): User
      }
      component "网关" as API <<service>> #fca
      API ..> Memory : 读取
      @enduml`)
    expect(doc.nodes).toHaveLength(3)
    const [store, memory, api] = doc.nodes
    expect(tableCells(store)).toEqual([['«interface» Store<K, V>'], ['+ get(key: K): V']])
    expect(store.cellStyles?.['1,0']).toMatchObject({ italic: true })
    expect(tableCells(memory)).toEqual([['Memory'], ['+ count: int'], ['+ get(key: String): User']])
    expect(memory.cellStyles?.['1,0']).toMatchObject({ bold: true, underline: true })
    expect(api).toMatchObject({ shape: 'component', text: '«service» 网关', fill: '#ffccaa' })
    expect(classicDiagram(doc, 'plantuml').nodes[2].fill).toBe('#ffccaa')
    expect(doc.edges).toMatchObject([
      { fromNode: store.id, toNode: memory.id, fromEnd: 'hollowArrow', dash: 'dashed' },
      { fromNode: api.id, toNode: memory.id, label: '读取' },
    ])
    expect(readCanvas(doc, '项目/主页.md')).toEqual(doc)
  })

  it('Mermaid 泛型类和类体内外的注解只占表头，不生成多余成员或端点', () => {
    const doc = parseDiagram('mermaid', `classDiagram
      class Repository~T~ {
        <<interface>>
        +find(id) T
      }
      class Status {
        OPEN
        CLOSED
      }
      <<enumeration>> Status
      Repository~T~ ..> Status`)
    expect(doc.nodes).toHaveLength(2)
    expect(tableCells(doc.nodes[0])).toEqual([['«interface» Repository<T>'], ['+find(id) T']])
    expect(tableCells(doc.nodes[1])).toEqual([['«enumeration» Status'], ['OPEN'], ['CLOSED']])
    expect(doc.edges[0]).toMatchObject({ fromNode: doc.nodes[0].id, toNode: doc.nodes[1].id })
    expect(readCanvas(doc, '项目/主页.md')).toEqual(doc)
  })

  it.each([
    ['class A #fffx', 1],
    ['class A {\n {unknown} field\n}', 2],
    ['class A {\n {static}\n}', 2],
    ['class A <<service>> #url(file)', 1],
    ['class A\n<<interface>> Missing', 2],
  ] as const)('类声明拒绝未知属性、非法色值和未声明的注解目标 #%#', (code, no) => {
    expect(() => parseDiagram('plantuml', code)).toThrow('第 ' + no + ' 行')
  })
})

describe('PlantUML 组件与流程', () => {
  it('分区内的并行活动各自起步，未终止的分支通过同步条汇合，分区外继续连线', () => {
    const doc = parseDiagram('plantuml', `@startuml
      start
      partition "后台检查" {
        fork
          :查库存;
          if (缺货) then (是)
            stop
          endif
        fork again
          :校验地址;
        end fork
      }
      :发货;
      stop
      @enduml`)
    const [start, begin, stock, check, ended, address, join, send] = doc.nodes
    const frame = doc.nodes.find(n => n.shape === 'frame')!
    expect(nodeText(frame)).toBe('后台检查')
    expect(begin).toMatchObject({ shape: 'rect', text: '', height: 8 })
    expect(join).toMatchObject({ shape: 'rect', text: '', height: 8 })
    expect(stock.y).toBe(address.y)
    expect(start.y).toBeLessThan(frame.y)
    expect(send.y).toBeGreaterThan(frame.y + frame.height)
    expect(doc.edges.filter(e => e.fromNode === begin.id).map(e => e.toNode)).toEqual([stock.id, address.id])
    expect(doc.edges.filter(e => e.toNode === join.id)).toMatchObject([
      { fromNode: check.id, label: '否' }, { fromNode: address.id },
    ])
    expect(doc.edges.find(e => e.fromNode === ended.id)).toBeUndefined()
    expect(doc.edges.find(e => e.fromNode === join.id)?.toNode).toBe(send.id)
    expect(readCanvas(doc, '项目/主页.md')).toEqual(doc)
  })

  it('多路条件中的 split 保留分发关系，提前结束的 case 不进入下一步', () => {
    const doc = parseDiagram('plantuml', `start
      switch (通知渠道)
      case (全部)
        split
          :短信;
        split again
          :邮件;
        end split
      case (站内)
        :消息;
      case (静默)
        stop
      endswitch
      :完成;`)
    const find = (id: string) => nodeText(doc.nodes.find(n => n.id === id)!)
    expect(doc.nodes[1]).toMatchObject({ text: '通知渠道', shape: 'diamond' })
    expect(doc.edges.filter(e => find(e.fromNode) === '通知渠道').map(e => [e.label, find(e.toNode)])).toEqual([
      ['全部', '短信'], ['全部', '邮件'], ['站内', '消息'], ['静默', '结束'],
    ])
    expect(doc.edges.filter(e => find(e.toNode) === '完成').map(e => find(e.fromNode))).toEqual(['短信', '邮件', '消息'])
    expect(readCanvas(doc, '项目/主页.md')).toEqual(doc)
  })

  it('允许省略 start 并在横向流程里用 end merge 合并并行分支', () => {
    const doc = parseDiagram('plantuml', 'left to right direction\nfork\n:A;\nfork again\n:B;\nend merge\n:继续;')
    const [bar, a, b, merge, next] = doc.nodes
    expect(bar).toMatchObject({ shape: 'rect', width: 8 })
    expect(a.x).toBe(b.x)
    expect(merge.shape).toBe('diamond')
    expect(doc.edges.filter(e => e.toNode === merge.id).map(e => e.fromNode)).toEqual([a.id, b.id])
    expect(next.x).toBeGreaterThan(merge.x)
    expect(readCanvas(doc, '项目/主页.md')).toEqual(doc)
  })

  it.each([
    ['start\nfork\n:A;\nfork again\n:B;', 2],
    ['start\nfork\nfork again\n:B;\nend fork', 3],
    ['start\nfork\n:A;\nend split', 4],
    ['start\nsplit again', 2],
    ['start\nswitch (去向)\n:暂存;\nendswitch', 3],
    ['start\nswitch (去向)\ncase (是)\n:发布;', 2],
    ['start\ncase (未知)', 2],
    ['start\npartition 团队 {\n:开始;\nstop', 2],
    ['start\npartition 团队 {\nif (通过) then\n}', 4],
  ] as const)('活动分支或分区不完整时定位原行 #%#', (code, no) => {
    expect(() => parseDiagram('plantuml', code)).toThrow('第 ' + no + ' 行')
  })

  it('方向指令也适用于传统流程和现代活动图', () => {
    for (const body of ['(*) --> "审核"\n --> (*)', 'start\n:审核;\nstop']) {
      const doc = parseDiagram('plantuml', 'left to right direction\n' + body)
      expect(doc.nodes.map(nodeText)).toEqual(['开始', '审核', '结束'])
      expect(doc.nodes[1].x).toBeGreaterThan(doc.nodes[0].x)
      expect(doc.nodes[2].x).toBeGreaterThan(doc.nodes[1].x)
    }
  })

  it('多重条件先汇合到循环首步，repeat while 从末尾回到首步或走向下一活动', () => {
    const doc = parseDiagram('plantuml', 'start\nif (本地？) then (是)\n:打开;\nelseif (已下载？) then (是)\n:解压;\nelse (否)\n:下载;\nendif\nrepeat\n:校验;\n:修复;\nrepeat while (还有问题？) is (有) not (完成)\nstop')
    const ids = (id: string) => nodeText(doc.nodes.find(n => n.id === id)!)
    expect(doc.edges.filter(e => ids(e.toNode) === '校验').map(e => ids(e.fromNode))).toEqual(['打开', '解压', '下载', '还有问题？'])
    expect(doc.edges.find(e => e.label === '有')).toMatchObject({ line: 'elbow' })
    expect(doc.edges.find(e => e.label === '完成')!.toNode).toBe(doc.nodes.at(-1)!.id)
    expect(readCanvas(doc, '项目/主页.md')).toEqual(doc)
  })

  it('组件简写、接口、分包和数据库支持别名及引用，箭头可直接编辑', () => {
    const doc = parseDiagram('plantuml', `@startuml
      left to right direction
      [客户端] as Client
      package "网关" {
        () "查询接口" as API
        component "分发" as Route
      }
      database "缓存" as Cache
      Client ..> API : 调用
      API - Route
      Route --> Cache
      @enduml`)
    expect(doc.nodes.map(nodeText)).toEqual(['客户端', '查询接口', '分发', '缓存', '网关'])
    expect(doc.nodes.map(n => n.shape)).toEqual(['component', 'ellipse', 'component', 'cylinder', 'frame'])
    expect(doc.edges).toMatchObject([{ label: '调用', dash: 'dashed' }, { toEnd: 'none' }, { toEnd: 'arrow' }])
    expect(readCanvas(doc, '项目/主页.md')).toEqual(doc)
  })

  it('旧版活动写法沿用上一节点且识别起止、具名步骤、分支及合流', () => {
    const doc = parseDiagram('plantuml', `@startuml
      (*) --> "申请" as Request
      Request --> "登记"
      if "有效？" then
        -->[是] "通过"
      else
        -right-> [否] "退回"
      endif
      --> (*)
      @enduml`)
    expect(doc.nodes.map(nodeText)).toEqual(['开始', '申请', '登记', '有效？', '通过', '退回', '结束'])
    expect(doc.nodes[3].shape).toBe('diamond')
    expect(doc.edges.slice(3, 5).map(e => e.label)).toEqual(['是', '否'])
    expect(doc.edges.filter(e => e.toNode === doc.nodes[6].id)).toHaveLength(2)
    expect(readCanvas(doc, '项目/主页.md')).toEqual(doc)
  })

  it('支持传统流程独立引用带引号的步骤，返回到先前节点', () => {
    const doc = parseDiagram('plantuml', '(*) --> "初审"\n"初审" --> "补充"\n"补充" --> "初审"\n"初审" --> (*)')
    expect(doc.nodes.map(nodeText)).toEqual(['开始', '初审', '补充', '结束'])
    expect(doc.edges[2]).toMatchObject({ toNode: doc.nodes[1].id, line: 'elbow' })
  })

  it.each([
    ['(*) --> "初审"\nif "同意？" then\n--> "申请"', 2],
    ['(*) --> "初审"\n -->[否]', 2],
    ['(*) --> "初审"\n else', 2],
    ['@startuml\n[组件] as A\nA -->\n@enduml', 3],
    ['start\nrepeat\n:处理;\nstop', 2],
    ['start\nrepeat\nrepeat while (重做？)', 3],
    ['start\nelseif (重试？) then (是)', 2],
  ] as const)('拒绝不完整的流程和组件连线 #%#', (code, no) => {
    expect(() => parseDiagram('plantuml', code)).toThrow('第 ' + no + ' 行')
  })
})
