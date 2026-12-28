import { describe, expect, it, vi } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { readCanvas } from '../shared/canvas-format'
import { penStroke, penStrokes, tableCells } from '../src/canvas/boardModel'
import { presetNode } from '../src/canvas/boardGesture'
import { tablePreset, ToolPalette } from '../src/canvas/ToolPalette'
import { inkPreset } from '../src/canvas/PenTray'
import { findTemplates, templates } from '../src/canvas/templateCatalog'

describe('离线画板模板库', () => {
  it('搜索同时考虑当前分类、标题和介绍，并忽略大小写与多余空格', () => {
    const titles = (query: string, category?: string) => findTemplates(query, category).map(item => item.title)
    expect(titles('  swot   ')).toEqual(['SWOT 分析'])
    expect(titles('树状图', '流程与结构')).toEqual(['组织架构图'])
    expect(titles('树状图', '规划与分析')).toEqual([])
    expect(titles('', '总结与复盘')).toEqual(expect.arrayContaining(['会议纪要', '回顾与复盘']))
    expect(titles('完全不相关的词')).toEqual([])
  })

  it('沿用原有模板，并提供带可编辑分支的流程图、树状图和时间线', () => {
    expect(templates.map(item => item.title)).toEqual(expect.arrayContaining([
      '思维导图', '头脑风暴', '回顾与复盘', 'SWOT 分析', '故事板', '旅行计划',
      '流程图', '组织架构图', '时间线',
    ]))
    const create = (title: string) => templates.find(item => item.title === title)!.create({ x: 0, y: 0 })
    const flow = create('流程图')
    const decision = flow.nodes.find(node => node.shape === 'diamond')!
    expect(flow.edges.filter(edge => edge.fromNode === decision.id).map(edge => edge.label)).toEqual(['是', '否'])
    for (const [name, layout] of [['组织架构图', 'tree'], ['时间线', 'timeline']]) {
      const { nodes, edges } = create(name)
      expect(nodes[0]).toMatchObject({ shape: 'mind', layout })
      const topics = new Set([nodes[0].id])
      for (const id of topics) {
        for (const edge of edges) if (edge.mind && edge.fromNode === id) topics.add(edge.toNode)
      }
      expect(topics.size).toBe(nodes.length)
    }
  })

  it('重复插入后两份内容均可保存、独立编辑，连线没有跨模板串联', () => {
    for (const template of templates) {
      const a = template.create({ x: 0, y: 0 })
      const b = template.create({ x: -212.8, y: 428.6 })
      const board = { spaceBoard: 1, nodes: [...a.nodes, ...b.nodes], edges: [...a.edges, ...b.edges] }
      expect(readCanvas(JSON.parse(JSON.stringify(board)), '项目/示例/项目主页.md')).toEqual(board)
      expect(board.nodes.every(node => node.type === 'text')).toBe(true)
      for (const doc of [a, b]) {
        const ids = new Set(doc.nodes.map(node => node.id))
        expect(doc.edges.every(e => ids.has(e.fromNode) && ids.has(e.toNode))).toBe(true)
      }
      const midX = (Math.min(...b.nodes.map(n => n.x)) + Math.max(...b.nodes.map(n => n.x + n.width))) / 2
      const midY = (Math.min(...b.nodes.map(n => n.y)) + Math.max(...b.nodes.map(n => n.y + n.height))) / 2
      expect(Math.abs(midX + 212.8)).toBeLessThanOrEqual(0.5)
      expect(Math.abs(midY - 428.6)).toBeLessThanOrEqual(0.5)
    }
  })
})

describe('画板工具预设', () => {
  it('从旧的自定义工具顺序中仅移除批注工具，保留用户的其余排列', () => {
    const order = ['text', 'templates', 'shapes', 'sticky', 'arrow', 'frame', 'table', 'pen',
      'comment', 'mind', 'emoji', 'image', 'dots']
    const noop = () => {}
    vi.stubGlobal('localStorage', { getItem: () => JSON.stringify(order) })
    try {
      const markup = renderToStaticMarkup(createElement(ToolPalette, {
        tool: 'select', choose: noop, disabled: false, templates: noop, upload: noop, files: noop,
        moreShapes: false, setMoreShapes: noop, insert: noop,
      }))
      expect(markup).not.toMatch(/评论|批注/)
      expect(markup.match(/<button aria-label="([^"]+)"/)?.[1]).toBe('文字')
      expect(markup).toContain('aria-label="上传附件"')
      expect(markup).toContain('aria-label="素材库"')
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('非方形表格以行数确定高度、列数确定宽度，保存后仍是对应行列', () => {
    const table = presetNode(tablePreset(4, 5), { x: 0, y: 0 })
    const board = readCanvas({ spaceBoard: 1, nodes: [table], edges: [] }, '项目/示例/项目主页.md')
    const cells = tableCells(board.nodes[0])
    expect(cells).toHaveLength(4)
    expect(cells.every(row => row.length === 5)).toBe(true)
    expect(table).toMatchObject({ width: 1200, height: 256, x: 0, y: 0 })
  })

  it('首次使用普通画笔和荧光笔时，保存的笔迹分别为 2px 红色和 24px 半透明黄色', () => {
    const points = [{ x: 0, y: 0 }, { x: 60, y: 30 }]
    const nodes = [...penStrokes(points, inkPreset('pen').node), ...penStrokes(points, inkPreset('highlighter').node)]
    const board = readCanvas(JSON.parse(JSON.stringify({ spaceBoard: 1, nodes, edges: [] })), '项目/示例/项目主页.md')
    expect(board.nodes).toMatchObject([
      { shape: 'pen', color: '#F54A45', stroke: 2 },
      { shape: 'pen', color: '#FFD51A', stroke: 24, highlighter: true, opacity: .4 },
    ])
    expect(board.nodes[0].highlighter).toBeUndefined()
    expect(board.nodes[0].opacity).toBeUndefined()
  })

  it('粗荧光笔可以保存，切换普通画笔或橡皮擦时不会沿用荧光笔效果', () => {
    const brush = inkPreset('highlighter', '#ffcf33', 32)
    const stroke = { ...penStroke([{ x: 30, y: 40 }], '#000000', 2), ...brush.node }
    const board = readCanvas({ spaceBoard: 1, nodes: [stroke], edges: [] }, '项目/示例/项目主页.md')
    expect(board.nodes[0]).toMatchObject({ highlighter: true, opacity: .4, color: '#ffcf33', stroke: 32 })
    expect(inkPreset('pen', '#3370ff', 2)).toEqual({ tool: 'pen', node: { color: '#3370ff', stroke: 2 } })
    expect(inkPreset('eraser')).toEqual({ tool: 'eraser' })
  })
})
