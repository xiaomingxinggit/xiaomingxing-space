import { memo, useEffect, useId, useLayoutEffect, useMemo, useRef, useState,
  type KeyboardEvent, type PointerEvent as ReactPointer } from 'react'
import type { CanvasDocument, Point } from '../../shared/board-types'
import { MaterialBrowser, type MaterialPage } from './MaterialBrowser'
import { BoardIcon } from './BoardIcon'
import { endMark } from './edgeStyle'
import { findShapeGroups, type LibraryIcon, type LibraryItem, type LibraryTab } from './shapeCatalog'
import { shapeIcon } from './shapes'
import './shapeLibrary.css'

type Props = { page?: MaterialPage; close: () => void; insert: (part: CanvasDocument, point?: Point) => void }
type Drag = Point & { id: number; item: LibraryItem }
const tabs = ['图形', '素材'] as const

function GlyphPath({ icon }: { icon: Exclude<LibraryIcon, { symbol: string }> }) {
  if ('path' in icon) return <path d={icon.path} />
  if ('fromEnd' in icon) {
    const marks = [endMark(icon.fromEnd, 1), endMark(icon.toEnd, 1)]
    return <g transform="rotate(-45 11 11)">
      <path d={'M' + (-1 + marks[0].inset * .75) + ' 11H' + (23 - marks[1].inset * .75)}
        strokeDasharray={icon.dash === 'dashed' ? '3 3' : undefined} />
      {marks.map(({ path, filled, scale }, index) => path && <path key={index} d={path}
        transform={'translate(' + (index ? 23 : -1) + ' 11) scale(' + scale * (index ? .75 : -.75) + ')'}
        vectorEffect="non-scaling-stroke" fill={filled ? 'currentColor' : 'none'} />)}
    </g>
  }
  const { shape, width, height, lifeline, filled } = icon
  const brace = shape === 'leftBrace' || shape === 'rightBrace'
  const ratio = width && height ? width / height : brace ? .4 : shape === 'cylinder' ? .8 : shape === 'capsule' ? 1.7 : 1.25
  const w = Math.max(3, Math.min(20, (lifeline ? 11 : 20) * ratio))
  const h = Math.max(3, Math.min(lifeline ? 11 : 20, w / ratio))
  return <>
    <path d={shapeIcon(shape, w, h)} transform={'translate(' + (11 - w / 2) + ' ' + (lifeline ? 1 : 11 - h * (shape === 'roundCallout' ? .6 : .5)) + ')'}
      stroke={filled ? 'none' : undefined} fill={filled ? 'currentColor' : 'none'} />
    {lifeline && <path d={'M11 ' + (h + 2) + 'V21'} strokeDasharray="1.5 2.5" />}
  </>
}

const Glyph = memo(function Glyph({ icon }: { icon: LibraryIcon }) {
  if ('symbol' in icon) return <span aria-hidden="true">{icon.symbol}</span>
  return <svg aria-hidden="true" viewBox="0 0 22 22" width="22" height="22" stroke="currentColor"
    fill="none" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round"><GlyphPath icon={icon} /></svg>
})

export function ShapeLibrary({ close, insert, page }: Props) {
  const id = useId()
  const root = useRef<HTMLElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const search = useRef<HTMLInputElement>(null)
  const drag = useRef<Drag | null>(null)
  const moved = useRef(false)
  const [moving, setMoving] = useState<LibraryItem>()
  const [tip, setTip] = useState<(Point & { name: string })>()
  const [tab, setTab] = useState<LibraryTab>(page ? '素材' : '图形')
  const [seed, setSeed] = useState(page)
  useLayoutEffect(() => {
    if (page) { setSeed(page); setTab('素材') }
  }, [page])
  const [query, setQuery] = useState('')
  const groups = useMemo(() => findShapeGroups(query, tab), [query, tab])
  const [folded, setFolded] = useState<string[]>([])
  const [matchesFolded, setMatchesFolded] = useState<string[]>([])
  const hidden = query.trim() ? matchesFolded : folded
  function toggle(name: string) {
    const set = query.trim() ? setMatchesFolded : setFolded
    set(hidden.includes(name) ? hidden.filter(s => s !== name) : [...hidden, name])
  }
  function filter(text: string) {
    setQuery(text)
    setMatchesFolded([])
    setTip(undefined)
    if (list.current) list.current.scrollTop = 0
  }
  function switchTab(next: LibraryTab) {
    if (next === tab) return
    setSeed(undefined)
    setTab(next)
    filter('')
  }
  useLayoutEffect(() => {
    root.current?.querySelector<HTMLButtonElement>('[aria-selected=true]')?.focus({ preventScroll: true })
  }, [tab])

  // 捕获指针后浏览器仍会向源按钮派发 click。拖放以及取消都需要拦截这次补发的点击。
  function stopDrag() {
    drag.current = null
    setMoving(undefined)
  }
  useEffect(() => {
    const cancel = () => { moved.current = true; stopDrag(); setTip(undefined) }
    window.addEventListener('blur', cancel)
    return () => window.removeEventListener('blur', cancel)
  }, [])
  function down(e: ReactPointer<HTMLButtonElement>, item: LibraryItem) {
    if (!e.isPrimary || e.button !== 0) return
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, item }
    moved.current = false
    setTip(undefined)
  }
  function move(e: ReactPointer) {
    const start = drag.current
    if (!start || start.id !== e.pointerId) return
    if (!moved.current) {
      if (Math.hypot(e.clientX - start.x, e.clientY - start.y) < (e.pointerType === 'touch' ? 10 : 5)) return
      moved.current = true
      setMoving(start.item)
    }
    root.current?.style.setProperty('--shape-x', e.clientX + 'px')
    root.current?.style.setProperty('--shape-y', e.clientY + 'px')
  }
  function up(e: ReactPointer) {
    const start = drag.current
    if (!start || start.id !== e.pointerId) return
    stopDrag()
    if (!moved.current) return
    const { clientX: x, clientY: y } = e
    if (document.elementFromPoint(x, y)?.closest('.wb-viewport')) insert(start.item.create(), { x, y })
  }
  function cancel(e: ReactPointer) {
    if (drag.current?.id !== e.pointerId) return
    moved.current = true
    stopDrag()
  }
  function showTip(button: HTMLButtonElement, name: string) {
    if (drag.current) return
    const rect = button.getBoundingClientRect()
    setTip({ name, x: Math.max(66, rect.left + rect.width / 2), y: rect.bottom + 36 > innerHeight ? rect.top - 32 : rect.bottom + 2 })
  }

  function key(e: KeyboardEvent) {
    if (e.nativeEvent.isComposing || e.ctrlKey || e.metaKey || e.altKey) return
    const target = e.target as HTMLElement
    if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      if (drag.current) { moved.current = true; stopDrag() }
      else if (query) { filter(''); search.current?.focus() }
      else close()
      return
    }
    if (target === search.current) {
      if (e.key === 'ArrowDown' || e.key === 'Enter') {
        const first = list.current?.querySelector<HTMLButtonElement>('[data-library-item]')
        e.preventDefault()
        if (e.key === 'Enter') first?.click()
        else first?.focus()
      }
      return
    }
    if ([' ', 'Enter', 'Tab'].includes(e.key)) e.stopPropagation()
    if (!e.key.startsWith('Arrow') && e.key !== 'Home' && e.key !== 'End') return
    e.stopPropagation()
    e.preventDefault()
    if (target.getAttribute('role') === 'tab') {
      if (e.key === 'ArrowDown') root.current?.querySelector('input')?.focus()
      else if (e.key !== 'ArrowUp') switchTab(e.key === 'Home' ? '图形' : e.key === 'End' ? '素材' : tab === '图形' ? '素材' : '图形')
      return
    }
    const section = target.closest('.wb-shape-library section')
    if (!section) {
      if (e.key === 'ArrowDown') search.current?.focus()
      else root.current?.querySelector<HTMLButtonElement>('[aria-selected=true]')?.focus()
      return
    }
    const buttons = Array.from(section.querySelectorAll('button'))
    const i = buttons.findIndex(b => b === target)
    if (!i && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
      if ((e.key === 'ArrowRight') !== (target.getAttribute('aria-expanded') === 'true')) target.click()
      return
    }
    const step = e.key === 'ArrowUp' ? -5 : e.key === 'ArrowDown' && i ? 5 : e.key === 'ArrowLeft' ? -1 : 1
    const next = e.key === 'Home' ? 1 : e.key === 'End' ? buttons.length - 1 : i + step
    if (next < 1 && i) buttons[0].focus()
    else if (next < 0) (section.previousElementSibling?.querySelector('button') ?? search.current)?.focus()
    else if (next >= buttons.length) section.nextElementSibling?.querySelector('button')?.focus()
    else buttons[next]?.focus()
  }

  const header = <header>
      <div role="tablist" aria-label="图形与素材">{tabs.map(t => <button key={t} role="tab" id={id + t}
        aria-selected={tab === t} tabIndex={tab === t ? 0 : -1} aria-controls={id} onClick={() => switchTab(t)}>{t}</button>)}</div>
      <button aria-label="收起更多图形" title="收起更多图形" onClick={close}>
        <svg aria-hidden="true" viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor"
          strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M10 5 5 10 10 15M16 5 11 10 16 15" /></svg>
      </button>
    </header>
  return <aside className="wb-shape-library" data-popup="" ref={root} aria-label="更多图形" onKeyDown={key}
    onPointerMove={move} onPointerUp={up} onPointerCancel={cancel} onLostPointerCapture={cancel}>
    {tab === '素材' ? <MaterialBrowser page={seed} dock={header} close={close} insert={insert} /> : <>
    {header}
    <div className="wb-library-search">
      <BoardIcon name="search" />
      <input ref={search} type="search" placeholder="搜索" aria-label={'搜索' + tab} value={query} onChange={e => filter(e.target.value)} />
      {query && <button aria-label="清空搜索" onClick={() => { filter(''); search.current?.focus() }}><BoardIcon name="close" /></button>}
    </div>
    <div id={id} role="tabpanel" aria-labelledby={id + tab} ref={list} onScroll={() => setTip(undefined)}>
      {!groups.length && <p role="status">没有找到匹配的{tab}</p>}
      {groups.map(({ name, items }) => {
        const open = !hidden.includes(name)
        return <section key={name} aria-label={name}>
          <button aria-expanded={open} aria-controls={open ? id + name : undefined} onClick={() => toggle(name)}>
            <svg aria-hidden="true" width="10" height="10" viewBox="0 0 10 10" fill="currentColor">
              <path d={open ? 'M1 3H9L5 8Z' : 'M3 1V9L8 5Z'} />
            </svg>{name}
          </button>
          {open && <div id={id + name} className="wb-library-grid">{items.map((item, i) =>
            <button key={item.name} data-library-item="" tabIndex={i === 0 ? 0 : -1} aria-label={item.name}
              onPointerEnter={e => { if (e.pointerType === 'mouse') showTip(e.currentTarget, item.name) }}
              onPointerLeave={() => setTip(undefined)}
              onFocus={e => { if (e.currentTarget.matches(':focus-visible')) showTip(e.currentTarget, item.name) }}
              onBlur={() => setTip(undefined)} onPointerDown={e => down(e, item)}
              onClick={e => { if (!e.detail || !moved.current) insert(item.create()) }}>
              <Glyph icon={item.icon} />
            </button>)}</div>}
        </section>
      })}
    </div>
    </>}
    {tip && tab === '图形' && !moving && <div role="tooltip" style={{ left: tip.x, top: tip.y }}>{tip.name}</div>}
    {moving && <div className="wb-library-drag" aria-hidden="true"><Glyph icon={moving.icon} /></div>}
  </aside>
}
