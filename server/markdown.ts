import type { CreateInput, Folders, Kind, Note, ProjectStatus, SourceFile, Task, TaskState } from '../shared/vault'
import { dailyPath, entryDate, validDay } from '../shared/daily.ts'
import { appendDailyTodo, openComment, projectTaskDates, updateProperty, updateSection } from '../shared/project-markdown.ts'
import { containingProjectFolder, isProjectAttachment, projectDirectory, projectHome, projectStatuses, isClosed } from '../shared/projects.ts'
import { projectRecord } from '../shared/project-files.ts'

const types: Record<Kind, string> = {
  notes: 'note', daily: 'daily', projects: 'project', bookmarks: 'bookmark',
}
const kinds = Object.keys(types) as Kind[]
const doingTag = '#看板/进行中'
const blockId = /(?:^|[ \t])\^[a-zA-Z0-9-]+$/
const doingSuffix = new RegExp(`(?:^|\\s)${doingTag}$`)

function withoutDoingTags(text: string) {
  let tag = doingSuffix.exec(text)
  while (tag) {
    text = text.slice(0, tag.index)
    tag = doingSuffix.exec(text.trimEnd())
  }
  return text
}

function safeUrl(value?: string) {
  if (typeof value === 'string' && /^https?:\/\/[^\s\x00-\x1F]+$/i.test(value) && URL.canParse(value)) {
    return value
  }
}

function endColumn(prefix: string, column = 0) {
  for (const char of prefix) column += char === '\t' ? 4 - column % 4 : 1
  return column
}

// 仅识别工作台使用的顶层标量属性，原文（包括其他 YAML）保持不变。
function readMarkdown(lines: string[]) {
  const attributes: Record<string, string> = {}
  const tasks: Task[] = []
  let heading: string | undefined
  let fence = ''
  let commentEnd = ''
  const listColumns = [0]
  let inHeader = lines[0].trim() === '---'
  for (let i = inHeader ? 1 : 0; i < lines.length; i++) {
    const line = lines[i].trimEnd()
    if (inHeader) {
      if (line === '---' || line === '...') inHeader = false
      const field = /^(type|status|url|pinned):\s*(?:"([^"]*)"|'([^']*)'|(\S+))(?:\s+#.*)?$/.exec(line)
      if (field) attributes[field[1]] = field[2] ?? field[3] ?? field[4]
      continue
    }

    const text = line.trimStart()
    if (!text) continue
    if (commentEnd) {
      commentEnd = openComment(text, commentEnd)
      continue
    }
    const indent = endColumn(line.slice(0, line.length - text.length).replace(/^\uFEFF/, ''))
    if (fence) {
      const depth = indent - listColumns.at(-1)!
      if (depth >= 0 && depth < 4 && text.startsWith(fence) && /^(`+|~+)$/.test(text)) fence = ''
      continue
    }
    // 缩进代码的四列从当前列表项的正文起算，退回上一级时恢复其起点。
    while (indent < listColumns.at(-1)!) listColumns.pop()
    if (indent - listColumns.at(-1)! >= 4) continue
    const item = /^([-*+]|\d{1,9}[.)])([ \t]+|$)/.exec(text)
    if (item) {
      const start = indent + item[1].length
      const content = endColumn(item[2] || ' ', start)
      if (content - start > 4) continue
      listColumns.push(content)
    }
    const body = item ? text.slice(item[0].length) : text
    const marker = /^`{3,}|^~{3,}/.exec(body)?.[0]
    if (marker) {
      fence = marker
      continue
    }
    commentEnd = openComment(text)
    if (!heading && /^#\s+/.test(text)) heading = text.slice(1).trim()
    const match = item && /^\[([ xX])\]\s+(.+)$/.exec(body)
    if (!match) continue
    const task: Task = { line: i + 1, done: match[1] !== ' ', label: match[2].replace(blockId, '').trimEnd() }
    const untagged = withoutDoingTags(task.label).trimEnd()
    const trailingState = untagged !== task.label
    task.label = untagged
    const date = /📅\s*(\d{4}-\d{2}-\d{2})$/.exec(task.label)
    if (date && new Date(date[1]).toJSON()?.slice(0, 10) === date[1]) {
      task.label = task.label.slice(0, date.index).trimEnd()
      task.date = date[1]
    }
    const label = withoutDoingTags(task.label)
    if (label !== task.label || trailingState) {
      task.label = label.trimEnd()
      if (!task.done) task.doing = true
    }
    tasks.push(task)
  }
  return { heading, tasks, attributes }
}

export function parseNote(file: SourceFile, folders: Folders): Note {
  // 附件里的 Markdown 保留全文检索，但不把其中的属性和复选框当成工作台数据。
  const filename = file.path.slice(file.path.lastIndexOf('/') + 1).replace(/\.md$/i, '')
  if (isProjectAttachment(file.path, folders.projects)) {
    return { ...file, kind: 'notes', title: filename, tasks: [] }
  }
  const { heading, tasks, attributes } = readMarkdown(file.raw.split('\n'))
  const dir = projectDirectory(file.path, folders.projects)
  const owner = containingProjectFolder(file.path, folders.projects)
  const record = projectRecord(file.path, owner)
  if (record?.kind === 'legacy') projectTaskDates(file.raw, tasks)
  if (record?.kind === 'todo' && record.day) for (const task of tasks) task.date ??= record.day
  const kind = dir ? 'projects' : record ? 'notes' : kinds.find(key => types[key] === attributes.type)
    ?? kinds.find(key => file.path.startsWith(folders[key] + '/')
      && (key !== 'projects' || !file.path.slice(folders.projects.length + 1).includes('/')))
    ?? 'notes'
  // 文件名只补充查询所需的日期，状态回写仍依据原任务行，避免插入日期标记。
  const diaryDay = kind === 'daily' && entryDate(file.path)
  if (diaryDay) for (const task of tasks) task.date ??= diaryDay
  return {
    ...file,
    kind,
    title: owner && (record?.kind === 'legacy' || record?.kind === 'todo')
      ? owner.slice(folders.projects.length + 1) + ' · TODO' + (record.kind === 'todo' ? ' · ' + (record.day ?? '未排期') : '')
      : heading ?? (dir ? dir.slice(folders.projects.length + 1) : filename),
    tasks,
    url: safeUrl(attributes.url),
    status: attributes.status,
    pinned: attributes.pinned === 'true',
  }
}

function updateTask(raw: string, line: number, state: TaskState | boolean): string {
  // 仅按 LF 切分，CRLF 的 CR、BOM 和行尾空格仍在原行中。
  const lines = raw.split('\n')
  const task = readMarkdown(lines).tasks.find(task => task.line === line)
  if (!task) throw new Error('未找到可修改的任务，请刷新后重试')
  if (typeof state === 'boolean') {
    if (state === task.done) return raw
    state = state ? 'done' : 'todo'
  }
  const source = lines[line - 1]
  // 块 ID 必须留在行尾。原日期、ID 和行尾空白作为后缀原样写回。
  const content = source.trimEnd().replace(blockId, '').trimEnd()
  const ordered = task.date ? withoutDoingTags(content).trimEnd() : content
  const text = ordered.slice(0, task.date ? ordered.lastIndexOf('📅') : undefined).trimEnd()
  const suffix = ordered.slice(text.length) + source.slice(content.length)
  if (!task.label && !task.date) throw new Error('请先在原文中补充任务标题')
  let next = text
  if (state === 'doing') {
    if (!doingSuffix.test(text)) next += ' ' + doingTag
  } else {
    next = withoutDoingTags(text)
    if (!task.label && suffix.startsWith('📅') && !/\s$/.test(next)) next += ' '
  }
  const done = state === 'done'
  if (done !== task.done) next = next.replace(/\[[ xX]\]/, done ? '[x]' : '[ ]')
  lines[line - 1] = next + suffix
  return lines.join('\n')
}

export function moveTask(raw: string, line: number, state: TaskState): string {
  if (state !== 'todo' && state !== 'doing' && state !== 'done') throw new Error('任务状态无效')
  return updateTask(raw, line, state)
}

export function toggleTask(raw: string, line: number, done: boolean): string {
  if (typeof done !== 'boolean') throw new Error('任务状态无效')
  return updateTask(raw, line, done)
}

export function deleteTask(raw: string, line: number) {
  const lines = raw.split('\n')
  if (!readMarkdown(lines).tasks.some(t => t.line === line)) throw new Error('未找到可删除的任务，请刷新后重试。')
  lines.splice(line - 1, 1)
  const bom = line === 1 && raw.startsWith('\uFEFF') ? '\uFEFF' : ''
  return bom + lines.join('\n')
}

export function fileName(title: string, fallback: string) {
  const cleaned = title.replace(/[\\/:*?"<>|#\[\]\x00-\x1F]/g, ' ').replace(/\s+/g, ' ').replace(/^[ .]+/, '')
  const name = [...cleaned].slice(0, 55).join('').replace(/[ .]+$/, '') || fallback
  const reserved = /^(?:con|prn|aux|nul|conin\$|conout\$|(?:com|lpt)[0-9¹²³])\s*(?:\.|$)/i
  return reserved.test(name) ? '_' + name : name
}

export function taskLine({ title, day, state = 'todo' }: Pick<CreateInput, 'title' | 'state'> & { day?: string | null }, today: string) {
  if (typeof title !== 'string' || !title.trim() || /[\x00-\x1F]/.test(title)) throw new Error('请输入单行标题')
  if (day !== undefined && day !== null && !validDay(day)) throw new Error('请选择有效的计划日期。')
  if (!withoutDoingTags(title.trim()).trim()) throw new Error('请在状态标签之外填写任务标题')
  if (openComment(title)) throw new Error('请先补全任务标题中的注释。')
  return moveTask('- [ ] ' + title.trim() + (day === null ? '' : ' 📅 ' + (day ?? today)) + '\n', 1, state)
}

export function makeNote(input: CreateInput, folders: Folders, today: string): { path: string; raw: string } {
  const { kind, body = '' } = input
  if (typeof body !== 'string') throw new Error('笔记内容格式有误')
  if (kind === 'memo') {
    if (!body.trim()) throw new Error('请输入随手记内容')
    const name = fileName(body.trim().split(/[\r\n]/, 1)[0], '随手记 ' + today)
    return { path: `${folders.inbox}/${name}.md`, raw: body }
  }

  if (kind === 'tasks') {
    const diary = makeNote({ kind: 'daily', title: '' }, folders, today)
    return { path: diary.path, raw: appendDailyTodo(diary.raw, taskLine(input, today)) }
  }
  if (kind === 'daily' && input.day !== undefined && !validDay(input.day)) throw new Error('请选择有效的日记日期。')
  const title = kind === 'daily' ? input.day ?? today : input.title
  if (typeof title !== 'string' || !title.trim() || /[\x00-\x1F]/.test(title)) throw new Error('请输入单行标题')
  const name = fileName(title, '未命名')
  if (!kinds.includes(kind)) throw new Error('未知笔记类型')
  const header = ['---', 'type: ' + types[kind]]
  if (kind === 'projects') {
    const path = folders.projects + '/' + name + '/' + projectHome
    const mode = input.mode ?? 'goal'
    if (mode !== 'goal' && mode !== 'ongoing') throw new Error('项目类型无效。')
    if (/^ {0,3}#{1,2}\s/m.test(body)) throw new Error('项目目标请用普通段落填写。')
    const raw = [...header, 'status: active', 'mode: ' + mode, 'created: ' + today, '---', '', '# ' + title.trim(),
      '', '## 项目目标', '', body, ''].join('\n')
    return { path, raw }
  }
  if (kind === 'bookmarks') {
    const url = safeUrl(input.url)
    if (!url) throw new Error('请输入有效的 HTTP 或 HTTPS 网址')
    header.push('url: ' + url)
  }
  const path = kind === 'daily' ? dailyPath(title, folders.daily, folders.dailyFormat === 'YYYY/MM/YYYY-MM-DD')
    : folders[kind] + '/' + name + '.md'
  const raw = [...header, '---', '', '# ' + title.trim(), ...(body ? ['', body] : []), ''].join('\n')
  return { path, raw }
}

export function projectTransition(file: Note, status: ProjectStatus, today: string, reason?: string) {
  const message = reason?.trim() ?? ''
  if (isClosed(status) && !message) throw new Error('请记录项目结果或终止原因。')
  if (message.length > 500 || /[\r\n]/.test(message)) throw new Error('请用一行文字记录结果或原因。')
  const raw = updateProperty(file.raw, 'status', status)
  const changed = file.status !== status && (file.path.endsWith('/' + projectHome) || isClosed(status) || isClosed(file.status))
  const event = changed ? '- ' + today + ' · ' + projectStatuses[status] + (message ? ' · ' + message : '') : undefined
  return { raw, event }
}

export function changeProjectStatus(file: Note, status: ProjectStatus, today: string, reason?: string) {
  const { raw, event } = projectTransition(file, status, today, reason)
  return event ? updateSection(raw, '项目历程', event, true) : raw
}
