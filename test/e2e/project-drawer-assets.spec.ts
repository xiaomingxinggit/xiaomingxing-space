import { expect, test } from '@playwright/test'
import { mkdir, rm, utimes, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const id = process.env.SPACE_RUN_ID
if (!id || !/^[0-9a-f-]{36}$/.test(id)) throw new Error('缺少隔离测试库')
const root = join(tmpdir(), 'space-browser-' + id)
const vault = join(root, 'Vault')

test.afterEach(async ({ page }) => {
  await page.close()
  await rm(root, { recursive: true, force: true, maxRetries: 5 })
})

test('项目附件抽屉限定当前项目，支持搜索、筛选、排序和预览后返回', async ({ page }) => {
  const home = '03_Projects/摄影/项目主页.md'
  const assets = join(vault, '03_Projects/摄影/附件')
  await mkdir(join(assets, '样稿'), { recursive: true })
  await mkdir(join(vault, '_Attachments'), { recursive: true })
  await writeFile(join(vault, home), '# 摄影')
  await writeFile(join(assets, '样稿', 'Notes.txt'), '查看样稿内容')
  await writeFile(join(assets, '清单.txt'), '清单')
  await writeFile(join(assets, '打包.zip'), 'zip')
  await writeFile(join(vault, '_Attachments/公共.txt'), '公共附件')
  const latest = ['清单.txt', '打包.zip', '样稿/Notes.txt']
  for (const [index, name] of latest.entries()) {
    const time = new Date(2026, 0, 3 - index)
    await utimes(join(assets, name), time, time)
  }
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/#projects?project=' + encodeURIComponent(home))
  const summary = page.locator('.project-attachments .asset-row')
  await expect(summary).toHaveCount(2)
  await expect(summary).toContainText(latest.slice(0, 2))
  await page.getByRole('button', { name: '查看全部项目附件' }).click()
  const drawer = page.getByRole('dialog', { name: '项目附件' })
  const rows = drawer.getByRole('region', { name: '附件文件' }).getByRole('button')
  await expect(rows).toHaveCount(3)
  expect(await drawer.evaluate(el => el.getBoundingClientRect().right)).toBe(page.viewportSize()!.width)
  await expect(rows).toContainText(latest)
  await expect(drawer).not.toContainText('公共.txt')
  const bySize = drawer.getByRole('button', { name: '大小', exact: true })
  await bySize.click()
  await expect(rows.first()).toContainText('Notes.txt')
  await bySize.click()
  await expect(rows.first()).toContainText('打包.zip')
  await drawer.getByRole('button', { name: '文档', exact: true }).click()
  await expect(rows).toHaveCount(2)
  const search = drawer.getByRole('searchbox', { name: '搜索附件' })
  await search.fill('样稿')
  await expect(drawer.getByRole('status')).toContainText('1 个附件')
  await rows.click()
  const preview = page.getByRole('dialog', { name: '附件详情' })
  await expect(preview).toContainText('查看样稿内容')
  await preview.getByRole('button', { name: '关闭' }).click()
  await expect(search).toHaveValue('样稿')
  await search.fill('notes')
  await expect(rows).toHaveCount(1)
  await drawer.getByRole('button', { name: '压缩包' }).click()
  await expect(drawer.getByText('没有匹配的附件')).toBeVisible()
  await drawer.getByRole('button', { name: '清除筛选' }).click()
  await expect(rows).toHaveCount(3)
  expect(await drawer.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true)
})
