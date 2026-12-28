import { describe, expect, it } from 'vitest'
import { readCanvas } from '../shared/canvas-format'
import { presetNode } from '../src/canvas/boardGesture'
import { nodeStyle, textArea } from '../src/canvas/drawing'
import { formatEditing, selectedTextStyle } from '../src/canvas/editingStyle'
import { updateStyle } from '../src/canvas/boardShortcuts'

const profile = '肖鸣兴'
const note = { ...presetNode({ tool: 'sticky' }, { x: 500, y: 252 })!, signature: profile }
const wrap = (node: object) => ({ spaceBoard: 1 as const, nodes: [node], edges: [] })
const read = (node: object) => readCanvas(wrap(node), '03_Projects/例子/项目主页.md')

describe('本地便签的署名和自动字号', () => {
  it('默认正方形、字号随内容调整，隐藏署名后正文重新垂直居中', () => {
    expect(note).toMatchObject({ width: 160, height: 160, x: 500, y: 252, autoSize: true })
    expect(nodeStyle(note).size).toBe(24)
    expect(nodeStyle({ ...note, text: '今天的想法'.repeat(14) }).size).toBeLessThan(24)
    expect(textArea(note).height).toBe(textArea({ ...note, signature: undefined }).height - 20)
    expect(read(note).nodes[0]).toEqual(note)
  })
  it('手动选字号后停止自动调整，重新开启时不丢字', () => {
    const input = read({ ...note, text: '实地测量' })
    const manual = updateStyle(input, [note.id], { size: 36 })
    expect(nodeStyle(manual.nodes[0]).size).toBe(36)
    expect(manual.nodes[0].autoSize).toBe(false)
    const auto = updateStyle(manual, [note.id], { autoSize: true })
    expect(auto.nodes[0]).toMatchObject({ text: '实地测量', autoSize: true })
    expect(nodeStyle(auto.nodes[0]).size).toBe(24)
  })
  it('局部文字恢复自动字号只清除选中部分的字号，整张切换时保留其他格式', () => {
    const input = read({ ...note, text: '实地测量', runs: [
      { from: 0, to: 2, bold: true, size: 36 }, { from: 2, to: 4, href: 'https://example.org', size: 18 },
    ] })
    const range = { from: 0, to: 2 }
    const partial = formatEditing(input, input.nodes[0], range, { autoSize: true })
    expect(selectedTextStyle(partial.nodes[0], range).autoSize).toBe(true)
    expect(partial.nodes[0].runs).toEqual([
      { from: 0, to: 2, bold: true }, { from: 2, to: 4, href: 'https://example.org', size: 18 },
    ])
    const whole = updateStyle(partial, [note.id], { autoSize: true })
    expect(whole.nodes[0].runs).toEqual([
      { from: 0, to: 2, bold: true }, { from: 2, to: 4, href: 'https://example.org' },
    ])
  })
  it('拒绝无效署名、标志和非便签的不相关字段', () => {
    for (const change of [{ signature: '换行\n' }, { signature: '字'.repeat(129) }, { signature: {} }, { autoSize: 1 }, { shape: 'rect' }]) {
      expect(() => read({ ...note, ...change })).toThrow()
    }
  })
})
