import { expect, it } from 'vitest'
import type { Note } from '../shared/vault'
import { buildFolders, findFiles, nearestFolder } from '../src/vault-explorer'

function note(path: string, mtime = 0, raw = ''): Note {
  return { title: path.split('/').at(-1)!.slice(0, -3), path, raw, mtime, readOnly: false,
    version: String(mtime), kind: 'notes', tasks: [] }
}

it('树中保留空目录，按自然顺序列出编号文件夹，刚创建的文件立即补齐缺失的父目录', () => {
  const tree = buildFolders(['资料20', '_Attachments', '资料2/空目录', '01_Daily', '资料2'],
    [note('首页.md'), note('01_Daily/2026/12/今天.md'), note('资料20/旅行.md')])
  expect(tree.get('')?.children).toEqual(['01_Daily', '资料2', '资料20', '_Attachments'])
  expect(tree.get('')?.count).toBe(3)
  expect(tree.get('资料2')?.count).toBe(0)
  expect(tree.get('资料2/空目录')?.count).toBe(0)
  expect(tree.get('01_Daily/2026')?.children).toEqual(['01_Daily/2026/12'])
  expect(tree.get('01_Daily')?.count).toBe(1)
  expect(nearestFolder('资料2/已移走/子目录', tree)).toBe('资料2')
  expect(nearestFolder('不存在/子目录', tree)).toBe('')
})

it('子目录搜索不会混入同名前缀的相邻目录，标题、文件名和正文都能匹配', () => {
  const inside = { ...note('资料2/旅行/Plan.md', 1, '沿海自驾路线'), title: '出行方案' }
  const files = [inside, note('资料20/旅行/Plan.md', 2, '沿海自驾路线')]
  for (const query of ['  plan  ', '自驾', '出行', '旅行/Plan', '']) {
    expect(findFiles(files, '资料2', query, 'newest')).toEqual([inside])
  }
  expect(findFiles(files, '资料2/旅行', '错别字', 'newest')).toEqual([])
})

it('时间和名称均可双向排序，文件同名同时间按路径区分，不重排原快照', () => {
  const a = note('B/草稿2.md', 8)
  const b = note('A/草稿2.md', 8)
  const c = note('草稿12.md', 22)
  const files = [a, b, c]
  expect(findFiles(files, '', '', 'newest')).toEqual([c, b, a])
  expect(findFiles(files, '', '', 'oldest')).toEqual([b, a, c])
  expect(findFiles(files, '', '', 'nameAsc')).toEqual([b, a, c])
  expect(findFiles(files, '', '', 'nameDesc')).toEqual([c, b, a])
  expect(files).toEqual([a, b, c])
})
