import { validDay } from './daily.ts'

// 文件夹项目只将直属板块内符合约定的 Markdown 识别为管理文件。
export const projectFolders = ['TODO', '里程碑', '附件', '项目历程'] as const
export const canvasFile = '项目画板.canvas'
export const legacyTodo = 'TODO/TODO.md'
export const taskFile = (day: string | null) => 'TODO/' + (day ?? '未排期') + '.md'
export const historyFile = (day: string) => '项目历程/' + day + '.md'

export function projectRecord(path: string, dir?: string) {
  if (!dir || !path.startsWith(dir + '/')) return
  const relative = path.slice(dir.length + 1)
  const match = /^(TODO|里程碑|项目历程)\/([^/]+)\.md$/.exec(relative)
  if (!match) return
  const [, group, name] = match
  if (group === '里程碑') return { kind: 'stage' as const }
  if (group === '项目历程') return validDay(name) ? { kind: 'history' as const, day: name } : undefined
  if (relative === legacyTodo) return { kind: 'legacy' as const }
  if (validDay(name) || name === '未排期') return { kind: 'todo' as const, day: name === '未排期' ? null : name }
}
