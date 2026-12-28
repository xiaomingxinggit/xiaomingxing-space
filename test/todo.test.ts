import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import type { Snapshot } from '../shared/vault'
import { Board } from '../src/Board'
import { CreateDialog } from '../src/Dialogs'
import { parseRoute, routeHash } from '../src/workspace'

it.each(['#board', '#tasks', '#tasks?project='])('%s 打开普通任务', hash => {
  expect(parseRoute(hash)).toEqual({ page: 'tasks', project: '', canvas: false })
})

it('从项目切到普通任务时不携带项目路径和画板参数', () => {
  expect(routeHash({ page: 'tasks', project: '项目/摄影.md', canvas: true })).toBe('#board')
})

it.each(['#board', '#tasks'])('%s 的旧项目书签重定向到对应项目详情', hash => {
  const route = parseRoute(hash + '?project=A%2FB+%26+C.md&view=canvas')
  expect(route).toEqual({ page: 'projects', project: 'A/B & C.md', canvas: false, legacy: true })
  expect(routeHash(route)).toBe('#projects?project=A%2FB+%26+C.md')
})

it('项目画板链接保留项目路径和画板视图', () => {
  const hash = '#projects?project=A%2FB.md&view=canvas'
  const route = parseRoute(hash)
  expect(route).toEqual({ page: 'projects', project: 'A/B.md', canvas: true })
  expect(routeHash(route)).toBe(hash)
})

const vault: Snapshot = {
  name: '测试', displayName: '', index: 'files', token: '', today: '2026-12-28', readOnly: false,
  folders: { projects: '项目', daily: '日记', notes: '笔记', inbox: '收件箱', bookmarks: '收藏', dailyFormat: 'YYYY-MM-DD' },
  files: [], directories: [], attachments: [], warnings: [],
}
const actions = { disabled: false, toggle() {}, open() {}, go() {}, create() {} }

it('TODO 提供搜索和计划日期筛选，不提供项目切换', () => {
  const html = renderToStaticMarkup(createElement(Board, {
    today: vault.today, actions, tasks: [], initialPeriod: '全部任务', async move() {}, remove() {},
  }))
  expect(html).toContain('搜索任务')
  expect(html).toContain('按计划日期筛选')
  expect(html).not.toContain('按项目筛选')
})

it('创建项目时显示进度原文及其配套目录', () => {
  const html = renderToStaticMarkup(createElement(CreateDialog, {
    vault, actions, kind: 'projects', draft: '', setDraft() {}, close() {},
    async write() { return undefined }, busy: false, error: '', onSaved() {},
  }))
  for (const name of ['项目主页.md', '项目进度.md', '里程碑', '附件', '项目历程']) expect(html).toContain(name)
  expect(html).not.toContain('TODO')
})
