import { useState, type FormEvent } from 'react'
import { isClosed, projectIntroLabel, projectModes, projectStatuses, type Project } from '../shared/projects'
import { section, type Milestone } from '../shared/project-markdown'
import type { ProjectMode, ProjectStatus } from '../shared/vault'
import type { TreeItem } from '../shared/project-tree'
import { Modal, useDiscard } from './Dialogs'
import { Icon } from './Icon'
import { IconButton, ProjectModeBadge } from './Views'
import type { Actions, Write } from './workspace'

type Sheet = { kind: 'overview'; source: Project; next?: ProjectStatus }
export type TreeDraft = { kind: 'tree'; source: Project; item?: TreeItem; parent?: TreeItem }
export type ProjectDraft = Sheet | TreeDraft | { kind: 'progress' | 'milestone'; source: Project; milestone?: Milestone; index?: number }

export interface ProjectTools {
  project: Project
  draft?: ProjectDraft
  setDraft: (draft?: ProjectDraft) => void
  write: Write
  actions: Actions
  busy: boolean
  error: string
}

export function Progress({ project }: Pick<ProjectTools, 'project'>) {
  const { done, total, mode } = project
  const percent = total ? Math.round(100 * done / total) : 0
  return <div className="project-meter">
    <span><span>项目进度</span><strong>{!total ? '尚未规划' : mode === 'ongoing'
      ? '累计完成 ' + done + ' 项 · 未完成 ' + (total - done) + ' 项'
      : done + ' / ' + total + ' · ' + percent + '%'}</strong></span>
    {mode !== 'ongoing' && <progress aria-label="项目进度" value={percent} max="100" />}
  </div>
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
  const { dismiss, confirmation } = useDiscard(dirty, busy, close)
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
        <p className="close-note">「{project.label}」将退出工作台统计。文件及任务都会保留，之后可以恢复项目。</p>
        <label>{stopped ? '终止原因' : '项目成果'}
          <input value={reason} required maxLength={500} readOnly={busy}
            placeholder={stopped ? '为什么决定停在这里？' : '最终交付了什么？'} onChange={e => setReason(e.target.value)} />
        </label>
      </> : <>
        <label>项目类型<select value={mode} disabled={busy} onChange={e => setMode(e.target.value as ProjectMode)}>
          {Object.entries(projectModes).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
        </select></label>
        <label>{projectIntroLabel}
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
    {confirmation}
  </Modal>
}

export function ProjectOverview(props: ProjectTools & { remove: (project: Project) => void }) {
  const { project, actions, write } = props
  const { home, dir, goal, mode, history } = project
  const end = history.find(event => event.status === (home.status === 'stopped' ? '已终止' : '已完成'))
  const { draft, setDraft } = props
  const locked = actions.disabled || home.readOnly
  const status = home.status || 'active'
  function change(next: ProjectStatus) {
    if (isClosed(next)) setDraft({ source: project, kind: 'overview', next })
    else void write({ action: 'projectStatus', path: home.path, version: home.version, status: next })
  }
  return <>
    <header className="project-heading">
      <div className="project-identity">
        <span className="tile"><Icon name="projects" /></span>
        <div><h1>{project.label}</h1>
          <span className="project-location" title={home.path}>
            <ProjectModeBadge mode={mode} />
            <span>{dir || '单文件 · ' + home.path}</span>
          </span>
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
        <IconButton name="trash" title="删除项目" extra="delete-action" disabled={locked} onClick={() => props.remove(project)} />
      </div>
    </header>
    <section className="card project-glance" aria-label="项目概览">
      <div>
        <h2>{projectIntroLabel}
          <button aria-label="编辑项目概览" title="编辑项目概览" disabled={locked}
            onClick={() => dir ? setDraft({ source: project, kind: 'overview' }) : actions.open(home, true)}>
            <Icon name="edit" />
          </button>
        </h2>
        <p>{goal || '还没有填写' + projectIntroLabel}</p>
        {project.closed && end?.reason &&
          <div className="project-outcome"><strong>{status === 'stopped' ? '终止原因' : '项目成果'}</strong>{end.reason}</div>}
      </div>
    </section>
    {draft?.kind === 'overview' && <EditOverview {...props} sheet={draft} close={() => setDraft(undefined)} />}
  </>
}
