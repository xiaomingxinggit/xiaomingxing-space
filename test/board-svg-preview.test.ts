import { describe, expect, it } from 'vitest'
import { rasterizeSvg } from '../src/canvas/svgPreview'

describe('静态 SVG 解码前检查', () => {
  it('取消时保留 AbortError，异步读取结束后也检查取消信号', async () => {
    const source = new Blob(['<svg width="10" height="10"/>'])
    const controller = new AbortController()
    const pending = rasterizeSvg(source, controller.signal)
    controller.abort()
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' })
    await expect(rasterizeSvg(source, controller.signal)).rejects.toMatchObject({ name: 'AbortError' })
  })

  it('按实际字节限制体积，拒绝空文件和损坏的 UTF-8', async () => {
    for (const source of [
      new Blob(), new Blob(['图'.repeat(800_000)]), new Blob(['<svg>', new Uint8Array([0xff]), '</svg>']),
    ]) await expect(rasterizeSvg(source)).rejects.toThrow(/SVG/)
  })

  it.each([
    '<!DOCTYPE svg [<!ENTITY label "text">]><svg><text>&label;</text></svg>',
    '<?xml-stylesheet type="text/css" href="https://example.invalid/x.css"?><svg/>',
    '<svg><?process data?></svg>',
    '<svg>' + '<path/>'.repeat(20_000) + '</svg>',
  ])('在 XML 解析之前拒绝实体、处理指令和过多标签 %#', async source => {
    await expect(rasterizeSvg(new Blob([source]))).rejects.toThrow(/SVG/)
  })
})
