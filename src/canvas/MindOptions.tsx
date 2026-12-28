import type { ButtonHTMLAttributes } from 'react'
import { mindLines, type CanvasNode, type MindLayout, type MindLine } from '../../shared/board-types'
import { mindPreset, type MindChange } from './mindLayout'
import type { ToolPreset } from './ToolPalette'
import './mind.css'

const layouts: { title: string; items: MindLayout[] }[] = [
  { title: '思维导图', items: ['mind-right', 'mind-left', 'mind-down', 'mind-both'] },
  { title: '树状图', items: ['tree-right', 'tree-left', 'tree-both'] },
  { title: '时间线', items: ['timeline-horizontal', 'timeline-vertical'] },
]
const labels: Record<MindLayout, string> = {
  'mind-right': '向右思维导图', 'mind-left': '向左思维导图', 'mind-down': '纵向思维导图', 'mind-both': '双向思维导图',
  'tree-right': '向右树状图', 'tree-left': '向左树状图', 'tree-both': '双向树状图',
  'timeline-horizontal': '横向时间线', 'timeline-vertical': '纵向时间线',
}
const lines: Record<MindLine, { label: string; path: string }> = {
  curve: { label: '曲线', path: 'M2 19C2 4 22 20 22 5' },
  rounded: { label: '圆角折线', path: 'M2 19H9Q12 19 12 16V8Q12 5 15 5H22' },
  elbow: { label: '直角折线', path: 'M2 19H12V5H22' },
}

type Miniature = { root: [number, number]; branches: string; leaves: string }
const art: Record<Exclude<MindLayout, 'mind-left' | 'tree-left'>, Miniature> = {
  'mind-right': { root: [16, 27], branches: 'M24 27H45M45 9H39Q35 9 35 13V41Q35 45 39 45H45',
    leaves: 'M47 9H68M47 27H68M47 45H68' },
  'mind-down': { root: [40, 9], branches: 'M40 12V39M13 39V29Q13 25 17 25H63Q67 25 67 29V39',
    leaves: 'M6 42H20M33 42H47M60 42H74' },
  'mind-both': { root: [40, 27],
    branches: 'M16 27H32M16 9H21Q25 9 25 13V41Q25 45 21 45H16M48 27H64M64 9H59Q55 9 55 13V41Q55 45 59 45H64',
    leaves: 'M5 9H15M5 27H15M5 45H15M65 9H75M65 27H75M65 45H75' },
  'tree-right': { root: [22, 7], branches: 'M22 11V43Q22 47 26 47H40M22 17Q22 21 26 21H40M22 30Q22 34 26 34H40',
    leaves: 'M40 21H63M40 34H63M40 47H63' },
  'tree-both': { root: [40, 7], branches: 'M40 11V43Q40 47 44 47H56M40 17Q40 21 44 21H56M40 30Q40 34 36 34H24',
    leaves: 'M56 21H73M7 34H24M56 47H73' },
  'timeline-horizontal': { root: [13, 27], branches: 'M20 27H75M34 27V10M51 27V44M68 27V10',
    leaves: 'M27 9H41M44 45H58M61 9H75' },
  'timeline-vertical': { root: [40, 7], branches: 'M40 11V51M40 21H56M40 34H24M40 47H56',
    leaves: 'M56 21H72M8 34H24M56 47H72' },
}

function Preview({ layout, small }: { layout: MindLayout; small?: boolean }) {
  const mirrored = layout === 'mind-left' || layout === 'tree-left'
  const key = layout === 'mind-left' ? 'mind-right' : layout === 'tree-left' ? 'tree-right' : layout
  const { root: [x, y], branches, leaves } = art[key]
  return <svg viewBox="0 0 80 54" fill="none" aria-hidden="true">
    <g transform={mirrored ? 'translate(80 0) scale(-1 1)' : undefined}>
      <path d={branches} stroke="currentColor" strokeWidth={small ? 4 : 1.6} strokeLinejoin="round" />
      <path d={leaves} stroke="currentColor" strokeWidth={small ? 7 : 5} strokeLinecap="round" />
      <rect x={x - 10} y={y - 5} width="20" height="10" rx="3" fill="currentColor" />
    </g>
  </svg>
}

type Bind = (name: string, preset: ToolPreset) => ButtonHTMLAttributes<HTMLButtonElement>

export function MindPalette({ bind, active }: { bind: Bind; active?: CanvasNode['layout'] }) {
  return layouts.map(({ title, items }) => <section key={title} className="wb-mind-choices">
    <h3>{title}</h3>
    <div data-cols="2">
      {items.map(layout => <button key={layout} {...bind(labels[layout], { ...mindPreset(layout), seedMind: true })}
        aria-pressed={active === layout}><Preview layout={layout} /></button>)}
    </div>
  </section>)
}

export function MindOptions({ node, change }: { node: CanvasNode; change: (value: MindChange) => void }) {
  const current = node.layout === 'mind-left' || node.layout === 'mind-both' || node.layout === 'mind'
    ? 'mind-right' : node.layout === 'tree' ? 'mind-down' : node.layout === 'timeline' ? 'timeline-horizontal' : node.layout
  return <div className="wb-mind-options">
    {layouts.map(({ title, items }) => <section key={title}>
      <h3>{title}</h3>
      <div>
        {items.filter(layout => layout !== 'mind-left' && layout !== 'mind-both').map(layout => {
          const name = layout === 'mind-right' ? '横向思维导图' : labels[layout]
          return <button key={layout} title={name} aria-label={name} aria-pressed={current === layout}
            onClick={() => change({ layout })}><Preview layout={layout} small /></button>
        })}
      </div>
    </section>)}
    <section>
      <h3>分支</h3>
      <div>
        {mindLines.map(line => <button key={line} title={lines[line].label} aria-label={lines[line].label}
          aria-pressed={(node.mindLine ?? 'rounded') === line} onClick={() => change({ mindLine: line })}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
            <path d={lines[line].path} />
          </svg>
        </button>)}
      </div>
    </section>
  </div>
}
