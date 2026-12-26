import { useEffect, useState } from 'react'
import type { Note } from '../shared/vault'
import { CreateDialog, FileSheet, Search } from './Dialogs'
import { Icon } from './Icon'
import { Splash } from './Splash'
import { Collection, Home, IconButton, OpenVault } from './Views'
import mark from './assets/space.svg'
import { useVault, useUnsaved } from './useVault'
import { appearance, createKinds, dailyPath, pages, types, type Actions, type CreateKind, type Page } from './workspace'

type Panel = { type: 'search' } | { type: 'create'; kind: CreateKind } | { type: 'file'; file: Note; edit: boolean }

export default function App() {
  const { vault, write, refresh, pending, busy, offline, error, notice, notify, clearError } = useVault()
  const [page, setPage] = useState<Page>('home')
  const [splash, setSplash] = useState(true)
  const [side, setSide] = useState('')
  const [menu, setMenu] = useState(false)
  const [dark, setDark] = useState(false)
  const [panel, setPanel] = useState<Panel>()
  const [draft, setDraft] = useState('')
  const [history, setHistory] = useState<string[]>([])
  const files = vault?.files ?? []
  const tasks = files.flatMap(file => file.tasks.map(task => ({ file, task })))
  const pins = files.filter(file => file.pinned)
  const timeline = new Map(files.map(file => [file.path, file]))
  const visited = history.flatMap(path => timeline.get(path) ?? [])
  const recent = [...visited, ...files.filter(f => !history.includes(f.path))]
  const disabled = !vault || busy || vault.readOnly || offline
  useUnsaved(!!draft)

  function touch(file: Note) {
    setHistory(paths => [file.path, ...paths.filter(p => p !== file.path)].slice(0, 30))
  }

  function settle() {
    setSide(value => value === 'open' ? '' : value)
    setMenu(false)
    clearError()
  }
  function go(next: Page) {
    settle()
    setPage(next)
    window.scrollTo(0, 0)
  }
  function open(file: Note, edit = false) {
    settle()
    touch(file)
    setPanel({ type: 'file', file, edit })
  }
  function search() {
    settle()
    setPanel({ type: 'search' })
  }
  function close() {
    setPanel(undefined)
    clearError()
  }
  async function create(kind: CreateKind) {
    if (!vault) return
    settle()
    if (kind === 'daily') {
      const path = dailyPath(vault.today, vault.folders.daily)
      const note = timeline.get(path)
      if (note) return open(note)
      const saved = await write({ action: 'create', input: { kind, title: '' } })
      if (saved) open(saved, true)
    } else {
      setPanel({ type: 'create', kind })
    }
  }
  async function memo() {
    if (!draft.trim()) return document.getElementById('draft')?.focus()
    const saved = await write({ action: 'create', input: { kind: 'memo', title: '', body: draft } })
    if (saved) created(saved, 'memo')
  }
  function created(file: Note, kind: CreateKind) {
    if (kind === 'memo') setDraft('')
    if (kind === 'memo' || kind === 'tasks') {
      touch(file)
      close()
      notify((kind === 'memo' ? '已保存至 ' : '已添加到 ') + file.path)
    } else open(file)
  }
  const actions: Actions = {
    open, go, create, disabled,
    async toggle({ file, task }) {
      const next = await write({ action: 'toggle', path: file.path, version: file.version, line: task.line, done: !task.done })
      if (!next) return
      touch(next)
      setPanel(p => p?.type === 'file' && p.file.path === next.path ? { ...p, file: next } : p)
    },
  }

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark)
  }, [dark])
  useEffect(() => {
    document.title = pages[page] + ' · Xiaomingxing Space'
  }, [page])
  useEffect(() => {
    function keydown(event: KeyboardEvent) {
      if (splash || panel) return
      if (event.key === 'Escape') settle()
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        search()
      }
    }
    function outside(event: MouseEvent) {
      if (!(event.target as Element).closest('.create')) setMenu(false)
    }
    document.addEventListener('keydown', keydown)
    document.addEventListener('click', outside)
    return () => {
      document.removeEventListener('keydown', keydown)
      document.removeEventListener('click', outside)
    }
  }, [splash, panel])

  const dialogProps = { busy, close, actions, write, error }
  const sheet = panel?.type === 'file' ? panel.file : undefined
  return <>
    <div id="shell" inert={splash} className={side}>
      <div className="scrim" onClick={() => setSide('')} />
      <aside id="side" aria-label="主导航">
        <button className="brand" aria-label="返回工作台" onClick={() => go('home')}>
          <img id="destination" width="34" height="34" src={mark} alt="" />
          <span>Xiaomingxing <i>Space</i></span>
        </button>
        <button className="searchbtn" onClick={search}><Icon name="search" />搜索<kbd>Ctrl K</kbd></button>
        <nav>{(Object.keys(pages) as Page[]).filter(k => k !== 'vault').map(k =>
          <button key={k} className={'navrow' + (page === k ? ' active' : '')}
            aria-current={page === k ? 'page' : undefined} onClick={() => go(k)}>
            <Icon name={k === 'home' ? 'grid' : k} />{pages[k]}
            {k === 'tasks' && <small>{tasks.filter(t => !t.task.done).length}</small>}
          </button>)}
        </nav>
        <div className="pins">
          <h3>{pins.length ? '置顶' : '快捷入口'}</h3>
          {pins.length ? pins.map(file =>
            <button className={'navrow pin ' + appearance[file.kind].color} key={file.path} onClick={() => open(file)}>
              <Icon name={appearance[file.kind].icon} /><span className="ellipsis">{file.title}</span>
            </button>) : <>
            <button className="navrow pin gold" onClick={() => create('daily')} disabled={disabled}><Icon name="daily" />今日日记</button>
            <button className="navrow pin blue" onClick={() => create('notes')} disabled={disabled}><Icon name="edit" />新建笔记</button>
            <button className="navrow pin mint" onClick={() => create('bookmarks')} disabled={disabled}><Icon name="link" />收藏网址</button>
          </>}
        </div>
        <div className="sidefoot">
          {vault && <OpenVault name={vault.name} />}
          <button className="vault-link" onClick={() => go('vault')} title={vault?.name}>
            <span className="vault-icon"><Icon name="vault" /></span>
            <span className="ellipsis">本地资产库<small className="ellipsis">{vault
              ? vault.name + ' · ' + files.length + ' 篇' : pending ? '正在连接' : '未连接'}</small></span>
            <Icon name="chevrons" />
          </button>
        </div>
      </aside>
      <div id="right">
        <header id="bar">
          <IconButton name="panel" title="切换侧栏" onClick={() => {
            const state = matchMedia('(max-width:880px)').matches ? 'open' : 'closed'
            setSide(side === state ? '' : state)
          }} />
          <span className="barsep" /><span className="crumb">我的空间</span><Icon className="crumb" name="right" />
          <b>{pages[page]}</b><div className="fill" />
          <IconButton name="search" extra="sm-search" title="搜索" onClick={search} />
          <IconButton name="refresh" title="刷新资产库" extra={pending ? 'spinning' : ''} disabled={pending || busy}
            onClick={() => void refresh()} />
          <IconButton name="play" title="重播开屏" onClick={() => setSplash(true)} />
          <IconButton name={dark ? 'sun' : 'moon'} title="切换深浅色" onClick={() => setDark(!dark)} />
          <span className="barsep" />
          <div className="create">
            <button className="primary" aria-haspopup="true" aria-expanded={menu} id="new" disabled={disabled}
              onClick={() => setMenu(!menu)}><Icon name="plus" />新建<Icon name="down" /></button>
            {menu && <div id="newmenu">{createKinds.map(k =>
              <button key={k} onClick={() => create(k)}><Icon name={k} />{k === 'daily' ? '今日日记' : '新建' + types[k]}</button>)}</div>}
          </div>
        </header>
        <main id="body">
          {!panel && error && <div role="alert" className="error-notice">{error} <button className="subbtn" disabled={busy}
            onClick={() => { clearError(); void refresh() }}>重新读取</button></div>}
          {vault?.warnings.map(w => <div key={w} className="error-notice" role="alert">{w}</div>)}
          {vault ? page === 'home'
            ? <Home {...{ vault, actions, tasks, recent, draft, setDraft, busy }} save={memo} />
            : <Collection key={page} {...{ vault, actions, tasks, recent, page }} />
            : pending && <p className="empty">正在读取本地文件…</p>}
        </main>
      </div>
    </div>
    {panel?.type === 'search' && <Search recent={recent} open={open} close={close} />}
    {panel?.type === 'create' && vault && <CreateDialog {...dialogProps} kind={panel.kind} vault={vault}
      draft={draft} setDraft={setDraft} onSaved={file => created(file, panel.kind)} />}
    {sheet && panel?.type === 'file' && vault && <FileSheet {...dialogProps} vaultName={vault.name} file={sheet} current={timeline.get(sheet.path)}
      startEditing={panel.edit} replace={open} />}
    {notice && <div id="toast" role="status">{notice}</div>}
    {splash && <Splash onFinish={() => setSplash(false)} />}
  </>
}
