import type { CanvasNode, MindMedia } from '../../shared/board-types'
import { clamp, uid } from './boardModel'
import { mediaArea } from './drawing'
import { materialByKey, type MaterialItem } from './materialCatalog'

export function iconMedia(item: MaterialItem, current?: MindMedia): MindMedia {
  // 原有项目标记和系统表情按原文保存，其他素材引用内置目录键。
  const symbol = item.key.replace(/^(marker|emoji):/, '')
  const icon: MindMedia = current?.kind === 'icon' ? { ...current, symbol }
    : { kind: 'icon', symbol, size: 20, position: 'left' }
  if (item.color && item.color !== materialByKey(item.key)?.color) icon.color = item.color
  else delete icon.color
  return icon
}

export function resizedImage(width: number, height: number) {
  const ratio = Math.min(1, 220 / Math.max(width, height))
  return { width: Math.max(16, Math.round(width * ratio)), height: Math.max(16, Math.round(height * ratio)) }
}

export function resizedMedia(media: MindMedia, delta: number): MindMedia {
  if (media.kind === 'icon') return { ...media, size: clamp(Math.round(media.size + delta), 16, 144) }
  const { width, height } = media
  const large = Math.max(width, height)
  const scale = clamp((large + delta) / large, 16 / Math.min(width, height), 512 / large)
  return { ...media, width: Math.round(width * scale), height: Math.round(height * scale) }
}

// 图标或图片单独成图形时保留相对位置、旋转和翻转，不再绑定原来的导图。
export function independentMedia(node: CanvasNode, id = uid()): CanvasNode | undefined {
  const media = node.mindMedia
  if (!media) return
  const { x, y, width, height } = mediaArea(node)
  const r = (node.angle ?? 0) * Math.PI / 180
  const dx = (x + (width - node.width) / 2) * (node.flipX ? -1 : 1)
  const dy = (y + (height - node.height) / 2) * (node.flipY ? -1 : 1)
  const box = {
    id, width: Math.max(1, Math.round(width)), height: Math.max(1, Math.round(height)), angle: node.angle,
    x: Math.round(node.x + (node.width - width) / 2 + dx * Math.cos(r) - dy * Math.sin(r)),
    y: Math.round(node.y + (node.height - height) / 2 + dy * Math.cos(r) + dx * Math.sin(r)),
    flipX: !!node.flipX !== !!media.flipX, flipY: !!node.flipY !== !!media.flipY,
  }
  if (media.kind === 'image') return { ...box, type: 'file', file: media.file }
  const item = materialByKey(media.symbol) ?? materialByKey('marker:' + media.symbol) ?? materialByKey('emoji:' + media.symbol)
  if (!item) return
  const text = item.key.startsWith('emoji:') ? media.symbol : item.name
  const color = media.color ?? item.color
  return { ...box, type: 'text', shape: 'emoji', material: item.key, text, ...(color && { color }) }
}
