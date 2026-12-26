import { useState, type FormEvent } from 'react'
import { isClosed, projectModes, projectStatuses, type Project } from '../shared/projects'
import { section, type Milestone } from '../shared/project-markdown'
import type { ProjectMode, ProjectStatus } from '../shared/vault'
import { Modal } from './Dialogs'
import { Icon } from './Icon'
import { useUnsaved } from './useVault'
import { IconButton } from './Views'
import type { Actions, Write } from './workspace'

type Sheet = { kind: 'overview'; source: Project; next?: ProjectStatus }
export type ProjectDraft = Sheet | { kind: 'progress' | 'milestone'; source: Project; milestone?: Milestone; index?: number }

export interface ProjectTools {
  project: Project
  draft?: ProjectDraft
  setDraft: (draft?: ProjectDraft) => void
  write: Write
  actions: Actions
  busy: boolean
  error: string
  board: (path: string) => void
}

export function Progress({ project, board }: Pick<ProjectTools, 'project' | 'board'>) {
  const total = project.tasks.length
  const percent = total ? Math.round(100 * project.done / total) : 0
  const ongoing = project.mode === 'ongoing'
  return <button className="project-meter" onClick={() => board(project.home.path)} aria-label="查看项目 TODO"
    title={project.label + ' · 查看项目 TODO'} aria-description={project.label + '，已完成 ' + project.done + ' / ' + total}>
    <span><span>任务进度<span className="meter-link">TODO<Icon name="right" /></span></span>{!ongoing && <strong>{project.done} / {total}</strong>}</span>
    {ongoing
      ? <span className="project-running"><strong>累计完成 {project.done} 项</strong><span>未完成 {total - project.done} 项</span></span>
      : <progress aria-label="项目任务进度" value={percent} max="100" />}
  </button>
}

function EditOverview({ project, write, busy, actions, error, sheet, close }: ProjectTools & {
  sheet: Sheet; close: () => void
}) {
  const { source, next } = sheet
  const original = source.home
  const [mode, setMode] = useState(source.mode)
  const originalGoal = section(original.raw, '项目目标') ?? ''
  const [goal, setGoal] = useState(originalGoal)
  const [reason, setReason] = useState('')
  const stopped = next === 'stopped'
  const stale = original.version !== project.home.version
  const dirty = next ? !!reason : mode !== source.mode || goal !== originalGoal
  useUnsaved(dirty)
  function dismiss() {
    if (!busy && (!dirty || confirm('放弃未保存的修改？'))) close()
  }
  async function save(event: FormEvent) {
    event.preventDefault()
    if (actions.disabled || stale || (next && !reason.trim())) return
    const { path, version } = original
    const saved = next
      ? await write({ action: 'projectStatus', path, version, status: next, reason: reason.trim() })
      : await write({ action: 'projectInfo', path, version,
        mode: mode !== source.mode ? mode : undefined, goal: goal !== originalGoal ? goal : undefined })
    if (saved) close()
  }
  const title = next ? stopped ? '终止项目' : '完成项目' : '编辑项目概览'
  return <Modal close={dismiss} label={title}>
    <div className="dialogtitle"><h2>{title}</h2><div className="fill" />
      <IconButton name="close" title="关闭" onClick={dismiss} disabled={busy} />
    </div>
    <form onSubmit={save}>
      {next ? <>
        <p className="close-note">「{project.label}」将退出工作台统计和日常 TODO。文件及任务都会保留，之后可以恢复项目。</p>
        <label>{stopped ? '终止原因' : '项目成果'}
          <input value={reason} required maxLength={500} readOnly={busy}
            placeholder={stopped ? '为什么决定停在这里？' : '最终交付了什么？'} onChange={e => setReason(e.target.value)} />
        </label>
      </> : <>
        <label>项目类型<select value={mode} disabled={busy} onChange={e => setMode(e.target.value as ProjectMode)}>
          {Object.entries(projectModes).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
        </select></label>
        <label>{mode === 'ongoing' ? '运营方向' : '项目目标'}
          <textarea maxLength={100000} readOnly={busy} value={goal} onChange={e => setGoal(e.target.value)} />
        </label>
      </>}
      {(stale || error) && <div role="alert" className="error-notice">
        {stale ? '项目主页已变化，原文未覆盖。请复制修改后重新打开。' : error}
      </div>}
      <footer>
        <div className="fill" />
        <button type="button" className="subbtn" disabled={busy} onClick={dismiss}>取消</button>
        <button className="primary" disabled={actions.disabled || stale || (next ? !reason.trim() : !dirty)}>
          {next ? stopped ? '确认终止' : '确认完成' : '保存'}
        </button>
      </footer>
    </form>
  </Modal>
}

export function ProjectOverview(props: ProjectTools) {
  const { project, actions, write, board } = props
  const { home, dir, goal, mode, history } = project
  const end = history.find(event => event.status === (home.status === 'stopped' ? '已终止' : '已完成'))
  const { draft, setDraft } = props
  const locked = actions.disabled || home.readOnly
  const status = home.status || 'active'
  const goalTitle = mode === 'ongoing' ? '运营方向' : '项目目标'
  function change(next: ProjectStatus) {
    if (isClosed(next)) setDraft({ source: project, kind: 'overview', next })
    else void write({ action: 'projectStatus', path: home.path, version: home.version, status: next })
  }
  return <>
    <header className="project-heading">
      <div className="project-identity">
        <span className="tile"><Icon name="rocket" /></span>
        <div><h1>{project.label}</h1>
          <span title={home.path}>{projectModes[mode]} · {dir || '单文件 · ' + home.path}</span>
        </div>
      </div>
      <div className="project-options">
        <label className="project-badge" data-status={status}>
          <select aria-label="项目状态" value={status} disabled={locked} onChange={e => change(e.target.value as ProjectStatus)}>
            {!Object.hasOwn(projectStatuses, status) && <option value={status}>{status}</option>}
            {Object.entries(projectStatuses).map(([key, label]) =>
              <option key={key} value={key}>{key === 'stopped' ? '已终止（墓碑）' : label}</option>)}
          </select>
          <Icon name="down" />
        </label>
        <button className="subbtn" onClick={() => actions.open(home)}><Icon name="file" />打开主页</button>
      </div>
    </header>
    <section className="card project-glance" aria-label="项目概览">
      <div>
        <h2>{goalTitle}
          <button aria-label="编辑项目概览" title="编辑项目概览" disabled={locked}
            onClick={() => dir ? setDraft({ source: project, kind: 'overview' }) : actions.open(home, true)}>
            <Icon name="edit" />
          </button>
        </h2>
        <p>{goal || '还没有填写' + goalTitle}</p>
        {project.closed && end?.reason &&
          <div className="project-outcome"><strong>{status === 'stopped' ? '终止原因' : '项目成果'}</strong>{end.reason}</div>}
      </div>
      <Progress project={project} board={board} />
    </section>
    {draft?.kind === 'overview' && <EditOverview {...props} sheet={draft} close={() => setDraft(undefined)} />}
  </>
}
