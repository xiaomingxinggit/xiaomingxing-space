import { useEffect, useState } from 'react'
import { extension, previewType } from '../../shared/attachments'
import type { CanvasNode } from '../../shared/board-types'
import type { Attachment } from '../../shared/vault'
import { uid } from './boardModel'
import { rasterizeSvg } from './svgPreview'

export const isPicture = (node?: CanvasNode) => node?.type === 'file' &&
  (!!node.svgPreview || !!previewType(node.file)?.startsWith('image/'))

export const assetUrl = (id: string) => '/api/vault?asset=' + encodeURIComponent(id)

export async function localPixels(url: string, vector: boolean, signal?: AbortSignal) {
  const response = await fetch(url + (vector ? '&download=1' : ''), { signal, mode: 'same-origin', redirect: 'error' })
  if (!response.ok || (vector && Number(response.headers.get('content-length')) > 2097152))
    throw new Error('无法读取原图。')
  const blob = await response.blob()
  return vector ? rasterizeSvg(blob, signal) : blob
}

export function usePictureSource(asset: Attachment | undefined, vector: boolean, failed: (value: boolean) => void) {
  const url = asset && assetUrl(asset.id)
  const [preview, show] = useState<{ src: string; key: string }>()
  const key = url + ':' + asset?.mtime
  useEffect(() => {
    if (!vector || !url) return
    const controller = new AbortController()
    let src: string | undefined
    localPixels(url, true, controller.signal).then(blob => {
      if (controller.signal.aborted) return
      src = URL.createObjectURL(blob)
      show({ src, key })
    }).catch(() => { if (!controller.signal.aborted) failed(true) })
    return () => { controller.abort(); if (src) URL.revokeObjectURL(src) }
  }, [url, key, vector, failed])
  return vector ? preview?.key === key ? preview.src : undefined : url
}

export async function pictureSize(source: File | Attachment) {
  const name = 'name' in source ? source.name : source.path
  const vector = extension(name) === 'svg'
  if (!vector && !previewType(name)?.startsWith('image/')) return
  try {
    if (vector && source.size > 2097152) return
    const blob = 'name' in source ? vector ? await rasterizeSvg(source) : source
      : await localPixels(assetUrl(source.id), vector, AbortSignal.timeout(8000))
    const bitmap = await createImageBitmap(blob)
    try {
      const { width, height } = bitmap
      const scale = Math.min(1, 4096 / Math.max(width, height))
      return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)),
        ...(vector && { svgPreview: true as const }) }
    } finally { bitmap.close() }
  } catch { /* 不支持预览时保留为普通文件 */ }
}

type Size = Awaited<ReturnType<typeof pictureSize>>

// 按批次计算列宽与行高。比例不同的图片也不互相遮挡。
export function fileCards(paths: string[], at: { x: number; y: number }, sizes: Size[]) {
  const cols = Math.min(Math.ceil(Math.sqrt(paths.length)), 4)
  const widths = Array<number>(cols).fill(0)
  const heights = Array<number>(Math.ceil(paths.length / cols)).fill(0)
  const nodes: CanvasNode[] = paths.map((file, i) => {
    const kind = previewType(file)?.split('/')[0]
    const size = sizes[i] ?? (kind === 'video' ? { width: 324, height: 216 } :
      kind === 'image' ? { width: 280, height: 210 } : { width: 246, height: 76 })
    const row = Math.floor(i / cols), col = i % cols
    widths[col] = Math.max(widths[col], size.width)
    heights[row] = Math.max(heights[row], size.height)
    return { type: 'file', file, id: uid(), ...size, x: 0, y: 0 }
  })
  function centers(lengths: number[], mid: number) {
    let pos = mid - (lengths.reduce((a, b) => a + b, 0) + (lengths.length - 1) * 24) / 2
    return lengths.map(size => { const x = pos + size / 2; pos += size + 24; return x })
  }
  const x = centers(widths, at.x), y = centers(heights, at.y)
  return nodes.map((n, i) => ({ ...n, x: Math.round(x[i % cols] - n.width / 2),
    y: Math.round(y[Math.floor(i / cols)] - n.height / 2) }))
}
