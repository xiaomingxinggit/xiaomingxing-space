import { useMemo, useState, type FormEvent } from 'react'
import type { TreeFields, TreeItem, TreeOp } from '../shared/project-tree'
import type { ProjectTools, TreeDraft } from './ProjectOverview'
import { TreeRows } from './ProjectTreeRows'
import { ConfirmDialog, Modal, useDiscard } from './Dialogs'
import { Icon } from './Icon'
import { IconButton } from './Views'
import './project-tree.css'

type Props = ProjectTools & { today: string }
const priorities = { high: '高', medium: '中', low: '低' }

function TaskForm({ edit, busy, project, actions, error, setDraft, write, today }: Props & { edit: TreeDraft }) {
  const { item, parent, source } = edit
  const [name, setName] = useState(item?.title ?? '')
  const [defaultDay, setDefaultDay] = useState('')
  const [startInput, setStart] = useState(item?.start)
  const [dueInput, setDue] = useState(item?.due)
  const start = startInput ?? defaultDay
  const due = dueInput ?? defaultDay
  const [priority, setPriority] = useState(item?.priority)
  const [expanded, expand] = useState(false)
  const dirty = name !== (item?.title ?? '') || start !== (item?.start ?? defaultDay)
    || due !== (item?.due ?? defaultDay) || priority !== item?.priority
  const stale = source.home.version !== project.home.version || source.progress?.version !== project.progress?.version
  const invalid = !!(start && due && start > due)
  const locked = actions.disabled || busy || stale || project.closed || project.home.readOnly || project.progress?.readOnly
  const title = item ? '编辑任务' : parent ? '添加子任务' : '添加任务'
  const { dismiss, confirmation } = useDiscard(dirty, busy, () => setDraft(undefined))
  function toggleFields() {
    if (!item && !defaultDay) setDefaultDay(today)
    expand(!expanded)
  }
  async function submit(e: FormEvent) {
    e.preventDefault()
    if (locked || !name.trim() || invalid) return
    const fields = { title: name.trim(), start: start || undefined, due: due || undefined, priority }
    const op: TreeOp = item ? { kind: 'edit', line: item.line, fields } : { kind: 'add', parent: parent?.line, fields }
    const { path, version } = source.home
    if (await write({ action: 'projectTree', path, version, progressVersion: source.progress?.version ?? null, op })) setDraft(undefined)
  }
  return <Modal close={dismiss} label={title}>
    <div className="dialogtitle"><h2>{title}</h2><div className="fill" />
      <IconButton name="close" title="关闭" onClick={dismiss} disabled={busy} />
    </div>
    <form className="pt-form" onSubmit={submit}>
      {parent && <p className="pt-parent ellipsis"><Icon name="corner" />{parent.title}</p>}
      <label>任务名称
        <input required value={name} placeholder="要完成什么？" readOnly={busy} onChange={e => setName(e.target.value)} />
      </label>
      <button type="button" aria-expanded={expanded} onClick={toggleFields}>
        <Icon name={expanded ? 'down' : 'right'} />日期和优先级
      </button>
      {expanded && <div className="pt-fields">
        <label>开始日期<input type="date" value={start} readOnly={busy} onChange={e => setStart(e.target.value)} /></label>
        <label>截止日期<input type="date" value={due} readOnly={busy} onChange={e => setDue(e.target.value)} /></label>
        <label>优先级<select value={priority ?? ''} disabled={busy}
          onChange={e => setPriority((e.target.value || undefined) as TreeFields['priority'])}>
          <option value="">无</option>
          {Object.entries(priorities).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select></label>
      </div>}
      {(invalid || stale || error) && <div role="alert" className="error-notice">
        {invalid ? '开始日期不能晚于截止日期。' : stale ? '项目进度已变化，请复制修改后重新打开。' : error}
      </div>}
      <footer><small className="ellipsis">{source.label}</small><div className="fill" />
        <button className="subbtn" type="button" disabled={busy} onClick={dismiss}>取消</button>
        <button className="primary" disabled={locked || invalid || !name.trim() || (!!item && !dirty)}>保存</button>
      </footer>
    </form>
    {confirmation}
  </Modal>
}

// 行号随插入和删除变化。用父路径和同名任务的出现次序保存本次浏览的折叠状态。
function branchKeys(tree: TreeItem[]) {
  const names = new Map<string, number>()
  const keys = new Map<number, string>()
  for (const [i, item] of tree.entries()) {
    if (tree[i + 1]?.parent !== item.line) continue
    const path = (item.parent ? keys.get(item.parent) : '') + '/' + JSON.stringify(item.title)
    const order = (names.get(path) ?? 0) + 1
    names.set(path, order)
    keys.set(item.line, path + '#' + order)
  }
  return keys
}

export function ProjectTree(props: Props) {
  const { project, actions, draft, busy, write, setDraft, today } = props
  const { home, total, done, progress, tree, legacy, treeError } = project
  const [details, showDetails] = useState(false)
  const [pending, setPending] = useState<{ source: typeof project; item?: TreeItem }>()
  const [collapsed, collapse] = useState<Set<string>>(new Set())
  const branches = useMemo(() => branchKeys(tree), [tree])
  const folds = new Set([...branches.keys()].filter(line => collapsed.has(branches.get(line)!)))
  const setFolds = (lines: Set<number>) => collapse(new Set([...lines].map(line => branches.get(line)!)))
  const locked = !!(actions.disabled || busy || project.closed || home.readOnly || progress?.readOnly || treeError)
  const percent = total ? Math.round(100 * done / total) : 0
  const ongoing = project.mode === 'ongoing'
  async function change(op: Exclude<TreeOp, { kind: 'import' }>) {
    if (locked) return
    const { path, version } = home
    const saved = await write({ action: 'projectTree', path, version, progressVersion: progress?.version ?? null, op })
    if (saved && op.kind === 'move' && op.position === 'inside') {
      folds.delete(op.target)
      setFolds(folds)
    }
  }
  const count = legacy.reduce((n, f) => n + f.tasks.length, 0)
  const stale = pending && (pending.source.home.version !== home.version || pending.source.progress?.version !== progress?.version
    || (!pending.item && (pending.source.legacy.length !== legacy.length || pending.source.legacy.some((f, i) =>
      f.path !== legacy[i].path || f.version !== legacy[i].version))))
  function applyPending() {
    if (!pending || stale || locked) return
    setPending(undefined)
    if (pending.item) return void change({ kind: 'delete', line: pending.item.line })
    void write({ action: 'importProjectTasks', path: home.path, version: home.version,
      progressVersion: progress?.version ?? null, sources: legacy.map(({ path, version }) => ({ path, version })) })
  }
  function add(parent?: TreeDraft['parent']) {
    if (parent) setFolds(new Set([...folds].filter(line => line !== parent.line)))
    setDraft({ kind: 'tree', source: project, parent })
  }
  const toggleDetails = (details ? '隐藏' : '显示') + '日期和优先级'
  return <section className="card project-tree" aria-label="项目进度">
    <div className="pt-head">
      <h2><Icon name="tasks" />项目进度</h2>
      <div className="pt-tools">
        {branches.size > 0 && <IconButton name="fold" title={folds.size ? '全部展开' : '全部折叠'}
          onClick={() => collapse(folds.size ? new Set() : new Set(branches.values()))} />}
        {total > 0 && <button className="iconbtn" title={toggleDetails} aria-label={toggleDetails} aria-pressed={details}
          onClick={() => showDetails(!details)}><Icon name="daily" /></button>}
        {progress && <IconButton name="file" title="查看进度原文" onClick={() => actions.open(progress, true)} />}
      </div>
      <button className="primary pt-add" disabled={locked} onClick={() => add()}><Icon name="plus" />添加任务</button>
    </div>
    {treeError ? <p className="error-notice" role="alert">{treeError}</p> : !total ? <div className="pt-empty">
      <Icon name="list" /><strong>尚未规划</strong>
      {!locked && (legacy.length > 0
        ? <button className="subbtn" onClick={() => setPending({ source: project })}>导入旧任务（{count}）</button>
        : <span>先添加一项任务，再按需要拆成子任务。</span>)}
    </div> : <>
      <div className="pt-summary">
        <strong>{percent}%</strong>
        <progress aria-label={ongoing ? '任务完成率' : '项目完成率'} value={percent} max="100" />
        <span title="仅统计最末级任务">{ongoing
          ? <>累计完成 {done} 项 · 未完成 {total - done} 项</>
          : <>已完成 {done} / {total}</>}</span>
      </div>
      <TreeRows version={progress?.version} {...{ tree, locked, details, today, folds, setFolds, change, add }}
        remove={item => setPending({ source: project, item })}
        edit={item => setDraft({ kind: 'tree', source: project, item })} />
    </>}
    {pending && <ConfirmDialog title={pending.item ? '删除任务' : '导入旧任务'} danger={!!pending.item}
      action={pending.item ? '确认删除' : '确认导入'} close={() => setPending(undefined)} onConfirm={applyPending}
      disabled={locked || stale} error={stale ? '项目内容已变化，请关闭窗口后重新核对。' : ''}>
      {pending.item
        ? <p>确定删除「{pending.item.title}」{pending.source.tree.some(n => n.parent === pending.item?.line) && '和全部子任务'}吗？</p>
        : <><p>将 {count} 条旧任务导入项目进度？</p><small>原文件会保留，之后只统计项目进度。</small></>}
    </ConfirmDialog>}
    {draft?.kind === 'tree' && <TaskForm {...props} edit={draft} />}
  </section>
}
