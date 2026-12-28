import type { Folders, Mutation } from '../shared/vault'
import { historyFile, projectRecord } from '../shared/project-files.ts'
import { changeProgress, progressFile } from '../shared/project-tree.ts'
import { isClosed, legacyItems, projectHome } from '../shared/projects.ts'
import { addProgress, editMilestone, milestoneDocument, milestones, updateSection } from '../shared/project-markdown.ts'
import { fileName, parseNote, projectTransition } from './markdown.ts'
import { conflict, StorageError, validate, type VaultStorage } from './storage.ts'

type Operation = Extract<Mutation, { action: 'projectTree' | 'importProjectTasks' | 'projectProgress' | 'projectStatus' | 'milestone' }>

export function writeProject(store: VaultStorage, dir: string, m: Operation, today: string, folders: Folders) {
  const homePath = dir + '/' + projectHome
  return store.projectFiles(homePath, m.version, async (home, read, readLegacy) => {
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

    if (m.action === 'projectTree' || m.action === 'importProjectTasks') {
      const path = dir + '/' + progressFile
      const previous = await read(path)
      if ((previous?.version ?? null) !== m.progressVersion) throw conflict()
      const raw = previous?.raw ?? ''
      if (m.action === 'projectTree') return [{ path, raw: validate(() => changeProgress(raw, m.op)) }]

      // 只接受用户确认过的来源版本，实际内容和层级一律来自当前项目原件。
      const expected = new Map<string, string>()
      for (const source of m.sources) {
        const kind = projectRecord(source.path, dir)?.kind
        if (expected.has(source.path) || (source.path !== homePath && kind !== 'todo' && kind !== 'legacy')) {
          throw new StorageError(400, '请选择当前项目的旧任务文件。')
        }
        expected.set(source.path, source.version)
      }
      const files = [project, ...(await readLegacy()).map(file => parseNote(file, folders))]
        .filter(file => file.tasks.length).sort((a, b) => a.path.localeCompare(b.path))
      if (files.length !== expected.size || files.some(file => expected.get(file.path) !== file.version)) throw conflict()
      return [{ path, raw: validate(() => changeProgress(raw, { kind: 'import', items: legacyItems(files) })) }]
    }

    const { milestone, record, index } = m
    let primary: { path: string; raw: string }
    let previous: boolean | undefined
    if (record) {
      if (projectRecord(record.path, dir)?.kind !== 'stage') throw new StorageError(400, '请选择当前项目的里程碑。')
      const file = await read(record.path)
      if (!file || file.version !== record.version) throw conflict()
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
  })
}
