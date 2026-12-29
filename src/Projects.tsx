import { useState } from 'react'
import { projectModes, projectStatuses, type Project } from '../shared/projects'
import type { Attachment, Note, ProjectStatus, Snapshot } from '../shared/vault'
import { AttachmentPreview, AttachmentRow, findAttachments, useAttachmentInput } from './Attachments'
import { ProjectAttachmentList } from './ProjectAttachmentList'
import { ProjectDetails, previewCount } from './ProjectDetails'
import { Icon, IconPath } from './Icon'
import { IconButton, ProjectModeBadge } from './Views'
import { ProjectTree } from './ProjectTree'
import { ProjectProgress } from './ProjectProgress'
import { Progress, ProjectOverview, type ProjectDraft, type ProjectTools } from './ProjectOverview'
import { fileColor, obsidianUrl, when, type Actions, type Write } from './workspace'
import type { Upload } from './useVault'
import './projects.css'

type Props = {
  vault: Snapshot; projects: Project[]; path: string; actions: Actions; write: Write; upload: Upload
  enter: (path: string) => void
  remove: (project: Project) => void
  busy: boolean; error: string; openCanvas: () => void
}

const filters = { all: '全部', ...projectStatuses }
const statusOf = (file: Note) => file.status || 'active'

const orders = { active: '进行中优先', milestone: '里程碑日期', recent: '最近更新' }
const priority = (p: Project) => p.closed ? 2 : statusOf(p.home) === 'active' ? 0 : 1

function ProjectCard({ project, today, enter, remove, disabled }: {
  project: Project; today: string; disabled: boolean
} & Pick<Props, 'enter' | 'remove'>) {
  const { home, updated, goal, attachments } = project
  const status = statusOf(home)
  const next = project.nextMilestone
  const end = project.closed && project.history.find(h => h.status === '已完成' || h.status === '已终止')
  const summary = (end && end.reason) || goal || project.dir || home.path
  return <article className={'project-card card ' + fileColor(home)}>
    <button className="project-card-title" onClick={() => enter(home.path)} title={home.path}>
      <span className="tile"><Icon name="projects" /></span>
      <strong className="ellipsis">{project.label}</strong>
      <span className="project-badge" data-status={status}>{Object.hasOwn(projectStatuses, status)
        ? projectStatuses[status as ProjectStatus] : status}</span>
    </button>
    <span className="project-summary">
      <ProjectModeBadge mode={project.mode} />
      <span className="ellipsis">{summary}</span>
    </span>
    <Progress project={project} />
    {next && <span className="next-stage" title={next.name}>
      <Icon name="flag" /><span className="ellipsis">{next.name}</span>
      {next.date && <time dateTime={next.date} title={next.date} data-urgent={next.date <= today || undefined}>
        {next.date === today ? '今天到期' : (next.date < today ? '已逾期 · ' : '') + next.date}
      </time>}
    </span>}
    <span className="project-card-foot">
      {project.dir ? <><Icon name="attachments" />{attachments.length} 个附件</> : '单文件'}
      <time title={new Date(updated).toLocaleString()}>{when(updated)}</time>
      <IconButton name="trash" title={'删除项目「' + project.label + '」'} extra="delete-action"
        disabled={disabled || home.readOnly} onClick={() => remove(project)} />
    </span>
  </article>
}

function ProjectPanel(props: Props & ProjectTools) {
  const { project, vault, actions, upload, enter } = props
  const { home, dir, attachments } = project
  const locked = actions.disabled || home.readOnly
  const [preview, setPreview] = useState<Attachment>()
  const newest = findAttachments(attachments, 'all', '', 'newest').slice(0, previewCount)
  const { button, drop } = useAttachmentInput(upload, locked || project.closed, home)
  return <section className={'project-panel ' + fileColor(home)} aria-label="项目管理">
    <div className="project-back">
      <button onClick={() => enter('')}><Icon name="left" />全部项目</button>
      <div className="project-links">
        {dir && <button className="canvas-link" onClick={props.openCanvas}><Icon name="edit" />项目画板</button>}
        <a href={obsidianUrl(vault.name, home.path)}>在 Obsidian 中打开<Icon name="arrow" /></a>
      </div>
    </div>
    <ProjectOverview {...props} />
    {dir ? <div className="project-columns">
      <ProjectTree {...props} today={vault.today} />
      <div className="project-files">
        <ProjectProgress {...props} today={vault.today} />
        <section className="card project-attachments" {...drop}>
          <div className="project-head">
            <ProjectDetails title="项目附件" count={attachments.length}>
              {() => <ProjectAttachmentList files={attachments} onOpen={setPreview} />}
            </ProjectDetails>
            {button}
          </div>
          {attachments.length ? <div className="project-rows">
            {newest.map(file => <AttachmentRow key={file.id} compact file={file} onOpen={setPreview} />)}
          </div> : <p className="project-quiet">拖入文件，或点击「添加附件」</p>}
        </section>
      </div>
    </div> : <ProjectProgress {...props} today={vault.today} />}
    {preview && <AttachmentPreview file={preview} vaultName={vault.name} close={() => setPreview(undefined)}
      missing={!attachments.some(file => file.id === preview.id)} />}
  </section>
}

function ProjectArt() {
  return <svg viewBox="0 0 176 108" width="156" fill="none" aria-hidden="true" className="project-art"
    strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
    <ellipse cx="89" cy="94" rx="61" ry="6" fill="var(--selected)" />
    <path d="M40 38q0-6 6-6h24l8 8h48q5 0 5 6v42H40Z" fill="var(--selected)" stroke="currentColor" />
    <g transform="rotate(-11 79 45)" stroke="currentColor">
      <rect x="54" y="18" width="56" height="60" rx="5" fill="var(--paper)" />
      <path d="M65 30h17m-17 8h32m-32 8h26" opacity=".58" />
    </g>
    <path d="M80 60V29q0-5 5-5h32q5 0 5 5v30" fill="var(--paper)" stroke="currentColor" />
    <path d="m89 38 3 3 6-7m6 4h10m-25 9h25" stroke="currentColor" />
    <path d="M33 55q-1-5 5-5h33l6 6h56q6 0 5 6l-5 26q-1 5-6 5H47q-6 0-7-6Z" fill="currentColor" />
    <path d="M47 58h18" stroke="white" strokeWidth="2" />
    <g transform="translate(77 62)" stroke="white" strokeWidth="2"><IconPath name="projects" /></g>
    <path d="m24 31 5 4m-5 10-7-1m118-8 6-5m1 14 9-1" stroke="#ff924f" strokeWidth="2.5" />
    <path d="M127 9q0 8 7 8-7 0-7 8 0-8-7-8 7 0 7-8M25 65q0 7 6 7-6 0-6 7 0-7-6-7 6 0 6-7" fill="currentColor" />
  </svg>
}

export function Projects(props: Props) {
  const { actions, projects, path, enter } = props
  const [filter, setFilter] = useState('all')
  const [query, setQuery] = useState('')
  const [order, setOrder] = useState<keyof typeof orders>('active')
  const [editing, setDraft] = useState<ProjectDraft>()
  const draft = editing?.source.home.path === path ? editing : undefined
  const selected = projects.find(project => project.home.path === path)
  // 外部移动主页时保留弹窗和输入，直到用户确认关闭或恢复文件。
  const project = selected ?? draft?.source
  if (project) return <ProjectPanel key={path} {...props} {...{ project, draft, setDraft }}
    actions={selected ? actions : { ...actions, disabled: true }}
    error={selected ? props.error : '项目主页已移走或删除，草稿仍在。请复制修改或恢复原文件。'} />
  const term = query.trim().toLowerCase()
  const count = (key: string) => key === 'all' ? projects.length : projects.filter(p => statusOf(p.home) === key).length
  const visible = projects.filter(({ home, goal, mode }) => (filter === 'all' || statusOf(home) === filter)
    && (!term || [home.title, home.path, goal, projectModes[mode]].some(value => value.toLowerCase().includes(term))))
  if (order === 'active') visible.sort((a, b) => priority(a) - priority(b))
  if (order === 'milestone') {
    const due = (p: Project) => p.nextMilestone?.date || '9999-12-32'
    visible.sort((a, b) => due(a).localeCompare(due(b)) || priority(a) - priority(b))
  }
  return <section className="projects-page" aria-label="项目总览">
    <header className="vault-top">
      <div>
        <h1>项目</h1>
        <div className="vault-meta">
          <ProjectModeBadge mode="goal" count={projects.filter(p => p.mode === 'goal').length} />
          <ProjectModeBadge mode="ongoing" count={projects.filter(p => p.mode === 'ongoing').length} />
        </div>
      </div>
      <div className="vault-actions">
        <button className="primary" disabled={actions.disabled} onClick={() => actions.create('projects')}>
          <Icon name="plus" />新建项目
        </button>
      </div>
    </header>
    {path && <div className="project-missing" role="status">项目主页已移动或删除。<button onClick={() => enter('')}>返回项目总览</button></div>}
    <section className="card project-stats" aria-label="项目统计">
      {Object.entries(filters).map(([key, label]) =>
        <button key={key} aria-pressed={key === filter} onClick={() => setFilter(key)} data-status={key}>
          <span>{label}</span><b>{count(key)}</b>
        </button>)}
    </section>
    {projects.length ? <>
      <div className="project-filters">
        <h2>{filter === 'all' ? '全部项目' : filters[filter as keyof typeof filters]}<small>{visible.length}</small></h2>
        <label className="explorer-search">
          <Icon name="search" />
          <input type="search" aria-label="搜索项目" placeholder="搜索项目或简介" value={query}
            onChange={e => setQuery(e.target.value)} />
          {query && <button className="iconbtn" aria-label="清除搜索" onClick={() => setQuery('')}><Icon name="close" /></button>}
        </label>
        <label className="explorer-sort" title={orders[order]}>
          <Icon name="sort" />
          <select value={order} aria-label="项目排序" onChange={e => setOrder(e.target.value as keyof typeof orders)}>
            {Object.entries(orders).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
          </select>
          <Icon name="down" />
        </label>
      </div>
      {visible.length ? <div className="project-grid">
        {visible.map(p => <ProjectCard key={p.home.path} project={p} today={props.vault.today} enter={enter}
          remove={props.remove} disabled={actions.disabled} />)}
      </div> : <div className="card project-blank"><Icon name="search" />
        <h2>没有匹配的项目</h2><button onClick={() => { setFilter('all'); setQuery('') }}>清除筛选</button>
      </div>}
    </> : <div className="card project-blank">
      <ProjectArt />
      <h2>还没有项目</h2>
      <p>每个项目都有独立的画板，上传的文件统一存入项目附件。</p>
      <button className="primary" disabled={actions.disabled} onClick={() => actions.create('projects')}>
        <Icon name="plus" />创建第一个项目
      </button>
    </div>}
  </section>
}
