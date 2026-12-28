import { expect, it } from 'vitest'
import { moveTask, parseNote } from '../server/markdown'
import { groupProjects } from '../shared/projects'
import type { Folders, Note } from '../shared/vault'

const folders: Folders = { projects: '工作/项目', notes: '资料', daily: '日记', bookmarks: '收藏', inbox: '收件箱', dailyFormat: 'YYYY-MM-DD' }
const dir = '工作/项目/小屋/'
function note(path: string, raw: string) {
  return parseNote({ path: dir + path, raw, mtime: 1, readOnly: false, version: '1' }, folders)
}
const home = note('项目主页.md', '---\nstatus: active\n---\n# 小屋\n')
const project = (...items: Note[]) => groupProjects([home, ...items], [], folders.projects)[0]
function milestone(title: string, due: string, status = 'pending') {
  return note('里程碑/初稿.md', '---\ntype: milestone\nstatus: ' + status + '\ndue: ' + due + '\n---\n# ' + title + '\n\n手写说明')
}

it('日期任务文件命名决定缺省计划日，显式日期和进行中标签前后顺序不影响日期', () => {
  const path = 'TODO/2027-01-03.md'
  const raw = '# TODO\n- [ ] 手写\n- [ ] 收尾 📅 2027-01-08 #看板/进行中 ^test\n- [ ] 交付 #看板/进行中 📅 2027-01-12'
  const source = note(path, raw)
  expect(source.kind).toBe('notes')
  expect(source.tasks).toEqual([
    { line: 2, label: '手写', date: '2027-01-03', done: false },
    { line: 3, label: '收尾', date: '2027-01-08', done: false, doing: true },
    { line: 4, label: '交付', date: '2027-01-12', done: false, doing: true },
  ])
  const moved = moveTask(raw, 3, 'todo')
  expect(moved).toContain('- [ ] 收尾 📅 2027-01-08 ^test')
  expect(note(path, moved).tasks[1].date).toBe('2027-01-08')
  for (const name of ['TODO/未排期.md', 'TODO/2027-02-30.md', '资料/2027-01-03.md', '资料/TODO/2027-01-03.md']) {
    expect(note(name, '- [ ] 另一个').tasks[0].date).toBeUndefined()
  }
})

it('项目附件 Markdown 可检索，嵌套位置和类型标记不会引入任务或日记', () => {
  const raw = '---\ntype: daily\n---\n# 旧附件\n- [ ] 任务示例'
  const file = note('附件/归档/2027-02-11.md', raw)
  expect(file).toMatchObject({ raw, kind: 'notes', tasks: [] })
  const legacy = note('资料/说明.md', raw)
  expect(legacy.tasks).toHaveLength(1)
  const p = project(file, legacy)
  expect(p).not.toHaveProperty('files')
  expect(p.total).toBe(0)
  expect(p.legacy).not.toContain(file)
})

it('项目直接汇总独立里程碑和每天的历程，保留旧记录，无需单独的资料或历程文件列表', () => {
  const a = note('TODO/2027-01-03.md', '- [ ] 开始')
  const b = note('TODO/未排期.md', '- [x] 研究')
  const old = note('TODO/TODO.md', '## 2026-12-30\n- [ ] 旧事项')
  const stage = milestone('初稿检查', '2027-02-03')
  const done = note('里程碑/预算.md', '---\nstatus: done\ndue: null\n---\n# 确认预算')
  const log = note('项目历程/2027-01-03.md', '## 项目历程\n- 2027-01-03 · 进展 · 初次\n- 2027-01-03 · 进展 · 第二次')
  const last = note('项目历程/2027-02-11.md', '## 项目历程\n- 2027-02-11 · 进展 · 最新')
  const doc = note('资料/参考.md', '# 参考')
  const p = project(last, stage, a, old, b, done, log, doc)
  expect(p).not.toHaveProperty('files')
  expect(p).not.toHaveProperty('journals')
  expect(p.legacy).toEqual(expect.arrayContaining([a, old, b]))
  expect(p.total).toBe(0)
  expect(p.done).toBe(0)
  expect(p.milestones).toHaveLength(2)
  expect(p.nextMilestone).toMatchObject({ name: '初稿检查', date: '2027-02-03', done: false, file: stage })
  expect(p.milestones.find(m => m.done)).toMatchObject({ name: '确认预算', date: '' })
  expect(p.history.map(h => h.reason)).toEqual(['最新', '第二次', '初次'])
  expect(p.history[0].file).toBe(last)
})

it('里程碑改名或再次使用旧标题时，历程关联原文件，旧记录不按重用的标题误连', () => {
  const first = note('里程碑/发布.md', '---\nstatus: done\n---\n# 正式发布')
  const other = note('里程碑/发布 (2).md', '# 发布')
  const events = note('项目历程/2027-01-01.md', '## 项目历程\n'
    + '- 2027-01-01 · 达成里程碑 · 发布 [里程碑原文](<../里程碑/发布.md>)\n'
    + '- 2027-01-01 · 恢复里程碑 · 发布\n')
  const p = project(first, events, other)
  expect(p.history.map(event => event.reason)).toEqual(['发布', '发布'])
  expect(p.history.map(event => event.stageLink)).toEqual([undefined, ' [里程碑原文](<../里程碑/发布.md>)'])
})
