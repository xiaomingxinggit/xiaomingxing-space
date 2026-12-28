import { useMemo, useState } from 'react'
import type { CanvasDocument, CanvasEdge, CanvasNode } from '../../shared/board-types'
import { BoardDialog } from './BoardControls'
import { BoardIcon } from './BoardIcon'
import { BoardPreview } from './TemplateGallery'
import { showDocument } from './boardCommands'
import { templates } from './illustrations'

function theme(name: string, ink: string, accents: string[]) {
  const colors = accents.map(color => ({
    color,
    fill: color.replace(/[\da-f]{2}/gi, part => Math.round(255 * .84 + parseInt(part, 16) * .16).toString(16)),
  }))
  return { name, ink, colors }
}

export const themes = [
  theme('经典蓝', '#193155', ['#245BD6', '#159C97', '#8158DD', '#E69532']),
  theme('松石绿', '#133E3D', ['#127A71', '#409B6A', '#3D8FAE', '#D6A13F']),
  theme('日落橙', '#59302D', ['#B84726', '#D88731', '#D45879', '#785EA9']),
  theme('鸢尾紫', '#33245F', ['#7042BD', '#5878D4', '#BB5D9B', '#268E92']),
  theme('低饱和', '#34394A', ['#506787', '#688D82', '#B1756A', '#93799C']),
  theme('黑白灰', '#25292F', ['#343B46', '#596373', '#7C8594', '#A1A9B2']),
]
type Theme = typeof themes[number]

// 只改配色，不重建元素或改变选区。显式传入空数组时不扩展到整张画板。
export function applyTheme(doc: CanvasDocument, style: Theme, selection?: readonly string[]): CanvasDocument {
  const ids = selection && new Set(selection)
  const canEdit = (item: CanvasNode | CanvasEdge) => !item.locked && (!ids || ids.has(item.id))
  const children = new Set(doc.edges.filter(e => e.mind).map(e => e.toNode))
  const { colors, ink } = style
  const primary = colors[0].color
  let changed = false
  function paint<T extends CanvasNode | CanvasEdge>(item: T, patch: Pick<CanvasNode, 'color' | 'fill' | 'ink'>): T {
    if (Object.entries(patch).every(([field, value]) => item[field as keyof typeof patch] === value)) return item
    changed = true
    return { ...item, ...patch }
  }
  // 同一底色的图形沿用同一色组，保留原有分类。
  const groups = new Map<string, number>()
  const nodes = doc.nodes.map(n => {
    if (!canEdit(n) || n.type === 'file' || n.shape === 'anchor' || n.shape === 'emoji') return n
    if (n.shape === 'pen') return paint(n, { color: n.highlighter ? colors[1].color : primary })
    const text = !n.shape || n.shape === 'text'
    if (n.fill === 'transparent' || (!n.fill && (text || n.shape === 'frame'))) {
      return paint(n, text ? { ink } : { color: primary, ink })
    }
    if (n.shape === 'mind' && !children.has(n.id)) return paint(n, { fill: primary, color: primary, ink: '#FFFFFF' })
    const key = n.fill?.toLowerCase() ?? n.shape ?? 'text'
    if (!groups.has(key)) groups.set(key, groups.size % colors.length)
    return paint(n, { ...colors[groups.get(key)!], ink })
  })
  const edges = doc.edges.map(e => {
    if (!canEdit(e)) return e
    return paint(e, e.label ? { color: primary, ink, fill: e.fill === 'transparent' ? 'transparent' : '#FFFFFF' }
      : { color: primary })
  })
  return changed ? { ...doc, nodes, edges } : doc
}

function previewOf(doc: CanvasDocument, selection?: string[]) {
  const visible = showDocument(doc)
  const ids = selection && new Set(selection)
  if (ids) for (const e of visible.edges) {
    if (ids.has(e.id)) { ids.add(e.fromNode); ids.add(e.toNode) }
  }
  const nodes = visible.nodes.filter(n => n.type !== 'file' && (!ids || ids.has(n.id)))
  const present = new Set(nodes.map(n => n.id))
  const edges = visible.edges.filter(e => present.has(e.fromNode) && present.has(e.toNode))
  if (!nodes.some(n => n.shape !== 'anchor') && !edges.length) return
  return { ...doc, nodes, edges }
}

export function BoardTheme({ doc, selection, apply, close }: {
  doc: CanvasDocument; selection: string[]; apply: (doc: CanvasDocument) => void; close: () => void
}) {
  const [choice, setChoice] = useState(themes[0])
  const [onlySelected, setOnlySelected] = useState(selection.length > 0)
  const scope = onlySelected ? selection : undefined
  const result = useMemo(() => applyTheme(doc, choice, scope), [doc, choice, scope])
  const example = useMemo(() => templates[0].create({ x: 0, y: 0 }), [])
  const preview = useMemo(() => previewOf(result, scope), [result, scope])
  return <BoardDialog name="theme" title="主题" close={close}>
    <div className="wb-theme-preview">
      <BoardPreview doc={preview ?? applyTheme(example, choice)} />
      {!preview && <span>示例预览</span>}
    </div>
    <div className="wb-theme-options" role="group" aria-label="主题配色">
      {themes.map(item => <button key={item.name} aria-pressed={choice === item} onClick={() => setChoice(item)}>
        <span>{item.colors.map(c => <i key={c.color} style={{ background: c.color }} />)}</span>
        {item.name}{choice === item && <BoardIcon name="check" />}
      </button>)}
    </div>
    <div className="wb-theme-scope" role="group" aria-label="应用范围">
      <button aria-pressed={!onlySelected} onClick={() => setOnlySelected(false)}>全画板</button>
      <button aria-pressed={onlySelected} disabled={!selection.length} onClick={() => setOnlySelected(true)}>仅所选</button>
    </div>
    <footer>
      <p>{result === doc ? '当前范围没有可更改的配色' : '附件和锁定元素保持原样'}</p>
      <button onClick={close}>取消</button>
      <button disabled={result === doc} onClick={() => apply(result)}>应用主题</button>
    </footer>
  </BoardDialog>
}
