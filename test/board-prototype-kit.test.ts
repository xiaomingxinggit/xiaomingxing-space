import { describe, expect, it } from 'vitest'
import type { CanvasDocument } from '../shared/board-types'
import { readCanvas } from '../shared/canvas-format'
import { expandSelection, groupItems, groupSelection, replaceText } from '../src/canvas/boardCommands'
import { moveSelection, nodeText } from '../src/canvas/boardModel'
import { nodeStyle, textArea } from '../src/canvas/drawing'
import { prototypeMaterials } from '../src/canvas/prototypeCatalog'

function create(name: string) {
  const item = prototypeMaterials.find(item => item.name === name)
  expect(item, name).toBeDefined()
  return item!.create()
}

function reopen(doc: CanvasDocument) {
  return readCanvas(JSON.parse(JSON.stringify(doc)), '项目/原型/项目主页.md')
}

describe('离线原型图控件', () => {
  it('依次提供三种按钮、常用表单状态、导航、进度和占位图，每一项有独立中文名和检索词', () => {
    const names = prototypeMaterials.map(item => item.name)
    expect(names.slice(0, 3)).toEqual(['主要按钮', '次要按钮', '文字按钮'])
    expect(names).toEqual(expect.arrayContaining([
      '实心加号按钮', '描边加号按钮', '输入框', '搜索框', '多行文本框', '下拉框', '多项勾选', '步骤条',
      '开关（开）', '开关（关）', '复选框（未选）', '复选框（半选）', '复选框（已选）',
      '单选框（未选）', '单选框（已选）', '水平进度条', '竖直进度条', '标签导航', '占位骨架', '图片占位',
    ]))
    expect(new Set(names).size).toBe(names.length)
    for (const { name, keywords } of prototypeMaterials) {
      expect(name).toMatch(/\p{Script=Han}/u)
      expect(keywords.trim(), name).not.toBe('')
    }
  })

  it('主要按钮是可直接改字的蓝底圆角图形，次要及文字按钮使用不同的边框和底色', () => {
    const primary = create('主要按钮')
    expect(primary.nodes).toMatchObject([{ type: 'text', shape: 'round', width: 134, height: 46, text: 'Button' }])
    expect(nodeStyle(primary.nodes[0])).toMatchObject({
      ink: '#FFFFFF', size: 16, align: 'center', fill: '#3A53D4', stroke: 0,
    })
    expect(nodeStyle(create('次要按钮').nodes[0])).toMatchObject({ stroke: 1, fill: '#FFFFFF' })
    expect(nodeStyle(create('文字按钮').nodes[0])).toMatchObject({ stroke: 0, fill: 'transparent' })
  })

  it('开关滑块跟随开关状态切换位置，进度条从左端或下端起填', () => {
    const [on, onDot] = create('开关（开）').nodes
    const [off, offDot] = create('开关（关）').nodes
    expect(on.fill).not.toBe(off.fill)
    expect(onDot.x).toBeGreaterThan(on.width / 2)
    expect(offDot.x).toBeLessThan(off.width / 2)
    const [row, done] = create('水平进度条').nodes
    expect(done.x).toBe(row.x)
    expect(done.width).toBeLessThan(row.width)
    const [column, up] = create('竖直进度条').nodes
    expect(up.y).toBeGreaterThan(column.y)
    expect(up.y + up.height).toBe(column.y + column.height)
  })

  it('两次插入后重开，点中任一前景图元可移动整组，另一份仍在原位，解组后各部分能独立选中', () => {
    expect(prototypeMaterials.length).toBeGreaterThan(0)
    for (const item of prototypeMaterials) {
      const a = item.create(), b = item.create()
      expect(a.nodes.length, item.name).toBeGreaterThan(0)
      expect(a.nodes.every(n => n.type === 'text' && !n.locked), item.name).toBe(true)
      const both: CanvasDocument = { spaceBoard: 1, nodes: [...a.nodes, ...b.nodes], edges: [...a.edges, ...b.edges] }
      const doc = reopen(both)
      expect(doc, item.name).toStrictEqual(both)
      const id = a.nodes.at(-1)!.id
      const selected = expandSelection(doc, [id])
      expect(new Set(selected), item.name).toEqual(new Set(a.nodes.map(n => n.id)))
      const moved = moveSelection(doc, selected, { x: -32, y: 19 })
      expect(reopen(moved).nodes, item.name).toStrictEqual([
        ...a.nodes.map(n => ({ ...n, x: n.x - 32, y: n.y + 19 })), ...b.nodes,
      ])
      if (a.nodes.length > 1) {
        expect(groupSelection(doc, new Set(selected)).grouped, item.name).toBe(true)
        expect(expandSelection(groupItems(moved, selected, false), [id]), item.name).toEqual([id])
      }
    }
  })

  it('日期、时间、数字和滑动条提供独立控件，头像和视频可在离线画板中占位', () => {
    for (const name of ['日期选择器', '时间选择器', '数字输入框', '标签', '徽标', '信息提示']) {
      const doc = create(name)
      expect(doc.nodes.some(nodeText), name).toBe(true)
    }
    for (const name of ['滑动条', '头像占位', '视频占位']) {
      const doc = create(name)
      expect(doc.nodes.length, name).toBeGreaterThan(1)
      expect(doc.nodes.every(n => n.type === 'text' && !nodeText(n)), name).toBe(true)
    }
  })

  it('可以单独改写组合控件的一项文案，重开时其余文案和图形保持不变', () => {
    for (const name of ['多项勾选', '标签导航', '分段选择器', '分页器', '面包屑', '确认对话框']) {
      const doc = create(name)
      const labels = doc.nodes.filter(nodeText)
      expect(labels.length, name).toBeGreaterThanOrEqual(3)
      const target = labels[1]
      const next = replaceText(doc, nodeText(target), '新', target.id)
      expect(reopen(next).nodes, name).toStrictEqual(doc.nodes.map(n => n === target ? { ...n, text: '新' } : n))
    }
  })

  it('各个预置文字都留出完整行高', () => {
    for (const item of prototypeMaterials) {
      for (const n of item.create().nodes.filter(nodeText)) {
        const lines = nodeText(n).split('\n')
        expect(textArea(n).height, item.name).toBeGreaterThanOrEqual(lines.length * nodeStyle(n).size * 1.4)
      }
    }
  })
})
