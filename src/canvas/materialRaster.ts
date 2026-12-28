import { isMaterial } from '../../shared/board-materials'
import sheetURL from './art/iconpark.svg?url'
import { avatarArt } from './avatarArt'
import { drawMarker } from './LocalMarkers'

const portraits = new Map(avatarArt.map(item => [item.id, item]))

function iconColor(color?: string) {
  return typeof color === 'string' && /^#[\da-f]{6}$/i.test(color) ? color : '#4E83FD'
}

export function materialDrawing(material: string, color?: string) {
  if (!isMaterial(material)) return
  const name = material.slice(material.indexOf(':') + 1)
  if (material.startsWith('iconpark:')) {
    return { kind: 'iconpark', name, ink: iconColor(color) } as const
  }
  if (material.startsWith('avatar:')) {
    const avatar = portraits.get(name)
    return avatar && { kind: 'avatar', name: avatar.name, layers: avatar.layers } as const
  }
  return { kind: 'marker', name } as const
}

export function materialBox(width: number, height: number) {
  const size = Math.min(width, height)
  return { x: (width - size) / 2, y: (height - size) / 2, size }
}

// 只解析随应用发布的固定格式图集。导出保留当前图标内部的 defs，避免引用外部 SVG。
export function iconParkSprite(sheet: string) {
  const symbols = new Map<string, string>()
  const pattern = /<symbol id="([a-z0-9-]+)" viewBox="0 0 48 48" fill="none">([\s\S]*?)<\/symbol>/g
  for (const [, id, body] of sheet.matchAll(pattern)) {
    const key = 'iconpark:' + id
    if (isMaterial(key)) symbols.set(key, body)
  }
  return (key: string, color: string | undefined, pixels: number) => {
    const body = symbols.get(key)
    if (!body) return
    const size = Math.max(1, Math.ceil(pixels))
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" fill="none" color="' + iconColor(color)
      + '" width="' + size + '" height="' + size + '">' + body + '</svg>'
  }
}

let sprite: Promise<ReturnType<typeof iconParkSprite>> | undefined

async function loadSprite() {
  const response = await fetch(sheetURL, { mode: 'same-origin', redirect: 'error', signal: AbortSignal.timeout(10000) })
  if (!response.ok) throw new Error('无法读取本地图标。')
  return iconParkSprite(await response.text())
}

export async function iconParkBlob(key: string, color: string | undefined, pixels: number) {
  if (!isMaterial(key) || !key.startsWith('iconpark:')) return
  sprite ??= loadSprite().catch(error => { sprite = undefined; throw error })
  const svg = (await sprite)(key, color, pixels)
  if (!svg) throw new Error('未找到本地图标。')
  return new Blob([svg], { type: 'image/svg+xml' })
}

export function drawMaterial(ctx: CanvasRenderingContext2D, art: NonNullable<ReturnType<typeof materialDrawing>>,
  width: number, height: number, image?: HTMLImageElement) {
  const { x, y, size } = materialBox(width, height)
  ctx.translate(x, y)
  if (art.kind === 'marker') return drawMarker(ctx, art.name, size)
  if (art.kind === 'iconpark') {
    if (!image) throw new Error('无法绘制本地图标。')
    return ctx.drawImage(image, 0, 0, size, size)
  }
  ctx.scale(size / 48, size / 48)
  ctx.lineCap = ctx.lineJoin = 'round'
  for (const { d, color, stroke } of art.layers) {
    if (stroke) {
      ctx.strokeStyle = color
      ctx.lineWidth = stroke
      ctx.stroke(new Path2D(d))
    } else {
      ctx.fillStyle = color
      ctx.fill(new Path2D(d))
    }
  }
}
