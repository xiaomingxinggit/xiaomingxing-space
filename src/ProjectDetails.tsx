import { useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Modal } from './Dialogs'
import { Icon } from './Icon'
import { IconButton } from './Views'
import './project-details.css'

const icons = { 里程碑: 'flag', 项目历程: 'recent', 项目附件: 'attachments' }
export const previewCount = 2

type Props = {
  title: keyof typeof icons
  count: number
  done?: number
  error?: string
  children: () => ReactNode
}

export function ProjectDetails({ title, count, done, error, children }: Props) {
  const [open, setOpen] = useState(false)
  const close = () => setOpen(false)
  const label = '查看全部' + title
  const number = done === undefined ? count : done + ' / ' + count
  return <>
    <h2 aria-label={title}>
      <button className="project-details" aria-label={label} aria-haspopup="dialog" title={label}
        onClick={() => setOpen(true)}>
        <Icon name={icons[title]} />{title}
      </button>
    </h2>
    {open && createPortal(<Modal sheet label={title} close={close}>
      <header className="dialogtitle project-drawer-title">
        <Icon name={icons[title]} /><h2>{title}</h2><small>{number}</small><div className="fill" />
        <IconButton name="close" title="关闭" onClick={close} />
      </header>
      {error && <div role="alert" className="error-notice">{error}</div>}
      <div className="sheetbody project-drawer-body">{children()}</div>
    </Modal>, document.body)}
  </>
}
