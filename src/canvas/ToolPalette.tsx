import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type MouseEvent,
  type PointerEvent as ReactPointer } from 'react'
import type { CanvasDocument, CanvasEdge, CanvasNode, Point, Shape } from '../../shared/board-types'
import type { Tool } from './useBoardPointer'
import { PaletteIcon, ShapeIcon, type PaletteSymbol } from './PaletteIcon'
import { MaterialBrowser, type MaterialPage } from './MaterialBrowser'
import { stickies } from './figurePaint'
import { basicShapes, moreShapes as extraShapes } from './shapes'
import { MindPalette } from './MindOptions'
import { mindPreset } from './mindLayout'
import './palette.css'

export type ToolPreset = {
  tool: Tool
  node?: Partial<CanvasNode>
  edge?: Partial<CanvasEdge>
  text?: string
  ratio?: number
  seedMind?: boolean
}

type Props = {
  tool: Tool
  preset?: ToolPreset
  choose: (preset: ToolPreset, dropAt?: Point) => void
  disabled: boolean
  templates: () => void
  upload: (media: boolean) => void
  files: () => void
  openExtra?: (kind: 'theme' | 'mermaid' | 'plantuml') => void
  moreShapes: boolean
  insert: (part: CanvasDocument, point?: Point) => void
  setMoreShapes: (value: boolean | MaterialPage) => void
}

export function tablePreset(rows: number, cols: number): ToolPreset {
  return { tool: 'table', node: { rows, cols, size: 14, align: 'left', vertical: 'top', fill: 'transparent', color: '#DEE0E3', stroke: 1 } }
}

const lines = [
  { name: '直线', icon: 'line', line: 'straight', toEnd: 'none' },
  { name: '直箭头', icon: 'straight', line: 'straight', toEnd: 'openArrow' },
  { name: '折线箭头', icon: 'arrow', line: 'rounded', toEnd: 'openArrow' },
  { name: '曲线箭头', icon: 'curve', line: 'curve', toEnd: 'openArrow' },
] as const
const frames = [
  { name: '自定义', ratio: undefined }, { name: '16:9', ratio: 16 / 9 }, { name: '4:3', ratio: 4 / 3 },
  { name: '1:1', ratio: 1 }, { name: 'A4', ratio: 210 / 297 },
]
const shapes = [...basicShapes, ...extraShapes]
const shortcuts: Partial<Record<Shape, string>> = { round: 'R', rect: 'S', ellipse: 'O', diamond: 'D' }

type Entry = { icon: PaletteSymbol; name: string; shortcut?: string; preset?: ToolPreset; panel?: boolean }
const entries: Entry[] = [
  { icon: 'templates', name: '模板库' },
  { icon: 'shapes', name: '形状', preset: { tool: 'round' }, panel: true },
  { icon: 'text', name: '文字', shortcut: 'T', preset: { tool: 'text' } },
  { icon: 'sticky', name: '便签', shortcut: 'N', preset: { tool: 'sticky', node: { fill: stickies[0][1] } }, panel: true },
  { icon: 'arrow', name: '连线', shortcut: 'A', preset: { tool: 'arrow', edge: { line: 'rounded', toEnd: 'openArrow' } }, panel: true },
  { icon: 'frame', name: '分区', shortcut: 'Shift+S', preset: { tool: 'frame' }, panel: true },
  { icon: 'table', name: '表格', preset: tablePreset(3, 3), panel: true },
  { icon: 'pen', name: '画笔', shortcut: 'P', preset: { tool: 'pen' } },
  { icon: 'mind', name: '思维导图', preset: mindPreset(), panel: true },
  { icon: 'emoji', name: '素材库', panel: true },
  { icon: 'image', name: '图片和视频' },
  { icon: 'dots', name: '上传附件', panel: true },
]

const extras = [
  { kind: 'theme', name: '主题' },
  { kind: 'mermaid', name: 'Mermaid 绘图' },
  { kind: 'plantuml', name: 'PlantUML 绘图' },
] as const
const orderKey = 'space.board.toolOrder.v1'
// 桌面矮窗口仍保持 52px 的工具间距。窄屏用原来的可滚动触屏工具栏。
function railCapacity() {
  if (typeof window === 'undefined' || innerWidth <= 740 || innerHeight >= 792) return entries.length
  return innerHeight < 750 ? 9 : 10
}

function readOrder() {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(orderKey) ?? 'null')
    if (!Array.isArray(saved)) return entries
    const order = saved.filter(icon => icon !== 'comment')
    if (order.length !== entries.length || new Set(order).size !== entries.length) return entries
    const sorted = order.map(icon => entries.find(entry => entry.icon === icon))
    if (sorted.every(item => item !== undefined)) return sorted
  } catch { /* 本机未保存有效顺序时使用默认布局。 */ }
  return entries
}

type Bind = (name: string, preset: ToolPreset, shortcut?: string) => {
  'aria-label': string; 'aria-keyshortcuts'?: string; title: string
  onClick: () => void; onPointerDown: (event: ReactPointer<HTMLButtonElement>) => void
}

function TablePanel({ bind }: { bind: Bind }) {
  const [target, setTarget] = useState({ rows: 3, cols: 3 })
  return <>
    <h3>表格<span>{target.rows} 行 × {target.cols} 列</span></h3>
    <div className="wb-palette-cells" data-cols="10">
      {Array.from({ length: 80 }, (_, i) => {
        const rows = Math.floor(i / 10) + 1, cols = i % 10 + 1
        const update = () => setTarget({ rows, cols })
        return <button key={i} {...bind(rows + ' 行 ' + cols + ' 列', tablePreset(rows, cols))}
          onPointerEnter={update} onFocus={update} data-fill={rows <= target.rows && cols <= target.cols || undefined} />
      })}
    </div>
  </>
}

type Drag = Point & { id: number; name: string; preset?: ToolPreset; entry?: Entry }

export function ToolPalette(props: Props) {
  const { tool, choose, disabled, moreShapes, setMoreShapes } = props
  const id = useId()
  const root = useRef<HTMLDivElement>(null)
  const rail = useRef<HTMLDivElement>(null)
  const popup = useRef<HTMLDivElement>(null)
  const timer = useRef<number>(0)
  const pinned = useRef(false)
  const drag = useRef<Drag | null>(null)
  const suppressClick = useRef(false)
  const [moving, setMoving] = useState<Drag>()
  const [target, setTarget] = useState(-1)
  const [order, setOrder] = useState(readOrder)
  const [capacity, setCapacity] = useState(railCapacity)
  const overflow = order.filter(item => item.icon !== 'dots').slice(capacity - 1)
  const visible = order.filter(item => !overflow.includes(item))
  const reordered = order.some((entry, index) => entry !== entries[index])
  const [menu, setMenu] = useState<Entry>()
  const current = disabled ? undefined : menu
  const lineChoice = tool === 'arrow' && lines.find(l =>
    l.line === (props.preset?.edge?.line ?? 'rounded') && l.toEnd === (props.preset?.edge?.toEnd ?? 'openArrow'))
  const anchor = () => rail.current?.querySelector<HTMLButtonElement>('[aria-expanded=true]')
  const stopTimer = () => window.clearTimeout(timer.current)
  const stopDrag = () => { drag.current = null; setMoving(undefined); setTarget(-1) }

  function close() {
    stopTimer()
    pinned.current = false
    setMenu(undefined)
  }
  function select(preset: ToolPreset, at?: Point) {
    close()
    if (!disabled) choose(preset, at)
  }
  function expand(item: Entry, focus: boolean) {
    stopTimer()
    pinned.current = true
    setMenu(item)
    if (focus) requestAnimationFrame(() => popup.current?.querySelector<HTMLElement>(item.icon === 'emoji' ? 'input' : 'button')?.focus())
  }
  function hover(event: ReactPointer, item: Entry) {
    if (disabled || pinned.current || item === current || event.pointerType !== 'mouse' || event.buttons) return
    stopTimer()
    // 斜向移入面板底部时，可能短暂穿过下一行。鼠标停下后再切换工具。
    timer.current = window.setTimeout(() => setMenu(item), current?.panel ? 170 : 100)
  }
  function leave() {
    stopTimer()
    if (!pinned.current && !drag.current) timer.current = window.setTimeout(close, 200)
  }
  function launch(event: MouseEvent, item: Entry) {
    const { icon, preset } = item
    const touch = (event.nativeEvent as PointerEvent).pointerType === 'touch'
    const open = current === item && pinned.current
    if (icon === 'shapes' || icon === 'emoji' || icon === 'dots' && overflow.length) {
      if (open) close()
      else expand(item, !touch && !event.detail)
    } else if (touch && item.panel && !open) expand(item, false)
    else if (preset) select(preset)
    else {
      close()
      if (icon === 'templates') props.templates()
      else props.upload(icon === 'image')
    }
  }

  // 子面板和可滚动的工具栏是平级元素，按真实按钮位置定位，避免被滚动容器裁掉。
  useLayoutEffect(() => {
    const side = popup.current, bar = rail.current
    const button = bar?.querySelector<HTMLButtonElement>('[data-open]')
    if (!side || !bar || !button) return
    const place = () => {
      const rect = button.getBoundingClientRect()
      const y = rect.top + rect.height / 2 - (current?.panel && current.icon !== 'emoji' ? 25 : side.offsetHeight / 2)
      side.style.setProperty('--palette-left', bar.getBoundingClientRect().right + 10 + 'px')
      side.style.top = Math.max(8, Math.min(y, innerHeight - side.offsetHeight - 8)) + 'px'
    }
    place()
    const observer = new ResizeObserver(place)
    observer.observe(side)
    observer.observe(bar)
    bar.addEventListener('scroll', place)
    window.addEventListener('resize', place)
    return () => {
      observer.disconnect()
      bar.removeEventListener('scroll', place)
      window.removeEventListener('resize', place)
    }
  }, [current, moreShapes, order, capacity])

  useEffect(() => {
    const resize = () => setCapacity(railCapacity())
    window.addEventListener('resize', resize)
    return () => window.removeEventListener('resize', resize)
  }, [])

  useLayoutEffect(() => {
    close()
    stopDrag()
  }, [capacity])

  useEffect(() => {
    if (disabled) { close(); stopDrag() }
    if (moreShapes) { stopTimer(); pinned.current = false; setMenu(undefined) }
    return stopTimer
  }, [disabled, moreShapes])

  useEffect(() => {
    function dismiss() { close(); stopDrag() }
    function outside(event: PointerEvent) {
      if (!root.current?.contains(event.target as Node)) dismiss()
    }
    function escape(event: globalThis.KeyboardEvent) {
      if (event.key !== 'Escape' || event.isComposing || document.querySelector('dialog[open]')) return
      if (current?.icon === 'emoji' && popup.current?.contains(event.target as Node)) return
      if (drag.current || current?.panel) {
        event.preventDefault()
        event.stopPropagation()
        if (popup.current?.contains(document.activeElement)) anchor()?.focus()
        if (drag.current) suppressClick.current = true
      }
      dismiss()
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', escape, true)
    window.addEventListener('blur', dismiss)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('keydown', escape, true)
      window.removeEventListener('blur', dismiss)
    }
  }, [current, moreShapes])

  function saveOrder(next: Entry[]) {
    close()
    setOrder(next)
    try {
      if (next.every((item, i) => item === entries[i])) localStorage.removeItem(orderKey)
      else localStorage.setItem(orderKey, JSON.stringify(next.map(item => item.icon)))
    } catch { /* 隐私窗口禁用存储时仍允许本次调整。 */ }
  }
  function reorder(from: number, to: number) {
    if (from === to || from < 0 || to < 0 || to >= visible.length) return
    const reordered = visible.slice()
    reordered.splice(from, 1)
    reordered.splice(to, 0, visible[from])
    // 隐藏的工具仍占原来的槽位，调高窗口时恢复完整顺序。
    const next = order.slice()
    visible.forEach((item, index) => { next[order.indexOf(item)] = reordered[index] })
    saveOrder(next)
  }
  function targetAt(x: number, y: number) {
    const bar = rail.current
    if (!bar) return -1
    const rect = bar.getBoundingClientRect()
    if (x < rect.left || x > rect.right || y < rect.top || y > rect.bottom) return -1
    const index = Array.from(bar.children).findIndex(row => row.getBoundingClientRect().bottom >= y)
    return index < 0 ? visible.length - 1 : index
  }
  function down(event: ReactPointer<HTMLButtonElement>, name: string, preset?: ToolPreset, entry?: Entry) {
    stopTimer()
    const place = preset && !['arrow', 'pen', 'eraser'].includes(preset.tool) ? preset : undefined
    if (disabled || (!entry && !place) || !event.isPrimary || event.button !== 0) return
    event.currentTarget.setPointerCapture(event.pointerId)
    drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY, name, preset: place, entry }
  }
  function move(event: ReactPointer) {
    const start = drag.current
    if (!start || start.id !== event.pointerId) return
    const threshold = event.pointerType === 'touch' ? 9 : 5
    if (!suppressClick.current && Math.hypot(start.x - event.clientX, start.y - event.clientY) < threshold) return
    suppressClick.current = true
    setMoving(start)
    if (start.entry) setTarget(targetAt(event.clientX, event.clientY))
    root.current?.style.setProperty('--palette-x', event.clientX + 'px')
    root.current?.style.setProperty('--palette-y', event.clientY + 'px')
  }
  function up(event: ReactPointer) {
    const start = drag.current
    if (!start || event.pointerId !== start.id) return
    stopDrag()
    if (!suppressClick.current) {
      // 拖动排序后浏览器可能不派发下一次触摸的 click。一次点按只在松手时处理。
      if (event.pointerType === 'touch' && start.entry) {
        suppressClick.current = true
        launch(event, start.entry)
      }
      return
    }
    const { clientX: x, clientY: y } = event
    const index = targetAt(x, y)
    if (start.entry && index >= 0) reorder(visible.indexOf(start.entry), index)
    else if (start.preset && document.elementFromPoint(x, y)?.closest('.wb-viewport')) select(start.preset, { x, y })
    else close()
  }
  function key(event: KeyboardEvent) {
    if (!(event.target instanceof HTMLButtonElement)) return
    const { key } = event
    const inBar = rail.current?.contains(event.target)
    const group = inBar ? rail.current : popup.current
    if (!group) return
    if ([' ', 'Enter', 'Tab'].includes(key)) event.stopPropagation()
    if (!key.startsWith('Arrow') && key !== 'Home' && key !== 'End') return
    event.stopPropagation()
    event.preventDefault()
    const buttons = Array.from(group.querySelectorAll('button'))
    const index = buttons.indexOf(event.target)
    const cols = Number(event.target.closest<HTMLElement>('[data-cols]')?.dataset.cols ?? 1)
    if (inBar && event.altKey && (key === 'ArrowUp' || key === 'ArrowDown')) {
      reorder(index, index + (key === 'ArrowUp' ? -1 : 1))
      requestAnimationFrame(() => buttons[index].focus())
      return
    }
    if (inBar && key === 'ArrowRight') {
      const item = visible[index]
      if (item?.panel) expand(item, true)
      return
    }
    if (key === 'ArrowLeft' && (cols === 1 || index === 0)) {
      anchor()?.focus()
      close()
      return
    }
    if (inBar) close()
    const delta = key === 'ArrowUp' ? -cols : key === 'ArrowDown' ? cols : key === 'ArrowLeft' ? -1 : 1
    const target = key === 'Home' ? 0 : key === 'End' ? buttons.length - 1 : (index + delta + buttons.length) % buttons.length
    buttons[target]?.focus()
  }

  const bind: Bind = (name, preset, shortcut) => ({
    'aria-label': name, 'aria-keyshortcuts': shortcut, title: name + (shortcut ? ' (' + shortcut + ')' : ''),
    onPointerDown: e => down(e, name, preset), onClick: () => select(preset),
  })
  function active(item: Entry) {
    if (item.icon === 'shapes') return shapes.some(s => s.shape === tool)
    if (item.icon === 'pen') return tool === 'pen' || tool === 'eraser'
    return item.preset?.tool === tool || tool === item.icon
  }

  function panel(item: Entry) {
    if (!item.panel) return <>{item.name}{item.shortcut && <kbd>{item.shortcut}</kbd>}</>
    if (item.icon === 'shapes') return <>
      <div className="wb-palette-shapes" data-cols="5">
        {basicShapes.map(({ shape, name }) =>
          <button key={shape} {...bind(name, { tool: shape }, shortcuts[shape])} aria-pressed={shape === tool}>
            <ShapeIcon shape={shape} />
          </button>)}
      </div>
      <button className="wb-palette-more" aria-label="更多图形" aria-keyshortcuts="M"
        onClick={() => { close(); setMoreShapes(!moreShapes) }}>更多图形<kbd>M</kbd></button>
    </>
    if (item.icon === 'sticky') return <>
      <h3>便签<kbd>N</kbd></h3>
      <div className="wb-palette-notes" data-cols="3">
        {stickies.map(([name, fill]) => <button key={fill} {...bind(name + '色便签', { tool: 'sticky', node: { fill } })}
          style={{ background: fill }} />)}
      </div>
    </>
    if (item.icon === 'arrow') return lines.map(({ icon, name, line, toEnd }) =>
      <button key={name} aria-pressed={!!lineChoice && lineChoice.icon === icon}
        {...bind(name, { tool: 'arrow', edge: { line, toEnd } }, icon === 'line' ? 'L' : icon === 'arrow' ? 'A' : undefined)}>
        <PaletteIcon name={icon} />
      </button>)
    if (item.icon === 'frame') return <>
      <h3>分区<kbd>Shift+S</kbd></h3>
      {frames.map(({ name, ratio }) => <button key={name} {...bind(name, { tool: 'frame', ratio })}>
        <i style={{ aspectRatio: ratio ?? 1.45, height: ratio && ratio < 1 ? 19 : 13 }} />{name}
      </button>)}
    </>
    if (item.icon === 'table') return <TablePanel bind={bind} />
    if (item.icon === 'mind') return <MindPalette bind={bind} active={props.preset?.node?.layout} />
    if (item.icon === 'emoji') return <MaterialBrowser close={close} insert={props.insert}
      pin={page => { close(); setMoreShapes(page) }} />
    return <>
      {overflow.map(entry =>
        <button key={entry.icon} aria-label={entry.name} aria-pressed={entry.preset ? active(entry) : undefined}
          aria-keyshortcuts={entry.icon === 'emoji' ? 'Alt+M' : entry.shortcut}
          onPointerDown={e => down(e, entry.name, entry.preset)}
          onClick={() => {
            close()
            if (entry.icon === 'emoji') setMoreShapes({ query: '' })
            else if (entry.icon === 'templates') props.templates()
            else if (entry.preset) choose(entry.preset)
            else props.upload(true)
          }}>
          <PaletteIcon name={entry.icon} />{entry.name}
          {entry.icon === 'emoji' && <kbd>Alt + M</kbd>}
        </button>)}
      {props.openExtra && extras.map(({ kind, name }) =>
        <button key={kind} onClick={() => { close(); props.openExtra?.(kind) }}>
          <PaletteIcon name={kind} />{name}
        </button>)}
      {props.openExtra && <hr />}
      <button onClick={() => { close(); props.upload(false) }}><PaletteIcon name="attach" />从本地上传</button>
      <button onClick={() => { close(); props.files() }}><PaletteIcon name="file" />插入已有附件</button>
      <hr />
      {reordered && <button onClick={() => saveOrder(entries)}><PaletteIcon name="reload" />还原工具栏顺序</button>}
      <p title="聚焦工具后按 Alt + ↑ / ↓ 调整顺序">拖拽可调整工具栏顺序</p>
    </>
  }
  return <div ref={root} className="wb-palette" data-dragging={moving ? true : undefined}
    onPointerLeave={leave} onPointerEnter={stopTimer} onPointerMove={move} onPointerUp={up}
    onPointerCancel={stopDrag} onLostPointerCapture={stopDrag} onKeyDown={key}
    onPointerDownCapture={() => { suppressClick.current = false }}
    onClickCapture={e => { if (suppressClick.current && e.detail) { e.preventDefault(); e.stopPropagation() } }}>
    <div ref={rail} className="wb-float wb-palette-rail" role="toolbar" aria-orientation="vertical" aria-label="绘图工具">
      {visible.map((item, index) => <div key={item.icon} className="wb-palette-row"
        data-origin={item === moving?.entry || undefined}
        data-insert={index === target && moving?.entry && item !== moving.entry
          ? (visible.indexOf(moving.entry) < index ? 'after' : 'before') : undefined}>
        <button aria-label={item.name} disabled={disabled} aria-keyshortcuts={item.shortcut}
          aria-expanded={item.panel ? item === current || item.icon === 'shapes' && moreShapes : undefined} aria-controls={item === current ? id : undefined}
          data-open={item === current || undefined} aria-pressed={item.preset || item.panel ? active(item) : undefined}
          onPointerEnter={e => hover(e, item)} onPointerMove={e => hover(e, item)} onPointerLeave={stopTimer}
          onPointerDown={e => down(e, item.name, item.preset, item)}
          onClick={e => launch(e, item)}>
          <PaletteIcon name={item.icon === 'arrow' && lineChoice ? lineChoice.icon : item.icon} />
        </button>
      </div>)}
    </div>
    {current && <div ref={popup} id={id} key={current.icon} role={current.panel ? 'group' : 'tooltip'}
      data-popup="" className="wb-palette-side" aria-label={current.icon === 'dots' ? '更多工具' : current.panel ? current.name + '选项' : undefined}
      onPointerDownCapture={() => { if (current.icon === 'emoji') pinned.current = true }} onPointerEnter={stopTimer}>
      <div className="wb-float wb-palette-content" data-palette={current.panel ? current.icon : 'hint'}>
        {panel(current)}
      </div>
    </div>}
    {moving && <div className="wb-palette-drag" aria-hidden="true">{moving.name}</div>}
  </div>
}
