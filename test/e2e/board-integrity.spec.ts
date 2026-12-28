import { expect, test, type Page } from '@playwright/test'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { CanvasDocument, CanvasNode } from '../../shared/board-types'

const id = process.env.SPACE_RUN_ID
if (!id || !/^[0-9a-f-]{36}$/.test(id)) throw new Error('缺少隔离测试库')
const root = join(tmpdir(), 'space-browser-' + id)
const project = '03_Projects/画板编辑'
const dir = join(root, 'Vault', project)
const path = join(dir, '项目画板.canvas')
const btn = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const nodes = (page: Page) => page.locator('.wb-viewport [data-node]')
const table: CanvasNode = { id: 'table', type: 'text', shape: 'table', text: '甲\t乙\n丙\t丁',
  x: 100, y: 100, width: 260, height: 104, rows: 2, cols: 2 }
const rect: CanvasNode = { id: 'rect', type: 'text', shape: 'rect', text: '图形',
  x: 520, y: 100, width: 164, height: 96 }

async function openBoard(page: Page, ...items: CanvasNode[]) {
  await mkdir(dir, { recursive: true })
  await writeFile(join(dir, '项目主页.md'), '---\ntype: project\nstatus: active\n---\n# 画板编辑\n')
  if (items.length) await writeFile(path, JSON.stringify({ spaceBoard: 1, nodes: items, edges: [] }))
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/#projects?project=' + encodeURIComponent(project + '/项目主页.md') + '&view=canvas')
  await expect(page.locator('#splash')).toHaveCount(0)
  await expect(btn(page, '编辑')).toBeVisible()
  if (!items.length) await expect(btn(page, '模板')).toBeVisible()
  await expect(nodes(page)).toHaveCount(items.length)
}
async function save(page: Page) {
  await page.keyboard.press('Control+s')
  await expect(page.getByRole('status')).toContainText('画板已保存')
  return JSON.parse(await readFile(path, 'utf8')) as CanvasDocument
}
test.beforeEach(({ isMobile }) => test.skip(isMobile, '桌面鼠标和快捷键'))
test.afterEach(async () => { await rm(root, { recursive: true, force: true }) })

test('打开旧画板保留历史文字，穿透组合后行列编辑、样式和移动只更改表格', async ({ page }) => {
  const note: CanvasNode = { ...rect, id: 'note', shape: 'comment', text: '请保留', replies: ['原来的记录'], resolved: true, group: 'g' }
  await page.addInitScript(() => localStorage.setItem('space.board.preferences.v1', '{"comments":false}'))
  await openBoard(page, { ...table, group: 'g' }, note)
  await expect(nodes(page).last()).toHaveText('请保留 原来的记录')
  await page.keyboard.press('Shift+c')
  await expect(nodes(page)).toHaveCount(2)
  await expect(btn(page, '保存画板')).toHaveCount(0)
  expect(await readFile(path, 'utf8')).toBe(JSON.stringify({ spaceBoard: 1, nodes: [{ ...table, group: 'g' }, note], edges: [] }))
  await page.locator('[data-cell="1,1"]').click({ modifiers: ['Control'] })
  await btn(page, '更多操作').click()
  await btn(page, '编辑行列').click()
  await btn(page, '左侧插入列').click()
  await page.keyboard.press('Control+b')
  await page.keyboard.press('ArrowRight')
  const doc = await save(page)
  expect(doc.nodes[0]).toMatchObject({ id: table.id, x: 101, cols: 3, text: '甲\t\t乙\n丙\t\t丁', bold: true })
  expect(doc.nodes[1]).toEqual(note)
})

test('右键编辑跟随所点单元格，切换图形不会引入表格分隔符', async ({ page }) => {
  await openBoard(page, table, rect)
  const input = page.getByRole('textbox', { name: '编辑内容' })
  await page.locator('[data-cell="1,1"]').click()
  await page.locator('[data-cell="0,1"]').click({ button: 'right' })
  await btn(page, '编辑文字').click()
  await expect(input).toHaveValue('乙')
  await input.fill('新值')
  await page.keyboard.press('Control+Enter')
  await page.locator('[data-node="rect"]').click({ button: 'right' })
  await btn(page, '编辑文字').click()
  await input.fill('首行\n次行')
  await page.keyboard.press('Control+Enter')
  expect((await save(page)).nodes).toMatchObject([{ text: '甲\t新值\n丙\t丁' }, { text: '首行\n次行' }])
})

test('在 5% 缩放下超长荧光笔一次撤销，重做后仍能保存', async ({ page }) => {
  await openBoard(page)
  for (let i = 0; i < 14; i++) await page.keyboard.press('-')
  await expect(btn(page, '缩放比例')).toHaveText('5%')
  await page.keyboard.press('Shift+p')
  await page.mouse.move(180, 300)
  await page.mouse.down()
  await page.mouse.move(781, 360)
  await page.mouse.up()
  await expect(nodes(page)).toHaveCount(2)
  await page.keyboard.press('Control+z')
  await expect(nodes(page)).toHaveCount(0)
  await page.keyboard.press('Control+y')
  const doc = await save(page)
  expect(doc.nodes).toHaveLength(2)
  for (const n of doc.nodes) expect(n).toMatchObject({ shape: 'pen', highlighter: true, color: '#FFD51A', stroke: 24, opacity: 0.4 })
})

test('导入完成时取消尚未松手的拖动，旧快照不会覆盖导入内容', async ({ page }) => {
  await openBoard(page, rect)
  await page.evaluate(() => {
    const read = File.prototype.arrayBuffer
    File.prototype.arrayBuffer = async function () {
      await new Promise<void>(done => window.addEventListener('release-import', () => done(), { once: true }))
      return read.call(this)
    }
  })
  await btn(page, '更多').click()
  const picker = page.waitForEvent('filechooser')
  await btn(page, '导入').click()
  await (await picker).setFiles({ name: '导入.canvas', mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ spaceBoard: 1, nodes: [table], edges: [] })) })
  const pending = page.getByText('正在处理画板…')
  await expect(pending).toBeVisible()
  await nodes(page).first().hover()
  await page.mouse.down()
  await page.mouse.move(770, 490)
  await page.evaluate(() => window.dispatchEvent(new Event('release-import')))
  await expect(pending).toHaveCount(0)
  await page.mouse.up()
  await expect(nodes(page)).toHaveCount(2)
  expect((await save(page)).nodes).toMatchObject([rect, { shape: 'table', text: table.text }])
  await page.keyboard.press('Control+z')
  await expect(nodes(page)).toHaveCount(1)
})
