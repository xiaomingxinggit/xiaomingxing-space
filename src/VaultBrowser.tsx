import { useMemo, useRef, useState } from 'react'
import type { Note, Snapshot } from '../shared/vault'
import { ModuleStats } from './ModuleStats'
import { dayCount, recentDays } from './activity'
import { FileExplorer } from './FileExplorer'
import { Icon } from './Icon'
import { OpenVault } from './Views'
import { appearance, fileColor, when, type Actions } from './workspace'
import { buildFolders, findFiles, nearestFolder, sorts, type Sort } from './vault-explorer'

function highlight(text: string, term: string, excerpt = false) {
  const index = term ? text.toLowerCase().indexOf(term) : -1
  if (index < 0) return null
  const start = excerpt ? Math.max(0, index - 6) : 0
  const end = index + term.length
  return <>{start > 0 && '…'}{text.slice(start, index)}<mark>{text.slice(index, end)}</mark>
    {text.slice(end, excerpt ? end + 48 : undefined)}</>
}

function Result({ file, term, open }: { file: Note; term: string; open: Actions['open'] }) {
  const title = highlight(file.title, term)
  const path = highlight(file.path, term)
  const excerpt = !title && !path && highlight(file.raw, term, true)
  return <button className={'vault-file ' + fileColor(file)} onClick={() => open(file)} title={file.path}>
    <span className="tile"><Icon name={appearance[file.kind].icon} /></span>
    <span className="entry-text">
      <span className="entry-title ellipsis">{title ?? file.title}</span>
      <span className="entry-path ellipsis">{path ?? file.path}</span>
      {excerpt && <span className="entry-excerpt ellipsis">{excerpt}</span>}
    </span>
    <time title={new Date(file.mtime).toLocaleString()}>{when(file.mtime)}</time>
    <Icon name="right" />
  </button>
}

export function VaultBrowser({ vault, actions, offline, visited }: {
  vault: Snapshot; actions: Actions; offline: boolean; visited: Note[]
}) {
  const [selected, setSelected] = useState('')
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<Sort>('newest')
  const input = useRef<HTMLInputElement>(null)
  const tree = useMemo(() => buildFolders(vault.directories, vault.files), [vault.directories, vault.files])
  const current = nearestFolder(selected, tree)
  if (current !== selected) setSelected(current)
  const source = sort === 'opened' ? visited : vault.files
  const files = useMemo(() => findFiles(source, current, query, sort), [source, current, query, sort])
  const term = query.trim().toLowerCase()
  const updated = useMemo(() => dayCount(recentDays(vault.files, vault.today, vault.activity).at(-1)!), [vault])

  function clear() {
    setQuery('')
    input.current?.focus()
  }
  return <section className="vault-page" aria-label="浏览资产库">
    <header className="vault-top">
      <div>
        <h1>本地资产库</h1>
        <div className="vault-meta">
          <span className="ellipsis" title={vault.name}>{vault.name}</span>
          <span className={'index-state' + (offline || vault.readOnly || vault.index !== 'sqlite' ? ' warn' : '')}>
            {offline ? '离线' : vault.index === 'sqlite' ? 'SQLite 已连接' : '文件模式'}
            {vault.readOnly && ' · 只读'}
          </span>
        </div>
      </div>
      <div className="vault-actions">
        <OpenVault name={vault.name} />
      </div>
    </header>
    <ModuleStats name="资产库" metrics={[
      ['Markdown', vault.files.length, 'file'], ['文件夹', tree.size - 1, 'projects', 'violet'],
      ['今日更新', updated, 'edit', 'mint'],
    ]} />
    <FileExplorer {...{ tree, current, setSelected }} unit="篇 Markdown" count={(term ? '找到 ' : '') + files.length + ' 篇'}
      toolbar={<>
        <div className="explorer-search">
          <Icon name="search" />
          <input ref={input} aria-label="搜索当前目录" type="search" placeholder={current ? '搜索当前目录及子目录' : '搜索文件名或内容'}
            value={query} onChange={e => setQuery(e.target.value)} onKeyDown={e => {
              if (e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229) return
              if (e.key === 'Escape') clear()
              if (e.key === 'Enter' && term && files.length) actions.open(files[0])
            }} />
          {query && <button className="iconbtn" aria-label="清除搜索" onClick={clear}><Icon name="close" /></button>}
        </div>
        <label className="explorer-sort" title={sorts[sort]}>
          <Icon name="sort" />
          <select value={sort} aria-label="文件排序" onChange={e => setSort(e.target.value as Sort)}>
            {Object.entries(sorts).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
          <Icon name="down" />
        </label>
      </>}>
      <section className="vault-results" aria-label="Markdown 文件" key={current + ':' + query + ':' + sort}>
        {files.map(file => <Result key={file.path} file={file} term={term} open={actions.open} />)}
        {!files.length && <div className="folder-empty">
          <Icon name={term ? 'search' : 'folderOpen'} />
          <p>{term ? '没有匹配的文件' : sort === 'opened' ? '本次还没有打开过这里的文件' : '暂无 Markdown 文件'}</p>
          {term ? <button onClick={clear}>重置筛选</button>
            : sort === 'opened' ? <button onClick={() => setSort('newest')}>查看最近修改</button>
              : current && <button onClick={() => setSelected('')}>查看全部文件</button>}
        </div>}
      </section>
    </FileExplorer>
  </section>
}
