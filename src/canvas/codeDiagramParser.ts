import type { CanvasDocument, CanvasEdge, Shape } from '../../shared/board-types'
import { bounds, type TextNode } from './boardModel'
import { reflowMind } from './mindLayout'
import { activity } from './codeDiagramActivity'
import { pie, timeline } from './codeDiagramCharts'
import { gantt } from './codeDiagramGantt'
import { isSequence, sequence } from './codeDiagramSequence'
import { states } from './codeDiagramStates'
import { FlowStyles } from './codeDiagramStyles'
import { structure } from './codeDiagramUml'
import { caption, Diagram, fail, type Direction, type SourceLine } from './codeDiagramLayout'

export type DiagramKind = 'mermaid' | 'plantuml'
export { hasDiagramStyle } from './codeDiagramStyles'

// 仅识别本地语法。先逐行校验，再交给各图种解析，避免注释、类体、别名绕过限制。
function sourceLines(kind: DiagramKind, source: string): SourceLine[] {
  if (source.length > 48_000) fail(1, '代码最多 48000 个字符，请拆成较小的图。')
  const lines: SourceLine[] = []
  for (const [i, raw] of source.split(/\r\n?|\n/).entries()) {
    const no = i + 1
    if (no > 512 || raw.length > 2048) fail(no, '代码最多 512 行，每行最多 2048 个字符。')
    if (/[\0\ud800-\udfff]/u.test(raw)) fail(no, '含有无效字符。')
    const indent = raw.match(/^\s*/)![0].replaceAll('\t', '    ').length
    const text = raw.trim()
    if (!text) continue
    if (/%%\s*\{|^(?:!|click\s|href\s)|(?:https?|file):\/\/|javascript:|data:[\w.+-]+\/|<(?:script|iframe|img|svg|object|a)\b/i.test(text)
      || (kind === 'plantuml' && /!(?:include|define|function|procedure)|%\w+\s*\(|\$\w+|<image:|\[\[/i.test(text))) {
      fail(no, '离线绘图不支持指令、宏、脚本、外部资源或链接。')
    }
    if (kind === 'plantuml') {
      if (!text.startsWith("'")) lines.push({ text, no, indent })
      continue
    }
    // 忽略引号内的分号和注释符。方括号中的文字也允许包含分号。
    let quoted = false, depth = 0, start = 0
    for (let j = 0; j <= text.length; j++) {
      const ch = text[j]
      if (ch === '"' && text[j - 1] !== '\\') quoted = !quoted
      if (!quoted && ch === '[') depth++
      if (!quoted && ch === ']') depth--
      const comment = !quoted && text.startsWith('%%', j)
      if (j === text.length || comment || (ch === ';' && !quoted && !depth)) {
        const part = text.slice(start, j).trim()
        if (part) lines.push({ text: part, no, indent })
        start = j + 1
        if (comment) break
      }
    }
  }
  if (!lines.length) fail(1, '请输入绘图代码。')
  if (/^\x60{3}(?:mermaid|plantuml|puml)?$/i.test(lines[0].text)) {
    if (!/^\x60{3}$/.test(lines.at(-1)!.text) || lines.length < 3) fail(lines[0].no, 'Markdown 代码块为空或未结束。')
    lines.shift()
    lines.pop()
  }
  return lines
}

const brackets: [string, string, Shape][] = [
  ['([', '])', 'capsule'], ['((', '))', 'ellipse'], ['[(', ')]', 'cylinder'],
  ['[[', ']]', 'process'], ['{{', '}}', 'hexagon'], ['[/', '/]', 'parallelogram'],
  ['[\\', '\\]', 'parallelogram'], ['[', ']', 'rect'], ['(', ')', 'round'],
  ['{', '}', 'diamond'], ['>', ']', 'pentagonArrow'],
]

const flowShapes = new Map<string, Shape>([
  ['rect', 'rect'], ['rectangle', 'rect'], ['proc', 'rect'], ['process', 'rect'], ['rounded', 'round'],
  ['stadium', 'capsule'], ['terminal', 'capsule'], ['circle', 'ellipse'], ['diam', 'diamond'], ['diamond', 'diamond'],
  ['decision', 'diamond'], ['hex', 'hexagon'], ['hexagon', 'hexagon'], ['prepare', 'preparation'],
  ['cyl', 'cylinder'], ['cylinder', 'cylinder'], ['db', 'cylinder'], ['database', 'cylinder'],
  ['doc', 'document'], ['document', 'document'], ['docs', 'multiDocument'], ['documents', 'multiDocument'],
  ['fr-rect', 'process'], ['subproc', 'process'], ['subprocess', 'process'], ['cloud', 'cloud'],
  ['delay', 'delay'], ['display', 'display'], ['manual-input', 'manualInput'], ['sl-rect', 'manualInput'],
  ['trap-t', 'manualOperation'], ['manual', 'manualOperation'], ['trap-b', 'trapezoid'], ['lean-r', 'parallelogram'],
  ['tri', 'triangle'], ['triangle', 'triangle'], ['bolt', 'lightning'], ['text', 'text'],
])

// 只读取流程节点的 shape 和 label 标量，不解释 YAML 对象或外部图标。
function flowShape(graph: Diagram, id: string, fields: string) {
  let shape: Shape | undefined, label: string | undefined
  while (true) {
    const field = fields.match(/^(shape|label)\s*:\s*("(?:[^"\\]|\\.)*"|[^",{}]+)(?:\s*,\s*|$)/)
    if (!field) fail(graph.line, '节点属性仅支持 shape 和 label，请给包含逗号的文字加双引号。')
    const value = caption(field[2]).replaceAll('\\"', '"')
    if (field[1] === 'shape' && !shape) {
      shape = flowShapes.get(value)
      if (!shape) fail(graph.line, '暂不支持形状 ' + value + '，请使用 rect、diam、doc 或 cyl 等。')
    } else if (field[1] === 'label' && label === undefined) label = value
    else fail(graph.line, '不要重复填写同一个节点属性。')
    if (field[0].length === fields.length) break
    fields = fields.slice(field[0].length)
  }
  const previous = graph.names.get(id)
  return graph.named(id, label ?? previous?.text ?? id, shape ?? previous?.shape ?? 'rect')
}

function flowRow(graph: Diagram, styles: FlowStyles, row: SourceLine) {
  let { text, no } = row
  graph.line = no
  if (styles.read(row)) return
  const direction = text.match(/^direction\s+(TD|TB|LR|RL|BT)$/i)
  if (direction) return graph.groupDirection(direction[1].toUpperCase() as Direction)
  const groupTitle = text.match(/^subgraph\s+(.+)$/i)
  if (groupTitle) {
    const title = groupTitle[1].match(/^[^\s[]+\s*\[(.+)\]$/)?.[1] ?? groupTitle[1]
    return graph.openGroup(caption(title))
  }
  if (text === 'end') return graph.closeGroup()
  const take = (length: number) => { text = text.slice(length).trimStart() }
  function enclosed(left: string, right: string) {
    let quoted = false
    for (let i = left.length; i < text.length; i++) {
      if (text[i] === '"' && text[i - 1] !== '\\') quoted = !quoted
      if (quoted || !text.startsWith(right, i)) continue
      const value = text.slice(left.length, i).trim()
      take(i + right.length)
      return left === '@{' ? value : caption(value)
    }
    fail(no, '缺少结束符 ' + right + '，请检查引号和括号。')
  }
  function node() {
    const id = text.match(/^[\p{L}\p{N}_]+(?:[.-][\p{L}\p{N}_]+)*/u)?.[0]
    if (!id) fail(no, '此处需要节点名称，例如 A[开始]。')
    take(id.length)
    const pair: typeof brackets[number] | undefined = /^\[\/[^\]]*\\\]/.test(text) ? ['[/', '\\]', 'trapezoid']
      : /^\[\\[^\]]*\/\]/.test(text) ? ['[\\', '/]', 'manualOperation'] : brackets.find(([open]) => text.startsWith(open))
    const node = text.startsWith('@{') ? flowShape(graph, id, enclosed('@{', '}'))
      : pair ? graph.named(id, enclosed(pair[0], pair[1]), pair[2]) : graph.named(id)
    while (text.startsWith(':::')) {
      const name = text.match(/^:::([\p{L}\p{N}_]+(?:[.-][\p{L}\p{N}_]+)*)/u)
      if (!name) fail(no, '请在 ::: 之后填写样式类名。')
      styles.bind(id, name[1], no)
      take(name[0].length)
    }
    return node
  }
  function group() {
    const list = [node()]
    while (text.startsWith('&')) { take(1); list.push(node()) }
    return list
  }
  function arrow(): Partial<CanvasEdge> {
    let op = text.match(/^(?:[<ox]?(?:-{2,}|={2,}|-\.+-)[>ox]|[<ox](?:-{2,}|={2,}|-\.+-)|-{3,}|={3,}|-\.+-)/)?.[0]
    let label = ''
    if (op) {
      take(op.length)
      if (text.startsWith('|')) label = enclosed('|', '|')
    } else {
      const start = text.slice(0, 2)
      if (start !== '--' && start !== '-.' && start !== '==') fail(no, '无法识别连线，请使用 -->、---、-.-> 或 ==>。')
      op = start === '-.' ? '.->' : start + '>'
      label = enclosed(start, op)
    }
    return {
      fromEnd: op.startsWith('<') ? 'arrow' : op.startsWith('o') ? 'circle' : op.startsWith('x') ? 'cross' : 'none',
      toEnd: op.endsWith('>') ? 'arrow' : op.endsWith('o') ? 'circle' : op.endsWith('x') ? 'cross' : 'none',
      dash: op.includes('.') ? 'dashed' : 'solid', stroke: op.includes('=') ? 4 : 2,
      ...(label && { label }),
    }
  }
  let from = group()
  while (text) {
    const style = arrow(), to = group()
    for (const a of from) for (const b of to) graph.connect(a, b, style)
    from = to
  }
}

function mindmap(lines: SourceLine[], plant: boolean) {
  const graph = new Diagram()
  const stack: { indent: number; node: TextNode }[] = []
  const indented = plant && lines.every(row => /^\*\s+/.test(row.text))
  let side: 'left' | 'right' = 'right'
  for (let { no, indent, text } of lines) {
    graph.line = no
    let plain = false
    if (plant) {
      const direction = text.match(/^(left|right) side$/i)
      if (direction) {
        if (!stack.length) fail(no, '请先指定根主题。')
        stack.length = 1
        side = direction[1].toLowerCase() === 'left' ? 'left' : 'right'
        continue
      }
      const item = text.match(/^(\*+|\++|-+|#+)(_?)\s+(.+)$/)
      if (!item || item[1].length > stack.length + 1) fail(no, '用 * 开始根主题，每下一级增加一个 *。')
      if (!indented) indent = item[1].length
      if (item[1][0] === '-' || item[1][0] === '+') side = item[1][0] === '-' ? 'left' : 'right'
      plain = !!item[2]
      text = item[3]
    } else {
      if (text.startsWith('::')) fail(no, '导图暂不支持图标或样式指令。')
      const name = text.match(/^[\p{L}\p{N}_.-]*/u)![0]
      const rest = text.slice(name.length)
      const pair = brackets.find(([open]) => rest.startsWith(open))
      if (pair) {
        if (!rest.endsWith(pair[1])) fail(no, '导图主题缺少结束符 ' + pair[1] + '。')
        text = rest.slice(pair[0].length, -pair[1].length)
      }
    }
    if (!caption(text)) fail(no, '请填写主题文字。')
    if (stack.length) {
      if (indent <= stack[0].indent) fail(no, '导图只能有一个根主题，请缩进子主题。')
      const previous = stack.at(-1)!.indent
      while (indent < stack.at(-1)!.indent) stack.pop()
      if (indent === stack.at(-1)!.indent) stack.pop()
      else if (indent < previous) fail(no, '请与同级主题的缩进对齐。')
    }
    const node = graph.create(caption(text), 'mind')
    node.mindLine = 'curve'
    if (!stack.length) Object.assign(node, { fill: '#3370FF', ink: '#FFFFFF', color: '#3370FF', bold: true, stroke: 0 })
    else {
      Object.assign(node, { size: 14, stroke: 1 })
      graph.connect(stack.at(-1)!.node, node, { mind: true, line: 'curve', fromSide: side, toEnd: 'none', color: '#729AEE' })
    }
    if (plain) {
      Object.assign(node, { fill: 'transparent', stroke: 0 })
      delete node.ink
    }
    stack.push({ indent, node })
  }
  if (!stack.length) fail(1, '请至少添加一个导图主题。')
  const sides = new Set(graph.doc.edges.filter(e => e.fromNode === stack[0].node.id).map(e => e.fromSide))
  for (const node of graph.doc.nodes) node.layout = sides.size > 1 ? 'mind-both' : sides.has('left') ? 'mind-left' : 'mind-right'
  return reflowMind(graph.doc)
}

// 只提取纯文本标题，不加载或解释任何 YAML 配置。
function diagramTitle(kind: DiagramKind, lines: SourceLine[]) {
  let heading: SourceLine | undefined
  if (kind === 'mermaid' && lines[0].text === '---') {
    const close = lines.findIndex((line, i) => i > 0 && line.text === '---')
    if (close < 0 || close === lines.length - 1) fail(lines[0].no, '头部需要用 --- 结束，并附上图形代码。')
    for (const line of lines.splice(0, close + 1).slice(1, -1)) {
      const title = line.text.match(/^title\s*:\s*(.+)$/i)
      if (!title || heading) fail(line.no, '离线绘图的头部只支持一行 title 标题。')
      heading = { ...line, text: title[1] }
    }
  }
  const inline = kind === 'mermaid' && lines[0].text.match(/^(pie(?:\s+showData)?)\s+title\s+(.+)$/i)
  if (inline) {
    if (heading) fail(lines[0].no, '请只填写一个图表标题。')
    lines[0].text = inline[1]
    heading = { ...lines[0], text: inline[2] }
  }
  const titleAt = kind === 'plantuml' ? 0 : /^gantt$/i.test(lines[0].text)
    ? lines.findIndex(line => /^title\s+/i.test(line.text)) : 1
  const header = lines[titleAt]
  const title = header?.text.match(/^title\s+(.+)$/i)?.[1]
  if (!title) return heading
  if (heading) fail(header.no, '请只填写一个图表标题。')
  lines.splice(titleAt, 1)
  if (!lines.length) fail(header.no, '标题之后还需填写图形内容。')
  return { ...header, text: title }
}

export function parseDiagram(kind: DiagramKind, source: string): CanvasDocument {
  const lines = sourceLines(kind, source)
  let plantMind = false
  const start = lines[0].text.match(/^@start(uml|mindmap)(?:\s+[\p{L}\p{N}_.-]+)?$/iu)
  if (kind === 'plantuml' && start) {
    const suffix = '@end' + start[1].toLowerCase()
    const end = lines.findIndex(l => l.text.toLowerCase() === suffix)
    if (end < 0) fail(lines[0].no, '缺少 ' + suffix + '。')
    if (end < lines.length - 1) fail(lines[end + 1].no, suffix + ' 后不能继续添加内容。')
    if (lines.length < 3) fail(lines[0].no, '请填写图形内容。')
    lines.pop()
    lines.shift()
    plantMind = suffix === '@endmindmap'
  }
  const header = diagramTitle(kind, lines)
  const doc = plantMind ? mindmap(lines, true) : parseBody(kind, lines)
  if (!header) return doc
  if (doc.nodes.length === 500) fail(header.no, '图元过多，请拆成较小的图。')
  const box = bounds(doc.nodes)!
  const text = new Diagram()
  text.line = header.no
  const node = text.label(caption(header.text))
  doc.nodes.push({ ...node, id: 'title', x: Math.round(box.x + (box.width - node.width) / 2),
    y: box.y - node.height - 16, align: 'center', bold: true, fill: 'transparent' })
  return doc
}

function parseBody(kind: DiagramKind, lines: SourceLine[]) {
  const first = lines[0]
  if (kind === 'plantuml') {
    const directed = /^(?:left to right|top to bottom) direction$/i.test(first.text)
    const start = lines[directed ? 1 : 0]?.text ?? ''
    const legacy = /^\(\*(?:top)?\)/i.test(start)
    if (legacy || /^(?:start$|repeat$|fork$|split$|:.*;$|(?:if|while|switch)\s*\(|(?:partition|group)\s+.+\{$)/i.test(start)) {
      return activity(directed ? lines.slice(1) : lines, legacy, directed && /^left/i.test(first.text))
    }
    if (/^state\s+/i.test(start) || lines.some(row => /^(?:\[\*\]\s*-+>|[\p{L}\p{N}_.-]+\s*-+>\s*\[\*\])/u.test(row.text))) {
      return states(lines, true)
    }
    if (isSequence(lines)) return sequence(lines, true)
    return structure(lines)
  }
  if (/^mindmap$/i.test(first.text)) return mindmap(lines.slice(1), false)
  if (/^pie(?:\s+showData)?$/i.test(first.text)) return pie(lines, /showData/i.test(first.text))
  if (/^timeline$/i.test(first.text)) return timeline(lines)
  if (/^gantt$/i.test(first.text)) return gantt(lines)
  if (/^sequenceDiagram$/i.test(first.text)) return sequence(lines.slice(1), false)
  if (/^erDiagram$/i.test(first.text)) return structure(lines.slice(1), true)
  if (/^stateDiagram(?:-v2)?$/i.test(first.text)) return states(lines)
  if (/^classDiagram(?:-v2)?$/i.test(first.text)) return structure(lines.slice(1))
  const flow = first.text.match(/^(?:flowchart|graph)\s+(TD|TB|LR|RL|BT)(?:\s+(.+))?$/i)
  if (!flow) fail(first.no, '请使用 flowchart、graph、sequenceDiagram、mindmap、pie、timeline、classDiagram、erDiagram、stateDiagram 或 gantt 开头。')
  const graph = new Diagram()
  const styles = new FlowStyles()
  graph.line = first.no
  if (flow[2]) flowRow(graph, styles, { ...first, text: flow[2] })
  for (const row of lines.slice(1)) flowRow(graph, styles, row)
  styles.apply(graph)
  return graph.layout(flow[1].toUpperCase() as Direction)
}
