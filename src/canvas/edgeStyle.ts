import type { CanvasEdge, LineEnd } from '../../shared/board-types'

// 仅用于新建的连线。旧文件未显式保存的属性仍按原版样式解释。
export const connectorDefaults = {
  line: 'rounded', toEnd: 'openArrow', color: '#BBBFC4', stroke: 1, gap: 4,
} as const satisfies Partial<CanvasEdge>

export function connectorStyle(edge: CanvasEdge) {
  return {
    line: edge.line ?? (edge.mind ? 'curve' : 'straight'),
    fromEnd: edge.fromEnd ?? 'none', toEnd: edge.toEnd ?? (edge.mind ? 'none' : 'arrow'),
    jump: edge.jump ?? false, gap: edge.gap ?? 0,
  }
}

// 端点指向局部坐标的右侧，尖端在原点。空心符号在背面接入主线，透明导出时不需要白色遮罩。
const triangle = 'M0 0L-10 -5V5Z'
const diamond = 'M0 0L-5 -5L-10 0L-5 5Z'
const circle = 'M0 0a5 5 0 1 1-10 0a5 5 0 1 1 10 0Z'
const fork = 'M0 -6L-9 0L0 6M0 0H-9'
const bar = 'M-2 -6V6'
const ring = 'a4 4 0 1 1-8 0a4 4 0 1 1 8 0Z'
const marks: Record<LineEnd, { path: string; filled?: boolean; inset?: number }> = {
  none: { path: '' },
  openArrow: { path: 'M-9 -5.5L0 0L-9 5.5' },
  arrow: { path: triangle, filled: true },
  hollowArrow: { path: triangle, inset: 10 },
  diamond: { path: diamond, filled: true },
  hollowDiamond: { path: diamond, inset: 10 },
  circle: { path: circle, filled: true },
  cross: { path: 'M-9 -4.5L0 4.5M-9 4.5L0 -4.5' },
  hollowCircle: { path: circle, inset: 10 },
  bar: { path: bar },
  many: { path: fork },
  oneOrMany: { path: fork + 'H-12M-12 -6V6' },
  one: { path: bar + 'M-7 -6V6' },
  zeroOrMany: { path: fork + 'H-11M-11 0' + ring, inset: 19 },
  zeroOrOne: { path: bar + 'M0 0H-6M-6 0' + ring, inset: 14 },
}

export function endMark(type: LineEnd, stroke: number) {
  const { path, filled = false, inset = 0 } = marks[type]
  const scale = (6 + stroke * 2) / 10
  const depth = Math.max(inset, type === 'oneOrMany' ? 12 : 10) * scale
  return { path, filled, scale, depth, inset: inset * scale, width: Math.min(2.5, stroke / scale) }
}
