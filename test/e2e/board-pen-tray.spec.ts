import { expect, test, type Page } from '@playwright/test'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { CanvasDocument } from '../../shared/board-types'

const id = process.env.SPACE_RUN_ID
if (!id || !/^[0-9a-f-]{36}$/.test(id)) throw new Error('缺少隔离测试库')
const root = join(tmpdir(), 'space-browser-' + id)
const project = '03_Projects/画笔'
const dir = join(root, 'Vault', project)
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const tray = (page: Page) => page.getByRole('toolbar', { name: '画笔工具' })
const slider = (page: Page) => page.getByRole('slider', { name: '粗细' })

async function draw(page: Page, y: number) {
  await page.mouse.move(110, y)
  await page.mouse.down()
  await page.mouse.move(250, y, { steps: 5 })
  await page.mouse.up()
}

async function save(page: Page) {
  await page.keyboard.press('Control+s')
  await expect(page.getByRole('status')).toContainText('画板已保存')
  return JSON.parse(await readFile(join(dir, '项目画板.canvas'), 'utf8')) as CanvasDocument
}

test.beforeEach(async ({ page }) => {
  await mkdir(dir, { recursive: true })
  await writeFile(join(dir, '项目主页.md'), '---\ntype: project\nstatus: active\n---\n# 画笔\n')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/#projects?project=' + encodeURIComponent(project + '/项目主页.md') + '&view=canvas')
  await expect(button(page, '模板')).toBeVisible()
})
test.afterEach(async ({ page }) => {
  await page.close()
  await rm(root, { recursive: true, force: true, maxRetries: 3 })
})

test('画笔单击即画，切换笔型和退出再进入时保留各自颜色和粗细', async ({ page }) => {
  await button(page, '画笔').click()
  await draw(page, 130)
  await expect(tray(page)).toBeVisible()
  await expect(button(page, '普通画笔')).toHaveAttribute('aria-pressed', 'true')
  await button(page, '粗细').click()
  await expect(slider(page)).toHaveValue('2')
  await slider(page).press('ArrowRight')
  await expect(slider(page)).toHaveValue('3')
  await button(page, '颜色').click()
  await expect(slider(page)).toHaveCount(0)
  await expect(button(page, '红色')).toHaveAttribute('aria-pressed', 'true')
  await button(page, '蓝色').click()
  await draw(page, 200)

  await page.keyboard.press('Shift+p')
  await expect(button(page, '荧光笔')).toHaveAttribute('aria-pressed', 'true')
  await draw(page, 270)
  await button(page, '颜色').click()
  await page.getByLabel('自定义颜色').fill('#018568')
  await button(page, '粗细').click()
  await expect(slider(page)).toHaveValue('24')
  await slider(page).press('ArrowLeft')
  await page.keyboard.press('p')
  await expect(slider(page)).toHaveCount(0)
  await draw(page, 340)
  await button(page, '退出画笔').click()
  await expect(tray(page)).toHaveCount(0)
  await page.keyboard.press('Shift+p')
  await draw(page, 410)

  await page.keyboard.press('e')
  await expect(button(page, '橡皮擦')).toHaveAttribute('aria-pressed', 'true')
  await expect(button(page, '粗细')).toBeDisabled()
  await expect(button(page, '颜色')).toBeDisabled()
  await page.mouse.click(180, 410)
  await expect(page.locator('.wb-viewport [data-node]')).toHaveCount(4)
  await page.keyboard.press('Control+z')
  await page.keyboard.press('Escape')
  await expect(tray(page)).toHaveCount(0)
  expect((await save(page)).nodes).toMatchObject([
    { color: '#F54A45', stroke: 2 },
    { color: '#3370FF', stroke: 3 },
    { color: '#FFD51A', stroke: 24, highlighter: true, opacity: .4 },
    { color: '#3370FF', stroke: 3 },
    { color: '#018568', stroke: 23, highlighter: true, opacity: .4 },
  ])
})

test.describe('触摸笔盒', () => {
  test.use({ hasTouch: true })
  test('首次轻点即可开启，展开颜色和滑杆不遮挡画布底栏，点击画布仍能落笔', async ({ page }) => {
    await button(page, '画笔').tap()
    await expect(tray(page)).toBeInViewport({ ratio: 1 })
    await expect(button(page, '普通画笔')).toHaveAttribute('aria-pressed', 'true')
    const box = (await tray(page).boundingBox())!
    const undo = (await button(page, '撤销').boundingBox())!
    expect(box.y + box.height <= undo.y || box.x + box.width <= undo.x).toBe(true)
    await button(page, '荧光笔').tap()
    await button(page, '颜色').tap()
    await expect(button(page, '黄色')).toHaveAttribute('aria-pressed', 'true')
    await expect(page.getByLabel('自定义颜色')).toBeInViewport({ ratio: 1 })
    await button(page, '绿色').tap()
    await button(page, '粗细').tap()
    await expect(slider(page)).toBeInViewport({ ratio: 1 })
    await slider(page).tap({ position: { x: 125, y: 10 } })
    const width = Number(await slider(page).inputValue())
    expect(width).toBeGreaterThan(24)
    await page.touchscreen.tap(180, 250)
    await expect(slider(page)).toHaveCount(0)
    await page.touchscreen.tap(200, 350)
    await button(page, '退出画笔').tap()
    expect((await save(page)).nodes).toMatchObject([
      { color: '#34C724', stroke: width, highlighter: true },
      { color: '#34C724', stroke: width, highlighter: true },
    ])
  })
})

test('矮屏笔盒和凸起的笔尖避开左侧工具，Esc 逐层关闭粗细和画笔', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 560 })
  await page.keyboard.press('p')
  await expect(tray(page)).toBeVisible()
  const rail = (await page.getByRole('toolbar', { name: '绘图工具' }).boundingBox())!
  const pencil = button(page, '普通画笔').locator('svg')
  const tip = (await pencil.boundingBox())!
  expect(tip.y).toBeGreaterThan(rail.y + rail.height)
  await button(page, '粗细').click()
  await slider(page).press('Escape')
  await expect(slider(page)).toHaveCount(0)
  await expect(button(page, '粗细')).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(tray(page)).toHaveCount(0)
})
