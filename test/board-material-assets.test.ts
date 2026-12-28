import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { readCanvas } from '../shared/canvas-format'
import { iconParkIndex, isMaterial } from '../shared/board-materials'

const file = '03_Projects/画图/项目主页.md'
function content(material: unknown, shape = 'emoji') {
  return { spaceBoard: 1, nodes: [{ id: 'icon', shape, type: 'text', text: '添加用户', x: 0, y: 0, width: 48, height: 48,
    material, color: '#4E83FD' }], edges: [] }
}

describe('图标离线文件', () => {
  it('IconPark 目录和图稿一一对应，不含外部引用、可执行标签、重复或悬空的内部引用', () => {
    const svg = readFileSync(new URL('../src/canvas/art/iconpark.svg', import.meta.url), 'utf8')
    const ids = [...svg.matchAll(/ id="([^"]+)"/g)].map(m => m[1])
    const unique = new Set(ids)
    expect(unique.size).toBe(ids.length)
    const keys = iconParkIndex.map(([key]) => key)
    expect(new Set(keys).size).toBe(2658)
    expect([...svg.matchAll(/<symbol id="([^"]+)"/g)].map(m => m[1])).toEqual(keys)
    expect(iconParkIndex.find(([key]) => key === 'add-user')).toMatchObject({ 1: '添加用户', 2: '用户' })
    expect(iconParkIndex.filter(([, title, group]) => !title || !group)).toEqual([])
    expect(svg).not.toMatch(/(?:<script|<foreignObject|href=|<image| on\w+=|url\((?!#))/i)
    expect([...svg.matchAll(/url\(#([^)]+)\)/g)].filter(m => !unique.has(m[1]))).toEqual([])
    expect(svg).toContain('Apache-2.0')
    expect(readFileSync(new URL('../public/licenses/IconPark.txt', import.meta.url), 'utf8')).toMatch(/Bytedance/i)
  })
  it('只接受本地素材的标识，Obsidian 的文本回退独立保存', () => {
    for (const value of ['iconpark:add-user', 'avatar:01', 'avatar:32', 'marker:优先级 1', 'emoji:🚀']) {
      expect(isMaterial(value)).toBe(true)
      expect(readCanvas(content(value), file)).toEqual(content(value))
      expect(() => readCanvas(content(value, 'rect'), file)).toThrow()
    }
    for (const value of ['iconpark:missing-never', 'avatar:00', 'avatar:33', 'avatar:1', 'emoji:<img>', 'marker:用户',
      ['iconpark:add-user'], null, 8, {}, 'https://example.com', 'iconpark:add-user#bad', 'iconpark:../../add-user']) {
      expect(isMaterial(value)).toBe(false)
      expect(() => readCanvas(content(value), file)).toThrow()
    }
    expect(readCanvas(content(undefined), file)).toEqual(content(undefined))
  })
})
