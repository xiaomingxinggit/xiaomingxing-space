export const assetKinds = {
  image: '图片', video: '视频', audio: '音频', document: '文档', archive: '压缩包', other: '其他',
} as const
export type AssetKind = keyof typeof assetKinds

// 只有这里明确列出的媒体可以内联显示。其他类型一律作为下载文件处理。
const previewTypes = new Map(Object.entries({
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp',
  avif: 'image/avif', bmp: 'image/bmp', ico: 'image/x-icon',
  mp4: 'video/mp4', webm: 'video/webm', m4v: 'video/mp4', ogv: 'video/ogg', mov: 'video/quicktime',
  mp3: 'audio/mpeg', m4a: 'audio/mp4', wav: 'audio/wav', flac: 'audio/flac', ogg: 'audio/ogg', opus: 'audio/ogg',
}))

export function extension(path: string) {
  const name = path.slice(path.lastIndexOf('/') + 1)
  return name.includes('.') ? name.slice(name.lastIndexOf('.') + 1).toLowerCase() : ''
}

export function previewType(path: string) {
  return previewTypes.get(extension(path))
}

export function assetKind(path: string): AssetKind {
  const type = previewType(path)
  if (type) return type.split('/')[0] as AssetKind
  const ext = extension(path)
  if (/^(svg|heic|heif|tiff?|psd|raw|dng|cr2|nef|arw)$/.test(ext)) return 'image'
  if (/^(mkv|avi|mpeg|mpg|flv|wmv)$/.test(ext)) return 'video'
  if (/^(aac|aiff|wma|amr)$/.test(ext)) return 'audio'
  if (/^(pdf|docx?|pptx?|xlsx?|csv|txt|md|rtf|odt|odp|ods|pages|epub|canvas|base)$/.test(ext)) return 'document'
  if (/^(zip|rar|7z|gz|tar|bz2|xz|tgz)$/.test(ext)) return 'archive'
  return 'other'
}
