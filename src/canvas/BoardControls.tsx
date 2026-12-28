import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { CanvasDocument } from '../../shared/board-types'
import type { Attachment } from '../../shared/vault'
import { AttachmentRow } from '../Attachments'
import { BoardIcon, type SymbolName } from './BoardIcon'
import { findOccurrences, nextOccurrence, replaceText } from './boardFind'
import { highlightMatches } from './boardHighlights'
import './boardFind.css'

export type Menu = 'templates' | 'files' | 'zoom' | 'share' | 'more' | 'mode' | 'search'
  | 'theme' | 'editDiagram' | 'mermaid' | 'plantuml' | 'textLink' | 'urlInfo' | 'link' | 'context' | 'quick' | 'insert' | 'export' | 'crop'

export function Btn({ icon, name, title, onClick, active, disabled, children, className }: {
  icon?: SymbolName; name: string; title?: string; onClick: () => void; active?: boolean; disabled?: boolean
  children?: ReactNode; className?: string
}) {
  return <button className={className} onClick={onClick} aria-label={name} title={title ?? name}
    disabled={disabled} aria-pressed={active}>{icon && <BoardIcon name={icon} />}{children}</button>
}

export function BoardDialog({ title, name, close, confirm, children }: {
  title: string; name: string; close: () => void; confirm?: () => void; children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    dialog.querySelector('input')?.focus()
    return () => dialog.close()
  }, [])
  return <dialog aria-label={title} ref={ref} className={'wb-dialog wb-' + name}
    onCancel={e => { e.preventDefault(); (confirm ?? close)() }}
    onKeyDown={e => {
      if (confirm && e.key === 'Enter' && !e.nativeEvent.isComposing
        && !(e.target as HTMLElement).closest('[data-cancel]')) {
        e.preventDefault()
        confirm()
      }
    }}
    onClick={e => { if (e.target === e.currentTarget) (confirm ?? close)() }}>
    <div>
      <header><h2>{title}</h2><Btn name="关闭" icon="close" onClick={close} /></header>
      {children}
    </div>
  </dialog>
}

export function Library({ close, files, onFile }: {
  close: () => void; files: Attachment[]; onFile: (file: Attachment) => void
}) {
  const [filter, setFilter] = useState('')
  const assets = files.filter(f => f.path.toLowerCase().includes(filter.trim().toLowerCase()))
  return <BoardDialog title="插入已有附件" name="files" close={close}>
    <input type="search" aria-label="搜索附件" placeholder="搜索项目附件" value={filter} onChange={e => setFilter(e.target.value)} />
    {assets.map(file => <AttachmentRow key={file.id} file={file} onOpen={onFile} />)}
    {!assets.length && <p>{files.length ? '没有匹配的附件' : '还没有附件，可以直接拖入文件。'}</p>}
  </BoardDialog>
}

type SearchProps = { doc: CanvasDocument; close: () => void; locate: (id: string, stay?: boolean, source?: CanvasDocument) => void
  pan: (dx: number, dy: number) => void
  edit: (doc: CanvasDocument) => void; locked: boolean }

export function Locator({ doc, close, locate, edit, locked, pan }: SearchProps) {
  const [query, setQuery] = useState('')
  const [index, setIndex] = useState(0)
  const [expanded, setExpanded] = useState(false)
  const [value, setValue] = useState('')
  const [composing, setComposing] = useState(false)
  const [error, setError] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const active = useRef<HTMLButtonElement>(null)
  const positioned = useRef('')
  const items = useMemo(() => composing ? [] : findOccurrences(doc, query), [doc, query, composing])
  const pos = items.length ? index % items.length : 0
  const item = items[pos]

  useLayoutEffect(() => {
    if (composing || positioned.current === query) return
    positioned.current = query
    if (items.length) locate(items[0].id, true)
  }, [items, query, composing, locate])
  useLayoutEffect(() => {
    // 等待定位后的 DOM 更新（阅读时只临时展开分支），每次匹配只校正一次遮挡。
    const panel = input.current?.closest('.wb-locator')
    if (panel && items.length) {
      let clear: (() => void) | undefined
      const frame = requestAnimationFrame(() => { clear = highlightMatches(panel, items, pos, pan) })
      return () => { cancelAnimationFrame(frame); clear?.() }
    }
  }, [items, pos, expanded])
  useLayoutEffect(() => {
    active.current?.scrollIntoView({ block: 'nearest' })
  }, [items, pos])

  function go(delta: number) {
    if (!items.length) return
    const next = (pos + delta + items.length) % items.length
    setIndex(next)
    if (next !== pos) locate(items[next].id, true)
    input.current?.focus()
  }
  function replace(all = false) {
    if (locked || !item || (!all && !item.replaceable)) return
    let next: CanvasDocument
    try { next = replaceText(doc, query, value, all ? undefined : item) }
    catch (err) {
      if (!(err instanceof RangeError)) throw err
      setError(err.message)
      return
    }
    setError('')
    const remaining = next === doc ? items : findOccurrences(next, query)
    if (!remaining.length) {
      setIndex(0)
      if (next !== doc) edit(next)
      return
    }
    const nextIndex = all ? 0 : nextOccurrence(remaining, item, pos, value)
    setIndex(nextIndex)
    locate(remaining[nextIndex].id, true, next)
  }
  // 只渲染当前位置附近的预览，避免大段重复文字产生过量的按钮。
  const start = Math.max(0, Math.min(pos - 25, items.length - 50))
  return <div className="wb-float wb-locator" data-popup="" onKeyDown={e => {
    if (e.nativeEvent.isComposing) return
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
      e.preventDefault()
      input.current?.select()
    }
    if (e.key !== 'Escape') e.stopPropagation()
  }}>
    <div>
      {!locked && <Btn name={expanded ? '收起替换' : '展开替换'} icon={expanded ? 'down' : 'right'} onClick={() => setExpanded(!expanded)} />}
      <input type="search" autoFocus ref={input} placeholder="查找画板内容" aria-label="查找画板内容" value={query}
        onCompositionStart={() => setComposing(true)} onCompositionEnd={() => setComposing(false)}
        onChange={e => { setQuery(e.target.value); setIndex(0); setError('') }}
        onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) go(e.shiftKey ? -1 : 1) }} />
      <small aria-live="polite">{items.length ? (pos + 1) + '/' + items.length : '0 个结果'}</small>
      <Btn name="上一项" title="上一项 (Shift + Enter)" icon="up" disabled={!item} onClick={() => go(-1)} />
      <Btn name="下一项" title="下一项 (Enter)" icon="down" disabled={!item} onClick={() => go(1)} />
      <Btn icon="close" name="关闭" onClick={close} />
    </div>
    {!locked && expanded && <div className="wb-replace">
      <input autoFocus aria-label="替换为" placeholder="替换为" value={value} onChange={e => { setValue(e.target.value); setError('') }}
        onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) replace() }} />
      <button disabled={!item?.replaceable} onClick={() => replace()}>替换</button>
      <button disabled={!items.some(n => n.replaceable)} onClick={() => replace(true)}>全部替换</button>
    </div>}
    {!locked && expanded && error && <p role="alert">{error}</p>}
    {!!items.length && <section className="wb-find-results">{items.slice(start, start + 50).map((hit, i) => {
      const { id, text, from, to } = hit
      const prefix = (from > 8 ? '…' : '') + text.slice(Math.max(0, from - 8), from)
      const suffix = text.slice(to, to + 32) + (to + 32 < text.length ? '…' : '')
      const word = text.slice(from, to)
      const current = pos === start + i
      return <button key={id + hit.field + from} aria-label={'定位「' + prefix + word + suffix + '」'}
        ref={current ? active : undefined} aria-current={current}
        onClick={() => expanded || items.length > 1 ? go(start + i - pos) : locate(id)}>
        <small>{start + i + 1}</small>
        <span className="ellipsis">{prefix}<mark>{word}</mark>{suffix}</span>
        {!locked && !hit.replaceable && <small>只读</small>}
      </button>
    })}</section>}
  </div>
}
