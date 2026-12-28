import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { TextNode } from '../src/canvas/boardModel'
import { RichText } from '../src/canvas/RichText'
import { measureRichText, paintRichText, textRegion } from '../src/canvas/richLayout'

const sample: TextNode = {
  id: 'a', type: 'text', shape: 'text', autoWidth: true, text: '早中晚',
  x: 50, y: 30, width: 140, height: 80, size: 10,
}
const render = (node: TextNode, editing = false) => renderToStaticMarkup(createElement(RichText, { node, editing }))
const contents = (html: string) => html.replace(/<[^>]+>/g, '')

// Node 没有 Canvas2D。用等宽字体记录实际输出的文字、颜色与位置。
function canvas() {
  const text: { value: string; x: number; y: number; ink: string; font: string }[] = []
  const rects: { x: number; width: number; ink: string }[] = []
  let measured = 0
  const ctx = {
    font: '', fillStyle: '',
    save() {}, restore() {}, beginPath() {}, rect() {}, clip() {}, translate() {}, rotate() {},
    measureText(value: string) {
      measured++
      const size = Number(this.font.match(/(\d+)px/)?.[1])
      return { width: Array.from(value.replaceAll('👨‍👩‍👧', '家')).length * size }
    },
    fillText(value: string, x: number, y: number) {
      text.push({ value, x, y, ink: this.fillStyle, font: this.font })
    },
    fillRect(x: number, _y: number, width: number) { rects.push({ x, width, ink: this.fillStyle }) },
  }
  return { ctx: ctx as unknown as CanvasRenderingContext2D, text, rects, count: () => measured }
}

describe('画板富文字阅读与离线导出', () => {
  it('旋转九十度后围绕文字安全区中心换宽高，始终给便签署名留出空间', () => {
    const node: TextNode = { ...sample, shape: 'sticky', signature: '作者' }
    expect(textRegion({ ...node, textAngle: 180 })).toEqual({ x: 10, y: 0, width: 120, height: 60 })
    for (const textAngle of [90, 270] as const) {
      expect(textRegion({ ...node, textAngle })).toEqual({ x: 40, y: -30, width: 60, height: 120 })
    }
  })

  it('按原文 UTF-16 位置标记跨行链接，阅读时保留列表，编辑时只保留正文和样式', () => {
    const node: TextNode = { ...sample, text: 'A🙂\r\n乙\n', list: 'number',
      runs: [{ from: 1, to: 6, href: 'https://example.org/a', italic: true }] }
    const read = render(node), edit = render(node, true)
    expect(contents(read)).toBe('1. A🙂\n2. 乙\n3. ')
    expect(read.match(/data-href="https:\/\/example.org\/a"[^>]*>[^<]+/g)?.map(s => s.split('>')[1])).toEqual(['🙂', '乙'])
    expect(read.match(/data-offset="\d+"/g)).toEqual(['data-offset="1"', 'data-offset="5"'])
    expect(read).not.toContain('<a ')
    expect(contents(edit)).toBe(node.text)
    expect(edit).not.toMatch(/data-href|data-offset/)
    for (const html of [read, edit]) {
      expect(html).toContain('text-decoration:underline')
      expect(html).toContain('font-style:italic')
    }
  })

  it('局部可取消全文粗斜体、删除线、下划线和高亮，不覆盖两侧样式', () => {
    const html = render({ ...sample, bold: true, italic: true, strike: true, underline: true, highlight: '#FFF2CA',
      runs: [{ from: 1, to: 2, size: 20, bold: false, italic: false, strike: false, underline: false,
        highlight: 'transparent', ink: '#EF4900' }] })
    const middle = html.match(/<span[^>]*>中<\/span>/)?.[0]
    for (const value of ['font-size:20px', 'font-weight:400', 'font-style:normal', 'color:#EF4900']) expect(middle).toContain(value)
    expect(middle).not.toMatch(/#FFF2CA|underline|line-through/)
    expect(html.match(/background-color:#FFF2CA/g)).toHaveLength(2)
    expect(html.match(/text-decoration:underline line-through/g)).toHaveLength(2)
  })

  it('不把不安全链接变成可点击内容，正文按普通字符转义', () => {
    for (const href of ['javascript:alert(1)', 'https://user:pass@site.org', 'file:///local', 'data:text/plain,a']) {
      const html = render({ ...sample, text: '<img>', runs: [{ from: 0, to: 5, href }] })
      expect(html).not.toMatch(/data-href|<img|<a /)
      expect(contents(html)).toBe('&lt;img&gt;')
    }
  })

  it('按每行最大字号测量，保留空行，宽度到上限后自动换行', () => {
    const { ctx } = canvas()
    const node = { ...sample, text: '甲乙丙\n\n丁', runs: [{ from: 1, to: 2, size: 30 }] }
    expect(measureRichText(ctx, node, 100)).toEqual({ width: 50, height: 70 })
    expect(measureRichText(ctx, node, 35)).toEqual({ width: 35, height: 98 })
    expect(measureRichText(ctx, { ...sample, text: '', list: 'bullet' }, 100)).toEqual({ width: 0, height: 14 })
    expect(measureRichText(ctx, { ...sample, text: 'A\n', list: 'quote' }, 100)).toEqual({ width: 30, height: 28 })
  })

  it('优先在空格后换行，只有单词本身超过文字区域时才拆分', () => {
    const { ctx, text } = canvas()
    const node = { ...sample, text: 'one two six', width: 60 }
    expect(measureRichText(ctx, node, node.width)).toEqual({ width: 60, height: 42 })
    paintRichText(ctx, node)
    expect(text.map(t => t.value.trim())).toEqual(['one', 'two', 'six'])
    expect(measureRichText(ctx, { ...node, text: 'abcdefghijkl' }, node.width)).toEqual({ width: 60, height: 28 })
  })

  it('窄框中长词另起一行，带连字符的词可在连字符后换行，样式边界不触发换行', () => {
    const { ctx, text } = canvas()
    expect.soft(measureRichText(ctx, { ...sample, text: 'aa testing' }, 50)).toEqual({ width: 50, height: 42 })
    paintRichText(ctx, { ...sample, text: 'word-test x', width: 80, runs: [{ from: 0, to: 1, bold: true }] })
    const rows = new Set(text.map(t => t.y))
    expect(Array.from(rows, y => text.filter(t => t.y === y).map(t => t.value).join(''))).toEqual(['word-', 'test x'])
  })

  it('中文句号与逗号不落在行首，左引号不单独留在行尾', () => {
    const { ctx, text } = canvas()
    const node = { ...sample, text: '今天天气，真好。', width: 40 }
    expect.soft(measureRichText(ctx, node, node.width)).toEqual({ width: 40, height: 42 })
    paintRichText(ctx, { ...sample, text: '说：“一二三四。”', width: 30 })
    expect(text.map(t => t.value)).toEqual(['说：', '“一二', '三', '四。”'])
  })

  it('清空设有全文样式的编辑框后，保留空元素占位提示', () => {
    expect(render({ ...sample, text: '', highlight: '#FFF2CA', underline: true }, true)).toBe('')
  })

  it('长段落编辑按格式区间生成节点，避免每个换行都要复制一个节点', () => {
    const text = '甲\r\n乙\n'.repeat(500)
    const node = { ...sample, text, runs: [{ from: 0, to: text.length, bold: true }] }
    for (const editing of [false, true]) {
      const html = render(node, editing)
      expect(html.match(/<span/g)).toHaveLength(1)
      expect(contents(html)).toBe(text)
    }
  })

  it('长文本达到节点高度上限后停止排版，重复字素复用测量结果', () => {
    const { ctx, count } = canvas()
    const node = { ...sample, text: '好'.repeat(100_000) }
    expect(measureRichText(ctx, node, 30)).toEqual({ width: 30, height: 10_000 })
    expect(count()).toBeLessThan(50)
  })

  it('PNG 按原文顺序绘制整组表情，用局部字号、链接色及装饰，去除指定范围的背景', () => {
    const { ctx, text, rects } = canvas()
    const node: TextNode = { ...sample, text: 'A👨‍👩‍👧乙', width: 30, highlight: '#FFF2CA', ink: '#CA0000',
      runs: [{ from: 1, to: 9, bold: true, size: 20, highlight: 'transparent', href: 'https://example.org' }] }
    paintRichText(ctx, node)
    expect(text.map(t => t.value)).toEqual(['A', '👨‍👩‍👧', '乙'])
    expect(text[1].font).toContain('700 20px')
    expect(text[1].ink).toBe('#3370FF')
    expect(text[1].x - text[0].x).toBe(10)
    expect(text[2].y).toBeGreaterThan(text[1].y)
    expect(text[2].ink).toBe('#CA0000')
    expect(rects.filter(r => r.ink === '#FFF2CA').map(r => r.width)).toEqual([10, 10])
    expect(rects).toContainEqual({ ink: '#3370FF', x: text[1].x, width: 20 })
  })
})
