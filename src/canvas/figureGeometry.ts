import type { CanvasNode, Point, Shape, Side } from '../../shared/board-types'

type Contour = {
  path: string
  facets?: { path: string; opacity: number }[]
  textBox?: Point & { width: number; height: number }
}

export function defaultAdjust(shape?: Shape): Point | undefined {
  switch (shape) {
    case 'trapezoid': return { x: 0.125, y: 0.25 }
    case 'cube': return { x: 0.74, y: 0.26 }
    case 'cloudCallout': return { x: 0.05, y: 0.96 }
    case 'roundCallout': return { x: 0.76, y: 1.2 }
  }
}

function control({ type, width, height, adjust }: CanvasNode) {
  if (type !== 'text' || !adjust || !Number.isFinite(adjust.x) || !Number.isFinite(adjust.y)) return
  if (width >= 1 && width <= 10_000 && height >= 1 && height <= 10_000) return adjust
}

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value))
}

function tipCoordinate(value: number, size: number) {
  const limit = Math.min(10_000, 10_000_000 / size)
  const ratio = clamp(value, -limit, limit)
  // 归一化后再乘尺寸，有些宽高会因浮点舍入超出文件上限。
  return Math.abs(ratio * size) > 10_000_000 ? ratio * (1 - Number.EPSILON) : ratio
}

// 常规缩放保留相对坐标。只有超长标注会在放大后触及文件的绝对坐标上限。
export function limitFigureTip(node: CanvasNode): CanvasNode {
  if (!node.adjust || node.shape !== 'cloudCallout' && node.shape !== 'roundCallout') return node
  const x = tipCoordinate(node.adjust.x, node.width), y = tipCoordinate(node.adjust.y, node.height)
  return x === node.adjust.x && y === node.adjust.y ? node : { ...node, adjust: { x, y } }
}

function calloutTip(x: number, y: number, current: Point, ellipse: boolean): Point {
  const center = x === 0.5 && y === 0.5
  const dx = (center ? current.x : x) - 0.5, dy = (center ? current.y : y) - 0.5
  const radius = ellipse ? Math.hypot(dx, dy) : Math.max(Math.abs(dx), Math.abs(dy))
  if (!center && radius >= 0.5) return { x, y }
  if (!radius) return { x: 0.5, y: 1 }
  return { x: 0.5 + dx / (2 * radius), y: 0.5 + dy / (2 * radius) }
}

// local 已撤销画布和节点变换，原点为选框左上角。
export function adjustFigure(node: CanvasNode, local: Point): CanvasNode {
  const current = control(node)
  if (!current || node.locked || !Number.isFinite(local.x) || !Number.isFinite(local.y)) return node
  const x = local.x / node.width, y = local.y / node.height
  let adjust: Point
  switch (node.shape) {
    case 'trapezoid': adjust = { x: clamp(x, 0, 0.375), y: 0.25 }; break
    case 'cube': adjust = { x: clamp(x, 0, 1), y: clamp(y, 0, 1) }; break
    case 'cloudCallout': case 'roundCallout':
      adjust = calloutTip(tipCoordinate(x, node.width), tipCoordinate(y, node.height), current, node.shape === 'cloudCallout')
      break
    default: return node
  }
  return adjust.x === current.x && adjust.y === current.y ? node : { ...node, adjust }
}

function textRegion(width: number, height: number, top = 0, inset = 0) {
  const x = Math.min(Math.max(10, inset), width / 4, Math.max(0, (width - 1) / 2))
  const y = Math.min(top, height - 1)
  return { x, y, width: Math.max(1, width - 2 * x), height: height - y }
}

function cube(w: number, h: number, x: number, y: number): Contour {
  const upper = `0 ${y}L${w - x} 0 ${w} 0`
  const side = `${w} ${h - y} ${x} ${h}`
  // 内部三条棱分别起笔，填充时不会因隐式闭合而在顶面挖出三角形。
  return {
    path: `M${upper} ${side} 0 ${h}ZM0 ${y}L${x} ${y}M${x} ${y}L${w} 0M${x} ${y}L${x} ${h}`,
    facets: [
      { path: `M${upper} ${x} ${y}Z`, opacity: 0.04 },
      { path: `M${x} ${y}L${w} 0 ${side}Z`, opacity: 0.08 },
    ],
    textBox: textRegion(x, h, y),
  }
}

type Tail = { a: Point; tip: Point; b: Point; side?: Side }

// 基座 a、尖角、基座 b 沿轮廓顺时针排列。绘制和连线共用同一组三角形顶点。
function calloutTail({ width: w, height: h, shape }: CanvasNode, adjust: Point): Tail | undefined {
  const x = tipCoordinate(adjust.x, w), y = tipCoordinate(adjust.y, h)
  const dx = x - 0.5, dy = y - 0.5
  const ellipse = shape === 'cloudCallout'
  const distance = ellipse ? Math.hypot(dx, dy) : Math.max(Math.abs(dx), Math.abs(dy))
  if (distance <= 0.5 + 1e-10) return
  const tip = { x: x * w, y: y * h }
  if (ellipse) {
    // 在单位圆上求基座半角，再按实际半径还原弦长。基点不越过尖角的两个切点。
    const rx = w / 2, ry = h / 2, angle = Math.atan2(dy, dx)
    const tangent = Math.hypot(rx * dy, ry * dx) / distance
    const half = Math.min(Math.asin(Math.min(0.5, 8 / tangent)), Math.acos(0.5 / distance))
    const base = (a: number) => ({ x: rx * (1 + Math.cos(a)), y: ry * (1 + Math.sin(a)) })
    return { a: base(angle - half), tip, b: base(angle + half) }
  }
  // 按中心方向换边，基座垂直对准尖角。接近两端时为圆角保留空间。
  const horizontal = Math.abs(dy) >= Math.abs(dx)
  const side = horizontal ? (dy < 0 ? 'top' : 'bottom') : (dx > 0 ? 'right' : 'left')
  const span = horizontal ? w : h
  const half = Math.min(8, span / 6)
  const center = clamp(horizontal ? tip.x : tip.y, 2 * half, span - 2 * half)
  const base = (pos: number) => horizontal ? { x: pos, y: dy < 0 ? 0 : h } : { x: dx > 0 ? w : 0, y: pos }
  const step = side === 'top' || side === 'right' ? half : -half
  return { a: base(center - step), tip, b: base(center + step), side }
}

// local 是以选框中心为原点、已撤销旋转和翻转的坐标。
export function hitCalloutTail(node: CanvasNode, local: Point): boolean {
  if (node.shape !== 'cloudCallout' && node.shape !== 'roundCallout') return false
  const adjust = control(node)
  const tail = adjust && calloutTail(node, adjust)
  if (!tail) return false
  const { a, tip, b } = tail
  const x = local.x + node.width / 2, y = local.y + node.height / 2
  const inside = (p: Point, q: Point) => (q.x - p.x) * (y - p.y) >= (q.y - p.y) * (x - p.x)
  if (inside(a, tip) && inside(tip, b) && inside(b, a)) return true
  // 只沿两条有限线段计入描边，避免长而细的尖角越过顶点后仍命中。
  const onStroke = (base: Point) => {
    const dx = base.x - tip.x, dy = base.y - tip.y
    const t = clamp(((x - tip.x) * dx + (y - tip.y) * dy) / (dx * dx + dy * dy), 0, 1)
    return Math.hypot(x - tip.x - t * dx, y - tip.y - t * dy) <= (node.stroke ?? 2) / 2 + 1e-8
  }
  return onStroke(a) || onStroke(b)
}

const point = ({ x, y }: Point) => `${x} ${y}`

function rectangularCallout(w: number, h: number, tail?: Tail): Contour {
  // 缩小时圆角半径不超过基座与角点之间的余量。
  const r = Math.min(6, w / 6, h / 6)
  const arc = `A${r} ${r} 0 0 1 `
  const edge = (side: Side) => tail?.side === side ? `L${point(tail.a)} ${point(tail.tip)} ${point(tail.b)}` : ''
  const path = `M${r} 0${edge('top')}H${w - r}${arc}${w} ${r}`
    + `${edge('right')}V${h - r}${arc}${w - r} ${h}`
    + `${edge('bottom')}H${r}${arc}0 ${h - r}`
    + `${edge('left')}V${r}${arc}${r} 0Z`
  return { path, textBox: textRegion(w, h) }
}

function ellipticalCallout(w: number, h: number, tail?: Tail): Contour {
  const rx = w / 2, ry = h / 2
  const width = Math.max(1, w * Math.SQRT1_2), height = Math.max(1, h * Math.SQRT1_2)
  const textBox = { x: (w - width) / 2, y: (h - height) / 2, width, height }
  const arc = `A${rx} ${ry} 0`
  if (!tail) {
    return { path: `M0 ${ry}${arc} 0 1 ${w} ${ry}${arc} 0 1 0 ${ry}Z`, textBox }
  }
  return { path: `M${point(tail.b)}${arc} 1 1 ${point(tail.a)}L${point(tail.tip)}Z`, textBox }
}

export function figureContour(node: CanvasNode): Contour | undefined {
  const adjust = control(node)
  if (!adjust) return
  const { width: w, height: h } = node
  switch (node.shape) {
    case 'trapezoid': {
      const inset = clamp(adjust.x, 0, 0.375) * w / 0.75
      // 顶边短于选框一半时，从两斜边相距半宽的位置起排。
      const top = inset > w / 4 ? h * (1 - w / (4 * inset)) : 0
      return { path: `M${inset} 0L${w - inset} 0 ${w} ${h} 0 ${h}Z`, textBox: textRegion(w, h, top, inset) }
    }
    case 'cube': return cube(w, h, clamp(adjust.x, 0, 1) * w, clamp(adjust.y, 0, 1) * h)
    case 'cloudCallout': case 'roundCallout': {
      const draw = node.shape === 'cloudCallout' ? ellipticalCallout : rectangularCallout
      return draw(w, h, calloutTail(node, adjust))
    }
  }
}
