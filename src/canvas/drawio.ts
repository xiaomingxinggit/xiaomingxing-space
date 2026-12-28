import type { CanvasDocument, Point } from '../../shared/board-types'
import { inflateDrawio } from './drawioData'
import { drawioLabel } from './drawioLabel'
import { drawioDocument, type DrawioCell } from './drawioModel'

const invalid = () => new Error('Draw.io XML 格式无效，请选择完整的 .drawio 或 .xml 文件。')

function xmlRoot(text: string) {
  // 拒绝 DTD、处理指令和其他命名空间，既不展开自定义实体，也不解析 SVG 或 HTML 资源。
  if (!text || /<!DOCTYPE|<!ENTITY|<\?(?!xml\s)|\sxmlns[:=]|\sxmlns\s+=/i.test(text)) throw invalid()
  let count = 0
  for (let i = text.indexOf('<'); i !== -1; i = text.indexOf('<', i + 1)) {
    if (++count > 40000) throw new Error('Draw.io XML 结构过大，请拆分后导入。')
  }
  const doc = new DOMParser().parseFromString(text, 'application/xml')
  if (doc.getElementsByTagName('parsererror').length) throw invalid()
  return doc.documentElement
}

function number(element: Element, key: string) {
  const value = element.getAttribute(key)
  if (value === null) return
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(value) || Math.abs(Number(value)) > 10_000_000) {
    throw new Error('Draw.io 图元坐标或尺寸无效。')
  }
  return Number(value)
}

function point(element: Element): Point {
  if (element.tagName !== 'mxPoint' || element.childElementCount) throw invalid()
  return { x: number(element, 'x') ?? 0, y: number(element, 'y') ?? 0 }
}

function flag(element: Element, key: string) {
  const value = element.getAttribute(key)
  if (value === null) return
  if (value === '1' || value === 'true') return true
  if (value === '0' || value === 'false') return false
  throw invalid()
}

function readCell(wrapper: Element): DrawioCell {
  const wrapped = wrapper.tagName === 'object' || wrapper.tagName === 'UserObject'
  const cell = wrapped ? wrapper.firstElementChild : wrapper
  if (cell?.tagName !== 'mxCell' || (wrapped && wrapper.childElementCount !== 1)) throw invalid()
  const edge = flag(cell, 'edge'), vertex = flag(cell, 'vertex')
  if (edge && vertex) throw invalid()
  const style = cell.getAttribute('style') ?? ''
  const value = wrapper.getAttribute('label') ?? cell.getAttribute('value') ?? ''
  // 只提取文件内的页 ID。外链和 Draw.io 的动作脚本不会被复制到本地画板。
  const link = wrapper.getAttribute('link') ?? cell.getAttribute('link') ?? ''
  const pageLink = /^data:page\/id,(.+)$/.exec(link)?.[1]
  if (value.length > 65536 || style.length > 65536) throw new Error('Draw.io 单个图元的文字或样式过长，请拆分后导入。')
  const result: DrawioCell = {
    id: wrapper.getAttribute('id') ?? cell.getAttribute('id') ?? '',
    kind: edge ? 'edge' : vertex ? 'vertex' : 'layer', style, pageLink,
    parent: cell.getAttribute('parent') ?? undefined, hidden: flag(cell, 'visible') === false,
    source: cell.getAttribute('source') ?? undefined, target: cell.getAttribute('target') ?? undefined,
    ...(/(?:^|;)\s*html\s*=\s*1\s*(?:;|$)/.test(style) ? drawioLabel(value) : { text: value }),
  }
  const geometry = cell.firstElementChild
  if (!geometry) return result
  if (geometry.tagName !== 'mxGeometry' || cell.childElementCount > 1) throw invalid()
  result.relative = flag(geometry, 'relative')
  result.x = number(geometry, 'x')
  result.y = number(geometry, 'y')
  result.width = number(geometry, 'width')
  result.height = number(geometry, 'height')
  for (const part of geometry.children) {
    const name = part.getAttribute('as')
    if (name === 'offset' || name === 'sourcePoint' || name === 'targetPoint') {
      if (result[name]) throw invalid()
      result[name] = point(part)
    } else if (name === 'points' && part.tagName === 'Array' && !result.points) result.points = Array.from(part.children, point)
    else if (name !== 'alternateBounds' || part.tagName !== 'mxRectangle' || part.childElementCount) throw invalid()
  }
  return result
}

function readModel(model: Element, limit: number) {
  if (model.tagName !== 'mxGraphModel' || model.textContent.trim()) throw invalid()
  if (model.hasAttribute('backgroundImage') || model.firstElementChild?.tagName === 'defs') {
    throw new Error('Draw.io 离线导入不支持背景图片或共享图形定义。')
  }
  const root = model.firstElementChild
  if (root?.tagName !== 'root' || model.childElementCount !== 1) throw invalid()
  if (root.childElementCount > limit) throw new Error('Draw.io 图元和分组过多，请拆分后导入。')
  return Array.from(root.children, readCell)
}

export async function parseDrawio(text: string): Promise<CanvasDocument> {
  const limit = 4 * 1024 * 1024
  let remaining = limit - new Blob([text]).size
  if (remaining < 0) throw new Error('Draw.io 文件超过 4 MB，请拆分后导入。')
  const root = xmlRoot(text.trim())
  let cellsLeft = 5000
  if (root.tagName === 'mxGraphModel') return drawioDocument([{ cells: readModel(root, cellsLeft) }])
  const diagrams = root.tagName === 'mxfile' ? root.children : [root]
  if (!diagrams.length || diagrams.length > 500) throw invalid()
  const pages = []
  for (const diagram of diagrams) {
    if (diagram.tagName !== 'diagram' || diagram.childElementCount > 1) throw invalid()
    const id = diagram.getAttribute('id')
    let model = diagram.firstElementChild
    const data = diagram.textContent.trim()
    if (model) {
      if (data) throw invalid()
    } else {
      if (data.startsWith('<')) model = xmlRoot(data)
      else {
        // 用解压后的实际字节数替换该页 Base64 字符，未压缩页和其他页仍计入总量。
        const page = await inflateDrawio(data, remaining + data.length)
        remaining = page.remaining
        model = xmlRoot(page.xml.trim())
      }
    }
    const cells = readModel(model, cellsLeft)
    cellsLeft -= cells.length
    pages.push({ id: id ?? undefined, name: diagram.getAttribute('name') ?? undefined, cells })
  }
  return drawioDocument(pages)
}
