import { expect, test, type Page } from '@playwright/test'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { CanvasDocument } from '../../shared/board-types'

const id = process.env.SPACE_RUN_ID
if (!id || !/^[0-9a-f-]{36}$/.test(id)) throw new Error('缺少隔离测试库')
const root = join(tmpdir(), 'space-browser-' + id)
const project = '03_Projects/图片校准'
const dir = join(root, 'Vault', project)
const path = join(dir, '项目画板.canvas')
const route = '/#projects?project=' + encodeURIComponent(project + '/项目主页.md') + '&view=canvas'
const btn = (page: Page, name: string) => page.getByRole('button', { name, exact: true })

const nodes = (page: Page) => page.locator('.wb-viewport [data-node]')
const saved = async () => JSON.parse(await readFile(path, 'utf8')) as CanvasDocument
async function drag(page: Page, x: number, y: number, endX: number, endY: number, button: 'left' | 'right' = 'left') {
  await page.mouse.move(x, y)
  await page.mouse.down({ button })
  await page.mouse.move(endX, endY, { steps: 8 })
  await page.mouse.up({ button })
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


async function picture(page: Page, width = 384, height = 216) {
  const bytes = await page.evaluate(([w, h]) => {
    const c = document.createElement('canvas')
    c.width = w
    c.height = h
    const ctx = c.getContext('2d')!
    ctx.fillStyle = '#2f5cb8'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#f5ae53'
    ctx.fillRect(w / 2, 0, w / 2, h / 2)
    ctx.fillRect(0, h / 2, w / 2, h / 2)
    return c.toDataURL().split(',')[1]
  }, [width, height])
  return { name: '双色校准.png', mimeType: 'image/png', buffer: Buffer.from(bytes, 'base64') }
}
async function add(page: Page, image: Awaited<ReturnType<typeof picture>>) {
  const chooser = page.waitForEvent('filechooser')
  await btn(page, '图片和视频').click()
  await (await chooser).setFiles(image)
  await expect(nodes(page).getByRole('img', { name: image.name })).toBeVisible()
}
const crop = (page: Page) => page.getByRole('dialog', { name: '裁剪图片' })
async function choose(page: Page, mode: string) {
  await crop(page).getByRole('button', { name: '裁剪比例' }).click()
  const items = crop(page).getByRole('menuitem')
  await expect(items).toHaveCount(7)
  const size = await items.evaluateAll(rows => rows.map(r => r.getBoundingClientRect().y))
  expect(size[6] - size[0]).toBeGreaterThan(176)
  await crop(page).getByRole('menuitem', { name: mode, exact: true }).click()
}

test('粘贴图片按原尺寸以光标为中心，拉任意一边等比缩放', async ({ page, isMobile }) => {
  const w = isMobile ? 160 : 384, h = isMobile ? 90 : 216
  const x = isMobile ? 202 : 463, y = isMobile ? 290 : 413
  const sample = await picture(page, w, h)
  await page.mouse.move(x, y)
  await page.evaluate(({ name, bytes }) => {
    const clipboardData = new DataTransfer()
    clipboardData.items.add(new File([new Uint8Array(bytes)], name, { type: 'image/png' }))
    window.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }))
  }, { name: sample.name, bytes: Array.from(sample.buffer) })
  const node = nodes(page)
  await expect(node).toHaveCSS('width', w + 'px', { timeout: 2500 })
  await expect(node).toHaveCSS('height', h + 'px')
  const rect = (await node.boundingBox())!
  expect(rect.x + rect.width / 2).toBeCloseTo(x, 0)
  expect(rect.y + rect.height / 2).toBeCloseTo(y, 0)
  const grip = (await page.locator('[data-resize=e]').boundingBox())!
  const right = grip.x + grip.width / 2, mid = grip.y + grip.height / 2
  await drag(page, right, mid, right + 32, mid)
  await expect(node).toHaveCSS('width', w + 32 + 'px')
  await expect(node).toHaveCSS('height', h + 18 + 'px')
  const after = (await node.boundingBox())!
  expect(after.x).toBeCloseTo(rect.x, 0)
  expect(after.y + after.height / 2).toBeCloseTo(y, 0)
  await save(page)
  expect(await readFile(join(dir, '附件', sample.name))).toEqual(sample.buffer)
})

test('连续转动四次还原图片，拖回起点不会被误判为单击，重置后手柄仍可用', async ({ page }) => {
  await add(page, await picture(page, 600, 320))
  await page.keyboard.press('Enter')
  const turn = btn(page, '旋转原图')
  const area = crop(page).getByRole('status')
  await expect(area).toHaveText('600 × 320 px')
  const h = (await turn.boundingBox())!
  const x = h.x + h.width / 2, y = h.y + h.height / 2
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + 56, y + 56, { steps: 5 })
  await expect(turn).not.toHaveAttribute('data-angle', '0')
  await page.mouse.move(x, y, { steps: 5 })
  await page.mouse.up()
  await expect(turn).toHaveAttribute('data-angle', '0')
  for (let i = 0; i < 4; i++) await turn.click()
  await expect(turn).toHaveAttribute('data-angle', '0')
  await expect(area).toHaveText('600 × 320 px')
  await turn.press('Shift+ArrowRight')
  await turn.press('Shift+ArrowLeft')
  await expect(area).toHaveText('600 × 320 px')
  await turn.click()
  await btn(page, '重置图片').click()
  await turn.click({ timeout: 2000 })
  await expect(turn).toHaveAttribute('data-angle', '90')
  await page.keyboard.press('Shift+Escape')
  await expect(nodes(page)).toHaveCSS('width', '600px')
})

test('裁剪过程中拖入另一份文件，不上传也不打断当前取景', async ({ page }) => {
  await add(page, await picture(page, 160, 120))
  await page.keyboard.press('Enter')
  await choose(page, '圆形')
  await crop(page).evaluate(el => {
    const files = new DataTransfer()
    files.items.add(new File(['test'], '不要上传.txt'))
    el.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: files }))
  })
  await expect(crop(page)).toBeVisible()
  await btn(page, '完成').click()
  await save(page)
  expect((await saved()).nodes).toHaveLength(1)
  await expect(readFile(join(dir, '附件', '不要上传.txt'))).rejects.toMatchObject({ code: 'ENOENT' })
})

test('裁剪手柄分离，单击旋转原图，固定取景与输出像素一致，重开能微调和取消', async ({ page }) => {
  const image = await picture(page, 200, 100)
  await add(page, image)
  await page.keyboard.press('Enter')
  for (const name of ['缩放原图左上角', '调整左上角']) {
    const handle = btn(page, name)
    await expect(handle).toBeVisible()
    expect(await handle.evaluate(el => {
      const b = el.getBoundingClientRect()
      return document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2) === el
    })).toBe(true)
  }
  await choose(page, '正方形')
  const turn = btn(page, '旋转原图')
  const frame = page.locator('.wb-crop-frame')
  const before = await frame.boundingBox()
  await turn.click({ timeout: 2000 })
  expect(await frame.boundingBox()).toEqual(before)
  await expect(turn).toHaveAttribute('data-angle', '90')
  await btn(page, '完成').click()
  await save(page)
  const n = (await saved()).nodes[0]
  expect(n).toMatchObject({ width: 100, height: 100, cropAngle: 90, cropMode: 'square' })
  await page.reload()
  await nodes(page).click()
  await page.keyboard.press('Enter')
  await expect(turn).toHaveAttribute('data-angle', '90')
  await turn.press('ArrowRight')
  await expect(turn).toHaveAttribute('data-angle', '91')
  await page.keyboard.press('Shift+Escape')
  await expect(crop(page)).toBeHidden()
  await page.evaluate(() => {
    window.print = () => {
      const cv = document.querySelector<HTMLCanvasElement>('.wb-print-board canvas')!
      const ctx = cv.getContext('2d')!
      const pixel = (x: number, y: number) => Array.from(ctx.getImageData(x, y, 1, 1).data)
      document.body.dataset.turned = JSON.stringify([pixel(20, 20), pixel(80, 20)])
    }
  })
  await btn(page, '更多').click()
  await btn(page, '导出').click()
  await btn(page, '打印 / 保存为 PDF').click()
  await expect(page.locator('body')).toHaveAttribute('data-turned', '[[245,174,83,255],[47,92,184,255]]')
  expect((await saved()).nodes[0]).toEqual(n)
  expect(await readFile(join(dir, '附件', image.name))).toEqual(image.buffer)
})

test('替换为不同比例后，裁剪只点选而未拖动不会改变图框或增加历史', async ({ page }) => {
  await add(page, await picture(page, 160, 160))
  const picker = page.waitForEvent('filechooser')
  await btn(page, '替换图片').click()
  await (await picker).setFiles({ ...await picture(page, 160, 80), name: '横图.png' })
  await expect(nodes(page).getByRole('img', { name: '横图.png' })).toBeVisible()
  await page.keyboard.press('Enter')
  await page.locator('.wb-crop-frame').click()
  await page.locator('.wb-crop-frame').press('ArrowLeft')
  await btn(page, '完成').click()
  await expect(nodes(page)).toHaveCSS('height', '160px')
  await page.keyboard.press('Control+z')
  await expect(nodes(page).getByRole('img', { name: '双色校准.png' })).toBeVisible()
})

test('圆形裁剪的打印位图只含可见像素，换图后清除旧裁剪且可撤销', async ({ page }) => {
  const image = await picture(page, 240, 120)
  await add(page, image)
  await page.keyboard.press('Enter')
  await choose(page, '圆形')
  await btn(page, '完成').click()
  await page.evaluate(() => {
    window.print = () => {
      const cv = document.querySelector<HTMLCanvasElement>('.wb-print-board canvas')!
      const ctx = cv.getContext('2d')!
      const pixel = (x: number, y: number) => Array.from(ctx.getImageData(x, y, 1, 1).data)
      document.body.dataset.pixels = JSON.stringify([pixel(0, 0), pixel(90, 60)])
    }
  })
  await btn(page, '更多').click()
  await btn(page, '导出').click()
  await btn(page, '打印 / 保存为 PDF').click()
  await expect(page.locator('body')).toHaveAttribute('data-pixels', '[[0,0,0,0],[47,92,184,255]]')
  const replacement = { ...await picture(page, 120, 120), name: '替换图.png' }
  const picker = page.waitForEvent('filechooser')
  await btn(page, '替换图片').click()
  const chosen = await picker
  expect(chosen.isMultiple()).toBe(false)
  await chosen.setFiles(replacement)
  await expect(nodes(page).getByRole('img', { name: replacement.name })).toBeVisible()
  await save(page)
  const [newFile] = (await saved()).nodes
  expect(newFile.cropMode).toBeUndefined()
  expect(newFile.crop).toBeUndefined()
  await page.keyboard.press('Control+z')
  await expect(nodes(page).getByRole('img', { name: image.name })).toBeVisible()
  await save(page)
  expect((await saved()).nodes[0]).toMatchObject({ file: project + '/附件/' + image.name, cropMode: 'circle' })
  for (const item of [image, replacement]) expect(await readFile(join(dir, '附件', item.name))).toEqual(item.buffer)
})

test('离线静态 SVG 可裁剪和导出，外部资源和脚本只作为文件', async ({ page }) => {
  const blocked: string[] = []
  await page.route('https://example.invalid/**', route => { blocked.push(route.request().url()); return route.abort() })
  const doc = (body: string) => Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 120">' + body + '</svg>')
  const svg = { name: '矢量.svg', mimeType: 'image/svg+xml', buffer: doc('<rect width="200" height="120" fill="#2277dd"/>') }
  await add(page, svg)
  const image = nodes(page).getByRole('img')
  await expect(image).toHaveAttribute('src', /^blob:/)
  await expect(nodes(page)).toHaveCSS('width', '200px')
  await page.keyboard.press('Enter')
  await choose(page, '圆形')
  await btn(page, '完成').click()
  await save(page)
  expect((await saved()).nodes[0]).toMatchObject({ svgPreview: true, cropMode: 'circle', width: 120 })
  await page.reload()
  await expect(image).toBeVisible()
  await btn(page, '分享').click()
  const download = page.waitForEvent('download')
  await btn(page, '导出 PNG').click()
  const png = await readFile(await (await download).path())
  const pixel = await page.evaluate(async bytes => {
    const bitmap = await createImageBitmap(new Blob([new Uint8Array(bytes)]))
    const ctx = document.createElement('canvas').getContext('2d')!
    ctx.drawImage(bitmap, -bitmap.width / 2, -bitmap.height / 2)
    return Array.from(ctx.getImageData(0, 0, 1, 1).data)
  }, Array.from(png))
  expect(pixel).toEqual([34, 119, 221, 255])
  await page.keyboard.press('Escape')
  const picker = page.waitForEvent('filechooser')
  await btn(page, '图片和视频').click()
  await (await picker).setFiles(['<image href="https://example.invalid/img"/>', '<script>fetch("https://example.invalid")</script>',
    '<path style="fill:url(https://example.invalid)" d="M0,0"/>'].map((body, i) =>
    ({ ...svg, name: '原件' + i + '.svg', buffer: doc(body) })))
  await expect(nodes(page).locator('.wb-attachment')).toHaveCount(3)
  expect(blocked).toEqual([])
  expect(await readFile(join(dir, '附件', svg.name))).toEqual(svg.buffer)
})

test('图片浮条原位替换、裁剪、下载和边框，下载仍是原件', async ({ page }) => {
  const sample = await picture(page, 224, 126)
  await add(page, sample)
  const bar = page.getByRole('toolbar', { name: '编辑所选内容' })
  expect(await bar.locator('a,button').evaluateAll(elements => elements.map(e => e.getAttribute('aria-label'))))
    .toEqual(['替换图片', '裁剪图片', '下载图片', '边框样式', '更多操作'])
  await btn(page, '边框样式').click()
  await expect(btn(page, '无边框')).toHaveAttribute('aria-pressed', 'true')
  await expect(btn(page, '4 像素')).toBeDisabled()
  await btn(page, '虚线').click()
  await btn(page, '4 像素').click()
  await btn(page, '边框样式').click()
  await save(page)
  expect((await saved()).nodes[0]).toMatchObject({ stroke: 4, dash: 'dashed' })
  await page.reload()
  await nodes(page).click()
  const dl = page.waitForEvent('download')
  await bar.getByRole('link', { name: '下载图片' }).click()
  expect(await readFile(await (await dl).path())).toEqual(sample.buffer)
})

test('原位圆形裁剪可继续取景、重置与撤销，重新打开保留比例与外观', async ({ page }) => {
  const sample = await picture(page, 224, 126)
  await add(page, sample)
  const before = (await nodes(page).boundingBox())!
  await page.keyboard.press('Enter')
  const dialog = crop(page)
  const selection = dialog.getByRole('group', { name: '裁剪选区' })
  await expect(selection).toBeVisible()
  expect((await selection.boundingBox())?.x).toBeCloseTo(before.x, 0)
  await choose(page, '圆形')
  await expect(dialog.getByRole('status')).toHaveText('126 × 126 px')
  const r = (await selection.boundingBox())!
  expect(r.width).toBeCloseTo(126, 0)
  expect(r.height).toBeCloseTo(126, 0)
  await drag(page, r.x + 63, r.y + 63, r.x + 83, r.y + 63)
  const moved = (await selection.boundingBox())!
  expect(moved.x).toBeCloseTo(r.x + 20, 0)
  await drag(page, before.x + 17, r.y + 23, before.x + 28, r.y + 23)
  expect((await selection.boundingBox())!.x).toBeCloseTo(moved.x, 0)
  await btn(page, '完成').click()
  await expect(nodes(page)).toHaveCSS('width', '126px')
  await save(page)
  const node = (await saved()).nodes[0]
  expect(node.cropMode).toBe('circle')
  expect(node.crop?.x).toBeCloseTo(58 / 224, 3)
  expect(node.crop?.width).toBeCloseTo(126 / 224, 3)
  await page.reload()
  await nodes(page).click()
  await btn(page, '裁剪图片').click()
  await expect(dialog.getByRole('button', { name: '裁剪比例' })).toContainText('圆形')
  await btn(page, '重置图片').click()
  await page.keyboard.press('Escape')
  await expect(nodes(page)).toHaveCSS('width', '224px')
  await page.keyboard.press('Control+z')
  await save(page)
  expect((await saved()).nodes[0]).toEqual(node)
  expect(await readFile(join(dir, '附件', sample.name))).toEqual(sample.buffer)
})
