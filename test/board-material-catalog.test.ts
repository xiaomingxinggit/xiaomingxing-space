import { expect, it } from 'vitest'
import { readCanvas } from '../shared/canvas-format'
import { findOccurrences, replaceText } from '../src/canvas/boardFind'
import { textFormat } from '../src/canvas/boardShortcuts'
import { multiSelection } from '../src/canvas/multiSelection'
import { applyMultiAppearance } from '../src/canvas/multiAppearance'
import { copySelection } from '../src/canvas/boardModel'
import { materialCategories, materialGroups, materialPart, recentMaterials, updateRecent, swapMaterial,
  type MaterialItem } from '../src/canvas/materialCatalog'

const path = '03_Projects/草图/项目主页.md'
const results = (query: string, group?: string) => materialGroups(query, group).flatMap(g => g.items)
const icon = (key: string) => results('', 'IconPark').find(i => i.key === 'iconpark:' + key)!

it('分类有真实预览，首组是用户，搜索中英文并避免同一个图标在跨分类搜索时重复', () => {
  expect(materialCategories.slice(0, 5).map(c => c.name)).toEqual(['IconPark', '通用图标', '原型图', '用户头像', '项目管理'])
  expect(materialCategories.every(c => c.count >= 8 && c.preview.length === 8)).toBe(true)
  const groups = materialGroups('', 'IconPark')
  expect(groups[0].name).toBe('用户')
  expect(groups[0].items.slice(0, 5).map(i => i.key)).toEqual(['add-user', 'address-book', 'appointment', 'avatar', 'classroom'].map(n => 'iconpark:' + n))
  expect(groups[1].name).toBe('交流沟通')
  expect(groups.flatMap(g => g.items)).toHaveLength(2658)
  expect(results('ＡＤＤ 用户', 'IconPark')[0].name).toBe('添加用户')
  expect(results('user add').some(i => i.name === '添加用户')).toBe(true)
  expect(results('主机', '原型图')).toEqual([])
  expect(results('云计算 存储').some(i => i.key === 'iconpark:cloud-storage')).toBe(true)
  expect(results('火箭').some(i => i.key === 'emoji:🚀')).toBe(true)
  expect(results('优先级 3').some(i => i.key === 'marker:优先级 3')).toBe(true)
  const all = results('搜索')
  expect(new Set(all.map(i => i.key)).size).toBe(all.length)
})

it('保留最近使用的顺序，忽略未知旧值，限制数量，替换素材时过滤原型组件', () => {
  const originals = results('', '原型图')[0]
  const user = icon('add-user'), book = icon('address-book')
  const list = updateRecent([book.key, '缺失项', user.key, user.key], user)
  expect(list).toEqual([user.key, book.key])
  expect(recentMaterials(list).map(i => i.name)).toEqual(['添加用户', '通讯录'])
  expect(recentMaterials([originals.key, user.key], true)).toEqual([user])
  expect(recentMaterials({})).toEqual([])
  expect(updateRecent(results('', '用户头像').map(i => i.key), user)).toHaveLength(10)
})

it('从本地主题进入常用图标，保留配色且分类计数不重复', () => {
  for (const [category, key] of [
    ['数据可视化', 'chart-line'], ['办公协作', 'online-meeting'], ['商业金融', 'bank-card'],
    ['教育科研', 'degree-hat'], ['旅行地图', 'map-distance'], ['自然生态', 'butterfly'],
    ['生活美食', 'coffee-machine'], ['运动健康', 'badminton'],
  ]) {
    const items = results('', category)
    const item = items.find(i => i.key === 'iconpark:' + key)
    expect(item, category).toBeDefined()
    expect(items.length).toBe(materialCategories.find(c => c.name === category)?.count)
    expect(recentMaterials(updateRecent([], item!))).toEqual([item])
    expect(materialPart(item!).nodes[0]).toMatchObject({ material: 'iconpark:' + key, color: item!.color })
  }
})

it('精确名称和图标标识优先，英文连字符、全角下划线、常见中文叫法均可检索', () => {
  expect(results('phone')[0]?.key).toBe('iconpark:phone')
  expect(results('相机')[0]?.name).toBe('相机')
  expect(results('ChartLine', '数据可视化')[0]?.key).toBe('iconpark:chart-line')
  expect(results('ＡＤＤ＿ＵＳＥＲ')[0]?.key).toBe('iconpark:add-user')
  expect(results('二维码', '商业金融').some(item => item.key === 'iconpark:two-dimensional-code')).toBe(true)
  expect(results('柱状图', '数据可视化')[0]?.key).toBe('iconpark:chart-histogram')
  expect(results('教育科研 课堂')[0]?.key).toBe('iconpark:classroom')
  expect(results('课堂', '商业金融')).toEqual([])
  expect(materialGroups('primary button', undefined, true)).toEqual([])
})

it('所有图标均能单独保存，原型图保持可编辑，素材的名称只用于查找', () => {
  const checked = new Set<string>()
  for (const category of materialCategories) {
    for (const item of results('', category.name)) {
      if (checked.has(item.key)) continue
      checked.add(item.key)
      const part = readCanvas(materialPart(item), path)
      if (item.prototype) continue
      if (part.nodes.length !== 1 || part.nodes[0].material !== item.key) throw new Error(item.key)
    }
  }
  expect(checked.size).toBeGreaterThan(2800)
  expect(materialPart(results('', '原型图')[0]).nodes[0]).toMatchObject({ shape: 'round', text: 'Button' })
  const doc = materialPart(icon('add-user'))
  expect(doc.nodes[0]).toMatchObject({ width: 48, height: 48, color: '#4E83FD', text: '添加用户', material: 'iconpark:add-user' })
  expect(findOccurrences(doc, '添加用户')[0]).toMatchObject({ replaceable: false })
  expect(replaceText(doc, '添加用户', '其他')).toEqual(doc)
  expect(copySelection(doc, [doc.nodes[0].id], { x: 30, y: 40 }).nodes[0].material).toBe('iconpark:add-user')
})

it('更换只变素材，保留大小、颜色、连线端点引用、角度和层级，禁止将组合当成图标原地替换', () => {
  const n = { ...materialPart(icon('add-user')).nodes[0], angle: -48, x: 42, width: 180, height: 72,
    color: '#000000', opacity: .45, group: 'grp', flipY: true, linkTo: 'abc' }
  const other = swapMaterial(n, icon('address-book'))
  expect(other).toEqual({ ...n, material: 'iconpark:address-book', text: '通讯录' })
  expect(swapMaterial(n, results('', '原型图')[0])).toBe(n)
  expect(swapMaterial({ ...n, locked: true }, icon('address-book')).material).toBe(n.material)
  const avatar = results('', '用户头像')[0] as MaterialItem
  expect(swapMaterial(n, avatar).material).toBe('avatar:01')
})

it('混选素材与文字的快捷键只更改文字样式，色彩和透明度只更新适用属性', () => {
  const a = materialPart(results('', '用户头像')[1]).nodes[0]
  const b = materialPart(icon('add-user')).nodes[0]
  const text = materialPart(results('', '原型图')[0]).nodes[0]
  const board = { spaceBoard: 1, edges: [], nodes: [a, b, text] } as const
  const doc = { ...board, nodes: [...board.nodes], edges: [] }
  const ids = [a.id, b.id, text.id]
  const bold = textFormat(doc, ids, 'bold')
  expect(bold.nodes[2].bold).toBe(true)
  expect(textFormat(bold, ids, 'bold').nodes[2].bold).toBe(false)
  const selected = multiSelection(doc, ids.slice(0, 2))!
  expect(selected.filters[1]).toMatchObject({ name: '素材', count: 2 })
  expect(textFormat(doc, ids.slice(0, 2), 'larger')).toBe(doc)
  expect(applyMultiAppearance(doc, selected, { fill: '#FFFF00' })).toBe(doc)
  const red = applyMultiAppearance(doc, selected, { color: '#F12B30', stroke: 2 })
  expect(red.nodes).toEqual([a, { ...b, color: '#F12B30' }, text])
  expect(applyMultiAppearance(doc, selected, { opacity: .5 }).nodes).toEqual([{ ...a, opacity: .5 }, { ...b, opacity: .5 }, text])
})

it('最近使用保留素材分类的原色，重复点击同一图标只保留最后的配色', () => {
  const item = results('aiming', '通用图标')[0]
  const recent = updateRecent([item.key], item)
  expect(recentMaterials(recent)).toEqual([item])
  expect(recentMaterials(recent)[0].color).toBe('#1F2329')
  expect(recentMaterials(updateRecent(recent, icon('aiming')))).toEqual([icon('aiming')])
})
