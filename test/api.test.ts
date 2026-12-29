import { createServer } from 'node:http'
import { chmod, link, mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile, rename, utimes } from 'node:fs/promises'
import { DatabaseSync } from 'node:sqlite'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { vaultHandler, validBackup } from '../server/api'
import { assetKind } from '../shared/attachments'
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
  const input = { kind: 'notes', title: '摄影', body: '- [ ] 选照片' }
  const note = await (await post({ action: 'create', input }, snapshot.token)).json()
  expect(await search('选照片')).toEqual(['02_Knowledge/摄影.md'])
  const filename = (await readdir(join(tmp, 'indexes'))).find(file => file.endsWith('.sqlite'))!
  const db = new DatabaseSync(join(tmp, 'indexes', filename), { readOnly: true })
  try {
    expect(db.prepare('SELECT title FROM notes').get()?.title).toBe('摄影')
    expect(db.prepare('SELECT done FROM tasks').get()?.done).toBe(0)
    const response = await post({ action: 'toggle', path: note.path, version: note.version, line: note.tasks[0].line, done: true }, snapshot.token)
    expect(response.status).toBe(200)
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
  expect(snapshot.warnings.join()).toContain('热力图')
  const save = await post({ action: 'create', input: { kind: 'memo', title: '', body: '无索引' } }, snapshot.token)
  expect(save.ok).toBe(true)
  expect(await readFile(join(root, '00_Inbox/无索引.md'), 'utf8')).toBe('无索引')
  expect(await search('无索引')).toEqual(['00_Inbox/无索引.md'])
  expect(await readFile(join(tmp, 'indexes'), 'utf8')).toBe('原有文件')
})

it('热力图按本地日期保留同一文件的多日更新，反复保存只算一次', async () => {
  const prior = new Date()
  prior.setDate(prior.getDate() - 1)
  const yesterday = prior.toLocaleDateString('sv-SE')
  const path = '旅行.md'
  await writeFile(join(root, path), '昨天的手稿')
  await utimes(join(root, path), prior, prior)
  const { token, files, today, activity } = await (await get()).json()
  expect(activity).toEqual({ [yesterday]: [path] })
  const saved = await (await post({ action: 'save', path, version: files[0].version, raw: '今天的手稿' }, token)).json()
  await post({ action: 'save', path, version: saved.version, raw: '今天的第二版' }, token)
  expect((await (await get()).json()).activity).toEqual({ [yesterday]: [path], [today]: [path] })
  expect(await readdir(root)).toEqual([path])
})
function post(payload: unknown, token: string, from = origin) {
  return fetch(origin + '/api/vault', {
    method: 'POST', body: JSON.stringify(payload),
    headers: { 'Content-Type': 'application/json', 'X-Space': token, Origin: from },
  })
}

it('删除日记只回收选中的 Markdown，同日其他文章与附件保留，搜索立即更新', async () => {
  const dir = '01_Daily/2026/12'
  const path = dir + '/2026-12-29.md'
  const other = dir + '/2026-12-29 续.md'
  const raw = '# 冬夜\r\n- [ ] 晚间散步'
  await mkdir(join(root, dir), { recursive: true })
  await writeFile(join(root, path), raw)
  await writeFile(join(root, other), '# 续篇')
  await writeFile(join(root, dir, '夜景.png'), 'pixels')
  const { token, files }: Snapshot = await (await get()).json()
  const { version, mtime } = files.find(f => f.path === path)!
  expect(await search('晚间散步')).toEqual([path])
  const response = await post({ action: 'deleteDaily', path, version, mtime }, token)
  expect(response.status).toBe(200)
  const { removedPath, trashPath } = await response.json()
  expect(removedPath).toBe(path)
  expect(trashPath).toMatch(/^\.trash\/Space-[^/]+\/2026-12-29\.md$/)
  expect(await readFile(join(root, trashPath), 'utf8')).toBe(raw)
  expect(await search('晚间散步')).toEqual([])
  const after: Snapshot = await (await get()).json()
  expect(after.files.map(f => f.path)).toEqual([other])
  expect(await readFile(join(root, dir, '夜景.png'), 'utf8')).toBe('pixels')
})

it('删除日记按实际类型和目录校验，允许旧日记，拒绝笔记、项目与附件', async () => {
  const raw = '---\ntype: daily\n---\n# 随笔'
  for (const dir of ['01_Daily', '03_Projects/摄影', '_Attachments']) await mkdir(join(root, dir), { recursive: true })
  for (const path of ['旧日记.md', '03_Projects/摄影/记录.md', '_Attachments/笔记.md']) await writeFile(join(root, path), raw)
  await writeFile(join(root, '01_Daily/其他.md'), '---\ntype: note\n---')
  const { files, token }: Snapshot = await (await get()).json()
  for (const { path, version, mtime, raw } of files) {
    const response = await post({ action: 'deleteDaily', path, version, mtime }, token)
    if (path === '旧日记.md') {
      expect(response.status).toBe(200)
      expect(await readFile(join(root, (await response.json()).trashPath), 'utf8')).toBe(raw)
    } else {
      expect(response.status).toBe(400)
      expect(await readFile(join(root, path), 'utf8')).toBe(raw)
    }
  }
})

it('删除日记拒绝过期版本、修改时间、越界路径与只读文件', async () => {
  await mkdir(join(root, '01_Daily'))
  await writeFile(join(root, '01_Daily/随笔.md'), '# 随笔')
  const { token, files: [{ path, version, mtime }] }: Snapshot = await (await get()).json()
  const remove = { action: 'deleteDaily', path, version, mtime }
  expect((await post({ ...remove, mtime: undefined }, token)).status).toBe(400)
  expect((await post({ ...remove, mtime: mtime - 1 }, token)).status).toBe(409)
  expect((await post({ ...remove, version: 'old' }, token)).status).toBe(409)
  expect((await post({ ...remove, path: '../随笔.md' }, token)).status).toBe(400)
  await chmod(join(root, path), 0o444)
  try {
    expect((await post(remove, token)).status).toBe(403)
  } finally { await chmod(join(root, path), 0o644) }
  expect(await readFile(join(root, path), 'utf8')).toBe('# 随笔')
  expect(await readdir(root)).not.toContain('.trash')
})

it('删除已结束项目后搜索与附件立即失效，回收目录保留画板和原文，同名前缀的项目不受影响', async () => {
  const dir = '03_Projects/海报'
  const path = dir + '/项目主页.md'
  const other = dir + '二期/项目主页.md'
  const raw = '---\nstatus: completed\n---\n# 海报终稿'
  await mkdir(join(root, dir, '附件'), { recursive: true })
  await mkdir(join(root, dir + '二期'))
  await writeFile(join(root, path), raw)
  await writeFile(join(root, dir, '附件/图.png'), 'pixels')
  await writeFile(join(root, dir, '项目画板.canvas'), '{}')
  await writeFile(join(root, dir, '项目进度.md'), '- [x] 完成打样')
  await writeFile(join(root, other), '# 新海报')
  const before: Snapshot = await (await get()).json()
  const { version, mtime } = before.files.find(f => f.path === path)!
  expect(await search('完成打样')).toEqual([dir + '/项目进度.md'])
  const response = await post({ action: 'deleteProject', scope: 'folder', path, version, mtime }, before.token)
  expect(response.status).toBe(200)
  const { removedPath, trashPath } = await response.json()
  expect(removedPath).toBe(dir)
  expect(trashPath).toMatch(/^\.trash\/Space-[^/]+\/海报$/)
  expect(await readFile(join(root, trashPath, '项目主页.md'), 'utf8')).toBe(raw)
  expect(await readFile(join(root, trashPath, '项目画板.canvas'), 'utf8')).toBe('{}')
  expect(await readFile(join(root, trashPath, '附件/图.png'), 'utf8')).toBe('pixels')
  expect(await search('完成打样')).toEqual([])
  const after: Snapshot = await (await get()).json()
  expect(after.files.map(f => f.path)).toEqual([other])
  expect(after.attachments).toHaveLength(0)
  expect(after.directories).not.toContain(dir)
  expect(after.directories.some(d => d.startsWith('.trash'))).toBe(false)
})

it('同一目录重新创建同名项目，即使主页正文相同，旧确认也不能移动新项目', async () => {
  const dir = join(root, '03_Projects/同名')
  const path = '03_Projects/同名/项目主页.md'
  await mkdir(dir, { recursive: true })
  await writeFile(join(root, path), '# 同名')
  const { files: [first], token }: Snapshot = await (await get()).json()
  await rename(dir, join(tmp, '旧项目'))
  await mkdir(dir)
  await writeFile(join(root, path), first.raw)
  const time = new Date(first.mtime + 60000)
  await utimes(join(root, path), time, time)
  const remove = { action: 'deleteProject', scope: 'folder', path, version: first.version, mtime: first.mtime }
  expect((await post(remove, token)).status).toBe(409)
  expect((await post({ ...remove, mtime: undefined }, token)).status).toBe(400)
  expect(await readFile(join(root, path), 'utf8')).toBe(first.raw)
})

it('只允许确认范围符合的项目原件，拒绝普通笔记、无效令牌和过期版本', async () => {
  await mkdir(join(root, '03_Projects/摄影'), { recursive: true })
  const path = '03_Projects/摄影.md'
  const home = '03_Projects/摄影/项目主页.md'
  for (const name of [path, home, '其他.md']) await writeFile(join(root, name), '# 摄影')
  const { files, token }: Snapshot = await (await get()).json()
  const { version, mtime } = files.find(f => f.path === path)!
  const remove = { action: 'deleteProject', scope: 'file', path, version, mtime }
  expect((await post(remove, 'invalid')).status).toBe(403)
  expect((await post({ ...remove, scope: 'folder' }, token)).status).toBe(400)
  expect((await post({ ...remove, scope: undefined }, token)).status).toBe(400)
  expect((await post({ ...remove, path: home }, token)).status).toBe(400)
  expect((await post({ ...remove, path: '其他.md', mtime: files.find(f => f.path === '其他.md')!.mtime }, token)).status).toBe(400)
  await writeFile(join(root, path), '# 新版')
  expect((await post(remove, token)).status).toBe(409)
  expect(await readFile(join(root, path), 'utf8')).toBe('# 新版')
  const next: Snapshot = await (await get()).json()
  const current = next.files.find(f => f.path === path)!
  const result = await post({ ...remove, version: current.version, mtime: current.mtime }, token)
  expect(result.status).toBe(200)
  expect(await readFile(join(root, (await result.json()).trashPath), 'utf8')).toBe('# 新版')
  expect(await readFile(join(root, home), 'utf8')).toBe('# 摄影')
  expect(await readFile(join(root, '其他.md'), 'utf8')).toBe('# 摄影')
})

it('读取指定空库不会初始化文件、泄露完整路径或缓存数据', async () => {
  const response = await get()
  expect(response.headers.get('cache-control')).toContain('no-store')
  const data: Snapshot = await response.json()
  expect(data).toMatchObject({ name: '新库', files: [], directories: [], folders: { inbox: '00_Inbox' } })
  expect(JSON.stringify(data)).not.toContain('space-api-')
  expect(await readdir(root)).toEqual([])
})

it.each(['sqlite', 'files'])('%s 模式下每次扫描都返回最新目录，包含空目录和仅有附件的目录', async index => {
  if (index === 'files') await writeFile(join(tmp, 'indexes'), '禁用索引')
  await mkdir(join(root, '素材', '海报', '留白'), { recursive: true })
  await writeFile(join(root, '素材', '封面.png'), '附件')
  expect(await (await get()).json()).toMatchObject({
    index, files: [], directories: ['素材', '素材/海报', '素材/海报/留白'],
  })
  await rename(join(root, '素材', '海报'), join(root, '归档'))
  const next: Snapshot = await (await get()).json()
  expect(next.index).toBe(index)
  expect(next.directories.sort()).toEqual(['归档', '归档/留白', '素材'])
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

it('在普通笔记中追加今日任务并勾选，只改对应标记', async () => {
  const path = '测试.md'
  await writeFile(join(root, path), '# 测试\r\n')
  const { token, files, today } = await (await get()).json()
  const add = { action: 'append', path, version: files[0].version, title: '整理图片' }
  const note = await (await post(add, token)).json()
  expect(note.raw).toBe('# 测试\r\n- [ ] 整理图片 📅 ' + today + '\r\n')
  expect((await post({ action: 'toggle', path, line: 2, done: true, version: note.version }, token)).ok).toBe(true)
  expect(await readFile(join(root, path), 'utf8')).toBe('# 测试\r\n- [x] 整理图片 📅 ' + today + '\r\n')
})

it('看板按文件版本和行号移动，旧操作与非法状态不会覆盖原件', async () => {
  const path = '项目.md'
  const raw = '# 开发\r\n- [ ] 对齐\r\n- [ ] 对齐 📅 2026-12-26\r\n'
  await writeFile(join(root, path), raw)
  const { token, files } = await (await get()).json()
  const move = { action: 'move', path, version: files[0].version, line: 3, state: 'doing' }
  const response = await post(move, token)
  expect(response.status).toBe(200)
  const updated = await response.json()
  expect(updated.tasks[1]).toMatchObject({ label: '对齐', doing: true, date: '2026-12-26' })
  expect((await post({ ...move, state: 'done' }, token)).status).toBe(409)
  expect((await post({ ...move, state: 'unknown', version: updated.version }, token)).status).toBe(400)
  expect(await readFile(join(root, path), 'utf8')).toBe(raw.replace(' 📅', ' #看板/进行中 📅'))
  expect((await (await get()).json()).files[0].tasks[1].doing).toBe(true)
})

it('今日日记支持直接建卡，卡片状态来自 Markdown', async () => {
  const { token } = await (await get()).json()
  const input = { kind: 'tasks', title: '准备', state: 'review' }
  expect((await post({ action: 'create', input }, token)).status).toBe(400)
  const task = await (await post({ action: 'create', input: { ...input, state: 'doing' } }, token)).json()
  expect(task.tasks[0].doing).toBe(true)
  expect(await readFile(join(root, task.path), 'utf8')).toContain('- [ ] 准备 #看板/进行中')
})

it('项目同名时新建独立工程，不接管旧文件夹或单篇项目', async () => {
  await mkdir(join(root, '03_Projects/摄影'), { recursive: true })
  await writeFile(join(root, '03_Projects/摄影 (2).md'), '原文件')
  const { token } = await (await get()).json()
  const create = async () => (await post({ action: 'create', input: { kind: 'projects', title: '摄影', body: '每周一张' } }, token)).json()
  const created = await Promise.all([create(), create()])
  expect(created.map(n => n.path).sort()).toEqual(['03_Projects/摄影 (3)/项目主页.md', '03_Projects/摄影 (4)/项目主页.md'])
  for (const n of created) {
    expect(n.raw).toContain('每周一张')
    expect((await readdir(join(root, n.path, '..'))).sort()).toEqual(['项目进度.md', '里程碑', '附件', '项目历程', '项目主页.md'].sort())
    const path = n.path.replace('项目主页.md', '项目进度.md')
    expect(n.related).toMatchObject([{ path, kind: 'notes', tasks: [], version: expect.any(String) }])
    expect(await readFile(join(root, path), 'utf8')).toBe(n.related[0].raw)
  }
  expect(await readdir(join(root, '03_Projects/摄影'))).toEqual([])
  expect(await readFile(join(root, '03_Projects/摄影 (2).md'), 'utf8')).toBe('原文件')
})

it('新项目不再创建资料目录，旧资料仍可检索，废弃的新建接口不能写入', async () => {
  const { token } = await (await get()).json()
  const { path, version } = await (await post({ action: 'create', input: { kind: 'projects', title: '旅行' } }, token)).json()
  const m = { action: 'projectDocument', path, version, title: '路线', body: '- [ ] 订房' }
  expect((await post(m, token)).status).toBe(400)
  expect(await readdir(join(root, '03_Projects/旅行'))).not.toContain('资料')
  const old = '03_Projects/旅行/资料/路线.md'
  const raw = '\uFEFF# 旅行计划\r\n- [ ] 订房'
  await mkdir(join(root, '03_Projects/旅行/资料'))
  await writeFile(join(root, old), raw)
  await get()
  expect(await search('订房')).toEqual([old])
  expect((await post(m, token)).status).toBe(400)
  expect(await readdir(join(root, '03_Projects/旅行/资料'))).toEqual(['路线.md'])
  expect(await readFile(join(root, old), 'utf8')).toBe(raw)
  await rename(join(root, path), join(root, '已移走.md'))
  const next: Snapshot = await (await get()).json()
  expect(next.files.filter(f => f.kind === 'projects').map(f => f.path)).toEqual(['已移走.md'])
  expect(await search('订房')).toEqual([old])
})

it('切换项目状态保留原文、注释、BOM 与换行，旧版本、其他文件与异常属性不可直接改状态', async () => {
  await mkdir(join(root, '03_Projects'))
  const path = '03_Projects/原项目.md'
  const raw = '\uFEFF---\r\nname: 自定义\r\nstatus: "active"  # 行内备注\r\n---\r\n# 原项目\r\nstatus: 不改\r\n'
  await writeFile(join(root, path), raw)
  await writeFile(join(root, 'ordinary.md'), '普通笔记')
  const { token, files }: Snapshot = await (await get()).json()
  const version = files.find(f => f.path === path)!.version
  const m = { action: 'projectStatus', path, version, status: 'paused' }
  const next = await (await post(m, token)).json()
  expect(next).toMatchObject({ status: 'paused', raw: raw.replace('"active"', '"paused"') })
  expect((await post({ ...m, status: 'completed' }, token)).status).toBe(409)
  expect((await post({ ...m, status: 'bad', version: next.version }, token)).status).toBe(400)
  const other = files.find(f => f.path === 'ordinary.md')!
  expect((await post({ ...m, path: other.path, version: other.version }, token)).ok).toBe(false)
  for (const text of ['---\nstatus: |-\n  active\n---\n', '---\nstatus: active\nstatus: paused\n---\n', '---\n未结束',
    '---\n  type: project\n  status: active\n---\n', '---\n{type: project, status: active}\n---\n']) {
    await writeFile(join(root, path), text)
    const data: Snapshot = await (await get()).json()
    expect((await post({ ...m, version: data.files.find(f => f.path === path)!.version }, token)).status).toBe(400)
    expect(await readFile(join(root, path), 'utf8')).toBe(text)
  }
  await writeFile(join(root, path), '# 标题\n- [ ] 测试')
  const snapshot: Snapshot = await (await get()).json()
  const added = await (await post({ ...m, version: snapshot.files.find(f => f.path === path)!.version }, token)).json()
  expect(added.raw).toBe('---\nstatus: paused\n---\n# 标题\n- [ ] 测试')
})

const binary = Uint8Array.from([0, 1, 2, 128, 255])
function upload(name: string, token: string, project?: { path: string; version: string }, body: BodyInit = binary) {
  const params = new URLSearchParams({ upload: name })
  if (project) {
    params.set('project', project.path)
    params.set('version', project.version)
  }
  return fetch(origin + '/api/vault?' + params, {
    method: 'POST', headers: { 'Content-Type': 'application/octet-stream', 'X-Space': token, Origin: origin },
    body,
  })
}

function media(id: string, range?: string, download = false) {
  return fetch(origin + '/api/vault?asset=' + encodeURIComponent(id) + (download ? '&download=1' : ''), {
    headers: { 'X-Space': 'vault', ...(range ? { Range: range } : {}) },
  })
}

it('附件只返回全库可见文件的元数据和临时标识，按需读取、分段播放及下载', async () => {
  await mkdir(join(root, '任意目录'))
  await writeFile(join(root, '任意目录/回放 #1.MP4'), binary)
  await writeFile(join(root, '笔记.MD'), '# 日常')
  await writeFile(join(root, '说明.html'), '<script>test</script>')
  const data: Snapshot = await (await get()).json()
  expect(data.files).toHaveLength(1)
  expect(data.attachments).toHaveLength(2)
  const video = data.attachments.find(item => item.path.endsWith('.MP4'))!
  expect(video).toMatchObject({ path: '任意目录/回放 #1.MP4', size: binary.length })
  expect(video.id).toBeTruthy()
  expect(JSON.stringify(data)).not.toContain('<script>')
  expect(JSON.stringify(data.attachments)).not.toContain(data.token)
  const again: Snapshot = await (await get()).json()
  expect(again.attachments.some(f => f.id === video.id)).toBe(true)
  const part = await media(video.id, 'bytes=1-2')
  expect(part.status).toBe(206)
  expect(part.headers.get('content-range')).toBe('bytes 1-2/5')
  expect(part.headers.get('content-type')).toBe('video/mp4')
  expect(new Uint8Array(await part.arrayBuffer())).toEqual(binary.slice(1, 3))
  expect(new Uint8Array(await (await media(video.id, 'bytes=-2')).arrayBuffer())).toEqual(binary.slice(3))
  expect((await media(video.id, 'bytes=80-90')).status).toBe(416)
  const download = await media(video.id, undefined, true)
  expect(download.headers.get('content-disposition')).toContain('attachment;')
  expect(download.headers.get('content-disposition')).toContain(encodeURIComponent('回放 #1.MP4'))
  expect(new Uint8Array(await download.arrayBuffer())).toEqual(binary)
  const html = await media(data.attachments.find(item => item.path.endsWith('html'))!.id)
  expect(html.headers.get('content-type')).toBe('application/octet-stream')
  expect(html.headers.get('content-disposition')).toContain('attachment;')
  expect(html.headers.get('x-content-type-options')).toBe('nosniff')
  await writeFile(join(root, video.path), '已换文件')
  expect((await media(video.id)).status).toBe(409)
  await get()
  expect((await media(video.id)).ok).toBe(false)
})

it('公共附件与项目附件写入各自目录，保留同名文件，拒绝无效项目、过期主页及越界文件名', async () => {
  const { token } = await (await get()).json()
  expect((await upload('未授权.txt', 'wrong')).status).toBe(403)
  for (const name of ['a.md', 'A.MD', '../越界.png', '.hidden', 'a\\b.png', 'NUL', 'a.jpg:stream']) {
    expect((await upload(name, token)).ok, name).toBe(false)
  }
  expect((await upload('照片.png', token, { path: '00_Inbox/旅行/项目主页.md', version: 'x' })).ok).toBe(false)
  expect(await readdir(root)).toEqual([])
  const home = await (await post({ action: 'create', input: { kind: 'projects', title: '摄影' } }, token)).json()
  expect((await upload('场景.jpg', token, { ...home, version: 'old' })).status).toBe(409)
  expect((await upload('场景.jpg', token, home)).ok).toBe(true)
  expect((await upload('场景.jpg', token)).ok).toBe(true)
  expect((await upload('场景.jpg', token)).ok).toBe(true)
  const next: Snapshot = await (await get()).json()
  const paths = next.attachments.map(item => item.path)
  expect(paths.sort()).toEqual(['_Attachments/场景.jpg', '_Attachments/场景 (2).jpg', '03_Projects/摄影/附件/场景.jpg'].sort())
  for (const path of paths) expect(new Uint8Array(await readFile(join(root, path)))).toEqual(binary)
  expect(next.files.map(f => f.path).sort()).toEqual([home.path, '03_Projects/摄影/项目进度.md'].sort())
  expect(Object.values(next.activity!).flat().sort()).toEqual([home.path, '03_Projects/摄影/项目进度.md'].sort())
})

it.each(['sqlite', 'files'])('%s 下项目 Markdown 附件原样下载、可搜索，属性和清单不改变项目任务', async mode => {
  if (mode === 'files') await writeFile(join(tmp, 'indexes'), '禁用索引')
  const { token } = await (await get()).json()
  const home = await (await post({ action: 'create', input: { kind: 'projects', title: '摄影' } }, token)).json()
  const raw = '\uFEFF---\r\ntype: project\r\nstatus: completed\r\npinned: true\r\n---\r\n# 摄像手册\r\n- [ ] 检查光圈\r\n'
  const path = '03_Projects/摄影/附件/项目主页.MD'
  const result = await upload('项目主页.MD', token, home, raw)
  expect(result.status).toBe(200)
  expect(await result.json()).toEqual({ path })
  const snapshot: Snapshot = await (await get()).json()
  expect(snapshot.index).toBe(mode)
  const note = snapshot.files.find(f => f.path === path)!
  expect(note).toMatchObject({ raw, kind: 'notes', tasks: [] })
  expect(note.status).toBeUndefined()
  expect(note.pinned).toBeFalsy()
  expect(snapshot.attachments).toMatchObject([{ path, size: Buffer.byteLength(raw) }])
  const attachment = snapshot.attachments[0]
  expect(assetKind(attachment.path)).toBe('document')
  const download = await media(attachment.id)
  expect(download.headers.get('content-disposition')).toContain('attachment;')
  expect(Buffer.from(await download.arrayBuffer())).toEqual(Buffer.from(raw))
  expect(await search('检查光圈')).toEqual([path])
  for (const op of [{ action: 'toggle', line: 7, done: true }, { action: 'append', title: '任务' }]) {
    expect((await post({ ...op, path, version: note.version }, token)).status).toBe(400)
  }
  expect(await readFile(join(root, path), 'utf8')).toBe(raw)
  expect(await readFile(join(root, home.path), 'utf8')).toBe(home.raw)
})

it('Markdown 附件拒绝空字符、非 UTF-8、过大内容和不安全文件名，不留下暂存文件', async () => {
  const { token } = await (await get()).json()
  const home = await (await post({ action: 'create', input: { kind: 'projects', title: '摄影' } }, token)).json()
  for (const body of ['正文\0', Uint8Array.from([0xff, 0xfe]), 'a'.repeat(4 * 1024 * 1024 + 1)]) {
    expect((await upload('错误.md', token, home, body)).status).toBe(400)
  }
  for (const name of ['../越界.md', 'a\\b.md', '.hidden.md', 'NUL.md', 'a.md:stream']) {
    expect((await upload(name, token, home, '正常内容')).status).toBe(400)
  }
  expect(await readdir(join(root, '03_Projects/摄影/附件'))).toEqual([])
})

it('资产库编辑 Markdown 附件时复核项目主页的只读、关闭和移走状态', async () => {
  const { token } = await (await get()).json()
  const home = await (await post({ action: 'create', input: { kind: 'projects', title: '摄影' } }, token)).json()
  const { path } = await (await upload('手册.md', token, home, '原始内容')).json()
  const snapshot: Snapshot = await (await get()).json()
  const { version } = snapshot.files.find(f => f.path === path)!
  const save = () => post({ action: 'save', path, version, raw: '编辑内容' }, token)
  const source = join(root, home.path)
  await chmod(source, 0o444)
  try {
    expect((await save()).ok).toBe(false)
  } finally {
    await chmod(source, 0o644)
  }
  await writeFile(source, home.raw.replace('status: active', 'status: completed'))
  expect((await save()).ok).toBe(false)
  await rename(source, join(root, '已移走.md'))
  expect((await save()).ok).toBe(false)
  expect(await readFile(join(root, path), 'utf8')).toBe('原始内容')
  await writeFile(source, home.raw)
  expect((await save()).ok).toBe(true)
  expect(await readFile(join(root, path), 'utf8')).toBe('编辑内容')
})

it('附件跳过隐藏项和链接，拒绝替换后的链接以及非本机请求', async () => {
  await mkdir(join(root, '.obsidian'))
  await writeFile(join(root, '.obsidian/config.json'), '隐私')
  await writeFile(join(root, 'a.svg'), '<svg/>')
  const outside = join(tmp, 'outside')
  await mkdir(outside)
  await writeFile(join(outside, 'test.png'), '库外文件')
  await link(join(outside, 'test.png'), join(root, 'hard.png'))
  await symlink(outside, join(root, '_Attachments'), 'junction')
  const data: Snapshot = await (await get()).json()
  expect(data.attachments.map(item => item.path)).toEqual(['a.svg'])
  const { id } = data.attachments[0]
  expect((await media(id)).headers.get('content-type')).toBe('application/octet-stream')
  expect((await fetch(origin + '/api/vault?asset=' + id)).status).toBe(403)
  expect((await fetch(origin + '/api/vault?asset=' + id, { headers: { 'X-Space': 'vault', Origin: 'https://example.org' } })).status).toBe(403)
  expect((await media('../test.png')).ok).toBe(false)
  expect((await upload('new.jpg', data.token)).ok).toBe(false)
  expect(await readdir(outside)).toEqual(['test.png'])
  await rm(join(root, 'a.svg'))
  await link(join(outside, 'test.png'), join(root, 'a.svg'))
  expect((await media(id)).ok).toBe(false)
})

it('持续运营的工程只记录目标，结束需写原因，恢复后保留历程和未勾选的任务', async () => {
  const { token, today } = await (await get()).json()
  const input = { kind: 'projects', title: '读书社', mode: 'ongoing', body: '保持每月阅读' }
  expect((await post({ action: 'create', input: { ...input, mode: 'other' } }, token)).status).toBe(400)
  const home = await (await post({ action: 'create', input }, token)).json()
  expect(home.raw).toContain('mode: ongoing')
  expect(home.raw).not.toContain('当前重点')
  const path = home.path
  const edit = { action: 'projectInfo', path, version: home.version, mode: 'goal', goal: '完成首期' }
  const edited = await (await post(edit, token)).json()
  expect(edited.raw).toContain('## 项目目标\n\n完成首期')
  expect(edited.raw).toContain('mode: goal')
  expect(edited.raw).not.toContain('当前重点')
  expect((await post(edit, token)).status).toBe(409)
  expect(home.related).toHaveLength(1)
  const task = await (await post({ action: 'projectTree', version: edited.version, path,
    progressVersion: home.related[0].version, op: { kind: 'add', fields: { title: '写计划' } } }, token)).json()
  expect(task.raw).toContain('- [ ] 写计划')
  const stop = { action: 'projectStatus', version: edited.version, path, status: 'stopped' }
  for (const reason of ['', '  ', 23, '多行\n- [ ] 意外任务']) {
    expect((await post({ ...stop, reason }, token)).status).toBe(400)
  }
  const stopped = await (await post({ ...stop, reason: '暂时没有精力' }, token)).json()
  expect(stopped.status).toBe('stopped')
  const history = join(root, '03_Projects/读书社/项目历程', today + '.md')
  expect(stopped.raw).not.toContain('## 项目历程')
  expect(await readFile(history, 'utf8')).toContain(today + ' · 已终止 · 暂时没有精力')
  expect(stopped.tasks).toEqual([])
  expect(await readFile(join(root, task.path), 'utf8')).toBe(task.raw)
  const resumed = await (await post({ ...stop, version: stopped.version, status: 'active' }, token)).json()
  expect(await readFile(history, 'utf8')).toContain(today + ' · 进行中')
  expect(await readFile(history, 'utf8')).toContain('已终止 · 暂时没有精力')
  expect(resumed.tasks).toEqual([])
  expect(await readFile(join(root, task.path), 'utf8')).toBe(task.raw)
  const complete = { ...stop, version: resumed.version, status: 'completed' }
  expect((await post(complete, token)).status).toBe(400)
  const final = await (await post({ ...complete, reason: '首期已发出' }, token)).json()
  expect(await readFile(history, 'utf8')).toContain('已完成 · 首期已发出')
  expect(final.raw).not.toContain('## 任务')
  expect(await readFile(join(root, task.path), 'utf8')).toBe(task.raw)
  expect(await readFile(join(root, path), 'utf8')).toBe(final.raw)
})

it('编辑项目概览保留自定义段落与 CRLF，无法辨认的重复标题不覆盖', async () => {
  const path = '03_Projects/手工/项目主页.md'
  await mkdir(join(root, '03_Projects/手工'), { recursive: true })
  const raw = '\uFEFF---\r\ntype: project\r\nfoo: keep\r\n---\r\n# 手工\r\n\r\n## 项目目标\r\n旧内容\r\n\r\n## 其他\r\n自定义段落\r\n\r\n## 任务\r\n- [ ] 原任务\r\n'
  await writeFile(join(root, path), raw)
  const { token, files } = await (await get()).json()
  const input = { action: 'projectInfo', path, version: files[0].version, mode: 'ongoing', goal: '第一行\n第二行' }
  const saved = await (await post(input, token)).json()
  expect(saved.raw.startsWith('\uFEFF---\r\n')).toBe(true)
  expect(saved.raw).toContain('foo: keep')
  expect(saved.raw).toContain('第一行\r\n第二行')
  expect(saved.raw).toContain('## 其他\r\n自定义段落')
  expect(saved.raw).toContain('## 任务\r\n- [ ] 原任务\r\n')
  for (const text of [raw + '\r\n## 项目目标\r\n其他内容', raw.replace('旧内容', '- [ ] 重要任务')]) {
    await writeFile(join(root, path), text)
    const data: Snapshot = await (await get()).json()
    expect((await post({ ...input, version: data.files[0].version }, token)).status).toBe(400)
    expect(await readFile(join(root, path), 'utf8')).toBe(text)
  }
})

it('按选中日期写日记，拒绝伪造日期，重复写入不覆盖或生成副本', async () => {
  const { token } = await (await get()).json()
  const create = (day: unknown) => post({ action: 'create', input: { kind: 'daily', title: '', day } }, token)
  for (const day of [null, 1, '2025-02-29', '../../2024-03-01', '', '2026-13-01']) {
    expect((await create(day)).status).toBe(400)
  }
  const entry = await (await create('2024-02-29')).json()
  expect(entry.path).toBe('01_Daily/2024/02/2024-02-29.md')
  expect(entry.raw).toContain('# 2024-02-29')
  await writeFile(join(root, entry.path), '独立的日记')
  expect((await (await create('2024-02-29')).json()).raw).toBe('独立的日记')
  expect(await readdir(join(root, '01_Daily/2024/02'))).toEqual(['2024-02-29.md'])
})

it('旧文件夹项目并发首次写入只创建一份进度，保留原主页的任务、后续章节和换行', async () => {
  const path = '03_Projects/手工/项目主页.md'
  await mkdir(join(root, '03_Projects/手工'), { recursive: true })
  const start = '\uFEFF---\r\ntype: project\r\nstatus: active\r\n---\r\n# 手工\r\n\r\n## 任务\r\n\r\n- [ ] 原任务\r\n'
  const end = '\r\n## 参考\r\n\r\n- [ ] 保留位置\r\n手写尾注'
  await writeFile(join(root, path), start + end)
  const { token, files } = await (await get()).json()
  const input = { action: 'projectTree', path, version: files[0].version, progressVersion: null,
    op: { kind: 'add', fields: { title: '清点素材' } } }
  const results = await Promise.all([post(input, token), post(input, token)])
  expect(results.map(r => r.status).sort()).toEqual([200, 409])
  const task = await results.find(r => r.ok)!.json()
  expect(task.path).toBe('03_Projects/手工/项目进度.md')
  expect(task.raw).toContain('- [ ] 清点素材')
  expect(await readFile(join(root, path), 'utf8')).toBe(start + end)
  await writeFile(join(root, path), start + end + '\r\n## 任务\r\n')
  expect((await post({ ...input, progressVersion: task.version }, token)).status).toBe(409)
  expect(await readFile(join(root, task.path), 'utf8')).toBe(task.raw)
  expect(await readFile(join(root, path), 'utf8')).toBe(start + end + '\r\n## 任务\r\n')
})

it('编辑项目类型不重排手写目标，不改动其他 YAML、空白和任务', async () => {
  const path = '03_Projects/手工/项目主页.md'
  await mkdir(join(root, '03_Projects/手工'), { recursive: true })
  const goal = '  保留缩进  \n\n<!-- 只给自己看的说明 -->\n- [ ] 重点事项'
  const raw = '---\ntype: project\nmode: "goal" # 计划\n---\n# 手工\n\n## 项目目标\n' + goal
    + '\n\n\n## 当前重点\n\n旧重点\n\n## 任务\n'
  await writeFile(join(root, path), raw)
  const { token, files } = await (await get()).json()
  const data = { action: 'projectInfo', path, version: files[0].version, mode: 'ongoing', goal }
  expect((await post(data, token)).status).toBe(200)
  expect(await readFile(join(root, path), 'utf8')).toBe(raw.replace('"goal"', '"ongoing"'))
})

it('TODO 可指定计划日期并写入原日记，非法日期拒绝写入', async () => {
  const { token } = await (await get()).json()
  const create = { action: 'create', input: { kind: 'tasks', title: '整理', day: '2024-02-29' } }
  const note = await (await post(create, token)).json()
  expect(note.tasks).toMatchObject([{ label: '整理', date: '2024-02-29' }])
  const daily = await (await post({ action: 'create', input: { kind: 'daily', title: '', day: '2024-02-28' } }, token)).json()
  const append = { action: 'append', path: daily.path, version: daily.version, title: '旅行', day: '2024-03-01' }
  for (const day of ['2025-02-29', '2024-13-01', '不是日期', null, 2]) {
    expect((await post({ ...create, input: { ...create.input, day } }, token)).status).toBe(400)
    expect((await post({ ...append, day }, token)).status).toBe(400)
  }
  const saved = await (await post(append, token)).json()
  expect(saved.tasks).toMatchObject([{ label: '旅行', date: '2024-03-01' }])
  expect(saved.raw).toBe(daily.raw + '\n## TODO\n- [ ] 旅行 📅 2024-03-01\n')
})

it('普通任务接口拒绝项目主页、旧任务、进度文件、项目内日记、散篇项目以及已移走主页的项目', async () => {
  const dir = '03_Projects/摄影'
  await mkdir(join(root, dir, 'TODO'), { recursive: true })
  await mkdir(join(root, dir, '资料'))
  await mkdir(join(root, '03_Projects/遗留'))
  const original = '---\ntype: daily\n---\n- [ ] 检查相机\n'
  for (const path of ['项目主页.md', '项目进度.md', 'TODO/2026-12-26.md', '资料/2026-12-26.md']) {
    await writeFile(join(root, dir, path), original)
  }
  await writeFile(join(root, '03_Projects/遗留/手稿.md'), original)
  await writeFile(join(root, '03_Projects/单篇.md'), '# 项目\n- [ ] 旧任务')
  await writeFile(join(root, '移出的主页.md'), '---\ntype: project\n---\n- [ ] 旧任务')
  const { files, token }: Snapshot = await (await get()).json()
  expect(files).toHaveLength(7)
  for (const { path, version, raw, tasks } of files) {
    const line = tasks[0].line
    for (const op of [{ action: 'toggle', line, done: true }, { action: 'move', line, state: 'doing' },
      { action: 'append', title: '交稿' }, { action: 'deleteTask', line }]) {
      expect((await post({ path, version, ...op }, token)).status).toBe(400)
    }
    expect(await readFile(join(root, path), 'utf8')).toBe(raw)
  }
  expect(await readdir(join(root, dir, 'TODO'))).toEqual(['2026-12-26.md'])
})

it('概览支持只改一项，未选中的自定义属性、多行重点、手写章节保持字节一致', async () => {
  const path = '03_Projects/手工/项目主页.md'
  await mkdir(join(root, '03_Projects/手工'), { recursive: true })
  for (const mode of ['mode: custom # 手工\n', '']) {
    const raw = '---\ntype: project\n' + mode + '---\n# 手工\n## 项目目标\n\n旧目标\n\n## 当前重点\n\n第一行\n第二行\n'
    await writeFile(join(root, path), raw)
    const { files, token }: Snapshot = await (await get()).json()
    const edit = { action: 'projectInfo', path, version: files[0].version, goal: '新目标' }
    expect((await post(edit, token)).status).toBe(200)
    expect(await readFile(join(root, path), 'utf8')).toBe(raw.replace('旧目标', '新目标'))
  }
})

it('按原文位置更新里程碑与进展，保留混合换行和多行重点，拒绝旧版本与已结束项目的推进', async () => {
  const path = '03_Projects/摄影/项目主页.md'
  const raw = '---\r\nstatus: active\r\n---\r\n# 摄影\r\n## 当前重点\r\n初步整理\r\n<!-- 手写 -->\r\n\r\n'
    + '## 里程碑\r\n- 待达成 · 未定 · 样片\r\n\r\n## 任务\n- [ ] 调色\n'
  await mkdir(join(root, '03_Projects/摄影'), { recursive: true })
  await writeFile(join(root, path), raw)
  const { files, token, today }: Snapshot = await (await get()).json()
  const update = { action: 'milestone', path, version: files[0].version, index: 0,
    milestone: { name: '选样片', date: '', done: false } }
  const saved = await post(update, token)
  expect(saved.status).toBe(200)
  const renamed = await saved.json()
  expect(renamed.raw).toBe(raw.replace('· 样片', '· 选样片'))
  expect((await post(update, token)).status).toBe(409)
  const log = { action: 'projectProgress', path, version: renamed.version, message: '完成初选' }
  const res = await post(log, token)
  expect(res.status).toBe(200)
  const posted = await res.json()
  expect(posted.raw).toContain(today + ' · 进展 · 完成初选')
  expect(posted.path).toBe('03_Projects/摄影/项目历程/' + today + '.md')
  expect(renamed.raw).toContain('## 当前重点\r\n初步整理\r\n<!-- 手写 -->\r\n')
  expect(renamed.raw.endsWith('## 任务\n- [ ] 调色\n')).toBe(true)
  const closed = await (await post({ action: 'projectStatus', path, version: renamed.version, status: 'completed', reason: '交付' }, token)).json()
  for (const mutation of [log, update]) {
    expect((await post({ ...mutation, version: closed.version }, token)).ok).toBe(false)
  }
  expect(await readFile(join(root, path), 'utf8')).toBe(closed.raw)
})

function todayPath(today: string) {
  return '01_Daily/' + today.slice(0, 7).replace('-', '/') + '/' + today + '.md'
}

it('并发新建普通任务只创建一篇今日日记，保留计划日期与状态，不写入收件箱', async () => {
  const { token, today }: Snapshot = await (await get()).json()
  const ops = [
    { title: '打包', state: 'doing', day: '2032-03-02' },
    { title: '调研' }, { title: '提交', state: 'done' },
  ]
  const responses = await Promise.all(ops.map(input => post({ action: 'create', input: { kind: 'tasks', ...input } }, token)))
  for (const response of responses) expect(response.status).toBe(200)
  const { files }: Snapshot = await (await get()).json()
  expect(files).toHaveLength(1)
  const [file] = files
  expect(file).toMatchObject({ path: todayPath(today), kind: 'daily', title: today })
  expect(file.tasks).toHaveLength(3)
  expect(file.tasks).toContainEqual(expect.objectContaining({ label: '打包', doing: true, date: '2032-03-02' }))
  expect(file.tasks).toContainEqual(expect.objectContaining({ label: '提交', done: true, date: today }))
  expect(file.raw.match(/^## TODO$/gm)).toHaveLength(1)
  expect(await readdir(root)).toEqual(['01_Daily'])
  expect(await search('打包')).toEqual([file.path])
})

it('普通任务复用唯一的当日日记，只在真实 TODO 区末尾插入，删除也只动任务行', async () => {
  const { token, today }: Snapshot = await (await get()).json()
  const path = '01_Daily/' + today + ' 随笔.md'
  await mkdir(join(root, '01_Daily'))
  const start = '\uFEFF---\r\ntype: daily\r\n---\r\n# 随笔\r\n~~~md\r\n## TODO\r\n~~~\r\n%%\r\n## TODO\r\n%%\r\n\r\n## To Do\r\n- [ ] 保留 ^id\r\n'
  const end = '\r\n## 想法\r\n\r\n- [ ] 原来的任务\r\n保留尾注  '
  const original = start + end
  await writeFile(join(root, path), original)
  const task = await (await post({ action: 'create', input: { kind: 'tasks', title: '约车' } }, token)).json()
  expect(task.path).toBe(path)
  expect(task.raw).toBe(start + '- [ ] 约车 📅 ' + today + '\r\n' + end)
  const remove = { action: 'deleteTask', path, line: task.tasks[1].line, version: task.version }
  expect((await post({ ...remove, line: 6 }, token)).status).toBe(400)
  expect((await post(remove, token)).status).toBe(200)
  expect((await post(remove, token)).status).toBe(409)
  expect(await readFile(join(root, path), 'utf8')).toBe(original)
  expect(await search('约车')).toEqual([])
  expect(await readdir(join(root, '01_Daily'))).toEqual([today + ' 随笔.md'])
})

it('有多篇同日日记时只选标准日记，多处 TODO 或未闭合的代码块不写入', async () => {
  const { token, today }: Snapshot = await (await get()).json()
  const create = { action: 'create', input: { kind: 'tasks', title: '整理' } }
  await mkdir(join(root, '01_Daily'))
  for (const place of ['家', '公司']) await writeFile(join(root, '01_Daily', today + ' ' + place + '.md'), '# ' + place)
  expect((await post(create, token)).status).toBe(409)
  const daily = await (await post({ action: 'create', input: { kind: 'daily', title: '' } }, token)).json()
  for (const raw of ['## TODO\n\n## todo\n', '# 日记\n~~~md\n## TODO', '---\ntype: daily\n']) {
    await writeFile(join(root, daily.path), raw)
    expect((await post(create, token)).status).toBe(400)
    expect(await readFile(join(root, daily.path), 'utf8')).toBe(raw)
  }
  await writeFile(join(root, daily.path), '今天有雨。')
  expect((await post(create, token)).status).toBe(200)
  expect(await readFile(join(root, daily.path), 'utf8')).toBe('今天有雨。\n\n## TODO\n- [ ] 整理 📅 ' + today + '\n')
})

it('项目资料中的 daily 不会接收普通任务，已存在的旧任务仍可单独删除', async () => {
  const { token, today }: Snapshot = await (await get()).json()
  const project = '03_Projects/素材/资料'
  await mkdir(join(root, project), { recursive: true })
  const path = join(root, project, today + '.md')
  const original = '---\ntype: daily\n---\n项目内记录\n'
  await writeFile(path, original)
  const note = await (await post({ action: 'create', input: { kind: 'tasks', title: '邮寄' } }, token)).json()
  expect(note.path).toBe(todayPath(today))
  expect(await readFile(path, 'utf8')).toBe(original)
  const old = '旧记录.md'
  await writeFile(join(root, old), '\uFEFF- [ ] 同名\r\n- [ ] 同名\r\n正文')
  const { files }: Snapshot = await (await get()).json()
  const version = files.find(f => f.path === old)!.version
  const remove = { action: 'deleteTask', path: old, line: 1, version }
  expect((await post(remove, token)).status).toBe(200)
  expect(await readFile(join(root, old), 'utf8')).toBe('\uFEFF- [ ] 同名\r\n正文')
})

async function projectWithProgress(raw = '# 项目进度\n\n- [ ] 初稿\n') {
  const dir = '03_Projects/城市'
  const path = dir + '/项目主页.md'
  const progressPath = dir + '/项目进度.md'
  await mkdir(join(root, dir), { recursive: true })
  await writeFile(join(root, path), '---\nstatus: active\n---\n# 城市\n')
  await writeFile(join(root, progressPath), raw)
  const { files, token }: Snapshot = await (await get()).json()
  const home = files.find(f => f.path === path)!
  const progress = files.find(f => f.path === progressPath)!
  const input = { action: 'projectTree', path, version: home.version, progressVersion: progress.version,
    op: { kind: 'add', fields: { title: '走访' } } }
  return { input, home, progress, token }
}

it('进度覆盖前先备份，按最新版本操作同一份 Markdown，索引立即可查且同名项目隔离', async () => {
  const { input, home, progress, token } = await projectWithProgress('\uFEFF# 项目进度\r\n\r\n手写说明\r\n- [ ] 初稿\r\n')
  const other = await (await post({ action: 'create', input: { kind: 'projects', title: '城市' } }, token)).json()
  const results = await Promise.all([post(input, token), post(input, token)])
  expect(results.map(r => r.status).sort()).toEqual([200, 409])
  const first = await results.find(r => r.ok)!.json()
  expect(first.path).toBe(progress.path)
  expect(first.raw).toContain(progress.raw + '- [ ] 走访\r\n')
  expect(first.version).not.toBe(progress.version)
  expect(await search('走访')).toEqual([progress.path])
  const backups = await readdir(join(tmp, 'backup'))
  expect(backups).toHaveLength(1)
  expect(await readFile(join(tmp, 'backup', backups[0], progress.path), 'utf8')).toBe(progress.raw)
  const toggle = { ...input, progressVersion: first.version, op: { kind: 'toggle', line: 5, done: true } }
  const saved = await (await post(toggle, token)).json()
  expect(saved.raw).toBe(progress.raw + '- [x] 走访\r\n')
  expect(await readFile(join(root, progress.path), 'utf8')).toBe(saved.raw)
  expect(await readFile(join(root, home.path), 'utf8')).toBe(home.raw)
  expect(await readFile(join(root, other.path, '../项目进度.md'), 'utf8')).not.toContain('走访')
  await writeFile(join(root, progress.path), '外部编辑')
  expect((await post({ ...input, progressVersion: saved.version }, token)).status).toBe(409)
  expect(await readFile(join(root, progress.path), 'utf8')).toBe('外部编辑')
  await rm(join(root, progress.path))
  expect((await post({ ...input, progressVersion: saved.version }, token)).status).toBe(409)
  expect(await readdir(join(root, home.path, '..'))).toEqual(['项目主页.md'])
})

it.each(['completed', 'stopped'])('项目 %s 后进度只读，恢复后可继续修改', async status => {
  const { input, home, progress, token } = await projectWithProgress()
  const close = { action: 'projectStatus', path: home.path, version: home.version, status, reason: '交付' }
  const closed = await (await post(close, token)).json()
  expect((await post(input, token)).status).toBe(409)
  expect((await post({ ...input, version: closed.version }, token)).status).toBe(403)
  expect((await post({ action: 'save', path: progress.path, version: progress.version, raw: '修改' }, token)).ok).toBe(false)
  expect(await readFile(join(root, progress.path), 'utf8')).toBe(progress.raw)
  const reopened = await (await post({ ...close, version: closed.version, status: 'active' }, token)).json()
  expect((await post({ ...input, version: reopened.version }, token)).ok).toBe(true)
})

it('项目主页或进度文件只读、进度是硬链接或项目主页移走时禁止改写', async () => {
  const { input, home, progress, token } = await projectWithProgress()
  const file = join(root, progress.path)
  for (const path of [home.path, progress.path]) {
    await chmod(join(root, path), 0o444)
    try {
      expect((await post(input, token)).status).toBe(403)
    } finally {
      await chmod(join(root, path), 0o644)
    }
  }
  const hardLink = join(tmp, '外部副本.md')
  await link(file, hardLink)
  expect((await post(input, token)).status).toBe(403)
  await rm(hardLink)
  await rename(join(root, home.path), join(root, '移走.md'))
  expect((await post(input, token)).status).toBe(409)
  expect((await post({ action: 'save', path: progress.path, version: progress.version, raw: '修改' }, token)).ok).toBe(false)
  expect(await readFile(file, 'utf8')).toBe(progress.raw)
})

it('进度只接受标准项目主页、明确的版本和有效操作，不写入日记或其他路径', async () => {
  const { input, home, progress, token } = await projectWithProgress()
  for (const path of [progress.path, '03_Projects/单篇.md', '03_Projects/城市/资料/项目主页.md', '普通/项目主页.md']) {
    if (path !== progress.path) {
      await mkdir(join(root, path, '..'), { recursive: true })
      await writeFile(join(root, path), home.raw)
    }
    const version = path === progress.path ? progress.version : home.version
    expect((await post({ ...input, path, version, progressVersion: null }, token)).status).toBe(400)
  }
  for (const op of [null, undefined, { kind: 'bogus' }, { kind: 'add', fields: { title: '标题\n- [x] 意外任务' } }]) {
    expect((await post({ ...input, op }, token)).status).toBe(400)
  }
  for (const progressVersion of [42, undefined]) {
    expect((await post({ ...input, progressVersion }, token)).status).toBe(400)
  }
  expect(await readFile(join(root, progress.path), 'utf8')).toBe(progress.raw)
  expect(await readdir(join(root, '普通'))).toEqual(['项目主页.md'])
  expect(await readdir(root)).not.toContain('01_Daily')
})

it('旧 TODO 保留日期和原文，只能显式导入进度，旧改期接口不可用', async () => {
  const dir = '03_Projects/样片'
  const path = dir + '/TODO/TODO.md'
  await mkdir(join(root, dir, 'TODO'), { recursive: true })
  const raw = '\uFEFF# TODO\r\n\r\n## 2026-12-28\r\n- [ ] 现场 ^space-012345abcdef\r\n- [x] 调整 📅 2026-12-30\r\n\r\n## 备注\r\n原文'
  await writeFile(join(root, path), raw)
  await writeFile(join(root, dir, '项目主页.md'), '# 样片')
  const { files, token }: Snapshot = await (await get()).json()
  const todo = files.find(f => f.path === path)!
  expect(todo.tasks.map(t => t.date)).toEqual(['2026-12-28', '2026-12-30'])
  const home = files.find(f => f.path.endsWith('/项目主页.md'))!
  expect(await readdir(join(root, dir))).not.toContain('项目进度.md')
  const old = { action: 'editProjectTask', path, version: todo.version, line: 4, title: '修改', day: null, state: 'doing' }
  expect((await post(old, token)).status).toBe(400)
  const input = { action: 'importProjectTasks', path: home.path, version: home.version, progressVersion: null,
    sources: [{ path, version: todo.version }] }
  const forged = { ...input, action: 'projectTree', op: { kind: 'import', items: [{ title: '伪造任务', done: true }] } }
  expect((await post(forged, token)).status).toBe(400)
  const saved = await (await post(input, token)).json()
  expect(saved.path).toBe(dir + '/项目进度.md')
  expect(saved.raw).toContain('- [ ] 现场 📅 2026-12-28')
  expect(saved.raw).toContain('- [x] 调整 📅 2026-12-30')
  expect(await readFile(join(root, path), 'utf8')).toBe(raw)
  expect(await readdir(join(root, dir, 'TODO'))).toEqual(['TODO.md'])
})

async function legacyProject() {
  const dir = '03_Projects/旅行'
  const path = dir + '/项目主页.md'
  const todo = dir + '/TODO/2027-01-23.md'
  await mkdir(join(root, dir, 'TODO'), { recursive: true })
  await writeFile(join(root, path), '# 旅行\n- [ ] 预算\n')
  await writeFile(join(root, todo), '- [ ] 行程\n  - [x] 查地图\n  - [ ] 订票\n')
  await writeFile(join(root, dir, 'TODO/未排期.md'), '留空')
  await writeFile(join(root, dir, 'TODO/资料.md'), '- [ ] 不应导入')
  const { files, token }: Snapshot = await (await get()).json()
  const sources = [path, todo].map(path => ({ path, version: files.find(f => f.path === path)!.version }))
  const input = { action: 'importProjectTasks', path, version: sources[0].version, progressVersion: null, sources }
  return { input, token, dir, todo }
}

it('导入读取当前项目主页和只读历史任务的原件，不采纳请求内自填的任务', async () => {
  const { input, token, dir, todo } = await legacyProject()
  const source = join(root, todo)
  const raw = await readFile(source, 'utf8')
  await chmod(source, 0o444)
  try {
    const res = await post({ ...input, items: [{ title: '伪造任务', done: true }] }, token)
    expect(res.status).toBe(200)
    const progress = await res.json()
    expect(progress.path).toBe(dir + '/项目进度.md')
    expect(progress.raw).toContain('- [ ] 预算')
    expect(progress.raw).toContain('- [ ] 行程 📅 2027-01-23\n  - [x] 查地图 📅 2027-01-23\n  - [ ] 订票 📅 2027-01-23')
    expect(progress.raw).not.toMatch(/伪造任务|不应导入/)
    expect(await readFile(source, 'utf8')).toBe(raw)
    expect((await post(input, token)).status).toBe(409)
    expect((await post({ ...input, progressVersion: progress.version }, token)).status).toBe(400)
  } finally {
    await chmod(source, 0o644)
  }
})

it('导入前旧任务改动、移走或出现新任务均需刷新，不创建进度或补建旧目录', async () => {
  const { input, token, dir, todo } = await legacyProject()
  const file = join(root, todo)
  const raw = await readFile(file, 'utf8')
  await writeFile(file, '- [ ] 外部更新')
  expect((await post(input, token)).status).toBe(409)
  await writeFile(file, raw)
  await writeFile(join(root, dir, 'TODO/未排期.md'), '- [ ] 新事项')
  expect((await post(input, token)).status).toBe(409)
  await rename(join(root, dir, 'TODO'), join(root, '已移走'))
  expect((await post(input, token)).status).toBe(409)
  expect(await readdir(join(root, dir))).toEqual(['项目主页.md'])
})

it('只有主页任务时可导入已有空进度文件，保留手写说明，主页和进度均受版本保护', async () => {
  const { input, token, dir } = await legacyProject()
  await rename(join(root, dir, 'TODO'), join(root, '已移走'))
  const path = dir + '/项目进度.md'
  const raw = '# 项目进度\n\n手写说明\n'
  await writeFile(join(root, path), raw)
  const { files }: Snapshot = await (await get()).json()
  const progressVersion = files.find(f => f.path === path)!.version
  const request = { ...input, progressVersion, sources: [input.sources[0]] }
  expect((await post({ ...request, progressVersion: null }, token)).status).toBe(409)
  expect((await post({ ...request, version: '旧版' }, token)).status).toBe(409)
  expect(await readFile(join(root, path), 'utf8')).toBe(raw)
  const res = await post(request, token)
  expect(res.status).toBe(200)
  expect((await res.json()).raw).toBe(raw + '- [ ] 预算\n')
  expect(await readdir(join(root, dir))).not.toContain('TODO')
})

it('导入拒绝缺漏来源、重复来源、非标准路径及其他项目的记录', async () => {
  const { input, token, dir } = await legacyProject()
  const [home, task] = input.sources
  for (const sources of [[home], [task]]) {
    expect((await post({ ...input, sources }, token)).status).toBe(409)
  }
  for (const sources of [null, undefined, [], [null], [home, { path: task.path }], [home, task, task]]) {
    expect((await post({ ...input, sources }, token)).status).toBe(400)
  }
  for (const path of ['03_Projects/同名/TODO/2027-01-23.md', dir + '/TODO/../项目主页.md',
    dir + '/TODO/资料.md', dir + '/里程碑/发布.md', dir + '/附件/TODO.md', dir + '/项目进度.md']) {
    expect((await post({ ...input, sources: [home, { ...task, path }] }, token)).status).toBe(400)
  }
  expect(await readdir(join(root, dir))).not.toContain('项目进度.md')
})

it('历史目录为联接时不读取或导入库外任务', async () => {
  const { input, token, dir } = await legacyProject()
  const folder = join(root, dir, 'TODO')
  const outside = join(tmp, '已移走')
  await rename(folder, outside)
  await symlink(outside, folder, 'junction')
  expect((await post(input, token)).status).toBe(403)
  expect(await readdir(join(root, dir))).not.toContain('项目进度.md')
})

it('里程碑一项一份，重名不覆盖，改名改期保留正文和位置，状态变化和进展写入当天历程', async () => {
  const { token, today } = await (await get()).json()
  const home = await (await post({ action: 'create', input: { kind: 'projects', title: '活动' } }, token)).json()
  const base = '03_Projects/活动/'
  const path = base + '里程碑/发布.md'
  const create = { action: 'milestone', path: home.path, version: home.version, milestone: { name: '发布', date: '2027-03-11', done: false } }
  const first = await (await post(create, token)).json()
  expect(first).toMatchObject({ path, title: '发布', status: 'pending' })
  expect(first.raw).toContain('due: 2027-03-11')
  expect((await (await post(create, token)).json()).path).toBe(base + '里程碑/发布 (2).md')
  const raw = first.raw + '\n任意手写的补充内容\n'
  await writeFile(join(root, path), raw)
  const edit = { ...create, record: { path, version: first.version }, milestone: { name: '正式发布', date: '', done: true } }
  expect((await post(edit, token)).status).toBe(409)
  const next: Snapshot = await (await get()).json()
  const version = next.files.find(file => file.path === path)!.version
  for (const invalid of [home.path, base + '资料/发布.md', base + '里程碑/../项目主页.md', '03_Projects/另一个/里程碑/发布.md']) {
    expect((await post({ ...edit, record: { path: invalid, version } }, token)).ok).toBe(false)
  }
  const done = await (await post({ ...edit, record: { path, version } }, token)).json()
  expect(done).toMatchObject({ path, title: '正式发布', status: 'done' })
  expect(done.raw).toContain('due: null')
  expect(done.raw).toContain('任意手写的补充内容')
  expect(done.related[0].path).toBe(base + '项目历程/' + today + '.md')
  expect(done.related[0].raw).toContain('达成里程碑 · 正式发布 [里程碑原文](<../里程碑/发布.md>)')
  expect((await post({ ...create, record: { path, version: done.version } }, token)).ok).toBe(true)
  const log = { action: 'projectProgress', path: home.path, version: home.version, message: '安排复测' }
  await Promise.all([post(log, token), post({ ...log, message: '第二轮' }, token)])
  const events = await readFile(join(root, done.related[0].path), 'utf8')
  for (const text of ['达成里程碑 · 正式发布', '恢复里程碑 · 发布', '进展 · 安排复测', '进展 · 第二轮']) expect(events).toContain(text)
  expect(await readFile(join(root, home.path), 'utf8')).toBe(home.raw)
  expect(await readdir(join(root, base, '项目历程'))).toEqual([today + '.md'])
})
