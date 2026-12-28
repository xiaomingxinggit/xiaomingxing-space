import { describe, expect, it } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { isProjectSymbol, projectSymbols, symbols } from '../shared/board-symbols'
import { Marker } from '../src/canvas/LocalMarkers'
import { MindMarkers } from '../src/canvas/MindMarkers'
import { materialGroups } from '../src/canvas/materialCatalog'

const icon = (symbol: string) => renderToStaticMarkup(createElement(Marker, { symbol }))

describe('画板本地图标', () => {
  it('可按短名称识别每个项目图标，普通表情和自定义文字保留原意', () => {
    expect(projectSymbols).toMatchObject({
      优先级: ['优先级 !', '优先级 0', '优先级 1', '优先级 2', '优先级 3', '优先级 4', '优先级 5', '优先级 6', '优先级 7', '优先级 8'],
      标签: expect.arrayContaining(['标签 红色', '标签 蓝色']),
      进度: ['进度 0%', '进度 12.5%', '进度 25%', '进度 37.5%', '进度 50%', '进度 62.5%', '进度 75%', '进度 87.5%', '进度 100%'],
      旗帜: expect.arrayContaining(['旗帜 红色', '旗帜 蓝色']),
    })
    expect(new Set(projectSymbols.标签).size).toBe(10)
    expect(new Set(projectSymbols.旗帜).size).toBe(10)
    const items = Object.values(projectSymbols).flat()
    expect(new Set(items).size).toBe(items.length)
    expect(items.every(isProjectSymbol)).toBe(true)
    for (const text of [...Object.values(symbols).flat(), '优先级 9', '进度 11%', '标签 红色说明', '', 'constructor']) {
      expect(isProjectSymbol(text)).toBe(false)
    }
  })

  it('项目图标直接输出独立的矢量路径，不依赖字体或外部资源', () => {
    const graphics = new Set<string>()
    for (const symbol of Object.values(projectSymbols).flat()) {
      const svg = icon(symbol)
      expect(svg).toContain('viewBox="0 0 24 24"')
      expect(svg).toContain('<path')
      expect(svg).not.toMatch(/<text|<image|<use|href=|undefined|NaN/)
      graphics.add(svg.slice(svg.indexOf('<path')))
    }
    expect(graphics.size).toBe(39)
    expect(icon('优先级 3')).toContain('#34C724')
    expect(icon('进度 0%')).toContain('#D4F5D6')
    expect(icon('进度 100%')).not.toContain('#D4F5D6')
  })

  it('系统表情保留原字形与变体，普通文字不会解释成 SVG 标签', () => {
    expect(icon('❤️')).toContain('❤️')
    expect(icon('<image href="x"/>')).not.toContain('<image')
  })

  it('导图默认展开项目管理，保留搜索、分组和返回完整素材库的入口', () => {
    const html = renderToStaticMarkup(createElement(MindMarkers, { choose: () => {}, back: () => {} }))
    expect(html).toContain('项目管理')
    expect(html).toContain('aria-label="返回素材库"')
    expect(html).toContain('aria-label="搜索素材"')
    expect(html).not.toContain('aria-label="固定到侧边栏"')
    expect(html.match(/aria-expanded="true"/g)).toHaveLength(4)
    for (const name of ['优先级 3', '标签 红色', '进度 87.5%', '旗帜 天蓝色']) {
      expect(html).toMatch(new RegExp('<button[^>]*aria-label="' + name + '"'))
    }
  })

  it('分类内检索和返回主页后的跨分类检索都保留图标别名与表情变体，跳过原型组件', () => {
    const matches = (query: string, category?: string) =>
      materialGroups(query, category, true).flatMap(group => group.items.map(item => item.key))
    expect(matches('  ', '系统表情')).toEqual(Object.values(symbols).flat().map(symbol => 'emoji:' + symbol))
    expect(matches('火箭', '项目管理')).toEqual([])
    expect(matches(' 红色 旗帜 ', '项目管理')).toEqual(['marker:旗帜 红色'])
    expect(matches('Ｐ３', '项目管理')).toEqual(['marker:优先级 3'])
    expect(matches('进度 0%', '项目管理')).toEqual(['marker:进度 0%'])
    expect(matches('完成')).toEqual(expect.arrayContaining(['marker:进度 100%', 'emoji:✅']))
    expect(matches('火箭')).toContain('emoji:🚀')
    expect(matches('⚠')).toContain('emoji:⚠️')
    expect(matches('原型图')).toEqual([])
    expect(matches('不存在的素材')).toEqual([])
  })
})
