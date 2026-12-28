import { describe, expect, it } from 'vitest'
import type { CanvasNode } from '../shared/board-types'
import { readCanvas } from '../shared/canvas-format'
import { center, direction, offset } from '../src/canvas/boardModel'
import {
  changeCropScene, cropScenePatch, openCropScene, presetCropScene, resetCropScene, rotateSource, sourceNode, type CropScene,
} from '../src/canvas/cropGeometry'

const image = { width: 384, height: 216, x: 64, y: 118 }
const frame = { width: 192, height: 108, x: 130, y: 160 }
const node: CanvasNode = { ...frame, id: 'img', type: 'file', file: '项目/演示/附件/照片.png' }
const read = (n: CanvasNode) => readCanvas({ spaceBoard: 1, nodes: [n], edges: [] }, '项目/演示/项目主页.md')
function check(scene: CropScene, n: CanvasNode) {
  const src = sourceNode(n, scene.rotation)
  const p = offset(center(scene.frame), center(scene.image))
  for (const i of [-1, 1]) for (const j of [-1, 1]) {
    const right = direction(n, 'right'), down = direction(n, 'bottom')
    const x = p.x + i * right.x * scene.frame.width / 2 + j * down.x * scene.frame.height / 2
    const y = p.y + i * right.y * scene.frame.width / 2 + j * down.y * scene.frame.height / 2
    for (const side of ['right', 'bottom'] as const) {
      const v = direction(src, side)
      expect(Math.abs(v.x * x + v.y * y) * 2).toBeLessThanOrEqual(scene.image[side === 'right' ? 'width' : 'height'] + .00001)
    }
  }
}

describe('裁剪时单独旋转原图', () => {
  it('固定取景和外层姿态，保存的角度及原图位置能在不同画板旋转和翻转时复原', () => {
    for (const n of [node, { ...node, flipX: true, angle: 34 }, { ...node, angle: -120, flipY: true }]) {
      for (const degrees of [20, 90, 135, -30, -90, 180]) {
        const turned = rotateSource({ image, frame }, n, degrees)
        expect(turned.frame).toEqual(frame)
        check(turned, n)
        const saved = { ...n, ...cropScenePatch(turned, n) } as CanvasNode
        expect(saved.angle).toBe(n.angle)
        expect(saved.cropAngle).toBe(degrees)
        expect(read(saved).nodes[0].cropAngle).toBe(degrees)
        const again = openCropScene(saved, image)
        for (const key of ['x', 'y', 'width', 'height'] as const) {
          expect(again.image[key]).toBeCloseTo(turned.image[key], 6)
          expect(again.frame[key]).toBeCloseTo(frame[key], 6)
        }
        expect(resetCropScene(again)).toEqual({ image: again.image, frame: again.image })
      }
    }
  })

  it('偏心、拖动、缩小、改变比例和角度都不能让选区越出原图', () => {
    for (const angle of [13, 45, 90, -106]) {
      const n = { ...node, angle: 25, flipY: true }
      const s = rotateSource({ image, frame: image }, n, angle)
      check(s, n)
      for (const ratio of [1, 9 / 16, 16 / 9]) {
        const preset = presetCropScene(s, n, ratio)
        expect(preset.frame.width / preset.frame.height).toBeCloseTo(ratio)
        check(preset, n)
        for (const part of ['frame', 'image'] as const) for (const grip of ['move', 'nw', 'se', 'sw', 'ne'] as const) {
          check(changeCropScene(preset, n, part, grip, { x: 825, y: -335 }, ratio), n)
        }
      }
    }
  })
  it('限制旋转数据，只接受带取景信息的图片', () => {
    const crop = { x: .2, y: .2, width: .4, height: .4 }
    for (const cropAngle of [-181, 361, NaN, '25', null]) expect(() => read({ ...node, crop, cropAngle } as CanvasNode)).toThrow()
    expect(() => read({ ...node, cropAngle: 55 })).toThrow()
    expect(() => read({ ...frame, type: 'text', text: '', id: 't', cropAngle: 55 })).toThrow()
  })
})
