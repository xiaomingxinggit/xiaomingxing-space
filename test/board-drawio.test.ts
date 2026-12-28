import { deflateRawSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { readCanvas } from '../shared/canvas-format'
import { copySelection } from '../src/canvas/boardModel'
import { setTableCell, splitTable, tableCellNode, tableDrawing } from '../src/canvas/boardTable'
import { parseDrawio } from '../src/canvas/drawio'
import { inflateDrawio } from '../src/canvas/drawioData'
import { drawioDocument, type DrawioCell } from '../src/canvas/drawioModel'
import { drawioLabel } from '../src/canvas/drawioLabel'
import { edgeLabelPoint } from '../src/canvas/drawing'

const deflate = (value: string) => deflateRawSync(value).toString('base64')

describe('Draw.io 输入检查', () => {
  it('按 UTF-8 字节数限制原文件，先于 XML 解析拒绝超限内容', async () => {
    await expect(parseDrawio('中'.repeat(1_400_000))).rejects.toThrow(/4 MB/)
  })

  it.each([
    ' ', '<!DOCTYPE mxfile [<!ENTITY a SYSTEM "file:///x">]><mxfile/>',
    '<?xml-stylesheet href="https://example.org/a"?><mxfile/>',
    '<svg xmlns="http://www.w3.org/2000/svg"><image href="https://example.org/a"/></svg>',
  ])('解析 XML 之前拒绝空内容、外部实体、样式表和其他命名空间 #%#', async data => {
    await expect(parseDrawio(data)).rejects.toThrow(/Draw.io/)
  })
})

describe('Draw.io 压缩页', () => {
  it('按 Base64、原始 DEFLATE、URL 解码的顺序还原中文与百分号，按解压字节扣减限额', async () => {
    const xml = '<mxGraphModel><root><mxCell value="完成 50% 🎯"/></root></mxGraphModel>'
    const encoded = encodeURIComponent(xml)
    const page = deflate(encoded).replace(/.{24}/g, '$&\n')
    const first = await inflateDrawio(page, encoded.length + 10)
    expect(first.xml).toBe(xml)
    expect(first.remaining).toBe(10)
    await expect(inflateDrawio(page, first.remaining)).rejects.toThrow(/4 MB/)
  })

  it('解压流超过限制时立即拒绝，即使压缩包很小', async () => {
    const page = deflate('a'.repeat(4 * 1024 * 1024 + 1))
    await expect(inflateDrawio(page, 4 * 1024 * 1024)).rejects.toThrow(/4 MB/)
  })

  it.each(['', '***', 'AAAA', deflate('%ff'), deflateRawSync(Uint8Array.of(255)).toString('base64')])(
    '拒绝损坏的 Base64、DEFLATE 和编码 #%#', async page => {
      await expect(inflateDrawio(page, 4096)).rejects.toThrow(/Draw.io/)
    })
})

const layers: DrawioCell[] = [{ id: '0', kind: 'layer' }, { id: '1', kind: 'layer', parent: '0' }]
function vertex(id: string, style = '', parent = '1'): DrawioCell {
  return { id, parent, kind: 'vertex', text: id, style, x: 10, y: 20, width: 120, height: 60 }
}
function build(...cells: DrawioCell[]) {
  const doc = drawioDocument([{ cells: [...layers, ...cells] }])
  return readCanvas(JSON.parse(JSON.stringify(doc)), '项目/主页.md')
}

describe('Draw.io 图元', () => {
  it('颜色和整体、填充、描边不透明度独立保存，零透明度仍能调回原颜色', () => {
    const doc = build(vertex('透明', 'fillColor=#AABBCC;strokeColor=#0000FF;opacity=90;fillOpacity=0;strokeOpacity=42;'))
    expect(doc.nodes[0]).toMatchObject({ fill: '#AABBCC', color: '#0000FF', opacity: 0.9, fillOpacity: 0, strokeOpacity: 0.42 })
  })

  it.each(['strokeColor=none;', 'strokeWidth=0;', 'strokeWidth=0.0;', 'strokeOpacity=0;', 'opacity=0;'])(
    '透明连线不绘制黑线或箭头，单独导入时提示空页 %s', style => {
      const line: DrawioCell = { kind: 'edge', id: 'e', style, sourcePoint: { x: 10, y: 20 }, targetPoint: { x: 110, y: 20 } }
      expect(build(vertex('可见图形'), line).edges[0].opacity).toBe(0)
      expect(() => build(line)).toThrow(/可见内容/)
    })

  it('合并线条和描边透明度，同时尊重隐藏标签、普通标签和独立标签的可见性', () => {
    const line: DrawioCell = { kind: 'edge', id: 'e', text: '指示', source: '起点', target: '终点' }
    const doc = build(vertex('起点'), { ...vertex('终点'), x: 310 },
      { ...line, style: 'opacity=42;strokeOpacity=50;textOpacity=21;' },
      { ...line, id: 'hidden', style: 'strokeOpacity=45;textOpacity=0;' },
      { ...line, id: 'label', style: 'strokeColor=none;textOpacity=75;fontSize=15;fontColor=#FA1234;' })
    expect(doc.edges).toMatchObject([{ opacity: 0.21, label: '指示' }, { opacity: 0.45 }, { opacity: 0 }])
    expect(doc.edges[1].label).toBeUndefined()
    expect(doc.edges[2].label).toBeUndefined()
    const label = doc.nodes[2]
    expect(label).toMatchObject({ shape: 'text', text: '指示', ink: '#FA1234', size: 15, opacity: 0.75 })
    expect(Math.abs(label.x + label.width / 2 - 220)).toBeLessThanOrEqual(0.5)
    expect(Math.abs(label.y + label.height / 2 - 50)).toBeLessThanOrEqual(0.5)
  })

  it('隐藏连线上的可见附加标签转为可编辑文字，隐藏标签不会让空图通过校验', () => {
    const line: DrawioCell = { kind: 'edge', id: 'e', sourcePoint: { x: 0, y: 0 }, targetPoint: { x: 100, y: 0 },
      style: 'strokeOpacity=0;textOpacity=0;' }
    const label: DrawioCell = { kind: 'vertex', id: 'label', parent: 'e', text: '可见文字', style: 'edgeLabel;textOpacity=60;' }
    const doc = build(line, label)
    expect(doc.nodes.filter(n => n.shape !== 'anchor')).toMatchObject([{ shape: 'text', text: '可见文字', opacity: 0.6 }])
    expect(() => build(line, { ...label, style: 'edgeLabel;inheritText=1;' })).toThrow(/可见内容/)
    expect(() => build({ ...line, text: '隐藏文字' })).toThrow(/可见内容/)
  })

  it('HTML 标签仅转为文本和中文字符范围，保留换行、表情、内联格式，丢弃超链接', () => {
    const label = drawioLabel('<p><b>开始</b><br><font color="#4488ff">😀</font></p>'
      + '<div><a href="https://example.org">甲 &amp; 乙</a>&nbsp;①</div>')
    expect(label.text).toBe('开始\n😀\n甲 & 乙 ①')
    expect(label.runs).toEqual([{ from: 0, to: 2, bold: true }, { from: 3, to: 5, ink: '#4488ff' }])
    const doc = build({ ...vertex('说明', 'text;html=1;'), ...label })
    expect(doc.nodes[0]).toMatchObject({ shape: 'text', text: label.text, runs: label.runs })
  })

  it.each(['<img src="https://example.org/x">', '<script>bad()</script>', '<iframe src="/api/vault"></iframe>',
    '<svg onload="bad()"/>', '<span style="background:url(x)">图</span>'])('拒绝包含脚本或资源的 HTML #%#', label => {
    expect(() => drawioLabel(label)).toThrow(/Draw.io/)
  })

  it('保留形状、文本、便签和样式，第三方 ID 只在本页内用于查找', () => {
    const doc = build(
      vertex('甲 / 乙', 'rounded=1;fillColor=#ffd;strokeColor=#336699;fontColor=#123456;strokeWidth=3;opacity=55;'),
      vertex('文字', 'text;align=right;verticalAlign=top;fontSize=20;fontStyle=15;rotation=-30;flipH=1;'),
      vertex('便签', 'shape=note;fillColor=#FFF2CC;strokeColor=none;'),
      vertex('分支', 'rhombus;dashed=1;dashPattern=1 3;fillColor=none;'),
      vertex('数据库', 'shape=cylinder3;'),
    )
    expect(doc.nodes[0].id).not.toBe('甲 / 乙')
    expect(doc.nodes).toMatchObject([
      { shape: 'round', text: '甲 / 乙', fill: '#ffffdd', color: '#336699', ink: '#123456', stroke: 3, opacity: 0.55 },
      { shape: 'text', text: '文字', size: 20, align: 'right', vertical: 'top', bold: true, italic: true,
        underline: true, strike: true, angle: -30, flipX: true },
      { shape: 'sticky', text: '便签', fill: '#FFF2CC', stroke: 0 },
      { shape: 'diamond', fill: 'transparent', dash: 'dotted' },
      { shape: 'cylinder' },
    ])
  })

  it('子节点可在父节点之前，嵌套组合保留相对坐标、偏移和复制后的关联', () => {
    const doc = build(
      { ...vertex('相对', 'ellipse;', '内层'), x: 0.5, y: 1, relative: true, offset: { x: -5, y: -10 } },
      { ...vertex('内层', 'group;', '外层'), text: '', x: 12, y: 8, width: 50, height: 50 },
      { ...vertex('外层', 'group;'), text: '', x: 100, y: -90, width: 400, height: 200 },
      vertex('绝对', 'shape=hexagon;', '外层'),
      { kind: 'edge', id: '连线', parent: '内层', source: '相对', target: '绝对', text: '下一步',
        style: 'edgeStyle=orthogonalEdgeStyle;rounded=1;startArrow=diamond;startFill=0;endArrow=open;'
          + 'exitX=1;exitY=0.5;entryX=0.5;entryY=0;strokeColor=#AA3366;strokeWidth=2;dashed=1;',
        points: [{ x: 10, y: 10 }] },
    )
    const [a, b] = doc.nodes
    expect(doc.nodes).toMatchObject([
      { text: '相对', x: 132, y: -42, shape: 'ellipse' }, { text: '绝对', x: 110, y: -70, shape: 'hexagon' },
    ])
    expect(a.group).toBeTruthy()
    expect(b.group).toBe(a.group)
    expect(doc.edges).toMatchObject([{ fromNode: a.id, toNode: b.id, label: '下一步', line: 'rounded',
      fromEnd: 'hollowDiamond', toEnd: 'openArrow', fromSide: 'right', toSide: 'top',
      dash: 'dashed', color: '#AA3366', stroke: 2, control: { x: 122, y: -72 } }])
    const copy = copySelection(doc, [a.id, b.id], { x: 5, y: 6 })
    expect(copy.nodes[0].group).not.toBe(a.group)
    expect(copy.nodes[1].group).toBe(copy.nodes[0].group)
    expect(copy.edges[0]).toMatchObject({ fromNode: copy.nodes[0].id, toNode: copy.nodes[1].id, control: { x: 127, y: -66 } })
  })

  it('泳道及其内容可编辑，隐藏层和关联到该层的线都不显示', () => {
    const doc = build(
      vertex('审核', 'swimlane;fillColor=#FAFAFA;fontStyle=1;'),
      vertex('任务', 'shape=mxgraph.flowchart.document;', '审核'),
      { kind: 'layer', id: '存档', parent: '0', hidden: true },
      vertex('隐藏', '', '存档'),
      { kind: 'edge', id: 'e', source: '任务', target: '隐藏' },
    )
    expect(doc.nodes).toMatchObject([
      { shape: 'frame', text: '审核', fill: '#FAFAFA' }, { shape: 'document', text: '任务', x: 20, y: 40 },
    ])
    expect(doc.edges).toHaveLength(0)
  })

  it('识别图形库的命名空间，区分 ER 实体、UML 实体、流程图和 BPMN 的常用图形', () => {
    const doc = build(...[
      'mxgraph.er.entity', 'mxgraph.er.attribute', 'mxgraph.er.relationship', 'umlEntity',
      'mxgraph.flowchart.on-page_reference', 'mxgraph.flowchart.off-page_reference',
      'mxgraph.flowchart.stored_data', 'mxgraph.flowchart.multi-document', 'mxgraph.uml.use_case',
      'mxgraph.bpmn.shape;background=gateway', 'mxgraph.bpmn.event', 'mxgraph.bpmn2.task',
      'mxgraph.arrows2.arrow;direction=south',
    ].map(shape => vertex(shape, 'shape=' + shape + ';')))
    expect(doc.nodes.map(n => n.shape)).toEqual([
      'rect', 'ellipse', 'diamond', 'entity', 'ellipse', 'offPage', 'dataStorage', 'multiDocument',
      'ellipse', 'diamond', 'ellipse', 'round', 'downArrow',
    ])
  })

  it('旋转父图的相对端口绕父图中心定位，方向属性改变三角形朝向并保持文字正向', () => {
    const doc = build(
      { ...vertex('父图', 'rotation=90;'), x: 100, y: 120, width: 160, height: 80 },
      { ...vertex('端口', 'ellipse;', '父图'), relative: true, x: 1, y: 0.5, width: 10, height: 10, offset: { x: -5, y: -5 } },
      vertex('三角', 'triangle;direction=west;rotation=20;'),
      vertex('竖排', 'rounded=1;horizontal=0;'),
    )
    expect(doc.nodes[1]).toMatchObject({ x: 175, y: 235, width: 10, height: 10 })
    expect(doc.nodes[2]).toMatchObject({ x: 40, y: -10, width: 60, height: 120, angle: -70, textAngle: 90 })
    expect(doc.nodes[3]).toMatchObject({ textAngle: 270 })
  })

  it('保留浅色主题、RGB 和内联底色，零宽边框不显示', () => {
    const label = drawioLabel('<span style="background-color: rgb(255, 180, 6); color: rgb(0, 34, 51)">高亮</span>')
    const doc = build({ ...vertex('颜色', 'fillColor=light-dark(#ABC,#567);fontColor=white;strokeWidth=0.0;'), ...label })
    expect(doc.nodes[0]).toMatchObject({ fill: '#AABBCC', ink: '#ffffff', stroke: 0,
      runs: [{ from: 0, to: 2, highlight: '#ffb406', ink: '#002233' }] })
  })

  it('无引号的字体颜色后还有属性也能保留颜色，组合文字装饰同时生效', () => {
    const label = drawioLabel('<font color=#123 face="Arial"><span style="text-decoration: underline line-through">甲</span></font>')
    expect(label.runs).toEqual([{ from: 0, to: 1, ink: '#112233', underline: true, strike: true }])
  })

  it('人物图形外部的说明保留位置和富文本，移动时与图形保持在同一组合', () => {
    const doc = build({ ...vertex('管理员', 'shape=umlActor;verticalLabelPosition=bottom;verticalAlign=top;spacingTop=6;'),
      ...drawioLabel('<b>管</b>理员') })
    const [actor, caption] = doc.nodes
    expect(actor).toMatchObject({ shape: 'actor', text: '' })
    expect(actor.group).toBeTruthy()
    expect(caption).toMatchObject({ shape: 'text', text: '管理员', group: actor.group, y: 86,
      runs: [{ from: 0, to: 1, bold: true }] })
    expect(caption.x + caption.width / 2).toBe(70)
  })

  it('无法解析的自定义图形定义不能被静默替换为空矩形', () => {
    expect(() => build({ ...vertex('图标', 'shape=stencil(garbage);'), text: '' })).toThrow(/自定义图形/)
  })

  it('悬空连线保留自由端点与额外标签，曲线支持空心箭头和无箭头', () => {
    const doc = build(
      { kind: 'edge', id: 'e', parent: '1', sourcePoint: { x: 40, y: 90 }, targetPoint: { x: 90, y: 140 },
        style: 'curved=1;startArrow=block;startFill=0;endArrow=none;' },
      { kind: 'vertex', id: 'label', parent: 'e', text: '回复', style: 'edgeLabel;', relative: true },
    )
    expect(doc.nodes).toMatchObject([{ shape: 'anchor', x: 40, y: 90 }, { shape: 'anchor', x: 90, y: 140 }])
    expect(doc.edges).toMatchObject([{ fromNode: doc.nodes[0].id, toNode: doc.nodes[1].id,
      line: 'curve', label: '回复', fromEnd: 'hollowArrow', toEnd: 'none' }])
  })

  it('独立分隔线按形状包围框的中线转成自由连线，保留朝向、旋转和组内位置', () => {
    const doc = build(
      { ...vertex('组', 'group;'), text: '', x: 90, y: 80 },
      { ...vertex('水平', 'shape=line;strokeWidth=3;', '组'), text: '', height: 20 },
      { ...vertex('竖直', 'line;direction=south;dashed=1;'), width: undefined },
      { ...vertex('旋转', 'line;rotation=90;'), width: 100, height: 20 },
    )
    expect(doc.nodes).toMatchObject([
      { shape: 'anchor', x: 100, y: 110 }, { shape: 'anchor', x: 220, y: 110 },
      { shape: 'anchor', x: 10, y: 20 }, { shape: 'anchor', x: 10, y: 80 },
      { shape: 'anchor', x: 60, y: -20 }, { shape: 'anchor', x: 60, y: 80 },
    ])
    expect(doc.edges).toMatchObject([
      { line: 'straight', stroke: 3, toEnd: 'none' }, { label: '竖直', dash: 'dashed' }, { label: '旋转' },
    ])
  })

  it('规则表格按实际行列位置合并成一个可编辑表格，保留行高、列宽和单元格样式', () => {
    const table = { ...vertex('t', 'shape=table;strokeColor=#AABBCC;'), text: '', x: 10, y: 20, width: 120, height: 70 }
    const row = (id: string, y: number, height: number) =>
      ({ ...vertex(id, 'shape=tableRow;' + (y ? '' : 'fillColor=#FDEEFE;fontStyle=1;'), 't'), text: '', x: 0, y, height })
    const cell = (id: string, y: string, x: number, style = '') => ({ ...vertex(id, 'shape=partialRectangle;' + style, y),
      x, y: 0, width: x ? 80 : 40, height: y === 'a' ? 30 : 40 })
    const cells = [table, row('b', 30, 40), row('a', 0, 30), cell('名称', 'a', 0, 'fillColor=none;'),
      cell('状态', 'a', 40), cell('完成', 'b', 40, 'fontColor=#AA2277;align=right;'), cell('任务', 'b', 0)]
    const doc = build(...cells)
    expect(doc.nodes).toMatchObject([{ shape: 'table', text: '名称\t状态\n任务\t完成', rows: 2, cols: 2,
      rowHeights: [30, 40], colWidths: [40, 80], color: '#AABBCC' }])
    const [grid] = doc.nodes
    expect(tableCellNode(grid, '0,0')).toMatchObject({ fill: '#FDEEFE', bold: true })
    expect(tableCellNode(grid, '1,1')).toMatchObject({ ink: '#AA2277', align: 'right' })
    if (grid.type !== 'text') throw new Error('表格不可编辑')
    expect(setTableCell(grid, '1,1', '暂停').text).toBe('名称\t状态\n任务\t暂停')

    const linked = build(...cells, vertex('项目'), { kind: 'edge', id: '边', source: '项目', target: '完成' })
    const end = linked.nodes.find(node => node.type === 'text' && node.text === '完成')!
    expect(end).toMatchObject({ x: 50, y: 50 })
    expect(linked.edges[0].toNode).toBe(end.id)
  })

  it('表格从行列边界还原跨行跨列，保留标题、富文本范围和单元格的垂直对齐', () => {
    const table = { ...vertex('计划', 'shape=table;startSize=30;'), height: 120 }
    const row = (id: string, y: number) => ({ ...vertex(id, 'shape=tableRow;', '计划'), text: '', x: 0, y, height: 30 })
    const cell = (id: string, parent: string, x: number, width: number) =>
      ({ ...vertex(id, 'shape=partialRectangle;', parent), x, y: 0, width, height: 30 })
    const [grid] = build(table, row('末', 90), row('首', 30), row('中', 60),
      { ...cell('标题', '首', 0, 120), ...drawioLabel('项目<b>👋</b>') },
      { ...cell('设计', '中', 0, 40), height: 60, style: 'shape=partialRectangle;verticalAlign=top;' },
      cell('评审', '中', 40, 80), cell('发布', '末', 40, 80)).nodes
    expect(grid).toMatchObject({ shape: 'table', tableTitle: '计划', y: 50, height: 90, rows: 3, cols: 2,
      text: '项目👋\t\n设计\t评审\n\t发布', colWidths: [40, 80], rowHeights: [30, 30, 30],
      merges: { '0,0': [1, 2], '1,0': [2, 1] } })
    expect(tableCellNode(grid, '1,0').vertical).toBe('top')
    expect(tableDrawing(grid).cells[0].textNode.runs).toEqual([{ from: 2, to: 4, bold: true }])
    expect(tableDrawing(grid).cells).toHaveLength(4)
    expect(tableDrawing(splitTable(grid, '1,0')).cells).toHaveLength(5)
  })

  it('显式跨格可包含空占位格，遇到冲突文字时保留原图元供编辑', () => {
    const table = { ...vertex('t', 'shape=table;'), text: '', height: 30 }
    const row = { ...vertex('row', 'shape=tableRow;', 't'), text: '', x: 0, y: 0, height: 30 }
    const first = { ...vertex('合并', 'shape=partialRectangle;colSpan=2;', 'row'), x: 0, y: 0, width: 60, height: 30 }
    const second = { ...first, id: '占位', x: 60, text: '', style: 'shape=partialRectangle;' }
    expect(build(table, row, first, second).nodes).toMatchObject([
      { shape: 'table', cols: 2, rows: 1, text: '合并\t', merges: { '0,0': [1, 2] } },
    ])
    const unmerged = build(table, row, first, { ...second, text: '保留' })
    expect(unmerged.nodes.filter(n => n.type === 'text' && n.text)).toMatchObject([{ text: '合并' }, { text: '保留' }])
  })

  it.each(['opacity=0;', 'strokeColor=none;fillColor=none;', 'strokeOpacity=0;fillOpacity=0;', 'text;'])(
    '全部内容为空白或全透明时提示用户，不能导入空页 %s', style => {
      expect(() => build({ ...vertex('空白', style), text: ' ' })).toThrow(/可见内容/)
    })

  it('同页自连用锚点接成回路，保留起点、终点、描述与箭头方向', () => {
    const doc = build(vertex('重试'), { id: 'e', kind: 'edge', source: '重试', target: '重试', text: '否' })
    expect(doc.nodes[1]).toMatchObject({ shape: 'anchor' })
    expect(doc.edges).toMatchObject([
      { fromNode: doc.nodes[0].id, toNode: doc.nodes[1].id, label: '否', toEnd: 'none' },
      { fromNode: doc.nodes[1].id, toNode: doc.nodes[0].id, fromEnd: 'none', toEnd: 'arrow' },
    ])
  })

  it('多页并排保留标题，相同源 ID 的连线指向各自页面', () => {
    const cells: DrawioCell[] = [...layers, vertex('甲'), { ...vertex('乙'), x: 300 },
      { id: '边', kind: 'edge', source: '甲', target: '乙', style: 'edgeStyle=orthogonalEdgeStyle;', points: [{ x: 200, y: 50 }] }]
    const doc = drawioDocument([{ cells, name: '方案一' }, { cells, name: '方案二' }])
    const pages = doc.nodes.filter(n => n.shape === 'frame')
    expect(pages).toMatchObject([{ text: '方案一' }, { text: '方案二' }])
    expect(pages[1].x).toBeGreaterThan(pages[0].x + pages[0].width)
    const [a, b, c, d] = doc.nodes.filter(n => n.shape !== 'frame')
    expect(doc.edges).toMatchObject([{ fromNode: a.id, toNode: b.id }, { fromNode: c.id, toNode: d.id }])
    expect(doc.edges[1].control!.x - doc.edges[0].control!.x).toBe(c.x - a.x)
    expect(readCanvas(doc, '项目/主页.md')).toEqual(doc)
  })

  it('跨页跳转指向本地页框，复制整图后仍能跳转；偏移标签也算入页框', () => {
    const doc = drawioDocument([
      { id: 'index', name: '目录', cells: [...layers, { ...vertex('跳转'), pageLink: 'page-2' }] },
      { id: 'page-2', name: '详情', cells: [...layers, { id: '标题', kind: 'edge', text: '高处的标题', relative: true,
        y: 155, sourcePoint: { x: 0, y: 0 }, targetPoint: { x: 200, y: 0 } }] },
    ])
    const copy = copySelection(doc, doc.nodes.map(n => n.id), { x: 5, y: 6 })
    const [index, jump, target, a, b] = copy.nodes
    expect(target).toMatchObject({ shape: 'frame', text: '详情' })
    expect(jump.linkTo).toBe(target.id)
    expect(target.x).toBeGreaterThan(index.x + index.width)
    expect(edgeLabelPoint(copy.edges[0], a, b).y).toBeGreaterThan(target.y)
  })

  it('跳转目标缺失时整份拒绝，不生成失效关联', () => {
    expect(() => drawioDocument([
      { id: 'index', cells: [{ ...vertex('跳转'), parent: undefined, pageLink: 'missing' }] },
      { id: 'second', cells: [...layers, vertex('内容')] },
    ])).toThrow(/页面|跳转/)
  })

  it.each<DrawioCell[]>([
    [], [vertex('a'), vertex('a')], [vertex('a', 'group;', 'b'), vertex('b', 'group;', 'a')],
    [vertex('a', '', 'unknown')], [{ ...vertex('a'), width: 10001 }], [{ ...vertex('a'), x: Infinity }],
    [vertex('a'), { id: 'e', kind: 'edge', source: 'a', target: 'b' }],
    [vertex('image', 'shape=image;image=https://example.org/a.png;')],
    [vertex('svg', 'shape=image;image=data:image/svg+xml;base64,AAA;')],
    [vertex('css', 'fillColor=url(https://example.org/a);')],
  ])('拒绝空图、歧义、越界、缺失引用和外部资源 #%#', (...cells) => {
    expect(() => build(...cells)).toThrow(/Draw.io/)
  })

  it('图元和连线分别执行导入上限', () => {
    expect(() => build(...Array.from({ length: 501 }, (_, i) => vertex('n' + i)))).toThrow(/图元/)
    expect(() => build(vertex('a'), vertex('b'), ...Array.from({ length: 501 }, (_, i) =>
      ({ id: 'e' + i, kind: 'edge' as const, source: 'a', target: 'b' })))).toThrow(/连线/)
  })
})
