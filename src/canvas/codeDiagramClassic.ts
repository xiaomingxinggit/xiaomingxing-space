import type { CanvasDocument } from '../../shared/board-types'
import { hasDiagramStyle, type DiagramKind } from './codeDiagramParser'

const ordinary = new Set(['#EDF3FF', '#E6F8F1', '#FFF5D9', '#F3EFFE', '#3370FF', '#F3F6FB'])
const classicSeries = ['#8262CE', '#26A098', '#EF9763', '#CA6498', '#587FAF', '#B69E3A',
  '#985BA3', '#5E9C58', '#4878C3', '#B35554', '#8E7EBF', '#377A8C']

// 同一扇区的笔迹和图例共用色号。时间线和甘特图则保留里程碑与任务的状态色。
export function classicDiagram(doc: CanvasDocument, kind: DiagramKind): CanvasDocument {
  const mermaid = kind === 'mermaid'
  const color = mermaid ? '#9370DB' : '#25272B'
  const fill = mermaid ? '#ECECFF' : '#F1F1F1'
  const palette = new Map<string, string>()
  const nodes = doc.nodes.map(n => {
    if (n.shape === 'pen' && n.color) {
      const tint = palette.get(n.color) ?? classicSeries[palette.size % classicSeries.length]
      palette.set(n.color, tint)
      return { ...n, color: tint }
    }
    if (n.shape === 'anchor' || !n.fill || !ordinary.has(n.fill) && !hasDiagramStyle(n, 'fill')) return n
    return { ...n,
      fill: hasDiagramStyle(n, 'fill') ? n.fill : fill,
      color: hasDiagramStyle(n, 'color') ? n.color : color,
      stroke: hasDiagramStyle(n, 'stroke') ? n.stroke : 1,
      ink: hasDiagramStyle(n, 'ink') || hasDiagramStyle(n, 'fill') ? n.ink : '#24252B',
    }
  })
  const edges = doc.edges.map(e => {
    if (e.color && palette.has(e.color)) return { ...e, color: palette.get(e.color) }
    if (e.color !== '#647B9D' || (e.stroke ?? 1) > 2) return e
    return { ...e, color: hasDiagramStyle(e, 'color') ? e.color : '#383A40', stroke: hasDiagramStyle(e, 'stroke') ? e.stroke : 1 }
  })
  return { ...doc, nodes, edges }
}
