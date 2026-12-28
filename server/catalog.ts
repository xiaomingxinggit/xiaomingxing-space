import { createHash } from 'node:crypto'
import { lstatSync, mkdirSync, realpathSync } from 'node:fs'
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import type { Folders, SourceFile } from '../shared/vault'
import { VaultIndex } from './index.ts'
import { parseNote } from './markdown.ts'

export function outside(parent: string, path: string) {
  const rel = relative(parent, path)
  return isAbsolute(path) && (isAbsolute(rel) || rel === '..' || rel.startsWith('..' + sep))
}

export function indexPath(root: string, dir: string, extension: '.sqlite' | '.updates.json') {
  if (!outside(root, dir) || !outside(process.cwd(), dir)) throw new Error('索引需要独立目录')
  // 先排除会把目录映射回库内的链接，再创建缺失的层级。
  let parent = dir
  while (!lstatSync(parent, { throwIfNoEntry: false })) {
    if (dirname(parent) === parent) throw new Error('索引目录不可用')
    parent = dirname(parent)
  }
  if (relative(parent, realpathSync(parent))) throw new Error('索引目录不能是链接')
  mkdirSync(dir, { recursive: true, mode: 0o700 })
  const key = createHash('sha256').update(resolve(root)).digest('hex').slice(0, 20)
  const filename = join(dir, key + extension)
  const suffixes = extension === '.sqlite' ? ['', '-journal', '-wal', '-shm'] : ['']
  for (const suffix of suffixes) {
    const stat = lstatSync(filename + suffix, { throwIfNoEntry: false })
    if (stat && (!stat.isFile() || stat.nlink !== 1)) throw new Error('索引文件不能是链接')
  }
  return filename
}

export const indexWarning = 'SQLite 索引不可用，暂时直接读取本地文件。请检查索引目录并刷新。'

export class Catalog {
  private root: string
  private dir: string
  private folders: Folders
  private ready = false

  constructor(root: string, dir: string, folders: Folders) {
    this.root = root
    this.dir = dir
    this.folders = folders
  }

  private use<T>(query: (db: VaultIndex) => T): T | undefined {
    try {
      const filename = indexPath(this.root, this.dir, '.sqlite')
      if (!lstatSync(filename, { throwIfNoEntry: false })?.size) this.ready = false
      const db = new VaultIndex(filename)
      try {
        return query(db)
      } finally {
        db.close()
      }
    } catch {
      // 索引可以重建。尤其在文件已经写入时，不能把索引故障报告为保存失败。
      this.ready = false
      return undefined
    }
  }

  sync(files: SourceFile[]) {
    const notes = this.use(db => db.sync(files, this.folders))
    this.ready = !!notes
    if (notes) return { index: 'sqlite' as const, files: notes }
    return {
      index: 'files' as const,
      files: files.map(f => parseNote(f, this.folders)).sort((a, b) => b.mtime - a.mtime),
    }
  }

  update(saved: SourceFile) {
    return this.use(db => db.upsert(saved, this.folders)) ?? parseNote(saved, this.folders)
  }

  // 整个目录已移走，让下一次查询先从磁盘同步，再使用索引。
  invalidate() {
    this.ready = false
  }

  search(term: string) {
    if (!this.ready) return
    return this.use(db => this.ready ? db.search(term) : undefined)
  }
}
