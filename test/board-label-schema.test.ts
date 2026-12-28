import { expect, test } from 'vitest'
import { readCanvas } from '../shared/canvas-format'

const check = (edge: object) => readCanvas({ spaceBoard: 1, nodes: ['a','b'].map(id => ({
  id, type: 'text', x: 123, y: 12, width: 50, height: 65, shape: 'rect', text: '',
})), edges: [{ id: 'e', fromNode: 'a', toNode: 'b', label: '灵感', ...edge }] }, '03_Projects/春/项目主页.md')

test('画板连线说明保存行内样式和相对位置，拒绝不安全的链接与不合法偏移', () => {
  const style = { labelAt: .727, labelOffset: -22.3, labelAlong: true, href: 'https://example.com/path',
    underline: true, strike: false, align: 'center' }
  expect(check(style).edges[0]).toMatchObject(style)
  for (const malformed of [{ labelAt: -1 }, { labelAt: '0.5' }, { labelOffset: -201 }, { labelOffset: Infinity },
    { labelAlong: 1 }, { href: 'javascript:alert(1)' }, { href: 'file:///D:/pic.png' },
    { align: 'end' }, { underline: 0 }, { strike: 'yes' }]) expect(() => check(malformed)).toThrow()
})
