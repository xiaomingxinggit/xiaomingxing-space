import { deflateRawSync } from 'node:zlib'
import { expect, test, type Page } from '@playwright/test'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { CanvasDocument } from '../../shared/board-types'

const id = process.env.SPACE_RUN_ID
if (!id || !/^[0-9a-f-]{36}$/.test(id)) throw new Error('缺少隔离测试库')
const root = join(tmpdir(), 'space-browser-' + id)
const project = '03_Projects/离线绘图'
const dir = join(root, 'Vault', project)
const path = join(dir, '项目画板.canvas')
const route = '/#projects?project=' + encodeURIComponent(project + '/项目主页.md') + '&view=canvas'
const btn = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const nodes = (page: Page) => page.locator('.wb-viewport [data-node]')
const saved = async () => JSON.parse(await readFile(path, 'utf8')) as CanvasDocument
async function save(page: Page) {
  await page.keyboard.press('Control+s')
  await expect(page.getByRole('status')).toContainText('画板已保存')
  await expect(btn(page, '保存画板')).toHaveCount(0)
}

test.use({ hasTouch: true })

test.beforeEach(async ({ page }) => {
  await mkdir(join(dir, '附件'), { recursive: true })
  await writeFile(join(dir, '项目主页.md'), '---\ntype: project\nstatus: active\n---\n# 离线绘图\n')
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

const sets = [
  { kind: 'Mermaid', titles: ['流程图', '时序图', '思维导图', '饼图', '时间线图', '类图', 'ER 图', '状态图', '甘特图'] },
  { kind: 'PlantUML', titles: ['活动图', '时序图', '流程图', '类图', '思维导图', 'ER 图', '组件图', '用例图'] },
]

for (const { kind, titles } of sets) test(kind + ' 每类示例都能离线预览和缩放，经典样式可另存为可编辑图元', async ({ page, isMobile }) => {
  const outside = collect(page)
  const tools = btn(page, '上传附件')
  if (isMobile) await tools.tap()
  else await tools.hover()
  await btn(page, kind + ' 绘图').click()
  const panel = page.getByRole('dialog')
  const code = panel.getByRole('textbox', { name: kind + ' 绘图代码' })
  const set = panel.getByRole('combobox', { name: '切换示例' })
  await expect(set.locator('option')).toHaveText(titles, { timeout: 1400 })
  const marks = panel.locator('[data-node]')
  const view = panel.locator('.wb-diagram-preview')
  await expect(view).toBeVisible()
  for (let i = 0; i < titles.length; i++) {
    await set.selectOption({ label: titles[i] })
    await expect(marks.first()).toBeVisible()
    await expect(btn(page, '插入画板')).toBeEnabled()
    await expect(code).toHaveValue(/\S+/)
  }
  await set.selectOption({ label: '流程图' })
  const box = (await view.boundingBox())!
  const source = (await code.boundingBox())!
  if (isMobile) expect(source.y).toBeGreaterThan(box.y)
  else expect(source.x).toBeGreaterThan(box.x + box.width - 1)
  const scale = panel.getByRole('button', { name: '适应预览' })
  const before = await scale.innerText()
  await btn(page, '放大预览').click()
  await expect(scale).not.toHaveText(before)
  await scale.click()
  await expect(scale).toHaveText(before)
  const first = marks.locator('.wb-vector').first()
  const old = await first.getAttribute('fill')
  await btn(page, '经典样式').click()
  await expect(btn(page, '经典样式')).toHaveAttribute('aria-pressed', 'true')
  const colors = await marks.locator('.wb-vector').evaluateAll(els => els.map(el => el.getAttribute('fill')))
  expect(colors.some(fill => fill !== old)).toBe(true)
  const count = await marks.count()
  await btn(page, '插入画板').click()
  await expect(nodes(page)).toHaveCount(count)
  await save(page)
  await page.reload()
  await expect(nodes(page)).toHaveCount(count)
  expect(await nodes(page).locator('.wb-vector').evaluateAll(els => els.map(el => el.getAttribute('fill')))).toEqual(colors)
  expect(outside).toEqual([])
})

test('导入组合的线和矩形可从任意成员选择，全组移动及解组后分别修改', async ({ page, isMobile }) => {
  test.skip(isMobile, '精确点选与组合快捷键')
  await importLocal(page, '分隔线.drawio', `<mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/>
    <mxCell id="frame" vertex="1" parent="1" style="group;"><mxGeometry x="100" y="100" width="200" height="180" as="geometry"/></mxCell>
    <mxCell id="box" vertex="1" parent="frame" value="名字"><mxGeometry x="0" y="0" width="200" height="100" as="geometry"/></mxCell>
    <mxCell id="hr" vertex="1" parent="frame" style="shape=line;"><mxGeometry x="0" y="150" width="200" height="0" as="geometry"/></mxCell>
    </root></mxGraphModel>`)
  const rect = nodes(page).filter({ hasText: '名字' })
  await rect.click()
  await expect(btn(page, '取消组合')).toBeVisible({ timeout: 1700 })
  const line = page.locator('.wb-viewport .wb-line-hit').first()
  const oldY = (await rect.boundingBox())!.y
  const loc = (await line.boundingBox())!
  const x = loc.x + loc.width / 2, y = loc.y + loc.height / 2
  await page.mouse.click(228, 293)
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x, y + 67, { steps: 8 })
  await page.mouse.up()
  expect((await rect.boundingBox())!.y - oldY).toBeCloseTo(67, 0)
  expect((await line.boundingBox())!.y - loc.y).toBeCloseTo(67, 0)
  await btn(page, '取消组合').click()
  await save(page)
  expect((await saved()).nodes.every(node => !node.group)).toBe(true)
  await page.keyboard.press('Control+z')
  await save(page)
  expect((await saved()).nodes.every(node => !!node.group)).toBe(true)
})

async function importLocal(page: Page, name: string, text: string) {
  await btn(page, '更多').click()
  const wait = page.waitForEvent('filechooser')
  await btn(page, '导入').click()
  const picker = await wait
  expect(await picker.element().getAttribute('accept')).toContain('.drawio')
  await picker.setFiles({ name, mimeType: 'application/xml', buffer: Buffer.from(text) })
}

const model = `<mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/>
  <mxCell id="A" value="起点" vertex="1" parent="1" style="rounded=1;fillColor=#eff6ff;">
    <mxGeometry x="10" y="30" width="110" height="68" as="geometry"/>
  </mxCell>
  <mxCell id="B" value="想法" vertex="1" parent="1" style="ellipse;">
    <mxGeometry x="240" y="30" width="100" height="64" as="geometry"/>
  </mxCell>
  <mxCell id="C" edge="1" source="A" target="B" parent="1" value="下一步">
    <mxGeometry relative="1" as="geometry"/>
  </mxCell>
</root></mxGraphModel>`

for (const packed of [true, false]) test('本地导入 Draw.io ' + (packed ? '压缩文件' : '原始 XML') + '，追加成可编辑内容并支持撤销', async ({ page }) => {
  const outside = collect(page)
  await page.keyboard.press('r')
  await page.mouse.click(139, 221)
  await page.keyboard.insertText('保留')
  await page.keyboard.press('Enter')
  const encoded = deflateRawSync(encodeURIComponent(model)).toString('base64')
  await importLocal(page, packed ? '试验.drawio' : '原件.xml', packed ? '<mxfile><diagram name="第一页">' + encoded + '</diagram></mxfile>' : model)
  await expect(nodes(page)).toHaveCount(3)
  await expect(nodes(page).filter({ hasText: '起点' })).toBeVisible()
  await expect(nodes(page).filter({ hasText: '保留' })).toHaveCount(1)
  await page.keyboard.press('Control+z')
  await expect(nodes(page)).toHaveCount(1)
  await page.keyboard.press('Control+y')
  await save(page)
  const doc = await saved()
  expect(doc.edges).toHaveLength(1)
  expect(doc.edges[0].fromNode).toBe(doc.nodes.find(n => n.type === 'text' && n.text === '起点')?.id)
  expect(doc.edges[0].toNode).toBe(doc.nodes.find(n => n.type === 'text' && n.text === '想法')?.id)
  await page.reload()
  await expect(nodes(page)).toHaveCount(3)
  await nodes(page).filter({ hasText: '想法' }).dblclick()
  await page.getByRole('textbox', { name: '编辑内容' }).fill('方案')
  await save(page)
  expect((await saved()).nodes.some(n => n.type === 'text' && n.text === '方案')).toBe(true)
  expect(outside).toEqual([])
})

test('导入混合压缩的多页 Draw.io，页间关联、折点与富文本说明保存重开后仍可用', async ({ page }) => {
  const outside = collect(page)
  const index = `<mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/>
    <UserObject id="A" label="进入详情" link="data:page/id,detail">
      <mxCell vertex="1" parent="1" style="shape=mxgraph.bpmn2.task;">
        <mxGeometry width="120" height="60" as="geometry"/>
      </mxCell>
    </UserObject>
  </root></mxGraphModel>`
  const detail = model.replace('value="下一步"', 'value="&lt;b&gt;下一步&lt;/b&gt;" style="html=1;"')
    .replace('<mxGeometry relative="1" as="geometry"/>', `<mxGeometry relative="1" as="geometry">
      <Array as="points"><mxPoint x="65" y="180"/><mxPoint x="290" y="180"/></Array></mxGeometry>`)
  const packed = deflateRawSync(encodeURIComponent(detail)).toString('base64')
  await importLocal(page, '流程.drawio', `<mxfile><diagram id="index" name="目录">${index}</diagram>
    <diagram id="detail" name="详情页">${packed}</diagram></mxfile>`)
  await expect(btn(page, '跳转到关联内容')).toHaveCount(1)
  await save(page)
  const doc = await saved()
  const entry = doc.nodes.find(n => n.type === 'text' && n.text === '进入详情')!
  const target = doc.nodes.find(n => n.type === 'text' && n.text === '详情页')!
  expect(entry).toMatchObject({ shape: 'round', linkTo: target.id })
  expect(doc.edges).toHaveLength(3)
  expect(doc.edges[1]).toMatchObject({ label: '下一步', runs: [{ from: 0, to: 3, bold: true }] })
  await page.reload()
  await btn(page, '跳转到关联内容').click()
  await expect(nodes(page).filter({ hasText: '详情页' })).toHaveAttribute('data-picked', 'true')
  expect(outside).toEqual([])
})

test('导入坏文件保持原图和历史，不请求外部图片', async ({ page }) => {
  const outside = collect(page)
  await importLocal(page, '异常.drawio', model.replace('ellipse;', 'shape=image;image=https://example.org/a.png;'))
  await expect(page.getByRole('status')).toContainText(/图片|图像|图片资源|资源|格式/)
  await expect(nodes(page)).toHaveCount(0)
  await expect(btn(page, '撤销')).toBeDisabled()
  expect(outside).toEqual([])
})
