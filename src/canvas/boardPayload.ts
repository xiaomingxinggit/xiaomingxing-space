import type { CanvasDocument } from '../../shared/board-types'

export const boardByteLimit = 4 * 1024 * 1024

// 本地接口限制整个 JSON 请求的字节数。首存版本为 null，再次保存时两个版本各占 64 个字符。
export function exceedsBoardLimit(document: CanvasDocument) {
  const version = '0'.repeat(64)
  return new Blob([JSON.stringify({ homeVersion: version, version, document })]).size > boardByteLimit
}

export function checkPaste(document: CanvasDocument) {
  if (exceedsBoardLimit(document)) throw new RangeError('粘贴后将超出画板的 4 MB 上限，未更改内容。')
  return document
}
