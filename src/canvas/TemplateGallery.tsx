import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { CanvasDocument } from '../../shared/board-types'
import { BoardIcon } from './BoardIcon'
import { categories, findTemplates, type Template } from './templateCatalog'
import { BoardPreview } from './templatePreview'
import './templateGallery.css'

export { BoardPreview }

const center = { x: 0, y: 0 }

const Preview = memo(function Preview({ item, interactive }: { item: Template; interactive?: boolean }) {
  const doc = useMemo(() => item.create(center), [item])
  return <BoardPreview doc={doc} interactive={interactive} />
})

export function TemplateGallery({ close, insert }: { close: () => void; insert: (doc: CanvasDocument) => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const search = useRef<HTMLInputElement>(null)
  const dismiss = useRef<HTMLButtonElement>(null)
  const back = useRef<HTMLButtonElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const nav = useRef<HTMLElement>(null)
  const previous = useRef<{ id: string; scroll: number; left: number; top: number }>(null)
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('推荐')
  const [preview, setPreview] = useState<Template>()
  const results = findTemplates(query, category)
  const index = preview ? results.indexOf(preview) : -1
  const across = category !== '全部' && !results.length && findTemplates(query).length > 0
  const apply = (item: Template) => insert(item.create(center))
  useEffect(() => {
    const el = dialog.current!
    // 触屏上将焦点留给关闭按钮，避免弹出软键盘遮住模板。
    dismiss.current!.autofocus = matchMedia('(pointer:coarse)').matches
    el.showModal()
    return () => el.close()
  }, [])

  // 保留筛选前后都可见的缩略图，避免输入每个字时重建整份图形。
  useLayoutEffect(() => { list.current?.scrollTo(0, 0) }, [category, query])

  useLayoutEffect(() => {
    if (preview) {
      if (!dialog.current?.contains(document.activeElement) || document.activeElement?.matches(':disabled')) {
        back.current?.focus({ preventScroll: true })
      }
      return
    }
    const old = previous.current
    if (!old || !list.current) return
    list.current.scrollTop = old.scroll
    nav.current?.scrollTo(old.left, old.top)
    list.current.querySelector<HTMLButtonElement>('[data-preview="' + old.id + '"]')?.focus({ preventScroll: true })
    previous.current = null
  }, [preview])

  function show(item: Template) {
    previous.current = { id: item.id, scroll: list.current?.scrollTop ?? 0,
      left: nav.current?.scrollLeft ?? 0, top: nav.current?.scrollTop ?? 0 }
    setPreview(item)
  }
  function step(offset: number) {
    const item = results[index + offset]
    if (item) setPreview(item)
  }
  function cancel() {
    if (preview) setPreview(undefined)
    else close()
  }
  function searchAll(clear: boolean) {
    if (clear) setQuery('')
    setCategory('全部')
    search.current?.focus()
  }
  return <dialog ref={dialog} aria-label="画板模板" className="wb-gallery"
    onCancel={e => { e.preventDefault(); cancel() }}
    onKeyDown={e => {
      if (e.nativeEvent.isComposing || e.altKey) return
      if (e.ctrlKey || e.metaKey) {
        if (e.key === 'Enter' && (preview || e.target === search.current)) {
          e.preventDefault()
          if (!e.repeat && results.length) apply(preview ?? results[0])
        }
        return
      }
      if (e.key === 'Escape') { e.preventDefault(); cancel() }
      if (preview && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
        e.preventDefault()
        step(e.key === 'ArrowLeft' ? -1 : 1)
      }
    }}
    onClick={e => { if (e.target === e.currentTarget) close() }}>
    <div>
      <header>
        {preview ? <>
          <button ref={back} onClick={cancel} aria-label="返回模板库" title="返回模板库" autoFocus>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
              <path d="M20 12H4m7-7-7 7 7 7" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
          <h2 aria-live="polite">{preview.title}</h2>
          <span className="wb-gallery-description">{preview.description}</span>
        </> : <>
          <h2><BoardIcon name="start" />模板库</h2>
          <label>
            <BoardIcon name="search" />
            <input ref={search} type="search" aria-label="搜索模板" placeholder="搜索模板" value={query}
              aria-keyshortcuts="Enter Control+Enter Meta+Enter ArrowDown"
              title="按 Enter 预览首项，Ctrl 或 Command 加 Enter 直接插入"
              onChange={e => setQuery(e.target.value)}
              onKeyDown={e => {
                if (e.nativeEvent.isComposing || e.ctrlKey || e.metaKey || e.altKey || !results.length) return
                if (e.key === 'ArrowDown') {
                  e.preventDefault()
                  list.current?.querySelector<HTMLButtonElement>('[data-preview]')?.focus()
                  return
                }
                if (e.key !== 'Enter') return
                // 阻止同一次回车继续激活预览中刚获得焦点的返回按钮。
                e.preventDefault()
                show(results[0])
              }} />
            {!!query.trim() && <span className="wb-gallery-count" aria-live="polite">{results.length} 个</span>}
          </label>
        </>}
        <button ref={dismiss} onClick={close} aria-label="关闭" title="关闭"><BoardIcon name="close" /></button>
      </header>
      {preview ? <>
        <div className="wb-gallery-detail">
          <Preview key={preview.id} item={preview} interactive />
        </div>
        <footer>
          <button disabled={index === 0} onClick={() => step(-1)} aria-keyshortcuts="ArrowLeft">
            <BoardIcon name="right" />上一个
          </button>
          <button disabled={index === results.length - 1} onClick={() => step(1)} aria-keyshortcuts="ArrowRight">
            下一个<BoardIcon name="right" />
          </button>
          <button aria-label="插入模板" className="wb-gallery-use" aria-keyshortcuts="Control+Enter Meta+Enter"
            title="Ctrl 或 Command 加 Enter 插入" onClick={() => apply(preview)}>使用模板</button>
        </footer>
      </> : <div className="wb-gallery-body">
        <nav ref={nav} aria-label="模板分类">{categories.map(name =>
          <button key={name} onClick={() => setCategory(name)} aria-pressed={category === name}
            data-separator={name === '全部' || undefined}>{name}</button>)}</nav>
        <div ref={list} className="wb-gallery-list">
          {results.map(item => <article key={item.id}>
            <button aria-label={item.title} onClick={() => apply(item)} title={item.description} className="wb-gallery-card">
              <b>{item.title}</b>
              <Preview item={item} />
            </button>
            <div className="wb-gallery-actions">
              <button data-preview={item.id} aria-label={'预览「' + item.title + '」'} onClick={() => show(item)}>预览</button>
              <button aria-label={'使用「' + item.title + '」'} className="wb-gallery-use" onClick={() => apply(item)}>使用</button>
            </div>
          </article>)}
          {!results.length && <div className="wb-gallery-empty">
            <p role="status">没有找到匹配的模板</p>
            {across && <button onClick={() => searchAll(false)}>在全部模板中搜索</button>}
            <button onClick={() => searchAll(true)}>清空筛选</button>
          </div>}
        </div>
      </div>}
    </div>
  </dialog>
}
