import { memo, useEffect, useId, useLayoutEffect, useMemo, useRef, useState,
  type KeyboardEvent, type PointerEvent as ReactPointer, type ReactNode } from 'react'
import type { CanvasDocument, Point } from '../../shared/board-types'
import { BoardIcon } from './BoardIcon'
import { MaterialArt } from './MaterialArt'
import { BoardPreview } from './templatePreview'
import { materialCategories, materialGroups, materialPart, readRecent, rememberMaterial,
  type MaterialItem } from './materialCatalog'
import './shapeLibrary.css'
import './materialBrowser.css'

export type MaterialPage = { scope?: string; query: string }
type Props = {
  page?: MaterialPage
  dock?: ReactNode
  close: () => void
  pin?: (page: MaterialPage) => void
  insert?: (part: CanvasDocument, point?: Point) => void
  replace?: (item: MaterialItem) => void
}
type Drag = Point & { id: number; item: MaterialItem; moved: boolean }

const Glyph = memo(function Glyph({ item }: { item: MaterialItem }) {
  const doc = useMemo(() => item.prototype?.create(), [item])
  if (doc) return <BoardPreview doc={doc} />
  return <span className="wb-material-icon" aria-hidden="true">
    <MaterialArt material={item.key} title={item.name} color={item.color} />
  </span>
})

// 按行分块。搜索整个图标库时，只为滚动区域附近的素材创建 SVG。
function Block({ first, rows, focus, children }: { first: boolean; rows: number; focus: boolean; children: () => ReactNode }) {
  const el = useRef<HTMLDivElement>(null)
  const [ready, setReady] = useState(first)
  useLayoutEffect(() => { if (focus) setReady(true) }, [focus])
  useLayoutEffect(() => {
    const block = el.current
    if (!block) return
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting && block.contains(document.activeElement)) return
      setReady(entry.isIntersecting)
    }, { root: block.closest('.wb-material-list'), rootMargin: '160px 0px' })
    observer.observe(block)
    return () => observer.disconnect()
  }, [])
  return <div className="wb-material-grid" ref={el} style={{ minHeight: 'calc(var(--mat-row) * ' + rows + ')' }}>
    {(ready || focus) && children()}
  </div>
}

function SidebarIcon({ collapse }: { collapse?: boolean }) {
  return <svg aria-hidden="true" width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor"
    strokeWidth="1.55" strokeLinecap="round" strokeLinejoin="round">
    {collapse ? <path d="M10 5 5 10 10 15M16 5 11 10 16 15" /> :
      <><rect x="2" y="3" width="16" height="14" rx="1.6" /><path d="M7.5 4v12M14 8l-2 2 2 2" /></>}
  </svg>
}

export function MaterialBrowser({ page, dock, close, pin, insert, replace }: Props) {
  const id = useId()
  const root = useRef<HTMLDivElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const search = useRef<HTMLInputElement>(null)
  const drag = useRef<Drag | null>(null)
  const moved = useRef(false)
  const [scope, setScope] = useState(page?.scope)
  const [query, setQuery] = useState(page?.query ?? '')
  const [folded, setFolded] = useState<string[]>([])
  const [recent, setRecent] = useState(readRecent)
  const [moving, setMoving] = useState<MaterialItem>()
  const [focus, setFocus] = useState<MaterialItem>()
  const [tip, setTip] = useState<Point & { title: string }>()
  const [width, setWidth] = useState(dock ? 240 : 480)
  const gallery = !scope && !query.trim()
  const groups = useMemo(() => gallery ? [] : materialGroups(query, scope, !!replace), [gallery, query, scope, !!replace])
  const total = groups.reduce((count, g) => count + g.items.length, 0)
  const virtual = total > 200
  const across = useMemo(() => scope && query.trim() && !total
    ? materialGroups(query, undefined, !!replace).length > 0 : false, [scope, query, total, !!replace])
  const history = replace ? recent.filter(i => !i.prototype) : recent
  const columns = Math.max(3, Math.min(dock ? 5 : 10, Math.round(width / 48)))

  useLayoutEffect(() => {
    if (page) {
      setScope(page.scope)
      setQuery(page.query)
      setFolded([])
      if (list.current) list.current.scrollTop = 0
    }
    if (replace || page?.query) search.current?.focus({ preventScroll: true })
  }, [page])
  useLayoutEffect(() => {
    const body = list.current!
    const resize = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width))
    resize.observe(body)
    return () => resize.disconnect()
  }, [])
  useEffect(() => {
    function cancelAll() { moved.current = true; stop(); setTip(undefined) }
    window.addEventListener('blur', cancelAll)
    return () => window.removeEventListener('blur', cancelAll)
  }, [])
  useLayoutEffect(() => {
    setTip(undefined)
    if (list.current) list.current.scrollTop = 0
  }, [scope, query])
  // 目录可以很长。先让对应的行参与绘制，再滚动到真正的首尾项。
  useLayoutEffect(() => {
    if (!focus) return
    list.current?.querySelector<HTMLButtonElement>('[data-material="' + CSS.escape(focus.key) + '"]')?.focus()
    setFocus(undefined)
  }, [focus])
  function firstMatch(last = false) {
    const shown = (g: typeof groups[number]) => !folded.includes(g.name)
    return last ? groups.findLast(shown)?.items.at(-1) : groups.find(shown)?.items[0]
  }
  function browse(name?: string, text = '') {
    setScope(name)
    setQuery(text)
    setFolded([])
    requestAnimationFrame(() => search.current?.focus({ preventScroll: true }))
  }
  function filter(text: string) {
    setQuery(text)
    setFolded([])
    setTip(undefined)
  }
  function choose(item: MaterialItem, at?: Point) {
    if (replace) replace(item)
    else insert?.(materialPart(item), at)
    setRecent(rememberMaterial(item))
    setTip(undefined)
    if (!dock) close()
    else if (document.activeElement instanceof HTMLElement && root.current?.contains(document.activeElement)) document.activeElement.blur()
  }
  function stop() { drag.current = null; setMoving(undefined) }
  function start(event: ReactPointer<HTMLButtonElement>, item: MaterialItem) {
    if (!event.isPrimary || event.button !== 0) return
    moved.current = false
    setTip(undefined)
    if (replace) return
    event.currentTarget.setPointerCapture(event.pointerId)
    drag.current = { id: event.pointerId, item, moved: false, x: event.clientX, y: event.clientY }
  }
  function move(e: ReactPointer) {
    const gesture = drag.current
    if (!gesture || e.pointerId !== gesture.id) return
    if (!gesture.moved) {
      if (Math.hypot(e.clientX - gesture.x, e.clientY - gesture.y) < (e.pointerType === 'touch' ? 10 : 5)) return
      gesture.moved = moved.current = true
      setMoving(gesture.item)
    }
    root.current?.style.setProperty('--mat-x', e.clientX + 'px')
    root.current?.style.setProperty('--mat-y', e.clientY + 'px')
  }
  function end(e: ReactPointer) {
    const gesture = drag.current
    if (!gesture || e.pointerId !== gesture.id) return
    stop()
    const { clientX: x, clientY: y } = e
    if (gesture.moved && document.elementFromPoint(x, y)?.closest('.wb-viewport')) choose(gesture.item, { x, y })
  }
  function cancel(e: ReactPointer) {
    if (drag.current?.id !== e.pointerId) return
    moved.current = true
    stop()
  }
  function key(e: KeyboardEvent) {
    if (e.nativeEvent.isComposing || e.ctrlKey || e.metaKey || e.altKey) return
    const target = e.target as HTMLElement
    if (target.closest('[role=tablist]')) return
    if (e.key === 'Escape') {
      e.stopPropagation()
      e.preventDefault()
      if (drag.current) { moved.current = true; stop() }
      else if (query) { filter(''); search.current?.focus() }
      else if (scope) browse()
      else close()
      return
    }
    if (['Enter', ' ', 'Tab', 'Home', 'End'].includes(e.key) || e.key.startsWith('Arrow')) e.stopPropagation()
    if (target === search.current) {
      if (e.key === 'ArrowDown' || e.key === 'Enter') {
        const first = list.current?.querySelector<HTMLButtonElement>('[data-material]')
        e.preventDefault()
        const match = firstMatch()
        if (match && e.key === 'Enter') choose(match)
        else if (match && document.activeElement !== first) setFocus(match)
        else if (e.key === 'Enter') first?.click()
        else first?.focus()
      }
      return
    }
    if (!list.current || !e.key.startsWith('Arrow') && e.key !== 'Home' && e.key !== 'End') return
    e.preventDefault()
    if (!gallery && (e.key === 'End' || e.key === 'Home')) {
      const item = firstMatch(e.key === 'End')
      if (item) { setFocus(item); return }
    }
    const buttons = Array.from(list.current.querySelectorAll('button'))
    const i = buttons.findIndex(b => b === target)
    const cols = Number(target.closest<HTMLElement>('[data-cols]')?.dataset.cols ?? 1)
    if (i === -1) { search.current?.focus(); return }
    if (target.hasAttribute('aria-expanded') && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
      if ((e.key === 'ArrowRight') !== (target.getAttribute('aria-expanded') === 'true')) target.click()
      return
    }
    const step = e.key === 'ArrowUp' ? -cols : e.key === 'ArrowDown' ? cols : e.key === 'ArrowLeft' ? -1 : 1
    const next = e.key === 'Home' ? 0 : e.key === 'End' ? buttons.length - 1 : i + step
    if (next < 0) search.current?.focus()
    else buttons[Math.min(buttons.length - 1, next)]?.focus()
  }
  function tooltip(el: HTMLElement, item: MaterialItem) {
    if (drag.current) return
    const r = el.getBoundingClientRect()
    setTip({ title: item.name, x: Math.max(68, Math.min(r.left + r.width / 2, innerWidth - 68)),
      y: r.bottom + 36 > innerHeight ? r.top - 33 : r.bottom + 3 })
  }
  function button(item: MaterialItem, index: number) {
    const icon = item.key.startsWith('iconpark:')
    const name = item.key.startsWith('emoji:') && !query ? item.key.slice(6)
      : icon && !scope && query ? item.name + ' · ' + item.key.slice(9) : item.name
    return <button key={item.key} data-material={item.key} tabIndex={index ? -1 : 0} aria-label={name}
      onPointerEnter={e => { if (e.pointerType === 'mouse') tooltip(e.currentTarget, item) }}
      onPointerLeave={() => setTip(undefined)}
      onFocus={e => { if (e.currentTarget.matches(':focus-visible')) tooltip(e.currentTarget, item) }}
      onBlur={() => setTip(undefined)} onPointerDown={e => start(e, item)}
      onClick={e => { if (!e.detail || !moved.current) choose(item) }}>
      <Glyph item={item} />
    </button>
  }
  function grid(items: MaterialItem[], preview = false, large = false) {
    const count = preview ? 4 : large ? Math.max(2, Math.round(width / 80)) : columns
    const step = 9 * count
    return <div className="wb-material-rows" data-cols={count} data-preview={preview || undefined}
      data-large={large || undefined} style={{ gridTemplateColumns: 'repeat(' + count + ', minmax(0, 1fr))' }}>
      {!virtual ? <div className="wb-material-grid">{items.map(button)}</div> :
        Array.from({ length: Math.ceil(items.length / step) }, (_, i) =>
          <Block key={i} first={i === 0 && groups[0]?.items === items}
            focus={!!focus && items.slice(i * step, (i + 1) * step).includes(focus)} rows={Math.min(9, Math.ceil((items.length - i * step) / count))}>
            {() => items.slice(i * step, (i + 1) * step).map(button)}
          </Block>)}
    </div>
  }

  const pinButton = pin && <button title="固定到侧边栏" aria-label="固定到侧边栏"
    onClick={() => pin({ scope, query })}><SidebarIcon /></button>
  return <div ref={root} className="wb-material-browser" data-docked={dock ? true : undefined}
    data-replace={!!replace || undefined} onKeyDown={key} data-moving={!!moving || undefined}
    onPointerMove={move} onPointerUp={end} onPointerCancel={cancel} onLostPointerCapture={cancel}>
    {scope ? <header>
      <button aria-label="返回素材库" title="返回素材库" onClick={() => browse()}>
        <svg width="18" height="18" aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor"
          strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M11 4 5 10 11 16M5 10H18" /></svg>
      </button>
      <strong>{scope}</strong>{pinButton}
      {dock && <button title="收起侧边栏" aria-label="收起侧边栏" onClick={close}><SidebarIcon collapse /></button>}
    </header> : dock}
    <div className="wb-material-search">
      <div className="wb-library-search">
        <BoardIcon name="search" />
        <input type="search" autoComplete="off" placeholder="搜索素材" aria-label="搜索素材" ref={search}
          value={query} onChange={e => filter(e.target.value)} />
        {query && <button aria-label="清空搜索" onClick={() => { filter(''); search.current?.focus() }}>
          <BoardIcon name="close" /></button>}
        {!!query.trim() && !!total && <span className="wb-material-count" aria-live="polite">{total} 个</span>}
      </div>{!scope && pinButton}
    </div>
    <div className="wb-material-list" ref={list} onScroll={() => setTip(undefined)}>
      {gallery ? <>
        {!!history.length && <section aria-label="最近使用" className="wb-material-history">
          <span>最近使用</span>{grid(history)}
        </section>}
        <div className="wb-material-categories">
          {materialCategories.filter(c => !(replace && c.name === '原型图')).map(c =>
            <section key={c.name} aria-label={c.name}>
              <button className="wb-material-name" aria-label={c.name} onClick={() => browse(c.name)}>
                <span>{c.name}</span><span>{c.count} 个素材<BoardIcon name="right" /></span>
              </button>
              {grid(c.preview, true)}
            </section>)}
        </div>
      </> : !groups.length ? <p role="status">没有找到匹配的素材
        {across && <button onClick={() => browse(undefined, query)}>在全部素材中搜索</button>}
      </p> : groups.map(({ name, items }, i) => {
        const open = !folded.includes(name)
        return <section key={name} className="wb-material-group" aria-label={name}>
          <button aria-expanded={open} aria-controls={open ? id + i : undefined}
            onClick={() => setFolded(open ? [...folded, name] : folded.filter(f => f !== name))}>
            <svg aria-hidden="true" width="10" height="10" viewBox="0 0 10 10" fill="currentColor">
              <path d={open ? 'M1 3H9L5 8Z' : 'M3 1V9L8 5Z'} />
            </svg>{name}
          </button>
          {open && <div id={id + i}>{grid(items, false, !!items[0]?.prototype)}</div>}
        </section>
      })}
    </div>
    {tip && !moving && <div className="wb-material-tip" role="tooltip" style={{ left: tip.x, top: tip.y }}>{tip.title}</div>}
    {moving && <div className="wb-material-drag" aria-hidden="true"><Glyph item={moving} /></div>}
  </div>
}
