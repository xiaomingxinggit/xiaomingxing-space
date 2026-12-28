import { topicRegion } from './mindGeometry'
import { figureContour } from './figureGeometry'
import type { CanvasEdge, CanvasNode, Dash, LineEnd, Point } from '../../shared/board-types'
import { validBoardLink } from '../../shared/canvas-format'
import { previewType } from '../../shared/attachments'
import type { Attachment } from '../../shared/vault'
import { direction, displayShape, endpoint, center, nearSide, tableLayout, type Box } from './boardModel'
import { rotatedBox } from './boardGeometry'
import { signatureHeight, stickySize } from './boardTypography'
import { connectorStyle, endMark } from './edgeStyle'
import { crossingPaths, edgeSections, edgeStroke } from './edgeStroke'
import { captionPosition, projectCaption } from './edgeCaption'
import { cornerRadius, shapePath } from './shapes'

export function boardImages(assets: Attachment[]) {
  const urls = new Map<string, string>()
  for (const asset of assets) {
    if (previewType(asset.path)?.startsWith('image/')) urls.set(asset.path, '/api/vault?asset=' + encodeURIComponent(asset.id))
  }
  return urls
}

type Style = Required<Pick<CanvasNode, 'fill' | 'color' | 'ink' | 'size' | 'stroke' | 'bold' | 'align'
  | 'italic' | 'underline' | 'strike' | 'dash' | 'opacity'>> & { radius: number }

function appearance(item: CanvasNode | CanvasEdge) {
  return {
    ink: item.ink ?? '#1F2329', italic: item.italic ?? false, dash: item.dash ?? 'solid',
  }
}

export function nodeStyle(node: CanvasNode): Style {
  const shape = displayShape(node) ?? 'text'
  const plain = ['text', 'emoji', 'anchor'].includes(shape)
  const noFill = shape === 'pen' || shape === 'leftBrace' || shape === 'rightBrace'
  const fill = plain || shape === 'frame' ? 'transparent'
    : shape === 'sticky' ? '#FFF2CA' : '#FFFFFF'
  const stroke = plain || shape === 'sticky' ? 0 : shape === 'table' || shape === 'frame' ? 1 : node.highlighter ? 16 : 2
  const align = shape === 'text' || shape === 'frame' ? 'left' : 'center'
  return {
    ...appearance(node),
    fill: noFill ? 'transparent' : node.fill ?? fill,
    color: node.color ?? (node.highlighter ? '#FFCC00' : shape === 'pen' ? '#1F2329' : '#646A73'),
    size: node.type === 'text' && node.autoSize ? stickySize(node, displayText(node.text, node.list)) : node.size ?? (shape === 'emoji' ? 50 : shape === 'table' ? 15 : 18),
    stroke: node.stroke ?? stroke,
    bold: node.bold ?? shape === 'frame',
    underline: node.underline ?? false, strike: node.strike ?? false,
    opacity: node.opacity ?? (node.highlighter ? 0.35 : 1),
    align: node.align ?? align,
    radius: node.squareCorners ? 0 : node.squareCorners === false ? Math.min(4, node.width / 2, node.height / 2) : cornerRadius(shape, node.width, node.height),
  }
}

export function edgeStyle(edge: CanvasEdge): Style & { fromEnd: LineEnd; toEnd: LineEnd; href?: string } {
  const href = validBoardLink(edge.href) ? edge.href : undefined
  return {
    ...appearance(edge), color: edge.color ?? '#646A73', fill: edge.fill ?? '#FFFFFF', size: edge.size ?? 14,
    stroke: edge.stroke ?? 2, opacity: edge.opacity ?? 1, bold: edge.bold ?? false,
    href, underline: !!(edge.underline || href), strike: edge.strike ?? false, align: edge.align ?? 'center', radius: 4,
    ...connectorStyle(edge),
  }
}

export function dashPattern({ dash, stroke }: { dash: Dash; stroke: number }) {
  if (!stroke || dash === 'solid') return []
  return dash === 'dotted' ? [0, stroke * 2.5] : [stroke * 4, stroke * 3]
}

export function nodeTransform(node: CanvasNode) {
  if (!node.angle && !node.flipX && !node.flipY) return
  return 'rotate(' + (node.angle ?? 0) + 'deg) scale(' + (node.flipX ? -1 : 1) + ', ' + (node.flipY ? -1 : 1) + ')'
}

export function listPrefix(list: CanvasNode['list'], i: number) {
  return list === 'quote' ? '│ ' : list === 'bullet' ? '• ' : list === 'number' ? i + 1 + '. ' : ''
}

export function displayText(text: string, list?: CanvasNode['list']) {
  if (!list || !text) return text
  return text.split(/\r\n?|\n/).map((line, i) => listPrefix(list, i) + line).join('\n')
}

export { descriptionArea, mediaArea } from './mindGeometry'

// 画布和 PNG 共用文本安全区，为标题、标注尾部和导图描述留出空间。
export function textArea(node: CanvasNode): Box {
  const box = node.adjust && figureContour(node)?.textBox
  if (box) return box
  const { shape, width: w, height: h } = node
  if (node.figureVersion && (shape === 'leftBrace' || shape === 'rightBrace')) {
    const margin = Math.min(8, (w - 1) * .1)
    const brace = (w - 1) * .146
    return { x: shape === 'leftBrace' ? margin : brace + margin, y: 0, width: Math.max(1, w - brace - margin * 2), height: h }
  }
  let inset = Math.min(10, w / 4), y = 0, bottom = 0, shift = 0
  switch (shape) {
    case 'sticky': bottom = signatureHeight(node); break
    case 'text': if (node.autoWidth !== undefined) inset = 0; break
    case 'emoji': inset = 0; break
    case 'frame': y = Math.min(10, h / 4); break
    case 'mind': return topicRegion(node)
    case 'diamond': case 'star': inset = w * 0.23; break
    case 'triangle': inset = w * 0.25; y = h * 0.35; break
    case 'rightTriangle': inset = w * 0.29; shift = -w * 0.22; y = h * 0.4; break
    case 'cylinder': y = h * 0.25; bottom = h * 0.08; break
    case 'ellipse': case 'capsule': case 'parallelogram': case 'trapezoid': case 'hexagon':
    case 'pentagon': case 'octagon': case 'process': case 'display': inset = w * 0.16; break
    case 'cloudCallout': case 'roundCallout': case 'speech': bottom = h * 0.2; inset = w * 0.13; break
    case 'document': case 'offPage': bottom = h * 0.16; break
    case 'multiDocument': y = h * 0.22; bottom = h * 0.18; inset = w * 0.16; shift = -w * 0.1; break
    case 'cloud': if (!node.figureVersion) y = h * 0.25; inset = w * 0.14; break
    case 'chevron': inset = w * 0.37; shift = w * 0.24; break
    case 'swallowArrow': inset = w * 0.27; break
    case 'leftArrow': case 'rightArrow': case 'doubleArrow': case 'pentagonArrow': inset = w * 0.19; break
    case 'cube': inset = w * 0.17; shift = -w * 0.11; y = h * 0.24; break
    case 'foldedNote': case 'processBox': y = h * 0.3; break
    case 'component': inset = w * 0.2; shift = w * 0.12; break
    case 'openStore': inset = w * 0.15; shift = w * 0.08; break
    case 'package': y = h * 0.22; break
    case 'spark': case 'person': case 'sixStar': case 'burst': inset = w * 0.25; break
    case 'interactionTab': inset = w * 0.16; shift = -w * 0.05; break
  }
  return { x: inset + shift, y, width: w - 2 * inset, height: h - y - bottom }
}

export function projectedSize(width: number, height: number, degrees = 0) {
  if (degrees % 180 === 0) return { width, height }
  if (degrees % 90 === 0) return { width: height, height: width }
  const a = degrees * Math.PI / 180
  const c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a))
  return { width: width * c + height * s, height: width * s + height * c }
}

// crop 相对原图绕自身中心旋转后的外接矩形，image 是旋转前图片在取景框内的位置。
export function imageLayout(node: CanvasNode, naturalWidth: number, naturalHeight: number) {
  const crop = node.crop ?? { x: 0, y: 0, width: 1, height: 1 }
  const box = projectedSize(naturalWidth, naturalHeight, node.cropAngle)
  const width = Math.max(1, crop.width * box.width), height = Math.max(1, crop.height * box.height)
  const x = Math.min(crop.x * box.width, box.width - width)
  const y = Math.min(crop.y * box.height, box.height - height)
  const scale = Math.min(node.width / width, node.height / height)
  return {
    source: { x, y, width, height },
    target: { x: (node.width - width * scale) / 2, y: (node.height - height * scale) / 2,
      width: width * scale, height: height * scale },
    image: { x: ((box.width - naturalWidth) / 2 - x) * scale, y: ((box.height - naturalHeight) / 2 - y) * scale,
      width: naturalWidth * scale, height: naturalHeight * scale },
  }
}

export { direction, endpoint } from './boardModel'

function extend(p: Point, dir: Point, length: number) {
  return { x: p.x + dir.x * length, y: p.y + dir.y * length }
}

function elbow(from: Box, to: Box, a: Point, b: Point, start: Point, end: Point) {
  const forward = (b.x - a.x) * start.x + (b.y - a.y) * start.y
  const backward = (a.x - b.x) * end.x + (a.y - b.y) * end.y
  const p = extend(a, start, 24), q = extend(b, end, 24)
  if (Math.abs(start.x) === Math.abs(end.x)) {
    const axis = start.x ? 'y' : 'x'
    const span = start.x ? 'height' : 'width'
    const sameSide = start.x === end.x && start.y === end.y
    const offset = Math.abs(a[axis] - b[axis])
    if (sameSide ? offset > Math.max(from[span], to[span]) / 2 : forward > 0) {
      const mid = extend(a, start, sameSide ? Math.max(forward, 0) + 24 : forward / 2)
      return [a, mid, start.x ? { x: mid.x, y: b.y } : { x: b.x, y: mid.y }, b]
    }
    // 背向的端口先向外延伸，再穿过两个节点的空隙。无空隙时从上方或左侧绕行。
    const low = Math.min(from[axis] + from[span], to[axis] + to[span])
    const high = Math.max(from[axis], to[axis])
    const bend = high > low ? (low + high) / 2 : Math.min(from[axis], to[axis]) - 24
    return [a, p, { ...p, [axis]: bend }, { ...q, [axis]: bend }, q, b]
  }
  if (forward >= 0 && backward >= 0) return [a, start.x ? { x: b.x, y: a.y } : { x: a.x, y: b.y }, b]
  return [a, p, start.x ? { x: p.x, y: q.y } : { x: q.x, y: p.y }, q, b]
}

const pair = (p: Point) => p.x + ' ' + p.y

const axis = (d: Point) => Math.abs(d.x) > Math.abs(d.y)
  ? { x: Math.sign(d.x), y: 0 } : { x: 0, y: Math.sign(d.y) }

function controlledElbow(a: Point, b: Point, start: Point, end: Point, c: Point) {
  const corner = (p: Point, d: Point) => d.x ? { x: c.x, y: p.y } : { x: p.x, y: c.y }
  const first = corner(a, start), last = corner(b, end)
  // 如果拖过两个端点的范围，让末段先伸出一截，避免到达控制点后沿原路折返。
  if (start.x === 0 && end.x === 0 && (c.x - a.x) * (c.x - b.x) > 0) {
    const q = extend(b, end, 24)
    return [a, first, c, { x: c.x, y: q.y }, q, b]
  }
  if (start.y === 0 && end.y === 0 && (c.y - a.y) * (c.y - b.y) > 0) {
    const q = extend(b, end, 24)
    return [a, first, c, { x: q.x, y: c.y }, q, b]
  }
  return [a, first, c, last, b]
}

// SVG、导出路径、箭头切线和标签都从同一组顶点或三次贝塞尔控制点得到。
function edgeRoute(edge: CanvasEdge, from: CanvasNode, to: CanvasNode) {
  const fromSide = edge.fromSide ?? nearSide(from, center(to))
  const toSide = edge.toSide ?? nearSide(to, center(from))
  const start = direction(from, fromSide), end = direction(to, toSide)
  const { line, gap } = connectorStyle(edge)
  const a = endpoint(from, fromSide, gap), b = endpoint(to, toSide, gap)
  const route = (points: Point[], bend: Point) => ({ points, bend, sections: edgeSections(edge, points) })
  const c = edge.control
  if (line === 'curve') {
    const length = Math.min(180, Math.max(16, Math.hypot(b.x - a.x, b.y - a.y) * 0.4))
    const p = extend(a, start, length), q = extend(b, end, length)
    if (c) {
      // 两段三次贝塞尔在手动控制点处共用切线，拖动手柄始终落在线上。
      const tangent = { x: (b.x - a.x) / 6, y: (b.y - a.y) / 6 }
      const points = [a, p, extend(c, tangent, -1), c, extend(c, tangent, 1), q, b]
      return route(points, c)
    }
    const label = { x: (a.x + 3 * (p.x + q.x) + b.x) / 8, y: (a.y + 3 * (p.y + q.y) + b.y) / 8 }
    return route([a, p, q, b], label)
  }
  if (line !== 'straight' && c) return route(controlledElbow(a, b, axis(start), axis(end), c), c)
  const points = line === 'straight' ? [a, b] : elbow(rotatedBox(from), rotatedBox(to), a, b, axis(start), axis(end))
  const lengths = points.slice(1).map((p, i) => Math.hypot(p.x - points[i].x, p.y - points[i].y))
  let distance = lengths.reduce((sum, length) => sum + length, 0) / 2
  let label = a
  for (const [i, length] of lengths.entries()) {
    if (length && distance <= length) {
      const p = points[i], q = points[i + 1]
      label = extend(p, { x: q.x - p.x, y: q.y - p.y }, distance / length)
      break
    }
    distance -= length
  }
  return route(points, label)
}

export function edgeGeometry(edge: CanvasEdge, from: CanvasNode, to: CanvasNode) {
  const { points, bend, sections } = edgeRoute(edge, from, to)
  // 标签跟随完整的线。空心箭头裁切和跨线跳弧都只改变描边。
  return { points, bend, ...edgeStroke(edge, points, sections), ...captionPosition(edge, sections, bend) }
}

export function dragCaption(edge: CanvasEdge, from: CanvasNode, to: CanvasNode, point: Point): Partial<CanvasEdge> {
  return projectCaption(edge, edgeRoute(edge, from, to).sections, point)
}

export function edgeTips(edge: CanvasEdge, points: Point[]) {
  const { fromEnd, toEnd, stroke } = edgeStyle(edge)
  const tip = (type: LineEnd, vertices: Point[]) => {
    if (type === 'none') return []
    const { x, y } = vertices[0]
    const next = vertices.find(p => p.x !== x || p.y !== y)
    if (!next) return []
    return [{ x, y, angle: Math.atan2(y - next.y, x - next.x), ...endMark(type, stroke) }]
  }
  return [...tip(fromEnd, points), ...tip(toEnd, points.toReversed())]
}

// 无跨线时由每条连线独立绘制，保留 React 对未变化图元的复用。
export function crossedEdges(edges: CanvasEdge[], nodes: Map<string, CanvasNode>) {
  if (edges.length < 2 || !edges.some(edge => edge.jump && edge.opacity !== 0)) return
  const routes = new Map<string, ReturnType<typeof edgeGeometry>>()
  for (const edge of edges) {
    const from = nodes.get(edge.fromNode), to = nodes.get(edge.toNode)
    if (from && to) routes.set(edge.id, edgeGeometry(edge, from, to))
  }
  crossingPaths(edges, routes)
  return routes
}

export function edgePath(edge: CanvasEdge, from: CanvasNode, to: CanvasNode): string {
  return edgeGeometry(edge, from, to).path
}

export function edgeLabelPoint(edge: CanvasEdge, from: CanvasNode, to: CanvasNode): Point {
  return edgeGeometry(edge, from, to).label
}

export function penPath(node: CanvasNode): string {
  if (!node.points?.length) return ''
  const points = node.points.map(([x, y]) => ({ x: x * node.width, y: y * node.height }))
  let path = 'M ' + pair(points[0])
  for (let i = 1; i < points.length - 1; i++) {
    const p = points[i], q = points[i + 1]
    path += ' Q ' + pair(p) + ' ' + pair({ x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 })
  }
  return path + ' L ' + pair(points[points.length - 1])
}

export function nodePath(node: CanvasNode) {
  const contour = node.adjust && figureContour(node)
  if (contour) return contour.path
  if (node.shape === 'pen') return penPath(node)
  if (node.mindShape === 'capsule') return shapePath('capsule', node.width, node.height)
  return shapePath(node.squareCorners ? 'rect' : displayShape(node) ?? 'text', node.width, node.height, node.squareCorners === false ? 4 : undefined, node.figureVersion)
}

export function tablePath(node: CanvasNode, { x, y } = tableLayout(node)) {
  let path = ''
  if (node.merges) {
    const owners = new Map<string, string>()
    for (const [key, [rows, cols]] of Object.entries(node.merges)) {
      const [r, c] = key.split(',').map(Number)
      for (let i = r; i < r + rows; i++) for (let j = c; j < c + cols; j++) owners.set(i + ',' + j, key)
    }
    function line(row: boolean, stops: number[], count: number) {
      for (let i = 1; i < count; i++) {
        const id = (j: number, k: number) => owners.get(row ? k + ',' + j : j + ',' + k)
        let start = 0
        for (let j = 0; j < stops.length; j++) {
          if (j + 1 < stops.length && (!id(j, i) || id(j, i) !== id(j, i - 1))) continue
          if (start !== j) path += row ? 'M' + stops[start] + ' ' + y[i] + 'H' + stops[j]
            : 'M' + x[i] + ' ' + stops[start] + 'V' + stops[j]
          start = j + 1
        }
      }
    }
    line(true, x, y.length - 1)
    line(false, y, x.length - 1)
    return path
  }
  for (let i = 1; i < y.length - 1; i++) path += 'M0 ' + y[i] + 'H' + node.width
  for (let i = 1; i < x.length - 1; i++) path += 'M' + x[i] + ' 0V' + node.height
  return path
}
