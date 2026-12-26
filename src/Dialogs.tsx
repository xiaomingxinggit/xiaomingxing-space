import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import type { Note, Snapshot } from '../shared/vault'
import { FileRow, IconButton, TaskRow } from './Views'
import { Icon } from './Icon'
import { useUnsaved } from './useVault'
import { appearance, obsidianUrl, types, type Actions, type CreateKind, type Write } from './workspace'

function Modal({ sheet, close, children }: { sheet?: boolean; close: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = ref.current!
    el.showModal()
    el.querySelector<HTMLElement>('input, textarea')?.focus()
    return () => el.close()
  }, [])
  return (
    <dialog ref={ref} id={sheet ? 'sheet' : 'popup'} aria-label={sheet ? '文件详情' : '操作面板'}
      onCancel={e => { e.preventDefault(); close() }}
      onClick={e => {
        if (e.target !== e.currentTarget) return
        const r = e.currentTarget.getBoundingClientRect()
        if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) close()
      }}>
      {children}
    </dialog>
  )
}

export function Search({ recent, open, close }: { recent: Note[]; open: Actions['open']; close: () => void }) {
  const [query, setQuery] = useState('')
  const term = query.trim()
  const [result, setResult] = useState<{ term: string; paths: Set<string>; offline?: boolean }>()
  useEffect(() => {
    if (!term) return
    const abort = new AbortController()
    const timer = setTimeout(async () => {
      try {
        const res = await fetch('/api/vault?q=' + encodeURIComponent(term), {
          headers: { 'X-Space': 'vault' }, signal: abort.signal, cache: 'no-store',
        })
        if (!res.ok) throw new Error()
        const paths: string[] = await res.json()
        if (!abort.signal.aborted) setResult({ term, paths: new Set(paths) })
      } catch {
        if (abort.signal.aborted) return
        const files = recent.filter(f => (f.path + '\n' + f.raw).toLowerCase().includes(term.toLowerCase()))
        setResult({ term, paths: new Set(files.map(f => f.path)), offline: true })
      }
    }, 120)
    return () => { clearTimeout(timer); abort.abort() }
  }, [term, recent])
  const waiting = term && result?.term !== term
  const found = !term ? recent : waiting ? [] : recent.filter(f => result?.paths.has(f.path))
  return <Modal close={close}>
    <div className="dialogtitle">
      <Icon name="search" />
      <input id="query" aria-label="搜索文件和任务" autoComplete="off" placeholder="搜索文件、任务或内容…"
        value={query} onChange={e => setQuery(e.target.value)}
        onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing && found.length) open(found[0]) }} />
      <IconButton name="close" title="关闭" onClick={close} />
    </div>
    <div className="results">
      <div className="searchcaption">{waiting ? '搜索中…' : term ?
        (result?.offline ? '上次读取的文件 · ' : '匹配文件 · ') + found.length : '最近打开'}</div>
      {found.map(f => <FileRow key={f.path} file={f} open={open} detail />)}
      {!waiting && !found.length && <div className="empty">没有找到匹配的文件</div>}
    </div>
  </Modal>
}

interface Shared {
  close: () => void
  actions: Actions
  write: Write
  error: string
  busy: boolean
}

export function CreateDialog({ kind, vault, draft, setDraft, close, actions, write, error, busy, onSaved }: Shared & {
  kind: CreateKind; vault: Snapshot; draft: string; setDraft: (s: string) => void
  onSaved: (note: Note) => void
}) {
  const isTask = kind === 'tasks'
  const isMemo = kind === 'memo'
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [url, setUrl] = useState('')
  const [target, setTarget] = useState<Note>()
  useUnsaved(!!(title || body || url))
  const targets = vault.files.filter(f => (f.kind === 'projects' || f.kind === 'daily') && !f.readOnly)
  const outdated = target && target.version !== targets.find(f => f.path === target.path)?.version
  const dismiss = () => {
    if (!busy && (isMemo || !(title || body || url) || confirm('放弃这次新建的内容？'))) close()
  }
  async function submit(e: FormEvent) {
    e.preventDefault()
    if (actions.disabled || outdated) return
    const file = await write(target
      ? { action: 'append', title, path: target.path, version: target.version }
      : { action: 'create', input: { kind, title: title.trim(), body: isMemo ? draft : body, url: url.trim() } })
    if (file) onSaved(file)
  }
  return <Modal close={dismiss}>
    <div className="dialogtitle"><h2>{isMemo ? '随手记' : '新建' + types[kind]}</h2><div className="fill" />
      <IconButton name="close" title="关闭" onClick={dismiss} disabled={busy} />
    </div>
    <form onSubmit={submit}>
      {!isMemo && <label>{isTask ? '任务' : '名称'}
        <input required autoComplete="off" maxLength={90} readOnly={busy} value={title} onChange={e => setTitle(e.target.value)}
          placeholder={isTask ? '接下来要做什么？' : '输入名称'} />
      </label>}
      {kind === 'bookmarks' && <label>网址
        <input required type="url" readOnly={busy} value={url} onChange={e => setUrl(e.target.value)} placeholder="https://" />
      </label>}
      {isTask ? <label>写入文件
        <select value={target?.path ?? ''} disabled={busy} onChange={e => setTarget(targets.find(f => f.path === e.target.value))}>
          <option value="">收件箱 · 新建任务文件</option>
          {targets.map(f => <option value={f.path} key={f.path}>{f.path}</option>)}
        </select>
      </label> : <label>{isMemo ? '存入收件箱' : '内容'}
        <textarea required={isMemo} readOnly={busy} maxLength={isMemo ? 4000 : 100000}
          value={isMemo ? draft : body} onChange={e => (isMemo ? setDraft : setBody)(e.target.value)}
          placeholder={kind === 'projects' ? '项目说明，可用 - [ ] 添加任务' : '记下此刻的想法…'} />
      </label>}
      {outdated && <div className="error-notice" role="alert">目标文件已变化，请重新选择写入文件。</div>}
      {error && <div className="error-notice" role="alert">{error}</div>}
      <footer>
        <small>{target ? '追加到所选文件' : '存入 ' + (isMemo || isTask ? vault.folders.inbox : vault.folders[kind])}</small>
        <div className="fill" />
        <button className="primary" disabled={actions.disabled || outdated || (isMemo ? !draft.trim() : !title.trim())}>
          {isTask ? '添加到今天' : '保存'}
        </button>
      </footer>
    </form>
  </Modal>
}

function Reading({ file, actions }: { file: Note; actions: Actions }) {
  const lines = file.raw.replace(/^\uFEFF/, '').split(/\r?\n/)
  const end = lines[0].trim() === '---' ? lines.findIndex((s, i) => i > 0 && /^(---|\.\.\.)\s*$/.test(s)) : -1
  const tasks = new Map(file.tasks.map(t => [t.line, t]))
  const first = lines.findIndex((s, i) => i > end && s.trim().length > 0)
  return <div className="document">
    <div className="typesig"><Icon name={appearance[file.kind].icon} />{types[file.kind]}</div>
    <h1>{file.title}</h1>
    {file.url && <p><a className="url" href={file.url} target="_blank" rel="noreferrer">{file.url}</a></p>}
    {lines.map((line, i) => {
      if (i <= end || !line.trim() || (i === first && line.trim() === '# ' + file.title)) return null
      const task = tasks.get(i + 1)
      if (task) return <TaskRow key={i} file={file} task={task} actions={actions} compact />
      if (/^#{1,6}\s+/.test(line)) return <h2 key={i}>{line.replace(/^#+\s+/, '')}</h2>
      return <p key={i}>{line.replace(/^[-*+] /, '• ')}</p>
    })}
    {first === -1 && <p>切换到 Markdown 开始记录。</p>}
  </div>
}

const editable = (file: Note) => file.raw.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n')

export function FileSheet({ file, vaultName, current, close, busy, write, error, actions, replace, startEditing }: Shared & {
  file: Note; vaultName: string; current?: Note; replace: (file: Note) => void; startEditing: boolean
}) {
  const [editing, setEditing] = useState(startEditing)
  const [value, setValue] = useState<string>()
  const dirty = value !== undefined && value !== editable(file)
  const changed = file.version !== current?.version
  const readOnly = file.readOnly || current?.readOnly
  const discard = () => !busy && (!dirty || confirm('放弃尚未保存的修改？'))
  const dismiss = () => { if (discard()) close() }
  useUnsaved(dirty)
  function download() {
    const href = URL.createObjectURL(new Blob([dirty ? value : file.raw], { type: 'text/markdown;charset=utf-8' }))
    const a = document.createElement('a')
    a.href = href
    a.download = file.path.split('/').pop()!
    a.click()
    window.setTimeout(() => URL.revokeObjectURL(href), 2000)
  }
  async function save() {
    if (!dirty || changed || readOnly || actions.disabled) return
    const next = await write({ action: 'save', path: file.path, version: file.version, raw: value })
    if (next) {
      setValue(undefined)
      replace(next)
      setEditing(false)
    }
  }
  return <Modal sheet close={dismiss}>
    <div className="sheethead">
      <Icon name="file" /><span className="ellipsis" title={file.path}>{file.path}</span><div className="fill" />
      <IconButton name="download" title="下载 Markdown 文件" onClick={download} />
      <IconButton name="close" title="关闭" onClick={dismiss} disabled={busy} />
    </div>
    <div className="sheetbody">
      <div className="switch">
        <button className={!editing ? 'selected' : ''} onClick={() => {
          if (discard()) { setValue(undefined); setEditing(false) }
        }}>阅读</button>
        <button className={editing ? 'selected' : ''} onClick={() => setEditing(true)}><Icon name="code" />Markdown</button>
      </div>
      {error && <div className="error-notice" role="alert">{error}</div>}
      {changed && <div className="conflict" role="alert">
        {current ? <>
          <p>磁盘文件已更新。请核对原文，必要时先下载草稿。</p>
          <details><summary>查看磁盘版本</summary><pre>{current.raw}</pre></details>
          <button className="subbtn" onClick={() => {
            if (discard()) { setValue(undefined); replace(current) }
          }}>载入磁盘版本</button>
        </> : '文件已移走或删除，请先下载需要保留的内容。'}
      </div>}
      {editing
        ? <textarea className="raw-editor" aria-label="Markdown 原文" spellCheck={false} readOnly={readOnly || busy}
            value={value ?? editable(file)} onChange={e => setValue(e.target.value)} onKeyDown={e => {
              if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); void save() }
            }} />
        : <Reading file={file} actions={{ ...actions, disabled: actions.disabled || changed || !!readOnly }} />}
    </div>
    <div className="sheetfoot"><Icon name="vault" />{dirty ? '有未保存的修改' : !current ? '文件已移走' :
      <a className="obsidian" href={obsidianUrl(vaultName, file.path)}>
        在 Obsidian 中打开<Icon name="arrow" />
      </a>}
      <div className="fill" />
      {editing ? <button className="primary" onClick={save} disabled={!dirty || changed || readOnly || actions.disabled}>保存</button>
        : <button className="subbtn" onClick={download}><Icon name="download" />下载 .md</button>}
    </div>
  </Modal>
}
