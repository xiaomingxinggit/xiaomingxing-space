import { afterEach, expect, it, vi } from 'vitest'
import { activityPresets, defaults, periodLabels, readPreferences } from '../src/preferences'

afterEach(() => vi.unstubAllGlobals())

function read(raw: string | null) {
  vi.stubGlobal('localStorage', { getItem: () => raw })
  return readPreferences()
}

it('首次使用保持原先的姓名来源、浅色、开屏和年度视图', () => {
  expect(read(null)).toEqual({
    preferences: { displayName: null, theme: 'light', splash: true, period: 365 }, persistent: true,
  })
})

it('显示名称允许留空，清除换行且最多保留 24 个 Unicode 字符', () => {
  expect(read('{"displayName":""}').preferences.displayName).toBe('')
  const displayName = '肖\r\n鸣兴' + '🌕'.repeat(25)
  expect(read(JSON.stringify({ displayName })).preferences.displayName).toBe('肖鸣兴' + '🌕'.repeat(21))
})

it('时间选项按原始类型读取，数字字符串和继承属性不能成为默认范围', () => {
  for (const period of activityPresets) {
    expect(periodLabels[period]).toBeTruthy()
    expect(read(JSON.stringify({ period })).preferences.period).toBe(period)
  }
  for (const period of [0, 42, '7', 'constructor', '去年', null]) {
    expect(read(JSON.stringify({ period })).preferences.period).toBe(365)
  }
})

it('损坏的配置按字段回退，正确值保留，未知字段不保留', () => {
  expect(read('{"theme":"system","displayName":42,"splash":false,"period":-1,"extra":true}').preferences)
    .toEqual({ ...defaults, theme: 'system', splash: false })
  expect(read('{"theme":"dark","splash":"off"}').preferences).toEqual({ ...defaults, theme: 'dark' })
  for (const raw of ['{', 'null', '[]', '{"theme":"custom"}']) {
    expect(read(raw)).toEqual({ preferences: defaults, persistent: true })
  }
})

it('浏览器禁止本地存储时仍能进入工作台并标记仅当前会话可用', () => {
  vi.stubGlobal('localStorage', { getItem() { throw new Error('denied') } })
  expect(readPreferences()).toEqual({ preferences: defaults, persistent: false })
})
