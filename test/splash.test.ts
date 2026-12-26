import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import { Icon } from '../src/Icon'
import { Splash } from '../src/Splash'

it('开屏首帧包含完整品牌字标及可用键盘跳过的按钮', () => {
  const html = renderToStaticMarkup(createElement(Splash, {
    onFinish: () => { throw new Error('渲染时不应结束开屏') },
  }))

  expect(html).toMatch(/<button\b[^>]*aria-label="跳过开屏动画"/)
  expect(html.replace(/<[^>]+>/g, '')).toContain('Xiaomingxing Space')
  expect(html).not.toMatch(/v\d+\.\d+\.\d+/)
})

it.each([
  ['right', 'crumb', 'ico crumb'],
  ['refresh', undefined, 'ico'],
])('工具栏图标 %s 可绘制且不干扰读屏', (name, className, expected) => {
  const html = renderToStaticMarkup(createElement(Icon, { name, className }))

  expect(html).toContain(`class="${expected}"`)
  expect(html).toContain('aria-hidden="true"')
  expect(html).toMatch(/<path d="[Mm][^"]+"/)
})
