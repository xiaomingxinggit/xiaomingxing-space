import { expect, test } from '@playwright/test'
import { mkdir, rm, utimes, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const id = process.env.SPACE_RUN_ID
if (!id || !/^[0-9a-f-]{36}$/.test(id)) throw new Error('缺少隔离测试库')
const root = join(tmpdir(), 'space-browser-' + id)
const vault = join(root, 'Vault')

test.beforeEach(async ({ page }) => {
  await mkdir(vault, { recursive: true })
  for (let i = 1; i <= 12; i++) {
    const path = join(vault, '图集' + i + '.md')
    await writeFile(path, '# 图集' + i + '\n雨后夜景')
    await utimes(path, 1700000000 + i, 1700000000 + i)
  }
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  await expect(page.locator('.vault-link')).toContainText('Vault ·')
  await page.keyboard.press('Control+k')
})

test.afterEach(async () => {
  await rm(root, { recursive: true, force: true })
})

test('搜索结果按最近修改顺序用方向键选取，滚动到选中项并回车打开', async ({ page }) => {
  const query = page.getByRole('textbox', { name: '搜索文件和任务' })
  const selected = page.getByRole('option', { selected: true })
  await query.fill('夜景')
  await expect(page.getByRole('dialog')).toContainText('匹配文件 · 12')
  await expect(selected).toHaveAttribute('title', '图集12.md')
  await query.press('ArrowDown')
  await expect(selected).toHaveAttribute('title', '图集11.md')
  await query.press('ArrowUp')
  await expect(selected).toHaveAttribute('title', '图集12.md')
  await query.press('ArrowUp')
  await expect(selected).toHaveAttribute('title', '图集1.md')
  await expect(selected).toBeInViewport({ ratio: 1 })
  await expect(query).toBeFocused()
  await query.press('Enter')
  await expect(page.getByRole('dialog').getByRole('heading', { name: '图集1', exact: true })).toBeVisible()
})

test('更换搜索词重置选中项，输入法组词、等待和空结果时不误开文件', async ({ page }) => {
  const query = page.getByRole('textbox', { name: '搜索文件和任务' })
  const selected = page.getByRole('option', { selected: true })
  await query.press('ArrowDown')
  await query.dispatchEvent('keydown', { key: 'ArrowDown', isComposing: true })
  await query.dispatchEvent('keydown', { key: 'Enter', isComposing: true })
  await expect(selected).toHaveAttribute('title', '图集11.md')
  await query.fill('无此内容')
  await query.press('Enter')
  await expect(page.getByText('没有找到匹配的文件')).toBeVisible()
  await expect(selected).toHaveCount(0)
  await query.press('ArrowDown')
  await query.press('Enter')
  await query.fill('图集1')
  await expect(selected).toHaveAttribute('title', '图集12.md')
  await page.getByRole('option', { name: /图集10/ }).click()
  await expect(page.getByRole('dialog').getByRole('heading', { name: '图集10' })).toBeVisible()
})
