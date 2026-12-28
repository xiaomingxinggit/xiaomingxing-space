import { expect, test, type Page } from '@playwright/test'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { CanvasDocument } from '../../shared/board-types'

const id = process.env.SPACE_RUN_ID
if (!id || !/^[0-9a-f-]{36}$/.test(id)) throw new Error('缺少隔离测试库')
const root = join(tmpdir(), 'space-browser-' + id)
const project = '03_Projects/导图文字'
const dir = join(root, 'Vault', project)
const path = join(dir, '项目画板.canvas')
const route = '/#projects?project=' + encodeURIComponent(project + '/项目主页.md') + '&view=canvas'
const btn = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const editor = (page: Page) => page.getByRole('textbox', { name: '编辑内容' })
const nodes = (page: Page) => page.locator('.wb-viewport [data-node]')
const saved = async () => JSON.parse(await readFile(path, 'utf8')) as CanvasDocument
async function write(page: Page, text: string) {
  await editor(page).fill(text)
  await page.keyboard.press('Control+Enter')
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


async function start(page: Page) {
  const { width, height } = page.viewportSize()!
  await btn(page, '思维导图').click()
  await page.mouse.click(Math.floor(width * .34), Math.floor(height * .4))
  await write(page, '主题')
}

test('主题描述就在标题下编辑，首个换行创建描述，后续行保留局部格式', async ({ page }) => {
  await start(page)
  const node = nodes(page).first()
  await page.keyboard.press('Shift+Enter')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(editor(page)).toBeFocused()
  await page.keyboard.insertText('集合地点')
  await page.keyboard.press('Shift+Enter')
  await page.keyboard.insertText('出发时间')
  await page.keyboard.press('Shift+Home')
  await page.keyboard.press('Control+u')
  await page.keyboard.press('Control+i')
  await page.keyboard.press('Enter')
  await expect(editor(page)).toHaveCount(0)
  await expect(node).toHaveCSS('height', '102px')
  const desc = node.locator('.wb-description-text')
  await expect(desc).toHaveText('集合地点\n出发时间')
  await expect(desc.locator('span').filter({ hasText: '出发时间' })).toHaveCSS('font-style', 'italic')
  await expect(node).toHaveAttribute('data-picked', 'true')
  await page.keyboard.press('Shift+Enter')
  await page.keyboard.insertText('！')
  await page.keyboard.press('Escape')
  await expect(desc).toHaveText('集合地点\n出发时间！')
  await save(page)
  expect((await saved()).nodes).toMatchObject([{ text: '主题', description: '集合地点\n出发时间！',
    descriptionRuns: [{ from: 5, to: 9, underline: true, italic: true }] }])
  await page.reload()
  await expect(desc).toHaveText('集合地点\n出发时间！')
  await node.dblclick()
  await expect(editor(page)).toBeFocused()
  expect(await page.evaluate(() => getSelection()?.toString())).toContain('集合地点')
  await page.keyboard.insertText('仅保留标题')
  await page.keyboard.press('Enter')
  await expect(node).toHaveText('仅保留标题')
  await expect(node).toHaveCSS('height', '48px')
  await page.keyboard.press('Control+z')
  await expect(desc).toHaveText('集合地点\n出发时间！')
})

test('导图描述支持跨行方向键和删除分隔符，菜单能接着输入', async ({ page }) => {
  await start(page)
  await btn(page, '添加内容').click()
  await btn(page, '添加描述').click()
  await expect(editor(page)).toBeFocused()
  await page.keyboard.insertText('一二')
  await page.keyboard.press('ArrowUp')
  await page.keyboard.press('Home')
  await page.keyboard.insertText('第')
  await page.keyboard.press('Control+Enter')
  await expect(nodes(page).locator('.wb-node-text')).toContainText('第主题')
  await expect(nodes(page).locator('.wb-description-text')).toHaveText('一二')
  await page.keyboard.press('Shift+Enter')
  await page.keyboard.press('Home')
  await page.keyboard.press('Backspace')
  await page.keyboard.press('Enter')
  await expect(nodes(page).locator('.wb-description-text')).toHaveCount(0)
  await expect(nodes(page)).toHaveText('第主题一二')
  await save(page)
  expect((await saved()).nodes[0]).toMatchObject({ text: '第主题一二' })
})

test('编辑中按 Shift 加回车可连续输入长描述，保存、重开不丢行', async ({ page }) => {
  await start(page)
  await nodes(page).first().dblclick()
  await page.keyboard.press('End')
  await page.keyboard.press('Shift+Enter')
  await page.keyboard.insertText('清单')
  for (let i = 0; i < 6; i++) {
    await page.keyboard.press('Shift+Enter')
    await page.keyboard.insertText('地点' + i)
  }
  await save(page)
  expect((await saved()).nodes[0]).toMatchObject({ text: '主题', description: '清单\n地点0\n地点1\n地点2\n地点3\n地点4\n地点5' })
  await page.reload()
  const description = nodes(page).locator('.wb-description-text')
  await expect(description).toContainText('地点5')
  const height = await description.evaluate(el => [el.clientHeight, el.scrollHeight])
  expect(height[0]).toBeGreaterThanOrEqual(height[1] - 1)
})

test('连续编辑旧导图的多行标题不把已有的换行变成描述', async ({ page }) => {
  await writeFile(path, JSON.stringify({ spaceBoard: 1, edges: [], nodes: [{
    type: 'text', id: 'root', x: 20, y: 50, width: 104, height: 72,
    shape: 'mind', layout: 'mind-right', text: '甲\n乙', size: 16, bold: true,
  }] }))
  await page.reload()
  await nodes(page).first().dblclick()
  await expect(editor(page)).toBeFocused()
  await page.keyboard.press('Control+Home')
  await page.keyboard.insertText('首')
  await page.keyboard.press('Control+End')
  await page.keyboard.insertText('末')
  await save(page)
  const [topic] = (await saved()).nodes
  expect(topic).toMatchObject({ text: '首甲\n乙末' })
  expect(topic.description).toBeUndefined()
})

test('已全选的主题再次从添加描述菜单进入编辑时光标回到描述末尾', async ({ page }) => {
  await start(page)
  await page.keyboard.press('Shift+Enter')
  await page.keyboard.insertText('已有描述')
  await page.keyboard.press('Enter')
  await nodes(page).first().dblclick()
  await page.keyboard.press('Control+a')
  await btn(page, '添加内容').click()
  await btn(page, '添加描述').click()
  await expect(editor(page)).toBeFocused()
  await page.keyboard.insertText('续')
  await save(page)
  expect((await saved()).nodes[0]).toMatchObject({ text: '主题', description: '已有描述续' })
})

test('粘贴与全选内容相同的文字后继续输入，不覆盖标题和描述', async ({ page }) => {
  await start(page)
  await page.keyboard.press('Shift+Enter')
  await page.keyboard.insertText('原文')
  await page.keyboard.press('Control+a')
  await editor(page).evaluate(el => {
    const clipboardData = new DataTransfer()
    clipboardData.setData('text/plain', '主题\n原文')
    el.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }))
  })
  await page.keyboard.insertText('续')
  await save(page)
  expect((await saved()).nodes[0]).toMatchObject({ text: '主题', description: '原文续' })
})
