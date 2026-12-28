import { expect, test, type Page } from '@playwright/test'
import { mkdir, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const id = process.env.SPACE_RUN_ID
if (!id || !/^[0-9a-f-]{36}$/.test(id)) throw new Error('缺少隔离测试库')
const root = join(tmpdir(), 'space-browser-' + id)
const project = '03_Projects/离线模板'
const dir = join(root, 'Vault', project)
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const gallery = (page: Page) => page.getByRole('dialog', { name: '画板模板' })
const board = (page: Page) => page.locator('.wb-viewport')

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await mkdir(dir, { recursive: true })
  await writeFile(join(dir, '项目主页.md'), '---\ntype: project\nstatus: active\n---\n# 离线模板\n')
  await page.goto('/#projects?project=' + encodeURIComponent(project + '/项目主页.md') + '&view=canvas')
  await button(page, '模板').click()
  await expect(gallery(page)).toBeVisible()
})
test.afterEach(async () => { await rm(root, { recursive: true, force: true }) })

test('保留关键词切换至全部模板，支持键盘预览和快捷插入，输入法确认不插入', async ({ page }) => {
  const dialog = gallery(page)
  const search = dialog.getByRole('searchbox')
  await button(page, '演示汇报').click()
  await search.fill('kanban')
  await button(page, '在全部模板中搜索').click()
  await expect(search).toHaveValue('kanban')
  await expect(search).toBeFocused()
  await search.dispatchEvent('keydown', { key: 'Enter', ctrlKey: true, isComposing: true, bubbles: true })
  await expect(dialog.getByRole('heading')).toHaveText('模板库')
  await search.press('ArrowDown')
  await expect(button(page, '预览「任务看板」')).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(dialog.getByRole('heading')).toHaveText('任务看板')
  await expect(board(page).locator('[data-node]')).toHaveCount(0)
  await page.keyboard.press('Control+Enter')
  await expect(dialog).toHaveCount(0)
  await expect(board(page).locator('[data-kind=sticky]').first()).toBeVisible()
  await page.keyboard.press('Control+z')
  await expect(board(page).locator('[data-node]')).toHaveCount(0)
  await button(page, '模板').click()
  await search.fill('ER 图')
  await search.press('Control+Enter')
  await expect(board(page).locator('[data-kind=table]')).toHaveCount(3)
  await expect(board(page).locator('svg[data-edge]')).toHaveCount(2)
})

test('推荐卡片在桌面悬停和窄屏都可直接使用，插入后整组撤销', async ({ page, isMobile }) => {
  if (!isMobile) await page.setViewportSize({ width: 2048, height: 970 })
  const dialog = gallery(page)
  await expect(dialog.getByRole('heading')).toHaveText('模板库')
  await expect(button(page, '推荐')).toHaveAttribute('aria-pressed', 'true')
  const card = dialog.getByRole('article').filter({ has: button(page, '思维导图') })
  const actions = card.getByText(/^(预览|使用)$/)
  if (!isMobile) {
    expect(await dialog.boundingBox()).toMatchObject({ width: 1166, height: 822 })
    expect(await card.boundingBox()).toMatchObject({ width: 208, height: 226 })
    await card.hover()
  }
  await expect(actions).toHaveCount(2)
  for (const button of await actions.all()) {
    await expect(button).toBeInViewport({ ratio: .99 })
    await expect(button).toHaveCSS('opacity', '1')
  }
  await card.getByText('使用', { exact: true }).click()
  await expect(board(page).locator('[data-kind=mind]')).toHaveCount(13)
  await page.keyboard.press('Control+z')
  await expect(board(page).locator('[data-node]')).toHaveCount(0)
})

test('前后预览仅遍历搜索结果，键盘抵达边界不循环，分两次退出且不写画板', async ({ page }) => {
  const dialog = gallery(page)
  const input = dialog.getByRole('searchbox', { name: '搜索模板' })
  const preview = button(page, '预览「组织架构图」')
  const heading = dialog.getByRole('heading')
  const previous = button(page, '上一个')
  const next = button(page, '下一个')
  await input.fill('架构图')
  await preview.click()
  await expect(heading).toHaveText('组织架构图')
  await expect(previous).toBeDisabled()
  await page.keyboard.press('ArrowRight')
  await expect(heading).toHaveText('系统架构图')
  await expect(next).toBeDisabled()
  await page.keyboard.press('ArrowRight')
  await expect(heading).toHaveText('系统架构图')
  await previous.click()
  await expect(heading).toHaveText('组织架构图')
  await next.click()
  await page.keyboard.press('ArrowLeft')
  await expect(heading).toHaveText('组织架构图')
  await page.keyboard.press('Escape')
  await expect(input).toHaveValue('架构图')
  await expect(preview).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect(board(page).locator('[data-node]')).toHaveCount(0)
  expect(await readdir(dir)).not.toContain('项目画板.canvas')
})

test('预览平移、缩放及复位不影响画板，使用后仍能编辑、保存和重开', async ({ page }) => {
  const dialog = gallery(page)
  await button(page, '研发制图').click()
  await dialog.getByRole('searchbox').fill('泳道')
  await dialog.getByRole('searchbox').press('Enter')
  await expect(dialog.getByRole('heading')).toHaveText('泳道图')
  const node = dialog.locator('[data-node]').first()
  const initial = (await node.boundingBox())!
  const stage = page.getByRole('group', { name: '模板预览' })
  const box = (await stage.boundingBox())!
  const x = box.x + box.width / 2
  const y = box.y + box.height / 2
  await page.mouse.move(x, y)
  await page.mouse.wheel(0, -150)
  await expect.poll(async () => (await node.boundingBox())!.width).toBeGreaterThan(initial.width)
  const start = (await node.boundingBox())!
  await page.mouse.down()
  await page.mouse.move(x + 40, y + 20, { steps: 4 })
  await page.mouse.up()
  await expect.poll(async () => (await node.boundingBox())!.x).toBeCloseTo(start.x + 40, 0)
  await button(page, '适应预览').click()
  expect((await node.boundingBox())!.width).toBeCloseTo(initial.width, 0)
  expect((await node.boundingBox())!.x).toBeCloseTo(initial.x, 0)
  await expect(board(page).locator('[data-node]')).toHaveCount(0)
  await dialog.getByText('使用模板', { exact: true }).click()
  const firstStep = board(page).locator('[data-node]').filter({ hasText: '提交借阅申请' })
  const lines = await firstStep.getByText('提交借阅申请', { exact: true }).evaluate(el => {
    const range = document.createRange()
    range.selectNodeContents(el)
    return range.getClientRects().length
  })
  expect(lines).toBe(1)
  await firstStep.dblclick()
  await page.getByRole('textbox', { name: '编辑内容' }).fill('提交预约')
  await page.keyboard.press('Control+Enter')
  await page.keyboard.press('Control+s')
  await expect(page.getByRole('status')).toContainText('画板已保存')
  await page.reload()
  await expect(board(page).getByText('提交预约', { exact: true })).toBeVisible()
  await expect(board(page).locator('svg[data-edge]').first()).toBeAttached()
})

test.describe('触摸预览', () => {
  test.use({ hasTouch: true })
  test('窄屏可双指放大，横屏仍可切换和返回', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 560 })
    await button(page, '演示汇报').tap()
    await button(page, '预览「金字塔图」').tap()
    const node = gallery(page).locator('[data-kind=triangle]')
    const original = (await node.boundingBox())!
    const device = await page.context().newCDPSession(page)
    await device.send('Input.dispatchTouchEvent', { type: 'touchStart',
      touchPoints: [{ id: 1, x: 120, y: 240 }, { id: 2, x: 200, y: 240 }] })
    await device.send('Input.dispatchTouchEvent', { type: 'touchMove',
      touchPoints: [{ id: 1, x: 80, y: 240 }, { id: 2, x: 240, y: 240 }] })
    await device.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await expect.poll(async () => (await node.boundingBox())!.width).toBeGreaterThan(original.width * 1.5)
    await page.setViewportSize({ width: 620, height: 330 })
    for (const name of ['返回模板库', '上一个', '下一个', '插入模板', '适应预览']) {
      await expect(button(page, name)).toBeInViewport({ ratio: .99 })
    }
    await button(page, '适应预览').tap()
    const zoom = (await button(page, '缩小预览').boundingBox())!
    const bottom = (await gallery(page).locator('[data-kind=round]').last().boundingBox())!
    expect(bottom.y + bottom.height <= zoom.y || bottom.x + bottom.width <= zoom.x).toBe(true)
    await button(page, '返回模板库').tap()
    await expect(button(page, '演示汇报')).toHaveAttribute('aria-pressed', 'true')
    await gallery(page).getByRole('button', { name: '关闭' }).tap()
    await expect(gallery(page)).toHaveCount(0)
  })
})
