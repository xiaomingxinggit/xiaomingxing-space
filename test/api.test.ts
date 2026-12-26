import { createServer } from 'node:http'
import { link, mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile, rename, utimes } from 'node:fs/promises'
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
  expect(await search('选照片')).toEqual(['03_Projects/摄影/项目主页.md'])
  const filename = (await readdir(join(tmp, 'indexes'))).find(file => file.endsWith('.sqlite'))!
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

it('项目和收件箱支持直接建卡，卡片状态来自 Markdown', async () => {
  const { token } = await (await get()).json()
  const input = { kind: 'tasks', title: '准备', state: 'review' }
  expect((await post({ action: 'create', input }, token)).status).toBe(400)
  const task = await (await post({ action: 'create', input: { ...input, state: 'doing' } }, token)).json()
  expect(task.tasks[0].doing).toBe(true)
  const project = await (await post({ action: 'create', input: { kind: 'projects', title: '直播' } }, token)).json()
  const add = { action: 'append', path: project.path, version: project.version, title: '收音' }
  expect((await post({ ...add, state: 'unknown' }, token)).status).toBe(400)
  const note = await (await post({ ...add, state: 'done' }, token)).json()
  expect(note.tasks[0]).toMatchObject({ label: '收音', done: true })
  expect(await readFile(join(root, project.path), 'utf8')).toContain('- [x] 收音')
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
    expect((await readdir(join(root, n.path, '..'))).sort()).toEqual(['资料', '附件', '项目主页.md'].sort())
  }
  expect(await readdir(join(root, '03_Projects/摄影'))).toEqual([])
  expect(await readFile(join(root, '03_Projects/摄影 (2).md'), 'utf8')).toBe('原文件')
})

it('资料只能写入有效项目的资料目录，过期、伪造路径或项目被移动时拒绝写入', async () => {
  const { token } = await (await get()).json()
  const { path, version } = await (await post({ action: 'create', input: { kind: 'projects', title: '旅行' } }, token)).json()
  const m = { action: 'projectDocument', path, version, title: '路线', body: '- [ ] 订房' }
  expect((await post({ ...m, version: 'old' }, token)).status).toBe(409)
  expect((await post({ ...m, path: '00_Inbox/旅行/项目主页.md' }, token)).ok).toBe(false)
  const note = await (await post(m, token)).json()
  expect(note).toMatchObject({ path: '03_Projects/旅行/资料/路线.md', kind: 'notes', tasks: [{ label: '订房' }] })
  expect((await (await post(m, token)).json()).path).toBe('03_Projects/旅行/资料/路线 (2).md')
  await rename(join(root, path), join(root, '已移走.md'))
  expect((await post(m, token)).status).toBe(409)
  const next: Snapshot = await (await get()).json()
  expect(next.files.filter(f => f.kind === 'projects').map(f => f.path)).toEqual(['已移走.md'])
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
function upload(name: string, token: string, project?: { path: string; version: string }) {
  const params = new URLSearchParams({ upload: name })
  if (project) {
    params.set('project', project.path)
    params.set('version', project.version)
  }
  return fetch(origin + '/api/vault?' + params, {
    method: 'POST', headers: { 'Content-Type': 'application/octet-stream', 'X-Space': token, Origin: origin },
    body: binary,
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
  expect(next.files.length).toBe(1)
  expect(Object.values(next.activity!).flat()).toEqual([home.path])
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
  const task = await (await post({ action: 'append', version: edited.version, path, title: '写计划' }, token)).json()
  expect(task.raw).toContain('写计划 📅 ' + today + '\n')
  const stop = { action: 'projectStatus', version: task.version, path, status: 'stopped' }
  for (const reason of ['', '  ', 23, '多行\n- [ ] 意外任务']) {
    expect((await post({ ...stop, reason }, token)).status).toBe(400)
  }
  const stopped = await (await post({ ...stop, reason: '暂时没有精力' }, token)).json()
  expect(stopped.status).toBe('stopped')
  expect(stopped.raw).toContain(today + ' · 已终止 · 暂时没有精力')
  expect(stopped.tasks).toMatchObject([{ label: '写计划', done: false }])
  const resumed = await (await post({ ...stop, version: stopped.version, status: 'active' }, token)).json()
  expect(resumed.raw).toContain(today + ' · 进行中')
  expect(resumed.raw).toContain('已终止 · 暂时没有精力')
  expect(resumed.tasks).toMatchObject([{ label: '写计划', done: false }])
  const complete = { ...stop, version: resumed.version, status: 'completed' }
  expect((await post(complete, token)).status).toBe(400)
  const final = await (await post({ ...complete, reason: '首期已发出' }, token)).json()
  expect(final.raw).toContain('已完成 · 首期已发出')
  expect(final.raw).toContain('## 任务\n- [ ] 写计划')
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

it('项目新增 TODO 写进任务一节，手写的后续章节、空行和换行符保持原样', async () => {
  const path = '03_Projects/手工/项目主页.md'
  await mkdir(join(root, '03_Projects/手工'), { recursive: true })
  const start = '\uFEFF---\r\ntype: project\r\nstatus: active\r\n---\r\n# 手工\r\n\r\n## 任务\r\n\r\n- [ ] 原任务\r\n'
  const end = '\r\n## 参考\r\n\r\n- [ ] 保留位置\r\n手写尾注'
  await writeFile(join(root, path), start + end)
  const { token, files, today } = await (await get()).json()
  const input = { action: 'append', path, version: files[0].version, title: '清点素材', state: 'doing' }
  const res = await post(input, token)
  expect(res.status).toBe(200)
  expect(await readFile(join(root, path), 'utf8')).toBe(start + '- [ ] 清点素材 #看板/进行中 📅 ' + today + '\r\n' + end)
  await writeFile(join(root, path), start + end + '\r\n## 任务\r\n')
  const snapshot = await (await get()).json()
  expect((await post({ ...input, version: snapshot.files[0].version }, token)).status).toBe(400)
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
  expect(saved.raw).toBe(daily.raw + '- [ ] 旅行 📅 2024-03-01\n')
})

it('另一窗口结束项目后不能再从旧 TODO 改动原资料或日记上的任务，恢复后可操作', async () => {
  const dir = '03_Projects/摄影'
  const path = dir + '/资料/2026-12-26.md'
  const home = dir + '/项目主页.md'
  const original = '---\ntype: daily\n---\n- [ ] 检查相机\n'
  await mkdir(join(root, dir, '资料'), { recursive: true })
  await writeFile(join(root, home), '---\nstatus: active\n---\n# 摄影\n- [ ] 初稿')
  await writeFile(join(root, path), original)
  const { files, token }: Snapshot = await (await get()).json()
  const target = { path, version: files.find(f => f.path === path)!.version }
  const close = { action: 'projectStatus', path: home, version: files.find(f => f.path === home)!.version, status: 'stopped', reason: '暂停计划' }
  const stopped = await (await post(close, token)).json()
  for (const op of [{ action: 'toggle', line: 4, done: true }, { action: 'move', line: 4, state: 'doing' }, { action: 'append', title: '交稿' }]) {
    const res = await post({ ...target, ...op }, token)
    expect(res.ok).toBe(false)
    expect(await res.text()).toContain('项目已结束')
    expect(await readFile(join(root, path), 'utf8')).toBe(original)
  }
  expect((await post({ action: 'toggle', path: home, version: stopped.version, line: 5, done: true }, token)).ok).toBe(false)
  expect((await post({ ...close, version: stopped.version, status: 'active', reason: '' }, token)).ok).toBe(true)
  expect((await post({ ...target, action: 'toggle', line: 4, done: true }, token)).ok).toBe(true)
  expect(await readFile(join(root, path), 'utf8')).toBe(original.replace('[ ]', '[x]'))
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
  expect(posted.raw).toContain('## 当前重点\r\n初步整理\r\n<!-- 手写 -->\r\n')
  expect(posted.raw.endsWith('## 任务\n- [ ] 调色\n')).toBe(true)
  const closed = await (await post({ action: 'projectStatus', path, version: posted.version, status: 'completed', reason: '交付' }, token)).json()
  for (const mutation of [log, update]) {
    expect((await post({ ...mutation, version: closed.version }, token)).ok).toBe(false)
  }
  expect(await readFile(join(root, path), 'utf8')).toBe(closed.raw)
})
