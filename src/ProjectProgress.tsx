import { useState, type FormEvent } from 'react'
import type { Project } from '../shared/projects'
import type { Milestone } from '../shared/project-markdown'
import type { Mutation } from '../shared/vault'
import type { ProjectDraft, ProjectTools } from './ProjectOverview'
import { Modal } from './Dialogs'
import { Icon } from './Icon'
import { IconButton } from './Views'
import { useUnsaved } from './useVault'

export type ProgressEdit = Extract<ProjectDraft, { kind: 'progress' | 'milestone' }>
type Props = ProjectTools & { today: string }

export function milestoneChange(project: Project, value: Milestone, index?: number): Mutation {
  const { path, version } = project.home
  const file = index === undefined ? undefined : project.milestones[index]?.file
  const { name, date, done } = value
  return {
    action: 'milestone', path, version, milestone: { name, date, done },
    ...(file ? { record: { path: file.path, version: file.version } } : { index }),
  }
}

export function ProgressDialog({ edit, project, busy, actions, error, write, close }: Pick<Props, 'project' | 'busy' | 'actions' | 'error' | 'write'> & {
  edit: ProgressEdit; close: () => void
}) {
  const progress = edit.kind === 'progress'
  const heading = progress ? '更新进展' : edit.milestone ? '编辑里程碑' : '新增里程碑'
  const [text, setText] = useState(edit.milestone?.name || '')
  const [date, setDate] = useState(edit.milestone?.date || '')
  const { path, version } = edit.source.home
  const dirty = text !== (edit.milestone?.name || '') || date !== (edit.milestone?.date || '')
  const file = edit.index === undefined ? undefined : edit.source.milestones[edit.index]?.file
  const current = file && project.milestones.find(m => m.file?.path === file.path)?.file
  const stale = project.home.version !== version || (!!file && file.version !== current?.version)
  const locked = actions.disabled || project.home.readOnly || current?.readOnly || stale || project.closed
  const warning = stale ? '项目或里程碑已变化，请复制内容并重新打开。' : error
  useUnsaved(dirty)
  function dismiss() {
    if (!busy && (!dirty || confirm('放弃未保存的修改？'))) close()
  }
  async function save(event: FormEvent) {
    event.preventDefault()
    if (locked || !text.trim()) return
    const saved = progress
      ? await write({ action: 'projectProgress', path, version, message: text })
      : await write(milestoneChange(edit.source, { name: text, date, done: !!edit.milestone?.done }, edit.index))
    if (saved) close()
  }
  return <Modal label={heading} close={dismiss}>
    <div className="dialogtitle"><h2>{heading}</h2><div className="fill" />
      <IconButton name="close" title="关闭" onClick={dismiss} disabled={busy} />
    </div>
    <form onSubmit={save}>
      <label>{progress ? '本次进展' : '里程碑名称'}
        <input required value={text} maxLength={progress ? 500 : 120} readOnly={busy} onChange={e => setText(e.target.value)}
          placeholder={progress ? '这次推进了什么？' : '例如，首版上线'} />
      </label>
      {!progress && <label>目标日期（选填）
        <input type="date" value={date} min="1000-01-01" max="9999-12-31" readOnly={busy} onChange={e => setDate(e.target.value)} />
      </label>}
      {warning && <div className="error-notice" role="alert">{warning}</div>}
      <footer><small className="ellipsis">{project.label}</small><div className="fill" />
        <button type="button" className="subbtn" disabled={busy} onClick={dismiss}>取消</button>
        <button className="primary" disabled={locked || !dirty || !text.trim()}>保存</button>
      </footer>
    </form>
  </Modal>
}

export function ProjectProgress(props: Props) {
  const { project, today, actions, write } = props
  const { home, milestones, created, history } = project
  const { draft, setDraft } = props
  const locked = project.closed || home.readOnly || actions.disabled
  const count = milestones.filter(m => m.done).length
  async function toggle(index: number) {
    if (locked) return
    const item = milestones[index]
    await write(milestoneChange(project, { ...item, done: !item.done }, index))
  }
  return <>
    <section className="card milestones" aria-label="里程碑">
      <div className="project-head">
        <h2><Icon name="flag" />里程碑<small>{count} / {milestones.length}</small></h2>
        <button className="asset-add" disabled={locked} onClick={() => setDraft({ source: project, kind: 'milestone' })}>
          <Icon name="plus" />新增里程碑
        </button>
      </div>
      {milestones.length ? <ol className="project-rows">
        {milestones.map((milestone, index) => {
          const { name, date, done } = milestone
          const late = !done && date && date < today && !project.closed
          return <li key={index} data-done={done} data-late={late || undefined}>
            <span className="milestone-marker"><Icon name={done ? 'check' : 'flag'} /></span>
            <button className="milestone-title" aria-label={'编辑里程碑「' + name + '」'} disabled={locked || milestone.file?.readOnly}
              title={name} onClick={() => setDraft({ source: project, kind: 'milestone', milestone, index })}>
              <b>{name}</b>
              <small>{done ? '已达成' : late ? '已逾期' : date === today && !project.closed ? '今天到期' : '待达成'}{date && <time dateTime={date}> · {date}</time>}</small>
            </button>
            <button className="milestone-action" disabled={locked || milestone.file?.readOnly}
              aria-label={(done ? '恢复' : '达成') + '里程碑「' + name + '」'} onClick={() => void toggle(index)}>
              {done ? '恢复' : '达成'}
            </button>
          </li>
        })}
      </ol> : <p className="project-quiet">{project.closed ? '暂无里程碑' : '为下一项阶段成果设定目标日期'}</p>}
    </section>
    <section className="card history-panel" aria-label="项目历程">
      <div className="project-head">
        <h2><Icon name="recent" />项目历程</h2>
        <button className="asset-add" disabled={locked} onClick={() => setDraft({ source: project, kind: 'progress' })}>
          <Icon name="edit" />更新进展
        </button>
      </div>
      {(history.length > 0 || created) ? <ol>{history.map((event, i) => <li key={i}>
        <time dateTime={event.date}>{event.date}</time>
        <div><span>{event.status}</span>{event.reason && <p>{event.reason}</p>}</div>
      </li>)}
        {created && <li><time dateTime={created}>{created}</time><span>创建项目</span></li>}
      </ol> : <p className="project-quiet">暂无进展记录</p>}
    </section>
    {draft && (draft.kind === 'progress' || draft.kind === 'milestone') && <ProgressDialog {...props} edit={draft} close={() => setDraft(undefined)} />}
  </>
}
