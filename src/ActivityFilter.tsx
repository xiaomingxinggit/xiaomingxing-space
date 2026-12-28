import { useEffect, useRef, useState } from 'react'
import { activityRange, type ActivityPreset, type ActivityRange } from './activity'
import { periodLabels } from './preferences'
import { Icon } from './Icon'

export type PeriodChoice = ActivityPreset | ActivityRange
const common = [365, 90, 30, 7] as const
const shortcuts = ['本周', '上周', '本月', '上月', 14] as const

function shortDate(date: string) {
  return date.slice(5).replace('-', '/')
}

export function ActivityFilter({ today, choice, range, select }: {
  today: string; choice: PeriodChoice; range: ActivityRange; select: (choice: PeriodChoice) => void
}) {
  const [draft, setDraft] = useState<ActivityRange>()
  const root = useRef<HTMLDivElement>(null)
  const toggle = useRef<HTMLButtonElement>(null)
  const min = activityRange(today, 365).start
  const custom = !common.some(value => value === choice)
  const label = typeof choice !== 'object' ? periodLabels[choice] : range.start === range.end
    ? shortDate(range.start) : shortDate(range.start) + ' – ' + shortDate(range.end)
  const invalid = draft && (!draft.start || !draft.end || draft.start < min || draft.end > today || draft.start > draft.end)
  function dismiss() {
    setDraft(undefined)
    toggle.current?.focus({ preventScroll: true })
  }
  useEffect(() => {
    if (!draft) return
    function outside(event: Event) {
      if (!root.current?.contains(event.target as Node)) setDraft(undefined)
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('focusin', outside)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('focusin', outside)
    }
  }, [draft])
  return <div className="activity-filter" ref={root} onKeyDown={e => {
    if (draft && e.key === 'Escape') { e.stopPropagation(); dismiss() }
  }}>
    <div className="switch" role="group" aria-label="时间范围">
      {common.map(value => <button key={value} aria-label={periodLabels[value]} aria-pressed={choice === value}
        className={choice === value ? 'selected' : ''} onClick={() => { setDraft(undefined); select(value) }}>
        {value === 365 ? periodLabels[value] : <><span>近 </span>{value} 天</>}
      </button>)}
      <button ref={toggle} className={'range-toggle' + (custom ? ' selected' : '')}
        aria-label={'自定义日期' + (custom ? '，' + label : '')} title={custom ? range.start + ' 至 ' + range.end : '自定义日期'}
        aria-expanded={!!draft} aria-pressed={custom} onClick={() => setDraft(draft ? undefined : range)}>
        <Icon name="daily" /><span>{custom ? label : '自定义'}</span>
      </button>
    </div>
    {draft && <form className="range-picker" aria-label="选择日期范围" onSubmit={e => {
      e.preventDefault()
      if (!invalid) { select(draft); dismiss() }
    }}>
      <div className="range-shortcuts">
        {shortcuts.map(key => <button key={key} type="button" aria-pressed={choice === key}
          onClick={() => { select(key); dismiss() }}>{periodLabels[key]}</button>)}
      </div>
      <div className="range-dates">
        <label>开始日期<input type="date" min={min} max={today} required value={draft.start}
          onChange={e => setDraft({ ...draft, start: e.target.value })} /></label>
        <label>结束日期<input type="date" min={min} max={today} required value={draft.end}
          onChange={e => setDraft({ ...draft, end: e.target.value })} /></label>
      </div>
      {invalid && <p role="alert">{draft.start && draft.end && draft.start > draft.end
        ? '开始日期不能晚于结束日期' : '请选择最近 365 天内的日期'}</p>}
      <footer>
        <button type="button" className="subbtn" onClick={dismiss}>取消</button>
        <button className="primary" disabled={invalid}>应用</button>
      </footer>
    </form>}
  </div>
}
