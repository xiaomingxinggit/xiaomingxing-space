import type { LineEnd, Shape } from '../../shared/board-types'
import type { TextNode } from './boardModel'
import { caption, Diagram, fail, textWidth, type Direction, type SourceLine } from './codeDiagramLayout'
import { applyStyle } from './codeDiagramStyles'

const shapes = new Map<string, Shape>([
  ['actor', 'actor'], ['usecase', 'ellipse'], ['database', 'cylinder'], ['cloud', 'cloud'],
  ['component', 'component'], ['state', 'round'], ['file', 'document'], ['artifact', 'document'],
])
const declaration = /^(abstract class|class|interface|enum|entity|actor|usecase|component|rectangle|database|node|cloud|file|artifact|object|state)\s+(.+)$/i
const entity = /^(?:"[^"]+"|\([^)]+\)|:[^:]+:|\[[^\]]+\]|[\p{L}\p{N}_]+(?:[.-][\p{L}\p{N}_]+)*(?:<[\p{L}\p{N}_., ?]+>|~[\p{L}\p{N}_., ?]+~)?)/u
const erName = /^(?:"[^"]+"|[\p{L}\p{N}_]+(?:[.-][\p{L}\p{N}_]+)*)(?:\s*\[(?:"[^"]+"|[^\]"]+)\])?/u

function identity(spec: string, no: number) {
  const name = spec.match(entity)?.[0]
  if (!name) fail(no, '请指定名称，包含空格的名称需加双引号。')
  const rest = spec.slice(name.length).trim()
  const alias = rest.match(/^as\s+(.+)$/i)?.[1]
  const label = rest.match(/^\[("[^"]+"|[^\]"]+)\]$/)?.[1]
  if (rest && !alias && !label) fail(no, '无法识别声明，请使用名称或 "名称" as 别名。')
  if (alias && !/^[\p{L}\p{N}_.-]+$/u.test(alias)) fail(no, '别名不能有空格。')
  const generic = name.match(/(?:<([^<>]+)>|~([^~]+)~)$/)
  const plain = generic ? name.slice(0, generic.index) : name
  const text = caption(['(', '[', ':'].includes(plain[0]) ? plain.slice(1, -1) : plain)
  const display = (label ? caption(label) : text) + (generic ? '<' + (generic[1] ?? generic[2]) + '>' : '')
  if (!display || display.includes('\t')) fail(no, '名称不能为空，请用空格代替制表符。')
  return { key: alias ?? text, text: display }
}

function endpoint(graph: Diagram, spec: string, start: boolean) {
  if (spec === '[*]') return graph.create(start ? '开始' : '结束', 'capsule')
  const { key, text } = identity(spec, graph.line)
  const shape = spec.startsWith('(') ? 'ellipse' : spec.startsWith(':') ? 'actor' : spec.startsWith('[') ? 'component' : 'rect'
  return graph.named(key, graph.names.has(key) ? undefined : text, shape)
}

function tip(symbol: string): LineEnd {
  if (symbol === 'o') return 'hollowDiamond'
  if (symbol === '*') return 'diamond'
  if (symbol === '<|' || symbol === '|>') return 'hollowArrow'
  return symbol === '<' || symbol === '>' ? 'arrow' : 'none'
}

const cardinalities = new Map<string, LineEnd>([
  ['||', 'one'], ['|o', 'zeroOrOne'], ['o|', 'zeroOrOne'], ['}o', 'zeroOrMany'], ['o{', 'zeroOrMany'],
  ['}|', 'oneOrMany'], ['|{', 'oneOrMany'], ['only one', 'one'], ['1', 'one'],
  ['one or zero', 'zeroOrOne'], ['zero or one', 'zeroOrOne'], ['zero or more', 'zeroOrMany'],
  ['zero or many', 'zeroOrMany'], ['many(0)', 'zeroOrMany'], ['0+', 'zeroOrMany'],
  ['one or more', 'oneOrMany'], ['one or many', 'oneOrMany'], ['many(1)', 'oneOrMany'], ['1+', 'oneOrMany'],
])
const quantity = '(only one|(?:zero|one) or (?:one|zero|many|more)|many\\([01]\\)|[01]\\+|1)'
const wordRelation = new RegExp('^' + quantity + '\\s+(optionally to|to)\\s+' + quantity + '\\s+(.+)$', 'i')

// 两种语言的 IE 关系使用相同的端点。基数直接写入连接线，改动节点时仍可保留。
function erRelation(graph: Diagram, text: string, mermaid: boolean) {
  const left = text.match(erName)?.[0]
  if (!left) return false
  const tail = text.slice(left.length).trim()
  const symbols = tail.match(/^(\|\||\|o|}o|}\|)\s*(--|\.\.)\s*(\|\||o\||o\{|\|\{)\s*(.+)$/i)
  const link = symbols ?? (mermaid && tail.match(wordRelation))
  if (!link) return false
  const fromEnd = cardinalities.get(link[1].toLowerCase()), toEnd = cardinalities.get(link[3].toLowerCase())
  const right = link[4].match(erName)?.[0]
  if (!fromEnd || !toEnd || !right) fail(graph.line, '请检查 ER 关系两端的基数和实体名称。')
  const rest = link[4].slice(right.length).trim()
  if ((rest && !rest.startsWith(':')) || mermaid && !rest) fail(graph.line, '请在实体关系后用冒号添加说明。')
  const label = caption(rest.slice(1))
  const dash = ['..', 'optionally to'].includes(link[2].toLowerCase()) ? 'dashed' : 'solid'
  graph.connect(endpoint(graph, left, true), endpoint(graph, right, false), {
    fromEnd, toEnd, dash, ...(label && { label }),
  })
  return true
}

function relation(graph: Diagram, line: string) {
  const left = line.match(entity)?.[0]
  if (!left) fail(graph.line, '请使用类、用例、状态或连线语法。')
  let rest = line.slice(left.length).trim()
  if (/^[(:[]/.test(left) && /^as\s+/i.test(rest)) {
    const { key, text } = identity(line, graph.line)
    graph.named(key, text, left.startsWith('[') ? 'component' : left.startsWith(':') ? 'actor' : 'ellipse')
    return
  }
  const start = rest.match(/^"([^"]+)"/)
  if (start) rest = rest.slice(start[0].length).trimStart()
  const op = rest.match(/^(<\||[<*o])?(-+|\.{2,})(\|>|[>*]|o(?=\s|$))?/)
  if (!op) {
    if (!rest && !start && /^[(:[]/.test(left)) return void endpoint(graph, left, true)
    fail(graph.line, '未识别该行，请检查节点、声明或关系符号。')
  }
  rest = rest.slice(op[0].length).trimStart()
  const end = rest.match(/^"([^"]+)"\s+(?=[^:])/)
  if (end) rest = rest.slice(end[0].length).trimStart()
  const right = rest.match(entity)?.[0]
  if (!right) fail(graph.line, '连线缺少目标节点。')
  rest = rest.slice(right.length).trim()
  if (rest && !rest.startsWith(':')) fail(graph.line, '请在关系说明前加冒号。')
  const label = [start?.[1], caption(rest.slice(1)), end?.[1]].filter(Boolean).join(' · ')
  graph.connect(endpoint(graph, left, true), endpoint(graph, right, false), {
    fromEnd: tip(op[1]), toEnd: tip(op[3]), dash: op[2].includes('.') ? 'dashed' : 'solid',
    ...(label && { label }),
  })
}

const attribute = /^[\p{L}_][\p{L}\p{N}_()[\].,-]*\??\s+\*?[\p{L}_][\p{L}\p{N}_()[\].-]*(?:\s+(?:PK|FK|UK)(?:\s*,\s*(?:PK|FK|UK))*)?(?:\s+"[^"]*")?$/iu

function annotate(node: TextNode, tag: string, no: number) {
  if (!tag.trim() || /[\t{}]/.test(tag)) fail(no, '请检查类注解。')
  node.text = '«' + tag.trim() + '» ' + node.text
  const width = textWidth(node.text.split('\n', 1)[0])
  node.width = Math.max(node.width, Math.min(320, width) + 36)
  const lines = Math.ceil(width / 320)
  if (node.rowHeights) {
    const height = Math.max(node.rowHeights[0], lines * 26 + 18)
    node.height += height - node.rowHeights[0]
    node.rowHeights[0] = height
  } else node.height = Math.max(node.height, lines * 26 + 34)
  if (node.height > 10_000) fail(no, '注解过长，请缩短内容。')
}

// 类和实体对应原生单列表格。每个成员一个单元格，仍可用画板的表格工具修改。
function member(node: TextNode, text: string, no: number, er = false) {
  for (const value of er ? [text] : text.split(';')) {
    let row = value.trim()
    if (!row) continue
    if (er && !attribute.test(row)) fail(no, '请按“类型 字段名”填写属性，可追加 PK、FK、UK 和双引号备注。')
    const tag = !er && row.match(/^<<([^<>]+)>>$/)
    if (tag) {
      annotate(node, tag[1], no)
      continue
    }
    if (!er && /^--+$/.test(row)) {
      for (let i = 1; i < (node.rows ?? 1); i++) {
        const styles = node.cellStyles ??= {}
        styles[i + ',0'] = { ...styles[i + ',0'], bold: true }
      }
      continue
    }
    const modifier = !er && row.match(/^\{(static|classifier|abstract)\}\s*/i)
    if (modifier) {
      row = row.slice(modifier[0].length)
      if (!row) fail(no, '请在修饰符后填写成员。')
      const key = (node.rows ?? 1) + ',0'
      const styles = node.cellStyles ??= {}
      styles[key] = modifier[1].toLowerCase() === 'abstract' ? { italic: true } : { underline: true }
    }
    if (/[{}\t]/.test(row) || node.text.includes('\n') && !node.rows) fail(no, '每个成员应单独写一行。')
    if ((node.rows ?? 1) >= 24) fail(no, '一个类或实体最多可添加 23 个成员。')
    const length = textWidth(row)
    node.rowHeights ??= [node.height - 16]
    node.rowHeights.push(Math.ceil(length / 320) * 24 + 12)
    node.text += '\n' + row
    node.rows = (node.rows ?? 1) + 1
    node.cols = 1
    node.shape = 'table'
    node.headerRow = true
    node.width = Math.max(node.width, Math.min(320, length) + 36)
    node.height = node.rowHeights.reduce((sum, height) => sum + height, 0)
    if (node.height > 10000) fail(no, '成员文字太长，请缩短内容。')
    node.align = 'left'
    node.stroke = 1
  }
}

export function structure(lines: SourceLine[], er = false) {
  const graph = new Diagram()
  let direction: Direction = 'TD'
  let block: { node: TextNode; no: number } | undefined
  for (let index = 0; index < lines.length; index++) {
    const { no, text } = lines[index]
    graph.line = no
    if (block) {
      const closed = text.endsWith('}')
      member(block.node, closed ? text.slice(0, -1) : text, no, er)
      if (closed) block = undefined
      continue
    }
    const note = graph.readNote(lines, index)
    if (note !== undefined) {
      index = note
      continue
    }
    const dir = text.match(/^direction\s+(TD|TB|LR|RL|BT)$/i)
    const group = text.match(/^(?:package|rectangle|namespace|folder|frame|node|cloud)\s+(.+)\{$/i)
    const item = (er ? 'entity ' + text : text).match(declaration)
    const field = text.match(/^([\p{L}\p{N}_.-]+)\s*:\s*(.+)$/u)
    const annotation = !er && text.match(/^<<([^<>]+)>>\s+([\p{L}\p{N}_.-]+)$/u)
    if (dir) direction = dir[1].toUpperCase() as Direction
    else if (/^left to right direction$/i.test(text)) direction = 'LR'
    else if (/^top to bottom direction$/i.test(text)) direction = 'TD'
    else if (group) graph.openGroup(caption(group[1]))
    else if (text === '}') graph.closeGroup()
    else if (annotation) {
      const node = graph.names.get(annotation[2])
      if (!node) fail(no, '请先声明要添加注解的类。')
      annotate(node, annotation[1], no)
    } else if (erRelation(graph, text, er)) continue
    else if (/^\(\)\s+/.test(text)) {
      const { key, text: name } = identity(text.slice(2).trim(), no)
      graph.named(key, name, 'ellipse')
    } else if (item && entity.test(item[2])) {
      const kind = item[1].toLowerCase()
      const start = item[2].indexOf('{')
      let spec = (start < 0 ? item[2] : item[2].slice(0, start)).trim()
      const color = !er && spec.match(/\s+#([a-f\d]{3}|[a-f\d]{6})$/i)
      if (color) spec = spec.slice(0, color.index)
      const tag = !er && spec.match(/\s+<<([^<>]+)>>$/)
      if (tag) spec = spec.slice(0, tag.index)
      const parts = spec.split(/\s+(extends|implements)\s+/i)
      const { key, text: name } = identity(parts[0], no)
      const display = er && key === name ? graph.names.get(key)?.text ?? name : name
      const title = ['interface', 'enum', 'abstract class'].includes(kind) ? '«' + kind + '» ' + name : display
      const node = graph.named(key, title, shapes.get(kind) ?? 'rect')
      if (color) applyStyle(node, { fill: '#' + (color[1].length === 3 ? color[1].replace(/./g, '$&$&') : color[1]) })
      if (tag) annotate(node, tag[1], no)
      for (let i = 1; i < parts.length; i += 2) {
        for (const base of parts[i + 1].split(/,(?![^<>]*>)/)) graph.connect(endpoint(graph, base.trim(), true), node, {
          fromEnd: 'hollowArrow', toEnd: 'none', dash: parts[i].toLowerCase() === 'implements' ? 'dashed' : 'solid',
        })
      }
      if (start >= 0) {
        const body = item[2].slice(start + 1).trim()
        if (body.endsWith('}')) member(node, body.slice(0, -1), no, er)
        else {
          member(node, body, no, er)
          block = { node, no }
        }
      }
    } else if (field) member(graph.named(field[1]), field[2], no)
    else relation(graph, text)
  }
  if (block) fail(block.no, '类或实体声明缺少结束的 }。')
  return graph.layout(direction)
}
