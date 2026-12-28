import { expect, test, type Page } from '@playwright/test'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { CanvasDocument, CanvasNode } from '../../shared/board-types'

const id = process.env.SPACE_RUN_ID
if (!id || !/^[0-9a-f-]{36}$/.test(id)) throw new Error('缺少隔离测试库')
const root = join(tmpdir(), 'space-browser-' + id)
const project = '03_Projects/连线画板'
const dir = join(root, 'Vault', project)
const path = join(dir, '项目画板.canvas')
const route = '/#projects?project=' + encodeURIComponent(project + '/项目主页.md') + '&view=canvas'
const anchor = (id: string, x: number, y: number): CanvasNode =>
  ({ id, type: 'text', shape: 'anchor', text: '', x, y, width: 1, height: 1 })
const original: CanvasDocument = {
  spaceBoard: 1,
  nodes: [anchor('a', 0, 90), anchor('b', 200, 90), anchor('c', 140, 0), anchor('d', 140, 180)],
  edges: [
    { id: 'ab', fromNode: 'a', toNode: 'b', fromSide: 'right', toSide: 'left', line: 'rounded', toEnd: 'openArrow', stroke: 1 },
    { id: 'cd', fromNode: 'c', toNode: 'd', line: 'straight' },
  ],
}
const read = async () => (JSON.parse(await readFile(path, 'utf8')) as CanvasDocument).edges[0]
const btn = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const menu = (page: Page) => page.getByRole('menu', { name: '格式选项' })
const line = (page: Page) => page.locator('.wb-viewport svg[data-edge="ab"]')

test.beforeEach(async ({ page }) => {
  await mkdir(dir, { recursive: true })
  await writeFile(join(dir, '项目主页.md'), '---\ntype: project\nstatus: active\n---\n# 连线画板\n')
  await writeFile(path, JSON.stringify(original))
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto(route)
  const stroke = line(page).locator('.wb-line-hit')
  await expect(stroke).toBeAttached()
  const { x, y } = await stroke.evaluate(path => {
    const segment = path as SVGPathElement
    const p = segment.getPointAtLength(35).matrixTransform(segment.getScreenCTM()!)
    return { x: p.x, y: p.y }
  })
  await page.mouse.click(x, y)
  await expect(btn(page, '起点样式')).toBeVisible()
})

test.afterEach(async ({ page }) => {
  await page.close()
  await rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
})

test('端点菜单可预览、取消和展开，交换端点、编辑说明与撤销会写回同一条连线', async ({ page, isMobile }) => {
  const start = btn(page, '起点样式')
  await start.click()
  await expect(menu(page).getByRole('button')).toHaveCount(8)
  if (!isMobile) {
    const previous = await line(page).innerHTML()
    await btn(page, '空心三角形').hover()
    await expect.poll(() => line(page).innerHTML()).not.toBe(previous)
    await page.keyboard.press('Escape')
    await expect(menu(page)).toBeHidden()
    await expect.poll(() => line(page).innerHTML()).toBe(previous)
    await expect(start).toBeFocused()
    await start.press('Enter')
  }
  await menu(page).getByRole('button', { name: '更多', exact: true }).click()
  await expect(menu(page).getByRole('button', { pressed: true })).toHaveAccessibleName('无箭头')
  await btn(page, '零个或多个').click()
  await expect(menu(page)).toBeHidden()
  await btn(page, '交换端点').click()
  await btn(page, '添加文字').click()
  await page.getByRole('textbox', { name: '编辑内容' }).fill('移交')
  await page.keyboard.press('Control+Enter')
  await page.keyboard.press('Control+s')
  await expect.poll(read).toMatchObject({ id: 'ab', fromEnd: 'openArrow', toEnd: 'zeroOrMany', label: '移交' })
  await page.keyboard.press('Control+z')
  await expect(page.locator('.wb-line-label')).toHaveCount(0)
  await page.keyboard.press('Control+Shift+z')
  await expect(page.locator('.wb-line-label')).toHaveText('移交')
})

test('连线样式面板可连续更改路径、虚实、粗细与跨线，保存后恢复真实交叉', async ({ page, isMobile }) => {
  await btn(page, '连线样式').click()
  await expect(btn(page, '圆角折线')).toHaveAttribute('aria-pressed', 'true')
  if (!isMobile) {
    const panel = (await menu(page).boundingBox())!
    const handle = (await page.locator('[data-end=to]').boundingBox())!
    expect(panel.y + panel.height).toBeLessThan(handle.y)
  }
  await menu(page).getByRole('button', { name: '直线', exact: true }).click()
  await btn(page, '虚线').click()
  await btn(page, '更多粗细').click()
  await btn(page, '9 像素').click()
  await menu(page).getByRole('switch', { name: '跨线' }).click()
  await expect(line(page).locator('.wb-line-hit')).toHaveAttribute('d', / A /)
  await page.keyboard.press('Escape')
  await btn(page, '线条颜色').click()
  await btn(page, '蓝色').click()
  await page.keyboard.press('Control+s')
  await expect.poll(read).toMatchObject({ line: 'straight', dash: 'dashed', stroke: 9, jump: true, color: '#3370FF' })
  await page.reload()
  await expect(line(page).locator('.wb-line-hit')).toHaveAttribute('d', / A /)
  await expect(line(page).locator('path').first()).toHaveAttribute('stroke-width', '9')
})

test('透明 PNG 在交叉处保留跨线留白，空心端点中心没有底色或线身', async ({ page }) => {
  await btn(page, '终点样式').click()
  await menu(page).getByRole('button', { name: '更多', exact: true }).click()
  await btn(page, '空心圆').click()
  await btn(page, '连线样式').click()
  await menu(page).getByRole('switch', { name: '跨线' }).click()
  await page.keyboard.press('Escape')
  await btn(page, '更多').click()
  await btn(page, '导出').click()
  await page.getByRole('checkbox', { name: '透明背景' }).check()
  const pending = page.waitForEvent('download')
  await btn(page, '导出 PNG').click()
  const png = await readFile(await (await pending).path())
  const alpha = await page.evaluate(async bytes => {
    const bitmap = await createImageBitmap(new Blob([new Uint8Array(bytes)], { type: 'image/png' }))
    const ctx = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d')!
    ctx.drawImage(bitmap, 0, 0)
    const pixel = (x: number, y: number) => ctx.getImageData(x, y, 1, 1).data[3]
    // 2 倍导出，32px 外边距。交点在 (140.5,90.5)，空心圆心在 (196.5,90.5)。
    return { line: pixel(317, 245), gap: pixel(339, 245), arc: pixel(339, 234), ring: pixel(449, 245), center: pixel(457, 245) }
  }, [...png])
  expect(alpha.line).toBeGreaterThan(80)
  expect(alpha.gap).toBe(0)
  expect(alpha.arc).toBeGreaterThan(40)
  expect(alpha.ring).toBeGreaterThan(80)
  expect(alpha.center).toBe(0)
})

test('键盘在连线菜单内切换图标，不会移动锚点或打开文字编辑器', async ({ page }) => {
  const start = btn(page, '起点样式')
  await start.focus()
  await page.keyboard.press('Enter')
  await expect(btn(page, '无箭头')).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await expect(menu(page).getByRole('button', { name: '箭头', exact: true })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(start).toBeFocused()
  await expect(page.getByRole('textbox', { name: '编辑内容' })).toHaveCount(0)
  await page.keyboard.press('Control+s')
  await expect.poll(read).toMatchObject({ fromEnd: 'openArrow' })
  expect((JSON.parse(await readFile(path, 'utf8')) as CanvasDocument).nodes).toEqual(original.nodes)
})

test('拖动中段保留圆角折线，拖动条随方向改变，双击手柄还原并可一步撤销', async ({ page }) => {
  const bend = page.locator('.wb-viewport [data-bend]')
  await expect(bend).toHaveAttribute('data-bend', 'horizontal')
  const rect = (await bend.boundingBox())!
  const x = rect.x + rect.width / 2, y = rect.y + rect.height / 2
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x - 16, y + 52, { steps: 6 })
  await page.mouse.up()
  await expect(bend).toHaveAttribute('data-bend', 'vertical')
  const hit = line(page).locator('.wb-line-hit')
  await expect(hit).toHaveAttribute('d', / C /)
  const controlled = await hit.getAttribute('d')
  await page.keyboard.press('Control+s')
  await expect.poll(read).toMatchObject({ line: 'rounded', control: { x: expect.any(Number), y: expect.any(Number) } })
  await bend.dblclick()
  await expect(hit).not.toHaveAttribute('d', / C /)
  await page.keyboard.press('Control+z')
  await expect(hit).toHaveAttribute('d', controlled!)
})

test('更多操作可设置说明文字样式、背景和透明度，锁定与解锁保持这些属性', async ({ page }) => {
  await btn(page, '添加文字').click()
  await page.getByRole('textbox', { name: '编辑内容' }).fill('备注')
  await page.keyboard.press('Control+Enter')
  const extra = btn(page, '更多操作')
  await extra.click()
  await btn(page, '加粗').click()
  await btn(page, '倾斜').click()
  await btn(page, '文字颜色').click()
  await btn(page, '红色').click()
  await extra.click()
  await btn(page, '说明背景').click()
  await btn(page, '无填充').click()
  await extra.click()
  await btn(page, '字号').click()
  const size = page.getByRole('spinbutton', { name: '自定义字号' })
  await size.fill('23')
  await size.press('Enter')
  await expect(menu(page)).toBeHidden()
  await extra.click()
  await menu(page).getByRole('button', { name: '50%' }).click()
  await extra.click()
  await btn(page, '锁定').click()
  await expect(btn(page, '解锁')).toBeVisible()
  await expect(btn(page, '起点样式')).toHaveCount(0)
  await page.keyboard.press('Control+s')
  await expect.poll(read).toMatchObject({
    label: '备注', ink: '#F54A45', size: 23, fill: 'transparent', opacity: 0.5, bold: true, italic: true, locked: true,
  })
  await btn(page, '解锁').click()
  await expect(btn(page, '沿线文字方向')).toBeVisible()
  await expect(page.locator('.wb-line-label')).toHaveCSS('font-size', '23px')
  await extra.click()
  await btn(page, '编辑文字').click()
  await expect(page.getByRole('textbox', { name: '编辑内容' })).toHaveValue('备注')
})

test('连线在原位编写和切换方向，移动说明时锚点和转折点不动', async ({page, isMobile}) => {
  test.skip(isMobile,'精确坐标')
  await page.keyboard.press('Enter')
  const input = page.getByRole('textbox',{name:'编辑内容'})
  await expect(input).toHaveAttribute('data-caption','true')
  await expect(btn(page,'沿线文字方向')).toBeVisible()
  const empty = (await input.boundingBox())!
  await input.fill('完成')
  const filled = (await input.boundingBox())!
  expect(filled.width).toBeLessThan(empty.width)
  expect(filled.x + filled.width / 2).toBeCloseTo(empty.x + empty.width / 2)
  await input.press('Control+u')
  await btn(page,'沿线文字方向').click()
  await expect(input).toBeFocused()
  await input.press('Escape')
  const text = page.locator('.wb-viewport .wb-line-label')
  await expect(text).toHaveText('完成')
  await expect(text).toHaveCSS('text-decoration-line','underline')
  const path = await line(page).locator('.wb-line-hit').getAttribute('d')
  const before = (await text.boundingBox())!
  const x = before.x + before.width/2, y = before.y + before.height/2
  await page.mouse.move(x,y)
  await page.mouse.down()
  await page.mouse.move(x - 52, y + 90, { steps: 8 })
  await page.mouse.up()
  await expect(line(page).locator('.wb-line-hit')).toHaveAttribute('d',path!)
  const after = (await text.boundingBox())!
  expect(after.x - before.x).toBeCloseTo(-52,0)
  expect(after.y).toBeGreaterThan(before.y)
  expect(after.y - before.y).toBeLessThan(35)
  await page.keyboard.press('Control+z')
  expect((await text.boundingBox())!.x).toBeCloseTo(before.x)
  await page.keyboard.press('Control+Shift+z')
  await page.keyboard.press('Control+s')
  await expect.poll(read).toMatchObject({label:'完成',underline:true,labelAlong:true,
    labelAt:expect.any(Number),labelOffset:expect.any(Number)})
  await page.reload()
  await expect(text).toHaveText('完成')
  expect((await text.boundingBox())!.x).toBeCloseTo(after.x)
  await text.dblclick()
  await expect(input).toHaveValue('完成')
})

test('单击说明查看链接，双击立即编辑文字，不留下链接弹层或错误跳转', async ({page}) => {
  const input = page.getByRole('textbox',{name:'编辑内容'})
  await page.keyboard.press('Enter')
  await input.fill('方案')
  await input.press('Control+k')
  const dialog = page.getByRole('dialog',{name:'添加链接'})
  await dialog.getByRole('textbox').fill('https://example.com/board')
  await btn(page, '确定').click()
  const text = page.locator('.wb-viewport .wb-line-label')
  await text.click()
  const preview = page.getByRole('toolbar',{name:'文字链接'})
  await expect(preview.getByRole('link')).toHaveAttribute('href','https://example.com/board')
  await text.dblclick()
  await expect(input).toBeFocused()
  await expect(preview).toHaveCount(0)
  await expect(btn(page,'沿线文字方向')).toBeVisible()
  await input.press('Escape')
  await text.click()
  await btn(page,'取消链接').click()
  await expect(text).not.toHaveAttribute('data-caption-href', /.+/)
  await page.keyboard.press('Control+s')
  await expect.poll(read).toMatchObject({label:'方案'})
  expect((await read()).href).toBeUndefined()
})

test('重复文字中删掉第一个字，第二个字原有链接和粗体原样保留', async({page})=>{
  const run = {from:1,to:2,href:'https://example.com/1',bold:true}
  await writeFile(path,JSON.stringify({...original,edges:[{...original.edges[0],label:'好好',runs:[run]}]}))
  await page.reload()
  await page.locator('.wb-line-label').dblclick()
  const input=page.getByRole('textbox',{name:'编辑内容'})
  await input.press('Home')
  await input.press('Delete')
  await input.press('Escape')
  await page.keyboard.press('Control+s')
  await expect.poll(read,{timeout:1400}).toMatchObject({label:'好',runs:[{...run,from:0,to:1}]})
  await page.reload()
  await expect(page.locator('.wb-line-label [data-href]')).toHaveText('好')
})

for (const menuInput of ['链接地址','自定义字号']) test('离开说明的' + menuInput + '之后继续绘制，不被旧草稿覆盖', async ({page})=>{
  const input = page.getByRole('textbox',{name:'编辑内容'})
  await btn(page, '添加文字').click()
  await input.fill('保留和继续')
  if (menuInput === '链接地址') {
    await btn(page,'文字样式').click()
    await btn(page,'添加链接').click()
  } else await btn(page,'字号').click()
  await page.getByLabel(menuInput,{exact:true}).focus()
  await page.mouse.click(154,256)
  await expect(input).toHaveCount(0)
  await page.keyboard.press('l')
  await page.mouse.move(133,206)
  await page.mouse.down()
  await page.mouse.move(243,231,{steps:5})
  await page.mouse.up()
  await expect(page.locator('.wb-viewport .wb-line')).toHaveCount(3)
  await page.keyboard.press('Control+s')
  await expect.poll(async()=> (JSON.parse(await readFile(path,'utf8')) as CanvasDocument).edges.length).toBe(3)
  expect((await read()).label).toBe('保留和继续')
  await page.reload()
  await expect(page.locator('.wb-viewport .wb-line')).toHaveCount(3)
})

test('底部链接预览避开原点击点，说明可以连着双击，清空内容后不能再添加链接', async ({page,isMobile})=>{
  test.skip(isMobile,'鼠标平移')
  const input = page.getByRole('textbox',{name:'编辑内容'})
  await btn(page,'添加文字').click()
  await input.fill('文档')
  await input.press('Control+k')
  await page.getByRole('dialog').getByRole('textbox').fill('https://example.com/document')
  await btn(page, '确定').click()
  const text = page.locator('.wb-viewport .wb-line-label')
  const view = page.viewportSize()!
  const box = (await text.boundingBox())!
  const x = box.x+box.width/2, end = view.height-27
  await page.mouse.move(x-76,60)
  await page.mouse.down({button:'middle'})
  await page.mouse.move(x-76,60+end-box.y-box.height/2,{steps:8})
  await page.mouse.up({button:'middle'})
  await text.click()
  const panel = (await page.getByRole('toolbar',{name:'文字链接'}).boundingBox())!
  expect(panel.y+panel.height).toBeLessThan(end-4)
  await text.dblclick()
  await input.clear()
  await btn(page,'文字样式').click()
  await expect(btn(page,'添加链接')).toBeDisabled()
  await page.keyboard.press('Escape')
  await input.press('Escape')
  await expect(text).toHaveCount(0)
  await page.keyboard.press('Control+s')
  await expect.poll(async()=> (await read()).href).toBeUndefined()
})

test.describe('触屏连线',()=>{
  test.use({hasTouch:true})
  test('缩小后从两行文字中央拖动不会误改线条弯折',async({page,isMobile})=>{
    test.skip(!isMobile,'窄屏')
    const updated = { spaceBoard:1, nodes:[anchor('a',0,90),anchor('b',450,90)],
      edges:[{...original.edges[0],line:'straight',label:'甲\n乙'}] }
    await writeFile(path,JSON.stringify(updated))
    await page.reload()
    const text = page.locator('.wb-line-label')
    await text.tap()
    await expect(btn(page,'沿线文字方向')).toBeVisible()
    const box = (await text.boundingBox())!
    const x=box.x+box.width/2,y=box.y+box.height/2
    const device = await page.context().newCDPSession(page)
    await device.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]})
    for(let i=1;i<=6;i++) await device.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:x+8*i,y:y+4*i}]})
    await device.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})
    await page.keyboard.press('Control+s')
    await expect.poll(read).toMatchObject({line:'straight',labelAt:expect.any(Number)})
    expect((await read()).control).toBeUndefined()
  })
})

test('单击组合中连线的说明时保留完整组合，删除后可撤销',async({page})=>{
  await writeFile(path,JSON.stringify({spaceBoard:1,
    nodes:[...original.nodes.slice(0,2),{id:'g',x:60,y:0,width:100,height:40,shape:'round',type:'text',text:'例子'}]
      .map(n=>({...n,group:'group'})),
    edges:[{...original.edges[0],label:'定义'}]}))
  await page.reload()
  await page.locator('.wb-line-label').click()
  await expect(page.locator('[data-node="g"]')).toHaveAttribute('data-picked','true')
  await page.keyboard.press('Delete')
  await expect(page.locator('[data-node="g"]')).toHaveCount(0)
  await page.keyboard.press('Control+z')
  await expect(page.locator('.wb-line-label')).toHaveText('定义')
  await expect(page.locator('[data-node="g"]')).toBeVisible()
})

test('组合中的说明能独立取消链接，穿透单选后仅拖动文字', async ({page})=>{
  const nodes = [...original.nodes.slice(0,2), {id:'g',x:60,y:-40,width:100,height:40,shape:'round',type:'text',text:'例子'}]
    .map(n=>({...n,group:'group'}))
  await writeFile(path,JSON.stringify({spaceBoard:1,nodes,
    edges:[{...original.edges[0],label:'说 明',href:'https://example.com/demo'}]}))
  await page.reload()
  const text = page.locator('.wb-line-label')
  await text.click()
  await expect(page.locator('[data-node="g"]')).toHaveAttribute('data-picked','true')
  await btn(page,'取消链接').click()
  await expect(text).not.toHaveAttribute('data-caption-href', /.+/, {timeout:1000})
  const center = (await text.boundingBox())!
  await page.keyboard.down('Control')
  await page.mouse.click(center.x+center.width/2,center.y+center.height/2)
  await page.keyboard.up('Control')
  await expect(btn(page,'起点样式')).toBeVisible()
  const {x,y,width,height}=(await text.boundingBox())!
  await page.mouse.move(x+width/2,y+height/2)
  await page.mouse.down()
  await page.mouse.move(x+width/2+35,y+height/2+50,{steps:4})
  await page.mouse.up()
  await page.keyboard.press('Control+s')
  await expect.poll(read,{timeout:1600}).toMatchObject({label:'说 明',labelAt:expect.any(Number)})
  const board = JSON.parse(await readFile(path, 'utf8')) as CanvasDocument
  expect(board.nodes.map(n=>[n.x,n.y])).toEqual(nodes.map(n=>[n.x,n.y]))
  expect(board.edges[0].href).toBeUndefined()
})

test('选中说明的 Ctrl+K 添加链接，预览上的 Enter 对应按钮动作',async({page})=>{
  await page.keyboard.press('Enter')
  const input = page.getByRole('textbox',{name:'编辑内容'})
  await input.fill('链接操作')
  await input.press('Escape')
  await page.keyboard.press('Control+k')
  const dialog = page.getByRole('dialog',{name:'添加链接'})
  await expect(dialog).toBeVisible({timeout:1200})
  await dialog.getByRole('textbox').fill('https://example.com/entry')
  await btn(page,'确定').click()
  const text = page.locator('.wb-line-label')
  await text.click()
  await btn(page,'取消链接').press('Enter')
  await expect(input).toHaveCount(0)
  await expect(text).not.toHaveAttribute('data-caption-href', /.+/)
})

test('仅加粗选中的连线文字，支持继续编辑与重新打开',async ({page})=>{
  await page.keyboard.press('Enter')
  const input = page.getByRole('textbox',{name:'编辑内容'})
  await input.fill('abcd')
  await input.press('Shift+ArrowLeft')
  await input.press('Shift+ArrowLeft')
  await input.press('Control+b')
  await expect(input).toBeFocused()
  await input.press('Escape')
  await page.keyboard.press('Control+s')
  await expect.poll(read,{timeout:1400}).toMatchObject({label:'abcd',runs:[{from:2,to:4,bold:true}]})
  expect((await read()).bold).toBeFalsy()
  await page.reload()
  const text = page.locator('.wb-line-label')
  await expect(text).toHaveText('abcd')
  await expect(text.getByText('cd',{exact:true})).toHaveCSS('font-weight','700')
  await text.dblclick()
  await expect(input).toHaveAttribute('contenteditable','plaintext-only')
  await input.press('Home')
  await page.keyboard.type('abc')
  await input.press('Escape')
  await page.keyboard.press('Control+s')
  await expect.poll(read).toMatchObject({label:'abcabcd',runs:[{from:5,to:7,bold:true}]})
})

test('只给连线里的片段加链接，字号浮条和链接预览只改目标',async({page})=>{
  const input = page.getByRole('textbox',{name:'编辑内容'})
  await page.keyboard.press('Enter')
  await input.fill('甲乙丙丁')
  await input.press('ArrowLeft')
  await input.press('Shift+ArrowLeft')
  await input.press('Shift+ArrowLeft')
  await btn(page,'字号').click()
  await menu(page).getByRole('button',{name:'24',exact:true}).click()
  await expect(input).toBeFocused()
  await expect(input.locator('span').filter({hasText:'乙丙'})).toHaveCSS('font-size','24px')
  await input.press('Control+k')
  const url = 'https://example.com/partial'
  const dialog = page.getByRole('dialog',{name:'添加链接'})
  await dialog.getByRole('textbox').fill(url)
  await btn(page,'确定').click()
  const text = page.locator('.wb-line-label')
  await expect(text.locator('[data-href]')).toHaveText('乙丙')
  await text.locator('[data-href]').click()
  const preview = page.getByRole('toolbar',{name:'文字链接'})
  await expect(preview.getByRole('link')).toHaveAttribute('href',url)
  await btn(page,'取消链接').click()
  await expect(text.locator('[data-href]')).toHaveCount(0)
  await page.keyboard.press('Control+s')
  await expect.poll(read).toMatchObject({label:'甲乙丙丁',runs:[{from:1,to:3,size:24}]})
  await page.reload()
  await expect(text.getByText('乙丙',{exact:true})).toHaveCSS('font-size','24px')
})

test('光标所在的局部链接通过浮条取消，不会清掉另一处或扩大到整条线',async({page})=>{
  const runs=[{from:0,to:2,href:'https://example.com/1'}, {from:3,to:5,href:'https://example.com/2'}]
  await writeFile(path,JSON.stringify({...original,edges:[{...original.edges[0],label:'ab cd ef',runs}]}))
  await page.reload()
  const text=page.locator('.wb-line-label')
  await text.dblclick()
  const input = page.getByRole('textbox',{name:'编辑内容'})
  await input.press('Home')
  for(let n=0;n<4;n++) await input.press('ArrowRight')
  await btn(page,'文字样式').click()
  await btn(page,'编辑链接').click()
  await expect(page.getByLabel('链接地址')).toHaveValue(runs[1].href)
  await btn(page,'取消链接').click()
  await input.press('Escape')
  await page.keyboard.press('Control+s')
  await expect.poll(read,{timeout:1400}).toMatchObject({runs:[runs[0]]})
  expect((await read()).href).toBeUndefined()
})
