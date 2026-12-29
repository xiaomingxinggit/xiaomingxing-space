import { useMemo, useState } from 'react'
import type { Attachment } from '../shared/vault'
import { AttachmentRow, categories, findAttachments } from './Attachments'
import { Icon } from './Icon'
import { IconButton } from './Views'
import './project-attachment-list.css'

const orders = [
  ['修改时间', 'newest', 'oldest'],
  ['名称', 'nameAsc', 'nameDesc'],
  ['大小', 'largest', 'smallest'],
] as const
type Order = typeof orders[number][1 | 2]

export function ProjectAttachmentList({ files, onOpen }: { files: Attachment[]; onOpen: (file: Attachment) => void }) {
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState<keyof typeof categories>('all')
  const [sort, setSort] = useState<Order>('newest')
  const term = query.trim().toLowerCase()
  const results = useMemo(() => findAttachments(files, category, term, sort), [files, category, term, sort])
  const filtered = term || category !== 'all'
  const ascending = sort === 'oldest' || sort === 'nameAsc' || sort === 'smallest'

  return <div className="project-asset-list">
    <div className="explorer-search">
      <Icon name="search" />
      <input type="search" aria-label="搜索附件" placeholder="搜索附件名称或路径" value={query}
        onChange={e => setQuery(e.target.value)} onKeyDown={e => {
          if (e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229) return
          if (e.key === 'Escape' && query) { e.preventDefault(); setQuery('') }
          if (e.key === 'Enter' && term && results.length) onOpen(results[0])
        }} />
      {query && <IconButton name="close" title="清除搜索" onClick={() => setQuery('')} />}
    </div>
    <div className="asset-categories" role="group" aria-label="附件类型">
      {Object.entries(categories).map(([key, label]) =>
        <button key={key} aria-pressed={category === key} onClick={() => setCategory(key as keyof typeof categories)}>{label}</button>)}
    </div>
    <div className="asset-match">
      <span role="status">{filtered ? '找到' : '共'} {results.length} 个附件</span>
      {filtered && <button onClick={() => { setQuery(''); setCategory('all') }}>清除筛选</button>}
      <div role="group" aria-label="附件排序" className="project-asset-order">
        {orders.map(([label, first, reverse]) => {
          const active = sort === first || sort === reverse
          return <button key={label} aria-pressed={active} onClick={() => setSort(sort === first ? reverse : first)}
            aria-description={active ? (ascending ? '升序' : '降序') : undefined}>
            {label}{active && <Icon name="arrow" className={ascending ? 'asc' : 'desc'} />}
          </button>
        })}
      </div>
    </div>
    <section className="asset-results" aria-label="附件文件">
      {results.map(file => <AttachmentRow key={file.id} file={file} onOpen={onOpen} />)}
      {!results.length && <div className="folder-empty">
        <Icon name={files.length ? 'search' : 'attachments'} />
        <p>{files.length ? '没有匹配的附件' : '还没有附件'}</p>
      </div>}
    </section>
  </div>
}
