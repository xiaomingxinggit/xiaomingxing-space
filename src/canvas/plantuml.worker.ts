import * as viz from '@viz-js/viz'
import { DOMImplementation, XMLSerializer } from '@xmldom/xmldom'
import { renderToString } from '@plantuml/core'

// TeaVM 使用 XML 节点拼装 SVG，用画布计算字宽。提供纯内存文档，不授予访问应用页面的能力。
const xml = new DOMImplementation().createDocument(null, '')
const context = new OffscreenCanvas(1, 1).getContext('2d')!
const create = xml.createElementNS.bind(xml)
const element = xml.createElement.bind(xml)
Object.assign(xml, {
  body: element('body'),
  createElement: (tag: string) => tag === 'canvas' ? new OffscreenCanvas(1, 1) : element(tag),
  createElementNS: (ns: string, tag: string) => {
    const item = create(ns, tag)
    if (tag === 'svg') Object.assign(item, { style: {} })
    if (tag === 'text') Object.assign(item, { getBBox() {
      context.font = (parseFloat(item.getAttribute('font-size') ?? '') || 14) + 'px ' + (item.getAttribute('font-family') || 'sans-serif')
      const m = context.measureText(item.textContent ?? '')
      return { x: -m.actualBoundingBoxLeft, y: -m.fontBoundingBoxAscent, width: m.width,
        height: m.fontBoundingBoxAscent + m.fontBoundingBoxDescent }
    } })
    return item
  },
})
Object.assign(globalThis, {
  window: { _measureCtx: context },
  document: xml, XMLSerializer, PLANTUML_VIZ: viz,
  PLANTUML_STDLIB_LOADER: () => Promise.reject(new Error('请使用本机内置的图形。')),
})

self.onmessage = ({ data }: MessageEvent<string>) => {
  try {
    renderToString(data.split('\n'), svg => {
      if (/data-diagram-type="ERROR"|<text[^>]*>\s*Syntax Error\?|>PlantUML version \$version\$/i.test(svg))
        self.postMessage({ error: 'PlantUML 语法错误，请检查图表类型和结束标记。' })
      else self.postMessage({ svg })
    }, error => self.postMessage({ error: String(error) }), { maxSvgSize: 8192 })
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.message : 'PlantUML 无法解析这段代码。' })
  }
}
