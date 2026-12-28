import { expect, test, type Page } from '@playwright/test'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { CanvasDocument } from '../../shared/board-types'

const id = process.env.SPACE_RUN_ID
if (!id || !/^[0-9a-f-]{36}$/.test(id)) throw new Error('缺少隔离测试库')
const root = join(tmpdir(), 'space-browser-' + id)
const project = '03_Projects/打印画板'
const dir = join(root, 'Vault', project)
const path = join(dir, '项目画板.canvas')
const btn = (page: Page, name: string) => page.getByRole('button', { name, exact: true })

async function openBoard(page: Page, board: CanvasDocument) {
  await writeFile(path, JSON.stringify(board))
  await page.goto('/#projects?project=' + encodeURIComponent(project + '/项目主页.md') + '&view=canvas')
  await expect(page.locator('.wb-viewport [data-node]')).toHaveCount(board.nodes.length)
}

async function print(page: Page, only = false) {
  await btn(page, '更多').click()
  await btn(page, '导出').click()
  if (only) await btn(page, '仅所选').click()
  await btn(page, '打印 / 保存为 PDF').click()
}

test.beforeEach(async ({ page }) => {
  await mkdir(join(dir, '附件'), { recursive: true })
  await writeFile(join(dir, '项目主页.md'), '---\ntype: project\nstatus: active\n---\n# 打印画板\n')
  await page.emulateMedia({ reducedMotion: 'reduce' })
})

test.afterEach(async ({ page }) => {
  await page.close()
  await rm(root, { recursive: true, force: true, maxRetries: 4 })
})

test('仅打印选中图形和内部连线，整板和选区各自适配单页方向', async ({ page }) => {
  const board: CanvasDocument = {
    spaceBoard: 1, nodes: [
      { id: 'a', type: 'text', shape: 'round', text: '起点', group: 'pair', x: -180, y: -220, width: 120, height: 80 },
      { id: 'b', type: 'text', shape: 'ellipse', text: '终点', group: 'pair', x: -180, y: 90, width: 120, height: 80 },
      { id: 'c', type: 'text', shape: 'rect', text: '其他内容', x: 500, y: -70, width: 120, height: 80 },
    ], edges: [{ id: 'line', fromNode: 'a', toNode: 'b', line: 'curve', label: '经过', toEnd: 'arrow' }],
  }
  await openBoard(page, board)
  await page.locator('[data-node=a]').click()
  // 原生打印是同步入口。保留同一份内容的副本，交给 Chromium 的 PDF 打印引擎。
  await page.evaluate(() => {
    window.print = () => {
      const copy = document.querySelector('.wb-print-board')!.cloneNode(true) as HTMLElement
      copy.id = 'print-copy'
      document.body.append(copy)
    }
  })
  for (const only of [true, false]) {
    await print(page, only)
    const copy = page.locator('#print-copy')
    await expect(copy).toContainText('起点')
    await expect(copy).toContainText('终点')
    await expect(copy).toContainText('经过')
    await expect(copy.getByText('其他内容')).toHaveCount(only ? 0 : 1)
    await expect(copy.locator('svg[data-edge=line] path').first()).toHaveAttribute('d', /[CL]/)
    await expect(copy.locator('[data-picked], .wb-box, button, canvas, img')).toHaveCount(0)
    const pdf = (await page.pdf({ preferCSSPageSize: true })).toString('latin1')
    expect(pdf.match(/\/Type\s*\/Page\b/g)).toHaveLength(1)
    expect(pdf).toContain('/ToUnicode')
    expect(pdf).not.toContain('/Subtype /Image')
    const box = pdf.match(/\/MediaBox\s*\[0 0 ([\d.]+) ([\d.]+)\]/)!
    expect(Number(box[2]) > Number(box[1])).toBe(only)
    await copy.evaluate(element => element.remove())
  }
  expect(await readFile(path, 'utf8')).toBe(JSON.stringify(board))
})

test('打印只嵌入裁剪后的本地像素，损坏图片和视频保留文件名', async ({ page }) => {
  const png = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 120
    canvas.height = 60
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = 'red'
    ctx.fillRect(0, 0, 120, 60)
    ctx.fillStyle = 'blue'
    ctx.fillRect(30, 0, 60, 60)
    return canvas.toDataURL().split(',')[1]
  })
  await writeFile(join(dir, '附件', '裁剪.png'), Buffer.from(png, 'base64'))
  await writeFile(join(dir, '附件', '坏图.png'), '损坏的图片')
  await writeFile(join(dir, '附件', '动画.mp4'), '损坏的视频')
  await openBoard(page, { spaceBoard: 1, nodes: ['裁剪.png', '坏图.png', '动画.mp4'].map((name, i) => ({
    id: 'file' + i, type: 'file', file: project + '/附件/' + name, x: i * 240, y: 0, width: 210, height: 120,
    crop: i === 0 ? { x: 0.25, y: 0, width: 0.5, height: 1 } : undefined,
  })), edges: [] })
  await page.evaluate(() => {
    window.print = () => {
      const sheet = document.querySelector('.wb-print-board')!
      const canvas = sheet.querySelector('canvas')
      document.body.dataset.result = JSON.stringify({
        text: sheet.textContent, media: sheet.querySelectorAll('video, audio, iframe').length,
        size: canvas && [canvas.width, canvas.height],
        pixel: canvas && [...canvas.getContext('2d')!.getImageData(0, 0, 1, 1).data],
      })
    }
  })
  await print(page)
  await expect(page.locator('body')).toHaveAttribute('data-result', /坏图\.png.*动画\.mp4/)
  const result = await page.locator('body').getAttribute('data-result')
  expect(JSON.parse(result!)).toMatchObject({ media: 0, size: [60, 60], pixel: [0, 0, 255, 255] })
  await expect(page.locator('.wb-print-board')).toHaveCount(0)
})

test('极宽画板的打印边界不受 PNG 像素取整影响，打印失败仍移除临时页面', async ({ page }) => {
  await openBoard(page, { spaceBoard: 1, edges: [], nodes: [-500000, 500000].map((x, i) => ({
    type: 'text', shape: 'rect', text: '端点', id: 'box' + i, x, y: 0, width: 120, height: 80,
  })) })
  await page.evaluate(() => {
    window.print = () => {
      const box = document.querySelector<SVGSVGElement>('.wb-print-board > svg')!.viewBox.baseVal
      document.body.dataset.printBounds = [box.width, box.height].join(',')
      throw new Error('打印机不可用')
    }
  })
  await print(page)
  // 图形宽 1,000,120、高 80，四周各留出 32 个画板单位。
  await expect(page.locator('body')).toHaveAttribute('data-print-bounds', '1000184,144')
  await expect(page.locator('.wb-print-board')).toHaveCount(0)
  await expect(page.getByText(/未能打开打印窗口/)).toBeVisible()
})

test('打印重叠图片限制总像素和并发解码，按图形大小分配清晰度', async ({ page }) => {
  const png = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 800
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#3370ff'
    ctx.fillRect(0, 0, 800, 800)
    return canvas.toDataURL().split(',')[1]
  })
  for (let i = 0; i < 4; i++) await writeFile(join(dir, '附件', i + '.png'), Buffer.from(png, 'base64'))
  await openBoard(page, { spaceBoard: 1, edges: [], nodes: Array.from({ length: 32 }, (_, i) => ({
    id: 'file' + i, type: 'file', file: project + '/附件/' + (i % 4) + '.png',
    x: 0, y: 0, width: i < 24 ? 1000 : 500, height: i < 24 ? 1000 : 500,
  })) })
  await page.evaluate(() => {
    let live = 0, peak = 0, decoded = 0
    const close = ImageBitmap.prototype.close
    ImageBitmap.prototype.close = function () {
      live--
      close.call(this)
    }
    window.createImageBitmap = new Proxy(window.createImageBitmap, {
      async apply(target, receiver, args) {
        const image = await Reflect.apply(target, receiver, args)
        decoded++
        peak = Math.max(peak, ++live)
        return image
      },
    })
    window.print = () => {
      const canvases = [...document.querySelectorAll<HTMLCanvasElement>('.wb-print-board canvas')]
      document.body.dataset.imageStats = JSON.stringify({ live, peak, decoded, count: canvases.length,
        pixels: canvases.reduce((sum, c) => sum + c.width * c.height, 0),
        large: canvases[0]?.width, small: canvases.at(-1)?.width })
    }
  })
  await print(page)
  const body = page.locator('body')
  await expect(body).toHaveAttribute('data-image-stats', /pixels/)
  const stats = JSON.parse((await body.getAttribute('data-image-stats'))!)
  expect(stats.count).toBe(32)
  expect.soft(stats.pixels).toBeLessThanOrEqual(12_000_000)
  expect.soft(stats.decoded).toBe(4)
  expect.soft(stats.peak).toBeLessThanOrEqual(2)
  expect.soft(stats.live).toBe(0)
  expect(stats.small).toBeGreaterThan(100)
  expect(stats.large).toBeGreaterThan(stats.small * 1.9)
})

test('打印和 PNG 完整容纳超过一万像素的多行连线文字', async ({ page }) => {
  const label = ['首', ...Array<string>(62).fill('x'), '尾'].join('\n')
  await openBoard(page, { spaceBoard: 1, nodes: [-300, 300].map((x, i) => ({
    type: 'text', shape: 'round', text: '端点', id: 'box' + i, x, y: 0, width: 120, height: 80,
  })), edges: [{ id: 'line', fromNode: 'box0', toNode: 'box1', label, size: 128 }] })
  await page.evaluate(() => {
    window.print = () => {
      const sheet = document.querySelector<HTMLElement>('.wb-print-board')!
      sheet.style.display = 'block'
      const text = sheet.querySelector<HTMLElement>('.wb-line-label')!
      const svg = sheet.querySelector<SVGSVGElement>('svg')!
      const box = text.getBoundingClientRect(), page = svg.getBoundingClientRect()
      document.body.dataset.label = JSON.stringify({
        pageHeight: svg.viewBox.baseVal.height, labelHeight: text.offsetHeight,
        inside: box.top >= page.top && box.bottom <= page.bottom,
      })
    }
  })
  await print(page)
  const body = page.locator('body')
  await expect(body).toHaveAttribute('data-label', /pageHeight/)
  const stats = JSON.parse((await body.getAttribute('data-label'))!)
  expect(stats.labelHeight).toBeGreaterThan(11400)
  expect(stats.pageHeight).toBeGreaterThanOrEqual(stats.labelHeight + 63)
  expect(stats.inside).toBe(true)

  // 只检查最终 PNG 上可见的字，排除尺寸较小的导出预览和两个端点。
  await page.evaluate(() => {
    const fill = CanvasRenderingContext2D.prototype.fillText
    CanvasRenderingContext2D.prototype.fillText = function (text, x, y, ...args) {
      fill.call(this, text, x, y, ...args)
      const at = this.getTransform().transformPoint({ x, y })
      if (this.canvas.height > 8000 && text !== '端点' && at.y >= 0 && at.y < this.canvas.height) {
        document.body.dataset.painted = (document.body.dataset.painted ?? '') + text
      }
    }
  })
  await btn(page, '更多').click()
  await btn(page, '导出').click()
  const download = page.waitForEvent('download')
  await btn(page, '导出 PNG').click()
  expect(await (await download).failure()).toBeNull()
  await expect(body).toHaveAttribute('data-painted', label.replaceAll('\n', ''))
})

test('打印时导图插图使用项目附件和自身尺寸，保留主题文字', async ({ page }) => {
  const png = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 240
    canvas.height = 120
    canvas.getContext('2d')!.fillRect(0, 0, 240, 120)
    return canvas.toDataURL().split(',')[1]
  })
  await writeFile(join(dir, '附件', '插图.png'), Buffer.from(png, 'base64'))
  const mindMedia = { kind: 'image', file: project + '/附件/插图.png', width: 120, height: 60 } as const
  await openBoard(page, { spaceBoard: 1, edges: [], nodes: [
    { id: 'root', type: 'text', shape: 'mind', text: '主题', x: 0, y: 0, width: 220, height: 180, mindMedia },
    { id: 'narrow', type: 'text', shape: 'mind', text: '小图', x: 300, y: 0, width: 100, height: 100, mindMedia },
  ] })
  await page.evaluate(() => {
    window.print = () => {
      const sheet = document.querySelector<HTMLElement>('.wb-print-board')!
      sheet.style.display = 'block'
      const sizes = [...sheet.querySelectorAll('canvas')].map(image => image.offsetWidth + '×' + image.offsetHeight)
      document.body.dataset.topic = [sheet.textContent, ...sizes].join(',')
    }
  })
  await print(page)
  await expect(page.locator('body')).toHaveAttribute('data-topic', '主题小图,120×60,84×42')
})

// 选区尺寸均在预览的双倍像素上限内，可直接比较预览、下载和剪贴板里的实际图像。
async function checkSelectedOutput(page: Page, size: [number, number], printed: string, colors?: string[]) {
  const body = page.locator('body')
  await page.evaluate(() => {
    Object.defineProperty(navigator.clipboard, 'write', { configurable: true, value: async ([item]: ClipboardItem[]) => {
      document.body.dataset.picture = URL.createObjectURL(await item.getType('image/png'))
    } })
    window.print = () => {
      const sheet = document.querySelector<HTMLElement>('.wb-print-board')!
      document.body.dataset.printed = sheet.textContent
    }
  })
  async function checkImage(source: string) {
    const image = await page.evaluate(async source => {
      const img = new Image()
      img.src = source.startsWith('blob:') ? source : URL.createObjectURL(new Blob(
        [Uint8Array.from(atob(source), c => c.charCodeAt(0))], { type: 'image/png' }))
      await img.decode()
      const canvas = document.createElement('canvas')
      canvas.width = img.width
      canvas.height = img.height
      const context = canvas.getContext('2d')!
      context.drawImage(img, 0, 0)
      // 32 像素留白，表格每格 100 × 40，在各格左上角向内 5 像素处取样。
      const colors = [[74, 74], [274, 74], [74, 154], [274, 154]].map(([x, y]) =>
        context.getImageData(x, y, 1, 1).data.slice(0, 3).join(','))
      return { size: [img.width, img.height], colors }
    }, source)
    expect(image.size).toEqual(size)
    if (colors) expect(image.colors).toEqual(colors)
  }
  await btn(page, '分享').click()
  await btn(page, '复制为图片').click()
  await expect(body).toHaveAttribute('data-picture', /^blob:/)
  await checkImage((await body.getAttribute('data-picture'))!)
  await btn(page, '更多').click()
  await btn(page, '导出').click()
  await btn(page, '仅所选').click()
  const preview = page.getByRole('img', { name: '导出预览' })
  await expect(preview).toHaveJSProperty('naturalWidth', size[0])
  await checkImage((await preview.getAttribute('src'))!)
  const download = page.waitForEvent('download')
  await btn(page, '导出 PNG').click()
  await checkImage((await readFile(await (await download).path())).toString('base64'))
  await print(page, true)
  await expect(body).toHaveAttribute('data-printed', printed)
}

for (const lane of [false, true]) {
  test((lane ? '泳道单格' : '表格非连续选区') + '的复制、预览、PNG 和打印均排除其他格子、标题及内部图形', async ({ page, isMobile }) => {
    test.skip(!lane && isMobile, '桌面修饰键')
    await openBoard(page, { spaceBoard: 1, nodes: [
      { id: 'grid', type: 'text', shape: 'table', x: 0, y: 0, width: 300, height: 120, rows: 3, cols: 3,
        swimlane: lane ? 'vertical' : undefined, merges: lane ? { '0,0': [1, 3] } : undefined,
        tableTitle: '完整标题', text: '表头\t\t\n甲\t乙\t丙\n丁\t戊\t己', cellStyles: {
          '1,0': { fill: '#00ff00' }, '1,2': { fill: '#ff0000' }, '2,0': { fill: '#ff0000' }, '2,2': { fill: '#0000ff' },
        } },
      { id: 'inside', type: 'text', shape: 'rect', text: '内部图形', x: 110, y: 45, width: 80, height: 30 },
    ], edges: [] })
    const first = page.locator('[data-cell="1,0"]')
    await first.click()
    await first.click()
    if (!lane) await page.locator('[data-cell="2,2"]').click({ modifiers: ['Control'] })
    await expect(page.locator('[data-cell][data-active]')).toHaveCount(lane ? 1 : 2)
    if (lane) await checkSelectedOutput(page, [328, 208], '甲')
    else await checkSelectedOutput(page, [528, 288], '甲己', ['0,255,0', '255,255,255', '255,255,255', '0,0,255'])
  })
}

test('Ctrl 穿透组合后导出与图片复制都只保留选中的成员', async ({ page, isMobile }) => {
  test.skip(isMobile, '桌面修饰键')
  await openBoard(page, { spaceBoard: 1, nodes: ['甲', '乙'].map((text, i) => ({
    id: 'item' + i, type: 'text', shape: 'rect', text, group: 'pair', x: i * 200, y: 0, width: 120, height: 80,
  })), edges: [{ id: 'line', fromNode: 'item0', toNode: 'item1', label: '连线' }] })
  await page.locator('[data-node=item0]').click({ modifiers: ['Control'] })
  await checkSelectedOutput(page, [368, 288], '甲')
})

test('导图插图单独选中后仅导出图片，保留图片尺寸并排除主题', async ({ page }) => {
  const png = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 100
    canvas.height = 60
    canvas.getContext('2d')!.fillRect(0, 0, 100, 60)
    return canvas.toDataURL().split(',')[1]
  })
  await writeFile(join(dir, '附件', '单图.png'), Buffer.from(png, 'base64'))
  await openBoard(page, { spaceBoard: 1, edges: [], nodes: [
    { id: 'root', type: 'text', shape: 'mind', text: '主题', x: 0, y: 0, width: 220, height: 180,
      mindMedia: { kind: 'image', file: project + '/附件/单图.png', width: 100, height: 60 } },
  ] })
  await page.locator('[data-mind-media=image]').click()
  await checkSelectedOutput(page, [328, 248], '')
})

test('右击导图内的图片剪切，只移除图片引用，原主题和附件仍保留',async({page,isMobile})=>{
  test.skip(isMobile,'桌面右键')
  const png = Buffer.from(await page.evaluate(() => document.createElement('canvas').toDataURL().split(',')[1]), 'base64')
  await writeFile(join(dir,'附件','右键.png'),png)
  await openBoard(page,{spaceBoard:1,edges:[],nodes:[
    {id:'root',type:'text',shape:'mind',text:'保留主题',x:0,y:0,width:244,height:190,
      mindMedia:{kind:'image',file:project+'/附件/右键.png',width:120,height:80}},
  ]})
  const item = page.locator('[data-mind-media=image]')
  await item.click({timeout:1600})
  await item.click({button:'right'})
  const menu = page.getByRole('menu',{name:'画板菜单'})
  await expect(menu.getByRole('button',{name:'添加子节点'})).toHaveCount(0,{timeout:1000})
  await btn(page,'剪切').click()
  await expect(item).toHaveCount(0)
  await expect(page.locator('[data-node=root]')).toContainText('保留主题')
  await page.keyboard.press('Control+s')
  await expect(btn(page,'保存画板')).toHaveCount(0)
  expect(await readFile(join(dir,'附件','右键.png'))).toEqual(png)
})
