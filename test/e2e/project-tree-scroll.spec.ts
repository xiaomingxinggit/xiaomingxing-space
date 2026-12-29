import { expect, test } from '@playwright/test'
import { mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const id = process.env.SPACE_RUN_ID
if (!id || !/^[0-9a-f-]{36}$/.test(id)) throw new Error('缺少隔离测试库')
const root = join(tmpdir(), 'space-browser-' + id)
const project = join(root, 'Vault', '03_Projects/摄影')

test.afterEach(async ({ page }) => {
  await page.close()
  await rm(root, { recursive: true, force: true, maxRetries: 5 })
})

test('长任务树仅滚动列表，首尾行菜单完整可用且不会悬留', async ({ page, isMobile }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await mkdir(project, { recursive: true })
  await writeFile(join(project, '项目主页.md'), '# 摄影')
  const tasks = Array.from({ length: 28 }, (_, i) => '- [ ] 任务' + (i + 1) + ' 🛫 2028-01-08 📅 2028-01-10 ⏫')
  await writeFile(join(project, '项目进度.md'), tasks.join('\n'))
  await page.goto('/#projects?project=' + encodeURIComponent('03_Projects/摄影/项目主页.md'))
  const tree = page.getByRole('region', { name: '项目进度', exact: true })
  const list = tree.getByRole('list')
  const menu = tree.getByRole('group', { name: '调整任务' })
  await expect(list.getByRole('checkbox')).toHaveCount(28)
  await tree.getByRole('button', { name: '显示日期和优先级' }).click()
  await expect(list).toContainText('高优先级')
  expect(await list.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true)
  await tree.evaluate(el => el.scrollIntoView({ block: 'center' }))
  const heading = tree.getByRole('heading')
  const progress = tree.getByRole('progressbar')
  const titleBox = await heading.boundingBox()
  const progressBox = await progress.boundingBox()
  await list.getByRole('button', { name: '更多操作「任务1」' }).click()
  await expect(menu).toBeInViewport({ ratio: 1 })
  await list.evaluate(el => { el.scrollTop = el.scrollHeight })
  expect(await list.evaluate(el => el.scrollTop)).toBeGreaterThan(0)
  await expect(menu).toBeHidden()
  expect(await heading.boundingBox()).toEqual(titleBox)
  expect(await progress.boundingBox()).toEqual(progressBox)
  await list.getByRole('button', { name: '更多操作「任务28」' }).click()
  await expect(menu).toBeInViewport({ ratio: 1 })
  await menu.getByRole('button', { name: '删除任务' }).click()
  const dialog = page.getByRole('dialog', { name: '删除任务' })
  await expect(dialog).toContainText('任务28')
  await dialog.getByRole('button', { name: '取消' }).click()
  if (!isMobile) {
    const rows = list.getByRole('listitem')
    await rows.last().locator('.pt-grab').dragTo(rows.nth(26))
    await expect(list.getByRole('button', { name: '折叠「任务27」' })).toBeVisible()
  }
})
