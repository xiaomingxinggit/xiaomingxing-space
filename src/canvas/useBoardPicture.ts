import { useLayoutEffect, useRef } from 'react'
import type { CanvasDocument, CanvasNode } from '../../shared/board-types'
import type { Project } from '../../shared/projects'
import { pictureSize } from './boardPictures'
import type { Upload } from '../useVault'
import { insertionError } from './BoardTransfer'
import { reflowMind } from './mindLayout'
import { resizedImage } from './mindMedia'

type Target = {
  project: Project; locked: boolean; editing: boolean; doc: CanvasDocument
  active: () => boolean; finish: () => CanvasDocument; apply: (next: CanvasDocument) => void
  upload: Upload; notify: (message: string) => void
}

// 文件选择、解码和入库可能需要一段时间。始终以当前项目、当前画板和仍存在的原节点为准。
export function useBoardPicture(options: Target) {
  const latest = useRef<Target | undefined>(undefined)
  useLayoutEffect(() => {
    latest.current = options
    return () => { latest.current = undefined }
  })
  return function pick(node: CanvasNode) {
    if (options.locked || node.locked || !options.active()) return
    const base = options.finish()
    const owner = base.nodes.find(n => n.id === node.id)
    if (!owner) return
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = '.png,.jpg,.jpeg,.webp,.gif,.bmp,.avif,.ico' + (owner.type === 'file' ? ',.svg' : '')
    const current = () => {
      const target = latest.current
      if (target && options.active() && target.project.home.path === options.project.home.path) return target
    }
    input.onchange = async () => {
      const file = input.files?.[0]
      if (!file || !current()) return
      const decoded = await pictureSize(file)
      if (!decoded || (decoded.svgPreview && owner.type !== 'file'))
        return current()?.notify('无法读取这张图片，请选择支持的本地图片。')
      const size = resizedImage(decoded.width, decoded.height)
      const before = current()
      if (!before || before.locked || before.editing || !before.doc.nodes.includes(owner)) {
        return before?.notify('节点已更改，请重新选择图片。')
      }
      const paths: string[] = []
      await before.upload([file], before.project.home, path => paths.push(path))
      const path = paths[0], after = current()
      if (!path || !after) return
      if (after.editing || !after.doc.nodes.includes(owner)) return after.notify('节点已更改，图片已存入项目附件。')
      const next: CanvasNode = owner.type === 'file' ? { ...owner, file: path, crop: undefined,
        diagram: undefined, cropMode: undefined, cropAngle: undefined, svgPreview: decoded.svgPreview }
        : { ...owner, mindMedia: { kind: 'image', file: path, ...size } }
      const changed = { ...after.doc, nodes: after.doc.nodes.map(n => n === owner ? next : n) }
      const result = owner.type === 'file' ? changed : reflowMind(changed, owner.id)
      const problem = insertionError(result, after.project.home.path)
      if (problem) return after.notify(problem + '图片已存入项目附件。')
      after.apply(result)
    }
    input.click()
  }
}
