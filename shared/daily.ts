import type { Note } from './vault'

export function canTrashDaily(file: Pick<Note, 'path' | 'kind'>, projects: string) {
  return file.kind === 'daily' && !file.path.startsWith(projects + '/') && !file.path.startsWith('_Attachments/')
}

// 文件名使用本地日历日期。日历运算只对年月日做 UTC 算术，避免时区和夏令时改变日期。
export function validDay(value: unknown): value is string {
  return typeof value === 'string' && /^[1-9]\d{3}-\d{2}-\d{2}$/.test(value)
    && new Date(value).toJSON()?.slice(0, 10) === value
}

export function entryDate(path: string) {
  const filename = path.slice(path.lastIndexOf('/') + 1)
  const day = /^(\d{4}-\d{2}-\d{2})(?:[ _-].*)?\.md$/i.exec(filename)?.[1]
  return validDay(day) ? day : undefined
}

export function monthShift(month: string, step: number) {
  const d = new Date(month + '-01')
  d.setUTCMonth(d.getUTCMonth() + step)
  return d.toISOString().slice(0, 7)
}

export function calendarDates(month: string) {
  const first = new Date(month + '-01')
  const offset = (first.getUTCDay() + 6) % 7
  const last = new Date(first)
  last.setUTCMonth(last.getUTCMonth() + 1, 0)
  const count = Math.ceil((offset + last.getUTCDate()) / 7) * 7
  return Array.from({ length: count }, (_, i) => {
    const day = new Date(first)
    day.setUTCDate(1 + i - offset)
    return day.toISOString().slice(0, 10)
  })
}

export function dailyPath(day: string, folder: string, nested = true) {
  return folder + '/' + (nested ? day.slice(0, 7).replace('-', '/') + '/' : '') + day + '.md'
}
