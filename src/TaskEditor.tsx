import { useState } from 'react'
import type { Project } from '../shared/projects'
import { taskFile } from '../shared/project-files'
import { Modal, TaskFields } from './Dialogs'
import { Icon } from './Icon'
import { useUnsaved } from './useVault'
import { IconButton } from './Views'
import { stateOf, type Item, type Write } from './workspace'

export function EditTask({ entry, today, project, locked, busy, write, error, close, afterEdit }: {
  entry: Item; today: string; project?: Project; locked: boolean; busy: boolean; write: Write; error: string; close: () => void
  afterEdit?: (day: string) => void
}) {
  const { task, file } = entry
  const [title, setTitle] = useState(task.label)
  const [day, setDay] = useState(task.date ?? '')
  const [state, setState] = useState(stateOf(task))
  const dirty = title.trim() !== task.label || day !== (task.date ?? '') || state !== stateOf(task)
  const current = project?.todos.find(f => f.path === file.path)
  const stale = current?.version !== file.version || current.readOnly
  const blocked = project?.todos.some(f => f.path === project.dir + '/' + taskFile(day || null) && f.readOnly)
  const disabled = locked || stale || blocked || !title.trim() || !dirty
  useUnsaved(dirty)
  function dismiss() {
    if (!busy && (!dirty || confirm('放弃这次任务修改吗？'))) close()
  }
  async function save() {
    if (disabled) return
    const saved = await write({ action: 'editProjectTask', path: file.path, version: file.version,
      line: task.line, title: title.trim(), day: day || null, state })
    if (saved) { afterEdit?.(day); close() }
  }
  return <Modal label="编辑任务" close={dismiss}>
    <div className="dialogtitle">
      <Icon name="tasks" /><h2>编辑任务</h2><div className="fill" /><IconButton name="close" title="关闭" disabled={busy} onClick={dismiss} />
    </div>
    <form onSubmit={e => { e.preventDefault(); void save() }}>
      <label>任务<input required maxLength={90} readOnly={busy} value={title} onChange={e => setTitle(e.target.value)} /></label>
      <TaskFields {...{ state, setState, day, setDay, today, busy }} optional />
      {blocked && !stale && <p className="error-notice" role="alert">目标日期的文件只读，请先检查权限。</p>}
      {(error || stale) && <p className="error-notice" role="alert">{stale ? '任务原文已改变，请重新打开。' : error}</p>}
      <footer><div className="fill" />
        <button type="button" className="subbtn" disabled={busy} onClick={dismiss}>取消</button>
        <button className="primary" disabled={disabled}>保存修改</button>
      </footer>
    </form>
  </Modal>
}
