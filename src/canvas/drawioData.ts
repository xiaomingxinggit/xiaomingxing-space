export async function inflateDrawio(data: string, remaining: number) {
  if (typeof DecompressionStream === 'undefined') throw new Error('浏览器不支持解压，请从 Draw.io 导出未压缩的 XML。')
  try {
    // 原始 DEFLATE 的单次写入也可能膨胀很多。分块送入，按页共享展开后的字节限额。
    const bytes = atob(data)
    let offset = 0
    const compressed = new ReadableStream<Uint8Array<ArrayBuffer>>({
      pull(controller) {
        if (offset >= bytes.length) return controller.close()
        const chunk = bytes.slice(offset, offset + 1024)
        controller.enqueue(Uint8Array.from(chunk, c => c.charCodeAt(0)))
        offset += chunk.length
      },
    })
    const reader = compressed.pipeThrough(new DecompressionStream('deflate-raw')).getReader()
    const decoder = new TextDecoder('utf-8', { fatal: true })
    let encoded = ''
    try {
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        remaining -= value.byteLength
        if (remaining < 0) throw new RangeError()
        encoded += decoder.decode(value, { stream: true })
      }
      encoded += decoder.decode()
    } finally {
      await reader.cancel().catch(() => {})
    }
    return { xml: decodeURIComponent(encoded), remaining }
  } catch (error) {
    if (remaining < 0) throw new Error('Draw.io 文件展开后超过 4 MB，请拆分后导入。')
    throw new Error('Draw.io 压缩页损坏，请重新导出 XML。', { cause: error })
  }
}
