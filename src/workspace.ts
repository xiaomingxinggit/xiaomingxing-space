import type { CreateInput, Kind, Mutation, Note, Task, TaskState } from '../shared/vault'

export const pages = {
  home: '工作台', daily: '日记', inbox: '收件箱', tasks: 'TODO',
  projects: '项目', apps: '应用', attachments: '附件库', settings: '系统设置', vault: '本地资产库',
}
export type Page = keyof typeof pages
export type WorkspaceRoute = { page: Page; project: string; canvas: boolean; legacy?: boolean }

export function parseRoute(hash: string): WorkspaceRoute {
  const [key, query] = hash.slice(1).split('?')
  const page = key === 'board' ? 'tasks' : Object.hasOwn(pages, key) ? key as Page : 'home'
  const params = new URLSearchParams(query)
  const project = params.get('project') ?? ''
  // 旧项目看板书签直接打开项目详情，避免在普通 TODO 中误建任务。
  if (page === 'tasks' && project) return { page: 'projects', project, canvas: false, legacy: true }
  if (page === 'projects' && project) return { page, project, canvas: params.get('view') === 'canvas' }
  return { page, project: '', canvas: false }
}

export function routeHash({ page, project, canvas }: WorkspaceRoute) {
  if (page === 'home') return ''
  if (page === 'tasks') return '#board'
  if (page === 'projects' && project) return '#projects?' + new URLSearchParams({ project, ...(canvas ? { view: 'canvas' } : {}) })
  return '#' + page
}

export function obsidianUrl(vault: string, path?: string) {
  return 'obsidian://open?vault=' + encodeURIComponent(vault) + (path ? '&file=' + encodeURIComponent(path) : '')
}
export type CreateKind = Exclude<CreateInput['kind'], 'notes' | 'bookmarks'>
export const types = { tasks: '任务', notes: '笔记', projects: '项目', daily: '日记', bookmarks: '收藏', memo: '随手记' }
export const createKinds = ['memo', 'projects', 'daily'] as const
export const createLabels = { memo: '随手记', projects: '新建项目', daily: '今日日记' }
export type Period = '全部任务' | '今天' | '已逾期' | '未完成' | '已完成'
export type Item = { file: Note; task: Task }
export const columns = { todo: '待办', doing: '进行中', done: '已完成' } as const
export const states = Object.keys(columns) as TaskState[]
export const stateOf = (task: Task): TaskState => task.done ? 'done' : task.doing ? 'doing' : 'todo'
export type TaskDefaults = { state: TaskState; day?: string; afterCreate?: (day: string) => void }
export type Write = (action: Mutation) => Promise<Note | undefined>
export interface Actions {
  open: (file: Note, edit?: boolean) => void
  toggle: (item: Item) => void
  create: (kind: CreateKind, defaults?: TaskDefaults) => void
  go: (page: Page, period?: Period, project?: string) => void
  disabled: boolean
}

export const appearance: Record<Kind, { icon: string; color: string }> = {
  notes: { icon: 'file', color: 'blue' }, daily: { icon: 'daily', color: 'gold' },
  projects: { icon: 'projects', color: 'violet' }, bookmarks: { icon: 'link', color: 'mint' },
}

export function fileColor(file: Note) {
  if (file.kind !== 'projects') return appearance[file.kind].color
  return ['blue', 'mint', 'gold', 'violet'][file.title.charCodeAt(0) % 4]
}

export function when(time: number) {
  const minutes = Math.floor((Date.now() - time) / 60000)
  if (minutes < 1) return '刚刚'
  if (minutes < 60) return minutes + ' 分钟前'
  if (minutes < 1440) return Math.floor(minutes / 60) + ' 小时前'
  return new Date(time).toLocaleDateString('zh-CN', { month: 'short', day: 'numeric' })
}
