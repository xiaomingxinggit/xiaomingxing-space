import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import { version } from '../package.json'
import App from '../src/App'
import { TaskRow } from '../src/Views'

it('启动时展示工作台和开屏，不显示版本号或示例资产', () => {
  const html = renderToStaticMarkup(createElement(App))
  expect(html).toContain('本地资产库')
  expect(html).toContain('跳过开屏动画')
  expect(html).not.toContain(`v${version}`)
  expect(html).not.toContain('示例库')
})

it('无标题的任务在列表中使用来源笔记标题', () => {
  const task = { label: '', line: 1, date: '2026-12-26', done: false }
  const html = renderToStaticMarkup(createElement(TaskRow, {
    task,
    file: { title: '整理素材', path: '整理素材.md', kind: 'notes', version: 'test',
      mtime: 0, raw: '- [ ] 📅2026-12-26', readOnly: false, tasks: [task], pinned: false },
    actions: { disabled: false, toggle() {}, open() {}, go() {}, create() {} },
  }))
  expect(html).toContain('aria-label="整理素材"')
  expect(html).toContain('<span class="ellipsis">整理素材</span>')
})
