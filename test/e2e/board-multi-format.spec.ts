import { expect, test, type Page } from '@playwright/test'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { CanvasDocument } from '../../shared/board-types'

const id = process.env.SPACE_RUN_ID
if (!id || !/^[0-9a-f-]{36}$/.test(id)) throw new Error('缺少隔离测试库')
const root = join(tmpdir(), 'space-browser-' + id)
const project = '03_Projects/多选格式'
const dir = join(root, 'Vault', project)
const path = join(dir, '项目画板.canvas')
const route = '/#projects?project=' + encodeURIComponent(project + '/项目主页.md') + '&view=canvas'

test.afterEach(async ({ page }) => {
  await page.close()
  await rm(root, { recursive: true, force: true, maxRetries: 5 })
})

async function openBoard(page: Page, doc: CanvasDocument) {
  await mkdir(join(dir, '附件'), { recursive: true })
  await writeFile(join(dir, '项目主页.md'), '---\ntype: project\nstatus: active\n---\n# 多选格式\n')
  await writeFile(path, JSON.stringify(doc))
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto(route)
  await expect(page.locator('.wb-viewport [data-node]')).toHaveCount(doc.nodes.length)
  await expect(page.locator('#splash')).toHaveCount(0)
}

test('多选有字矩形可直接预览、统一图形与文字外观，整批撤销并重开', async ({ page, isMobile }) => {
  if (isMobile) await page.setViewportSize({ width: 320, height: 600 })
  await openBoard(page, { spaceBoard: 1, edges: [], nodes: ['甲', '乙'].map((text, i) => ({
    id: 'box' + i, type: 'text', shape: 'rect', text, x: 150 + i * 180, y: 330, width: 120, height: 80,
    fill: '#E1EAFF', color: '#4C82FF', size: 14,
  })) })
  const nodes = page.locator('.wb-viewport [data-node]')
  await page.keyboard.press('Control+a')
  const bar = page.getByRole('toolbar', { name: '编辑所选内容' })
  const btn = (name: string) => bar.getByRole('button', { name, exact: true })
  const menu = page.getByRole('menu', { name: '格式选项' })
  const option = (name: string) => menu.getByRole('button', { name, exact: true })
  await expect(btn('字号')).toHaveText('14')
  const rect = (await bar.boundingBox())!
  expect(rect.height).toBe(40)
  if (!isMobile) expect(Math.abs(rect.width - 459)).toBeLessThan(6)
  const width = page.viewportSize()!.width
  expect(rect.x).toBeGreaterThanOrEqual(0)
  expect(rect.x + rect.width).toBeLessThanOrEqual(width)
  expect(await bar.evaluate(el => el.scrollWidth - el.clientWidth)).toBe(0)
  await btn('填充颜色').click()
  const popup = (await menu.boundingBox())!
  expect(popup.x).toBeGreaterThanOrEqual(0)
  expect(popup.x + popup.width).toBeLessThanOrEqual(width)
  if (!isMobile) {
    await option('红色').hover()
    await expect(nodes.locator('svg[fill="#F76964"]')).toHaveCount(2)
    await page.keyboard.press('Escape')
    await expect(nodes.locator('svg[fill="#E1EAFF"]')).toHaveCount(2)
    await btn('填充颜色').click()
  }
  await option('浅黄色').click()
  await btn('边框样式').click()
  await option('虚线').click()
  await btn('文字颜色').click()
  await option('浅红色背景').click()
  await btn('字号').click()
  await option('24').click()
  await btn('段落与文字样式').click()
  await option('加粗').click()
  await btn('更换形状').click()
  await option('菱形').click()
  await expect(page.locator('[data-node][data-kind=diamond]')).toHaveCount(2)
  await page.keyboard.press('Control+z')
  await expect(page.locator('[data-node][data-kind=rect]')).toHaveCount(2)
  await page.keyboard.press('Control+Shift+z')
  await page.keyboard.press('Control+s')
  await expect(page.getByRole('status')).toContainText('画板已保存')
  const saved = JSON.parse(await readFile(path, 'utf8')) as CanvasDocument
  expect(saved.nodes).toMatchObject(['甲', '乙'].map((text, i) => ({
    id: 'box' + i, text, shape: 'diamond', fill: '#FFFFCC', dash: 'dashed', highlight: '#FFD7D6', size: 24, bold: true,
  })))
  await page.reload()
  await expect(page.locator('[data-node][data-kind=diamond]')).toHaveCount(2)
  await expect(page.locator('#splash')).toHaveCount(0)
  await page.keyboard.press('Control+a')
  await btn('更多操作').click()
  await option('创建分区').click()
  await expect(page.locator('[data-node][data-kind=frame]')).toHaveCount(1)
})

test('批量调色时可连续用键盘调整不透明度，Esc 先退调色器再退色板', async ({ page }) => {
  await openBoard(page, { spaceBoard: 1, edges: [], nodes: ['甲', '乙'].map((text, i) => ({
    id: 'box' + i, type: 'text', shape: 'round', text, x: 120 + i * 160, y: 180,
    width: 120, height: 80, fill: '#E1EAFF', size: 14,
  })) })
  await page.keyboard.press('Control+a')
  const menu = page.getByRole('menu', { name: '格式选项' })
  const slider = menu.getByRole('slider', { name: '填充不透明度' })
  await page.getByRole('button', { name: '填充颜色' }).click()
  await slider.press('Home')
  await expect(slider).toBeFocused({ timeout: 1500 })
  await slider.press('ArrowRight')
  const nodes = page.locator('.wb-viewport [data-node]')
  await expect(nodes.locator('svg[fill-opacity="0.01"]')).toHaveCount(2)
  await menu.getByRole('button', { name: '自定义颜色' }).click()
  const picker = menu.getByRole('group', { name: '自定义颜色' })
  const field = picker.getByRole('textbox', { name: 'HEX' })
  await field.fill('1B2270')
  await expect(nodes.locator('svg[fill="#1B2270"]')).toHaveCount(2)
  await field.press('Escape')
  await expect(picker).toHaveCount(0)
  await expect(nodes.locator('svg[fill="#E1EAFF"]')).toHaveCount(2)
  await expect(menu).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(menu).toHaveCount(0)
  await page.keyboard.press('Control+z')
  await expect(nodes.locator('svg[fill-opacity="0"]')).toHaveCount(2)
})

test('Ctrl 穿透组后按 Ctrl+Shift 逐项增减选区，对齐仅移动所选成员', async ({ page, isMobile }) => {
  test.skip(isMobile, '桌面键鼠穿透选择')
  await openBoard(page, { spaceBoard: 1, edges: [], nodes: ['甲', '乙', '丙'].map((text, i) => ({
    id: 'box' + i, type: 'text', shape: 'rect', text, x: 150 + i * 190, y: 200 + i * 60,
    width: 120, height: 80, group: 'team',
  })) })
  const nodes = page.locator('.wb-viewport [data-node]')
  const picked = page.locator('.wb-viewport [data-node][data-picked]')
  await nodes.first().click({ modifiers: ['Control'] })
  await expect(picked).toHaveCount(1)
  const toggle = () => nodes.nth(1).click({ modifiers: ['Control', 'Shift'] })
  await toggle()
  await expect(picked).toHaveCount(2)
  await page.getByRole('button', { name: '对齐与分布' }).click()
  await page.getByRole('button', { name: '顶部对齐' }).click()
  await page.keyboard.press('Control+s')
  await expect(page.getByRole('status')).toContainText('画板已保存')
  const saved = JSON.parse(await readFile(path, 'utf8')) as CanvasDocument
  expect(saved.nodes.map(n => [n.y, n.group])).toEqual([[200, 'team'], [200, 'team'], [320, 'team']])
  await toggle()
  await expect(picked).toHaveCount(1)
  await expect(picked).toHaveText('甲')
})
