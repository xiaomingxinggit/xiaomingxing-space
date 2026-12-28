import type { CanvasNode } from '../../shared/board-types'
import type { Box } from './boardModel'
import { dashPattern, imageLayout } from './drawing'

export function ImageOutline({ node, box }: { node: CanvasNode; box: Box }) {
  if (!node.stroke) return null
  const { x, y, width, height } = box
  return <svg className="wb-vector" width={node.width} height={node.height} fill="none" stroke={node.color ?? '#1F2329'}
    strokeWidth={node.stroke} strokeOpacity={node.strokeOpacity} strokeLinecap="round"
    strokeDasharray={dashPattern({ dash: node.dash ?? 'solid', stroke: node.stroke }).join(' ') || undefined}
    style={{ position: 'absolute', inset: 0, overflow: 'visible', pointerEvents: 'none' }}>
    {node.cropMode === 'circle' ? <circle cx={x + width / 2} cy={y + height / 2} r={Math.min(width, height) / 2} />
      : <rect x={x} y={y} width={width} height={height} />}
  </svg>
}

export function imagePath(ctx: CanvasRenderingContext2D, node: CanvasNode, box: Box) {
  const { x, y, width, height } = box
  ctx.beginPath()
  if (node.cropMode === 'circle') ctx.arc(x + width / 2, y + height / 2, Math.min(width, height) / 2, 0, 2 * Math.PI)
  else ctx.rect(x, y, width, height)
}

export function drawPicture(ctx: CanvasRenderingContext2D, node: CanvasNode, pixels: ImageBitmap | HTMLImageElement,
  layout: ReturnType<typeof imageLayout>, out: Box = layout.target) {
  const { image, source, target } = layout
  const masked = !!node.cropAngle || node.cropMode === 'circle'
  if (masked) {
    ctx.save()
    imagePath(ctx, node, out)
    ctx.clip()
  }
  if (node.cropAngle) {
    ctx.translate(out.x, out.y)
    ctx.scale(out.width / target.width, out.height / target.height)
    ctx.translate(image.x + image.width / 2, image.y + image.height / 2)
    ctx.rotate(node.cropAngle * Math.PI / 180)
    ctx.drawImage(pixels, -image.width / 2, -image.height / 2, image.width, image.height)
  } else {
    ctx.drawImage(pixels, source.x, source.y, source.width, source.height, out.x, out.y, out.width, out.height)
  }
  if (masked) ctx.restore()
}
