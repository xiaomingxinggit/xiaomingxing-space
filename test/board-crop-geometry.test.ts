import { describe, expect, it } from 'vitest'
import type { CanvasNode } from '../shared/board-types'
import { readCanvas } from '../shared/canvas-format'
import {
  changeCropScene, cropScenePatch, openCropScene, presetCropScene, resetCropScene, sceneCrop,
} from '../src/canvas/cropGeometry'

const natural = { width: 800, height: 400 }
const image = { x: 100, y: 20, width: 400, height: 200 }
const frame = { x: 200, y: 70, width: 200, height: 100 }
const scene = { image, frame }
const picture: CanvasNode = { id: 'img', type: 'file', file: '项目/示例/附件/照片.png', ...image }

describe('画板原位裁剪', () => {
  it('从旧图框的实际像素位置进入，去掉上下或左右留白', () => {
    expect(openCropScene({ ...picture, y: -80, height: 400 }, natural)).toEqual({ image, frame: image })
    const crop = { x: .25, y: .25, width: .5, height: .5 }
    const old = { ...picture, crop, y: 70, height: 100 }
    expect(openCropScene(old, natural)).toEqual(scene)
    expect(sceneCrop(scene, old)).toEqual(crop)
  })

  it('拖动选框时原图不动，拖动遮罩时选框不动，两个方向均在图像边缘停止', () => {
    const delta = { x: 300, y: -400 }
    const inside = changeCropScene(scene, picture, 'frame', 'move', delta)
    const outside = changeCropScene(scene, picture, 'image', 'move', delta)
    expect(inside).toEqual({ image, frame: { ...frame, x: 300, y: 20 } })
    expect(outside).toEqual({ image: { ...image, x: 200, y: -30 }, frame })
    expect(sceneCrop(inside, picture)).toEqual({ x: .5, y: 0, width: .5, height: .5 })
    expect(sceneCrop(outside, picture)).toEqual({ x: 0, y: .5, width: .5, height: .5 })
  })

  it('自定义取景可独立调整每一边，始终保留指定的最小尺寸', () => {
    const next = changeCropScene(scene, picture, 'frame', 'nw', { x: 50, y: -10 })
    expect(next).toEqual({ image, frame: { x: 250, y: 60, width: 150, height: 110 } })
    for (const grip of ['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw'] as const) {
      for (const delta of [{ x: 900, y: -900 }, { x: -900, y: 900 }]) {
        const box = changeCropScene(scene, picture, 'frame', grip, delta, undefined, 24).frame
        expect(box.width).toBeGreaterThanOrEqual(24)
        expect(box.height).toBeGreaterThanOrEqual(24)
        expect(box.x).toBeGreaterThanOrEqual(100)
        expect(box.y).toBeGreaterThanOrEqual(20)
        expect(box.x + box.width).toBeLessThanOrEqual(500)
        expect(box.y + box.height).toBeLessThanOrEqual(220)
      }
    }
  })

  it('预设最大化后居中，拉角固定对角，拉边固定对边中点', () => {
    const offCenter = { image, frame: { ...frame, x: 100, y: 20 } }
    const square = presetCropScene(offCenter, picture, 1)
    expect(square).toEqual({ image, frame: { x: 200, y: 20, width: 200, height: 200 } })
    expect(changeCropScene(square, picture, 'frame', 'nw', { x: 50, y: 0 }, 1).frame)
      .toEqual({ x: 250, y: 70, width: 150, height: 150 })
    expect(changeCropScene(square, picture, 'frame', 'e', { x: -100, y: 0 }, 1).frame)
      .toEqual({ x: 200, y: 70, width: 100, height: 100 })
    expect(presetCropScene(square, picture, 2)).toEqual({ image, frame: image })
    expect(presetCropScene(scene, picture, 0)).toEqual(scene)
  })

  it('放大原图固定对角并保持原比例，重置显示已调整的原图', () => {
    const next = changeCropScene(scene, picture, 'image', 'nw', { x: -200, y: 0 }, 1)
    const enlarged = { x: -100, y: -80, width: 600, height: 300 }
    expect(next).toEqual({ image: enlarged, frame })
    expect(resetCropScene(next)).toEqual({ image: enlarged, frame: enlarged })
    expect(cropScenePatch(resetCropScene(next), picture)).toEqual({
      ...enlarged, crop: { x: 0, y: 0, width: 1, height: 1 },
    })
  })

  it('缩小原图恰好覆盖偏心选框，并且不会为了缩小而挪动另一角', () => {
    const offCenter = { image, frame: { ...frame, x: 120, y: 100 } }
    expect(changeCropScene(offCenter, picture, 'image', 'se', { x: -900, y: -900 }))
      .toEqual({ image: { x: 100, y: 20, width: 360, height: 180 }, frame: offCenter.frame })
    expect(changeCropScene(offCenter, picture, 'image', 'nw', { x: 900, y: 900 }))
      .toEqual({ image: { x: 120, y: 30, width: 380, height: 190 }, frame: offCenter.frame })
  })

  it('旋转和镜像后，按画布拖动局部手柄，保存和再次进入均保留原图位置', () => {
    const turned = { ...picture, angle: 90, flipX: true }
    const next = changeCropScene({ image, frame: image }, turned, 'frame', 'w', { x: 0, y: -200 })
    expect(next.frame).toEqual({ x: 200, y: -80, width: 200, height: 200 })
    const patch = cropScenePatch(next, turned)
    expect(patch).toEqual({ ...next.frame, crop: { x: .5, y: 0, width: .5, height: 1 } })
    const saved = { ...turned, ...patch } as CanvasNode
    expect(openCropScene(saved, natural)).toEqual(next)
    const moved = changeCropScene(next, turned, 'image', 'move', { x: 0, y: -100 })
    expect(sceneCrop(moved, saved)).toEqual({ x: .25, y: 0, width: .5, height: 1 })
    expect(moved.frame).toEqual(next.frame)
  })

  it('任意角度与纵向镜像连续裁剪，边界浮点误差不会阻止写入或重开', () => {
    const turned = { ...picture, angle: 31, flipY: true }
    const preset = presetCropScene({ image, frame: image }, turned, 9 / 16)
    const moved = changeCropScene(preset, turned, 'frame', 'move', { x: 900, y: 800 })
    const patch = cropScenePatch(moved, turned)
    expect(patch.crop?.x).toBeCloseTo(.71875)
    expect(patch.crop?.width).toBeCloseTo(.28125)
    const saved = { ...turned, ...patch } as CanvasNode
    const doc = { spaceBoard: 1, nodes: [saved], edges: [] }
    expect(readCanvas(doc, '项目/示例/项目主页.md')).toEqual(doc)
    const opened = openCropScene(saved, natural)
    expect(opened.image.x).toBeCloseTo(100, 0)
    expect(opened.image.y).toBeCloseTo(20, 0)
    expect(opened.image.width).toBe(400)
    expect(opened.image.height).toBe(200)
  })

  it('限制原图放大倍率，超大旧图还原后仍能以合法的尺寸和坐标保存', () => {
    const huge = changeCropScene(scene, picture, 'image', 'se', { x: 20_000, y: 0 })
    expect(huge.image).toEqual({ ...image, width: 10_000, height: 5_000 })
    const old = { ...picture, x: 10_000_000, width: 6000, height: 3000,
      crop: { x: 0, y: 0, width: .25, height: .25 } }
    const opened = openCropScene(old, natural)
    expect(opened.image.width).toBe(24_000)
    const patch = cropScenePatch(resetCropScene(opened), old)
    expect(patch).toMatchObject({ x: 10_000_000, width: 10_000, height: 5000 })
  })
})
