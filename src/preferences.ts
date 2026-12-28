import { useEffect, useRef, useState } from 'react'
import type { ActivityPreset } from './activity'

export type Preferences = {
  displayName: string | null
  theme: 'light' | 'dark' | 'system'
  splash: boolean
  period: ActivityPreset
}

export const defaults: Preferences = { displayName: null, theme: 'light', splash: true, period: 365 }
export const activityPresets: ActivityPreset[] = [7, 14, 30, 90, 365, '本周', '上周', '本月', '上月']
export const periodLabels: Record<ActivityPreset, string> = {
  7: '近 7 天', 14: '近 14 天', 30: '近 30 天', 90: '近 90 天', 365: '近一年',
  本周: '本周', 上周: '上周', 本月: '本月', 上月: '上月',
}
const key = 'space.preferences.v1'
const darkQuery = '(prefers-color-scheme: dark)'

function normalize(value: Partial<Preferences> | null): Preferences {
  const { displayName, theme, splash, period } = value ?? {}
  return {
    // null 沿用服务端配置，空字符串表示用户主动隐藏姓名。
    displayName: typeof displayName === 'string'
      ? Array.from(displayName.replace(/[\r\n\u2028\u2029]/g, '')).slice(0, 24).join('') : null,
    theme: theme === 'dark' || theme === 'system' ? theme : defaults.theme,
    splash: typeof splash === 'boolean' ? splash : defaults.splash,
    period: period !== undefined && activityPresets.includes(period) ? period : defaults.period,
  }
}

export function readPreferences() {
  let raw: string | null
  try { raw = localStorage.getItem(key) } catch { return { preferences: defaults, persistent: false } }
  try {
    return { preferences: normalize(JSON.parse(raw ?? '{}')), persistent: true }
  } catch {
    return { preferences: defaults, persistent: true }
  }
}

export function usePreferences() {
  const [{ preferences, persistent }, set] = useState(readPreferences)
  const current = useRef(preferences)
  const [media] = useState(() => typeof matchMedia === 'function' ? matchMedia(darkQuery) : null)
  const [systemDark, setSystemDark] = useState(media?.matches ?? false)
  useEffect(() => {
    if (preferences.theme !== 'system' || !media) return
    const sync = () => setSystemDark(media.matches)
    sync()
    media.addEventListener('change', sync)
    return () => media.removeEventListener('change', sync)
  }, [preferences.theme, media])

  function update(patch: Partial<Preferences>) {
    const next = normalize({ ...current.current, ...patch })
    current.current = next
    let saved = true
    try { localStorage.setItem(key, JSON.stringify(next)) } catch { saved = false }
    set({ preferences: next, persistent: saved })
  }

  const dark = preferences.theme === 'system' ? systemDark : preferences.theme === 'dark'
  return { preferences, update, dark, persistent }
}
