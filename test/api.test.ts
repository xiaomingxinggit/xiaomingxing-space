import { createServer } from 'node:http'
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile, rename } from 'node:fs/promises'
import { DatabaseSync } from 'node:sqlite'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { vaultHandler, validBackup } from '../server/api'
import type { Snapshot } from '../shared/vault'

let tmp: string, root: string, origin: string, stop: () => Promise<void>

beforeEach(async () => {
  tmp = await mkdtemp(join(tmpdir(), 'space-api-'))
  root = join(tmp, '新库')
  await mkdir(root)
  const server = createServer(vaultHandler(root, join(tmp, 'backup'), {
    indexDir: join(tmp, 'indexes'), displayName: '小陈',
  }))
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('端口不可用')
  origin = 'http://127.0.0.1:' + address.port
  stop = () => new Promise(resolve => server.close(() => resolve()))
})

afterEach(async () => {
  await stop?.()
  if (tmp) await rm(tmp, { recursive: true, force: true })
})

function get() {
  return fetch(origin + '/api/vault', { headers: { 'X-Space': 'vault' } })
}

async function search(query: string) {
  const response = await fetch(origin + '/api/vault?q=' + encodeURIComponent(query), { headers: { 'X-Space': 'vault' } })
  return response.json()
}

it('从磁盘构建独立 SQLite 索引，写回任务后立刻入库并支持中文搜索', async () => {
  const snapshot = await (await get()).json()
  expect(snapshot).toMatchObject({ index: 'sqlite', displayName: '小陈', files: [] })
  const input = { kind: 'projects', title: '摄影', body: '- [ ] 选照片' }
  const note = await (await post({ action: 'create', input }, snapshot.token)).json()
  expect(await search('选照片')).toEqual(['03_Projects/摄影.md'])
  const [filename] = await readdir(join(tmp, 'indexes'))
  const db = new DatabaseSync(join(tmp, 'indexes', filename), { readOnly: true })
  try {
    expect(db.prepare('SELECT title FROM notes').get()?.title).toBe('摄影')
    expect(db.prepare('SELECT done FROM tasks').get()?.done).toBe(0)
    await post({ action: 'toggle', path: note.path, version: note.version, line: note.tasks[0].line, done: true }, snapshot.token)
    expect(db.prepare('SELECT done FROM tasks').get()?.done).toBe(1)
    await rename(join(root, note.path), join(root, '相机.md'))
    await get()
    expect(await search('选照片')).toEqual(['相机.md'])
    await rm(join(root, '相机.md'))
    await get()
    expect(await search('选照片')).toEqual([])
    expect(db.prepare('SELECT count(*) AS n FROM tasks').get()?.n).toBe(0)
  } finally {
    db.close()
  }
  await rm(join(tmp, 'indexes', filename))
  await writeFile(join(root, '日记.md'), 'Markdown 重建测试')
  expect(await search('重建')).toEqual(['日记.md'])
  expect((await (await get()).json()).index).toBe('sqlite')
})

it('索引位置不可写时保留文件操作和搜索，不生成示例数据', async () => {
  await writeFile(join(tmp, 'indexes'), '原有文件')
  const snapshot = await (await get()).json()
  expect(snapshot.index).toBe('files')
  expect(snapshot.warnings.join()).toContain('SQLite')
  const save = await post({ action: 'create', input: { kind: 'memo', title: '', body: '无索引' } }, snapshot.token)
  expect(save.ok).toBe(true)
  expect(await readFile(join(root, '00_Inbox/无索引.md'), 'utf8')).toBe('无索引')
  expect(await search('无索引')).toEqual(['00_Inbox/无索引.md'])
  expect(await readFile(join(tmp, 'indexes'), 'utf8')).toBe('原有文件')
})
function post(payload: unknown, token: string, from = origin) {
  return fetch(origin + '/api/vault', {
    method: 'POST', body: JSON.stringify(payload),
    headers: { 'Content-Type': 'application/json', 'X-Space': token, Origin: from },
  })
}

it('读取指定空库不会初始化文件、泄露完整路径或缓存数据', async () => {
  const response = await get()
  expect(response.headers.get('cache-control')).toContain('no-store')
  const data: Snapshot = await response.json()
  expect(data).toMatchObject({ name: '新库', files: [], folders: { inbox: '00_Inbox' } })
  expect(JSON.stringify(data)).not.toContain('space-api-')
  expect(await readdir(root)).toEqual([])
})

it('备份绝不落在代码仓库或相对路径下', () => {
  expect(validBackup('relative/path')).toBe(false)
  expect(validBackup(join(process.cwd(), 'backups'))).toBe(false)
  expect(validBackup(join(tmp, 'backups'))).toBe(true)
})

it('阻止跨站读取、写入、缺少令牌和路径注入', async () => {
  const { token } = await (await get()).json()
  const payload = { action: 'create', input: { kind: 'notes', title: 'a' } }
  expect((await fetch(origin + '/api/vault')).status).toBe(403)
  expect((await post(payload, token, 'https://example.org')).status).toBe(403)
  expect((await post(payload, 'bad')).status).toBe(403)
  expect((await post({ action: 'create', input: { kind: '../', title: 'a' } }, token)).status).toBe(400)
  expect((await post({ action: 'save', path: '../z.md', version: 'abc', raw: 'x' }, token)).ok).toBe(false)
  expect(await readdir(root)).toEqual([])
})

it('日记按年月存储，再次打开沿用原文，外部修改后旧版本不可覆盖', async () => {
  const { token, today } = await (await get()).json()
  const create = { action: 'create', input: { kind: 'daily', title: '' } }
  const note = await (await post(create, token)).json()
  const path = '01_Daily/' + today.slice(0, 7).replace('-', '/') + '/' + today + '.md'
  expect(note.path).toBe(path)
  const save = { action: 'save', path, version: note.version, raw: '在工作台编辑' }
  expect((await post(save, token)).ok).toBe(true)
  expect(await readFile(join(root, path), 'utf8')).toBe('在工作台编辑')
  await writeFile(join(root, path), '外部更新')
  expect((await post(save, token)).status).toBe(409)
  expect((await (await post(create, token)).json()).raw).toBe('外部更新')
  expect((await (await get()).json()).files[0].raw).toBe('外部更新')
})

it('项目中追加今日任务并勾选，只改对应标记', async () => {
  await mkdir(join(root, '03_Projects'))
  const path = '03_Projects/测试.md'
  await writeFile(join(root, path), '# 测试\r\n')
  const { token, files, today } = await (await get()).json()
  const add = { action: 'append', path, version: files[0].version, title: '整理图片' }
  const note = await (await post(add, token)).json()
  expect(note.raw).toBe('# 测试\r\n- [ ] 整理图片 📅 ' + today + '\r\n')
  expect((await post({ action: 'toggle', path, line: 2, done: true, version: note.version }, token)).ok).toBe(true)
  expect(await readFile(join(root, path), 'utf8')).toBe('# 测试\r\n- [x] 整理图片 📅 ' + today + '\r\n')
})
