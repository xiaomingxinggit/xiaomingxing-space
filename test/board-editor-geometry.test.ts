import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { CanvasDocument, CanvasNode, TextRange } from '../shared/board-types'
import { applyEditing, BoardEditor, editingFor } from '../src/canvas/BoardEditor'
import type { TextNode, View } from '../src/canvas/boardModel'
import { formatEditing } from '../src/canvas/editingStyle'
import { inlineEditorGeometry } from '../src/canvas/editorGeometry'

const cube: TextNode = {
  id: 'cube', type: 'text', shape: 'cube', text: '正面文字', size: 14,
  x: 0, y: 0, width: 128, height: 104, adjust: { x: .75, y: .25 }, flipX: true, angle: 90,
}
const board = (node: CanvasNode): CanvasDocument => ({ spaceBoard: 1, nodes: [node], edges: [] })

function editor(node: CanvasNode, view: View = { x: 0, y: 0, zoom: 1 }, range?: TextRange, cell?: string) {
  return renderToStaticMarkup(createElement(BoardEditor, {
    state: editingFor(board(node), node.id, cell), view, range,
    update() {}, finish() {}, cancel() {}, save() {}, notify() {}, branch() {}, nextSticky() {}, onRange() {}, link() {}, travel: () => false,
  }))
}

describe('画板原位文字编辑', () => {
  it('以立方体正面的中心为锚点，先水平翻转再绕图形中心旋转', () => {
    const html = editor(cube)
    // 正面中心 (48,65) 相对图形中心 (64,52) 的偏移从 (-16,13) 变成 (-13,16)。
    expect(html).toContain('left:51px')
    expect(html).toContain('top:68px')
    expect(html).toContain('width:76px')
    expect(html).toContain('transform-origin:0 0')
    expect(html).toContain('rotate(90deg) scale(-1, 1)')
    expect(html).toContain('translate(-50%,0px) translateY(-50%)')
  })

  it('斜向旋转和双轴翻转保留亚像素位置，恢复原方向时回到局部中心', () => {
    const view = { x: 0, y: 0, zoom: 1 }
    const tilted = { ...cube, angle: 30, flipY: true }
    const anchor = inlineEditorGeometry(tilted, tilted, view, 14)
    expect(anchor.left).toBeCloseTo(84.35640646, 7)
    expect(anchor.top).toBeCloseTo(48.74166975, 7)
    const flat = { ...cube, angle: undefined, flipX: undefined }
    expect(inlineEditorGeometry(flat, flat, view, 14)).toMatchObject({ left: 48, top: 65 })
  })

  it('文字独立旋转后再随图形垂直翻转，平移缩小时保持顶部对齐和行宽', () => {
    const html = editor({
      ...cube, x: -120, y: 40, adjust: { x: .5, y: .75 }, angle: -90,
      flipX: false, flipY: true, textAngle: 90, vertical: 'top',
    }, { x: 63, y: -12, zoom: .5 })
    expect(html).toContain('left:15.5px')
    expect(html).toContain('top:50px')
    expect(html).toContain('width:26px')
    expect(html).toContain('max-height:44px')
    expect(html).toContain('scale(0.5) rotate(-90deg) scale(1, -1) rotate(90deg) translate(-50%,-22px)')
  })

  it('选区加粗切换到富文本时保留原位排版，提交后保留变换和选区样式', () => {
    const range = { from: 2, to: 4 }
    const view = { x: -25, y: 50, zoom: 2 }
    const original = board(cube)
    const formatted = formatEditing(original, cube, range, { bold: true })
    const plainEditor = editor(cube, view, range)
    const richEditor = editor(formatted.nodes[0], view, range)
    expect(plainEditor).toContain('<textarea')
    expect(richEditor).toContain('wb-rich-edit')
    for (const html of [plainEditor, richEditor]) {
      expect(html).toContain('left:77px')
      expect(html).toContain('top:186px')
      expect(html).toContain('width:76px')
      expect(html).toContain('font-size:14px')
      expect(html).toContain('scale(2) rotate(90deg) scale(-1, 1)')
    }
    const state = editingFor(formatted, cube.id)
    const saved = applyEditing({ ...state, value: '新正面文字', edit: { from: 0, to: 0 } }, original)
    expect(saved.nodes[0]).toEqual({ ...cube, text: '新正面文字', runs: [{ from: 3, to: 5, bold: true }] })
    expect(original.nodes[0]).toMatchObject({ text: '正面文字', angle: 90, flipX: true })
    expect(original.nodes[0].runs).toBeUndefined()
  })

  it('旋转翻转表格的合并格中心只变换一次，使用该格的文字方向及底部对齐', () => {
    const table: TextNode = {
      id: 'table', type: 'text', shape: 'table', text: '甲\t乙', rows: 2, cols: 3,
      x: 10, y: 20, width: 300, height: 160, angle: 90, flipY: true,
      merges: { '0,0': [1, 2] }, cellStyles: { '0,0': { textAngle: 270, vertical: 'bottom' } },
    }
    const html = editor(table, { x: 40, y: -10, zoom: 1.5 }, undefined, '0,1')
    expect(html).toContain('left:220px')
    expect(html).toContain('top:65px')
    expect(html).toContain('width:64px')
    expect(html).toContain('max-height:184px')
    expect(html).toContain('scale(1.5) rotate(90deg) scale(1, -1) rotate(270deg) translate(-50%,92px) translateY(-100%)')
  })
})
