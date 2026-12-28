import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { CanvasDocument, CanvasNode } from '../shared/board-types'
import { BoardArt } from '../src/canvas/BoardArt'
import { pngLayout } from '../src/canvas/exportBoard'
import { frameTitle, frameTitleBox } from '../src/canvas/frame'
import { FrameTitleEditor } from '../src/canvas/FrameTitle'
import { templates } from '../src/canvas/templateCatalog'
import { presetNode } from '../src/canvas/boardGesture'
import { applyEditing, editingFor } from '../src/canvas/BoardEditor'
import { nodePath, nodeStyle } from '../src/canvas/drawing'
import { readCanvas } from '../shared/canvas-format'

const frame = { id: 'frame', type: 'text', shape: 'frame', text: '分区', x: 1050, y: 280, width: 390, height: 265 } as const
const section = { ...frame, squareCorners: false, fill: '#F5F6F7', color: '#BBBFC4', stroke: 1, size: 14 }
const board = (node: CanvasNode): CanvasDocument => ({ spaceBoard: 1, nodes: [node], edges: [] })
const render = (node: CanvasNode) => renderToStaticMarkup(createElement(BoardArt, {
  doc: board(node), selection: [node.id], assets: new Map(),
}))

describe('分区标题', () => {
  it('新建分区写入明确的圆角标记与样式，清空标题后保存仍可按默认名称查找', () => {
    const created = presetNode({ tool: 'frame' }, { x: 100, y: 100 })!
    expect(created).toMatchObject({ text: '分区', squareCorners: false })
    const doc = board({ ...created, text: '旧方案' })
    const renamed = applyEditing({ ...editingFor(doc, created.id), value: '  ' }, doc)
    const restored = readCanvas(JSON.parse(JSON.stringify(renamed)), '项目/绘图/项目主页.md').nodes[0]
    expect(restored).toMatchObject({ text: '分区', squareCorners: false })
    expect(nodeStyle(restored)).toMatchObject({ fill: '#F5F6F7', color: '#BBBFC4', stroke: 1, dash: 'solid', radius: 4 })
    expect(nodePath(restored)).toContain('A4 4')
  })

  it('把可双击的标题放在分区左上角外侧，框内不再重复绘制标题', () => {
    const html = render(section)
    const label = html.match(/<span[^>]+data-frame-title[^>]*>分区<\/span>/)?.[0]
    expect(label).toBeTruthy()
    expect(label).toContain('top:-29px')
    expect(label).toContain('width:36px')
    expect(label).toContain('height:21px')
    expect(html.match(/分区<\//g)).toHaveLength(1)
  })

  it('PNG 导出在标题上方也保留 32 像素边距，窄分区按标题的实际宽度扩展', () => {
    expect(pngLayout(board(section), { scale: 1 })).toMatchObject({ x: 1018, y: 219, width: 454, height: 358 })
    expect(pngLayout(board({ ...section, width: 10 }), { scale: 2 })).toMatchObject({
      x: 1018, y: 219, width: 200, height: 716,
    })
  })

  it('旧模板、代码图分组和直角泳道仍使用原有的框内标题及导出尺寸', () => {
    for (const node of [
      { ...frame, text: '优势', fill: '#EAFAEF', stroke: 0, size: 20 },
      { ...frame, text: '会员系统', fill: 'transparent', color: '#AAB9D0', size: 16 },
      { ...frame, text: '泳道', squareCorners: true },
      { ...frame, text: '' },
    ]) {
      const html = render(node)
      expect(html).not.toContain('data-frame-title')
      expect(html).toContain('>' + node.text + '</span>')
      expect(pngLayout(board(node), { scale: 1 })).toMatchObject({ x: 1018, y: 248, width: 454, height: 329 })
    }
    for (const template of templates) {
      const sample = template.create({ x: 0, y: 0 })
      for (const node of sample.nodes.filter(n => n.shape === 'frame')) {
        expect(render(node), template.title).not.toContain('data-frame-title')
      }
    }
  })

  it('旧文件中的旋转和翻转容器保留框内标题，按旋转后边界导出', () => {
    const rotated = { ...section, angle: 90 }
    expect(pngLayout(board(rotated), { scale: 1 })).toMatchObject({ x: 1080.5, y: 185.5, width: 329, height: 454 })
    expect(render(rotated)).not.toContain('data-frame-title')
    expect(render({ ...section, flipY: true })).not.toContain('data-frame-title')
  })

  it('普通分区改描边后仍能原位重命名，标题为空时显示默认名称', () => {
    expect(render({ ...frame, stroke: 2, dash: 'dotted' })).toContain('data-frame-title')
    expect(render({ ...frame, stroke: 0 })).toContain('data-frame-title')
    expect(render({ ...section, stroke: 0, text: '   ' })).toMatch(/data-frame-title[^>]*>分区<\/span>/)
  })

  it('标题按字素省略，重命名仍能读到完整名称，编辑框跟随平移和缩放', () => {
    const text = '星'.repeat(14) + '👩‍🚀' + '光'.repeat(6)
    const node = { ...section, width: 80, text }
    expect(frameTitle(node).text).toEqual('星'.repeat(14) + '👩‍🚀…')
    expect(frameTitleBox(node)).toEqual({ x: 1050, y: 251, width: 232, height: 21 })
    const html = renderToStaticMarkup(createElement(FrameTitleEditor, {
      node, view: { x: 110, y: 44, zoom: 0.5 }, state: { original: board(node), id: node.id, value: text },
      update() {}, finish() {}, cancel() {}, save() {},
    }))
    expect(html).toMatch(/^<input[^>]+aria-label="重命名标题"/)
    expect(html).toContain('value="' + text + '"')
    expect(html).toContain('left:635px')
    expect(html).toContain('top:169.5px')
    expect(html).toContain('transform:scale(0.5)')
  })
})
