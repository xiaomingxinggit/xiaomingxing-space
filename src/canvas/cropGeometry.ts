import type { CanvasNode, ImageCrop, Point } from '../../shared/board-types'
import { center, clamp, direction, offset, type Box } from './boardModel'
import { imageLayout, projectedSize } from './drawing'

type Size = Pick<Box, 'width' | 'height'>
export type CropScene = { image: Box; frame: Box; rotation?: number }
export type CropHandle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w' | 'move'

// 两个框各绕自身中心变换。只投影中心差和拖动量，宽高始终沿原图局部轴。
function local(node: CanvasNode, delta: Point): Point {
  const right = direction(node, 'right'), down = direction(node, 'bottom')
  return { x: delta.x * right.x + delta.y * right.y, y: delta.x * down.x + delta.y * down.y }
}

function place(node: CanvasNode, origin: Box, dx: number, dy: number, width: number, height: number): Box {
  const mid = center(origin), right = direction(node, 'right'), down = direction(node, 'bottom')
  return { x: mid.x + dx * right.x + dy * down.x - width / 2,
    y: mid.y + dx * right.y + dy * down.y - height / 2, width, height }
}

export function openCropScene(node: CanvasNode, natural: Size): CropScene {
  const { image, target } = imageLayout(node, natural.width, natural.height)
  const frame = { ...target, x: node.x + target.x, y: node.y + target.y }
  // imageLayout 的原图左上角以可见像素区为原点，旧图框的留白不计入裁剪范围。
  const dx = image.x + (image.width - target.width) / 2
  const dy = image.y + (image.height - target.height) / 2
  return { image: place(node, frame, dx, dy, image.width, image.height), frame, ...(node.cropAngle && { rotation: node.cropAngle }) }
}

// 画板外层的旋转和镜像在裁剪之后应用。单轴镜像会反转原图在屏幕上的转向。
export function sourceNode(node: CanvasNode, rotation = 0): CanvasNode {
  if (!rotation) return node
  const sign = !!node.flipX === !!node.flipY ? 1 : -1
  return { ...node, angle: (node.angle ?? 0) + sign * rotation }
}

function boundsOf(box: Box, rotation?: number): Box {
  const size = projectedSize(box.width, box.height, rotation)
  return { x: box.x + (box.width - size.width) / 2, y: box.y + (box.height - size.height) / 2, ...size }
}

export function rotateSource(scene: CropScene, node: CanvasNode, degrees: number): CropScene {
  const rotation = Math.round(degrees) % 360
  const angle = rotation > 180 ? rotation - 360 : rotation < -180 ? rotation + 360 : rotation
  if (angle === (scene.rotation ?? 0)) return scene
  const { image, frame } = scene
  const p = local(sourceNode(node, scene.rotation), offset(center(image), center(frame)))
  const needed = boundsOf(frame, angle)
  const scale = Math.max(1, needed.width / image.width, needed.height / image.height)
  const width = image.width * scale, height = image.height * scale
  const mx = (width - needed.width) / 2, my = (height - needed.height) / 2
  const next = place(sourceNode(node, angle), frame, clamp(p.x * scale, -mx, mx), clamp(p.y * scale, -my, my), width, height)
  return { frame, image: next, ...(angle && { rotation: angle }) }
}

function rotatedChange(scene: CropScene, node: CanvasNode, part: 'image' | 'frame',
  handle: CropHandle, delta: Point, ratio: number | undefined, min: number): CropScene {
  const { image, frame, rotation } = scene
  const src = sourceNode(node, rotation)
  const relative = { image, frame: boundsOf(frame, rotation) }
  if (part === 'image' || handle === 'move') {
    const next = changeCropScene(relative, src, part, handle, delta, undefined, min)
    if (part === 'image') return { ...scene, image: next.image }
    const shift = offset(center(next.frame), center(relative.frame))
    return { ...scene, frame: { ...frame, x: frame.x + shift.x, y: frame.y + shift.y } }
  }
  // 先在外接矩形上求目标，再按四个半平面截断拖动量，保留对边的锚点及宽高比。
  const target = changeCropScene({ image: boundsOf(image, rotation), frame }, node, part, handle, delta, ratio, min).frame
  const end = boundsOf(target, rotation)
  const startAt = local(src, offset(center(frame), center(image)))
  const endAt = local(src, offset(center(target), center(image)))
  let t = 1
  for (const sign of [-1, 1]) {
    for (const [axis, side] of [['x', 'width'], ['y', 'height']] as const) {
      const a = sign * startAt[axis] + relative.frame[side] / 2
      const b = sign * endAt[axis] + end[side] / 2
      if (b > image[side] / 2 + 1e-8 && b > a) t = clamp((image[side] / 2 - a) / (b - a), 0, t)
    }
  }
  const next = { ...frame }
  for (const key of ['x', 'y', 'width', 'height'] as const) next[key] += t * (target[key] - frame[key])
  return { ...scene, frame: next }
}

// 拉角固定对角，拉边固定对边中点。这个距离对选框是上限，对原图是覆盖选框的下限。
function resizeLimit(anchor: number, sign: number, extent: number, outer: boolean) {
  if (sign) return extent / 2 - sign * anchor
  return extent + (outer ? 2 : -2) * Math.abs(anchor)
}

export function changeCropScene(scene: CropScene, node: CanvasNode, part: 'image' | 'frame',
  handle: CropHandle, delta: Point, ratio?: number, min = 1): CropScene {
  if (!delta.x && !delta.y) return scene
  if (scene.rotation) return rotatedChange(scene, node, part, handle, delta, ratio, min)
  const outer = part === 'image', box = scene[part], fixed = outer ? scene.frame : scene.image
  const p = local(node, offset(center(box), center(fixed))), d = local(node, delta)
  if (handle === 'move') {
    const mx = Math.abs(box.width - fixed.width) / 2, my = Math.abs(box.height - fixed.height) / 2
    const moved = place(node, fixed, clamp(p.x + d.x, -mx, mx), clamp(p.y + d.y, -my, my), box.width, box.height)
    return { ...scene, [part]: moved }
  }
  const sx = handle.includes('e') ? 1 : handle.includes('w') ? -1 : 0
  const sy = handle.includes('s') ? 1 : handle.includes('n') ? -1 : 0
  const ax = p.x - sx * box.width / 2, ay = p.y - sy * box.height / 2
  const boundW = resizeLimit(ax, sx, fixed.width, outer), boundH = resizeLimit(ay, sy, fixed.height, outer)
  const maxW = outer ? Math.max(10_000, box.width) : Math.min(10_000, boundW)
  const maxH = outer ? Math.max(10_000, box.height) : Math.min(10_000, boundH)
  const aspect = outer ? box.width / box.height : ratio
  const dx = sx * d.x, dy = sy * d.y
  let width = box.width + dx, height = box.height + dy
  if (aspect) {
    const lower = outer ? Math.max(boundW, boundH * aspect) : Math.max(1, min) * Math.max(1, aspect)
    const target = Math.abs(dx) >= Math.abs(dy) * aspect ? width : height * aspect
    width = clamp(target, lower, Math.min(maxW, maxH * aspect))
    height = Math.min(maxH, width / aspect)
  } else {
    if (sx) width = clamp(width, Math.max(1, min), maxW)
    if (sy) height = clamp(height, Math.max(1, min), maxH)
  }
  const resized = place(node, fixed, ax + sx * width / 2, ay + sy * height / 2, width, height)
  return { ...scene, [part]: resized }
}

export function presetCropScene(scene: CropScene, node: CanvasNode, ratio: number): CropScene {
  if (!(ratio > 0)) return scene
  const { image } = scene
  const unit = projectedSize(ratio, 1, scene.rotation)
  const width = Math.min(image.width / unit.width, image.height / unit.height) * ratio
  return { ...scene, frame: place(node, image, 0, 0, width, width / ratio) }
}

export function resetCropScene(scene: CropScene): CropScene {
  return { image: scene.image, frame: scene.image }
}

export function sourcePosition({ image, frame }: CropScene, node: CanvasNode): Point {
  const p = local(node, offset(center(image), center(frame)))
  return { x: p.x + (frame.width - image.width) / 2, y: p.y + (frame.height - image.height) / 2 }
}

export function sceneCrop({ image: raw, frame, rotation }: CropScene, node: CanvasNode): ImageCrop {
  const image = boundsOf(raw, rotation)
  const p = local(node, offset(center(frame), center(image)))
  const width = Math.min(1, frame.width / image.width), height = Math.min(1, frame.height / image.height)
  return {
    x: clamp((p.x + (image.width - frame.width) / 2) / image.width, 0, 1 - width),
    y: clamp((p.y + (image.height - frame.height) / 2) / image.height, 0, 1 - height),
    width, height,
  }
}

export function cropScenePatch(scene: CropScene, node: CanvasNode): Partial<CanvasNode> {
  const { frame } = scene, mid = center(frame)
  const scale = Math.min(1, 10_000 / Math.max(frame.width, frame.height))
  const width = Math.max(1, Math.round(frame.width * scale)), height = Math.max(1, Math.round(frame.height * scale))
  return {
    x: clamp(Math.round(mid.x - width / 2), -10_000_000, 10_000_000),
    y: clamp(Math.round(mid.y - height / 2), -10_000_000, 10_000_000),
    width, height, crop: sceneCrop(scene, node),
    ...(scene.rotation || node.cropAngle ? { cropAngle: scene.rotation || undefined } : {}),
  }
}
