import { expect, test, type Page } from '@playwright/test'
import { mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { CanvasDocument, CanvasNode } from '../../shared/board-types'

const id = process.env.SPACE_RUN_ID
if (!id || !/^[0-9a-f-]{36}$/.test(id)) throw new Error('缺少隔离测试库')
const root = join(tmpdir(), 'space-browser-' + id)
const project = '03_Projects/连线全览'
const dir = join(root, 'Vault', project)
const route = '/#projects?project=' + encodeURIComponent(project + '/项目主页.md') + '&view=canvas'
const anchor = (id: string, x: number): CanvasNode =>
  ({ id, type: 'text', shape: 'anchor', text: '', x, y: 0, width: 1, height: 1 })
const line = (page: Page) => page.locator('.wb-viewport .wb-line-hit')
const lineBox = (page: Page) => line(page).evaluate(el => {
  const { x, y, width, height } = el.getBoundingClientRect()
  return { x, y, width, height }
})

async function openBoard(page: Page, doc: CanvasDocument) {
  await mkdir(dir, { recursive: true })
  await writeFile(join(dir, '项目主页.md'), '---\ntype: project\nstatus: active\n---\n# 连线全览\n')
  await writeFile(join(dir, '项目画板.canvas'), JSON.stringify(doc))
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto(route)
  await expect(line(page)).toBeAttached()
}

test.afterEach(async ({ page }) => {
  await page.close()
  await rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
})

test('框选长直线中段后缩放到选中，视口包含两端且不受远端未选图形影响', async ({ page, isMobile }) => {
  if (!isMobile) await page.setViewportSize({ width: 1280, height: 720 })
  await openBoard(page, {
    spaceBoard: 1, nodes: [anchor('a', 0), anchor('b', 2200),
      { id: 'c', type: 'text', shape: 'rect', text: '远处', x: 4200, y: -50, width: 100, height: 100 }],
    edges: [{ id: 'ab', fromNode: 'a', toNode: 'b', line: 'straight' }],
  })
  const { x, y, width } = await lineBox(page)
  await page.mouse.move(x + width / 2 - 10, y - 35)
  await page.mouse.down()
  await page.mouse.move(x + width / 2 + 10, y + 35, { steps: 4 })
  await page.mouse.up()
  await expect(page.locator('[data-end=to]')).toBeVisible()
  await page.keyboard.press('Shift+2')
  const fitted = await lineBox(page)
  expect(fitted.x).toBeGreaterThan(50)
  expect(fitted.x + fitted.width).toBeLessThan(page.viewportSize()!.width - 50)
  expect(fitted.width).toBeGreaterThan(width * 1.5)
})

test('打开和全览都容纳曲线和多行说明，Ctrl 只框端点时不选中曲线', async ({ page }) => {
  await openBoard(page, {
    spaceBoard: 1, nodes: [anchor('a', 0), anchor('b', 500)],
    edges: [{ id: 'ab', fromNode: 'a', toNode: 'b', line: 'curve', control: { x: 250, y: -1800 },
      label: '标注\n'.repeat(30) + '末行', labelOffset: -100 }],
  })
  const caption = page.locator('.wb-viewport .wb-line-label')
  async function checkBounds() {
    const curve = await lineBox(page)
    expect(curve.y).toBeGreaterThan(50)
    expect(curve.y + curve.height).toBeLessThan(page.viewportSize()!.height - 50)
    expect((await caption.boundingBox())!.y).toBeGreaterThan(50)
  }
  await checkBounds()
  await page.keyboard.press('0')
  expect((await lineBox(page)).y).toBeLessThan(0)
  await page.keyboard.press('Shift+1')
  await checkBounds()

  // Ctrl 框住底边的两个端点，但没有包住曲线。
  const { x, y, width, height } = await lineBox(page)
  await page.keyboard.down('Control')
  await page.mouse.move(x - 14, y + height - 20)
  await page.mouse.down()
  await page.mouse.move(x + width + 14, y + height + 20, { steps: 4 })
  await expect(page.locator('.wb-marquee')).toBeVisible()
  await page.mouse.up()
  await page.keyboard.up('Control')
  await expect(page.locator('[data-end=to]')).toHaveCount(0)
})
