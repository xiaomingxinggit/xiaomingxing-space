import { expect, test, type Page } from '@playwright/test'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { CanvasDocument, CanvasNode } from '../../shared/board-types'

const id = process.env.SPACE_RUN_ID
if (!id || !/^[0-9a-f-]{36}$/.test(id)) throw new Error('缺少隔离测试库')
const root = join(tmpdir(), 'space-browser-' + id)
const project = '03_Projects/便签续写'
const dir = join(root, 'Vault', project)
const path = join(dir, '项目画板.canvas')
const route = '/#projects?project=' + encodeURIComponent(project + '/项目主页.md') + '&view=canvas'
const read = async () => JSON.parse(await readFile(path, 'utf8')) as CanvasDocument
const a: CanvasNode = { id: 'a', type: 'text', shape: 'sticky', text: '旧便签', x: 0, y: 0, width: 160, height: 160, fill: '#F5C6E7', size: 36 }
const b: CanvasNode = { ...a, id: 'b', x: 200, text: '已有想法' }

async function open(page: Page, nodes: CanvasNode[]) {
  await mkdir(dir, { recursive: true })
  await writeFile(join(dir, '项目主页.md'), '---\ntype: project\nstatus: active\n---\n# 便签续写\n')
  await writeFile(path, JSON.stringify({ spaceBoard: 1, nodes, edges: [] }))
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto(route)
  await expect(page.locator('[data-node=a]')).toBeVisible()
}

test.afterEach(async ({ page }) => {
  await page.close()
  await rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
})

const editor = (page: Page) => page.getByRole('textbox', { name: '编辑内容' })
const notes = (page: Page) => page.locator('[data-kind=sticky]')

test('编辑中用 Tab 连续记录灵感，跳过同排便签并自动保存空卡与正文', async ({ page }) => {
  await open(page, [a, b])
  await page.locator('[data-node=a]').dblclick()
  await editor(page).fill('灵感一')
  await page.keyboard.press('Tab')
  await expect(notes(page)).toHaveCount(3)
  await expect(editor(page)).toBeFocused()
  await expect(editor(page)).toHaveValue('')
  await expect(editor(page)).toHaveCSS('font-size', '36px')
  await page.keyboard.press('Tab')
  await expect(notes(page)).toHaveCount(4)
  await expect(editor(page)).toBeInViewport({ ratio: 0.95 })
  await editor(page).fill('第三个')
  await page.keyboard.press('Enter')
  await page.keyboard.insertText('想法')
  await expect(editor(page)).toHaveValue('第三个\n想法')
  await page.keyboard.press('Control+Enter')
  await expect.poll(async () => (await read()).nodes.length).toBe(4)
  const result = await read()
  expect(result.edges).toHaveLength(0)
  expect(result.nodes).toMatchObject([{ text: '灵感一' }, { text: '已有想法' },
    { text: '', x: 400, y: 0, fill: a.fill, size: 36 }, { text: '第三个\n想法', x: 600, y: 0, size: 36 }])
  expect(result.nodes[3].signature).toBeUndefined()
  await page.reload()
  await expect(notes(page)).toHaveCount(4)
})

test('单击下方加号创建同色便签，无连线，光标落入新便签，撤销保留原件', async ({ page }) => {
  await open(page, [{ ...a, signature: '其他署名', size: undefined, autoSize: true }])
  await notes(page).click()
  const port = page.locator('[data-port=bottom]')
  await port.click()
  await expect(notes(page)).toHaveCount(2)
  await expect(editor(page)).toBeFocused()
  await editor(page).fill('后续')
  await page.keyboard.press('Control+s')
  await expect.poll(async () => (await read()).nodes.length).toBe(2)
  const result = await read()
  expect(result.edges).toHaveLength(0)
  expect(result.nodes[1]).toMatchObject({ x: 0, y: 200, text: '后续', signature: '小陈', autoSize: true })
  await page.keyboard.press('Control+z')
  await expect(notes(page)).toHaveCount(1)
  await expect(notes(page)).toContainText('旧便签')
  await page.keyboard.press('Control+Shift+z')
  await expect(notes(page)).toHaveCount(2)
})

test('首张便签录入后直接点加号，前一张文字保留且下一张继承固定字号', async ({ page }) => {
  await open(page, [a])
  await notes(page).dblclick()
  await editor(page).fill('记录')
  await page.locator('[data-port=right]').click()
  await expect(editor(page)).toBeFocused()
  await expect(editor(page)).toHaveCSS('font-size', '36px')
  await editor(page).fill('整理')
  await page.keyboard.press('Control+s')
  await expect.poll(async () => (await read()).nodes.length).toBe(2)
  expect((await read()).nodes).toMatchObject([{text:'记录'}, {text:'整理', x:200, y:0, size:36}])
  await page.keyboard.press('Control+z')
  await expect(notes(page)).toHaveCount(1)
  await expect(notes(page)).toHaveText('记录')
})

test('悬停加号只预览便签，显式拖到已有便签仍连线', async ({ page, isMobile }) => {
  test.skip(isMobile, '桌面悬停预览')
  await open(page, [a, { ...b, x: 380 }])
  const source = page.locator('[data-node=a]')
  await source.click()
  const port = page.locator('[data-port=right]')
  await port.hover()
  const box = (await source.boundingBox())!
  await expect(page.locator('.wb-ghost')).toBeVisible()
  expect(await page.locator('.wb-ghost').boundingBox()).toEqual({ ...box, x: box.x + 200 })
  await expect(page.locator('.wb-pending-line')).toHaveCount(0)
  await port.dragTo(page.locator('[data-node=b]'))
  await page.keyboard.press('Control+s')
  await expect.poll(async () => (await read()).edges.length).toBe(1)
  await expect(notes(page)).toHaveCount(2)
})

test('输入法组合中 Tab 不触发新增，关闭组合后可以继续写下一张', async ({ page }) => {
  await open(page, [a])
  await notes(page).dblclick()
  await editor(page).dispatchEvent('compositionstart', { data: '想' })
  await editor(page).dispatchEvent('keydown', { key: 'Tab', code: 'Tab', isComposing: true })
  await expect(notes(page)).toHaveCount(1)
  await editor(page).dispatchEvent('compositionend', { data: '想' })
  await page.keyboard.press('Tab')
  await expect(notes(page)).toHaveCount(2)
  await page.keyboard.press('Escape')
  await expect(notes(page)).toHaveCount(1)
})

test('续写到屏幕边缘时只平移需要的距离，保持原来的行高和缩放', async ({ page }) => {
  await open(page, [a])
  const width = page.viewportSize()!.width
  await page.keyboard.press('n')
  await page.mouse.click(width - 190, 155)
  await editor(page).fill('先写下这一条')
  const before = (await notes(page).last().boundingBox())!
  await page.keyboard.press('Tab')
  await expect(notes(page)).toHaveCount(3)
  await expect(editor(page)).toBeFocused()
  const after = (await notes(page).last().boundingBox())!
  expect(after.y).toBeCloseTo(before.y, 0)
  expect(after.width).toBeCloseTo(before.width, 0)
  expect(after.x + after.width).toBeLessThan(width - 20)
  expect(after.x).toBeGreaterThan(60)
  await page.keyboard.press('Escape')
  await expect(notes(page)).toHaveCount(2)
  await expect(notes(page).last()).toContainText('先写下这一条')
})

test('在画板边界阻止续写时保留编辑焦点与原便签内容', async ({ page }) => {
  await open(page, [{ ...a, x: 9_999_999 }])
  await notes(page).dblclick()
  await editor(page).fill('保留原文')
  await page.keyboard.press('Tab')
  await expect(notes(page)).toHaveCount(1)
  await expect(page.getByText(/新便签超出画板范围/)).toBeVisible()
  await expect(editor(page)).toBeFocused()
  await expect(editor(page)).toHaveValue('保留原文')
  await page.keyboard.press('Control+s')
  await expect.poll(async () => (await read()).nodes).toMatchObject([{ id: 'a', text: '保留原文' }])
})

test('打开画板后直接续写，首张空卡自动保存后可用按钮撤销和重做', async ({ page }) => {
  await open(page, [a])
  const undo = page.getByRole('button', { name: '撤销', exact: true })
  const redo = page.getByRole('button', { name: '重做', exact: true })
  await expect(undo).toBeDisabled()
  await notes(page).dblclick()
  await page.keyboard.press('Tab')
  await expect.poll(async () => (await read()).nodes.length).toBe(2)
  await expect(editor(page)).toBeFocused()
  await undo.click({ timeout: 2000 })
  await expect(notes(page)).toHaveCount(1)
  await expect(notes(page)).toHaveText('旧便签')
  await redo.click()
  await expect(notes(page)).toHaveCount(2)
  await expect(notes(page).last()).toHaveText('')
})

test('局部固定字号切回自动，保存并重开后不残留覆盖样式', async ({ page }) => {
  await open(page, [{ ...a, text: '实地测量', autoSize: true }])
  await notes(page).dblclick()
  await page.keyboard.press('Home')
  await page.keyboard.press('Shift+ArrowRight')
  await page.keyboard.press('Shift+ArrowRight')
  const size = page.getByRole('button', { name: '字号', exact: true })
  const value = page.getByRole('spinbutton', { name: '自定义字号' })
  await size.click()
  await page.getByRole('button', { name: '36', exact: true }).click()
  await expect(value).toHaveValue('36')
  await size.click()
  await page.getByRole('button', { name: '自动', exact: true }).click()
  await expect(value).toHaveValue('')
  await expect(editor(page)).toBeFocused()
  await page.keyboard.press('Control+s')
  await expect(editor(page)).toHaveCount(0)
  await expect(page.getByText('画板已保存').first()).toBeVisible()
  expect((await read()).nodes[0].runs).toBeUndefined()
  await page.reload()
  await expect(notes(page)).toHaveText('实地测量')
  await expect(notes(page).locator('.wb-text-area')).toHaveCSS('font-size', '24px')
})

test.describe('触屏续写', () => {
  test.use({ hasTouch: true, viewport: { width: 360, height: 800 } })

  test('轻点下方加号后，新便签保留输入焦点', async ({ page }) => {
    await open(page, [a])
    await notes(page).tap()
    await page.locator('[data-port=bottom]').tap()
    await expect(notes(page)).toHaveCount(2)
    await expect(editor(page)).toBeFocused({ timeout: 1500 })
    await page.keyboard.insertText('老街')
    await page.keyboard.press('Control+s')
    await expect.poll(async () => (await read()).nodes).toMatchObject([{ text: '旧便签' }, { text: '老街' }])
  })
})
