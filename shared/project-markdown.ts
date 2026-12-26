import { validDay } from './daily.ts'

// 工作台只管理已知的顶层标量和二级标题，其他属性、节和换行保持原状。
export function property(raw: string, key: string) {
  const head = /^\uFEFF?---[ \t]*\r?\n([\s\S]*?)^(?:---|\.\.\.)\s*$/m.exec(raw)
  if (!head || head.index !== 0) return
  for (const line of head[1].split(/\r?\n/)) {
    if (!line.startsWith(key + ':')) continue
    const value = /^["']?([\w-]+)["']?(?:\s+#.*)?$/.exec(line.slice(key.length + 1).trim())
    return value?.[1]
  }
}

export function updateProperty(raw: string, key: 'mode' | 'status', value: string) {
  const eol = raw.includes('\r\n') ? '\r\n' : '\n'
  const bom = raw.startsWith('\uFEFF') ? '\uFEFF' : ''
  const text = raw.slice(bom.length)
  const lines = text.split('\n')
  if (lines[0].trim() !== '---') return bom + ['---', key + ': ' + value, '---', text].join(eol)
  const end = lines.findIndex((line, i) => i > 0 && /^(---|\.\.\.)\s*$/.test(line))
  const unsafe = new Error('属性格式复杂，请先在 Markdown 中检查 ' + key + '。')
  if (end < 0) throw unsafe
  let found = false
  let current = ''
  for (let i = 1; i < end; i++) {
    const line = lines[i]
    if (/^\s*(?:#.*)?$/.test(line)) continue
    // 不给缩进的根映射、流式映射或无法识别的 YAML 追加第二个顶层属性。
    if (/^[ \t]/.test(line) && current && current !== key) continue
    const fieldName = /^([\p{L}\p{N}_-]+):(?:\s|$)/u.exec(line)
    if (!fieldName) throw unsafe
    current = fieldName[1]
    if (current !== key) continue
    const field = /^([a-z]+:[ \t]*)(["']?)[\p{L}\p{N}_-]+\2((?:[ \t]+#.*)?[ \t]*\r?)$/u.exec(lines[i])
    if (found || !field) throw unsafe
    found = true
    lines[i] = field[1] + field[2] + value + field[2] + field[3]
  }
  if (!found) lines[end] = key + ': ' + value + eol + lines[end]
  return bom + lines.join('\n')
}

export function openComment(text: string, end = '') {
  for (const token of text.match(/<!--|-->|%%/g) ?? []) {
    if (token === end) end = ''
    else if (!end && token !== '-->') end = token === '%%' ? '%%' : '-->'
  }
  return end
}

function structure(raw: string) {
  const nl = raw.includes('\r\n') ? '\r\n' : '\n'
  const lines = raw.split('\n')
  const front = lines[0].trim() === '---' ? lines.findIndex((line, i) => i > 0 && /^(---|\.\.\.)\s*$/.test(line)) : 0
  let fence = ''
  let comment = ''
  const body = new Set<number>()
  const headings: { at: number; title: string }[] = []
  for (let i = front < 0 ? lines.length : front ? front + 1 : 0; i < lines.length; i++) {
    const line = lines[i].trimEnd()
    if (comment) {
      comment = openComment(line, comment)
      continue
    }
    const code = /^ {0,3}(`{3,}|~{3,})/.exec(line)?.[1]
    if (fence) {
      if (code?.startsWith(fence) && line.trim() === code) fence = ''
    } else if (code) fence = code
    else {
      comment = openComment(line)
      if (comment || /^(?:<!--|%%)/.test(line.trimStart())) continue
      const heading = /^ {0,3}(#{1,2})[ \t]+(.+?)(?:\s+#+)?$/.exec(line)
      if (heading) headings.push({ at: i, title: heading[1] + ' ' + heading[2] })
      else body.add(i)
    }
  }
  return { lines, headings, body, nl, unsafe: front < 0 || !!fence || !!comment }
}

function region(raw: string, title: string) {
  const doc = structure(raw)
  const name = '## ' + title
  const index = doc.headings.findIndex(h => h.title === name)
  const start = index < 0 ? doc.lines.length : doc.headings[index].at + 1
  const end = doc.headings[index + 1]?.at ?? doc.lines.length
  return { ...doc, start, end, exists: index >= 0, duplicate: doc.headings.filter(h => h.title === name).length > 1 }
}

export function section(raw: string, title: string) {
  const { lines, start, end, exists } = region(raw, title)
  if (!exists) return
  return lines.slice(start, end).map(line => line.replace(/\r$/, '')).join('\n')
    .replace(/^(?:[ \t]*\n)+|(?:\n[ \t]*)+$/g, '')
}

function records(raw: string, title: string, pattern: RegExp) {
  const doc = region(raw, title)
  const rows: { at: number; match: RegExpExecArray }[] = []
  for (let i = doc.start; i < doc.end; i++) {
    const match = doc.body.has(i) && pattern.exec(doc.lines[i].trimEnd())
    if (match) rows.push({ at: i, match })
  }
  return { ...doc, rows }
}

export function updateSection(raw: string, title: string, value: string, append = false) {
  if (!append && (section(raw, title) ?? '') === value.replace(/\r\n/g, '\n')) return raw
  const { lines, headings, nl, unsafe } = structure(raw)
  const name = '## ' + title
  const index = headings.findIndex(h => h.title === name)
  const next = value.trim().replace(/\r?\n/g, nl)
  const invalid = new Error('请在 Markdown 中检查「' + title + '」的标题、代码块和任务，原文已保留。')
  if (unsafe || headings.filter(h => h.title === name).length > 1 || /^#{1,2}\s/m.test(next)
    || structure(next).unsafe) throw invalid
  const heading = headings[index]
  const end = heading ? headings[index + 1]?.at ?? lines.length : headings.find(h => h.title === '## 任务')?.at ?? lines.length
  let start = heading ? heading.at + 1 : end
  const previous = lines.slice(start, end)
  if (!append && previous.some(line => /^\s*(?:[-*+]|\d+[.)])\s+\[[ xX]\]/.test(line))) throw invalid
  if (append) {
    start = end
    while (start > 0 && !lines[start - 1].trim()) start--
  }
  const text = (heading ? '' : (start && lines[start - 1].trim() ? nl : '') + name + nl)
    + (append && (title === '任务' || previous.some(line => line.trim())) ? '' : nl)
    + next + (next ? nl : '') + (end < lines.length ? nl : '')
  return (start ? lines.slice(0, start).join('\n').replace(/\r$/, '') + nl : '') + text + lines.slice(end).join('\n')
}

export function lifecycle(raw: string) {
  const pattern = /^- (\d{4}-\d{2}-\d{2}) · (进行中|已暂停|已完成|已终止|进展|达成里程碑|恢复里程碑)(?: · (.+))?$/
  return records(raw, '项目历程', pattern).rows.map(({ match }) => ({
    date: match[1], status: match[2], reason: match[3] ?? '',
  })).reverse()
}

export type Milestone = { name: string; date: string; done: boolean }
const milestoneLine = /^- (待达成|已达成) · (未定|\d{4}-\d{2}-\d{2}) · (.+)$/

export function milestones(raw: string): Milestone[] {
  return records(raw, '里程碑', milestoneLine).rows.map(({ match }) => ({
    name: match[3], date: match[2] === '未定' ? '' : match[2], done: match[1] === '已达成',
  }))
}

export function editMilestone(raw: string, milestone: Milestone, day: string, index?: number) {
  const { name, date, done } = milestone
  if (!name.trim() || /[\r\n]/.test(name) || (date && !validDay(date))) throw new Error('请检查里程碑名称和目标日期。')
  const line = '- ' + (done ? '已达成' : '待达成') + ' · ' + (date || '未定') + ' · ' + name.trim()
  if (index === undefined) return updateSection(raw, '里程碑', line, true)
  const { rows, lines, duplicate, unsafe } = records(raw, '里程碑', milestoneLine)
  const row = rows[index]
  if (!row || duplicate || unsafe || structure(line).unsafe) throw new Error('请检查里程碑内容和标题，原文已保留。')
  lines[row.at] = line + (lines[row.at].endsWith('\r') ? '\r' : '')
  const next = lines.join('\n')
  if ((row.match[1] === '已达成') === done) return next
  const event = done ? '达成里程碑' : '恢复里程碑'
  return updateSection(next, '项目历程', '- ' + day + ' · ' + event + ' · ' + name.trim(), true)
}

export function addProgress(raw: string, message: string, day: string) {
  if (!message.trim() || /[\r\n]/.test(message)) throw new Error('请用一行文字记录本次进展。')
  return updateSection(raw, '项目历程', '- ' + day + ' · 进展 · ' + message.trim(), true)
}
