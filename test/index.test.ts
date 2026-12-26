import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { VaultIndex } from '../server/index'
import type { Folders, SourceFile } from '../shared/vault'

const folders: Folders = {
  inbox: 'Inbox', notes: 'Notes', daily: 'Daily', projects: '项目', bookmarks: 'Bookmarks',
  dailyFormat: 'YYYY-MM-DD',
}
const project: SourceFile = {
  path: '项目/记录.md', mtime: 2.5, version: 'v1', readOnly: false,
  raw: '\uFEFF---\r\nstatus: active\r\npinned: true\r\n---\r\n# 工作台\r\n- [ ] 核对 📅 2026-12-26\r\n- [x] 核对',
}
const bookmark: SourceFile = {
  path: 'Bookmarks/中文.md', mtime: 1, version: 'v2', readOnly: true,
  raw: "---\nurl: https://example.org\n---\n# Café\nO'Brien 20%_折扣\n- [ ] 核对",
}
let temp: string, filename: string

beforeEach(() => {
  temp = mkdtempSync(join(tmpdir(), 'space-index-'))
  filename = join(temp, 'vault.sqlite')
})

afterEach(() => rmSync(temp, { recursive: true, force: true }))

function withIndex(run: (index: VaultIndex) => void) {
  const index = new VaultIndex(filename)
  try {
    run(index)
  } finally {
    index.close()
  }
}

function withDatabase(run: (db: DatabaseSync) => void) {
  const db = new DatabaseSync(filename)
  try {
    run(db)
  } finally {
    db.close()
  }
}

it('从磁盘重开后按修改时间读取笔记，保留同名任务各自的路径和行号', () => {
  withIndex(index => index.sync([bookmark, project], folders))
  withIndex(index => {
    expect(index.search('核对')).toEqual([project.path, bookmark.path])
    expect(index.sync([bookmark, project], folders)).toEqual([
      {
        ...project, title: '工作台', kind: 'projects', pinned: true, status: 'active',
        tasks: [
          { line: 6, label: '核对', done: false, date: '2026-12-26' },
          { line: 7, label: '核对', done: true },
        ],
      },
      {
        ...bookmark, title: 'Café', kind: 'bookmarks', url: 'https://example.org', pinned: false,
        tasks: [{ line: 6, label: '核对', done: false }],
      },
    ])
  })
})

it('同一版本只刷新时间和权限，目录映射改变时更新分类', () => {
  withIndex(index => index.sync([project], folders))
  withDatabase(db => db.exec(`
    CREATE TRIGGER no_reindex BEFORE INSERT ON tasks BEGIN SELECT RAISE(ABORT, '重复写入任务'); END;
  `))
  withIndex(index => {
    const changed = { ...project, mtime: 7, readOnly: true }
    expect(index.sync([changed], folders)).toMatchObject([{ ...changed, kind: 'projects' }])
  })
  withDatabase(db => db.exec('DROP TRIGGER no_reindex'))
  withIndex(index => {
    expect(index.sync([project], { ...folders, projects: 'Projects' })[0].kind).toBe('notes')
  })
})

it('同步外部编辑、改名和删除，清除过期任务', () => {
  withIndex(index => {
    index.sync([bookmark, project], folders)
    const edited = { ...project, raw: '# 新标题', version: 'v3' }
    const renamed = { ...bookmark, path: '归档.md' }
    expect(index.sync([renamed, edited], folders)).toMatchObject([
      { ...edited, title: '新标题', tasks: [] }, { ...renamed, kind: 'notes' },
    ])
    expect(index.search('核对')).toEqual([renamed.path])
    expect(index.sync([], folders)).toEqual([])
  })
  withDatabase(db => expect(db.prepare('SELECT * FROM tasks').all()).toEqual([]))
})

it('单项保存后立即读回任务，保留其他笔记', () => {
  withIndex(index => {
    index.sync([project, bookmark], folders)
    const edited = { ...project, raw: '- [x] 提交', version: 'v3' }
    expect(index.upsert(edited, folders)).toMatchObject({
      ...edited, tasks: [{ line: 1, done: true, label: '提交' }],
    })
  })
  withIndex(index => {
    expect(index.search('核对')).toEqual([bookmark.path])
    expect(index.search('提交')).toEqual([project.path])
  })
})

it('按字面量搜索中文路径、标题和正文，忽略大小写和 SQL 特殊含义', () => {
  withIndex(index => {
    index.sync([project, bookmark], folders)
    for (const term of ['bookmarks/中文', 'CAFÉ', "o'brien", '%', '_', '折扣']) {
      expect(index.search(term), term).toEqual([bookmark.path])
    }
    expect(index.search("' OR 1=1 --")).toEqual([])
  })
})

it('任务写入失败时回滚整次扫描', () => {
  withIndex(index => index.sync([project], folders))
  withDatabase(db => db.exec(`
    CREATE TRIGGER reject_task BEFORE INSERT ON tasks BEGIN SELECT RAISE(ABORT, '任务写入失败'); END;
  `))
  withIndex(index => {
    const edited = { ...project, raw: '已修改', version: 'v3' }
    expect(() => index.sync([edited, bookmark], folders)).toThrow('任务写入失败')
    expect(index.search('核对')).toEqual([project.path])
    expect(index.search('已修改')).toEqual([])
  })
})

it('删除索引文件后仅从当前扫描重建', () => {
  withIndex(index => index.sync([project], folders))
  rmSync(filename)
  withIndex(index => {
    expect(index.search('工作台')).toEqual([])
    expect(index.sync([bookmark], folders)).toMatchObject([{ ...bookmark, title: 'Café' }])
  })
})

it('不接受内存数据库作为持久索引', () => {
  expect(() => new VaultIndex(':memory:').close()).toThrow()
})

it('拒绝接管已有的无关 SQLite 数据库', () => {
  withDatabase(other => {
    other.exec('CREATE TABLE mailbox (message TEXT)')
    expect(() => withIndex(index => index.sync([], folders))).toThrow()
    expect(other.prepare("SELECT name FROM sqlite_schema WHERE type='table'").all())
      .toEqual([{ name: 'mailbox' }])
  })
})
