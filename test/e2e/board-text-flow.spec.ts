import { expect, test, type Page } from '@playwright/test'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { CanvasDocument } from '../../shared/board-types'

const id = process.env.SPACE_RUN_ID
if (!id || !/^[0-9a-f-]{36}$/.test(id)) throw new Error('缺少隔离测试库')
const root = join(tmpdir(), 'space-browser-' + id)
const project = '03_Projects/排版与复制'
const dir = join(root, 'Vault', project)
const path = join(dir, '项目画板.canvas')
const route = '/#projects?project=' + encodeURIComponent(project + '/项目主页.md') + '&view=canvas'
const nodes = (page: Page) => page.locator('.wb-viewport [data-node]')
const editor = (page: Page) => page.getByRole('textbox', { name: '编辑内容' })
async function write(page: Page, text: string) {
  await editor(page).fill(text)
  await page.keyboard.press('Control+Enter')
}
async function startMind(page: Page) {
  await page.getByRole('button', { name: '思维导图', exact: true }).click()
  await page.mouse.click(132, 355)
  await write(page, '主题')
}
async function saved(page: Page) {
  await page.keyboard.press('Control+s')
  await expect(page.getByRole('status')).toContainText('画板已保存')
  return JSON.parse(await readFile(path, 'utf8')) as CanvasDocument
}

test.beforeEach(async ({ page }) => {
  await mkdir(join(dir, '附件'), { recursive: true })
  await writeFile(join(dir, '项目主页.md'), '---\ntype: project\nstatus: active\n---\n# 排版与复制\n')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto(route)
  await expect(page.getByRole('button', { name: '模板', exact: true })).toBeVisible()
})
test.afterEach(async ({ page }) => {
  await page.close()
  await rm(root, { recursive: true, force: true, maxRetries: 5 })
})

test('选中主题用快捷键放大字号后，不必重新进入编辑就能避开相邻分支', async ({ page }) => {
  await startMind(page)
  await page.keyboard.press('Tab')
  await write(page, '分支测试')
  await page.keyboard.press('Enter')
  await write(page, '同级节点')
  await page.keyboard.press('Escape')
  await nodes(page).nth(1).click()
  for (let i = 0; i < 5; i++) await page.keyboard.press('Alt+Shift+Period')
  const [, first, second] = (await saved(page)).nodes
  expect(first.size).toBe(24)
  expect(second.y - first.y - first.height).toBe(24)
  expect(first.width).toBeGreaterThan(second.width)
})

test('复制主题到纯文本保留多行描述，画板内仍按原分支粘贴', async ({ page }) => {
  await startMind(page)
  await page.keyboard.press('Shift+Enter')
  await page.keyboard.insertText('时间')
  await page.keyboard.press('Shift+Enter')
  await page.keyboard.insertText('地点')
  await page.keyboard.press('Enter')
  const text = await page.evaluate(() => {
    const clipboardData = new DataTransfer()
    const dispatch = (event: string) => document.body.dispatchEvent(new ClipboardEvent(event,
      { clipboardData, bubbles: true, cancelable: true }))
    dispatch('copy')
    dispatch('paste')
    return clipboardData.getData('text/plain')
  })
  expect(text).toBe('主题\n时间\n地点')
  const doc = await saved(page)
  expect(doc.nodes[1]).toMatchObject({ text: '主题', description: '时间\n地点', shape: 'mind' })
  expect(doc.edges[0]).toMatchObject({ mind: true, fromNode: doc.nodes[0].id, toNode: doc.nodes[1].id })
})

test('定宽文字和自动字号便签按词换行，保存重开后仍能读完整的末行', async ({ page }) => {
  const title = 'Project kickoff planning meeting next Monday'
  const note = 'meeting meeting meeting meeting meeting meeting'
  await page.keyboard.press('t')
  await page.mouse.move(120, 210)
  await page.mouse.down()
  await page.mouse.move(220, 250, { steps: 6 })
  await page.mouse.up()
  await write(page, title)
  await page.keyboard.press('n')
  await page.mouse.click(120, 420)
  await write(page, note)
  const doc = await saved(page)
  expect(doc.nodes).toMatchObject([{ width: 100, autoWidth: false }, { width: 160, height: 160, autoSize: true }])
  await page.reload()
  const labels = nodes(page).locator('.wb-node-text')
  await expect(labels).toHaveCount(2)
  for (const label of await labels.all()) {
    const overflow = await label.evaluate(el => el.scrollHeight - el.clientHeight)
    expect.soft(overflow).toBeLessThanOrEqual(1)
  }

  // 预览高度不超过 300px。把实际 PNG 各行用空格拼回，能发现单词被拆开或末行丢失。
  await page.evaluate(() => {
    const fill = CanvasRenderingContext2D.prototype.fillText
    CanvasRenderingContext2D.prototype.fillText = function (text, x, y, ...args) {
      fill.call(this, text, x, y, ...args)
      if (this.canvas.height > 300) document.body.dataset.lines = (document.body.dataset.lines ?? '') + text.trim() + ' '
    }
  })
  await page.getByRole('button', { name: '更多', exact: true }).click()
  await page.getByRole('button', { name: '导出', exact: true }).click()
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: '导出 PNG' }).click()
  expect(await (await download).failure()).toBeNull()
  expect(await page.locator('body').getAttribute('data-lines')).toContain(title + ' ' + note)
})
