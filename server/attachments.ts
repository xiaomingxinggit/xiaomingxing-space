import { randomUUID } from 'node:crypto'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { pipeline } from 'node:stream/promises'
import { previewType } from '../shared/attachments.ts'
import type { Attachment } from '../shared/vault'
import { StorageError, type AssetInfo, type VaultStorage } from './storage.ts'

function rangeOf(header: string, size: number) {
  const match = /^bytes=(\d*)-(\d*)$/.exec(header)
  if (!match || (!match[1] && !match[2])) return
  const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]))
  const end = match[1] && match[2] ? Math.min(size - 1, Number(match[2])) : size - 1
  if (start <= end && start >= 0 && start < size) return { start, end }
}

// 浏览器的图片、媒体和下载请求只持有本次服务分配的只读标识，不接受任意磁盘路径。
export class AttachmentLibrary {
  private current = new Map<string, Attachment>()

  sync(files: AssetInfo[]) {
    const previous = new Map([...this.current.values()].map(file => [file.path, file]))
    const list = files.map(file => {
      const old = previous.get(file.path)
      const id = old && old.mtime === file.mtime && old.size === file.size ? old.id : randomUUID()
      return { ...file, id }
    })
    this.current = new Map(list.map(item => [item.id, item]))
    return list
  }

  async serve(id: string, download: boolean, store: VaultStorage, req: IncomingMessage, res: ServerResponse) {
    const file = this.current.get(id)
    if (!file) throw new StorageError(409, '附件已变更，请刷新后再试。')
    const range = req.headers.range ? rangeOf(req.headers.range, file.size) : undefined
    if (req.headers.range && !range) {
      res.statusCode = 416
      res.setHeader('Content-Range', 'bytes */' + file.size)
      res.end()
      return
    }
    const handle = await store.openAttachment(file)
    try {
      const name = encodeURIComponent(file.path.split('/').at(-1)!).replace(/['()*]/g, c => '%' + c.charCodeAt(0).toString(16))
      const type = download ? undefined : previewType(file.path)
      res.setHeader('Content-Type', type ?? 'application/octet-stream')
      res.setHeader('Content-Disposition', (type ? 'inline' : 'attachment') + "; filename*=UTF-8''" + name)
      res.setHeader('Accept-Ranges', 'bytes')
      res.setHeader('Content-Length', range ? range.end - range.start + 1 : file.size)
      if (range) {
        res.statusCode = 206
        res.setHeader('Content-Range', 'bytes ' + range.start + '-' + range.end + '/' + file.size)
      }
      await pipeline(handle.createReadStream(range), res)
    } finally {
      await handle.close()
    }
  }
}
