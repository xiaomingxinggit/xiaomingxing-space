import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import type { Note, ProjectMode, Snapshot, TaskState } from '../shared/vault'
import { projectModes, type Project } from '../shared/projects'
import { projectFolders, taskFile } from '../shared/project-files'
import { FileRow, IconButton } from './Views'
import { Icon } from './Icon'
import { useUnsaved } from './useVault'
import { appearance, columns, obsidianUrl, stateOf, states, types, type Actions, type CreateKind, type Item, type TaskDefaults, type Write } from './workspace'
import './search.css'

export function Modal({ sheet, close, children, label }: { sheet?: boolean; close: () => void; children: ReactNode; label?: string }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = ref.current!
    el.showModal()
    el.querySelector<HTMLElement>('input, textarea')?.focus()
    return () => el.close()
  }, [])
  return (
    <dialog ref={ref} id={sheet ? 'sheet' : 'popup'} aria-label={label ?? (sheet ? '文件详情' : '操作面板')}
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
  const [index, setIndex] = useState(0)
  const selected = useRef<HTMLButtonElement>(null)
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
  const active = Math.min(index, found.length - 1)
  useEffect(() => {
    selected.current?.scrollIntoView({ block: 'nearest' })
  }, [active, term])
  return <Modal close={close}>
    <div className="dialogtitle">
      <Icon name="search" />
      <input id="query" aria-label="搜索文件和任务" autoComplete="off" placeholder="搜索文件、任务或内容…"
        aria-controls="search-results" aria-activedescendant={active >= 0 ? 'result-' + active : undefined}
        value={query} onChange={e => {
          if (e.target.value.trim() !== term) setResult(undefined)
          setQuery(e.target.value)
          setIndex(0)
        }}
        onKeyDown={e => {
          if (active < 0 || e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229) return
          if (e.key === 'Enter') open(found[active])
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault()
            const step = e.key === 'ArrowDown' ? 1 : -1
            setIndex((active + step + found.length) % found.length)
          }
        }} />
      <IconButton name="close" title="关闭" onClick={close} />
    </div>
    <div className="results">
      <div className="searchcaption">{waiting ? '搜索中…' : term ?
        (result?.offline ? '上次读取的文件 · ' : '匹配文件 · ') + found.length : '最近打开'}</div>
      <div id="search-results" role="listbox" aria-label="搜索结果">
        {found.map((f, i) => <FileRow key={f.path} file={f} open={open} detail
          role="option" id={'result-' + i} aria-selected={i === active} tabIndex={-1}
          ref={i === active ? selected : undefined} />)}
      </div>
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

export function TaskFields({ state, setState, day, setDay, today, optional, busy, hideState }: {
  state: TaskState; setState: (value: TaskState) => void; day: string; setDay: (value: string) => void
  today: string; optional: boolean; busy: boolean; hideState?: boolean
}) {
  return <div className="task-fields">
    {!hideState && <label>任务状态
      <select value={state} disabled={busy} onChange={e => setState(e.target.value as TaskState)}>
        {states.map(key => <option key={key} value={key}>{columns[key]}</option>)}
      </select>
    </label>}
    <div className="plan-date">
      <label>计划日期
        <input type="date" min="1000-01-01" max="9999-12-31" required={!optional} readOnly={busy}
          value={day} onChange={e => setDay(e.target.value)} />
      </label>
      {optional && <button type="button" className="unset-day" disabled={busy} aria-pressed={!day}
        onClick={() => setDay(day ? '' : today)}>{day ? '未排期' : '改为今天'}</button>}
    </div>
  </div>
}

export function CreateDialog({ kind, vault, projects, defaults, draft, setDraft, close, actions, write, error, busy, onSaved }: Shared & {
  defaults?: TaskDefaults
  projects: Project[]
  kind: CreateKind; vault: Snapshot; draft: string; setDraft: (s: string) => void
  onSaved: (note: Note) => void
}) {
  const isTask = kind === 'tasks'
  const isMemo = kind === 'memo'
  const isProject = kind === 'projects'
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [mode, setMode] = useState<ProjectMode>('goal')
  const target = defaults?.target
  const project = target && projects.find(p => p.home.path === target.path)
  const [state, setState] = useState<TaskState>(defaults?.state ?? 'todo')
  const [day, setDay] = useState(defaults?.day ?? vault.today)
  const dirty = !!(title || body) || (isTask && day !== (defaults?.day ?? vault.today))
  useUnsaved(dirty)
  const taskReadOnly = isTask && project?.todos.some(t => t.path === project.dir + '/' + taskFile(day || null) && t.readOnly)
  const outdated = target && !projects.some(p => p.home.path === target.path
    && p.home.version === target.version && !p.home.readOnly && !p.closed)
  const dismiss = () => {
    if (!busy && (isMemo || !dirty || confirm('放弃这次新建的内容？'))) close()
  }
  async function submit(e: FormEvent) {
    e.preventDefault()
    if (actions.disabled || outdated || taskReadOnly) return
    const file = await write(target
      ? { action: 'append', title, path: target.path, version: target.version, state, day: day || null }
      : { action: 'create', input: { kind, title: title.trim(), body: isMemo ? draft : body,
        ...(isProject ? { mode } : {}), ...(isTask ? { state, day } : {}) } })
    if (file) {
      if (isTask) defaults?.afterCreate?.(day)
      onSaved(file)
    }
  }
  return <Modal close={dismiss}>
    <div className="dialogtitle"><h2>{isMemo ? '随手记' : '新建' + types[kind]}</h2><div className="fill" />
      <IconButton name="close" title="关闭" onClick={dismiss} disabled={busy} />
    </div>
    <form onSubmit={submit}>
      {!isMemo && <label>{isTask ? '任务' : '项目名称'}
        <input required autoComplete="off" maxLength={90} readOnly={busy} value={title} onChange={e => setTitle(e.target.value)}
          placeholder={isTask ? '接下来要做什么？' : '例如，城市摄影计划'} />
      </label>}
      {isProject && <label>项目类型
        <select value={mode} disabled={busy} onChange={e => setMode(e.target.value as ProjectMode)}>
          {Object.entries(projectModes).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
        </select>
      </label>}
      {isTask && <TaskFields {...{ state, setState, day, setDay, busy }} today={vault.today} optional={!!project?.dir} />}
      {!isTask && <label>{isMemo ? '存入收件箱' : isProject ? mode === 'ongoing' ? '运营方向（选填）' : '项目目标与内容（选填）' : '内容'}
        <textarea required={isMemo} readOnly={busy} maxLength={isMemo ? 4000 : 100000}
          value={isMemo ? draft : body} onChange={e => (isMemo ? setDraft : setBody)(e.target.value)}
          onKeyDown={e => {
            if (isMemo && !e.nativeEvent.isComposing && (e.ctrlKey || e.metaKey) && e.key === 'Enter') {
              e.preventDefault()
              if (draft.trim()) e.currentTarget.form?.requestSubmit()
            }
          }}
          placeholder={isProject ? mode === 'ongoing' ? '你想持续做什么？' : '这个项目想完成什么？' : '记下想法或粘贴链接…'} />
      </label>}
      {isProject && <div className="project-scaffold">
        <span><Icon name="folderOpen" />每个项目都会创建独立文件夹</span>
        <small><span><Icon name="file" />项目主页.md</span>
          {projectFolders.map(folder => <span key={folder}><Icon name="projects" />{folder}</span>)}
        </small>
      </div>}
      {taskReadOnly && <div className="error-notice" role="alert">所选日期的任务文件只读，请检查权限或选择其他日期。</div>}
      {outdated && <div className="error-notice" role="alert">项目主页已变化，请核对项目后重新添加任务。</div>}
      {error && <div className="error-notice" role="alert">{error}</div>}
      <footer>
        {!isTask && <small>存入 {isMemo ? vault.folders.inbox : vault.folders[kind]}</small>}
        <div className="fill" />
        <button className="primary" disabled={actions.disabled || outdated || taskReadOnly || (isMemo ? !draft.trim() : !title.trim())}>
          {isTask ? day === vault.today ? '添加到今天' : '添加任务' : '保存'}
        </button>
      </footer>
    </form>
  </Modal>
}

export function DeleteTaskDialog({ item, current, busy, close, error, actions, write, onDeleted }: Shared & {
  item: Item; current?: Note; onDeleted: () => void
}) {
  const { file, task } = item
  const stale = current?.version !== file.version || current.readOnly
  const dismiss = () => { if (!busy) close() }
  async function remove() {
    if (actions.disabled || stale) return
    const saved = await write({ action: 'deleteTask', path: file.path, version: file.version, line: task.line })
    if (saved) onDeleted()
  }
  return <Modal close={dismiss} label="删除任务">
    <div className="dialogtitle"><h2>删除任务</h2><div className="fill" />
      <IconButton name="close" title="关闭" onClick={dismiss} disabled={busy} />
    </div>
    <div className="delete-task">
      <p>确定删除「{task.label || file.title}」吗？</p>
      <small>仅删除 {file.path} 中的第 {task.line} 行，保留文件和其他内容。</small>
      {(error || stale) && <div className="error-notice" role="alert">{error || '来源已变化，请关闭窗口后重新核对任务。'}</div>}
      <footer>
        <button className="subbtn" disabled={busy} onClick={dismiss}>取消</button>
        <button className="primary" disabled={actions.disabled || stale} onClick={remove}>确认删除</button>
      </footer>
    </div>
  </Modal>
}

function WebLink({ url }: { url: string }) {
  return <p><a className="url" href={url} target="_blank" rel="noreferrer">{url}</a></p>
}

function Reading({ file }: { file: Note }) {
  const lines = file.raw.replace(/^\uFEFF/, '').split(/\r?\n/)
  const end = lines[0].trim() === '---' ? lines.findIndex((s, i) => i > 0 && /^(---|\.\.\.)\s*$/.test(s)) : -1
  const tasks = new Map(file.tasks.map(t => [t.line, t]))
  const first = lines.findIndex((s, i) => i > end && s.trim().length > 0)
  return <div className="document">
    <div className="typesig"><Icon name={appearance[file.kind].icon} />{types[file.kind]}</div>
    <h1>{file.title}</h1>
    {file.url && <WebLink url={file.url} />}
    {lines.map((line, i) => {
      const text = line.trim()
      if (i <= end || !text || (i === first && text === '# ' + file.title)) return null
      const task = tasks.get(i + 1)
      if (task) return <p className="document-task" key={i} data-state={stateOf(task)}>
        <small>{columns[stateOf(task)]}</small><span>{task.label || file.title}</span>
        {task.date && <time dateTime={task.date}>{task.date}</time>}
      </p>
      if (/^#{1,6}\s+/.test(line)) return <h2 key={i}>{line.replace(/^#+\s+/, '')}</h2>
      if (/^https?:\/\/(?!\/)[^\s\\\x00-\x1F]+$/i.test(text) && URL.canParse(text)) {
        return <WebLink key={i} url={text} />
      }
      return <p key={i}>{line.replace(/^[-*+] /, '• ')}</p>
    })}
    {first === -1 && <p>切换到 Markdown 开始记录。</p>}
  </div>
}

const editable = (file: Note) => file.raw.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n')

export function FileSheet({ file, vaultName, current, close, busy, write, error, actions, replace, startEditing, viewOnly }: Shared & {
  file: Note; vaultName: string; current?: Note; replace: (file: Note) => void; startEditing: boolean; viewOnly?: boolean
}) {
  const [editing, setEditing] = useState(startEditing)
  const [value, setValue] = useState<string>()
  const dirty = value !== undefined && value !== editable(file)
  const changed = file.version !== current?.version
  const readOnly = viewOnly || file.readOnly || current?.readOnly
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
        : <Reading file={file} />}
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
