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

export function updateProperty(raw: string, key: 'mode' | 'status' | 'due', value: string) {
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

// 日记正文由用户维护。只插入新的一行，保留后续章节、空行和原有标题写法。
export function appendDailyTodo(raw: string, task: string) {
  const bom = raw.startsWith('\uFEFF') ? '\uFEFF' : ''
  const text = raw.slice(bom.length)
  const { lines, headings, nl, unsafe } = structure(text)
  const sections = headings.filter(h => /^## to[ \t]*do$/i.test(h.title))
  if (unsafe || sections.length > 1) throw new Error('请检查 TODO 标题、属性、代码块和注释，原文已保留。')
  const line = task.trimEnd() + nl
  if (!sections.length) {
    const gap = !text || text.endsWith(nl + nl) ? '' : text.endsWith('\n') ? nl : nl + nl
    return raw + gap + '## TODO' + nl + line
  }
  const start = sections[0].at + 1
  let end = headings.find(h => h.at >= start)?.at ?? lines.length
  while (end > start && !lines[end - 1].trim()) end--
  const before = lines.slice(0, end).join('\n')
  return bom + before + (before.endsWith('\r') ? '\n' : nl) + line + lines.slice(end).join('\n')
}

// 在 Obsidian 手写的任务可省略行内日期。二级日期标题只作用于当前段落。
export function projectTaskDates(raw: string, tasks: { line: number; date?: string }[]) {
  const { headings } = structure(raw.replace(/^\uFEFF/, ''))
  let i = 0
  let date: string | undefined
  for (const task of tasks) {
    while (i < headings.length && headings[i].at < task.line - 1) {
      const title = headings[i++].title
      const day = title.startsWith('## ') && title.slice(3)
      date = validDay(day) ? day : undefined
    }
    if (date) task.date ??= date
  }
}

export function managedTaskBlock(line: string) {
  return /^- \[[ xX]\] .+ (\^space-[a-f0-9]{12})[ \t]*\r?$/.exec(line)?.[1]
}

// 块号只在正文行末或单独成行时定义。链接、围栏代码和较长块号的前缀都是合法正文。
export function hasBlock(raw: string, block: string, exceptLine?: number) {
  const { lines, body, headings } = structure(raw.replace(/^\uFEFF/, ''))
  const matches = (i: number) => i + 1 !== exceptLine && /(?:^|\s)(\^[a-zA-Z0-9-]+)\s*$/.exec(lines[i])?.[1] === block
  for (const i of body) if (matches(i)) return true
  return headings.some(h => matches(h.at))
}

// 只重排工作台创建的单行任务，保留块标识及原来文件中的其他内容。
export function reviseProjectTodo(raw: string, line: number, text: string, moving: boolean) {
  const bom = raw.startsWith('\uFEFF') ? '\uFEFF' : ''
  const { headings, lines, unsafe } = structure(raw.slice(bom.length))
  const row = line - 1
  const block = managedTaskBlock(lines[row] ?? '')
  if (unsafe || !block || hasBlock(raw, block, line)) {
    throw new Error('任务所在段落或块标识已改变，请直接编辑原文。')
  }
  const replacement = text.trimEnd() + ' ' + block
  if (moving) {
    const end = headings.find(h => h.at > row)?.at ?? lines.length
    const following = lines.slice(row + 1, end).find(s => s.trim())
    if (following && !/^(?:[-*+]|\d+[.)])\s+/.test(following)) {
      throw new Error('任务下面有子项或正文，请在原文中一起调整排期。')
    }
    lines.splice(row, 1)
  } else {
    lines[row] = replacement + (lines[row].endsWith('\r') ? '\r' : '')
  }
  return { source: bom + lines.join('\n'), replacement, block }
}

export function lifecycle(raw: string) {
  const pattern = /^- (\d{4}-\d{2}-\d{2}) · (进行中|已暂停|已完成|已终止|进展|达成里程碑|恢复里程碑)(?: · (.+))?$/
  return records(raw, '项目历程', pattern).rows.map(({ match, at }) => {
    const text = match[3] ?? ''
    const link = match[2].endsWith('里程碑') ? / \[里程碑原文\]\(<\.\.\/里程碑\/[^/<>\r\n]+\.md>\)$/.exec(text) : null
    return { date: match[1], status: match[2], reason: text.slice(0, link?.index), stageLink: link?.[0], line: at + 1 }
  }).reverse()
}

export type Milestone = { name: string; date: string; done: boolean }
const milestoneLine = /^- (待达成|已达成) · (未定|\d{4}-\d{2}-\d{2}) · (.+)$/

export function milestones(raw: string): Milestone[] {
  return records(raw, '里程碑', milestoneLine).rows.map(({ match }) => ({
    name: match[3], date: match[2] === '未定' ? '' : match[2], done: match[1] === '已达成',
  }))
}

export function milestoneDocument(milestone: Milestone, original?: string) {
  const name = milestone.name.trim()
  const { date, done } = milestone
  if (!name || /[\x00-\x1f]/.test(name) || openComment(name) || (date && !validDay(date))) {
    throw new Error('请检查里程碑名称和目标日期。')
  }
  const status = done ? 'done' : 'pending'
  if (original === undefined) {
    return ['---', 'type: milestone', 'status: ' + status, 'due: ' + (date || 'null'), '---', '', '# ' + name, ''].join('\n')
  }
  const next = updateProperty(updateProperty(original, 'status', status), 'due', date || 'null')
  const { headings, lines, nl, unsafe } = structure(next)
  const titles = headings.filter(h => h.title.startsWith('# '))
  if (unsafe || titles.length > 1) throw new Error('请在原文中检查里程碑的标题和内容。')
  const title = titles[0]
  if (!title) {
    const end = lines.findIndex((s, i) => i && /^(---|\.\.\.)\s*$/.test(s))
    lines.splice(end + 1, 0, '# ' + name + (nl === '\r\n' ? '\r' : ''))
  } else if (title.title !== '# ' + name) {
    lines[title.at] = '# ' + name + (lines[title.at].endsWith('\r') ? '\r' : '')
  }
  return lines.join('\n')
}

export function editMilestone(raw: string, milestone: Milestone, day: string, index?: number, record = true) {
  const { name, date, done } = milestone
  if (!name.trim() || /[\r\n]/.test(name) || (date && !validDay(date))) throw new Error('请检查里程碑名称和目标日期。')
  const line = '- ' + (done ? '已达成' : '待达成') + ' · ' + (date || '未定') + ' · ' + name.trim()
  if (index === undefined) return updateSection(raw, '里程碑', line, true)
  const { rows, lines, duplicate, unsafe } = records(raw, '里程碑', milestoneLine)
  const row = rows[index]
  if (!row || duplicate || unsafe || structure(line).unsafe) throw new Error('请检查里程碑内容和标题，原文已保留。')
  lines[row.at] = line + (lines[row.at].endsWith('\r') ? '\r' : '')
  const next = lines.join('\n')
  if (!record || (row.match[1] === '已达成') === done) return next
  const event = done ? '达成里程碑' : '恢复里程碑'
  return updateSection(next, '项目历程', '- ' + day + ' · ' + event + ' · ' + name.trim(), true)
}

export function addProgress(raw: string, message: string, day: string) {
  if (!message.trim() || /[\r\n]/.test(message)) throw new Error('请用一行文字记录本次进展。')
  return updateSection(raw, '项目历程', '- ' + day + ' · 进展 · ' + message.trim(), true)
}
