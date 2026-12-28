import type { CanvasEdge, Point } from '../../shared/board-types'
import { connectorStyle, endMark } from './edgeStyle'

// 一段直线，或一段三次贝塞尔。圆角、端点留空、跨线和图片导出使用同一条路径。
export type Section = { a: Point; b: Point; p?: Point; q?: Point }
const pair = (p: Point) => p.x + ' ' + p.y
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)
const mix = (a: Point, b: Point, t: number): Point => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t })
const command = ({ p, q, b }: Section) =>
  p && q ? ' C ' + pair(p) + ' ' + pair(q) + ' ' + pair(b) : ' L ' + pair(b)

function elbowCorners(points: Point[]) {
  // 控制点可能位于直线段中间或与相邻顶点重合，先合并以免挤小圆角。
  const corners: Point[] = []
  for (const point of points) {
    const a = corners.at(-2), b = corners.at(-1)
    if (b && b.x === point.x && b.y === point.y) continue
    if (a && b && (b.x - a.x) * (point.x - b.x) + (b.y - a.y) * (point.y - b.y) > 0) corners.pop()
    corners.push(point)
  }
  return corners
}

function roundedSections(corners: Point[]) {
  const sections: Section[] = []
  let last = corners[0]
  const line = (b: Point) => {
    if (last.x !== b.x || last.y !== b.y) sections.push({ a: last, b })
    last = b
  }
  // 以两条切线上的控制点拟合四分之一圆，8px 半径时误差小于 0.003px。
  const k = 4 * (Math.SQRT2 - 1) / 3
  for (let i = 1; i < corners.length - 1; i++) {
    const prev = corners[i - 1], corner = corners[i], next = corners[i + 1]
    if (prev.x === next.x || prev.y === next.y) { line(corner); continue }
    const before = distance(corner, prev), after = distance(corner, next)
    const radius = Math.min(8, before / 2, after / 2)
    const a = mix(corner, prev, radius / before), b = mix(corner, next, radius / after)
    line(a)
    sections.push({ a, b, p: mix(a, corner, k), q: mix(b, corner, k) })
    last = b
  }
  line(corners.at(-1)!)
  return sections
}

function split({ a, b, p, q }: Section, t: number): [Section, Section] {
  if (!p || !q) {
    const mid = mix(a, b, t)
    return [{ a, b: mid }, { a: mid, b }]
  }
  const ap = mix(a, p, t), pq = mix(p, q, t), qb = mix(q, b, t)
  const left = mix(ap, pq, t), right = mix(pq, qb, t), mid = mix(left, right, t)
  return [{ a, b: mid, p: ap, q: left }, { a: mid, b, p: right, q: qb }]
}

// 仅在裁切极短连线、计算交点或定位说明时估算弧长。切割后仍使用原始曲线的控制点。
type Span = { a: Point; b: Point; start: number; length: number; index: number; t0: number; t1: number }
export function measure(sections: Section[], tolerance = 0.4) {
  const spans: Span[] = []
  let length = 0
  function step(section: Section, index: number, t0: number, t1: number) {
    const { a, b, p, q } = section
    if (p && q && t1 - t0 > 1 / 256 && (distance(p, mix(a, b, 1 / 3)) > tolerance || distance(q, mix(a, b, 2 / 3)) > tolerance)) {
      const [left, right] = split(section, 0.5)
      step(left, index, t0, (t0 + t1) / 2)
      step(right, index, (t0 + t1) / 2, t1)
      return
    }
    const size = distance(a, b)
    if (size) spans.push({ a, b, index, start: length, length: size, t0, t1 })
    length += size
  }
  sections.forEach((section, index) => step(section, index, 0, 1))
  return { sections, spans, length }
}

type Measure = ReturnType<typeof measure>
function locate({ spans }: Measure, at: number) {
  let lo = 0, hi = spans.length - 1
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (spans[mid].start + spans[mid].length < at) lo = mid + 1
    else hi = mid
  }
  const { index, t0, t1, start, length } = spans[lo]
  const t = t0 + (t1 - t0) * Math.max(0, Math.min(1, (at - start) / length))
  return { index, t, span: spans[lo] }
}

// 德卡斯特里奥分割后，切点两侧相邻控制点的连线就是切线。
export function strokePoint(route: Measure, at: number) {
  const { index, t, span } = locate(route, at)
  const [left, right] = split(route.sections[index], t)
  const a = left.q ?? span.a, b = right.p ?? span.b
  const size = distance(a, b)
  const tangent = size ? { x: (b.x - a.x) / size, y: (b.y - a.y) / size }
    : { x: (span.b.x - span.a.x) / span.length, y: (span.b.y - span.a.y) / span.length }
  return { point: left.b, tangent }
}

function portion(route: Measure, start: number, end: number) {
  const result: Section[] = []
  if (start >= end || !route.length) return result
  const from = locate(route, start), to = locate(route, end)
  for (let i = from.index; i <= to.index; i++) {
    const t0 = i === from.index ? from.t : 0, t1 = i === to.index ? to.t : 1
    if (t0 >= t1) continue
    const section = route.sections[i]
    const head = t1 === 1 ? section : split(section, t1)[0]
    result.push(t0 === 0 ? head : split(head, t0 / t1)[1])
  }
  return result
}

export function edgeSections(edge: CanvasEdge, points: Point[]) {
  const { line } = connectorStyle(edge)
  let sections: Section[] = []
  if (line === 'rounded') sections = roundedSections(elbowCorners(points))
  else if (line === 'curve') {
    for (let i = 0; i + 3 < points.length; i += 3) {
      sections.push({ a: points[i], p: points[i + 1], q: points[i + 2], b: points[i + 3] })
    }
  } else sections = points.slice(1).map((b, i) => ({ a: points[i], b }))
  return sections
}

// 标记沿端点切线摆放，主线也必须沿同一方向退到标记背面。按弧长回退会在急弯处留下缺口。
function insetTerminal(vertices: Point[], inset: number, curve: boolean) {
  if (!inset) return
  const [tip, next, following] = vertices
  const length = distance(tip, next)
  const back = mix(tip, next, inset / length)
  vertices[0] = back
  if (curve) {
    // 手动折返时，按另一控制柄伸到标记前方的距离留出弯曲空间。
    // 单个控制柄对曲线的最大权重为 4/9，外扩 48px 加半线宽仍在导出留白内。
    const forward = ((following.x - back.x) * (tip.x - next.x) + (following.y - back.y) * (tip.y - next.y)) / length
    const arm = vertices.length > 4 ? Math.max(16, Math.min(48, forward * 0.4)) : 16
    if (length < inset + arm) vertices[1] = mix(tip, next, (inset + arm) / length)
  } else if (following && length <= inset) {
    // 短边已被标记占满。从相邻边上提前转弯，给背面留出一段正交接线和两个 8px 圆角。
    const shoulder = mix(tip, next, (inset + 16) / length)
    const turn = mix(next, following, Math.min(0.5, 24 / distance(next, following)))
    const corner = tip.x === next.x ? { x: turn.x, y: shoulder.y } : { x: shoulder.x, y: turn.y }
    vertices.splice(1, 1, shoulder, corner, turn)
  }
}

// 两个端点靠近时，向内的控制柄最多伸到两背面的中垂线，避免曲线折回空心区域。
function limitHandle(a: Point, p: Point, b: Point) {
  const dx = b.x - a.x, dy = b.y - a.y
  const half = (dx * dx + dy * dy) / 2
  const projection = (p.x - a.x) * dx + (p.y - a.y) * dy
  return projection > half ? mix(a, p, half / projection) : p
}

export function edgeStroke(edge: CanvasEdge, points: Point[], sections = edgeSections(edge, points)) {
  const { fromEnd, toEnd, line } = connectorStyle(edge)
  const start = endMark(fromEnd, edge.stroke ?? 2).inset, end = endMark(toEnd, edge.stroke ?? 2).inset
  if (start || end) {
    // 裁切只影响描边，原始端点、拖动手柄与说明位置仍使用完整路径。
    if (distance(points[0], points.at(-1)!) <= start + end && measure(sections).length <= start + end) {
      sections = []
    } else {
      const vertices = line === 'curve' ? points.slice() : elbowCorners(points)
      insetTerminal(vertices, start, line === 'curve')
      if (end) {
        insetTerminal(vertices.reverse(), end, line === 'curve')
        vertices.reverse()
      }
      if (line === 'curve' && vertices.length === 4) {
        const [a, p, q, b] = vertices
        vertices[1] = limitHandle(a, p, b)
        vertices[2] = limitHandle(b, q, a)
      }
      sections = edgeSections(edge, vertices)
    }
  }
  return { sections, path: 'M ' + pair(sections[0]?.a ?? points[0]) + sections.map(command).join('') }
}

type Jump = { at: number; radius: number; z: number; start?: number; part?: string }
type SpanGroup = {
  lo: number; hi: number; left: number; right: number; top: number; bottom: number
  first?: SpanGroup; second?: SpanGroup
}
type CrossingRoute = Measure & { group: SpanGroup }

// 按路径顺序二分采样段。整条曲线的包围盒即使重叠，通常也只有少数局部区间需要求交。
function spanGroup(spans: Span[], lo = 0, hi = spans.length): SpanGroup {
  if (hi - lo > 4) {
    const mid = (lo + hi) >> 1
    const first = spanGroup(spans, lo, mid), second = spanGroup(spans, mid, hi)
    return { lo, hi, first, second, left: Math.min(first.left, second.left), right: Math.max(first.right, second.right),
      top: Math.min(first.top, second.top), bottom: Math.max(first.bottom, second.bottom) }
  }
  let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity
  for (let i = lo; i < hi; i++) {
    const { a, b } = spans[i]
    left = Math.min(left, a.x, b.x)
    right = Math.max(right, a.x, b.x)
    top = Math.min(top, a.y, b.y)
    bottom = Math.max(bottom, a.y, b.y)
  }
  // 粗筛留出浮点舍入余量，精确交点仍按原始坐标计算。
  return { lo, hi, left: left - 1e-6, right: right + 1e-6, top: top - 1e-6, bottom: bottom + 1e-6 }
}

function crossings(over: CrossingRoute, under: CrossingRoute, radius: number, z: number, hits: Jump[],
  upper = over.group, lower = under.group) {
  if (lower.left > upper.right || lower.top > upper.bottom || lower.right < upper.left || lower.bottom < upper.top) return
  if (upper.first && upper.hi - upper.lo >= lower.hi - lower.lo) {
    crossings(over, under, radius, z, hits, upper.first, lower)
    crossings(over, under, radius, z, hits, upper.second!, lower)
    return
  }
  if (lower.first) {
    crossings(over, under, radius, z, hits, upper, lower.first)
    crossings(over, under, radius, z, hits, upper, lower.second!)
    return
  }
  for (let i = upper.lo; i < upper.hi; i++) for (let j = lower.lo; j < lower.hi; j++) {
    const a = over.spans[i], b = under.spans[j]
    const ax = a.b.x - a.a.x, ay = a.b.y - a.a.y, bx = b.b.x - b.a.x, by = b.b.y - b.a.y
    const cross = ax * by - ay * bx
    if (Math.abs(cross) < 0.1 * a.length * b.length) continue
    const dx = b.a.x - a.a.x, dy = b.a.y - a.a.y
    const t = (dx * by - dy * bx) / cross, s = (dx * ay - dy * ax) / cross
    if (t < 0 || t > 1 || s < 0 || s > 1) continue
    const at = a.start + t * a.length, other = b.start + s * b.length
    if (at > radius + 1 && at < over.length - radius - 1 && other > 1 && other < under.length - 1) {
      hits.push({ at, radius, z })
    }
  }
}

function jumpPart(route: Measure, last: number, at: number, radius: number) {
  const first = route.sections[0]
  let a: Point, b: Point, parts: string[]
  if (route.sections.length === 1 && !first.p) {
    // 单段直线的弧长和参数成正比，不必为每个交点构造两次分割结果。
    a = mix(first.a, first.b, (at - radius) / route.length)
    b = mix(first.a, first.b, (at + radius) / route.length)
    parts = [' L ' + pair(a)]
  } else {
    const before = portion(route, last, at - radius)
    const { index, t } = locate(route, at + radius)
    a = before.at(-1)!.b
    b = split(route.sections[index], t)[0].b
    parts = before.map(command)
  }
  const r = distance(a, b) / 2
  if (r < radius * 0.8) return
  const forward = Math.abs(b.x - a.x) > Math.abs(b.y - a.y) ? b.x > a.x : b.y > a.y
  parts.push(' A ' + r + ' ' + r + ' 0 0 ' + (forward ? 1 : 0) + ' ' + pair(b))
  return parts.join('')
}

function jumpPath(route: Measure, hits: Jump[]) {
  const path = ['M ' + pair(route.sections[0].a)]
  let last = 0
  // 单独更新的交点可能排在旧交点之后。同一位置仍按原图层顺序选择半径。
  for (const hit of hits.sort((a, b) => a.at - b.at || a.z - b.z)) {
    const { at, radius } = hit
    // 相邻采样段共用同一交点，只画一次。过近的交点不能让路径倒退。
    if (at - radius <= last + 1) continue
    // 交点和前一跳的终点都没动时，复用这段曲线和跳弧的 SVG 指令。
    const part = hit.start === last ? hit.part : jumpPart(route, last, at, radius)
    if (!part) continue
    hit.start = last
    hit.part = part
    path.push(part)
    last = at + radius
  }
  return path.join('') + portion(route, last, route.length).map(command).join('')
}

type Line = {
  id: string; z: number; jump?: boolean; stroke: number
  left: number; right: number; top: number; bottom: number
  base: string; sections: Section[]; route?: CrossingRoute; hits?: Jump[]
}
export type CrossingCache = (Line | undefined)[]

function sampled(line: Line) {
  if (line.route) return line.route
  const route = measure(line.sections)
  line.route = { ...route, group: spanGroup(route.spans) }
  return line.route
}

function lineHits(over: Line, candidates: Line[], changed: Set<number>) {
  const hits: Jump[] = []
  // 两线均开启时只让上层跨越。包围盒相交才采样。
  for (const under of candidates) {
    if (under === over || (under.jump && under.z > over.z)
      || under.left > over.right || under.top > over.bottom || under.right < over.left || under.bottom < over.top) continue
    const radius = Math.max(6, 3 + (under.stroke + over.stroke) / 2)
    crossings(sampled(over), sampled(under), radius, under.z, hits)
  }
  // 保存未合并的交点，移走遮挡线后，被舍弃的相邻跳弧可能重新出现。
  if (over.hits) {
    if (!hits.length && !over.hits.some(hit => changed.has(hit.z))) return over.hits
    for (const hit of over.hits) if (!changed.has(hit.z)) hits.push(hit)
  }
  return hits
}

export function crossingPaths(edges: CanvasEdge[], routes: Map<string, ReturnType<typeof edgeStroke>>, cache?: CrossingCache) {
  const lines: Line[] = [], updated: Line[] = []
  const changed = new Set<number>()
  edges.forEach((edge, z) => {
    const path = routes.get(edge.id), old = cache?.[z]
    if (!path?.sections.length || edge.opacity === 0) {
      if (cache && old) {
        changed.add(z)
        cache[z] = undefined
      }
      return
    }
    const { sections } = path
    // routeCache 仅在端点、描边、跨线开关和层序都不变时复用原来的 sections。
    if (old?.sections === sections) {
      lines.push(old)
      return
    }
    let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity
    for (const { a, b, p, q } of sections) {
      for (const pt of [a, b, p, q]) if (pt) {
        left = Math.min(left, pt.x)
        right = Math.max(right, pt.x)
        top = Math.min(top, pt.y)
        bottom = Math.max(bottom, pt.y)
      }
    }
    const line: Line = { id: edge.id, z, jump: edge.jump, stroke: edge.stroke ?? 2,
      left, right, top, bottom, sections, base: path.path }
    lines.push(line)
    if (cache) {
      changed.add(z)
      updated.push(line)
      cache[z] = line
    }
  })
  // 极密的导入图中交点数可能呈平方增长。超出单帧预算的线路下次按需重算。
  let remaining = 65_536
  for (const over of lines) {
    if (!over.jump) continue
    const hits = lineHits(over, over.hits ? updated : lines, changed)
    if (hits !== over.hits) {
      const route = routes.get(over.id)!
      const path = hits.length ? jumpPath(sampled(over), hits) : over.base
      // 导出和新建路径可以直接写回。复用的路径仍可能被上一帧引用。
      if (!cache || changed.has(over.z)) route.path = path
      else if (route.path !== path) routes.set(over.id, { ...route, path })
    }
    if (cache) {
      over.hits = hits.length <= remaining ? hits : undefined
      remaining -= over.hits?.length ?? 0
    }
  }
  if (cache) for (const line of lines) {
    const count = line.route?.spans.length ?? 0
    if (count > remaining) line.route = undefined
    else remaining -= count
  }
}
