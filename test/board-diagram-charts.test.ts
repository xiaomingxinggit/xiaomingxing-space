import { describe, expect, it } from 'vitest'
import { readCanvas } from '../shared/canvas-format'
import { center, nodeText } from '../src/canvas/boardModel'
import { parseDiagram } from '../src/canvas/codeDiagramParser'
import { nodePath } from '../src/canvas/drawing'

describe('饼图', () => {
  it('扇区按数值顺时针排列，图例保留原值和百分比，内联标题可单独编辑', () => {
    const doc = parseDiagram('mermaid', `pie showData title 工作量
      "甲" : 1.25
      "乙" : 3.75`)
    expect(readCanvas(JSON.parse(JSON.stringify(doc)), '项目/主页.md')).toEqual(doc)
    const sectors = doc.nodes.filter(n => n.shape === 'pen')
    expect(sectors).toHaveLength(2)
    expect(sectors[0].width / sectors[1].width).toBeCloseTo(0.5, 1)
    expect(sectors[0].height / sectors[1].height).toBeCloseTo(0.5, 1)
    expect(sectors[0].x).toBeGreaterThan(center(sectors[1]).x - 4)
    expect(sectors[0].y).toBeLessThan(center(sectors[1]).y)
    for (const n of sectors) expect(nodePath(n)).toContain(' Q ')
    const labels = doc.nodes.map(nodeText)
    expect(labels).toContain('工作量')
    expect(labels.some(s => /甲.*1\.25.*25%/.test(s))).toBe(true)
    expect(labels.some(s => /乙.*3\.75.*75%/.test(s))).toBe(true)
    expect(new Set(sectors.map(n => n.color)).size).toBe(2)
    expect(doc.edges.map(e => e.color)).toEqual(sectors.map(n => n.color))
  })

  it('不使用 showData 时不显示原值，支持分行标题和中文标点', () => {
    const doc = parseDiagram('mermaid', 'pie\n title 统计\n "已完成：发布" : 567')
    expect(doc.nodes.map(nodeText)).toContain('统计')
    expect(doc.nodes.map(nodeText).join('')).toContain('100%')
    expect(doc.nodes.map(nodeText).join('')).not.toContain('567')
    expect(readCanvas(doc, '项目/主页.md')).toEqual(doc)
  })

  it.each([
    ['pie', 1],
    ['pie\n "甲": -1', 2],
    ['pie\n "甲": 0', 2],
    ['pie\n "甲": 1.234', 2],
    ['pie\n "甲": 1\n "甲": 2', 3],
    ['pie\n "甲": 1\n "乙": Infinity', 3],
    ['pie\n "甲": 1\n 未加引号 : 3', 3],
    ['pie\n "甲": 1\n "http://example.org": 3', 3],
    ['pie\n' + Array.from({ length: 13 }, (_, i) => '"' + i + '" : 1').join('\n'), 14],
  ] as const)('按原行号拒绝错误的分类和数值 #%#', (source, no) => {
    expect(() => parseDiagram('mermaid', source)).toThrow('第 ' + no + ' 行')
  })
})

describe('时间线', () => {
  it('分区标题位于对应期间上方，同期多个事件纵向连接，不混入下一分区', () => {
    const doc = parseDiagram('mermaid', `timeline
      title 一天的安排
      section 上午
        09:30 : 开会 : 分工
              : 发纪要
        10:30 : 讨论
      section 下午
        14:00 : 汇报`)
    const find = (title: string) => doc.nodes.find(n => nodeText(n) === title)!
    const morning = find('上午'), afternoon = find('下午')
    const first = find('09:30'), second = find('10:30'), last = find('14:00')
    expect(morning.y + morning.height).toBeLessThan(first.y)
    expect(morning.x + morning.width).toBeGreaterThan(center(second).x)
    expect(afternoon.x).toBeGreaterThan(second.x + second.width)
    expect(afternoon.x).toBeLessThan(center(last).x)
    expect(center(find('发纪要')).x).toBe(center(first).x)
    expect(find('分工').y).toBeGreaterThan(find('开会').y + find('开会').height)
    expect(doc.edges).toContainEqual(expect.objectContaining({ fromNode: first.id, toNode: second.id }))
    expect(doc.edges).toContainEqual(expect.objectContaining({ fromNode: second.id, toNode: last.id }))
    expect(readCanvas(doc, '项目/主页.md')).toEqual(doc)
  })

  it.each([
    ['timeline\n  : 找不到期间', 2],
    ['timeline\n  一月 :', 2],
    ['timeline\n  一月 : 开始\n  section 空分组', 3],
    ['timeline\n  一月 : 开始\n  section 未开始\n  : 事件', 4],
    ['timeline\n  section 太宽\n' + '  一月 : 申请\n'.repeat(64), 2],
  ] as const)('报告不完整时间线的源代码行号 #%#', (source, no) => {
    expect(() => parseDiagram('mermaid', source)).toThrow('第 ' + no + ' 行')
  })
})
