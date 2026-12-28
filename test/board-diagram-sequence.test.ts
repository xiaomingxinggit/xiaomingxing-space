import { describe, expect, it } from 'vitest'
import { readCanvas } from '../shared/canvas-format'
import { center, nodeText } from '../src/canvas/boardModel'
import { parseDiagram } from '../src/canvas/codeDiagramParser'

describe('时序图中的调用和返回', () => {
  it('PlantUML 用 ++ 嵌套调用、用 return 逐层返回，并按设置的起点和间隔编号', () => {
    const doc = parseDiagram('plantuml', `@startuml
      autonumber 10 5
      A -> B ++ : 下单
      B -> C ++ : 查询
      return 有货
      return 成功
      @enduml`)
    const bars = doc.nodes.filter(n => n.shape === 'rect' && !nodeText(n))
    expect(bars).toHaveLength(2)
    const messages = doc.edges.filter(e => e.label)
    expect(messages).toMatchObject([
      { label: '10. 下单', dash: 'solid' }, { label: '15. 查询', dash: 'solid' },
      { label: '20. 有货', dash: 'dashed' }, { label: '25. 成功', dash: 'dashed' },
    ])
    const point = (id: string) => doc.nodes.find(n => n.id === id)!
    for (const [call, result, bar] of [[messages[0], messages[3], bars[0]], [messages[1], messages[2], bars[1]]] as const) {
      expect(point(call.fromNode).x).toBe(point(result.toNode).x)
      expect(point(call.toNode).x).toBe(point(result.fromNode).x)
      expect(center(bar).x).toBe(point(call.toNode).x)
      expect(bar.y).toBe(point(call.toNode).y)
      expect(bar.y + bar.height).toBe(point(result.fromNode).y)
    }
    expect(readCanvas(doc, '项目/主页.md')).toEqual(doc)
  })

  it('PlantUML 保留多行注释和上一条消息旁的注释，尾缀 -- 关闭发送者的激活条', () => {
    const doc = parseDiagram('plantuml', `participant "顾客" as A
      participant "柜台" as B
      A -> B ++ : 申请
      note over A, B
        先录入
        再审核
      end note
      B --> A -- : 结果
      note right: 已处理`)
    const note = doc.nodes.find(n => nodeText(n) === '先录入\n再审核')!
    const side = doc.nodes.find(n => nodeText(n) === '已处理')!
    const [a, b] = doc.nodes
    expect(center(note).x).toBe((center(a).x + center(b).x) / 2)
    expect(side.x).toBeGreaterThan(center(b).x)
    expect(side.y).toBeGreaterThan(note.y + note.height)
    const bar = doc.nodes.find(n => n.shape === 'rect' && !nodeText(n))!
    expect(bar.y + bar.height).toBe(doc.nodes.find(n => n.id === doc.edges[1].fromNode)!.y)
    expect(readCanvas(doc, '项目/主页.md')).toEqual(doc)
  })

  it('Mermaid 双向消息和丢失消息保留端点，critical 的多个 option 生成同级可编辑分区', () => {
    const doc = parseDiagram('mermaid', `sequenceDiagram
      autonumber 0 2
      critical 验证
        A<<->>B: 协商
      option 重试
        A<<-->>B: 确认
      option 超时
        B--xA: 放弃
      end`)
    const frames = doc.nodes.filter(n => n.shape === 'frame')
    expect(frames.map(nodeText)).toEqual(['critical 验证', 'option 重试', 'option 超时'])
    expect(new Set(frames.map(n => n.x)).size).toBe(1)
    expect(doc.edges.filter(e => e.label)).toMatchObject([
      { fromEnd: 'arrow', toEnd: 'arrow', label: '0. 协商', dash: 'solid' },
      { fromEnd: 'arrow', toEnd: 'arrow', label: '2. 确认', dash: 'dashed' },
      { toEnd: 'cross', label: '4. 放弃', dash: 'dashed' },
    ])
    expect(readCanvas(doc, '项目/主页.md')).toEqual(doc)
  })

  it.each([
    ['plantuml', 'A -> B : 发出\nreturn 无调用', 2],
    ['plantuml', 'A -> B ++ : 发出\nB --> A -- : 回复\nreturn 重复', 3],
    ['plantuml', 'A -> B : 通知\nnote left of B\n未结束', 2],
    ['plantuml', 'A -> B : 通知\nnote right\n!include evil\nend note', 3],
    ['mermaid', 'sequenceDiagram\nalt 正常\nA->>B: 提交\noption 异常\nend', 4],
    ['mermaid', 'sequenceDiagram\nautonumber 0 0\nA->>B: 提交', 2],
  ] as const)('无效返回、分组、编号或注释拒绝转换并定位代码行 #%#', (kind, code, no) => {
    expect(() => parseDiagram(kind, code)).toThrow('第 ' + no + ' 行')
  })
})
