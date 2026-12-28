import { describe, expect, it } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { iconMedia, independentMedia, resizedMedia, resizedImage } from '../src/canvas/mindMedia'
import { materialByKey, materialCategories, materialGroups } from '../src/canvas/materialCatalog'
import { BoardArt } from '../src/canvas/BoardArt'
import { descriptionArea, mediaArea, nodePath, textArea } from '../src/canvas/drawing'
import { reflowMind, seedMind, syncMindPeers, mindShapePatch } from '../src/canvas/mindLayout'
import { shapePath } from '../src/canvas/shapes'
import type { CanvasNode } from '../shared/board-types'
import { readCanvas } from '../shared/canvas-format'

const home = '03_Projects/海岛/项目主页.md'
const photo = { kind: 'image', file: '03_Projects/海岛/附件/五月/沙滩.png', width: 180, height: 120 } as const
const icon = { kind: 'icon', symbol: '📌', size: 28, position: 'left' } as const
const base: CanvasNode = { id: 'root', type: 'text', shape: 'mind', text: '海岛', x: 22, y: 33, width: 210, height: 200, layout: 'mind-right' }
const diagram = (patch: object) => ({ spaceBoard: 1, nodes: [{ ...base, ...patch }], edges: [] })
describe('导图节点的形状和插图', () => {
  it('左侧图标、底部图片与描述各自保留完整区域，使用本地附件及打印位图', () => {
    for (const media of [photo, icon, { ...icon, position: 'bottom' } as const]) {
      const doc = reflowMind({ spaceBoard: 1, nodes: [{ ...base, mindMedia: media, description: '自驾游' }], edges: [] })
      const [n] = doc.nodes
      const image = mediaArea(n), title = textArea(n), caption = descriptionArea(n)
      expect(image.width).toBe(media.kind === 'image' ? 180 : 28)
      expect(image.height).toBe(media.kind === 'image' ? 120 : 28)
      if (media.kind === 'icon' && media.position === 'left') {
        expect(image.x + image.width).toBeLessThan(Math.min(title.x, caption.x))
        expect(image.y + image.height / 2).toBe(n.height / 2)
      } else {
        expect(image.y).toBeGreaterThanOrEqual(Math.max(title.y + title.height, caption.y + caption.height))
      }
      const assets = new Map([[photo.file, { id: 'local', path: photo.file, size: 1, mtime: 0 }]])
      const html = renderToStaticMarkup(createElement(BoardArt, { doc, assets, selection: [] }))
      expect(html).toContain(media.kind === 'icon' ? icon.symbol : '/api/vault?asset=local')
      if (media.kind === 'image') {
        const out = renderToStaticMarkup(createElement(BoardArt, { doc, assets, selection: [],
          printImages: new Map([['root', createElement('canvas', { id: 'local-print' })]]) }))
        expect(out).toContain('local-print')
        expect(out).not.toContain('/api/vault')
      }
    }
  })

  it('单独复制节点图标会得到同一素材，保留原色或分类配色、缩放和翻转', () => {
    for (const [symbol, material, text, color, expectedColor] of [
      ['iconpark:add-user', 'iconpark:add-user', '添加用户', undefined, '#4E83FD'],
      ['iconpark:aiming', 'iconpark:aiming', '瞄准', '#1F2329', '#1F2329'],
      ['avatar:01', 'avatar:01', '晴蓝丸子头', undefined, undefined],
      ['优先级 3', 'marker:优先级 3', '优先级 3', undefined, undefined],
      ['🚀', 'emoji:🚀', '🚀', undefined, undefined],
    ] as const) {
      const mindMedia = { ...icon, symbol, size: 53, flipY: true, color }
      const copy = independentMedia({ ...base, mindMedia }, 'copy')!
      expect(copy).toMatchObject({ id: 'copy', type: 'text', shape: 'emoji', material, text, width: 53, height: 53, flipY: true })
      expect(copy.color).toBe(expectedColor)
      expect(copy.mindMedia).toBeUndefined()
      expect(readCanvas({ spaceBoard: 1, nodes: [copy], edges: [] }, home).nodes[0]).toEqual(copy)
    }
  })

  it('更换素材只保留原图标的布局，切换到默认色、头像或旧标记时清除前一项的颜色', () => {
    const colored = materialGroups('aiming', '通用图标', true)[0].items[0]
    const layout = { kind: 'icon', size: 52, position: 'bottom', flipX: true, flipY: true } as const
    const current = iconMedia(colored, { ...layout, symbol: '📌' })
    expect(current).toEqual({ ...layout, symbol: 'iconpark:aiming', color: '#1F2329' })
    expect(readCanvas(diagram({ mindMedia: current }), home).nodes[0].mindMedia).toEqual(current)
    for (const [key, symbol] of [
      ['iconpark:aiming', 'iconpark:aiming'], ['avatar:01', 'avatar:01'], ['marker:进度 50%', '进度 50%'], ['emoji:🚀', '🚀'],
    ]) {
      const entry = materialByKey(key)!
      const result = iconMedia(entry, current)
      expect(result).toStrictEqual({ ...layout, symbol })
      expect(readCanvas(diagram({ mindMedia: result }), home).nodes[0].mindMedia).toEqual(result)
      expect(iconMedia(entry, photo)).toStrictEqual({ kind: 'icon', size: 20, position: 'left', symbol })
    }
    expect(current).toHaveProperty('color', '#1F2329')
    expect(materialByKey('iconpark:aiming#1F2329')).toBeUndefined()
  })

  it('每个可选分类的图标都能作为节点素材保存，读回后可还原相同素材与颜色', () => {
    for (const category of materialCategories) {
      for (const group of materialGroups('', category.name, true)) for (const item of group.items) {
        const doc = diagram({ mindMedia: iconMedia(item) })
        const [topic] = readCanvas(JSON.parse(JSON.stringify(doc)), home).nodes
        const copy = independentMedia(topic, 'copy')
        const text = item.key.startsWith('emoji:') ? item.key.slice(6) : item.name
        if (copy?.type !== 'text' || copy.material !== item.key || copy.color !== item.color || copy.text !== text) {
          throw new Error(category.name + ' / ' + item.key)
        }
      }
    }
  })

  it('同级样式需确认应用，仅影响同图同级外观，保留文案与媒体', () => {
    const doc = seedMind({ spaceBoard: 1, nodes: [base], edges: [] }, base)
    const a = doc.nodes[1]
    Object.assign(a, mindShapePatch(a, 'capsule'))
    const b = doc.nodes[2]
    b.mindMedia = icon
    b.description = '描述'
    doc.nodes.push({ ...base, id: 'other' })
    expect(a).toMatchObject({ stroke: 2, fill: 'transparent', mindShape: 'capsule' })
    expect(b.mindShape).toBeUndefined()
    const synced = syncMindPeers(doc, a.id)
    expect(synced.nodes[2]).toMatchObject({ mindShape: 'capsule', stroke: 2, mindMedia: icon, description: '描述' })
    expect(synced.nodes[1]).toMatchObject({ width: 84, height: 28 })
    expect(nodePath(synced.nodes[1])).toBe(shapePath('capsule', 84, 28))
    expect(synced.nodes[0].mindShape).toBeUndefined()
    expect(synced.nodes.at(-1)).toBe(doc.nodes.at(-1))
    expect(mindShapePatch({ ...base, fill: '#5281ee', ink: '#ffffff' }, 'text'))
      .toMatchObject({ fill: 'transparent', ink: undefined, stroke: 0 })
    b.locked = true
    expect(syncMindPeers(doc, a.id)).toBe(doc)
  })

  it('根主题图标占 20 像素，与四字标题相距 4 像素，按角点缩放且支持单独复制', () => {
    const node = { ...base, text: '沙滩摄影', size: 16, mindMedia: { ...icon, size: 20 } }
    const doc = reflowMind({ spaceBoard: 1, nodes: [node], edges: [] })
    expect(doc.nodes[0]).toMatchObject({ width: 128, height: 48 })
    const box = mediaArea(doc.nodes[0])
    expect(box).toEqual({ x: 20, y: 14, width: 20, height: 20 })
    expect(textArea(doc.nodes[0]).x).toBe(44)
    const grow = { ...node, mindMedia: { ...resizedMedia(node.mindMedia, 34), flipX: true } }
    const next = reflowMind({ ...doc, nodes: [grow] })
    expect(next.nodes[0]).toMatchObject({ width: 162, height: 78 })
    expect(readCanvas(next, home)).toEqual(next)
    expect(independentMedia(next.nodes[0])).toMatchObject({ shape: 'emoji', text: '📌', width: 54, height: 54, flipX: true })
    expect(resizedMedia(photo, 60)).toMatchObject({ width: 240, height: 160 })
    expect(resizedImage(1080, 1920)).toEqual({ width: 124, height: 220 })
    expect(resizedImage(4000, 1)).toEqual({ width: 220, height: 16 })
    expect(resizedMedia(icon, -300)).toMatchObject({ size: 16 })
    expect(resizedMedia(photo, 750)).toMatchObject({ width: 512, height: 341 })
    expect(resizedMedia(photo, -750)).toMatchObject({ width: 24, height: 16 })
    expect(independentMedia({ ...node, mindMedia: photo })).toMatchObject({ type: 'file', file: photo.file })
  })

  it('只接受导图上的三类形状、单个本地图标或项目附件图片', () => {
    for (const mindShape of ['round', 'capsule', 'text']) for (const mindMedia of [photo, icon, { ...icon, position: 'bottom' }]) {
      const doc = diagram({ mindShape, mindMedia })
      expect(readCanvas(JSON.parse(JSON.stringify(doc)), home)).toEqual(doc)
    }
    for (const node of [{ mindShape: 'rect' }, { mindShape: null }, { shape: 'rect', layout: undefined, mindMedia: photo },
      { shape: 'text', layout: undefined, mindShape: 'text' }, { mindMedia: null }, { mindMedia: { ...icon, flipY: 'false' } }, { mindMedia: { ...icon, symbol: '<script>' } },
      { mindMedia: { ...icon, position: 'right' } }, { mindMedia: { ...icon, href: 'https://x.invalid/' } },
      { mindMedia: { ...icon, size: 145 } }, { mindMedia: { ...photo, height: 0 } }, { mindMedia: { ...photo, width: 513 } },
      { mindMedia: { ...photo, file: '03_Projects/海岛/资料/沙滩.png' } }, { mindMedia: { ...photo, file: '03_Projects/海岛/附件/../沙滩.png' } },
      { mindMedia: { ...photo, file: '03_Projects/海岛/附件/a.svg' } }, { mindMedia: { ...photo, file: 'https://example.org/c.png' } }]) {
      expect(() => readCanvas(diagram(node), home)).toThrow()
    }
  })
})
