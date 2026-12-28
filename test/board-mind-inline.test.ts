import { describe, expect, it } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import type { CanvasDocument, MindMedia } from '../shared/board-types'
import { readCanvas } from '../shared/canvas-format'
import { BoardArt } from '../src/canvas/BoardArt'
import { applyEditing, editingFor } from '../src/canvas/BoardEditor'
import { formatEditing, selectedTextStyle } from '../src/canvas/editingStyle'
import { textLink } from '../src/canvas/TextLink'
import { descriptionArea, mediaArea, textArea } from '../src/canvas/drawing'
import { textRegion } from '../src/canvas/richLayout'
import { reflowMind } from '../src/canvas/mindLayout'

const home = '03_Projects/旅行/项目主页.md'
const base = { id: 'root', type: 'text', shape: 'mind', text: '主题', x: 20, y: 50, width: 104, height: 48,
  size: 16, bold: true, color: '#5281ee', fill: '#5281ee', layout: 'mind-right' } as const
const board = (patch: object = {}): CanvasDocument => ({ spaceBoard: 1, nodes: [{ ...base, ...patch }], edges: [] })
const html = (doc: CanvasDocument) => renderToStaticMarkup(createElement(BoardArt, { doc, assets: new Map(), selection: [] }))

describe('思维导图整段编辑', () => {
  it('从同一个输入区读取和修改两段，保留原有节点的结构和较长描述', () => {
    const doc = board({ description: '说明' })
    const editor = editingFor(doc, 'root')
    expect(editor.value).toBe('主题\n说明')
    const description = '拍摄路线\n' + '早市\n'.repeat(5) + '码头'
    const next = applyEditing({ ...editor, value: '主题\n' + description }, doc)
    const node = next.nodes[0]
    expect(node).toMatchObject({ text: '主题', description, x: 20, y: 50 })
    expect(node.height).toBeGreaterThanOrEqual(210)
    expect(descriptionArea(node).height).toBeGreaterThan(140)
    expect(readCanvas(JSON.parse(JSON.stringify(next)), home)).toEqual(next)
    const merged = applyEditing({ ...editingFor(next, 'root'), value: '主题说明' }, next)
    expect(merged.nodes[0].description).toBeUndefined()
    expect(merged.nodes[0]).toMatchObject({ text: '主题说明', height: 48 })
  })

  it('描述空行也有竖线，行高、左图标垂直居中与底部媒体均保留文字空间', () => {
    const [empty] = reflowMind(board({ description: '' })).nodes
    expect(empty.height).toBe(78)
    expect(html(board({ description: '' }))).toContain('wb-description-text')
    const [topic] = reflowMind(board({ description: '集合地点\n出发时间',
      mindMedia: { kind: 'icon', symbol: '优先级 1', size: 20, position: 'left' } })).nodes
    expect(topic.height).toBe(102)
    expect(mediaArea(topic)).toMatchObject({ x: 20, y: 41, width: 20, height: 20 })
    expect(textArea(topic).x).toBe(44)
    expect(descriptionArea(topic).x).toBe(54)
    expect(descriptionArea(topic).width).toBeGreaterThanOrEqual(64)
    const below = reflowMind(board({ description: '集合地点\n出发时间',
      mindMedia: { kind: 'image', file: '03_Projects/旅行/附件/路线.png', width: 190, height: 108 } })).nodes[0]
    const box = descriptionArea(below)
    expect(box.y + box.height).toBeLessThanOrEqual(mediaArea(below).y)
  })

  it.each([90, 270] as const)('导图文字转 %s 度后，标题和描述不会被左侧图标或下方配图遮挡', textAngle => {
    for (const mindMedia of [undefined, { kind: 'icon', symbol: '优先级 1', size: 20, position: 'left' },
      { kind: 'image', file: '03_Projects/旅行/附件/路线.png', width: 120, height: 90 }]) {
      const node = reflowMind(board({ text: '甲', description: '乙', textAngle, mindMedia })).nodes[0]
      const region = textRegion(node)
      expect(descriptionArea(node, undefined, region).height).toBe(24)
      expect(region.height).toBeGreaterThanOrEqual(54)
      expect(region.width).toBeGreaterThanOrEqual(26)
    }
  })

  it('从旧文件读取 CRLF 时，点击相邻链接能定位到对应文字', () => {
    const doc = board({ text: '甲\r\n乙', description: '丙丁\r\n戊己',
      descriptionRuns: [{ from: 0, to: 1, href: 'https://a.test/' }, { from: 1, to: 2, href: 'https://b.test/' },
        { from: 4, to: 5, href: 'https://c.test/' }, { from: 5, to: 6, href: 'https://d.test/' }] })
    const offsets = [...html(doc).matchAll(/data-offset="(\d+)"/g)].map(match => Number(match[1]))
    expect(offsets.map(from => textLink(doc.nodes[0], { from, to: from })?.href)).toEqual(
      ['https://a.test/', 'https://b.test/', 'https://c.test/', 'https://d.test/'])
  })

  it('跨行局部格式、链接和命中偏移在读写和打印时一致', () => {
    const doc = board({ description: '镜头清单' })
    const first = formatEditing(doc, doc.nodes[0], { from: 1, to: 4 }, { underline: true })
    const next = formatEditing(first, first.nodes[0], { from: 5, to: 7 }, { href: 'https://example.org', italic: true })
    const [node] = next.nodes
    expect(node.runs).toEqual([{ from: 1, to: 2, underline: true }])
    expect(node.descriptionRuns).toEqual([{ from: 0, to: 1, underline: true },
      { from: 2, to: 4, href: 'https://example.org', italic: true }])
    expect(textLink(node, { from: 5, to: 5 })).toMatchObject({ href: 'https://example.org', range: { from: 5, to: 7 } })
    expect(selectedTextStyle(node, { from: 5, to: 6 })).toMatchObject({ italic: true })
    expect(html(next)).toContain('data-offset="5"')
    expect(readCanvas(next, home)).toEqual(next)
  })
})

describe('导图素材的读写和矢量输出', () => {
  const icon: MindMedia = { kind: 'icon', size: 24, position: 'left', symbol: 'iconpark:add-user' }
  it('保留素材原色，头像无需网络或单独文件', () => {
    const doc = board({ mindMedia: { ...icon, color: '#32A249' } })
    expect(readCanvas(doc, home)).toEqual(doc)
    expect(html(doc)).toContain('iconpark.svg#add-user')
    expect(html(doc)).toContain('#32A249')
    const avatar = board({ mindMedia: { ...icon, symbol: 'avatar:01' } })
    expect(readCanvas(avatar, home)).toEqual(avatar)
    expect(html(avatar)).toContain('viewBox="0 0 48 48"')
    expect(html(avatar)).not.toMatch(/<image|<use|>avatar:01</)
  })

  it('不允许将外部引用、错误的颜色或其他图元写成节点图标', () => {
    for (const patch of [{ color: 'url(https://example.org)' }, { symbol: 'avatar:01', color: '#112233' },
      { symbol: 'iconpark:missing-key' }, { symbol: 'avatar:33' }, { symbol: 'emoji:🚀' }, { source: '/x.png' },
      { symbol: ['iconpark:add-user'] }, { symbol: 'https://example.org/1.svg' }, { symbol: null }]) {
      expect(() => readCanvas(board({ mindMedia: { ...icon, ...patch } }), home)).toThrow()
    }
  })
})
