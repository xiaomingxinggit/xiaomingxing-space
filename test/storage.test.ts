import {
  chmod, link, mkdir, mkdtemp, readFile, readdir, rename, rm, symlink, writeFile,
} from 'node:fs/promises'
import { writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { VaultStorage } from '../server/storage'

let temp: string, vault: string, backups: string, storage: VaultStorage
const original = '\uFEFF---\r\nfoo: 未知\r\n---\r\n  - [ ] 读书  '

beforeEach(async () => {
  temp = await mkdtemp(join(tmpdir(), 'space-storage-'))
  vault = join(temp, 'Vault')
  backups = join(temp, 'backups')
  await mkdir(vault)
  storage = new VaultStorage(vault, backups)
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
  const { files, warnings, readOnly } = await storage.scan()
  expect(files).toMatchObject([{ path: '笔记/一.MD', raw: original, readOnly: false }])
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
  expect((await storage.scan()).files).toEqual([])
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
    const unsafe = new VaultStorage(vault, backup)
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
