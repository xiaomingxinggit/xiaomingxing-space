import { projectColors, projectSymbols } from '../../shared/board-symbols'
import './localMarkers.css'

// 共用 24 × 24 的路径，优先级数字在屏幕、打印和 PNG 中都不依赖本机字体。
type Layer = { d: string; color: string; stroke?: number }
const disc = 'M12 0a12 12 0 1 1 0 24a12 12 0 1 1 0-24Z'
const flag = 'M3 2.5Q3 1 4.5 1C10 1 13 5 20 2Q21.5 1.4 21.5 3V14C15 18 11 12.5 5.4 14V22a1.2 1.2 0 1 1-2.4 0Z'
const levels = [
  'M12 6v7m0 4.5v.1',
  'M12 6C6.7 6 6.7 18 12 18S17.3 6 12 6Z',
  'M9 8.5 12.5 6v12',
  'M8.5 9.4C8.5 5 15.5 4.8 15.5 9Q15.5 11.5 8.3 18h7.5',
  'M8.7 7.7C10.8 4.6 15.3 6 15.3 8.8Q15.3 11.7 11.7 11.7C18.7 11.7 15.7 21.5 8.4 16.5',
  'M14.3 18V6h-.5l-6.5 8h9.4',
  'M15.4 6H9.3l-.6 5.4C17.4 7.6 18.2 21.1 8.5 17',
  'M15 6.6C8 3 5 18 12 18a3.7 3.7 0 1 0-3.6-4.5',
  'M8 6h8l-5.5 12',
  'M12 11.5c-4.5 0-4.5-5.5 0-5.5s4.5 5.5 0 5.5c5.1 0 5.1 6.5 0 6.5s-5.1-6.5 0-6.5Z',
]
const artwork = new Map<string, Layer[]>()
const colors = Object.values(projectColors)
projectSymbols.优先级.forEach((symbol, i) => artwork.set(symbol, [
  { d: disc, color: colors[Math.max(i - 1, 0)] },
  { d: levels[i], color: '#FFFFFF', stroke: i === 0 ? 2.8 : 2.2 },
]))
projectSymbols.标签.forEach((symbol, i) => artwork.set(symbol, [{ d: disc, color: colors[i] }]))
projectSymbols.旗帜.forEach((symbol, i) => artwork.set(symbol, [{ d: flag, color: colors[i] }]))
projectSymbols.进度.forEach((symbol, i) => {
  const color = projectColors.绿色
  const layers: Layer[] = [{ d: disc, color: i === 8 ? color : '#D4F5D6' }]
  if (i === 8) layers.push({ d: 'M6 12.4 10.2 16.5 18.2 8', color: '#FFFFFF', stroke: 2.6 })
  else if (i > 0) {
    const angle = i * Math.PI / 4
    const x = 12 + 12 * Math.sin(angle), y = 12 - 12 * Math.cos(angle)
    layers.push({ d: 'M12 12V0A12 12 0 ' + (i > 4 ? 1 : 0) + ' 1 ' + x + ' ' + y + 'Z', color })
  }
  artwork.set(symbol, layers)
})

const emojiFont = '"Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif'
export function Marker({ symbol }: { symbol: string }) {
  const layers = artwork.get(symbol)
  return <svg className="wb-marker" viewBox="0 0 24 24" width="100%" height="100%" role="img" aria-label={symbol}
    strokeLinecap="round" strokeLinejoin="round">
    {layers ? layers.map(({ d, color, stroke }, i) => <path key={i} d={d}
      fill={stroke ? 'none' : color} stroke={stroke ? color : undefined} strokeWidth={stroke} />)
      : <text x="12" y="19" textAnchor="middle" fontSize="20" fontFamily={emojiFont} fill="#1F2329">{symbol}</text>}
  </svg>
}

export function drawMarker(ctx: CanvasRenderingContext2D, symbol: string, size: number): void {
  const layers = artwork.get(symbol)
  ctx.save()
  try {
    ctx.scale(size / 24, size / 24)
    if (!layers) {
      ctx.fillStyle = '#1F2329'
      ctx.font = '20px ' + emojiFont
      ctx.textAlign = 'center'
      ctx.textBaseline = 'alphabetic'
      ctx.fillText(symbol, 12, 19)
      return
    }
    ctx.setLineDash([])
    ctx.lineCap = ctx.lineJoin = 'round'
    for (const { d, color, stroke } of layers) {
      if (stroke) {
        ctx.strokeStyle = color
        ctx.lineWidth = stroke
        ctx.stroke(new Path2D(d))
      } else {
        ctx.fillStyle = color
        ctx.fill(new Path2D(d))
      }
    }
  } finally {
    ctx.restore()
  }
}
