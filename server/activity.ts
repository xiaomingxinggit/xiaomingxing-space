import { randomUUID } from 'node:crypto'
import { lstatSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import type { SourceFile } from '../shared/vault'
import { indexPath } from './catalog.ts'

type Stamp = Pick<SourceFile, 'path' | 'mtime' | 'version'>
type Entry = Stamp & { days: string[] }
const calendar = new Intl.DateTimeFormat('sv-SE')

function validDay(day: string) {
  return typeof day === 'string' && new Date(day).toJSON()?.slice(0, 10) === day
}

function isNote(path: string) {
  return typeof path === 'string' && /\.md$/i.test(path) && !/[\\:]/.test(path)
    && path.split('/').every(part => part && !part.startsWith('.'))
}

function readEntries(text: string) {
  const rows: Entry[] = JSON.parse(text)
  const entries = new Map<string, Entry>()
  if (!Array.isArray(rows)) throw new Error('更新记录格式无效')
  for (const row of rows) {
    const { path, mtime, version, days } = row
    if (!isNote(path) || entries.has(path) || !Number.isFinite(mtime) || typeof version !== 'string' || !Array.isArray(days)
      || !days.every(validDay) || days.length !== new Set(days).size) throw new Error('更新记录格式无效')
    entries.set(path, { path, mtime, version, days })
  }
  return entries
}

function uniquePaths(files: Stamp[]) {
  const paths = new Map<string, string | null>()
  for (const { path, mtime, version } of files) {
    const key = mtime + ':' + version
    paths.set(key, paths.has(key) ? null : path)
  }
  return paths
}

// 只有完整扫描中消失和新增的路径能一一对应时，才将同版本、同时间的文件视为移动。
function followMoves(entries: Map<string, Entry>, files: SourceFile[]) {
  const added = uniquePaths(files.filter(file => !entries.has(file.path)))
  if (!added.size) return
  const paths = new Set(files.map(file => file.path))
  const removed = uniquePaths([...entries.values()].filter(entry => !paths.has(entry.path)))
  for (const [key, path] of added) {
    const old = removed.get(key)
    if (!old || !path) continue
    const entry = entries.get(old)!
    entries.delete(old)
    entries.set(path, { ...entry, path })
  }
}

function save(filename: string, text: string) {
  const temp = filename + '.' + randomUUID() + '.tmp'
  try {
    writeFileSync(temp, text, { flag: 'wx', mode: 0o600, flush: true })
    renameSync(temp, filename)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST') rmSync(temp, { force: true })
    throw error
  }
}

export class ActivityLog {
  constructor(private root: string, private indexDir: string) {}

  sync(files: SourceFile[], today: string, partial = false): Record<string, string[]> {
    if (!validDay(today)) throw new Error('更新记录的日期无效')
    const first = new Date(today)
    first.setUTCDate(first.getUTCDate() - 364)
    const start = first.toISOString().slice(0, 10)
    const filename = indexPath(this.root, this.indexDir, '.updates.json')
    const text = lstatSync(filename, { throwIfNoEntry: false }) ? readFileSync(filename, 'utf8') : '[]'
    const entries = readEntries(text)
    const notes = files.filter(file => isNote(file.path) && Number.isFinite(new Date(file.mtime).getTime()))
    if (!partial) followMoves(entries, notes)

    for (const { path, version, mtime } of notes) {
      const entry = entries.get(path)
      if (entry?.mtime === mtime && entry.version === version) continue
      const day = calendar.format(mtime)
      if (day < start || day > today) continue
      const days = entry?.days ?? []
      if (!days.includes(day)) days.push(day)
      entries.set(path, { path, mtime, version, days })
    }
    const groups: Record<string, string[]> = {}
    for (const entry of entries.values()) {
      entry.days = entry.days.filter(day => day >= start)
      if (!entry.days.length) entries.delete(entry.path)
      for (const day of entry.days) {
        if (day <= today) (groups[day] ??= []).push(entry.path)
      }
    }
    const next = JSON.stringify([...entries.values()])
    if (next !== text) save(filename, next)
    return groups
  }
}
