import { describe, expect, it } from 'vitest'
import { readCanvas } from '../shared/canvas-format'
import { center, nodeText } from '../src/canvas/boardModel'
import { parseDiagram } from '../src/canvas/codeDiagramParser'

describe('甘特图的时间与布局', () => {
  it('按同一比例画时间轴、并行任务和里程碑，after 使用所有前置任务中最晚的结束时间', () => {
    const doc = parseDiagram('mermaid', `gantt
      dateFormat YYYY-MM-DD
      title 新品计划
      axisFormat %m/%d
      section 筹备
        调研 :done, survey, 2026-05-01, 2d
        设计 :active, design, 2026-05-02, 2026-05-06
      section 制作
        打样 :crit, sample, after design survey, 1d
        发布 :milestone, after sample, 0d`)
    const [first, second, third] = doc.nodes.filter(n => n.shape === 'round')
    const milestone = doc.nodes.find(n => n.shape === 'diamond')!
    expect(doc.nodes.map(nodeText)).toEqual(expect.arrayContaining(['新品计划', '筹备', '制作', '调研', '设计', '打样', '发布', '05/01']))
    expect(first.width * 2).toBeCloseTo(second.width, -1)
    expect(2 * (second.x - first.x)).toBeCloseTo(first.width, -1)
    expect(third.x).toBe(second.x + second.width)
    expect(center(milestone).x).toBe(third.x + third.width)
    expect(third.y).toBeGreaterThan(second.y + second.height)
    expect(new Set([first.fill, second.fill, third.fill]).size).toBe(3)
    expect(readCanvas(doc, '项目/主页.md')).toEqual(doc)
  })

  it('排除周末和指定日期，未写开始时间的下一项从上一项结束时开始', () => {
    const doc = parseDiagram('mermaid', `gantt
      dateFormat DD-MM-YYYY
      excludes weekends, 17-06-2024
      tickInterval 1day
      axisFormat %d
      申请 :a, 14-06-2024, 2d
      签收 :1d`)
    const [first, second] = doc.nodes.filter(n => n.shape === 'round')
    expect(doc.nodes.map(nodeText)).toEqual(expect.arrayContaining(['14', '15', '16', '17', '18', '19', '20']))
    const ticks = doc.nodes.filter(n => /^\d{2}$/.test(nodeText(n)))
    expect(ticks[0].x + ticks[0].width).toBeLessThan(ticks[1].x)
    expect(first.width).toBeCloseTo(second.width * 5, -1)
    expect(second.x).toBe(first.x + first.width)
    expect(readCanvas(doc, '项目/主页.md')).toEqual(doc)
  })

  it('单个当天里程碑使用日期刻度，标签不会退回到毫秒', () => {
    const doc = parseDiagram('mermaid', 'gantt\n 发布 :milestone, 2026-01-01, 0d')
    expect(doc.nodes.map(nodeText)).toContain('2026-01-01')
    expect(readCanvas(doc, '项目/主页.md')).toEqual(doc)
  })

  it('按实际日历推进月份和年份，包括闰年月底', () => {
    const doc = parseDiagram('mermaid', 'gantt\n 研究 :2024-01-31, 1M\n 复查 :1y\n 对照 :2024-01-31, 2025-02-28')
    const [first, second, third] = doc.nodes.filter(n => n.shape === 'round')
    expect(first.width + second.width).toBe(third.width)
    expect(first.width / third.width).toBeCloseTo(29 / 394, 2)
    expect(readCanvas(doc, '项目/主页.md')).toEqual(doc)
  })

  it('分钟、小时、until 和跨日工作使用统一的 UTC 刻度', () => {
    const doc = parseDiagram('mermaid', `gantt
      dateFormat YYYY-MM-DD HH:mm
      axisFormat %H:%M
      tickInterval 30minute
      交接 :t1, 2024-02-29 23:30, 30m
      整理 :t2, after t1, 1h
      准备 :2024-02-29 23:30, until t2`)
    const [first, second, third] = doc.nodes.filter(n => n.shape === 'round')
    expect(doc.nodes.map(nodeText)).toEqual(expect.arrayContaining(['23:30', '00:00', '00:30', '01:00']))
    expect(second.width).toBeCloseTo(first.width * 2, -1)
    expect(second.x).toBe(first.x + first.width)
    expect(third.x + third.width).toBe(second.x)
    expect(readCanvas(doc, '项目/主页.md')).toEqual(doc)
  })

  it.each([
    ['gantt', 1],
    ['gantt\n dateFormat YYYY\n 任务 :2025, 2d', 2],
    ['gantt\n 任务 :2025-02-29, 2d', 2],
    ['gantt\n 任务 :2025-02-15, 2025-02-01', 2],
    ['gantt\n 任务 :after missing, 2d', 2],
    ['gantt\n 任务 :t, 2025-02-01, 1d\n 重复 :t, after t, 2d', 3],
    ['gantt\n 任务 :2025-02-01, 1d\n 无效 :1month', 3],
    ['gantt\n 任务 :2025-02-01, 1d\n section 空', 3],
    ['gantt\n 任务 :2025-02-01, 100000000000d', 2],
    ['gantt\n excludes weekends\n 任务 :2025-02-01, 100000000000d', 3],
    ['gantt\n tickInterval 1second\n 任务 :2025-02-01, 1w', 2],
    ['gantt\n axisFormat %q\n 任务 :2025-02-01, 1d', 2],
    ['gantt\n 任务 :2024-02-01, 1.5M', 2],
    ['gantt\n 任务 :2024-02-01, 1000000000y', 2],
    ['gantt\n excludes monday tuesday wednesday thursday friday weekends\n 任务 :2025-02-01, 1d', 2],
    ['gantt\n 任务 :2025-02-01, 1d\n click id callback', 3],
  ] as const)('拒绝无效或过大的排期并定位到源代码 #%#', (code, no) => {
    expect(() => parseDiagram('mermaid', code)).toThrow('第 ' + no + ' 行')
  })
})
