import { expect, test, type Page } from '@playwright/test'
import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { CanvasDocument } from '../../shared/board-types'

const id = process.env.SPACE_RUN_ID
if (!id || !/^[0-9a-f-]{36}$/.test(id)) throw new Error('缺少隔离测试库')
const root = join(tmpdir(), 'space-browser-' + id)
const project = '03_Projects/素材画板'
const dir = join(root, 'Vault', project)
const path = join(dir, '项目画板.canvas')
const route = '/#projects?project=' + encodeURIComponent(project + '/项目主页.md') + '&view=canvas'
const btn = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const editor = (page: Page) => page.getByRole('textbox', { name: '编辑内容' })
const nodes = (page: Page) => page.locator('.wb-viewport [data-node]')
const saved = async () => JSON.parse(await readFile(path, 'utf8')) as CanvasDocument
async function drag(page: Page, x: number, y: number, endX: number, endY: number, button: 'left' | 'right' = 'left') {
  await page.mouse.move(x, y)
  await page.mouse.down({ button })
  await page.mouse.move(endX, endY, { steps: 8 })
  await page.mouse.up({ button })
}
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


const picker = (page: Page) => page.getByRole('group', { name: '素材库选项' })
const query = (page: Page) => page.getByRole('searchbox', { name: '搜索素材' })

test('主题内无结果时保留搜索词查全部素材，中文输入确认不会提前插入', async ({ page }) => {
  await btn(page, '素材库').click()
  await btn(page, '教育科研').click()
  await query(page).fill('ＣＨＡＲＴ＿ＬＩＮＥ')
  await btn(page, '在全部素材中搜索').click()
  await expect(query(page)).toHaveValue('ＣＨＡＲＴ＿ＬＩＮＥ')
  await expect(query(page)).toBeFocused()
  await query(page).dispatchEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true })
  await expect(nodes(page)).toHaveCount(0)
  await query(page).press('Enter')
  await expect(nodes(page).locator('use')).toHaveAttribute('href', /#chart-line$/)
  await save(page)
  expect((await saved()).nodes[0]).toMatchObject({ material: 'iconpark:chart-line' })
})

test('素材从浮层检索、折叠、清空、固定保留同一分类，点击原型组件可直接编辑', async ({ page }) => {
  await btn(page, '素材库').click()
  await expect(picker(page)).toBeInViewport({ ratio: .99 })
  await expect(picker(page)).toContainText('2658 个素材')
  await btn(page, 'IconPark').click()
  await expect(btn(page, '添加用户')).toBeVisible()
  const group = picker(page).getByRole('button', { name: '用户', exact: true, expanded: true })
  await expect(group).toHaveAttribute('aria-expanded', 'true')
  await group.click()
  await expect(btn(page, '添加用户')).toBeHidden()
  await query(page).fill('add user')
  await expect(btn(page, '添加用户')).toBeVisible()
  await btn(page, '固定到侧边栏').click()
  await expect(picker(page)).toBeHidden()
  await expect(query(page)).toHaveValue('add user')
  await query(page).press('Escape')
  await expect(query(page)).toHaveValue('')
  await query(page).press('Escape')
  await expect(page.getByRole('tab', { name: '素材', selected: true })).toBeVisible()
  await btn(page, '原型图').click()
  await btn(page, '主要按钮').click()
  await expect(nodes(page)).toHaveCount(1)
  const box = (await nodes(page).boundingBox())!
  const { width } = page.viewportSize()!
  expect(box.x + box.width / 2).toBeCloseTo(width / 2 + (width >= 920 ? 130 : 0), 0)
  await nodes(page).dblclick()
  await write(page, '开始创作')
  await save(page)
  expect((await saved()).nodes[0]).toMatchObject({ width: 134, height: 46, text: '开始创作', shape: 'round', stroke: 0 })
  await page.reload()
  await expect(nodes(page)).toHaveText('开始创作')
  await btn(page, '素材库').click()
  await expect(picker(page).getByRole('region', { name: '最近使用' }).getByRole('button', { name: '主要按钮' })).toBeVisible()
})

test('插入图标及时着色，原位更换与撤销保留位置，重开和 PNG 都能看到矢量图', async ({ page }) => {
  await btn(page, '素材库').click()
  await btn(page, 'IconPark').click()
  await btn(page, '添加用户').click()
  await expect(nodes(page)).toHaveCount(1)
  await expect(picker(page)).toBeHidden()
  await expect.poll(() => nodes(page).locator('use').evaluate(e => (e as SVGUseElement).getBBox().width)).toBeGreaterThan(25)
  const box = (await nodes(page).boundingBox())!
  expect(box.width).toBeCloseTo(48, 0)
  await btn(page, '边框样式').click()
  await expect(btn(page, '无边框')).toHaveCount(0)
  await btn(page, '红色').click()
  await btn(page, '更换素材').click()
  await expect(query(page)).toBeFocused()
  await query(page).fill('address-book')
  await query(page).press('Enter')
  await expect(nodes(page).locator('use')).toHaveAttribute('href', /#address-book$/)
  expect((await nodes(page).boundingBox())!).toEqual(box)
  await page.keyboard.press('Control+z')
  await expect(nodes(page).locator('use')).toHaveAttribute('href', /#add-user$/)
  await page.keyboard.press('Control+Shift+z')
  await expect(nodes(page).locator('use')).toHaveAttribute('href', /#address-book$/)
  await save(page)
  expect((await saved()).nodes[0]).toMatchObject({ material: 'iconpark:address-book', text: '通讯录', color: '#F76964' })
  await page.reload()
  await expect(nodes(page).locator('use')).toHaveAttribute('href', /#address-book$/)
  await nodes(page).dblclick()
  await expect(editor(page)).toHaveCount(0)
  await page.keyboard.press('Escape')
  await btn(page, '分享').click()
  const wait = page.waitForEvent('download')
  await btn(page, '导出 PNG').click()
  const png = await readFile(await (await wait).path())
  const count = await page.evaluate(async data => {
    const img = await createImageBitmap(new Blob([new Uint8Array(data)], { type: 'image/png' }))
    const canvas = document.createElement('canvas')
    canvas.width = img.width
    canvas.height = img.height
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(img, 0, 0)
    const px = ctx.getImageData(0, 0, img.width, img.height).data
    let red = 0
    for (let i = 0; i < px.length; i += 4) if (px[i] > 215 && px[i + 1] < 145 && px[i + 2] < 145 && px[i + 3] > 120) red++
    return red
  }, [...png])
  expect(count).toBeGreaterThan(60)
})

test('悬停展开的素材可直接拖至指针处，Esc 中断不新增，头像与图标不写附件', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 820 })
  await btn(page, '素材库').hover()
  await expect(picker(page)).toBeVisible()
  await btn(page, '用户头像').click()
  const avatar = picker(page).locator('[data-material="avatar:01"]')
  const box = (await avatar.boundingBox())!
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(932, 275, { steps: 8 })
  await page.keyboard.press('Escape')
  await page.mouse.up()
  await expect(nodes(page)).toHaveCount(0)
  await expect(picker(page)).toBeVisible()
  await drag(page, box.x + box.width / 2, box.y + box.height / 2, 753, 398)
  await expect(nodes(page)).toHaveCount(1)
  await expect(picker(page)).toHaveCount(0)
  const b = (await nodes(page).boundingBox())!
  expect(b.x + b.width / 2).toBeCloseTo(753, 0)
  expect(b.y + b.height / 2).toBeCloseTo(398, 0)
  await save(page)
  expect((await saved()).nodes[0]).toMatchObject({ material: 'avatar:01' })
  expect(await readdir(join(dir, '附件'))).toEqual([])
})

test('搜索候选获得焦点后退格、删除、切换工具都不会误改画板', async ({ page }) => {
  await btn(page, '素材库').click()
  await btn(page, '用户头像').click()
  await picker(page).locator('[data-material="avatar:01"]').click()
  await btn(page, '更换素材').click()
  await query(page).fill('address-book')
  await query(page).press('ArrowDown')
  const choice = page.locator('.wb-material-browser [data-material="iconpark:address-book"]')
  await expect(choice).toBeFocused()
  for (const key of ['Backspace', 'Delete', 'n', 'm']) {
    await page.keyboard.press(key)
    await expect(nodes(page)).toHaveCount(1)
    await expect(choice).toBeFocused()
  }
  await choice.press('Enter')
  await expect(nodes(page).locator('use')).toHaveAttribute('href', /#address-book$/)
  await page.keyboard.press('Control+z')
  await expect(nodes(page).locator('use')).toHaveCount(0)
  await nodes(page).first().click()
  await page.keyboard.press('Control+d')
  await expect(nodes(page)).toHaveCount(2)
  await page.keyboard.press('Control+a')
  await btn(page, '更多操作').click()
  const styles = page.getByRole('group', { name: '批量样式' })
  await expect(styles.getByRole('button')).toHaveCount(1)
  await styles.getByRole('button', { name: '不透明度' }).click()
  await btn(page, '50%').click()
  await save(page)
  expect((await saved()).nodes.map(n => n.opacity)).toEqual([.5, .5])
})

test('重新固定同一素材页会清除先前的搜索，长目录只挂载屏幕附近的图标，深色画板保持可读', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 846 })
  const panel = page.getByRole('complementary', { name: '更多图形' })
  await btn(page, '素材库').click()
  await btn(page, '固定到侧边栏').click()
  await btn(page, 'IconPark').click()
  await expect(panel.locator('[data-material="iconpark:add-user"]')).toBeVisible()
  await expect.poll(() => panel.locator('[data-material]').count()).toBeLessThan(300)
  await query(page).fill('address book')
  await btn(page, '素材库').click()
  await picker(page).getByRole('button', { name: '固定到侧边栏' }).click()
  await expect(query(page)).toHaveValue('')
  await btn(page, '通用图标').click()
  await panel.locator('[data-material="iconpark:aiming"]').click()
  const svg = nodes(page).locator('svg').first()
  await expect(svg).toHaveCSS('color', 'rgb(31, 35, 41)')
  await page.evaluate(() => document.documentElement.classList.add('dark'))
  await expect(svg).toHaveCSS('color', 'rgb(228, 231, 235)')
  await save(page)
  expect((await saved()).nodes[0].color).toBe('#1F2329')
})

test.describe('素材触屏手势', () => {
  test.use({ hasTouch: true })
  test('竖直滚动不产生素材，横向拖动跟随触点，素材仅放置一次', async ({ page }) => {
    await btn(page, '素材库').tap()
    await btn(page, 'IconPark').tap()
    await btn(page, '固定到侧边栏').tap()
    const device = await page.context().newCDPSession(page)
    async function swipe(x: number, y: number, dx: number, dy: number) {
      await device.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
      for (let i = 1; i <= 10; i++) await device.send('Input.dispatchTouchEvent', {
        type: 'touchMove', touchPoints: [{ x: x + dx * i / 10, y: y + dy * i / 10 }],
      })
      await device.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    }
    await swipe(128, 460, 0, -160)
    const scroll = page.locator('.wb-material-list')
    await expect.poll(() => scroll.evaluate(el => el.scrollTop)).toBeGreaterThan(50)
    await expect(nodes(page)).toHaveCount(0)
    await query(page).fill('add user')
    const box = (await btn(page, '添加用户').boundingBox())!
    const x = Math.round(box.x + box.width / 2), y = Math.round(box.y + box.height / 2)
    const endX = Math.round(page.viewportSize()!.width * .89)
    await swipe(x, y, endX - x, 100)
    await expect(nodes(page)).toHaveCount(1)
    const b = (await nodes(page).boundingBox())!
    expect(b.x + b.width / 2).toBeCloseTo(endX, 0)
    expect(b.y + b.height / 2).toBeCloseTo(y + 100, 0)
    await save(page)
    expect((await saved()).nodes[0]).toMatchObject({ material: 'iconpark:add-user' })
  })
})

test('全库长结果的键盘首尾和搜索框回车按完整检索次序判断', async ({ page }) => {
  await btn(page, '素材库').click()
  await query(page).fill('IconPark')
  const list = picker(page).locator('.wb-material-list')
  const first = list.locator('[data-material="iconpark:add-user"]')
  await query(page).press('ArrowDown')
  await expect(first).toBeFocused()
  await first.press('End')
  await expect.poll(() => list.evaluate(el => el.scrollHeight - el.scrollTop - el.clientHeight)).toBeLessThan(50)
  await page.keyboard.press('Home')
  await expect(first).toBeFocused()
  await query(page).focus()
  await list.evaluate(el => { el.scrollTop = el.scrollHeight })
  await expect(first).toHaveCount(0)
  await query(page).press('Enter')
  await expect(nodes(page).locator('use')).toHaveAttribute('href', /#add-user$/)
})
