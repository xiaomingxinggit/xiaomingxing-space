import { expect, test, type Page } from '@playwright/test'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { CanvasDocument, CanvasNode } from '../../shared/board-types'

const id = process.env.SPACE_RUN_ID
if (!id || !/^[0-9a-f-]{36}$/.test(id)) throw new Error('缺少隔离测试库')
const root = join(tmpdir(), 'space-browser-' + id)
const project = '03_Projects/画板端口'
const dir = join(root, 'Vault', project)
const path = join(dir, '项目画板.canvas')
const route = '/#projects?project=' + encodeURIComponent(project + '/项目主页.md') + '&view=canvas'
const read = async () => JSON.parse(await readFile(path, 'utf8')) as CanvasDocument
const a: CanvasNode = { id: 'a', type: 'text', shape: 'round', text: '原图', x: 0, y: 0, width: 120, height: 80 }
const b: CanvasNode = { ...a, id: 'b', x: 300 }

async function open(page: Page, nodes: CanvasNode[]) {
  await mkdir(dir, { recursive: true })
  await writeFile(join(dir, '项目主页.md'), '---\ntype: project\nstatus: active\n---\n# 画板端口\n')
  await writeFile(path, JSON.stringify({ spaceBoard: 1, nodes, edges: [] }))
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto(route)
  await expect(page.locator('[data-node=a]')).toBeVisible()
}

test.afterEach(async ({ page }) => {
  await page.close()
  await rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
})

test('空图形只在单选且悬停时提示输入，移出后消失且不写入文件', async ({ page }) => {
  await open(page, [{ ...a, text: '' }])
  const source = page.locator('[data-node=a]')
  const hint = () => source.locator('.wb-node-text').evaluate(el => getComputedStyle(el, '::before').content)
  await source.hover()
  expect(await hint()).toBe('none')
  await source.click()
  await expect.poll(hint, { timeout: 1200 }).toBe('"输入文本"')
  await page.mouse.move(130, 180)
  expect(await hint()).toBe('none')
  await source.hover()
  expect(await hint()).toBe('"输入文本"')
  await page.keyboard.press('Control+s')
  expect((await read()).nodes[0]).toMatchObject({ type: 'text', text: '' })
})

test('旋转后的左侧连接点预览与实际副本位置相同，单击直接输入', async ({ page, isMobile }) => {
  test.skip(isMobile, '桌面悬停')
  await open(page, [{ ...a, angle: 90 }])
  const source = page.locator('[data-node=a]')
  await source.click()
  const box = (await source.boundingBox())!
  const port = page.locator('[data-port=bottom]')
  await port.hover()
  const ghost = page.locator('.wb-ghost')
  await expect(ghost).toBeVisible()
  const preview = (await ghost.boundingBox())!
  expect(preview).toEqual({ ...box, x: box.x - 200 })
  await port.click()
  const input = page.getByRole('textbox', { name: '编辑内容' })
  await expect(input).toBeFocused()
  await input.fill('副本')
  await input.press('Escape')
  expect(await page.locator('[data-node]:not([data-node=a])').boundingBox()).toEqual(preview)
  await page.keyboard.press('Control+s')
  await expect.poll(async () => (await read()).nodes[1]).toMatchObject({ text: '副本', angle: 90, x: -200, y: 0 })
  await page.keyboard.press('Control+z')
  await expect(page.locator('[data-node]')).toHaveCount(1)
  await expect(page.locator('.wb-viewport [data-edge]')).toHaveCount(0)
})

test('折线工具从顶部连到顶部，改接下方后单步撤销，重开保留上下端口', async ({ page }) => {
  await open(page, [a, b])
  const rect = async (id: string) => (await page.locator('[data-node=' + id + ']').boundingBox())!
  const A = await rect('a'), B = await rect('b')
  await page.keyboard.press('a')
  await page.mouse.move(A.x + A.width / 2, A.y + 2)
  await page.mouse.down()
  await page.mouse.move(B.x + B.width / 2, B.y + 2, { steps: 6 })
  const path = page.locator('.wb-viewport .wb-line-hit')
  await expect(path).toHaveAttribute('d', /^M 60 -4 L 60 -/)
  const preview = await path.getAttribute('d')
  await page.mouse.up()
  await expect(path).toHaveAttribute('d', preview!)
  const end = (await page.locator('[data-end=to]').boundingBox())!
  await page.mouse.move(end.x + end.width / 2, end.y + end.height / 2)
  await page.mouse.down()
  await page.mouse.move(B.x + B.width / 2, B.y + B.height - 2, { steps: 6 })
  await page.mouse.up()
  await expect(path).not.toHaveAttribute('d', preview!)
  await page.keyboard.press('Control+z')
  await expect(path).toHaveAttribute('d', preview!)
  await page.keyboard.press('Control+Shift+z')
  await page.keyboard.press('Control+s')
  await expect.poll(async () => (await read()).edges[0]).toMatchObject({ fromSide: 'top', toSide: 'bottom' })
  await page.reload()
  await expect(path).toHaveAttribute('d', /L 360 84$/)
})

test('拖到空白后悬停预览真实三角形斜边，放置时不跳动', async ({ page, isMobile }) => {
  test.skip(isMobile, '桌面悬停')
  await open(page, [a])
  await page.locator('[data-node=a]').click()
  const port = (await page.locator('[data-port=right]').boundingBox())!
  await page.mouse.move(port.x + port.width / 2, port.y + port.height / 2)
  await page.mouse.down()
  await page.mouse.move(850, 440, { steps: 8 })
  await page.mouse.up()
  const triangle = page.getByRole('toolbar', { name: '快捷创建' }).getByRole('button', { name: '三角形', exact: true })
  await triangle.hover()
  const ghost = page.locator('.wb-ghost')
  await expect(ghost).toBeVisible()
  const preview = (await ghost.boundingBox())!
  expect(preview.x + preview.width / 4).toBeCloseTo(850)
  await triangle.click()
  expect(await page.locator('[data-kind=triangle]').boundingBox()).toEqual(preview)
  await expect(page.locator('.wb-viewport .wb-line-hit')).toHaveCount(1)
})

test('分区内部拖线能快捷创建或自由绘制，拖到外边界仍可连接分区', async ({ page, isMobile }) => {
  test.skip(isMobile, '桌面连续拖放')
  const frame = { ...a, id: 'f', shape: 'frame', x: -100, y: -160, width: 680, height: 400 } as const
  await open(page, [frame, a])
  await page.locator('[data-node=a]').click()
  const port = (await page.locator('[data-port=right]').boundingBox())!
  const container = (await page.locator('[data-node=f]').boundingBox())!
  const x = container.x + container.width / 2
  const y = container.y + container.height / 2
  await page.mouse.move(port.x + port.width / 2, port.y + port.height / 2)
  await page.mouse.down()
  await page.mouse.move(x, y, { steps: 6 })
  await page.mouse.up()
  const quick = page.getByRole('toolbar', { name: '快捷创建' })
  await expect(quick).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.locator('.wb-viewport .wb-line-hit')).toHaveCount(0)
  await page.keyboard.press('l')
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x, container.y + 2, { steps: 6 })
  await page.mouse.up()
  await page.keyboard.press('Control+s')
  await expect.poll(async () => (await read()).edges[0]).toMatchObject({ line: 'straight', toNode: 'f', toSide: 'top' })
  expect((await read()).nodes.at(-1)?.shape).toBe('anchor')
})
