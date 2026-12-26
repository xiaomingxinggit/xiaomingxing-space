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

export interface Task {
  line: number
  label: string
  done: boolean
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
}

export type Mutation =
  | { action: 'create'; input: CreateInput }
  | { action: 'append'; path: string; version: string; title: string }
  | { action: 'toggle'; path: string; version: string; line: number; done: boolean }
  | { action: 'save'; path: string; version: string; raw: string }

export interface Snapshot {
  name: string
  displayName: string
  index: 'sqlite' | 'files'
  folders: Folders
  today: string
  files: Note[]
  warnings: string[]
  token: string
  readOnly: boolean
}
