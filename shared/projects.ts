import type { Attachment, Note, ProjectMode, ProjectStatus, Task } from './vault'
import { lifecycle, milestones, property, section, type Milestone } from './project-markdown.ts'

export const projectHome = '项目主页.md'
export const projectStatuses: Record<ProjectStatus, string> = {
  active: '进行中', paused: '已暂停', completed: '已完成', stopped: '已终止',
}

export const projectModes: Record<ProjectMode, string> = { goal: '目标型', ongoing: '持续运营' }
export const isClosed = (status?: string) => status === 'stopped' || status === 'completed'

export function projectDirectory(path: string, root: string) {
  if (!path.startsWith(root + '/')) return
  const parts = path.slice(root.length + 1).split('/')
  if (parts.length === 2 && parts[0] && parts[1] === projectHome) return root + '/' + parts[0]
}

export function containingProjectFolder(path: string, root: string) {
  if (!path.startsWith(root + '/')) return
  const slash = path.indexOf('/', root.length + 1)
  if (slash > 0) return path.slice(0, slash)
}

export interface Project {
  home: Note
  label: string
  dir?: string
  documents: Note[]
  attachments: Attachment[]
  tasks: { file: Note; task: Task }[]
  done: number
  updated: number
  goal: string
  mode: ProjectMode
  closed: boolean
  created?: string
  history: ReturnType<typeof lifecycle>
  milestones: Milestone[]
  nextMilestone?: Milestone
}

function goalOf(raw: string) {
  // 旧版单文件项目可能直接在大标题下写目标。不要把后面的历程或任务当作目标。
  const body = section(raw, '项目目标') ?? raw.replace(/^\uFEFF?---[ \t]*\r?\n[\s\S]*?\n(?:---|\.\.\.)[ \t]*\r?\n/, '')
    .split(/^##\s/m, 1)[0]
  return body.split(/\r?\n/).map(line => line.trim())
    .filter(line => !/^(?:#{1,6}\s|[-*+] \[|\d+[.)] \[|<!--|%%)/.test(line)).join('\n').trim()
}

// 只以主页和独立项目为入口。任务持有原始文件及行号，便于直接回写。
export function groupProjects(files: Note[], assets: Attachment[], root: string) {
  const projects: Project[] = []
  const folders = new Map<string, Project>()
  const titles = new Map<string, number>()
  function add(home: Note, dir?: string) {
    const stages = milestones(home.raw)
    const closed = isClosed(home.status)
    const nextMilestone = closed ? undefined : stages.filter(stage => !stage.done)
      .sort((a, b) => (a.date || '9999-12-32').localeCompare(b.date || '9999-12-32'))[0]
    const project: Project = {
      home, dir, label: home.title, documents: [], attachments: [], tasks: [], done: 0,
      updated: home.mtime, goal: goalOf(home.raw),
      mode: property(home.raw, 'mode') === 'ongoing' ? 'ongoing' : 'goal',
      created: property(home.raw, 'created'), closed, history: lifecycle(home.raw), milestones: stages, nextMilestone,
    }
    titles.set(home.title, (titles.get(home.title) ?? 0) + 1)
    projects.push(project)
    if (dir) folders.set(dir, project)
    return project
  }
  function owner(path: string) {
    const folder = containingProjectFolder(path, root)
    return folder ? folders.get(folder) : undefined
  }
  for (const file of files) {
    const dir = projectDirectory(file.path, root)
    if (dir) add(file, dir)
  }
  for (const file of files) {
    const group = owner(file.path) ?? (file.kind === 'projects' ? add(file) : undefined)
    if (!group) continue
    if (file !== group.home) group.documents.push(file)
    group.updated = Math.max(group.updated, file.mtime)
    for (const task of file.tasks) {
      group.tasks.push({ file, task })
      if (task.done) group.done++
    }
  }
  for (const asset of assets) {
    const group = owner(asset.path)
    if (group) {
      group.attachments.push(asset)
      group.updated = Math.max(group.updated, asset.mtime)
    }
  }
  for (const group of projects) {
    const { home, dir } = group
    if (titles.get(home.title)! < 2) continue
    const folder = dir?.slice(root.length + 1)
    group.label = folder === home.title ? home.title : home.title + ' · ' + (folder || home.path)
  }
  return projects.sort((a, b) => b.updated - a.updated || a.home.path.localeCompare(b.home.path, 'zh-CN'))
}

// 结束的项目只从日常视图退出，真实任务及项目内的进度始终保留。
export function everydayTasks(files: Note[], projects: Project[]) {
  const hidden = new Set(projects.filter(p => p.closed).flatMap(p => p.tasks.map(t => t.file.path)))
  return files.flatMap(file => hidden.has(file.path) ? [] : file.tasks.map(task => ({ file, task })))
}
