import type { ComponentType } from 'react'
import type { Project } from '../../shared/projects'
import type { Note } from '../../shared/vault'
import type { Upload } from '../useVault'

export interface ToolProps {
  canSave: boolean
  save: (files: File[]) => Promise<boolean>
}
export interface SpaceTool {
  id: string
  name: string
  description: string
  Component: ComponentType<ToolProps>
}

// 工具随程序编译，绝不从用户资料目录发现或加载代码。
export const tools: readonly SpaceTool[] = []

export function attachmentOutput(upload: Upload, projects: Project[], disabled: boolean, target?: Note): ToolProps {
  const selected = target && projects.find(p => p.home.path === target.path && p.home.version === target.version)
  const canSave = !disabled && (!target || !!selected?.dir && !selected.closed && !selected.home.readOnly)
  return {
    canSave,
    async save(files) {
      if (!canSave || !files.length || files.some(f => /\.md$/i.test(f.name))) return false
      return upload(files, selected?.home)
    },
  }
}
