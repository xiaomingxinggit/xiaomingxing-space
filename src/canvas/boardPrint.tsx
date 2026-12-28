import { ImageOutline, drawPicture } from './imageArt'
import { assetUrl, localPixels } from './boardPictures'
import type { ReactElement } from 'react'
import { flushSync } from 'react-dom'
import { createRoot } from 'react-dom/client'
import type { CanvasDocument, CanvasNode } from '../../shared/board-types'
import type { Attachment } from '../../shared/vault'
import { BoardArt, position } from './BoardArt'
import { bounds, type Box } from './boardModel'
import { boardImages, imageLayout, mediaArea } from './drawing'
import { exportLayout } from './exportBoard'
import { captionBounds } from './edgeCaption'
import './boardPrint.css'

// 仅将可见的附件像素嵌入 PDF。用 CSS 裁剪原图仍可能让读者从 PDF 提取出裁剪范围外的内容。
export function printedImage(node: CanvasNode, bitmap: ImageBitmap, resolution: number, budget: number) {
  const layout = imageLayout(node, bitmap.width, bitmap.height)
  const { source, target } = layout
  const scale = Math.min(1, resolution * target.width / source.width, Math.sqrt(budget / (source.width * source.height)))
  const canvas = document.createElement('canvas')
  // 极细的图片至少需要一行或一列，舍入后仍要符合分配到的像素数。
  canvas.width = Math.max(1, Math.min(budget, Math.floor(source.width * scale)))
  canvas.height = Math.max(1, Math.min(Math.floor(budget / canvas.width), Math.floor(source.height * scale)))
  const context = canvas.getContext('2d')
  if (!context) return
  context.imageSmoothingQuality = 'high'
  drawPicture(context, node, bitmap, layout, { x: 0, y: 0, width: canvas.width, height: canvas.height })
  const image = <><div className="wb-image" style={position(target)}
    ref={slot => { if (slot) slot.replaceChildren(canvas) }} /><ImageOutline node={node} box={target} /></>
  return { image, canvas }
}

async function loadImages(board: CanvasDocument, assets: Attachment[], resolution: number, active: () => boolean) {
  const images = new Map<string, ReactElement>()
  const files = boardImages(assets)
  const references = new Map<string, CanvasNode[]>()
  let area = 0, count = 0
  for (const item of board.nodes) {
    const media = item.mindMedia
    const node: CanvasNode = media?.kind === 'image'
      ? { id: item.id, type: 'file', file: media.file, ...mediaArea(item) }
      : item
    const vector = node.type === 'file' && node.svgPreview && assets.find(a => a.path === node.file)
    const url = vector ? assetUrl(vector.id) : node.type === 'file' && files.get(node.file)
    if (!url) continue
    area += node.width * node.height
    count++
    const nodes = references.get(url)
    if (nodes) nodes.push(node)
    else references.set(url, [node])
  }
  // 所有引用共享与 PNG 相同的总像素上限，重叠图片也逐个计入。每个引用预留一个像素。
  const pixelsPerUnit = area ? (12_000_000 - count) / area : 0
  const canvases: HTMLCanvasElement[] = []
  const signal = AbortSignal.timeout(10000)
  const pending = references.entries()
  async function loadNext() {
    for (const [url, nodes] of pending) {
      if (signal.aborted || !active()) return
      let bitmap: ImageBitmap | undefined
      try {
        bitmap = await createImageBitmap(await localPixels(url, !!nodes[0].svgPreview, signal))
        if (signal.aborted || !active()) return
        for (const node of nodes) {
          const budget = 1 + Math.floor(pixelsPerUnit * node.width * node.height)
          const result = printedImage(node, bitmap, resolution, budget)
          if (result) {
            images.set(node.id, result.image)
            canvases.push(result.canvas)
          }
        }
      } catch {
        // 超时、损坏或已移走的图片显示文件卡片，其他图元仍可打印。
      } finally {
        bitmap?.close()
      }
    }
  }
  // 两个读取任务共享迭代器，同一份原图只解码一次，完成它的全部裁剪后立即释放。
  await Promise.all([loadNext(), loadNext()])
  return { images, release: () => { for (const canvas of canvases) canvas.width = canvas.height = 0 } }
}

// 共用完整的说明布局，再按浏览器实际字体、断行和行高的舍入差异补齐打印边界。
function fitLabels(sheet: HTMLElement, layout: ReturnType<typeof exportLayout>) {
  const edges = new Map(layout.edges.map(item => [item.edge.id, item]))
  const boxes: Box[] = [layout]
  sheet.dataset.measuring = ''
  for (const label of sheet.querySelectorAll<HTMLElement>('.wb-line-label')) {
    const item = edges.get(label.dataset.edge!)
    if (!item) continue
    const box = captionBounds(item.label, item.labelAngle, label.offsetWidth, label.offsetHeight)
    boxes.push({ x: box.x - 32, y: box.y - 32, width: box.width + 64, height: box.height + 64 })
  }
  delete sheet.dataset.measuring
  return bounds(boxes)!
}

// 图标共用同一份本地 SVG。首个 use 出现几何边界后，打印可直接使用矢量图，无需转成位图。
export async function waitForPrintIcons(sheet: HTMLElement, active: () => boolean) {
  const icon = sheet.querySelector<SVGUseElement>('.wb-node[data-kind=emoji] use, .wb-mind-media use')
  if (!icon) return
  sheet.dataset.measuring = ''
  const deadline = performance.now() + 10000
  try {
    while (active()) {
      const { width, height } = icon.getBBox()
      if (width || height) return
      if (performance.now() >= deadline) throw new Error('无法载入打印图标。')
      await new Promise(resolve => setTimeout(resolve, 20))
    }
  } finally {
    delete sheet.dataset.measuring
  }
}

export async function printBoard(board: CanvasDocument, assets: Attachment[], active: () => boolean) {
  await document.fonts.ready
  if (!active()) return
  const metrics = document.createElement('canvas').getContext('2d')
  const layout = exportLayout(board, metrics ?? undefined)
  const sheet = document.createElement('div')
  sheet.className = 'whiteboard wb-print-board'
  // A4 单页按约 300 dpi 限制附件采样，图形、文字和路径始终由浏览器矢量排版。
  const { images, release } = await loadImages(board, assets, 3300 / Math.max(layout.width, layout.height), active)
  const root = createRoot(sheet)
  try {
    if (!active()) return
    const available = new Map(assets.map(file => [file.path, file]))
    const art = <BoardArt doc={board} assets={available} selection={[]} printImages={images} />
    document.body.append(sheet)
    function fit({ x, y, width, height }: Box) {
      sheet.dataset.layout = width > height ? 'landscape' : 'portrait'
      flushSync(() => root.render(
        <svg width="100%" height="100%" viewBox={'0 0 ' + width + ' ' + height}>
          <foreignObject width={width} height={height}>
            <div className="wb-plane" style={{ transform: 'translate(' + -x + 'px,' + -y + 'px)' }}>{art}</div>
          </foreignObject>
        </svg>
      ))
    }
    fit(layout)
    if (layout.edges.some(item => item.caption)) fit(fitLabels(sheet, layout))
    await waitForPrintIcons(sheet, active)
    if (active()) window.print()
  } finally {
    root.unmount()
    sheet.remove()
    release()
  }
}
