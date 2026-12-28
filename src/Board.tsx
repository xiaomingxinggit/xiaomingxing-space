import { useState, type DragEvent, type ReactNode } from 'react'
import type { Snapshot, TaskState } from '../shared/vault'
import type { Project } from '../shared/projects'
import { ModuleStats } from './ModuleStats'
import { Icon } from './Icon'
import { IconButton, TaskRow } from './Views'
import { appearance, columns, fileColor, stateOf, states, type Actions, type Item, type Period } from './workspace'
import './board.css'

type Move = (item: Item, state: TaskState) => Promise<void>
const keyOf = ({ file, task }: Item) => file.path + ':' + task.line

function EmptyArt({ state }: { state: TaskState }) {
  return <svg className="lane-art" viewBox="0 0 114 80" aria-hidden="true" fill="none"
    stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="57" cy="40" r="32" fill="currentColor" opacity=".08" stroke="none" />
    <ellipse cx="57" cy="40" rx="52" ry="13" transform="rotate(-22 57 40)" strokeDasharray="3 5" opacity=".46" />
    <path d="M88 14v8m-4-4h8M22 44v6m-3-3h6" />
    <circle cx="87" cy="60" r="2.1" fill="currentColor" stroke="none" />
    {state === 'todo' && <g transform="rotate(-9 57 40)">
      <rect x="42" y="21" rx="5" width="30" height="38" fill="var(--paper)" />
      <rect x="50" y="18" width="14" height="7" rx="3" fill="var(--paper)" />
      <path d="M49 34h16m-16 7h16m-16 7h9" />
    </g>}
    {state === 'doing' && <g>
      <path d="M33 36 81 20 65 62 53 47 42 52l3-10Z" fill="var(--paper)" />
      <path d="m45 42 36-22-28 27m-8-5-3 10" />
      <path d="m36 53-8 6m17-1-7 6" strokeDasharray="3 3" />
    </g>}
    {state === 'done' && <g>
      <path d="M45 24H35q0 17 15 18m19-18h10q0 17-15 18M57 48v11m-11 1h22" />
      <path d="M44 20h26q0 28-13 28T44 20Z" fill="var(--paper)" />
      <path d="m51 32 4 4 8-8" strokeWidth="2.5" />
    </g>}
  </svg>
}

function TaskCard({ item, today, actions, children, start, end, active }: {
  item: Item; today: string; actions: Actions; children: ReactNode
  start: (event: DragEvent) => void; end: () => void; active: boolean
}) {
  const { task, file } = item
  const locked = actions.disabled || file.readOnly
  const date = task.date
  const overdue = date && date < today && !task.done
  const name = task.label || file.title
  const inbox = file.path.startsWith('00_Inbox/')
  const source = inbox ? '收件箱' : file.kind !== 'daily' ? file.title
    : file.title === today ? '今日日记' : '日记 · ' + file.title
  const icon = inbox ? 'inbox' : file.kind === 'daily' ? 'book' : appearance[file.kind].icon
  return <article className={'ticket' + (active ? ' moving' : '')} aria-label={name}
    draggable={!locked} onDragStart={start} onDragEnd={end}>
    <div className="ticket-top">
      <button className={'check' + (task.done ? ' selected' : '')} role="checkbox"
        aria-label={name} aria-checked={task.done} disabled={locked} onClick={() => actions.toggle(item)}>
        {task.done && <Icon name="check" />}
      </button>
      <button className="ticket-name" title={'查看来源 · ' + file.path} onClick={() => actions.open(file)}>{name}</button>
      {children}
    </div>
    <div className="ticket-foot">
      <button className={'ticket-source ' + fileColor(file)} onClick={() => actions.open(file)} title={file.path}>
        <Icon name={icon} /><span className="ellipsis">{source}</span>
      </button>
      {date && <time dateTime={date} title={'计划日期 ' + date}
        className={overdue ? 'late' : date === today ? 'now' : ''}>
        <Icon name="daily" />
        <span className="sr-only">{overdue && '已逾期，'}计划日期 {date}</span>
        <span aria-hidden="true">{overdue ? '逾期 · ' : date !== today && '计划 '}{date === today ? '今天' :
          date.slice(0, 4) === today.slice(0, 4) ? date.slice(5).replace('-', '/') : date.replaceAll('-', '/')}</span>
      </time>}
    </div>
  </article>
}

const periods: Period[] = ['全部任务', '今天', '已逾期', '未完成', '已完成']

type BoardProps = {
  projects: Project[]; project: string; setProject: (path: string) => void
  edit: (item: Item, afterEdit: (day: string) => void) => void
  vault: Snapshot; tasks: Item[]; actions: Actions; move: Move; remove: (item: Item) => void; initialPeriod: Period
}

export function Board(props: BoardProps) {
  // 视图偏好属于整个 TODO，搜索、日期、拖动状态只属于当前范围。
  const [list, setList] = useState(false)
  return <TaskScope key={props.initialPeriod + ':' + props.project} {...props} list={list} setList={setList} />
}

function TaskScope({ vault, tasks, projects, actions, move, remove, edit, initialPeriod, project, setProject, list, setList }:
  BoardProps & { list: boolean; setList: (value: boolean) => void }) {
  const [period, setPeriod] = useState<Period>(initialPeriod)
  const [day, setDay] = useState('')
  const [query, setQuery] = useState('')
  const [drag, setDrag] = useState<Item>()
  const [over, setOver] = useState<TaskState>()
  const group = projects.find(p => p.home.path === project)
  const selected = group?.home
  const missing = !!project && !group
  const taskActions = group?.closed || selected?.readOnly ? { ...actions, disabled: true } : actions
  const cannotAdd = taskActions.disabled || missing
  const source = project ? group?.tasks ?? [] : tasks
  const term = query.trim().toLowerCase()
  const shown = source.filter(({ file, task }) => {
    if (term && !(task.label + '\n' + file.path + '\n' + file.title).toLowerCase().includes(term)) return false
    if (day) return task.date === day
    if (period === '今天') return task.date === vault.today
    if (period === '已逾期') return !task.done && task.date && task.date < vault.today
    if (period === '未完成') return !task.done
    return period === '全部任务' || task.done
  })
  const done = shown.filter(item => item.task.done).length
  const doing = shown.filter(item => stateOf(item.task) === 'doing').length
  const complete = shown.length ? Math.round(100 * done / shown.length) : 0
  function add(state: TaskState) {
    if (cannotAdd) return
    actions.create('tasks', {
      state, day: day || vault.today, target: selected,
      afterCreate(planned) {
        setQuery('')
        if (day || planned !== vault.today) setDay(planned)
        if (period !== '今天' || planned !== vault.today) setPeriod('全部任务')
      },
    })
  }
  function taskMenu(item: Item) {
    const { file, task } = item
    const locked = taskActions.disabled || file.readOnly
    return <span className="move-grip" title={locked ? '任务只读' : '移动或删除任务'}>
      <Icon name="more" />
      <select disabled={locked} aria-label={'移动任务「' + (task.label || file.title) + '」'} value={stateOf(task)}
        onChange={e => {
          const value = e.target.value
          if (value === 'delete') remove(item)
          else if (value === 'edit') edit(item, next => {
            setQuery('')
            if (day) setDay(next)
            setPeriod('全部任务')
          })
          else void move(item, value as TaskState)
        }}>
        {group?.editableTasks.has(task) && <option value="edit">编辑任务…</option>}
        {states.map(s => <option key={s} value={s}>移到{columns[s]}</option>)}
        <option value="delete">删除任务…</option>
      </select>
    </span>
  }
  function release() {
    setDrag(undefined)
    setOver(undefined)
  }
  function canDrop(state: TaskState) {
    return drag && !taskActions.disabled && !drag.file.readOnly && stateOf(drag.task) !== state
  }
  function drop(event: DragEvent, state: TaskState) {
    event.preventDefault()
    if (drag && canDrop(state)) void move(drag, state)
    release()
  }
  return <div className="board-view">
    {selected && <button className="board-return" aria-label="返回项目" title={selected.path}
      onClick={() => actions.go('projects', undefined, selected.path)}>
      <Icon name="left" /><span className="ellipsis">{group.label}</span>
    </button>}
    <div className="board-heading">
      <div>
        <h1>TODO</h1>
        <div className="board-progress">
          <progress max="100" value={complete} aria-label="任务完成进度" />
          <span>已完成 <strong>{done}</strong> / {shown.length}</span>
        </div>
      </div>
      <div className="board-controls">
        <div className="switch" role="group" aria-label="任务视图">
          <button aria-pressed={!list} className={!list ? 'selected' : ''} onClick={() => setList(false)}><Icon name="board" />看板</button>
          <button aria-pressed={list} className={list ? 'selected' : ''} onClick={() => setList(true)}><Icon name="list" />列表</button>
        </div>
        <button className="primary" disabled={cannotAdd} onClick={() => add('todo')}><Icon name="plus" />新建任务</button>
      </div>
    </div>
    <div className="board-toolbar">
      <div className="board-periods" role="group" aria-label="任务筛选">
        {periods.map(p => <button key={p} aria-pressed={!day && p === period} onClick={() => { setDay(''); setPeriod(p) }}>{p}</button>)}
      </div>
      <div className="board-filters">
        <label className="board-search"><Icon name="search" />
          <input type="search" value={query} placeholder="搜索任务" aria-label="搜索任务" onChange={e => setQuery(e.target.value)} />
        </label>
        <label className="board-date" data-selected={!!day} title="按计划日期筛选">
          <Icon name="daily" />
          <input type="date" aria-label="按计划日期筛选" min="1000-01-01" max="9999-12-31" value={day}
            onChange={e => { setDay(e.target.value); setPeriod('全部任务') }} />
        </label>
        <label className="board-project"><Icon name="filter" />
          <select aria-label="按项目筛选" value={project} onChange={e => setProject(e.target.value)}>
            <option value="">普通任务</option>
            {missing && <option value={project} disabled>项目已移走</option>}
            {projects.map(({ home, label }) => <option key={home.path} value={home.path}>{label}</option>)}
          </select>
          <Icon name="down" />
        </label>
      </div>
    </div>
    {group?.closed ? <div className="board-clear" role="status">项目已结束，任务仅供回看。恢复项目后可继续操作。</div>
      : selected?.readOnly && <div className="board-clear" role="status">项目主页只读，无法向该项目添加任务。</div>}
    {missing && <div className="board-clear" role="status">
      项目主页已移动或删除。
      <button onClick={() => setProject('')}>清除筛选</button>
    </div>}
    {list && <ModuleStats name="任务" metrics={[
      ['待办', shown.length - done - doing, 'tasks', 'violet'], ['进行中', doing, 'recent'], ['已完成', done, 'check', 'mint'],
    ]} />}
    {list ? <section className="card list" aria-label="任务列表">
      {shown.map(item => <TaskRow key={keyOf(item)} {...item} actions={taskActions}>{taskMenu(item)}</TaskRow>)}
      {!shown.length && <div className="empty">暂无任务</div>}
    </section> : <div className="lanes">
      {states.map(state => {
        const items = shown.filter(({ task }) => stateOf(task) === state)
        return <section key={state} aria-label={columns[state]} className={'lane ' + state + (over === state ? ' drop' : '')}
          onDragOver={e => {
            if (!canDrop(state)) return
            e.preventDefault()
            e.dataTransfer.dropEffect = 'move'
            setOver(state)
          }}
          onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(undefined) }}
          onDrop={e => drop(e, state)}>
          <div className="lane-title">
            <span className="lane-status">{state === 'done' && <Icon name="check" />}</span>
            <h2>{columns[state]}</h2><span className="lane-count">{items.length}</span><div className="fill" />
            <IconButton name="plus" title={'添加到' + columns[state]} disabled={cannotAdd} onClick={() => add(state)} />
          </div>
          {items.map(item => <TaskCard key={keyOf(item)} item={item} today={vault.today} actions={taskActions}
            active={!!drag && keyOf(item) === keyOf(drag)}
            start={event => {
              event.dataTransfer.effectAllowed = 'move'
              event.dataTransfer.setData('application/x-space-task', 'move')
              setDrag(item)
            }} end={release}>{taskMenu(item)}</TaskCard>)}
          {!items.length && <div className="lane-empty">
            <EmptyArt state={state} />
            <span>{over === state ? '松开即可移入' :
              state === 'todo' ? '暂无待办任务' : state === 'doing' ? '暂无进行中的任务' : '暂无已完成的任务'}</span>
          </div>}
          <button className="lane-add" disabled={cannotAdd} onClick={() => add(state)}><Icon name="plus" />添加任务</button>
        </section>
      })}
    </div>}
  </div>
}
