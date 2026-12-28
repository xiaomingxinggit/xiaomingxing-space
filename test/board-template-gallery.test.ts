import { describe, expect, it } from 'vitest'
import { tableCells } from '../src/canvas/boardModel'
import { findTemplates, templates } from '../src/canvas/templateCatalog'

const titles = (category: string, query = '') => findTemplates(query, category).map(item => item.title)

describe('按用途浏览本地画板模板', () => {
  it('推荐、用途和旧分类均可检索同一份模板，组合关键词不会混入其他分类', () => {
    expect(titles('推荐')).toEqual(expect.arrayContaining(['思维导图', '时间线', '商业模式画布', '系统架构图']))
    expect(titles('演示汇报')).toEqual(expect.arrayContaining(['时间线', '金字塔图']))
    expect(titles('协作分析')).toEqual(expect.arrayContaining(['商业模式画布', 'SWOT 分析']))
    expect(titles('研发制图')).toEqual(expect.arrayContaining(['系统架构图', '泳道图', '项目甘特图']))
    expect(titles('其他')).toContain('旅行计划')
    expect(titles('全部', '  演示汇报  时间线 ')).toEqual(['时间线'])
    expect(titles('推荐', '流程与结构 时间线')).toEqual(['时间线'])
    expect(titles('研发制图', '时间线')).toEqual([])
    expect(titles('全部', '不存在的模板')).toEqual([])
  })

  it('每个模板都能从用途目录中找到且只出现一次', () => {
    const ids = ['演示汇报', '协作分析', '研发制图', '其他']
      .flatMap(category => findTemplates('', category).map(item => item.id))
    expect(ids.sort()).toEqual(templates.map(item => item.id).sort())
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('中文输入法的全角英文及省略空格的模板名也能命中', () => {
    expect(titles('协作分析', 'ＳＷＯＴ分析')).toEqual(['SWOT 分析'])
    expect(titles('协作分析', 'ＳＷ')).toContain('SWOT 分析')
    expect(titles('推荐', 'swot分析 风险')).toEqual(['SWOT 分析'])
    expect(titles('推荐', 'swot分析 借阅')).toEqual([])
  })

  it('常用英文缩写、中英文组合和别名都能定位模板，仍遵守用途筛选', () => {
    expect(titles('推荐', 'ＭＩＮＤ－ＭＡＰ')).toEqual(['思维导图'])
    expect(titles('研发制图', 'Gantt chart')).toEqual(['项目甘特图'])
    expect(titles('全部', 'ER 图')).toEqual(['实体关系图'])
    expect(titles('推荐', '看板 kanban')).toEqual(['任务看板'])
    expect(titles('演示汇报', '看板 kanban')).toEqual([])
    expect(titles('推荐', '复盘 KPT')).toEqual(['回顾与复盘'])
    expect(titles('全部', '鱼骨图')).toEqual(['鱼骨图'])
    expect(titles('推荐', '周报')).toEqual(['项目周报'])
    expect(titles('推荐', '周计划')).toEqual(['一周计划'])
    expect(titles('产品设计', '路线图')).toEqual(['产品路线图'])
    expect(titles('产品设计', 'wireframe')).toEqual(['手机页面原型'])
    expect(titles('学习与生活', '读书')).toContain('读书笔记')
  })

  it('任务卡可单独挪动，读书笔记能继续分支，周计划保留可编辑表头', () => {
    const make = (name: string) => {
      const item = findTemplates(name)[0]
      expect(item, name).toBeDefined()
      return item.create({ x: 0, y: 0 })
    }
    const kanban = make('任务看板')
    const cards = kanban.nodes.filter(n => n.shape === 'sticky')
    expect(cards.length).toBeGreaterThanOrEqual(5)
    expect(cards.every(n => !n.group && !n.locked)).toBe(true)
    expect(kanban.nodes.filter(n => n.shape === 'frame').length).toBeGreaterThanOrEqual(3)
    const notes = make('读书笔记')
    expect(notes.nodes.filter(n => n.shape === 'mind').length).toBeGreaterThanOrEqual(7)
    expect(notes.edges.every(e => e.mind)).toBe(true)
    const week = make('一周计划').nodes.find(n => n.shape === 'table')!
    expect(tableCells(week)[0].slice(1)).toEqual(['周一', '周二', '周三', '周四', '周五', '周六', '周日'])
  })

  it('数据建模模板支持编辑字段、关系和端点，目标拆解的每个关键结果均关联到目标', () => {
    const [entity] = findTemplates('实体关系图')
    expect(entity).toBeDefined()
    const schema = entity.create({ x: 0, y: 0 })
    const tables = schema.nodes.filter(n => n.shape === 'table')
    expect(tables).toHaveLength(3)
    for (const table of tables) expect(tableCells(table).flat()).toContain('PK')
    expect(schema.edges).toHaveLength(2)
    for (const e of schema.edges) {
      expect(tables.some(t => t.id === e.fromNode)).toBe(true)
      expect(tables.some(t => t.id === e.toNode)).toBe(true)
      expect(e).toMatchObject({ fromEnd: 'one', toEnd: 'zeroOrMany' })
    }
    const [okr] = findTemplates('OKR 目标')
    expect(okr).toBeDefined()
    const doc = okr.create({ x: 0, y: 0 })
    const objective = doc.nodes.find(n => n.type === 'text' && n.text.startsWith('目标'))
    expect(doc.edges.filter(e => e.fromNode === objective?.id)).toHaveLength(3)
  })

  it('泳道图的流程跨越不同泳道，修改步骤时连线仍关联到节点', () => {
    const [item] = findTemplates('泳道图')
    expect(item).toBeDefined()
    const { nodes, edges } = item.create({ x: 10, y: 20 })
    const lanes = nodes.filter(node => node.shape === 'frame')
    expect(lanes.length).toBeGreaterThanOrEqual(3)
    const lane = (id: string) => {
      const step = nodes.find(node => node.id === id)!
      return lanes.find(node => step.y >= node.y && step.y + step.height <= node.y + node.height)
    }
    expect(edges.some(edge => lane(edge.fromNode) !== lane(edge.toNode))).toBe(true)
    expect(edges.every(edge => lane(edge.fromNode) && lane(edge.toNode))).toBe(true)
  })

  it('甘特图的周次、排期及着色都在可编辑的单元格内', () => {
    const [item] = findTemplates('项目甘特图')
    expect(item).toBeDefined()
    const { nodes } = item.create({ x: 0, y: 0 })
    const table = nodes.find(node => node.shape === 'table')!
    const [header, ...tasks] = tableCells(table)
    expect(header).toContain('第 1 周')
    expect(tasks.length).toBeGreaterThan(2)
    tasks.forEach((row, i) => {
      expect(row[0]).toBeTruthy()
      expect(row.some((_, col) => col && table.cellStyles?.[i + 1 + ',' + col]?.fill)).toBe(true)
    })
  })
})
