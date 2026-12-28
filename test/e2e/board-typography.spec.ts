import { expect, test, type Page } from '@playwright/test'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { CanvasDocument } from '../../shared/board-types'

const id = process.env.SPACE_RUN_ID
if (!id || !/^[0-9a-f-]{36}$/.test(id)) throw new Error('缺少隔离测试库')
const root = join(tmpdir(), 'space-browser-' + id)
const project = '03_Projects/文字样式'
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
  await expect(page.getByRole('status')).toContainText('画板已保存')
  await expect(btn(page, '保存画板')).toHaveCount(0)
}

test.beforeEach(async ({ page }) => {
  await mkdir(join(dir, '附件'), { recursive: true })
  await writeFile(join(dir, '项目主页.md'), '---\ntype: project\nstatus: active\n---\n# 文字样式\n')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto(route)
  await expect(btn(page, '模板')).toBeVisible()
})

test.afterEach(async ({ page }) => {
  await page.close()
  await rm(root, { recursive: true, force: true, maxRetries: 5 })
})

const bar = (page: Page) => page.getByRole('toolbar', { name: '编辑所选内容' })
const selectText = async (page: Page, from: number, to: number) => {
  await editor(page).evaluate((el, [from, to]) => {
    if (el instanceof HTMLTextAreaElement) el.setSelectionRange(from, to)
    else {
      const chars: [Text, number][] = []
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
      while (walker.nextNode()) {
        const part = walker.currentNode as Text
        for (let i = 0; i < part.length; i++) chars.push([part, i])
      }
      const [start, offset] = chars[from], [end, last] = chars[to - 1]
      document.getSelection()?.setBaseAndExtent(start, offset, end, last + 1)
    }
    document.dispatchEvent(new Event('selectionchange'))
  }, [from, to])
}

test('富文本图形和连线末尾连续换行后再输入中文，保存重开保留空行和格式', async ({ page }) => {
  const runs = [{ from: 1, to: 2, bold: true }]
  await writeFile(path, JSON.stringify({
    spaceBoard: 1,
    nodes: [
      { id: 'a', type: 'text', shape: 'anchor', text: '', x: 50, y: 30, width: 1, height: 1 },
      { id: 'b', type: 'text', shape: 'anchor', text: '', x: 300, y: 30, width: 1, height: 1 },
      { id: 'n', type: 'text', shape: 'round', text: '第一', x: 100, y: 180, width: 150, height: 105, runs },
    ],
    edges: [{ id: 'e', fromNode: 'a', toNode: 'b', line: 'straight', label: '第一', runs }],
  }))
  await page.reload()
  const blocks = [page.locator('.wb-line-label'), page.locator('[data-node="n"]')]
  for (const block of blocks) {
    await block.dblclick()
    await editor(page).press('End')
    await editor(page).press('Shift+Enter')
    await editor(page).press('Shift+Enter')
    await page.keyboard.insertText('第三')
    await editor(page).press('Control+Enter')
  }
  await save(page)
  const doc = await saved()
  const text = '第一\n\n第三'
  expect(doc.edges[0]).toMatchObject({ label: text, runs })
  expect(doc.nodes.find(n => n.id === 'n')).toMatchObject({ text, runs })
  await page.reload()
  for (const block of blocks) {
    await block.dblclick()
    await expect(editor(page)).toHaveJSProperty('textContent', text)
    await editor(page).press('Control+Enter')
  }
})

test('空图形浮条精简，写字后加入文字样式，靠上对象的浮条在下方', async ({ page, isMobile }) => {
  await page.keyboard.press('r')
  await page.mouse.click(146, 221)
  await page.keyboard.press('Escape')
  const toolbar = bar(page)
  await expect(toolbar).toBeVisible()
  expect(await toolbar.getByRole('button').evaluateAll(list => list.map(el => el.getAttribute('aria-label'))))
    .toEqual(['更换形状', '填充颜色', '边框样式', '更多操作'])
  if (!isMobile) {
    const box = (await toolbar.boundingBox())!
    expect(box.y).toBeGreaterThan(330)
    expect(box.width).toBeLessThan(220)
    expect(box.height).toBeLessThanOrEqual(42)
  }
  await nodes(page).first().dblclick()
  await write(page, '文字')
  await btn(page, '段落与文字样式').click()
  await btn(page, '顶部对齐').click()
  await btn(page, '段落与文字样式').click()
  await btn(page, '旋转文本').click()
  await save(page)
  expect((await saved()).nodes[0]).toMatchObject({ text: '文字', textAngle: 90, vertical: 'top' })
  await page.reload()
  await expect(nodes(page).locator('.wb-node-text')).toHaveJSProperty('offsetTop', 0)
  await expect(nodes(page).locator('.wb-text-area')).toHaveCSS('transform', 'matrix(0, 1, -1, 0, 0, 0)')
})

test('局部加粗、高亮与颜色保持选区，继续编辑、撤销及重新打开不影响其他文字', async ({ page }) => {
  await page.keyboard.press('t')
  await page.mouse.click(158, 306)
  await editor(page).fill('小小的灵感')
  await selectText(page, 3, 5)
  await page.keyboard.press('Control+b')
  await expect(editor(page)).toBeFocused()
  await btn(page, '文字颜色').click()
  await btn(page, '黄色背景').click()
  await expect(editor(page)).toBeFocused()
  await btn(page, '文字颜色').click()
  await btn(page, '蓝色').click()
  await expect(editor(page)).toBeFocused()
  await page.keyboard.press('Home')
  await page.keyboard.insertText('记录')
  await save(page)
  const note = (await saved()).nodes[0]
  expect(note).toMatchObject({ text: '记录小小的灵感', runs: [{ from: 5, to: 7, bold: true, highlight: '#FFE928', ink: '#3370FF' }] })
  expect(note.bold).toBeFalsy()
  await page.keyboard.press('Control+z')
  await expect(nodes(page)).toHaveCount(0)
  await page.keyboard.press('Control+Shift+z')
  await save(page)
  await page.reload()
  const label = nodes(page).locator('.wb-node-text')
  await expect(label).toHaveText('记录小小的灵感')
  const span = label.getByText('灵感', { exact: true })
  await expect(span).toHaveCSS('font-weight', '700')
  await expect(span).toHaveCSS('background-color', 'rgb(255, 233, 40)')
  await expect(span).toHaveCSS('color', 'rgb(51, 112, 255)')
  await label.dblclick({ force: true })
  await expect(editor(page)).toBeFocused()
  await selectText(page, 2, 4)
  await page.keyboard.press('Control+u')
  await save(page)
  expect((await saved()).nodes[0].runs).toMatchObject([{ from: 2, to: 4, underline: true }, { from: 5, to: 7, bold: true }])
})

test('文字选区添加链接，点开预览和修改，不主动访问外部地址', async ({ page }) => {
  let connections = 0
  await page.route('https://example.org/**', route => { connections++; return route.abort() })
  await page.keyboard.press('t')
  await page.mouse.click(114, 272)
  await editor(page).fill('参考网页和书本')
  await selectText(page, 2, 4)
  await page.keyboard.press('Control+k')
  const field = page.getByRole('textbox', { name: '链接地址' })
  await expect(field).toBeVisible({ timeout: 1500 })
  await field.fill('data:text/plain,abc')
  await expect(btn(page, '确定')).toBeDisabled()
  await field.fill('https://example.org/docs')
  await field.press('Enter')
  await save(page)
  expect((await saved()).nodes[0].runs).toEqual([{ from: 2, to: 4, href: 'https://example.org/docs' }])
  await page.reload()
  const word = nodes(page).getByText('网页', { exact: true })
  await word.click()
  const open = page.getByRole('link', { name: 'https://example.org/docs' })
  await expect(open).toHaveAttribute('rel', /noreferrer/)
  await btn(page, '编辑链接').click()
  await expect(field).toHaveValue('https://example.org/docs')
  await field.fill('https://example.org/edited')
  await btn(page, '确定').click()
  await word.click()
  await expect(page.getByRole('link', { name: 'https://example.org/edited' })).toBeVisible()
  await btn(page, '取消链接').click()
  await save(page)
  expect((await saved()).nodes[0].runs).toBeUndefined()
  expect(connections).toBe(0)
})

test('输入字号只改变选中文字，自动撑开文本框且光标仍在原处', async ({ page }) => {
  await page.keyboard.press('t')
  await page.mouse.click(154, 262)
  await editor(page).fill('想法')
  await selectText(page, 1, 2)
  await btn(page, '字号').click()
  const field = page.getByRole('spinbutton', { name: '自定义字号' })
  await field.fill('42')
  await field.press('Enter')
  await expect(editor(page)).toBeFocused({ timeout: 1000 })
  await save(page)
  const text = (await saved()).nodes[0]
  expect(text.runs).toEqual([{ from: 1, to: 2, size: 42 }])
  expect(text.width).toBeGreaterThan(50)
  expect(text.height).toBe(59)
  await expect(nodes(page).getByText('法', { exact: true })).toHaveCSS('font-size', '42px')
})

test('导图按局部字号重排，编辑时能用鼠标重新选择局部文字', async ({ page }) => {
  await btn(page, '思维导图').click()
  await page.mouse.click(168, 348)
  await editor(page).fill('备注链接')
  await selectText(page, 0, 2)
  await btn(page, '字号').click()
  const field = page.getByRole('spinbutton', { name: '自定义字号' })
  await field.fill('64')
  await field.press('Enter')
  await expect(editor(page)).toBeFocused()
  const rect = (await editor(page).boundingBox())!
  expect(rect.width).toBeGreaterThanOrEqual(156)
  expect(rect.height).toBeGreaterThanOrEqual(89)
  const big = await editor(page).getByText('备注', { exact: true }).boundingBox()
  const y = big!.y + big!.height / 2
  await page.keyboard.press('Home')
  await page.mouse.move(big!.x + 2, y)
  await page.mouse.down()
  await page.mouse.move(big!.x + big!.width * .52, y, { steps: 8 })
  await page.mouse.up()
  await expect(editor(page)).toBeFocused()
  expect(await page.evaluate(() => document.getSelection()?.toString())).toBe('备')
  await page.keyboard.press('Control+u')
  await save(page)
  const topic = (await saved()).nodes[0]
  expect(topic).toMatchObject({ text: '备注链接' })
  expect(topic.runs).toEqual([{ from: 0, to: 1, size: 64, underline: true }, { from: 1, to: 2, size: 64 }])
  expect(topic.width).toBeGreaterThan(166)
  expect(topic.height).toBeGreaterThan(90)
})

test('形状能转为便签或文字，便签九色并保留原有内容、位置和连线端点', async ({ page }) => {
  await page.keyboard.press('r')
  await page.mouse.click(144, 265)
  await write(page, '春天')
  await save(page)
  const { id, x, y, width, height } = (await saved()).nodes[0]
  const menu = page.getByRole('menu', { name: '格式选项' })
  await btn(page, '更换形状').click()
  await expect(menu.getByRole('button', { name: '便签', exact: true })).toBeVisible({ timeout: 1500 })
  await menu.getByRole('button', { name: '便签', exact: true }).click()
  await save(page)
  const sticky = (await saved()).nodes[0]
  expect(sticky).toMatchObject({ id, x, y, width, height, text: '春天', shape: 'sticky', fill: '#FEF1CE', autoSize: true })
  expect(sticky.signature).toBeTruthy()
  await btn(page, '填充颜色').click()
  await expect(menu.getByRole('button')).toHaveCount(9)
  await menu.getByRole('button', { name: '粉紫色' }).click()
  await expect(nodes(page).locator('.wb-vector')).toHaveAttribute('fill', '#F1C5E7')
  await btn(page, '更换形状').click()
  await menu.getByRole('button', { name: '文字', exact: true }).click()
  await save(page)
  const text = (await saved()).nodes[0]
  expect(text).toMatchObject({ id, shape: 'text', text: '春天', x, y })
  expect(text.signature).toBeUndefined()
  await page.keyboard.press('Control+z')
  await expect(nodes(page)).toHaveAttribute('data-kind', 'sticky')
})

test('图形填充与边框可独立调节透明度，切换面板及保存后不影响文字', async ({ page, isMobile }) => {
  await page.keyboard.press('r')
  await page.mouse.click(131, 270)
  await write(page, '标题')
  const menu = page.getByRole('menu', { name: '格式选项' })
  await btn(page, '填充颜色').click()
  const fill = menu.getByRole('slider', { name: '填充不透明度' })
  await expect(fill).toBeVisible({ timeout: 1700 })
  await fill.press('Home')
  await fill.press('ArrowRight')
  await expect(nodes(page).locator('.wb-vector')).toHaveAttribute('fill-opacity', '0.01')
  if (isMobile) await btn(page, '边框样式').click()
  else await btn(page, '边框样式').hover()
  const stroke = menu.getByRole('slider', { name: '边框不透明度' })
  await expect(stroke).toBeVisible()
  await stroke.press('End')
  await stroke.press('ArrowLeft')
  await menu.getByRole('button', { name: '虚线', exact: true }).click()
  await save(page)
  expect((await saved()).nodes[0]).toMatchObject({ text: '标题', fillOpacity: .01, strokeOpacity: .99, dash: 'dashed' })
  await page.reload()
  await expect(nodes(page).locator('.wb-vector')).toHaveAttribute('stroke-opacity', '0.99')
  await expect(nodes(page)).toHaveCSS('opacity', '1')
})

test('悬停填色与未提交的自定义色只预览，Esc 先取消调色，HEX 与 RGB 可复用', async ({ page, isMobile }) => {
  await page.keyboard.press('r')
  await page.mouse.click(isMobile ? 160 : 530, 246)
  await write(page, '样式')
  await save(page)
  const vector = nodes(page).locator('.wb-vector')
  const before = await vector.getAttribute('fill')
  const mode = btn(page, '填充颜色')
  const palette = page.getByRole('menu', { name: '格式选项' })
  await mode.click()
  if (!isMobile) {
    await palette.getByRole('button', { name: '红色', exact: true }).hover()
    await expect(vector).toHaveAttribute('fill', '#F76964')
    await page.mouse.move(101, 201)
    await expect(vector).toHaveAttribute('fill', before!)
  }
  await btn(page, '自定义颜色').click()
  const picker = palette.getByRole('group', { name: '自定义颜色' })
  const hex = picker.getByRole('textbox', { name: 'HEX' })
  await hex.fill('#12649a')
  await expect(picker.getByRole('textbox', { name: 'R', exact: true })).toHaveValue('18')
  await expect(vector).toHaveAttribute('fill', '#12649A', { timeout: 1300 })
  await expect(btn(page, '保存画板')).toHaveCount(0)
  await hex.press('Escape')
  await expect(picker).toHaveCount(0)
  await expect(palette).toBeVisible()
  await expect(vector).toHaveAttribute('fill', before!)
  await btn(page, '自定义颜色').click()
  await hex.fill('1C4488')
  await hex.press('Enter')
  await expect(vector).toHaveAttribute('fill', '#1C4488')
  const alpha = picker.getByRole('slider', { name: '不透明度' })
  await alpha.press('ArrowLeft')
  await expect(vector).toHaveAttribute('fill-opacity', '0.99')
  await alpha.press('Escape')
  await page.keyboard.press('Escape')
  await expect(palette).toHaveCount(0)
  await save(page)
  expect((await saved()).nodes[0]).toMatchObject({ fill: '#1C4488', fillOpacity: .99 })
  await page.reload()
  await nodes(page).click()
  await mode.click()
  await expect(palette.getByRole('button', { name: '#1C4488' })).toHaveAttribute('aria-pressed', 'true', { timeout: 1200 })
})

test('拖动不透明度到面板外只记一步，填写 RGB 后点画板仍提交该颜色', async ({ page, isMobile }) => {
  test.skip(isMobile, '鼠标持续拖动到面板之外')
  await page.keyboard.press('r')
  await page.mouse.click(460, 266)
  await write(page, '调色')
  await btn(page, '边框样式').click()
  const slider = page.getByRole('slider', { name: '边框不透明度' })
  const r = (await slider.boundingBox())!
  const y = r.y + r.height / 2
  await page.mouse.move(r.x + r.width - 8, y)
  await page.mouse.down()
  await page.mouse.move(r.x - 41, y + 30, { steps: 10 })
  await page.mouse.up()
  const vector = nodes(page).locator('.wb-vector')
  await expect(vector).toHaveAttribute('stroke-opacity', '0')
  await page.keyboard.press('Escape')
  await page.keyboard.press('Control+z')
  await expect(vector).not.toHaveAttribute('stroke-opacity', /0/)
  await nodes(page).click()
  await btn(page, '边框样式').click()
  await btn(page, '自定义颜色').click()
  const picker = page.getByRole('group', { name: '自定义颜色' })
  await picker.getByRole('textbox', { name: 'R', exact: true }).fill('217')
  const hex = await picker.getByRole('textbox', { name: 'HEX' }).inputValue()
  await page.mouse.click(1046, 618)
  await save(page)
  expect((await saved()).nodes[0].color).toBe('#' + hex)
})
