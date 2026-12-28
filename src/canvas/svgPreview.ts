const invalid = () => new Error('无法预览此 SVG，请使用静态图形。')

async function readSvg(source: Blob, signal?: AbortSignal) {
  signal?.throwIfAborted()
  if (!source.size || source.size > 2 * 1024 * 1024) throw invalid()
  const bytes = await source.arrayBuffer()
  signal?.throwIfAborted()
  let text: string
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    throw invalid()
  }
  // 在交给 XML 解析器前排除 DTD、自定义实体、外部样式指令和过大的文档树。
  if (/<!DOCTYPE|<!ENTITY|<\?(?!xml\s)|\0/i.test(text)) throw invalid()
  let tags = 0
  for (let i = text.indexOf('<'); i >= 0; i = text.indexOf('<', i + 1)) {
    if (++tags > 12_000) throw invalid()
  }
  return text
}

const ns = 'http://www.w3.org/2000/svg'
const tags = new Set(('svg title desc g defs path text tspan rect circle ellipse line polyline polygon ' +
  'linearGradient radialGradient stop clipPath').split(' '))
const props = new Set(('id viewBox version preserveAspectRatio x y x1 y1 x2 y2 width height cx cy r rx ry fx fy ' +
  'd points transform fill fill-opacity fill-rule stroke stroke-width stroke-opacity stroke-linecap stroke-linejoin ' +
  'stroke-dasharray stroke-dashoffset stroke-miterlimit opacity color clip-path clip-rule gradientTransform ' +
  'gradientUnits offset stop-color stop-opacity font-size font-weight font-family text-anchor dominant-baseline dx dy').split(' '))

// 仅将静态 SVG 交给隔离的图片解码器。下载原件、读取画板和导出均不会把源 XML 插入页面。
function staticDrawing(text: string) {
  const doc = new DOMParser().parseFromString(text, 'image/svg+xml')
  const root = doc.documentElement
  if (root.localName !== 'svg' || doc.doctype) throw invalid()
  const definitions = new Map<string, string>()
  const references: [string, string][] = []
  for (const el of doc.querySelectorAll('*')) {
    if (el.namespaceURI !== ns || !tags.has(el.localName) || (el !== root && el.localName === 'svg')) throw invalid()
    for (const attr of [...el.attributes]) {
      if (attr.namespaceURI === 'http://www.w3.org/2000/xmlns/') continue
      const { name, value } = attr
      if (attr.namespaceURI || !props.has(name) || /[\\@]|\/\*|:\/\//.test(value)) throw invalid()
      if (/url\s*\(/i.test(value)) {
        const key = /^url\(#([\w.-]+)\)$/.exec(value)?.[1]
        if (!key || !['fill', 'stroke', 'clip-path'].includes(name) || el.closest('clipPath')) throw invalid()
        references.push([name, key])
      }
      if (name === 'id') {
        if (definitions.has(value)) throw invalid()
        definitions.set(value, el.localName)
      }
    }
    let depth = 0
    for (let p = el.parentElement; p; p = p.parentElement) if (++depth > 48) throw invalid()
  }
  for (const [attr, id] of references) {
    const target = definitions.get(id)
    if (attr === 'clip-path' ? target !== 'clipPath' : !['linearGradient', 'radialGradient'].includes(target ?? '')) throw invalid()
  }
  const box = root.getAttribute('viewBox')?.trim().split(/[\s,]+/).map(Number)
  const dimension = (key: string, i: number) => {
    const raw = root.getAttribute(key)?.trim() ?? ''
    const n = /^(\d+(\.\d+)?|\.\d+)(px)?$/.test(raw) ? parseFloat(raw) : box?.[i]
    if (!n || !Number.isFinite(n) || n <= 0 || n > 1_000_000) throw invalid()
    return n
  }
  const w = dimension('width', 2), h = dimension('height', 3)
  const scale = Math.min(1, 4096 / Math.max(w, h))
  if (!box) root.setAttribute('viewBox', '0 0 ' + w + ' ' + h)
  root.setAttribute('width', String(Math.max(1, Math.round(w * scale))))
  root.setAttribute('height', String(Math.max(1, Math.round(h * scale))))
  return new Blob([new XMLSerializer().serializeToString(root)], { type: 'image/svg+xml' })
}

export async function rasterizeSvg(source: Blob, signal?: AbortSignal): Promise<Blob> {
  const text = await readSvg(source, signal)
  const url = URL.createObjectURL(staticDrawing(text))
  const img = new Image()
  const canvas = document.createElement('canvas')
  try {
    img.src = url
    await img.decode()
    signal?.throwIfAborted()
    canvas.width = img.naturalWidth
    canvas.height = img.naturalHeight
    if (!canvas.width || !canvas.height || Math.max(canvas.width, canvas.height) > 4096) throw invalid()
    const ctx = canvas.getContext('2d')
    if (!ctx) throw invalid()
    ctx.drawImage(img, 0, 0)
    const result = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve))
    signal?.throwIfAborted()
    if (!result) throw invalid()
    return result
  } finally {
    URL.revokeObjectURL(url)
    canvas.width = canvas.height = 0
  }
}
