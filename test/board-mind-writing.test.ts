import { describe, expect, it } from 'vitest'
import type { CanvasDocument } from '../shared/board-types'
import { readCanvas } from '../shared/canvas-format'
import { findOccurrences, replaceText } from '../src/canvas/boardFind'
import type { TextNode } from '../src/canvas/boardModel'
import { textFormat, updateStyle } from '../src/canvas/boardShortcuts'
import { mindText, styleMindText, writeMindText } from '../src/canvas/mindWriting'

const href = 'https://example.com/'
const home = '项目/示例/项目主页.md'
const topic: TextNode = { id: 'topic', type: 'text', shape: 'mind', text: '标题', x: 0, y: 0, width: 100, height: 48 }
const board = (node: TextNode): CanvasDocument => ({ spaceBoard: 1, nodes: [node], edges: [] })

describe('导图标题和描述共用编辑区', () => {
  it('按标点和表情的 UTF-16 位置拼接两组区间，仅投影一次，不修改原节点', () => {
    const source = { ...topic, text: '🙂！', ink: '#3370FF', runs: [{ from: 0, to: 2, bold: true }],
      description: '去看看', descriptionRuns: [{ from: 1, to: 3, href }] }
    const view = mindText(source)
    expect(view).toEqual({ ...topic, text: '🙂！\n去看看', ink: '#3370FF',
      runs: [{ from: 0, to: 2, bold: true }, { from: 5, to: 7, href }] })
    expect(view).not.toHaveProperty('description')
    expect(view).not.toHaveProperty('descriptionRuns')
    expect(mindText(view)).toBe(view)
    expect(writeMindText(source, view.text)).toBe(source)
    expect(source.descriptionRuns).toEqual([{ from: 1, to: 3, href }])
    const plain: TextNode = { ...topic, shape: 'text', text: '甲\n乙' }
    expect(mindText(plain)).toBe(plain)
  })

  it('在链接中间换行后两边仍可点，删除换行时合回原区间', () => {
    const source = { ...topic, text: '甲🙂乙', runs: [{ from: 0, to: 4, href }] }
    const split = writeMindText(source, '甲\n🙂乙', { from: 1, to: 1 })
    expect(split).toMatchObject({ text: '甲', description: '🙂乙', runs: [{ from: 0, to: 1, href }],
      descriptionRuns: [{ from: 0, to: 3, href }] })
    const joined = writeMindText(split, '甲🙂乙', { from: 1, to: 2 })
    expect(joined).toEqual(source)
    expect(joined).not.toHaveProperty('description')
    expect(joined).not.toHaveProperty('descriptionRuns')
  })

  it('保留空描述和连续空行，合并首行时后续描述与链接仍在', () => {
    const empty = writeMindText(topic, '标题\n')
    expect(empty.description).toBe('')
    expect(mindText(empty).text).toBe('标题\n')
    expect(writeMindText(empty, '标题\n')).toBe(empty)
    const blank = writeMindText(empty, '标题\n\n乙\n')
    expect(blank).toMatchObject({ text: '标题', description: '\n乙\n' })
    const source = { ...topic, description: '🙂\n乙\n',
      descriptionRuns: [{ from: 0, to: 2, href }, { from: 3, to: 4, italic: true }] }
    expect(writeMindText(source, '标题🙂\n乙\n')).toMatchObject({ text: '标题🙂', description: '乙\n',
      runs: [{ from: 2, to: 4, href }], descriptionRuns: [{ from: 0, to: 1, italic: true }] })
  })

  it('同字增删按真实编辑位置移动描述链接，过期选区回退到原文差异', () => {
    const source = { ...topic, description: '好好', descriptionRuns: [{ from: 1, to: 2, href }] }
    expect(writeMindText(source, '标题\n好好好', { from: 3, to: 3 }).descriptionRuns).toEqual([{ from: 2, to: 3, href }])
    expect(writeMindText(source, '标题\n好好好', { from: 5, to: 5 }).descriptionRuns).toEqual([{ from: 1, to: 2, href }])
    expect(writeMindText(source, '标题\n好', { from: 3, to: 4 }).descriptionRuns).toEqual([{ from: 0, to: 1, href }])
    expect(writeMindText(source, '标题\n好', { from: 4, to: 5 }).descriptionRuns).toBeUndefined()
    expect(writeMindText(source, '新标题\n好好', { from: 3, to: 3 }).descriptionRuns).toEqual([{ from: 1, to: 2, href }])
  })

  it('旧版标题中的原有换行保持原位，新输入的第一处换行创建描述', () => {
    const old = { ...topic, text: '甲\n乙\n丙' }
    expect(writeMindText(old, '甲\n乙\n丙')).toBe(old)
    expect(writeMindText(old, '新甲\n乙\n丙')).toEqual({ ...old, text: '新甲\n乙\n丙' })
    expect(writeMindText(old, '甲\n乙\n丙\n')).toEqual({ ...old, description: '' })
    expect(writeMindText(old, '甲\n乙\n新\n丙', { from: 3, to: 3 })).toMatchObject({ text: '甲\n乙', description: '新\n丙' })
    const withText = { ...old, description: '内容' }
    expect(writeMindText(withText, '甲\n一\n丙\n内容', { from: 0, to: 0 })).toEqual({ ...withText, text: '甲\n一\n丙' })
    expect(writeMindText(withText, '甲\n乙\n丙\n内容\n')).toEqual({ ...withText, description: '内容\n' })
    expect(writeMindText(withText, '甲\n乙\n丙内容')).toEqual({ ...old, text: '甲\n乙\n丙内容' })
    expect(writeMindText(withText, '甲\n乙\n丙内容\n后续')).toMatchObject({ text: '甲\n乙\n丙内容', description: '后续' })
  })

  it('在旧标题连续的换行前后插入相同换行，按真实选择的位置区分新旧', () => {
    const old = { ...topic, text: '甲\n乙', description: '丙', descriptionRuns: [{ from: 0, to: 1, href }] }
    expect(writeMindText(old, '甲\n\n乙\n丙', { from: 1, to: 1 })).toMatchObject({ text: '甲',
      description: '\n乙\n丙', descriptionRuns: [{ from: 3, to: 4, href }] })
    expect(writeMindText(old, '甲\n\n乙\n丙', { from: 2, to: 2 })).toMatchObject({ text: '甲\n',
      description: '乙\n丙', descriptionRuns: [{ from: 2, to: 3, href }] })
  })

  it('相同的行跨过分隔符删除时，只让保留下来的字符及其链接进入标题', () => {
    const old = { ...topic, text: '甲\n乙', runs: [{ from: 2, to: 3, italic: true }],
      description: '乙\n乙', descriptionRuns: [{ from: 0, to: 1, href }, { from: 2, to: 3, bold: true }] }
    const first = writeMindText(old, '甲\n乙\n乙', { from: 2, to: 4 })
    const middle = writeMindText(old, '甲\n乙\n乙', { from: 4, to: 6 })
    expect(first.runs).toEqual([{ from: 2, to: 3, href }])
    expect(middle.runs).toEqual([{ from: 2, to: 3, italic: true }])
    for (const next of [first, middle]) {
      const saved = JSON.parse(JSON.stringify(board(next)))
      expect(readCanvas(saved, home).nodes[0]).toMatchObject({ text: '甲\n乙', description: '乙',
        descriptionRuns: [{ from: 0, to: 1, bold: true }] })
    }
  })

  it('分别规范化旧标题与描述的回车换行，按规范化后的选区修改表情前的字', () => {
    const old = { ...topic, text: '首\r\n行', runs: [{ from: 3, to: 4, bold: true }],
      description: '段\r\n好好🙂', descriptionRuns: [{ from: 4, to: 7, href }] }
    expect(mindText(old)).toMatchObject({ text: '首\n行\n段\n好好🙂',
      runs: [{ from: 2, to: 3, bold: true }, { from: 7, to: 10, href }] })
    const next = writeMindText(old, '首\n行\r\n段\r好🙂', { from: 6, to: 7 })
    expect(next).toMatchObject({ text: '首\n行', runs: [{ from: 2, to: 3, bold: true }],
      description: '段\n好🙂', descriptionRuns: [{ from: 2, to: 5, href }] })
    expect(readCanvas(board(next), home).nodes[0]).toEqual(next)
  })

  it('跨分隔符的选区分别改动两组区间，移除链接时保留其他字形和未选中的字', () => {
    const source = { ...topic, description: '🙂好', descriptionRuns: [{ from: 0, to: 3, bold: true }] }
    const next = styleMindText(source, { from: 1, to: 5 }, { href, underline: true })
    expect(next).toMatchObject({ runs: [{ from: 1, to: 2, href, underline: true }], descriptionRuns: [
      { from: 0, to: 2, href, bold: true, underline: true }, { from: 2, to: 3, bold: true },
    ] })
    const cleared = styleMindText(next, { from: 3, to: 5 }, { href: undefined, underline: undefined })
    expect(cleared).toEqual({ ...source, runs: [{ from: 1, to: 2, href, underline: true }] })
    expect(readCanvas(board(next), home).nodes[0]).toEqual(next)
  })

  it('忽略越界、半个表情、单独的分隔符、非法链接和锁定节点的修改', () => {
    const source = { ...topic, description: '🙂好' }
    for (const [from, to] of [[-1, 2], [0, 7], [2, 3], [3, 4], [4, 5], [5, 5], [6, 3], [0, 0.5]]) {
      expect(styleMindText(source, { from, to }, { italic: true })).toBe(source)
    }
    expect(styleMindText(source, { from: 0, to: 6 }, { href: 'file:///abc' })).toBe(source)
    const locked = { ...source, locked: true }
    expect(styleMindText(locked, { from: 0, to: 6 }, { href })).toBe(locked)
    expect(writeMindText(locked, '改写')).toBe(locked)
  })
})

describe('导图描述的局部格式', () => {
  it('按描述自己的 UTF-16 长度校验区间和链接，保留空描述', () => {
    const node = { ...topic, description: '🙂链接', descriptionRuns: [{ from: 2, to: 4, href }] }
    for (const entry of [topic, { ...topic, description: '' }, node]) {
      const doc = board(entry)
      expect(readCanvas(doc, home)).toBe(doc)
    }
    for (const runs of [
      [{ from: 1, to: 4, href }], [{ from: 0, to: 5, bold: true }], [{ from: -1, to: 2, italic: true }],
      [{ from: 0, to: 3, href }, { from: 2, to: 4, bold: true }], [{ from: 2, to: 4, href: 'javascript:void(0)' }],
    ]) expect(() => readCanvas(board({ ...node, descriptionRuns: runs }), home)).toThrow()
    expect(() => readCanvas(board({ ...topic, descriptionRuns: [] }), home)).toThrow()
    expect(() => readCanvas(board({ ...topic, shape: 'text', descriptionRuns: [] }), home)).toThrow()
  })

  it('替换命中项时分别调整标题和描述的样式，清空描述后保留空行', () => {
    const doc = board({ ...topic, text: '甲乙', runs: [{ from: 0, to: 2, bold: true }],
      description: '甲乙甲乙', descriptionRuns: [{ from: 0, to: 1, italic: true }, { from: 1, to: 4, href }] })
    const first = replaceText(doc, '甲乙', '🙂好', findOccurrences(doc, '甲乙')[1])
    expect(first.nodes[0]).toMatchObject({ text: '甲乙', runs: [{ from: 0, to: 2, bold: true }],
      description: '🙂好甲乙', descriptionRuns: [{ from: 0, to: 2, italic: true }, { from: 2, to: 5, href }] })
    const all = replaceText(doc, '甲乙', '🙂好')
    expect(all.nodes[0]).toMatchObject({ text: '🙂好', runs: [{ from: 0, to: 3, bold: true }],
      description: '🙂好🙂好', descriptionRuns: [{ from: 0, to: 2, italic: true }, { from: 2, to: 6, href }] })
    const empty = replaceText(doc, '甲乙', '')
    expect(empty.nodes[0].description).toBe('')
    expect(empty.nodes[0].descriptionRuns).toBeUndefined()
    for (const next of [first, all, empty]) expect(readCanvas(next, home)).toBe(next)
  })

  it('整段改色、字号和删除线覆盖两组区间，保留未修改的链接', () => {
    const runs = [{ from: 0, to: 2, ink: '#FF0000', size: 18, strike: false, href }]
    const doc = board({ ...topic, runs, description: '描述', descriptionRuns: runs })
    const changed = updateStyle(doc, ['topic'], { ink: '#00FF00' })
    expect(changed.nodes[0].descriptionRuns).toEqual([{ from: 0, to: 2, size: 18, strike: false, href }])
    const larger = textFormat(changed, ['topic'], 'larger')
    const next = textFormat(larger, ['topic'], 'strike')
    const links = [{ from: 0, to: 2, href }]
    expect(next.nodes[0]).toMatchObject({ ink: '#00FF00', strike: true, runs: links, descriptionRuns: links })
    expect(doc.nodes[0].descriptionRuns).toEqual([{ from: 0, to: 2, ink: '#FF0000', size: 18, strike: false, href }])
  })
})
