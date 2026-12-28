import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import type { Note, TaskState } from '../shared/vault'
import { containingProjectFolder, everydayTasks, groupProjects } from '../shared/projects'
import { projectRecord } from '../shared/project-files'
import { Apps } from './apps/Apps'
import { tools } from './apps/registry'
import { Attachments } from './Attachments'
import { Projects } from './Projects'
import { Board } from './Board'
import { EditTask } from './TaskEditor'
import { CreateDialog, DeleteTaskDialog, FileSheet, Search } from './Dialogs'
import { Icon } from './Icon'
import { Splash } from './Splash'
import { VaultBrowser } from './VaultBrowser'
import { Daily } from './Daily'
import { dailyPath, entryDate } from '../shared/daily'
import { Inbox, Home, IconButton, OpenVault } from './Views'
import mark from './assets/space.svg'
import { useVault, useUnsaved } from './useVault'
import { appearance, columns, createKinds, createLabels, pages, type Actions, type CreateKind, type Item, type Page, type Period, type TaskDefaults } from './workspace'

const ProjectCanvas = lazy(() => import('./canvas/ProjectCanvas'))

function canvasRoute() {
  return typeof window !== 'undefined' && new URLSearchParams(location.hash.split('?')[1]).get('view') === 'canvas'
}

type Panel = { type: 'search' } | { type: 'create'; kind: CreateKind; defaults?: TaskDefaults }
  | { type: 'file'; file: Note; edit: boolean }
  | { type: 'deleteTask'; item: Item }
  | { type: 'editTask'; item: Item; project: string; afterEdit: (day: string) => void }

function currentPage(): Page {
  const key = typeof window === 'undefined' ? '' : window.location.hash.slice(1).split('?')[0]
  if (key === 'board') return 'tasks'
  return Object.hasOwn(pages, key) ? key as Page : 'home'
}

function currentProject() {
  if (typeof window === 'undefined') return ''
  return new URLSearchParams(window.location.hash.split('?')[1]).get('project') ?? ''
}

export default function App() {
  const { vault, write, upload, refresh, pending, busy, offline, error, notice, notify, clearError } = useVault()
  const [page, setPage] = useState<Page>(currentPage)
  const [project, setProject] = useState(currentProject)
  const [canvas, setCanvas] = useState(canvasRoute)
  const canLeaveCanvas = useRef<() => boolean>(null)
  const inCanvas = canvas && page === 'projects' && !!project && !!vault
  const [todayRequest, setTodayRequest] = useState(0)
  const [period, setPeriod] = useState<Period>('全部任务')
  const [splash, setSplash] = useState(true)
  const [side, setSide] = useState('')
  const [menu, setMenu] = useState(false)
  const [dark, setDark] = useState(false)
  const [panel, setPanel] = useState<Panel>()
  const [draft, setDraft] = useState('')
  const [history, setHistory] = useState<string[]>([])
  const files = vault?.files ?? []
  const projects = useMemo(() => vault ? groupProjects(vault.files, vault.attachments, vault.folders.projects) : [], [vault])
  const tasks = vault ? everydayTasks(files, vault.folders.projects) : []
  const counts: Partial<Record<Page, [number, string]>> = {
    apps: [tools.length, '已接入的工具'],
  }
  if (vault) {
    counts.daily = [files.filter(f => f.kind === 'daily').length, '累计日记']
    counts.inbox = [files.filter(f => f.path.startsWith(vault.folders.inbox + '/')).length, '收件箱文件']
    counts.tasks = [tasks.filter(t => !t.task.done).length, '未完成任务']
    counts.projects = [projects.length, '全部项目']
    counts.attachments = [vault.attachments.length, '全部附件']
  }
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
  function go(next: Page, filter: Period = '全部任务', target = '') {
    settle()
    if (next !== 'daily') setTodayRequest(0)
    setPeriod(filter)
    setPage(next)
    replaceRoute(next, target)
    window.scrollTo(0, 0)
  }
  function replaceRoute(next: Page, target: string, showCanvas = false) {
    setProject(target)
    setCanvas(showCanvas)
    const hash = next === 'home' ? '' : next === 'tasks' ? '#board' : '#' + next
    const params = target ? '?' + new URLSearchParams({ project: target, ...(showCanvas ? { view: 'canvas' } : {}) }) : ''
    window.history.replaceState(null, '', location.pathname + location.search + hash + params)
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
  async function writeDay(day: string) {
    if (!vault) return
    const path = dailyPath(day, vault.folders.daily, vault.folders.dailyFormat === 'YYYY/MM/YYYY-MM-DD')
    const existing = timeline.get(path)
    if (existing) return open(existing)
    const diaries = files.filter(file => file.kind === 'daily' && !file.path.startsWith(vault.folders.projects + '/') && entryDate(file.path) === day)
    if (diaries.length === 1) return open(diaries[0])
    if (diaries.length > 1) {
      go('daily')
      setTodayRequest(n => n + 1)
      return
    }
    const saved = await write({ action: 'create', input: { kind: 'daily', title: '', day } })
    if (saved) open(saved, true)
  }
  async function create(kind: CreateKind, defaults?: TaskDefaults) {
    if (!vault) return
    settle()
    if (kind === 'memo' && page !== 'inbox') go('inbox')
    if (kind === 'daily') return writeDay(vault.today)
    setPanel({ type: 'create', kind, defaults })
  }
  async function memo() {
    if (!draft.trim()) return document.getElementById('draft')?.focus()
    const saved = await write({ action: 'create', input: { kind: 'memo', title: '', body: draft } })
    if (saved) created(saved, 'memo')
  }
  function created(file: Note, kind: CreateKind) {
    if (kind === 'projects' && file.kind === 'projects') {
      close()
      go('projects', undefined, file.path)
      void refresh()
      return
    }
    if (kind === 'memo') setDraft('')
    if (kind === 'memo' || kind === 'tasks') {
      close()
      if (kind === 'tasks' && !timeline.has(file.path)) void refresh()
      notify(kind === 'memo' ? '已保存至 ' + file.path
        : file.kind === 'daily' ? '已添加到今日日记' : '已添加到 ' + file.title)
    } else open(file)
  }
  async function move({ file, task }: Item, state: TaskState) {
    if (disabled || file.readOnly) return
    const next = await write({ action: 'move', path: file.path, version: file.version, line: task.line, state })
    if (next) {
      notify('已移到「' + columns[state] + '」')
    }
  }
  const actions: Actions = {
    open, go, create, disabled,
    async toggle({ file, task }) {
      const next = await write({ action: 'toggle', path: file.path, version: file.version, line: task.line, done: !task.done })
      if (!next) return
      setPanel(p => p?.type === 'file' && p.file.path === next.path ? { ...p, file: next } : p)
    },
  }

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark)
  }, [dark])
  useEffect(() => {
    document.title = (inCanvas ? '项目画板' : pages[page]) + ' · Xiaomingxing Space'
  }, [page, inCanvas])
  useEffect(() => {
    const readRoute = (event: HashChangeEvent) => {
      // 同一页内的地址跳转不会触发 beforeunload。
      if (canLeaveCanvas.current && !canLeaveCanvas.current()) {
        window.history.replaceState(null, '', event.oldURL)
        return
      }
      setPeriod('全部任务')
      setPage(currentPage())
      setProject(currentProject())
      setCanvas(canvasRoute())
    }
    window.addEventListener('hashchange', readRoute)
    return () => window.removeEventListener('hashchange', readRoute)
  }, [])
  useEffect(() => {
    function keydown(event: KeyboardEvent) {
      if (splash || panel || inCanvas) return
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
  }, [splash, panel, inCanvas])

  const dialogProps = { busy, close, actions, write, error }
  const sheet = panel?.type === 'file' ? panel.file : undefined
  const taskProject = panel?.type === 'editTask' ? projects.find(p => p.home.path === panel.project) : undefined
  const canvasProject = inCanvas ? projects.find(p => p.home.path === project) : undefined
  const folder = sheet && vault && containingProjectFolder(sheet.path, vault.folders.projects)
  const managed = sheet && projectRecord(sheet.path, folder)
  const owner = canvasProject ?? (managed ? projects.find(p => p.dir === folder) : undefined)
  const viewOnly = (inCanvas && !canvasProject?.dir) || (!!managed && !owner) || owner?.closed || owner?.home.readOnly
  return <>
    <div id="shell" inert={splash} className={inCanvas ? 'canvas-shell' : side}>
      <div className="scrim" onClick={() => setSide('')} />
      <aside id="side" aria-label="主导航">
        <button className="brand" aria-label="返回工作台" onClick={() => go('home')}>
          <img id="destination" width="34" height="34" src={mark} alt="" />
          <span>Xiaomingxing <i>Space</i></span>
        </button>
        <button className="searchbtn" onClick={search}><Icon name="search" />搜索<kbd>Ctrl K</kbd></button>
        <nav>{(Object.keys(pages) as Page[]).filter(k => k !== 'vault').map(k => {
          const count = counts[k]
          const description = count && count[1] + ' ' + count[0]
          return <button key={k} className={'navrow' + (page === k ? ' active' : '')}
            aria-label={pages[k]} aria-description={description} aria-current={page === k ? 'page' : undefined} onClick={() => go(k)}>
            <Icon name={k === 'home' ? 'grid' : k === 'tasks' ? 'board' : k} />{pages[k]}
            {count && <small title={description}>{count[0]}</small>}
          </button>
        })}
        </nav>
        <div className="pins">
          <h3>{pins.length ? '置顶' : '快捷入口'}</h3>
          {pins.length ? pins.map(file =>
            <button className={'navrow pin ' + appearance[file.kind].color} key={file.path} onClick={() => open(file)}>
              <Icon name={appearance[file.kind].icon} /><span className="ellipsis">{file.title}</span>
            </button>) :
            <button className="navrow pin gold" onClick={() => create('daily')} disabled={disabled}><Icon name="daily" />今日日记</button>
          }
        </div>
        <div className="sidefoot">
          {vault && <OpenVault name={vault.name} />}
          <button className="vault-link" aria-current={page === 'vault' ? 'page' : undefined} onClick={() => go('vault')} title={vault?.name}>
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
              <button key={k} onClick={() => create(k)}><Icon name={k === 'memo' ? 'edit' : k} />{createLabels[k]}</button>)}</div>}
          </div>
        </header>
        <main id="body">
          {!inCanvas && !panel && error && (page !== 'apps' || (vault && !offline)) && <div role="alert" className="error-notice">{error} <button className="subbtn" disabled={busy}
            onClick={() => { clearError(); void refresh() }}>重新读取</button></div>}
          {!inCanvas && page !== 'apps' && vault?.warnings.map(w => <div key={w} className="error-notice" role="alert">{w}</div>)}
          {inCanvas ? <Suspense fallback={<p className="empty">正在打开项目画板…</p>}>
            <ProjectCanvas key={project} canLeave={canLeaveCanvas} project={canvasProject}
              {...{ vault, actions, refresh, error, notify, busy, upload, clearError }}
              back={() => go('projects', undefined, project)} />
          </Suspense> : page === 'apps'
            ? <Apps {...{ projects, upload, disabled }} />
            : vault ? page === 'home'
            ? <Home {...{ vault, actions, tasks, projects }} />
            : page === 'tasks'
            ? <Board {...{ vault, actions, tasks, projects, move, project }}
              edit={(item, afterEdit) => { settle(); setPanel({ type: 'editTask', item, project, afterEdit }) }}
              remove={item => { settle(); setPanel({ type: 'deleteTask', item }) }}
              setProject={path => { setPeriod('全部任务'); replaceRoute('tasks', path) }} initialPeriod={period} />
            : page === 'projects'
            ? <Projects {...{ vault, actions, projects, write, upload, error, busy }} path={project}
              openCanvas={() => { settle(); replaceRoute('projects', project, true); window.scrollTo(0, 0) }}
              enter={path => go('projects', undefined, path)} board={path => go('tasks', '全部任务', path)} />
            : page === 'attachments'
            ? <Attachments {...{ vault, projects, upload, disabled }} />
            : page === 'vault'
            ? <VaultBrowser {...{ vault, actions, offline, visited }} />
            : page === 'daily'
            ? <Daily key={todayRequest} showToday={!!todayRequest} {...{ vault, actions, writeDay }} />
            : <Inbox {...{ vault, actions, draft, setDraft, busy }} save={memo} />
            : pending && <p className="empty">正在读取本地文件…</p>}
        </main>
      </div>
    </div>
    {panel?.type === 'search' && <Search recent={recent} open={open} close={close} />}
    {panel?.type === 'create' && vault && <CreateDialog {...dialogProps} kind={panel.kind} vault={vault}
      projects={projects}
      draft={draft} defaults={panel.defaults} setDraft={setDraft} onSaved={file => created(file, panel.kind)} />}
    {panel?.type === 'editTask' && vault && <EditTask {...dialogProps} entry={panel.item} today={vault.today} project={taskProject}
      locked={disabled || !taskProject || taskProject.closed || taskProject.home.readOnly} afterEdit={panel.afterEdit} />}
    {panel?.type === 'deleteTask' && <DeleteTaskDialog {...dialogProps} item={panel.item}
      current={timeline.get(panel.item.file.path)}
      onDeleted={() => { close(); notify('已删除任务') }} />}
    {sheet && panel?.type === 'file' && vault && <FileSheet {...dialogProps} vaultName={vault.name} file={sheet} current={timeline.get(sheet.path)} viewOnly={viewOnly}
      startEditing={panel.edit} replace={open} />}
    {notice && <div id="toast" role="status">{notice}</div>}
    {splash && <Splash onFinish={() => setSplash(false)} />}
  </>
}
