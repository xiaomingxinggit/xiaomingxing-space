export type Kind = 'notes' | 'daily' | 'projects' | 'bookmarks'

export interface Folders {
  inbox: string
  notes: string
  daily: string
  projects: string
  bookmarks: string
  dailyFormat: 'YYYY/MM/YYYY-MM-DD' | 'YYYY-MM-DD'
}

export interface SourceFile {
  path: string
  raw: string
  version: string
  mtime: number
  readOnly: boolean
}

export type TaskState = 'todo' | 'doing' | 'done'
export type ProjectStatus = 'active' | 'paused' | 'completed' | 'stopped'
export type ProjectMode = 'goal' | 'ongoing'

export interface Attachment {
  id: string
  path: string
  mtime: number
  size: number
}

export interface Task {
  line: number
  label: string
  done: boolean
  doing?: boolean
  date?: string
}

export interface Note extends SourceFile {
  title: string
  kind: Kind
  tasks: Task[]
  url?: string
  status?: string
  pinned?: boolean
}

export interface CreateInput {
  kind: Kind | 'tasks' | 'memo'
  title: string
  body?: string
  url?: string
  state?: TaskState
  mode?: ProjectMode
  day?: string
}

// 删除移动的是文件或目录，返回回收位置，不会返回一篇修改后的笔记。
export type DeleteProject = Pick<SourceFile, 'path' | 'version' | 'mtime'> & {
  action: 'deleteProject'
  scope: 'folder' | 'file'
}
export type DeleteDaily = Pick<SourceFile, 'path' | 'version' | 'mtime'> & { action: 'deleteDaily' }
export type TrashResult = { removedPath: string; trashPath: string }

export type Mutation =
  | { action: 'create'; input: CreateInput }
  | { action: 'projectStatus'; path: string; version: string; status: ProjectStatus; reason?: string }
  | { action: 'projectInfo'; path: string; version: string; mode?: ProjectMode; goal?: string }
  | { action: 'projectProgress'; path: string; version: string; message: string }
  | { action: 'projectTree'; path: string; version: string; progressVersion: string | null; op: Exclude<import('./project-tree').TreeOp, { kind: 'import' }> }
  | { action: 'importProjectTasks'; path: string; version: string; progressVersion: string | null; sources: Pick<SourceFile, 'path' | 'version'>[] }
  | { action: 'milestone'; path: string; version: string; milestone: import('./project-markdown').Milestone; index?: number; record?: Pick<SourceFile, 'path' | 'version'> }
  | { action: 'append'; path: string; version: string; title: string; state?: TaskState; day?: string }
  | { action: 'move'; path: string; version: string; line: number; state: TaskState }
  | { action: 'toggle'; path: string; version: string; line: number; done: boolean }
  | { action: 'deleteTask'; path: string; version: string; line: number }
  | { action: 'save'; path: string; version: string; raw: string }

export interface Snapshot {
  activity?: Record<string, string[]>
  name: string
  displayName: string
  index: 'sqlite' | 'files'
  folders: Folders
  today: string
  directories: string[]
  files: Note[]
  attachments: Attachment[]
  warnings: string[]
  token: string
  readOnly: boolean
}
