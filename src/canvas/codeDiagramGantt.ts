import { caption, Diagram, fail, textWidth, type SourceLine } from './codeDiagramLayout'

const minute = 60_000, hour = 60 * minute, day = 24 * hour
const units = new Map([['ms', 1], ['s', 1000], ['m', minute], ['h', hour], ['d', day], ['w', 7 * day]])
const tickUnits = new Map([['millisecond', 1], ['second', 1000], ['minute', minute], ['hour', hour], ['day', day], ['week', 7 * day]])
const weekdays = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']
const formats = /^(?:(?:YYYY-MM-DD|YYYY\/MM\/DD|DD-MM-YYYY|DD\/MM\/YYYY|MM\/DD\/YYYY)(?: HH:mm(?::ss)?)?|HH:mm(?::ss)?)$/
const flags = new Set(['active', 'done', 'crit', 'milestone'])
type Task = { no: number; name: string; start: number; end: number; tags: Set<string>; section?: SourceLine }
type Options = {
  format: string; axis?: string; interval?: number; intervalLine?: number
  daysOff: Set<number>; holidays: Set<number>
}

// 用 UTC 表达图上的日历刻度，不受本机时区或夏令时影响。严格校验，避免 2 月 30 日自动滚进 3 月。
function parseDate(text: string, format: string, no: number) {
  if (text.replace(/\d/g, '0') !== format.replace(/[A-Za-z]/g, '0')) fail(no, '请按 ' + format + ' 填写日期。')
  const values: Record<string, number> = { YYYY: 2000, MM: 1, DD: 1, HH: 0, mm: 0, ss: 0 }
  for (const part of format.matchAll(/YYYY|MM|DD|HH|mm|ss/g)) {
    values[part[0]] = Number(text.slice(part.index, part.index + part[0].length))
  }
  const { YYYY, MM, DD, HH, mm, ss } = values
  const stamp = Date.UTC(YYYY, MM - 1, DD, HH, mm, ss)
  const date = new Date(stamp)
  if (date.getUTCFullYear() !== YYYY || date.getUTCMonth() + 1 !== MM || date.getUTCDate() !== DD
    || HH > 23 || mm > 59 || ss > 59) fail(no, '日期或时间不存在。')
  return stamp
}

function axisLabel(stamp: number, format: string) {
  const date = new Date(stamp), iso = date.toISOString()
  const fields: Record<string, string> = {
    Y: iso.slice(0, 4), y: iso.slice(2, 4), m: iso.slice(5, 7), d: iso.slice(8, 10),
    H: iso.slice(11, 13), M: iso.slice(14, 16), S: iso.slice(17, 19), L: iso.slice(20, 23),
    e: String(date.getUTCDate()), b: String(date.getUTCMonth() + 1) + '月',
    a: '周' + '日一二三四五六'[date.getUTCDay()], w: String(date.getUTCDay()),
  }
  return format.replace(/%(.)/g, (_, key: string) => fields[key])
}

function option({ no, text }: SourceLine, options: Options) {
  const parts = text.match(/^(dateFormat|axisFormat|tickInterval|excludes|todayMarker)\s+(.+)$/i)
  if (!parts) return false
  const value = parts[2]
  switch (parts[1].toLowerCase()) {
    case 'dateformat':
      if (!formats.test(value)) fail(no, '请使用 YYYY-MM-DD、DD-MM-YYYY、斜线日期或 HH:mm，可附带秒。')
      options.format = value
      break
    case 'axisformat':
      if (/%(?![YymdHMSLebaw])/.test(value) || textWidth(value) > 180) fail(no, '不支持此刻度格式，请使用 %Y-%m-%d、%m/%d 或 %H:%M 等短格式。')
      options.axis = value
      break
    case 'tickinterval': {
      const tick = value.match(/^([1-9]\d{0,5})(millisecond|second|minute|hour|day|week)$/)
      if (!tick) fail(no, '请填写刻度间隔，例如 1day、2week 或 6hour。')
      options.interval = Number(tick[1]) * tickUnits.get(tick[2])!
      options.intervalLine = no
      break
    }
    case 'excludes':
      for (const token of value.toLowerCase().split(/[,\s]+/)) {
        if (token === 'weekends') options.daysOff.add(6).add(0)
        else if (weekdays.includes(token)) options.daysOff.add(weekdays.indexOf(token))
        else options.holidays.add(parseDate(token, options.format.split(' ')[0], no) / day)
      }
      if (options.daysOff.size === 7) fail(no, '至少要保留一个工作日。')
      break
    case 'todaymarker':
      if (value.toLowerCase() !== 'off') fail(no, '离线甘特图只支持 todayMarker off。')
  }
  return true
}

function skipDays(start: number, duration: number, { daysOff, holidays }: Options, no: number) {
  if (!daysOff.size && !holidays.size) return start + duration
  let time = start
  // 限制日期扫描，超长工期或大量休息日不能拖住编辑器。
  while (time - start <= 3660 * day) {
    const days = Math.floor(time / day), next = (days + 1) * day
    if (!holidays.has(days) && !daysOff.has(new Date(time).getUTCDay())) {
      if (time + duration <= next) return time + duration
      duration -= next - time
    }
    time = next
  }
  fail(no, '排除休息日时，单个任务的工期不能超过十年。')
}

function durationAt(start: number, amount: number, unit: string, no: number) {
  const scale = units.get(unit)
  if (scale) {
    const length = Math.round(amount * scale)
    if (length > 36600 * day) fail(no, '单个任务的工期不能超过一百年。')
    return length
  }
  if (!Number.isInteger(amount)) fail(no, '按月或年指定的工期应为整数。')
  const months = unit === 'M' ? amount : amount * 12
  if (months > 1200) fail(no, '单个任务的工期不能超过一百年。')
  // 月末推进后若目标月份较短，取该月最后一天。
  const date = new Date(start)
  const dayOfMonth = date.getUTCDate()
  date.setUTCMonth(date.getUTCMonth() + months + 1, 0)
  date.setUTCDate(Math.min(dayOfMonth, date.getUTCDate()))
  return date.getTime() - start
}

function schedule(lines: SourceLine[], options: Options) {
  const tasks: Task[] = [], ids = new Map<string, Task>()
  let section: SourceLine | undefined
  function checkSection() {
    if (section && section !== tasks.at(-1)?.section) fail(section.no, '请在分区下添加任务。')
  }
  for (const row of lines.slice(1)) {
    const { no, text } = row
    if (option(row, options)) {
      if (tasks.length) fail(no, '请把日期和刻度设置放在所有任务之前。')
      continue
    }
    if (/^section\s+/i.test(text)) {
      checkSection()
      section = { ...row, text: caption(text.slice(7)) }
      continue
    }
    const colon = text.indexOf(':')
    if (colon < 1) fail(no, '请填写任务名称、开始日期和工期，例如 设计 :2026-05-01, 3d。')
    const fields = text.slice(colon + 1).split(',').map(s => s.trim())
    const tags = new Set<string>()
    while (fields.length && flags.has(fields[0])) tags.add(fields.shift()!)
    if (!fields.length || fields.length > 3 || fields.includes('')) fail(no, '请检查任务的编号、日期和工期。')
    const id = fields.length === 3 ? fields.shift() : undefined
    if (id && (!/^[\p{L}\p{N}_.-]+$/u.test(id) || ids.has(id))) fail(no, '任务编号无效或重复。')
    function reference(spec: string, field: 'start' | 'end') {
      const times = spec.split(/\s+/).slice(1).map(key => {
        const task = ids.get(key)
        if (!task) fail(no, '找不到前面定义的任务“' + key + '”。')
        return task[field]
      })
      return Math.max(...times)
    }
    const finish = fields.pop()!, begin = fields[0]
    const from = !begin ? tasks.at(-1)?.end : /^after\s+/i.test(begin) ? reference(begin, 'end') : parseDate(begin, options.format, no)
    if (from === undefined) fail(no, '首个任务需要指定开始日期。')
    const start = skipDays(from, 0, options, no)
    const duration = finish.match(/^(\d+(?:\.\d+)?)(ms|s|m|h|d|w|M|y)$/)
    let end: number
    if (duration) {
      const length = durationAt(start, Number(duration[1]), duration[2], no)
      end = skipDays(start, length, options, no)
    } else end = /^until\s+/i.test(finish) ? reference(finish, 'start') : parseDate(finish, options.format, no)
    if (end < start || (end === start && !tags.has('milestone'))) fail(no, '结束时间应晚于开始时间，零工期需标注 milestone。')
    if (end >= Date.UTC(10000, 0)) fail(no, '任务日期超出支持的范围。')
    const task = { no, section, name: caption(text.slice(0, colon)), start, end, tags }
    if (id) ids.set(id, task)
    tasks.push(task)
  }
  checkSection()
  if (!tasks.length) fail(lines[0].no, '请至少添加一项任务。')
  return tasks
}

export function gantt(lines: SourceLine[]) {
  const options: Options = { format: 'YYYY-MM-DD', daysOff: new Set(), holidays: new Set() }
  const tasks = schedule(lines, options)
  const first = Math.min(...tasks.map(t => t.start))
  const span = Math.max(...tasks.map(t => t.end)) - first || options.interval || (options.format.includes('HH') ? hour : day)
  const unit = span >= day ? day : span >= hour ? hour : span >= minute ? minute : 1
  const tick = options.interval ?? Math.max(unit, Math.ceil(span / (6 * unit)) * unit)
  const count = Math.ceil(span / tick)
  if (count > 48) fail(options.intervalLine ?? lines[0].no, '时间刻度过多，请增大 tickInterval。')
  const format = options.axis ?? (tick >= day ? '%Y-%m-%d' : tick < minute ? '%H:%M:%S.%L' : '%H:%M')
  const dates = Array.from({ length: count + 1 }, (_, i) => axisLabel(first + tick * i, format))
  const gap = Math.max(Math.ceil(560 / count), ...dates.map(d => textWidth(d) + 32))
  const graph = new Diagram()
  const names = tasks.map(t => { graph.line = t.no; return graph.label(t.name) })
  const width = Math.max(...names.map(n => n.width))
  const left = width + 28
  const x = (stamp: number) => left + Math.round((stamp - first) * gap / tick)
  const right = left + count * gap
  if (right > 9800) fail(options.intervalLine ?? lines[0].no, '时间轴过宽，请减少刻度或缩短日期格式。')
  let y = 48
  for (const [i, task] of tasks.entries()) {
    const { no, section, tags, start, end } = task
    if (section && section !== tasks[i - 1]?.section) {
      graph.line = section.no
      const title = graph.label(section.text)
      Object.assign(title, { y, width: right + 20, fill: '#EDF3FF', ink: '#2854AC', bold: true })
      y += title.height + 4
    }
    graph.line = no
    const group = 'task' + i, label = names[i]
    Object.assign(label, { y, width, group })
    const milestone = tags.has('milestone')
    const mark = graph.create('', milestone ? 'diamond' : 'round')
    const fill = tags.has('done') ? '#45B996' : tags.has('active') ? '#336DF4' : tags.has('crit') ? '#F37C69'
      : milestone ? '#8856CF' : '#99B9FF'
    Object.assign(mark, { group, fill, color: tags.has('crit') ? '#CD4734' : fill, stroke: tags.has('crit') ? 2 : 0,
      y: y + label.height / 2 - 12, height: 24, x: milestone ? x((start + end) / 2) - 12 : x(start),
      width: milestone ? 24 : Math.max(2, x(end) - x(start)) })
    y += label.height + 6
  }
  graph.line = options.intervalLine ?? lines[0].no
  graph.rule(left, 36, right, 36, { stroke: 1, color: '#A5B4CC' })
  for (const [i, date] of dates.entries()) {
    const position = left + i * gap
    const label = graph.label(date)
    const width = Math.ceil(textWidth(date) / 2) * 2 + 24
    Object.assign(label, { x: position - width / 2, width, align: 'center', size: 13 })
    graph.rule(position, 36, position, y, { stroke: 1, color: '#D7E1F0', dash: 'dashed' })
  }
  return graph.doc
}
