import type { Note, Snapshot } from '../shared/vault'
import { validDay } from '../shared/daily'

type ActivityDay = { date: string; files: Note[]; missing?: number }
export const dayCount = (day: ActivityDay) => day.files.length + (day.missing ?? 0)

export type ActivityRange = { start: string; end: string }
export type ActivityPreset = 7 | 14 | 30 | 90 | 365 | '本周' | '上周' | '本月' | '上月'

// 年月日按 UTC 零点作日历运算，避免夏令时偏移。文件时间仍按本地时区分组。
const dayMs = 86_400_000
const isoDay = (time: number) => new Date(time).toISOString().slice(0, 10)

export function activityRange(today: string, preset: ActivityPreset): ActivityRange {
  if (!validDay(today)) return { start: '', end: '' }
  const time = Date.parse(today)
  if (typeof preset === 'number') return { start: isoDay(time - (preset - 1) * dayMs), end: today }
  if (preset === '本周' || preset === '上周') {
    const monday = time - ((new Date(time).getUTCDay() + 6) % 7) * dayMs
    return preset === '本周' ? { start: isoDay(monday), end: today }
      : { start: isoDay(monday - 7 * dayMs), end: isoDay(monday - dayMs) }
  }
  const first = today.slice(0, 8) + '01'
  if (preset === '本月') return { start: first, end: today }
  const end = isoDay(Date.parse(first) - dayMs)
  return { start: end.slice(0, 8) + '01', end }
}

export function recentDays(files: Note[], today: string, history?: Snapshot['activity']) {
  return rangeDays(files, activityRange(today, 7), history)
}

export function recentYear(files: Note[], today: string, history?: Snapshot['activity']) {
  return rangeDays(files, activityRange(today, 365), history)
}

export function rangeDays(files: Note[], { start, end }: ActivityRange, history?: Snapshot['activity']): ActivityDay[] {
  if (!validDay(start) || !validDay(end) || start > end) return []
  const first = Date.parse(start)
  const last = Date.parse(end)
  if (last - first >= 365 * dayMs) return []

  const calendar = new Intl.DateTimeFormat('sv-SE')
  const byPath = new Map(files.map(f => [f.path, f]))
  const groups = new Map<string, Set<string>>()
  for (let time = first; time <= last; time += dayMs) {
    const date = isoDay(time)
    groups.set(date, new Set(history?.[date]))
  }
  for (const file of files) {
    if (!Number.isFinite(file.mtime) || !Number.isFinite(new Date(file.mtime).getTime())) continue
    // 包含尚未重新扫描的刚保存文件，也适用于活动记录不可用的情况。
    groups.get(calendar.format(file.mtime))?.add(file.path)
  }
  return Array.from(groups, ([date, paths]) => {
    const current = [...paths].flatMap(path => byPath.get(path) ?? [])
    const missing = paths.size - current.length
    return { date, files: current.sort((a, b) => b.mtime - a.mtime), ...(missing && { missing }) }
  })
}
