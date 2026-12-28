import { limitFigureTip } from './figureGeometry'
import type { CanvasDocument, CanvasEdge, CanvasNode, Point } from '../../shared/board-types'
import { groupSelection, showDocument } from './boardCommands'
import { rotatedBox, type Guide } from './boardGeometry'
import { bounds, center, type Box } from './boardModel'
import type { MultiSelection } from './multiSelection'

type Size = 'width' | 'height' | 'both'
type Grid = Point & { order: string[]; columns: number; gap: Point }
export type BatchMode = { size?: Size; grid?: Grid }
export type BatchResult = { doc: CanvasDocument; mode: BatchMode; error?: string }
export type BatchAction =
  | { type: 'size'; size: Size; base?: string }
  | { type: 'resize'; id: string; corner: string; delta: Point; proportional?: boolean }
  | { type: 'move'; id: string; delta: Point }
  | { type: 'tidy' }
  | { type: 'swap'; id: string; target: string }
  | { type: 'gap'; axis: 'x' | 'y'; index: number; delta: number }

const key = (n: CanvasNode, complete?: Set<string>) =>
  n.group && (!complete || complete.has(n.id)) ? 'group:' + n.group : n.id

export function batchFocus(nodes: CanvasNode[], zoom: number, viewport: Point) {
  const at = center(bounds(nodes.map(rotatedBox))!)
  return { x: viewport.x / 2 - at.x * zoom, y: viewport.y / 2 - at.y * zoom, zoom }
}

function eligible(nodes: CanvasNode[], complete?: Set<string>): CanvasNode[] {
  // 泳道的标题是与分区同组的普通矩形，不能单独移走。
  const blocked = new Set(nodes.filter(n => n.locked || n.shape === 'frame' || n.swimlane).map(n => key(n)))
  const selected = new Map<string, CanvasNode>()
  for (const n of nodes) if (n.shape !== 'anchor' && !blocked.has(key(n))) selected.set(n.id, n)
  const result = [...selected.values()]
  const count = new Set(result.map(n => key(n, complete))).size
  return count >= 2 && count <= 100 ? result : []
}

export function batchNodes(nodes: CanvasNode[], multi?: MultiSelection): CanvasNode[] {
  if (multi?.locked) return []
  const complete = multi && new Set(multi.filters.find(f => f.kind === 'group')?.ids)
  return eligible(nodes, complete)
}

export function batchItems(nodes: CanvasNode[], doc?: CanvasDocument, selection?: string[]) {
  const selected = new Set(selection ?? nodes.map(n => n.id))
  const membership = doc && nodes.some(n => n.group) ? groupSelection(showDocument(doc), selected) : undefined
  const complete = membership && new Set([...membership.groups.values()].flat())
  const groups = new Map<string, CanvasNode[]>()
  for (const n of eligible(nodes.filter(n => selected.has(n.id)), complete)) {
    const id = key(n, complete)
    const members = groups.get(id) ?? []
    members.push(n)
    groups.set(id, members)
  }
  // 自由线本身也是组合成员。只有整组选中，才通过已选中的线补入隐藏锚点。
  const controls = new Map<string, CanvasEdge[]>()
  if (doc && membership && complete?.size) {
    if (membership.locked) return []
    const owner = new Map<string, string>()
    for (const item of membership.picked) {
      if (!item.group || !complete.has(item.id)) continue
      const id = 'group:' + item.group
      const members = groups.get(id)
      if (!members) continue
      for (const n of item.nodes) {
        if (n.shape === 'anchor' && !owner.has(n.id)) members.push(n)
        owner.set(n.id, id)
      }
    }
    for (const edge of doc.edges) {
      const group = owner.get(edge.fromNode)
      if (!edge.control || edge.locked || !group || group !== owner.get(edge.toNode)) continue
      if (!selected.has(edge.id) && (!selected.has(edge.fromNode) || !selected.has(edge.toNode))) continue
      const lines = controls.get(group) ?? []
      lines.push(edge)
      controls.set(group, lines)
    }
  }
  return [...groups].map(([id, members]) => {
    const n = members[0]
    const lines = controls.get(id) ?? []
    if (members.length === 1) return { ...n, members, lines }
    const boxes = members.map(rotatedBox)
    for (const line of lines) if (line.line !== 'straight') boxes.push({ ...line.control!, width: 0, height: 0 })
    return { ...n, ...bounds(boxes)!, angle: 0, members, lines }
  })
}

type Item = ReturnType<typeof batchItems>[number]

// 组合外框可以超过单个图形的尺寸上限。保留外框的精确比例，到写入各成员时再取整、校验。
function resizeItem(base: Item, { corner, delta, proportional }: Extract<BatchAction, { type: 'resize' }>): Box {
  const r = (base.angle ?? 0) * Math.PI / 180
  const cos = Math.cos(r), sin = Math.sin(r)
  const horizontal = corner.includes('w') ? -1 : corner.includes('e') ? 1 : 0
  const vertical = corner.includes('n') ? -1 : corner.includes('s') ? 1 : 0
  const dx = horizontal * (delta.x * cos + delta.y * sin)
  const dy = vertical * (delta.y * cos - delta.x * sin)
  let width = base.width + dx, height = base.height + dy
  if (proportional) {
    const scale = horizontal && Math.abs(dx) >= Math.abs(dy) ? width / base.width : height / base.height
    width = base.width * scale
    height = base.height * scale
  }
  const mx = horizontal * (width - base.width) / 2
  const my = vertical * (height - base.height) / 2
  const mid = center(base)
  return { x: mid.x + mx * cos - my * sin - width / 2, y: mid.y + mx * sin + my * cos - height / 2, width, height }
}

const outside = '排版后有图形超出画布坐标范围，已保留原布局。'
const sizeError = '排版后有图形的宽度或高度超出 1 至 10000 像素，已保留原布局。'
const validSize = (n: number) => n >= 1 - 1e-9 && n <= 10_000 + 1e-9

function update(doc: CanvasDocument, before: Item[], after: Item[]): CanvasDocument | string {
  const changes = new Map<string, Box>()
  const controls = new Map<string, Point>()
  for (const [i, item] of before.entries()) {
    const next = after[i]
    const sx = next.width / item.width, sy = next.height / item.height
    if (sx === 1 && sy === 1 && item.x === next.x && item.y === next.y) continue
    const move = (p: Point) => ({ x: next.x + (p.x - item.x) * sx, y: next.y + (p.y - item.y) * sy })
    for (const n of item.members) {
      // 单体按自身坐标轴缩放，组合按画布坐标轴缩放。斜向矩形非等比变换会变成平行四边形。
      const anchor = n.shape === 'anchor'
      const angle = item.members.length > 1 && !anchor ? Math.abs(n.angle ?? 0) : 0
      if (angle % 90 !== 0 && Math.abs(sx - sy) > 1e-9) {
        return '组合内有倾斜的图形，请按住 Shift 等比缩放，或先取消组合。'
      }
      const swap = angle % 180 === 90
      const w = anchor ? n.width : n.width * (swap ? sy : sx)
      const h = anchor ? n.height : n.height * (swap ? sx : sy)
      if (!validSize(w) || !validSize(h)) return sizeError
      const width = Math.round(w), height = Math.round(h)
      const p = move(anchor ? n : center(n))
      const x = Math.round(anchor ? p.x : p.x - width / 2)
      const y = Math.round(anchor ? p.y : p.y - height / 2)
      if (Math.abs(x) > 10_000_000 || Math.abs(y) > 10_000_000) return outside
      if (x !== n.x || y !== n.y || width !== n.width || height !== n.height) {
        changes.set(n.id, { x, y, width, height })
      }
    }
    for (const line of item.lines) {
      const p = move(line.control!)
      if (Math.abs(p.x) > 10_000_000 || Math.abs(p.y) > 10_000_000) return outside
      controls.set(line.id, p)
    }
  }
  if (!changes.size && !controls.size) return doc
  const edges = controls.size ? doc.edges.map(e => controls.has(e.id) ? { ...e, control: controls.get(e.id) } : e) : doc.edges
  return { ...doc, edges, nodes: doc.nodes.map(n => {
    const box = changes.get(n.id)
    if (!box) return n
    return limitFigureTip({ ...n, ...box, ...(n.autoWidth && n.width !== box.width && { autoWidth: false }) })
  }) }
}

function synchronize(items: Item[], size: Size, base?: Item) {
  const width = base?.width ?? Math.max(...items.map(n => n.width))
  const height = base?.height ?? Math.max(...items.map(n => n.height))
  return items.map(n => ({ ...n, width: size === 'height' ? n.width : width, height: size === 'width' ? n.height : height }))
}

function tracks(boxes: Box[], columns: number) {
  const widths = Array<number>(columns).fill(0)
  const heights = Array<number>(Math.ceil(boxes.length / columns)).fill(0)
  for (const [i, box] of boxes.entries()) {
    const c = i % columns, r = Math.floor(i / columns)
    widths[c] = Math.max(widths[c], box.width)
    heights[r] = Math.max(heights[r], box.height)
  }
  return { widths, heights }
}

function inferGrid(items: Item[]): Grid {
  // 先识别已有的行，再按行读取图形。只有堆在一处、没有可辨识分布时才采用方阵。
  const boxes = items.map(n => ({ ...rotatedBox(n), id: n.id })).sort((a, b) => a.y - b.y)
  const box = bounds(boxes)!
  const rows: typeof boxes[] = []
  for (const b of boxes) {
    const row = rows.at(-1)
    if (row && b.y - row[0].y <= row[0].height * .6) row.push(b)
    else rows.push([b])
  }
  const stacked = box.width <= Math.max(...boxes.map(b => b.width)) * 1.1
    && box.height <= Math.max(...boxes.map(b => b.height)) * 1.1
  const columns = stacked ? Math.ceil(Math.sqrt(items.length)) : Math.max(...rows.map(row => row.length))
  const ordered = rows.flatMap(row => row.sort((a, b) => a.x - b.x))
  const { widths, heights } = tracks(ordered, columns)
  const gaps = { x: [] as number[], y: [] as number[] }
  for (const [i, n] of ordered.entries()) {
    const c = i % columns, r = Math.floor(i / columns)
    if (c) gaps.x.push(n.x - ordered[i - 1].x - widths[c - 1])
    if (r) gaps.y.push(n.y - ordered[i - columns].y - heights[r - 1])
  }
  function gap(values: number[]) {
    const average = values.reduce((a, b) => a + b, 0) / (values.length || 1)
    return average < 0 ? 24 : Math.round(average)
  }
  return { x: box.x, y: box.y, order: ordered.map(n => n.id), columns, gap: { x: gap(gaps.x), y: gap(gaps.y) } }
}

function layout(items: Item[], grid: Grid) {
  const { columns, order, gap } = grid
  const index = new Map(order.map((id, i) => [id, i]))
  const boxes = new Map(items.map(n => [n.id, rotatedBox(n)]))
  const { widths, heights } = tracks(order.map(id => boxes.get(id)!), columns)
  function starts(start: number, sizes: number[], spacing: number) {
    const values = [start]
    for (const size of sizes) values.push(values.at(-1)! + size + spacing)
    return values
  }
  const xs = starts(grid.x, widths, gap.x), ys = starts(grid.y, heights, gap.y)
  const placed = items.map(n => {
    const i = index.get(n.id)!, box = boxes.get(n.id)!
    const x = n.x + xs[i % columns] - box.x, y = n.y + ys[Math.floor(i / columns)] - box.y
    return { ...n, x, y }
  })
  const guides: (Guide & { index: number })[] = []
  for (const axis of ['x', 'y'] as const) {
    const along = axis === 'x' ? xs : ys, across = axis === 'x' ? ys : xs
    const end = across.at(-1)! - (axis === 'x' ? gap.y : gap.x)
    along.slice(1, -1).forEach((p, index) => {
      guides.push({ axis, index, start: across[0], end, position: p - gap[axis] / 2 })
    })
  }
  return { placed, guides }
}

function matches(items: Item[], grid: Grid) {
  const ids = new Set(items.map(n => n.id))
  return ids.size === grid.order.length && grid.order.every(id => ids.has(id))
}

export function batchGuides(items: Item[], grid?: Grid) {
  return grid && matches(items, grid) ? layout(items, grid).guides : []
}

export function changeBatch(doc: CanvasDocument, nodes: CanvasNode[], mode: BatchMode, action: BatchAction, selection?: string[]): BatchResult {
  const items = batchItems(nodes, doc, selection)
  if (!items.length || (mode.grid && !matches(items, mode.grid))) return { doc, mode: {} }
  let { size, grid } = mode
  let next = items
  if (action.type === 'size') {
    if (action.size === size) return { doc, mode: { ...mode, size: undefined } }
    size = action.size
    next = synchronize(items, size, items.find(n => n.id === action.base))
  } else if (action.type === 'resize') {
    const base = items.find(n => n.id === action.id)
    if (!base) return { doc, mode }
    const resized = { ...base, ...resizeItem(base, action) }
    if (resized.width < 1 || resized.height < 1) return { doc, mode, error: sizeError }
    next = items.map(n => n === base ? resized : n)
    if (size) next = synchronize(next, size, resized)
  } else if (action.type === 'move') {
    next = items.map(n => n.id === action.id ? { ...n, x: n.x + action.delta.x, y: n.y + action.delta.y } : n)
  } else if (action.type === 'tidy') {
    if (grid) return { doc, mode: { size } }
    grid = inferGrid(items)
  } else if (grid && action.type === 'swap') {
    const order = [...grid.order]
    const a = order.indexOf(action.id), b = order.indexOf(action.target)
    if (a === b || a < 0 || b < 0) return { doc, mode }
    order[a] = action.target
    order[b] = action.id
    grid = { ...grid, order }
  } else if (grid && action.type === 'gap') {
    const { axis, index, delta } = action
    // 第 i 条间距线在第 i+1 个空隙的中心。按它到起点的距离换算，避免越往后拖得越快。
    const amount = Math.max(0, grid.gap[axis] + Math.round(delta / (index + .5)))
    grid = { ...grid, gap: { ...grid.gap, [axis]: amount } }
  }
  if (grid && action.type !== 'move') {
    const placed = layout(next, grid).placed
    if (action.type === 'resize') {
      const i = next.findIndex(n => n.id === action.id)
      const dx = next[i].x - placed[i].x, dy = next[i].y - placed[i].y
      // 基准前面可能还有其他同步缩放的列。平移整个网格，让基准的手柄留在指针下。
      grid = { ...grid, x: grid.x + dx, y: grid.y + dy }
      next = placed.map(n => ({ ...n, x: n.x + dx, y: n.y + dy }))
    } else next = placed
  }
  const result = update(doc, items, next)
  return typeof result === 'string' ? { doc, mode, error: result } : { doc: result, mode: { size, grid } }
}
