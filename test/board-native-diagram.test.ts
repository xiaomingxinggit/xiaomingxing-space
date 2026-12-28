import { describe, expect, it } from 'vitest'
import { readCanvas } from '../shared/canvas-format'
import { nativeSource } from '../shared/diagram-source'

const code = 'gitGraph\n  commit\n  branch develop\n  commit'
const card = { id: 'z', type: 'file', file: '项目/演示/附件/Mermaid.png', x: 1, y: 2, width: 80, height: 90 }
const read = (node: object) => readCanvas({ spaceBoard: 1, nodes: [node], edges: [] }, '项目/演示/项目主页.md')
describe('本地原生图表', () => {
  it('画板里保存可再次编辑的原文，按渲染类型和文件格式校验', () => {
    const diagram = { kind: 'mermaid', code }
    expect(read({ ...card, diagram }).nodes[0].diagram).toEqual(diagram)
    for (const value of [null, { kind: 'sh', code }, { ...diagram, src: 'bad' }, { kind: 'plantuml', code: '!include abc' }])
      expect(() => read({ ...card, diagram: value })).toThrow()
    expect(() => read({ ...card, file: '项目/演示/附件/记录.pdf', diagram })).toThrow()
    const { file: _, ...text } = card
    expect(() => read({ ...text, type: 'text', text: 'hi', diagram })).toThrow()
  })
  it('保留离线扩展语法和 Markdown 围栏，拒绝链接、宏、外部资源及超过预算的代码', () => {
    expect(nativeSource('mermaid', '```mermaid\n' + code + '\n```')).toBe(code)
    expect(nativeSource('plantuml', '@startwbs\n* 城市\n** 上海\n@endwbs')).toContain('上海')
    for (const bad of ['!include a', '!define x', ' !pragma layout smetana', '%%{init: {}}%%', '%getenv("X")', '<img:x>',
      'click A call init()', 'a\nhttps://example.com', '[[file:///tmp]]', 'classDef a fill:url(//example.com)', 'a'.repeat(2049),
      'A\n'.repeat(520), '<script>alert()', '---\nconfig:\na: b\n---', '@startuml\n!includeurl z\n@enduml'])
      expect(() => nativeSource('plantuml', bad), bad.slice(0, 20)).toThrow()
  })
})
