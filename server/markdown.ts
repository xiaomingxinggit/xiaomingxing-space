import type { CreateInput, Folders, Kind, Note, SourceFile, Task } from '../shared/vault'

const types: Record<Kind, string> = {
  notes: 'note', daily: 'daily', projects: 'project', bookmarks: 'bookmark',
}
const kinds = Object.keys(types) as Kind[]

function safeUrl(value?: string) {
  if (typeof value === 'string' && /^https?:\/\/[^\s\x00-\x1F]+$/i.test(value) && URL.canParse(value)) {
    return value
  }
}

function endColumn(prefix: string, column = 0) {
  for (const char of prefix) column += char === '\t' ? 4 - column % 4 : 1
  return column
}

function openComment(text: string, end = '') {
  for (const token of text.match(/<!--|-->|%%/g) ?? []) {
    if (token === end) end = ''
    else if (!end && token !== '-->') end = token === '%%' ? '%%' : '-->'
  }
  return end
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
    const task: Task = { line: i + 1, done: match[1] !== ' ', label: match[2] }
    const date = /📅\s*(\d{4}-\d{2}-\d{2})$/.exec(task.label)
    if (date && new Date(date[1]).toJSON()?.slice(0, 10) === date[1]) {
      task.label = task.label.slice(0, date.index).trimEnd()
      task.date = date[1]
    }
    tasks.push(task)
  }
  return { heading, tasks, attributes }
}

export function parseNote(file: SourceFile, folders: Folders): Note {
  const { heading, tasks, attributes } = readMarkdown(file.raw.split('\n'))
  const kind = kinds.find(key => types[key] === attributes.type)
    ?? kinds.find(key => file.path.startsWith(folders[key] + '/'))
    ?? 'notes'
  return {
    ...file,
    kind,
    title: heading ?? file.path.slice(file.path.lastIndexOf('/') + 1).replace(/\.md$/i, ''),
    tasks,
    url: safeUrl(attributes.url),
    status: attributes.status,
    pinned: attributes.pinned === 'true',
  }
}

export function toggleTask(raw: string, line: number, done: boolean): string {
  // 仅按 LF 切分，CRLF 的 CR、BOM 和行尾空格仍在原行中。
  const lines = raw.split('\n')
  const task = readMarkdown(lines).tasks.find(task => task.line === line)
  if (!task || typeof done !== 'boolean') throw new Error('未找到可修改的任务，请刷新后重试')
  if (task.done === done) return raw
  lines[line - 1] = lines[line - 1].replace(/\[[ xX]\]/, done ? '[x]' : '[ ]')
  return lines.join('\n')
}

function fileName(title: string, fallback: string) {
  const cleaned = title.replace(/[\\/:*?"<>|#\[\]\x00-\x1F]/g, ' ').replace(/\s+/g, ' ').replace(/^[ .]+/, '')
  const name = [...cleaned].slice(0, 55).join('').replace(/[ .]+$/, '') || fallback
  const reserved = /^(?:con|prn|aux|nul|conin\$|conout\$|(?:com|lpt)[0-9¹²³])\s*(?:\.|$)/i
  return reserved.test(name) ? '_' + name : name
}

export function makeNote(input: CreateInput, folders: Folders, today: string) {
  const { kind, body = '' } = input
  if (typeof body !== 'string') throw new Error('笔记内容格式有误')
  if (kind === 'memo') {
    if (!body.trim()) throw new Error('请输入随手记内容')
    const name = fileName(body.trim().split(/[\r\n]/, 1)[0], '随手记 ' + today)
    return { path: `${folders.inbox}/${name}.md`, raw: body }
  }

  const title = kind === 'daily' ? today : input.title
  if (typeof title !== 'string' || !title.trim() || /[\x00-\x1F]/.test(title)) throw new Error('请输入单行标题')
  const name = fileName(title, '未命名')
  if (kind === 'tasks') {
    return { path: `${folders.inbox}/${name}.md`, raw: `- [ ] ${title.trim()} 📅 ${today}\n` }
  }
  if (!kinds.includes(kind)) throw new Error('未知笔记类型')
  const header = ['---', 'type: ' + types[kind]]
  if (kind === 'projects') header.push('status: active')
  if (kind === 'bookmarks') {
    const url = safeUrl(input.url)
    if (!url) throw new Error('请输入有效的 HTTP 或 HTTPS 网址')
    header.push('url: ' + url)
  }
  const nested = kind === 'daily' && folders.dailyFormat === 'YYYY/MM/YYYY-MM-DD'
  const subdir = nested ? `${today.slice(0, 4)}/${today.slice(5, 7)}/` : ''
  const path = `${folders[kind]}/${subdir}${name}.md`
  const raw = [...header, '---', '', '# ' + title.trim(), ...(body ? ['', body] : []), ''].join('\n')
  return { path, raw }
}
