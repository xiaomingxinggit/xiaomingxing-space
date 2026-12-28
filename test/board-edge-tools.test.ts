import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test } from 'vitest'
import type { CanvasEdge } from '../shared/board-types'
import { EdgeFormat } from '../src/canvas/EdgeFormat'
import { EdgeLink, EdgeTextOptions } from '../src/canvas/EdgeText'
import { TextPalette } from '../src/canvas/TextOptions'

const edge: CanvasEdge = { id: 'ab', fromNode: 'a', toNode: 'b' }
const noop = () => {}
function toolbar(patch: Partial<CanvasEdge>, writing = false) {
  const html = renderToStaticMarkup(createElement(EdgeFormat, {
    edge: { ...edge, ...patch }, writing, bar: { current: null }, targetY: 110,
    run: noop, edit: noop, context: noop, changeEdge: noop, Colors: () => null,
  }))
  const names = Array.from(html.matchAll(/<button[^>]*aria-label="([^"]+)"/g), match => match[1])
  return { html, names }
}

test('开始输入连线说明就可设置文字样式，退出空白说明后收起，锁定时只允许解锁', () => {
  const basic = ['起点样式', '交换端点', '终点样式', '线条颜色', '连线样式']
  expect(toolbar({}).names).toEqual([...basic, '添加文字', '更多操作'])
  const writing = toolbar({}, true)
  expect(writing.names).toEqual([...basic, '沿线文字方向', '文字颜色', '字号', '文字样式', '更多操作'])
  expect(writing.html).toContain('>14<')
  expect(toolbar({ locked: true, label: '备注' }).names).toEqual(['解锁'])
})

test('选择已有说明保留文字方向、字号和文字与背景颜色', () => {
  const { html } = toolbar({ label: '分支', labelAlong: true, size: 23, ink: '#F54A45', fill: '#D7E5FF' })
  expect(html).toMatch(/<button[^>]+aria-label="沿线文字方向"[^>]+aria-pressed="true"/)
  expect(html).toContain('>23<')
  expect(html).toContain('color:#F54A45')
  expect(html).toContain('background-color:#D7E5FF')
})

test('重开说明时文字样式和链接可检查和移除，链接不会直接打开', () => {
  const href = 'https://example.com/plan'
  const options = renderToStaticMarkup(createElement(EdgeTextOptions, {
    edge: { ...edge, label: '下一步', underline: true, strike: true, href, align: 'right' }, patch: noop, link: noop,
  }))
  const selected = Array.from(options.matchAll(/<button[^>]+aria-label="([^"]+)"[^>]+aria-pressed="true"/g), m => m[1])
  expect(selected).toEqual(['删除线', '下划线', '编辑链接', '右对齐'])
  const link = renderToStaticMarkup(createElement(EdgeLink, { href, close: noop, save: noop }))
  expect(link).toContain('value="https://example.com/plan"')
  expect(link).toContain('aria-label="取消链接"')
  expect(link).not.toContain('<a ')
})

test('调色板识别从文件中读取的小写色值，透明底色与无背景色选项的状态相符', () => {
  const colors = (highlight?: string) => {
    const html = renderToStaticMarkup(createElement(TextPalette, { ink: '#f54a45', highlight, patch: noop }))
    return Array.from(html.matchAll(/<button[^>]+aria-label="([^"]+)"[^>]+aria-pressed="true"/g), m => m[1])
  }
  expect(colors('#d7e5ff')).toEqual(['红色', '浅蓝色背景'])
  expect(colors('transparent')).toEqual(['红色', '无背景'])
  expect(colors()).toEqual(['红色'])
})
