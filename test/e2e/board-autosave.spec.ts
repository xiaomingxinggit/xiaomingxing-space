import { expect, test, type Page } from '@playwright/test'
import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { CanvasDocument } from '../../shared/board-types'

const id = process.env.SPACE_RUN_ID
if (!id || !/^[0-9a-f-]{36}$/.test(id)) throw new Error('缺少隔离测试库')
const root = join(tmpdir(), 'space-browser-' + id)
const project = '03_Projects/灵感速记'
const dir = join(root, 'Vault', project)
const path = join(dir, '项目画板.canvas')
const url = '/#projects?project=' + encodeURIComponent(project + '/项目主页.md') + '&view=canvas'
const board = (page: Page) => page.getByRole('region', { name: '项目画板' })
const editor = (page: Page) => board(page).getByRole('textbox', { name: '编辑内容' })
const notice = (page: Page) => page.getByRole('status').filter({ hasText: '画板已保存' })

test.beforeEach(async ({ page }) => {
  await mkdir(dir, { recursive: true })
  await writeFile(join(dir, '项目主页.md'), '---\ntype: project\nstatus: active\n---\n# 灵感速记\n')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto(url)
  await expect(board(page)).toContainText('双击')
})
test.afterEach(async () => { await rm(root, { recursive: true, force: true }) })

async function start(page: Page, text: string) {
  const { width, height } = page.viewportSize()!
  await page.mouse.dblclick(width / 2, height / 2 - 112)
  await page.getByRole('toolbar', { name: '插入图形' }).getByRole('button', { name: '文字', exact: true }).click()
  await editor(page).fill(text)
}
async function texts() {
  if (!(await readdir(dir)).includes('项目画板.canvas')) return
  const doc: CanvasDocument = JSON.parse(await readFile(path, 'utf8'))
  return doc.nodes.map(node => node.type === 'text' && node.text)
}

test('未失焦的输入会自动保存，取消后将原文写回，退出时立即保存输入', async ({ page }) => {
  expect(await texts()).toBeUndefined()
  await start(page, '暂时记下')
  await expect.poll(texts).toEqual(['暂时记下'])
  await expect(editor(page)).toBeFocused()
  await expect(notice(page)).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect.poll(texts).toEqual([])
  await start(page, '退出前最后一句')
  await board(page).getByRole('button', { name: '退出', exact: true }).click()
  await expect(board(page)).toHaveCount(0)
  expect(await texts()).toEqual(['退出前最后一句'])
  await page.goto(url)
  await expect(board(page).getByText('退出前最后一句', { exact: true })).toBeVisible()
})

test('更改地址时等待画板确认，继续编辑恢复自动保存，放弃后才切换页面', async ({ page }) => {
  await page.clock.install()
  await page.clock.pauseAt(new Date(Date.now() + 1500))
  await start(page, '保留的草稿')
  const dialog = page.getByRole('dialog', { name: '放弃画板修改？' })
  await page.evaluate(() => { location.hash = '#home' })
  await expect(dialog).toBeVisible()
  await expect(page).toHaveURL(/view=canvas$/)
  await page.evaluate(() => { location.hash = '#settings' })
  await expect(page).toHaveURL(/view=canvas$/)
  await page.clock.fastForward(5000)
  expect(await texts()).toBeUndefined()
  await dialog.getByRole('button', { name: '继续编辑' }).click()
  await page.clock.fastForward(1000)
  await expect.poll(texts).toEqual(['保留的草稿'])
  await board(page).locator('[data-node]').dblclick()
  await editor(page).fill('放弃的草稿')
  await page.evaluate(() => { location.hash = '#home' })
  await dialog.getByRole('button', { name: '放弃修改' }).click()
  await expect(page).toHaveURL(/#home$/)
  await expect(board(page)).toHaveCount(0)
  expect(await texts()).toEqual(['保留的草稿'])
})

test('中文输入法组合超过自动保存期限也不写入拼音，只保存确认的文字', async ({ page }) => {
  await start(page, '')
  await page.clock.install()
  const ime = await page.context().newCDPSession(page)
  await ime.send('Input.imeSetComposition', { text: 'huaban', selectionStart: 6, selectionEnd: 6 })
  await expect(editor(page)).toHaveValue('huaban')
  await page.clock.fastForward(4500)
  expect(await texts()).toBeUndefined()
  await ime.send('Input.insertText', { text: '画板' })
  await expect(editor(page)).toHaveValue('画板')
  await expect.poll(texts).toEqual(['画板'])
})

test('自动写入被中断后继续输入，Ctrl+S 重试保存最新草稿', async ({ page }) => {
  await page.route('**/api/vault?canvas=*', route => route.abort(), { times: 1 })
  await start(page, '断线前')
  const alert = board(page).getByRole('alert')
  await expect(alert).toContainText('未收到保存结果')
  expect(await texts()).toBeUndefined()
  await editor(page).fill('断线后仍可继续输入')
  await page.keyboard.press('Control+s')
  await expect(notice(page)).toBeVisible()
  await expect(alert).toHaveCount(0)
  expect(await texts()).toEqual(['断线后仍可继续输入'])
})

test('自动保存等待本机服务时仍可输入，Ctrl+S 按前一版本串行写回最新文字', async ({ page }) => {
  const posts: { version: string | null; document: CanvasDocument }[] = []
  let release!: () => void
  const pending = new Promise<void>(resolve => { release = resolve })
  await page.route('**/api/vault?canvas=*', async route => {
    if (route.request().method() === 'POST') {
      posts.push(route.request().postDataJSON())
      if (posts.length === 1) await pending
    }
    await route.continue()
  })
  try {
    await start(page, '已开始保存')
    await expect.poll(() => posts.length).toBe(1)
    await editor(page).fill('请求期间追加的文字')
    await page.keyboard.press('Control+s')
    await expect(notice(page)).toHaveCount(0)
    expect(posts).toHaveLength(1)
  } finally { release() }
  await expect(notice(page)).toBeVisible()
  expect(posts).toHaveLength(2)
  expect(posts[0].version).toBeNull()
  expect(posts[1].version).toBeTruthy()
  expect(await texts()).toEqual(['请求期间追加的文字'])
  await page.reload()
  await expect(board(page).getByText('请求期间追加的文字', { exact: true })).toBeVisible()
})

test('外部文件变化时暂停自动和手动保存，确认重新读取后才恢复写入', async ({ page }) => {
  const external: CanvasDocument = { spaceBoard: 1, edges: [], nodes: [
    { id: 'external', type: 'text', shape: 'text', text: '另一窗口的修改', x: 0, y: 0, width: 200, height: 50 },
  ] }
  await writeFile(path, JSON.stringify(external))
  let writes = 0
  page.on('request', request => {
    if (request.method() === 'POST' && new URL(request.url()).searchParams.has('canvas')) writes++
  })
  await start(page, '本页草稿')
  const alert = board(page).getByRole('alert')
  await expect(alert).toContainText('已被修改')
  await page.keyboard.press('Control+s')
  const reload = alert.getByRole('button', { name: '重新读取' })
  const dialog = page.getByRole('dialog', { name: '放弃画板修改？' })
  await reload.click()
  await dialog.getByRole('button', { name: '继续编辑' }).click()
  await expect(board(page).getByText('本页草稿', { exact: true })).toBeVisible()
  expect(await texts()).toEqual(['另一窗口的修改'])
  expect(writes).toBe(1)
  await reload.click()
  await dialog.getByRole('button', { name: '放弃修改' }).click()
  await expect(alert).toHaveCount(0)
  await expect(board(page).getByText('另一窗口的修改', { exact: true })).toBeVisible()
  await start(page, '同步后继续记录')
  await expect.poll(texts).toEqual(['另一窗口的修改', '同步后继续记录'])
})

test('切换标签页时直接保存已输入内容，并保留输入框与撤销边界', async ({ page }) => {
  await page.clock.install()
  await page.clock.pauseAt(new Date(Date.now() + 1500))
  await start(page, '切换标签前')
  expect(await texts()).toBeUndefined()
  const reply = page.waitForResponse(res => res.request().method() === 'POST' && res.url().includes('?canvas='))
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' })
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await reply
  await expect.poll(texts).toEqual(['切换标签前'])
  await expect(editor(page)).toHaveValue('切换标签前')
  await expect(notice(page)).toHaveCount(0)
  await page.evaluate(() => {
    Reflect.deleteProperty(document, 'visibilityState')
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await page.clock.resume()
  await editor(page).fill('切换回来后')
  await page.keyboard.press('Control+s')
  await expect(notice(page)).toBeVisible()
  await page.keyboard.press('Control+z')
  await expect(board(page).locator('[data-node]')).toHaveCount(0)
})
