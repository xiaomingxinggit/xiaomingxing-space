import type { Snapshot } from '../shared/vault'
import { Icon } from './Icon'
import { activityPresets, periodLabels, type Preferences } from './preferences'
import type { Refresh } from './useVault'
import './settings.css'

type Props = {
  preferences: Preferences
  update: (patch: Partial<Preferences>) => void
  persistent: boolean
  vault?: Snapshot
  pending: boolean
  busy: boolean
  offline: boolean
  error: string
  refresh: Refresh
  openVault: () => void
}

const themes = [['light', '浅色'], ['dark', '深色'], ['system', '跟随系统']] as const

export function Settings({ preferences, update, persistent, vault, offline, error, pending, busy, refresh, openVault }: Props) {
  const connected = vault && !offline
  return <section className="settings-page" aria-label="系统设置">
    <header className="vault-top">
      <h1>系统设置</h1>
      {persistent
        ? <span className="settings-save"><Icon name="check" />自动保存到当前浏览器</span>
        : <span role="alert">浏览器存储不可用，设置仅在本次打开期间生效。</span>}
    </header>
    <div className="settings-layout">
      <section className="card preferences" aria-label="个人偏好">
        <h2><Icon name="settings" />个人偏好</h2>
        <div className="setting-row name-setting">
          <div><label htmlFor="display-name">显示名称</label><p>用于工作台问候和新建便签的署名</p></div>
          <div className="name-field">
            <input id="display-name" autoComplete="off" maxLength={24} placeholder="不显示名称"
              value={preferences.displayName ?? vault?.displayName ?? ''}
              onChange={e => update({ displayName: e.target.value })}/>
            {preferences.displayName !== null && <button className="iconbtn" aria-label="恢复默认名称" title="恢复默认名称"
              onClick={() => update({ displayName: null })}><Icon name="refresh" /></button>}
          </div>
        </div>
        <div className="theme-setting">
          <h3>外观模式</h3>
          <div className="theme-options" role="group" aria-label="外观模式">
            {themes.map(([mode, label]) =>
              <button key={mode} data-mode={mode} aria-pressed={preferences.theme === mode} onClick={() => update({ theme: mode })}>
                <span className="theme-sample" aria-hidden="true"><i /><i /><i /></span>
                <span className="theme-label">{label}{preferences.theme === mode && <Icon name="check" />}</span>
              </button>)}
          </div>
        </div>
        <div className="setting-row">
          <div><h3>开屏动画</h3><p>打开工作台时播放，关闭后仍可手动重播</p></div>
          <button className="splash-toggle" role="switch" aria-checked={preferences.splash} aria-label="开屏动画"
            onClick={() => update({ splash: !preferences.splash })} />
        </div>
        <div className="setting-row">
          <div><label htmlFor="chart-period">图表默认范围</label><p>进入工作台时显示的文件更新时间范围</p></div>
          <div className="period-field">
            <Icon name="daily" />
            <select id="chart-period" value={preferences.period}
              onChange={e => update({ period: activityPresets[e.target.selectedIndex] })}>
              {activityPresets.map(value => <option value={value} key={value}>{periodLabels[value]}</option>)}
            </select>
            <Icon name="down" />
          </div>
        </div>
      </section>
      <section className="card connection" aria-label="资产库连接">
        <h2><Icon name="vault" />本地资产库
          <span className={'index-state' + (connected ? '' : ' warn')}>{connected ? '已连接' : pending ? '正在连接' : '未连接'}</span>
        </h2>
        {vault && <strong>{vault.name}</strong>}
        {connected ? <>
          <dl>
            <div><dt>访问权限</dt><dd>{vault.readOnly ? '只读' : '可读写'}</dd></div>
            <div><dt>索引方式</dt><dd>{vault.index === 'sqlite' ? 'SQLite' : '文件模式'}</dd></div>
            <div><dt>Markdown 文件</dt><dd>{vault.files.length} 篇</dd></div>
            <div><dt>附件</dt><dd>{vault.attachments.length} 个</dd></div>
          </dl>
          <button className="subbtn" onClick={openVault}>查看资产库<Icon name="right" /></button>
        </> : <>
          {error && <p role="alert">{error}</p>}
          <button className="subbtn" disabled={busy || pending} onClick={() => void refresh()}><Icon name="refresh" />重新连接</button>
        </>}
      </section>
    </div>
  </section>
}
