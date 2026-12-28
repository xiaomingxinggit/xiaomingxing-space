import { expect, test, type Page } from '@playwright/test'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import type { CanvasDocument } from '../../shared/board-types'

const id = process.env.SPACE_RUN_ID
if (!id || !/^[0-9a-f-]{36}$/.test(id)) throw new Error('缺少隔离测试库')
const root = join(tmpdir(), 'space-browser-' + id)
const project = '03_Projects/画板查找'
const dir = join(root, 'Vault', project)
const path = join(dir, '项目画板.canvas')
const route = '/#projects?project=' + encodeURIComponent(project + '/项目主页.md') + '&view=canvas'
const btn = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const search = (page: Page) => page.getByRole('searchbox', { name: '查找画板内容' })
const saved = async () => JSON.parse(await readFile(path, 'utf8')) as CanvasDocument
const box = { id: 'note', type: 'text' as const, shape: 'rect' as const, x: 350, y: 320, width: 180, height: 102 }

async function open(page: Page, doc: CanvasDocument) {
  await mkdir(join(dir, '附件'), { recursive: true })
  await writeFile(join(dir, '项目主页.md'), '---\ntype: project\nstatus: active\n---\n# 画板查找\n')
  await writeFile(path, JSON.stringify(doc))
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto(route)
  await expect(page.locator('.wb-plane .wb-node').first()).toBeVisible()
}

// 在画面原有的文字节点上读取实际高亮，避免把查找浮层里的预览误当作图元高亮。
function marks(page: Page) {
  return page.evaluate(() => {
    const current: string[] = [], others: string[] = []
    for (const [name, ranges] of CSS.highlights) {
      for (const item of ranges) {
        const el = item.startContainer.parentElement
        if (!el?.closest('.wb-plane')) continue
        const color = getComputedStyle(el, '::highlight(' + name + ')').backgroundColor
        const [red, green, blue] = color.match(/\d+/g)!.map(Number)
        const range = new Range()
        range.setStart(item.startContainer, item.startOffset)
        range.setEnd(item.endContainer, item.endOffset)
        if (red > 180 && green < 150 && blue < 150) current.push(range.toString())
        if (red > 180 && green > 170 && blue < 170) others.push(range.toString())
      }
    }
    return { current, others }
  })
}

test.afterEach(async () => { await rm(root, { recursive: true, force: true }) })

test('Ctrl+F 在同段各处循环高亮，替换当前位置保留富文本、可撤销和重开', async ({ page }) => {
  const runs = [{ from: 1, to: 2, bold: true }, { from: 3, to: 5, italic: true }, { from: 6, to: 8, ink: '#3370FF' }]
  await open(page, { spaceBoard: 1, nodes: [{ ...box, text: 'Ab aB ab', runs, group: 'pair' },
    { ...box, id: 'peer', x: 620, text: '同行', group: 'pair' }], edges: [] })
  await page.keyboard.press('Control+f')
  const input = search(page)
  await expect(input).toBeFocused()
  await input.fill('ab')
  await expect(page.locator('.wb-locator')).toContainText('1/3')
  await expect.poll(() => marks(page)).toEqual({ current: ['Ab'], others: ['aB', 'ab'] })
  await input.press('Shift+Enter')
  await expect.poll(() => marks(page)).toEqual({ current: ['ab'], others: ['Ab', 'aB'] })
  await input.press('Enter')
  await input.press('Enter')
  await expect.poll(() => marks(page)).toEqual({ current: ['aB'], others: ['Ab', 'ab'] })
  const rows = page.locator('.wb-locator section button')
  await rows.nth(2).click()
  await expect.poll(() => marks(page)).toEqual({ current: ['ab'], others: ['Ab', 'aB'] })
  await btn(page, '展开替换').click()
  await rows.nth(1).click()
  const replacement = page.getByPlaceholder('替换为')
  await replacement.fill('$&定稿')
  await replacement.press('Enter')
  await expect(page.locator('[data-node=note]')).toHaveText('Ab $&定稿 ab')
  await expect.poll(() => marks(page)).toEqual({ current: ['ab'], others: ['Ab'] })
  await page.keyboard.press('Control+f')
  await expect(input).toBeFocused()
  await input.press('Escape')
  await expect.poll(() => marks(page)).toEqual({ current: [], others: [] })
  await page.keyboard.press('Control+z')
  await expect(page.locator('[data-node=note]')).toHaveText('Ab aB ab')
  await page.keyboard.press('Control+y')
  await expect.poll(async () => (await saved()).nodes[0]).toMatchObject({
    text: 'Ab $&定稿 ab', group: 'pair', runs: [runs[0], { from: 3, to: 7, italic: true }, { from: 8, to: 10, ink: '#3370FF' }],
  })
  await page.reload()
  await expect(page.locator('[data-node=note]')).toHaveText('Ab $&定稿 ab')
})

test('按表格单元格、分区、导图说明、附件和线条标签查找，全部替换跳过只读内容', async ({ page }) => {
  const file = { id: 'asset', type: 'file' as const, x: 830, y: 200, width: 280, height: 120, file: project + '/附件/样稿.txt' }
  const table = { ...box, id: 'table', shape: 'table' as const, text: '样稿\t样稿\n\t样稿', rows: 2, cols: 2,
    cellStyles: { '1,1': { list: 'number' as const } } }
  await open(page, { spaceBoard: 1, nodes: [table, { ...box, id: 'section', shape: 'frame', y: 180, text: '样稿', squareCorners: false },
    { ...box, id: 'mind', shape: 'mind', x: 760, text: '目录', description: '样稿' }, file,
    { ...box, id: 'locked', y: 570, text: '样稿', locked: true }],
    edges: [{ id: 'link', fromNode: 'table', toNode: 'mind', label: '样稿 样稿' }] })
  await btn(page, '查找').click()
  await search(page).fill('样稿')
  await expect(page.locator('.wb-locator')).toContainText('1/9')
  await expect.poll(() => marks(page)).toEqual({ current: ['样稿'], others: Array(8).fill('样稿') })
  await btn(page, '展开替换').click()
  await page.getByPlaceholder('替换为').fill('初稿')
  await btn(page, '全部替换').click()
  await expect(page.locator('.wb-locator')).toContainText('1/2')
  await expect(btn(page, '替换')).toBeDisabled()
  await expect(btn(page, '全部替换')).toBeDisabled()
  await expect.poll(async () => saved()).toMatchObject({
    nodes: [{ ...table, text: '初稿\t初稿\n\t初稿' }, { text: '初稿' }, { text: '目录', description: '初稿' }, file, { text: '样稿' }],
    edges: [{ label: '初稿 初稿' }],
  })
  await page.keyboard.press('Escape')
  await page.keyboard.press('Control+z')
  await expect(page.locator('.wb-line-label')).toHaveText('样稿 样稿')
  await expect(page.locator('[data-cell="1,1"]')).toHaveText('1. 样稿')
})

test('阅读模式查找折叠子主题只临时展开，序号不参与匹配，不写回文件', async ({ page }) => {
  await open(page, { spaceBoard: 1, nodes: [
    { ...box, id: 'root', shape: 'mind', text: '根', collapsed: true },
    { ...box, id: 'child', x: 700, shape: 'mind', text: '想法\r\n想法', list: 'number' }],
    edges: [{ id: 'line', fromNode: 'root', toNode: 'child', mind: true }] })
  const before = await readFile(path, 'utf8')
  await btn(page, '编辑').click()
  await btn(page, '仅浏览').click()
  await page.keyboard.press('Control+f')
  await search(page).fill('想法')
  await expect(btn(page, '展开替换')).toHaveCount(0)
  await expect(page.locator('[data-node=child]')).toBeInViewport()
  await expect.poll(() => marks(page)).toEqual({ current: ['想法'], others: ['想法'] })
  await search(page).press('Enter')
  await expect(page.locator('.wb-locator')).toContainText('2/2')
  await search(page).fill('1.')
  await expect(page.locator('.wb-locator')).toContainText('0 个结果')
  await expect.poll(() => marks(page)).toEqual({ current: [], others: [] })
  await page.keyboard.press('Escape')
  await btn(page, '浏览').click()
  await btn(page, '继续编辑').click()
  await expect(page.locator('[data-node=child]')).toHaveCount(0)
  expect(await readFile(path, 'utf8')).toBe(before)
})

test('定位大分区的标题时不被查找栏遮住，连续替换跳过新插入的同名词', async ({ page }) => {
  await open(page, { spaceBoard: 1, nodes: [
    { ...box, id: 'frame', shape: 'frame', width: 330, height: 400, text: '稿 稿', squareCorners: false },
    { ...box, x: 390, y: 450, text: '稿 稿 稿 稿 稿 稿' }], edges: [] })
  await btn(page, '查找').click()
  await search(page).fill('稿')
  await btn(page, '展开替换').click()
  const title = page.locator('[data-frame-title]')
  await expect.poll(() => title.evaluate(el => {
    const rect = el.getBoundingClientRect()
    const cover = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2)
    return !!cover && !cover.closest('.wb-locator, .wb-palette')
  })).toBe(true)
  await page.getByPlaceholder('替换为').fill('稿稿')
  await btn(page, '替换').click()
  await expect(title).toHaveText('稿稿 稿')
  await btn(page, '替换').click()
  await expect(title).toHaveText('稿稿 稿稿')
  await expect(page.locator('[data-node=note]')).toHaveAttribute('data-picked', 'true')
})

test('超限时保留查找位置和原文，可直接缩短内容重试', async ({ page }) => {
  await open(page, { spaceBoard: 1, nodes: [{ ...box, text: 'x'.repeat(256) }], edges: [] })
  await btn(page, '查找').click()
  await search(page).fill('x')
  await btn(page, '展开替换').click()
  await page.getByPlaceholder('替换为').fill('好'.repeat(5500))
  await btn(page, '全部替换').click()
  await expect(page.getByRole('alert')).toContainText('4 MB')
  await expect(page.locator('.wb-locator')).toContainText('1/256')
  await expect(page.locator('[data-node=note]')).toHaveText('x'.repeat(256))
  await page.getByPlaceholder('替换为').fill('y')
  await btn(page, '全部替换').click()
  await expect(page.getByRole('alert')).toHaveCount(0)
  await expect(page.locator('[data-node=note]')).toHaveText('y'.repeat(256))
})

test('表格内替换文字压缩制表符后仍逐处前进', async ({ page }) => {
  await open(page, { spaceBoard: 1, nodes: [{ ...box, shape: 'table', rows: 1, cols: 2, text: '稿稿稿\t保留' }], edges: [] })
  await btn(page, '查找').click()
  await search(page).fill('稿')
  await btn(page, '展开替换').click()
  const input = page.getByPlaceholder('替换为')
  await input.fill('审\t\t')
  await input.press('Enter')
  await input.press('Enter')
  await expect(page.locator('[data-cell="0,0"]')).toHaveText('审 审 稿')
  await expect(page.locator('[data-cell="0,1"]')).toHaveText('保留')
})

test('表格标题及合并格内各段文字分别高亮，替换只改命中的底层格子，撤销可恢复', async ({ page }) => {
  const table = { ...box, shape: 'table' as const, rows: 2, cols: 2, tableTitle: 'Aa 计划', text: 'aA\tAA\r\n\taa',
    merges: { '0,0': [2, 2] as [number, number] }, cellStyles: { '0,0': { list: 'number' as const }, '0,1': { italic: true } } }
  await open(page, { spaceBoard: 1, nodes: [table], edges: [] })
  await expect(page.locator('.wb-plane [data-cell]')).toHaveCount(1)
  await btn(page, '查找').click()
  const query = search(page)
  await query.fill('aa')
  await expect.poll(() => marks(page)).toEqual({ current: ['Aa'], others: ['aA', 'AA', 'aa'] })
  await query.press('Enter')
  await query.press('Enter')
  await expect.poll(() => marks(page)).toEqual({ current: ['AA'], others: ['Aa', 'aA', 'aa'] })
  await btn(page, '展开替换').click()
  await page.getByPlaceholder('替换为').fill('修订')
  await btn(page, '替换').click()
  await expect(page.locator('[data-cell="0,0"]')).toHaveText('1. aA 修订 aa')
  await expect.poll(() => marks(page)).toEqual({ current: ['aa'], others: ['Aa', 'aA'] })
  await expect.poll(async () => (await saved()).nodes[0]).toEqual({ ...table, text: 'aA\t修订\r\n\taa' })
  await btn(page, '全部替换').click()
  await expect(page.locator('[data-table-title]')).toHaveText('修订 计划')
  await expect.poll(async () => (await saved()).nodes[0]).toEqual({ ...table, tableTitle: '修订 计划', text: '修订\t修订\r\n\t修订' })
  await page.keyboard.press('Escape')
  await page.keyboard.press('Control+z')
  await expect(page.locator('[data-table-title]')).toHaveText('Aa 计划')
  await expect(page.locator('[data-cell="0,0"]')).toHaveText('1. aA 修订 aa')
})

test('合并格文字超过可见高度时定位到命中行，关闭查找后还原首行', async ({ page }) => {
  const table = { ...box, shape: 'table' as const, height: 50, rows: 1, cols: 2,
    text: '起始\t' + '文字'.repeat(60) + '末词', merges: { '0,0': [1, 2] as [number, number] } }
  await open(page, { spaceBoard: 1, nodes: [table], edges: [] })
  await btn(page, '查找').click()
  await search(page).fill('末词')
  await expect.poll(() => marks(page)).toEqual({ current: ['末词'], others: [] })
  const content = page.locator('[data-cell="0,0"] > span')
  await expect.poll(() => content.evaluate(element => {
    const item = CSS.highlights.get('wb-current')?.values().next().value
    if (!item) return false
    const range = new Range()
    range.setStart(item.startContainer, item.startOffset)
    range.setEnd(item.endContainer, item.endOffset)
    const rect = range.getBoundingClientRect(), span = element.getBoundingClientRect()
    return rect.top >= span.top - 1 && rect.bottom <= span.bottom + 1
  })).toBe(true)
  await search(page).press('Escape')
  await expect.poll(() => content.evaluate(element => element.scrollTop)).toBe(0)
})
