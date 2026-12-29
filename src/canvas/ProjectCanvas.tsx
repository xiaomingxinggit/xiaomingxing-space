import { useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react'
import type { Project } from '../../shared/projects'
import type { Attachment, Snapshot } from '../../shared/vault'
import { AttachmentPreview } from '../Attachments'
import type { Refresh, Upload } from '../useVault'
import type { Actions } from '../workspace'
import { Whiteboard } from './Whiteboard'
import './whiteboard.css'

type Props = {
  displayName: string
  project?: Project; vault: Snapshot; actions: Actions; refresh: Refresh; notify: (message: string) => void
  error: string; clearError: () => void; busy: boolean; upload: Upload; canLeave: Ref<(leave: () => void) => void>; back: () => void
}

export default function ProjectCanvas(props: Props) {
  const last = useRef(props.project)
  useEffect(() => { if (props.project) last.current = props.project }, [props.project])
  const project = props.project ?? last.current
  const guard = useRef<(leave: () => void) => void>(null)
  const [preview, setPreview] = useState<Attachment>()
  const allowLeave = (leave: () => void) => {
    if (props.busy) return
    if (guard.current) guard.current(leave)
    else leave()
  }
  useImperativeHandle(props.canLeave, () => allowLeave)
  if (!project?.dir) return <div className="empty">找不到项目文件夹。<button className="subbtn" onClick={props.back}>返回项目</button></div>
  const locked = !props.project || props.actions.disabled || project.closed || project.home.readOnly
  const error = props.project ? props.error : '项目主页已移走或删除，当前内容仅供查看。'

  return <>
    <Whiteboard {...props} {...{ project, locked, error, guard }} preview={setPreview}
      exit={props.back} />
    {preview && <AttachmentPreview file={preview} vaultName={props.vault.name} close={() => setPreview(undefined)}
      missing={!props.vault.attachments.some(item => item.id === preview.id)} />}
  </>
}
