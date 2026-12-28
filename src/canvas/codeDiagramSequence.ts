import type { LineEnd, Shape } from '../../shared/board-types'
import { center, type TextNode } from './boardModel'
import { caption, Diagram, fail, textWidth, type SourceLine } from './codeDiagramLayout'

type Event = { no: number } & (
  | { type: 'message'; from: TextNode; to: TextNode; label: string; dashed: boolean; arrow: LineEnd; both: boolean }
  | { type: 'note'; label: string; position: string; from: TextNode; to: TextNode }
  | { type: 'activate' | 'deactivate'; participant: TextNode }
  | { type: 'section'; action: string; label: string }
)

const person = /^("[^"]+"|[\p{L}\p{N}_.-]+)$/u
const roles = /^(actor|participant|database|boundary|control|entity|collections|queue)\s+(.+)$/i
const arrows = /(?:<<--?>>|<--?>|--?>{1,2}|<{1,2}--?|--?\))/
const mermaidArrows = /(?:<<--?>>|<--?>|--?>{1,2}|<{1,2}--?|--?[)x])/

export function isSequence(lines: SourceLine[]) {
  if (/^(?:participant|autonumber|activate|deactivate)\b/i.test(lines[0].text)) return true
  if (lines.some(l => /^(?:class|abstract|interface|enum|usecase|component|rectangle|package|object|state|left to right)\s/i.test(l.text)
    || /^(?:[:[(])|(?:-|\.\.)[<>]?\s*[\[(]|[|*]--|--[|*]/.test(l.text))) return false
  return lines.some(l => /^(?:participant|autonumber|activate|deactivate|alt|loop|actor)\b/i.test(l.text)
    || arrows.test(l.text))
}

export function sequence(lines: SourceLine[], plant: boolean) {
  const graph = new Diagram()
  const events: Event[] = []
  const calls: { target: TextNode; caller?: TextNode }[] = []
  let counter: number | undefined, increment = 1
  let lastMessage: { from: TextNode; to: TextNode } | undefined
  function participant(name: string, text?: string, shape?: Shape) {
    if (!person.test(name)) fail(graph.line, '请检查时序图参与者的名称或别名。')
    return graph.named(caption(name), text, shape)
  }
  function message(from: TextNode, to: TextNode, text: string, op: string) {
    const label = (counter === undefined ? '' : counter + '. ') + caption(text)
    if (counter !== undefined) counter += increment
    const double = op.includes('>>') || op.includes('<<')
    const both = op.startsWith('<') && op.endsWith('>')
    const arrow = op.endsWith('x') ? 'cross' : op.endsWith(')') || plant && double ? 'openArrow'
      : plant || double || both ? 'arrow' : 'none'
    events.push({ no: graph.line, type: 'message', from, to, label, dashed: op.includes('--'), arrow, both })
    lastMessage = { from, to }
  }
  function activate(target: TextNode, start: boolean) {
    if (start) calls.push({ target, caller: lastMessage?.to === target ? lastMessage.from : undefined })
    else {
      const index = calls.findLastIndex(call => call.target === target)
      if (index < 0) fail(graph.line, '该参与者尚未激活。')
      calls.splice(index, 1)
    }
    events.push({ no: graph.line, type: start ? 'activate' : 'deactivate', participant: target })
  }
  for (let i = 0; i < lines.length; i++) {
    const { text, no } = lines[i]
    graph.line = no
    const declaration = text.match(roles)
    const number = text.match(/^autonumber(?:\s+(\d{1,9})(?:\s+([1-9]\d{0,8}))?)?$/i)
    const activation = text.match(/^(activate|deactivate)\s+(.+)$/i)
    const reply = plant && text.match(/^return(?:\s+(.+))?$/i)
    const section = text.match(/^(alt|opt|else|loop|par|and|critical|option|break|group|end)(?:\s+(.+))?$/i)
    const note = text.match(/^note\s+(over|left of|right of|left|right)(?:\s+([^:]+))?\s*(?::(.+))?$/i)
    if (declaration) {
      const [, role, spec] = declaration
      const pair = spec.split(/\s+as\s+/i)
      if (pair.length > 2) fail(no, '一个参与者只可声明一个别名。')
      const [a, b] = pair
      const reverse = plant && !!b && !b.startsWith('"')
      const name = reverse ? b : a
      const shape = role.toLowerCase() === 'actor' ? 'actor' : role.toLowerCase() === 'database' ? 'cylinder' : 'round'
      participant(name, caption(reverse ? a : b ?? a), shape)
    } else if (number) {
      counter = Number(number[1] ?? 1)
      increment = Number(number[2] ?? 1)
    } else if (activation) {
      activate(participant(activation[2]), activation[1].toLowerCase() === 'activate')
    } else if (reply) {
      const call = calls.at(-1)
      if (!call?.caller) fail(no, 'return 需要对应的激活调用，请先用 ++ 或 activate 激活接收者。')
      message(call.target, call.caller, reply[1] ?? '', '-->')
      activate(call.target, false)
    } else if (section) {
      if (section[1].toLowerCase() === 'end' && section[2]) fail(no, '请使用单独一行 end 结束分组。')
      events.push({ no, type: 'section', action: section[1].toLowerCase(), label: text })
    } else if (note) {
      const position = note[1].toLowerCase()
      let label = caption(note[3] ?? '')
      if (!note[3] && plant) {
        const content: string[] = []
        while (++i < lines.length && !/^end\s*note$/i.test(lines[i].text)) content.push(caption(lines[i].text))
        if (i === lines.length) fail(no, '多行注释缺少 end note。')
        label = content.join('\n')
      }
      if (!label) fail(no, '请填写注释内容。')
      if (position === 'left' || position === 'right') {
        if (!plant || !lastMessage || note[2]?.trim()) fail(no, '请在消息之后写 note left 或 note right。')
        events.push({ no, type: 'note', position, label, ...lastMessage })
      } else {
        const pair = (note[2] ?? '').split(',').map(s => s.trim())
        if (pair.length > 2) fail(no, '注释最多跨两个参与者。')
        events.push({ no, type: 'note', position, label, from: participant(pair[0]), to: participant(pair[1] ?? pair[0]) })
      }
    } else {
      const colon = text.indexOf(':')
      const sides = colon < 0 ? text : text.slice(0, colon)
      const arrow = sides.match(plant ? arrows : mermaidArrows)
      if (!arrow || (!plant && colon < 0)) fail(no, '请填写时序消息，例如 A->>B: 你好。')
      const op = arrow[0]
      const left = sides.slice(0, arrow.index).trim()
      let right = sides.slice(arrow.index! + op.length).trim()
      const suffix = plant && right.match(/\s+(\+\+|--|--\+\+|\+\+--)$/)
      if (suffix) right = right.slice(0, suffix.index)
      const sign = right.match(/^[+-]/)?.[0]
      let from = participant(left), to = participant(sign ? right.slice(1).trim() : right)
      if (op.startsWith('<') && !op.endsWith('>')) [from, to] = [to, from]
      message(from, to, colon < 0 ? '' : text.slice(colon + 1), op)
      if (sign === '-' || suffix && suffix[1].includes('--')) activate(from, false)
      if (sign === '+' || suffix && suffix[1].includes('++')) activate(to, true)
    }
  }
  return drawSequence(graph, events)
}

function drawSequence(graph: Diagram, events: Event[]) {
  const actors = [...graph.names.values()]
  if (!actors.length) fail(graph.line, '请至少添加一个参与者。')
  const step = Math.max(236, ...actors.map(n => n.width + 56), ...events.map(e =>
    e.type === 'message' ? Math.min(240, textWidth(e.label)) + 56 : 0))
  const top = Math.max(...actors.map(n => n.height))
  actors.forEach((node, i) => { node.x = i * step - node.width / 2; node.y = top - node.height })
  function anchor(x: number, y: number) {
    return Object.assign(graph.create('', 'anchor'), { x: Math.round(x), y: Math.round(y) })
  }
  const sections: { frame: TextNode; no: number; kind: string }[] = []
  const active = new Map<TextNode, TextNode[]>()
  let y = top + 16, last = y
  for (const event of events) {
    graph.line = event.no
    if (event.type === 'message') {
      const { from, to, label, dashed, arrow } = event
      const a = center(from).x, b = center(to).x
      const height = 40 + 20 * label.split('\n').reduce((h, line) => h + Math.max(1, Math.ceil(textWidth(line) / 218)), 0)
      const self = from === to
      last = Math.round(y + height / 2)
      graph.connect(anchor(a, last), anchor(b, self ? last + 36 : last), {
        label, line: self ? 'elbow' : 'straight', dash: dashed ? 'dashed' : 'solid', toEnd: arrow,
        ...(event.both && { fromEnd: arrow }),
        ...(self && { fromSide: 'right', toSide: 'right', control: { x: a + 94, y: last + 18 } }),
      })
      y += height + (self ? 36 : 0)
    } else if (event.type === 'note') {
      const node = graph.create(event.label, 'rect')
      const a = center(event.from).x, b = center(event.to).x
      const x = event.position === 'over' ? (a + b - node.width) / 2
        : event.position.startsWith('left') ? Math.min(a, b) - node.width - 18 : Math.max(a, b) + 18
      Object.assign(node, { x: Math.round(x), y, fill: '#FFF5D9', color: '#E9AD42', stroke: 1 })
      y += node.height + 10
    } else if (event.type === 'section') {
      let kind = event.action
      if (['end', 'else', 'and', 'option'].includes(event.action)) {
        const open = sections.pop()
        if (!open) fail(event.no, '请先开始一个时序分组。')
        if (event.action === 'option' && open.kind !== 'critical') fail(event.no, '请在 critical 中使用 option。')
        if (event.action === 'and' && open.kind !== 'par') fail(event.no, '请在 par 中使用 and。')
        kind = open.kind
        open.frame.height = y - open.frame.y
        if (open.frame.height > 10_000) fail(open.no, '分组过长，请拆为多个分组。')
        y += 8
        if (event.action === 'end') continue
      }
      const frame = graph.create(event.label, 'frame')
      const inset = 36 - sections.length * 8
      if (inset < 4) fail(event.no, '最多嵌套 5 层时序分组。')
      Object.assign(frame, { x: actors[0].x - inset, y, fill: 'transparent', color: '#AAB9D0',
        width: step * (actors.length - 1) + actors[0].width / 2 + actors.at(-1)!.width / 2 + 2 * inset })
      if (frame.width > 10_000) fail(event.no, '分组过宽，请减少参与者。')
      sections.push({ frame, no: event.no, kind })
      y += 44
    } else {
      const stack = active.get(event.participant) ?? []
      if (event.type === 'activate') {
        const bar = graph.create('', 'rect')
        Object.assign(bar, { x: center(event.participant).x - 6 + stack.length * 6, y: last, width: 12, stroke: 1 })
        stack.push(bar)
        active.set(event.participant, stack)
      } else {
        const bar = stack.pop()
        if (!bar) fail(event.no, '该参与者尚未激活。')
        bar.height = Math.max(12, last - bar.y)
        if (bar.height > 10_000) fail(event.no, '激活时间过长，请拆成较小的图。')
      }
    }
  }
  if (sections.length) fail(sections.at(-1)!.no, '时序分组缺少 end。')
  for (const stack of active.values()) for (const bar of stack) {
    bar.height = y - bar.y + 12
    if (bar.height > 10_000) fail(graph.line, '激活时间过长，请拆成较小的图。')
  }
  for (const node of actors) graph.connect(node, anchor(center(node).x, y + 12),
    { fromSide: 'bottom', dash: 'dashed', stroke: 1, color: '#AAB9D0', toEnd: 'none' })
  return graph.finish()
}
