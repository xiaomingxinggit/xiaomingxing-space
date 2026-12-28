import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import type { CanvasNode } from '../shared/board-types'
import { BoardArt } from '../src/canvas/BoardArt'
import { exportBoard } from '../src/canvas/exportBoard'

const asset = { id: 'image', path: '项目/示例/附件/相片.png', size: 16, mtime: 1 }
const picture: CanvasNode = {
  id: 'photo', type: 'file', file: asset.path, x: 10, y: 20, width: 180, height: 100,
  crop: { x: .25, y: 0, width: .5, height: 1 },
}
const board = (node: CanvasNode) => ({ spaceBoard: 1 as const, edges: [], nodes: [node] })
const render = (node: CanvasNode) => renderToStaticMarkup(createElement(BoardArt, {
  doc: board(node), assets: new Map([[asset.path, asset]]), selection: [],
}))

// 单元测试没有 DOM。记录导出实际提交的绘制指令，坐标是旋转、镜像之前的图元局部坐标。
async function draw(node: CanvasNode) {
  const commands: unknown[] = []
  const context = {
    globalAlpha: 1, lineWidth: 1, strokeStyle: '', dash: [] as number[],
    save() {}, restore() {}, scale() {}, translate() {}, beginPath() {}, closePath() {},
    rotate(radians: number) { commands.push(['rotate', radians]) },
    setLineDash(dash: number[]) { this.dash = dash },
    arc(x: number, y: number, r: number) { commands.push(['circle', x, y, r]) },
    rect(...box: number[]) { commands.push(['rect', ...box]) },
    clip() { commands.push('clip') },
    drawImage(_image: unknown, ...boxes: number[]) { commands.push(['image', ...boxes]) },
    stroke() { commands.push(['stroke', this.strokeStyle, this.lineWidth, this.dash, this.globalAlpha]) },
  }
  try {
    vi.stubGlobal('Image', class {
      naturalWidth = 120
      naturalHeight = 60
      async decode() {}
      removeAttribute() {}
    })
    vi.stubGlobal('document', { createElement: () => ({
      getContext: () => context, toBlob: (done: (blob: Blob) => void) => done(new Blob()),
    }) })
    await exportBoard(board(node), [asset], { transparent: true })
    return commands
  } finally {
    vi.unstubAllGlobals()
  }
}

describe('画板图片遮罩和描边', () => {
  it('仅圆形图片遮住角落，旋转和翻转仍由图元统一处理', () => {
    const circle = render({ ...picture, cropMode: 'circle', angle: 30, flipX: true })
    expect(circle).toContain('clip-path:circle(closest-side)')
    expect(circle).toContain('rotate(30deg) scale(-1, 1)')
    for (const cropMode of ['square', '4:3', '3:4', '16:9', '9:16', undefined] as const) {
      expect(render({ ...picture, cropMode })).not.toMatch(/clip-path|wb-vector/)
    }
  })

  it('旋转取景先在输出空间裁切，然后按图片中心转动原图', async () => {
    expect(await draw({ ...picture, cropAngle: 90, cropMode: 'circle', crop: { x: 0, y: .25, width: 1, height: .5 } })).toEqual([
      ['circle', 90, 50, 50], 'clip', ['rotate', Math.PI / 2], ['image', -100, -50, 200, 100],
    ])
  })

  it('PNG 在绘制前按实际图片短边剪出正圆，组合拉宽后保持居中', async () => {
    expect(await draw({ ...picture, cropMode: 'circle' })).toEqual([
      ['circle', 90, 50, 50], 'clip', ['image', 30, 0, 60, 60, 40, 0, 100, 100],
    ])
    expect(await draw({ ...picture, cropMode: 'square', stroke: 0 })).toEqual([
      ['image', 30, 0, 60, 60, 40, 0, 100, 100],
    ])
  })
})
