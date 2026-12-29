import { expect, test, type Page } from '@playwright/test'
import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import type { CanvasDocument } from '../../shared/board-types'

const id = process.env.SPACE_RUN_ID
if (!id || !/^[0-9a-f-]{36}$/.test(id)) throw new Error('缺少隔离测试库')
const root = join(tmpdir(), 'space-browser-' + id)
const project = '03_Projects/海边小屋'
const dir = join(root, 'Vault', project)
const route = '/#projects?project=' + encodeURIComponent(project + '/项目主页.md')
const path = join(dir, '项目画板.canvas')
const home = '---\ntype: project\nstatus: active\n---\n# 海边小屋\n\n## 项目目标\n\n看海\n\n## 任务\n- [ ] 画平面图\n'
const legacy = JSON.stringify({ nodes: [{ type: 'text', text: '以前的想法' }], edges: [] })

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await mkdir(join(dir, '资料'), { recursive: true })
  await mkdir(join(dir, '附件'))
  await writeFile(join(dir, '项目主页.md'), home)
  await writeFile(join(dir, '项目画布.canvas'), legacy)
  await writeFile(join(dir, '资料/预算.md'), '# 装修预算\n[[明细.txt]]')
  await writeFile(join(dir, '附件/明细.txt'), '样品 70 元')
})
test.afterEach(async () => { await rm(root, { recursive: true, force: true }) })

const btn = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const board = (page: Page) => page.getByRole('region', { name: '项目画板' })
const edit = (page: Page) => page.getByRole('textbox', { name: '编辑内容' })
const center = (page: Page) => {
  const { width, height } = page.viewportSize()!
  return { x: Math.round(width / 2), y: Math.round(height / 2) }
}
async function open(page: Page) {
  await page.goto(route)
  await btn(page, '项目画板').click()
  await expect(board(page)).toBeVisible()
  await expect(page).toHaveURL(/view=canvas/)
}
async function draft(page: Page, text: string) {
  const { x, y } = center(page)
  await page.mouse.dblclick(x - 5, y - 90)
  await page.getByRole('toolbar', { name: '插入图形' }).getByRole('button', { name: '文字', exact: true }).click()
  await edit(page).fill(text)
  await page.keyboard.press('Control+Enter')
  await expect(edit(page)).toHaveCount(0)
}
async function saved() {
  return JSON.parse(await readFile(path, 'utf8')) as CanvasDocument
}
async function save(page: Page) {
  await btn(page, '保存画板').click()
  await expect(btn(page, '保存画板')).toHaveCount(0)
  await expect(page.getByRole('status')).toContainText('已保存')
}
async function fit(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth &&
    document.documentElement.scrollHeight <= innerHeight)).toBe(true)
}

test('项目画板只有自由画板，保存不碰原文件，退出返回原项目', async ({ page }) => {
  await open(page)
  await expect(board(page)).toContainText('双击开始画图，或选择')
  await expect(board(page).locator('[data-node]')).toHaveCount(0)
  await expect(board(page)).not.toContainText(/画平面图|装修预算|以前的想法/)
  await fit(page)
  expect(await readdir(dir)).not.toContain('项目画板.canvas')
  await draft(page, '想要落地窗')
  await expect(btn(page, '看板')).toHaveCount(0)
  await expect(board(page).getByText('想要落地窗', { exact: true })).toBeVisible()
  await btn(page, '撤销').click()
  await expect(board(page).locator('[data-node]')).toHaveCount(0)
  await btn(page, '重做').click()
  await save(page)
  await page.reload()
  await expect(board(page).getByText('想要落地窗', { exact: true })).toBeVisible()
  expect((await saved()).nodes).toMatchObject([{ text: '想要落地窗', shape: 'text' }])
  expect(await readFile(join(dir, '项目画布.canvas'), 'utf8')).toBe(legacy)
  expect(await readFile(join(dir, '项目主页.md'), 'utf8')).toBe(home)
  await btn(page, '退出').click()
  await expect(page.getByRole('region', { name: '项目管理' })).toContainText('海边小屋')
})

test('画板模板可编辑、查找、撤销并导出 PNG，编辑结果自动保存', async ({ page }) => {
  await open(page)
  await btn(page, '模板').click()
  const dialog = page.getByRole('dialog', { name: '画板模板' })
  await dialog.getByRole('button', { name: '思维导图', exact: true }).click()
  const nodes = board(page).locator('[data-node]')
  expect(await nodes.count()).toBeGreaterThan(2)
  await btn(page, '撤销').click()
  await expect(nodes).toHaveCount(0)
  await btn(page, '重做').click()
  await nodes.first().dblclick()
  await edit(page).fill('构思中的小屋')
  await page.keyboard.press('Control+Enter')
  await btn(page, '查找').click()
  await page.getByRole('searchbox', { name: '查找画板内容' }).fill('小屋')
  await page.getByRole('button', { name: '定位「构思中的小屋」' }).click()
  await expect(board(page).getByText('构思中的小屋', { exact: true })).toBeInViewport()
  await btn(page, '分享').click()
  const wait = page.waitForEvent('download')
  await btn(page, '导出 PNG').click()
  const png = await wait
  expect(png.suggestedFilename()).toContain('海边小屋')
  expect((await readFile(await png.path())).subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a')
  await expect.poll(async () => (await readdir(dir)).includes('项目画板.canvas') &&
    (await saved()).nodes.some(n => n.type === 'text' && n.text === '构思中的小屋')).toBe(true)
  expect(await readFile(join(dir, '项目画布.canvas'), 'utf8')).toBe(legacy)
  await fit(page)
})

test('画板不会覆盖并发修改，冲突时可以取消退出，只读时禁止绘制', async ({ page }) => {
  await open(page)
  await expect(btn(page, '模板')).toBeVisible()
  await draft(page, '未保存的想法')
  const data = JSON.stringify({ spaceBoard: 1, nodes: [], edges: [] })
  await writeFile(path, data)
  await page.keyboard.press('Control+s')
  await expect(board(page).getByRole('alert')).toBeVisible()
  expect(await readFile(path, 'utf8')).toBe(data)
  const discard = page.getByRole('dialog', { name: '放弃画板修改？' })
  await btn(page, '退出').click()
  await discard.getByRole('button', { name: '继续编辑' }).click()
  await expect(board(page).getByText('未保存的想法')).toBeVisible()
  await btn(page, '退出').click()
  await discard.getByRole('button', { name: '放弃修改' }).click()
  await expect(board(page)).toHaveCount(0)
  await writeFile(join(dir, '项目主页.md'), home.replace('active', 'completed'))
  await page.goto(route + '&view=canvas')
  await page.reload()
  await expect(btn(page, '只读')).toBeVisible()
  await page.mouse.dblclick(center(page).x, center(page).y - 100)
  await expect(edit(page)).toHaveCount(0)
  await expect(btn(page, '保存画板')).toHaveCount(0)
  await btn(page, '退出').click()
  await expect(btn(page, '项目画板')).toBeVisible()
})

test('项目画板支持一次上传图片、视频和文件，保存引用并移除元素不删除附件', async ({ page }) => {
  await open(page)
  await expect(btn(page, '上传附件')).toBeEnabled()
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64')
  const webm = await page.evaluate(async () => {
    const canvas = document.createElement('canvas')
    canvas.width = 160
    canvas.height = 90
    const context = canvas.getContext('2d')!
    const stream = canvas.captureStream(12)
    const recorder = new MediaRecorder(stream, { mimeType: 'video/webm;codecs=vp8' })
    const result = new Promise<Blob>(resolve => { recorder.ondataavailable = e => resolve(e.data) })
    recorder.start()
    for (const color of ['#3255ff', '#219874', '#ff8a12']) {
      context.fillStyle = color
      context.fillRect(0, 0, 160, 90)
      await new Promise(resolve => setTimeout(resolve, 120))
    }
    recorder.stop()
    const video = await result
    stream.getTracks().forEach(track => track.stop())
    return Array.from(new Uint8Array(await video.arrayBuffer()))
  })
  const files = [{ name: '样品.png', mimeType: 'image/png', buffer: png },
    { name: '片段.webm', mimeType: 'video/webm', buffer: Buffer.from(webm) },
    { name: '说明.txt', mimeType: 'text/plain', buffer: Buffer.from('启发我的颜色') }]
  const picker = page.waitForEvent('filechooser')
  await btn(page, '上传附件').click()
  await (await picker).setFiles(files)
  const cards = board(page).locator('[data-node]')
  await expect(cards).toHaveCount(3)
  await expect(board(page).getByRole('img', { name: '样品.png' })).toHaveJSProperty('naturalWidth', 1)
  await expect(board(page).locator('video')).toHaveAttribute('src', /^\/api\/vault\?asset=/)
  const video = board(page).locator('video')
  await expect(video).toHaveJSProperty('videoWidth', 160)
  await video.evaluate(async (el: HTMLVideoElement) => { el.muted = true; await el.play() })
  await expect.poll(() => video.evaluate((el: HTMLVideoElement) => el.currentTime)).toBeGreaterThan(0)
  for (const file of files) expect(await readFile(join(dir, '附件', file.name))).toEqual(file.buffer)
  await save(page)
  expect((await saved()).nodes.map(n => n.type === 'file' && n.file)).toEqual(files.map(f => project + '/附件/' + f.name))
  await page.reload()
  await expect(cards).toHaveCount(3)
  await cards.filter({ hasText: '说明.txt' }).dblclick()
  await expect(page.getByRole('dialog')).toContainText('启发我的颜色')
  await page.keyboard.press('Escape')
  await page.keyboard.press('Control+a')
  await page.keyboard.press('Delete')
  await expect(cards).toHaveCount(0)
  await save(page)
  expect((await saved()).nodes).toHaveLength(0)
  for (const file of files) expect(await readFile(join(dir, '附件', file.name))).toEqual(file.buffer)
  await btn(page, '退出').click()
  await expect(page.locator('.project-attachments .asset-row')).toHaveCount(2)
  await btn(page, '查看全部项目附件').click()
  const attachments = page.getByRole('dialog', { name: '项目附件' })
  for (const file of files) await expect(attachments.getByText(file.name, { exact: true })).toBeVisible()
})

test('画板绘制、拖动、连线和手写可保存，撤销按手势计算', async ({ page, isMobile }) => {
  await open(page)
  const nodes = board(page).locator('[data-node]')
  const lines = board(page).locator('svg[data-edge]')
  await btn(page, '形状').click()
  await btn(page, '圆角矩形').click()
  const drag = async (x: number, y: number, endX: number, endY: number) => {
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(endX, endY, { steps: 12 })
    await page.mouse.up()
  }
  await (isMobile ? drag(76, 195, 210, 286) : drag(250, 310, 460, 425))
  await expect(nodes).toHaveCount(1)
  await nodes.first().dblclick()
  await edit(page).fill('草稿')
  await page.keyboard.press('Control+Enter')
  await btn(page, '便签').click()
  const x = isMobile ? 220 : 870
  const y = isMobile ? 502 : 385
  await page.mouse.click(x, y)
  await edit(page).fill('把想法连起来')
  await page.keyboard.press('Control+Enter')
  await expect(nodes).toHaveCount(2)
  await nodes.first().click()
  const port = (await page.locator('[data-port="right"]').boundingBox())!
  await drag(port.x + port.width / 2, port.y + port.height / 2, x, y)
  await expect(lines).toHaveCount(1)
  await drag(x + 30, y + 32, x + 60, y + 102)
  await page.keyboard.press('Control+z')
  const reset = (await nodes.nth(1).boundingBox())!
  expect(reset.y).toBeCloseTo(y, 0)
  await btn(page, '画笔').click()
  await (isMobile ? drag(90, 615, 285, 695) : drag(400, 560, 720, 635))
  await page.keyboard.press('Escape')
  await expect(nodes).toHaveCount(3)
  await page.keyboard.press('Control+s')
  await expect(page.getByRole('status')).toContainText('画板已保存')
  const doc = await saved()
  expect(doc.edges).toMatchObject([{ fromNode: doc.nodes[0].id, toNode: doc.nodes[1].id }])
  expect(doc.nodes[2]).toMatchObject({ shape: 'pen' })
  expect(doc.nodes[2].points!.length).toBeGreaterThan(2)
  await page.reload()
  await expect(nodes).toHaveCount(3)
  await expect(lines).toHaveCount(1)
})

test('画板可以放入已有附件、编辑表格、清空后撤销并切换浏览模式', async ({ page }) => {
  await open(page)
  await btn(page, '更多').click()
  await btn(page, '插入已有附件').click()
  await page.getByRole('dialog').getByText('明细.txt', { exact: true }).click()
  const nodes = board(page).locator('[data-node]')
  await expect(nodes).toHaveCount(1)
  expect(await readdir(join(dir, '附件'))).toEqual(['明细.txt'])
  await btn(page, '表格').click()
  await page.mouse.click(center(page).x, 552)
  const cell = board(page).locator('[data-cell="0,0"]')
  await cell.dblclick()
  await edit(page).fill('型号')
  await page.keyboard.press('Tab')
  await edit(page).fill('厚度')
  await page.keyboard.press('Control+Enter')
  await expect(cell).toHaveText('型号')
  await btn(page, '更多').click()
  const clear = page.getByRole('dialog', { name: '清空画板' })
  await btn(page, '清空画板').click()
  await expect(clear).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(nodes).toHaveCount(2)
  await btn(page, '更多').click()
  await btn(page, '清空画板').click()
  await clear.getByRole('button', { name: '确认清空' }).click()
  await expect(nodes).toHaveCount(0)
  await btn(page, '撤销').click()
  await expect(nodes).toHaveCount(2)
  await save(page)
  await btn(page, '编辑').click()
  await btn(page, '仅浏览').click()
  await cell.dblclick()
  await expect(edit(page)).toHaveCount(0)
  await btn(page, '浏览').click()
  await btn(page, '继续编辑').click()
  await expect(btn(page, '编辑')).toBeVisible()
  await page.reload()
  await expect(board(page).locator('[data-cell="0,1"]')).toHaveText('厚度')
})

test('画板连续加入附件不会互相盖住，同一个文件再次引用不写副本', async ({ page }) => {
  const progress = '# 项目进度\n\n- [ ] 核对尺寸\n'
  await writeFile(join(dir, '项目进度.md'), progress)
  await open(page)
  for (const title of ['尺子.md', '配色.txt']) {
    const picker = page.waitForEvent('filechooser')
    await btn(page, '上传附件').click()
    await (await picker).setFiles([{ name: title, mimeType: 'text/plain', buffer: Buffer.from('# 外部素材\n- [ ] 不计入项目') }])
    await expect(board(page).getByText(title, { exact: true })).toBeVisible()
  }
  await btn(page, '更多').click()
  await btn(page, '插入已有附件').click()
  await page.getByRole('dialog').getByText('配色.txt', { exact: true }).click()
  await save(page)
  const data = await saved()
  expect(data.nodes.length).toBe(3)
  for (const [i, a] of data.nodes.entries()) {
    for (const b of data.nodes.slice(i + 1)) {
      expect(a.x >= b.x + b.width || a.x + a.width <= b.x || a.y >= b.y + b.height || a.y + a.height <= b.y).toBe(true)
    }
  }
  expect((await readdir(join(dir, '附件'))).sort()).toEqual(['明细.txt', '尺子.md', '配色.txt'].sort())
  await btn(page, '退出').click()
  const tree = page.getByRole('region', { name: '项目进度', exact: true })
  await expect(tree).toContainText('0 / 1')
  await expect(tree.getByRole('checkbox', { name: '核对尺寸' })).toBeVisible()
  await expect(tree).not.toContainText(/不计入项目|画平面图/)
  expect(await readFile(join(dir, '项目进度.md'), 'utf8')).toBe(progress)
})

test.describe('触控画板', () => {
  test.use({ hasTouch: true })
  test('双击、单指拖动和双指缩放不会生成额外的卡片', async ({ page }) => {
    await open(page)
    await expect(btn(page, '模板')).toBeEnabled()
    const { x, y } = center(page)
    await page.touchscreen.tap(x, y - 64)
    await page.touchscreen.tap(x, y - 64)
    await page.getByRole('toolbar', { name: '插入图形' }).getByRole('button', { name: '文字', exact: true }).tap()
    await edit(page).fill('触控草稿')
    await page.touchscreen.tap(x + 5, y + 168)
    const item = board(page).locator('[data-node]')
    await expect(item).toHaveCount(1)
    const initial = (await item.boundingBox())!
    const device = await page.context().newCDPSession(page)
    async function touch(type: 'touchStart' | 'touchMove' | 'touchEnd', points: number[][]) {
      await device.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y], i) => ({ x, y, id: i + 1 })) })
    }
    await touch('touchStart', [[x, y - 64]])
    await touch('touchMove', [[x + 5, y + 10]])
    await touch('touchEnd', [])
    await expect.poll(async () => (await item.boundingBox())!.y).toBeCloseTo(initial.y + 74, 0)
    await touch('touchStart', [[x - 55, y + 120], [x + 55, y + 120]])
    await touch('touchMove', [[x - 95, y + 120], [x + 95, y + 120]])
    await touch('touchEnd', [])
    await expect(btn(page, '缩放比例')).not.toHaveText('100%')
    await expect(item).toHaveCount(1)
    await save(page)
    expect((await saved()).nodes).toMatchObject([{ shape: 'text', text: '触控草稿' }])
  })
})

test('刚写完便签就拖动其他内容，仍保留输入，移动和文字可分别撤销', async ({ page }) => {
  await open(page)
  const { x, y } = center(page)
  await draft(page, '起点')
  await btn(page, '便签').click()
  await page.mouse.click(x, y + 140)
  await edit(page).fill('刚写下的点子')
  const start = (await board(page).locator('[data-kind=text]').first().boundingBox())!
  await page.mouse.move(start.x + start.width / 2, start.y + start.height / 2)
  await page.mouse.down()
  await page.mouse.move(start.x + start.width / 2 + 10, start.y + start.height / 2 - 66, { steps: 8 })
  await page.mouse.up()
  const sticky = board(page).locator('[data-kind=sticky]')
  await expect(sticky.locator('.wb-node-text')).toHaveText('刚写下的点子')
  await btn(page, '撤销').click()
  await expect(sticky.locator('.wb-node-text')).toHaveText('刚写下的点子')
  await btn(page, '撤销').click()
  await expect(sticky).toHaveCount(0)
  await btn(page, '重做').click()
  await expect(sticky.locator('.wb-node-text')).toHaveText('刚写下的点子')
  await sticky.dblclick()
  await edit(page).fill('补充说明')
  await save(page)
  expect((await saved()).nodes[1]).toMatchObject({ text: '补充说明' })
})

test('画板粘贴和拖放直接写项目附件，部分失败保留已上传文件和原草稿', async ({ page }) => {
  await open(page)
  await draft(page, '自用参考')
  await page.evaluate(() => {
    const transfer = new DataTransfer()
    const file = new File(['贴入的文本'], '灵感.txt', { type: 'text/plain' })
    transfer.items.add(file)
    document.dispatchEvent(new ClipboardEvent('paste', { clipboardData: transfer, bubbles: true, cancelable: true }))
  })
  await expect(board(page).getByText('灵感.txt', { exact: true })).toBeVisible()
  const transfer = await page.evaluateHandle(() => {
    const data = new DataTransfer()
    data.items.add(new File(['原图说明'], '说明.txt', { type: 'text/plain' }))
    data.items.add(new File(['无效名称'], '.hidden', { type: 'text/plain' }))
    return data
  })
  await page.locator('.wb-viewport').dispatchEvent('drop', { dataTransfer: transfer, clientX: center(page).x, clientY: 605 })
  await expect(board(page).getByRole('alert')).toContainText('未能添加')
  await expect(board(page).getByText('说明.txt', { exact: true })).toBeVisible()
  await btn(page, '关闭提示').click()
  await expect(board(page).getByRole('alert')).toHaveCount(0)
  await expect(board(page).getByText('自用参考', { exact: true })).toBeVisible()
  await save(page)
  const data = await saved()
  expect(data.nodes).toHaveLength(3)
  expect(await readFile(join(dir, '附件/灵感.txt'), 'utf8')).toBe('贴入的文本')
  expect(await readFile(join(dir, '附件/说明.txt'), 'utf8')).toBe('原图说明')
  expect(await readdir(join(dir, '附件'))).not.toContain('.hidden')
})

test('编辑时本地服务中断，失焦保留文字，恢复连接后能继续保存', async ({ page }) => {
  await open(page)
  await expect(btn(page, '模板')).toBeVisible()
  const { x, y } = center(page)
  await page.mouse.dblclick(x, y - 80)
  await page.getByRole('toolbar', { name: '插入图形' }).getByRole('button', { name: '文字', exact: true }).click()
  await edit(page).fill('刚想到的一句话')
  await page.route('**/api/vault', route => route.abort())
  await page.evaluate(() => window.dispatchEvent(new Event('focus')))
  await expect(board(page).getByRole('alert')).toContainText('连接中断')
  await page.mouse.click(x, y + 160)
  await expect(board(page).getByText('刚想到的一句话', { exact: true })).toBeVisible()
  await expect(btn(page, '保存画板')).toBeDisabled()
  expect(await readdir(dir)).not.toContain('项目画板.canvas')
  await page.unroute('**/api/vault')
  await board(page).getByRole('button', { name: '刷新资产库' }).click()
  await expect(btn(page, '保存画板')).toBeEnabled()
  await save(page)
  expect((await saved()).nodes).toMatchObject([{ text: '刚想到的一句话' }])
})

test('附件写入后等资产库刷新完成再恢复编辑，防止覆盖新草稿', async ({ page }) => {
  await open(page)
  await draft(page, '先写下的想法')
  let release!: () => void
  const waiting = new Promise<void>(resolve => { release = resolve })
  await page.route('**/api/vault', async route => {
    await waiting
    await route.continue()
  })
  const sync = page.waitForRequest(req => new URL(req.url()).pathname === '/api/vault' && !new URL(req.url()).search)
  const picker = page.waitForEvent('filechooser')
  await btn(page, '上传附件').click()
  await (await picker).setFiles([{ name: '配图说明.txt', mimeType: 'text/plain', buffer: Buffer.from('标题') }])
  try {
    await sync
    await expect(btn(page, '上传附件')).toBeDisabled()
    await expect(btn(page, '保存画板')).toBeDisabled()
    await page.mouse.dblclick(center(page).x, center(page).y + 140)
    await expect(edit(page)).toHaveCount(0)
  } finally {
    release()
  }
  await expect(board(page).getByText('配图说明.txt', { exact: true })).toBeVisible()
  await expect(btn(page, '上传附件')).toBeEnabled()
  await save(page)
  expect((await saved()).nodes).toMatchObject([{ text: '先写下的想法' }, { file: project + '/附件/配图说明.txt' }])
})
