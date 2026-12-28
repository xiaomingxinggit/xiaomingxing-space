import type { Shape } from '../../shared/board-types'
import { BoardIcon, type SymbolName } from './BoardIcon'
import { shapeIcon } from './shapes'

const paths = {
  text: 'M3 6V3.5h18V6M12 4v16m-3 0h6',
  sticky: 'M4.5 3h15Q21 3 21 4.5V15l-6 6H4.5Q3 21 3 19.5v-15Q3 3 4.5 3Z',
  frame: 'M2 3h10v7H2zM16 5h5q1 0 1 1v13q0 1-1 1H5q-1 0-1-1v-5',
  mind: 'M7.8 3h-.7Q4.5 3 4.5 6v3q0 3-3 3 3 0 3 3v3q0 3 3.3 3M11 3h11M11 12h11M11 21h11',
  emoji: 'M13 21a9.6 9.6 0 1 1 8-8M8.6 9.3v1m6-.9v1M8.5 14a4.5 4.5 0 0 0 4.4 1.6M19 15v7m-3.5-3.5h7',
  image: 'M3 3H21V21H3Z',
  dots: 'M4 4h.1M12 4h.1M20 4h.1M4 12h.1M12 12h.1M20 12h.1M4 20h.1M12 20h.1M20 20h.1',
  line: 'm3 20 17-17',
  straight: 'm3 20 17-17M12 3h8v8',
  curve: 'M2 20C18 20 6 8 21 8M16 3l5 5-5 5',
  highlighter: 'm5 13 9.8-10a2 2 0 0 1 3 0L21 6.2a2 2 0 0 1 0 3L11 19l-6-6ZM7 15l-4 4v2h4l3-4m4 4h7',
  eraser: 'm3 13 10-10a2 2 0 0 1 3 0l5 5a2 2 0 0 1 0 3L11 21H8l-5-5a2 2 0 0 1 0-3ZM8 8l8 8m-6 5h11',
  tree: 'M8 3h8v5H8zM12 8v4M5 15v-3h14v3M2 15h6v5H2ZM16 15h6v5h-6z',
  timeline: 'M2 12h20M6 12V8M3 4h6v4H3zM17 12v4M14 16h6v4h-6z',
  theme: 'M12 2a10 10 0 0 0 0 20q4 0 2.5-3.5T17 15h1q4 0 4-4a10 10 0 0 0-10-9Z',
  mermaid: 'M8 3h8v5H8zM3 16h7v5H3zM15 16h6v5h-6zM12 8v4H6v4M12 12h6v4',
  plantuml: 'M3 4h7v5H3zM14 4h7v5h-7zM6 12v8m12-8v8M8 15h7l-2-2m2 2-2 2',
}

export type PaletteSymbol = SymbolName | keyof typeof paths

export function PaletteIcon({ name }: { name: PaletteSymbol }) {
  if (!Object.hasOwn(paths, name)) return <BoardIcon name={name as SymbolName} />
  return <svg className="wb-icon" viewBox="0 0 24 24" fill="none" aria-hidden="true" stroke="currentColor"
    strokeLinecap={name === 'text' ? 'square' : 'round'} strokeLinejoin="round"
    strokeWidth={name === 'dots' ? 4.2 : name === 'text' ? 2.2 : 2}>
    <path d={paths[name as keyof typeof paths]} />
    {name === 'theme' && <g fill="currentColor" stroke="none">
      <circle cx="7" cy="12" r="1.5" /><circle cx="11" cy="7.5" r="1.5" /><circle cx="17" cy="9" r="1.5" />
    </g>}
    {name === 'sticky' && <path d="M21 14.3H15q-.7 0-.7.7v6Z" fill="currentColor" stroke="none" />}
    {name === 'image' && <g fill="currentColor" stroke="none">
      <circle cx="7.7" cy="7.8" r="1.5" /><path d="M6 17.7V16l3.7-3.5 2.6 2.3L18 9.5v8.2Z" />
    </g>}
  </svg>
}

export function ShapeIcon({ shape, size = 22 }: { shape: Shape; size?: number }) {
  const square = ['ellipse', 'rect', 'diamond', 'pentagon', 'star', 'octagon', 'plus'].includes(shape)
  const width = shape === 'cylinder' ? 17 : square && shape !== 'diamond' ? 18 : 20
  const height = square ? width : shape === 'cylinder' ? 20 : shape === 'capsule' ? 13 : 16
  const y = shape === 'roundCallout' ? 0 : 10 - height / 2
  return <svg viewBox="-1 -1 22 22" width={size} height={size} fill="none" aria-hidden="true"
    stroke="currentColor" strokeWidth={size < 20 ? 2 : 1.7} strokeLinecap="round" strokeLinejoin="round">
    <path d={shapeIcon(shape, width, height)} transform={'translate(' + (10 - width / 2) + ' ' + y + ')'} />
  </svg>
}
