import { useMemo, useState, type CSSProperties, type ReactNode } from 'react'
import type { Note, Snapshot } from '../shared/vault'
import { projectModes, type Project } from '../shared/projects'
import { ModuleStats } from './ModuleStats'
import { Icon } from './Icon'
import orbit from './assets/orbit.svg'
import { appearance, columns, fileColor, obsidianUrl, stateOf, states, when, type Actions, type Item, type Page } from './workspace'
import { activityRange, dayCount, rangeDays, type ActivityPreset } from './activity'
import { ActivityFilter, type PeriodChoice } from './ActivityFilter'
import { periodLabels } from './preferences'
import { Heatmap } from './Heatmap'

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

export function FileRow({ file, open, detail = false, ...props }: React.ComponentProps<'button'> & {
  file: Note; open: Actions['open']; detail?: boolean
}) {
  const { icon } = appearance[file.kind]
  return (
    <button {...props} className={'file-row ' + fileColor(file)} onClick={() => open(file)} title={file.path}>
      <span className="tile"><Icon name={icon} /></span>
      <span className="ellipsis">
        <span className="title ellipsis">{file.title}</span>
        {detail && <small>{file.path}</small>}
      </span>
      <time title={'修改于 ' + new Date(file.mtime).toLocaleString()}>{when(file.mtime)}</time>
    </button>
  )
}

export function TaskRow({ file, task, actions, children }: Item & { actions: Actions; children?: ReactNode }) {
  const disabled = actions.disabled || file.readOnly
  const name = task.label || file.title
  const toggle = () => actions.toggle({ file, task })
  const source = file.kind === 'daily' ? '日记' : file.kind === 'notes' && file.path.startsWith('00_Inbox/') ? '收件箱' : file.title
  return (
    <div className={task.done ? 'task done' : 'task'}>
      <button role="checkbox" aria-checked={task.done} aria-label={name} disabled={disabled}
        className={task.done ? 'check selected' : 'check'} onClick={toggle}>
        {task.done && <Icon name="check" />}
      </button>
      <button className="task-title" title={'查看来源 · ' + file.path}
        onClick={() => actions.open(file)}>
        <span className="ellipsis">{name}</span>
      </button>
      <button title={file.path} className={'tag ' + fileColor(file)}
        onClick={() => actions.open(file)}>{source}</button>
      {children}
    </div>
  )
}

export function ProjectModeBadge({ mode, count }: { mode: Project['mode']; count?: number }) {
  return <span className="project-mode" data-mode={mode}>
    <Icon name={mode === 'goal' ? 'target' : 'infinity'} />
    {projectModes[mode]}{count !== undefined && ' ' + count}
  </span>
}

function HomeProject({ project, actions }: { project: Project; actions: Actions }) {
  const { home: file, done } = project
  const total = project.total
  const color = fileColor(file)
  return (
    <button className={'project ' + color} onClick={() => actions.go('projects', undefined, file.path)} title={file.path}>
      <span className="tile"><Icon name="projects" /></span>
      <span className="prow">
        <span className="ptitle"><span className="ellipsis">{project.label}</span>
          <ProjectModeBadge mode={project.mode} /></span>
        <span className="home-running">
          {!total ? '尚未规划' : project.mode === 'ongoing' ? `累计完成 ${done} 项 · 未完成 ${total - done} 项` : <>
            <span className="track"><span style={{ width: done / total * 100 + '%' }} /></span>
            {done} / {total}
          </>}
        </span>
      </span>
    </button>
  )
}

function CardHead({ icon, title, children }: { icon: string; title?: string; children: ReactNode }) {
  return <div className="card-head">
    <Icon name={icon} />{title && <h2>{title}</h2>}
    <div className="fill" />{children}
  </div>
}

function TodayStats({ items }: { items: Item[] }) {
  const counts = { todo: 0, doing: 0, done: 0 }
  for (const { task } of items) counts[stateOf(task)]++
  const total = items.length
  const percent = (n: number) => total ? n * 100 / total : 0
  const label = states.map(key => columns[key] + ' ' + counts[key] + ' 项').join('，')
  return <section className="card day-tasks" aria-label="今日任务统计">
    <CardHead icon="tasks" title="今日任务"><span className="task-total">共 {total} 项</span></CardHead>
    <div className="task-stats" role="img" aria-label={'今天共 ' + total + ' 项，' + label}>
      <div className={'task-ring' + (total ? '' : ' idle')} style={{
        '--completed': percent(counts.done) + '%',
        '--started': percent(counts.done + counts.doing) + '%',
      } as CSSProperties}>
        <strong>{total ? Math.round(percent(counts.done)) + '%' : '—'}</strong>
        <span>完成率</span>
      </div>
      <dl>{states.map(key => <div key={key}>
        <dt><span style={{ background: 'var(--' + key + ')' }} />{columns[key]}</dt>
        <dd>{counts[key]}</dd>
      </div>)}</dl>
    </div>
  </section>
}

interface ViewProps {
  vault: Snapshot
  actions: Actions
  tasks: Item[]
  projects: Project[]
}

function Overview({ vault, actions, tasks, projects }: ViewProps) {
  const totals = { inbox: 0, projects: projects.filter(p => !p.closed).length, daily: 0 }
  for (const file of vault.files) {
    if (file.path.startsWith(vault.folders.inbox + '/')) totals.inbox++
    if (file.kind === 'daily') totals.daily++
  }
  const metrics = [
    ['inbox', '收件箱', totals.inbox, 'blue'],
    ['tasks', '未完成任务', tasks.filter(t => !t.task.done).length, 'violet'],
    ['projects', '项目', totals.projects, 'mint'],
    ['daily', '日记', totals.daily, 'gold'],
    ['vault', '全部文件', vault.files.length, 'blue'],
  ] as const
  return <section className="overview card" aria-label="工作台总览">
    {metrics.map(([page, label, total, color]) => (
      <button key={page} className={color} aria-label={label + ' ' + total}
        onClick={() => actions.go(page, page === 'tasks' ? '未完成' : undefined)}>
        <span className="tile"><Icon name={page} /></span>
        <span className="stat"><span>{label}</span><strong>{total}</strong></span>
      </button>
    ))}
  </section>
}

function Activity({ vault, actions, defaultPeriod }: Pick<ViewProps, 'vault' | 'actions'> & { defaultPeriod: ActivityPreset }) {
  const [date, setDate] = useState('')
  const [choice, select] = useState<PeriodChoice>(defaultPeriod)
  const range = useMemo(() => typeof choice === 'object' ? choice : activityRange(vault.today, choice), [choice, vault.today])
  const days = useMemo(() => rangeDays(vault.files, range, vault.activity), [range, vault.files, vault.activity])
  const focus = days.find(d => d.date === date)
  const counts = useMemo(() => days.map(day => ({ date: day.date, count: dayCount(day) })), [days])
  const max = Math.max(1, ...counts.map(d => d.count))
  const heat = days.length > 31
  const tickStep = Math.ceil(days.length / 7)
  const title = choice === 365 ? '更新热力图' : (typeof choice === 'object' ? range.start + ' 至 ' + range.end : periodLabels[choice]) + '更新'
  return <section className="card activity" aria-label={title}>
    <CardHead icon="chart" title={focus ? focus.date + ' 更新' : undefined}>
      {focus ? <button className="more" onClick={() => setDate('')}>{heat ? '返回热力图' : '返回趋势图'}</button>
        : <ActivityFilter today={vault.today} {...{ choice, range, select }} />}
    </CardHead>
    {focus ? <div className="day-files">
      {focus.files.map(file => <FileRow key={file.path} file={file} open={actions.open} detail />)}
      {focus.missing && <p className="empty">{focus.missing} 篇文件已移走或删除</p>}
      {!dayCount(focus) && <div className="empty">这天暂无文件更新</div>}
    </div> : heat ? <Heatmap key={range.start + range.end} days={counts} today={vault.today} choose={setDate} />
      : <div className="trend">
      <div className="trend-scroll" key={range.start + range.end}>
        <div className={tickStep === 1 ? 'week-chart' : 'week-chart dense'} style={{ minWidth: days.length * (tickStep === 1 ? 34 : 23) }}>
          {counts.map(({ date, count }, i) => {
            const label = date + ' 更新 ' + count + ' 篇'
            const tick = i === days.length - 1 || (i % tickStep === 0 && i + tickStep < days.length)
            return <button key={date} className={date === vault.today ? 'current-day' : ''} disabled={!count}
              aria-label={label} title={label} onClick={() => setDate(date)}>
              <span className="plot">
                {!!count && <span className="column-bar" style={{ height: count / max * 100 + '%' }}>
                  <span>{count}</span>
                </span>}
              </span>
              <span className="trend-date">{tick && (date === vault.today ? '今天' : date.slice(5).replace('-', '/'))}</span>
            </button>
          })}
        </div>
      </div>
      {!counts.some(d => d.count) && <span className="quiet-week">暂无文件更新</span>}
    </div>}
  </section>
}

export function Home({ vault, actions, tasks, projects, displayName, defaultPeriod }: ViewProps & {
  displayName: string; defaultPeriod: ActivityPreset
}) {
  const now = new Date()
  const hour = now.getHours()
  const greet = hour < 5 ? '夜深了' : hour < 12 ? '早上好' : hour < 18 ? '下午好' : '晚上好'
  const date = (now.getMonth() + 1) + ' 月 ' + now.getDate() + ' 日　星期' + '日一二三四五六'[now.getDay()]
  const list = tasks.filter(({ task }) => task.date === vault.today)
  const done = list.filter(({ task }) => task.done).length
  const active = projects.filter(p => !p.home.status || p.home.status === 'active')
  const more = (page: Page) => (
    <button className="more" onClick={() => actions.go(page)}>全部<Icon name="right" /></button>
  )
  return <>
    <div className="hero">
      <div className="hero-copy">
        <h1 title={displayName || undefined}>{greet}{displayName && '，' + displayName}<svg className="rays" viewBox="0 0 31 31" fill="none" stroke="#ff8849"
          strokeWidth="3.6" strokeLinecap="round" aria-hidden="true"><path d="M4 12 7 3m6 15L24 7m-6 19 10-2" /></svg></h1>
        <div className="meta"><Icon name="daily" />{date}<span className="midline" />
          <button onClick={() => actions.go('tasks')}>{list.length === 0 ? '今天暂无安排' :
            list.length === done ? '今日任务已完成' : <>还有 <strong>{list.length - done}</strong> 项待办</>}</button>
        </div>
      </div>
      <img className="hero-art" src={orbit} alt="" />
    </div>
    <Overview {...{ vault, actions, tasks, projects }} />
    <Activity key={vault.today} {...{ vault, actions, defaultPeriod }} />
    <div className="dash">
      <TodayStats items={list} />
      <section className="card home-projects">
        <CardHead icon="projects" title="进行中的项目">{more('projects')}</CardHead>
        <div className="pile">
          {active.slice(0, 3).map(p => <HomeProject key={p.home.path} project={p} actions={actions} />)}
          {!active.length && <div className="welcome">
            <span className="empty-icon"><Icon name="projects" /></span>
            <p>还没有进行中的项目</p>
          </div>}
        </div>
      </section>
    </div>
  </>
}

type MemoProps = {
  draft: string; setDraft: (value: string) => void; save: () => void; busy: boolean
}

export function Inbox({ vault, actions, draft, setDraft, save, busy }: Pick<ViewProps, 'vault' | 'actions'> & MemoProps) {
  const files = vault.files.filter(f => f.path.startsWith(vault.folders.inbox + '/'))
  const calendar = new Intl.DateTimeFormat('sv-SE')
  const week = new Date(vault.today + 'T00:00:00')
  week.setDate(week.getDate() - 6)
  return <>
    <div className="page-top"><h1>收件箱</h1></div>
    <ModuleStats name="收件箱" metrics={[
      ['待整理', files.length, 'inbox'],
      ['今日更新', files.filter(f => calendar.format(f.mtime) === vault.today).length, 'edit', 'mint'],
      ['一周未动', files.filter(f => f.mtime < week.getTime()).length, 'recent', 'gold'],
    ]} />
    <section className="card note">
      <CardHead icon="edit" title="随手记">
        <IconButton name="expand" title="展开编辑" onClick={() => actions.create('memo')} disabled={busy} />
      </CardHead>
      <div className="paper">
        <textarea id="draft" aria-label="随手记" placeholder="记下想法或粘贴链接…" maxLength={4000}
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
        <button className="primary" onClick={save} disabled={actions.disabled || !draft.trim()}>保存<Icon name="corner" /></button>
      </div>
    </section>
    <section className="card list">
      {files.map(file => <FileRow key={file.path} file={file} open={actions.open} detail />)}
      {!files.length && <div className="empty">收件箱是空的</div>}
    </section>
  </>
}
