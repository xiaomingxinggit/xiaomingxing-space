import type { CanvasNode, CanvasEdge } from '../../shared/board-types'
import { fail, type Diagram, type SourceLine } from './codeDiagramLayout'

type Style = Pick<CanvasNode, 'color' | 'ink' | 'fill' | 'stroke' | 'dash'>
type Target = CanvasNode | CanvasEdge

// 只在预览切换主题时区分默认和显式样式，画板文件只存最终数值。
const explicitStyles = new WeakMap<Target, Style>()

export function hasDiagramStyle(item: Target, field: keyof Style) {
  return explicitStyles.get(item)?.[field] !== undefined
}

export function applyStyle(item: Target, patch: Style) {
  Object.assign(item, patch)
  explicitStyles.set(item, { ...explicitStyles.get(item), ...patch })
}

// 将白名单属性映射为画板枚举与数值，不将源字符串传给 CSS。
function parseStyle(styles: string, no: number, edge: boolean) {
  const patch: Style = {}
  for (const part of styles.replaceAll('\\,', ' ').split(',')) {
    const value = part.trim()
    const color = value.match(/^(fill|stroke|color)\s*:\s*#([a-f\d]{3}|[a-f\d]{6})$/i)
    const width = value.match(/^stroke-width\s*:\s*(\d{1,2})px$/)
    const dash = value.match(/^stroke-dasharray\s*:\s*(none|\d{1,3})(?:\s+\d{1,3})?$/)
    if (color) {
      const hex = color[2].length === 3 ? color[2].replace(/./g, '$&$&') : color[2]
      const key = color[1].toLowerCase()
      patch[key === 'stroke' ? 'color' : key === 'color' ? 'ink' : 'fill'] = '#' + hex
    } else if (/^fill\s*:\s*none$/.test(value)) patch.fill = 'transparent'
    else if (width && Number(width[1]) <= 16 && (!edge || Number(width[1]) > 0)) patch.stroke = Number(width[1])
    else if (dash) patch.dash = !Number(dash[1]) ? 'solid' : Number(dash[1]) <= 2 ? 'dotted' : 'dashed'
    else fail(no, '支持十六进制 fill、stroke、color，stroke-dasharray 和 ' + (edge ? 1 : 0) + '–16px 的 stroke-width。')
  }
  return patch
}

type Binding = { key: string; no: number; name: string }
type Override = { key: string; no: number; style: Style }

export class FlowStyles {
  private readonly classes = new Map<string, Style>()
  private readonly bindings: Binding[] = []
  private readonly nodes: Override[] = []
  private readonly edges: Override[] = []
  private readonly defaultEdge: Style = {}

  bind(key: string, name: string, no: number) {
    this.bindings.push({ key, name, no })
  }

  read({ text, no }: SourceLine) {
    const command = text.match(/^(classDef|class|style|linkStyle)\s+([\p{L}\p{N}_.-]+(?:\s*,\s*[\p{L}\p{N}_.-]+)*)\s+(.+)$/iu)
    if (!command) return false
    const kind = command[1].toLowerCase()
    const keys = command[2].split(/\s*,\s*/)
    const value = command[3]
    if (kind === 'class') {
      for (const key of keys) this.bind(key, value, no)
      return true
    }
    const style = parseStyle(value, no, kind === 'linkstyle')
    for (const key of keys) {
      if (kind === 'classdef') this.classes.set(key, { ...this.classes.get(key), ...style })
      else if (kind === 'style') this.nodes.push({ key, no, style })
      else if (key === 'default') Object.assign(this.defaultEdge, style)
      else this.edges.push({ key, no, style })
    }
    return true
  }

  // 全部节点与并列连线展开后再解析引用。局部 style 优先于 class 与默认样式。
  apply(graph: Diagram) {
    const find = (key: string, no: number) => graph.names.get(key) ?? fail(no, '找不到要设置样式的节点 ' + key + '。')
    const assigned = new Set<string>()
    for (const { key, name, no } of this.bindings) {
      const style = this.classes.get(name)
      if (!style) fail(no, '未定义样式类 ' + name + '，请用 classDef 声明。')
      applyStyle(find(key, no), style)
      assigned.add(key)
    }
    const fallback = this.classes.get('default')
    if (fallback) for (const [key, node] of graph.names) if (!assigned.has(key)) applyStyle(node, fallback)
    for (const { key, no, style } of this.nodes) applyStyle(find(key, no), style)
    if (Object.keys(this.defaultEdge).length) for (const edge of graph.doc.edges) applyStyle(edge, this.defaultEdge)
    for (const { key, no, style } of this.edges) {
      const edge = graph.doc.edges[Number(key)]
      if (!/^\d+$/.test(key) || !edge) fail(no, '找不到对应的连线，linkStyle 从 0 开始编号。')
      applyStyle(edge, style)
    }
  }
}
