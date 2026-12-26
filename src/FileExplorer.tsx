import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { Icon } from './Icon'
import { baseName, parentPath, type FoldersByPath } from './vault-explorer'
import './vault-browser.css'

function FolderTree({ tree, selected, expanded, toggle, select, unit }: {
  unit: string; tree: FoldersByPath; selected: string; expanded: Set<string>
  toggle: (path: string) => void; select: (path: string) => void
}) {
  const [cursor, setCursor] = useState('')
  const paths = ['']
  function appendChildren(path: string) {
    for (const child of tree.get(path)!.children) {
      paths.push(child)
      if (expanded.has(child)) appendChildren(child)
    }
  }
  appendChildren('')
  const tab = paths.includes(cursor) ? cursor : nearestVisible(selected)
  function nearestVisible(path: string) {
    while (path && !paths.includes(path)) path = parentPath(path)
    return path
  }
  function navigate(event: KeyboardEvent<HTMLButtonElement>, i: number) {
    const path = paths[i]
    const branch = path && tree.get(path)!.children.length
    let target = i
    switch (event.key) {
      case 'ArrowDown': target++; break
      case 'ArrowUp': target--; break
      case 'Home': target = 0; break
      case 'End': target = paths.length - 1; break
      case 'ArrowRight':
        if (branch && !expanded.has(path)) toggle(path)
        else if (branch || !path) target++
        break
      case 'ArrowLeft':
        if (branch && expanded.has(path)) toggle(path)
        else target = paths.indexOf(parentPath(path))
        break
      default: return
    }
    event.preventDefault()
    event.currentTarget.parentElement?.querySelectorAll('button')[target]?.focus()
  }
  return <div className="directory-tree" role="tree" aria-label="文件目录">
    {paths.map((path, i) => {
      const folder = tree.get(path)!
      const name = path ? baseName(path) : '全部文件'
      const branch = !!path && folder.children.length > 0
      const open = branch && expanded.has(path)
      const depth = path ? path.split('/').length - 1 : 0
      return <button key={path} role="treeitem" aria-label={name} title={path || name}
        aria-description={folder.count + ' ' + unit} aria-level={depth + 1}
        aria-selected={selected === path} aria-expanded={branch ? open : undefined}
        style={{ paddingLeft: 5 + Math.min(depth, 4) * 12 }} tabIndex={tab === path ? 0 : -1}
        onKeyDown={e => navigate(e, i)} onFocus={() => setCursor(path)}
        onClick={e => {
          if (branch && (e.target as Element).closest('.tree-arrow')) toggle(path)
          else select(path)
        }}>
        <span className="tree-arrow">{branch && <Icon name="right" />}</span>
        <Icon name={path ? open ? 'folderOpen' : 'projects' : 'grid'} className="tree-icon" />
        <span className="ellipsis">{name}</span>
        {folder.count > 0 && <small>{folder.count}</small>}
      </button>
    })}
  </div>
}

function Breadcrumb({ current, select }: { current: string; select: (path: string) => void }) {
  const parts = current ? current.split('/') : []
  const [full, setFull] = useState(false)
  const deep = parts.length > 3
  const label = full ? '收起完整路径' : '展开完整路径'
  return <nav className="directory-path" aria-label="目录路径">
    <button aria-current={!current ? 'page' : undefined} onClick={() => select('')}>全部文件</button>
    {deep && <span>
      <Icon name="right" />
      <button aria-label={label} title={label} aria-expanded={full} onClick={() => setFull(!full)}>
        {full ? <Icon name="fold" /> : '…'}
      </button>
    </span>}
    {parts.map((name, i) => {
      if (deep && !full && i < parts.length - 2) return null
      const path = parts.slice(0, i + 1).join('/')
      return <span key={path}>
        <Icon name="right" />
        <button aria-current={path === current ? 'page' : undefined} title={path} onClick={() => select(path)}>
          {name}
        </button>
      </span>
    })}
  </nav>
}


export function FileExplorer({ tree, current, setSelected, toolbar, count, children, unit }: {
  tree: FoldersByPath; current: string; setSelected: (path: string) => void
  toolbar: ReactNode; count: string; children: ReactNode; unit: string
}) {
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set())
  const [showTree, setShowTree] = useState(false)
  const menu = useRef<HTMLButtonElement>(null)
  const pane = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!showTree || !pane.current) return
    const active = pane.current.querySelector<HTMLButtonElement>('[aria-selected=true]')
      ?? pane.current.querySelector<HTMLButtonElement>('[tabindex="0"]')
    active?.focus()
  }, [showTree])

  function closeTree() {
    if (showTree) menu.current?.focus()
    setShowTree(false)
  }
  function toggle(path: string) {
    setExpanded(prev => {
      const next = new Set(prev)
      if (next.has(path)) next.delete(path)
      else next.add(path)
      return next
    })
  }
  function select(path: string) {
    setSelected(path)
    setExpanded(prev => {
      const next = new Set(prev)
      for (let p = path; p; p = parentPath(p)) {
        if (tree.get(p)?.children.length) next.add(p)
      }
      return next
    })
    closeTree()
  }
  return (
    <div className={'vault-browser' + (showTree ? ' show-tree' : '')}>
      <div className="directory-pane" id="vault-directory" ref={pane}
        onKeyDown={e => { if (e.key === 'Escape') closeTree() }}>
        <div className="directory-head">
          <h2>文件目录</h2>
          <button className="iconbtn" aria-label="折叠全部目录" title="折叠全部目录" disabled={!expanded.size}
            onClick={() => setExpanded(new Set())}><Icon name="fold" /></button>
        </div>
        <FolderTree {...{ tree, selected: current, expanded, toggle, select, unit }} />
      </div>
      <div className="explorer-toolbar">
        <button ref={menu} className="tree-toggle" aria-label="切换目录" aria-expanded={showTree}
          aria-controls="vault-directory" onClick={() => setShowTree(!showTree)}>
          <Icon name="projects" />目录
        </button>
        {toolbar}
      </div>
      <div className="directory-scope">
        <Breadcrumb key={current} current={current} select={select} />
        <small aria-live="polite">{count}</small>
      </div>
      {children}
    </div>
  )
}
