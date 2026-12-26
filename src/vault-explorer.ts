import type { Note } from '../shared/vault'

const collator = new Intl.Collator('zh-CN', { numeric: true, sensitivity: 'base' })
export const parentPath = (path: string) => path.substring(0, path.lastIndexOf('/'))
export const baseName = (path: string) => path.slice(path.lastIndexOf('/') + 1)
type Folder = { children: string[]; count: number }
export type FoldersByPath = Map<string, Folder>

export function buildFolders(directories: string[], files: Pick<Note, 'path'>[]) {
  const tree: FoldersByPath = new Map([['', { children: [], count: files.length }]])
  function add(path: string): Folder {
    const existing = tree.get(path)
    if (existing) return existing
    add(parentPath(path)).children.push(path)
    const folder: Folder = { children: [], count: 0 }
    tree.set(path, folder)
    return folder
  }
  for (const path of directories) add(path)
  // 刚创建的文件可能先于下一次目录扫描返回。
  for (const file of files) {
    for (let path = parentPath(file.path); path; path = parentPath(path)) add(path).count++
  }
  // 库中带编号的工作目录排在附件目录之前。
  for (const folder of tree.values()) {
    folder.children.sort((a, b) => {
      const left = baseName(a)
      const right = baseName(b)
      return Number(left.startsWith('_')) - Number(right.startsWith('_')) || collator.compare(left, right)
    })
  }
  return tree
}

export function nearestFolder(path: string, tree: FoldersByPath) {
  while (path && !tree.has(path)) path = parentPath(path)
  return path
}

export const fileSorts = { newest: '最近修改', oldest: '最早修改', nameAsc: '名称升序', nameDesc: '名称降序' }
export const sorts = { ...fileSorts, opened: '最近打开' }
export type Sort = keyof typeof sorts

export function findFiles(files: Note[], folder: string, query: string, sort: Sort) {
  const prefix = folder ? folder + '/' : ''
  const term = query.trim().toLowerCase()
  const results = files.filter(file => file.path.startsWith(prefix) && (
    !term || file.title.toLowerCase().includes(term) || file.path.toLowerCase().includes(term)
    || file.raw.toLowerCase().includes(term)
  ))
  if (sort === 'opened') return results
  return results.sort((a, b) => {
    const byTitle = collator.compare(a.title, b.title)
    if (sort === 'nameAsc' || sort === 'nameDesc') {
      return (sort === 'nameAsc' ? byTitle : -byTitle) || collator.compare(a.path, b.path)
    }
    return (sort === 'newest' ? b.mtime - a.mtime : a.mtime - b.mtime)
      || byTitle || collator.compare(a.path, b.path)
  })
}
