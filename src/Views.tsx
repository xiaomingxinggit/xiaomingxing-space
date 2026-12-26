import { useState, type CSSProperties, type ReactNode } from 'react'
import type { Note, Snapshot } from '../shared/vault'
import { Icon } from './Icon'
import orbit from './assets/orbit.svg'
import { appearance, obsidianUrl, pages, types, when, type Actions, type Item, type Page } from './workspace'

export function OpenVault({ name }: { name: string }) {
  return <a className="open-vault" href={obsidianUrl(name)} title={'打开 ' + name}>
    <svg width="17" height="19" viewBox="0 0 18 20" fill="none" aria-hidden="true">
      <path fill="#8054D7" d="m1 14 3-9L12 1l5 10-4 7-8 1Z" />
      <path fill="#BC9BFF" d="M4 5 12 1 8 12 1 14Z" />
      <path fill="#5830A7" d="m1 14 7-2 5 6-8 1Z" />
      <path fill="#976CEC" d="m12 1 5 10-9 1Z" />
    </svg>
    用 Obsidian 打开<Icon name="arrow" />
  </a>
}

export function IconButton({ name, title, onClick, disabled = false, extra = '' }: {
  name: string; title: string; onClick: () => void; disabled?: boolean; extra?: string
}) {
  return <button className={'iconbtn ' + extra} type="button" title={title}
    aria-label={title} onClick={onClick} disabled={disabled}><Icon name={name} /></button>
}

export function FileRow({ file, open, detail = false }: { file: Note; open: Actions['open']; detail?: boolean }) {
  const { icon, color } = appearance[file.kind]
  return (
    <button className={'file-row ' + color} onClick={() => open(file)} title={file.path}>
      <span className="tile"><Icon name={icon} /></span>
      <span className="ellipsis">
        <span className="title ellipsis">{file.title}</span>
        {detail && <small>{file.path}</small>}
      </span>
      <time title={'修改于 ' + new Date(file.mtime).toLocaleString()}>{when(file.mtime)}</time>
    </button>
  )
}

export function TaskRow({ file, task, actions, compact = false }: Item & { actions: Actions; compact?: boolean }) {
  const disabled = actions.disabled || file.readOnly
  const toggle = () => actions.toggle({ file, task })
  const source = file.kind === 'daily' ? '日记' : file.kind === 'notes' && file.path.startsWith('00_Inbox/') ? '收件箱' : file.title
  return (
    <div className={task.done ? 'task done' : 'task'}>
      <button role="checkbox" aria-checked={task.done} aria-label={task.label} disabled={disabled}
        className={task.done ? 'check selected' : 'check'} onClick={toggle}>
        {task.done && <Icon name="check" />}
      </button>
      <button className="task-title" title={'查看来源 · ' + file.path}
        disabled={compact && disabled} onClick={compact ? toggle : () => actions.open(file)}>
        <span className="ellipsis">{task.label}</span>
      </button>
      {!compact && <button title={file.path} className={'tag ' + appearance[file.kind].color}
        onClick={() => actions.open(file)}>{source}</button>}
    </div>
  )
}

function Project({ file, open }: { file: Note; open: Actions['open'] }) {
  const total = file.tasks.length
  const done = file.tasks.filter(t => t.done).length
  const color = ['blue', 'mint', 'gold', 'violet'][file.title.charCodeAt(0) % 4]
  return (
    <button className={'project ' + color} onClick={() => open(file)} title={file.path}>
      <span className="tile"><Icon name="rocket" /></span>
      <span className="prow">
        <span className="ptitle"><span className="ellipsis">{file.title}</span>
          <small>{done} / {total}</small></span>
        <span className="track"><span style={{ width: (total ? done / total * 100 : 0) + '%' }} /></span>
      </span>
    </button>
  )
}

function CardHead({ icon, title, count, children }: {
  icon: string; title: string; count?: [number, number]; children: ReactNode
}) {
  const [done, total] = count ?? [0, 0]
  return <div className="card-head">
    <Icon name={icon} /><h2>{title}</h2>
    {total > 0 && <div className="counter">
      <span style={{ '--progress': done / total * 360 + 'deg' } as CSSProperties} />{done} / {total}
    </div>}
    <div className="fill" />{children}
  </div>
}

function Welcome({ text, icon, label, start, disabled }: {
  text: string; icon: string; label: string; start: () => void; disabled?: boolean
}) {
  return <div className="welcome">
    <span className="empty-icon"><Icon name={icon} /></span>
    <div><p>{text}</p><button onClick={start} disabled={disabled}>{label}<Icon name="arrow" /></button></div>
  </div>
}

interface ViewProps {
  vault: Snapshot
  actions: Actions
  tasks: Item[]
  recent: Note[]
}

export function Home({ vault, actions, recent, tasks, draft, setDraft, save, busy }: ViewProps & {
  draft: string; setDraft: (value: string) => void; save: () => void; busy: boolean
}) {
  const now = new Date()
  const hour = now.getHours()
  const greet = hour < 5 ? '夜深了' : hour < 12 ? '早上好' : hour < 18 ? '下午好' : '晚上好'
  const date = (now.getMonth() + 1) + ' 月 ' + now.getDate() + ' 日　星期' + '日一二三四五六'[now.getDay()]
  const list = tasks.filter(({ task }) => task.date === vault.today)
  const done = list.filter(({ task }) => task.done).length
  const projects = vault.files.filter(f => f.kind === 'projects' && (!f.status || f.status === 'active'))
  const more = (page: Page) => (
    <button className="more" onClick={() => actions.go(page)}>全部<Icon name="right" /></button>
  )
  const addTask = () => actions.create('tasks')
  return <>
    <div className="hero">
      <div className="hero-copy">
        <h1>{greet}{vault.displayName && '，' + vault.displayName}<svg className="rays" viewBox="0 0 31 31" fill="none" stroke="#ff8849"
          strokeWidth="3.6" strokeLinecap="round" aria-hidden="true"><path d="M4 12 7 3m6 15L24 7m-6 19 10-2" /></svg></h1>
        <div className="meta"><Icon name="daily" />{date}<span className="midline" />
          <button onClick={() => actions.go('tasks')}>{list.length === 0 ? '今天暂无安排' :
            list.length === done ? '今日任务已完成' : <>还有 <strong>{list.length - done}</strong> 项待办</>}</button>
        </div>
      </div>
      <img className="hero-art" src={orbit} alt="" />
    </div>
    <div className="dash">
      <div className="stack">
        <section className="card">
          <CardHead icon="tasks" title="今日任务" count={[done, list.length]}>
            <IconButton name="plus" title="添加今日任务" onClick={addTask} disabled={actions.disabled} />
          </CardHead>
          <div className="card-body">
            {list.map(item => <TaskRow key={item.file.path + ':' + item.task.line} {...item} actions={actions} />)}
            {!list.length && <Welcome text="今天想完成什么？" icon="tasks" start={addTask} label="添加任务" disabled={actions.disabled} />}
          </div>
        </section>
        <section className="card">
          <CardHead icon="recent" title="最近打开">{more('vault')}</CardHead>
          <div className="card-body">
            {recent.slice(0, 3).map(f => <FileRow key={f.path} file={f} open={actions.open} />)}
            {!recent.length && <Welcome text="还没有打开过笔记" icon="book" start={() => actions.create('daily')}
              label="写今日日记" disabled={actions.disabled} />}
          </div>
        </section>
      </div>
      <div className="stack">
        <section className="card note">
          <CardHead icon="edit" title="随手记">
            <IconButton name="expand" title="展开编辑" onClick={() => actions.create('memo')} disabled={busy} />
          </CardHead>
          <div className="paper">
            <textarea id="draft" aria-label="随手记" placeholder="记下此刻的想法…" maxLength={4000}
              value={draft} readOnly={busy} onChange={e => setDraft(e.target.value)}
              onKeyDown={e => {
                if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && !e.nativeEvent.isComposing) {
                  e.preventDefault()
                  save()
                }
              }} />
          </div>
          <div className="notefoot"><Icon name="inbox" />收件箱<div className="fill" />
            <span className="checkhint">Ctrl + Enter</span>
            <button className="primary" onClick={save} disabled={actions.disabled}>保存<Icon name="corner" /></button>
          </div>
        </section>
        <section className="card">
          <CardHead icon="projects" title="进行中的项目">{more('projects')}</CardHead>
          <div className="pile">
            {projects.slice(0, 3).map(f => <Project key={f.path} file={f} open={actions.open} />)}
            {!projects.length && <Welcome text="还没有进行中的项目" icon="rocket" label="新建项目"
              start={() => actions.create('projects')} disabled={actions.disabled} />}
          </div>
        </section>
      </div>
    </div>
  </>
}

export function Collection({ vault, page, actions, tasks, recent }: ViewProps & { page: Exclude<Page, 'home'> }) {
  const [filter, setFilter] = useState('全部')
  const kind = page === 'vault' ? 'notes' : page
  const folder = (f: Note) => f.path.includes('/') ? f.path.split('/')[0] : '根目录'
  const tabs = page === 'tasks' ? ['全部', '今天', '未完成', '已完成'] :
    page === 'vault' ? ['全部', ...new Set(recent.map(folder).sort())] : []
  const items = page === 'tasks' ? tasks.filter(({ task }) => filter === '全部' ||
    (filter === '今天' ? task.date === vault.today : task.done === (filter === '已完成')))
    .map(item => <TaskRow key={item.file.path + ':' + item.task.line} {...item} actions={actions} />) :
    (page === 'vault' ? recent : vault.files).filter(f => page === 'vault'
      ? !tabs.includes(filter) || filter === '全部' || filter === folder(f)
      : f.kind === page).map(f => page === 'projects'
      ? <Project key={f.path} file={f} open={actions.open} />
      : <FileRow key={f.path} file={f} open={actions.open} detail />)
  return <>
    <div className="page-top">
      <h1>{pages[page]}</h1>
      <button className="primary" onClick={() => actions.create(kind)} disabled={actions.disabled}>
        <Icon name="plus" />{kind === 'daily' ? '今日日记' : '新建' + types[kind]}
      </button>
    </div>
    {page === 'vault' && <div className="vault-info"><Icon name="vault" />
      <span>{vault.name} · {vault.files.length} 篇 Markdown · {vault.index === 'sqlite' ? 'SQLite 已连接' : '文件模式'}
        {vault.readOnly && ' · 只读'}</span>
      <OpenVault name={vault.name} /></div>}
    <section className="card list">
      {!!tabs.length && <div className="tabs">{tabs.map(t => <button key={t}
        className={(tabs.includes(filter) ? filter : '全部') === t ? 'selected' : ''}
        onClick={() => setFilter(t)}>{t}</button>)}</div>}
      {items.length ? items : <div className="empty">这里暂时没有内容</div>}
    </section>
  </>
}
