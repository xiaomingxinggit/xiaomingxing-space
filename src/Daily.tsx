import { useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { calendarDates, canTrashDaily, entryDate, monthShift } from '../shared/daily'
import type { Note, Snapshot } from '../shared/vault'
import { Icon } from './Icon'
import { ModuleStats } from './ModuleStats'
import { FileRow, IconButton } from './Views'
import type { Actions } from './workspace'
import './daily.css'

type Props = {
  vault: Snapshot; showToday: boolean; actions: Actions
  writeDay: (day: string) => void; remove: (file: Note) => void
}

const pageSize = 5

function EntryPages({ list, actions, remove, projects }: Pick<Props, 'actions' | 'remove'> & {
  list: Note[]; projects: string
}) {
  const [page, setPage] = useState(1)
  const pages = Math.ceil(list.length / pageSize)
  const current = Math.min(page, pages)
  if (current !== page) setPage(current)
  const start = (current - 1) * pageSize
  return <>
    <div className="entry-rows" style={{ gridTemplateRows: `repeat(${Math.min(pageSize, list.length)}, 1fr)` }}>
      {list.slice(start, start + pageSize).map(file => <div className="daily-entry" key={file.path}>
        <FileRow file={file} detail open={actions.open} />
        <IconButton name="trash" extra="delete-action" title={'删除日记「' + file.title + '」'}
          disabled={actions.disabled || file.readOnly || !canTrashDaily(file, projects)} onClick={() => remove(file)} />
      </div>)}
    </div>
    {pages > 1 && <nav className="daily-pagination" aria-label="日记分页">
      <IconButton name="left" title="上一页" disabled={current === 1} onClick={() => setPage(current - 1)} />
      <span aria-live="polite" aria-atomic="true">第 {current} / {pages} 页</span>
      <IconButton name="right" title="下一页" disabled={current === pages} onClick={() => setPage(current + 1)} />
    </nav>}
  </>
}

export function Daily({ vault, actions, writeDay, showToday, remove }: Props) {
  const { today } = vault
  const [month, setMonth] = useState(today.slice(0, 7))
  const [selected, setSelected] = useState(showToday ? today : '')
  const [all, setAll] = useState(!showToday)
  const calendar = useRef<HTMLDivElement>(null)
  const files = useMemo(() => vault.files.filter(f => f.kind === 'daily'), [vault.files])
  const byDate = useMemo(() => {
    const days = new Map<string, Note[]>()
    for (const file of files) {
      const date = entryDate(file.path)
      if (!date) continue
      if (!days.has(date)) days.set(date, [])
      days.get(date)!.push(file)
    }
    return days
  }, [files])
  const dates = calendarDates(month)
  const days = [...byDate.keys()].filter(d => d.startsWith(month)).sort().reverse()
  const entries = days.flatMap(day => byDate.get(day)!)
  const list = selected ? byDate.get(selected) ?? [] : all ? files : entries
  const monthName = month.slice(0, 4) + ' 年 ' + Number(month.slice(5)) + ' 月'
  const tab = selected || (today.startsWith(month) ? today : month + '-01')

  function browse(step: number) {
    const next = monthShift(month, step)
    if (next < '1000-01' || next > '9999-12') return
    setMonth(next)
    setSelected('')
    setAll(false)
  }
  function choose(day: string) {
    setMonth(day.slice(0, 7))
    setSelected(day)
    setAll(false)
    const found = byDate.get(day)
    if (found?.length === 1) actions.open(found[0])
  }
  function navigate(e: KeyboardEvent<HTMLButtonElement>, day: string) {
    const offset = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key]
    if (!offset) return
    e.preventDefault()
    const date = new Date(day)
    date.setUTCDate(date.getUTCDate() + offset)
    const next = date.toISOString().slice(0, 10)
    if (!dates.includes(next)) browse(Math.sign(offset))
    requestAnimationFrame(() => calendar.current?.querySelector<HTMLButtonElement>('[data-date="' + next + '"]')?.focus())
  }
  return <section aria-label="日记">
    <div className="page-top">
      <h1>日记</h1>
      <button className="primary" disabled={actions.disabled && !byDate.has(today)}
        onClick={() => byDate.has(today) ? choose(today) : writeDay(today)}>
        <Icon name={byDate.has(today) ? 'daily' : 'edit'} />今日日记
      </button>
    </div>
    <ModuleStats name="日记" metrics={[
      ['记录天数', days.length, 'daily'], ['本月日记', entries.length, 'edit', 'mint'], ['累计日记', files.length, 'book', 'gold'],
    ]} />
    <div className="daily-layout">
      <section className="card calendar-card" aria-label="日记月历">
        <header>
          <h2 aria-live="polite">{monthName}</h2>
          <div className="fill" />
          <button className="calendar-today" aria-label="回到今天" onClick={() => {
            setMonth(today.slice(0, 7)); setSelected(today); setAll(false)
          }}>今天</button>
          <IconButton name="left" title="上个月" onClick={() => browse(-1)} />
          <IconButton name="right" title="下个月" onClick={() => browse(1)} />
        </header>
        <div className="calendar-days" ref={calendar}>
          {Array.from('一二三四五六日').map(day => <span key={day}>{day}</span>)}
          {dates.map(day => {
            const notes = byDate.get(day)
            const count = notes?.length || 0
            return <button key={day} data-date={day} data-outside={!day.startsWith(month) || undefined}
              aria-label={day + '，' + (count ? count + ' 篇日记' : '暂无日记')} tabIndex={day === tab ? 0 : -1}
              title={notes?.map(f => f.title).join('、') || day} aria-current={day === today ? 'date' : undefined}
              aria-pressed={day === selected} onClick={() => choose(day)} onKeyDown={e => navigate(e, day)}>
              <span>{Number(day.slice(-2))}</span>
              {count > 0 && <i>{count > 1 && <i />}</i>}
            </button>
          })}
        </div>
        <footer><span><i />有日记</span><span><i /><i />同日多篇</span></footer>
      </section>
      <section className="card daily-entries" aria-label="日记列表">
        <header>
          <h2>{selected || (all ? '全部日记' : '本月日记')}<small>{list.length} 篇</small></h2>
          <div className="fill" />
          {!all && <button onClick={() => { setSelected(''); setAll(true) }}>全部日记</button>}
        </header>
        {list.length
          ? <EntryPages key={selected || (all ? 'all' : month)} {...{ list, actions, remove }} projects={vault.folders.projects} />
          : <div className="diary-empty">
            <Icon name="book" />
            <p>{selected ? '这天还没有日记' : all ? '还没有日记' : '这个月还没有日记'}</p>
            {selected && <button className="subbtn" disabled={actions.disabled}
              onClick={() => writeDay(selected)}><Icon name="edit" />写这天的日记</button>}
          </div>}
      </section>
    </div>
  </section>
}
