import { useState } from 'react'
import type { Project } from '../../shared/projects'
import type { Note } from '../../shared/vault'
import { Icon } from '../Icon'
import type { Upload } from '../useVault'
import { attachmentOutput, tools } from './registry'
import './apps.css'

export function Apps({ projects, upload, disabled }: { projects: Project[]; upload: Upload; disabled: boolean }) {
  const [active, setActive] = useState('')
  const [target, setTarget] = useState<Note>()
  const selected = tools.find(tool => tool.id === active)
  const destinations = projects.filter(p => p.dir && !p.closed && !p.home.readOnly)
  const stale = target && !destinations.some(p => p.home.path === target.path && p.home.version === target.version)
  const output = attachmentOutput(upload, projects, disabled, target)
  return <section className="apps-page" aria-label="应用">
    <header className="vault-top">
      <div>
        <h1>应用</h1>
        <section className="vault-meta" aria-label="应用统计"><span>已接入<b>{tools.length}</b>个工具</span></section>
      </div>
    </header>
    {selected ? <>
      <div className="tool-bar">
        <button onClick={() => setActive('')}><Icon name="left" />全部应用</button>
        <label>保存位置
          <select aria-label="保存位置" value={stale ? 'stale' : target?.path ?? ''} onChange={event => {
            setTarget(destinations.find(project => project.home.path === event.target.value)?.home)
          }}>
            <option value="">公共附件</option>
            {stale && <option value="stale" disabled>项目已变化，请重新选择</option>}
            {destinations.map(p => <option key={p.home.path} value={p.home.path}>{p.label} / 附件</option>)}
          </select>
        </label>
      </div>
      {!output.canSave && <p className="tool-notice" role="status">暂时无法保存附件，请检查资产库连接或重新选择保存位置。</p>}
      <section className="card tool-panel"><h2>{selected.name}</h2><selected.Component {...output} /></section>
    </> : tools.length ? <div className="tool-grid">
      {tools.map(tool => <button key={tool.id} className="card" onClick={() => { setTarget(undefined); setActive(tool.id) }}>
        <span className="tile blue"><Icon name="apps" /></span>
        <span><b>{tool.name}</b><small>{tool.description}</small></span>
        <Icon name="right" />
      </button>)}
    </div> : <div className="card apps-empty">
      <svg width="132" height="96" viewBox="0 0 132 96" fill="none" aria-hidden="true">
        <ellipse cx="65" cy="84" rx="44" ry="5" fill="var(--bgblue)" />
        <g transform="rotate(-8 65 46)" stroke="currentColor" strokeWidth="2">
          <rect x="33" y="14" width="29" height="29" rx="8" fill="var(--bgblue)" />
          <rect x="33" y="50" width="29" height="29" rx="8" fill="var(--paper)" />
          <rect x="69" y="50" width="29" height="29" rx="8" fill="currentColor" />
          <rect x="73" y="8" width="29" height="29" rx="8" transform="rotate(18 87 23)" fill="var(--paper)" />
        </g>
        <path fill="var(--paper)" d="M84 52q1 8 9 9-8 1-9 9-1-8-9-9 8-1 9-9Z" />
        <path stroke="#fa9148" strokeLinecap="round" strokeWidth="2.4" d="m19 29 4 4m-8 8h5m88-24 4-5m0 11 6-1" />
      </svg>
      <h2>暂无应用</h2>
      <p>接入的常用工具会显示在这里。</p>
    </div>}
  </section>
}
