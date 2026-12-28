import type { CanvasNode } from '../../shared/board-types'
import { tableLayout } from './boardModel'
import { mergeIndex, type Axis } from './tableSelection'

export function insertionStop(stops: number[], position: number) {
  const i = stops.findIndex((value, n) => n && position < (value + stops[n - 1]) / 2)
  return (i < 0 ? stops.length : i) - 1
}

// 合并后，分隔线只在画出来的位置响应鼠标。避免双击合并格正中心时拉到一条不可见的线。
export function trackSegments(node: CanvasNode, axis: Axis, index: number) {
  const col = axis === 'col'
  const { x, y } = tableLayout(node)
  const stops = col ? y : x
  const hidden = mergeIndex(node).regions.filter(b => col ? b.left < index && b.right >= index : b.top < index && b.bottom >= index)
    .map(b => col ? [y[b.top], y[b.bottom + 1]] : [x[b.left], x[b.right + 1]]).sort((a,b) => a[0] - b[0])
  const segments: [number,number][] = []
  let first = 0
  for (const [from, to] of hidden) {
    if (from > first) segments.push([first, from])
    first = Math.max(first, to)
  }
  if (first < stops.at(-1)!) segments.push([first, stops.at(-1)!])
  return segments
}

export function equalTrack(node: CanvasNode, axis: Axis, index: number, delta: number, zoom: number) {
  const { x, y } = tableLayout(node)
  const stops = axis === 'row' ? y : x
  const size = (i: number) => stops[i + 1] - stops[i]
  const here = size(index - 1)
  let nearest: { delta: number; peer: number } | undefined
  if (!delta) return
  function consider(peer: number, target: number) {
    const distance = Math.abs(delta - target)
    if (distance * zoom <= 3 && (!nearest || distance < Math.abs(delta - nearest.delta)))
      nearest = { delta: target, peer }
  }
  if (index < stops.length - 1) consider(index, (size(index) - here) / 2)
  if (index > 1) consider(index - 2, size(index - 2) - here)
  return nearest
}
