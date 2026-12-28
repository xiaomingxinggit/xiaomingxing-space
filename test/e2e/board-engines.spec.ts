import { expect, test, type Page } from '@playwright/test'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { CanvasDocument } from '../../shared/board-types'

const id = process.env.SPACE_RUN_ID
if (!id || !/^[0-9a-f-]{36}$/.test(id)) throw new Error('缺少隔离测试库')
const root = join(tmpdir(), 'space-browser-' + id)
const project = '03_Projects/原生绘图'
const dir = join(root, 'Vault', project)
const path = join(dir, '项目画板.canvas')
const route = '/#projects?project=' + encodeURIComponent(project + '/项目主页.md') + '&view=canvas'
const btn = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const nodes = (page: Page) => page.locator('.wb-viewport [data-node]')
const saved = async () => JSON.parse(await readFile(path, 'utf8')) as CanvasDocument
async function save(page: Page) {
  await expect(page.getByText('正在存入项目附件…')).toHaveCount(0)
  await page.keyboard.press('Control+s')
  await expect(page.getByRole('status').filter({ hasText: '画板已保存' })).toBeVisible()
  await expect(btn(page, '保存画板')).toHaveCount(0)
}

test.use({ hasTouch: true })

test.beforeEach(async ({ page }) => {
  await mkdir(join(dir, '附件'), { recursive: true })
  await writeFile(join(dir, '项目主页.md'), '---\ntype: project\nstatus: active\n---\n# 原生绘图\n')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto(route)
  await expect(btn(page, '模板')).toBeVisible()
})

test.afterEach(async ({ page }) => {
  await page.close()
  await rm(root, { recursive: true, force: true, maxRetries: 5 })
})

const collect = (page: Page) => {
  const outside: string[] = []
  const origin = new URL(page.url()).origin
  page.on('request', req => {
    if (req.url().startsWith('http') && new URL(req.url()).origin !== origin) outside.push(req.url())
  })
  return outside
}

for (const [kind, first, next] of [
  ['Mermaid', 'gitGraph\n commit\n branch develop\n commit', 'gitGraph\n commit\n commit'],
  ['PlantUML', '@startwbs\n* 城市\n** 杭州\n** 上海\n@endwbs', '@startuml\nclass City\nCity --> Street\n@enduml'],
]) test(kind + ' 原生渲染仅访问本机，附件保留，源码重开、再编辑及撤销', async ({ page, isMobile }) => {
  const outside = collect(page)
  if (isMobile) await btn(page, '上传附件').tap()
  else await btn(page, '上传附件').hover()
  await btn(page, kind + ' 绘图').click()
  const editor = page.getByRole('textbox', { name: kind + ' 绘图代码' })
  await editor.fill(first)
  await btn(page, '原生渲染').click({ timeout: 3000 })
  const picture = page.getByRole('img', { name: '原生图表预览' })
  await expect(picture).toBeVisible({ timeout: 10000 })
  expect(await picture.evaluate(n => (n as HTMLImageElement).naturalWidth)).toBeGreaterThan(40)
  await btn(page, '插入画板').click()
  await expect(nodes(page).getByRole('img')).toBeVisible()
  await save(page)
  const [original] = (await saved()).nodes
  expect(original.diagram).toEqual({ kind: kind.toLowerCase(), code: first })
  if (original.type !== 'file') throw new Error('图表缺少附件引用')
  const png = await readFile(join(root, 'Vault', original.file))
  expect(png.subarray(1, 4).toString()).toEqual('PNG')
  await page.reload()
  await nodes(page).click()
  await btn(page, '编辑图表代码').click()
  await expect(editor).toHaveValue(first)
  const examples = page.getByRole('combobox', { name: '切换示例' })
  await examples.selectOption({ label: '时序图' })
  await expect(editor).not.toHaveValue(first)
  await examples.selectOption({ label: '自定义' })
  await expect(editor).toHaveValue(first)
  await editor.fill('!includeurl https://example.org/demo')
  await expect(btn(page, '更新图表')).toBeDisabled()
  await expect(page.getByText(/含有外部资源/)).toBeVisible()
  await editor.fill(next)
  await expect(picture).toBeVisible({ timeout: 10000 })
  await btn(page, '更新图表').click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await save(page)
  const current = await saved()
  expect(current.nodes).toHaveLength(1)
  expect(current.nodes[0]).toMatchObject({ id: original.id, diagram: { code: next } })
  expect(current.nodes[0]).not.toMatchObject({ file: original.file })
  await page.keyboard.press('Control+z')
  await save(page)
  expect((await saved()).nodes[0]).toEqual(original)
  expect(await readFile(join(root, 'Vault', original.file))).toEqual(png)
  expect(outside).toEqual([])
})

test('原生图表上传失败保留编辑代码与预览，可以直接重试', async ({ page, isMobile }) => {
  if (isMobile) await btn(page, '上传附件').tap()
  else await btn(page, '上传附件').hover()
  await btn(page, 'Mermaid 绘图').click()
  const editor = page.getByRole('textbox', { name: 'Mermaid 绘图代码' })
  const code = 'gitGraph\n commit\n branch editor\n commit'
  await editor.fill(code)
  await btn(page, '原生渲染').click()
  await page.route('**/api/vault?upload=*', route => route.fulfill({ status: 409, json: { message: '测试文件正被占用' } }), { times: 1 })
  await btn(page, '插入画板').click()
  await expect(page.getByRole('dialog').getByRole('alert')).toContainText('重试')
  await expect(editor).toHaveValue(code)
  await expect(page.getByRole('img', { name: '原生图表预览' })).toBeVisible()
  await btn(page, '插入画板').click()
  await expect(nodes(page)).toHaveCount(1)
  await save(page)
  expect((await saved()).nodes[0].diagram?.code).toBe(code)
})
