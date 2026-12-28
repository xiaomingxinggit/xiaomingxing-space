import { validDay } from './daily.ts'
import { openComment } from './project-markdown.ts'

export const progressFile = '项目进度.md'
export const initialProgress = '# 项目进度\n\n'
export type TreeFields = { title: string; start?: string; due?: string; priority?: 'high' | 'medium' | 'low' }
export type TreeItem = TreeFields & {
  line: number; depth: number; parent?: number; done: boolean; total: number; completed: number
}
export type TreeFieldsWithDone = TreeFields & { done: boolean; depth?: number }
export type TreeOp =
  | { kind: 'add'; parent?: number; fields: TreeFields }
  | { kind: 'edit'; line: number; fields: TreeFields }
  | { kind: 'toggle'; line: number; done: boolean }
  | { kind: 'delete'; line: number }
  | { kind: 'move'; line: number; target: number; position: 'before' | 'after' | 'inside' }
  | { kind: 'import'; items: TreeFieldsWithDone[] }

const priorities = { high: '⏫', medium: '🔼', low: '🔽' }
const block = /(?:^|[ \t])\^[a-zA-Z0-9-]+$/

// 只解释紧贴行尾（或块标识前）的属性，任务正文内的日期、标签等仍属于标题。
export function readFields(title: string): TreeFields {
  const fields: TreeFields = { title }
  for (;;) {
    const token = /[ \t](?:(🛫|📅)[ \t]*(\d{4}-\d{2}-\d{2})|(⏫|🔼|🔽))$/u.exec(fields.title)
    if (!token) break
    const [, icon, date, priority] = token
    if (priority) {
      if (fields.priority) break
      fields.priority = priority === '⏫' ? 'high' : priority === '🔼' ? 'medium' : 'low'
    } else {
      const key = icon === '🛫' ? 'start' : 'due'
      if (fields[key] || !validDay(date)) break
      fields[key] = date
    }
    fields.title = fields.title.slice(0, token.index).trimEnd()
  }
  return fields
}

type Line = { raw: string; depth?: number }
type Row = {
  item: TreeItem
  indent: string
  column: number
  prefix: string
  suffix: string
  end: number
}

function width(text: string) {
  let col = 0
  for (const char of text) col += char === '\t' ? 4 - col % 4 : 1
  return col
}

function scan(lines: Line[]) {
  const rows: Row[] = []
  const stack: Row[] = []
  // 普通列表也会改变缩进代码、围栏的起算列，但它本身不算任务。
  const listColumns = [0]
  let header = lines[0]?.raw.trim() === '---'
  let fence = ''
  let comment = ''
  let end = 0
  // 每个子树在退栈时已知末级总数和原文范围。空行、备注不增加计数。
  function close() {
    const row = stack.pop()!
    row.end = end
    const item = row.item
    if (item.total) item.done = item.completed === item.total
    else {
      item.total = 1
      item.completed = Number(item.done)
    }
    const parent = stack.at(-1)?.item
    if (parent) {
      parent.total += item.total
      parent.completed += item.completed
    }
  }

  for (const [i, { raw: line }] of lines.entries()) {
    const text = line.trim()
    if (header) {
      if (i && /^(---|\.\.\.)\s*$/.test(line)) header = false
      continue
    }
    if (!text) continue
    const indent = line.slice(0, line.length - line.trimStart().length)
    const column = width(indent)
    if (fence || comment) {
      const offset = column - listColumns.at(-1)!
      if (comment) comment = openComment(text, comment)
      else if (offset >= 0 && offset < 4 && text.startsWith(fence) && /^(`+|~+)$/.test(text)) fence = ''
      end = i + 1
      continue
    }
    while (stack.length && column < stack.at(-1)!.column) close()
    while (column < listColumns.at(-1)!) listColumns.pop()
    end = i + 1
    if (column - listColumns.at(-1)! >= 4) continue
    const marker = /^(?:[-+*]|\d{1,9}[.)])[ \t]+/.exec(text)?.[0] ?? ''
    const contentColumn = width(indent + marker)
    if (marker) {
      if (contentColumn - column - marker.trimEnd().length > 4) continue
      listColumns.push(contentColumn)
    }
    const body = text.slice(marker.length)
    fence = /^(`{3,}|~{3,})/.exec(body)?.[0] ?? ''
    if (fence) continue
    comment = openComment(text)
    const check = marker && /^\[([ xX])\][ \t]+/.exec(body)
    if (!check || comment) continue
    const content = body.slice(check[0].length).replace(block, '').trimEnd()
    const prefix = indent + marker + check[0]
    const suffix = (content ? '' : ' ') + line.slice(prefix.length + content.length)
    const item: TreeItem = {
      ...readFields(content), line: i + 1, depth: stack.length, parent: stack.at(-1)?.item.line,
      done: check[1] !== ' ', total: 0, completed: 0,
    }
    const row = { item, indent, column: contentColumn, prefix, suffix, end }
    rows.push(row)
    stack.push(row)
  }
  while (stack.length) close()
  if (header || fence || comment) throw new Error('请在原文中检查未闭合的属性、代码块或注释。')
  return rows
}

function splitLines(raw: string): Line[] {
  return raw.replace(/^\uFEFF/, '').split(/(?<=\n)/).map(raw => ({ raw }))
}

export function parseProgress(raw: string): TreeItem[] {
  return scan(splitLines(raw)).map(row => row.item)
}

function writeFields(fields: TreeFields) {
  if (typeof fields?.title !== 'string' || !fields.title.trim() || /[\x00-\x1f]/.test(fields.title)) {
    throw new Error('请用一行文字填写任务标题。')
  }
  const title = fields.title.trim()
  const { start, due, priority } = fields
  if (openComment(title) || block.test(title) || readFields(title).title !== title) {
    throw new Error('请检查任务标题中的注释、块标识和行尾属性。')
  }
  if ((start !== undefined && !validDay(start)) || (due !== undefined && !validDay(due)) || (start && due && start > due)) {
    throw new Error('请检查任务日期，开始日期不能晚于截止日期。')
  }
  if (priority !== undefined && (typeof priority !== 'string' || !Object.hasOwn(priorities, priority))) {
    throw new Error('任务优先级无效。')
  }
  return title + (start ? ' 🛫 ' + start : '') + (due ? ' 📅 ' + due : '') + (priority ? ' ' + priorities[priority] : '')
}

function setChecked(line: Line, done: boolean) {
  line.raw = line.raw.replace(/\[[ xX]\]/, mark => done ? (mark === '[X]' ? mark : '[x]') : '[ ]')
}

export function changeProgress(raw: string, op: TreeOp): string {
  const bom = raw.startsWith('\uFEFF') ? '\uFEFF' : ''
  const nl = raw.includes('\r\n') ? '\r\n' : '\n'
  let lines = splitLines(raw.slice(bom.length) || initialProgress)
  const rows = scan(lines)
  const invalid = new Error('项目进度操作无效。')
  const complex = new Error('无法安全修改项目进度，请在原文中检查任务缩进。')
  // 记录每一行应有的层级，插入、删除、移动后重读 Markdown，避免悄悄改变其他任务的归属。
  for (const { item } of rows) lines[item.line - 1].depth = item.depth

  function find(line: number) {
    const row = rows.find(row => row.item.line === line)
    if (!row) throw new Error('未找到项目任务，请刷新后重试。')
    return row
  }

  function childIndent(row: Row) {
    const child = rows.find(r => r.item.parent === row.item.line)
    if (child) return child.indent
    const indent = row.indent
    const step = row.item.parent ? indent.slice(find(row.item.parent).indent.length) : ''
    return indent + (step && width(indent + step) >= row.column ? step : ' '.repeat(row.column - width(indent)))
  }

  switch (op?.kind) {
    case 'add': {
      const parent = op.parent === undefined ? undefined : find(op.parent)
      const anchor = parent ?? rows.findLast(row => row.item.depth === 0)
      const indent = parent ? childIndent(parent) : anchor?.indent ?? ''
      const at = anchor?.end ?? lines.length
      lines.splice(at, 0, { raw: indent + '- [ ] ' + writeFields(op.fields) + nl, depth: parent ? parent.item.depth + 1 : 0 })
      break
    }
    case 'edit': {
      const row = find(op.line)
      lines[op.line - 1].raw = row.prefix + writeFields(op.fields) + row.suffix
      break
    }
    case 'toggle': {
      if (typeof op.done !== 'boolean') throw invalid
      const { end } = find(op.line)
      for (const { item } of rows) {
        if (item.line >= op.line && item.line <= end) setChecked(lines[item.line - 1], op.done)
      }
      break
    }
    case 'delete':
    case 'move': {
      const row = find(op.line)
      const from = op.line - 1
      const parent = row.item.parent
      if (parent) setChecked(lines[parent - 1], find(parent).item.done)
      const block = lines.splice(from, row.end - from)
      // 不删除或改动归属不明的段落、代码等手写内容。
      if (block.some(line => line.depth === undefined && line.raw.trim())) {
        throw new Error('任务下有手写内容，请在原文中调整。')
      }
      if (op.kind === 'delete') break
      const { position } = op
      if (position !== 'before' && position !== 'after' && position !== 'inside') throw invalid
      const target = find(op.target)
      if (op.target >= op.line && op.target <= row.end) throw new Error('不能移动到自身或子任务。')
      const indent = position === 'inside' ? childIndent(target) : target.indent
      const delta = target.item.depth + Number(position === 'inside') - row.item.depth
      for (const line of block) {
        if (line.depth === undefined) continue
        if (!line.raw.startsWith(row.indent)) throw complex
        line.raw = indent + line.raw.slice(row.indent.length)
        line.depth += delta
      }
      const to = position === 'before' ? op.target - 1 : target.end
      const at = to > from ? to - block.length : to
      lines = lines.slice(0, at).concat(block, lines.slice(at))
      break
    }
    case 'import': {
      if (rows.length) throw new Error('项目已有进度，无法重复导入。')
      if (!Array.isArray(op.items) || !op.items.length) throw invalid
      let depth = -1
      let bytes = 0
      const encoder = new TextEncoder()
      for (const item of op.items) {
        if (typeof item?.done !== 'boolean') throw invalid
        const level = item.depth === undefined ? 0 : item.depth
        if (!Number.isInteger(level) || level < 0 || level > depth + 1) throw new Error('导入的任务层级无效。')
        depth = level
        const raw = '  '.repeat(depth) + (item.done ? '- [x] ' : '- [ ] ') + writeFields(item) + nl
        bytes += encoder.encode(raw).length
        if (bytes > 4 * 1024 * 1024) throw new Error('导入的任务超过 4 MB，请在原文中处理。')
        lines.push({ raw, depth })
      }
      break
    }
    default: throw invalid
  }
  const next = scan(lines)
  if (next.length !== lines.filter(line => line.depth !== undefined).length) throw complex
  for (const { item } of next) {
    const line = lines[item.line - 1]
    if (line.depth !== item.depth) throw complex
    setChecked(line, item.done)
  }
  return bom + lines.map(({ raw }, i) => i < lines.length - 1 && !raw.endsWith('\n') ? raw + nl : raw).join('')
}
