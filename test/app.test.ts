import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import { version } from '../package.json'
import App from '../src/App'

it('启动时展示工作台和开屏，不显示版本号或示例资产', () => {
  const html = renderToStaticMarkup(createElement(App))
  expect(html).toContain('本地资产库')
  expect(html).toContain('跳过开屏动画')
  expect(html).not.toContain(`v${version}`)
  expect(html).not.toContain('示例库')
})
