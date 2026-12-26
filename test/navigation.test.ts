import { describe, expect, it } from 'vitest'
import { isAppPage } from '../electron/main/navigation'

const dev = 'http://localhost:5173/'
const built = 'file:///C:/Xiaomingxing%20Space/dist/index.html'

describe('桌面窗口的页面来源', () => {
  it.each([dev, built])('接受入口 %s 和对应的页内路由', (entry) => {
    expect(isAppPage(entry, entry)).toBe(true)
    expect(isAppPage(entry + '#/home', entry)).toBe(true)
  })

  it.each([
    ['http://localhost:51730/', dev],
    ['http://localhost:5173/other', dev],
    ['https://example.org/#' + dev, dev],
    [built + '.bak', built],
    [dev, built],
    ['', built],
  ])('拒绝非应用页面 %s', (url, entry) => {
    expect(isAppPage(url, entry)).toBe(false)
  })
})
