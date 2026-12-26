import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import { version } from '../package.json'
import App from '../src/App'

it('不依赖浏览器扩展或本地进程即可渲染版本号', () => {
  const html = renderToStaticMarkup(createElement(App))
  expect(html).toContain(`v${version}`)
})
