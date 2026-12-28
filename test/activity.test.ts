import { expect, it } from 'vitest'
import type { Note } from '../shared/vault'
import { activityRange, rangeDays, recentDays, recentYear } from '../src/activity'

function note(title: string, mtime: number): Note {
  return { title, path: title + '.md', mtime, raw: '', version: '', kind: 'notes', tasks: [], readOnly: false }
}

it('滚动范围包含今天，跨年和跨闰年都按日历天数计算', () => {
  for (const [days, start] of [
    [7, '2024-12-26'], [14, '2024-12-19'], [30, '2024-12-03'], [90, '2024-10-04'], [365, '2024-01-03'],
  ] as const) {
    const range = activityRange('2025-01-01', days)
    expect(range).toEqual({ start, end: '2025-01-01' })
    expect(rangeDays([], range)).toHaveLength(days)
  }
})

it('周一为起点，本周截至今天，上周完整覆盖周一到周日', () => {
  expect(activityRange('2025-01-01', '本周')).toEqual({ start: '2024-12-30', end: '2025-01-01' })
  expect(activityRange('2025-01-05', '本周')).toEqual({ start: '2024-12-30', end: '2025-01-05' })
  expect(activityRange('2025-01-06', '本周')).toEqual({ start: '2025-01-06', end: '2025-01-06' })
  expect(activityRange('2025-01-06', '上周')).toEqual({ start: '2024-12-30', end: '2025-01-05' })
})

it('本月截至今天，上月覆盖完整自然月，兼容大小月和闰日', () => {
  expect(activityRange('2024-03-12', '本月')).toEqual({ start: '2024-03-01', end: '2024-03-12' })
  expect(activityRange('2024-03-31', '上月')).toEqual({ start: '2024-02-01', end: '2024-02-29' })
  expect(activityRange('2025-03-01', '上月')).toEqual({ start: '2025-02-01', end: '2025-02-28' })
  expect(activityRange('2026-01-01', '上月')).toEqual({ start: '2025-12-01', end: '2025-12-31' })
})

it('单日自定义范围以本地午夜为界，合并历史和文件时间并去重', () => {
  const start = '2024-03-10'
  const first = note('开始', new Date(2024, 2, 10).getTime())
  const last = note('结束', new Date(2024, 2, 11).getTime() - 1)
  const files = [note('昨天', first.mtime - 1), first, last, note('明天', last.mtime + 1)]
  const history = { [start]: [first.path, last.path, '移走.md', '移走.md'] }
  expect(rangeDays(files, { start, end: start }, history)).toEqual([
    { date: start, files: [last, first], missing: 1 },
  ])
})

it('拒绝错误日期、倒序和超过 365 天的自定义范围', () => {
  expect(rangeDays([], { start: '2025-02-29', end: '2025-03-01' })).toEqual([])
  expect(rangeDays([], { start: '2025-01-01', end: '' })).toEqual([])
  expect(rangeDays([], { start: '2025-01-02', end: '2025-01-01' })).toEqual([])
  expect(rangeDays([], { start: '2024-01-01', end: '2024-12-31' })).toEqual([])
})

it('按本地日历跨年分组，保留没有更新的日期，排除范围外和无效时间', () => {
  const start = note('最早', new Date(2025, 11, 29).getTime())
  const end = note('最晚', new Date(2026, 0, 5).getTime() - 1)
  const files = [start, end, note('过早', start.mtime - 1), note('明天', end.mtime + 1),
    note('无效', NaN), note('溢出', Number.MAX_VALUE)]
  expect(recentDays(files, '2026-01-04')).toEqual([
    { date: '2025-12-29', files: [start] },
    { date: '2025-12-30', files: [] },
    { date: '2025-12-31', files: [] },
    { date: '2026-01-01', files: [] },
    { date: '2026-01-02', files: [] },
    { date: '2026-01-03', files: [] },
    { date: '2026-01-04', files: [end] },
  ])
})

it('同一天内按修改时间倒序，保留原数组顺序', () => {
  const early = note('早', new Date(2024, 1, 29, 1).getTime())
  const late = note('晚', new Date(2024, 1, 29, 22).getTime())
  const files = [early, late]
  expect(recentDays(files, '2024-03-01')[5]).toEqual({ date: '2024-02-29', files: [late, early] })
  expect(files).toEqual([early, late])
})

it('非法基准日不会被自动折算到其他日期', () => {
  expect(recentDays([], '2025-02-29')).toEqual([])
  expect(recentDays([], 'invalid')).toEqual([])
})

it('历史活跃日与本次写入合并，重复路径计一次，移走的文件仍算入当天', () => {
  const file = note('周记', new Date(2026, 1, 23, 12).getTime())
  const history = { '2026-02-21': [file.path, '移走的草稿.md'], '2026-02-22': [file.path, file.path] }
  expect(recentYear([file], '2026-02-23', history).slice(-3)).toEqual([
    { date: '2026-02-21', files: [file], missing: 1 },
    { date: '2026-02-22', files: [file] },
    { date: '2026-02-23', files: [file] },
  ])
})

it('年度热力图包括今天与之前 364 天，跨闰日不漏天，不显示明天', () => {
  const first = note('最早', new Date(2024, 0, 3).getTime())
  const leap = note('闰日', new Date(2024, 1, 29).getTime())
  const last = note('最晚', new Date(2025, 0, 2).getTime() - 1)
  const days = recentYear([note('太早', first.mtime - 1), first, leap, last,
    note('明天', last.mtime + 1)], '2025-01-01')
  expect(days).toHaveLength(365)
  expect(days[0]).toEqual({ date: '2024-01-03', files: [first] })
  expect(days[57]).toEqual({ date: '2024-02-29', files: [leap] })
  expect(days[58]).toEqual({ date: '2024-03-01', files: [] })
  expect(days.at(-1)).toEqual({ date: '2025-01-01', files: [last] })
  expect(days.flatMap(day => day.files)).toEqual([first, leap, last])
})

it('年度热力图按本地午夜划分相邻日期并在同日内按最新修改排序', () => {
  const midnight = new Date(2024, 2, 11).getTime()
  const before = note('前一天', midnight - 1)
  const after = note('当天', midnight)
  const later = note('稍后', midnight + 1)
  expect(recentYear([before, after, later], '2024-03-11').slice(-2)).toEqual([
    { date: '2024-03-10', files: [before] },
    { date: '2024-03-11', files: [later, after] },
  ])
})
