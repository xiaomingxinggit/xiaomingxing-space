import type { Point } from '../../shared/board-types'
import { penStroke, type TextNode } from './boardModel'
import { caption, Diagram, fail, type SourceLine } from './codeDiagramLayout'

const colors = ['#336DF4', '#00A383', '#EB8D26', '#8861D7', '#CB4D71', '#1596C0',
  '#75A032', '#C4693A', '#595FC1', '#00817F', '#B063B2', '#557898']
const radius = 120

// 画笔没有填充。用一笔顺逆交替的同心圆弧画出一个扇区，选中后仍能单独改色、移动。
function sector(start: number, span: number, color: string) {
  const points: Point[] = []
  let reverse = false
  for (let r = radius - 2; r > 0; r -= 3) {
    const inset = span >= 2 * Math.PI ? 0 : Math.min(span / 2, 3 / r)
    const sweep = span - 2 * inset
    if (sweep === 0 && points.length) break
    const steps = Math.max(1, Math.ceil(sweep * Math.sqrt(r / 3)))
    for (let i = 0; i <= steps; i++) {
      const angle = start + inset + sweep * (reverse ? steps - i : i) / steps
      const point = { x: r * Math.sin(angle), y: -r * Math.cos(angle) }
      points.push(point)
      if (!i || i === steps) points.push(point)
    }
    reverse = !reverse
  }
  return penStroke(points, color, 4)
}

export function pie(lines: SourceLine[], showData: boolean) {
  const graph = new Diagram()
  const seen = new Set<string>()
  let total = 0
  const slices = lines.slice(1).map(({ no, text }) => {
    const datum = text.match(/^"([^"]+)"\s*:\s*(\d+(?:\.\d{1,2})?)$/)
    if (!datum || !datum[1].trim()) fail(no, '请使用 "类别" : 正数，数值最多保留两位小数。')
    const name = caption(datum[1]), value = Number(datum[2])
    if (!value || !Number.isSafeInteger(Math.round((total + value) * 100))) fail(no, '分类数值必须是正数，且总和不能过大。')
    if (seen.has(name)) fail(no, '类别名称重复，请合并数值或使用不同名称。')
    if (seen.size === colors.length) fail(no, '饼图最多支持 12 个类别，请合并较小的类别。')
    seen.add(name)
    total += value
    return { no, name, value }
  })
  if (!slices.length) fail(lines[0].no, '请至少添加一个类别和数值。')

  let start = 0, height = 0
  const legend = slices.map(({ no, name, value }, i) => {
    graph.line = no
    const color = colors[i]
    const ratio = value / total, span = 2 * Math.PI * ratio
    const node = graph.create('', 'pen')
    Object.assign(node, sector(start, span, color), { id: node.id })
    start += span
    const percent = ratio < 0.001 ? '<0.1%' : Math.round(ratio * 1000) / 10 + '%'
    const label = graph.label(name + (showData ? '  ' + value : '') + '  ' + percent)
    height += label.height + 8
    return { no, label, color }
  })
  let y = -Math.round((height - 8) / 2)
  for (const { no, label, color } of legend) {
    graph.line = no
    label.x = radius + 64
    label.y = y
    const middle = y + label.height / 2
    graph.rule(radius + 32, middle, radius + 56, middle, { color, stroke: 10 })
    y += label.height + 8
  }
  return graph.doc
}

type Period = { header: TextNode; events: TextNode[] }
type Section = { no: number; title?: TextNode; periods: Period[] }

export function timeline(lines: SourceLine[]) {
  const graph = new Diagram()
  const sections: Section[] = [{ no: lines[0].no, periods: [] }]
  for (const { no, text } of lines.slice(1)) {
    graph.line = no
    const title = text.match(/^section\s+(.+)$/i)
    if (title) {
      sections.push({ no, title: graph.create(caption(title[1])), periods: [] })
      continue
    }
    // 时分之间的冒号属于日期文字，行首冒号则是上一期间的后续事件。
    const [time, ...events] = text.split(/(?<!\d):|:(?!\d)/).map(caption)
    if (!events.length || events.some(e => !e)) fail(no, '请按“时间 : 事件”填写，可使用冒号追加同一时间的事件。')
    const { periods } = sections.at(-1)!
    if (time) periods.push({ header: graph.create(time), events: [] })
    const period = periods.at(-1)
    if (!period) fail(no, '请先在当前分区中添加时间和事件。')
    for (const event of events) period.events.push(graph.create(event))
  }
  const periods = sections.flatMap(s => s.periods)
  if (!periods.length) fail(sections.at(-1)!.no, '请至少添加一个时间和事件。')
  const top = Math.max(0, ...sections.map(s => s.title?.height ?? 0))
  const headerHeight = Math.max(...periods.map(p => p.header.height))
  let x = 0, previous: TextNode | undefined
  for (const [index, { no, title, periods }] of sections.entries()) {
    if (!periods.length && title) fail(no, '请在分区中添加时间和事件。')
    const color = colors[Math.max(0, index - 1) % colors.length]
    graph.line = no
    const start = x
    for (const { header, events } of periods) {
      const width = Math.max(header.width, ...events.map(e => e.width), Math.ceil((title?.width ?? 0) / periods.length))
      Object.assign(header, { x, y: top ? top + 24 : 0, width, height: headerHeight, bold: true, fill: '#FFFFFF', color })
      if (previous) graph.connect(previous, header, { fromSide: 'right', toSide: 'left', line: 'straight' })
      previous = header
      let parent = header
      for (const node of events) {
        Object.assign(node, { x, y: parent.y + parent.height + 24, width, stroke: 0, fill: '#F3F6FB' })
        graph.connect(parent, node, { color, line: 'straight', fromSide: 'bottom', toSide: 'top', toEnd: 'none' })
        parent = node
      }
      x += width + 40
    }
    if (title) {
      const width = x - start - 40
      if (width > 10_000) fail(no, '时间线分区过宽，请拆为较短的分区。')
      Object.assign(title, { x: start, width, height: top, fill: color, color, ink: '#FFFFFF', bold: true })
    }
  }
  return graph.doc
}
