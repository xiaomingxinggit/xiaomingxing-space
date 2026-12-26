import { expect, it } from 'vitest'
import { calendarDates, entryDate, monthShift, validDay } from '../shared/daily'

it('月历以周一起始，跨年和闰月均按本地日历日期处理', () => {
  expect(monthShift('2026-12', 1)).toBe('2027-01')
  expect(monthShift('2026-01', -1)).toBe('2025-12')
  const dates = calendarDates('2024-02')
  expect(dates.length % 7).toBe(0)
  expect(dates[0]).toBe('2024-01-29')
  expect(dates).toContain('2024-02-29')
  expect(dates.at(-1)).toBe('2024-03-03')
  expect(calendarDates('2026-02').filter(day => day.startsWith('2026-02'))).toHaveLength(28)
  expect(calendarDates('2026-06')[0]).toBe('2026-06-01')
})

it('日记优先按日期文件名定位，无日期或无效日期保留在全部列表', () => {
  expect(entryDate('01_Daily/2024/02/2024-02-29.md')).toBe('2024-02-29')
  expect(entryDate('01_Daily/2024-02-29 周四.MD')).toBe('2024-02-29')
  expect(entryDate('01_Daily/2025-02-29.md')).toBeUndefined()
  expect(entryDate('01_Daily/无题.md')).toBeUndefined()
  expect(validDay('2024-02-29')).toBe(true)
  for (const day of ['2026-13-01', '2026-02-29', '2026-04-31', '../2026-05-30', '2026-1-2']) {
    expect(validDay(day)).toBe(false)
  }
})

it('只认日记本身的文件名，父目录带日期不会改变日记或任务的归属', () => {
  const dir = '01_Daily/2026-12-10 归档/2026-12-13_旅行/'
  expect(entryDate(dir + '2026-12-26.md')).toBe('2026-12-26')
  expect(entryDate(dir + '随笔.md')).toBeUndefined()
  expect(entryDate(dir + '2026-02-29 出行.md')).toBeUndefined()
})
