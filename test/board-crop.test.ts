import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { CanvasNode } from '../shared/board-types'
import { readCanvas } from '../shared/canvas-format'
import { openCropScene, changeCropScene, cropScenePatch, sceneCrop, presetCropScene, type CropHandle } from '../src/canvas/cropGeometry'
import { ImageCropDialog } from '../src/canvas/ImageCropDialog'

const full = { x: 0, y: 0, width: 1, height: 1 }
const middle = { x: 0.25, y: 0.25, width: 0.5, height: 0.5 }
const size = { width: 800, height: 400 }
const asset = { path: '项目/示例/附件/照片.png', id: 'a&b?图', size: 128, mtime: 1 }
const picture: CanvasNode = { id: 'img', type: 'file', file: asset.path, x: 100, y: 20, width: 400, height: 200 }

function moveCrop(crop: typeof full, handle: CropHandle, delta: { x: number; y: number }, ratio?: number) {
  const scene = openCropScene({ ...picture, crop, width: crop.width * 800, height: crop.height * 400 }, size)
  return sceneCrop(changeCropScene(scene, picture, 'frame', handle, { x: delta.x * 800, y: delta.y * 400 },
    ratio && ratio * 2), picture)
}
function presetCrop(crop: typeof full, ratio: number) {
  return sceneCrop(presetCropScene(openCropScene({ ...picture, crop }, size), picture, ratio * 2), picture)
}

describe('本地图片裁剪', () => {
  it('预设和裁剪区域跟随图片保存，旧文件保持兼容', () => {
    const read = (node: object) => readCanvas({ spaceBoard: 1, nodes: [node], edges: [] }, '项目/示例/项目主页.md')
    for (const cropMode of ['circle', 'square', '4:3', '3:4', '16:9', '9:16', undefined]) {
      const node = { ...picture, crop: middle, cropMode, stroke: 2, strokeOpacity: 0.8, dash: 'dashed' }
      expect(read(node).nodes[0]).toMatchObject({ crop: middle, strokeOpacity: 0.8 })
    }
    const svg = { ...picture, file: '项目/示例/附件/图标.svg', svgPreview: true, crop: full, cropMode: 'circle' }
    expect(read(svg).nodes[0]).toMatchObject(svg)
    for (const node of [
      { ...svg, file: '项目/示例/附件/图标.html' }, { ...svg, svgPreview: 1 }, { ...svg, svgPreview: false },
      { ...picture, cropMode: 'circle' }, { ...picture, crop: full, cropMode: '__proto__' },
      { ...picture, crop: full, cropMode: { toString: '' } }, { ...picture, svgPreview: true },
      { ...picture, file: '项目/示例/附件/曲目.mp3', cropMode: 'square', crop: full },
      { type: 'text', id: 'me', x: 1, y: 1, width: 88, height: 88, text: '示意', cropMode: 'square' },
    ]) expect(() => read(node)).toThrow()
  })

  it('通过本项目的同源文件接口读取图片，不加载替换路径或外部链接', () => {
    const render = (path: string) => renderToStaticMarkup(createElement(ImageCropDialog, {
      node: picture, asset: { ...asset, path }, close: () => {}, apply: () => {},
    }))
    expect(render(asset.path)).toContain('src="/api/vault?asset=a%26b%3F%E5%9B%BE"')
    expect(render('https://example.com/test.png')).not.toContain('<img')
    expect(render('项目/示例/附件/另一张.png')).not.toContain('<img')
  })

  it('拖动与八个手柄均限制在原图内，缩小不会越过对边', () => {
    const delta = { x: 0.125, y: -0.125 }
    expect(moveCrop(middle, 'move', { x: 3, y: -8 })).toEqual({ ...middle, x: 0.5, y: 0 })
    expect(moveCrop(middle, 'nw', delta)).toEqual({ x: 0.375, y: 0.125, width: 0.375, height: 0.625 })
    expect(moveCrop(middle, 's', delta)).toEqual({ ...middle, height: 0.375 })
    for (const grip of ['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw'] as const) {
      for (const delta of [{ x: 5, y: -10 }, { x: -5, y: 10 }]) {
        const crop = moveCrop(middle, grip, delta)
        expect(crop.width).toBeGreaterThan(0)
        expect(crop.height).toBeGreaterThan(0)
        const doc = { spaceBoard: 1, nodes: [{ ...picture, crop }], edges: [] }
        expect(readCanvas(doc, '项目/示例/项目主页.md')).toEqual(doc)
      }
    }
  })

  it('固定比例使用原始像素，拉边沿保持对边中心，拉角保持对角', () => {
    const square = presetCrop(full, 0.5)
    expect(square).toEqual({ x: 0.25, y: 0, width: 0.5, height: 1 })
    expect(moveCrop(square, 'e', { x: -0.25, y: 0 }, 0.5))
      .toEqual({ x: 0.25, y: 0.25, width: 0.25, height: 0.5 })
    expect(moveCrop(square, 'nw', { x: 0.125, y: 0 }, 0.5))
      .toEqual({ x: 0.375, y: 0.25, width: 0.375, height: 0.75 })
    expect(presetCrop(square, 1)).toEqual(full)
  })

  it('裁剪和还原都保留原始像素对应的画板位置，旋转与镜像同样生效', () => {
    const right = { ...full, x: 0.5, width: 0.5 }
    function rightHalf(node: CanvasNode) {
      return cropScenePatch(changeCropScene(openCropScene(node, size), node, 'frame', 'move', { x: 200, y: 0 }), node)
    }
    const patch = rightHalf({ ...picture, x: 200, width: 200, crop: { ...full, x: .25, width: .5 } })
    expect(patch).toEqual({ x: 300, y: 20, width: 200, height: 200, crop: right })
    expect(openCropScene({ ...picture, ...patch } as CanvasNode, size).image)
      .toEqual({ x: 100, y: 20, width: 400, height: 200 })
    expect(picture.file).toBe(asset.path)
  })
})
