import { describe, expect, it } from 'vitest'
import type { CanvasEdge, CanvasNode } from '../shared/board-types'
import { readCanvas } from '../shared/canvas-format'
import { boardImages, edgeLabelPoint, edgePath, endpoint, nodeStyle, penPath } from '../src/canvas/drawing'
import { pngLayout } from '../src/canvas/exportBoard'
import { templates } from '../src/canvas/illustrations'

describe('可编辑画板模板', () => {
  it('重复插入同一模板不会覆盖旧元素或连到旧节点', () => {
    expect(templates.length).toBeGreaterThanOrEqual(5)
    expect(new Set(templates.map(t => t.id)).size).toBe(templates.length)
    const used = new Set<string>()
    for (const template of templates) {
      for (const center of [{ x: 0, y: 0 }, { x: -234.2, y: 89.1 }]) {
        const { nodes, edges } = template.create(center)
        expect(nodes.length).toBeGreaterThan(1)
        expect(nodes.every(n => n.type === 'text')).toBe(true)
        for (const { id } of [...nodes, ...edges]) {
          expect(used.has(id)).toBe(false)
          used.add(id)
        }
        for (const edge of edges) {
          expect(nodes.some(n => n.id === edge.fromNode)).toBe(true)
          expect(nodes.some(n => n.id === edge.toNode)).toBe(true)
        }
      }
    }
  })

  it('围绕指定位置插入，缩放后的非整数位置也能保存', () => {
    for (const template of templates) {
      const board = template.create({ x: -351.25, y: 719.75 })
      const restored = readCanvas(JSON.parse(JSON.stringify(board)), '项目/示例/项目主页.md')
      expect(restored).toEqual(board)
      const { nodes } = restored
      const x = Math.min(...nodes.map(n => n.x)) + Math.max(...nodes.map(n => n.x + n.width))
      const y = Math.min(...nodes.map(n => n.y)) + Math.max(...nodes.map(n => n.y + n.height))
      expect(Math.abs(x / 2 + 351.25)).toBeLessThanOrEqual(0.5)
      expect(Math.abs(y / 2 - 719.75)).toBeLessThanOrEqual(0.5)
      expect(nodes.every(n => [n.x, n.y, n.width, n.height].every(Number.isInteger))).toBe(true)
    }
  })

  it('导图首项为中心主题，可从它沿分支找到所有子主题', () => {
    const { nodes, edges } = templates.find(t => t.title === '思维导图')!.create({ x: 0, y: 0 })
    expect(nodes[0]).toMatchObject({ type: 'text', shape: 'mind', text: '中心主题' })
    const visited = new Set([nodes[0].id])
    for (const id of visited) {
      for (const edge of edges) {
        if (edge.mind && edge.fromNode === id) visited.add(edge.toNode)
      }
    }
    expect(visited.size).toBe(nodes.length)
    expect(edges).toHaveLength(nodes.length - 1)
  })

  it('模板内的表格按行和制表符拆分后，每个单元格都能独立编辑', () => {
    const tables = templates.flatMap(t => t.create({ x: 0, y: 0 }).nodes).filter(n => n.shape === 'table')
    expect(tables.length).toBeGreaterThan(0)
    for (const table of tables) {
      const rows = table.type === 'text' ? table.text.split('\n') : []
      expect(rows).toHaveLength(table.rows!)
      for (const row of rows) expect(row.split('\t')).toHaveLength(table.cols!)
    }
  })
})

describe('画板导出', () => {
  const node: CanvasNode = { id: 'a', type: 'text', text: '细节', x: -620, y: -150, width: 210, height: 48 }
  it('常规画板保留两倍分辨率和页边距，负坐标内容也在图内', () => {
    const { x, y, width, height, scale } = pngLayout({ spaceBoard: 1, nodes: [node], edges: [] })
    expect(scale).toBe(2)
    expect(x).toBeLessThan(-620)
    expect(y).toBeLessThan(-150)
    expect(x + width / scale).toBeGreaterThan(-410)
    expect(y + height / scale).toBeGreaterThan(-102)
  })

  it('极远的元素不会分配超大位图，空白画板也有可用尺寸', () => {
    for (const nodes of [[], [node, { ...node, id: 'b', x: 9_000_000, y: 8_000_000 }],
      [node, { ...node, id: 'c', x: 9_000_000 }]]) {
      const { width, height } = pngLayout({ spaceBoard: 1, nodes, edges: [] })
      expect(Math.min(width, height)).toBeGreaterThan(0)
      expect(Math.max(width, height)).toBeLessThanOrEqual(8192)
      expect(width * height).toBeLessThanOrEqual(12_000_000)
    }
  })

  it('仅按当前项目的图片路径查找，使用编码后的本机附件 ID', () => {
    const image = { id: 'ab&c=1', path: '示例/附件/草稿.PNG', size: 128, mtime: 1 }
    const urls = boardImages([image, { ...image, path: '示例/附件/logo.svg' }, { ...image, path: '示例/附件/视频.mp4' }])
    expect(urls.get('示例/附件/草稿.PNG')).toBe('/api/vault?asset=ab%26c%3D1')
    expect(urls.has('其他/附件/草稿.PNG')).toBe(false)
    expect(urls.has('示例/附件/logo.svg')).toBe(false)
    expect(urls.has('示例/附件/视频.mp4')).toBe(false)
  })
})

describe('画板与 PNG 共用的绘图几何', () => {
  const a: CanvasNode = { id: 'a', type: 'text', text: '', x: -20, y: -10, width: 40, height: 20 }
  const b: CanvasNode = { ...a, id: 'b', x: 140, y: 70 }
  const link: CanvasEdge = { id: 'ab', fromNode: 'a', toNode: 'b' }
  const coordinates = (d: string) => d.match(/-?\d+(?:\.\d+)?/g)?.map(Number)

  it('连接边缘中点，自由线端点始终在隐形锚点中心', () => {
    expect(endpoint(a, 'bottom')).toEqual({ x: 0, y: 10 })
    expect(endpoint(b, 'left')).toEqual({ x: 140, y: 80 })
    expect(endpoint({ ...b, shape: 'anchor' }, 'top')).toEqual({ x: 160, y: 80 })
    expect(coordinates(edgePath(link, a, b))).toEqual([20, 0, 140, 80])
    expect(coordinates(edgePath({ ...link, fromSide: 'top', toSide: 'bottom' }, a, b)))
      .toEqual([0, -10, 160, 90])
  })

  it('曲线进出节点时沿指定端口方向，标签位于曲线上', () => {
    const edge = { ...link, line: 'curve', fromSide: 'right', toSide: 'left' } as const
    const path = edgePath(edge, a, b)
    expect(path).toContain('C')
    const [x1, y1, c1x, c1y, c2x, c2y, x2, y2] = coordinates(path)!
    expect([x1, y1, c1y, c2y, x2, y2]).toEqual([20, 0, 0, 80, 140, 80])
    expect(c1x).toBeGreaterThan(x1)
    expect(c2x).toBeLessThan(x2)
    expect(edgeLabelPoint(edge, a, b)).toEqual({ x: 80, y: 40 })
  })

  it('三角形左右端点接触斜边，不与图形隔开一段空白', () => {
    const triangle = { ...a, shape: 'triangle' } as const
    expect(endpoint(triangle, 'left')).toEqual({ x: -10, y: 0 })
    expect(endpoint(triangle, 'right')).toEqual({ x: 10, y: 0 })
    expect(endpoint(triangle, 'top')).toEqual({ x: 0, y: -10 })
  })

  it('折线直角转弯并绕开同侧节点，标签落在路径中点', () => {
    const edge = { ...link, line: 'elbow' } as const
    expect(coordinates(edgePath(edge, a, b))).toEqual([20, 0, 80, 0, 80, 80, 140, 80])
    expect(edgeLabelPoint({ ...edge, toSide: 'top' }, a, b)).toEqual({ x: 125, y: 0 })
    const points = coordinates(edgePath({ ...edge, fromSide: 'right', toSide: 'right' }, a, b))!
    expect(points[2]).toBeGreaterThan(180)
    expect(points.at(-2)).toBe(180)
  })

  it('节点移至同一行且端口背向时，折线从两节点外侧绕行', () => {
    const sameRow = { ...b, y: a.y }
    const edge = { ...link, line: 'elbow', fromSide: 'left', toSide: 'right' } as const
    expect(Math.abs(edgeLabelPoint(edge, a, sameRow).y)).toBeGreaterThan(10)
    const sameSide = coordinates(edgePath({ ...edge, toSide: 'left' }, a, sameRow))!
    expect(sameSide.some((n, i) => i % 2 === 1 && Math.abs(n) > 10)).toBe(true)
  })

  it('笔迹缩放只使用节点内坐标，点击一下也能画点', () => {
    const pen: CanvasNode = { ...b, shape: 'pen', points: [[0.25, 0.5], [1, 0]] }
    expect(coordinates(penPath(pen))).toEqual([10, 10, 40, 0])
    expect(coordinates(penPath({ ...pen, width: 100 }))).toEqual([25, 10, 100, 0])
    expect(coordinates(penPath({ ...pen, points: [[0.5, 0.5]] }))).toEqual([20, 10, 20, 10])
    expect(penPath({ ...pen, points: [] })).toBe('')
  })

  it('保留透明填充、零描边和用户设置的字色与对齐方式', () => {
    const style = { fill: 'transparent', stroke: 0, align: 'right', ink: '#EF9100', bold: false } as const
    expect(nodeStyle({ ...a, shape: 'mind', ...style })).toMatchObject(style)
    expect(nodeStyle({ ...a, shape: 'text' }).stroke).toBe(0)
  })
})
