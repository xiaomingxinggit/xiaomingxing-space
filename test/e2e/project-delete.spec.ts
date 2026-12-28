import { expect, test } from '@playwright/test'
import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const id = process.env.SPACE_RUN_ID
if (!id || !/^[0-9a-f-]{36}$/.test(id)) throw new Error('缺少隔离测试库')
const root = join(tmpdir(), 'space-browser-' + id)
const vault = join(root, 'Vault')
const projects = join(vault, '03_Projects')
const folder = join(projects, '摄影')
const legacy = '# 摄影集\n- [ ] 选片\n'

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await mkdir(join(folder, '附件'), { recursive: true })
  await writeFile(join(folder, '项目主页.md'), '# 摄影')
  await writeFile(join(projects, '摄影集.md'), legacy)
})

test.afterEach(async ({ page }) => {
  await page.close()
  await rm(root, { recursive: true, force: true, maxRetries: 5 })
})

async function trashed(name: string) {
  const trash = join(vault, '.trash')
  const entries = await readdir(trash)
  expect(entries).toHaveLength(1)
  return join(trash, entries[0], name)
}

test('项目卡片取消删除保留原件，确认后整组移入回收目录并同步附件库', async ({ page, isMobile }) => {
  await mkdir(join(vault, '_Attachments'))
  await writeFile(join(vault, '_Attachments/公共.txt'), '公共文件')
  const files = { '项目进度.md': '- [ ] 外拍', '项目画板.canvas': '{"nodes":[],"edges":[]}', '附件/分镜.txt': '拍摄计划' }
  for (const [path, text] of Object.entries(files)) await writeFile(join(folder, path), text)
  await page.goto('/#projects')
  const remove = page.getByRole('button', { name: '删除项目「摄影」', exact: true })
  const dialog = page.getByRole('dialog', { name: '删除项目' })
  await expect(remove).toBeVisible()
  await remove.click()
  await expect(dialog).toContainText('03_Projects/摄影')
  await dialog.getByRole('button', { name: '取消' }).click()
  await expect(dialog).toHaveCount(0)
  expect(await readFile(join(folder, '项目主页.md'), 'utf8')).toBe('# 摄影')
  await remove.click()
  await dialog.getByRole('button', { name: '确认删除' }).click()
  await expect(remove).toHaveCount(0)
  await expect(page.getByRole('button', { name: /^摄影集/ })).toBeVisible()
  expect(await readdir(projects)).toEqual(['摄影集.md'])
  const moved = await trashed('摄影')
  expect(await readFile(join(moved, '项目主页.md'), 'utf8')).toBe('# 摄影')
  for (const [path, text] of Object.entries(files)) expect(await readFile(join(moved, path), 'utf8')).toBe(text)
  if (isMobile) await page.getByRole('button', { name: '切换侧栏' }).click()
  const nav = page.locator('#side nav')
  await expect(nav.getByRole('button', { name: '项目', exact: true })).toHaveAccessibleDescription('全部项目 1')
  await nav.getByRole('button', { name: '附件库' }).click()
  const assets = page.getByRole('region', { name: '附件文件' })
  await expect(assets).toContainText('公共.txt')
  await expect(assets).not.toContainText('分镜.txt')
  expect(await readFile(join(vault, '_Attachments/公共.txt'), 'utf8')).toBe('公共文件')
})

test('打开删除确认后在外部改写主页，旧请求被拒绝且不能重复提交', async ({ page }) => {
  await page.goto('/#projects')
  await page.getByRole('button', { name: '删除项目「摄影」', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: '删除项目' })
  const confirm = dialog.getByRole('button', { name: '确认删除' })
  await expect(confirm).toBeEnabled()
  await writeFile(join(folder, '项目主页.md'), '# 摄影新稿')
  await confirm.click()
  await expect(dialog.getByRole('alert')).toBeVisible()
  await expect(confirm).toBeDisabled()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('button', { name: /^摄影新稿/ })).toBeVisible()
  expect(await readFile(join(folder, '项目主页.md'), 'utf8')).toBe('# 摄影新稿')
})

test('详情页删除旧单文件项目只移动该文档，刷新后仍在项目总览', async ({ page }) => {
  await page.goto('/#projects?project=' + encodeURIComponent('03_Projects/摄影集.md'))
  const panel = page.getByRole('region', { name: '项目管理' })
  await expect(panel).toContainText('单文件')
  await panel.getByRole('button', { name: '删除项目', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: '删除项目' })
  await expect(dialog).toContainText('03_Projects/摄影集.md')
  await dialog.getByRole('button', { name: '确认删除' }).click()
  await expect(page).toHaveURL(/#projects$/)
  await page.reload()
  const list = page.getByRole('region', { name: '项目总览' })
  await expect(list.getByRole('button', { name: /^摄影(?!集)/ })).toBeVisible()
  await expect(list).not.toContainText('摄影集')
  expect(await readdir(projects)).toEqual(['摄影'])
  expect(await readFile(await trashed('摄影集.md'), 'utf8')).toBe(legacy)
})
