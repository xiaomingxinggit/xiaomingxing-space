import { useEffect, useState } from 'react'
import { nativeSource, type DiagramSource } from '../../shared/diagram-source'
import MermaidWorker from './mermaid.worker?worker'
import PlantWorker from './plantuml.worker?worker'

export type DiagramImage = { file: File; width: number; height: number; url: string }
type Render = { code: string; kind: DiagramSource['kind']; preview?: DiagramImage; error?: string }

// 只处理内置引擎的输出。以隔离的图片解码器绘制，原始 XML 不进入页面或附件库。
async function bitmap(kind: DiagramSource['kind'], svg: string): Promise<DiagramImage> {
  if (!svg || svg.length > 5_000_000 || /<!DOCTYPE|<!ENTITY|<script|<foreignObject|<image\b|<iframe|<object|@import/i.test(svg))
    throw new Error('图表过大或包含不支持的嵌入内容。')
  const root = new DOMParser().parseFromString(svg, 'image/svg+xml').documentElement
  if (root.localName !== 'svg' || root.querySelector('parsererror')) throw new Error('无法读取生成的图表。')
  const view = root.getAttribute('viewBox')?.trim().split(/[\s,]+/).map(Number)
  const w = view?.[2] ?? parseFloat(root.getAttribute('width') ?? '')
  const h = view?.[3] ?? parseFloat(root.getAttribute('height') ?? '')
  if (!(w > 0 && h > 0) || Math.max(w, h) > 8192) throw new Error('图表尺寸超出范围，请拆分后重试。')
  const fit = Math.min(2, 4096 / Math.max(w, h), Math.sqrt(12_000_000 / (w * h)))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(w * fit))
  canvas.height = Math.max(1, Math.round(h * fit))
  if (!view) root.setAttribute('viewBox', '0 0 ' + w + ' ' + h)
  root.setAttribute('width', String(canvas.width))
  root.setAttribute('height', String(canvas.height))
  root.style.maxWidth = 'none'
  root.style.width = canvas.width + 'px'
  root.style.height = canvas.height + 'px'
  const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(root)], { type: 'image/svg+xml' }))
  try {
    const image = new Image()
    image.src = url
    await image.decode()
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('无法生成图片。')
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height)
    const png = await new Promise<Blob | null>(done => canvas.toBlob(done, 'image/png'))
    if (!png) throw new Error('无法生成图表。')
    const name = kind === 'mermaid' ? 'Mermaid' : 'PlantUML'
    const file = new File([png], name + '-' + crypto.randomUUID().slice(0, 8) + '.png', { type: 'image/png' })
    return { file, width: Math.ceil(w), height: Math.ceil(h), url: URL.createObjectURL(file) }
  } finally {
    URL.revokeObjectURL(url)
    canvas.width = canvas.height = 0
  }
}

export function useNativeDiagram(kind: DiagramSource['kind'], code: string, active: boolean) {
  const [result, setResult] = useState<Render>()
  useEffect(() => {
    setResult(undefined)
    if (!active) return
    let source: string
    try { source = nativeSource(kind, code) }
    catch (e) { setResult({ kind, code, error: (e as Error).message }); return }
    let stopped = false, worker: Worker | undefined, preview: DiagramImage | undefined, timeout: number
    function finish(error?: string) {
      window.clearTimeout(timeout)
      worker?.terminate()
      if (stopped) return
      stopped = true
      setResult({ kind, code, error: error?.slice(0, 320), preview })
    }
    const delay = window.setTimeout(() => {
      try {
        worker = kind === 'mermaid' ? new MermaidWorker() : new PlantWorker()
        timeout = window.setTimeout(() => finish('渲染超时，请拆分图表。'), 12000)
        worker.onerror = () => finish('本机绘图引擎加载失败，请刷新后重试。')
        worker.onmessage = async ({ data }) => {
          if (data.error) return finish(String(data.error))
          try {
            const image = await bitmap(kind, data.svg)
            if (stopped) return URL.revokeObjectURL(image.url)
            preview = image
            finish()
          } catch (e) { finish((e as Error).message) }
        }
        worker.postMessage(source)
      } catch { finish('无法启动本机绘图引擎。') }
    }, 320)
    return () => {
      stopped = true
      window.clearTimeout(delay)
      window.clearTimeout(timeout)
      worker?.terminate()
      if (preview) URL.revokeObjectURL(preview.url)
    }
  }, [active, code, kind])
  return active && result?.code === code && result.kind === kind ? result : undefined
}
