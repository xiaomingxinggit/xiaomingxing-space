import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { CanvasDocument, CanvasNode } from '../shared/board-types'
import { groupProjects } from '../shared/projects'
import { showDocument } from '../src/canvas/boardCommands'
import { edgeGeometry } from '../src/canvas/drawing'
import { independentMedia } from '../src/canvas/mindMedia'
import { insertionError, appendBoardFile, editableBoard, pictureSelection, readBoardFile, useBoardTransfer } from '../src/canvas/BoardTransfer'

const dir = '03_Projects/速记'
const home = dir + '/项目主页.md'
const path = dir + '/附件/示例.png'
const assets = [{ id: 'local', path, size: 1, mtime: 1 }]
const [project] = groupProjects([{ path: home, title: '速记', kind: 'projects', raw: '', version: 'v1',
  tasks: [], mtime: 1, readOnly: false }], assets, '03_Projects')
const a: CanvasNode = { id: 'a', type: 'text', text: '起点', shape: 'rect', x: 10, y: 20, width: 100, height: 60 }
const b: CanvasNode = { id: 'b', type: 'file', file: path, x: 210, y: 20, width: 100, height: 60 }
const line = { id: 'ab', fromNode: 'a', toNode: 'b', label: '步骤' }
const original: CanvasDocument = { spaceBoard: 1, nodes: [a, b], edges: [line] }
const file = (doc: unknown, name = '灵感.canvas') => new File([JSON.stringify(doc)], name)

describe('项目画板文件', () => {
  it('导图嵌入的图片也需要在当前项目中存在', async () => {
    const doc = { ...original, edges: [], nodes: [{ ...a, shape: 'mind', mindShape: 'round',
      mindMedia: { kind: 'image', file: path, width: 120, height: 84 } }] }
    await expect(readBoardFile(file(doc), home, assets)).resolves.toEqual(doc)
    await expect(readBoardFile(file(doc), home, [])).rejects.toThrow(/附件/)
  })

  it('插入完成前校验合并后实际请求包含的版本字段、UTF-8 字节和移动后的控制点', () => {
    expect(insertionError(original, home)).toBeUndefined()
    const far = { ...original, edges: [{ ...line, control: { x: 10_002_499, y: 0 } }] }
    expect(insertionError(far, home)).toMatch(/范围|格式/)
    const version = 'a'.repeat(64)
    const size = (document: CanvasDocument) => Buffer.byteLength(JSON.stringify({ homeVersion: version, version, document }))
    const fit = { ...original, nodes: [{ ...a, text: '✅' }, b] }
    const count = 4 * 1024 * 1024 - size(fit)
    const near = { ...fit, nodes: [{ ...a, text: '✅' + 'a'.repeat(count) }, b] }
    expect(size(near)).toBe(4 * 1024 * 1024)
    expect(insertionError(near, home)).toBeUndefined()
    const big = { ...near, edges: [{ ...line, label: line.label + '字' }] }
    expect(editableBoard(big).size).toBeLessThan(4 * 1024 * 1024)
    expect(insertionError(big, home)).toMatch(/4 MB/)
  })

  it('可编辑文件在 UTF-8 下完整往返，保留折叠分支、样式和当前项目附件路径', async () => {
    const doc: CanvasDocument = { ...original, nodes: [
      { ...a, shape: 'mind', collapsed: true, italic: true, dash: 'dotted' }, b,
    ], edges: [{ ...line, mind: true }] }
    expect(showDocument(doc).nodes).toHaveLength(1)
    const exported = editableBoard(doc)
    const saved = await readBoardFile(new File([exported], '可编辑.canvas'), home, assets)
    expect(saved).toEqual(doc)
    const marked = new File(['\uFEFF', exported], '备份.CANVAS')
    expect(await readBoardFile(marked, home, assets)).toEqual(doc)
  })

  it('拒绝不受支持的扩展名、未知结构、非法 UTF-8 和超过 4 MB 的文件', async () => {
    const malformed = new File(['{"spaceBoard":1,"nodes":[],"edges":[]}'], '无效.txt')
    const invalidText = new File([JSON.stringify(original).split('起点')[0], new Uint8Array([255]),
      JSON.stringify(original).split('起点')[1]], '错误编码.canvas')
    const huge = new File([' '.repeat(4 * 1024 * 1024), JSON.stringify(original)], '过大.canvas')
    await expect(readBoardFile(malformed, home, assets)).rejects.toThrow(/canvas/)
    await expect(readBoardFile(file({ nodes: [], edges: [] }), home, assets)).rejects.toThrow()
    await expect(readBoardFile(file({ ...original, script: 'run()' }), home, assets)).rejects.toThrow()
    await expect(readBoardFile(invalidText, home, assets)).rejects.toThrow(/UTF-8/)
    await expect(readBoardFile(huge, home, assets)).rejects.toThrow(/4 MB/)
  })

  it.each(['https://example.org/a.png', '03_Projects/其他/附件/示例.png', dir + '/../速记/附件/示例.png',
    dir + '/附件/..\\示例.png', dir + '/.隐藏/示例.png'])('拒绝项目外或伪造的路径 %s', async bad => {
    const doc = { ...original, nodes: [a, { ...b, file: bad }] }
    await expect(readBoardFile(file(doc), home, [...assets, { ...assets[0], path: bad }])).rejects.toThrow()
  })

  it('原附件已经移走时说明缺失，拒绝写入无法使用的文件引用', async () => {
    await expect(readBoardFile(file(original), home, [])).rejects.toThrow(/附件/)
  })

  it('导入时使用最新的追加操作，文件读取期间锁定、关闭或切换画板都不会追加', async () => {
    const docs: CanvasDocument[] = []
    const destination = { locked: false, project, append: (doc: CanvasDocument) => { docs.push(doc) } }
    let current: typeof destination | undefined
    for (const next of [undefined, { ...destination, project: { ...project, home: { ...project.home, path: '其他' } } }]) {
      current = destination
      const loading = appendBoardFile(file(original), home, () => current)
      current = next
      await loading
    }
    current = destination
    const locked = appendBoardFile(file(original), home, () => current)
    current = { ...destination, locked: true }
    await expect(locked).rejects.toThrow(/只读|暂停/)
    expect(docs).toHaveLength(0)
    current = { ...destination, append: () => { throw new Error('过期的操作') } }
    const loading = appendBoardFile(file(original), home, () => current)
    current = destination
    await loading
    expect(docs).toEqual([original])
  })
})

describe('选区图片', () => {
  const table: CanvasNode = { id: 'grid', type: 'text', shape: 'table', x: 0, y: 0, width: 360, height: 180,
    rows: 3, cols: 3, tableTitle: '日程', text: '甲\t乙\t丙\n丁\t戊\t己\n庚\t辛\t壬',
    cellStyles: { '0,2': { fill: '#ff0000' }, '2,2': { bold: true } } }

  it('稀疏选区只保留选中格子的内容和样式，排除表格外的标题及组合中的其他图形', () => {
    const doc: CanvasDocument = { spaceBoard: 1, nodes: [{ ...table, group: 'pair' }, { ...b, group: 'pair' }], edges: [] }
    const part = pictureSelection(doc, ['grid'], { cell: '0,0;2,2' })
    expect(part.nodes).toHaveLength(1)
    expect(part.nodes[0]).toMatchObject({ rows: 2, cols: 2, width: 240, height: 120, text: '甲\t\n\t壬' })
    expect(part.nodes[0].cellStyles).toEqual({ '1,1': { bold: true } })
    expect(part.nodes[0].tableTitle).toBeUndefined()
    expect(doc.nodes[0].tableTitle).toBe('日程')
  })

  it('整条泳道包含内部图形和连线，选中合并格只导出合并区，失效的格子不会回退为整表', () => {
    const lane: CanvasNode = { ...table, swimlane: 'vertical', merges: { '0,0': [1, 3] } }
    const doc: CanvasDocument = { ...original, nodes: [lane, a, b] }
    expect(pictureSelection(doc, ['grid'], { expandGroups: false })).toEqual(doc)
    const part = pictureSelection(doc, ['grid'], { cell: '0,0' })
    expect(part.nodes).toMatchObject([{ rows: 1, cols: 3, height: 60, text: '甲\t乙\t丙', merges: { '0,0': [1, 3] } }])
    expect(part.edges).toEqual([])
    expect(pictureSelection(doc, ['grid'], { cell: '3,0' }).nodes).toEqual([])
  })

  it('Ctrl 穿透后以实际选中成员为准，正常点选组合仍保留整组和内部连线', () => {
    const doc: CanvasDocument = { ...original, nodes: [{ ...a, group: 'pair' }, { ...b, group: 'pair' }] }
    expect(pictureSelection(doc, ['a'], { expandGroups: false }).nodes).toEqual([doc.nodes[0]])
    expect(pictureSelection(doc, ['a', 'b'], { expandGroups: false })).toEqual(doc)
  })

  it('导图插图单独选中时不带主题和连线，也不导出已隐藏的插图', () => {
    const topic: CanvasNode = { ...a, shape: 'mind', mindMedia: { kind: 'image', file: path, width: 40, height: 20 } }
    const isolated = independentMedia(topic, topic.id)
    const doc: CanvasDocument = { ...original, nodes: [topic, b] }
    const part = pictureSelection(doc, ['a'], { isolated })
    expect(part.nodes).toMatchObject([{ type: 'file', file: path, width: 40, height: 20 }])
    expect(part.edges).toEqual([])
    expect(pictureSelection({ ...doc, nodes: [b], edges: [] }, ['a'], { isolated }).nodes).toEqual([])
  })

  it('导出窗口只有在存在可见选区时才允许选择“仅所选”', () => {
    function Dialog({ selection }: { selection: string[] }) {
      return useBoardTransfer({ project, selection, doc: original, visible: original,
        append() {}, close() {}, notify() {} }).dialog
    }
    const html = (selection: string[]) => renderToStaticMarkup(createElement(Dialog, { selection }))
    expect(html([])).toMatch(/<button[^>]*disabled[^>]*>仅所选/)
    expect(html(['hidden'])).toMatch(/<button[^>]*disabled[^>]*>仅所选/)
    expect(html(['a'])).not.toMatch(/<button[^>]*disabled[^>]*>仅所选/)
  })

  it('选中分区会包含区域内的内容和内部连线，未选元素与外部连线不出现在图片中', () => {
    const frame: CanvasNode = { ...a, id: 'frame', shape: 'frame', x: 0, y: 0, width: 340, height: 120 }
    const doc: CanvasDocument = { ...original, nodes: [frame, a, b, { ...a, x: 600, id: 'other' }],
      edges: [line, { ...line, id: 'ac', toNode: 'other' }] }
    const part = pictureSelection(doc, ['frame'])
    expect(part.nodes.map(n => n.id)).toEqual(['frame', 'a', 'b'])
    expect(part.edges).toEqual([line])
    expect(doc.nodes).toHaveLength(4)
    expect(pictureSelection(doc, ['a']).nodes).toEqual([a])
  })

  it('选中组合成员会带上组合，折叠的子节点不出现在可见画板的选区中', () => {
    const doc: CanvasDocument = { ...original, nodes: [{ ...a, group: 'pair' }, { ...b, group: 'pair' }] }
    expect(pictureSelection(doc, ['b'])).toEqual(doc)
    const visible = showDocument({ ...doc, nodes: [{ ...a, shape: 'mind', collapsed: true }, b],
      edges: [{ ...line, mind: true }] })
    expect(pictureSelection(visible, ['a', 'b'])).toEqual(visible)
  })

  it('单独复制连接线时保留端点位置和说明，不包含未选中的文字和附件', () => {
    const part = pictureSelection(original, ['ab'])
    expect(part.edges[0]?.label).toBe('步骤')
    expect(part.nodes.every(node => node.shape === 'anchor' && node.type === 'text' && !node.text)).toBe(true)
    const [edge] = part.edges
    const geometry = edgeGeometry(edge, part.nodes.find(n => n.id === edge.fromNode)!, part.nodes.find(n => n.id === edge.toNode)!)
    expect(geometry.points).toEqual([{ x: 110, y: 50 }, { x: 210, y: 50 }])
    expect(original.nodes).toEqual([a, b])
  })
})
