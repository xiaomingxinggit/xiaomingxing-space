import { clamp } from './boardModel'

export type Color = { hue: number; saturation: number; brightness: number; opacity?: number }
export type ColorControl = 'panel' | 'hue' | 'opacity'
export type ColorField = 'HEX' | 'R' | 'G' | 'B'

const byte = (value: number) => Math.round(value).toString(16).padStart(2, '0').toUpperCase()

function normalizeHex(input: string) {
  const text = input.trim().replace(/^#/, '').toUpperCase()
  if (/^[0-9A-F]{6}$/.test(text)) return '#' + text
  if (/^[0-9A-F]{3}$/.test(text)) return '#' + text.replace(/./g, '$&$&')
}

export function rgbChannels(hex: string) {
  return [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16))
}

export function colorFromHex(hex: string, opacity?: number, lastHue = 0): Color {
  const [r, g, b] = rgbChannels(normalizeHex(hex) ?? '#FFFFFF')
  const max = Math.max(r, g, b), delta = max - Math.min(r, g, b)
  // 灰阶没有色相，保留用户选择，方便继续调整饱和度。
  let hue = lastHue
  if (delta) {
    const sector = max === r ? (g - b) / delta : max === g ? 2 + (b - r) / delta : 4 + (r - g) / delta
    hue = (sector * 60 + 360) % 360
  }
  return { hue, saturation: max ? delta / max : 0, brightness: max / 255,
    opacity: opacity === undefined ? undefined : clamp(opacity, 0, 1) }
}

export function colorHex({ hue, saturation, brightness }: Color) {
  const sector = hue / 60
  const chroma = brightness * saturation
  const x = chroma * (1 - Math.abs(sector % 2 - 1))
  const rgb = [
    [chroma, x, 0], [x, chroma, 0], [0, chroma, x],
    [0, x, chroma], [x, 0, chroma], [chroma, 0, x],
  ][Math.floor(sector) % 6]
  return '#' + rgb.map(n => byte((n + brightness - chroma) * 255)).join('')
}

export function colorAt(color: Color, control: ColorControl, x: number, y = 0): Color {
  const position = clamp(x, 0, 1)
  if (control === 'hue') return { ...color, hue: position * 360 }
  if (control === 'opacity') return { ...color, opacity: Math.round(position * 100) / 100 }
  return { ...color, saturation: position, brightness: clamp(1 - y, 0, 1) }
}

export function colorByKey(color: Color, control: ColorControl, key: string): Color | undefined {
  const vertical = key === 'ArrowUp' || key === 'ArrowDown' || key === 'PageUp' || key === 'PageDown'
  const channel = control === 'panel' ? vertical ? 'brightness' : 'saturation' : control
  const scale = channel === 'hue' ? 1 : 100
  const max = channel === 'hue' ? 360 : 100
  let value = Math.round((color[channel] ?? 1) * scale)
  switch (key) {
    case 'Home': value = 0; break
    case 'End': value = max; break
    case 'PageUp': value += 10; break
    case 'PageDown': value -= 10; break
    case 'ArrowUp': case 'ArrowRight': value++; break
    case 'ArrowDown': case 'ArrowLeft': value--; break
    default: return
  }
  return { ...color, [channel]: clamp(value, 0, max) / scale }
}

export function editHex(hex: string, key: ColorField, raw: string): string | undefined {
  if (key === 'HEX') return normalizeHex(raw)
  const value = raw.trim()
  if (!/^\d{1,3}$/.test(value) || Number(value) > 255) return
  const start = 1 + 2 * 'RGB'.indexOf(key)
  return hex.slice(0, start) + byte(Number(value)) + hex.slice(start + 2)
}
