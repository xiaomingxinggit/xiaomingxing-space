import { expect, test, type Page } from '@playwright/test'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { CanvasDocument, CanvasNode } from '../../shared/board-types'

const id = process.env.SPACE_RUN_ID
if (!id || !/^[0-9a-f-]{36}$/.test(id)) throw new Error('缺少隔离测试库')
const root = join(tmpdir(), 'space-browser-' + id)
const project = '03_Projects/排布交互'
const dir = join(root, 'Vault', project)
const path = join(dir, '项目画板.canvas')
const route = '/#projects?project=' + encodeURIComponent(project + '/项目主页.md') + '&view=canvas'
const read = async () => JSON.parse(await readFile(path, 'utf8')) as CanvasDocument
const a: CanvasNode = { id: 'a', type: 'text', shape: 'round', text: '原图', x: 0, y: 0, width: 120, height: 80 }
const b: CanvasNode = { ...a, id: 'b', x: 300 }

async function open(page: Page, nodes: CanvasNode[]) {
  await mkdir(dir, { recursive: true })
  await writeFile(join(dir, '项目主页.md'), '---\ntype: project\nstatus: active\n---\n# 排布交互\n')
  await writeFile(path, JSON.stringify({ spaceBoard: 1, nodes, edges: [] }))
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto(route)
  await expect(page.locator('[data-node=a]')).toBeVisible()
}

test.afterEach(async ({ page }) => {
  await page.close()
  await rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
})

async function positions(page: Page, expected: number[][]) {
  await page.keyboard.press('Control+s')
  await expect.poll(async () => (await read()).nodes.map(n => [n.x, n.y])).toEqual(expected)
}

test('连续复制只沿用一次副本拖动的方向和距离', async ({ page }) => {
  await open(page, [a])
  await page.locator('[data-node=a]').click()
  await page.keyboard.press('Control+d')
  await positions(page, [[0, 0], [20, 20]])
  const copy = (await page.locator('[data-node]').last().boundingBox())!
  const zoom = copy.width / a.width
  await page.mouse.move(copy.x + copy.width / 2, copy.y + copy.height / 2)
  await page.mouse.down()
  await page.mouse.move(copy.x + copy.width / 2 - 100 * zoom, copy.y + copy.height / 2, { steps: 10 })
  await page.mouse.up()
  await page.keyboard.press('Control+d')
  await page.keyboard.press('Control+d')
  await positions(page, [[0, 0], [-80, 20], [-180, 20], [-160, 40]])
})

test('多选菜单与 Alt+H、Alt+V 对应横向和纵向的中心', async ({ page }) => {
  await open(page, [a, { ...b, x: 120, y: 100 }])
  await page.keyboard.press('Control+a')
  await page.keyboard.press('Alt+h')
  await positions(page, [[60, 0], [60, 100]])
  await page.keyboard.press('Control+z')
  await page.keyboard.press('Control+a')
  await page.keyboard.press('Alt+v')
  await positions(page, [[0, 50], [120, 50]])
  await page.getByRole('button', { name: '对齐与分布', exact: true }).click()
  const menu = page.locator('[data-align-menu]')
  await expect(menu.locator('hr')).toHaveCount(2)
  await expect(menu.getByText('居中对齐')).toBeVisible()
  await expect(menu.getByText('Alt + H')).toBeVisible()
  await expect(menu.getByText('Alt + V')).toBeVisible()
  await expect(menu.getByText('垂直均匀分布')).toBeInViewport()
  const box = (await menu.boundingBox())!
  expect(box.x).toBeGreaterThanOrEqual(0)
  expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize()!.width)
})

test('拖动到同一行时显示两段等距提示，Ctrl 可临时取消，放下后只保存坐标', async ({ page }) => {
  const small = { ...a, width: 48, height: 36 }
  await open(page, [small, { ...small, id: 'b', x: 90 }, { ...small, id: 'c', x: 180, y: 100 }])
  const box = (await page.locator('[data-node=c]').boundingBox())!
  const zoom = box.width / small.width
  const x = box.x + box.width / 2
  const y = box.y + box.height / 2
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + 2 * zoom, y - 98 * zoom, { steps: 8 })
  const marks = page.locator('[data-gap]')
  await expect(marks).toHaveText(['42', '42'])
  await page.keyboard.down('Control')
  await page.mouse.move(x + 3 * zoom, y - 98 * zoom)
  await expect(marks).toHaveCount(0)
  await page.keyboard.up('Control')
  await page.mouse.move(x + 2 * zoom, y - 98 * zoom)
  await page.mouse.up()
  await expect(marks).toHaveCount(0)
  await positions(page, [[0, 0], [90, 0], [180, 0]])
})

test('Alt 拖出分区副本携带锁定内容，切换回原件后复制恢复默认间距', async ({ page }) => {
  const frame: CanvasNode = { ...a, shape: 'frame', width: 144, height: 116 }
  await open(page, [frame, { ...b, x: 30, y: 45, width: 48, height: 24, locked: true }])
  const source = page.locator('[data-node=a]')
  const box = (await source.boundingBox())!
  const zoom = box.width / frame.width
  await page.keyboard.down('Alt')
  await page.mouse.move(box.x + 10, box.y + 12)
  await page.mouse.down()
  await page.mouse.move(box.x + 10, box.y + 12 + 150 * zoom, { steps: 8 })
  await page.mouse.up()
  await page.keyboard.up('Alt')
  await positions(page, [[0, 0], [30, 45], [0, 150], [30, 195]])
  expect((await read()).nodes[3].locked).toBe(true)
  await source.click({ position: { x: 12, y: 15 } })
  await page.keyboard.press('Control+d')
  await positions(page, [[0, 0], [30, 45], [0, 150], [30, 195], [20, 20], [50, 65]])
})

test('Alt 拖出图形后可用 Ctrl+D 再排一个，撤销只移除最后的副本', async ({ page }) => {
  await open(page, [a])
  const box = (await page.locator('[data-node=a]').boundingBox())!
  const x = box.x + box.width / 2
  const y = box.y + box.height / 2
  await page.keyboard.down('Alt')
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x, y + box.height * 1.5, { steps: 8 })
  await page.mouse.up()
  await page.keyboard.up('Alt')
  await page.keyboard.press('Control+d')
  await positions(page, [[0, 0], [0, 120], [0, 240]])
  await page.keyboard.press('Control+z')
  await positions(page, [[0, 0], [0, 120]])
})

test('分区重叠后连续复制和删除时，原图数量和位置不变', async ({ page }) => {
  const frame: CanvasNode = { ...a, shape: 'frame', width: 210, height: 150 }
  await open(page, [frame, { ...b, x: 62, y: 69, width: 52, height: 31 }])
  await page.locator('[data-node=a]').click({ position: { x: 10, y: 12 } })
  await page.keyboard.press('Control+d')
  await page.keyboard.press('Control+d')
  await positions(page, [[0, 0], [62, 69], [20, 20], [82, 89], [40, 40], [102, 109]])
  await page.keyboard.press('Delete')
  await positions(page, [[0, 0], [62, 69], [20, 20], [82, 89]])
})

test('Alt 拖动吸回原点或越过画板范围时不生成副本，也不占用撤销记录', async ({ page }) => {
  const origin = { ...a, x: 9999999 }
  await open(page, [origin])
  const box = (await page.locator('[data-node=a]').boundingBox())!
  const x = box.x + box.width / 2, y = box.y + box.height / 2
  await page.keyboard.down('Alt')
  for (const dx of [4, 70]) {
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x + dx, y, { steps: 4 })
    await page.mouse.up()
    await expect(page.locator('[data-node]')).toHaveCount(1)
  }
  await page.keyboard.up('Alt')
  await expect(page.getByText(/超出画板范围或格式不受支持/).first()).toBeVisible()
  await expect(page.getByRole('button', {name: '撤销', exact: true})).toBeDisabled()
  await positions(page, [[9999999, 0]])
})

test('独立导图根副本拖到空白后也能沿用本次距离', async ({ page }) => {
  await open(page, [{ ...a, shape: 'mind', layout: 'mind-right' }])
  await page.locator('[data-node=a]').click()
  await page.keyboard.press('Control+d')
  await expect(page.locator('[data-node]')).toHaveCount(2)
  const copy = (await page.locator('[data-node]').last().boundingBox())!
  const x = copy.x + copy.width / 2, y = copy.y + copy.height / 2
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x, y + 188, { steps: 7 })
  await page.mouse.up()
  await page.keyboard.press('Control+d')
  await page.keyboard.press('Control+s')
  await expect.poll(async () => (await read()).nodes.length).toBe(3)
  const [, second, third] = (await read()).nodes
  expect([third.x, third.y]).toEqual([second.x, second.y + 188])
})

test('空图形多选浮条在上方留出手柄距离，短窗口仍能完整显示三组命令', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await open(page, [{ ...a, text: '' }, { ...b, text: '', x: 199, y: 33 }])
  await page.keyboard.press('Control+a')
  const toolbar = page.getByRole('toolbar', { name: '编辑所选内容' })
  const bar = (await toolbar.boundingBox())!
  const rect = (await page.locator('[data-node=a]').boundingBox())!
  expect(rect.y - bar.y - bar.height).toBeCloseTo(17, 0)
  expect(bar.height).toBe(40)
  expect(Math.abs(bar.width - 298)).toBeLessThanOrEqual(1)
  await page.getByRole('button', { name: '对齐与分布', exact: true }).click()
  const menu = page.locator('[data-align-menu]')
  const box = (await menu.boundingBox())!
  expect(box.height).toBe(288)
  expect(box.x + box.width).toBeCloseTo(bar.x + bar.width, 0)
  await page.setViewportSize({ width: 844, height: 390 })
  await expect.poll(() => menu.evaluate(el => el.scrollHeight - el.clientHeight)).toBe(0)
  await expect(menu.getByText('垂直均匀分布')).toBeInViewport({ ratio: 1 })
})
