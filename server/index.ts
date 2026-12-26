import { isAbsolute } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import type { Folders, Kind, Note, SourceFile } from '../shared/vault'
import { parseNote } from './markdown.ts'

const applicationId = 0x584d5853 // XMXS
const schemaVersion = 2
// 解析规则变化时，即使磁盘内容未变也需要重新计算分类。
const folderMapping = (folders: Folders) => JSON.stringify({ ...folders, projectLayout: 1, dailyTaskDate: 2 })
const schema = `
  PRAGMA application_id = ${applicationId};
  PRAGMA user_version = ${schemaVersion};
  CREATE TABLE notes (
    path TEXT PRIMARY KEY, version TEXT NOT NULL, mtime REAL NOT NULL, readOnly INTEGER NOT NULL,
    raw TEXT NOT NULL, title TEXT NOT NULL, kind TEXT NOT NULL, url TEXT, status TEXT,
    pinned INTEGER NOT NULL, folders TEXT NOT NULL
  ) STRICT;
  CREATE INDEX notes_by_mtime ON notes (mtime DESC, path);
  CREATE TABLE tasks (
    path TEXT REFERENCES notes(path) ON DELETE CASCADE, line INTEGER NOT NULL,
    label TEXT NOT NULL, done INTEGER NOT NULL, date TEXT, doing INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (path, line)
  ) STRICT;
`

// 旧索引将进行中标签留在任务标题里。清空目录映射使下次同步重新解析含任务的笔记。
const migrateFromV1 = `
  ALTER TABLE tasks ADD COLUMN doing INTEGER NOT NULL DEFAULT 0;
  UPDATE notes SET folders = '' WHERE path IN (SELECT path FROM tasks);
  PRAGMA user_version = ${schemaVersion};
`

export class VaultIndex {
  private readonly db: DatabaseSync

  constructor(filename: string) {
    if (!isAbsolute(filename)) throw new Error('请指定 SQLite 索引文件的绝对路径。')
    this.db = new DatabaseSync(filename)
    try {
      this.db.exec('PRAGMA busy_timeout = 250; PRAGMA foreign_keys = ON; PRAGMA trusted_schema = OFF')
      if (this.db.prepare('PRAGMA page_count').get()?.page_count === 0) {
        this.transaction(() => this.db.exec(schema))
      } else {
        const id = this.db.prepare('PRAGMA application_id').get()?.application_id
        const version = this.db.prepare('PRAGMA user_version').get()?.user_version
        if (id !== applicationId || (version !== 1 && version !== schemaVersion)) {
          throw new Error('无法识别此索引或版本不兼容。')
        }
        if (version === 1) this.transaction(() => this.db.exec(migrateFromV1))
      }
      // 内置 lower 仅转换 ASCII，用 JavaScript 与浏览器保持相同的大小写规则。
      this.db.function('fold', value => String(value).toLowerCase())
    } catch (error) {
      this.db.close()
      throw error
    }
  }

  private transaction<T>(run: () => T): T {
    this.db.exec('BEGIN IMMEDIATE')
    try {
      const result = run()
      this.db.exec('COMMIT')
      return result
    } catch (error) {
      this.db.exec('ROLLBACK')
      throw error
    }
  }

  private read(onlyPath?: string): Note[] {
    const where = onlyPath === undefined ? '' : ' WHERE path = ?'
    const args = onlyPath === undefined ? [] : [onlyPath]
    const notes = new Map<string, Note>()
    const files = this.db.prepare(`SELECT * FROM notes${where} ORDER BY mtime DESC, path`)
    const tasks = this.db.prepare(`SELECT * FROM tasks${where} ORDER BY path, line`)
    for (const row of files.iterate(...args)) {
      const path = String(row.path)
      notes.set(path, {
        path, version: String(row.version), mtime: Number(row.mtime), readOnly: !!row.readOnly,
        raw: String(row.raw), title: String(row.title), kind: row.kind as Kind, pinned: !!row.pinned,
        url: row.url === null ? undefined : String(row.url),
        status: row.status === null ? undefined : String(row.status),
        tasks: [],
      })
    }
    for (const row of tasks.iterate(...args)) {
      notes.get(String(row.path))!.tasks.push({
        line: Number(row.line), label: String(row.label), done: !!row.done,
        ...(row.doing ? { doing: true } : {}),
        date: row.date === null ? undefined : String(row.date),
      })
    }
    return [...notes.values()]
  }

  private write(files: SourceFile[], folders: Folders) {
    // REPLACE 删除旧行时由外键级联清除该文件的旧任务。
    const put = this.db.prepare(`INSERT OR REPLACE INTO notes
      (path, version, mtime, readOnly, raw, title, kind, url, status, pinned, folders)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    const task = this.db.prepare('INSERT INTO tasks (path, line, label, done, date, doing) VALUES (?, ?, ?, ?, ?, ?)')
    const mapping = folderMapping(folders)
    for (const file of files) {
      const note = parseNote(file, folders)
      put.run(note.path, note.version, note.mtime, +note.readOnly, note.raw, note.title, note.kind,
        note.url ?? null, note.status ?? null, Number(!!note.pinned), mapping)
      for (const item of note.tasks) {
        task.run(note.path, item.line, item.label, +item.done, item.date ?? null, Number(!!item.doing))
      }
    }
  }

  sync(files: SourceFile[], folders: Folders): Note[] {
    return this.transaction(() => {
      const rows = this.db.prepare('SELECT path, version, mtime, readOnly, folders FROM notes').all()
      const existing = new Map(rows.map(row => [row.path, row]))
      const update = this.db.prepare('UPDATE notes SET mtime = ?, readOnly = ? WHERE path = ?')
      const remove = this.db.prepare('DELETE FROM notes WHERE path = ?')
      const mapping = folderMapping(folders)
      const changed: SourceFile[] = []
      for (const file of files) {
        const old = existing.get(file.path)
        existing.delete(file.path)
        if (old?.version !== file.version || old.folders !== mapping) {
          changed.push(file)
        } else if (old.mtime !== file.mtime || old.readOnly !== +file.readOnly) {
          update.run(file.mtime, +file.readOnly, file.path)
        }
      }
      for (const path of existing.keys()) remove.run(path)
      if (changed.length) this.write(changed, folders)
      return this.read()
    })
  }

  upsert(file: SourceFile, folders: Folders): Note {
    return this.transaction(() => {
      this.write([file], folders)
      return this.read(file.path)[0]
    })
  }

  search(term: string): string[] {
    return this.db.prepare(`
      SELECT path FROM notes
      WHERE instr(fold(path), $term) OR instr(fold(title), $term) OR instr(fold(raw), $term)
      ORDER BY mtime DESC, path
    `).all({ $term: term.toLowerCase() }).map(row => String(row.path))
  }

  close() {
    this.db.close()
  }
}
