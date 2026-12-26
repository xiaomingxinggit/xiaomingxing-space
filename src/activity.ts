import type { Note, Snapshot } from '../shared/vault'

type ActivityDay = { date: string; files: Note[]; missing?: number }
export const dayCount = (day: ActivityDay) => day.files.length + (day.missing ?? 0)

export function recentDays(files: Note[], today: string, history?: Snapshot['activity']) {
  return groupByDay(files, today, 7, history)
}

export function recentYear(files: Note[], today: string, history?: Snapshot['activity']) {
  return groupByDay(files, today, 365, history)
}

function groupByDay(files: Note[], today: string, days: number, history?: Snapshot['activity']): ActivityDay[] {
  const calendar = new Intl.DateTimeFormat('sv-SE')
  const end = new Date(today + 'T12:00:00')
  if (!Number.isFinite(end.getTime()) || calendar.format(end) !== today) return []

  const byPath = new Map(files.map(f => [f.path, f]))
  const groups = new Map<string, Set<string>>()
  for (let offset = days - 1; offset >= 0; offset--) {
    const day = new Date(end)
    day.setDate(end.getDate() - offset)
    const date = calendar.format(day)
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
