import type { Attachment, Note, ProjectMode, ProjectStatus } from './vault'
import { lifecycle, milestones, property, section, type Milestone } from './project-markdown.ts'
import { canvasFile, projectRecord } from './project-files.ts'
import { validDay } from './daily.ts'
import { parseProgress, readFields, type TreeFieldsWithDone, type TreeItem } from './project-tree.ts'

export const projectHome = '项目主页.md'
export const projectStatuses: Record<ProjectStatus, string> = {
  active: '进行中', paused: '已暂停', completed: '已完成', stopped: '已终止',
}

export const projectModes: Record<ProjectMode, string> = { goal: '目标型', ongoing: '持续型' }
export const projectIntroLabel = '项目简介'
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

export function isProjectAttachment(path: string, root: string) {
  const dir = containingProjectFolder(path, root)
  return !!dir && path.startsWith(dir + '/附件/')
}

export interface Project {
  home: Note
  progress?: Note
  tree: TreeItem[]
  treeError?: string
  total: number
  legacy: Note[]
  label: string
  dir?: string
  attachments: Attachment[]
  canvas?: Attachment
  done: number
  updated: number
  goal: string
  mode: ProjectMode
  closed: boolean
  created?: string
  history: (ReturnType<typeof lifecycle>[number] & { file?: Note })[]
  milestones: (Milestone & { file?: Note })[]
  nextMilestone?: Milestone & { file?: Note }
}

function goalOf(raw: string) {
  // 旧版单文件项目可能直接在大标题下写目标。不要把后面的历程或任务当作目标。
  const body = section(raw, '项目目标') ?? raw.replace(/^\uFEFF?---[ \t]*\r?\n[\s\S]*?\n(?:---|\.\.\.)[ \t]*\r?\n/, '')
    .split(/^##\s/m, 1)[0]
  return body.split(/\r?\n/).map(line => line.trim())
    .filter(line => !/^(?:#{1,6}\s|[-*+] \[|\d+[.)] \[|<!--|%%)/.test(line)).join('\n').trim()
}

// 只以主页和独立项目为入口。只有根目录的项目进度文档参与进度统计。
export function groupProjects(files: Note[], assets: Attachment[], root: string) {
  const projects: Project[] = []
  const folders = new Map<string, Project>()
  const titles = new Map<string, number>()
  function add(home: Note, dir?: string) {
    const stages = milestones(home.raw)
    const closed = isClosed(home.status)
    const project: Project = {
      home, dir, label: home.title, attachments: [], tree: [], legacy: [], total: 0, done: 0,
      updated: home.mtime, goal: goalOf(home.raw),
      mode: property(home.raw, 'mode') === 'ongoing' ? 'ongoing' : 'goal',
      created: property(home.raw, 'created'), closed, history: lifecycle(home.raw), milestones: stages,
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
    if (isProjectAttachment(file.path, root)) continue
    const group = owner(file.path) ?? (file.kind === 'projects' ? add(file) : undefined)
    if (!group) continue
    const record = projectRecord(file.path, group.dir)
    if (record?.kind === 'progress') {
      group.progress = file
      try {
        group.tree = parseProgress(file.raw)
        for (const item of group.tree) if (item.parent === undefined) {
          group.total += item.total
          group.done += item.completed
        }
      } catch (error) {
        group.treeError = error instanceof Error ? error.message : '无法读取项目进度，请检查原文。'
      }
    } else if (record?.kind === 'todo' || record?.kind === 'legacy' || file === group.home) {
      if (file.tasks.length) group.legacy.push(file)
    } else if (record?.kind === 'stage') {
      const due = property(file.raw, 'due')
      group.milestones.push({ name: file.title, date: validDay(due) ? due : '', done: file.status === 'done', file })
    } else if (record?.kind === 'history') {
      group.history.push(...lifecycle(file.raw).map(entry => ({ ...entry, file })))
    }
    group.updated = Math.max(group.updated, file.mtime)
  }
  for (const asset of assets) {
    const group = owner(asset.path)
    if (!group) continue
    // 两个保留文件在全局附件中可见。旧文件不作为画板加载，也不计入项目附件。
    if (asset.path === group.dir + '/项目画布.canvas') continue
    if (asset.path === group.dir + '/' + canvasFile) group.canvas = asset
    else group.attachments.push(asset)
    group.updated = Math.max(group.updated, asset.mtime)
  }
  for (const group of projects) {
    const { home, dir } = group
    group.legacy.sort((a, b) => a.path.localeCompare(b.path))
    group.history.sort((a, b) => b.date.localeCompare(a.date) || Number(!!b.file) - Number(!!a.file))
    if (!group.closed) group.nextMilestone = group.milestones.filter(stage => !stage.done)
      .sort((a, b) => (a.date || '9999-12-32').localeCompare(b.date || '9999-12-32'))[0]
    if (titles.get(home.title)! < 2) continue
    const folder = dir?.slice(root.length + 1)
    group.label = folder === home.title ? home.title : home.title + ' · ' + (folder || home.path)
  }
  return projects.sort((a, b) => b.updated - a.updated || a.home.path.localeCompare(b.home.path, 'zh-CN'))
}

// 旧版的计划日期可能来自文件名或 Markdown 小标题，优先沿用显式日期。
export function legacyItems(files: Note[]): TreeFieldsWithDone[] {
  return files.flatMap(file => {
    try {
      const rows = new Map(parseProgress(file.raw).map(item => [item.line, item]))
      return file.tasks.map(task => {
        const row = rows.get(task.line)
        if (!row) throw new Error('请检查第 ' + task.line + ' 行的任务格式。')
        const fields = readFields(task.label)
        return { ...fields, depth: row.depth, done: task.done, due: fields.due ?? task.date }
      })
    } catch (error) {
      throw new Error(file.path + ' · ' + (error instanceof Error ? error.message : '无法解析旧任务。'))
    }
  })
}

// 项目即使丢失主页，其目录内的任务也不能混入普通任务。
export function everydayTasks(files: Note[], projectRoot: string) {
  return files.flatMap(file => file.kind === 'projects' || file.path.startsWith(projectRoot + '/')
    ? [] : file.tasks.map(task => ({ file, task })))
}
