import { describe, expect, it } from 'vitest'
import { readCanvas } from '../shared/canvas-format'
import { expandSelection } from '../src/canvas/boardCommands'
import { center, copySelection } from '../src/canvas/boardModel'
import { drawioDocument, type DrawioCell } from '../src/canvas/drawioModel'
import { edgeLabelPoint } from '../src/canvas/drawing'
import { drawioLabel } from '../src/canvas/drawioLabel'

const group: DrawioCell = { id: '组', kind: 'vertex', style: 'group;', x: 30, y: 60, width: 400, height: 300 }
const line: DrawioCell = {
  kind: 'edge', id: '路径', parent: '组', sourcePoint: { x: 0, y: 0 }, targetPoint: { x: 200, y: 0 },
}
const label: DrawioCell = { kind: 'vertex', id: '标签', parent: '路径', relative: true, style: 'edgeLabel;' }
function build(...cells: DrawioCell[]) {
  const doc = drawioDocument([{ cells: [group, ...cells] }])
  return readCanvas(JSON.parse(JSON.stringify(doc)), '项目/主页.md')
}

describe('Draw.io 复杂路径与标签', () => {
  it('保留组内每个折点、两端箭头和沿整条路径的标签位置，复制后共用锚点', () => {
    const doc = build({
      ...line, text: '中段', relative: true, x: 0, y: 8,
      points: [{ x: 0, y: 100 }, { x: 200, y: 100 }],
      style: 'startArrow=oval;endArrow=diamond;endFill=0;strokeColor=#246;dashed=1;',
    })
    const nodes = new Map(doc.nodes.map(n => [n.id, n]))
    expect(doc.edges).toMatchObject([
      { line: 'straight', fromEnd: 'circle', toEnd: 'none' },
      { line: 'straight', fromEnd: 'none', toEnd: 'none', label: '中段', labelAt: 0.5, labelOffset: -8 },
      { line: 'straight', fromEnd: 'none', toEnd: 'hollowDiamond' },
    ])
    expect(doc.edges.every(edge => edge.color === '#224466' && edge.dash === 'dashed')).toBe(true)
    const [a, b, c] = doc.edges
    expect([a.fromNode, a.toNode, b.toNode, c.toNode].map(id => nodes.get(id))).toMatchObject([
      { x: 30, y: 60 }, { x: 30, y: 160 }, { x: 230, y: 160 }, { x: 230, y: 60 },
    ])
    expect(edgeLabelPoint(b, nodes.get(b.fromNode)!, nodes.get(b.toNode)!)).toEqual({ x: 130.5, y: 152.5 })
    const copy = copySelection(doc, doc.edges.map(e => e.id), { x: 50, y: 0 })
    expect(copy.nodes).toHaveLength(4)
    expect(copy.edges[0].toNode).toBe(copy.edges[1].fromNode)
    expect(copy.edges[1].toNode).toBe(copy.edges[2].fromNode)
  })

  it('连线主标签保留富文本和相对位移，子标签各自在原位置可编辑', () => {
    const doc = build(
      { ...line, ...drawioLabel('<u>主</u>标签'), style: 'fontStyle=9;', relative: true, x: -0.5, y: 13,
        offset: { x: 10, y: -4 } },
      { ...label, ...drawioLabel('结束<b>😀</b>'), x: 0.8, y: -9,
        style: 'edgeLabel;fontColor=#A03;fontStyle=6;fontSize=18;', offset: { x: -11, y: 6 } },
    )
    const [edge] = doc.edges
    expect(edge).toMatchObject({ label: '主标签', runs: [{ from: 0, to: 1, underline: true }],
      labelAt: 0.3, labelOffset: -17, bold: true, strike: true })
    const extra = doc.nodes.find(n => n.shape === 'text')!
    expect(extra).toMatchObject({ text: '结束😀', runs: [{ from: 2, to: 4, bold: true }], group: doc.nodes[0].group,
      ink: '#AA0033', italic: true, underline: true, strike: false, size: 18 })
    expect(Math.abs(center(extra).x - 199.5)).toBeLessThanOrEqual(0.5)
    expect(Math.abs(center(extra).y - 75.5)).toBeLessThanOrEqual(0.5)
  })

  it('仅有一个子标签时，保留为可以跟随线移动的说明并继承未指定的字体', () => {
    const doc = build({ ...line, style: 'fontSize=17;fontColor=#ABC;' },
      { ...label, ...drawioLabel('要<b>确认</b>'), x: 0.5, y: 12, style: 'edgeLabel;fontStyle=4;align=left;' })
    expect(doc.edges).toMatchObject([{ label: '要确认', runs: [{ from: 1, to: 3, bold: true }],
      labelAt: 0.75, labelOffset: -12, size: 17, ink: '#AABBCC', underline: true, align: 'left' }])
  })

  it('超出原生偏移范围的说明保留为独立文本，避免吸附时被裁掉或移位', () => {
    const doc = build({ ...line, relative: true, x: 0.6, y: -320, text: '远处' })
    expect(doc.edges[0].label).toBeUndefined()
    const extra = doc.nodes.find(n => n.shape === 'text')!
    expect(Math.abs(center(extra).x - 190.5)).toBeLessThanOrEqual(0.5)
    expect(Math.abs(center(extra).y - 380.5)).toBeLessThanOrEqual(0.5)
  })

  it('无文字的连线上标记按整条路径定位，仍能作为其他线的端点', () => {
    const doc = build(
      { id: '分支', kind: 'edge', source: '汇合点', targetPoint: { x: 200, y: 250 } },
      { ...label, id: '汇合点', x: 0.5, width: 10, height: 10, offset: { x: -5, y: -5 },
        style: 'ellipse;fillColor=#888;strokeColor=none;' },
      line,
    )
    const mark = doc.nodes.find(n => n.shape !== 'anchor')!
    expect(mark).toMatchObject({ width: 10, height: 10, shape: 'ellipse', fill: '#888888' })
    expect(Math.abs(center(mark).x - 180.5)).toBeLessThanOrEqual(0.5)
    expect(Math.abs(center(mark).y - 60.5)).toBeLessThanOrEqual(0.5)
    expect(doc.edges.some(e => e.fromNode === mark.id)).toBe(true)
  })

  it('同一点上的多条说明分行放置，避免彼此遮住', () => {
    const doc = build({ ...line, text: '主线' }, { ...label, text: '一' }, { ...label, id: '补充', text: '二' })
    const [first, second] = doc.nodes.filter(n => n.shape === 'text')
    expect(doc.edges[0].label).toBe('主线')
    expect(first.y).toBeGreaterThan(60)
    expect(second.y).toBeGreaterThanOrEqual(first.y + first.height)
  })

  it('多折点展开后也检查总容量，不能截断余下路径', () => {
    expect(() => build({ ...line, points: Array.from({ length: 500 }, (_, i) => ({ x: i, y: i % 2 })) }))
      .toThrow(/500/)
  })

  it('未分组的自由折线从任一段都可选中整条路径', () => {
    const doc = build({ ...line, parent: undefined, points: [{ x: 50, y: 100 }, { x: 150, y: 100 }] })
    const selection = expandSelection(doc, [doc.edges[1].id])
    expect(selection).toEqual(expect.arrayContaining(doc.edges.map(e => e.id)))
  })

  it('连线标记互相依赖时拒绝导入，不生成半条路径', () => {
    expect(() => build(
      { ...line, id: 'a', source: '子乙' }, { ...label, id: '子甲', parent: 'a', style: 'ellipse;', width: 8, height: 8 },
      { ...line, id: 'b', source: '子甲' }, { ...label, id: '子乙', parent: 'b', style: 'ellipse;', width: 8, height: 8 },
    )).toThrow(/循环/)
  })
})
