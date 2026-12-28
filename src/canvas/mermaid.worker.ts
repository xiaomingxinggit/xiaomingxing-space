import mermaid from 'mermaid'

// 只在选择原生渲染后启动此线程。SVG 不挂载到页面。
self.onmessage = async ({ data }: MessageEvent<string>) => {
  try {
    mermaid.initialize({ startOnLoad: false, securityLevel: 'stricter', maxTextSize: 48000, maxEdges: 500 })
    const { svg } = await mermaid.render('localDiagram', data)
    self.postMessage({ svg })
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.message : 'Mermaid 无法解析这段代码。' })
  }
}
