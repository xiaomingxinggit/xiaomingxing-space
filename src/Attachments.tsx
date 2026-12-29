import { useEffect, useMemo, useRef, useState, type DragEvent } from 'react'
import type { Attachment, Note, Snapshot } from '../shared/vault'
import { assetKind, assetKinds, extension, previewType, type AssetKind } from '../shared/attachments'
import { Modal } from './Dialogs'
import type { Project } from '../shared/projects'
import { ModuleStats } from './ModuleStats'
import { Icon } from './Icon'
import { IconButton } from './Views'
import type { Upload } from './useVault'
import { baseName, fileSorts } from './vault-explorer'
import { obsidianUrl, when } from './workspace'
import './attachments.css'

const assetSorts = { ...fileSorts, largest: '从大到小', smallest: '从小到大' }
export const categories = { all: '全部类型', ...assetKinds }
const symbols: Record<AssetKind, string> = {
  image: 'image', video: 'video', audio: 'audio', document: 'file', archive: 'archive', other: 'attachments',
}
const collator = new Intl.Collator('zh-CN', { numeric: true, sensitivity: 'base' })
const url = (file: Attachment) => '/api/vault?asset=' + encodeURIComponent(file.id)

export function findAttachments(files: Attachment[], category: keyof typeof categories, term: string,
  sort: keyof typeof assetSorts, includesSource?: (file: Attachment) => boolean) {
  return files.filter(file => (!includesSource || includesSource(file))
    && (category === 'all' || assetKind(file.path) === category) && file.path.toLowerCase().includes(term))
    .sort((a, b) => {
      const byName = collator.compare(baseName(a.path), baseName(b.path))
      const order = sort === 'newest' ? b.mtime - a.mtime : sort === 'oldest' ? a.mtime - b.mtime
        : sort === 'largest' ? b.size - a.size : sort === 'smallest' ? a.size - b.size
          : sort === 'nameAsc' ? byName : -byName
      return order || collator.compare(a.path, b.path)
    })
}

function size(bytes: number) {
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  let i = 0
  while (bytes >= 1024 && i < units.length - 1) { i++; bytes /= 1024 }
  return Number(bytes.toFixed(1)) + ' ' + units[i]
}

export function useAttachmentInput(upload: Upload, disabled: boolean, project?: Note, after?: () => void) {
  const [saving, setSaving] = useState(false)
  const [drag, setDrag] = useState(false)
  const control = useRef<HTMLInputElement>(null)
  const target = project ? project.title + ' / 附件' : '_Attachments'
  const locked = disabled || saving || project?.readOnly
  async function add(files: File[]) {
    if (locked || !files.length) return
    setSaving(true)
    try {
      if (await upload(files, project)) after?.()
    } finally {
      setSaving(false)
    }
  }
  const button = <>
    <input ref={control} hidden multiple type="file" aria-label="选择附件" disabled={locked} onChange={e => {
      void add(Array.from(e.target.files ?? []))
      e.target.value = ''
    }} />
    <button className={project ? 'asset-add' : 'primary'} disabled={locked} title={'保存到 ' + target}
      onClick={() => control.current?.click()}>
      <Icon name={project ? 'plus' : 'upload'} />{saving ? '正在添加…' : '添加附件'}
    </button>
  </>
  const drop = {
    'data-dropping': drag || undefined,
    onDragOver(e: DragEvent) {
      if (!e.dataTransfer.types.includes('Files')) return
      e.preventDefault()
      if (!locked) setDrag(true)
    },
    onDragLeave(e: DragEvent) {
      if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDrag(false)
    },
    onDrop(e: DragEvent) {
      e.preventDefault()
      setDrag(false)
      void add(Array.from(e.dataTransfer.files))
    },
  }
  return { button, drop }
}

function AssetIcon({ file, large = false }: { file: Attachment; large?: boolean }) {
  const kind = assetKind(file.path)
  const [failed, setFailed] = useState(false)
  const show = !failed && previewType(file.path)?.startsWith('image/') && file.size <= 12 * 1024 * 1024
  return <span className={'asset-thumb asset-' + kind}>
    {show ? <img src={url(file)} alt="" loading="lazy" onError={() => setFailed(true)} />
      : <><Icon name={symbols[kind]} />{large && <small>{extension(file.path).toUpperCase().slice(0, 8)}</small>}</>}
  </span>
}

export function AttachmentRow({ file, onOpen, grid = false, compact = false, source }: {
  source?: string
  file: Attachment; onOpen: (file: Attachment) => void; grid?: boolean; compact?: boolean
}) {
  return <button className={'asset-row' + (compact ? ' compact' : '')} title={file.path} onClick={() => onOpen(file)}>
    <AssetIcon file={file} large={grid} />
    <span className="asset-name ellipsis">
      <span className="ellipsis">{baseName(file.path)}</span>
      {!compact && <small className="ellipsis">{grid ? source : file.path}</small>}
    </span>
    <span className="asset-props">
      <small>{size(file.size)}</small>
      {!compact && <time title={new Date(file.mtime).toLocaleString()}>{when(file.mtime)}</time>}
    </span>
  </button>
}

function TextPreview({ file }: { file: Attachment }) {
  const [text, setText] = useState('正在读取…')
  useEffect(() => {
    const controller = new AbortController()
    const limit = 64 * 1024
    const partial = file.size > limit
    void fetch(url(file), {
      signal: controller.signal, headers: partial ? { Range: 'bytes=0-' + (limit - 1) } : {},
    }).then(async res => {
      if (!res.ok) throw new Error()
      const data = await res.arrayBuffer()
      const preview = new TextDecoder('utf-8', { fatal: true }).decode(data, { stream: partial })
      if (!controller.signal.aborted) setText((preview || '空文件') + (partial ? '\n\n… 仅预览前 64 KB' : ''))
    }).catch(() => {
      if (!controller.signal.aborted) setText('无法预览文本，请下载后查看。')
    })
    return () => controller.abort()
  }, [file])
  return <pre>{text}</pre>
}

export function AttachmentPreview({ file, vaultName, close, missing }: {
  file: Attachment; vaultName: string; close: () => void; missing: boolean
}) {
  const [failed, setFailed] = useState(false)
  const [copied, setCopied] = useState('')
  const name = baseName(file.path)
  const type = previewType(file.path)?.split('/')[0]
  const ext = extension(file.path)
  const obsidian = type || ['canvas', 'base', 'pdf'].includes(ext)
  const source = { src: url(file), onError: () => setFailed(true) }
  async function copy() {
    try {
      await navigator.clipboard.writeText(file.path)
      setCopied('已复制')
    } catch {
      setCopied('请手动复制上方路径')
    }
  }
  return <Modal close={close} label="附件详情">
    <div className="asset-preview">
      <div className="dialogtitle">
        <Icon name="attachments" /><h2 className="ellipsis" title={name}>{name}</h2>
        <div className="fill" /><IconButton name="close" title="关闭" onClick={close} />
      </div>
      <div className="asset-stage">
        {missing ? <p role="alert">附件已移动或更新，请重新选择文件。</p>
          : failed ? <p>当前浏览器无法预览此文件，可下载后查看。</p>
            : type === 'image' ? <img {...source} alt={name} />
              : type === 'video' ? <video {...source} controls playsInline preload="metadata" />
                : type === 'audio' ? <audio {...source} controls preload="metadata" />
                  : ['txt', 'csv', 'json', 'log', 'yaml', 'yml', 'md'].includes(ext) ? <TextPreview file={file} />
                    : <><AssetIcon file={file} large /><p>{obsidian ? '可用 Obsidian 查看此文件' : '此格式可下载后查看'}</p></>}
      </div>
      <div className="asset-details">
        <strong>{file.path}</strong>
        <span>{size(file.size)} · 修改于 {new Date(file.mtime).toLocaleString('zh-CN')}</span>
        {!missing && obsidian && <a href={obsidianUrl(vaultName, file.path)} className="obsidian">
          在 Obsidian 中打开<Icon name="arrow" />
        </a>}
      </div>
      {!missing && <div className="sheetfoot">
        <button className="subbtn" onClick={copy}><Icon name="copy" />{copied || '复制路径'}</button>
        <div className="fill" />
        <a className="primary" href={url(file) + '&download=1'} download={name}><Icon name="download" />下载原文件</a>
      </div>}
    </div>
  </Modal>
}

export function Attachments({ vault, projects, upload, disabled }: {
  vault: Snapshot; projects: Project[]; upload: Upload; disabled: boolean
}) {
  const [grid, setGrid] = useState(true)
  const [selected, setSelected] = useState('')
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<keyof typeof assetSorts>('newest')
  const [category, setCategory] = useState<keyof typeof categories>('all')
  const [preview, setPreview] = useState<Attachment>()
  const assets = vault.attachments
  const owners = useMemo(() => {
    const names = new Map<string, Project>()
    for (const project of projects) {
      for (const asset of project.attachments) names.set(asset.path, project)
      if (project.canvas) names.set(project.canvas.path, project)
    }
    return names
  }, [projects])
  const publicCount = assets.filter(file => file.path.startsWith('_Attachments/')).length
  const other = assets.length - publicCount - owners.size
  const options = projects.filter(p => p.dir && (p.attachments.length || p.canvas))
  const missing = selected.startsWith('project:') && !options.some(p => 'project:' + p.home.path === selected)
  const current = missing ? '' : selected
  if (selected !== current) setSelected(current)
  const term = query.trim().toLowerCase()
  const results = useMemo(() => {
    function includesSource(file: Attachment) {
      if (!current) return true
      const owner = owners.get(file.path)
      if (current === 'projects') return !!owner
      if (current === 'public') return file.path.startsWith('_Attachments/')
      if (current === 'other') return !owner && !file.path.startsWith('_Attachments/')
      return !!owner && current === 'project:' + owner.home.path
    }
    return findAttachments(assets, category, term, sort, includesSource)
  }, [assets, owners, current, category, term, sort])
  function reset() { setSelected(''); setQuery(''); setCategory('all') }
  const { button, drop } = useAttachmentInput(upload, disabled, undefined, () => { reset(); setSort('newest') })
  return <section aria-label="浏览附件库" className="attachment-page" {...drop}>
    <header className="vault-top">
      <h1>附件库</h1>
      <small className="asset-destination"><Icon name="folder" />这里添加的文件存入 _Attachments</small>
      <div className="vault-actions">{button}</div>
    </header>
    <ModuleStats name="附件" metrics={[
      ['全部附件', assets.length, 'attachments'], ['占用空间', size(assets.reduce((sum, a) => sum + a.size, 0)), 'vault', 'violet'],
      ['公共附件', publicCount, 'folderOpen', 'gold'], ['项目附件', owners.size, 'projects', 'mint'],
    ]} />
    <div className="asset-nav">
      <div className="asset-categories" role="group" aria-label="附件类型">
        {Object.entries(categories).map(([key, label]) =>
          <button key={key} aria-pressed={category === key} onClick={() => setCategory(key as keyof typeof categories)}>{label}</button>)}
      </div>
      <div className="switch" role="group" aria-label="附件视图">
        <button className={grid ? 'selected' : ''} aria-pressed={grid} aria-label="网格视图" title="网格视图"
          onClick={() => setGrid(true)}><Icon name="grid" /></button>
        <button className={grid ? '' : 'selected'} aria-pressed={!grid} aria-label="列表视图" title="列表视图"
          onClick={() => setGrid(false)}><Icon name="list" /></button>
      </div>
    </div>
    <div className="card asset-library">
      <div className="asset-tools">
        <div className="explorer-search">
          <Icon name="search" />
          <input type="search" aria-label="搜索附件" placeholder="搜索附件名称或路径" value={query}
            onChange={e => setQuery(e.target.value)} onKeyDown={e => {
              if (e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229) return
              if (e.key === 'Escape') setQuery('')
              if (e.key === 'Enter' && term && results.length) setPreview(results[0])
            }} />
          {query && <IconButton name="close" title="清除搜索" onClick={() => setQuery('')} />}
        </div>
        <label className="explorer-sort asset-source">
          <Icon name="filter" />
          <select value={current} aria-label="附件来源" onChange={e => setSelected(e.target.value)}>
            <option value="">全部来源</option><option value="public">公共附件</option>
            <option value="projects">所有项目</option>
            {(other > 0 || current === 'other') && <option value="other">其他位置</option>}
            {options.length > 0 && <optgroup label="项目">
              {options.map(p => <option key={p.home.path} value={'project:' + p.home.path}>{p.label}</option>)}
            </optgroup>}
          </select>
          <Icon name="down" />
        </label>
        <label className="explorer-sort" title={assetSorts[sort]}>
          <Icon name="sort" />
          <select value={sort} aria-label="附件排序" onChange={e => setSort(e.target.value as keyof typeof assetSorts)}>
            {Object.entries(assetSorts).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
          <Icon name="down" />
        </label>
      </div>
      {(current || term || category !== 'all') && <div className="asset-match" role="status">
        <span>找到 {results.length} 个附件</span>
        <button onClick={reset}>清除筛选</button>
      </div>}
      <section className={'asset-results' + (grid && results.length ? ' asset-grid' : '')}
        key={[current, category, sort, term].join(':')} aria-label="附件文件">
        {results.map(file => <AttachmentRow key={file.id} {...{ file, grid }}
          source={owners.get(file.path)?.label ?? (file.path.startsWith('_Attachments/') ? '公共附件' : '其他位置')}
          onOpen={setPreview} />)}
        {!results.length && <div className="folder-empty">
          <Icon name={assets.length ? 'search' : 'attachments'} />
          <p>{assets.length ? '没有匹配的附件' : '还没有附件'}</p>
          {!assets.length && <small>可拖入公共附件，或在项目中添加文件</small>}
        </div>}
      </section>
    </div>
    {preview && <AttachmentPreview file={preview} vaultName={vault.name} close={() => setPreview(undefined)}
      missing={!assets.some(file => file.id === preview.id)} />}
  </section>
}
