import { describe, expect, it } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { readCanvas } from '../shared/canvas-format'
import { changeTable } from '../src/canvas/boardCommands'
import { scaleSelection } from '../src/canvas/boardGeometry'
import { tableCell, tableCells, type TextNode } from '../src/canvas/boardModel'
import { nodeBox } from '../src/canvas/BoardEditor'
import { BoardArt } from '../src/canvas/BoardArt'
import { TableHandles } from '../src/canvas/TableHandles'
import { copyAppearance, pasteAppearance, textFormat } from '../src/canvas/boardShortcuts'
import { formatTable, pasteTable, resizeTable, setTableCell, tableCellNode, tableSelectionText } from '../src/canvas/boardTable'
import { nodeStyle, tablePath } from '../src/canvas/drawing'

const normal: TextNode = {
  id: 'grid', shape: 'table', type: 'text', text: '甲\t乙\t丙\n丁\t戊\t己',
  x: 70, y: 20, width: 360, height: 90, rows: 2, cols: 3,
}
const grid = { ...normal, colWidths: [80, 120, 160], rowHeights: [36, 54],
  cellStyles: { '0,0': { ink: '#223355' }, '1,1': { fill: '#ffddee', italic: true } } }
const doc = { spaceBoard: 1 as const, nodes: [grid], edges: [] }
const home = '项目/项目主页.md'

describe('表格行高列宽及单元格样式', () => {
  it('旧文档仍按均分编辑，新文档带不等宽行列和单格样式往返', () => {
    expect(readCanvas({ ...doc, nodes: [normal] }, home).nodes).toEqual([normal])
    expect(nodeBox(normal, '1,1')).toEqual({ x: 190, y: 65, width: 120, height: 45 })
    expect(readCanvas(JSON.parse(JSON.stringify(doc)), home)).toEqual(doc)
    expect(nodeBox(grid, '1,1')).toEqual({ x: 150, y: 56, width: 120, height: 54 })
    expect(tableCells({ ...normal, text: '甲\t乙\r丙\t丁' })).toEqual([['甲', '乙', ''], ['丙', '丁', '']])
  })

  it('拒绝错位的行列、非法样式和表格外字段，不能静默删除', () => {
    const bad = [
      { colWidths: [12] }, { colWidths: [1, 2, 0] }, { rowHeights: [3, NaN] }, { rowHeights: [4, 10_001] },
      { rowHeights: null }, { rowHeights: ['2', 3] }, { rowHeights: [60, Number.MIN_VALUE] },
      { rowHeights: [Number.MIN_VALUE, 60] }, { cellStyles: null }, { cellStyles: [] },
      { cellStyles: { '0,3': { bold: true } } }, { cellStyles: { '2,1': { bold: false } } },
      { cellStyles: { '00,1': { bold: true } } }, { cellStyles: { '0,1:0,2': { size: 9 } } },
      ...[null, [], 'bad', { fill: 'white' }, { ink: 'transparent' }, { size: 7 }, { size: 129 },
        { bold: 'false' }, { underline: 1 }, { align: 'top' }, { list: 'x' }, { userData: '未识别' }]
        .map(style => ({ cellStyles: { '1,1': style } })),
    ]
    for (const patch of bad) expect(() => readCanvas({ ...doc, nodes: [{ ...normal, ...patch }] }, home)).toThrow()
    for (const patch of [{ colWidths: [80] }, { rowHeights: [30] }, { cellStyles: { '0,0': { bold: true } } }]) {
      const other = { ...normal, shape: 'rect', rows: undefined, cols: undefined, ...patch }
      expect(() => readCanvas({ ...doc, nodes: [other] }, home)).toThrow()
    }
  })

  it('整体缩放后网格线、编辑框仍按原比例定位，翻转和旋转不偏移', () => {
    const scaled = scaleSelection(doc, ['grid'], grid, { x: 10, y: 30, width: 720, height: 270 })
    expect(readCanvas(scaled, home)).toEqual(scaled)
    expect(nodeBox(scaled.nodes[0], '1,2')).toEqual({ x: 410, y: 138, width: 320, height: 162 })
    expect(tablePath(scaled.nodes[0])).toBe('M0 108H720M160 0V270M400 0V270')
    expect(nodeBox({ ...grid, flipX: true }, '0,0')).toEqual({ x: 350, y: 20, width: 80, height: 36 })
    const rotated = nodeBox({ ...grid, angle: 90 }, '0,0')
    expect(rotated.x + rotated.width / 2).toBeCloseTo(277)
    expect(rotated.y + rotated.height / 2).toBeCloseTo(-75)
  })

  it('中间分隔线只调整相邻两格，末端增减最后一格，限制极端拖动', () => {
    const changed = resizeTable(grid, 'col', 1, 20)
    expect(changed).toMatchObject({ width: 360, colWidths: [100, 100, 160], rowHeights: [36, 54] })
    const taller = resizeTable(changed, 'row', 2, 12)
    expect(taller).toMatchObject({ height: 102, rowHeights: [36, 66], text: grid.text, cellStyles: grid.cellStyles })
    expect(nodeBox(resizeTable(grid, 'row', 1, -500), '0,0').height).toBeGreaterThan(0)
    expect(resizeTable(grid, 'col', 3, 50_000).width).toBe(10_000)
    expect(resizeTable(grid, 'row', 3, -1)).toBe(grid)
    expect(resizeTable(grid, 'col', 1, 0)).toBe(grid)
    expect(grid.colWidths).toEqual([80, 120, 160])
  })

  it('翻转或旋转后拖最外侧、末尾插入和粘贴扩容，第一格仍在原位', () => {
    const mirrored = { ...grid, flipX: true }
    expect(nodeBox(resizeTable(mirrored, 'col', 3, 40), '0,0')).toEqual({ x: 350, y: 20, width: 80, height: 36 })
    const turned = { ...grid, angle: 90 }
    const row = changeTable(turned, 'row', 2, 1)
    expect(row).toMatchObject({ x: 43, y: -7, height: 144 })
    expect(pasteTable('甲\t乙', grid, turned, '0,2')).toMatchObject({ x: -10, y: 100, width: 520 })
  })

  it('贴近文件尺寸上限只缩小新增的一列，不挤压已有列；已到上限则保护原表', () => {
    const almost = { ...normal, width: 9600 }
    const inserted = changeTable(almost, 'col', 3, 1)
    expect(inserted).toMatchObject({ width: 10000, colWidths: [3200, 3200, 3200, 400] })
    expect(changeTable(inserted, 'col', 0, 1)).toBe(inserted)
    expect(() => pasteTable('甲\t乙', grid, inserted, '0,3')).toThrow('尺寸')
  })

  it('行列增删保留实际尺寸、样式与文字的关联，删除最后一列中的样式不留悬空索引', () => {
    const col = changeTable(grid, 'col', 1, 1)
    expect(col).toMatchObject({ width: 440, cols: 4, text: '甲\t\t乙\t丙\n丁\t\t戊\t己',
      colWidths: [80, 80, 120, 160], cellStyles: { '1,2': { fill: '#ffddee', italic: true } } })
    const row = changeTable(col, 'row', 0, 1)
    expect(row).toMatchObject({ height: 126, rows: 3, rowHeights: [36, 36, 54] })
    expect(row.cellStyles).toEqual({ '1,0': { ink: '#223355' }, '2,2': { fill: '#ffddee', italic: true } })
    const removed = changeTable(row, 'col', 2, -1)
    expect(removed.cellStyles).toEqual({ '1,0': { ink: '#223355' } })
    expect(removed.width).toBe(320)
    expect(readCanvas({ ...doc, nodes: [removed] }, home).nodes).toEqual([removed])
    expect(changeTable(changeTable(row, 'row', 0, -1), 'col', 1, -1)).toEqual(grid)
    expect(changeTable(grid, 'row', 2, -1)).toBe(grid)
    expect(changeTable(grid, 'col', -1, 1)).toBe(grid)
  })

  it('多格粘贴按末行、末列的实际大小扩容，保留原有格式和文字', () => {
    const next = pasteTable('壹\t贰\t叁\n肆\t伍\t陆', grid, grid, '1,1')!
    expect(next).toMatchObject({ width: 520, height: 144, colWidths: [80, 120, 160, 160],
      rowHeights: [36, 54, 54], cellStyles: grid.cellStyles, text: '甲\t乙\t丙\t\n丁\t壹\t贰\t叁\n\t肆\t伍\t陆' })
    expect(readCanvas({ ...doc, nodes: [next] }, home).nodes).toEqual([next])
  })

  it('类图标题默认加粗、居中、灰底，单格设定优先，其他格不串色', () => {
    const uml = { ...normal, headerRow: true, align: 'left' as const }
    expect(nodeStyle(tableCellNode(uml, '0,2'))).toMatchObject({ align: 'center', bold: true, fill: '#eff0f1' })
    expect(nodeStyle(tableCellNode(uml, '1,2'))).toMatchObject({ align: 'left', bold: false, fill: '#FFFFFF' })
    const applied = formatTable(uml, '0,2', { bold: false, fill: 'transparent', size: 22, strike: true })
    expect(nodeStyle(tableCellNode(applied, '0,2'))).toMatchObject({ bold: false, fill: 'transparent', size: 22, strike: true })
    expect(nodeStyle(tableCellNode(applied, '0,1'))).toMatchObject({ bold: true, fill: '#eff0f1' })
    expect(readCanvas({ ...doc, nodes: [applied] }, home).nodes).toEqual([applied])
  })

  it('阅读视图显示表头、局部样式、真实行列边界和矩形选区，不改变原文', () => {
    const example = { ...grid, headerRow: true }
    const render = (cell?: string) => renderToStaticMarkup(createElement(BoardArt, {
      doc: { ...doc, nodes: [example] }, assets: new Map(), selection: cell ? ['grid'] : [], cell,
    }))
    const html = render()
    expect(html).toContain('grid-template-columns:80px 120px 160px')
    expect(html).toContain('grid-template-rows:36px 54px')
    const header = html.match(/data-cell="0,0"[^>]*/)?.[0]
    const body = html.match(/data-cell="1,1"[^>]*/)?.[0]
    for (const rule of ['color:#223355', 'font-weight:700', 'text-align:center', 'background-color:#eff0f1']) expect(header).toContain(rule)
    expect(body).toContain('font-style:italic')
    expect(body).toContain('background-color:#ffddee')
    expect(html).not.toContain('data-active=')
    expect(render('1,2:0,1').match(/data-active="true"/g)).toHaveLength(4)
    expect(example.text).toBe(normal.text)
  })

  it('选择范围可反向复制、设置样式、清空文字，表格边框仍属全表', () => {
    const range = '1,2:0,1'
    expect(tableCell(grid, range)).toEqual([1, 2])
    expect(tableSelectionText(grid, range)).toBe('乙\t丙\n戊\t己')
    const next = formatTable(grid, range, { ink: '#aa3344', bold: true, stroke: 3 })
    expect(next.stroke).toBe(3)
    expect(next.cellStyles?.['0,0']).toEqual({ ink: '#223355' })
    expect(next.cellStyles?.['1,1']).toEqual({ fill: '#ffddee', italic: true, ink: '#aa3344', bold: true })
    expect(next.cellStyles?.['0,2']).toEqual({ ink: '#aa3344', bold: true })
    expect(setTableCell(next, range, '')).toMatchObject({ text: '甲\t\t\n丁\t\t', cellStyles: next.cellStyles })
    expect(setTableCell(grid, '0,2', '新\n内容\t1').text).toBe('甲\t乙\t新 内容 1\n丁\t戊\t己')
    expect(formatTable(grid, '4,4', { fill: '#ffffff' })).toBe(grid)
    expect(setTableCell(grid, '1,1:2,2', '误改')).toBe(grid)
    expect(grid.text).toBe('甲\t乙\t丙\n丁\t戊\t己')
  })

  it('复制一列至另一列时，保留引号和末尾空单元格', () => {
    const source = { ...normal, text: '"甲"\t乙\t丙\n\t戊\t己' }
    const pasted = pasteTable(tableSelectionText(source, '0,0:1,0'), grid, source, '0,2')
    expect(pasted?.text).toBe('"甲"\t乙\t"甲"\n\t戊\t')
  })

  it('选中表格显示分隔线和插入点，到达限制的轴与锁定表格不显示不可用入口', () => {
    const handles = (node: TextNode) => renderToStaticMarkup(createElement(TableHandles, {
      node, zoom: 1, changeNode: () => {}, selectCell: () => {},
    }))
    const html = handles(grid)
    expect(html).toContain('data-table-grip="grid"')
    expect(html.match(/data-table-insert="col"/g)).toHaveLength(4)
    expect(html.match(/data-table-insert="row"/g)).toHaveLength(3)
    expect(html.match(/role="separator"/g)).toHaveLength(5)
    expect(handles({ ...normal, cols: 24, width: 2400 })).not.toContain('data-table-insert="col"')
    expect(handles({ ...normal, height: 10000 })).not.toContain('data-table-insert="row"')
    expect(handles({ ...grid, locked: true })).toBe('')
  })

  it('整表格式覆盖同名子样式，保留其余局部样式；锁定后不接受编辑', () => {
    const next = formatTable(grid, undefined, { fill: '#ffff00', italic: false })
    expect(next.cellStyles).toEqual({ '0,0': { ink: '#223355' } })
    expect(nodeStyle(tableCellNode(next, '1,1'))).toMatchObject({ italic: false, fill: '#ffff00' })
    const frozen = { ...grid, locked: true }
    expect(changeTable(frozen, 'row', 1, 1)).toBe(frozen)
    expect(resizeTable(frozen, 'col', 1, 12)).toBe(frozen)
    expect(setTableCell(frozen, '0,0', '误改')).toBe(frozen)
    expect(formatTable(frozen, '1,1', { size: 18 })).toBe(frozen)
  })

  it('从粗笔迹粘贴样式遵循表格线宽限制，取消继承的列表样式仅影响选中格', () => {
    const style = copyAppearance({ ...normal, shape: 'pen', stroke: 48 })
    const next = pasteAppearance(doc, ['grid'], style, '1,1')
    expect(next.nodes[0].stroke).toBe(16)
    expect(readCanvas(next, home)).toEqual(next)
    const bulleted = textFormat(doc, ['grid'], 'bullet')
    const cleared = textFormat(bulleted, ['grid'], 'bullet', '1,1')
    expect(tableCellNode(cleared.nodes[0], '1,1').list).toBeUndefined()
    expect(tableCellNode(cleared.nodes[0], '1,0').list).toBe('bullet')
    expect(readCanvas(cleared, home)).toEqual(cleared)
  })
})
