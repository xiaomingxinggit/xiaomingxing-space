import {
  chmod, link, mkdir, mkdtemp, readFile, readdir, rename, rm, symlink, writeFile,
} from 'node:fs/promises'
import { writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { gunzipSync } from 'node:zlib'
import { Readable } from 'node:stream'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { VaultStorage } from '../server/storage'

vi.mock('node:fs/promises', async importOriginal => {
  const fs = await importOriginal<typeof import('node:fs/promises')>()
  return { ...fs, rename: vi.fn(fs.rename), readFile: vi.fn(fs.readFile) }
})

let temp: string, vault: string, backups: string, storage: VaultStorage
const original = '\uFEFF---\r\nfoo: 未知\r\n---\r\n  - [ ] 读书  '

beforeEach(async () => {
  temp = await mkdtemp(join(tmpdir(), 'space-storage-'))
  vault = join(temp, 'Vault')
  backups = join(temp, 'backups')
  await mkdir(vault)
  storage = new VaultStorage(vault, backups, '03_Projects')
})

afterEach(async () => {
  await rm(temp, { recursive: true, force: true })
})

it('只读扫描可见的 UTF-8 Markdown，保留 BOM、换行和相对路径', async () => {
  for (const dir of ['笔记', '.obsidian', '.git', '.trash', '$RECYCLE.BIN', '回收站']) {
    await mkdir(join(vault, dir))
    await writeFile(join(vault, dir, '一.MD'), original)
  }
  await writeFile(join(vault, '.private.md'), '私密')
  await writeFile(join(vault, '附件.pdf'), '附件')
  await writeFile(join(vault, '乱码.md'), Buffer.from([0xff, 0xfe, 0, 1]))
  const before = await readdir(temp, { recursive: true })
  const { files, directories, warnings, readOnly, attachments } = await storage.scan()
  expect(attachments).toMatchObject([{ path: '附件.pdf', size: 6 }])
  expect(files).toMatchObject([{ path: '笔记/一.MD', raw: original, readOnly: false }])
  expect(directories).toEqual(['笔记'])
  expect(readOnly).toBe(false)
  expect(warnings.join()).toContain('乱码.md')
  expect(warnings.join()).not.toContain(temp)
  expect(await readdir(temp, { recursive: true })).toEqual(before)
})

it('库不存在时提示无法访问，绝不自动创建根目录', async () => {
  await rename(vault, join(temp, '已移走'))
  await expect(storage.scan()).rejects.toMatchObject({ status: 503 })
  await expect(storage.create('a.md', '正文', true)).rejects.toMatchObject({ status: 503 })
  expect(await readdir(temp)).toEqual(['已移走'])
})

it('拒绝路径越界、隐藏项、回收站、Windows 设备名、数据流和非 Markdown 文件', async () => {
  for (const path of [
    '../外部.md', '/absolute.md', 'C:/absolute.md', 'dir\\file.md', 'a/../x.md', 'a//x.md',
    '.git/x.md', 'dir/.hidden.md', '.trash/a.md', '$Recycle.Bin/a.md', '回收站/a.md',
    'NUL.md', 'dir/Aux .md', 'COM¹.md', 'LPT1/ok.md', 'dir./x.md', 'x.md:stream.md', 'x.txt', '\ud800.md',
  ]) {
    await expect(storage.create(path, '内容', true), path).rejects.toMatchObject({ status: 400 })
    await expect(storage.update(path, 'old', () => ''), path).rejects.toMatchObject({ status: 400 })
  }
  expect(await readdir(temp, { recursive: true })).toEqual(['Vault'])
})

it('目录联接、符号链接和硬链接不可用来读写库外文件', async () => {
  const outside = join(temp, 'outside')
  await mkdir(outside)
  await writeFile(join(outside, 'a.md'), '外部')
  await symlink(outside, join(vault, '跳转'), 'junction')
  await link(join(outside, 'a.md'), join(vault, '别名.md'))
  expect(await storage.scan()).toMatchObject({ files: [], directories: [] })
  for (const path of ['跳转/a.md', '跳转/子目录/a.md', '别名.md']) {
    await expect(storage.create(path, '内容', false)).rejects.toMatchObject({ status: 403 })
    await expect(storage.update(path, 'old', () => '')).rejects.toMatchObject({ status: 403 })
  }
  expect(await readdir(outside)).toEqual(['a.md'])
  expect(await readFile(join(outside, 'a.md'), 'utf8')).toBe('外部')
})

it('只读文件可浏览但不能替换，库只读也不能新建', async () => {
  const path = join(vault, '笔记.md')
  await writeFile(path, original)
  await chmod(path, 0o444)
  try {
    const { files } = await storage.scan()
    expect(files[0]).toMatchObject({ raw: original, readOnly: true })
    await expect(storage.update('笔记.md', files[0].version, () => '')).rejects.toMatchObject({ status: 403 })
    await chmod(vault, 0o555)
    expect((await storage.scan()).readOnly).toBe(true)
    await expect(storage.create('新建.md', '内容', true)).rejects.toMatchObject({ status: 403 })
  } finally {
    await chmod(vault, 0o755)
    await chmod(path, 0o644)
  }
  expect(await readFile(path, 'utf8')).toBe(original)
})

it('备份路径在库内或经过指向库内的联接时只读，不写入库内副本', async () => {
  await writeFile(join(vault, '原件.md'), original)
  await symlink(vault, backups, 'junction')
  for (const backup of [join(vault, '副本'), join(backups, '副本')]) {
    const unsafe = new VaultStorage(vault, backup, '03_Projects')
    const { files, readOnly, warnings } = await unsafe.scan()
    expect(readOnly).toBe(true)
    expect(warnings.join()).toContain('备份')
    await expect(unsafe.update('原件.md', files[0].version, () => '')).rejects.toMatchObject({ status: 403 })
  }
  expect(await readdir(vault)).toEqual(['原件.md'])
  expect(await readFile(join(vault, '原件.md'), 'utf8')).toBe(original)
})

it('扫描发现中断标记或残留临时文件时禁止覆盖，保留现场供人工恢复', async () => {
  await mkdir(backups)
  await writeFile(join(vault, '原件.md'), original)
  for (const file of [join(backups, '1.pending'), join(vault, '.xiaomingxing-1.tmp')]) {
    await writeFile(file, '未确认')
    const { files, readOnly, warnings } = await storage.scan()
    expect(readOnly).toBe(true)
    expect(warnings.join()).toMatch(/中断|恢复|临时/)
    await expect(storage.update('原件.md', files[0].version, () => '')).rejects.toMatchObject({ status: 403 })
    expect(await readFile(file, 'utf8')).toBe('未确认')
    await rm(file)
  }
  expect((await storage.scan()).readOnly).toBe(false)
})

it('并行同名新建均保留，重复打开日记沿用原文', async () => {
  const path = '日记/2026/12/2026-12-26.md'
  const diary = await storage.create(path, '原日记', false)
  expect(await storage.create(path, '新模板', false)).toEqual(diary)
  const [first, second] = await Promise.all(['一', '二'].map(raw => storage.create('速记.md', raw, true)))
  expect(first.path).toBe('速记.md')
  expect(second.path).toBe('速记 (2).md')
  expect(await readFile(join(vault, first.path), 'utf8')).toBe('一')
  expect(await readFile(join(vault, second.path), 'utf8')).toBe('二')
  expect((await storage.scan()).files).toHaveLength(3)
})

it('不把无法无损编码的内容写到磁盘，也不留下空目录', async () => {
  for (const raw of ['二进制\0', '不完整的字符\ud800']) {
    await expect(storage.create('新建/一.md', raw, true)).rejects.toMatchObject({ status: 400 })
  }
  expect(await readdir(temp, { recursive: true })).toEqual(['Vault'])
})

it('即使文件系统不区分大小写，只更改大小写的外部改名也会作废旧操作', async () => {
  await writeFile(join(vault, 'a.md'), original)
  const { version } = (await storage.scan()).files[0]
  await rename(join(vault, 'a.md'), join(vault, 'A.md'))
  await expect(storage.update('a.md', version, () => '')).rejects.toMatchObject({ status: 409 })
  expect(await readFile(join(vault, 'A.md'), 'utf8')).toBe(original)
  expect(await readdir(vault)).toEqual(['A.md'])
})

it('同一版本的两个并发修改只接受首个，库外保留原件并复读新文件', async () => {
  const path = '笔记/原件.md'
  await mkdir(join(vault, '笔记'))
  await writeFile(join(vault, path), original)
  const { version } = (await storage.scan()).files[0]
  const [saved, stale] = await Promise.allSettled([
    storage.update(path, version, raw => raw.replace('[ ]', '[x]')),
    storage.update(path, version, () => '另一个版本'),
  ])
  const next = '\uFEFF---\r\nfoo: 未知\r\n---\r\n  - [x] 读书  '
  expect(saved).toEqual({ status: 'fulfilled', value: (await storage.scan()).files[0] })
  expect(stale).toMatchObject({ status: 'rejected', reason: { status: 409 } })
  expect(await readFile(join(vault, path))).toEqual(Buffer.from(next))
  expect(await readdir(join(vault, '笔记'))).toEqual(['原件.md'])
  const entries = await readdir(backups)
  expect(entries).toHaveLength(1)
  expect(await readFile(join(backups, entries[0], path))).toEqual(Buffer.from(original))
})

it('第一次读后出现的外部编辑、移走和删除都不被旧操作覆盖或重建', async () => {
  const path = join(vault, '原件.md')
  await writeFile(path, original)
  const { version } = (await storage.scan()).files[0]
  await expect(storage.update('原件.md', version, () => {
    writeFileSync(path, '外部编辑')
    return '本地编辑'
  })).rejects.toMatchObject({ status: 409 })
  await expect(storage.update('原件.md', version, () => '')).rejects.toMatchObject({ status: 409 })
  expect(await readFile(path, 'utf8')).toBe('外部编辑')
  await rename(path, join(vault, '另一个名字.md'))
  await expect(storage.update('原件.md', version, () => '')).rejects.toMatchObject({ status: 409 })
  expect(await readdir(vault)).toEqual(['另一个名字.md'])
  expect((await storage.scan()).readOnly).toBe(false)
})

it('附件写入中断只清理本次临时文件，保留同名原件，库只读时禁止上传', async () => {
  await mkdir(join(vault, '_Attachments'))
  const path = join(vault, '_Attachments', '原件.txt')
  await writeFile(path, '不要替换')
  const source = Readable.from((async function* () {
    yield Buffer.from('只写了一半')
    throw new Error('中断上传')
  })())
  await expect(storage.upload('原件.txt', source)).rejects.toThrow()
  expect(await readdir(join(vault, '_Attachments'))).toEqual(['原件.txt'])
  expect(await readFile(path, 'utf8')).toBe('不要替换')
  expect((await storage.scan()).readOnly).toBe(false)
  await chmod(vault, 0o555)
  try {
    await expect(storage.upload('测试.txt', Readable.from('测试'))).rejects.toMatchObject({ status: 403 })
  } finally {
    await chmod(vault, 0o755)
  }
})

it('删除项目只整体移动目标目录，保留原件和目录结构，扫描排除回收目录，移回后可恢复', async () => {
  const dir = '03_Projects/摄影'
  const [home] = await storage.createProject(dir + '/项目主页.md', original)
  const [other] = await storage.createProject('03_Projects/摄影集/项目主页.md', original)
  const image = Buffer.from([0, 34, 255])
  await writeFile(join(vault, dir, '附件/原图.png'), image)
  await writeFile(join(vault, dir, '项目画板.canvas'), '{"nodes":[]}')
  await writeFile(join(vault, dir, '.自定义'), '保留隐藏文件')
  await mkdir(join(vault, '_Attachments'))
  await writeFile(join(vault, '_Attachments/原图.png'), image)

  const { removedPath, trashPath } = await storage.trashProject(home, 'folder')
  expect(removedPath).toBe(dir)
  expect(trashPath).toMatch(/^\.trash\/Space-\d{4}-\d{2}-\d{2}-[^/]+\/摄影$/)
  expect(await readdir(join(vault, '03_Projects'))).toEqual(['摄影集'])
  expect(await readFile(join(vault, other.path), 'utf8')).toBe(original)
  expect(await readFile(join(vault, trashPath, '附件/原图.png'))).toEqual(image)
  expect(await readFile(join(vault, trashPath, '项目画板.canvas'), 'utf8')).toBe('{"nodes":[]}')
  expect(await readFile(join(vault, trashPath, '.自定义'), 'utf8')).toBe('保留隐藏文件')
  const scan = await storage.scan()
  expect(scan.files.every(f => f.path.startsWith('03_Projects/摄影集/'))).toBe(true)
  expect(scan.directories.every(d => !d.startsWith('.trash'))).toBe(true)
  expect(scan.attachments.map(f => f.path)).toEqual(['_Attachments/原图.png'])
  await rename(join(vault, trashPath), join(vault, removedPath))
  expect((await storage.scan()).files).toContainEqual(expect.objectContaining({ path: home.path, raw: original }))
})

it('独立项目只移走原文，并发重复请求只成功一次，重名项目分别保留', async () => {
  const file = await storage.create('03_Projects/独立.md', '第一版', false)
  const [first, second] = await Promise.allSettled([storage.trashProject(file, 'file'), storage.trashProject(file, 'file')])
  expect(first.status).toBe('fulfilled')
  expect(second).toMatchObject({ status: 'rejected', reason: { status: 409 } })
  if (first.status !== 'fulfilled') throw first.reason
  expect(first.value.removedPath).toBe(file.path)
  const next = await storage.create(file.path, '第二版', false)
  const { trashPath } = await storage.trashProject(next, 'file')
  expect(await readFile(join(vault, first.value.trashPath), 'utf8')).toBe('第一版')
  expect(await readFile(join(vault, trashPath), 'utf8')).toBe('第二版')
})

it('回收目录以本地日历日期命名，方便根据操作日期找回项目', async () => {
  const file = await storage.create('03_Projects/旧项目.md', original, false)
  vi.useFakeTimers({ toFake: ['Date'] })
  try {
    vi.setSystemTime(new Date(2026, 11, 29, 0, 15))
    const { trashPath } = await storage.trashProject(file, 'file')
    expect(trashPath).toMatch(/^\.trash\/Space-2026-12-29-[^/]+\/旧项目\.md$/)
  } finally { vi.useRealTimers() }
})

it('拒绝错误的删除范围、目录穿越、伪装成单文件项目的子记录和附件', async () => {
  const [home, progress] = await storage.createProject('03_Projects/摄影/项目主页.md', original)
  const file = await storage.create('03_Projects/独立.md', original, false)
  await expect(storage.trashProject(home, 'file')).rejects.toMatchObject({ status: 400 })
  await expect(storage.trashProject(file, 'folder')).rejects.toMatchObject({ status: 400 })
  await expect(storage.trashProject({ ...file, path: '../独立.md' }, 'file')).rejects.toMatchObject({ status: 400 })
  await expect(storage.trashProject(progress, 'file')).rejects.toMatchObject({ status: 400 })
  for (const path of ['03_Projects/摄影/备注.md', '03_Projects/其他/里程碑/一.md', '03_Projects/其他/附件/一.md', '_Attachments/一.md']) {
    const child = await storage.create(path, '---\ntype: project\n---', false)
    await expect(storage.trashProject(child, 'file')).rejects.toMatchObject({ status: 400 })
    expect(await readFile(join(vault, path), 'utf8')).toBe(child.raw)
  }
  expect(await readdir(vault)).not.toContain('.trash')
})

it('拒绝只读或版本失效的项目，校验期间发生外部改动时保留最新原件', async () => {
  const [home] = await storage.createProject('03_Projects/摄影/项目主页.md', original)
  const file = join(vault, home.path)
  await chmod(file, 0o444)
  try {
    await expect(storage.trashProject(home, 'folder')).rejects.toMatchObject({ status: 403 })
  } finally { await chmod(file, 0o644) }
  const check = () => writeFileSync(file, '外部改动')
  await expect(storage.trashProject({ ...home, check }, 'folder')).rejects.toMatchObject({ status: 409 })
  await expect(storage.trashProject(home, 'folder')).rejects.toMatchObject({ status: 409 })
  expect(await readFile(file, 'utf8')).toBe('外部改动')
})

it('项目目录和回收目录均拒绝联接，库外数据不会被移动或写入', async () => {
  const [home] = await storage.createProject('03_Projects/摄影/项目主页.md', original)
  const outside = join(temp, 'outside')
  await mkdir(outside)
  await symlink(outside, join(vault, '.trash'), 'junction')
  await expect(storage.trashProject(home, 'folder')).rejects.toMatchObject({ status: 403 })
  expect(await readdir(outside)).toEqual([])
  await rm(join(vault, '.trash'), { recursive: true })
  const dir = join(vault, '03_Projects/摄影')
  await rename(dir, join(outside, '摄影'))
  await symlink(join(outside, '摄影'), dir, 'junction')
  await expect(storage.trashProject(home, 'folder')).rejects.toMatchObject({ status: 403 })
  expect(await readFile(join(outside, '摄影/项目主页.md'), 'utf8')).toBe(original)
})

it('项目被占用时不删除任何原件，清理未使用的回收子目录', async () => {
  const [home] = await storage.createProject('03_Projects/摄影/项目主页.md', original)
  await mkdir(join(vault, '.trash'))
  const move = vi.mocked(rename).mockRejectedValueOnce(Object.assign(new Error('busy'), { code: 'EBUSY' }))
  try {
    await expect(storage.trashProject(home, 'folder')).rejects.toMatchObject({ status: 423 })
    expect(await readFile(join(vault, home.path), 'utf8')).toBe(original)
    expect(await readdir(join(vault, '.trash'))).toEqual([])
  } finally { move.mockReset() }
})

it('上传期间项目主页被外部编辑，发布前拒绝并移除本次上传的临时文件', async () => {
  const [project] = await storage.createProject('03_Projects/摄影/项目主页.md', '原始')
  async function* data() {
    yield Buffer.from('a')
    await writeFile(join(vault, project.path), '外部变更')
    yield Buffer.from('b')
  }
  await expect(storage.upload('样张.jpg', Readable.from(data()), project)).rejects.toMatchObject({ status: 409 })
  expect(await readdir(join(vault, '03_Projects/摄影/附件'))).toEqual([])
  expect(await readFile(join(vault, project.path), 'utf8')).toBe('外部变更')
})

it('接收 Markdown 附件期间项目被移走时，不在原路径重建空目录', async () => {
  const [home] = await storage.createProject('03_Projects/摄影/项目主页.md', '原始')
  const projects = join(vault, '03_Projects')
  async function* content() {
    yield Buffer.from('# ')
    await rename(join(projects, '摄影'), join(projects, '移走'))
    yield Buffer.from('说明')
  }
  await expect(storage.upload('手册.md', Readable.from(content()), home)).rejects.toMatchObject({ status: 409 })
  expect(await readdir(projects)).toEqual(['移走'])
  expect(await readdir(join(projects, '移走', '附件'))).toEqual([])
})

it('画板按格式化后的 UTF-8 字节数检查 4 MB 上限，避免写入后无法读取', async () => {
  const [home] = await storage.createProject('03_Projects/摄影/项目主页.md', '原始')
  const raw = JSON.stringify({ spaceBoard: 1, nodes: [
    { id: 'text', type: 'text', x: 0, y: 0, width: 20, height: 20, text: '字'.repeat(1_400_000) },
  ], edges: [] })
  const save = { homeVersion: home.version, version: null, raw, check: () => {} }
  await expect(storage.projectCanvas(home.path, save).then(result => result.file?.path)).rejects.toMatchObject({ status: 400 })
  expect(await readdir(join(vault, '03_Projects/摄影'))).not.toContain('项目画板.canvas')
})

it('进度原文保存期间主页被外部关闭时，放弃保存', async () => {
  const [home, progress] = await storage.createProject('03_Projects/摄影/项目主页.md', '# 摄影')
  await expect(storage.update(progress.path, progress.version, raw => {
    writeFileSync(join(vault, home.path), '---\nstatus: completed\n---\n# 摄影')
    return raw + '- [ ] 临时任务\n'
  }, home.path)).rejects.toMatchObject({ status: 409 })
  expect(await readFile(join(vault, progress.path), 'utf8')).toBe(progress.raw)
  expect((await storage.scan()).readOnly).toBe(false)
})

it('重复勾选没有产生改动时也复核进度版本，避免将旧原文返回给页面', async () => {
  const [home, progress] = await storage.createProject('03_Projects/计划/项目主页.md', '# 计划')
  await expect(storage.projectFiles(home.path, home.version, async (_, read) => {
    const previous = await read(progress.path)
    await writeFile(join(vault, progress.path), '外部编辑')
    return [{ path: progress.path, raw: previous!.raw }]
  })).rejects.toMatchObject({ status: 409 })
  expect(await readFile(join(vault, progress.path), 'utf8')).toBe('外部编辑')
})

it('历史任务读取后被外部改动，导入放弃发布并移除本次暂存', async () => {
  const dir = '03_Projects/整理'
  const [home, progress] = await storage.createProject(dir + '/项目主页.md', '# 整理')
  const task = join(vault, dir, 'TODO/未排期.md')
  await mkdir(join(vault, dir, 'TODO'))
  await writeFile(task, '- [ ] 旧任务')
  await expect(storage.projectFiles(home.path, home.version, async (_, read, readLegacy) => {
    await read(progress.path)
    const [old] = await readLegacy()
    await writeFile(task, '- [x] 外部完成')
    return [{ path: progress.path, raw: old.raw }]
  })).rejects.toMatchObject({ status: 409 })
  expect(await readFile(task, 'utf8')).toBe('- [x] 外部完成')
  expect(await readFile(join(vault, progress.path), 'utf8')).toBe(progress.raw)
  expect((await storage.scan()).readOnly).toBe(false)
})

it('多文件写入在发布前复核两个版本，并拒绝跨项目目标，外部改动不被覆盖', async () => {
  const dir = '03_Projects/验收/'
  const [home] = await storage.createProject(dir + '项目主页.md', '# 主页')
  const source = dir + '里程碑/发布.md', dest = dir + '项目历程/2027-01-07.md'
  await writeFile(join(vault, source), original)
  await writeFile(join(vault, dest), '手写目标')
  await expect(storage.projectFiles(home.path, home.version, async (_, read) => {
    await read(dest)
    await read(source)
    await writeFile(join(vault, source), '外部改动')
    return [{ path: dest, raw: '更新目标' }, { path: source, raw: '' }]
  })).rejects.toMatchObject({ status: 409 })
  expect(await readFile(join(vault, source), 'utf8')).toBe('外部改动')
  expect(await readFile(join(vault, dest), 'utf8')).toBe('手写目标')
  for (const path of ['03_Projects/另一项目/项目进度.md', dir + 'TODO/未排期.md']) {
    await expect(storage.projectFiles(home.path, home.version, async (_, read) => {
      await read(path)
      return [{ path, raw: '- [ ] 越界写入' }]
    })).rejects.toMatchObject({ status: 403 })
  }
  expect((await storage.scan()).readOnly).toBe(false)
  const saved = await storage.projectFiles(home.path, home.version, async (_, read) => {
    await read(dest)
    await read(source)
    return [{ path: dest, raw: '更新目标' }, { path: source, raw: '保留正文' }]
  })
  expect(saved.map(f => f.raw)).toEqual(['更新目标', '保留正文'])
  const backup = (await readdir(backups)).filter(f => !f.endsWith('.pending')).at(-1)!
  expect(await readFile(join(backups, backup, source), 'utf8')).toBe('外部改动')
  expect(await readFile(join(backups, backup, dest), 'utf8')).toBe('手写目标')
})

it('更新里程碑时历程被外部改写，保留备份和中断记录并拒绝后续写入', async () => {
  const dir = '03_Projects/发版/'
  const [home] = await storage.createProject(dir + '项目主页.md', '# 项目主页')
  const source = dir + '里程碑/发布.md', dest = dir + '项目历程/2027-01-07.md'
  const milestone = '# 发布'
  await writeFile(join(vault, source), milestone)
  await writeFile(join(vault, dest), '旧内容')
  const { rename: publish } = await vi.importActual<typeof import('node:fs/promises')>('node:fs/promises')
  const concurrentEdit = vi.mocked(rename).mockImplementation(async (from, to) => {
    if (to === join(vault, source)) await writeFile(join(vault, dest), '外部恢复')
    await publish(from, to)
  })
  try {
    await expect(storage.projectFiles(home.path, home.version, async (_, read) => {
      await read(source)
      await read(dest)
      return [{ path: dest, raw: '旧内容\n达成里程碑' }, { path: source, raw: '---\nstatus: done\n---\n' + milestone }]
    })).rejects.toMatchObject({ status: 503 })
  } finally {
    concurrentEdit.mockReset()
  }
  const pending = JSON.parse(await readFile(join(backups, 'write.pending'), 'utf8'))
  expect(pending.files.map((f: { path: string }) => f.path)).toEqual([dest, source])
  expect(await readFile(join(backups, pending.files[1].backup, source), 'utf8')).toBe(milestone)
  expect(await readFile(join(vault, dest), 'utf8')).toBe('外部恢复')
  await expect(storage.create('继续写入.md', '测试', false)).rejects.toMatchObject({ status: 403 })
})

async function occupiedCanvas() {
  const dir = '03_Projects/画板'
  const [home] = await storage.createProject(dir + '/项目主页.md', '# 空间')
  const path = dir + '/项目画板.canvas'
  const save = { homeVersion: home.version, version: null, raw: '{"v":1}', check: () => {} }
  const first = (await storage.projectCanvas(home.path, save)).file!
  const attempt = () => storage.projectCanvas(home.path, { ...save, version: first.version, raw: '{"v":2}' })
  return { home, dir, path, attempt, err: Object.assign(new Error('busy'), { code: 'EPERM' }) }
}

it('大画板频繁自动保存时只压缩库外历史副本，逐版仍可无损还原，原画板保持 JSON', async () => {
  const dir = '03_Projects/大画板'
  const [home] = await storage.createProject(dir + '/项目主页.md', '# 空间')
  const path = dir + '/项目画板.canvas'
  const versions = Array.from({ length: 3 }, (_, i) =>
    JSON.stringify({ spaceBoard: 1, nodes: [{ id: 'n', type: 'text', text: '原始内容🎨'.repeat(5400) + i }], edges: [] }) + '\n')
  let version: string | null = null
  for (const raw of versions) {
    const state = await storage.projectCanvas(home.path, { homeVersion: home.version, raw, version, check: () => {} })
    version = state.file!.version
  }
  const folders = await readdir(backups)
  expect(folders).toHaveLength(2)
  const contents = await Promise.all(folders.map(async id => {
    const bytes = await readFile(join(backups, id, path + '.gz'))
    expect(bytes.length).toBeLessThan(Buffer.byteLength(versions[0]))
    return gunzipSync(bytes).toString('utf8')
  }))
  expect(contents.sort()).toEqual(versions.slice(0, 2))
  expect(await readFile(join(vault, path), 'utf8')).toBe(versions[2])
  expect(await readdir(join(vault, dir))).not.toContain('项目画板.canvas.gz')
})

it('其他程序短暂读取画板时重试发布，备份只有一份，不遗留中断标记', async () => {
  const { path, attempt, err } = await occupiedCanvas()
  const publish = vi.mocked(rename).mockRejectedValueOnce(err)
  try {
    expect((await attempt()).file?.raw).toBe('{"v":2}')
    expect(await readFile(join(vault, path), 'utf8')).toBe('{"v":2}')
    const folders = await readdir(backups)
    expect(folders).toHaveLength(1)
    expect(await readFile(join(backups, folders[0], path), 'utf8')).toBe('{"v":1}')
    expect((await storage.scan()).readOnly).toBe(false)
  } finally { publish.mockReset() }
})

it.each(['项目画板.canvas', '项目主页.md'])('因读取冲突等待时外部改动 %s，保留外部版本并拒绝发布', async file => {
  const { path, dir, attempt, err } = await occupiedCanvas()
  const publish = vi.mocked(rename).mockImplementationOnce(async () => {
    await writeFile(join(vault, dir, file), '来自 Obsidian')
    throw err
  })
  try {
    await expect(attempt()).rejects.toMatchObject({ status: 409 })
    expect(await readFile(join(vault, dir, file), 'utf8')).toBe('来自 Obsidian')
    if (file === '项目主页.md') expect(await readFile(join(vault, path), 'utf8')).toBe('{"v":1}')
    expect((await storage.scan()).readOnly).toBe(false)
  } finally { publish.mockReset() }
})

it('画板持续被占用时原件不变，清理未发布的临时文件，释放占用后可以再次保存', async () => {
  const { dir, path, attempt, err } = await occupiedCanvas()
  const publish = vi.mocked(rename).mockRejectedValue(err)
  try {
    await expect(attempt()).rejects.toMatchObject({ status: 423, message: expect.stringContaining('占用') })
    expect(await readFile(join(vault, path), 'utf8')).toBe('{"v":1}')
    expect((await readdir(join(vault, dir))).some(name => name.endsWith('.tmp'))).toBe(false)
    expect((await storage.scan()).readOnly).toBe(false)
  } finally { publish.mockReset() }
  expect((await attempt()).file?.raw).toBe('{"v":2}')
})

it.each(['项目画板.canvas', '项目主页.md'])('替换画板失败后重读 %s 也被占用，必须重新核对才可以发布', async file => {
  const { dir, path, attempt, err } = await occupiedCanvas()
  const fs = await vi.importActual<typeof import('node:fs/promises')>('node:fs/promises')
  let phase = 'initial'
  const publish = vi.mocked(rename).mockImplementation(async (from, to) => {
    if (phase === 'initial') { phase = 'busy'; throw err }
    if (phase !== 'rechecked') throw new Error('未重新核对文件就发布')
    return fs.rename(from, to)
  })
  const reader = vi.mocked(readFile).mockImplementation(async (name, options) => {
    if (name === join(vault, dir, file)) {
      if (phase === 'busy') { phase = 'waiting'; throw Object.assign(new Error('locked'), { code: 'EBUSY' }) }
      if (phase === 'waiting') phase = 'rechecked'
    }
    return fs.readFile(name, options)
  })
  try {
    expect((await attempt()).file?.raw).toBe('{"v":2}')
    expect(phase).toBe('rechecked')
    expect(await readFile(join(vault, path), 'utf8')).toBe('{"v":2}')
    expect(await readdir(backups)).not.toContain('write.pending')
    expect((await storage.scan()).readOnly).toBe(false)
  } finally { reader.mockReset(); publish.mockReset() }
})

it('画板一直被独占无法复核，只允许原子替换尝试一次，释放后无需修复资产库', async () => {
  const { dir, path, attempt, err } = await occupiedCanvas()
  const fs = await vi.importActual<typeof import('node:fs/promises')>('node:fs/promises')
  const publish = vi.mocked(rename)
  let count = 0
  publish.mockImplementation(async () => { count++; throw err })
  const reader = vi.mocked(readFile).mockImplementation(async (name, options) => {
    if (count > 0 && name === join(vault, path)) throw Object.assign(new Error('busy'), { code: 'EBUSY' })
    return fs.readFile(name, options)
  })
  try {
    await expect(attempt()).rejects.toMatchObject({ status: 423 })
    expect(count).toBe(1)
  } finally { reader.mockReset(); publish.mockReset() }
  expect(await readFile(join(vault, path), 'utf8')).toBe('{"v":1}')
  expect(await readdir(backups)).not.toContain('write.pending')
  expect((await readdir(join(vault, dir))).some(name => name.endsWith('.tmp'))).toBe(false)
  expect((await storage.scan()).readOnly).toBe(false)
  expect((await attempt()).file?.raw).toBe('{"v":2}')
})
