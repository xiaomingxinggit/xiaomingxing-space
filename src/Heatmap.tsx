import { memo, useState, type CSSProperties, type KeyboardEvent } from 'react'
import './heatmap.css'

function level(count: number) {
  return count >= 10 ? 4 : count >= 5 ? 3 : count >= 2 ? 2 : count
}

type Day = { date: string; count: number }
const describe = ({ date, count }: Day) => date + ' 更新 ' + count + ' 篇'

export const Heatmap = memo(function Heatmap({ days, today, choose }: { days: Day[]; today: string; choose: (date: string) => void }) {
  const [pointed, setPointed] = useState<number>()
  const [tab, setTab] = useState(days.length - 1)
  if (!days.length) return null
  const offset = (new Date(days[0].date + 'T12:00:00').getDay() + 6) % 7
  const weeks = Math.ceil((days.length + offset) / 7)
  const active = days.filter(d => d.count > 0).length
  const total = days.reduce((sum, d) => sum + d.count, 0)
  function jump(event: KeyboardEvent<HTMLButtonElement>, i: number) {
    const next = new Map([
      ['ArrowLeft', i - 7], ['ArrowRight', i + 7], ['ArrowUp', i - 1], ['ArrowDown', i + 1],
      ['Home', 0], ['End', days.length - 1],
    ]).get(event.key)
    if (next === undefined) return
    event.preventDefault()
    event.currentTarget.parentElement?.querySelectorAll('button')[next]?.focus()
  }

  return <div className="heat" style={{ '--weeks': weeks } as CSSProperties}>
    <div className="heat-calendar">
      <div className="heat-weekdays" aria-hidden="true">
        {['一', '', '三', '', '五', '', '日'].map((label, i) => <span key={i}>{label}</span>)}
      </div>
      <div className="heat-scroll">
        <div className="heat-year">
          <div className="heat-months" aria-hidden="true">
            {days.map(({ date }, i) => {
              if (!date.endsWith('-01') && (i || Number(date.slice(8)) > 14)) return null
              const week = Math.floor((offset + i) / 7)
              return <span key={date} style={{ gridColumn: week + 1, justifySelf: week === weeks - 1 ? 'end' : 'start' }}>
                {Number(date.slice(5, 7))}月
              </span>
            })}
          </div>
          <div className="heat-cells" onMouseLeave={() => setPointed(undefined)}>
            {Array.from({ length: offset }, (_, i) => <span key={i} />)}
            {days.map((day, i) => <button key={day.date} data-level={level(day.count)}
              aria-label={describe(day)} title={describe(day)}
              tabIndex={tab === i ? 0 : -1} aria-current={day.date === today ? 'date' : undefined}
              onMouseEnter={() => setPointed(i)} onFocus={() => { setPointed(i); setTab(i) }}
              onBlur={() => setPointed(undefined)} onKeyDown={e => jump(e, i)}
              onClick={() => choose(day.date)} />)}
          </div>
        </div>
      </div>
    </div>
    <div className="heat-foot">
      <span>{pointed !== undefined ? describe(days[pointed]) : total
        ? '活跃 ' + active + ' 天 · 累计 ' + total + ' 篇次' : '暂无文件更新'}</span>
      <div className="heat-key" title="分别为 0、1、2–4、5–9、10 篇及以上">
        少{[0, 1, 2, 3, 4].map(l => <i key={l} data-level={l} />)}多
      </div>
    </div>
  </div>
})
