import type { CanvasEdge, Point } from '../../shared/board-types'
import type { Box } from './boardModel'
import { fontOf, nextTab } from './boardTypography'
import { captionText } from './captionStyle'
import { captionWords, measureRichRows } from './richLayout'
import { measure, strokePoint, type Section } from './edgeStroke'

export const captionPadding = { x: 8, y: 4 }
const textWidth = 240 - 2 * captionPadding.x
const graphemes = new Intl.Segmenter('zh', { granularity: 'grapheme' })
const maxRows = 65_536, maxLength = 262_144
const layoutCache = new WeakMap<CanvasEdge, ReturnType<typeof captionRows> & { height?: number }>()
let measurement: CanvasRenderingContext2D | null | undefined

export class CaptionLimitError extends RangeError {
  constructor() { super('连线说明过长，请缩短后再导出或打印。') }
}

export function captionBounds(center: Point, angle: number, width: number, height: number): Box {
  const radians = angle * Math.PI / 180
  const cos = Math.abs(Math.cos(radians)), sin = Math.abs(Math.sin(radians))
  const w = width * cos + height * sin, h = height * cos + width * sin
  return { x: center.x - w / 2, y: center.y - h / 2, width: w, height: h }
}

// Canvas 的 fillText 会把 Tab 当成一个空格，需要按制表位分段绘制。
export function tabbedCaption(ctx: CanvasRenderingContext2D, line: string) {
  const space = ctx.measureText(' ').width
  let width = 0
  const parts = line.split('\t').map((text, i) => {
    const x = i ? nextTab(width, space) : 0
    width = x + ctx.measureText(text).width
    return { text, x }
  })
  return { width, parts }
}

// 普通短说明只测一次。超宽段落按词折行，单个长词再按字素拆分。
function captionRows(text: string, size: number, ctx?: CanvasRenderingContext2D | null) {
  const lines: string[] = []
  let longest = 0
  const widths = new Map<string, number>()
  function width(value: string) {
    const known = widths.get(value)
    if (known !== undefined) return known
    const measured = ctx ? ctx.measureText(value).width : value.length * size
    if (widths.size < 1024) widths.set(value, measured)
    return measured
  }
  // 极端输入仍由浏览器显示原文。交互测量有界，导出方检查标记，禁止输出半份说明。
  const oversized = () => ({ lines, longest: textWidth, oversized: true })
  if (text.length > maxLength) return oversized()
  for (const paragraph of text.split(/\r\n?|\n/, maxRows + 1)) {
    if (lines.length >= maxRows) return oversized()
    if (paragraph.length <= 1024 && !paragraph.includes('\t') && width(paragraph) <= textWidth) {
      longest = Math.max(longest, width(paragraph))
      lines.push(paragraph)
      continue
    }
    let line = '', used = 0
    function wrap() {
      lines.push(line)
      line = ''
      used = 0
      longest = textWidth
    }
    for (const word of captionWords(paragraph)) {
      if (word === '\t') {
        if (line && nextTab(used, width(' ')) > textWidth) wrap()
        used = nextTab(used, width(' '))
        line += word
      } else if (word.length <= 1024 && width(word) <= textWidth) {
        if (line && used + width(word) > textWidth) wrap()
        used += width(word)
        line += word
      } else {
        if (line) wrap()
        let previous = ''
        for (const { segment } of graphemes.segment(word)) {
          // 同一个词跨行时仍按相邻字素的字距断行，避免为每个新字符重复测量整行。
          const advance = width(previous + segment) - width(previous)
          if (line && used + advance > textWidth) wrap()
          used += advance
          line += segment
          previous = segment
          if (lines.length >= maxRows) return oversized()
        }
      }
      if (lines.length >= maxRows) return oversized()
    }
    longest = Math.max(longest, used)
    lines.push(line)
  }
  return { lines, longest, oversized: false }
}

// 画面保留可选择的原文。拖动、编辑、选框与 PNG 使用同一字体和内边距测量。
export function captionLayout(edge: CanvasEdge, center: Point, ctx?: CanvasRenderingContext2D) {
  const size = edge.size ?? 14
  if (!ctx && typeof document !== 'undefined') measurement ??= document.createElement('canvas').getContext('2d')
  const metrics = ctx ?? measurement
  if (metrics) metrics.font = fontOf({ ...edge, size })
  // 拖动时同一条连线的文字与字体不变，只需重算中心位置。
  const cached = ctx ? undefined : layoutCache.get(edge)
  let rows = cached
  if (!rows && edge.runs?.length && metrics && (edge.label?.length ?? 0) <= maxLength) {
    const layout = measureRichRows(metrics, captionText(edge), textWidth, maxRows)
    rows = { lines: [], longest: layout.width, height: layout.height, oversized: layout.count > maxRows }
  }
  rows ??= captionRows(edge.label ?? '', size, metrics)
  if (!ctx && !cached && metrics) layoutCache.set(edge, rows)
  const { lines, longest, oversized } = rows
  const width = Math.min(textWidth, Math.ceil(longest)) + 2 * captionPadding.x
  const height = (rows.height ?? (oversized ? maxRows : lines.length) * size * 1.4) + 2 * captionPadding.y
  return { lines, oversized, box: captionBounds(center, 0, width, height) }
}

function nearest(route: ReturnType<typeof measure>, target: Point) {
  let best = Infinity, at = 0, radius = 0
  for (const { a, b, start, length, index } of route.spans) {
    const x = (b.x - a.x) / length, y = (b.y - a.y) / length
    const along = Math.max(0, Math.min(length, (target.x - a.x) * x + (target.y - a.y) * y))
    const distance = Math.hypot(target.x - a.x - x * along, target.y - a.y - y * along)
    if (distance < best) {
      best = distance
      at = start + along
      radius = route.sections[index].p ? length : 0
    }
  }
  if (!radius || best === 0) return at
  // 弦上的投影只定位到采样段。再在原曲线上二分，找到指针与曲线的连线垂直于切线的位置。
  let lo = Math.max(0, at - radius), hi = Math.min(route.length, at + radius)
  for (let i = 0; i < 12; i++) {
    const mid = (lo + hi) / 2
    const { point, tangent } = strokePoint(route, mid)
    if ((target.x - point.x) * tangent.x + (target.y - point.y) * tangent.y > 0) lo = mid
    else hi = mid
  }
  return lo === 0 ? 0 : hi === route.length ? hi : (lo + hi) / 2
}

export function captionPosition(edge: CanvasEdge, sections: Section[], bend: Point) {
  const original = { label: bend, labelAngle: 0 }
  if (edge.labelAt === undefined && !edge.labelOffset && !edge.labelAlong) return original
  const route = measure(sections, 0.05)
  if (!route.length) return original
  const at = edge.labelAt === undefined ? nearest(route, bend) : edge.labelAt * route.length
  const { point, tangent: { x, y } } = strokePoint(route, at)
  const anchor = edge.labelAt === undefined ? bend : point, offset = edge.labelOffset ?? 0
  const label = { x: anchor.x - y * offset, y: anchor.y + x * offset }
  const angle = x < 0 ? Math.atan2(-y, -x) : Math.atan2(y, x)
  return { label, labelAngle: edge.labelAlong ? angle * 180 / Math.PI || 0 : 0 }
}

export function projectCaption(edge: CanvasEdge, sections: Section[], target: Point) {
  const route = measure(sections, 0.05)
  if (!route.length) return { labelAt: 0.5, labelOffset: 0 }
  let at = nearest(route, target)
  const { point, tangent: { x, y } } = strokePoint(route, at)
  const offset = (target.y - point.y) * x - (target.x - point.x) * y
  const { width, height } = captionLayout(edge, point).box
  // 将文字框投影到法线上，拖到线旁时最多留 4px 间隙。
  const extent = edge.labelAlong ? height : Math.abs(y) * width + Math.abs(x) * height
  const limit = Math.min(200, extent / 2 + 4)
  const labelOffset = Math.abs(offset) <= 5 ? 0 : Math.max(-limit, Math.min(limit, offset))
  if (sections.length === 1 && !sections[0].p && Math.abs(offset) > limit) {
    // 斜直线限制间距后，沿线继续跟随指针在主轴上的位置。
    const a = sections[0].a
    at = Math.abs(x) > Math.abs(y) ? (target.x - a.x + y * labelOffset) / x
      : (target.y - a.y - x * labelOffset) / y
  }
  const snap = Math.min(6, route.length / 10)
  let centered = Math.abs(at - route.length / 2) <= snap
  if (centered && labelOffset && sections.length > 1) {
    // 经过拐角时法向会改变。吸附距离还需检查文字中心，避免跳到另一条边上。
    const mid = strokePoint(route, route.length / 2)
    centered = Math.hypot(mid.point.x - point.x + (y - mid.tangent.y) * labelOffset,
      mid.point.y - point.y + (mid.tangent.x - x) * labelOffset) <= snap
  }
  return { labelAt: centered ? 0.5 : Math.max(0, Math.min(1, at / route.length)), labelOffset }
}
