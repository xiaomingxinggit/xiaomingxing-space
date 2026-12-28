import { describe, expect, it } from 'vitest'
import type { CanvasDocument, CanvasNode } from '../shared/board-types'
import { readCanvas } from '../shared/canvas-format'
import { copySelection, endpoint, pastedSelection, tableCells, tableLayout } from '../src/canvas/boardModel'
import { expandSelection } from '../src/canvas/boardCommands'
import { nodePath, nodeStyle, textArea } from '../src/canvas/drawing'
import { findShapeGroups } from '../src/canvas/shapeCatalog'
import { basicShapes, moreShapes, shapePath } from '../src/canvas/shapes'

const home = '项目/图形/项目主页.md'
const item = { id: 'a', type: 'text', text: '', x: 30, y: 20, width: 200, height: 100 } as const
const docWith = (node: object) => ({ spaceBoard: 1, nodes: [{ ...item, ...node }], edges: [] })

describe('图形库的文件兼容和几何', () => {
  it('只有表格可以声明表头，原表格不补字段，也不接收非布尔值', () => {
    const table = { shape: 'table', rows: 2, cols: 1, text: '名称\n属性' }
    for (const fields of [{}, { headerRow: true }, { headerRow: false }]) {
      const doc = docWith({ ...table, ...fields })
      expect(readCanvas(structuredClone(doc), home)).toStrictEqual(doc)
    }
    for (const fields of [
      { ...table, headerRow: 1 }, { ...table, headerRow: 'true' }, { ...table, headerRow: null },
      { shape: 'rect', headerRow: true }, { shape: 'anchor', width: 1, height: 1, headerRow: false },
    ]) expect(() => readCanvas(docWith(fields), home)).toThrow()
    const { text, ...box } = item
    const media = { ...box, type: 'file', file: '项目/图形/附件/example.jpg' }
    expect(() => readCanvas({ spaceBoard: 1, nodes: [media], edges: [] }, home)).not.toThrow()
    expect(() => readCanvas({ spaceBoard: 1, nodes: [{ ...media, headerRow: true }], edges: [] }, home)).toThrow()
  })

  it('弧形、饼形、立方体、UML 和装饰图形支持保存和任意宽高，不会落回矩形', () => {
    const shapes = ['arc', 'pie', 'cube', 'foldedNote', 'actor', 'entity', 'boundary', 'control',
      'providedInterface', 'requiredInterface', 'component', 'package', 'openStore', 'flowStore',
      'processBox', 'interactionTab', 'finalState', 'spark', 'sixStar', 'burst', 'person']
    const paths = new Set<string>([shapePath('rect', 200, 100)])
    for (const shape of shapes) {
      expect(moreShapes.some(s => s.shape === shape), shape).toBe(true)
      const doc = readCanvas(docWith({ shape }), home)
      const outline = nodePath(doc.nodes[0])
      expect(outline, shape).toMatch(/^M/)
      expect(outline, shape).not.toMatch(/NaN|undefined|Infinity/)
      expect(paths.has(outline), shape).toBe(false)
      paths.add(outline)
      expect(nodePath({ ...doc.nodes[0], width: 46, height: 110 })).not.toBe(outline)
    }
    expect(() => readCanvas(docWith({ shape: 'toString' }), home)).toThrow()
  })

  it('六角星的水平端口在凹角，组件和执行者的端口贴合偏移线段', () => {
    const at = (shape: CanvasNode['shape'], side: 'left' | 'right' | 'bottom') => endpoint({ ...item, shape }, side)
    expect(at('sixStar', 'left').x).toBeCloseTo(30 + 200 / 6, 1)
    expect(at('sixStar', 'right').x).toBeCloseTo(230 - 200 / 6, 1)
    expect(at('component', 'left')).toEqual({ x: 58, y: 70 })
    expect(at('actor', 'bottom')).toEqual({ x: 174, y: 120 })
    expect(at('actor', 'left')).toEqual({ x: 30, y: 60 })
  })

  it('文字落在立方体正面，并避开组件、数据处理和折角注释的内部线段', () => {
    const area = (shape: CanvasNode['shape']) => textArea({ ...item, shape })
    const cube = area('cube')
    expect(cube.y).toBeGreaterThanOrEqual(22)
    expect(cube.x + cube.width).toBeLessThanOrEqual(156)
    expect(area('component').x).toBeGreaterThanOrEqual(56)
    expect(area('openStore').x).toBeGreaterThanOrEqual(36)
    expect(area('processBox').y).toBeGreaterThanOrEqual(28)
    expect(area('foldedNote').y).toBeGreaterThanOrEqual(28)
  })

  it('仅分区支持直角字段，未声明的旧分区保留圆角', () => {
    const frame = { ...item, shape: 'frame' } as const
    expect(nodeStyle(frame).radius).toBe(10)
    expect(nodePath(frame)).toContain('A10 10')
    for (const squareCorners of [true, false]) {
      const doc = docWith({ shape: 'frame', squareCorners })
      expect(readCanvas(structuredClone(doc), home)).toStrictEqual(doc)
    }
    for (const fields of [
      { shape: 'frame', squareCorners: 'false' }, { shape: 'rect', squareCorners: true },
      { shape: 'table', rows: 2, cols: 2, squareCorners: false },
    ]) expect(() => readCanvas(docWith(fields), home)).toThrow()
  })
})

describe('离线图形和素材目录', () => {
  const all = () => findShapeGroups('').flatMap(s => s.items)
  function create(name: string) {
    const entry = all().find(s => s.name === name)
    expect(entry, name).toBeDefined()
    return entry!.create()
  }

  it('基础保留工具栏顺序，更多图形都能实际插入，按分类、别名和中英文组合筛选', () => {
    const groups = findShapeGroups('')
    expect(groups.map(g => g.name)).toEqual(expect.arrayContaining([
      '基础', '直线', '泳道', '流程图', '类图', '时序图', '数据流图', '实体关系图', '组件图', '状态图', '其他',
    ]))
    expect(groups[0].items.map(s => s.name)).toEqual([...basicShapes.map(s => s.name), '空心弧', '饼形', '立方体'])
    const shapes = all().flatMap(s => s.create().nodes.map(n => n.shape))
    for (const { name, shape } of moreShapes) expect(shapes, name).toContain(shape)
    const names = (query: string) => findShapeGroups(query).flatMap(s => s.items.map(i => i.name))
    expect(names('  UＭL  类图   cLaSs  ')).toContain('类')
    expect(names('立方体')).toEqual(['立方体'])
    expect(names('流程图')).toHaveLength(14)
    expect(names('泳道')).toEqual(['垂直泳道', '水平泳道', '表格'])
    expect(names('不存在的名称')).toEqual([])
    expect(names('火箭')).toEqual([])
    expect(findShapeGroups('火箭', '素材')[0].items[0].create().nodes[0]).toMatchObject({ shape: 'emoji', text: '🚀' })
  })

  it('重复插入及移动独立图元后仍可严格读写，组和连线不会跨次复用', () => {
    const parts = [...all(), ...findShapeGroups('', '素材').flatMap(g => g.items)]
    expect(parts.length).toBeGreaterThan(0)
    const joined: CanvasDocument = { spaceBoard: 1, nodes: [], edges: [] }
    const groups = new Set<string>()
    for (const entry of parts) {
      const original = entry.create()
      const keys = expandSelection(original, pastedSelection(original), true)
      const copy = copySelection(original, keys, { x: -50, y: 24 })
      expect(copy.nodes.length, entry.name).toBe(original.nodes.length)
      expect(copy.edges.length, entry.name).toBe(original.edges.length)
      for (const part of [original, entry.create(), copy]) {
        expect(part.nodes.length, entry.name).toBeGreaterThan(0)
        expect(part.nodes.every(n => n.type === 'text' && n.shape !== 'comment'), entry.name).toBe(true)
        expect(readCanvas(JSON.parse(JSON.stringify(part)), home), entry.name).toStrictEqual(part)
        const group = part.nodes[0].group
        if (group) {
          expect(groups.has(group), entry.name).toBe(false)
          groups.add(group)
        }
        joined.nodes.push(...part.nodes)
        joined.edges.push(...part.edges)
      }
    }
    expect(readCanvas(joined, home)).toEqual(joined)
  })

  it('类和接口可编辑每一行，首行是表头，类的三个区间均高 32', () => {
    const [node] = create('类').nodes
    expect(node).toMatchObject({ shape: 'table', rows: 3, cols: 1, width: 180, height: 96, headerRow: true })
    expect(tableCells(node)).toEqual([['Class'], ['+ field: type'], ['+ method(type): type']])
    expect(create('接口').nodes[0]).toMatchObject({ shape: 'table', headerRow: true })
  })

  it('实体表给字段名留出比键列更宽的空间，多次插入后列宽彼此独立', () => {
    const [entity] = create('含主键和类型的实体').nodes
    const { x } = tableLayout(entity)
    expect(x[1]).toBeGreaterThanOrEqual(40)
    expect(x[2] - x[1]).toBeGreaterThan(x[1])
    expect(x[3] - x[2]).toBeGreaterThanOrEqual(64)
    expect(entity.colWidths).not.toBe(create('含主键和类型的实体').nodes[0].colWidths)
  })

  it('原生水平与垂直泳道都能独立编辑名称，横跨总标题和分隔线匹配实际尺寸', () => {
    const vertical = create('垂直泳道')
    expect(vertical.nodes).toHaveLength(1)
    expect(vertical.nodes[0]).toMatchObject({ shape: 'table', swimlane: 'vertical', width: 690, height: 782, size: 18,
      rows: 3, cols: 2, merges: { '0,0': [1, 2] }, rowHeights: [64, 64, 654], cellStyles: { '0,0': { fill: '#EFF0F1' } } })
    expect(tableCells(vertical.nodes[0])).toEqual([['垂直泳道',''], ['泳道','泳道'], ['','']])
    const horizontal = create('水平泳道')
    expect(horizontal.nodes).toHaveLength(1)
    expect(horizontal.nodes[0]).toMatchObject({ shape: 'table', swimlane: 'horizontal', width: 782, height: 690, size: 18,
      rows: 2, cols: 3, merges: { '0,0': [2, 1] }, colWidths: [64, 64, 654] })
    expect(tableCells(horizontal.nodes[0])).toEqual([['水平泳道','泳道',''], ['','泳道','']])
    expect(create('表格').nodes[0]).toMatchObject({ shape: 'table', rows: 3, cols: 3 })
    for (const frame of create('条件框').nodes.filter(n => n.shape === 'frame')) {
      expect(nodeStyle(frame).radius).toBe(0)
      expect(nodePath(frame)).toBe(shapePath('rect', frame.width, frame.height))
    }
  })

  it('独立线可以改变端点，时序图移动标题时生命线的另一端一同移动', () => {
    for (const [name, fromEnd, toEnd, dash] of [
      ['虚线', 'none', 'none', 'dashed'], ['双向直箭头', 'openArrow', 'openArrow', 'solid'],
      ['泛化', 'none', 'hollowArrow', 'solid'], ['依赖', 'none', 'openArrow', 'dashed'],
      ['聚合', 'hollowDiamond', 'none', 'solid'], ['组合', 'diamond', 'none', 'solid'],
    ]) {
      const doc = create(name)
      expect(doc.nodes.map(n => n.shape)).toEqual(['anchor', 'anchor'])
      expect(doc.edges).toMatchObject([{ fromEnd, toEnd, line: 'straight', dash }])
      expect(pastedSelection(doc)).toEqual([doc.edges[0].id])
    }
    const doc = create('执行者生命线')
    expect(doc.edges).toMatchObject([{ line: 'straight', dash: 'dashed', toEnd: 'none' }])
    const actor = doc.nodes.find(n => n.shape === 'actor')!
    const members = expandSelection(doc, [actor.id])
    expect(members).toEqual(expect.arrayContaining(doc.nodes.map(n => n.id)))
  })
})
