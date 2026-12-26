import {
  linkSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync,
  rmSync, statSync, symlinkSync, utimesSync, writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { ActivityLog } from '../server/activity'
import { Catalog } from '../server/catalog'
import type { SourceFile } from '../shared/vault'

let temp: string, vault: string, dir: string, log: ActivityLog
const today = '2025-01-01'
const midnight = new Date(2025, 0, 1).getTime()
const file: SourceFile = {
  path: '项目/笔记.md', mtime: midnight - 1, version: 'v1', raw: '私密的正文', readOnly: false,
}
const edited = { ...file, version: 'v2', mtime: midnight }

beforeEach(() => {
  temp = mkdtempSync(join(tmpdir(), 'space-activity-'))
  vault = join(temp, 'Vault')
  dir = join(temp, 'indexes')
  mkdirSync(vault)
  mkdirSync(dir)
  log = new ActivityLog(vault, dir)
})

afterEach(() => rmSync(temp, { recursive: true, force: true }))

function logPath() {
  const names = readdirSync(dir).filter(name => name.endsWith('.updates.json'))
  expect(names).toHaveLength(1)
  return join(dir, names[0])
}

it('同一篇跨本地午夜分别计数，多次保存只记一次，重启和重建 SQLite 不丢历史', () => {
  const index = new Catalog(vault, dir, {
    inbox: '收件箱', daily: '日记', notes: '笔记', projects: '项目', bookmarks: '收藏', dailyFormat: 'YYYY-MM-DD',
  })
  expect(index.sync([file]).index).toBe('sqlite')
  expect(log.sync([file], '2024-12-31')).toEqual({ '2024-12-31': [file.path] })
  log.sync([edited], today, true)
  const saved = { ...edited, version: 'v3', mtime: midnight + 1 }
  log.sync([saved], today, true)
  rmSync(join(dir, readdirSync(dir).find(name => name.endsWith('.sqlite'))!))
  expect(index.sync([saved]).index).toBe('sqlite')
  expect(new ActivityLog(vault, dir).sync([saved], today)).toEqual({
    '2024-12-31': [file.path], '2025-01-01': [file.path],
  })
})

it('只保留含今天的 365 个本地日历日，跨闰年并排除未来与无效时间', () => {
  const first = { ...file, mtime: new Date(2024, 0, 3).getTime() }
  const times = [first.mtime - 1, new Date(2025, 0, 2).getTime(), NaN, Number.MAX_VALUE]
  const others = times.map((mtime, i) => ({ ...file, path: i + '.md', mtime }))
  expect(log.sync([first, ...others], today)).toEqual({ '2024-01-03': [file.path] })
  expect(log.sync([], '2025-01-02')).toEqual({})
  expect(readFileSync(logPath(), 'utf8')).not.toContain(file.path)
})

it('局部更新保留其他文件，明确的改名继承原路径各天的记录，删除不抹掉历史', () => {
  const other = { ...file, path: '另一篇.md', version: '独立' }
  log.sync([file, other], today)
  log.sync([edited], today, true)
  const moved = { ...edited, path: '移入/笔记.md' }
  const groups = log.sync([moved, other], today)
  expect(groups['2024-12-31']?.sort()).toEqual([other.path, moved.path])
  expect(groups[today]).toEqual([moved.path])
  expect(new ActivityLog(vault, dir).sync([], today)['2024-12-31'].sort()).toEqual([other.path, moved.path])
})

it('同内容同时间的副本仍独立计数，多对一的移动不猜测原路径', () => {
  const copy = { ...file, path: '副本.md' }
  log.sync([file], today)
  expect(log.sync([copy], today, true)['2024-12-31']).toHaveLength(2)
  expect(log.sync([file, copy], today)['2024-12-31']).toHaveLength(2)
  const moved = { ...file, path: '未知.md' }
  expect(log.sync([moved], today)['2024-12-31'].sort()).toEqual([copy.path, moved.path, file.path])
})

it('非 Markdown、隐藏和越界路径不进入更新日志', () => {
  const paths = ['附件.png', '文章/.隐藏.md', '../其他库/内容.md', 'C:/资料/笔记.md']
  expect(log.sync(paths.map(path => ({ ...file, path })), today)).toEqual({})
  expect(readdirSync(dir)).toEqual([])
})

it('空库不建记录，不同库隔离，正文与本机绝对路径不落入日志', () => {
  expect(log.sync([], today)).toEqual({})
  expect(readdirSync(dir)).toEqual([])
  log.sync([file], today)
  const text = readFileSync(logPath(), 'utf8')
  expect(text).not.toContain(file.raw)
  expect(text).not.toContain('space-activity-')
  const other = join(temp, '另一库')
  mkdirSync(other)
  expect(new ActivityLog(other, dir).sync([], today)).toEqual({})
})

it('没有变化不改写，更新时原子替换文件，损坏的记录不被覆盖', () => {
  log.sync([file], today)
  const path = logPath()
  utimesSync(path, 1000, 1000)
  log.sync([file], today)
  expect(statSync(path).mtimeMs).toBe(1000000)
  const previous = statSync(path, { bigint: true }).ino
  log.sync([edited], today)
  expect(statSync(path, { bigint: true }).ino).not.toBe(previous)
  writeFileSync(path, '{"不兼容":true}')
  expect(() => log.sync([file], today)).toThrow()
  expect(readFileSync(path, 'utf8')).toBe('{"不兼容":true}')
})

it('拒绝仓库和资产库内的记录位置，阻止目录联接和日志硬链接', () => {
  const alias = join(temp, 'alias')
  symlinkSync(vault, alias, 'junction')
  for (const unsafe of [process.cwd(), vault, join(alias, '隐藏位置')]) {
    expect(() => new ActivityLog(vault, unsafe).sync([file], today)).toThrow()
  }
  expect(readdirSync(vault)).toEqual([])
  log.sync([file], today)
  const path = logPath()
  const target = join(temp, '外部文件')
  renameSync(path, target)
  linkSync(target, path)
  const previous = readFileSync(target, 'utf8')
  expect(() => log.sync([edited], today)).toThrow()
  expect(readFileSync(target, 'utf8')).toBe(previous)
})
