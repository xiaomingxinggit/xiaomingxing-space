import { mindLayouts, type CanvasNode } from '../../shared/board-types'
import type { Box, TextNode } from './boardModel'

export const noteIndent = 10
export const noteGap = 6
export const textLeading = (n: CanvasNode) => n.shape === 'mind' && n.description !== undefined ? 1.5 : 1.4

export function descriptionNode(node: CanvasNode): TextNode {
  return { ...node, type: 'text', text: node.description ?? '', runs: node.descriptionRuns, list: undefined }
}

export function topicInset(node: CanvasNode) {
  // 旧的自由排版主题仍使用原有左右边距。
  if (!mindLayouts.some(layout => layout === node.layout)) return 6
  if (node.mindShape === 'text' || !node.mindShape && !node.stroke && node.fill === 'transparent') return 8
  return node.size === 14 ? 14 : 20
}

export function mediaArea(node: CanvasNode): Box {
  const media = node.mindMedia
  if (!media) return { x: 0, y: 0, width: 0, height: 0 }
  if (media.kind === 'icon' && media.position === 'left') {
    const pad = Math.min(Math.max(0, (node.width - media.size - 5) / 2), topicInset(node))
    const size = Math.min(media.size, node.height, Math.max(1, node.width - 2 * pad - 4))
    return { x: pad, y: (node.height - size) / 2, width: size, height: size }
  }
  const w = media.kind === 'icon' ? media.size : media.width
  const h = media.kind === 'icon' ? media.size : media.height
  const fit = Math.min(1, Math.max(1, node.width - 16) / w, Math.max(1, node.height - 28) / h)
  const width = w * fit, height = h * fit
  return { x: (node.width - width) / 2, y: Math.max(0, node.height - height - 8), width, height }
}

// 标题和描述共用一个文字区。左图标在整个文字区旁居中，底部图片位于整个文字区下方。
export function topicRegion(node: CanvasNode): Box {
  const { width, height, mindMedia } = node
  const media = mediaArea(node), left = mindMedia?.kind === 'icon' && mindMedia.position === 'left'
  const inset = left ? media.x : Math.min((width - 1) / 2, topicInset(node))
  const x = left ? Math.min(width - 1, inset + media.width + 4) : inset
  return { x, y: 0, width: Math.max(1, width - x - inset), height: !mindMedia || left ? height : Math.max(1, media.y) }
}

export function descriptionArea(node: CanvasNode, measured?: { title: number; note: number }, body = topicRegion(node)): Box {
  const line = (node.size ?? 18) * textLeading(node)
  const title = measured?.title ?? line * (node.type === 'text' ? node.text.split(/\r\n?|\n/).length : 1)
  const note = measured?.note ?? (node.description !== undefined ? line * node.description.split(/\r\n?|\n/).length : 0)
  const gap = note ? noteGap : 0
  const extra = Math.max(0, body.height - title - note - gap)
  const offset = node.vertical === 'top' ? 0 : node.vertical === 'bottom' ? 1 : .5
  const top = Math.min(body.height, extra * offset + title + gap)
  const indent = Math.min(noteIndent, Math.max(0, body.width - 1))
  return { x: body.x + indent, y: body.y + top, width: body.width - indent, height: Math.min(note, body.height - top) }
}
