import { useState } from 'react'

export type Preferences = {
  quick: boolean; grid: boolean; precise: boolean; dimensions: boolean; toolbar: boolean
}
export const defaults: Preferences = {
  quick: true, grid: false, precise: false, dimensions: false, toolbar: true,
}
const key = 'space.board.preferences.v1'
function read() {
  const settings = { ...defaults }
  try {
    const value = JSON.parse(localStorage.getItem(key) ?? '{}')
    for (const name of Object.keys(settings) as (keyof Preferences)[]) {
      if (typeof value?.[name] === 'boolean') settings[name] = value[name]
    }
  } catch { /* 存储不可用时继续使用当前会话的偏好。 */ }
  return settings
}

export function useBoardPreferences() {
  const [preferences, set] = useState(read)
  function setPreference(name: keyof Preferences, value = !preferences[name]) {
    const next = { ...preferences, [name]: value }
    set(next)
    try { localStorage.setItem(key, JSON.stringify(next)) } catch { /* 隐私窗口可能禁用持久化。 */ }
  }
  return { preferences, setPreference }
}
