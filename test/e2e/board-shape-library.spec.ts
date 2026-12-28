import { expect, test, type Page } from '@playwright/test'
import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { CanvasDocument } from '../../shared/board-types'

const id = process.env.SPACE_RUN_ID
if (!id || !/^[0-9a-f-]{36}$/.test(id)) throw new Error('缺少隔离测试库')
const root = join(tmpdir(), 'space-browser-' + id)
const project = '03_Projects/图形库'
const dir = join(root, 'Vault', project)
const route = '/#projects?project=' + encodeURIComponent(project + '/项目主页.md') + '&view=canvas'
const library = (page: Page) => page.getByRole('complementary', { name: '更多图形' })
const button = (page: Page, name: string) => library(page).getByRole('button', { name, exact: true })
const search = (page: Page) => library(page).getByRole('searchbox')
const board = (page: Page) => page.locator('.wb-viewport')

test.beforeEach(async ({ page }) => {
  await mkdir(dir, { recursive: true })
  await writeFile(join(dir, '项目主页.md'), '---\ntype: project\nstatus: active\n---\n# 图形库\n')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto(route)
  await expect(page.getByRole('toolbar', { name: '绘图工具' })).toBeVisible()
})
test.afterEach(async ({ page }) => {
  await page.close()
  await rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
})

test('M 展开图形库，检索临时展开折叠的分类，退出或切换素材都不会写画板', async ({ page }) => {
  await page.keyboard.press('m')
  const panel = library(page)
  await expect(panel.getByRole('tab', { name: '图形' })).toBeFocused()
  await expect(panel).toBeInViewport({ ratio: .99 })
  expect((await panel.boundingBox())!.width).toBe(260)
  const clipped = await panel.locator('[data-library-item] > svg').evaluateAll(icons => icons.flatMap(icon => {
    const { x, y, width, height } = (icon as SVGSVGElement).getBBox()
    return x < 0 || y < 0 || x + width > 22 || y + height > 22 ? [icon.parentElement!.getAttribute('aria-label')] : []
  }))
  expect(clipped).toEqual([])
  await button(page, '收起更多图形').press('ArrowDown')
  await expect(search(page)).toBeFocused()
  await button(page, '基础').click()
  await expect(button(page, '立方体')).toBeHidden()
  await search(page).fill('立方体')
  await search(page).press('ArrowDown')
  await expect(button(page, '立方体')).toBeFocused()
  await search(page).fill('没有这个图形')
  await expect(panel).toContainText('没有找到')
  await button(page, '清空搜索').click()
  await expect(button(page, '立方体')).toBeHidden()
  await panel.getByRole('tab', { name: '图形' }).press('ArrowRight')
  await expect(panel.getByRole('tab', { name: '素材', selected: true })).toBeFocused()
  await search(page).fill('火箭')
  await expect(button(page, '火箭')).toBeVisible()
  await search(page).press('Escape')
  await expect(search(page)).toHaveValue('')
  await page.keyboard.press('Escape')
  await expect(panel).toBeHidden()
  expect(await readdir(dir)).not.toContain('项目画板.canvas')
})

test('点击类图立即插入一张可编辑的三行表格，保存重开保留首行和属性', async ({ page }) => {
  await page.getByRole('button', { name: '形状', exact: true }).click()
  await page.getByRole('button', { name: '更多图形', exact: true }).click()
  await search(page).fill('类图 class')
  await button(page, '类').click()
  const editor = page.getByRole('textbox', { name: '编辑内容' })
  await expect(editor).toHaveValue('Class')
  await editor.fill('Order')
  await editor.press('Control+Enter')
  await expect(board(page).locator('[data-cell]')).toHaveCount(3)
  await page.keyboard.press('Control+s')
  await expect(page.getByRole('status')).toContainText('画板已保存')
  const doc = JSON.parse(await readFile(join(dir, '项目画板.canvas'), 'utf8')) as CanvasDocument
  expect(doc.nodes).toMatchObject([{ shape: 'table', text: 'Order\n+ field: type\n+ method(type): type', headerRow: true }])
  await page.reload()
  await expect(board(page).locator('[data-cell="0,0"]')).toHaveText('Order')
  await expect(board(page).locator('[data-cell="1,0"]')).toHaveText('+ field: type')
})

test('图形拖动释放在指针位置只加入一次，回到侧栏或按 Esc 取消都不留图元', async ({ page }) => {
  await page.keyboard.press('m')
  const point = { x: Math.round(page.viewportSize()!.width * .82), y: 324 }
  const cube = button(page, '立方体')
  const drag = async () => {
    await cube.hover()
    await expect(library(page).getByRole('tooltip')).toHaveText('立方体')
    await page.mouse.down()
    await page.mouse.move(point.x, point.y, { steps: 8 })
  }
  await drag()
  await page.mouse.move(128, 324)
  await page.mouse.up()
  await expect(board(page).locator('[data-node]')).toHaveCount(0)
  await drag()
  await page.keyboard.press('Escape')
  await page.mouse.up()
  await expect(board(page).locator('[data-node]')).toHaveCount(0)
  await drag()
  await page.mouse.up()
  const placed = board(page).locator('[data-kind=cube]')
  await expect(placed).toHaveCount(1)
  const box = (await placed.boundingBox())!
  expect(box.x + box.width / 2).toBeCloseTo(point.x, 0)
  expect(box.y + box.height / 2).toBeCloseTo(point.y, 0)
  await page.keyboard.press('Control+z')
  await expect(board(page).locator('[data-node]')).toHaveCount(0)
})

test.describe('触屏图形库', () => {
  test.use({ hasTouch: true })

  test('纵向滑动可浏览图形，横向拖出生命线后移动角色仍带动完整虚线', async ({ page }) => {
    await page.keyboard.press('m')
    const panel = library(page)
    await expect(panel).toBeVisible()
    const device = await page.context().newCDPSession(page)
    async function swipe(x: number, y: number, dx: number, dy: number) {
      await device.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
      for (let i = 1; i <= 8; i++) {
        await device.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + dx * i / 8, y: y + dy * i / 8 }] })
      }
      await device.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    }
    await swipe(128, 460, 0, -160)
    await expect.poll(() => panel.getByRole('tabpanel').evaluate(el => el.scrollTop)).toBeGreaterThan(40)
    await expect(board(page).locator('[data-node]')).toHaveCount(0)
    await search(page).fill('Actor')
    const source = (await button(page, '执行者生命线').boundingBox())!
    const x = source.x + source.width / 2, y = source.y + source.height / 2
    await swipe(x, y, Math.round(page.viewportSize()!.width * .8 - x), 128)
    if (await panel.isVisible()) await button(page, '收起更多图形').tap()
    const actor = board(page).locator('[data-kind=actor]')
    const segment = board(page).locator('.wb-line-hit')
    await expect(actor).toHaveCount(1)
    await expect(segment).toHaveCount(1)
    const icon = (await actor.boundingBox())!
    const line = (await segment.boundingBox())!
    await swipe(icon.x + icon.width / 2, icon.y + icon.height / 2, -50, 30)
    await expect.poll(async () => (await actor.boundingBox())!.x).toBeCloseTo(icon.x - 50, 0)
    const after = (await segment.boundingBox())!
    expect(after.x).toBeCloseTo(line.x - 50, 0)
    expect(after.height).toBeCloseTo(line.height, 0)
  })
})

test('泳道用原生行列整理图形，插入、重排和重开后图形仍在各自泳道内',async ({page,isMobile})=>{
  test.skip(isMobile,'键鼠拖动')
  await page.keyboard.press('m')
  await button(page,'垂直泳道').click()
  const lane = board(page).locator('[data-swimlane="vertical"]')
  await expect(lane.locator('[data-cell="0,0"]')).toHaveText('垂直泳道')
  await button(page, '收起更多图形').click()
  await expect(library(page)).toBeHidden()
  await expect(lane).toBeVisible()
  const p = (await lane.boundingBox())!
  await page.keyboard.press('s')
  await page.mouse.click(p.x+p.width*.16,p.y+p.height*.5)
  await page.keyboard.press('Escape')
  const shape = board(page).locator('[data-kind="rect"]')
  await expect(shape).toHaveCount(1)
  const before = (await shape.boundingBox())!
  await lane.locator('[data-cell="2,1"]').click()
  const col = page.getByRole('button',{name:'选中第 1 列'})
  await col.click()
  await expect(lane.locator('[data-cell][data-active]')).toHaveCount(2)
  await expect(lane.locator('[data-cell="0,0"]')).not.toHaveAttribute('data-active','true')
  const grip = (await col.boundingBox())!
  await page.mouse.move(grip.x + grip.width / 2,grip.y + grip.height / 2)
  await page.mouse.down()
  await page.mouse.move(p.x+p.width-8,grip.y+grip.height/2,{steps:8})
  await page.mouse.up()
  const after = (await shape.boundingBox())!
  expect(Math.abs((after.x-before.x)-p.width/2)).toBeLessThan(1)
  await page.keyboard.press('Control+z')
  expect((await shape.boundingBox())!.x).toBeCloseTo(before.x)
  await page.keyboard.press('Control+Shift+z')
  await lane.locator('[data-cell="2,0"]').click()
  await page.locator('[data-table-insert=col][data-index="1"]').click()
  expect(Math.abs((await shape.boundingBox())!.x-after.x-p.width/2)).toBeLessThan(1)
  await page.keyboard.press('Control+s')
  await expect(page.getByRole('status')).toContainText('画板已保存')
  await page.reload()
  await expect(lane.locator('[data-cell="1,2"]')).toHaveText('泳道')
  await expect(lane.locator('[data-cell="0,0"]')).toHaveText('垂直泳道')
  const last = (await lane.locator('[data-cell="2,2"]').boundingBox())!
  const saved = (await shape.boundingBox())!
  expect(saved.x).toBeGreaterThan(last.x)
  expect(saved.x+saved.width).toBeLessThan(last.x+last.width)
})
