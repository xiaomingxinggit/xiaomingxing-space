import { describe, expect, it } from 'vitest'
import { readCanvas } from '../shared/canvas-format'
import type { CanvasNode } from '../shared/board-types'
import { changeRuns, remapRuns, clearRuns, inlineStyle } from '../src/canvas/textRuns'
import { createNode } from '../src/canvas/boardModel'
import { updateStyle } from '../src/canvas/boardShortcuts'
import { replaceText } from '../src/canvas/boardCommands'

const text = '从一个想法开始'
const simple = createNode('text', { x: 120, y: 30 }, text)
const rich = { ...simple, runs: [{ from: 1, to: 5, bold: true }] }
const doc = { spaceBoard: 1 as const, nodes: [rich], edges: [] }
const read = (node: Partial<CanvasNode>) => readCanvas({ ...doc, nodes: [{ ...rich, ...node }] }, '项目/示例/项目主页.md')

describe('选中文字的局部格式', () => {
  it('交叠只影响选中内容，移除后再合并连续相同样式', () => {
    const next = changeRuns(rich.runs, { from: 3, to: 7 }, { ink: '#3370FF' })
    expect(next).toEqual([{ from: 1, to: 3, bold: true }, { from: 3, to: 5, bold: true, ink: '#3370FF' },
      { from: 5, to: 7, ink: '#3370FF' }])
    expect(clearRuns(next, ['ink'])).toEqual(rich.runs)
    expect(changeRuns(next, { from: 3, to: 5 }, { bold: undefined })).toEqual([
      { from: 1, to: 3, bold: true }, { from: 3, to: 7, ink: '#3370FF' }])
    expect(inlineStyle(next, 4)).toMatchObject({ bold: true, ink: '#3370FF' })
    expect(inlineStyle(next, 5)).toEqual({ ink: '#3370FF' })
    expect(inlineStyle(next, 0)).toEqual({})
  })

  it('修改、插入、删除文字时保留原文对应范围，替换标记内容沿用其样式', () => {
    expect(remapRuns(text, '先' + text, rich.runs)).toEqual([{ from: 2, to: 6, bold: true }])
    expect(remapRuns(text, '从一个新想法开始', rich.runs)).toEqual([{ from: 1, to: 6, bold: true }])
    expect(remapRuns(text, '从一个方向开始', rich.runs)).toEqual(rich.runs)
    expect(remapRuns(text, '从开始', rich.runs)).toBeUndefined()
    expect(remapRuns(text, '', rich.runs)).toBeUndefined()
    expect(remapRuns('🙂同', '😊同', [{ from: 0, to: 2, italic: true }])).toEqual([{ from: 0, to: 2, italic: true }])
  })

  it('整块文字加粗只重置对应的局部覆盖，保留其他属性，查找替换不丢中间标记', () => {
    const item = { ...rich, text: '甲答案甲', runs: [{ from: 1, to: 3, bold: false, highlight: '#FFF2CA' }] }
    const bold = updateStyle({ ...doc, nodes: [item] }, [item.id], { bold: true })
    expect(bold.nodes[0].runs).toEqual([{ from: 1, to: 3, highlight: '#FFF2CA' }])
    const replaced = replaceText(bold, '甲', '前缀')
    expect(replaced.nodes[0].runs).toEqual([{ from: 2, to: 4, highlight: '#FFF2CA' }])
    expect(read(replaced.nodes[0]).nodes[0]).toMatchObject({ text: '前缀答案前缀' })
  })

  it('兼容无格式文件，拒绝越界、重叠、无效颜色、拆断代理对及危险链接', () => {
    expect(read({ runs: undefined }).nodes[0]).toMatchObject({ text })
    const valid = { from: 1, to: 3, ink: '#3370FF', size: 18, bold: true, href: 'https://example.com' }
    expect(read({ runs: [valid], highlight: '#FFF2CA', vertical: 'bottom', textAngle: 90 }).nodes[0]).toMatchObject({ runs: [valid] })
    for (const bad of [{ to: 20 }, { from: -1 }, { from: 3 }, { to: 2.5 }, { size: 300 }, { href: 'javascript:void(0)' },
      { href: 'data:text/html,test' }, { highlight: 'yellow' }, { unrecognized: 1 }]) {
      expect(() => read({ runs: [{ ...valid, ...bad }] })).toThrow()
    }
    expect(() => read({ runs: [valid, valid] })).toThrow()
    expect(() => read({ text: '🙂好', runs: [valid] })).toThrow()
    expect(() => read({ shape: 'pen', runs: [valid] })).toThrow()
    expect(() => read({ textAngle: 42 } as unknown as Partial<CanvasNode>)).toThrow()
  })
})
