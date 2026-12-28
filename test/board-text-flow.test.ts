import { expect, it } from 'vitest'
import type { CanvasDocument } from '../shared/board-types'
import { copyAppearance, pasteAppearance, textFormat } from '../src/canvas/boardShortcuts'
import { wrapText } from '../src/canvas/boardTypography'

const root = { id: 'root', type: 'text', shape: 'mind', text: '测试主题', layout: 'mind-right',
  x: 100, y: 200, width: 104, height: 48, size: 16 } as const
const graph: CanvasDocument = {
  spaceBoard: 1, nodes: [root, { ...root, id: 'child', text: '子项', x: 264, y: 210,
    size: 14, width: 44, height: 28, fill: 'transparent' }],
  edges: [{ id: 'line', mind: true, fromNode: 'root', toNode: 'child', fromSide: 'right', toSide: 'left' }],
}

it.each([{ ids: ['root'] }, { ids: ['root', 'child'] }])('调大 $ids 字号时按新宽度移动子项，不重排其他导图', ({ ids }) => {
  const untouched = { ...root, id: 'other', x: 900, width: 200 }
  const changed = textFormat({ ...graph, nodes: [...graph.nodes, untouched] }, ids, 'larger')
  expect(changed.nodes[0]).toMatchObject({ width: 112, size: 18 })
  expect(changed.nodes[1].x).toBe(272)
  expect(changed.nodes[2]).toBe(untouched)
})

it('粘贴样式改变导图字号时同步重排，旧的自由布局仍保留位置', () => {
  const appearance = copyAppearance({ ...root, size: 24 })
  const changed = pasteAppearance(graph, ['root'], appearance)
  expect(changed.nodes[0]).toMatchObject({ width: 136, size: 24 })
  expect(changed.nodes[1].x).toBe(296)
  const free = { ...graph, nodes: graph.nodes.map(n => ({ ...n, layout: undefined })) }
  expect(pasteAppearance(free, ['root'], appearance).nodes[1]).toBe(free.nodes[1])
})

it('正文和便签保留单词、中文标点与空白行，单词本身超过行宽才拆分', () => {
  const ctx = { measureText: (value: string) => ({ width: value.length }) } as CanvasRenderingContext2D
  expect(wrapText(ctx, 'abc hello!\r\n\n12345678', 6, 10)).toEqual(['abc ', 'hello!', '', '123456', '78'])
  expect(wrapText(ctx, '周五下午开会，记得带笔', 6, 2)).toEqual(['周五下午开', '会，记得带笔'])
})
