import { describe, expect, it } from 'vitest'
import { readCanvas } from '../shared/canvas-format'
import { createNode } from '../src/canvas/boardModel'
import { copyAppearance, pasteAppearance, updateStyle } from '../src/canvas/boardShortcuts'
import { convertFigure } from '../src/canvas/figurePaint'

const base = createNode('round', { x: 20, y: 30 }, '去露营')
const doc = { spaceBoard: 1 as const, nodes: [base], edges: [] }
const read = (patch: object) => readCanvas({ ...doc, nodes: [{ ...base, ...patch }] }, '项目/示例/项目主页.md')

describe('独立的填充与描边', () => {
  it('画板文件保存两个通道的透明度，读取旧图形不补写字段', () => {
    expect(read({})).toEqual(doc)
    expect(read({ fillOpacity: 0, strokeOpacity: 1 }).nodes[0]).toMatchObject({ fillOpacity: 0, strokeOpacity: 1 })
    for (const key of ['fillOpacity', 'strokeOpacity']) for (const n of [-1, Infinity, null, '0', 1.2]) {
      expect(() => read({ [key]: n })).toThrow()
    }
  })

  it('修改、复制和粘贴样式时保留两个通道，内容与锁定不受影响', () => {
    const source = updateStyle(doc, [base.id], { fillOpacity: .35, strokeOpacity: .8 }).nodes[0]
    const target = { ...base, text: '项目', fillOpacity: 1, strokeOpacity: .1 }
    const copy = pasteAppearance({ ...doc, nodes: [target] }, [base.id], copyAppearance(source))
    expect(copy.nodes[0]).toMatchObject({ text: '项目', fillOpacity: .35, strokeOpacity: .8 })
    const old = pasteAppearance(copy, [base.id], copyAppearance(base))
    expect(old.nodes[0].fillOpacity).toBeUndefined()
    const locked = { ...doc, nodes: [{ ...base, locked: true }] }
    expect(updateStyle(locked, [base.id], { strokeOpacity: 0 })).toBe(locked)
  })

  it('图形切换保留内容和链接，专用字段在转换后清除', () => {
    const node = { ...base, runs: [{ from: 0, to: 2, bold: true }], color: '#998877', fillOpacity: .3 }
    const sticky = convertFigure(node, 'sticky', '我')
    expect(sticky).toMatchObject({ id: node.id, text: node.text, width: node.width, height: node.height,
      shape: 'sticky', autoSize: true, signature: '我', runs: node.runs })
    const text = convertFigure(sticky, 'text')
    expect(text).toMatchObject({ id: node.id, text: node.text, shape: 'text', fill: 'transparent', stroke: 0 })
    expect(text.signature).toBeUndefined()
    expect(text.autoSize).toBeUndefined()
    expect(text.fillOpacity).toBeUndefined()
    const circle = convertFigure(text, 'ellipse')
    expect(circle.autoWidth).toBeUndefined()
    expect(circle.runs).toEqual(node.runs)
    expect(read(JSON.parse(JSON.stringify(circle))).nodes[0].shape).toBe('ellipse')
    expect(convertFigure({ ...base, locked: true }, 'text')).toMatchObject({ shape: 'round' })
  })
})
