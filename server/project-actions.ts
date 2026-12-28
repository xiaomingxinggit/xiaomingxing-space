import type { Folders, Mutation, SourceFile } from '../shared/vault'
import { historyFile, projectRecord, taskFile } from '../shared/project-files.ts'
import { isClosed, projectHome } from '../shared/projects.ts'
import { addProgress, appendDailyTodo, editMilestone, hasBlock, milestoneDocument, milestones, reviseProjectTodo, updateSection } from '../shared/project-markdown.ts'
import { randomBytes } from 'node:crypto'
import { fileName, parseNote, projectTransition, taskLine } from './markdown.ts'
import { conflict, StorageError, validate, type ReadRecord, type VaultStorage } from './storage.ts'

type Operation = Extract<Mutation, { action: 'append' | 'editProjectTask' | 'projectProgress' | 'projectStatus' | 'milestone' }>

async function current(read: ReadRecord, expected: Pick<SourceFile, 'path' | 'version'>) {
  const source = await read(expected.path)
  if (!source || source.version !== expected.version) throw conflict()
  return source
}

function checkTaskCount(file: SourceFile, raw: string, diff: number, folders: Folders) {
  if (parseNote({ ...file, raw }, folders).tasks.length !== parseNote(file, folders).tasks.length + diff) {
    throw new StorageError(400, '无法安全写入任务，请检查原文中的任务、注释和代码块。')
  }
}

// 目标路径一律从项目主页、计划日和操作类型推导，任务移动先准备目标再移除来源。
export function writeProject(store: VaultStorage, dir: string, m: Operation, today: string, folders: Folders) {
  const homePath = dir + '/' + projectHome
  const homeVersion = m.action === 'editProjectTask' ? undefined : m.version
  return store.projectFiles(homePath, homeVersion, async (home, read) => {
    const project = parseNote(home, folders)
    if (m.action !== 'projectStatus' && isClosed(project.status)) throw new StorageError(403, '项目已结束，请先恢复为进行中。')

    async function journal(event: string, progress = false) {
      const path = dir + '/' + historyFile(today)
      const raw = (await read(path))?.raw ?? '# 项目历程 · ' + today + '\n'
      return { path, raw: validate(() => progress ? addProgress(raw, event, today) : updateSection(raw, '项目历程', event, true)) }
    }

    if (m.action === 'projectStatus') {
      const { raw, event } = validate(() => projectTransition(project, m.status, today, m.reason))
      const result = [{ path: homePath, raw }]
      if (event) result.push(await journal(event))
      return result
    }
    if (m.action === 'projectProgress') return [await journal(m.message, true)]

    if (m.action === 'milestone') {
      const { milestone, record, index } = m
      let primary: { path: string; raw: string }
      let previous: boolean | undefined
      if (record) {
        if (projectRecord(record.path, dir)?.kind !== 'stage') throw new StorageError(400, '请选择当前项目的里程碑。')
        const file = await current(read, record)
        previous = parseNote(file, folders).status === 'done'
        primary = { path: record.path, raw: validate(() => milestoneDocument(milestone, file.raw)) }
      } else if (index !== undefined) {
        // 老项目原有的内嵌里程碑仍按原位置修改。
        previous = milestones(home.raw)[index]?.done
        primary = { path: homePath, raw: validate(() => editMilestone(home.raw, milestone, today, index, false)) }
      } else {
        const raw = validate(() => milestoneDocument(milestone))
        const base = dir + '/里程碑/' + fileName(milestone.name, '里程碑')
        let path = base + '.md'
        let suffix = 2
        while (await read(path)) path = base + ' (' + suffix++ + ').md'
        primary = { path, raw }
      }
      if (previous === undefined || previous === milestone.done) return [primary]
      const event = milestone.done ? '达成里程碑' : '恢复里程碑'
      // 历程保留发生当时的标题，链接使用项目内相对路径，改名和移动整个项目后仍能找到原件。
      const name = record?.path.split('/').at(-1)?.replace(/[%#?\x60]/g, encodeURIComponent)
      const link = name ? ' [里程碑原文](<../里程碑/' + name + '>)' : ''
      return [primary, await journal('- ' + today + ' · ' + event + ' · ' + milestone.name.trim() + link)]
    }

    const line = validate(() => taskLine(m, today))
    const day = m.day === undefined ? today : m.day
    const path = dir + '/' + taskFile(day)
    let original: { path: string; raw: string } | undefined
    let block: string
    let entry: string
    if (m.action === 'editProjectTask') {
      const record = projectRecord(m.path, dir)
      if (record?.kind !== 'todo' && record?.kind !== 'legacy') throw new StorageError(400, '请选择项目 TODO 中的任务。')
      const before = await current(read, m)
      if (!parseNote(before, folders).tasks.some(t => t.line === m.line)) throw conflict()
      const move = path !== m.path
      const revised = validate(() => reviseProjectTodo(before.raw, m.line, line, move))
      checkTaskCount(before, revised.source, move ? -1 : 0, folders)
      original = { path: m.path, raw: revised.source }
      if (!move) return [original]
      block = revised.block
      entry = revised.replacement
    } else {
      block = '^space-' + (m.taskId ?? randomBytes(6).toString('hex'))
      entry = line.trimEnd() + ' ' + block
    }
    const target = (await read(path)) ?? {
      path, raw: '# ' + (day ?? '未排期') + '\n', version: '', readOnly: false, mtime: 0,
    }
    if (hasBlock(target.raw, block)) throw new StorageError(409, '目标文件已包含此任务，请核对原文。')
    const raw = validate(() => appendDailyTodo(target.raw, entry))
    checkTaskCount(target, raw, 1, folders)
    return original ? [{ path, raw }, original] : [{ path, raw }]
  })
}
