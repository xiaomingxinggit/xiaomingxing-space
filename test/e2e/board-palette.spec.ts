import { expect, test, type Page } from '@playwright/test'
import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { CanvasDocument } from '../../shared/board-types'

const id = process.env.SPACE_RUN_ID
if (!id || !/^[0-9a-f-]{36}$/.test(id)) throw new Error('缺少隔离测试库')
const root = join(tmpdir(), 'space-browser-' + id)
const project = '03_Projects/随手画'
const dir = join(root, 'Vault', project)
const route = '/#projects?project=' + encodeURIComponent(project + '/项目主页.md') + '&view=canvas'
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const board = (page: Page) => page.locator('.wb-viewport')

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await mkdir(join(dir, '附件'), { recursive: true })
  await writeFile(join(dir, '项目主页.md'), '---\ntype: project\nstatus: active\n---\n# 随手画\n')
  await page.goto(route)
  await expect(page.getByRole('toolbar', { name: '绘图工具' })).toBeVisible()
})
test.afterEach(async () => { await rm(root, { recursive: true, force: true }) })

test('拖到工具栏内只改变顺序，刷新后仍可还原且不写画板', async ({ page }) => {
  const items = page.getByRole('toolbar', { name: '绘图工具' }).getByRole('button')
  await expect(items.nth(1)).toHaveAccessibleName('形状')
  await button(page, '表格').dragTo(button(page, '形状'))
  await expect(items.nth(1)).toHaveAccessibleName('表格')
  await expect(board(page).locator('[data-node]')).toHaveCount(0)
  await page.reload()
  await expect(items.nth(1)).toHaveAccessibleName('表格')
  await button(page, '表格').focus()
  await page.keyboard.press('ArrowRight')
  await expect(button(page, '1 行 1 列')).toBeFocused()
  await page.keyboard.press('Escape')
  await button(page, '上传附件').hover()
  await button(page, '还原工具栏顺序').click()
  await expect(items.nth(1)).toHaveAccessibleName('形状')
  expect(await readdir(dir)).not.toContain('项目画板.canvas')
})

test('九点菜单可预览和取消主题，仅为所选换色后可整次撤销', async ({ page }) => {
  const x = Math.round(page.viewportSize()!.width * .58)
  for (const y of [265, 510]) {
    await page.keyboard.press('s')
    await page.mouse.click(x, y)
    await page.keyboard.press('Escape')
  }
  const shapes = board(page).locator('[data-kind=rect] .wb-vector')
  await expect(shapes).toHaveCount(2)
  const first = (await shapes.first().getAttribute('fill'))!
  const openTheme = async () => {
    await button(page, '上传附件').hover()
    const tools = page.getByRole('group', { name: '更多工具' })
    await expect(tools.getByRole('button', { name: 'Mermaid 绘图' })).toBeVisible()
    await expect(tools.getByRole('button', { name: 'PlantUML 绘图' })).toBeVisible()
    await tools.getByRole('button', { name: '主题' }).click()
    await expect(button(page, '仅所选')).toHaveAttribute('aria-pressed', 'true')
    await button(page, '松石绿').click()
  }
  await openTheme()
  await button(page, '全画板').click()
  await button(page, '取消').click()
  await expect(shapes.first()).toHaveAttribute('fill', first)
  await expect(shapes.last()).toHaveAttribute('fill', first)
  await openTheme()
  await button(page, '应用主题').click()
  await expect(shapes.first()).toHaveAttribute('fill', first)
  await expect(shapes.last()).not.toHaveAttribute('fill', first)
  await page.keyboard.press('Control+z')
  await expect(shapes).toHaveCount(2)
  await expect(shapes.last()).toHaveAttribute('fill', first)
})

test('悬停可滑入图形面板，拖出只放置一次，取消时不创建节点', async ({ page }) => {
  const x = Math.round(page.viewportSize()!.width * .65)
  const drag = async (name: string, cancel: boolean) => {
    const source = button(page, name)
    await source.hover()
    await page.mouse.down()
    await page.mouse.move(x, 350, { steps: 8 })
    if (cancel) await page.keyboard.press('Escape')
    await page.mouse.up()
  }
  await button(page, '形状').hover()
  await expect(button(page, '更多图形')).toBeVisible()
  await drag('五角星', false)
  const star = board(page).locator('[data-kind=star]')
  await expect(star).toHaveCount(1)
  const box = (await star.boundingBox())!
  expect(box.x + box.width / 2).toBeCloseTo(x, 0)
  expect(box.y + box.height / 2).toBeCloseTo(350, 0)
  await drag('分区', true)
  await expect(board(page).locator('[data-node]')).toHaveCount(1)
  await page.keyboard.press('Control+z')
  await expect(board(page).locator('[data-node]')).toHaveCount(0)
})

test('键盘展开更多图形，方向键选取表格行列，保存后仍能编辑', async ({ page }) => {
  const x = Math.round(page.viewportSize()!.width * .58)
  await page.keyboard.press('m')
  await expect(page.getByRole('tab', { name: '图形' })).toBeFocused()
  await button(page, '心形').click()
  await expect(board(page).locator('[data-kind=heart]')).toHaveCount(1)
  if (await page.getByRole('tab', { name: '图形' }).isVisible()) await page.keyboard.press('Escape')
  await button(page, '表格').focus()
  await page.keyboard.press('ArrowRight')
  await expect(button(page, '1 行 1 列')).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('Enter')
  await page.mouse.click(x, 570)
  await expect(board(page).locator('[data-cell]')).toHaveCount(6)
  await page.keyboard.press('Control+s')
  await expect(page.getByRole('status')).toContainText('画板已保存')
  const doc = JSON.parse(await readFile(join(dir, '项目画板.canvas'), 'utf8')) as CanvasDocument
  expect(doc.nodes).toMatchObject([{ shape: 'heart' }, { shape: 'table', rows: 2, cols: 3 }])
  await page.reload()
  await board(page).locator('[data-cell="1,1"]').dblclick()
  await expect(page.getByRole('textbox', { name: '编辑内容' })).toBeVisible()
})

test('模板可以分类搜索和放大预览，只有选择插入后才加入画板', async ({ page }) => {
  await button(page, '模板库').click()
  const gallery = page.getByRole('dialog', { name: '画板模板' })
  await gallery.getByRole('searchbox', { name: '搜索模板' }).fill('树状图')
  await button(page, '规划与分析').click()
  await expect(gallery).toContainText('没有找到匹配的模板')
  await button(page, '全部').click()
  await button(page, '预览「组织架构图」').click()
  await button(page, '放大预览').click()
  await page.keyboard.press('Escape')
  await expect(button(page, '预览「组织架构图」')).toBeFocused()
  await expect(gallery.getByRole('searchbox')).toHaveValue('树状图')
  await expect(board(page).locator('[data-node]')).toHaveCount(0)
  expect(await readdir(dir)).not.toContain('项目画板.canvas')
  await button(page, '预览「组织架构图」').click()
  await button(page, '插入模板').click()
  await expect(gallery).toHaveCount(0)
  await expect(board(page).getByText('项目小组', { exact: true })).toBeVisible()
  await expect(board(page).locator('svg[data-edge]')).toHaveCount(9)
  await page.keyboard.press('Control+z')
  await expect(board(page).locator('[data-node]')).toHaveCount(0)
})

test.describe('触摸工具栏', () => {
  test.use({ hasTouch: true })
  test('窄屏可以点开预设，矮屏的表情面板保持在视口内', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 640 })
    await button(page, '便签').tap()
    await button(page, '粉红色便签').tap()
    await page.touchscreen.tap(202, 242)
    await page.getByRole('textbox', { name: '编辑内容' }).fill('试试这个颜色')
    await page.keyboard.press('Control+Enter')
    await expect(board(page).locator('[data-kind=sticky] .wb-node-text')).toHaveText('试试这个颜色')
    await page.setViewportSize({ width: 620, height: 330 })
    await button(page, '素材库').tap()
    const panel = page.getByRole('group', { name: '素材库选项' })
    await expect(panel).toBeInViewport({ ratio: .99 })
    await button(page, '系统表情').tap()
    await button(page, '🚀').tap()
    await expect(panel).toHaveCount(0)
    await expect(board(page).locator('[data-kind=emoji]')).toHaveCount(1)
  })
})
