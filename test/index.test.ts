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
const inProgress: SourceFile = { ...project, raw: '- [ ] 选题 #看板/进行中 📅 2026-12-26' }
const doingTask = { line: 1, label: '选题', done: false, doing: true, date: '2026-12-26' }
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

function createV1Index() {
  withDatabase(db => {
    db.exec(`
      PRAGMA application_id = 0x584d5853;
      PRAGMA user_version = 1;
      CREATE TABLE notes (
        path TEXT PRIMARY KEY, version TEXT NOT NULL, mtime REAL NOT NULL, readOnly INTEGER NOT NULL,
        raw TEXT NOT NULL, title TEXT NOT NULL, kind TEXT NOT NULL, url TEXT, status TEXT,
        pinned INTEGER NOT NULL, folders TEXT NOT NULL
      ) STRICT;
      CREATE TABLE tasks (
        path TEXT REFERENCES notes(path) ON DELETE CASCADE, line INTEGER NOT NULL,
        label TEXT NOT NULL, done INTEGER NOT NULL, date TEXT, PRIMARY KEY (path, line)
      ) STRICT;
    `)
    db.prepare("INSERT INTO notes VALUES (?, ?, ?, 0, ?, '记录', 'projects', NULL, NULL, 0, ?)")
      .run(inProgress.path, inProgress.version, inProgress.mtime, inProgress.raw, JSON.stringify(folders))
    db.prepare("INSERT INTO tasks VALUES (?, 1, '选题 #看板/进行中', 0, '2026-12-26')").run(inProgress.path)
  })
}

it('单项写入的进行中状态在重开后保留，完成后不再返回进行中标记', () => {
  withIndex(index => expect(index.upsert(inProgress, folders).tasks).toEqual([doingTask]))
  withIndex(index => {
    expect(index.sync([inProgress], folders)[0].tasks).toEqual([doingTask])
    const done = { ...inProgress, version: 'v2', raw: '- [x] 选题' }
    expect(index.upsert(done, folders).tasks[0]).not.toHaveProperty('doing')
  })
})

it('升级旧索引后，即使原文版本未变也会重新解析进行中标签', () => {
  createV1Index()
  withIndex(index => expect(index.search('选题')).toEqual([inProgress.path]))
  withIndex(index => expect(index.sync([inProgress], folders)[0].tasks).toEqual([doingTask]))
  withDatabase(db => expect(db.prepare('PRAGMA user_version').get()?.user_version).toBe(2))
})

it('升级失败时回滚旧索引的表结构和版本', () => {
  createV1Index()
  withDatabase(db => db.exec(`
    CREATE TRIGGER reject_update BEFORE UPDATE ON notes BEGIN SELECT RAISE(ABORT, '更新失败'); END;
  `))
  expect(() => new VaultIndex(filename).close()).toThrow('更新失败')
  withDatabase(db => {
    expect(db.prepare('PRAGMA user_version').get()?.user_version).toBe(1)
    expect(db.prepare('SELECT * FROM tasks').get()).not.toHaveProperty('doing')
  })
})

it.each(['application_id = 42', 'user_version = 3'])('拒绝升级其他应用或更新版本的同结构数据库 (%s)', pragma => {
  createV1Index()
  withDatabase(db => db.exec(`PRAGMA ${pragma}`))
  expect(() => new VaultIndex(filename).close()).toThrow()
  withDatabase(db => expect(db.prepare('SELECT * FROM tasks').get()).not.toHaveProperty('doing'))
})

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

it('升级后清除旧索引中的附件任务，不改附件原文和搜索结果', () => {
  const attachment = { ...project, path: '项目/摄影/附件/手册.md', raw: '# 说明\n- [ ] 示例' }
  withIndex(index => index.sync([attachment], folders))
  withDatabase(db => {
    db.prepare('UPDATE notes SET folders = ?').run(JSON.stringify({ ...folders, projectLayout: 3, dailyTaskDate: 2 }))
    db.prepare("INSERT OR REPLACE INTO tasks (path, line, label, done) VALUES (?, 2, '示例', 0)").run(attachment.path)
  })
  withIndex(index => {
    expect(index.sync([attachment], folders)).toMatchObject([{ ...attachment, tasks: [] }])
    expect(index.search('示例')).toEqual([attachment.path])
  })
})

it('升级后重算已有进度文件的类型，不让自定义属性将进度归到日记', () => {
  const progress = { ...project, path: '项目/摄影/项目进度.md', raw: '---\ntype: daily\n---\n- [ ] 出发' }
  withIndex(index => index.sync([progress], folders))
  withDatabase(db => {
    db.prepare("UPDATE notes SET kind = 'daily', folders = ?").run(JSON.stringify({ ...folders, projectLayout: 4, dailyTaskDate: 2 }))
  })
  withIndex(index => {
    expect(index.sync([progress], folders)).toMatchObject([{ ...progress, kind: 'notes' }])
    expect(index.search('出发')).toEqual([progress.path])
  })
})

it('旧日记即使正文未变化也能按文件名重算默认任务日期，再次扫描不重复', () => {
  const day = { ...project, path: 'Daily/2024-01-01 归档/2024-02-29.md', raw: '# 日记\n- [ ] 早起\n- [x] 阅读 📅 2024-03-01' }
  withIndex(index => index.sync([day], folders))
  withDatabase(db => {
    db.prepare('UPDATE notes SET folders = ?').run(JSON.stringify({ ...folders, projectLayout: 1, dailyTaskDate: 1 }))
    db.prepare('UPDATE tasks SET date = NULL WHERE line = 2').run()
  })
  const expected = [{ label: '早起', date: '2024-02-29' }, { label: '阅读', date: '2024-03-01' }]
  withIndex(index => {
    expect(index.sync([day], folders)[0].tasks).toMatchObject(expected)
    expect(index.sync([day], folders)[0].tasks).toMatchObject(expected)
  })
})
