import { expect, test } from '@playwright/test'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { CanvasDocument, CanvasNode } from '../../shared/board-types'

const id = process.env.SPACE_RUN_ID
if (!id || !/^[0-9a-f-]{36}$/.test(id)) throw new Error('缺少隔离测试库')
const root = join(tmpdir(), 'space-browser-' + id)
const project = '03_Projects/便签样式'
const dir = join(root, 'Vault', project)
const path = join(dir, '项目画板.canvas')
const route = '/#projects?project=' + encodeURIComponent(project + '/项目主页.md') + '&view=canvas'
const note: CanvasNode = { id: 'a', type: 'text', text: '', shape: 'sticky', autoSize: true,
  x: 0, y: 0, width: 160, height: 160, signature: '小陈', fill: '#FEF1CE' }

test.beforeEach(async ({ page }) => {
  await mkdir(dir, { recursive: true })
  await writeFile(join(dir, '项目主页.md'), '---\ntype: project\nstatus: active\n---\n# 便签样式\n')
  await writeFile(path, JSON.stringify({ spaceBoard: 1, nodes: [note], edges: [] }))
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto(route)
  await expect(page.locator('[data-node=a]')).toBeVisible()
})

test.afterEach(async ({ page }) => {
  await page.close()
  await rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
})

test('便签字号下拉对齐字号框，切换自动与固定时保持原有正文和署名', async ({ page, isMobile }) => {
  const card = page.locator('[data-node=a]')
  await card.click()
  if (!isMobile) {
    // 默认只露出四角和加号，悬停左下角时仍可自由旋转。
    const rotate = page.locator('.wb-box [data-rotate]')
    expect(await rotate.evaluate(el => getComputedStyle(el).opacity)).toBe('0')
    await page.locator('[data-resize=sw]').hover()
    await expect(rotate).toHaveCSS('opacity', '1')
    await rotate.hover()
    await expect(rotate).toHaveCSS('opacity', '1')
    // 放在左上区域，浮条须避开左侧工具，也给下方的续写预览留出空间。
    const box = (await card.boundingBox())!
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await page.mouse.down()
    await page.mouse.move(180, 260, { steps: 8 })
    await page.mouse.up()
    expect((await card.boundingBox())!.y).toBeLessThan(240)
  }
  const bar = page.getByRole('toolbar', { name: '编辑所选内容' })
  const trigger = bar.getByRole('button', { name: '字号', exact: true })
  const menu = page.getByRole('menu', { name: '格式选项' })
  await trigger.click()
  await expect(menu.getByRole('button')).toHaveText(['自动', '12', '14', '18', '24', '36', '48', '72', '96'])
  await expect(menu.getByRole('button', { name: '自动' })).toHaveAttribute('aria-pressed', 'true')
  const options = (await menu.boundingBox())!
  const button = (await bar.locator('.wb-font-value').boundingBox())!
  expect(Math.abs(options.width - 74)).toBeLessThanOrEqual(1)
  expect(Math.abs(options.x + options.width / 2 - button.x - button.width / 2)).toBeLessThanOrEqual(1)
  expect((await menu.getByRole('button', { name: '36' }).boundingBox())!.height).toBe(32)
  const toolbar = (await bar.boundingBox())!
  expect(toolbar.height).toBe(40)
  expect(toolbar.x).toBeGreaterThan(0)
  expect(toolbar.x + toolbar.width).toBeLessThan(page.viewportSize()!.width)
  if (!isMobile) {
    expect(toolbar.x).toBeGreaterThanOrEqual(80)
    expect(Math.abs(toolbar.width - 336)).toBeLessThanOrEqual(2)
    expect((await card.boundingBox())!.y - toolbar.y - toolbar.height).toBeCloseTo(34, 0)
  }
  await menu.getByRole('button', { name: '36' }).click()
  await expect(card.locator('.wb-text-area')).toHaveCSS('font-size', '36px')
  await trigger.click()
  await expect(menu.getByRole('button', { name: '36' })).toHaveAttribute('aria-pressed', 'true')
  await menu.getByRole('button', { name: '自动' }).click()
  await expect(card.locator('.wb-text-area')).toHaveCSS('font-size', '24px')
  const custom = bar.getByRole('spinbutton', { name: '自定义字号' })
  await custom.fill('22')
  await custom.press('Enter')
  await expect(card.locator('.wb-text-area')).toHaveCSS('font-size', '22px')
  await expect(card.locator('.wb-signature')).toHaveText('小陈')
})

test('空便签仅在单选悬停和编辑时提示输入，署名开关改变正文中心，提示不写入文件', async ({ page }) => {
  const card = page.locator('[data-node=a]')
  const body = card.locator('.wb-node-text')
  const hint = () => body.evaluate(el => getComputedStyle(el, '::before').content)
  const center = async () => {
    const text = (await body.boundingBox())!
    return text.y + text.height / 2 - (await card.boundingBox())!.y
  }
  await card.hover()
  expect(await hint()).toBe('none')
  await card.click()
  await card.hover()
  await expect.poll(hint, { timeout: 1200 }).toBe('"输入文本"')
  expect(await center()).toBeCloseTo(70, 0)
  await page.mouse.move(125, 146)
  expect(await hint()).toBe('none')
  await page.getByRole('button', { name: '隐藏署名' }).click()
  await card.hover()
  expect(await center()).toBeCloseTo(80, 0)
  await card.dblclick()
  const editor = page.getByRole('textbox', { name: '编辑内容' })
  await expect(editor).toHaveAttribute('placeholder', '输入文本')
  await expect(editor).toHaveCSS('font-size', '24px')
  expect(await hint()).toBe('none')
  await page.keyboard.press('Control+s')
  await expect.poll(async () => {
    const doc = JSON.parse(await readFile(path, 'utf8')) as CanvasDocument
    const saved = doc.nodes[0]
    return { id: saved.id, text: saved.type === 'text' && saved.text, signature: saved.signature }
  }).toEqual({ id: 'a', text: '', signature: undefined })
})
