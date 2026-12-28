import { expect, test, type Page } from '@playwright/test'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { CanvasDocument } from '../../shared/board-types'

const id = process.env.SPACE_RUN_ID
if (!id || !/^[0-9a-f-]{36}$/.test(id)) throw new Error('缺少隔离测试库')
const root = join(tmpdir(), 'space-browser-' + id)
const project = '03_Projects/形状控制点'
const dir = join(root, 'Vault', project)
const path = join(dir, '项目画板.canvas')
const route = '/#projects?project=' + encodeURIComponent(project + '/项目主页.md') + '&view=canvas'
const btn = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const editor = (page: Page) => page.getByRole('textbox', { name: '编辑内容' })
const nodes = (page: Page) => page.locator('.wb-viewport [data-node]')
const saved = async () => JSON.parse(await readFile(path, 'utf8')) as CanvasDocument
async function drag(page: Page, x: number, y: number, endX: number, endY: number, button: 'left' | 'right' = 'left') {
  await page.mouse.move(x, y)
  await page.mouse.down({ button })
  await page.mouse.move(endX, endY, { steps: 8 })
  await page.mouse.up({ button })
}
async function save(page: Page) {
  await page.keyboard.press('Control+s')
  await expect(btn(page, '保存画板')).toHaveCount(0)
  await expect(page.getByRole('status')).toContainText('画板已保存')
}

test.beforeEach(async ({ page }) => {
  await mkdir(join(dir, '附件'), { recursive: true })
  await writeFile(join(dir, '项目主页.md'), '---\ntype: project\nstatus: active\n---\n# 创意画板\n')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto(route)
  await expect(btn(page, '模板')).toBeVisible()
})

test.afterEach(async () => { await rm(root, { recursive: true, force: true }) })


const grip = (page: Page) => page.locator('.wb-viewport [data-adjust]')
async function handle(page: Page) {
  await expect(grip(page)).toBeVisible()
  const b = (await grip(page).boundingBox())!
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 }
}

test('拖动梯形橙点调整斜边，编辑栏按需展开，撤销和重做各占一步', async ({ page, isMobile }) => {
  test.skip(isMobile, '鼠标面板')
  await btn(page, '形状').hover()
  await btn(page, '五角星').click()
  await page.mouse.click(400, 320)
  await expect(editor(page)).toBeFocused()
  await expect(btn(page, '字号')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(btn(page, '字号')).toHaveCount(0)
  const star = nodes(page).first()
  expect(await star.boundingBox()).toMatchObject({ width: 104, height: 100 })
  await expect(star.locator('svg.wb-vector')).toHaveAttribute('fill', '#ECE2FE')
  await btn(page, '更换形状').click()
  await btn(page, '梯形').click()
  const outline = star.locator('svg.wb-vector path').first()
  const old = await outline.getAttribute('d')
  const at = await handle(page)
  expect(at).toEqual({ x: 413, y: 345 })
  await drag(page, at.x, at.y, at.x + 60, at.y + 141)
  expect(await handle(page)).toEqual({ x: 439, y: 345 })
  await expect(outline).not.toHaveAttribute('d', old!)
  expect(await star.boundingBox()).toMatchObject({ x: 400, y: 320, width: 104, height: 100 })
  await page.keyboard.press('Control+z')
  await expect(outline).toHaveAttribute('d', old!)
  await page.keyboard.press('Control+Shift+z')
  await expect(outline).not.toHaveAttribute('d', old!)
  await save(page)
  expect((await saved()).nodes[0]).toMatchObject({ shape: 'trapezoid', adjust: { x: 0.375, y: 0.25 }, fill: '#FDE2E2' })
})

test('翻转并旋转的立方体由正面右上角调节两侧深度，取消拖动不改变轮廓，保存后可继续调节', async ({ page }) => {
  await writeFile(path, JSON.stringify({ spaceBoard: 1, nodes: [{
    id: 'cube', type: 'text', text: '立方', shape: 'cube', x: 0, y: 0, angle: 90, flipX: true,
    width: 128, height: 104, adjust: { x: 0.75, y: 0.25 }, fill: '#EFF0F1',
  }], edges: [] }))
  await page.reload()
  const cube = nodes(page).first()
  await cube.click()
  await expect(cube.locator('svg.wb-vector path')).toHaveCount(4)
  const at = await handle(page)
  const box = (await cube.boundingBox())!
  expect(at.x).toBeCloseTo(box.x + box.width * 0.75, 1)
  expect(at.y).toBeCloseTo(box.y + box.height * 0.25, 1)
  await page.mouse.move(at.x, at.y)
  await page.mouse.down()
  await page.mouse.move(at.x - 26, at.y + 32, { steps: 8 })
  expect(await handle(page)).toEqual({ x: at.x - 26, y: at.y + 32 })
  await page.keyboard.press('Escape')
  await page.mouse.up()
  expect(await handle(page)).toEqual(at)
  await drag(page, at.x, at.y, at.x - 26, at.y + 32)
  await save(page)
  expect((await saved()).nodes[0]).toMatchObject({ adjust: { x: 0.5, y: 0.5 }, angle: 90, flipX: true })
  await page.reload()
  await cube.click({ position: { x: 22, y: 24 } })
  expect(await handle(page)).toEqual({ x: at.x - 26, y: at.y + 32 })
})

test('拖出半透明标注尖角，全览、重开、选框外点击和 PNG 包含完整标注', async ({ page }) => {
  await writeFile(path, JSON.stringify({ spaceBoard: 1, nodes: [{
    id: 'bubble', type: 'text', text: '引用', shape: 'roundCallout', x: 0, y: 0, width: 100, height: 80,
    adjust: { x: .75, y: 1.15 }, fill: '#ECE2FE', color: '#935AF6', stroke: 2, opacity: .6,
  }], edges: [] }))
  await page.reload()
  const node = nodes(page).first()
  await node.click()
  const at = await handle(page)
  const rect = (await node.boundingBox())!
  await drag(page, at.x, at.y, rect.x + 50, rect.y + 200)
  const tip = await handle(page)
  expect(tip.x).toBeCloseTo(rect.x + 50, 1)
  expect(tip.y).toBeCloseTo(rect.y + 200, 1)
  expect(await node.boundingBox()).toEqual(rect)
  await save(page)
  await page.reload()
  await expect(node).toBeVisible()
  const moved = (await node.boundingBox())!
  expect(moved.y + moved.height * 2.5).toBeLessThan(page.viewportSize()!.height - 68)
  await page.mouse.click(moved.x + 50, moved.y + 155)
  const again = await handle(page)
  expect(again.y).toBeCloseTo(moved.y + 200, 1)
  await page.keyboard.press('Escape')
  await btn(page, '更多').click()
  await btn(page, '导出').click()
  await page.getByRole('checkbox', { name: '透明背景' }).check()
  const pending = page.waitForEvent('download')
  await btn(page, '导出 PNG').click()
  const png = await readFile(await (await pending).path())
  const pixels = await page.evaluate(async bytes => {
    const bitmap = await createImageBitmap(new Blob([new Uint8Array(bytes)], { type: 'image/png' }))
    const ctx = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d')!
    ctx.drawImage(bitmap, 0, 0)
    const pixel = (x: number, y: number) => ctx.getImageData(x, y, 1, 1).data[3]
    return { height: bitmap.height, tail: pixel(164, 444), after: pixel(164, 475), outside: pixel(195, 444) }
  }, [...png])
  expect(pixels.height).toBe(530)
  expect(pixels.tail).toBeGreaterThan(100)
  expect(pixels.tail).toBeLessThan(165)
  expect(pixels.after).toBe(0)
  expect(pixels.outside).toBe(0)
})

test('调节点与浮条、连线、双击和取消输入共用同一图形时不会相互遮挡', async ({ page, isMobile }) => {
  await writeFile(path, JSON.stringify({ spaceBoard: 1, nodes: [{
    id: 'bubble', type: 'text', text: '', shape: 'roundCallout', x: 0, y: 0, width: 100, height: 80,
    adjust: { x: .5, y: 1.2375 }, fill: '#ECE2FE', color: '#935AF6', stroke: 2,
  }], edges: [] }))
  await page.reload()
  const node = nodes(page).first()
  await node.click()
  const at = await handle(page)
  const bottom = (await page.locator('[data-port=bottom]').boundingBox())!
  expect(bottom.y + bottom.height / 2).toBeGreaterThan(at.y + 20)
  await page.mouse.dblclick(at.x, at.y)
  await expect(page.getByRole('toolbar', { name: '插入图形' })).toHaveCount(0)
  await node.dblclick()
  await expect(editor(page)).toBeFocused()
  await expect(btn(page, '字号')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(btn(page, '字号')).toHaveCount(0)
  await expect(btn(page, '更换形状')).toBeVisible()
  if (isMobile) {
    const size = page.viewportSize()!
    await drag(page, at.x, at.y, size.width / 2 - 55, 80)
    const point = await handle(page)
    const hit = await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.closest('[data-adjust]')?.getAttribute('data-adjust'), point)
    expect(hit).toBe('roundCallout')
  }
})

test('贴着任一边都能拉伸，Shift 拉动单边时等比缩放，撤销只退一步', async ({ page }) => {
  await writeFile(path, JSON.stringify({ spaceBoard: 1, nodes: [{
    id: 'wide', type: 'text', text: '', shape: 'round', x: 0, y: 0, width: 208, height: 100,
  }], edges: [] }))
  await page.reload()
  const node = nodes(page).first()
  await node.click()
  const b = (await node.boundingBox())!
  const x = b.x + b.width * .25
  await drag(page, x, b.y + 100, x, b.y + 132)
  expect(await node.boundingBox()).toMatchObject({ x: b.x, y: b.y, width: 208, height: 132 })
  await page.keyboard.down('Shift')
  await drag(page, b.x + 208, b.y + 32, b.x + 260, b.y + 32)
  await page.keyboard.up('Shift')
  expect(await node.boundingBox()).toMatchObject({ x: b.x, width: 260, height: 165 })
  await page.keyboard.press('Control+z')
  await save(page)
  expect((await saved()).nodes[0]).toMatchObject({ width: 208, height: 132 })
})
