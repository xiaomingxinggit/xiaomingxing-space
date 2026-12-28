import { useEffect, useId, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react'
import { BoardIcon } from './BoardIcon'
import type { ToolPreset } from './ToolPalette'
import './penTray.css'

const defaults = {
  pen: { color: '#F54A45', stroke: 2 },
  highlighter: { color: '#FFD51A', stroke: 24 },
}
type Brush = keyof typeof defaults | 'eraser'
type Popup = 'width' | 'color'
const brushes = [
  { kind: 'pen', name: '普通画笔', shortcut: 'P' },
  { kind: 'highlighter', name: '荧光笔', shortcut: 'Shift+P' },
  { kind: 'eraser', name: '橡皮擦', shortcut: 'E' },
] as const
const inks = [
  ['黑色', '#1F2329'], ['灰色', '#646A73'], ['浅灰色', '#BBBFC4'], ['紫色', '#7F3BF5'], ['蓝色', '#3370FF'],
  ['绿色', '#34C724'], ['黄色', defaults.highlighter.color], ['橙色', '#FF8800'], ['红色', defaults.pen.color],
]

export function inkPreset(kind: Brush, color?: string, stroke?: number): ToolPreset {
  if (kind === 'eraser') return { tool: 'eraser' }
  const ink = { color: color ?? defaults[kind].color, stroke: stroke ?? defaults[kind].stroke }
  return { tool: 'pen', node: kind === 'highlighter' ? { ...ink, highlighter: true, opacity: .4 } : ink }
}

// 入口和快捷键只需指定笔型。切换时沿用本次打开画板期间各自的设置。
export function usePens() {
  const [pens, setPens] = useState(defaults)
  function resolvePen(next: ToolPreset) {
    if (next.tool !== 'pen') return next
    const kind = next.node?.highlighter ? 'highlighter' : 'pen'
    const previous = pens[kind]
    const color = next.node?.color ?? previous.color
    const stroke = next.node?.stroke ?? previous.stroke
    if (color !== previous.color || stroke !== previous.stroke) setPens({ ...pens, [kind]: { color, stroke } })
    return inkPreset(kind, color, stroke)
  }
  return { pens, resolvePen }
}

type Props = {
  pens: typeof defaults
  preset: ToolPreset
  choose: (next: ToolPreset) => void
}

export function PenTray({ pens, preset, choose }: Props) {
  const root = useRef<HTMLDivElement>(null)
  const id = useId()
  const [popup, setPopup] = useState<Popup>()
  const mode = preset.tool === 'eraser' ? 'eraser' : preset.node?.highlighter ? 'highlighter' : 'pen'
  const disabled = mode === 'eraser'
  const { color, stroke } = pens[disabled ? 'pen' : mode]
  const max = mode === 'highlighter' ? 64 : 16
  useEffect(() => setPopup(undefined), [mode])
  useEffect(() => {
    if (!popup) return
    function outside(event: PointerEvent) {
      if (!root.current?.contains(event.target as Node)) setPopup(undefined)
    }
    document.addEventListener('pointerdown', outside)
    return () => document.removeEventListener('pointerdown', outside)
  }, [popup])

  function key(event: KeyboardEvent) {
    if (event.nativeEvent.isComposing) return
    if (event.key === 'Escape' && popup) {
      event.preventDefault()
      root.current?.querySelector<HTMLButtonElement>('button[aria-expanded=true]')?.focus()
      setPopup(undefined)
    }
    if (event.key === ' ' || event.key === 'Enter') event.stopPropagation()
    // 调整滑杆后仍能用快捷键切笔，其他按键交给原生输入控件。
    if (event.target instanceof HTMLInputElement && !event.ctrlKey && !event.metaKey && !event.altKey
      && ['p', 'e'].includes(event.key.toLowerCase())) event.target.blur()
  }
  function toggle(which: Popup) {
    return {
      disabled, 'aria-expanded': popup === which, 'aria-controls': popup === which ? id : undefined,
      onClick: () => setPopup(popup === which ? undefined : which),
    }
  }

  return <div className="wb-pen-tray" ref={root} role="toolbar" aria-label="画笔工具" onKeyDown={key}>
    <div className="wb-pen-brushes">
      {brushes.map(({ kind, name, shortcut }) => <button key={kind} aria-label={name} aria-keyshortcuts={shortcut}
        title={name + ' (' + shortcut + ')'} aria-pressed={mode === kind}
        onClick={() => {
          setPopup(undefined)
          choose(kind === 'eraser' ? inkPreset(kind) : inkPreset(kind, pens[kind].color, pens[kind].stroke))
        }}>
        <BrushArt kind={kind} color={kind === 'eraser' ? undefined : pens[kind].color} />
      </button>)}
    </div>
    <i aria-hidden="true" />
    <div className="wb-pen-setting">
      <button aria-label="粗细" title="粗细" {...toggle('width')}>
        <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true" fill="currentColor">
          <path d="M1 2h16v1H1zM1 7h16v2H1zM1 13h16v3H1z" />
        </svg>
        <BoardIcon name="down" />
      </button>
      {popup === 'width' && <div id={id} className="wb-pen-popup" role="group" aria-label="画笔粗细">
        <h3>粗细<span>{stroke}px</span></h3>
        <input type="range" aria-label="粗细" min={1} max={max} value={stroke} aria-valuetext={stroke + 'px'}
          style={{ '--progress': (stroke - 1) / (max - 1) * 100 + '%' } as CSSProperties}
          onChange={e => choose(inkPreset(mode, color, e.currentTarget.valueAsNumber))} />
      </div>}
    </div>
    <div className="wb-pen-setting">
      <button aria-label="颜色" title="颜色" {...toggle('color')}>
        <i style={{ background: disabled ? 'currentColor' : color }} />
        <BoardIcon name="down" />
      </button>
      {popup === 'color' && <div id={id} className="wb-pen-popup" role="group" aria-label="画笔颜色">
        <h3>颜色</h3>
        <div className="wb-pen-colors">
          {inks.map(([name, ink]) => <button key={ink} aria-label={name} title={name} aria-pressed={ink === color}
            onClick={() => { choose(inkPreset(mode, ink, stroke)); setPopup(undefined) }}>
            <i style={{ background: ink }} />
          </button>)}
          <label title="自定义颜色">
            <BoardIcon name="plus" />
            <input type="color" aria-label="自定义颜色" value={color}
              onChange={e => choose(inkPreset(mode, e.currentTarget.value.toUpperCase(), stroke))} />
          </label>
        </div>
      </div>}
    </div>
    <button className="wb-pen-close" title="退出画笔 (Esc)" aria-label="退出画笔" aria-keyshortcuts="Escape"
      onClick={() => choose({ tool: 'select' })}><BoardIcon name="close" /></button>
  </div>
}

function BrushArt({ kind, color }: { kind: Brush; color?: string }) {
  const id = useId()
  const shade = 'url(#' + id + '-shade)'
  const body = 'url(#' + id + '-body)'
  const tip = kind === 'pen' ? 'M12.5 8 14 1q1-2 2 0l1.5 7Z' : 'M8 7 20.5.5Q22 0 22 2v15H8Z'
  const band = kind === 'pen' ? 'M4 44q11-1 22 0v3q-11-1-22 0Z' : 'M2 36q13-1 26 0v9q-13-1-26 0Z'
  return <svg width="30" height="78" viewBox="0 0 30 78" aria-hidden="true" fill={color}>
    <defs>
      <linearGradient id={id + '-shade'}>
        <stop stopColor="#4b3218" stopOpacity=".16" />
        <stop offset=".28" stopColor="white" stopOpacity=".32" />
        <stop offset=".56" stopColor="white" stopOpacity="0" />
        <stop offset=".94" stopColor="#2b1a16" stopOpacity=".17" />
        <stop offset="1" stopColor="#fff" stopOpacity=".2" />
      </linearGradient>
      <linearGradient id={id + '-body'}>
        <stop stopColor="#c0c5cd" />
        <stop offset=".1" stopColor="#e7ebef" />
        <stop offset=".3" stopColor="white" />
        <stop offset=".52" stopColor="#fafbfc" />
        <stop offset=".93" stopColor="#cbd0d8" />
        <stop offset="1" stopColor="#e2e5ea" />
      </linearGradient>
    </defs>
    {kind === 'eraser' ? <>
      <rect x="3" width="24" height="32" rx="5" fill="#ffabb4" opacity=".84" />
      <rect x="3" width="24" height="32" rx="5" fill={shade} />
      <path d="M5.5 4q1-2.4 4-2.4h12" fill="none" stroke="white" strokeLinecap="round" opacity=".52" />
      <path d="M2 20q13-1.5 26 0v58H2Z" fill={body} />
      <path d="M2 20q13-1.5 26 0" fill="none" stroke="#868f9c" opacity=".34" />
      <path d="M2 21q13-1.5 26 0" fill="none" stroke="white" opacity=".65" />
    </> : <>
      <path d={tip} />
      <path d={tip} fill={shade} />
      {kind === 'pen'
        ? <path d="M4 78V40q0-4 1-7L12.5 8q2.5-.8 5 0L25 33q1 3 1 7v38Z" fill={body} stroke="#adb3bc" strokeOpacity=".44" strokeWidth=".6" />
        : <>
          <path d="M8 7 22 1v2L8 9Z" fill="#fff" opacity=".28" />
          <path d="M2 78V31q0-2 1-4l3-6v-6a1 1 0 0 1 1-1h16a1 1 0 0 1 1 1v6l3 6q1 2 1 4v47Z" fill={body} />
          <path d="M6 15q9-1 18 0v1.5q-9-1-18 0Z" fill="#444c58" opacity=".1" />
        </>}
      <path d={band} />
      <path d={band} fill={shade} />
      {kind === 'pen'
        ? <path d="M4 44q11-1 22 0" fill="none" stroke="#48291e" opacity=".18" />
        : <path d="M2 37q13-1.5 26 0" stroke="white" opacity=".43" fill="none" />}
    </>}
  </svg>
}
