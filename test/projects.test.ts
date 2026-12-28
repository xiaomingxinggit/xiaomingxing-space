import { expect, it } from 'vitest'
import { everydayTasks, groupProjects } from '../shared/projects'
import { addProgress, editMilestone, milestones, updateProperty } from '../shared/project-markdown'
import type { Note } from '../shared/vault'

function note(path: string, label: string, project = false): Note {
  return { path: '03_Projects/' + path, title: label, kind: project ? 'projects' : 'notes',
    raw: '---\ntype: project\nstatus: active\n---\n# ' + label + '\n\n## 项目目标\n\n整理采集的素材\n\n## 任务\n- [ ] 核对',
    version: 'test', mtime: 5, tasks: [{ line: 11, label, done: !project }], readOnly: false }
}

it('首页、管理面板与TODO按文件夹归属，子文档不会算作独立项目或串进相邻工程', () => {
  const home = note('摄影/项目主页.md', '摄影', true)
  const doc = note('摄影/资料/路线.md', '路线')
  const extra = note('摄影/会议纪要.md', '会议', true)
  const old = note('旅行.md', '旅行', true)
  const projects = groupProjects([extra, old, note('摄影集/资料/其他.md', '另一个'), home, doc], [
    { path: '03_Projects/摄影/附件/海报.png', size: 7, mtime: 30, id: 'a' },
    { path: '03_Projects/摄影集/海报.png', size: 1, mtime: 40, id: 'b' },
    { path: '03_Projects/摄影/资料/旧参考.pdf', size: 3, mtime: 28, id: 'c' },
    { path: '03_Projects/摄影/旧目录/样片.mp4', size: 10, mtime: 25, id: 'd' },
  ], '03_Projects')
  expect(projects).toHaveLength(2)
  expect(projects[0]).toMatchObject({ home, dir: '03_Projects/摄影', done: 1, updated: 30,
    goal: '整理采集的素材', attachments: [{ id: 'a' }, { id: 'c' }, { id: 'd' }] })
  expect(projects[0]).not.toHaveProperty('files')
  expect(projects[0].tasks.map(t => t.file.title).sort()).toEqual(['会议', '摄影', '路线'])
  expect(projects[1]).toMatchObject({ home: old, attachments: [] })
})

it('更新画板计入项目最近修改，画板本身不算额外的项目附件', () => {
  const home = note('摄影/项目主页.md', '摄影', true)
  const other = { ...note('旅行/项目主页.md', '旅行', true), mtime: 28 }
  const board = { path: '03_Projects/摄影/项目画板.canvas', size: 12, mtime: 30, id: 'a' }
  const projects = groupProjects([home, other], [board], '03_Projects')
  expect(projects.map(p => p.label)).toEqual(['摄影', '旅行'])
  expect(projects[0]).toMatchObject({ canvas: board, updated: 30, attachments: [] })
})

it('项目目标保留多行正文，同名项目可按所在目录区分，任务不混入目标', () => {
  const first = note('摄影/项目主页.md', '摄影', true)
  const second = note('摄影 (2)/项目主页.md', '摄影', true)
  second.raw = second.raw.replace('整理采集的素材', '半个月内完成\n每周拍一组\n- [ ] 调色')
  const projects = groupProjects([first, second], [], '03_Projects')
  expect(projects.find(p => p.home === second)?.goal).toBe('半个月内完成\n每周拍一组')
  expect(new Set(projects.map(p => p.label)).size).toBe(2)
  expect(projects.find(p => p.home === second)?.label).toContain('摄影 (2)')
  expect(first.title).toBe('摄影')
})

it('普通 TODO 始终排除项目根目录、资料、已结束和旧版项目，切换项目时任务仍可查看', () => {
  const home = note('摄影/项目主页.md', '摄影', true)
  const doc = note('摄影/资料/路线.md', '路线')
  const paused = { ...note('摄影集/项目主页.md', '摄影集', true), status: 'paused' }
  const solo = { ...note('旧项目.md', '旧项目', true), status: 'completed' }
  const independent = { ...note('草稿.md', '草稿'), path: '00_Inbox/草稿.md' }
  const diary = { ...note('日记.md', '日记'), path: '01_Daily/2026-12-27.md' }
  const orphan = note('已移走/TODO/2026-12-27.md', '孤立项目任务')
  const similar = { ...note('记事.md', '记事'), path: '03_Projects备忘/手写.md' }
  const files = [home, doc, paused, solo, independent, diary, orphan, similar]
  home.raw = home.raw.replace('type: project', 'type: project\nmode: ongoing')
    .replace('## 任务', '## 当前重点\n\n筛片\n\n## 项目历程\n\n- 2026-12-26 · 已终止 · 设备故障\n\n## 任务')
  for (const status of ['stopped', 'completed', 'active']) {
    home.status = status
    const groups = groupProjects(files, [], '03_Projects')
    const project = groups.find(p => p.home === home)!
    expect(project).toMatchObject({ mode: 'ongoing', closed: status !== 'active' })
    expect(project).not.toHaveProperty('focus')
    expect(project.history[0]).toMatchObject({ date: '2026-12-26', status: '已终止', reason: '设备故障' })
    expect(project.tasks).toHaveLength(2)
    expect(everydayTasks(files, '03_Projects').map(t => t.file.title)).toEqual(['草稿', '日记', '记事'])
    expect(groups.find(p => p.home === paused)?.tasks).toHaveLength(1)
  }
})

it('里程碑可新增、编辑、达成和恢复，历程追加进度，不改任务和手写段落', () => {
  const original = '\uFEFF---\r\ntype: project\r\n---\r\n# 摄影\r\n\r\n## 任务\r\n- [ ] 核对清单\r\n'
  const plan = { name: '交付', date: '2027-02-28', done: false }
  const created = editMilestone(original, plan, '2026-12-26')
  const withComment = created.replace('## 里程碑', '## 里程碑\r\n\r\n> 手写背景')
  const done = editMilestone(withComment, { ...plan, name: '交付成片', done: true }, '2026-12-27', 0)
  expect(milestones(done)).toMatchObject([{ name: '交付成片', date: plan.date, done: true }])
  const restored = editMilestone(done, plan, '2026-12-28', 0)
  const posted = addProgress(restored, '第一期完成', '2026-12-29')
  expect(milestones(posted)).toMatchObject([plan])
  expect(posted).toContain('> 手写背景')
  expect(posted).toContain('2026-12-27 · 达成里程碑 · 交付成片')
  expect(posted).toContain('2026-12-29 · 进展 · 第一期完成')
  expect(posted).not.toContain('## 当前重点')
  expect(posted.endsWith('## 任务\r\n- [ ] 核对清单\r\n')).toBe(true)
  expect(posted.replaceAll('\r\n', '')).not.toContain('\n')
  expect(() => editMilestone(original, { ...plan, date: '2027-02-29' }, '2026-12-26')).toThrow()
  expect(() => editMilestone(original, plan, '2026-12-26', 1)).toThrow()
  expect(() => addProgress(original, '多行\n- [ ] 错误', '2026-12-26')).toThrow()
})

it('里程碑和历程忽略代码及多行注释中的例子，编辑只改对应的那一行', () => {
  const home = note('摄影/项目主页.md', '摄影', true)
  const example = '- 待达成 · 未定 · 示例'
  const raw = ['# 摄影', '', '## 当前重点', '确认场地', '', '## 里程碑', '~~~md', example, '~~~',
    '<!--', '## 任务', example, '-->', '%%', example, '%%', '', '- 待达成 · 未定 · 拍摄',
    '    手写备注  ', '', '', '## 项目历程', '~~~', '- 2026-02-02 · 进展 · 排版示例', '~~~', ''].join('\r\n')
  home.raw = raw
  const [project] = groupProjects([home], [], '03_Projects')
  expect(project.goal).toBe('')
  expect(project.milestones).toEqual([{ name: '拍摄', date: '', done: false }])
  expect(project.history).toEqual([])
  const changed = editMilestone(raw, { name: '摄影', date: '2026-12-30', done: false }, '2026-12-26', 0)
  expect(changed).toBe(raw.replace('- 待达成 · 未定 · 拍摄', '- 待达成 · 2026-12-30 · 摄影'))
})

it('项目属性有缩进续行时拒绝改写，保留其他属性的多行值和独立注释', () => {
  for (const key of ['mode', 'status'] as const) {
    const raw = '---\n' + key + ': active\n  # 注释\n  ongoing\n---\n'
    expect(() => updateProperty(raw, key, 'paused')).toThrow(/属性格式复杂/)
    const safe = '---\n' + key + ': active\n  # 注释\n说明: |\n  第一段\n  第二段\n---\n'
    expect(updateProperty(safe, key, 'paused')).toBe(safe.replace('active', 'paused'))
  }
})
