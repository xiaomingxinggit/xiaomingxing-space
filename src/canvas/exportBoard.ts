import { drawPicture, imagePath } from './imageArt'
import { assetUrl, localPixels } from './boardPictures'
import type { CanvasDocument, CanvasNode } from '../../shared/board-types'
import { captionBounds, captionLayout, CaptionLimitError, captionPadding, tabbedCaption } from './edgeCaption'
import { drawMarker } from './LocalMarkers'
import { drawMaterial, iconParkBlob, materialDrawing } from './materialRaster'
import { isProjectSymbol } from '../../shared/board-symbols'
import { extension, previewType } from '../../shared/attachments'
import type { Attachment } from '../../shared/vault'
import { bounds, displayShape, nodeText, type Box } from './boardModel'
import { cellTextBox, condensedTitle } from './cellTextBox'
import { tableDrawing } from './boardTable'
import { captionText } from './captionStyle'
import { paintRichText } from './richLayout'
import { fontOf, wrapText } from './boardText'
import { tableBounds } from './tableBounds'
import { figureContour } from './figureGeometry'
import { figureBounds } from './figureBounds'
import { frameBounds, frameTitle, isSection, titleStyle } from './frame'
import {
  boardImages, mediaArea, dashPattern, displayText, edgeGeometry, edgeStyle, edgeTips, imageLayout,
  crossedEdges, nodePath, nodeStyle, tablePath, textArea,
} from './drawing'

export type ExportOptions = { scale?: number; transparent?: boolean }

function nodeBounds(node: CanvasNode, metrics?: Context): Box {
  return isSection(node) ? frameBounds(node, metrics) : node.tableTitle ? tableBounds(node) : figureBounds(node)
}

export function exportLayout(board: CanvasDocument, metrics?: Context) {
  const nodes = new Map(board.nodes.map(node => [node.id, node]))
  const routes = crossedEdges(board.edges, nodes)
  const boxes = board.nodes.map(n => nodeBounds(n, metrics))
  const edges = board.edges.flatMap(edge => {
    const a = nodes.get(edge.fromNode), b = nodes.get(edge.toNode)
    if (!a || !b) return []
    const geometry = routes?.get(edge.id) ?? edgeGeometry(edge, a, b)
    const parts = geometry.points.map(p => ({ x: p.x, y: p.y, width: 0, height: 0 }))
    const tips = edgeTips(edge, geometry.points)
    // 短边上的粗端点可能超过整条线段。将标记尾部计入边界，横向描边在 32px 留白内。
    for (const { x, y, angle, depth } of tips) {
      parts.push({ x: x - depth * Math.cos(angle), y: y - depth * Math.sin(angle), width: 0, height: 0 })
    }
    const label = edge.label && captionLayout(edge, geometry.label, metrics)
    if (label && label.oversized) throw new CaptionLimitError()
    if (label) parts.push(captionBounds(geometry.label, geometry.labelAngle, label.box.width, label.box.height))
    const box = bounds(parts)!
    boxes.push(box)
    return [{ edge, ...geometry, tips, caption: label, box }]
  })
  const content = bounds(boxes) ?? { x: 0, y: 0, width: 576, height: 296 }
  return { x: content.x - 32, y: content.y - 32, width: content.width + 64, height: content.height + 64, edges }
}

export function pngLayout(board: CanvasDocument, options: ExportOptions = {}, metrics?: Context) {
  const { x, y, width: w, height: h, edges } = exportLayout(board, metrics)
  // 常规画板导出双倍分辨率。远距离元素和大分区同时受最长边、像素总量限制。
  const requested = options.scale && Number.isFinite(options.scale) && options.scale > 0 ? options.scale : 2
  const limit = Math.min(requested, 8192 / Math.max(w, h), Math.sqrt(12_000_000 / (w * h)))
  const width = Math.max(1, Math.floor(w * limit)), height = Math.max(1, Math.floor(h * limit))
  const scale = Math.min(width / w, height / h)
  return {
    x: x - (width / scale - w) / 2,
    y: y - (height / scale - h) / 2,
    width, height, scale, edges,
  }
}

type Context = CanvasRenderingContext2D
type Style = ReturnType<typeof nodeStyle>

function paintText(ctx: Context, text: string, box: Box, style: Style, top = false, padding = 0, prepared?: string[]) {
  if (!text) return
  const { x, y, width, height } = box
  const { size, align } = style
  const step = size * 1.4
  const gap = Math.min(padding, width / 4)
  ctx.save()
  ctx.beginPath()
  ctx.rect(x, y, width, height)
  ctx.clip()
  ctx.font = fontOf(style)
  ctx.textAlign = align
  ctx.fillStyle = style.ink
  const lines = prepared ?? wrapText(ctx, text, width - 2 * gap, Math.max(1, Math.floor(height / step)))
  const left = x + (align === 'center' ? width / 2 : align === 'right' ? width - gap : gap)
  const start = y + (top ? padding : (height - lines.length * step) / 2)
  lines.forEach((line, i) => {
    const middle = start + (i + 0.5) * step
    const tabs = prepared && line.includes('\t') ? tabbedCaption(ctx, line) : undefined
    if (!tabs) ctx.fillText(line, left, middle)
    if (!tabs && !style.underline && !style.strike) return
    const length = tabs?.width ?? ctx.measureText(line).width
    const x = left - (align === 'center' ? length / 2 : align === 'right' ? length : 0)
    if (tabs) {
      ctx.textAlign = 'left'
      for (const part of tabs.parts) if (part.text) ctx.fillText(part.text, x + part.x, middle)
      ctx.textAlign = align
    }
    const thickness = Math.max(1, size / 16)
    if (style.underline) ctx.fillRect(x, middle + size * 0.49, length, thickness)
    if (style.strike) ctx.fillRect(x, middle, length, thickness)
  })
  ctx.restore()
}

function paintTable(ctx: Context, node: CanvasNode, outline: Path2D) {
  if (node.tableTitle) {
    ctx.save()
    ctx.fillStyle = '#1f2329'
    ctx.font = fontOf({ size: 14, bold: false, italic: false })
    ctx.textAlign = 'left'
    const first = condensedTitle(node.tableTitle, node.width, text => ctx.measureText(text).width)
    if (first) ctx.fillText(first, 0, -28)
    ctx.restore()
  }
  const { layout, cells, style } = tableDrawing(node)
  for (const cell of cells) {
    if (cell.style.fill !== 'transparent') {
      const { x, y, width, height } = cell.box
      ctx.globalAlpha = cell.fillOpacity ?? 1
      ctx.fillStyle = cell.style.fill
      ctx.fillRect(x, y, width, height)
      ctx.globalAlpha = 1
    }
    if (!cell.text) continue
    const text = cell.textNode
    const area = cellTextBox(text, cell.box)
    ctx.save()
    ctx.translate(cell.box.x + cell.box.width / 2, cell.box.y + cell.box.height / 2)
    if (text.textAngle) ctx.rotate(text.textAngle * Math.PI / 180)
    ctx.translate(-area.width / 2, -area.height / 2)
    paintRichText(ctx, { ...text, width: area.width, height: area.height, textAngle: 0 })
    ctx.restore()
  }
  if (style.stroke) {
    ctx.globalAlpha = node.strokeOpacity ?? 1
    ctx.stroke(outline)
    ctx.stroke(new Path2D(tablePath(node, layout)))
  }
}

function paintFrameTitle(ctx: Context, node: CanvasNode) {
  const { text, box, ink } = frameTitle(node, undefined, ctx)
  const y = box.y - node.y
  ctx.beginPath()
  ctx.roundRect(0.5, y + 0.5, box.width - 1, box.height - 1, titleStyle.radius)
  ctx.fillStyle = titleStyle.fill
  ctx.fill()
  ctx.setLineDash([])
  ctx.lineWidth = 1
  ctx.strokeStyle = titleStyle.border
  ctx.stroke()
  ctx.fillStyle = ink
  ctx.textAlign = 'left'
  ctx.fillText(text, titleStyle.padding, y + box.height / 2)
}

function transformNode(ctx: Context, node: CanvasNode) {
  const { width: w, height: h } = node
  ctx.translate(node.x + w / 2, node.y + h / 2)
  if (node.angle) ctx.rotate(node.angle * Math.PI / 180)
  ctx.scale(node.flipX ? -1 : 1, node.flipY ? -1 : 1)
  ctx.translate(-w / 2, -h / 2)
}

function paintNode(ctx: Context, node: CanvasNode, image?: HTMLImageElement) {
  if (node.shape === 'anchor') return
  const shape = displayShape(node)
  const art = shape === 'emoji' && node.type === 'text' && node.material && materialDrawing(node.material, node.color)
  ctx.save()
  transformNode(ctx, node)
  if (art) {
    drawMaterial(ctx, art, node.width, node.height, image)
    ctx.restore()
    return
  }
  const style = nodeStyle(node)
  const figure = node.adjust && figureContour(node)
  const outline = new Path2D(figure?.path ?? nodePath(node))
  if (shape === 'pen') ctx.globalAlpha = style.opacity
  ctx.lineWidth = style.stroke
  ctx.strokeStyle = style.color
  ctx.setLineDash(dashPattern(style))
  if (shape === 'table') {
    paintTable(ctx, node, outline)
    ctx.restore()
    return
  }
  ctx.save()
  if (shape === 'sticky') {
    const { a, b } = ctx.getTransform()
    const scale = Math.hypot(a, b)
    ctx.shadowColor = 'rgb(28 36 59 / 14%)'
    ctx.shadowBlur = 8 * scale
    ctx.shadowOffsetY = 3 * scale
  }
  if (style.fill !== 'transparent') {
    ctx.globalAlpha *= node.fillOpacity ?? 1
    ctx.fillStyle = style.fill
    ctx.fill(outline)
    if (figure?.facets) {
      for (const facet of figure.facets) {
        ctx.fillStyle = 'rgba(0,0,0,' + facet.opacity + ')'
        ctx.fill(new Path2D(facet.path))
      }
    }
  }
  ctx.restore()
  if (style.stroke) {
    ctx.save()
    ctx.globalAlpha *= node.strokeOpacity ?? 1
    ctx.stroke(outline)
    ctx.restore()
  }
  if (isSection(node)) paintFrameTitle(ctx, node)
  else if (shape !== 'pen') {
    if (shape === 'emoji' && node.type === 'text' && isProjectSymbol(node.text)) {
      const side = Math.min(node.width, node.height)
      ctx.save()
      ctx.translate((node.width - side) / 2, (node.height - side) / 2)
      drawMarker(ctx, node.text, side)
      ctx.restore()
    } else if (node.runs?.length || node.highlight || node.textAngle || node.vertical || node.description !== undefined) paintRichText(ctx, node)
    else paintText(ctx, displayText(nodeText(node), node.list), textArea(node), style, shape === 'frame')
    if (node.signature && node.width >= 40 && node.height >= 22) {
      ctx.beginPath()
      ctx.arc(15, node.height - 15, 7, 0, Math.PI * 2)
      ctx.fillStyle = '#E6F1FD'
      ctx.fill()
      ctx.fillStyle = '#70A7C8'
      ctx.beginPath()
      ctx.arc(15, node.height - 17, 2, 0, Math.PI * 2)
      ctx.moveTo(12, node.height - 12)
      ctx.arc(15, node.height - 12, 3, Math.PI, 0)
      ctx.fill()
      paintText(ctx, node.signature, { x: 26, y: node.height - 22, width: node.width - 34, height: 14 },
        { ...style, ink: '#454953', size: 10, align: 'left', italic: false, bold: false, underline: false, strike: false })
    }
    if (node.mindMedia) {
      const media = node.mindMedia, box = mediaArea(node)
      ctx.save()
      ctx.translate(box.x + (media.flipX ? box.width : 0), box.y + (media.flipY ? box.height : 0))
      ctx.scale(media.flipX ? -1 : 1, media.flipY ? -1 : 1)
      if (media.kind === 'icon') {
        const icon = materialDrawing(media.symbol, media.color)
        if (icon) drawMaterial(ctx, icon, box.width, box.height, image)
        else drawMarker(ctx, media.symbol, box.width)
      } else paintFile(ctx, { ...box, id: node.id, type: 'file', file: media.file }, image)
      ctx.restore()
    }
  }
  ctx.restore()
}

function paintEdge(ctx: Context, { edge, tips, path, caption, label, labelAngle }: ReturnType<typeof pngLayout>['edges'][number]) {
  const style = edgeStyle(edge)
  ctx.save()
  ctx.lineWidth = style.stroke
  ctx.setLineDash(dashPattern(style))
  ctx.fillStyle = ctx.strokeStyle = style.color
  ctx.stroke(new Path2D(path))
  ctx.setLineDash([])
  for (const tip of tips) {
    ctx.save()
    ctx.translate(tip.x, tip.y)
    ctx.rotate(tip.angle)
    ctx.scale(tip.scale, tip.scale)
    ctx.lineWidth = tip.width
    if (tip.filled) ctx.fill(new Path2D(tip.path))
    else ctx.stroke(new Path2D(tip.path))
    ctx.restore()
  }
  if (caption && edge.label) {
    const { x, y, width, height } = caption.box
    if (labelAngle) {
      ctx.translate(label.x, label.y)
      ctx.rotate(labelAngle * Math.PI / 180)
      ctx.translate(-label.x, -label.y)
    }
    ctx.beginPath()
    ctx.roundRect(x, y, width, height, style.radius)
    ctx.fillStyle = style.fill
    ctx.fill()
    if (edge.runs?.length) {
      ctx.translate(x + captionPadding.x, y + captionPadding.y)
      paintRichText(ctx, captionText(edge, width - captionPadding.x * 2, height - captionPadding.y * 2))
    } else paintText(ctx, edge.label, caption.box, style, false, captionPadding.x, caption.lines)
  }
  ctx.restore()
}

// CSS 的 opacity 作用于整个元素。在离屏位图上合成后再设置透明度，避免描边、填充和文字重叠时加深。
// 仅分配当前元素覆盖的像素，保留端点和阴影需要的余量。
function composite(ctx: Context, layer: HTMLCanvasElement, box: Box, opacity: number, paint: (target: Context) => void) {
  if (!opacity) return
  if (opacity === 1) return paint(ctx)
  const { a, d, e, f } = ctx.getTransform()
  const x = Math.max(0, Math.floor((box.x - 48) * a + e))
  const y = Math.max(0, Math.floor((box.y - 48) * d + f))
  const right = Math.min(ctx.canvas.width, Math.ceil((box.x + box.width + 48) * a + e))
  const bottom = Math.min(ctx.canvas.height, Math.ceil((box.y + box.height + 48) * d + f))
  if (right <= x || bottom <= y) return
  layer.width = right - x
  layer.height = bottom - y
  const target = layer.getContext('2d')
  if (!target) throw new Error('无法创建透明图层。')
  target.setTransform(a, 0, 0, d, e - x, f - y)
  target.lineJoin = target.lineCap = 'round'
  target.textBaseline = 'middle'
  paint(target)
  ctx.save()
  ctx.resetTransform()
  ctx.globalAlpha = opacity
  ctx.drawImage(layer, x, y)
  ctx.restore()
}

async function loadImage(url?: string) {
  if (!url) return
  const image = new Image()
  image.src = url
  try {
    await image.decode()
    return image
  } catch {
    // 原件已移动或损坏时退化为文件名与提示。
    image.removeAttribute('src')
  }
}

function paintFile(ctx: Context, node: CanvasNode, image?: HTMLImageElement) {
  if (image) {
    const layout = imageLayout(node, image.naturalWidth, image.naturalHeight)
    const { target } = layout
    drawPicture(ctx, node, image, layout)
    if (node.stroke) {
      imagePath(ctx, node, target)
      ctx.lineWidth = node.stroke
      ctx.strokeStyle = node.color ?? '#1F2329'
      ctx.globalAlpha *= node.strokeOpacity ?? 1
      ctx.setLineDash(dashPattern({ dash: node.dash ?? 'solid', stroke: node.stroke }))
      ctx.stroke()
    }
    return
  }
  ctx.fillStyle = '#F1F4F8'
  ctx.fillRect(0, 0, node.width, node.height)
  const name = nodeText(node)
  const kind = previewType(name)?.startsWith('image/') ? '图片不可用' : extension(name).toUpperCase() || '附件'
  paintText(ctx, name + '\n' + kind, { ...node, x: 0, y: 0 }, { ...nodeStyle(node), size: 14, align: 'center' }, false, 10)
}

export async function exportBoard(board: CanvasDocument, assets: Attachment[], options: ExportOptions = {}): Promise<Blob> {
  const images = boardImages(assets)
  const canvas = document.createElement('canvas')
  const layer = document.createElement('canvas')
  const ctx = canvas.getContext('2d', { alpha: !!options.transparent })
  if (!ctx) throw new Error('无法创建导出画布。')
  try {
    const { x, y, width, height, scale, edges } = pngLayout(board, options, ctx)
    canvas.width = width
    canvas.height = height
    if (!options.transparent) {
      ctx.fillStyle = '#FFFFFF'
      ctx.fillRect(0, 0, width, height)
    }
    ctx.scale(scale, scale)
    ctx.translate(-x, -y)
    ctx.lineJoin = ctx.lineCap = 'round'
    ctx.textBaseline = 'middle'
    ctx.imageSmoothingQuality = 'high'
    const draw = (node: CanvasNode, image?: HTMLImageElement) => {
      // 笔迹只有一次描边，荧光笔不需要额外的位图。
      if (node.shape === 'pen' || node.opacity === undefined) paintNode(ctx, node, image)
      else composite(ctx, layer, nodeBounds(node, ctx), node.opacity, target => paintNode(target, node, image))
    }
    for (const node of board.nodes) if (node.shape === 'frame' || node.swimlane) draw(node)
    for (const item of edges) composite(ctx, layer, item.box, item.edge.opacity ?? 1, target => paintEdge(target, item))
    for (const node of board.nodes) {
      if (node.shape === 'frame' || node.swimlane) continue
      const path = node.type === 'file' ? node.file : node.mindMedia?.kind === 'image' ? node.mindMedia.file : undefined
      const icon = node.type === 'text' && node.shape === 'emoji' && node.material
        ? await iconParkBlob(node.material, node.color, Math.min(node.width, node.height) * scale)
        : node.mindMedia?.kind === 'icon' ? await iconParkBlob(node.mindMedia.symbol, node.mindMedia.color, node.mindMedia.size * scale) : undefined
      const vector = node.svgPreview && assets.find(a => a.path === path)
      const pixels = vector ? await localPixels(assetUrl(vector.id), true, AbortSignal.timeout(10000)).catch(() => undefined) : icon
      const url = pixels && URL.createObjectURL(pixels)
      let image: HTMLImageElement | undefined
      try {
        const src = url ?? (path && images.get(path))
        if (src) image = await loadImage(src)
        if (node.type === 'file') {
          composite(ctx, layer, nodeBounds(node, ctx), node.opacity ?? 1, target => {
            target.save()
            transformNode(target, node)
            paintFile(target, node, image)
            target.restore()
          })
        } else draw(node, image)
      } finally {
        image?.removeAttribute('src')
        if (url) URL.revokeObjectURL(url)
      }
    }
    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('无法生成 PNG 图片。')), 'image/png')
    })
  } finally {
    canvas.width = canvas.height = 0
    layer.width = layer.height = 0
  }
}
