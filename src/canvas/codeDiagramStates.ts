import type { CanvasDocument } from '../../shared/board-types'
import type { TextNode } from './boardModel'
import { caption, Diagram, fail, placeRegion, region, type Region, type Direction, type SourceLine } from './codeDiagramLayout'

function place(graph: Diagram, child: Region) {
  placeRegion(child)
  const { doc, line } = child
  graph.line = line
  const children = new Map<string, TextNode>()
  for (const { id, ...node } of doc.nodes) {
    const child = graph.create('', 'anchor')
    Object.assign(child, node)
    children.set(id, child)
  }
  for (const { id, fromNode, toNode, ...style } of doc.edges) {
    graph.connect(children.get(fromNode)!, children.get(toNode)!, style)
  }
}

const transition = /^(\[\*\]|[\p{L}\p{N}_.-]+?)\s*(-+>)\s*(\[\*\]|[\p{L}\p{N}_.-]+)(?:\s*:\s*(.+))?$/u
const declaration = /^(?:state\s+)?(?:"([^"]+)"\s+as\s+)?([\p{L}\p{N}_.-]+)(?:\s*<<(choice|fork|join)>>)?(?:\s*:\s*(.+))?$/iu

export function states(lines: SourceLine[], plant = false) {
  let index = plant ? 0 : 1
  function parse(start: number, depth: number, direction: Direction = 'TD'): CanvasDocument {
    if (depth > 10) fail(start, '复合状态最多嵌套 10 层。')
    const graph = new Diagram()
    const regions: Region[] = []
    let closed = false
    graph.line = start
    while (index < lines.length) {
      const { text, no } = lines[index++]
      graph.line = no
      if (text === '}') {
        if (!depth) fail(no, '没有需要结束的复合状态。')
        closed = true
        break
      }
      const note = graph.readNote(lines, index - 1)
      if (note !== undefined) {
        index = note + 1
        continue
      }
      if (plant && /^(?:left to right|top to bottom) direction$/i.test(text)) {
        direction = /^left/i.test(text) ? 'LR' : 'TD'
        continue
      }
      const dir = text.match(/^direction\s+(TD|TB|BT|LR|RL)$/i)
      if (dir) {
        direction = dir[1].toUpperCase() as Direction
        continue
      }
      const link = text.match(transition)
      if (link && (plant || link[2] === '-->')) {
        const from = link[1] === '[*]' ? graph.create('开始', 'capsule') : graph.named(link[1])
        const to = link[3] === '[*]' ? graph.create('结束', 'capsule') : graph.named(link[3])
        graph.connect(from, to, link[4] ? { label: caption(link[4]) } : {})
        continue
      }
      const compound = /^state\s+.+\{$/i.test(text)
      const item = (compound ? text.slice(0, -1).trim() : text).match(declaration)
      if (!item) fail(no, '请使用状态名、state "说明" as 别名或 A --> B : 说明。')
      const [, name, id, marker, description] = item
      if (graph.names.get(id)?.shape === 'frame') fail(no, '请在复合状态前声明名称，避免重复定义。')
      const display = plant && description
        ? (name ?? graph.names.get(id)?.text ?? id) + '\n' + caption(description)
        : name ?? (description && caption(description))
      const node = graph.named(id, display)
      if (compound) regions.push(region(node, parse(no, depth + 1, plant ? direction : 'TD'), no))
      else if (marker?.toLowerCase() === 'choice') graph.named(id, node.text, 'diamond')
      else if (marker) Object.assign(node, { text: '', shape: 'rect', fill: '#20324E', stroke: 0, width: 84, height: 8 })
    }
    if (depth && !closed) fail(start, '复合状态缺少结束的 }。')
    graph.layout(direction)
    for (const child of regions) place(graph, child)
    return graph.doc
  }
  return parse(lines[0].no, 0)
}
