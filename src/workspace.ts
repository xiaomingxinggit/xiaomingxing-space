import type { CreateInput, Kind, Mutation, Note, Task } from '../shared/vault'

export const pages = {
  home: '工作台', tasks: '我的任务', daily: '日记', notes: '笔记',
  projects: '项目', bookmarks: '收藏', vault: '本地资产库',
}
export type Page = keyof typeof pages
export function obsidianUrl(vault: string, path?: string) {
  return 'obsidian://open?vault=' + encodeURIComponent(vault) + (path ? '&file=' + encodeURIComponent(path) : '')
}
export type CreateKind = CreateInput['kind']
export const types = { tasks: '任务', notes: '笔记', projects: '项目', daily: '日记', bookmarks: '收藏', memo: '随手记' }
export const createKinds: CreateKind[] = ['tasks', 'notes', 'projects', 'daily', 'bookmarks']
export type Item = { file: Note; task: Task }
export type Write = (action: Mutation) => Promise<Note | undefined>
export interface Actions {
  open: (file: Note) => void
  toggle: (item: Item) => void
  create: (kind: CreateKind) => void
  go: (page: Page) => void
  disabled: boolean
}

export const appearance: Record<Kind, { icon: string; color: string }> = {
  notes: { icon: 'file', color: 'blue' }, daily: { icon: 'daily', color: 'gold' },
  projects: { icon: 'rocket', color: 'violet' }, bookmarks: { icon: 'link', color: 'mint' },
}

export function when(time: number) {
  const minutes = Math.floor((Date.now() - time) / 60000)
  if (minutes < 1) return '刚刚'
  if (minutes < 60) return minutes + ' 分钟前'
  if (minutes < 1440) return Math.floor(minutes / 60) + ' 小时前'
  return new Date(time).toLocaleDateString('zh-CN', { month: 'short', day: 'numeric' })
}

export function dailyPath(day: string, folder: string) {
  return folder + '/' + day.slice(0, 7).replace('-', '/') + '/' + day + '.md'
}
