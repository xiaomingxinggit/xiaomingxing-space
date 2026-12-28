import { resolveObjectURL } from 'node:buffer'
import { readFileSync } from 'node:fs'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import type { CanvasNode } from '../shared/board-types'
import { iconParkIndex } from '../shared/board-materials'
import { BoardArt } from '../src/canvas/BoardArt'
import { waitForPrintIcons } from '../src/canvas/boardPrint'
import { exportBoard } from '../src/canvas/exportBoard'
import { Marker } from '../src/canvas/LocalMarkers'
import { iconParkSprite, materialBox } from '../src/canvas/materialRaster'

function renderNode(material?: string, text = '添加用户', color?: string, printing = false) {
  const node: CanvasNode = { type: 'text', shape: 'emoji', id: 'n', x: 12, y: 36, width: 90, height: 60,
    angle: 30, opacity: .6, material, text, color }
  return renderToStaticMarkup(createElement(BoardArt, {
    doc: { spaceBoard: 1, edges: [], nodes: [node] }, assets: new Map(), selection: [],
    printImages: printing ? new Map() : undefined,
  }))
}

describe('画板与打印中的素材', () => {
  it('保留图元旋转和透明度，只绘制居中的本地矢量图标，名称只作无障碍标签', () => {
    const node = renderNode('iconpark:add-user', '添加用户', '#13aBB9')
    expect(node).toContain('opacity:0.6')
    expect(node).toContain('rotate(30deg)')
    expect(node).toMatch(/<svg[^>]*viewBox="0 0 48 48"/)
    expect(node).toContain('width="100%" height="100%"')
    expect(node).toContain('aria-label="添加用户"')
    expect(node).toContain('#13aBB9')
    expect(node).toMatch(/<use[^>]*href="[^"]*iconpark\.svg#add-user"/)
    expect(node).not.toMatch(/wb-vector|wb-node-text|>添加用户</)
    expect(renderNode('iconpark:add-user', '添加用户', '#13aBB9', true)).toBe(node)
  })

  it('图标拒绝非六位色值和外部地址，未知素材仅保留纯文本回退', () => {
    for (const color of [undefined, '#FFF', '#12345678', 'url(https://example.org)']) {
      const node = renderNode('iconpark:add-user', '<image href="x"/>', color)
      expect(node).toContain('#4E83FD')
      expect(node).not.toMatch(/<image|example\.org/)
    }
    for (const key of ['iconpark:add-user#x', 'iconpark:missing', 'https://example.org']) {
      const node = renderNode(key, '<image href="x"/>')
      expect(node).not.toMatch(/<use|<image|example\.org/)
      expect(node).toContain('&lt;image')
    }
  })

  it('标记与表情直接使用素材键中的符号，兼容旧项目标记和自定义表情文字', () => {
    for (const [key, symbol] of [['marker:优先级 1', '优先级 1'], ['emoji:🚀', '🚀']]) {
      const marker = renderToStaticMarkup(createElement(Marker, { symbol }))
      expect(renderNode(key, '其他文字')).toContain(marker)
      expect(renderNode(key, '其他文字', undefined, true)).toContain(marker)
      if (key.startsWith('marker:')) expect(renderNode(undefined, symbol)).toContain(marker)
    }
    expect(renderNode(undefined, '自定义🚀')).toContain('自定义🚀')
  })

  it('按编号绘制头像原本的多色图层和圆头线条，忽略图标调色', () => {
    const portrait = renderNode('avatar:01', '丸子头', '#123456')
    expect(portrait).toContain('viewBox="0 0 48 48"')
    expect(portrait).toContain('stroke-linecap="round"')
    expect(portrait).toContain('stroke-linejoin="round"')
    expect(portrait).toMatch(/<path[^>]*fill="none"[^>]*stroke="#[A-F0-9]{6}"[^>]*stroke-width=/)
    expect(new Set(portrait.match(/fill="#[A-F0-9]{6}"/g)).size).toBeGreaterThan(4)
    expect(portrait).not.toMatch(/<text|<use|#123456|wb-vector/)
    expect(renderNode('avatar:02', '丸子头')).not.toBe(portrait)
    expect(renderNode('avatar:01', '丸子头', undefined, true)).toBe(portrait)
  })

  it('首次打印等待图集完成绘制，完成或取消都退出隐藏测量状态', async () => {
    let visible = false, active = true
    const sheet = {
      dataset: {}, querySelector: () => ({ getBBox: () => ({ width: visible ? 24 : 0, height: 0 }) }),
    } as unknown as HTMLElement
    const pending = waitForPrintIcons(sheet, () => active)
    expect(sheet.dataset).toHaveProperty('measuring')
    visible = true
    await pending
    expect(sheet.dataset).not.toHaveProperty('measuring')
    visible = false
    const cancelled = waitForPrintIcons(sheet, () => active)
    active = false
    await cancelled
    expect(sheet.dataset).not.toHaveProperty('measuring')
  })
})

describe('素材 PNG 绘制', () => {
  it('居中保留短边的精确尺寸，不提前舍入布局坐标', () => {
    expect(materialBox(120, 40)).toEqual({ x: 40, y: 0, size: 40 })
    expect(materialBox(26.5, 49)).toEqual({ x: 0, y: 11.25, size: 26.5 })
  })

  it('每个图标可独立提取为 SVG，保留内部蒙版和裁剪定义，拒绝外部引用与非法颜色', () => {
    const sheet = readFileSync(new URL('../src/canvas/art/iconpark.svg', import.meta.url), 'utf8')
    const svg = iconParkSprite(sheet)
    expect(iconParkIndex.filter(([id]) => {
      const result = svg('iconpark:' + id, undefined, 48)
      return !result || [...result.matchAll(/url\(#([^)]+)\)/g)].some(([, ref]) => !result.includes('id="' + ref + '"'))
    })).toEqual([])
    const icon = svg('iconpark:add-user', '#123abc', 95.5)
    expect(icon).toContain('width="96" height="96"')
    expect(icon).toContain('color="#123abc"')
    expect(icon).toContain('stroke="currentColor"')
    expect(icon).toContain('<circle cx="24" cy="12" r="8"')
    expect(icon).not.toMatch(/<use|<symbol|href=|mask-afro-pick/)
    const clipped = svg('iconpark:afro-pick', '"><image href="x"/>', 120)
    expect(clipped).toContain('color="#4E83FD"')
    expect(clipped).not.toMatch(/<image|href=/)
    expect(clipped).toContain('clip-path="url(#mask-afro-pick)"')
    expect(clipped).toContain('<clipPath id="mask-afro-pick">')
    for (const key of ['iconpark:add-user#"bad', 'avatar:01', 'emoji:🚀', 'add-user', 'https://example.org']) {
      expect(svg(key, undefined, 48)).toBeUndefined()
    }
  })

  it('PNG 导出直接绘制头像、标记和表情，同一图集只读取一次，绘制后释放图标', async () => {
    const keys = ['avatar:01', 'marker:优先级 1', 'emoji:🚀', 'iconpark:add-user', 'iconpark:add-user',
      'iconpark:add-user#missing', ['iconpark:add-user'] as unknown as string]
    const nodes: CanvasNode[] = keys.map((material, i) => ({
      id: String(i), type: 'text', shape: 'emoji', x: i * 100, y: 0, width: 90, height: 60,
      text: '', material, color: i === 3 ? '#AA3377' : undefined,
    }))
    const urls: string[] = [], images: string[] = [], glyphs: string[] = [], fills: string[] = []
    let decodeError = false
    class Image {
      src = ''
      data = ''
      async decode() {
        urls.push(this.src)
        if (decodeError) throw new Error('解码失败')
        this.data = await resolveObjectURL(this.src)!.text()
      }
      removeAttribute() { this.src = '' }
    }
    const ctx = {
      save() {}, restore() {}, scale() {}, translate() {}, setLineDash() {},
      fillStyle: '', fill() { fills.push(this.fillStyle) }, stroke() {},
      fillText(text: string) { glyphs.push(text) },
      drawImage(image: Image) { images.push(image.data) },
    }
    const sheet = readFileSync(new URL('../src/canvas/art/iconpark.svg', import.meta.url), 'utf8')
    const reads: string[] = []
    try {
      vi.stubGlobal('fetch', async (path: string) => { reads.push(path); return new Response(sheet) })
      vi.stubGlobal('Image', Image)
      vi.stubGlobal('Path2D', class {})
      vi.stubGlobal('document', { createElement: () => ({
        getContext: () => ctx, toBlob: (done: (blob: Blob) => void) => done(new Blob()),
      }) })
      await exportBoard({ spaceBoard: 1, edges: [], nodes }, [], { transparent: true })
      expect(new Set(fills).size).toBeGreaterThan(4)
      expect(fills.at(-1)).toBe('#FF8800')
      expect(glyphs).toEqual(['🚀'])
      expect(reads).toEqual([expect.stringMatching(/iconpark\.svg$/)])
      expect(images).toEqual([expect.stringContaining('#AA3377'), expect.stringContaining('#4E83FD')])
      expect(images[0]).toContain('width="120" height="120"')
      expect(urls.map(url => resolveObjectURL(url))).toEqual([undefined, undefined])
      decodeError = true
      await expect(exportBoard({ spaceBoard: 1, edges: [], nodes: [nodes[3]] }, [], { transparent: true })).rejects.toThrow()
      expect(urls).toHaveLength(3)
      expect(resolveObjectURL(urls[2])).toBeUndefined()
    } finally {
      vi.unstubAllGlobals()
    }
  })
})
